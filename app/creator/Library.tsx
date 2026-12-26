import { useEffect, useRef, useState } from "react";
import {
  Box,
  ShieldCheck,
  Plus,
  Trash2,
  Copy,
  CopyPlus,
  ArrowLeft,
  CodeXml,
  ExternalLink,
  Download,
  Upload,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  useCreator,
  tr,
  run,
  openProject,
  importProject,
  syncItem,
  refresh,
  flush,
} from "./state";
import { Dialog, Permissions, ImportButtons } from "./Shared";
import { SettingsPanel, Surface } from "./Settings";
import { Choice } from "../Controls";
import { Toggle } from "../Preview";
import { Row, slider } from "../SettingFields";
import { InspectorResize, Zoom } from "../System";
import { go, toast, useStudio, returnToList } from "../state";
import { sourceURL } from "../../creator/api";
import type { Info, Instance, Layout } from "../../creator/contracts";

export function CreatorBridge() {
  const [pick, setPick] = useState<{ scope: string; field: string }>();
  const port = useStudio((s) => s.studio?.port);
  useEffect(() => {
    void refresh();
    const off = window.creator.watch((n) => {
      if (n.item) syncItem(n.item);
      if (n.pick && n.scope) setPick({ scope: n.scope, field: n.pick });
    });
    const unsubscribe = useStudio.subscribe((state, before) => {
      if (state.page !== before.page && before.page === "Creator Studio")
        void flush();
    });
    return () => {
      off();
      unsubscribe();
    };
  }, [port]);
  if (!pick) return null;
  return (
    <Dialog
      title={tr("Choose a local asset?", "Выбрать локальный ресурс?")}
      close={() => setPick(undefined)}
    >
      <p>
        {tr("Request from custom editor", "Запрос панели автора")} ·{" "}
        {pick.field}
      </p>
      <button
        className="btn primary mt-4"
        onClick={() => {
          void run({ op: "asset", ...pick });
          setPick(undefined);
        }}
      >
        {tr("Choose file", "Выбрать файл")}
      </button>
    </Dialog>
  );
}
export function CommunityTools() {
  return (
    <div
      className="cr-line cr-tools"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void importProject(Array.from(e.dataTransfer.files));
      }}
    >
      <button className="link mr-auto" onClick={() => go("Creator Studio")}>
        <CodeXml />
        Creator Studio
      </button>
      <ImportButtons />
    </div>
  );
}
export function useMatches(search: string, category: string) {
  const all = useCreator((s) => s.catalog.packages);
  return all.filter(
    ({ manifest: m }) =>
      ["All", "Community"].includes(category) &&
      [m.name, m.author, m.description, m.id]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
}
export function CommunityCard({ info }: { info: Info }) {
  const { manifest: m } = info;
  const [dialog, show] = useState("");
  const close = () => show("");
  return (
    <article className="panel cr-card">
      <div className="stage">
        {info.preview ? (
          <img alt="" src={info.preview} loading="lazy" />
        ) : (
          <Box />
        )}
        <span className="badge">
          {tr("Community", "Сообщество")} · v{m.version}
        </span>
      </div>
      <footer>
        <div>
          <h3>{m.name}</h3>
          <p>{m.description}</p>
          <small>
            {m.author ?? m.id} · {m.sdkVersion ? "SDK 1.0" : "HTML"}
          </small>
        </div>
        <button
          className="btn primary"
          onClick={async () => {
            const { id } = await run({ op: "create", packageId: m.id });
            if (id) go("Community", id);
          }}
        >
          <Plus />
          {tr("Add overlay", "Добавить")}
        </button>
      </footer>
      <div className="cr-line">
        <button className="link" onClick={() => show("manage")}>
          <ShieldCheck />
          {tr("Permissions", "Разрешения")} {info.grants.length}/
          {m.permissions.length}
        </button>
        <button
          className="icon ml-auto"
          title="Creator Studio"
          onClick={() => openProject({ op: "open", packageId: m.id })}
        >
          <CodeXml />
        </button>
        <button
          className="icon"
          title={tr("Update from package", "Обновить из пакета")}
          onClick={() => importProject("package")}
        >
          <RefreshCw />
        </button>
        <button
          title={tr("Uninstall", "Удалить пакет")}
          className="icon danger"
          onClick={() => show("remove")}
        >
          <Trash2 />
        </button>
      </div>
      {dialog === "manage" && (
        <Permissions review={info} kind="manage" close={close} />
      )}
      {dialog === "remove" && (
        <Dialog
          title={tr("Uninstall package?", "Удалить пакет?")}
          close={close}
        >
          <p>
            {m.name} ·{" "}
            {tr(
              "Remove its overlays first.",
              "Сначала удалите его экземпляры.",
            )}
          </p>
          <button
            className="btn remove mt-4"
            onClick={async () => {
              close();
              await run({ op: "manage", packageId: m.id });
            }}
          >
            {tr("Uninstall", "Удалить пакет")}
          </button>
        </Dialog>
      )}
    </article>
  );
}
export async function itemCmd(
  id: string,
  action:
    | "copy"
    | "delete"
    | "duplicate"
    | "reset"
    | "open"
    | "toggle"
    | "import"
    | "export",
  withAssets?: boolean,
) {
  const result = await run({ op: "item", id, action, withAssets });
  if (action === "copy" && result.success)
    toast(tr("OBS URL copied", "Адрес OBS скопирован"));
  if (action === "duplicate" && result.id) go("Community", result.id);
  if (action === "delete" && result.catalog) go("My Overlays");
}
export function CommunityEditor() {
  const id = useStudio((s) => s.id);
  const { instances, packages } = useCreator((s) => s.catalog);
  const item = instances.find((i) => i.id === id);
  const info = packages.find((p) => p.manifest.id === item?.packageId);
  return item && info ? (
    <InstanceEditor item={item} info={info} />
  ) : (
    <p className="page">{tr("Widget unavailable", "Виджет недоступен")}</p>
  );
}
function InstanceEditor({ item, info }: { item: Instance; info: Info }) {
  const { id, layout } = item;
  const saved = useCreator((c) => c.saving?.[id]);
  const [magnify, magnification] = useState(0),
    [bg, background] = useState("Checkerboard");
  const studio = useStudio((s) => s.studio!);
  const [dialog, ask] = useState(""),
    [preset, select] = useState(""),
    [removePreset, remove] = useState(""),
    [assets, include] = useState(false),
    [reload, restart] = useState(0);
  const tasks = useRef<number>(0);
  const pending = useRef<Layout | undefined>(undefined);
  const timers = studio.items.filter(
    (i) => i.kind === "countdown" && i.enabled,
  );
  const labels = timers.map((t, i) => String(i + 1) + ". " + t.name);
  const close = () => ask("");
  function save() {
    tasks.current = 0;
    if (pending.current)
      void run({ op: "patch", scope: id, layout: pending.current });
    pending.current = undefined;
  }
  useEffect(
    () => () => {
      clearTimeout(tasks.current);
      save();
    },
    [id],
  );
  function resize(patch: Partial<Layout>) {
    const next = { ...layout, ...patch };
    syncItem({ ...item, layout: next });
    pending.current = next;
    if (!tasks.current) tasks.current = window.setTimeout(save, 40);
  }
  return (
    <div className="cr-instance">
      <div className="cr-line cr-top">
        <button
          className="icon"
          title={tr("Back", "Назад")}
          onClick={returnToList}
        >
          <ArrowLeft />
        </button>
        <input
          key={item.name}
          className="field mr-auto"
          aria-label="Overlay name"
          defaultValue={item.name}
          maxLength={120}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            if (e.target.value.trim())
              void run({ op: "patch", scope: id, name: e.target.value });
            else e.target.value = item.name;
          }}
        />
        <small role="status" className={saved === "failed" ? "error" : "saved"}>
          {saved === "saving"
            ? tr("Saving…", "Сохранение…")
            : saved === "failed"
              ? tr("Save failed", "Ошибка сохранения")
              : tr("Saved", "Сохранено")}
        </small>
        <Toggle
          label={tr("Enable", "Включить")}
          value={item.enabled}
          onChange={async () => {
            await itemCmd(id, "toggle");
            restart((r) => r + 1);
          }}
        />
        <button
          className="icon"
          title={tr("Duplicate", "Дублировать")}
          onClick={() => itemCmd(id, "duplicate")}
        >
          <CopyPlus />
        </button>
        <button
          className="icon danger"
          title={tr("Delete", "Удалить")}
          onClick={() => ask("delete")}
        >
          <Trash2 />
        </button>
        <button
          className="btn primary"
          disabled={!studio.status.online}
          onClick={() => itemCmd(id, "copy")}
        >
          <Copy />
          {tr("Copy OBS URL", "Копировать ссылку OBS")}
        </button>
      </div>
      <div className="cr-instance-grid">
        <div className="cr-live">
          <div className="cr-line">
            <b>{info.manifest.name}</b>
            <small>
              {tr("Community", "Сообщество")} · {info.manifest.version}
            </small>
            <button
              className="icon ml-auto"
              title={tr("Reload", "Перезапустить")}
              onClick={() => restart((r) => r + 1)}
            >
              <RefreshCw />
            </button>
          </div>
          <div className="community-stage" data-bg={bg}>
            <Surface
              zoom={magnify}
              scope={id}
              layout={layout}
              version={info.revision + reload}
            />
            <Zoom value={magnify} set={magnification} />
          </div>
          <div className="cr-line">
            <Choice
              label={tr("Preview background", "Фон предпросмотра")}
              options={["Checkerboard", "Light", "Dark"]}
              value={bg}
              onChange={background}
            />
            <small>
              OBS · {layout.width} × {layout.height}
            </small>
            {!item.enabled && (
              <small>{tr("Disabled in OBS", "Отключено в OBS")}</small>
            )}
          </div>
          <div className="cr-line">
            <code>{sourceURL(studio.port, id)}</code>
            <button
              className="icon"
              title={tr("Open browser", "Открыть в браузере")}
              onClick={() => itemCmd(id, "open")}
            >
              <ExternalLink />
            </button>
          </div>
          <div className="cr-line">
            <button className="btn" onClick={() => ask("manage")}>
              <ShieldCheck />
              {tr("Permissions", "Разрешения")}
            </button>
            <button
              className="btn"
              onClick={() =>
                openProject({ op: "open", packageId: item.packageId })
              }
            >
              <CodeXml />
              Creator Studio
            </button>
          </div>
        </div>
        <InspectorResize />
        <div className="cr-inspector">
          <div className="cr-form">
            <details open>
              <summary>{tr("Canvas", "Холст")}</summary>
              <div className="cr-line">
                {(["width", "height"] as const).map((k) => (
                  <label key={k}>
                    {k === "width"
                      ? tr("Width", "Ширина")
                      : tr("Height", "Высота")}
                    <input
                      className="field"
                      key={layout[k]}
                      type="number"
                      min={16}
                      max={k === "width" ? 7680 : 4320}
                      defaultValue={layout[k]}
                      onBlur={(e) => {
                        if (e.target.validity.valid && e.target.value)
                          resize({ [k]: +e.target.value });
                        else e.target.value = String(layout[k]);
                      }}
                    />
                  </label>
                ))}
              </div>
              {slider(
                "Scale",
                layout.scale,
                (n) => resize({ scale: n }),
                0.1,
                4,
                0.05,
                "%",
              )}
              {slider(
                "Opacity",
                layout.opacity,
                (n) => resize({ opacity: n }),
                0,
                1,
                0.01,
                "%",
              )}
              {info.grants.includes("timer.read") && (
                <Row title="Countdown">
                  <Choice
                    label="Countdown"
                    value={
                      labels[timers.findIndex((t) => t.id === item.timer)] ??
                      "Auto"
                    }
                    options={["Auto", ...labels]}
                    onChange={(v) =>
                      run({
                        op: "patch",
                        scope: id,
                        timer: timers[labels.indexOf(v)]?.id ?? null,
                      })
                    }
                  />
                </Row>
              )}
            </details>
          </div>
          <SettingsPanel
            item={item}
            review={info}
            scope={id}
            version={info.revision + reload}
          />
          <div className="cr-form">
            <details open>
              <summary>{tr("My presets", "Мои пресеты")}</summary>
              <div className="cr-line">
                <input
                  className="field"
                  placeholder="my-preset"
                  value={preset}
                  onChange={(e) => select(e.target.value)}
                />
                <button
                  className="btn"
                  disabled={!/^[a-zA-Z][a-zA-Z0-9._-]{0,79}$/.test(preset)}
                  onClick={() =>
                    run({ op: "preset", action: "save", name: preset, id })
                  }
                >
                  {tr("Save", "Сохранить")}
                </button>
              </div>
              {Object.keys(item.presets).map((n) => (
                <div key={n} className="cr-line">
                  <button
                    className="link"
                    onClick={() =>
                      run({ op: "preset", id, name: n, action: "load" })
                    }
                  >
                    {n}
                  </button>
                  <button
                    className="icon ml-auto"
                    aria-label={tr("Delete ", "Удалить ") + n}
                    onClick={() => remove(n)}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              <div className="cr-pills">
                <button className="btn" onClick={() => ask("export")}>
                  <Download />
                  {tr("Export", "Экспорт")}
                </button>
                <button className="btn" onClick={() => ask("import")}>
                  <Upload />
                  {tr("Import", "Импорт")}
                </button>
                <button
                  className="icon"
                  title={tr("Reset", "Сброс")}
                  onClick={() => ask("reset")}
                >
                  <RotateCcw />
                </button>
              </div>
            </details>
          </div>
        </div>
      </div>
      {removePreset && (
        <Dialog
          title={tr("Delete preset?", "Удалить пресет?")}
          close={() => remove("")}
        >
          <p>{removePreset}</p>
          <button
            className="btn remove"
            onClick={async () => {
              await run({
                op: "preset",
                id,
                name: removePreset,
                action: "delete",
              });
              remove("");
            }}
          >
            {tr("Delete", "Удалить")}
          </button>
        </Dialog>
      )}
      {dialog === "manage" ? (
        <Permissions
          kind="manage"
          review={info}
          close={() => {
            restart((r) => r + 1);
            close();
          }}
        />
      ) : (
        dialog && (
          <Dialog
            title={
              dialog === "export"
                ? tr("Export configuration", "Экспорт конфигурации")
                : dialog === "import"
                  ? tr(
                      "Replace configuration from file?",
                      "Заменить настройки из файла?",
                    )
                  : dialog === "delete"
                    ? tr("Delete overlay?", "Удалить оверлей?")
                    : tr("Reset configuration?", "Сбросить настройки?")
            }
            close={close}
          >
            {dialog === "export" && (
              <Row title={tr("Include my assets", "Добавить мои ресурсы")}>
                <Toggle
                  label="Include assets"
                  value={assets}
                  onChange={include}
                />
              </Row>
            )}
            <button
              className="btn primary mt-4"
              onClick={() => {
                void itemCmd(
                  id,
                  dialog as "delete" | "export" | "reset" | "import",
                  assets,
                );
                close();
              }}
            >
              {tr("Confirm", "Подтвердить")}
            </button>
          </Dialog>
        )
      )}
    </div>
  );
}
