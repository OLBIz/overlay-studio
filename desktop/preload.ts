import { contextBridge, ipcRenderer } from "electron";
import type { Bridge, Studio } from "../shared/model";
const api: Bridge = {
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
