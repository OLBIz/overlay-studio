import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Heart,
  Star,
  CalendarSync,
  Gift,
  HandCoins,
  UsersRound,
  Gem,
  Activity,
} from "lucide-react";
import {
  activitySize,
  formatMessage,
  type ActivityConfig,
  type StreamEvent,
  type EventType,
} from "../shared/activity";
import { ActivityQueue, type ActivityFrame } from "../shared/activityQueue";
import { sample } from "../providers/mockActivity";
import "./activity.css";

export const eventIcons = {
  follower: Heart,
  subscriber: Star,
  resub: CalendarSync,
  gift: Gift,
  donation: HandCoins,
  raid: UsersRound,
  bits: Gem,
};
export const eventNames = {
  follower: "Follower",
  subscriber: "Subscriber",
  resub: "Resubscription",
  gift: "Gift subscription",
  donation: "Donation",
  raid: "Raid",
  bits: "Bits",
};
const plural = {
  follower: "new followers",
  subscriber: "new subscribers",
  resub: "resubscriptions",
  gift: "gift subscriptions",
  donation: "donations",
  raid: "raids",
  bits: "cheers",
};
function copyFor(events: StreamEvent[], c: ActivityConfig) {
  const e = events[0],
    rule = c.events[e.type];
  if (events.length === 1)
    return {
      label: formatMessage(rule.label, e),
      name: e.displayName || e.username,
      detail: formatMessage(rule.description, e),
    };
  const count = events.length,
    latest = events[count - 1];
  const total = events.reduce((sum, event) => sum + (event.count ?? 1), 0);
  return {
    label: eventNames[e.type] + " combo",
    name: total + " " + plural[e.type],
    detail: formatMessage(c.comboMessage, { ...latest, count }),
  };
}
function ActivityName({
  text,
  seconds,
  reduce,
}: {
  text: string;
  seconds: number;
  reduce: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (reduce) return;
    const element = ref.current!,
      parent = element.parentElement!;
    let motion: Animation | undefined;
    const observer = new ResizeObserver(() => {
      motion?.cancel();
      const distance = element.scrollWidth - parent.clientWidth;
      if (distance > 1)
        motion = element.animate(
          [
            { transform: "translateX(0)", offset: 0 },
            { transform: "translateX(0)", offset: 0.2 },
            { transform: "translateX(-" + distance + "px)", offset: 0.9 },
            { transform: "translateX(-" + distance + "px)", offset: 1 },
          ],
          { duration: seconds * 1000, easing: "ease-in-out", fill: "forwards" },
        );
    });
    observer.observe(element);
    observer.observe(parent);
    return () => {
      observer.disconnect();
      motion?.cancel();
    };
  }, [text, seconds, reduce]);
  return (
    <span
      ref={ref}
      style={{
        display: "block",
        width: reduce ? "auto" : "max-content",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {text}
    </span>
  );
}
function Progress({
  frame,
  animate,
}: {
  frame: ActivityFrame;
  animate: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = ref.current!;
    if (!animate) return;
    const left = Math.max(0, frame.endsAt - Date.now());
    const ratio = left / Math.max(1, frame.endsAt - frame.startedAt);
    const run = bar.animate(
      [{ transform: "scaleX(" + ratio + ")" }, { transform: "scaleX(0)" }],
      { duration: left, fill: "forwards" },
    );
    return () => run.cancel();
  }, [frame.startedAt, frame.endsAt, animate]);
  return (
    <div className="activity-time">
      <div ref={ref} />
    </div>
  );
}
export function StreamActivity({
  config: c,
  frame,
}: {
  config: ActivityConfig;
  frame: ActivityFrame;
}) {
  const prefersReduced = useReducedMotion();
  const reduce = !!prefersReduced || c.reduced;
  const { phase, events } = frame,
    event = events[0],
    count = events.length;
  const pulse = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (count < 2 || reduce) return;
    const animation = pulse.current!.animate(
      [{ scale: 1 }, { scale: 0.977 }, { scale: 1 }],
      { duration: 270 / c.speed, easing: "ease-out" },
    );
    return () => animation.cancel();
  }, [count, reduce, c.speed]);
  const open = phase === "entering" || phase === "expanded";
  const exiting = phase === "exiting",
    hidden = !open && c.idle === "Hide";
  const effect = exiting ? c.exit : c.enter;
  const capsule = open || (hidden && effect !== "Collapse");
  const slide = effect === "Slide" && !reduce;
  const terminal = c.preset === "Terminal";
  const Icon = event ? eventIcons[event.type] : Activity;
  const info = event && copyFor(events, c);
  const color = event
    ? c.events[event.type].color
    : terminal
      ? c.terminalColor
      : c.events.follower.color;
  const duration = (seconds: number) => (reduce ? 0 : seconds / c.speed);
  const size = activitySize(c);
  const fontSize = Math.min(c.fontSize, (c.height - 14) / 3.12);
  const iconSize = Math.min(c.iconSize, c.height - 36);
  const spring = reduce
    ? { duration: 0 }
    : { type: "spring" as const, duration: duration(0.42), bounce: 0.08 };
  const speed = { duration: duration(0.23) };
  const shapeTransition = effect === "Fade" ? speed : spring;
  const active = event && open;
  return (
    <div ref={pulse} className="activity-box" style={size}>
      <div
        className="activity-anchor"
        style={{
          width: c.width,
          height: c.height,
          transform: "scale(" + c.scale + ")",
        }}
      >
        <motion.div
          className="activity-card"
          data-phase={phase}
          data-preset={c.preset}
          data-reduced={reduce}
          initial={false}
          animate={{
            width: capsule ? c.width : 64,
            height: capsule ? c.height : 64,
            borderRadius: capsule ? c.radius : 32,
            color,
            opacity: hidden ? 0 : 1,
            y: hidden && slide ? (exiting ? -12 : 12) : 0,
          }}
          transition={{
            ...speed,
            width: shapeTransition,
            height: shapeTransition,
            borderRadius: shapeTransition,
            opacity: {
              duration: duration(0.16),
              delay: exiting ? duration(0.11) : 0,
            },
          }}
          style={{
            backgroundColor:
              c.background +
              Math.round(c.opacity * 255)
                .toString(16)
                .padStart(2, "0"),
            borderColor: c.border + (c.preset === "Glass" ? "42" : "1a"),
            fontFamily:
              c.font === "Inter" ? '"Inter Variable",sans-serif' : c.font,
            fontSize,
          }}
        >
          <motion.div
            className="activity-rest"
            animate={{
              opacity: open ? 0 : 1,
              scale: open && !reduce ? 0.68 : 1,
            }}
            transition={{
              duration: duration(0.15),
              delay: open ? 0 : duration(0.15),
            }}
          >
            <Activity style={{ width: 22, height: 22 }} />
          </motion.div>
          <AnimatePresence>
            {active && (
              <motion.div
                key={event.id}
                className="activity-content"
                style={{ width: c.width, height: c.height }}
                initial={{ opacity: 0, y: slide ? 14 : 0 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: reduce ? 1 : 0.96,
                  y: c.exit === "Slide" && !reduce ? -14 : 0,
                }}
                transition={{ duration: duration(0.18) }}
              >
                <motion.div
                  className="activity-symbol"
                  style={{ width: iconSize + 22, height: iconSize + 22 }}
                  initial={{
                    opacity: 0,
                    scale: reduce || !c.iconMotion ? 1 : 0.48,
                  }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{
                    opacity: 0,
                    scale: reduce || !c.iconMotion ? 1 : 0.6,
                  }}
                  transition={spring}
                >
                  <motion.div
                    key={count}
                    animate={
                      c.iconMotion && !reduce
                        ? {
                            scale: [0.8, 1.14, 1],
                            rotate:
                              event.type === "gift" ||
                              event.type === "subscriber"
                                ? [-12, 9, 0]
                                : [0, 0, 0],
                          }
                        : { scale: 1, rotate: 0 }
                    }
                    transition={{
                      duration: duration(0.38),
                      delay: count === 1 ? duration(0.12) : 0,
                    }}
                  >
                    <Icon style={{ width: iconSize, height: iconSize }} />
                  </motion.div>
                </motion.div>
                <div className="activity-copy">
                  <AnimatePresence mode="popLayout">
                    <motion.div
                      key={count > 1 ? "combo" : "single"}
                      className="activity-lines"
                      initial="from"
                      animate="to"
                      exit={{ opacity: 0 }}
                      transition={{ duration: duration(0.12) }}
                    >
                      {(
                        [
                          ["label", info.label, c.label],
                          ["name", info.name, c.username],
                          ["detail", info.detail, c.description],
                        ] as const
                      ).map(
                        ([field, text, show], index) =>
                          show &&
                          text && (
                            <motion.div
                              key={field}
                              className={"activity-" + field}
                              style={{
                                color:
                                  terminal && field === "name"
                                    ? c.terminalColor
                                    : undefined,
                              }}
                              variants={{
                                from: { opacity: 0, y: reduce ? 0 : 5 },
                                to: { opacity: 1, y: 0 },
                              }}
                              transition={{
                                duration: duration(0.19),
                                delay: duration(
                                  (count > 1 ? 0.04 : 0.105) + index * 0.04,
                                ),
                              }}
                              dir="auto"
                            >
                              {field === "name" ? (
                                <ActivityName
                                  text={text}
                                  seconds={c.duration}
                                  reduce={reduce}
                                />
                              ) : (
                                text
                              )}
                            </motion.div>
                          ),
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
                {count > 1 ? (
                  <motion.div
                    key={count}
                    className="activity-count"
                    initial={{ scale: reduce ? 1 : 0.78 }}
                    animate={{ scale: 1 }}
                    transition={spring}
                  >
                    ×{count}
                  </motion.div>
                ) : (
                  <span className="activity-dot" />
                )}
                {c.progress && (
                  <Progress
                    frame={frame}
                    animate={c.progressMotion && !reduce}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}

export function ActivitySample({ config }: { config: ActivityConfig }) {
  const [queue] = useState(() => new ActivityQueue(config));
  const frame = useSyncExternalStore(queue.subscribe, queue.snapshot);
  useEffect(() => {
    const types: EventType[] = [
      "follower",
      "subscriber",
      "raid",
      "bits",
      "gift",
      "resub",
      "donation",
    ];
    const enabled = types.filter((type) => config.events[type].enabled);
    if (!enabled.length) return;
    let index = 0;
    const play = () => {
      const event = sample(enabled[index % enabled.length], index++);
      if (event.type === "donation")
        event.amount = Math.max(event.amount ?? 0, config.minDonation);
      queue.push(event);
    };
    play();
    const timer = setInterval(
      play,
      (config.duration + config.delay + 1.35) * 1000,
    );
    return () => {
      clearInterval(timer);
      queue.clear();
    };
  }, [queue]);
  return <StreamActivity config={config} frame={frame} />;
}
