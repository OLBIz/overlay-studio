import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Plus,
  Import,
  ChevronRight,
  Copy,
  ArrowUpRight,
  Box,
  SlidersHorizontal,
  CodeXml,
  CloudOff,
  Radio,
  AudioLines,
  Twitch,
  MonitorPlay,
  FolderCode,
  ArrowDownAZ,
  Clock3,
  Power,
  Trash2,
  CopyPlus,
  PenLine,
  Layers3,
} from "lucide-react";
import { Examples, Dialog } from "./creator/Shared";
import { itemCmd } from "./creator/Library";
import {
  openProject,
  run,
  useCreator,
  tr,
  importProject,
} from "./creator/state";
import { copy, go, send, modal, recent, views } from "./state";
import { t } from "../shared/i18n";
import { Preview, Toggle } from "./Preview";
import { widgets } from "../widgets/registry";
import type { Studio, Item } from "../shared/model";
import type { Instance } from "../creator/contracts";
import { Button, IconButton, SearchBox, Appearance } from "./System";
import { sourceName } from "../shared/services";
import { ContextMenu, type MenuState } from "./ContextMenu";
type Entry = Item | Instance;
function useItems(s: Studio) {
  const { instances, packages, drafts, warning } = useCreator((c) => c.catalog);
  const order = recent("instances"),
    projects = recent("projects");
  const items: Entry[] = [...instances, ...s.items];
  const rank = (ids: string[], id: string) =>
    ids.includes(id) ? ids.indexOf(id) : Infinity;
  items.sort((a, b) => rank(order, a.id) - rank(order, b.id));
  const info = (i: Instance) =>
    packages.find((p) => p.manifest.id === i.packageId);
  const kind = (i: Entry) =>
    "kind" in i
      ? t(widgets[i.kind].name)
      : (info(i)?.manifest.name ?? i.packageId);
  function art(i: Entry, mini = false) {
    if ("kind" in i)
      return <Preview item={i} track={s.live} mini={mini} expand={!mini} />;
    const img = info(i)?.preview;
    return (
      <div className="stage package-art">
        {img ? <img alt="" src={img} /> : <Box />}
      </div>
    );
  }
  return {
    items,
    kind,
    art,
    warning,
    drafts: [...drafts].sort(
      (a, b) => rank(projects, a.id) - rank(projects, b.id),
    ),
  };
}
const edit = (i: Entry) => go("kind" in i ? "Editor" : "Community", i.id);
const url = (i: Entry) => ("kind" in i ? copy(i.id) : itemCmd(i.id, "copy"));
function NewButton() {
  return (
    <Button className="primary" onClick={() => go("Widget Library")}>
      <Plus />
      {tr("Add widget", "Добавить виджет")}
    </Button>
  );
}
function Empty() {
  return (
    <div className="empty">
      <Layers3 />
      <h2>{tr("Your first widget", "Ваш первый виджет")}</h2>
      <p>
        {tr(
          "Choose a widget in the library or import a project.",
          "Выберите виджет в библиотеке или импортируйте проект.",
        )}
      </p>
      <NewButton />
    </div>
  );
}
export function Overview({ studio: s }: { studio: Studio }) {
  const { items, kind, art, drafts } = useItems(s);
  const [first, show] = useState(
    s.firstVisit && !localStorage.getItem("welcomed"),
  );
  const [picked, pick] = useState("");
  const current = items.find((i) => i.id === picked) ?? items[0];
  function skip() {
    localStorage.setItem("welcomed", "1");
    show(false);
  }
  return (
    <div className="page home">
      <header className="page-head">
        <h1>{tr("Home", "Главная")}</h1>
        <div className="cr-line">
          <Button
            onClick={() => {
              skip();
              void importProject("package");
            }}
          >
            <Import />
            {tr("Import", "Импорт")}
          </Button>
          <NewButton />
        </div>
      </header>
      {first && (
        <div className="welcome">
          <i className="brand-mark" />
          <div>
            <h2>Make it yours.</h2>
            <p>
              {tr(
                "Choose a theme. You can connect services later.",
                "Выберите тему. Подключить сервисы можно позже.",
              )}
            </p>
          </div>
          <Appearance />
          <button className="link" onClick={skip}>
            {tr("Skip", "Пропустить")}
          </button>
        </div>
      )}
      <div className="home-split">
        <section>
          <div className="row-head">
            <h2>{tr("Continue editing", "Продолжить работу")}</h2>
            <button className="link" onClick={() => go("My Overlays")}>
              {tr("View all", "Все виджеты")} <ChevronRight />
            </button>
          </div>
          {current ? (
            <article className="panel feature">
              {art(current)}
              <div className="feature-foot">
                <div className="grow min-w-0">
                  <h2 className="truncate" title={current.name}>
                    {current.name}
                  </h2>
                  <p className="truncate">
                    {!current.enabled
                      ? t("Disabled")
                      : "kind" in current
                        ? t(current.config.preset)
                        : kind(current)}{" "}
                    ·{" "}
                    {"kind" in current
                      ? tr("Official", "Официальный")
                      : tr("Community", "Сообщество")}
                  </p>
                </div>
                <IconButton
                  title={t("Copy OBS URL")}
                  onClick={() => url(current)}
                >
                  <Copy />
                </IconButton>
                <Button onClick={() => edit(current)}>
                  <SlidersHorizontal />
                  {t("Edit overlay")}
                </Button>
              </div>
            </article>
          ) : (
            <Empty />
          )}
          {items.length > 1 && (
            <div className="recent-list">
              {items.slice(0, 4).map((i) => (
                <button
                  key={i.id}
                  aria-pressed={i === current}
                  onClick={() => pick(i.id)}
                  className="truncate"
                  title={i.name}
                >
                  {i.name}
                </button>
              ))}
            </div>
          )}
        </section>
        <div className="home-side">
          <section>
            <div className="row-head">
              <h2>{tr("Connections", "Подключения")}</h2>
              <IconButton
                title={tr("Manage connections", "Управление подключениями")}
                onClick={() => go("Connections")}
              >
                <ArrowUpRight />
              </IconButton>
            </div>
            <div className="service-list">
              {[
                {
                  icon: AudioLines,
                  name: tr("Music", "Музыка"),
                  status: s.player ? t(s.live.connection) : t("Demo"),
                  ok: s.player && s.live.connection === "connected",
                  detail: t(sourceName(s.player)),
                },
                {
                  icon: Twitch,
                  name: "Twitch",
                  status: t(s.twitch.connection),
                  ok: s.twitch.connection === "connected",
                  detail: s.twitch.login,
                },
                {
                  icon: MonitorPlay,
                  name: "OBS WebSocket",
                  status: t(
                    s.obsStatus.connected
                      ? "connected"
                      : s.obsStatus.error
                        ? "error"
                        : "disconnected",
                  ),
                  ok: s.obsStatus.connected,
                  detail: s.obsStatus.current?.name,
                },
              ].map(({ icon: Icon, name, status, ok, detail }) => (
                <button
                  key={name}
                  onClick={() => go("Connections")}
                  title={detail}
                >
                  <Icon />
                  <span>{name}</span>
                  <small className={ok ? "online" : ""}>{status}</small>
                </button>
              ))}
            </div>
          </section>
          <section className="project-shortcuts">
            <div className="row-head">
              <h2>{tr("Projects", "Проекты")}</h2>
              <IconButton
                title={tr("New project", "Новый проект")}
                onClick={() => openProject({ op: "open" })}
              >
                <Plus />
              </IconButton>
            </div>
            {drafts.length ? (
              drafts.slice(0, 3).map((d) => (
                <button
                  className="shortcut"
                  key={d.id}
                  onClick={() => openProject({ op: "open", id: d.id })}
                >
                  <FolderCode />
                  <span className="truncate">{d.name}</span>
                  <ChevronRight />
                </button>
              ))
            ) : (
              <button
                className="shortcut create-project"
                onClick={() => openProject({ op: "open" })}
              >
                <CodeXml />
                <div>
                  <b>{tr("Create a widget", "Создать виджет")}</b>
                  <p>Creator Studio</p>
                </div>
                <ChevronRight />
              </button>
            )}
          </section>
        </div>
      </div>
      <div className="row-head examples-head">
        <h2>{tr("Start from an example", "Начать с примера")}</h2>
        <button className="link" onClick={() => go("Creator Studio")}>
          Creator Studio <ArrowUpRight />
        </button>
      </div>
      <Examples />
    </div>
  );
}
function Thumbnail({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => show(entry.isIntersecting),
      { rootMargin: "120px" },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="thumb">
      {visible && children}
    </div>
  );
}
export function Overlays({ studio: s }: { studio: Studio }) {
  const { items, kind, art, warning } = useItems(s);
  const [q, query] = useState(views.mine.query),
    [sort, order] = useState(views.mine.sort);
  useEffect(() => {
    views.mine = { query: q, sort };
  }, [q, sort]);
  const [menu, showMenu] = useState<MenuState>();
  const [confirmation, set] = useState<{ i: Instance; remove: boolean }>();
  const filtered = items.filter((i) =>
    (i.name + " " + kind(i)).toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (sort === 1)
    filtered.sort((a, b) => a.name.localeCompare(b.name, s.language));
  if (sort === 2)
    filtered.sort((a, b) => Number(b.enabled) - Number(a.enabled));
  return (
    <div className="page mine">
      <header className="page-head">
        <div>
          <h1>{tr("My Widgets", "Мои виджеты")}</h1>
          <p>{t("Each overlay has its own permanent Browser Source URL.")}</p>
        </div>
        <NewButton />
      </header>
      <div className="my-filter">
        <SearchBox placeholder={t("Search widgets")} value={q} change={query} />
        <div className="segments">
          {[Clock3, ArrowDownAZ, Power].map((Icon, j) => (
            <button key={j} aria-pressed={sort === j} onClick={() => order(j)}>
              <Icon />
              {
                [
                  tr("Recent", "Недавние"),
                  tr("Name", "Имя"),
                  tr("Enabled first", "Сначала активные"),
                ][j]
              }
            </button>
          ))}
        </div>
      </div>
      {menu && <ContextMenu menu={menu} close={() => showMenu(undefined)} />}
      {warning && <p role="alert">{warning}</p>}
      {!items.length ? (
        <Empty />
      ) : !filtered.length ? (
        <div className="empty">{t("No matching widgets")}</div>
      ) : (
        filtered.map((i) => {
          const official = "kind" in i;
          const rename = () =>
            official
              ? modal({ type: "rename", item: i })
              : set({ i, remove: false });
          const duplicate = () =>
            official
              ? send({ type: "duplicate", id: i.id }, "Overlay duplicated")
              : itemCmd(i.id, "duplicate");
          const remove = () =>
            official
              ? modal({ type: "delete", item: i })
              : set({ i, remove: true });
          return (
            <article
              className="instance-row"
              key={i.id}
              tabIndex={0}
              aria-label={i.name}
              aria-haspopup="menu"
              onContextMenu={(e) => {
                e.preventDefault();
                showMenu({
                  name: i.name,
                  anchor: e.currentTarget,
                  x: e.clientX,
                  y: e.clientY,
                  options: [
                    { label: t("Edit"), run: () => edit(i) },
                    { label: t("Copy OBS URL"), run: () => url(i) },
                    { label: t("Rename"), run: rename },
                    { label: t("Duplicate"), run: duplicate },
                    { label: t("Delete"), run: remove },
                  ],
                });
              }}
            >
              <Thumbnail>{art(i, true)}</Thumbnail>
              <div className="min-w-0 grow">
                <h3 title={i.name} className="truncate">
                  {i.name}
                </h3>
                <p className="truncate">
                  {kind(i)} ·{" "}
                  {official
                    ? t(i.config.preset)
                    : tr("Community", "Сообщество")}
                </p>
              </div>
              <span className="enabled">
                {i.enabled ? <Radio /> : <CloudOff />}
                {i.enabled ? tr("Enabled", "Включён") : t("Disabled")}
              </span>
              <Toggle
                value={i.enabled}
                label={t("Enable") + " " + i.name}
                onChange={() =>
                  official
                    ? send({ type: "toggle", id: i.id })
                    : itemCmd(i.id, "toggle")
                }
              />
              <Button onClick={() => edit(i)}>{t("Edit")}</Button>
              <IconButton title={t("Copy OBS URL")} onClick={() => url(i)}>
                <Copy />
              </IconButton>
              <IconButton title={t("Rename")} onClick={rename}>
                <PenLine />
              </IconButton>
              <IconButton title={t("Duplicate")} onClick={duplicate}>
                <CopyPlus />
              </IconButton>
              <IconButton
                title={t("Delete")}
                className="icon danger"
                onClick={remove}
              >
                <Trash2 />
              </IconButton>
            </article>
          );
        })
      )}
      {confirmation && (
        <Dialog
          title={t(confirmation.remove ? "Delete overlay?" : "Rename overlay")}
          close={() => set(undefined)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name") ?? "",
              ).trim();
              if (confirmation.remove)
                await itemCmd(confirmation.i.id, "delete");
              else if (
                !name ||
                !(await run({ op: "patch", scope: confirmation.i.id, name }))
                  .item
              )
                return;
              set(undefined);
            }}
          >
            {confirmation.remove ? (
              <p>
                {tr("“", "«")}
                {confirmation.i.name}
                {t("” and its OBS URL will stop working permanently.")}
              </p>
            ) : (
              <input
                name="name"
                className="field w-full"
                aria-label={t("Overlay name")}
                defaultValue={confirmation.i.name}
                maxLength={120}
                required
              />
            )}
            <div className="cr-line mt-5 justify-end">
              <Button type="button" onClick={() => set(undefined)}>
                {t("Cancel")}
              </Button>
              <Button className={confirmation.remove ? "remove" : "primary"}>
                {t(confirmation.remove ? "Delete" : "Save name")}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
