import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ShieldCheck,
  X,
  FileArchive,
  FolderOpen,
  Plus,
  ChevronRight,
  CodeXml,
} from "lucide-react";
import { Toggle } from "../Preview";
import { toast, go, views } from "../state";
import type { Permission, Review } from "../../creator/contracts";
import { examples } from "../../creator/api";
import {
  run,
  tr,
  update,
  useCreator,
  openProject,
  importProject,
  flush,
  refresh,
} from "./state";
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog aria-label={title} ref={ref} className="cr-dialog" onCancel={close}>
      <div className="dialog-content">
        <button
          className="icon close"
          aria-label={tr("Close dialog", "Закрыть окно")}
          onClick={close}
        >
          <X />
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
export function Permissions({
  review,
  kind,
  close,
}: {
  review: Review;
  kind: "manage" | "live" | "install";
  close: () => void;
}) {
  const { manifest: m } = review;
  const old = useCreator((s) =>
    s.catalog.packages.find((p) => p.manifest.id === m.id),
  );
  const [grants, set] = useState<Permission[]>(
    kind === "manage" ? (old?.grants ?? []) : [],
  );
  const [busy, wait] = useState(false);
  const draft = useCreator((s) => s.draft);
  const [error, fail] = useState("");
  const title =
    kind === "manage"
      ? tr("Permissions", "Разрешения")
      : kind === "live"
        ? tr("Live preview", "Данные эфира")
        : old
          ? tr("Update package", "Обновить пакет")
          : tr("Install package", "Установить пакет");
  const names: Record<Permission, string> = {
    "music.read": tr("Current track and cover", "Текущий трек и обложка"),
    "chat.read": tr("Twitch chat", "Чат Twitch"),
    "events.read": tr("Twitch activity", "События Twitch"),
    "timer.read": tr("Countdown state", "Состояние таймера"),
    "obs.read": tr("OBS connection and scene", "Подключение и сцена OBS"),
    "stream.read": tr("Stream and viewer count", "Трансляция и зрители"),
    storage: tr("Local widget storage", "Хранилище виджета"),
  };
  async function confirm() {
    wait(true);
    fail("");
    try {
      if (kind === "live") update({ live: grants });
      else {
        const cmd =
          kind === "manage"
            ? { op: "manage" as const, packageId: m.id, grants }
            : {
                op: "install" as const,
                id: draft!.id,
                expected: old?.revision,
                grants,
              };
        if (kind === "install" && draft?.dirty)
          throw Error(
            tr(
              "Save and review the new manifest",
              "Сохраните и проверьте новую версию",
            ),
          );
        const { catalog } = await window.creator.run(cmd);
        update({ catalog });
        if (kind === "install") {
          views.library = { query: "", category: "Community" };
          go("Widget Library");
          toast(tr("Package installed", "Пакет установлен"));
        }
      }
      close();
    } catch (e) {
      fail(String(e).slice(0, 320));
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog title={title} close={close}>
      <div className="cr-line">
        <ShieldCheck />
        <b>{m.name}</b>
        <small>
          {old && kind === "install" ? old.manifest.version + " → " : ""}
          {m.version}
        </small>
      </div>
      <p>
        {m.author ?? tr("Unknown author", "Неизвестный автор")} · {m.id}
      </p>
      {kind === "install" && old && (
        <p className="warn">
          {tr(
            "This ID is installed. Replacing it updates all instances. Check the author and version.",
            "Этот ID уже установлен. Замена обновит все экземпляры. Проверьте автора и версию.",
          )}
        </p>
      )}
      <p>
        {tr(
          "Third-party code. Only allow the data you want to share.",
          "Сторонний код. Выберите данные, к которым хотите дать доступ.",
        )}
      </p>
      {m.permissions.map((p) => (
        <div className="prop" key={p}>
          <span>
            {names[p]}
            <small className="block">{p}</small>
          </span>
          <Toggle
            label={p}
            value={grants.includes(p)}
            onChange={(v) =>
              set(v ? [...grants, p] : grants.filter((g) => g !== p))
            }
          />
        </div>
      ))}
      {!m.permissions.length && (
        <p>{tr("No permissions requested", "Разрешения не запрошены")}</p>
      )}
      {review.warnings?.map((w, i) => (
        <p key={i} className="warn">
          {w}
        </p>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="cr-line mt-5 justify-end">
        <button className="btn" onClick={close}>
          {tr("Cancel", "Отмена")}
        </button>
        <button className="btn primary" onClick={confirm} disabled={busy}>
          {kind === "manage" ? tr("Save", "Сохранить") : title}
        </button>
      </div>
    </Dialog>
  );
}
export function ImportButtons() {
  return (
    <>
      <button className="btn" onClick={() => importProject("folder")}>
        <FolderOpen />
        {tr("Folder", "Папка")}
      </button>
      <button className="btn" onClick={() => importProject("package")}>
        <FileArchive />
        {tr("Import", "Импорт")}
      </button>
    </>
  );
}
import clock from "../../examples/clock/preview.png";
import retro from "../../examples/retro/preview.png";
import pet from "../../examples/pet/preview.png";
import motion from "../../examples/motion/preview.png";
import timer from "../../examples/timer/preview.png";
const covers = [clock, retro, pet, motion, timer];
export function Examples() {
  return (
    <div className="cr-examples">
      {examples.slice(1).map((name, i) => (
        <button
          className="panel"
          key={name}
          onClick={() => openProject({ op: "open", example: i + 1 })}
        >
          <span className={"cr-art art-" + i}>
            <img alt="" src={covers[i]} />
          </span>
          <b>{name}</b>
          <small>
            {
              [
                "HTML · Native",
                "Music · SVG",
                "Chat · Events",
                "Hybrid · Bézier",
                "Timer · Presets",
              ][i]
            }
          </small>
        </button>
      ))}
    </div>
  );
}
export function Start() {
  const { catalog, busy } = useCreator();
  const [remove, setRemove] = useState("");
  return (
    <div
      className="page cr-start"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void importProject(Array.from(e.dataTransfer.files), false);
      }}
    >
      <header className="page-head">
        <div>
          <h1>Creator Studio</h1>
          <p>
            {tr(
              "Build a widget or drop a project here.",
              "Создайте виджет или перетащите проект сюда.",
            )}
          </p>
        </div>
        <div className="cr-line">
          <ImportButtons />
          <button
            disabled={busy}
            className="btn primary"
            onClick={() => openProject({ op: "open" })}
          >
            <Plus />
            {tr("New project", "Новый проект")}
          </button>
        </div>
      </header>
      <div className="row-head">
        <h2>{tr("Start from an example", "Открыть пример")}</h2>
        <button className="link" onClick={() => go("Developer Center")}>
          Developer Center
          <ChevronRight />
        </button>
      </div>
      <Examples />
      <h2>{tr("Local drafts", "Локальные черновики")}</h2>
      {!catalog.drafts.length && (
        <p>
          {tr(
            "Your saved projects will appear here.",
            "Здесь появятся сохранённые проекты.",
          )}
        </p>
      )}
      {catalog.drafts.map((d) => (
        <div className="cr-line draft-row" key={d.id}>
          <button
            className="cr-line flex-1"
            onClick={() => openProject({ op: "open", id: d.id })}
          >
            <CodeXml />
            <span className="truncate">{d.name}</span>
            <ChevronRight />
          </button>
          <button
            className="icon"
            title={tr("Delete draft", "Удалить черновик")}
            onClick={() => setRemove(d.id)}
          >
            <X />
          </button>
        </div>
      ))}
      {remove && (
        <Dialog
          title={tr("Delete draft?", "Удалить черновик?")}
          close={() => setRemove("")}
        >
          <button
            className="btn remove"
            onClick={async () => {
              await run({ op: "forget", id: remove });
              setRemove("");
            }}
          >
            {tr("Delete", "Удалить")}
          </button>
        </Dialog>
      )}
    </div>
  );
}
export async function leave() {
  if (await flush()) {
    update({ draft: undefined, sample: undefined });
    await refresh();
  }
}
