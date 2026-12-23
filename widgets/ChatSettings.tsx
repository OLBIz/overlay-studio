import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  PanelsTopLeft,
  Waves,
  MessagesSquare,
  Filter,
  Sparkles,
  Radio,
  ArrowUpRight,
} from "lucide-react";
import { Choice, ColorField } from "../app/Controls";
import { Toggle } from "../app/Preview";
import { Row, slider, textField } from "../app/SettingFields";
import { chatDefaults, chatPresets, type ChatConfig } from "../shared/chat";
import { t } from "../shared/i18n";
import { go, send, useStudio } from "../app/state";

const panels = {
  Appearance: SlidersHorizontal,
  Layout: PanelsTopLeft,
  Animations: Waves,
  Messages: MessagesSquare,
  Filters: Filter,
  "Smart Features": Sparkles,
  Connections: Radio,
};
const presets = {
  Bubble: { opacity: 1, radius: 14, background: "#141419", gap: 9 },
  Glass: { opacity: 0.64, radius: 16, background: "#1d192b", gap: 8 },
  Minimal: { opacity: 0, radius: 0, background: "#141419", gap: 12 },
  Terminal: { opacity: 0.94, radius: 2, background: "#0b1011", gap: 4 },
};
export function ChatSettings({
  value: c,
  change,
}: {
  value: ChatConfig;
  change: (c: ChatConfig) => void;
}) {
  const [section, select] = useState("Appearance");
  const studio = useStudio((s) => s.studio)!;
  const { twitch } = studio;
  const update = (patch: Partial<ChatConfig>) => change({ ...c, ...patch });
  const range = (
    key: keyof ChatConfig,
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
  const toggle = (key: keyof ChatConfig, title: string) => (
    <Row title={title}>
      <Toggle
        label={t(title)}
        value={!!c[key]}
        onChange={(v) => update({ [key]: v })}
      />
    </Row>
  );
  const choice = (key: keyof ChatConfig, title: string, options: string[]) => (
    <Row title={title}>
      <Choice
        label={t(title)}
        value={String(c[key])}
        options={options}
        font={key === "font"}
        onChange={(v) => update({ [key]: v })}
      />
    </Row>
  );
  const color = (
    key: "accent" | "background" | "text" | "border" | "secondary",
    title: string,
  ) => (
    <Row title={title}>
      <ColorField
        label={t(title)}
        value={c[key]}
        initial={chatDefaults[key]}
        onChange={(v) => update({ [key]: v })}
      />
    </Row>
  );
  const field = (key: "blocked" | "ignored" | "reactions", title: string) =>
    textField(title, c[key], (v) => update({ [key]: v }), 500);
  const sections: Record<keyof typeof panels, ReactNode> = {
    Appearance: (
      <>
        {c.preset !== "Minimal" && (
          <>
            {color("background", "Background")}
            {range("opacity", "Opacity", 0, 1, 0.01, "%")}
            {color("border", "Border")}
            {range("borderOpacity", "Border opacity", 0, 1, 0.01, "%")}
            {c.preset !== "Terminal" && range("radius", "Corner radius", 0, 40)}
          </>
        )}
        {color("accent", "Accent")}
        {color("text", "Text color")}
        {color("secondary", "Secondary text")}
        {c.preset !== "Terminal" &&
          choice("font", "Font", ["Inter", "Segoe UI", "Georgia", "Consolas"])}
        {range("fontSize", "Font size", 12, 36)}
        {toggle("shadow", "Text shadow")}
        {range("badgeSize", "Badge size", 10, 36)}
        {range("emoteSize", "Emote size", 14, 64)}
      </>
    ),
    Layout: (
      <>
        {range("width", "Width", 240, 900)}
        {range("height", "Height", 160, 1200)}
        {range("scale", "Scale", 0.5, 2, 0.05, "%")}
        {range("padding", "Padding", 2, 32)}
        {range("gap", "Spacing", 0, 24)}
        {choice("direction", "Flow", ["Up", "Down"])}
        {choice("align", "Alignment", ["Left", "Center", "Right"])}
        {range("limit", "Visible messages", 1, 50, 1, "")}
      </>
    ),
    Animations: (
      <>
        {choice("motion", "Enter", ["Slide", "Spring", "Fade", "None"])}
        {choice("exit", "Exit", ["Fade", "Slide", "None"])}
        {range("speed", "Speed", 0.5, 2, 0.1, "×")}
        {range("lifetime", "Duration", 0, 300, 1, "s")}
        {range("idle", "Idle hide", 0, 300, 1, "s")}
        <p className="fit-info">{t("Set a timer to 0 to disable it.")}</p>
        {toggle("typewriter", "Typewriter")}
        {toggle("pop", "Emote pop")}
        {toggle("reduced", "Reduced motion")}
      </>
    ),
    Messages: (
      <>
        {toggle("username", "Username")}
        {toggle("colors", "Twitch name colors")}
        {toggle("avatars", "Initials")}
        {toggle("badges", "Badges")}
        {toggle("timestamps", "Timestamps")}
        {toggle("emotes", "Twitch emotes")}
      </>
    ),
    Filters: (
      <>
        {toggle("commands", "Hide commands")}
        {toggle("bots", "Hide known bots")}
        {toggle("links", "Hide links")}
        {toggle("repeats", "Hide repeats (10 s)")}
        {range("maxLength", "Character limit", 10, 2000, 1, "")}
        {field("ignored", "Hidden users")}
        {field("blocked", "Blocked words")}
        <p className="fit-info">{t("Separate entries with commas.")}</p>
      </>
    ),
    "Smart Features": (
      <>
        {toggle("grouping", "Smart Grouping")}
        {c.grouping && (
          <>
            {range("groupWindow", "Grouping window", 1, 60, 1, "s")}
            {range("groupLimit", "Group size", 2, 10, 1, "")}
          </>
        )}
        {toggle("hype", "Hype Mode")}
        {c.hype && (
          <>
            {range("hypeMin", "Unique viewers", 2, 50, 1, "")}
            {range("hypeWindow", "Reaction window", 1, 30, 1, "s")}
            {range("hypeDuration", "Hype duration", 1, 60, 1, "s")}
            {range("cooldown", "Cooldown", 0, 120, 1, "s")}
            {field("reactions", "Reactions (comma-separated)")}
          </>
        )}
        {toggle("spotlight", "Spotlight Mode")}
        {c.spotlight && (
          <>
            {range("spotDuration", "Pin duration", 2, 60, 1, "s")}
            {toggle("spotMods", "Highlight moderators")}
            {toggle("spotVip", "Highlight VIPs")}
          </>
        )}
      </>
    ),
    Connections: (
      <>
        <Row title="Twitch">
          <span
            className={"status " + (twitch.chat ? "connected" : "disconnected")}
          >
            <i className="dot" />
            {t(
              twitch.chat
                ? "connected"
                : twitch.connection === "connected"
                  ? "Chat unavailable"
                  : twitch.connection,
            )}
          </span>
        </Row>
        {twitch.login && <p className="fit-info">@{twitch.login}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => go("Connections")}>
            {t(twitch.chat ? "Connections" : "Connect Twitch")}
            <ArrowUpRight />
          </button>
          {studio.twitchClientId && (
            <button
              className="btn"
              onClick={() => send({ type: "twitchDisconnect" })}
            >
              {t("Disconnect")}
            </button>
          )}
        </div>
        <p className="fit-info">
          {t("Twitch is shared with Stream Activity.")}
        </p>
      </>
    ),
  };
  return (
    <aside className="inspector activity-settings chat-settings">
      <section>
        <h3>{t("Style preset")}</h3>
        <div className="activity-presets">
          {chatPresets.map((preset) => (
            <button
              key={preset}
              data-style={preset}
              aria-pressed={preset === c.preset}
              onClick={() => {
                if (c.preset !== preset) update({ preset, ...presets[preset] });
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
      {(Object.keys(panels) as (keyof typeof panels)[]).map((name) => {
        const Icon = panels[name];
        return (
          <section key={name}>
            <button
              className="section-toggle"
              aria-expanded={section === name}
              onClick={(e) => {
                select(section === name ? "" : name);
                const parent = e.currentTarget.parentElement;
                requestAnimationFrame(() =>
                  parent?.scrollIntoView({ block: "start" }),
                );
              }}
            >
              <Icon />
              {t(name)}
              <ChevronDown />
            </button>
            {section === name && (
              <div className="section-fields">{sections[name]}</div>
            )}
          </section>
        );
      })}
      <button className="btn reset" onClick={() => change({ ...chatDefaults })}>
        <RotateCcw />
        {t("Reset to defaults")}
      </button>
    </aside>
  );
}
