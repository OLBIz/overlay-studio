import { create } from "zustand";
import { language } from "../../shared/i18n";
import { go, toast, remember } from "../state";
import type { Command, Reply } from "../../creator/api";
import type {
  Catalog,
  Instance,
  Project,
  Review,
} from "../../creator/contracts";
export const tr = (en: string, ru: string) => (language === "ru" ? ru : en);
type Draft = {
  id: string;
  files: Project;
  review?: Review;
  issue?: string;
  version: number;
  dirty: boolean;
};
type State = {
  catalog: Catalog;
  draft?: Draft;
  sample?: Instance;
  saving?: Record<string, "saving" | "saved" | "failed">;
  busy: boolean;
  reviewing?: Review;
  live?: string[];
};
export const useCreator = create<State>(() => ({
  catalog: { packages: [], instances: [], drafts: [], warning: "" },
  busy: false,
}));
export const update = useCreator.setState;
export const problem = (err: unknown) =>
  toast(String(err).split("Error: ").pop()!.slice(0, 240), true);
export async function run(cmd: Command): Promise<Reply> {
  const scope = cmd.op === "patch" ? cmd.scope : "";
  const mark = (status: "saving" | "saved" | "failed") => {
    if (scope) update((s) => ({ saving: { ...s.saving, [scope]: status } }));
  };
  mark("saving");
  try {
    const reply = await window.creator.run(cmd);
    mark("saved");
    if (reply.catalog) update({ catalog: reply.catalog });
    if (reply.item) syncItem(reply.item);
    return reply;
  } catch (err) {
    mark("failed");
    problem(err);
    return {};
  }
}
export function syncItem(item: Instance) {
  const { draft, catalog } = useCreator.getState();
  if (draft?.id === item.id) update({ sample: item });
  else
    update({
      catalog: {
        ...catalog,
        instances: catalog.instances.map((i) => (i.id === item.id ? item : i)),
      },
    });
}
export const refresh = () => run({ op: "list" });
let timer: number | undefined;
let saving: Promise<void> | undefined;
export function edit(files: Project) {
  const { draft } = useCreator.getState();
  if (!draft) return;
  update({ draft: { ...draft, files, dirty: true } });
  clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), 700);
}
export async function flush(): Promise<boolean> {
  clearTimeout(timer);
  if (saving) await saving;
  const d = useCreator.getState().draft;
  if (!d?.dirty) return true;
  let ok = false;
  saving = (async () => {
    const result = await run({ op: "draft", id: d.id, files: d.files });
    if (!result.id) return;
    ok = true;
    const now = useCreator.getState().draft;
    if (now?.id === d.id)
      update({
        draft: {
          ...now,
          dirty: now.files !== d.files,
          version: d.version + 1,
          review: result.review,
          issue: result.issue,
        },
        live: undefined,
      });
  })();
  await saving;
  saving = undefined;
  return ok;
}
export async function openProject(
  cmd: Extract<Command, { op: "open" }> | Project,
  review = false,
) {
  if (useCreator.getState().busy || !(await flush())) return;
  update({ busy: true });
  try {
    let r: Reply;
    if (typeof cmd.op === "string" && cmd.op === "open")
      r = await run(cmd as Extract<Command, { op: "open" }>);
    else {
      const files = cmd as Project;
      r = {
        ...(await run({ op: "draft", id: crypto.randomUUID(), files })),
        files,
      };
    }
    if (!r.files || !r.id) return;
    update({
      draft: {
        id: r.id,
        files: r.files,
        review: r.review,
        issue: r.issue,
        dirty: false,
        version: 0,
      },
      live: undefined,
      reviewing: review ? r.review : undefined,
      sample: r.item,
    });
    await refresh();
    remember("projects", r.id);
    go("Creator Studio");
  } finally {
    update({ busy: false });
  }
}
export async function importProject(
  kind: "package" | "folder" | File[],
  review = true,
) {
  try {
    const { files } =
      typeof kind === "string"
        ? await run({ op: "import", kind })
        : await window.creator.drop(kind);
    if (files) await openProject(files, review);
  } catch (e) {
    problem(e);
  }
}
export function binary(text: string) {
  const bytes = new TextEncoder().encode(text);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768)
    raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(raw);
}
export const utf = (text: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
