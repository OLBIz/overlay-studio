import { InspectorResize } from "./System";
import { t } from "../shared/i18n";
import { useEffect, useState } from "react";
import {
  Copy,
  Pause,
  Play,
  SkipForward,
  TextCursorInput,
  VolumeX,
  Radio,
} from "lucide-react";
import {
  type Item,
  type MusicItem,
  type Config,
  forBroadcast,
  urlFor,
  type Playback,
} from "../shared/model";
import { widgets } from "../widgets/registry";
import { MockMusicProvider, type DemoAction } from "../providers/mock";
import { EditorHeader, useWidgetConfig } from "./EditorShared";
import { copy, send, useStudio } from "./state";
import logo from "./spotify.svg";
import { Preview } from "./Preview";
export function Editor({ item }: { item: Item }) {
  if (item.kind === "countdown") {
    const Timer = widgets.countdown.editor;
    return <Timer item={item} />;
  }
  if (item.kind === "chat") {
    const ChatEditor = widgets.chat.editor;
    return <ChatEditor item={item} />;
  }
  if (item.kind === "activity") {
    const ActivityEditor = widgets.activity.editor;
    return <ActivityEditor item={item} />;
  }
  return <MusicEditor item={item} />;
}
function MusicEditor({ item }: { item: MusicItem }) {
  const studio = useStudio((s) => s.studio)!;
  const { config, change, saved } = useWidgetConfig<Config>(
    item.id,
    item.config,
  );
  const [test, setTest] = useState<Playback>(),
    [demo] = useState(() => new MockMusicProvider());
  useEffect(() => () => demo.stop(), [demo]);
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
  const systemPrivate = studio.live.providerId === "windows-private";
  const spotifyInObs = systemPrivate && config.showSpotifyTrack && item.enabled;
  const canShowSpotifyTrack =
    systemPrivate &&
    !config.showSpotifyTrack &&
    item.enabled &&
    studio.status.online;
  const previewTrack = spotifyInObs
    ? forBroadcast(studio.live, true)
    : studio.live;
  const outputNotice = !studio.status.online
    ? "Server offline. Check Settings."
    : !item.enabled
      ? "Enable the widget in My Overlays to show it in OBS."
      : canShowSpotifyTrack
        ? "Show the title and artist from Windows on this widget."
        : studio.live.connection === "error"
          ? "Windows could not read media sessions."
          : studio.live.connection === "loading"
            ? "Searching…"
            : !studio.live.trackId
              ? "Waiting for music. Start playback in a compatible player."
              : !studio.live.isPlaying
                ? "Playback is paused. The widget follows your pause settings in OBS."
                : undefined;
  const canDemo = studio.status.online && item.enabled && !!studio.player;
  const Panel = widgets[item.kind].editor;
  const url = urlFor(studio.port, item.id, item.kind);
  return (
    <div className="editor">
      <EditorHeader item={item} saved={saved} />
      <div className="edit-body">
        <div className="workspace">
          <Preview
            item={{
              ...item,
              config:
                spotifyInObs && !local && !test
                  ? { ...config, equalizer: false }
                  : config,
            }}
            track={local ? studio.spotify : (test ?? previewTrack)}
            editor
          />
          {outputNotice && (
            <div className="policy flex-wrap justify-between">
              <p role="status">{t(outputNotice)}</p>
              {canShowSpotifyTrack ? (
                <button
                  className="btn primary"
                  onClick={() => {
                    demo.stop();
                    setTest(undefined);
                    setPersonal(false);
                    change({ ...config, showSpotifyTrack: true });
                  }}
                >
                  {t("Show Spotify track in OBS")}
                </button>
              ) : null}
              {canDemo && (
                <button
                  className="btn"
                  title={t("Switch all OBS widgets to demo music")}
                  onClick={async () => {
                    if (await send({ type: "player", source: "" })) {
                      demo.stop();
                      setTest(undefined);
                      setPersonal(false);
                    }
                  }}
                >
                  {t("Use demo in OBS")}
                </button>
              )}
            </div>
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
        <InspectorResize />
        <aside className="inspector">
          <Panel value={config} change={change} />
        </aside>
      </div>
    </div>
  );
}
