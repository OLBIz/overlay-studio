import { t } from "../shared/i18n";
import { useState } from "react";
import {
  Plus,
  Copy,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
  AudioLines,
  BellRing,
  Twitch,
  LayoutGrid,
  Cable,
  MonitorPlay,
  Search,
  MessageSquare,
  Timer,
  Target,
  PenLine,
  Trash2,
  CopyPlus,
  ArrowUpRight,
  Settings2,
  Server,
  Power,
  PanelBottom,
  Info,
} from "lucide-react";
import type { ReactNode } from "react";
import { type Item, type Studio, makeItem } from "../shared/model";
import {
  twitchClientIdSchema,
  twitchActivationPage,
  twitchDeveloperConsole,
} from "../shared/activity";
import { widgets } from "../widgets/registry";
import { copy, go, modal, send } from "./state";
import { Preview, Toggle } from "./Preview";
import { MusicSources } from "./MusicSources";
import { sourceName } from "../shared/services";
import logo from "./spotify.svg";
export function Header({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
const add = (kind: Item["kind"] = "music") => modal({ type: "create", kind });
function NewButton() {
  return (
    <button className="btn primary" onClick={() => add()}>
      <Plus />
      {t("New overlay")}
    </button>
  );
}
function Empty() {
  return (
    <div className="empty">
      <LayoutGrid />
      <h2>{t("No active overlays")}</h2>
      <p>{t("Create a widget or enable one in My Overlays.")}</p>
      <button className="btn" onClick={() => go("Widget Library")}>
        {t("Browse widgets")}
      </button>
    </div>
  );
}
function Summary({ item, player }: { item: Item; player: string }) {
  return (
    <div className="summary">
      <span className="symbol">
        {item.kind === "countdown" ? (
          <Timer />
        ) : item.kind === "chat" ? (
          <MessageSquare />
        ) : item.kind === "activity" ? (
          <BellRing />
        ) : (
          <AudioLines />
        )}
      </span>
      <div className="truncate">
        <h3 className="truncate">{item.name}</h3>
        <p>
          {item.kind === "countdown"
            ? t(item.config.mode)
            : item.kind === "chat"
              ? t("Chat")
              : item.kind === "activity"
                ? t("Alerts")
                : t(sourceName(player))}{" "}
          <span>·</span> {t(item.config.preset)}
        </p>
      </div>
    </div>
  );
}
export function Overview({ studio: s }: { studio: Studio }) {
  const active = s.items.filter((i) => i.enabled),
    [idx, choose] = useState(0);
  const item = active[idx % active.length];
  return (
    <div className="page overview">
      <Header
        title={t("Overview")}
        description={t("Manage your overlays and connections.")}
      >
        <NewButton />
      </Header>
      <div className="row-head">
        <h2>
          {t("Active overlays")} <span className="count">{active.length}</span>
        </h2>
        {active.length > 1 && (
          <div className="flex items-center mr-3">
            <button
              className="icon"
              title={t("Previous overlay")}
              onClick={() => choose((idx + active.length - 1) % active.length)}
            >
              <ChevronLeft />
            </button>
            <small>
              {(idx % active.length) + 1} / {active.length}
            </small>
            <button
              className="icon"
              title={t("Next overlay")}
              onClick={() => choose(idx + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        <button className="link" onClick={() => go("My Overlays")}>
          {t("View all")} <ChevronRight />
        </button>
      </div>
      {item ? (
        <div className="panel feature">
          <Preview item={item} track={s.live} expand />
          <div className="feature-foot">
            <Summary item={item} player={s.player} />
            <button className="btn" onClick={() => go("Editor", item.id)}>
              <SlidersHorizontal />
              {t("Edit overlay")}
            </button>
            <button className="btn" onClick={() => copy(item.id)}>
              <Copy />
              {t("Copy OBS URL")}
            </button>
          </div>
        </div>
      ) : (
        <Empty />
      )}
      <h2 className="quick-title">{t("Quick actions")}</h2>
      <div className="quick">
        <button onClick={() => go("Widget Library")}>
          <span className="symbol">
            <LayoutGrid />
          </span>
          <div>
            <h3>{t("Widget Library")}</h3>
            <p>{t("Browse widgets")}</p>
          </div>
          <ChevronRight />
        </button>
        <button onClick={() => go("Connections")}>
          <span className="symbol cyan">
            <Cable />
          </span>
          <div>
            <h3>{t("Connections")}</h3>
            <p>{t(sourceName(s.player))}</p>
          </div>
          <ChevronRight />
        </button>
        <button onClick={() => modal({ type: "guide" })}>
          <span className="symbol peach">
            <MonitorPlay />
          </span>
          <div>
            <h3>{t("OBS setup")}</h3>
            <p>{t("Installation guide")}</p>
          </div>
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
export function Overlays({ studio: s }: { studio: Studio }) {
  return (
    <div className="page">
      <Header
        title={t("My Overlays")}
        description={t(
          "Each overlay has its own permanent Browser Source URL.",
        )}
      >
        <NewButton />
      </Header>
      {!s.items.length ? (
        <Empty />
      ) : (
        s.items.map((item) => (
          <div className="panel list-row" key={item.id}>
            <Summary item={item} player={s.player} />
            <Toggle
              label={t("Enable") + " " + item.name}
              value={item.enabled}
              onChange={() => send({ type: "toggle", id: item.id })}
            />
            <button className="btn" onClick={() => go("Editor", item.id)}>
              <SlidersHorizontal />
              {t("Edit")}
            </button>
            <button
              className="icon"
              title={t("Copy OBS URL")}
              onClick={() => copy(item.id)}
            >
              <Copy />
            </button>
            <button
              className="icon"
              title={t("Rename")}
              onClick={() => modal({ type: "rename", item })}
            >
              <PenLine />
            </button>
            <button
              className="icon"
              title={t("Duplicate")}
              onClick={() =>
                send({ type: "duplicate", id: item.id }, "Overlay duplicated")
              }
            >
              <CopyPlus />
            </button>
            <button
              className="icon danger"
              title={t("Delete")}
              onClick={() => modal({ type: "delete", item })}
            >
              <Trash2 />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
const future = [
  {
    name: "Follower Goal",
    category: "Social",
    description: "Track your next community milestone.",
    icon: Target,
  },
];
export function Library({ studio: s }: { studio: Studio }) {
  const [search, setSearch] = useState(""),
    [category, filter] = useState("All"),
    [samples] = useState(() =>
      Object.values(widgets).map((w) => makeItem(w.name, w.id)),
    );
  const matches = (w: { category: string; name: string }) =>
    (category === "All" || category === w.category) &&
    (w.name + " " + t(w.name) + " " + t(w.category))
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  const available = Object.values(widgets).filter(matches),
    later = future.filter(matches);
  return (
    <div className="page">
      <Header
        title={t("Widget Library")}
        description={t("Find a widget to add to your stream.")}
      >
        <label className="field search">
          <Search />
          <input
            placeholder={t("Search widgets")}
            aria-label={t("Search widgets")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </Header>
      <div className="tabs">
        {Array.from(
          new Set([
            "All",
            ...Object.values(widgets).map((w) => w.category),
            ...future.map((w) => w.category),
          ]),
        ).map((tab) => (
          <button
            key={tab}
            aria-pressed={tab === category}
            onClick={() => filter(tab)}
          >
            {t(tab)}
          </button>
        ))}
      </div>
      <div className="library">
        {available.map((w) => (
          <article key={w.id} className="panel">
            <Preview
              item={samples.find((x) => x.kind === w.id)!}
              track={s.demo}
              mini
            />
            <footer>
              <div>
                <h3 className="flex items-center gap-2">
                  {w.id === "countdown" ? (
                    <Timer />
                  ) : w.id === "chat" ? (
                    <MessageSquare />
                  ) : w.id === "activity" ? (
                    <BellRing />
                  ) : (
                    <AudioLines />
                  )}
                  {t(w.name)}
                </h3>
                <p>{t(w.description)}</p>
                {w.id === "countdown" ? (
                  <small className="activity-providers">
                    Cinematic · Orbit · Island · Flip Clock
                  </small>
                ) : (
                  w.id !== "music" && (
                    <small className="activity-providers">
                      Twitch · {t("Demo")}
                    </small>
                  )
                )}
              </div>
              <button className="btn primary" onClick={() => add(w.id)}>
                <Plus />
                {t("Add overlay")}
              </button>
            </footer>
          </article>
        ))}
        {later.map(({ name, description, icon: Icon }) => (
          <article key={name} className="panel">
            <div className="future">
              <Icon />
            </div>
            <footer>
              <div>
                <h3>{t(name)}</h3>
                <p>{t(description)}</p>
              </div>
              <small className="soon">{t("Coming Soon")}</small>
            </footer>
          </article>
        ))}
      </div>
      {!available.length && !later.length && (
        <div className="empty">
          <Search />
          {t("No matching widgets")}
        </div>
      )}
    </div>
  );
}
function TwitchConnection({ studio: s }: { studio: Studio }) {
  const [client, setClient] = useState(s.twitchClientId);
  const { connection, login, message, code } = s.twitch;
  const valid = twitchClientIdSchema.safeParse(client).success;
  const busy = connection === "loading",
    linked = connection === "connected";
  return (
    <section className="panel connect mb-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2">
          <Twitch color="#ad8aff" />
          Twitch {login && "· " + login}
        </h2>
        <span className={"status " + connection}>
          <i className="dot" />
          {t(connection)}
        </span>
      </div>
      {!linked && !busy && (
        <>
          <p>
            {t(
              "Connect Twitch to show your chat and stream events. Demo mode works offline.",
            )}
          </p>
          <label className="stack">
            Twitch Client ID
            <input
              className="field"
              placeholder={t("Public app Client ID")}
              value={client}
              aria-invalid={!!client && !valid}
              aria-describedby="twitch-client-help"
              spellCheck={false}
              onChange={(e) => setClient(e.target.value.trim())}
              onKeyDown={(e) => {
                if (e.key === "Enter" && valid)
                  void send({ type: "twitchConnect", clientId: client });
              }}
            />
          </label>
          <p id="twitch-client-help" className={client && !valid ? "warn" : ""}>
            {t(
              client && !valid
                ? "Enter the Client ID from Twitch Developer Console."
                : "In Twitch Developer Console, open your Public app and copy its Client ID.",
            )}
          </p>
        </>
      )}
      {message && (
        <p role="status" className={busy ? "" : "warn"}>
          {t(message)}
        </p>
      )}
      {code && (
        <div className="flex items-center flex-wrap gap-2 mt-3">
          <code className="select-text">{code}</code>
          <button
            className="btn"
            onClick={() => send({ type: "twitchBrowser", page: "activation" })}
          >
            {t("Open Twitch activation page")} <ArrowUpRight />
          </button>
          <code className="select-text">{twitchActivationPage}</code>
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-4">
        {!busy && !linked && (
          <button
            className="btn primary"
            disabled={!valid}
            onClick={() => send({ type: "twitchConnect", clientId: client })}
          >
            {t("Connect Twitch")}
            <ArrowUpRight />
          </button>
        )}
        {!busy && !linked && (
          <button
            className="btn"
            title={twitchDeveloperConsole}
            onClick={() => send({ type: "twitchBrowser", page: "console" })}
          >
            {t("Get Client ID")} <ArrowUpRight />
          </button>
        )}
        {linked && !s.twitch.chat && (
          <button
            className="btn primary"
            onClick={() =>
              send({ type: "twitchConnect", clientId: s.twitchClientId })
            }
          >
            {t("Reconnect Twitch to read chat.")}
          </button>
        )}
        {s.twitchClientId && (
          <button
            className="btn"
            onClick={async () => {
              if (await send({ type: "twitchDisconnect" })) setClient("");
            }}
          >
            {t(busy ? "Cancel" : "Disconnect")}
          </button>
        )}
      </div>
    </section>
  );
}
export function Connections({ studio: s }: { studio: Studio }) {
  const [clientId, setClient] = useState(s.clientId),
    sp = s.spotify;
  const connected = sp.connection === "connected",
    busy = sp.connection === "loading";
  const valid = /^[a-zA-Z0-9]{32}$/.test(clientId);
  return (
    <div className="page">
      <Header
        title={t("Connections")}
        description={t("Manage music and stream events.")}
      />
      <MusicSources studio={s} />
      <TwitchConnection studio={s} />
      <div className="panel connect">
        <div className="flex items-center justify-between">
          <img className="spotify" alt="Spotify" src={logo} />
          <span className={"status " + sp.connection}>
            <i className="dot" />
            {t(sp.connection)}
          </span>
        </div>
        <p className="policy">
          <Info />
          {t(
            "The Spotify account connection is for private preview. OBS can show titles and artists from Windows media sessions.",
          )}
        </p>
        {connected && sp.trackId && (
          <button
            className="track-link"
            onClick={() => send({ type: "spotify", op: "open" })}
          >
            {sp.artworkUrl && <img src={sp.artworkUrl} alt="" />}
            <div>
              <h3>{sp.title}</h3>
              <p>
                {sp.artist} · {sp.album}
              </p>
            </div>
            <span>
              {t("Open in Spotify")} <ArrowUpRight />
            </span>
          </button>
        )}
        {connected && !sp.trackId && (
          <p>{t("No current track. Play a song in Spotify to see it here.")}</p>
        )}
        {!connected && !busy && (
          <>
            <label className="stack">
              {t("Client ID")}
              <input
                className="field"
                placeholder={t("Enter your Spotify app client ID")}
                value={clientId}
                onChange={(e) => setClient(e.target.value.trim())}
              />
            </label>
            <p>
              {t(
                "Register this redirect URI in the Spotify Developer Dashboard.",
              )}
            </p>
            <code className="select-text">
              http://127.0.0.1:{s.port}/callback
            </code>
            <p>
              {t(
                "Only current playback is read. The refresh token is encrypted on this device. Disconnect to delete it.",
              )}
            </p>
          </>
        )}
        {s.message && (
          <p role="status" className={busy ? "" : "warn"}>
            {t(s.message)}
          </p>
        )}
        <div className="flex gap-2 mt-5">
          {!connected && !busy && (
            <button
              className="btn primary"
              disabled={!valid || !s.status.online}
              onClick={() => send({ type: "connect", clientId })}
            >
              {t("Connect Spotify")}
              <ArrowUpRight />
            </button>
          )}
          {sp.connection === "error" && s.clientId && (
            <button
              className="btn"
              onClick={() => send({ type: "spotify", op: "retry" })}
            >
              {t("Retry")}
            </button>
          )}
          {s.clientId && (
            <button
              className="btn"
              onClick={() => {
                setClient("");
                send({ type: "spotify", op: "disconnect" });
              }}
            >
              {t(busy ? "Cancel" : "Disconnect")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
export function Settings({ studio: s }: { studio: Studio }) {
  const [port, update] = useState(String(s.port));
  const valid = Number.isInteger(+port) && +port >= 1024 && +port <= 65535;
  const save = (patch: Partial<Pick<Studio, "startup" | "tray" | "port">>) =>
    send(
      {
        type: "settings",
        startup: s.startup,
        tray: s.tray,
        port: s.port,
        ...patch,
      },
      "Settings saved",
    );
  return (
    <div className="page">
      <Header
        title={t("Settings")}
        description={t("Configure the local server and desktop behavior.")}
      />
      <h2>{t("Local server")}</h2>
      <div className="panel settings">
        <div className="list-row">
          <Server />
          <div className="grow">
            <h3>{t("Browser Source server")}</h3>
            <p>
              127.0.0.1 ·{" "}
              {s.language === "ru"
                ? "Подключений — " + s.status.clients
                : s.status.clients +
                  " connected " +
                  (s.status.clients === 1 ? "source" : "sources")}
            </p>
          </div>
          <span className={"status " + (s.status.online ? "" : "error")}>
            <i className="dot" />
            {t(s.status.online ? "Online" : "Offline")}
          </span>
        </div>
        <div className="list-row">
          <Settings2 />
          <div className="grow">
            <h3>{t("HTTP port")}</h3>
            <p>{t("Changing this port changes every OBS URL.")}</p>
          </div>
          <input
            className="field port"
            aria-label={t("HTTP port")}
            type="number"
            min="1024"
            max="65535"
            value={port}
            onChange={(e) => update(e.target.value)}
          />
          <button
            className="btn"
            disabled={!valid || (s.status.online && +port === s.port)}
            onClick={() => save({ port: +port })}
          >
            {t(s.status.online ? "Apply" : "Start server")}
          </button>
        </div>
      </div>
      <h2 className="quick-title">{t("Desktop")}</h2>
      <div className="panel settings">
        <div className="list-row">
          <Power />
          <div className="grow">
            <h3>{t("Launch at startup")}</h3>
            <p>{t("Open Overlay Studio when you sign in.")}</p>
          </div>
          <Toggle
            label={t("Launch at startup")}
            value={s.startup}
            onChange={(startup) => save({ startup })}
          />
        </div>
        <div className="list-row">
          <PanelBottom />
          <div className="grow">
            <h3>{t("Minimize to system tray")}</h3>
            <p>{t("Keep overlays running when you close the window.")}</p>
          </div>
          <Toggle
            label={t("Minimize to system tray")}
            value={s.tray}
            onChange={(tray) => save({ tray })}
          />
        </div>
      </div>
    </div>
  );
}
