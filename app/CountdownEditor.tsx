import { InspectorResize, Zoom } from "./System";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Copy,
  Play,
  Pause,
  RotateCcw,
  Flag,
  Radio,
  ArrowUpRight,
  Check,
} from "lucide-react";
import { musicMetadata, urlFor, type CountdownItem } from "../shared/model";
import {
  estimate,
  sampleFrame,
  type ClockReply,
  type Sample,
  type ClockCommand,
} from "../shared/countdown";
import { t } from "../shared/i18n";
import { EditorHeader, useWidgetConfig } from "./EditorShared";
import { Choice } from "./Controls";
import { useStudio, copy, send, toast } from "./state";
import { CountdownSettings } from "../widgets/CountdownSettings";
import { Countdown } from "../widgets/Countdown";
import "./countdownEditor.css";
export function CountdownEditor({ item }: { item: CountdownItem }) {
  const studio = useStudio((s) => s.studio)!;
  const { config: c, change, saved } = useWidgetConfig(item.id, item.config);
  const ru = studio.language === "ru",
    url = urlFor(studio.port, item.id, item.kind);
  const [data, set] = useState<ClockReply & { sample: Sample }>();
  const [demo, test] = useState<Sample>();
  useEffect(() => test(undefined), [c.mode]);
  const [magnify, magnification] = useState(0);
  const [bg, background] = useState("Dark"),
    [fit, zoom] = useState(1),
    [offset, adjust] = useState("60");
  const [confirm, ask] = useState<"reset" | "finish">(),
    [withOBS, include] = useState(false),
    [busy, wait] = useState(false),
    [offline, disconnect] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const sample = data?.sample,
    active = sample?.status === "running" || sample?.status === "paused",
    paused = sample?.status === "paused",
    up = c.mode === "Stopwatch",
    scheduled = c.mode === "Scheduled Countdown";
  const ready = saved === "Saved" && !busy && !!sample && !offline;
  const invalidDate = scheduled && (!c.target || c.target.utc <= Date.now());
  const canArm = !!data?.obs.connected && !!c.obs.target;
  const armed = sample?.armed,
    pending = data?.journal[0]?.status === "pending";
  const target = c.obs.target;
  const size = {
    width: Math.ceil(c.width * c.scale),
    height: Math.ceil(c.height * c.scale),
  };
  const sync = async (cmd?: ClockCommand) => {
    const start = performance.now();
    try {
      const reply = await window.studio.clock(item.id, cmd);
      const now = performance.now();
      const next = {
        ...reply,
        sample: {
          ...reply.frame,
          anchor: cmd && cmd.withOBS ? now : (now + start) / 2,
        },
      };
      set((old) =>
        old && old.frame.revision > reply.frame.revision ? old : next,
      );
      disconnect(false);
      if (reply.error && cmd) {
        if (reply.error === "Confirm finish") {
          include(false);
          ask("finish");
        } else toast(reply.error);
      }
    } catch {
      disconnect(true);
    }
  };
  useEffect(() => {
    const refresh = () => void sync();
    refresh();
    const timer = setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [item.id, saved]);
  useLayoutEffect(() => {
    const node = stage.current!;
    const resize = new ResizeObserver(() =>
      zoom(
        Math.min(
          1,
          (node.clientWidth - 24) / size.width,
          (node.clientHeight - 32) / size.height,
        ),
      ),
    );
    resize.observe(node);
    return () => resize.disconnect();
  }, [size.width, size.height]);
  const run = async (
    op: ClockCommand["op"],
    extra: Partial<ClockCommand> = {},
  ) => {
    if (!sample || busy || demo) return;
    wait(true);
    ask(undefined);
    await sync({
      commandId: crypto.randomUUID(),
      expectedRevision: sample.revision,
      op,
      ...extra,
    });
    wait(false);
  };
  const request = (op: "reset" | "finish") => {
    include(false);
    ask(op);
  };
  const shift = (delta: number) => {
    if (sample && estimate(sample, performance.now()) + delta <= 0)
      request("finish");
    else void run("adjust", { delta });
  };
  useEffect(() => {
    if (!demo || demo.status !== "running" || demo.remainingMs !== null) return;
    const timer = setTimeout(
      () =>
        test({
          ...demo,
          elapsedMs: 12000,
          status: "completed",
          anchor: performance.now(),
        }),
      12000,
    );
    return () => clearTimeout(timer);
  }, [demo]);
  const scenario = (name: string) => {
    const seconds =
      name === "Normal"
        ? Math.max(60, c.attention + 1)
        : name === "Attention"
          ? c.attention
          : name === "Final"
            ? c.final
            : name === "Completion"
              ? 0
              : 12;
    test({
      ...sampleFrame(
        c,
        up && name === "12 s" ? 0 : seconds * 1000,
        name === "Completion"
          ? "completed"
          : name === "12 s"
            ? "running"
            : "paused",
      ),
      progressBaseMs:
        name === "12 s" ? 12000 : Math.max(c.duration, seconds) * 1000,
      runId: crypto.randomUUID(),
      ...(name !== "Pause" && name !== "12 s" && name !== "Completion"
        ? { status: "idle" as const }
        : {}),
    });
  };
  const dry = target
    ? "Program → " +
      target.name +
      " · " +
      t("At zero") +
      " + " +
      c.obs.delay +
      " s" +
      (c.obs.guard ? " · " + t("Only from the starting scene") : "")
    : "";
  return (
    <div className="editor">
      <EditorHeader item={item} saved={saved} />
      <div className="edit-body">
        <div className="workspace activity-workspace chat-workspace timer-workspace">
          <div className="chat-toolbar">
            <div className="chat-switch">
              <button aria-pressed={!demo} onClick={() => test(undefined)}>
                <Radio />
                {t("Live preview")}
              </button>
              <button
                aria-pressed={!!demo}
                onClick={() => {
                  ask(undefined);
                  scenario("12 s");
                }}
              >
                {t("Demo")}
              </button>
            </div>
            <Choice
              label={t("Preview background")}
              value={bg}
              onChange={background}
              options={["Checkerboard", "Dark", "Light"]}
            />
          </div>
          <div
            ref={stage}
            className={
              "stage activity-stage cd-stage " +
              (bg === "Checkerboard" ? "grid-bg" : "")
            }
            style={{ background: bg === "Light" ? "#ffffff" : "#000000" }}
          >
            <div
              className="stage-fit"
              style={{ transform: "scale(" + (magnify || fit) + ")" }}
            >
              {(demo || sample) && (
                <Countdown
                  key={demo?.runId ?? "live"}
                  sample={demo ?? sample!}
                  config={c}
                  track={musicMetadata(studio.live, c)}
                  ru={ru}
                />
              )}
            </div>
            <Zoom value={magnify} set={magnification} />
            <span className="chat-fit">
              {size.width} × {size.height} ·{" "}
              {Math.round((magnify || fit) * 100)}%
            </span>
          </div>
          {demo ? (
            <div className="simulator">
              <h3>{t("Demo")}</h3>
              <p>{t("Preview only. Your OBS source stays unchanged.")}</p>
              <div className="event-buttons">
                {(up
                  ? ["12 s", "Pause", "Completion"]
                  : [
                      "Normal",
                      "Attention",
                      "Final",
                      "Pause",
                      "Completion",
                      "12 s",
                    ]
                ).map((n) => (
                  <button key={n} className="btn" onClick={() => scenario(n)}>
                    {t(n)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="simulator cd-controls">
              <div className="chat-row">
                <h3>{t("Live timer")}</h3>
                <small>
                  {sample && t(sample.status)} · OBS ×{" "}
                  {studio.sources[item.id] ?? 0}
                </small>
              </div>
              {(offline ||
                !studio.status.online ||
                !item.enabled ||
                data?.error) && (
                <p role="status">
                  {t(
                    offline
                      ? "Connection lost"
                      : !studio.status.online
                        ? "Server offline. Check Settings."
                        : !item.enabled
                          ? "Enable the widget in My Overlays to show it in OBS."
                          : (data?.error ?? ""),
                  )}
                </p>
              )}
              {c.obs.enabled && (
                <p>
                  {dry} ·{" "}
                  {t(armed ? "Armed" : pending ? "pending" : "Disarmed")}
                  {!canArm && " · " + t("Connect OBS to arm.")}
                </p>
              )}
              {confirm ? (
                <div className="cd-confirm">
                  <p>
                    {t(
                      confirm === "reset"
                        ? "Reset the active timer?"
                        : "Finish this timer now?",
                    )}
                  </p>
                  {confirm === "finish" && armed && (
                    <label>
                      <input
                        type="checkbox"
                        checked={withOBS}
                        onChange={(e) => include(e.target.checked)}
                      />{" "}
                      Program → {target?.name}
                    </label>
                  )}
                  <div className="event-buttons">
                    <button className="btn" onClick={() => ask(undefined)}>
                      {t("Cancel")}
                    </button>
                    <button
                      className="btn primary"
                      disabled={!ready}
                      onClick={() => run(confirm, { confirm: true, withOBS })}
                    >
                      <Check />
                      {t("Confirm")}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="event-buttons">
                    {!active ? (
                      <>
                        <button
                          className="btn primary"
                          disabled={
                            !ready || invalidDate || (c.obs.enabled && !canArm)
                          }
                          onClick={() =>
                            run("start", { withOBS: c.obs.enabled })
                          }
                        >
                          <Play />
                          {t(c.obs.enabled ? "Start & arm" : "Start")}
                        </button>
                        {c.obs.enabled && (
                          <button
                            className="btn"
                            disabled={!ready || invalidDate}
                            onClick={() => run("start")}
                          >
                            {t("Timer only")}
                          </button>
                        )}
                      </>
                    ) : (
                      !scheduled && (
                        <button
                          className="btn primary"
                          disabled={!ready}
                          onClick={() => run(paused ? "resume" : "pause")}
                        >
                          {paused ? <Play /> : <Pause />}
                          {t(paused ? "Resume" : "Pause")}
                        </button>
                      )
                    )}
                    <button
                      className="btn"
                      title={
                        sample?.status === "idle"
                          ? t("Start a timer first.")
                          : undefined
                      }
                      disabled={!ready || sample?.status === "idle"}
                      onClick={() => (active ? request("reset") : run("reset"))}
                    >
                      <RotateCcw />
                      {t("Reset")}
                    </button>
                    <button
                      className="btn"
                      title={active ? undefined : t("Start a timer first.")}
                      disabled={!active || !ready}
                      onClick={() => request("finish")}
                    >
                      <Flag />
                      {t("Finish now")}
                    </button>
                    {(armed || pending || (active && c.obs.enabled)) && (
                      <button
                        className="btn"
                        disabled={!ready || (!armed && !pending && !canArm)}
                        onClick={() => run(armed || pending ? "cancel" : "arm")}
                      >
                        {t(
                          armed || pending
                            ? "Cancel transition"
                            : "Arm transition",
                        )}
                      </button>
                    )}
                  </div>
                  {active && !scheduled && !up && (
                    <div className="event-buttons extras">
                      <button
                        className="btn"
                        disabled={!ready}
                        onClick={() => shift(-30000)}
                      >
                        −30 s
                      </button>
                      <button
                        className="btn"
                        disabled={!ready}
                        onClick={() => shift(30000)}
                      >
                        +30 s
                      </button>
                      <input
                        className="field"
                        aria-label={t("Seconds")}
                        value={offset}
                        type="number"
                        min={-604800}
                        max={604800}
                        onChange={(e) => adjust(e.target.value)}
                      />
                      <button
                        className="btn"
                        disabled={
                          !ready ||
                          !+offset ||
                          !Number.isInteger(+offset) ||
                          Math.abs(+offset) > 604800
                        }
                        onClick={() => shift(+offset * 1000)}
                      >
                        {t("Adjust seconds")}
                      </button>
                    </div>
                  )}
                  {scheduled && (
                    <p>
                      {t(
                        "Scheduled timers cannot pause. Reset to change the target.",
                      )}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
          <div className="source activity-source">
            <div className="chat-row">
              <h3>{t("Browser Source")}</h3>
              <button
                className="link"
                onClick={() => send({ type: "clockOpen", id: item.id })}
              >
                {t("Open in browser")} <ArrowUpRight />
              </button>
            </div>
            <button onClick={() => copy(item.id)}>
              <code>{url}</code>
              <Copy />
            </button>
          </div>
        </div>
        <InspectorResize />
        <CountdownSettings
          item={item}
          value={c}
          change={change}
          data={data}
          dry={dry}
          demo={!!demo}
          refresh={() => void sync()}
        />
      </div>
    </div>
  );
}
