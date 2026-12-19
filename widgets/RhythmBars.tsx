import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
const listeners = new Set<(levels: number[], personal: boolean) => void>();
export function receiveLevels(levels: number[], personal = false) {
  for (const update of listeners) update(levels, personal);
}
const heights = [0.55, 0.8, 0.42, 1, 0.62, 0.86, 0.46];
export function RhythmBars({
  demo,
  privateTrack,
  speed,
  gain,
}: {
  demo: boolean;
  privateTrack: boolean;
  speed: number;
  gain: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (demo || reduced) return;
    const bars = Array.from(ref.current!.children) as HTMLElement[];
    let stale: number | undefined;
    function draw(levels: number[]) {
      clearTimeout(stale);
      bars.forEach((bar, i) => {
        const level = levels[i] / 100;
        // High sensitivity should still leave headroom for the next hit.
        const amplitude =
          gain <= 1 ? level * gain : 1 - Math.pow(1 - level, gain);
        bar.style.transform = "scaleY(" + (0.13 + 0.87 * amplitude) + ")";
      });
      if (levels.some(Boolean))
        stale = window.setTimeout(() => draw([0, 0, 0, 0, 0, 0, 0]), 300);
    }
    const update = (levels: number[], personal: boolean) => {
      if (personal === privateTrack) draw(levels);
    };
    listeners.add(update);
    return () => {
      clearTimeout(stale);
      listeners.delete(update);
      for (const bar of bars) bar.style.removeProperty("transform");
    };
  }, [demo, reduced, gain, privateTrack]);
  return (
    <div
      ref={ref}
      className={"eq " + (demo ? "demo-eq" : "live-eq")}
      aria-hidden
    >
      {heights.map((height, i) => (
        <i
          key={i}
          style={
            demo
              ? {
                  height: 16 * height,
                  animationDelay: -i * 0.18 + "s",
                  animationDuration: 0.6 / speed + "s",
                }
              : undefined
          }
        />
      ))}
    </div>
  );
}
