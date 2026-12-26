import { Reset } from "../app/Reset";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ChevronDown,
  Clapperboard,
  CircleDot,
  Clock3,
  Columns3,
  Flag,
  MonitorPlay,
  PanelsTopLeft,
  Radio,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Waves,
} from "lucide-react";
import { Choice, ColorField } from "../app/Controls";
import { Toggle } from "../app/Preview";
import { Row, slider, textField } from "../app/SettingFields";
import { copy, send, useStudio } from "../app/state";
import { playCue, useCue } from "../app/timerAudio";
import { type CountdownItem } from "../shared/model";
import {
  defaults,
  labels,
  localTargets,
  modes,
  offline,
  sizes,
  type ClockReply,
  type CountdownConfig,
} from "../shared/countdown";
import { language, t } from "../shared/i18n";
const panels = {
  General: Settings2,
  Appearance: SlidersHorizontal,
  Layout: PanelsTopLeft,
  Phases: Timer,
  Animations: Waves,
  Completion: Flag,
  "Smart Scene Transition": Radio,
  "Smart Features": Sparkles,
  OBS: MonitorPlay,
};
const presets = {
  Cinematic: Clapperboard,
  Orbit: CircleDot,
  Island: Clock3,
  "Flip Clock": Columns3,
};
type Props = {
  item: CountdownItem;
  value: CountdownConfig;
  change: (c: CountdownConfig) => void;
  data?: ClockReply;
  dry: string;
  demo: boolean;
  refresh: () => void;
};
type Patch = (patch: Partial<CountdownConfig>) => void;
function Schedule({
  c,
  update,
  locked,
}: {
  c: CountdownConfig;
  update: Patch;
  locked: boolean;
}) {
  const [zone, setZone] = useState(
    c.target?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [local, setLocal] = useState(c.target?.local ?? "");
  const times = useMemo(() => localTargets(local, zone), [local, zone]);
  function edit(local: string, zone: string) {
    setZone(zone);
    setLocal(local);
    const options = localTargets(local, zone);
    update({
      target:
        options.length === 1 && options[0] > Date.now()
          ? { utc: options[0], local, zone }
          : null,
    });
  }
  return (
    <>
      <label className="activity-field">
        {t("Local date and time")}
        <input
          className="field"
          disabled={locked}
          type="datetime-local"
          step="1"
          value={local}
          onChange={(e) => edit(e.target.value, zone)}
        />
      </label>
      <label className="activity-field">
        {t("Time zone")}
        <input
          className="field"
          disabled={locked}
          list="zones"
          maxLength={80}
          value={zone}
          onChange={(e) => edit(local, e.target.value)}
        />
      </label>
      <datalist id="zones">
        {["UTC", ...Intl.supportedValuesOf("timeZone")].map((v) => (
          <option key={v}>{v}</option>
        ))}
      </datalist>
      {times.length > 1 && (
        <div className="stack">
          <p>{t("Choose UTC offset")}</p>
          {times.map((utc) => (
            <button
              key={utc}
              className={"btn " + (utc === c.target?.utc ? "primary" : "")}
              disabled={locked || utc <= Date.now()}
              onClick={() => update({ target: { local, zone, utc } })}
            >
              {new Intl.DateTimeFormat("en", {
                timeZone: zone,
                timeZoneName: "longOffset",
                hour: "2-digit",
                minute: "2-digit",
              }).format(utc)}{" "}
              · {new Date(utc).toISOString().slice(11, 16)} UTC
            </button>
          ))}
        </div>
      )}
      <p>
        {!times.length && local
          ? t("Invalid local time or zone")
          : !c.target || c.target.utc <= Date.now()
            ? t("Select a future date.")
            : new Date(c.target.utc).toISOString()}
      </p>
    </>
  );
}
function Sound({ c, update }: { c: CountdownConfig; update: Patch }) {
  const [outputs, set] = useState<MediaDeviceInfo[]>([]);
  const status = useCue((x) => x.status);
  useEffect(() => {
    const refresh = () =>
      void navigator.mediaDevices
        .enumerateDevices()
        .then((all) =>
          set(
            all.filter(
              (d) =>
                d.kind === "audiooutput" &&
                d.deviceId &&
                d.deviceId !== "default",
            ),
          ),
        )
        .catch(() => set([]));
    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () =>
      navigator.mediaDevices.removeEventListener("devicechange", refresh);
  }, []);
  const names = [
    "System default",
    ...outputs.map((d, i) => i + 1 + " · " + (d.label || t("Audio output"))),
  ];
  return (
    <>
      <Row title="Audio output">
        <Choice
          label={t("Audio output")}
          options={names}
          value={names[outputs.findIndex((d) => d.deviceId === c.output) + 1]}
          onChange={(s) =>
            update({ output: outputs[names.indexOf(s) - 1]?.deviceId ?? "" })
          }
        />
      </Row>
      <button
        className="btn"
        onClick={() => void playCue({ ...c, finish: true }, true)}
      >
        {t("Enable & test sound")}
      </button>
      <p>{t(status)}</p>
      <p>{t("Played once on this computer, outside Browser Source.")}</p>
    </>
  );
}
function Automation({
  item,
  value: c,
  data,
  dry,
  demo,
  refresh,
  update,
}: Props & { update: Patch }) {
  const endpoint = useStudio((s) => s.studio!.obsEndpoint);
  const [host, setHost] = useState(endpoint.host),
    [port, setPort] = useState(String(endpoint.port)),
    [password, secret] = useState("");
  const [busy, wait] = useState(false),
    [confirm, ask] = useState(""),
    [message, show] = useState("");
  const state = data?.obs ?? offline;
  const { target, enabled, guard, delay } = c.obs;
  const patch = (p: Partial<typeof c.obs>) =>
    update({ obs: { ...c.obs, ...p } });
  const selected = state.scenes.find(
    (s) =>
      target &&
      s.collection === target.collection &&
      (target.uuid ? s.uuid === target.uuid : s.name === target.name),
  );
  async function request(cmd: Parameters<typeof window.studio.obs>[1]) {
    if (busy) return;
    wait(true);
    show("");
    ask("");
    try {
      const s = await window.studio.obs(item.id, cmd);
      show(cmd.op === "test" ? t("Program confirmed") : "");
      if (s.connected) secret("");
    } catch (err) {
      show(
        t(
          String(err).split("Error: ").pop()?.slice(0, 120) ??
            "OBS unavailable",
        ),
      );
    } finally {
      wait(false);
      refresh();
    }
  }
  return (
    <div className="cd-obs">
      <p>{t("OBS → Tools → WebSocket Server Settings")}</p>
      <div className="chat-row">
        <input
          className="field"
          aria-label="Host"
          value={host}
          maxLength={253}
          onChange={(e) => setHost(e.target.value)}
        />
        <input
          aria-label={t("Port")}
          type="number"
          className="field"
          min="1"
          max="65535"
          value={port}
          onChange={(e) => setPort(e.target.value)}
        />
      </div>
      <input
        type="password"
        className="field"
        aria-label={t("OBS password")}
        placeholder={t("OBS password")}
        autoComplete="off"
        maxLength={512}
        value={password}
        onChange={(e) => secret(e.target.value)}
      />
      <div className="event-buttons">
        <button
          className="btn"
          disabled={busy || !host || +port < 1 || +port > 65535}
          onClick={() =>
            request({
              op: "connect",
              endpoint: { host, port: +port },
              password: password || undefined,
            })
          }
        >
          {t("Test connection")}
        </button>
        {state.connected && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => request({ op: "refresh" })}
          >
            {t("Refresh")}
          </button>
        )}
        <button
          className="btn"
          disabled={busy}
          onClick={() => request({ op: "disconnect" })}
        >
          {t("Disconnect")}
        </button>
      </div>
      <p role="status">
        {t(state.error || (state.connected ? "Connected" : "Disconnected"))}{" "}
        {state.version}{" "}
        {state.current &&
          " · " + state.current.collection + " / " + state.current.name}
      </p>
      {message && <p role="status">{message}</p>}
      {state.scenes.length > 0 && (
        <Row title="Target scene">
          <Choice
            label={t("Target scene")}
            options={state.scenes.map((s) => s.name)}
            value={selected?.name ?? t("Choose scene")}
            onChange={(name) => {
              ask("");
              patch({
                target: state.scenes.find((s) => s.name === name)!,
                enabled: false,
              });
            }}
          />
        </Row>
      )}
      {target && (
        <>
          <p>
            {target.collection} · {target.name}
          </p>
          {(selected || enabled) && (
            <Row title="Enable transition">
              <Toggle
                label={t("Enable transition")}
                value={enabled}
                onChange={(enabled) => patch({ enabled })}
              />
            </Row>
          )}
          <Row title="Only from the starting scene">
            <Toggle
              label={t("Only from the starting scene")}
              value={guard}
              onChange={(guard) => patch({ guard })}
            />
          </Row>
          {slider("Delay", delay, (delay) => patch({ delay }), 0, 120, 1, "s")}
          <div className="event-buttons">
            <button className="btn" onClick={() => show(dry)}>
              {t("Dry run")}
            </button>
            <button
              className="btn"
              disabled={!selected || demo || busy}
              onClick={() => ask(JSON.stringify(target))}
            >
              {t("Real test")}
            </button>
          </div>
          {confirm === JSON.stringify(target) && !demo && (
            <div className="stack">
              <p>
                {t("Switch Program now?")} → {target.name}
              </p>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() =>
                  request({
                    op: "test",
                    confirm: true,
                    target,
                    commandId: crypto.randomUUID(),
                  })
                }
              >
                {t("Confirm")}
              </button>
              <button className="link" onClick={() => ask("")}>
                {t("Cancel")}
              </button>
            </div>
          )}
        </>
      )}
      <p>{t("Keep Overlay Studio open. Re-arm after restarting.")}</p>
      <h3>{t("Action history")}</h3>
      {data?.journal.slice(0, 10).map((a) => (
        <p key={a.actionId}>
          {new Date(a.at).toLocaleTimeString()} · {a.target.name} ·{" "}
          {t(a.status)} {a.reason && " · " + t(a.reason)}{" "}
          {a.status === "unknown" && t("Check Program before a real test.")}
        </p>
      ))}
    </div>
  );
}
export function CountdownSettings(props: Props) {
  const { item, value: c, change, data } = props;
  const [section, select] = useState("General"),
    [name, rename] = useState(item.name),
    [duration, setDuration] = useState(String(c.duration));
  const update: Patch = (p) => change({ ...c, ...p });
  const up = c.mode === "Stopwatch",
    scheduled = c.mode === "Scheduled Countdown",
    locked = data?.frame.status !== "idle";
  const valid =
    Number.isInteger(+duration) && +duration >= 1 && +duration <= 604800;
  const toggle = (key: keyof CountdownConfig, title: string) => (
    <Row title={title}>
      <Toggle
        label={t(title)}
        value={!!c[key]}
        onChange={(v) => update({ [key]: v })}
      />
    </Row>
  );
  const color = (key: keyof CountdownConfig, title: string) => (
    <Row title={title}>
      <ColorField
        label={t(title)}
        initial={String(defaults[key])}
        value={String(c[key])}
        onChange={(v) => update({ [key]: v })}
      />
    </Row>
  );
  const range = (
    key: keyof CountdownConfig,
    title: string,
    min: number,
    max: number,
    step = 1,
    unit = "px",
  ) =>
    slider(
      title,
      Number(c[key]),
      (v) => update({ [key]: v }),
      min,
      max,
      step,
      unit,
    );
  const field = (key: keyof CountdownConfig, title: string) =>
    textField(title, String(c[key]), (v) => update({ [key]: v }), 120);
  const choice = (
    key: keyof CountdownConfig,
    title: string,
    options: string[],
  ) => (
    <Row title={title}>
      <Choice
        font={key === "font"}
        label={t(title)}
        value={String(c[key])}
        options={options}
        onChange={(v) => update({ [key]: v })}
      />
    </Row>
  );
  const sections: Record<keyof typeof panels, ReactNode> = {
    General: (
      <>
        <label className="activity-field">
          {t("Overlay name")}
          <input
            className="field"
            maxLength={54}
            value={name}
            onChange={(e) => rename(e.target.value)}
            onBlur={() => {
              if (name.trim() && name.trim() !== item.name)
                void send({ type: "rename", id: item.id, name: name.trim() });
              else rename(item.name);
            }}
          />
        </label>
        <Row title="Mode">
          {locked ? (
            <b>{t(c.mode)}</b>
          ) : (
            <Choice
              label={t("Mode")}
              value={c.mode}
              options={[...modes]}
              onChange={(v) => {
                const mode = v as CountdownConfig["mode"];
                if (mode !== c.mode)
                  update({
                    mode,
                    ...labels(mode, language === "ru"),
                    end:
                      mode === "Stopwatch" && c.end === "Keep zeros"
                        ? "Keep text"
                        : c.end,
                    obs: { ...c.obs, enabled: false },
                  });
              }}
            />
          )}
        </Row>
        {locked && <p>{t("Reset to change mode.")}</p>}
        {scheduled ? (
          <Schedule c={c} locked={locked} update={update} />
        ) : (
          !up && (
            <>
              <Row title="Duration (s)">
                <input
                  type="number"
                  aria-label={t("Duration (s)")}
                  className="field"
                  value={duration}
                  min={1}
                  max={604800}
                  aria-invalid={!valid}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDuration(v);
                    if (Number.isInteger(+v) && +v >= 1 && +v <= 604800)
                      update({ duration: +v });
                  }}
                  onBlur={() => {
                    if (!valid) setDuration(String(c.duration));
                  }}
                />
              </Row>
              {!valid && <p>1 – 604800 s</p>}
              {locked && <p>{t("Duration applies to the next start.")}</p>}
            </>
          )
        )}
        {toggle("hours", "Always show hours")}
        {field("title", "Top label")}
        {field("subtitle", "Subtitle")}
        {field("finish", "Final text")}
      </>
    ),
    Appearance: (
      <>
        {choice("font", "Font", ["Inter", "Segoe UI", "Georgia", "Consolas"])}
        {range("fontSize", "Font size", 24, 180)}
        {color("text", "Text color")}
        {color("secondary", "Secondary text")}
        {color("accent", "Accent")}
        {toggle("panel", "Background panel")}
        {c.panel && (
          <>
            {color("background", "Background")}
            {range("opacity", "Opacity", 0, 1, 0.01, "%")}
          </>
        )}
        {toggle("border", "Border")}
        {range("radius", "Corner radius", 0, 100)}
        {toggle("shadow", "Text shadow")}
        {!up && (
          <>
            {toggle("progress", "Progress")}
            {c.progress && (
              <>
                {range("thickness", "Thickness", 1, 14)}
                {c.preset === "Orbit" && (
                  <>
                    {toggle("reverse", "Counterclockwise")}
                    {toggle("dot", "End dot")}
                  </>
                )}
              </>
            )}
          </>
        )}
        {c.preset === "Orbit" && range("diameter", "Diameter", 100, 960)}
      </>
    ),
    Layout: (
      <>
        {range("width", "Width", 220, 1920)}
        {range("height", "Height", 80, 1080)}
        {range("scale", "Scale", 0.5, 2, 0.05, "%")}
        {range("padding", "Padding", 0, 32)}
        {choice("align", "Alignment", ["Left", "Center", "Right"])}
        {c.preset === "Island" &&
          c.music &&
          toggle("inside", "Music inside Island")}
      </>
    ),
    Phases: up ? (
      <p>{t("Stopwatch has no countdown phases.")}</p>
    ) : (
      <>
        {(["attention", "final"] as const).map((key) => {
          const title = key === "attention" ? "Attention" : "Final";
          const max = key === "final" ? c.attention : 3600;
          return (
            <Row key={key} title={title}>
              <input
                className="field"
                aria-label={t(title)}
                type="number"
                min={0}
                max={max}
                value={c[key]}
                onChange={(e) => {
                  const n = Math.max(
                    0,
                    Math.min(max, Math.trunc(+e.target.value)),
                  );
                  update(
                    key === "attention"
                      ? { attention: n, final: Math.min(c.final, n) }
                      : { final: n },
                  );
                }}
              />
              <span>s</span>
            </Row>
          );
        })}
        {field("ready", "Get ready label")}
        {color("attentionColor", "Attention")}
        {color("finalColor", "Final")}
        {range("pulse", "Pulse", 0, 1, 0.01, "%")}
      </>
    ),
    Animations: (
      <>
        {toggle("animate", "Animate digits")}
        {c.preset === "Flip Clock" &&
          range("flipMs", "Flip", 80, 900, 10, "ms")}
        {range("enterMs", "Enter", 0, 1500, 10, "ms")}
        {range("exitMs", "Exit", 0, 2000, 10, "ms")}
        {toggle("reduced", "Reduced motion")}
      </>
    ),
    Completion: (
      <>
        {choice(
          "end",
          "At finish",
          up ? ["Hide", "Keep text"] : ["Hide", "Keep text", "Keep zeros"],
        )}
        {c.end === "Hide" && range("hold", "Hold", 0, 600, 1, "s")}
        {color("completeColor", "Completion")}
        {toggle("sound", "Sound")}
        {c.sound && (
          <>
            {!up && toggle("beeps", "Final beeps")}
            {toggle("chime", "Finish sound")}
            {range("volume", "Volume", 0, 1, 0.01, "%")}
            <Sound c={c} update={update} />
          </>
        )}
      </>
    ),
    "Smart Scene Transition": up ? (
      <p>{t("Scene switching requires a countdown.")}</p>
    ) : (
      <Automation {...props} update={update} />
    ),
    "Smart Features": (
      <>
        {c.preset === "Island" && toggle("adaptive", "Adaptive Island")}
        {toggle("music", "Music Sync")}
        {c.music && (
          <>
            {toggle("cover", "Album art")}
            {range("musicSize", "Music size", 10, 30)}
            {range("musicWidth", "Max width", 80, 900)}
            {toggle("musicWrap", "Wrap long titles")}
            {toggle("placeholder", "Show placeholder")}
            {toggle("showSpotifyTrack", "Show Spotify title from Windows")}
            <p>{t("Uses Now Playing. Spotify artwork stays private.")}</p>
          </>
        )}
      </>
    ),
    OBS: (
      <>
        <p>
          {t("Add a Browser Source in OBS, paste the URL and set its size.")}
        </p>
        <h3>
          {Math.ceil(c.width * c.scale)} × {Math.ceil(c.height * c.scale)} px
        </h3>
        <div className="event-buttons">
          <button className="btn" onClick={() => copy(item.id)}>
            {t("Copy OBS URL")}
          </button>
          <button
            className="btn"
            onClick={() => send({ type: "clockOpen", id: item.id })}
          >
            {t("Open in browser")}
          </button>
        </div>
      </>
    ),
  };
  return (
    <aside className="inspector activity-settings cd-settings">
      <section>
        <h3>{t("Style preset")}</h3>
        <div className="activity-presets">
          {(Object.keys(presets) as (keyof typeof presets)[]).map((preset) => {
            const Icon = presets[preset];
            return (
              <button
                key={preset}
                aria-pressed={preset === c.preset}
                onClick={() => {
                  if (preset === c.preset) return;
                  const [width, height] = sizes[preset],
                    island = preset === "Island";
                  update({
                    preset,
                    width,
                    height,
                    panel: island,
                    border: island,
                    radius: island ? 64 : 24,
                    fontSize: island
                      ? 50
                      : preset === "Orbit"
                        ? 68
                        : preset === "Cinematic"
                          ? 122
                          : 100,
                  });
                }}
              >
                <Icon />
                {preset}
              </button>
            );
          })}
        </div>
      </section>
      {(Object.keys(panels) as (keyof typeof panels)[]).map((key) => {
        const Icon = panels[key];
        return (
          <section key={key}>
            <button
              className="section-toggle"
              aria-expanded={section === key}
              onClick={(e) => {
                const el = e.currentTarget.parentElement;
                select(section === key ? "" : key);
                requestAnimationFrame(() =>
                  el?.scrollIntoView({ block: "nearest" }),
                );
              }}
            >
              <Icon />
              {t(key)}
              <ChevronDown />
            </button>
            {section === key && (
              <div className="section-fields">{sections[key]}</div>
            )}
          </section>
        );
      })}
      <Reset
        disabled={locked}
        apply={() => {
          change(structuredClone(defaults));
          setDuration(String(defaults.duration));
        }}
      />
    </aside>
  );
}
