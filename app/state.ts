import { applyLanguage, t } from "../shared/i18n";
import { create } from "zustand";
import type { Studio, Action, Item } from "../shared/model";
export type Page =
  | "Overview"
  | "Widget Library"
  | "My Overlays"
  | "Connections"
  | "Settings"
  | "Editor";
export type Dialog =
  | { type: "guide" }
  | { type: "create"; kind: Item["kind"] }
  | { type: "rename" | "delete" | "preview"; item: Item };
type State = {
  studio?: Studio;
  page: Page;
  id?: string;
  dialog?: Dialog;
  toast?: string;
  collapsed: boolean;
};
export const useStudio = create<State>(() => ({
  page: "Overview",
  collapsed: false,
}));
export const set = useStudio.setState;
export function updateStudio(studio: Studio) {
  applyLanguage(studio.language);
  document.documentElement.lang = studio.language;
  document.documentElement.dataset.theme = studio.theme;
  set({ studio });
}
export const go = (page: Page, id?: string) =>
  set({ page, id, dialog: undefined });
export const modal = (dialog?: Dialog) => set({ dialog, toast: undefined });
let timer: number;
export function toast(text: string) {
  set({ toast: t(text) });
  clearTimeout(timer);
  timer = window.setTimeout(() => set({ toast: undefined }), 3200);
}
export async function send(a: Action, success?: string) {
  try {
    const studio = await window.studio.send(a);
    updateStudio(studio);
    if (success) toast(success);
    return studio;
  } catch (e) {
    toast(String(e).split("Error: ").pop()?.slice(0, 170) || "Action failed");
  }
}
export const copy = (id: string) =>
  send({ type: "copy", id }, "OBS URL copied to clipboard");
