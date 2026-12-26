import type { CreatorAPI, Command } from "../creator/api";
import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { Bridge, Studio } from "../shared/model";
// Set the palette before first paint, without inline script or extra IPC.
const applyPalette = () => {
  if (!document.documentElement) return;
  document.documentElement.dataset.theme = process.argv.includes(
    "--studio-theme=light",
  )
    ? "light"
    : "dark";
  startup.disconnect();
};
const startup = new MutationObserver(applyPalette);
startup.observe(document, { childList: true });
applyPalette();
const api: Bridge = {
  clock: (id, cmd) => ipcRenderer.invoke("clock", id, cmd),
  obs: (id, req) => ipcRenderer.invoke("obs", id, req),
  cue: (fn) => {
    const listener = (_: unknown, cue: Parameters<typeof fn>[0]) => fn(cue);
    ipcRenderer.on("cue", listener);
    return () => ipcRenderer.off("cue", listener);
  },
  chat: (fn) => {
    const listener = (_: unknown, ...args: Parameters<typeof fn>) =>
      fn(...args);
    ipcRenderer.on("chat", listener);
    return () => ipcRenderer.off("chat", listener);
  },
  activity: (fn) => {
    const listener = (_: unknown, ...args: Parameters<typeof fn>) =>
      fn(...args);
    ipcRenderer.on("activity", listener);
    return () => ipcRenderer.off("activity", listener);
  },
  importSound: () => ipcRenderer.invoke("importSound"),
  sound: (file) => ipcRenderer.invoke("sound", file),
  rhythm: (fn) => {
    const listener = (_: unknown, levels: number[], personal: boolean) =>
      fn(levels, personal);
    ipcRenderer.on("rhythm", listener);
    return () => ipcRenderer.off("rhythm", listener);
  },
  send: (action) => ipcRenderer.invoke("studio", action),
  watch: (fn) => {
    const listener = (_: unknown, data: Studio) => fn(data);
    ipcRenderer.on("state", listener);
    return () => ipcRenderer.off("state", listener);
  },
};
contextBridge.exposeInMainWorld("studio", api);
const creator: CreatorAPI = {
  run: (cmd: Command) => {
    if (cmd.op === "import" && cmd.kind === "drop")
      throw Error("Use a file drop");
    return ipcRenderer.invoke("creator", cmd);
  },
  drop: (files) =>
    ipcRenderer.invoke("creator", {
      op: "import",
      kind: "drop",
      paths: files.map((f) => webUtils.getPathForFile(f)),
    }),
  watch: (fn) => {
    const listen = (_: unknown, notice: Parameters<typeof fn>[0]) => fn(notice);
    ipcRenderer.on("creator-notice", listen);
    return () => ipcRenderer.off("creator-notice", listen);
  },
};
contextBridge.exposeInMainWorld("creator", creator);
