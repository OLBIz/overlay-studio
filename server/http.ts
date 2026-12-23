import { soundFile, type ActivityMessage } from "../shared/activity";
import type { ChatFrame } from "../shared/chat";
import { emptyChat } from "../shared/chatFeed";
import express from "express";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import {
  forBroadcast,
  snapshotSchema,
  type Data,
  type Playback,
  type Snapshot,
} from "../shared/model";
export type Callback = (q: URLSearchParams) => boolean;
export class OverlayServer {
  private web = express();
  private http = createServer(this.web);
  private ws = new WebSocketServer({
    noServer: true,
    maxPayload: 128,
    perMessageDeflate: false,
  });
  private clients = new Map<WebSocket, string>();
  private host = "";
  get sources() {
    const counts: Record<string, number> = {};
    for (const id of this.clients.values()) counts[id] = (counts[id] ?? 0) + 1;
    return counts;
  }
  get count() {
    return this.clients.size;
  }
  constructor(
    private data: () => Data,
    private track: () => Playback,
    root: string,
    private update: () => void,
    callback: Callback = () => false,
    sounds?: string,
    private chatFrame: (id: string) => ChatFrame = emptyChat,
  ) {
    const ui = resolve(root);
    this.web.disable("x-powered-by");
    this.web.use((req, res, next) => {
      if (req.headers.host !== this.host) {
        res.sendStatus(403);
        return;
      }
      res.set({
        "Content-Security-Policy":
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://static-cdn.jtvnw.net; connect-src 'self' ws://" +
          this.host +
          "; frame-ancestors 'none'; base-uri 'self'; form-action 'none'",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
      });
      next();
    });
    this.web.get("/callback", (req, res) => {
      const accepted = callback(
        new URL(req.originalUrl, "http://" + this.host).searchParams,
      );
      res
        .status(accepted ? 200 : 400)
        .type("text")
        .send(
          accepted
            ? "Return to Overlay Studio to check the connection. You can close this tab."
            : "This sign-in request is invalid or has expired.",
        );
    });
    this.web.use(
      "/assets",
      express.static(join(ui, "assets"), { index: false, redirect: false }),
    );
    this.web.get(/^\/(violet|solar|tides)\.webp$/, (req, res) => {
      res.sendFile(join(ui, req.params[0] + ".webp"));
    });
    this.web.get("/sounds/:id/:file", (req, res) => {
      const item = data().items.find((i) => i.id === req.params.id);
      const file = req.params.file;
      if (
        !sounds ||
        item?.kind !== "activity" ||
        !item.enabled ||
        !soundFile.safeParse(file).success ||
        !Object.values(item.config.events).some((rule) => rule.sound === file)
      ) {
        res.sendStatus(404);
        return;
      }
      res.sendFile(join(sounds, file));
    });
    this.web.get("/overlay/:kind/:id", (req, res) => {
      if (
        !data().items.some(
          (x) => x.id === req.params.id && x.kind === req.params.kind,
        )
      ) {
        res.sendStatus(404);
        return;
      }
      res.sendFile(join(ui, "overlay.html"));
    });
    this.http.on("upgrade", (req, socket, head) => {
      const id = req.url?.match(/^\/ws\/([\da-f-]{36})$/)?.[1];
      if (
        req.headers.host !== this.host ||
        req.headers.origin !== "http://" + this.host ||
        !id ||
        !data().items.some((x) => x.id === id)
      ) {
        socket.destroy();
        return;
      }
      this.ws.handleUpgrade(req, socket, head, (client) => {
        this.clients.set(client, id);
        client.on("error", () => client.terminate());
        client.on("message", () => client.close(1008));
        client.on("close", () => {
          this.clients.delete(client);
          this.update();
        });
        this.send(client, id);
        this.update();
      });
    });
  }
  private send(client: WebSocket, id: string) {
    if (client.readyState !== WebSocket.OPEN) return;
    const item = this.data().items.find((x) => x.id === id);
    if (!item) {
      client.close(4004);
      return;
    }
    if (item.kind === "chat") {
      if (client.bufferedAmount > 1000000) {
        client.terminate();
        return;
      }
      const { kind, enabled } = item;
      const config = { ...item.config, blocked: "", ignored: "" };
      client.send(
        JSON.stringify({
          kind,
          enabled,
          config,
          type: "snapshot",
          frame: enabled ? this.chatFrame(id) : emptyChat(),
        }),
      );
      return;
    }
    if (item.kind === "activity") {
      const { kind, config, enabled } = item;
      client.send(JSON.stringify({ kind, config, enabled, type: "snapshot" }));
      return;
    }
    const source = this.track();
    const track = forBroadcast(
      source,
      item.enabled && item.config.showSpotifyTrack,
    );
    if (
      !["demo", "windows"].includes(track.providerId) ||
      client.bufferedAmount > 8000000
    ) {
      client.terminate();
      return;
    }
    const frame: Snapshot = {
      type: "snapshot",
      kind: item.kind,
      enabled: item.enabled,
      config:
        source.providerId === "windows-private"
          ? { ...item.config, equalizer: false }
          : item.config,
      track,
    };
    const result = snapshotSchema.safeParse(frame);
    if (!result.success) {
      client.terminate();
      return;
    }
    client.send(JSON.stringify(result.data));
  }
  activity(id: string, msg: ActivityMessage) {
    if (
      !this.data().items.some(
        (i) => i.id === id && i.enabled && i.kind === "activity",
      )
    )
      return;
    const payload = JSON.stringify(msg);
    for (const [client, key] of this.clients) {
      if (key !== id || client.readyState !== WebSocket.OPEN) continue;
      if (client.bufferedAmount > 1000000) client.terminate();
      else client.send(payload);
    }
  }
  publishLevels(levels: number[]) {
    if (!this.clients.size) return;
    const track = this.track();
    if (track.providerId !== "windows" || !track.isPlaying) return;
    const message = JSON.stringify({ type: "rhythm", levels });
    const items = this.data().items;
    for (const [client, id] of this.clients) {
      if (client.readyState !== WebSocket.OPEN || client.bufferedAmount > 4096)
        continue;
      const item = items.find((item) => item.id === id);
      if (item?.enabled && item.kind === "music" && item.config.equalizer)
        client.send(message);
    }
  }
  publish(musicOnly = false, target?: string) {
    this.clients.forEach((id, c) => {
      if (target && target !== id) return;
      if (
        !musicOnly ||
        this.data().items.find((i) => i.id === id)?.kind === "music"
      )
        this.send(c, id);
    });
  }
  listen(port: number) {
    return new Promise<number>((ok, fail) => {
      this.http.once("error", fail);
      this.http.listen(port, "127.0.0.1", () => {
        const addr = this.http.address();
        if (!addr || typeof addr === "string")
          return fail(new Error("No address"));
        this.host = "127.0.0.1:" + addr.port;
        ok(addr.port);
      });
    });
  }
  async close() {
    this.clients.forEach((_, c) => c.terminate());
    this.ws.close();
    if (this.http.listening)
      await new Promise<void>((done) => {
        this.http.close(() => done());
        this.http.closeAllConnections();
      });
  }
}
