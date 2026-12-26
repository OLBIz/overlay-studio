import { CommunityCard, CommunityTools, useMatches } from "./creator/Library";
import { importProject, tr } from "./creator/state";
import { t } from "../shared/i18n";
import { useState, useEffect } from "react";
import {
  Plus,
  MonitorPlay,
  Languages,
  Palette,
  AudioLines,
  BellRing,
  Twitch,
  Search,
  MessageSquare,
  Timer,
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
import { Appearance, Button, Status } from "./System";
import { Choice } from "./Controls";
import { obsEndpoint } from "../shared/countdown";
import { modal, send, go, views } from "./state";
import { Preview, Toggle } from "./Preview";
import { MusicSources } from "./MusicSources";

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
export { Overview, Overlays } from "./Home";
export function Library({ studio: s }: { studio: Studio }) {
  const [search, setSearch] = useState(views.library.query),
    [category, filter] = useState(views.library.category),
    [samples] = useState(() =>
      Object.values(widgets).map((w) => makeItem(w.name, w.id)),
    );
  useEffect(() => {
    views.library = { query: search, category };
  }, [search, category]);
  const matches = (w: { category: string; name: string }) =>
    (category === "All" ||
      category === "Official" ||
      category === w.category) &&
    (w.name + " " + t(w.name) + " " + t(w.category))
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  const available = Object.values(widgets).filter(matches);
  const packages = useMatches(search, category);
  return (
    <div
      className="page"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void importProject(Array.from(e.dataTransfer.files));
      }}
    >
      <Header
        title={tr("Library", "Библиотека")}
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
      <CommunityTools />
      <div className="tabs cr-categories">
        {Array.from(
          new Set([
            "All",
            "Official",
            "Community",
            ...Object.values(widgets).map((w) => w.category),
          ]),
        ).map((tab) => (
          <button
            key={tab}
            aria-pressed={tab === category}
            onClick={() => filter(tab)}
          >
            {tab === "Official"
              ? tr("Official", "Официальные")
              : tab === "Community"
                ? tr("Community", "Сообщество")
                : t(tab)}
          </button>
        ))}
      </div>
      <div className="library">
        {packages.map((info) => (
          <CommunityCard key={info.manifest.id} info={info} />
        ))}
        {available.map((w) => (
          <article key={w.id} data-kind={w.id} className="panel official">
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
      </div>
      {!available.length && !packages.length && (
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
          <Twitch />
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
function OBSConnection({ studio: s }: { studio: Studio }) {
  const [host, setHost] = useState(s.obsEndpoint.host),
    [port, setPort] = useState(String(s.obsEndpoint.port)),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const { connected, current, version } = s.obsStatus;
  const endpoint = { host, port: Number(port) };
  async function connect() {
    fail("");
    setBusy(true);
    try {
      const status = await window.studio.obs(
        "connections",
        connected
          ? { op: "disconnect" }
          : { op: "connect", endpoint, password: password || undefined },
      );
      if (status.error) fail(t(status.error));
    } catch (e) {
      fail(t(String(e).split("Error: ").pop() ?? "OBS unavailable"));
    } finally {
      setPassword("");
      setBusy(false);
    }
  }
  return (
    <section className="panel connect obs-connect">
      <div className="cr-line justify-between">
        <h2 className="cr-line">
          <MonitorPlay /> OBS WebSocket
        </h2>
        <Status
          ok={connected}
          error={!!(error || s.obsStatus.error)}
          label={t(
            connected
              ? "connected"
              : error || s.obsStatus.error
                ? "error"
                : "disconnected",
          )}
        />
      </div>
      <p>
        {tr(
          "Optional. Connect for scene information and Countdown transitions. Browser Sources work without WebSocket.",
          "Необязательно. Подключите для просмотра сцен и переходов Countdown. Источники «Браузер» работают и без WebSocket.",
        )}
      </p>
      {connected ? (
        <p className="select-text">
          OBS {version} · {current?.name}
        </p>
      ) : (
        <>
          <p>{t("OBS → Tools → WebSocket Server Settings")}</p>
          <div className="cr-line">
            <label className="stack grow">
              {tr("Host", "Адрес")}
              <input
                className="field"
                value={host}
                onChange={(e) => setHost(e.target.value.trim())}
              />
            </label>
            <label className="stack">
              {tr("Port", "Порт")}
              <input
                type="number"
                min={1}
                max={65535}
                className="field port"
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </label>
            <label className="stack grow">
              {t("OBS password")}
              <input
                className="field"
                type="password"
                autoComplete="off"
                maxLength={512}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          </div>
        </>
      )}
      {(error || s.obsStatus.error) && (
        <p role="alert" className="warn">
          {error || t(s.obsStatus.error)}
        </p>
      )}
      <Button
        className="mt-4"
        busy={busy}
        disabled={!connected && !obsEndpoint.safeParse(endpoint).success}
        onClick={connect}
      >
        {connected ? t("Disconnect") : tr("Connect OBS", "Подключить OBS")}
      </Button>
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
    <div className="page integrations">
      <Header
        title={t("Connections")}
        description={t("Manage music and stream events.")}
      />
      <div className="jump-links">
        {["Windows", "Twitch", "Spotify", "OBS"].map((n, i) => (
          <button
            key={n}
            className="link"
            onClick={() =>
              document
                .querySelector(
                  [".windows-player", ".connect", ".spotify", ".obs-connect"][
                    i
                  ],
                )
                ?.closest(".panel")
                ?.scrollIntoView({ block: "start" })
            }
          >
            {n}
          </button>
        ))}
      </div>
      <MusicSources studio={s} />
      <h2 className="quick-title">{tr("Accounts & OBS", "Аккаунты и OBS")}</h2>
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
      <OBSConnection studio={s} />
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
    <div className="page prefs">
      <Header
        title={t("Settings")}
        description={t("Configure the local server and desktop behavior.")}
      />
      <h2>{t("Appearance")}</h2>
      <div className="panel settings">
        <div className="list-row">
          <Palette />
          <div className="grow">
            <h3>{tr("Theme", "Тема")}</h3>
            <p>
              {tr(
                "Only changes the app interface.",
                "Меняет только интерфейс приложения.",
              )}
            </p>
          </div>
          <Appearance />
        </div>
        <div className="list-row">
          <Languages />
          <h3 className="grow">{tr("Language", "Язык")}</h3>
          <Choice
            label={tr("Language", "Язык")}
            value={s.language === "ru" ? "Русский" : "English"}
            options={["English", "Русский"]}
            onChange={(v) =>
              send({
                type: "language",
                language: v === "English" ? "en" : "ru",
              })
            }
          />
        </div>
      </div>
      <h2 className="quick-title">{t("Local server")}</h2>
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
      <h2 className="quick-title">
        {tr("Storage & connections", "Данные и подключения")}
      </h2>
      <div className="panel settings">
        <div className="list-row">
          <Server />
          <div className="grow">
            <h3>{tr("Local projects", "Локальные проекты")}</h3>
            <p>
              {tr(
                "Projects stay on this computer. Export .owidget files in Creator Studio.",
                "Проекты хранятся на этом компьютере. Экспортируйте .owidget в Creator Studio.",
              )}
            </p>
          </div>
          <Button onClick={() => go("Creator Studio")}>Creator Studio</Button>
        </div>
        <div className="list-row">
          <MonitorPlay />
          <h3 className="grow">Windows · Spotify · Twitch · OBS</h3>
          <Button onClick={() => go("Connections")}>
            {tr("Manage services", "Управление сервисами")}
          </Button>
        </div>
      </div>
      <footer className="about cr-line">
        <i className="brand-mark" />
        <div>
          <h3>Overlay Studio 2.0</h3>
          <p>Creator Update · Make it yours.</p>
        </div>
        <button className="link ml-auto" onClick={() => go("Developer Center")}>
          Developer Center <ArrowUpRight />
        </button>
      </footer>
    </div>
  );
}
