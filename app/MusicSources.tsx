import { useState } from "react";
import {
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronDown,
  CirclePlay,
  Disc3,
  Headphones,
  Link2,
  Music2,
  Radio,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { t } from "../shared/i18n";
import {
  automatic,
  identifyPlayer,
  canBind,
  isSpotifyApp,
  playerName,
  serviceKeys,
  services,
  serviceSource,
  sourceName,
  type Service,
} from "../shared/services";
import type { Studio } from "../shared/model";
import { send } from "./state";
import "./sources.css";

const symbols = { yandex: AudioLines, apple: Music2, youtube: CirclePlay };
export function MusicSources({ studio: s }: { studio: Studio }) {
  const [picker, pick] = useState<Service | "manual">("manual");
  const [scanning, scan] = useState(false),
    [scanned, scannedOnce] = useState(false);
  const select = (source: string) => send({ type: "player", source });
  const active = s.player === automatic;
  const track = s.live;
  const personal = isSpotifyApp(s.activeApp);
  const error = track.connection === "error";
  const status = error
    ? "Windows could not read media sessions."
    : track.connection === "loading"
      ? "Searching…"
      : track.trackId
        ? track.isPlaying
          ? "Playing"
          : "Paused"
        : "Waiting for music";
  async function search(key: Service | "manual") {
    pick(key);
    scan(true);
    scannedOnce(false);
    try {
      scannedOnce(!!(await send({ type: "scan" })));
    } finally {
      scan(false);
    }
  }
  function list(key: Service | "manual") {
    if (key !== picker || !scanned) return null;
    const sorted = s.players
      .filter((id) => key === "manual" || canBind(key, id))
      .sort(
        (a, b) =>
          Number(identifyPlayer(b) === key) - Number(identifyPlayer(a) === key),
      );
    return (
      <div className="source-list">
        <p>
          {t(
            sorted.length
              ? "Choose a player. A browser may share media from other tabs."
              : "No compatible player found. Start playback and search again.",
          )}
        </p>
        {sorted.map((id) => (
          <div key={id} className="player-row">
            <Headphones />
            <div className="min-w-0 grow">
              <h3 className="truncate">{t(playerName(id))}</h3>
              {id !== playerName(id) && (
                <small className="block truncate" title={id}>
                  {id}
                </small>
              )}
            </div>
            <button
              className="btn"
              onClick={async () => {
                const ok =
                  key === "manual"
                    ? await select(id)
                    : await send({ type: "bind", service: key, source: id });
                if (ok) scannedOnce(false);
              }}
            >
              {t(key === "manual" ? "Use in OBS" : "Link and use")}
            </button>
          </div>
        ))}
      </div>
    );
  }
  return (
    <>
      <div className="panel windows-player">
        <div className="source-row">
          <span className="symbol">
            <Radio />
          </span>
          <div className="grow">
            <h3>{t("Automatic detection")}</h3>
            <p>
              {t(
                "Follow the active Windows player, including browser tabs. Only share media you can broadcast.",
              )}
            </p>
          </div>
          {active && !error ? (
            <span className="status">
              <Check />
              {t("Selected")}
            </span>
          ) : (
            <button className="btn primary" onClick={() => select(automatic)}>
              {t(active ? "Retry" : "Follow Windows")}
            </button>
          )}
        </div>
        {s.player && (
          <div className="source-now" aria-live="polite">
            {track.artworkUrl ? (
              <img alt="" src={track.artworkUrl} />
            ) : (
              <span className="empty-art">
                <Disc3 />
              </span>
            )}
            <div className="min-w-0 grow">
              <small>
                {t(sourceName(s.player))}
                {active && s.activeApp
                  ? " · " + t(playerName(s.activeApp))
                  : ""}
              </small>
              <h3 className="truncate">{track.title || t(status)}</h3>
              {track.trackId && (
                <p className="truncate">
                  {[
                    track.artist,
                    t(status),
                    personal ? t("Private preview") : "OBS",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
            {error && !active && (
              <button className="btn" onClick={() => select(s.player)}>
                {t("Retry")}
              </button>
            )}
            <button className="btn" onClick={() => select("")}>
              {t("Stop tracking")}
            </button>
          </div>
        )}
        <div className="source-manual">
          <span>
            <Headphones />
            {t("Pin a single player")}
          </span>
          <button
            className="link"
            disabled={scanning}
            onClick={() => search("manual")}
          >
            <RefreshCw
              className={scanning && picker === "manual" ? "animate-spin" : ""}
            />
            {t(scanning && picker === "manual" ? "Searching…" : "Find players")}
          </button>
        </div>
        {list("manual")}
      </div>
      <div className="source-caption">
        <h2>{t("Music services")}</h2>
        <p>
          {t(
            "Open a service, play a song, then link its Windows player. Sign in directly in the service.",
          )}
        </p>
      </div>
      <div className="panel music-services">
        {serviceKeys.map((key) => {
          const Icon = symbols[key],
            id = s.bindings[key],
            source = serviceSource(key),
            selected = s.player === source,
            expanded = picker === key && scanned;
          return (
            <div key={key} className="service-block">
              <div className="source-row">
                <span className={"symbol " + key}>
                  <Icon />
                </span>
                <div className="min-w-0 grow">
                  <h3>{t(services[key].name)}</h3>
                  {id && (
                    <p className="truncate" title={id}>
                      {t(playerName(id))}
                    </p>
                  )}
                </div>
                <button
                  className="link"
                  onClick={() => send({ type: "openService", service: key })}
                >
                  {t("Open")}
                  <ArrowUpRight />
                </button>
                {id ? (
                  <>
                    {selected ? (
                      <span className="status">
                        <Check />
                        {t("Selected")}
                      </span>
                    ) : (
                      <button className="btn" onClick={() => select(source)}>
                        {t("Use in OBS")}
                      </button>
                    )}
                    <button
                      className="icon"
                      title={t("Unlink player")}
                      onClick={() =>
                        send({ type: "bind", service: key, source: "" })
                      }
                    >
                      <Unlink />
                    </button>
                  </>
                ) : (
                  <button
                    className="btn"
                    disabled={scanning}
                    aria-expanded={expanded}
                    onClick={() =>
                      expanded ? scannedOnce(false) : search(key)
                    }
                  >
                    {expanded ? <ChevronDown /> : <Link2 />}
                    {t(
                      expanded
                        ? "Close"
                        : scanning && picker === key
                          ? "Searching…"
                          : "Link player",
                    )}
                  </button>
                )}
              </div>
              {list(key)}
            </div>
          );
        })}
      </div>
      <div className="panel source-row demo-source">
        <span className="symbol">
          <Music2 />
        </span>
        <div className="grow">
          <h3>{t("Demo music")}</h3>
          <p>{t("Built-in tracks for previews and OBS")}</p>
        </div>
        {s.player ? (
          <button className="btn" onClick={() => select("")}>
            {t("Use demo")}
          </button>
        ) : (
          <span className="status">
            <Check />
            {t("Selected")}
          </span>
        )}
      </div>
    </>
  );
}
