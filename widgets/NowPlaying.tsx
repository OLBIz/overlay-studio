import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { position, type Config, type Playback } from "../shared/model";
import "@fontsource-variable/inter/index.css";
import "./widget.css";
export type Props = { config: Config; track: Playback; enabled?: boolean };
const clock = (ms: number) =>
  Math.floor(ms / 60000) +
  ":" +
  String(Math.floor(ms / 1000) % 60).padStart(2, "0");
function Progress({
  track,
  time,
  progress,
}: Pick<Config, "time" | "progress"> & { track: Playback }) {
  const bar = useRef<HTMLDivElement>(null),
    label = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    function tick() {
      const ms = position(track);
      if (bar.current)
        bar.current.style.transform =
          "scaleX(" + ms / (track.durationMs || 1) + ")";
      if (label.current) {
        const text = clock(ms) + " / " + clock(track.durationMs);
        if (text !== label.current.textContent)
          label.current.textContent = text;
      }
    }
    tick();
    if (track.isPlaying) {
      const id = setInterval(tick, progress ? 250 : 1000);
      return () => clearInterval(id);
    }
  }, [track, progress, time]);
  return (
    <div className="timeline">
      {progress && (
        <div className="rail">
          <div ref={bar} />
        </div>
      )}
      {time && <span ref={label} />}
    </div>
  );
}
function Title({ text, speed }: { text: string; speed: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const el = ref.current!,
      parent = el.parentElement!;
    let anim: Animation | undefined;
    function measure() {
      anim?.cancel();
      const diff = el.scrollWidth - parent.clientWidth;
      if (diff > 1 && !reduce)
        anim = el.animate(
          [
            { transform: "translateX(0)", offset: 0 },
            { transform: "translateX(0)", offset: 0.13 },
            { transform: "translateX(-" + diff + "px)", offset: 0.86 },
            { transform: "translateX(-" + diff + "px)", offset: 1 },
          ],
          {
            duration: (4000 + diff * 32) / speed,
            iterations: Infinity,
            direction: "alternate",
            easing: "ease-in-out",
          },
        );
    }
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    ro.observe(el);
    return () => {
      ro.disconnect();
      anim?.cancel();
    };
  }, [text, speed, reduce]);
  return (
    <div className="song-title" title={text}>
      <div ref={ref}>{text}</div>
    </div>
  );
}
function sample(image: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(image, 0, 0, 8, 8);
  const bytes = ctx.getImageData(0, 0, 8, 8).data;
  const avg = [0, 0, 0];
  for (let i = 0; i < bytes.length; i += 4)
    for (let k = 0; k < 3; k++) avg[k] += bytes[i + k] / 64;
  const peak = Math.max(1, ...avg);
  return {
    bg: avg.map((v) => Math.round(v * 0.36)).join(","),
    accent:
      "rgb(" +
      avg.map((v) => Math.round(104 + (151 * v) / peak)).join(",") +
      ")",
  };
}
export const NowPlaying = memo(function NowPlaying({
  track,
  config: c,
  enabled = true,
}: Props) {
  const reduced = useReducedMotion(),
    [palette, setPalette] = useState<ReturnType<typeof sample>>(),
    [expired, expire] = useState(false);
  useEffect(() => {
    if (!c.automatic || !track.artworkUrl) {
      setPalette(undefined);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        setPalette(sample(img));
      } catch {
        setPalette(undefined);
      }
    };
    img.src = track.artworkUrl;
    return () => {
      img.onload = null;
    };
  }, [c.automatic, track.artworkUrl]);
  useEffect(() => {
    expire(false);
    if (!track.isPlaying && c.hideAfter) {
      const id = setTimeout(
        () => expire(true),
        Math.max(0, track.lastUpdated + c.hideAfter * 1000 - Date.now()),
      );
      return () => clearTimeout(id);
    }
  }, [track.isPlaying, track.lastUpdated, c.hideAfter]);
  const compact = !track.isPlaying && c.pause === "Collapse";
  const show =
    enabled &&
    !!track.trackId &&
    (track.isPlaying || (!expired && c.pause !== "Hide"));
  const duration = reduced ? 0 : 0.34 / c.speed;
  const rgb =
    palette?.bg ??
    c.background
      .slice(1)
      .match(/../g)!
      .map((x) => parseInt(x, 16))
      .join(",");
  const color = palette?.accent ?? c.accent;
  const [r, g, b] = rgb.split(",").map(Number);
  const light = r * 0.2126 + g * 0.7152 + b * 0.0722 > 154;
  const transition = { duration, ease: "easeOut" as const };
  const appear = { opacity: 0, y: reduced ? 0 : 6 },
    visible = { opacity: 1, y: 0 };
  return (
    <div
      className="widget-box"
      style={{ width: c.width * c.scale, height: 96 * c.scale }}
    >
      <AnimatePresence>
        {show && (
          <motion.div
            className="island"
            data-light={light}
            data-preset={c.preset}
            data-compact={compact}
            initial={{ ...appear, scale: c.scale, width: c.width, height: 96 }}
            animate={{
              ...visible,
              width: compact ? Math.min(c.width, 246) : c.width,
              height: compact ? 62 : 96,
              scale: c.scale,
              backgroundColor: "rgba(" + rgb + "," + c.opacity + ")",
              borderRadius: c.radius,
              color,
            }}
            exit={appear}
            transition={transition}
            style={{
              fontFamily: c.font === "Inter" ? "Inter Variable" : c.font,
              flexDirection: c.artwork === "Right" ? "row-reverse" : "row",
              backgroundColor: "rgba(" + rgb + "," + c.opacity + ")",
              color,
              borderRadius: c.radius,
            }}
          >
            {c.artwork !== "Hidden" && (
              <motion.div
                className="cover"
                animate={{
                  width: compact ? 40 : 72,
                  height: compact ? 40 : 72,
                }}
                transition={transition}
              >
                <AnimatePresence initial={false}>
                  <motion.img
                    key={track.artworkUrl}
                    alt=""
                    src={track.artworkUrl}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={transition}
                  />
                </AnimatePresence>
              </motion.div>
            )}
            <div className="details">
              {!compact && (c.label || c.equalizer) && (
                <div className="now-label">
                  {c.label && (track.isPlaying ? "NOW PLAYING" : "PAUSED")}
                  {c.equalizer && track.isPlaying && (
                    <div className="eq" aria-hidden>
                      {[0.55, 0.8, 0.42, 1, 0.62, 0.86, 0.46].map((v, i) => (
                        <i
                          key={i}
                          style={{
                            height: 16 * v,
                            animationDelay: -i * 0.18 + "s",
                            animationDuration:
                              (0.4 + (i % 3) * 0.1) / c.speed + "s",
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={track.trackId}
                  initial={appear}
                  animate={visible}
                  exit={{ opacity: 0, y: reduced ? 0 : -6 }}
                  transition={transition}
                  className="song"
                >
                  <Title text={track.title} speed={c.speed} />
                  {c.artist && <div className="artist">{track.artist}</div>}
                </motion.div>
              </AnimatePresence>
              {!compact && (c.progress || c.time) && (
                <Progress track={track} time={c.time} progress={c.progress} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
