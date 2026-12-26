// Bundled separately. This module runs entirely in the untrusted guest.
const base = new URL("./", (document.currentScript as HTMLScriptElement).src);
const socket = new WebSocket(base.href.replace(/^http:/, "ws:") + "socket");
const state: Record<string, unknown> = {};
type Callback = (payload: unknown) => void;
const listeners = new Map<string, Set<Callback>>();
const pending = new Map<
  number,
  { resolve: Callback; reject: (reason: Error) => void }
>();
let ready = false,
  seq = 0;
const runtime = {
  sdkVersion: "1.0",
  mode: "loading",
  connected: false,
  instanceId: "",
  permissions: [] as string[],
  assets: {} as Record<string, string>,
};
const on = (name: string, fn: Callback) => {
  const group = listeners.get(name) ?? new Set();
  group.add(fn);
  listeners.set(name, group);
  return () => {
    group.delete(fn);
  };
};
function emit(name: string, payload: unknown) {
  for (const fn of listeners.get(name) ?? []) {
    try {
      fn(structuredClone(payload));
    } catch (e) {
      console.error(e);
    }
  }
}
function send(message: unknown) {
  if (socket.readyState === 1) socket.send(JSON.stringify(message));
}
function call(op: string, input: object = {}) {
  return new Promise<unknown>((resolve, reject) => {
    if (!runtime.connected || pending.size >= 32) {
      reject(Error("SDK unavailable"));
      return;
    }
    const request = ++seq;
    const timer = setTimeout(() => {
      pending.delete(request);
      reject(Error("SDK timeout"));
    }, 10000);
    pending.set(request, {
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    try {
      send({ op, request, ...input });
    } catch (e) {
      pending.delete(request);
      clearTimeout(timer);
      reject(e);
    }
  });
}
const logs: object[] = [];
let count = 0;
setInterval(() => {
  count = 0;
}, 1000);
function log(level: string, args: unknown[], file?: string, line?: number) {
  if (++count > 30) return;
  const message = {
    op: "log",
    level,
    text: args
      .map((v) => {
        try {
          return typeof v === "object" && !(v instanceof Error)
            ? JSON.stringify(v)
            : String(v);
        } catch {
          return "[object]";
        }
      })
      .join(" ")
      .slice(0, 1200),
    file: file?.startsWith(base.href)
      ? decodeURIComponent(file.slice(base.href.length)).slice(0, 200)
      : undefined,
    line,
  };
  if (ready) send(message);
  else if (logs.length < 40) logs.push(message);
}
for (const level of ["log", "warn", "error"] as const) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    log(level, args);
    original(...args);
  };
}
addEventListener(
  "error",
  (event: Event) => {
    if (event instanceof ErrorEvent)
      log("error", [event.message], event.filename, event.lineno);
    else if (event.target instanceof Element)
      log("error", [
        "Resource unavailable",
        event.target.getAttribute("src") ?? event.target.getAttribute("href"),
      ]);
  },
  true,
);
addEventListener("unhandledrejection", (e) => log("error", [e.reason]));
addEventListener("securitypolicyviolation", (e) =>
  log("warn", ["Blocked", e.violatedDirective]),
);
function topic(name: string, required = true) {
  const allowed = () =>
    !required || runtime.permissions.includes(name + ".read");
  return {
    getCurrent: async () => {
      if (!ready) await new Promise((resolve) => on("ready", resolve));
      if (!allowed()) throw Error("Permission denied: " + name);
      return structuredClone(state[name] ?? null);
    },
    onChange: (fn: Callback) => {
      if (ready && !allowed()) console.warn("Permission denied: " + name);
      return on(name, fn);
    },
  };
}
const api = {
  runtime: {
    get sdkVersion() {
      return runtime.sdkVersion;
    },
    get mode() {
      return runtime.mode;
    },
    get connected() {
      return runtime.connected;
    },
    get instanceId() {
      return runtime.instanceId;
    },
    get permissions() {
      return [...runtime.permissions];
    },
    onConnection: (fn: Callback) => on("connection", fn),
  },
  onReady: (fn: Callback) => {
    if (ready) {
      queueMicrotask(() => fn(undefined));
      return () => {};
    }
    return on("ready", fn);
  },
  music: topic("music"),
  timer: topic("timer"),
  obs: topic("obs"),
  stream: topic("stream"),
  chat: {
    ...topic("chat"),
    onMessage: (fn: Callback) => on("message", fn),
    onDelete: (fn: Callback) => on("remove", fn),
    onClear: (fn: Callback) => on("clear", fn),
    onRemoveUser: (fn: Callback) => on("removeUser", fn),
    onStatus: (fn: Callback) => on("chatStatus", fn),
  },
  events: {
    ...topic("events"),
    onEvent: (fn: Callback) => on("events", fn),
    onStatus: (fn: Callback) => on("eventsStatus", fn),
  },
  settings: {
    ...topic("settings", false),
    set: (patch: object) => call("set", { patch }),
    reset: () => call("reset"),
    onAction: (fn: Callback) => on("action", fn),
  },
  editor: {
    action: (id: string) => call("action", { id }),
    pickAsset: (id: string) => call("pick", { id }),
  },
  storage: {
    get: (key: string) => call("get", { key }),
    set: (key: string, value: unknown) => call("put", { key, value }),
    remove: (key: string) => call("remove", { key }),
  },
  assets: {
    url: (path: string) => {
      if (!path) return "";
      if (path.startsWith("@instance/")) {
        const value = runtime.assets[path.slice(10)];
        if (!value) return "";
        path = "@instance/" + value;
      }
      const result = new URL(
        path.split("/").map(encodeURIComponent).join("/"),
        base,
      );
      if (!result.href.startsWith(base.href)) throw Error("Invalid asset path");
      return result.href;
    },
  },
};
Object.defineProperty(window, "Overlay", { value: api });
socket.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.request) {
    const task = pending.get(msg.request);
    pending.delete(msg.request);
    if (msg.error) {
      console.warn(msg.error);
      task?.reject(Error(msg.error));
    } else task?.resolve(msg.result);
    return;
  }
  if (msg.init) Object.assign(runtime, msg.init, { connected: true });
  if (msg.assets) runtime.assets = msg.assets;
  for (const [name, v] of Object.entries(msg.data ?? {})) {
    state[name] = v;
    emit(name, v);
    if (name === "chat" && v) {
      const ev = v as {
        type: string;
        message?: unknown;
        id?: string;
        userId?: string;
      };
      emit(ev.type, ev.message ?? ev.id ?? ev.userId);
    }
  }
  if (msg.init) {
    const signalReady = () => {
      ready = true;
      emit("ready", undefined);
      listeners.delete("ready");
      emit("connection", true);
      for (const entry of logs.splice(0)) send(entry);
      for (const name of ["chat", "music", "events", "timer", "stream", "obs"])
        if (
          listeners.get(name)?.size &&
          !runtime.permissions.includes(name + ".read")
        )
          console.warn("Permission denied: " + name);
    };
    if (document.readyState === "loading")
      document.addEventListener("DOMContentLoaded", signalReady, {
        once: true,
      });
    else signalReady();
  }
};
socket.onclose = () => {
  runtime.connected = false;
  emit("connection", false);
  for (const task of pending.values()) task.reject(Error("Disconnected"));
  pending.clear();
};
addEventListener(
  "pagehide",
  () => {
    socket.close();
    listeners.clear();
  },
  { once: true },
);
const heartbeat = () => send({ op: "heartbeat", hidden: document.hidden });
document.addEventListener("visibilitychange", heartbeat);
setInterval(heartbeat, 1500);
export {};
