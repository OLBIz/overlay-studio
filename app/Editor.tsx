import { t } from "../shared/i18n";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Pause,
  Play,
  SkipForward,
  TextCursorInput,
  VolumeX,
  Radio,
} from "lucide-react";
import { type Item, type Config, urlFor, type Playback } from "../shared/model";
import { widgets } from "../widgets/registry";
import { MockMusicProvider, type DemoAction } from "../providers/mock";
import { copy, go, send, useStudio } from "./state";
import logo from "./spotify.svg";
import { Preview } from "./Preview";
export function Editor({ item }: { item: Item }) {
  const studio = useStudio((s) => s.studio)!;
  const [config, setConfig] = useState(item.config),
    [saved, setSaved] = useState("Saved");
  const [test, setTest] = useState<Playback>(),
    [demo] = useState(() => new MockMusicProvider());
  const pending = useRef<Config | undefined>(undefined),
    timer = useRef<number>(0);
  useEffect(() => {
    return () => {
      demo.stop();
      clearTimeout(timer.current);
      if (pending.current)
        void send({ type: "config", id: item.id, config: pending.current });
    };
  }, [item.id, demo]);
  function change(value: Config) {
    setConfig(value);
    setSaved("Saving…");
    pending.current = value;
    if (timer.current) return;
    timer.current = window.setTimeout(async () => {
      timer.current = 0;
      const latest = pending.current;
      if (!latest) return;
      pending.current = undefined;
      const ok = await send({ type: "config", id: item.id, config: latest });
      if (!pending.current) setSaved(ok ? "Saved" : "Save failed");
    }, 65);
  }
  function run(action: DemoAction) {
    if (!test) {
      demo.current = local ? studio.demo : studio.live;
      demo.start(() => setTest(demo.current));
    }
    demo.run(action);
  }
  const [personal, setPersonal] = useState(!studio.player);
  const spotify =
    studio.spotify.connection === "connected" && !!studio.spotify.trackId;
  const local = personal && spotify && !test;
  const systemPrivate = studio.live.providerId === "windows-private" && !test;
  const Panel = widgets[item.kind].editor;
  const url = urlFor(studio.port, item.id, item.kind);
  return (
    <div className="editor">
      <div className="edit-head flex items-center gap-3">
        <button
          className="icon"
          title={t("Back to overlays")}
          onClick={() => go("My Overlays")}
        >
          <ArrowLeft />
        </button>
        <h2>{item.name}</h2>
        <small className="saved">
          {saved === "Saved" && <Check />}
          {t(saved)}
        </small>
        <button className="btn primary ml-auto" onClick={() => copy(item.id)}>
          <Copy />
          {t("Copy OBS URL")}
        </button>
      </div>
      <div className="edit-body">
        <div className="workspace">
          <Preview
            item={{ ...item, config }}
            track={local ? studio.spotify : (test ?? studio.live)}
            editor
          />
          {systemPrivate && !local && (
            <p className="policy">
              {t(
                "Spotify is available in private previews only. Its tracks and artwork are never sent to OBS.",
              )}
            </p>
          )}
          {spotify && (
            <div className="listen">
              <button
                onClick={() => send({ type: "spotify", op: "open" })}
                title={t("Open in Spotify")}
              >
                <img src={logo} alt="Spotify" />
                {t("Private preview")}
              </button>
              <button
                className="link"
                onClick={() => {
                  demo.run("none");
                  setTest(undefined);
                  setPersonal(!local);
                }}
              >
                {t(
                  local
                    ? systemPrivate
                      ? "Windows player"
                      : "Show OBS output"
                    : "Preview Spotify",
                )}
              </button>
            </div>
          )}
          <div className="simulator">
            <div className="flex items-center justify-between">
              <h3>{t("Test playback")}</h3>
              {test && (
                <button
                  className="link"
                  onClick={() => {
                    demo.run("none");
                    setTest(undefined);
                  }}
                >
                  <Radio />
                  {t("Return to live")}
                </button>
              )}
            </div>
            <p>{t("Preview only. Your OBS source stays unchanged.")}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => run("next")}>
                <SkipForward />
                {t("Next track")}
              </button>
              {(test ?? (local ? studio.demo : studio.live)).isPlaying ? (
                <button className="btn" onClick={() => run("pause")}>
                  <Pause />
                  {t("Pause")}
                </button>
              ) : (
                <button className="btn" onClick={() => run("resume")}>
                  <Play />
                  {t("Resume")}
                </button>
              )}
              <button className="btn" onClick={() => run("long")}>
                <TextCursorInput />
                {t("Long track title")}
              </button>
              <button className="btn" onClick={() => run("none")}>
                <VolumeX />
                {t("No music")}
              </button>
            </div>
          </div>
          <div className="source">
            <h3>
              {t("Browser Source")} {!item.enabled && " · " + t("Disabled")}
            </h3>
            <button title={url} onClick={() => copy(item.id)}>
              <code>{url}</code>
              <Copy />
            </button>
          </div>
        </div>
        <aside className="inspector">
          <Panel value={config} change={change} />
        </aside>
      </div>
    </div>
  );
}
