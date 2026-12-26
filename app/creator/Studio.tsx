import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  Save,
  Download,
  PackagePlus,
  FilePlus2,
  FolderPlus,
  Upload,
  FolderInput,
  Copy,
  PenLine,
  Trash2,
  X,
  RefreshCw,
  PanelLeft,
  PanelRight,
  Terminal,
  ChevronRight,
  FileCode2,
  Folder,
  Play,
  Check,
} from "lucide-react";
import { Choice } from "../Controls";
import { toast } from "../state";
import { Code } from "./Code";
import { Start, Dialog, Permissions, leave } from "./Shared";
import { SettingsPanel, Surface } from "./Settings";
import {
  binary,
  edit,
  flush,
  problem,
  run,
  tr,
  update,
  useCreator,
  utf,
} from "./state";
import {
  mime,
  scenarios,
  textFile,
  type Log,
  type Scenario,
} from "../../creator/contracts";

function Asset({ name, data }: { name: string; data: string }) {
  const type = mime(name),
    src = "data:" + type + ";base64," + data;
  return (
    <div className="cr-media">
      {type.startsWith("image/") ? (
        <img src={src} />
      ) : type.startsWith("audio/") ? (
        <audio controls src={src} />
      ) : type.startsWith("video/") ? (
        <video controls src={src} />
      ) : type.startsWith("font/") ? (
        <>
          <style>
            {"@font-face{font-family:PreviewAsset;src:url(" + src + ")}"}
          </style>
          <b style={{ fontFamily: "PreviewAsset" }}>Aa Бб 0123</b>
        </>
      ) : (
        <FileCode2 />
      )}
      <p>{name}</p>
    </div>
  );
}
import { Splitter, usePreference } from "../System";
export function CreatorStudio() {
  const draft = useCreator((s) => s.draft);
  return draft ? <Workspace key={draft.id} /> : <Start />;
}
const sessions = new Map<string, { name: string; tabs: string[] }>();
function Workspace() {
  const { draft: d, sample, live, reviewing } = useCreator();
  const { files, id, review, issue, version, dirty } = d!;
  const scope = "draft:" + id;
  const initial = review?.manifest.entry ?? Object.keys(files)[0] ?? "";
  const restored = sessions.get(id);
  const [name, choose] = useState(
      restored && Object.hasOwn(files, restored.name) ? restored.name : initial,
    ),
    [tabs, setTabs] = useState(() =>
      restored?.tabs.includes(name)
        ? restored.tabs.filter((t) => Object.hasOwn(files, t))
        : name
          ? [name]
          : [],
    );
  useEffect(() => {
    sessions.set(id, { name, tabs });
    if (sessions.size > 50) sessions.delete(sessions.keys().next().value!);
  }, [id, name, tabs]);
  const [dialog, ask] = useState(""),
    [path, setPath] = useState(""),
    [error, fail] = useState("");
  const [logs, log] = useState<Log[]>([]),
    [filter, setFilter] = useState("All"),
    [jump, toLine] = useState<{ line: number }>();
  const [tree, setTree] = usePreference<number>("tree", 176),
    [right, setRight] = usePreference<number>("right", 335),
    [treeOpen, showTree] = usePreference<boolean>("files.visible", true),
    [preview, showPreview] = usePreference<boolean>("preview.visible", true),
    [logHeight, resizeLog] = usePreference<number>("console.height", 138),
    [consoleOpen, toggleConsole] = usePreference<boolean>(
      "console.visible",
      true,
    );
  const [mode, setMode] = useState("Preview"),
    [reload, restart] = useState(0),
    [size, setSize] = useState("Auto"),
    [zoom, setZoom] = useState("100%");
  const [scenario, test] = useState<Scenario>("Chat"),
    [text, type] = useState("");
  const [media, showMedia] = useState(!textFile(name));
  const [directory, selectFolder] = useState("");
  const [collapsed, fold] = useState<string[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const [epoch, reset] = useState(0);
  useEffect(
    () =>
      window.creator.watch((n) => {
        if (n.scope === scope && n.log)
          log((old) => [...old.slice(-199), n.log!]);
      }),
    [scope],
  );
  useEffect(() => {
    if (bottom.current) bottom.current.scrollTop = bottom.current.scrollHeight;
  }, [logs]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "s") {
        e.preventDefault();
        void flush();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function open(n: string, line?: number) {
    selectFolder("");
    choose(n);
    showMedia(!textFile(n));
    toLine(line ? { line } : undefined);
    if (n) setTabs((old) => (old.includes(n) ? old : [...old, n]));
  }
  function close(n: string) {
    const rest = tabs.filter((t) => t !== n);
    setTabs(rest);
    if (name === n) open(rest.at(-1) ?? "");
  }
  function show(action: string, value = "") {
    ask(action);
    setPath(value);
    fail("");
  }
  function commit() {
    const folder = dialog === "folder";
    const dest = path.trim() + (folder ? "/.keep" : "");
    if (
      dialog !== "delete" &&
      (!dest ||
        dest.length > 200 ||
        dest
          .split("/")
          .some(
            (part) =>
              !/^[\p{L}\p{N}_.@ -]+$/u.test(part) ||
              /[ .]$/.test(part) ||
              /^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(part) ||
              ["constructor", "prototype", "__proto__"].includes(part),
          ))
    ) {
      fail(tr("Invalid project path", "Недопустимый путь"));
      return;
    }
    const next = { ...files };
    if (directory && (dialog === "rename" || dialog === "delete")) {
      const affected = Object.keys(files).filter((n) =>
        n.startsWith(directory),
      );
      const renamed = (n: string) => dest + "/" + n.slice(directory.length);
      if (
        dialog === "rename" &&
        affected.some(
          (n) => renamed(n).length > 200 || Object.hasOwn(files, renamed(n)),
        )
      ) {
        fail(tr("Folder conflict", "Конфликт имён папок"));
        return;
      }
      for (const n of affected) {
        delete next[n];
        if (dialog === "rename") next[renamed(n)] = files[n];
      }
      setTabs((old) =>
        old.flatMap((t) =>
          !affected.includes(t) ? [t] : dialog === "rename" ? [renamed(t)] : [],
        ),
      );
      if (affected.includes(name))
        choose(dialog === "rename" ? renamed(name) : "");
      selectFolder("");
      edit(next);
      ask("");
      return;
    }
    if (
      dialog !== "delete" &&
      Object.keys(next).some((k) => k.toLowerCase() === dest.toLowerCase())
    ) {
      fail(tr("Already exists", "Уже существует"));
      return;
    }
    if (dialog === "delete" || dialog === "rename") {
      delete next[name];
      close(name);
    }
    if (dialog !== "delete") {
      next[dest] = dialog === "rename" ? files[name] : "";
      if (folder) selectFolder(path.trim() + "/");
      else open(dest);
    }
    edit(next);
    ask("");
  }
  async function add(kind: "files" | "assets" | File[]) {
    try {
      const result =
        typeof kind === "string"
          ? await run({ op: "import", kind })
          : await window.creator.drop(kind);
      if (!result.files) return;
      const incoming = result.files;
      const conflict = Object.keys(incoming).find((k) =>
        Object.keys(files).some((n) => n.toLowerCase() === k.toLowerCase()),
      );
      if (conflict)
        throw Error(tr("File already exists: ", "Файл уже есть: ") + conflict);
      edit({ ...files, ...incoming });
      open(Object.keys(incoming)[0]);
      reset((e) => e + 1);
    } catch (e) {
      problem(e);
    }
  }
  async function download(source: boolean) {
    if (!(await flush())) return;
    if ((await run({ op: "export", id, source })).success)
      toast(tr("Export complete", "Экспорт завершён"));
  }
  const list = [
    ...new Set(
      Object.keys(files).flatMap((n) => [
        n,
        ...n
          .split("/")
          .slice(1)
          .map(
            (_, i) =>
              n
                .split("/")
                .slice(0, i + 1)
                .join("/") + "/",
          ),
      ]),
    ),
  ].sort();
  const dim = size.split(" × ").map(Number);
  const revision = version + "-" + reload;
  const label: Record<string, string> = {
    folder: tr("New folder", "Новая папка"),
    file: tr("New file", "Новый файл"),
    rename: tr("Rename or move", "Переименовать или переместить"),
    delete: tr("Delete file?", "Удалить файл?"),
  };
  const exists = Object.hasOwn(files, name);
  const frame = sample && review && (
    <Surface
      scope={scope}
      layout={{
        ...sample.layout,
        ...(size === "Auto" ? {} : { width: dim[0], height: dim[1] }),
        scale: parseInt(zoom) / 100,
      }}
      version={revision}
    />
  );
  return (
    <div
      className="cr-work"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void add(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="cr-line cr-top">
        <button
          className="icon"
          title={tr("All projects", "Все проекты")}
          onClick={leave}
        >
          <ArrowLeft />
        </button>
        <button
          className="icon"
          title={tr("Files", "Файлы")}
          aria-pressed={treeOpen}
          onClick={() => showTree(!treeOpen)}
        >
          <PanelLeft />
        </button>
        <button
          className="icon"
          title={tr("Preview panel", "Панель предпросмотра")}
          aria-pressed={preview}
          onClick={() => showPreview(!preview)}
        >
          <PanelRight />
        </button>
        <h3 className="truncate">{review?.manifest.name ?? "Project"}</h3>
        <button
          className="cr-line mr-auto"
          title="Ctrl+S"
          onClick={() => flush()}
        >
          {dirty ? <Save /> : <Check />}
          <small>
            {dirty ? tr("Save", "Сохранить") : tr("Saved", "Сохранено")}
          </small>
        </button>
        <button
          className="icon"
          title={tr("Source ZIP", "Исходники ZIP")}
          onClick={() => download(true)}
        >
          <Download />
        </button>
        <button
          className="btn"
          disabled={!review && !dirty}
          onClick={() => download(false)}
        >
          .owidget <Download />
        </button>
        <button
          className="btn primary"
          disabled={!review && !dirty}
          onClick={async () => {
            if (await flush())
              update({ reviewing: useCreator.getState().draft?.review });
          }}
        >
          <PackagePlus />
          {tr("Install", "Установить")}
        </button>
      </div>
      <div
        className="cr-panes"
        style={{
          gridTemplateColumns:
            (treeOpen ? "min(" + tree + "px,25%) 5px" : "0 0") +
            " minmax(0,1fr) " +
            (preview ? "5px min(" + right + "px,48%)" : "0 0"),
        }}
      >
        <div className="cr-tree">
          {treeOpen && (
            <>
              <div className="cr-line">
                <button
                  className="icon"
                  title={label.file}
                  onClick={() => show("file", directory)}
                >
                  <FilePlus2 />
                </button>
                <button
                  className="icon"
                  title={label.folder}
                  onClick={() => show("folder", directory)}
                >
                  <FolderPlus />
                </button>
                <button
                  className="icon"
                  title={tr("Import files", "Импорт файлов")}
                  onClick={() => add("files")}
                >
                  <Upload />
                </button>
                <button
                  className="icon"
                  title={tr("Import directory", "Импорт папки")}
                  onClick={() => add("assets")}
                >
                  <FolderInput />
                </button>
              </div>
              <div className="cr-files">
                {list
                  .filter(
                    (n) =>
                      !n.endsWith("/.keep") &&
                      !collapsed.some((f) => n !== f && n.startsWith(f)),
                  )
                  .map((n) => {
                    const folder = n.endsWith("/");
                    return (
                      <button
                        key={n}
                        title={n}
                        style={{
                          paddingLeft:
                            8 +
                            Math.min(
                              5,
                              n.replace(/\/$/, "").split("/").length - 1,
                            ) *
                              11,
                        }}
                        aria-pressed={(directory || name) === n}
                        onClick={() => {
                          if (!folder) return open(n);
                          selectFolder(n);
                          fold((old) =>
                            old.includes(n)
                              ? old.filter((k) => k !== n)
                              : [...old, n],
                          );
                        }}
                      >
                        {folder ? <Folder /> : <FileCode2 />}
                        <span className="truncate">
                          {n.replace(/\/$/, "").split("/").pop()}
                        </span>
                        {!folder && (
                          <small>
                            {Math.ceil((files[n].length * 0.75) / 1024)}K
                          </small>
                        )}
                      </button>
                    );
                  })}
              </div>
              {(exists || directory) && (
                <div className="cr-line">
                  <button
                    className="icon"
                    title={label.rename}
                    onClick={() =>
                      show("rename", directory ? directory.slice(0, -1) : name)
                    }
                  >
                    <PenLine />
                  </button>
                  <button
                    className="icon"
                    disabled={!!directory}
                    title={tr("Copy relative path", "Копировать путь")}
                    onClick={async () => {
                      if (
                        (await flush()) &&
                        (await run({ op: "relative", id, path: name })).success
                      )
                        toast(tr("Path copied", "Путь скопирован"));
                    }}
                  >
                    <Copy />
                  </button>
                  <button
                    title={label.delete}
                    className="icon danger"
                    onClick={() => show("delete")}
                  >
                    <Trash2 />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        {treeOpen ? (
          <Splitter
            label={tr("Files", "Файлы")}
            value={tree}
            min={138}
            max={320}
            change={setTree}
          />
        ) : (
          <div />
        )}
        <div className="cr-center">
          <div className="cr-tabs">
            {tabs.map((n) => (
              <div key={n} aria-current={name === n}>
                <button title={n} onClick={() => open(n)}>
                  {n.split("/").pop()}
                </button>
                <button aria-label={"Close " + n} onClick={() => close(n)}>
                  <X />
                </button>
              </div>
            ))}
          </div>
          {exists && name.endsWith(".svg") && (
            <button className="link" onClick={() => showMedia(!media)}>
              {media ? "Code" : "Preview"}
            </button>
          )}
          {exists ? (
            media ? (
              <Asset name={name} data={files[name]} />
            ) : (
              <Code
                key={name + epoch}
                name={name}
                source={utf(files[name])}
                jump={jump}
                onChange={(value) =>
                  edit({
                    ...useCreator.getState().draft!.files,
                    [name]: binary(value),
                  })
                }
              />
            )
          ) : (
            <div className="flex-1" />
          )}
          {consoleOpen && (
            <Splitter
              label={tr("Console", "Консоль")}
              horizontal
              reverse
              value={logHeight}
              min={60}
              max={470}
              change={resizeLog}
            />
          )}
          <div className="cr-line cr-console-top">
            <button
              className="cr-line mr-auto"
              onClick={() => toggleConsole(!consoleOpen)}
            >
              <Terminal /> {tr("Console", "Консоль")} · {logs.length}
            </button>
            {consoleOpen && (
              <>
                <Choice
                  label="Log level"
                  options={["All", "log", "warn", "error"]}
                  value={filter}
                  onChange={setFilter}
                />
                <button
                  className="icon"
                  title={tr("Clear", "Очистить")}
                  onClick={() => log([])}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
          {consoleOpen && (
            <div
              ref={bottom}
              className="cr-log"
              style={{ flexBasis: logHeight }}
            >
              {issue && (
                <button className="warn" onClick={() => open("manifest.json")}>
                  {issue}
                </button>
              )}
              {review?.warnings?.map((w, i) => (
                <div key={i} className="warn">
                  {w}
                </div>
              ))}
              {!issue && !logs.length && !review?.warnings?.length && (
                <small>✓ {tr("Package validated", "Пакет проверен")}</small>
              )}
              {logs
                .filter((l) => filter === "All" || l.level === filter)
                .map((l, i) => (
                  <button
                    key={i}
                    data-level={l.level}
                    onClick={() => {
                      if (l.file && Object.hasOwn(files, l.file))
                        open(l.file, l.line);
                    }}
                  >
                    {l.file && l.file + ":" + l.line + " · "}
                    {l.text}
                  </button>
                ))}
            </div>
          )}
        </div>
        {preview ? (
          <Splitter
            label={tr("Preview", "Просмотр")}
            value={right}
            min={286}
            max={820}
            reverse
            change={setRight}
          />
        ) : (
          <div />
        )}
        <div
          className="cr-right"
          inert={!preview}
          style={{ visibility: preview ? "visible" : "hidden" }}
        >
          <div className="cr-line cr-mode">
            {["Preview", "Controls"].map((k) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => setMode(k)}
              >
                {k === "Preview"
                  ? tr("Preview", "Просмотр")
                  : tr("Controls", "Настройки")}
              </button>
            ))}
            <button
              className="icon ml-auto"
              title={tr("Reload", "Перезапустить")}
              onClick={() => restart(reload + 1)}
            >
              <RefreshCw />
            </button>
          </div>
          {issue ? (
            <div className="cr-issue">{issue}</div>
          ) : (
            <>
              <div
                className="cr-preview"
                style={{ flex: mode === "Preview" ? 1 : "0 0 32%" }}
              >
                {frame}
              </div>
              {mode === "Preview" ? (
                <>
                  <div className="cr-line cr-padding">
                    <Choice
                      label="Resolution"
                      value={size}
                      options={[
                        "Auto",
                        "320 × 180",
                        "800 × 600",
                        "1280 × 720",
                        "1920 × 1080",
                      ]}
                      onChange={setSize}
                    />
                    <Choice
                      label="Zoom"
                      value={zoom}
                      options={["50%", "75%", "100%", "125%", "150%", "200%"]}
                      onChange={setZoom}
                    />
                  </div>
                  <div className="cr-sim">
                    <div className="cr-line justify-between">
                      <b className={live ? "online" : ""}>
                        {live
                          ? tr("Live data", "Данные эфира")
                          : tr("Test data", "Тестовые данные")}
                      </b>
                      <button
                        className="link"
                        onClick={() =>
                          live ? update({ live: undefined }) : ask("live")
                        }
                      >
                        {live
                          ? tr("Use test data", "К тестовым данным")
                          : tr("Use live data", "Данные эфира")}
                        <ChevronRight />
                      </button>
                    </div>
                    {!live && (
                      <>
                        <input
                          className="field"
                          placeholder={tr(
                            "Message or track title",
                            "Сообщение или трек",
                          )}
                          maxLength={500}
                          value={text}
                          onChange={(e) => type(e.target.value)}
                        />
                        <div className="cr-line">
                          <Choice
                            label="Scenario"
                            options={[...scenarios]}
                            value={scenario}
                            onChange={(s) => test(s as Scenario)}
                          />
                          <button
                            className="btn"
                            onClick={() =>
                              run({
                                op: "simulate",
                                scope,
                                scenario,
                                text: text || "Hello!",
                              })
                            }
                          >
                            <Play />
                            {tr("Send", "Запуск")}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </>
              ) : (
                sample &&
                review && (
                  <SettingsPanel
                    item={sample}
                    scope={scope}
                    review={review}
                    version={revision}
                  />
                )
              )}
            </>
          )}
        </div>
      </div>
      {dialog === "live" && review ? (
        <Permissions kind="live" review={review} close={() => ask("")} />
      ) : (
        dialog && (
          <Dialog title={label[dialog]} close={() => ask("")}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commit();
              }}
            >
              {dialog === "delete" ? (
                <p>{directory || name}</p>
              ) : (
                <input
                  className="field w-full"
                  autoFocus
                  aria-label="Path"
                  value={path}
                  placeholder="assets/logo.svg"
                  onChange={(e) => setPath(e.target.value)}
                />
              )}
              <p role="alert">{error}</p>
              <button className="btn primary mt-4">
                {dialog === "delete"
                  ? tr("Delete", "Удалить")
                  : tr("Save", "Сохранить")}
              </button>
            </form>
          </Dialog>
        )
      )}
      {reviewing && (
        <Permissions
          review={reviewing}
          kind="install"
          close={() => update({ reviewing: undefined })}
        />
      )}
    </div>
  );
}
