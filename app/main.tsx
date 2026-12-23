import { playCue } from "./timerAudio";
import { t, language } from "../shared/i18n";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  Sun,
  Moon,
  Languages,
  PanelsTopLeft,
  LayoutGrid,
  Layers3,
  Cable,
  Settings as Cog,
  Minus,
  Square,
  Copy,
  X,
  PanelLeft,
  ChevronRight,
  MonitorPlay,
  Activity,
  CheckCircle2,
} from "lucide-react";
import { Overview, Library, Overlays, Connections, Settings } from "./Pages";
import { widgets } from "../widgets/registry";
import { receiveLevels } from "../widgets/RhythmBars";
import { Editor } from "./Editor";
import { Preview } from "./Preview";
import {
  type Dialog,
  type Page,
  modal,
  go,
  set,
  useStudio,
  updateStudio,
  send,
} from "./state";
import type { Studio } from "../shared/model";
import "./style.css";
import "./themes.css";
document.documentElement.lang = language;
const routes = {
  Overview: { icon: PanelsTopLeft, view: Overview },
  "Widget Library": { icon: LayoutGrid, view: Library },
  "My Overlays": { icon: Layers3, view: Overlays },
  Connections: { icon: Cable, view: Connections },
  Settings: { icon: Cog, view: Settings },
};
function Sidebar({ page, studio: s }: { page: Page; studio: Studio }) {
  const active = page === "Editor" ? "My Overlays" : page;
  return (
    <aside className="sidebar">
      <div className="brand">
        <img src="./mark.svg" alt="" />
        <span>{t("Overlay Studio")}</span>
      </div>
      <nav>
        {(Object.keys(routes) as (keyof typeof routes)[]).map((name) => {
          const Icon = routes[name].icon;
          return (
            <button
              key={name}
              title={t(name)}
              aria-label={t(name)}
              aria-current={active === name ? "page" : undefined}
              onClick={() => go(name)}
            >
              {active === name && (
                <motion.div
                  layoutId="current"
                  className="highlight"
                  transition={{ duration: 0.2 }}
                />
              )}
              <Icon />
              <span>{t(name)}</span>
            </button>
          );
        })}
      </nav>
      <div className="sidebar-bottom">
        <button
          className="help"
          title={t("OBS setup guide")}
          onClick={() => modal({ type: "guide" })}
        >
          <MonitorPlay />
          <span>{t("OBS setup guide")}</span>
          <ChevronRight />
        </button>
        <button
          className="server"
          title={t(s.status.online ? "Server online" : "Server offline")}
          onClick={() => go("Settings")}
        >
          <div>
            <i className={"dot " + (s.status.online ? "" : "red")} />
            <span>
              {t(s.status.online ? "Server online" : "Server offline")}
            </span>
            <Activity />
          </div>
          <code>127.0.0.1:{s.port}</code>
        </button>
      </div>
    </aside>
  );
}
function TitleBar({
  page,
  studio: s,
  collapsed,
}: {
  page: Page;
  studio: Studio;
  collapsed: boolean;
}) {
  return (
    <div className="titlebar">
      <button
        className="icon"
        title={t("Toggle sidebar")}
        onClick={() => set({ collapsed: !collapsed })}
      >
        <PanelLeft />
      </button>
      <i />
      {page === "Editor" ? (
        <button onClick={() => go("My Overlays")}>{t("My Overlays")}</button>
      ) : (
        <span>{t("Workspace")}</span>
      )}
      <ChevronRight />
      <b>{t(page)}</b>
      <div className="preferences">
        <button
          title={s.language === "en" ? "Русский" : "English"}
          aria-label={s.language === "en" ? "Русский" : "English"}
          onClick={() =>
            send({
              type: "language",
              language: s.language === "en" ? "ru" : "en",
            })
          }
        >
          <Languages />
          {s.language.toUpperCase()}
        </button>
        <button
          title={t(
            s.theme === "dark"
              ? "Switch to light theme"
              : "Switch to dark theme",
          )}
          aria-label={t(
            s.theme === "dark"
              ? "Switch to light theme"
              : "Switch to dark theme",
          )}
          onClick={() =>
            send({
              type: "theme",
              theme: s.theme === "dark" ? "light" : "dark",
            })
          }
        >
          {s.theme === "dark" ? <Sun /> : <Moon />}
        </button>
      </div>
      <div className="window">
        <button
          aria-label={t("Minimize")}
          onClick={() => send({ type: "window", op: "minimize" })}
        >
          <Minus />
        </button>
        <button
          aria-label={t(s.maximized ? "Restore" : "Maximize")}
          onClick={() => send({ type: "window", op: "maximize" })}
        >
          {s.maximized ? <Copy /> : <Square />}
        </button>
        <button
          aria-label={t("Close")}
          onClick={() => send({ type: "window", op: "close" })}
        >
          <X />
        </button>
      </div>
    </div>
  );
}
function Popup({ d, studio }: { d: Dialog; studio: Studio }) {
  const [name, change] = useState(
    d.type === "rename"
      ? d.item.name
      : d.type === "create"
        ? t(widgets[d.kind].name)
        : "",
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const message = useStudio((s) => s.toast);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector("input")?.select();
    return () => el.close();
  }, []);
  const action = d.type;
  async function submit() {
    if (d.type === "create") {
      const s = await send({ type: "create", kind: d.kind, name });
      if (s) go("Editor", s.items[0].id);
    } else if (d.type === "rename" || d.type === "delete") {
      const ok = await send(
        d.type === "rename"
          ? { type: "rename", name, id: d.item.id }
          : { type: "delete", id: d.item.id },
      );
      if (ok) modal();
    }
  }
  return (
    <dialog
      ref={dialog}
      className={action === "preview" ? "big" : ""}
      onCancel={() => modal()}
      onClick={(e) => {
        if (e.target === dialog.current) modal();
      }}
    >
      <div className="dialog-content">
        <button
          className="icon close"
          title={t("Dismiss")}
          onClick={() => modal()}
        >
          <X />
        </button>
        {d.type === "preview" ? (
          <Preview item={d.item} track={studio.live} />
        ) : d.type === "guide" ? (
          <>
            <h2>{t("Set up OBS Studio")}</h2>
            <ol>
              <li>
                {t("Enable an overlay in")} <strong>{t("My Overlays")}</strong>{" "}
                {t("and click")} <strong>{t("Copy OBS URL")}</strong>.
              </li>
              <li>
                {t("In OBS, select")}{" "}
                <strong>{t("Sources → + → Browser")}</strong>
                {t(". Create a new source and paste the URL.")}
              </li>
              <li>
                {t(
                  "Use the pixel dimensions shown in the editor. Leave the background transparent.",
                )}
              </li>
              <li>
                {t(
                  "Keep Overlay Studio running. Changes appear in OBS automatically.",
                )}
              </li>
            </ol>
            <button className="btn primary" onClick={() => go("My Overlays")}>
              {t("My Overlays")} <ChevronRight />
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <h2>
              {t(
                action === "delete"
                  ? "Delete overlay?"
                  : action === "rename"
                    ? "Rename overlay"
                    : "New overlay",
              )}
            </h2>
            {d.type === "delete" ? (
              <p>
                {language === "ru" ? "«" : "“"}
                {d.item.name}
                {t("” and its OBS URL will stop working permanently.")}
              </p>
            ) : (
              <>
                {d.type === "create" && (
                  <div className="widget-kind">
                    <Layers3 />
                    {t(widgets[d.kind].name)}
                  </div>
                )}
                <label className="stack">
                  {t("Overlay name")}
                  <input
                    className="field"
                    maxLength={54}
                    value={name}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
              </>
            )}
            {message && <p role="status">{message}</p>}
            <div className="flex justify-end gap-2 mt-6">
              <button className="btn" type="button" onClick={() => modal()}>
                {t("Cancel")}
              </button>
              <button
                type="submit"
                className={
                  "btn " + (action === "delete" ? "remove" : "primary")
                }
                disabled={action !== "delete" && !name.trim()}
              >
                {t(
                  action === "delete"
                    ? "Delete"
                    : action === "rename"
                      ? "Save name"
                      : "Create overlay",
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
function App() {
  const { studio: s, page, id, dialog, toast, collapsed } = useStudio();
  useEffect(() => {
    const off = window.studio.watch(updateStudio);
    const stop = window.studio.rhythm(receiveLevels);
    const audio = window.studio.cue((cue) => void playCue(cue));
    void send({ type: "read" });
    return () => {
      off();
      stop();
      audio();
    };
  }, []);
  if (!s)
    return <div className="loading">{toast ?? "Opening Overlay Studio…"}</div>;
  const item = s.items.find((x) => x.id === id);
  const View = routes[page === "Editor" ? "My Overlays" : page].view;
  return (
    <MotionConfig reducedMotion="user">
      <div className={"shell " + (collapsed ? "collapsed" : "")}>
        <Sidebar page={page} studio={s} />
        <main>
          <TitleBar page={page} studio={s} collapsed={collapsed} />
          {(s.status.error || s.warning) && (
            <div className="notice">{t(s.status.error || s.warning)}</div>
          )}
          <motion.div
            className="viewport"
            key={page + id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.19 }}
          >
            {page === "Editor" && item ? (
              <Editor item={item} />
            ) : (
              <View studio={s} />
            )}
          </motion.div>
        </main>
        {dialog && <Popup d={dialog} studio={s} />}
        <AnimatePresence>
          {!dialog && toast && (
            <motion.div
              className="toast"
              role="status"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
            >
              <CheckCircle2 />
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
