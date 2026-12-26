import type { Request, Response } from "express";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "node:crypto";
import { mime, type Frame, type Layout } from "./contracts";
import type { Files } from "./packages";

export interface Surface {
  files: Files;
  entry: string;
  assets: () => Files;
  layout: () => Layout;
  connect: (ws: WebSocket) => void;
}
export class Host {
  private leases = new Map<string, Surface>();
  private viewers = new Map<WebSocket, string>();
  private sockets = new Map<WebSocket, string>();
  private ws = new WebSocketServer({
    noServer: true,
    maxPayload: 96 * 1024,
    perMessageDeflate: false,
  });
  constructor(
    private sdk: string,
    private shell: string,
    private source: (id: string) => Promise<Frame | undefined>,
    private idle: (id: string) => void = () => {},
  ) {}
  issue(port: number, surface: Surface): Frame {
    const id = randomUUID();
    this.leases.set(id, surface);
    return {
      id,
      layout: surface.layout(),
      src:
        "http://localhost:" +
        port +
        "/p/" +
        id +
        "/" +
        surface.entry.split("/").map(encodeURIComponent).join("/"),
    };
  }
  revoke(id: string) {
    this.leases.delete(id);
    for (const [client, key] of this.sockets)
      if (key === id) client.terminate();
  }
  disconnect() {
    for (const ws of this.viewers.keys()) ws.terminate();
  }
  dispose() {
    for (const socket of [...this.viewers.keys(), ...this.sockets.keys()])
      socket.terminate();
    this.leases.clear();
  }
  async refresh(client: WebSocket, id: string) {
    try {
      const frame = await this.source(id);
      if (client.readyState === 1 && client.bufferedAmount < 65536)
        client.send(JSON.stringify(frame ?? null));
    } catch {
      client.close(1011);
    }
  }
  publish() {
    for (const [ws, id] of this.viewers) void this.refresh(ws, id);
  }
  hide(scope: string) {
    for (const [ws, id] of this.viewers)
      if (id === scope && ws.readyState === 1) ws.send("null");
  }
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, host: string) {
    const url = req.url ?? "",
      scope = url.match(/^\/p\/([a-f0-9-]{36})\/socket$/)?.[1];
    const instance = url.match(/^\/community\/([a-f0-9-]{36})$/)?.[1];
    if (!scope && !instance) return false;
    const surface = scope && this.leases.get(scope);
    if (
      this.sockets.size + this.viewers.size >= 200 ||
      !(scope
        ? surface &&
          req.headers.host === host.replace("127.0.0.1", "localhost") &&
          req.headers.origin === "null"
        : req.headers.host === host && req.headers.origin === "http://" + host)
    ) {
      socket.destroy();
      return true;
    }
    this.ws.handleUpgrade(req, socket, head, (ws) => {
      ws.on("error", () => ws.terminate());
      ws.on("close", () => {
        this.viewers.delete(ws);
        this.sockets.delete(ws);
        if (instance && ![...this.viewers.values()].includes(instance))
          this.idle(instance);
      });
      if (surface && scope) {
        if (
          [...this.sockets.values()].filter((k) => k === scope).length >= 12
        ) {
          ws.close(1008);
          return;
        }
        this.sockets.set(ws, scope);
        surface.connect(ws);
      } else if (instance) {
        this.viewers.set(ws, instance);
        ws.on("message", () => ws.close(1008));
        void this.refresh(ws, instance);
      }
    });
    return true;
  }
  handle(req: Request, res: Response, host: string) {
    const local = host.replace("127.0.0.1", "localhost");
    const root = "http://" + local + "/p/";
    if (
      req.headers.host === host &&
      /^\/overlay\/community\/[a-f0-9-]{36}$/.test(req.path)
    ) {
      res
        .set({
          "Content-Security-Policy":
            "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src " +
            root +
            "; connect-src ws://" +
            host +
            "/community/; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        })
        .type("html")
        .send(
          '<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}iframe{border:0;transform-origin:top left}</style><body><script src="/community.js"></script>',
        );
      return true;
    }
    if (req.headers.host === host && req.path === "/community.js") {
      res.type("js").send(this.shell);
      return true;
    }
    if (req.headers.host !== local) return false;
    const match = req.path.match(/^\/p\/([a-f0-9-]{36})\/(.+)$/);
    const surface = match && this.leases.get(match[1]);
    if (!surface || !match) {
      res.sendStatus(404);
      return true;
    }
    const base = root + match[1] + "/";
    let name: string;
    try {
      name = decodeURIComponent(match[2]);
    } catch {
      res.sendStatus(400);
      return true;
    }
    const csp = [
      "sandbox allow-scripts",
      "default-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'",
      "object-src 'none'",
      "worker-src 'none'",
      "script-src 'unsafe-inline' " + base,
      "style-src 'unsafe-inline' " + base,
      ...["img", "media", "font"].map((k) => k + "-src data: blob: " + base),
      "connect-src " + base + " ws://" + local + "/p/" + match[1] + "/socket",
    ].join("; ");
    res.set({
      "Content-Security-Policy": csp,
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "null",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), display-capture=(), usb=(), clipboard-read=(), clipboard-write=(), payment=(), serial=(), bluetooth=()",
      "X-DNS-Prefetch-Control": "off",
    });
    if (name === "@sdk.js") {
      res.type("js").send(this.sdk);
      return true;
    }
    const file = name.startsWith("@instance/")
      ? surface.assets().get(name.slice(10))
      : surface.files.get(name);
    if (!file) {
      res.sendStatus(404);
      return true;
    }
    if (name === surface.entry) {
      const source = file
        .toString("utf8")
        .replace(/^\uFEFF?\s*<!doctype html>/i, "");
      res
        .type("html")
        .send(
          '<!doctype html><meta charset="utf-8"><script src="' +
            base +
            '@sdk.js"></script>' +
            source,
        );
      return true;
    }
    if (
      mime(name) === "text/html" ||
      req.headers["sec-fetch-dest"] === "document" ||
      req.headers["sec-fetch-dest"] === "iframe"
    ) {
      res.sendStatus(403);
      return true;
    }
    const extension = name.startsWith("@instance/")
      ? name.split("/").pop()!
      : name;
    res.set("Content-Type", mime(extension));
    res.set("Accept-Ranges", "bytes");
    const ranges = req.range(file.length);
    if (ranges && typeof ranges !== "number" && ranges.length === 1) {
      const { start, end } = ranges[0];
      res
        .status(206)
        .set("Content-Range", "bytes " + start + "-" + end + "/" + file.length)
        .send(file.subarray(start, end + 1));
    } else res.send(file);
    return true;
  }
}
