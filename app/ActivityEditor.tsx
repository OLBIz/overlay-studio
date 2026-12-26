import { InspectorResize, Zoom } from "./System";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowUpRight,
  Copy,
  Layers3,
  Radio,
  Send,
  SkipForward,
  Trash2,
  Users,
  CaseSensitive,
  Activity,
  WifiOff,
  ChevronsUp,
  Pin,
} from "lucide-react";
import { type ActivityItem, urlFor } from "../shared/model";
import {
  activitySize,
  eventTypes,
  type Scenario,
  type ActivityConfig,
} from "../shared/activity";
import { ActivityQueue } from "../shared/activityQueue";
import { MockStreamEventProvider, sample } from "../providers/mockActivity";
import {
  StreamActivity,
  eventNames,
  eventIcons,
} from "../widgets/StreamActivity";
import { ActivitySettings } from "../widgets/ActivitySettings";
import { AlertSound } from "../widgets/sound";
import { EditorHeader, useWidgetConfig } from "./EditorShared";
import { Choice, ColorField } from "./Controls";
import { t } from "../shared/i18n";
import { useStudio, copy, go, send, toast } from "./state";
import "./activityEditor.css";

const extras = {
  combo: ["Combo", Layers3],
  queue: ["Event queue", Users],
  long: ["Long username", CaseSensitive],
  subscriptions: ["Sub streak", ChevronsUp],
  load: ["Load test", Activity],
  error: ["Connection error", WifiOff],
} as const;
const names = {
  ...eventNames,
  ...Object.fromEntries(
    Object.entries(extras).map(([key, [name]]) => [key, name]),
  ),
} as Record<Scenario, string>;
function Stage({
  config,
  queue,
  pinned,
  pin,
}: {
  config: ActivityConfig;
  queue: ActivityQueue;
  pinned: boolean;
  pin: (value: boolean) => void;
}) {
  const frame = useSyncExternalStore(queue.subscribe, queue.snapshot);
  const ref = useRef<HTMLDivElement>(null);
  const [magnify, magnification] = useState(0);
  const [bg, setBg] = useState("Checkerboard"),
    [custom, setColor] = useState("#342d48"),
    [fit, setFit] = useState(1);
  const size = activitySize(config);
  useLayoutEffect(() => {
    const node = ref.current!;
    const observer = new ResizeObserver(() =>
      setFit(
        Math.min(
          1,
          (node.clientWidth - 32) / size.width,
          (node.clientHeight - 100) / size.height,
        ),
      ),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [size.width, size.height]);
  const tint = bg === "Dark" ? "#000000" : bg === "Light" ? "#ffffff" : custom;
  const [example] = useState(() => sample("follower"));
  const display =
    pinned && !frame.events.length
      ? { ...frame, phase: "expanded" as const, events: [example] }
      : frame;
  return (
    <div
      ref={ref}
      className={
        "stage activity-stage " + (bg === "Checkerboard" ? "grid-bg" : "")
      }
      style={{ background: tint }}
    >
      <div className="badge">
        <i className="dot" />
        {t(
          frame.events[0]?.provider === "twitch"
            ? "Live preview"
            : "Demo preview",
        )}
      </div>
      <div className="activity-background">
        <button
          className="icon"
          title={t("Keep sample visible")}
          aria-pressed={pinned}
          onClick={() => pin(!pinned)}
        >
          <Pin />
        </button>
        {bg === "Custom" && (
          <ColorField
            label={t("Background")}
            value={custom}
            initial="#342d48"
            onChange={setColor}
          />
        )}
        <Choice
          label={t("Preview background")}
          options={["Checkerboard", "Dark", "Light", "Custom"]}
          value={bg}
          onChange={setBg}
        />
      </div>
      <div
        className="stage-fit"
        style={{ transform: "scale(" + (magnify || fit) + ")" }}
      >
        <StreamActivity
          config={
            pinned && !frame.events.length
              ? { ...config, progressMotion: false }
              : config
          }
          frame={display}
        />
      </div>
      <Zoom value={magnify} set={magnification} />
      <small className="dims">
        {size.width} × {size.height} px
        {fit < 1 || magnify
          ? " · " + Math.round((magnify || fit) * 100) + "%"
          : ""}
      </small>
    </div>
  );
}
export function ActivityEditor({ item }: { item: ActivityItem }) {
  const studio = useStudio((s) => s.studio)!;
  const { config, change, saved } = useWidgetConfig(item.id, item.config);
  const [queue] = useState(() => new ActivityQueue(config)),
    [demo] = useState(() => new MockStreamEventProvider()),
    [audio] = useState(() => new AlertSound());
  const frame = useSyncExternalStore(queue.subscribe, queue.snapshot);
  const [scenario, choose] = useState<Scenario>("follower"),
    [pinned, pin] = useState(false);
  const initial = useRef(true);
  useLayoutEffect(() => queue.configure(config), [queue, config]);
  useEffect(() => {
    demo.start(
      (event) => queue.push(event),
      () => toast("Demo connection interrupted. Run another test to resume."),
    );
    const first = eventTypes.find((key) => config.events[key].enabled);
    if (first) {
      choose(first);
      queue.push(sample(first));
    }
    const off = window.studio.activity((id, msg) => {
      if (id !== item.id) return;
      if (initial.current) {
        queue.clear();
        initial.current = false;
      }
      queue.receive(msg);
    });
    return () => {
      off();
      demo.stop();
      queue.clear();
      audio.dispose();
    };
  }, [queue, demo, audio, item.id]);
  const connected = studio.sources[item.id] ?? 0;
  const event = frame.events[0];
  useEffect(() => {
    if (
      !event ||
      event.provider !== "demo" ||
      initial.current ||
      !config.sound ||
      connected
    )
      return;
    void audio
      .play(config, event.type)
      .catch(() => toast("Cannot play sound."));
    return () => audio.stop();
  }, [event?.id, audio, config.sound, connected]);
  const comboType = eventTypes.find(
    (key) => config.events[key].enabled && config.events[key].combo,
  );
  function run(key: Scenario) {
    if (key === "error") {
      demo.run(key);
      return;
    }
    if (key === "combo" && (!config.combo || !comboType)) {
      toast("Enable combos and select an event type.");
      return;
    }
    if (initial.current) {
      queue.clear();
      initial.current = false;
    }
    pin(false);
    choose(key);
    demo.run(key, config.comboMin, comboType, config.minDonation);
  }
  function clear() {
    initial.current = false;
    demo.cancel();
    queue.clear();
    audio.stop();
    pin(false);
  }
  const url = urlFor(studio.port, item.id, item.kind);
  const selectedType =
    scenario === "subscriptions"
      ? "subscriber"
      : scenario === "long"
        ? "follower"
        : scenario;
  const canSend =
    selectedType === "combo"
      ? config.combo && !!comboType
      : selectedType === "queue"
        ? eventTypes.some((key) => config.events[key].enabled)
        : selectedType !== "error" &&
          selectedType !== "load" &&
          config.events[selectedType].enabled;
  const control = (op: "open" | "clear" | "skip") =>
    send({ type: "activityControl", id: item.id, op });
  const size = activitySize(config);
  return (
    <div className="editor">
      <EditorHeader item={item} saved={saved} />
      <div className="edit-body">
        <div className="workspace activity-workspace">
          <Stage config={config} queue={queue} pinned={pinned} pin={pin} />
          <div className="simulator">
            <div className="flex items-center gap-2 flex-wrap">
              <h3>{t("Test events")}</h3>
              <small className="mr-auto">
                {t("Queued")} · {frame.pending}
                {frame.dropped > 0
                  ? " / " + t("Dropped") + " " + frame.dropped
                  : ""}
              </small>
              <button
                className="link"
                disabled={!event}
                onClick={() => queue.skip()}
              >
                <SkipForward />
                {t("Skip")}
              </button>
              <button className="link" onClick={clear}>
                <Trash2 />
                {t("Clear queue")}
              </button>
            </div>
            <p className="combo-members">
              {frame.events.length > 1
                ? frame.events
                    .map((e) => e.displayName || e.username)
                    .join(" · ")
                : t("Preview only. Use Send to OBS to test your source.")}
            </p>
            <div className="event-buttons">
              {eventTypes.map((type) => {
                const Icon = eventIcons[type],
                  rule = config.events[type];
                return (
                  <button
                    className="btn"
                    key={type}
                    disabled={!rule.enabled}
                    aria-pressed={scenario === type}
                    onClick={() => run(type)}
                  >
                    <Icon style={{ color: rule.color }} />
                    {t(eventNames[type])}
                  </button>
                );
              })}
            </div>
            <div className="event-buttons extras">
              {(Object.keys(extras) as (keyof typeof extras)[]).map((key) => {
                const [name, Icon] = extras[key];
                return (
                  <button
                    className="btn"
                    key={key}
                    aria-pressed={scenario === key}
                    disabled={
                      (key === "long" && !config.events.follower.enabled) ||
                      (key === "subscriptions" &&
                        !config.events.subscriber.enabled)
                    }
                    onClick={() => run(key)}
                  >
                    <Icon />
                    {t(name)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="source activity-source">
            <div className="flex items-center gap-2 flex-wrap">
              <h3>{t("Browser Source")}</h3>
              <small className="mr-auto">
                {size.width} × {size.height} px
              </small>
              <span
                className={
                  "status " + (item.enabled && connected ? "" : "disconnected")
                }
              >
                <i className="dot" />
                {t(
                  !item.enabled
                    ? "Disabled"
                    : !studio.status.online
                      ? "Offline"
                      : connected
                        ? "Connected"
                        : "Waiting for OBS",
                )}
                {connected > 1 ? " ×" + connected : ""}
              </span>
            </div>
            <button title={url} onClick={() => copy(item.id)}>
              <code>{url}</code>
              <Copy />
            </button>
            <div className="obs-actions">
              <button
                className="btn"
                disabled={!studio.status.online}
                onClick={() => control("open")}
              >
                <ArrowUpRight />
                {t("Open in browser")}
              </button>
              <button
                className="btn primary"
                title={t(names[scenario])}
                aria-label={t("Send to OBS")}
                disabled={
                  !connected || !item.enabled || !canSend || saved !== "Saved"
                }
                onClick={() => {
                  if (scenario !== "load" && scenario !== "error")
                    void send(
                      { type: "activityTest", id: item.id, scenario },
                      "Test sent to OBS",
                    );
                }}
              >
                <Send />
                {t("Send to OBS")}
                <span>· {t(names[scenario])}</span>
              </button>
              {connected > 0 && item.enabled && (
                <>
                  <button
                    className="icon"
                    title={t("Skip in OBS")}
                    onClick={() => control("skip")}
                  >
                    <SkipForward />
                  </button>
                  <button
                    className="icon"
                    title={t("Clear OBS queue")}
                    onClick={() => control("clear")}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          </div>
          <button
            className="link activity-link"
            onClick={() => go("Connections")}
          >
            <Radio />
            Twitch · {t(studio.twitch.connection)}
            <ArrowUpRight />
          </button>
        </div>
        <InspectorResize />
        <ActivitySettings value={config} change={change} audio={audio} />
      </div>
    </div>
  );
}
