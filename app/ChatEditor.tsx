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
  PinOff,
  Play,
  Send,
  Trash2,
  Undo2,
  Radio,
  MessageSquare,
} from "lucide-react";
import { urlFor, type ChatItem } from "../shared/model";
import {
  chatScenarios,
  chatSize,
  type ChatFrame,
  type ChatScenario,
} from "../shared/chat";
import { ChatFeed, emptyChat } from "../shared/chatFeed";
import { MockChatProvider, sampleChat } from "../providers/mockChat";
import { StreamChat } from "../widgets/StreamChat";
import { ChatSettings } from "../widgets/ChatSettings";
import { Choice, ColorField } from "./Controls";
import { EditorHeader, useWidgetConfig } from "./EditorShared";
import { useStudio, copy, send, go, toast } from "./state";
import { t } from "../shared/i18n";
import "./chatEditor.css";

export function ChatEditor({ item }: { item: ChatItem }) {
  const studio = useStudio((s) => s.studio)!;
  const { config, change, saved } = useWidgetConfig(item.id, item.config);
  const ru = studio.language === "ru";
  const [feed] = useState(() => new ChatFeed(config));
  const [mock] = useState(() => new MockChatProvider());
  const demo = useSyncExternalStore(feed.subscribe, feed.snapshot);
  const [live, setLive] = useState<ChatFrame>(emptyChat);
  const [testing, test] = useState(!studio.twitch.chat);
  const [scenario, choose] = useState<ChatScenario>("Message");
  const [text, write] = useState("");
  const [magnify, magnification] = useState(0);
  const [bg, select] = useState("Checkerboard"),
    [custom, tint] = useState("#342d48");
  const [fit, zoom] = useState(1),
    [actual, setActual] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const feedback = useRef<number>(0);
  const size = chatSize(config);
  const target = studio.sources[item.id] ?? 0;
  const url = urlFor(studio.port, item.id, item.kind);
  const frame = testing ? demo : live;
  const control = (op: "clear" | "open" | "sync" | "deleteTest") =>
    send({ type: "chatControl", id: item.id, op });
  useLayoutEffect(() => feed.configure(config), [feed, config]);
  useLayoutEffect(() => {
    const node = ref.current!;
    const observer = new ResizeObserver(() =>
      zoom(
        Math.min(
          1,
          (node.clientWidth - 24) / size.width,
          (node.clientHeight - 20) / size.height,
        ),
      ),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [size.width, size.height]);
  useEffect(() => {
    const off = mock.subscribe(feed.receive);
    mock.connect();
    for (const message of sampleChat(ru))
      feed.receive({ type: "message", message });
    const unwatch = window.studio.chat((id, frame) => {
      if (id === item.id) setLive(frame);
    });
    if (item.enabled) void control("sync");
    return () => {
      clearTimeout(feedback.current);
      if (item.enabled)
        void window.studio
          .send({ type: "chatControl", id: item.id, op: "unsubscribe" })
          .catch(() => {});
      off();
      unwatch();
      mock.disconnect();
      feed.dispose();
    };
  }, [feed, mock, item.id, item.enabled]);
  function pin(id: string | null) {
    if (testing) feed.receive({ type: "spotlight", id });
    else void send({ type: "chatPin", id: item.id, messageId: id });
  }
  function clear() {
    if (testing) {
      mock.cancel();
      feed.receive({ type: "clear" });
    } else void control("clear");
  }
  const last =
    frame.messages.some((m) => m.provider === "demo") ||
    frame.hype?.provider === "demo" ||
    frame.pinned?.provider === "demo";
  function remove() {
    if (!last) return;
    if (testing) feed.deleteLastTest();
    else void control("deleteTest");
  }
  const disabled =
    (scenario === "Hype Mode" && (!config.hype || !config.reactions.trim())) ||
    (scenario === "Smart Grouping" && !config.grouping) ||
    (scenario === "Spotlight Mode" && !config.spotlight);
  function run() {
    test(true);
    mock.run(scenario, config, text, ru);
    if (
      scenario === "Message" &&
      text.trim() &&
      !feed.snapshot().messages.some((m) => m.text === text.trim())
    ) {
      clearTimeout(feedback.current);
      feedback.current = window.setTimeout(() => {
        if (
          !feed.snapshot().messages.some((m) => m.text === text.trim()) &&
          !feed.snapshot().hype
        )
          toast("Message hidden by filters.");
      }, 90);
    }
  }
  const empty =
    (!frame.messages.length && !frame.pinned && !frame.hype) || frame.hidden;
  return (
    <div className="editor">
      <EditorHeader item={item} saved={saved} />
      <div className="edit-body">
        <div className="workspace activity-workspace chat-workspace">
          <div className="chat-toolbar">
            <div className="chat-switch">
              <button aria-pressed={testing} onClick={() => test(true)}>
                {t("Demo")}
              </button>
              <button aria-pressed={!testing} onClick={() => test(false)}>
                <Radio />
                {t("Live preview")}
              </button>
            </div>
            <div className="flex items-center gap-2">
              {bg === "Custom" && (
                <ColorField
                  label={t("Background")}
                  initial="#342d48"
                  value={custom}
                  onChange={tint}
                />
              )}
              <Choice
                label={t("Preview background")}
                options={["Checkerboard", "Dark", "Light", "Custom"]}
                value={bg}
                onChange={select}
              />
            </div>
          </div>
          <div
            className={
              "stage activity-stage chat-stage " +
              (bg === "Checkerboard" ? "grid-bg" : "")
            }
            style={{
              background:
                bg === "Light" ? "#ffffff" : bg === "Dark" ? "#000000" : custom,
            }}
            ref={ref}
          >
            <div
              className="stage-fit"
              style={{
                transform: "scale(" + (actual ? 1 : magnify || fit) + ")",
                alignSelf:
                  actual && config.direction === "Up"
                    ? "end"
                    : actual
                      ? "start"
                      : "center",
              }}
            >
              <StreamChat
                key={testing ? "demo" : "live"}
                frame={frame}
                config={config}
                onPin={config.spotlight ? pin : undefined}
              />
            </div>
            {empty && (
              <span className="chat-placeholder">
                <MessageSquare />
                {t(
                  testing
                    ? "Run a test to preview chat."
                    : !item.enabled
                      ? "Disabled"
                      : studio.twitch.chat
                        ? "Waiting for chat…"
                        : "Connect Twitch or send a test to OBS.",
                )}
              </span>
            )}
            <Zoom
              value={actual ? 1 : magnify}
              set={(n) => {
                setActual(false);
                magnification(n);
              }}
            />
            {fit < 1 && !magnify && (
              <button
                className="chat-fit"
                aria-pressed={actual}
                title={t(actual ? "Fit preview" : "Actual size")}
                onClick={() => setActual(!actual)}
              >
                {actual ? 100 : Math.round((magnify || fit) * 100)}%
              </button>
            )}
          </div>
          <div className="chat-tools">
            <small>
              {t(
                frame.pinned
                  ? "Pinned locally"
                  : config.spotlight
                    ? "Click a message to pin it."
                    : "Spotlight is off.",
              )}
            </small>
            {frame.pinned && (
              <button className="link" onClick={() => pin(null)}>
                <PinOff />
                {t("Unpin")}
              </button>
            )}
            <button
              className="icon"
              title={t("Delete last test message")}
              disabled={!last}
              onClick={remove}
            >
              <Undo2 />
            </button>
            <button
              className="icon"
              title={t(testing ? "Clear preview" : "Clear overlay")}
              disabled={empty && testing === false}
              onClick={clear}
            >
              <Trash2 />
            </button>
          </div>
          {testing && (
            <div className="simulator chat-simulator">
              <div className="chat-row">
                <Choice
                  label={t("Test scenario")}
                  value={scenario}
                  options={[...chatScenarios]}
                  onChange={(v) => choose(v as ChatScenario)}
                />
                {scenario === "Message" ? (
                  <input
                    className="field"
                    placeholder={t("Test message")}
                    aria-label={t("Test message")}
                    value={text}
                    maxLength={500}
                    onChange={(e) => write(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") run();
                    }}
                  />
                ) : (
                  <small>
                    {t(
                      disabled
                        ? "Enable this mode in Smart Features."
                        : "Preview only",
                    )}
                  </small>
                )}
                <button className="btn" disabled={disabled} onClick={run}>
                  <Play />
                  {t("Test")}
                </button>
              </div>
            </div>
          )}
          <div className="source activity-source">
            <div className="flex items-center gap-2 flex-wrap">
              <h3>{t("Browser Source")}</h3>
              <small className="mr-auto">
                {size.width} × {size.height} px
              </small>
              <span
                className={
                  "status " + (item.enabled && target ? "" : "disconnected")
                }
              >
                <i className="dot" />
                {t(
                  !item.enabled
                    ? "Disabled"
                    : !studio.status.online
                      ? "Offline"
                      : target
                        ? "Connected"
                        : "Waiting for OBS",
                )}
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
              {testing && (
                <button
                  className="btn primary"
                  aria-label={t("Send to OBS")}
                  disabled={
                    !item.enabled ||
                    !target ||
                    saved !== "Saved" ||
                    disabled ||
                    scenario === "Load test"
                  }
                  onClick={async () => {
                    if (
                      scenario !== "Load test" &&
                      (await send(
                        { type: "chatTest", id: item.id, scenario, text },
                        "Test sent to OBS",
                      ))
                    )
                      test(false);
                  }}
                >
                  <Send />
                  {t("Send to OBS")}
                </button>
              )}
              <button
                className="link chat-connect"
                onClick={() => go("Connections")}
              >
                Twitch ·{" "}
                {t(
                  studio.twitch.chat
                    ? "connected"
                    : studio.twitch.connection === "connected"
                      ? "Chat unavailable"
                      : studio.twitch.connection,
                )}
                <ArrowUpRight />
              </button>
            </div>
          </div>
        </div>
        <InspectorResize />
        <ChatSettings value={config} change={change} />
      </div>
    </div>
  );
}
