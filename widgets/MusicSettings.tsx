import { t } from "../shared/i18n";
import { RotateCcw } from "lucide-react";
import { defaults, type Config } from "./schema";
import { Toggle } from "../app/Preview";
import type { ReactNode } from "react";
type Props = { value: Config; change: (c: Config) => void };
function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="prop">
      <span>{t(title)}</span>
      {children}
    </div>
  );
}
export function MusicSettings({ value: c, change }: Props) {
  const update = (p: Partial<Config>) => change({ ...c, ...p });
  function slider(
    k: "width" | "scale" | "radius" | "opacity" | "speed" | "hideAfter",
    title: string,
    min: number,
    max: number,
    step: number,
    unit = "px",
  ) {
    const percent = unit === "%";
    return (
      <Row title={title}>
        <input
          type="range"
          aria-label={t(title)}
          min={min}
          max={max}
          step={step}
          value={c[k]}
          onChange={(e) => update({ [k]: Number(e.target.value) })}
          style={{
            background:
              "linear-gradient(to right,#c4b5fd " +
              ((c[k] - min) / (max - min)) * 100 +
              "%, #39393f 0%)",
          }}
        />
        <output>
          {k === "hideAfter" && !c[k]
            ? "Off"
            : Number((c[k] * (percent ? 100 : 1)).toFixed(2)) + unit}
        </output>
      </Row>
    );
  }
  function select(
    k: "artwork" | "font" | "pause",
    title: string,
    options: string[],
  ) {
    return (
      <Row title={title}>
        <select
          aria-label={t(title)}
          value={c[k]}
          onChange={(e) => update({ [k]: e.target.value })}
        >
          {options.map((v) => (
            <option key={v} value={v}>
              {t(v)}
            </option>
          ))}
        </select>
      </Row>
    );
  }
  function toggle(
    k: "automatic" | "artist" | "label" | "progress" | "time" | "equalizer",
    title: string,
  ) {
    return (
      <Row title={title}>
        <Toggle
          label={t(title)}
          value={c[k]}
          onChange={(v) => update({ [k]: v })}
        />
      </Row>
    );
  }
  function color(k: "background" | "accent", title: string) {
    return (
      <Row title={title}>
        <label className="swatch">
          <input
            type="color"
            aria-label={t(title)}
            value={c[k]}
            onChange={(e) => update({ [k]: e.target.value })}
          />
          {c[k].toUpperCase()}
        </label>
      </Row>
    );
  }
  return (
    <>
      <section>
        <h3>{t("Style preset")}</h3>
        <div className="segments">
          {(["Glass", "Solid", "Adaptive"] as const).map((p) => (
            <button
              key={p}
              aria-pressed={p === c.preset}
              onClick={() =>
                update({
                  preset: p,
                  automatic: p === "Adaptive",
                  opacity: p === "Solid" ? 1 : p === "Adaptive" ? 0.94 : 0.86,
                })
              }
            >
              {t(p)}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{t("Layout")}</h3>
        {slider("width", "Width", 280, 620, 1)}
        {slider("scale", "Scale", 0.5, 2, 0.05, "%")}
        {slider("radius", "Corner radius", 0, 48, 1)}
        {select("font", "Font", ["Inter", "Segoe UI", "Georgia", "Consolas"])}
        {select("artwork", "Cover art", ["Left", "Right", "Hidden"])}
      </section>
      <section>
        <h3>{t("Appearance")}</h3>
        {toggle("automatic", "Colors from artwork")}
        {!c.automatic && (
          <>
            {color("background", "Background")}
            {color("accent", "Accent")}
          </>
        )}
        {slider("opacity", "Opacity", 0, 1, 0.01, "%")}
      </section>
      <section>
        <h3>{t("Elements")}</h3>
        {toggle("label", "Now playing label")}
        {toggle("artist", "Artist")}
        {toggle("time", "Time")}
        {toggle("progress", "Progress bar")}
        {toggle("equalizer", "Decorative equalizer")}
      </section>
      <section>
        <h3>{t("Motion & behavior")}</h3>
        {slider("speed", "Speed", 0.5, 2, 0.1, "×")}
        {select("pause", "On pause", ["Collapse", "Keep visible", "Hide"])}
        {slider("hideAfter", "Hide after", 0, 120, 1, "s")}
      </section>
      <button className="btn reset" onClick={() => change({ ...defaults })}>
        <RotateCcw />
        {t("Reset to defaults")}
      </button>
    </>
  );
}
