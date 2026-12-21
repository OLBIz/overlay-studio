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
  get count() {
    return this.clients.size;
  }
  constructor(
    private data: () => Data,
    private track: () => Playback,
    root: string,
    private update: () => void,
    callback: Callback = () => false,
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
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src ws://" +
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
      if (item?.enabled && item.config.equalizer) client.send(message);
    }
  }
  publish() {
    this.clients.forEach((id, c) => this.send(c, id));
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
