import { z } from "zod";
import type { WebSocket } from "ws";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite } from "../desktop/store";
import {
  key,
  values,
  type Frame,
  type Notice,
  type Info,
  type Instance,
  type Values,
  type Permission,
} from "./contracts";
import type { Files } from "./packages";
import type { Host } from "./host";
import { DataHub, simulate } from "./hub";
import { fields } from "./settings";
const request = z.int().positive();
export const sdkRequest = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("heartbeat"), hidden: z.boolean() }),
  z.strictObject({
    op: z.literal("log"),
    level: z.enum(["warn", "error", "log"]),
    text: z.string().max(1200),
    file: z.string().max(200).optional(),
    line: z.int().nonnegative().optional(),
  }),
  z.strictObject({ op: z.literal("set"), patch: values, request }),
  z.strictObject({ op: z.literal("reset"), request }),
  ...(["action", "pick"] as const).map((op) =>
    z.strictObject({ op: z.literal(op), id: key, request }),
  ),
  ...(["get", "remove"] as const).map((op) =>
    z.strictObject({ op: z.literal(op), key, request }),
  ),
  z.strictObject({ op: z.literal("put"), key, value: z.unknown(), request }),
]);
type Entry = {
  frame: Frame;
  scope: string;
  grants: Permission[];
  mode: "editor" | "preview" | "obs";
  demo: boolean;
  clients: Set<WebSocket>;
  current: () => Instance;
  last: Map<string, string>;
};
export type Launch = {
  scope: string;
  current: () => Instance;
  info: Info;
  files: Files;
  assets: () => Files;
  mode: Entry["mode"];
  demo: boolean;
  entry?: string;
  update: (patch: Values | null) => void;
};
function send(ws: WebSocket, data: unknown) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 4 * 1024 * 1024) ws.terminate();
  else ws.send(JSON.stringify(data));
}
export class Runtime {
  private entries = new Map<string, Entry>();
  private memory = new Map<string, Record<string, unknown>>();
  private expires = new WeakMap<WebSocket, number>();
  private interval: ReturnType<typeof setInterval>;
  private counts = new Map<string, number>();
  constructor(
    private host: Host,
    private hub: DataHub,
    private base: string,
    private notify: (n: Notice) => void,
  ) {
    this.interval = setInterval(() => this.tick(), 1000);
    this.interval.unref();
  }
  private tick() {
    this.counts.clear();
    for (const entry of this.entries.values()) {
      for (const ws of entry.clients) {
        if (performance.now() > (this.expires.get(ws) ?? Infinity)) {
          this.notify({
            scope: entry.scope,
            stopped: entry.frame.id,
            log: { text: "Widget stopped responding", level: "error" },
          });
          if (entry.mode === "obs") this.host.hide(entry.scope);
          ws.terminate();
        }
      }
      if (!entry.demo && entry.clients.size && entry.mode !== "editor") {
        const snapshot = this.hub.read(entry.grants, entry.current().timer);
        for (const [name, value] of Object.entries(snapshot)) {
          const serialized = JSON.stringify(value);
          if (entry.last.get(name) === serialized) continue;
          entry.last.set(name, serialized);
          this.push(entry, { [name]: value });
        }
      }
    }
  }
  private push(entry: Entry, data: object, assets?: object) {
    for (const ws of entry.clients) send(ws, { data, assets });
  }
  event(name: "events" | "chat", payload: unknown) {
    if (!this.rate(name, 100)) return;
    for (const entry of this.entries.values())
      if (
        !entry.demo &&
        entry.mode !== "editor" &&
        entry.grants.includes((name + ".read") as Permission)
      )
        this.push(entry, { [name]: payload });
  }
  test(scope: string, ...args: Parameters<typeof simulate>) {
    const [name, v] = simulate(...args);
    for (const entry of this.entries.values())
      if (
        entry.scope === scope &&
        entry.demo &&
        entry.mode !== "editor" &&
        entry.grants.includes((name + ".read") as Permission)
      )
        this.push(entry, { [name]: v });
  }
  settings(scope: string) {
    for (const entry of this.entries.values())
      if (entry.scope === scope) {
        const i = entry.current();
        this.push(entry, { settings: i.settings }, i.assets);
      }
  }
  action(scope: string, id: string) {
    for (const e of this.entries.values())
      if (e.scope === scope && e.mode !== "editor")
        this.push(e, { action: id });
  }
  release(id: string) {
    this.entries.delete(id);
    this.host.revoke(id);
  }
  close(scope: string) {
    for (const [id, e] of this.entries) if (e.scope === scope) this.release(id);
    this.memory.delete(scope);
  }
  dispose() {
    clearInterval(this.interval);
    this.host.dispose();
    this.entries.clear();
  }
  private rate(key: string, max: number) {
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return n <= max;
  }
  private operation(input: z.infer<typeof sdkRequest>, e: Entry, opt: Launch) {
    if (input.op === "log") {
      if (e.mode !== "obs" && this.rate(e.scope + ":log", 30))
        this.notify({ scope: e.scope, log: input });
      return;
    }
    if (input.op === "heartbeat") return;
    if ("key" in input) {
      if (!e.grants.includes("storage") || e.mode === "editor")
        throw Error("Storage denied");
      const preview = e.scope.startsWith("draft:");
      const file = join(this.base, "storage-" + e.current().id + ".json");
      const data =
        this.memory.get(e.scope) ??
        (!preview && existsSync(file)
          ? JSON.parse(readFileSync(file, "utf8"))
          : {});
      if (input.op === "get")
        return Object.hasOwn(data, input.key) ? data[input.key] : null;
      const next = { ...data };
      if (input.op === "put") next[input.key] = input.value;
      else delete next[input.key];
      if (Buffer.byteLength(JSON.stringify(next)) > 65536)
        throw Error("Storage quota exceeded");
      if (!preview) atomicWrite(file, next);
      this.memory.set(e.scope, next);
      return;
    }
    if (e.mode !== "editor") throw Error("Editor only");
    if (input.op === "set" || input.op === "reset") {
      opt.update(input.op === "set" ? input.patch : null);
      return e.current().settings;
    }
    if (input.op === "action") {
      this.action(e.scope, input.id);
      return;
    }
    const field = fields(opt.info.schema).find((f) => f.id === input.id);
    if (!field || !["image", "video", "audio"].includes(field.type))
      throw Error("Missing asset field");
    if (this.rate(e.scope + ":pick", 1))
      this.notify({ scope: e.scope, pick: input.id });
  }
  launch(port: number, opt: Launch) {
    const { mode, scope, info, files, assets, current, demo } = opt;
    const grants = mode === "editor" ? [] : info.grants;
    const frame = this.host.issue(port, {
      files,
      assets,
      entry: opt.entry ?? info.manifest.entry,
      layout: () => current().layout,
      connect: (ws) => {
        const e = this.entries.get(frame.id);
        if (!e) {
          ws.terminate();
          return;
        }
        e.clients.add(ws);
        this.expires.set(ws, performance.now() + 15000);
        ws.on("close", () => e.clients.delete(ws));
        const i = current();
        const data: Record<string, unknown> = { settings: i.settings };
        if (mode !== "editor") {
          if (!demo) Object.assign(data, this.hub.read(grants, i.timer));
          else
            for (const scenario of [
              "Track",
              "Timer",
              "Stream",
              "Scene",
            ] as const) {
              const [k, v] = simulate(scenario);
              if (grants.includes((k + ".read") as Permission)) data[k] = v;
            }
        }
        send(ws, {
          init: {
            instanceId: createHash("sha256")
              .update(i.id)
              .digest("hex")
              .slice(0, 24),
            mode,
            permissions: grants,
          },
          data,
          assets: i.assets,
        });
        ws.on("message", (raw, binary) => {
          if (
            binary ||
            !this.rate(scope + ":" + mode, 90) ||
            !this.entries.has(frame.id)
          ) {
            ws.close(1008);
            return;
          }
          let request: number | undefined;
          try {
            const input = sdkRequest.parse(JSON.parse(raw.toString()));
            if (input.op === "heartbeat") {
              this.expires.set(
                ws,
                performance.now() + (input.hidden ? 90000 : 15000),
              );
              return;
            }
            if ("request" in input) request = input.request;
            const result = this.operation(input, e, opt);
            if (request) send(ws, { request, result });
          } catch (err) {
            if (request)
              send(ws, {
                request,
                error:
                  err instanceof Error &&
                  /^(Invalid setting:|Missing asset field|Storage denied|Storage quota exceeded|Editor only|Settings too large)/.test(
                    err.message,
                  )
                    ? err.message.slice(0, 160)
                    : "Invalid SDK call",
              });
            else ws.close(1008);
          }
        });
      },
    });
    this.entries.set(frame.id, {
      scope,
      frame,
      current,
      mode,
      grants,
      demo,
      clients: new Set(),
      last: new Map(),
    });
    return frame;
  }
}
