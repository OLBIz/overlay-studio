import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Crown,
  Gem,
  ShieldCheck,
  Star,
  Pin,
  UsersRound,
  Reply,
} from "lucide-react";
import {
  chatSize,
  type ChatConfig,
  type ChatFrame,
  type ChatMessage,
  type Role,
} from "../shared/chat";
import { emptyChat, groupMessages } from "../shared/chatFeed";
import { sampleChat } from "../providers/mockChat";
import { language } from "../shared/i18n";
import "./chat.css";

const icons = {
  broadcaster: Crown,
  moderator: ShieldCheck,
  subscriber: Star,
  vip: Gem,
};
const time = new Intl.DateTimeFormat([], {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
function Asset({
  src,
  label,
  fallback,
}: {
  src: string;
  label: string;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    fallback
  ) : (
    <img
      alt={label}
      src={src}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
function Badges({ message: m }: { message: ChatMessage }) {
  return m.badges.slice(0, 4).map((b) => {
    const role = b.set === "founder" ? "subscriber" : b.set;
    const Icon = Object.hasOwn(icons, role) ? icons[role as Role] : undefined;
    const fallback = Icon ? <Icon /> : null;
    if (!b.image && !Icon) return null;
    return (
      <span className="sc-badge" key={b.set} data-role={role} title={role}>
        {b.image ? (
          <Asset
            src={"https://static-cdn.jtvnw.net/badges/v1/" + b.image + "/2"}
            label={role}
            fallback={fallback}
          />
        ) : (
          fallback
        )}
      </span>
    );
  });
}
function Emote({ id, text }: { id: string; text: string }) {
  return (
    <span className="sc-emote">
      <Asset
        src={
          "https://static-cdn.jtvnw.net/emoticons/v2/" +
          id +
          "/default/dark/2.0"
        }
        label={text}
        fallback={text}
      />
    </span>
  );
}
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
function Text({
  message: m,
  config: c,
  fresh,
  onPin,
}: {
  onPin?: (id: string) => void;
  message: ChatMessage;
  config: ChatConfig;
  fresh: boolean;
}) {
  const [typing, setTyping] = useState(() => fresh && c.typewriter);
  const [animate] = useState(fresh);
  const [end, setEnd] = useState(0);
  useEffect(() => {
    if (!typing) return;
    if (!c.typewriter) {
      setTyping(false);
      return;
    }
    const chars = Array.from(segmenter.segment(m.text), (s) => s.index);
    const start = performance.now(),
      duration = Math.min(1100, chars.length * 32) / c.speed;
    const timer = setInterval(() => {
      const pos = Math.floor(
        ((performance.now() - start) / duration) * chars.length,
      );
      if (pos >= chars.length) {
        clearInterval(timer);
        setTyping(false);
      } else setEnd(chars[pos]);
    }, 30);
    return () => clearInterval(timer);
  }, [typing, c.typewriter, c.speed, m.text]);
  return (
    <div
      className="sc-text"
      role={onPin ? "button" : undefined}
      tabIndex={onPin ? 0 : undefined}
      onClick={onPin ? () => onPin(m.id) : undefined}
      onKeyDown={
        onPin
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onPin(m.id);
              }
            }
          : undefined
      }
      data-id={m.id}
      data-pop={animate && c.pop}
      dir="auto"
    >
      {m.reply && (
        <span className="sc-reply">
          <Reply />
          {m.reply}{" "}
        </span>
      )}
      {typing
        ? m.text.slice(0, end)
        : c.emotes && m.fragments?.length
          ? m.fragments.map((f, i) =>
              f.emote ? (
                <Emote key={i} id={f.emote} text={f.text} />
              ) : m.provider === "demo" ? (
                <span key={i} className="sc-emoji">
                  {f.text}
                </span>
              ) : (
                f.text
              ),
            )
          : m.text}
    </div>
  );
}
function Contents({
  group,
  config: c,
  added,
  onPin,
}: {
  onPin?: (id: string) => void;
  group: ChatMessage[];
  config: ChatConfig;
  added: Set<string>;
}) {
  const m = group[0],
    color = (c.colors && m.color) || c.accent;
  return (
    <>
      {(c.username ||
        c.avatars ||
        c.timestamps ||
        (c.badges && m.badges.length > 0)) && (
        <div className="sc-meta">
          {c.avatars && (
            <span className="sc-avatar" style={{ color }}>
              {Array.from(m.displayName)[0]}
            </span>
          )}
          {c.badges && <Badges message={m} />}
          {c.username && <bdi style={{ color }}>{m.displayName}</bdi>}
          {c.timestamps && <time>{time.format(m.timestamp)}</time>}
        </div>
      )}
      {group.map((message) => (
        <Text
          onPin={onPin}
          key={message.id}
          message={message}
          config={c}
          fresh={added.has(message.id)}
        />
      ))}
    </>
  );
}

export function StreamChat({
  config: c,
  frame,
  onPin,
}: {
  onPin?: (id: string | null) => void;
  config: ChatConfig;
  frame: ChatFrame;
}) {
  const system = useReducedMotion();
  const calm = !!system || c.reduced || frame.busy;
  const { pinned, hype, messages } = frame;
  const seen = useRef(new Set(messages.map((m) => m.id)));
  const arrivals = new Set(
    messages.filter((m) => !calm && !seen.current.has(m.id)).map((m) => m.id),
  );
  useEffect(() => {
    for (const m of messages) seen.current.add(m.id);
    if (seen.current.size > 1000)
      seen.current = new Set([...seen.current].slice(-500));
  }, [messages]);
  const groups = groupMessages(
    messages.filter((m) => m.id !== pinned?.id),
    c,
  );
  if (c.direction === "Down") groups.reverse();
  const sign = c.direction === "Up" ? 1 : -1;
  const style = {
    width: c.width,
    height: c.height,
    transform: "scale(" + c.scale + ")",
    fontSize: c.fontSize,
    fontFamily:
      c.preset === "Terminal"
        ? "Consolas, monospace"
        : c.font === "Inter"
          ? '"Inter Variable", sans-serif'
          : c.font,
    color: c.text,
    "--sc-bg": c.background + alpha(c.opacity),
    "--sc-accent": c.accent,
    "--sc-muted": c.secondary,
    "--sc-line": c.border + alpha(c.borderOpacity),
    "--sc-pad": c.padding + "px",
    "--sc-radius": c.radius + "px",
    "--sc-gap": c.gap + "px",
    "--sc-icon": c.badgeSize + "px",
    "--sc-emote": c.emoteSize + "px",
    "--sc-speed": 1 / c.speed,
    "--sc-align": { Left: "flex-start", Center: "center", Right: "flex-end" }[
      c.align
    ],
    opacity: frame.hidden ? 0 : 1,
  } as CSSProperties;
  const duration = calm ? 0 : 0.26 / c.speed;
  return (
    <div className="sc-box" style={chatSize(c)}>
      <div
        className="stream-chat"
        style={style}
        data-preset={c.preset}
        data-calm={calm}
        data-direction={c.direction}
        data-shadow={c.shadow}
      >
        <AnimatePresence initial={false} key={"pin" + frame.moderation}>
          {pinned && (
            <motion.div
              key={pinned.id}
              className="sc-card sc-pin"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration }}
            >
              <span className="sc-label">
                <Pin />
                PINNED MESSAGE
              </span>
              <Contents group={[pinned]} config={c} added={new Set()} />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="sc-stack">
          <AnimatePresence
            initial={false}
            mode="popLayout"
            key={frame.moderation}
          >
            {groups.map((group) => {
              const first = group[0];
              const highlight =
                c.spotlight &&
                ((c.spotMods && first.roles.includes("moderator")) ||
                  (c.spotVip && first.roles.includes("vip")));
              const enter =
                !calm && c.motion !== "None" && arrivals.has(first.id);
              return (
                <motion.div
                  key={first.id}
                  className="sc-card"
                  data-highlight={highlight}
                  layout={
                    calm ? false : c.preset === "Bubble" ? true : "position"
                  }
                  initial={
                    enter
                      ? {
                          opacity: 0,
                          y: c.motion === "Fade" ? 0 : sign * 22,
                          scale: c.motion === "Spring" ? 0.95 : 1,
                        }
                      : false
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: c.exit === "Slide" ? -sign * 16 : 0,
                    transition: {
                      duration: c.exit === "None" ? 0 : duration * 0.7,
                    },
                  }}
                  transition={
                    c.motion === "Spring" && !calm
                      ? {
                          type: "spring",
                          stiffness: 340 * c.speed * c.speed,
                          damping: 29 * c.speed,
                          opacity: { duration: duration * 0.7 },
                        }
                      : { duration, ease: "easeOut" }
                  }
                >
                  <Contents
                    onPin={onPin}
                    group={group}
                    config={c}
                    added={arrivals}
                  />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        <AnimatePresence initial={false} key={"hype" + frame.moderation}>
          {hype && (
            <motion.div
              className="sc-hype"
              key={hype.id}
              initial={{ opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration }}
            >
              <span className="sc-reaction">
                {hype.emote && c.emotes ? (
                  <Emote id={hype.emote} text={hype.reaction} />
                ) : (
                  hype.reaction
                )}
              </span>
              <motion.strong
                key={hype.count}
                initial={{ scale: calm ? 1 : 1.18 }}
                animate={{ scale: 1 }}
                transition={{ duration }}
              >
                ×{hype.count}
              </motion.strong>
              <span className="sc-label">CHAT HYPE</span>
              <span className="sc-viewers">
                <UsersRound />
                {hype.viewers}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
function alpha(value: number) {
  return Math.round(value * 255)
    .toString(16)
    .padStart(2, "0");
}

export function ChatSample({
  config,
  mini = false,
}: {
  config: ChatConfig;
  mini?: boolean;
}) {
  const ru = language === "ru";
  const [messages, setMessages] = useState(() => sampleChat(ru));
  useEffect(() => {
    let index = 0;
    const timer = setInterval(() => {
      const next = sampleChat(ru)[index++ % 5];
      setMessages((items) => [...items.slice(-4), next]);
    }, 3200);
    return () => clearInterval(timer);
  }, [ru]);
  return (
    <StreamChat
      config={mini ? { ...config, align: "Center", grouping: false } : config}
      frame={{
        ...emptyChat(),
        messages: messages.slice(mini ? -2 : -config.limit),
      }}
    />
  );
}
