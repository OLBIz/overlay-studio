import { applyLanguage, t } from "../shared/i18n";
import { create } from "zustand";
import type { Studio, Action, Item } from "../shared/model";
export type Page =
  | "Creator Studio"
  | "Developer Center"
  | "Community"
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
  toastError?: boolean;
  collapsed: boolean;
  back?: Page;
  positions?: Partial<Record<Page, number>>;
};
export const useStudio = create<State>(() => ({
  page: "Overview",
  collapsed: localStorage.getItem("compact") === "true",
}));
export const set = useStudio.setState;
// Preserve view context during navigation, never include it in a widget or package.
export const views = {
  library: { query: "", category: "All" },
  mine: { query: "", sort: 0 },
  docs: { chapter: 0, query: "", file: "OVERLAY_DEVELOPER_GUIDE.md" },
};
export function updateStudio(studio: Studio) {
  applyLanguage(studio.language);
  document.documentElement.lang = studio.language;
  document.documentElement.dataset.theme = studio.theme;
  set({
    studio,
    ...(useStudio.getState().studio?.language !== studio.language
      ? { toast: undefined }
      : {}),
  });
}
export function recent(key: string): string[] {
  try {
    const a = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(a) ? a.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function remember(key: string, id: string) {
  localStorage.setItem(
    key,
    JSON.stringify([id, ...recent(key).filter((x) => x !== id)].slice(0, 100)),
  );
}
export function go(page: Page, id?: string) {
  const prev = useStudio.getState();
  if ((page === "Editor" || page === "Community") && id)
    remember("instances", id);
  const back =
    prev.page === "Editor" || prev.page === "Community" ? prev.back : prev.page;
  const positions = {
    ...prev.positions,
    [prev.page]: document.querySelector(".viewport")?.scrollTop ?? 0,
  };
  set({ page, id, dialog: undefined, back, positions });
}
export function returnToList() {
  go(useStudio.getState().back ?? "My Overlays");
}
export const modal = (dialog?: Dialog) => set({ dialog, toast: undefined });
let timer: number;
export function toast(text: string, toastError = false) {
  set({ toast: t(text), toastError });
  clearTimeout(timer);
  timer = window.setTimeout(() => set({ toast: undefined }), 3200);
}
export async function send(a: Action, success?: string) {
  try {
    const studio = await window.studio.send(a);
    if (a.type === "duplicate") remember("instances", studio.items[0].id);
    updateStudio(studio);
    if (success) toast(success);
    return studio;
  } catch (e) {
    toast(
      String(e).split("Error: ").pop()?.slice(0, 170) || "Action failed",
      true,
    );
  }
}
export const copy = (id: string) =>
  send({ type: "copy", id }, "OBS URL copied to clipboard");
