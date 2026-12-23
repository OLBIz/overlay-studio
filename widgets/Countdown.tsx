import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { Clock3, Pause, Music2 } from "lucide-react";
import {
  digits,
  estimate,
  phaseOf,
  progress,
  sampleFrame,
  type CountdownConfig,
  type Sample,
} from "../shared/countdown";
import type { Playback } from "../shared/model";
import "./countdown.css";
type Props = {
  config: CountdownConfig;
  sample: Sample;
  track?: Playback | null;
  ru?: boolean;
};
export function CountdownSample({
  config,
  ru,
}: {
  config: CountdownConfig;
  ru?: boolean;
}) {
  return (
    <Countdown
      config={config}
      sample={sampleFrame(
        config,
        config.mode === "Stopwatch" ? 83000 : config.duration * 720,
      )}
      ru={ru}
    />
  );
}
function Track({
  c,
  track,
  ru,
}: {
  c: CountdownConfig;
  track?: Playback | null;
  ru: boolean;
}) {
  const [broken, fail] = useState("");
  if (!track && !c.placeholder) return null;
  const art = track?.artworkUrl;
  return (
    <div
      className="cd-song"
      key={track?.trackId}
      style={{ fontSize: c.musicSize, maxWidth: Math.min(c.musicWidth, 900) }}
    >
      {c.cover &&
        (art && broken !== art ? (
          <img alt="" src={art} onError={() => fail(art)} />
        ) : (
          <Music2 />
        ))}
      <span style={{ whiteSpace: c.musicWrap ? "normal" : "nowrap" }}>
        {track ? (
          <>
            {track.title} <em>{track.artist && " · " + track.artist}</em>
          </>
        ) : ru ? (
          "Нет музыки"
        ) : (
          "No music"
        )}
      </span>
    </div>
  );
}
const Flip = memo(
  function Flip({
    value,
    animate,
    ms,
  }: {
    value: string;
    animate: boolean;
    ms: number;
  }) {
    const old = useRef(value);
    useLayoutEffect(() => {
      old.current = value;
    }, [value]);
    return (
      <div className="cd-cards" aria-label={value}>
        {[...value].map((n, i) => {
          if (!/\d/.test(n)) return <span key={i}>{n}</span>;
          const prev = old.current[i];
          return (
            <div key={i} className="cd-card">
              {n}
              {animate && prev !== n && prev && (
                <div
                  key={n}
                  className="cd-turn"
                  style={{ animationDuration: ms + "ms" }}
                  aria-hidden
                >
                  <span>{prev}</span>
                  <span>{n}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  },
  (a, b) => a.value === b.value && a.ms === b.ms,
);
let ctx: CanvasRenderingContext2D | null;
function fit(
  text: string,
  font: string,
  width: number,
  size: number,
  spacing = 0,
) {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx || !text) return size;
  ctx.font = "500 100px " + font;
  return Math.min(
    size,
    width / (ctx.measureText(text).width / 100 + text.length * spacing + 0.15),
  );
}
function wrap(
  text: string,
  font: string,
  width: number,
  size: number,
  spacing: number,
  height: number,
) {
  const single = fit(text, font, width, size, spacing);
  if (single >= size * 0.9 || text.length < 16) return { text, size: single };
  let best = { text, size: single };
  const chars = Array.from(text);
  for (const count of [2, 3]) {
    const lines: string[] = [];
    let pos = 0;
    for (let i = 0; i < count - 1; i++) {
      const n = pos + Math.round((chars.length - pos) / (count - i));
      const gap = chars.slice(0, n + 1).lastIndexOf(" ");
      const end = gap > pos && gap >= n - 4 ? gap + 1 : n;
      lines.push(chars.slice(pos, end).join("").trim());
      pos = end;
    }
    lines.push(chars.slice(pos).join("").trim());
    const candidate = Math.min(
      height / (1.13 * count),
      ...lines.map((line) => fit(line, font, width, size, spacing)),
    );
    if (candidate > best.size)
      best = { text: lines.join("\n"), size: candidate };
  }
  return best;
}
export function Countdown({ config: c, sample: s, track, ru = false }: Props) {
  const bar = useRef<HTMLDivElement>(null),
    arc = useRef<SVGCircleElement>(null),
    tip = useRef<SVGGElement>(null);
  const reduced = useReducedMotion() || c.reduced;
  const up = s.remainingMs === null,
    paused = s.status === "paused",
    running = s.status === "running";
  const island = c.preset === "Island",
    orbit = c.preset === "Orbit",
    flip = c.preset === "Flip Clock";
  const read = (now: number) => {
    const value = estimate(s, now),
      seconds = up ? Math.floor(value / 1000) : Math.ceil(value / 1000);
    const phase =
      s.status === "completed"
        ? "completion"
        : s.status === "idle" && value === 0
          ? "normal"
          : phaseOf(c, up ? null : value);
    const age =
      s.status === "completed"
        ? s.age + now - s.anchor
        : Math.max(0, now - s.anchor - (s.remainingMs ?? 0));
    return {
      seconds,
      phase,
      hidden:
        phase === "completion" && c.end === "Hide" && age >= c.hold * 1000,
      age,
      run: s.runId,
    };
  };
  const [view, setView] = useState(() => read(performance.now()));
  const previous = useRef(view);
  const done = view.phase === "completion",
    final = view.phase === "final",
    attention = view.phase === "attention";
  const showText = done && c.end !== "Keep zeros";
  const fraction = !!c.progress && !up && !done;
  useLayoutEffect(() => {
    const line = bar.current,
      circle = arc.current,
      point = tip.current;
    let raf = 0,
      timeout = 0;
    function paint() {
      const now = performance.now(),
        next = read(now),
        old = previous.current;
      const p = progress(estimate(s, now), s.progressBaseMs);
      if (line) line.style.transform = "scaleX(" + p + ")";
      if (circle) circle.style.strokeDashoffset = String(100 * (1 - p));
      if (point)
        point.setAttribute("transform", "rotate(" + 360 * p + " 50 50)");
      if (
        next.phase !== old.phase ||
        next.seconds !== old.seconds ||
        next.hidden !== old.hidden ||
        old.run !== next.run
      ) {
        previous.current = next;
        setView(next);
      }
      if (document.hidden) return;
      if (running && next.phase !== "completion")
        raf = requestAnimationFrame(paint);
      else if (next.phase === "completion" && c.end === "Hide" && !next.hidden)
        timeout = window.setTimeout(
          paint,
          Math.max(1, c.hold * 1000 - next.age),
        );
    }
    function stop() {
      cancelAnimationFrame(raf);
      clearTimeout(timeout);
    }
    function visibility() {
      stop();
      if (!document.hidden) paint();
    }
    paint();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [c, s, fraction]);
  const prior = useRef(view);
  const oneTick =
    prior.current.run === view.run &&
    Math.abs(view.seconds - prior.current.seconds) === 1;
  useLayoutEffect(() => {
    prior.current = view;
  }, [view]);
  const animate = !!(oneTick && c.animate && !reduced && running && !s.resync);
  const value = digits(view.seconds * 1000, up, c.hours, ru);
  const accent = done
    ? c.completeColor
    : final
      ? c.finalColor
      : attention
        ? c.attentionColor
        : c.accent;
  const font = c.font === "Inter" ? '"Inter Variable", sans-serif' : c.font;
  const music = c.music && !!(track || c.placeholder);
  const expanded =
    !c.adaptive || attention || final || done || (music && c.inside);
  const padding = Math.min(c.padding, c.height * 0.16);
  const width = c.width - 2 * padding,
    height = c.height - 2 * padding;
  const songHeight = music ? Math.min(height * 0.32, c.musicSize * 2.6) : 0;
  const h = height - songHeight;
  const diameter = Math.min(c.diameter, width, h);
  const maxWidth = orbit
    ? diameter * 0.76
    : island
      ? width - Math.min(132, width * 0.34)
      : width * 0.95;
  const title = done ? "" : c.title;
  const sub = done ? "" : attention || final ? c.ready : c.subtitle;
  const showSub =
    sub && (!island || (expanded && (!music || !c.inside || attention)));
  const size = Math.min(
    island && final && c.adaptive ? c.fontSize * 1.16 : c.fontSize,
    orbit
      ? diameter * 0.235
      : island
        ? h * (final ? 0.53 : showSub ? 0.39 : 0.46)
        : h * (flip ? 0.51 : 0.53),
  );
  const { size: labelSize, text: label } = wrap(
    title,
    font,
    maxWidth,
    Math.min(18, h * 0.125, orbit ? diameter * 0.05 : island ? 12 : 18),
    0.22,
    (orbit ? diameter : h) * (island ? 0.27 : 0.14),
  );
  const { size: subtitleSize, text: subtitle } = wrap(
    sub,
    font,
    maxWidth,
    Math.min(16, h * 0.08, orbit ? diameter * 0.044 : island ? 12 : 16),
    0.15,
    (orbit ? diameter : h) * 0.11,
  );
  const finish = wrap(
    c.finish,
    font,
    maxWidth,
    Math.min(size * 0.82, h * 0.5),
    0.05,
    h * 0.75,
  );
  const text = showText ? finish.text : value;
  const digitSize = showText
    ? finish.size
    : Math.min(size, maxWidth / (value.length * (flip ? 0.84 : 0.68)));
  const labelWidth = title
    ? Math.max(
        ...label
          .split("\n")
          .map(
            (line) =>
              (maxWidth * labelSize) / fit(line, font, maxWidth, 1e6, 0.22),
          ),
      )
    : 0;
  const compact = Math.min(
    width,
    Math.max(
      width * 0.66,
      labelWidth + Math.min(width * 0.34, 120),
      digitSize * value.length * 0.65 + Math.min(width * 0.34, 120),
    ),
  );
  const bg = c.panel
    ? c.background +
      Math.round(c.opacity * 255)
        .toString(16)
        .padStart(2, "0")
    : "transparent";
  const styles = {
    "--cd-accent": accent,
    "--cd-text": c.text,
    "--cd-dim": c.secondary,
    "--cd-speed": reduced ? "0ms" : "850ms",
    "--cd-strength": c.pulse,
    "--cd-enter": reduced ? "0ms" : c.enterMs + "ms",
    fontFamily: font,
    color: c.text,
    width: c.width,
    height: c.height,
    padding,
    opacity: view.hidden ? 0 : 1,
    transition: "opacity " + (reduced ? 0 : c.exitMs) + "ms",
    alignItems:
      c.align === "Center"
        ? "center"
        : c.align === "Right"
          ? "flex-end"
          : "flex-start",
  } as CSSProperties;
  const song = music ? (
    <div className="cd-music" style={{ height: songHeight }}>
      <Track
        c={{ ...c, musicSize: Math.min(c.musicSize, songHeight / 2.5) }}
        track={track}
        ru={ru}
      />
    </div>
  ) : null;
  const inside = island && c.inside;
  const progressLine =
    fraction && !orbit ? (
      <div
        className="cd-track"
        style={{ height: Math.min(c.thickness, h * 0.07) }}
      >
        <div
          className="cd-fill"
          ref={bar}
          style={{ willChange: running ? "transform" : "auto" }}
        />
      </div>
    ) : null;
  return (
    <div
      style={{
        width: c.width * c.scale,
        height: c.height * c.scale,
        flex: "none",
      }}
    >
      <div
        className="cd-root"
        style={{ ...styles, transform: "scale(" + c.scale + ")" }}
        data-status={s.status}
        data-phase={view.phase}
        data-preset={c.preset}
        data-reduced={!!reduced}
        data-rtt={s.rtt}
        data-run={s.runId}
      >
        <motion.div
          className="cd-panel"
          initial={false}
          animate={{
            width: island && !expanded ? compact : orbit ? diameter : width,
            height:
              island && !expanded
                ? h * (label.includes("\n") ? 0.98 : 0.86)
                : orbit
                  ? diameter
                  : inside
                    ? height
                    : h,
          }}
          transition={{
            duration: reduced ? 0 : 0.35,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{
            background: bg,
            borderRadius: c.radius,
            border: c.border ? "1px solid " + c.secondary + "55" : "none",
            textShadow: c.shadow ? "0 2px 12px #08071870" : "none",
          }}
        >
          {island && (
            <>
              <div className="cd-icon">
                <Clock3 />
              </div>
              <div className="cd-light">{paused ? <Pause /> : <i />}</div>
            </>
          )}
          {orbit && fraction && (
            <svg
              className="cd-orbit"
              viewBox="0 0 100 100"
              style={{ transform: c.reverse ? "scaleX(-1)" : "none" }}
            >
              <circle
                className="cd-halo"
                cx="50"
                cy="50"
                r="49"
                strokeWidth=".32"
                strokeDasharray="1 3.05"
              />
              <circle
                cx="50"
                cy="50"
                r="43"
                stroke={c.secondary + "40"}
                strokeWidth={(100 * c.thickness) / diameter}
              />
              <circle
                ref={arc}
                cx="50"
                cy="50"
                r="43"
                pathLength="100"
                strokeDasharray="100"
                strokeLinecap="round"
                strokeWidth={(100 * c.thickness) / diameter}
                transform="rotate(-90 50 50)"
              />
              {c.dot && (
                <g ref={tip}>
                  <circle
                    cx="50"
                    cy="7"
                    r="1.55"
                    fill="currentColor"
                    stroke="none"
                  />
                </g>
              )}
            </svg>
          )}
          <div
            className="cd-stack"
            style={{
              width: maxWidth,
              gap: Math.min(island ? 3 : orbit ? 7 : 14, h * 0.028),
            }}
          >
            {title && (
              <div className="cd-title" style={{ fontSize: labelSize }}>
                {label}
              </div>
            )}
            <div
              className={"cd-clock" + (showText ? " cd-finish" : "")}
              style={{ fontSize: digitSize }}
            >
              {flip && !showText ? (
                <Flip value={value} animate={animate} ms={c.flipMs} />
              ) : (
                <span
                  key={text}
                  className={
                    animate || (showText && view.age < 350 && !s.resync)
                      ? "cd-tick"
                      : ""
                  }
                >
                  {text}
                </span>
              )}
            </div>
            {!island && progressLine}
            {showSub && (
              <div className="cd-sub" style={{ fontSize: subtitleSize }}>
                {subtitle}
              </div>
            )}
            {inside && song}
          </div>
          {island && progressLine}
          {paused && !island && <Pause className="cd-pause" />}
        </motion.div>
        {!inside && song}
      </div>
    </div>
  );
}
