import { useStudio } from "../app/state";
import { Choice, ColorField } from "../app/Controls";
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
  const studio = useStudio((s) => s.studio)!;
  const meterInfo =
    !studio.player && !studio.spotify.isPlaying
      ? "Demo tracks use a simulated rhythm."
      : !studio.player && studio.meter !== "player"
        ? "Waiting for local Spotify playback."
        : studio.meter === "system"
          ? "Using system volume. Other apps may affect the bars."
          : studio.meter === "player"
            ? "Following the player’s volume."
            : studio.meter === "unavailable"
              ? "Audio meter unavailable. Retrying…"
              : "Waiting for playback on Windows.";
  const update = (p: Partial<Config>) => change({ ...c, ...p });
  function slider(
    k:
      | "width"
      | "scale"
      | "radius"
      | "opacity"
      | "speed"
      | "hideAfter"
      | "sensitivity",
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
          onChange={(e) =>
            update({
              [k]: Number(e.target.value),
              ...(k === "scale" ? { fitSource: false } : {}),
            })
          }
          style={{
            background:
              "linear-gradient(to right,var(--accent) " +
              ((c[k] - min) / (max - min)) * 100 +
              "%, var(--track,#39393f) 0%)",
          }}
        />
        <output>
          {k === "hideAfter" && !c[k]
            ? t("Off")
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
        <Choice
          label={t(title)}
          options={options}
          value={c[k]}
          font={k === "font"}
          onChange={(value) => update({ [k]: value })}
        />
      </Row>
    );
  }
  function toggle(
    k:
      | "fitSource"
      | "automatic"
      | "artist"
      | "showSpotifyTrack"
      | "label"
      | "progress"
      | "time"
      | "equalizer",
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
        <ColorField
          label={t(title)}
          value={c[k]}
          initial={defaults[k]}
          onChange={(value) => update({ [k]: value })}
        />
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
        {toggle("fitSource", "Fit OBS source")}
        {!c.fitSource && slider("scale", "Scale", 0.5, 2, 0.05, "%")}
        {c.fitSource && (
          <p className="fit-info">
            {t("Resizes to fit your Browser Source. Try")} 800 ×{" "}
            {Math.ceil((800 * 96) / c.width)} px.
          </p>
        )}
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
        {toggle("showSpotifyTrack", "Spotify track in OBS")}
        <p className="fit-info">
          {t(
            "Title and artist from Windows media. Spotify artwork stays in private preview.",
          )}
        </p>
        {toggle("time", "Time")}
        {toggle("progress", "Progress bar")}
        {toggle("equalizer", "Rhythm bars")}
        {c.equalizer && (
          <>
            {slider("sensitivity", "Sensitivity", 0.5, 2, 0.05, "%")}
            <p className="fit-info">{t(meterInfo)}</p>
          </>
        )}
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
