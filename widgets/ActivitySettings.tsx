import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  RotateCcw,
  Volume2,
  Upload,
  SlidersHorizontal,
  BellRing,
  Waves,
  Layers3,
  AudioLines,
} from "lucide-react";
import { Choice, ColorField } from "../app/Controls";
import { Toggle } from "../app/Preview";
import { toast } from "../app/state";
import { t } from "../shared/i18n";
import {
  activityDefaults as defaults,
  presets,
  eventTypes,
  tones,
  soundFile,
  type ActivityConfig,
  type EventType,
} from "../shared/activity";
import { eventNames, eventIcons } from "./StreamActivity";
import type { AlertSound } from "./sound";

type Props = {
  value: ActivityConfig;
  change: (config: ActivityConfig) => void;
  audio: AlertSound;
};
const sections = {
  Appearance: SlidersHorizontal,
  Events: BellRing,
  Animations: Waves,
  "Combo Mode": Layers3,
  Sound: AudioLines,
};
const styles = {
  Island: { radius: 30, background: "#141419", opacity: 1, height: 88 },
  Glass: { radius: 26, background: "#1c1c2b", opacity: 0.68, height: 88 },
  Minimal: { radius: 11, background: "#17171b", opacity: 1, height: 76 },
  Terminal: { radius: 12, background: "#0b1011", opacity: 1, height: 88 },
};
function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="prop">
      <span>{t(title)}</span>
      {children}
    </div>
  );
}
function slider(
  title: string,
  value: number,
  set: (n: number) => void,
  min: number,
  max: number,
  step = 1,
  unit = "",
) {
  return (
    <Row title={title}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{
          background:
            "linear-gradient(to right,var(--accent) " +
            ((value - min) / (max - min)) * 100 +
            "%,var(--track,#39393f) 0%)",
        }}
        aria-label={t(title)}
        onChange={(e) => set(+e.target.value)}
      />
      <output>
        {Number((unit === "%" ? value * 100 : value).toFixed(2))}
        {unit}
      </output>
    </Row>
  );
}
function textField(
  title: string,
  value: string,
  set: (v: string) => void,
  max = 180,
) {
  return (
    <label className="activity-field">
      {t(title)}
      <input
        className="field"
        maxLength={max}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function ActivitySettings({ value: c, change, audio }: Props) {
  const [section, select] = useState("Appearance"),
    [type, choose] = useState<EventType>("follower");
  const rule = c.events[type];
  const update = (patch: Partial<ActivityConfig>) => change({ ...c, ...patch });
  const edit = (patch: Partial<typeof rule>, target = type) =>
    update({
      events: { ...c.events, [target]: { ...c.events[target], ...patch } },
    });
  const range = (
    key: keyof ActivityConfig,
    title: string,
    min: number,
    max: number,
    step = 1,
    unit = "px",
  ) =>
    slider(
      title,
      Number(c[key]),
      (value) => update({ [key]: value }),
      min,
      max,
      step,
      unit,
    );
  const toggle = (key: keyof ActivityConfig, title: string) => (
    <Row title={title}>
      <Toggle
        label={t(title)}
        value={!!c[key]}
        onChange={(value) => update({ [key]: value })}
      />
    </Row>
  );
  const choice = (
    key: keyof ActivityConfig,
    title: string,
    options: string[],
  ) => (
    <Row title={title}>
      <Choice
        label={t(title)}
        value={String(c[key])}
        options={options}
        font={key === "font"}
        onChange={(value) => update({ [key]: value })}
      />
    </Row>
  );
  const color = (
    key: "border" | "terminalColor" | "background",
    title: string,
  ) => (
    <Row title={title}>
      <ColorField
        label={t(title)}
        value={c[key]}
        initial={defaults[key]}
        onChange={(value) => update({ [key]: value })}
      />
    </Row>
  );
  const picker = (
    <div className="activity-types">
      {eventTypes.map((key) => {
        const Icon = eventIcons[key];
        return (
          <button
            key={key}
            aria-pressed={type === key}
            title={t(eventNames[key])}
            onClick={() => choose(key)}
            style={{ color: c.events[key].color }}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
  const imported = soundFile.safeParse(rule.sound).success;
  const templates = (
    <p className="fit-info select-text">
      {"{username}  {amount}  {currency}  {months}  {viewers}  {count}"}
    </p>
  );
  const groups: Record<string, ReactNode> = {
    Appearance: (
      <>
        {range("width", "Width", 260, 620)}
        {range("height", "Height", 76, 160)}
        {range("scale", "Scale", 0.5, 2, 0.05, "%")}
        {color("background", "Background")}
        {range("opacity", "Opacity", 0, 1, 0.01, "%")}
        {color("border", "Border")}
        {range("radius", "Corner radius", 0, 48)}
        {c.preset === "Terminal"
          ? color("terminalColor", "Terminal text")
          : choice("font", "Font", [
              "Inter",
              "Segoe UI",
              "Georgia",
              "Consolas",
            ])}
        {range("fontSize", "Font size", 14, 26)}
        {range("iconSize", "Icon size", 16, 40)}
        {toggle("label", "Event label")}
        {toggle("username", "Username")}
        {toggle("description", "Description")}
        {toggle("progress", "Progress bar")}
      </>
    ),
    Events: (
      <>
        {picker}
        <Row title={eventNames[type]}>
          <Toggle
            label={t(eventNames[type])}
            value={rule.enabled}
            onChange={(enabled) => edit({ enabled })}
          />
        </Row>
        <Row title="Accent">
          <ColorField
            label={t("Accent")}
            value={rule.color}
            initial={defaults.events[type].color}
            onChange={(color) => edit({ color })}
          />
        </Row>
        {slider(
          "Priority",
          rule.priority,
          (priority) => edit({ priority }),
          0,
          9,
        )}
        {textField("Event label", rule.label, (label) => edit({ label }), 60)}
        {textField("Description", rule.description, (description) =>
          edit({ description }),
        )}
        {templates}
        <Row title="Minimum donation">
          <input
            className="field"
            aria-label={t("Minimum donation")}
            type="number"
            step=".01"
            min={0}
            max={10000000}
            value={c.minDonation}
            onChange={(e) =>
              update({
                minDonation: Math.min(10000000, Math.max(0, +e.target.value)),
              })
            }
          />
        </Row>
        {range("queueLimit", "Queue limit", 1, 500, 1, "")}
      </>
    ),
    Animations: (
      <>
        {range("speed", "Speed", 0.5, 2, 0.1, "×")}
        {choice("enter", "Enter", ["Expand", "Slide", "Fade"])}
        {choice("exit", "Exit", ["Collapse", "Slide", "Fade"])}
        {range("duration", "Duration", 1, 30, 0.5, "s")}
        {range("delay", "Gap", 0, 5, 0.1, "s")}
        {choice("idle", "Idle", ["Collapse", "Hide"])}
        {toggle("iconMotion", "Animate icon")}
        {toggle("progressMotion", "Animate progress")}
        {toggle("reduced", "Reduced motion")}
      </>
    ),
    "Combo Mode": (
      <>
        {toggle("combo", "Enable combos")}
        {range("comboWindow", "Time window", 0.5, 15, 0.5, "s")}
        {range("comboMin", "Minimum events", 2, 10, 1, "")}
        {range("comboMax", "Max duration", 2, 90, 1, "s")}
        {textField("Combo message", c.comboMessage, (comboMessage) =>
          update({ comboMessage }),
        )}
        {templates}
        {eventTypes.map((key) => (
          <Row key={key} title={eventNames[key]}>
            <Toggle
              label={t(eventNames[key])}
              value={c.events[key].combo}
              onChange={(combo) => edit({ combo }, key)}
            />
          </Row>
        ))}
      </>
    ),
    Sound: (
      <>
        {toggle("sound", "Enable sound")}
        {range("volume", "Volume", 0, 1, 0.01, "%")}
        {picker}
        <Row title={eventNames[type]}>
          <Choice
            label={t("Alert sound")}
            options={imported ? ["Imported", ...tones] : [...tones]}
            value={imported ? "Imported" : rule.sound}
            onChange={(sound) => {
              if (sound !== "Imported") edit({ sound });
            }}
          />
        </Row>
        <div className="activity-audio">
          <button
            className="btn"
            onClick={async () => {
              try {
                const sound = await window.studio.importSound();
                if (sound) edit({ sound });
              } catch {
                toast("Choose a valid MP3, WAV or OGG file up to 5 MB.");
              }
            }}
          >
            <Upload />
            {t("Import audio")}
          </button>
          <button
            className="btn"
            disabled={rule.sound === "Silent" || !c.volume}
            onClick={() =>
              audio.play(c, type).catch(() => toast("Cannot play sound."))
            }
          >
            <Volume2 />
            {t("Test sound")}
          </button>
        </div>
        <p className="fit-info">MP3 · WAV · OGG · 5 MB</p>
      </>
    ),
  };
  return (
    <aside className="inspector activity-settings">
      <section>
        <h3>{t("Style preset")}</h3>
        <div className="activity-presets">
          {presets.map((preset) => (
            <button
              key={preset}
              data-style={preset}
              aria-pressed={c.preset === preset}
              onClick={() => {
                if (c.preset !== preset) update({ preset, ...styles[preset] });
              }}
            >
              <i>
                <span />
                <b />
              </i>
              {preset}
            </button>
          ))}
        </div>
      </section>
      {Object.entries(sections).map(([name, Icon]) => (
        <section key={name}>
          <button
            className="section-toggle"
            aria-expanded={section === name}
            onClick={(e) => {
              select(section === name ? "" : name);
              const parent = e.currentTarget.parentElement;
              requestAnimationFrame(() =>
                parent?.scrollIntoView({ block: "nearest" }),
              );
            }}
          >
            <Icon />
            {t(name)}
            <ChevronDown />
          </button>
          {section === name && (
            <div className="section-fields">{groups[name]}</div>
          )}
        </section>
      ))}
      <button
        className="btn reset"
        onClick={() => change(structuredClone(defaults))}
      >
        <RotateCcw />
        {t("Reset to defaults")}
      </button>
    </aside>
  );
}
