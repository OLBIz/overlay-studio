import type { ChatConfig, ChatEvent, ChatFrame, ChatMessage } from "./chat";

const list = (value: string) =>
  value
    .toLowerCase()
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
const bots = new Set([
  "nightbot",
  "streamelements",
  "streamlabs",
  "moobot",
  "fossabot",
  "wizebot",
  "botrix",
  "soundalerts",
  "sery_bot",
]);
const link =
  /(?:https?:\/\/|www\.|(?:[\p{L}\d-]+\.)+[\p{L}]{2,}(?:[/:?#]|\s|$))/iu;
export function accepts(c: ChatConfig, m: ChatMessage) {
  const name = m.username.toLowerCase(),
    text = m.text.trim().toLowerCase();
  return (
    !!text &&
    Array.from(text).length <= c.maxLength &&
    !(c.commands && /^[!/]/.test(text)) &&
    !(c.links && link.test(text)) &&
    !(c.bots && bots.has(name)) &&
    !list(c.ignored).includes(name) &&
    !list(c.blocked).some((word) => text.includes(word))
  );
}

export function sameUser(a: ChatMessage, b: ChatMessage) {
  return (
    a.userId === b.userId &&
    a.channelId === b.channelId &&
    a.provider === b.provider
  );
}

export function groupMessages(messages: ChatMessage[], config: ChatConfig) {
  const groups: ChatMessage[][] = [];
  for (const message of messages) {
    const group = groups.at(-1),
      last = group?.at(-1);
    if (
      config.grouping &&
      group &&
      last &&
      group.length < config.groupLimit &&
      sameUser(last, message) &&
      Math.abs(message.timestamp - last.timestamp) <= config.groupWindow * 1000
    )
      group.push(message);
    else groups.push([message]);
  }
  return groups;
}
export const emptyChat = (): ChatFrame => ({
  messages: [],
  pinned: null,
  hype: null,
  busy: false,
  hidden: false,
  moderation: 0,
});

type RecordEntry = { message: ChatMessage; at: number; collapsed?: boolean };
type Hype = { id: string; key: string; entries: RecordEntry[]; until: number };
const reactionKey = (m: ChatMessage) =>
  [
    m.provider,
    m.channelId,
    m.text.trim().toLowerCase(),
    m.fragments?.find((f) => f.emote)?.emote ?? "",
  ].join(":");

// The feed owns arrival times. Browser sources only project its current frame.
export class ChatFeed {
  private recent: RecordEntry[] = [];
  private seen = new Set<string>();
  private pinned: RecordEntry | undefined;
  private active: Hype | undefined;
  private cooldownUntil = 0;
  private moderation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private frame = emptyChat();
  private listeners = new Set<() => void>();
  private lastFlush = 0;
  constructor(private config: ChatConfig) {}
  snapshot = () => this.frame;
  deleteLastTest() {
    const { messages, pinned, hype } = this.frame;
    const visibleIds = new Set(messages.map((message) => message.id));
    if (pinned) visibleIds.add(pinned.id);
    if (hype && this.active) {
      for (const { message } of this.active.entries) visibleIds.add(message.id);
    }
    const last = this.recent.findLast(
      ({ message }) =>
        message.provider === "demo" && visibleIds.has(message.id),
    );
    if (last) this.receive({ type: "remove", id: last.message.id });
    else if (pinned?.provider === "demo")
      this.receive({ type: "remove", id: pinned.id });
  }
  private remember(id: string) {
    this.seen.add(id);
    if (this.seen.size > 5000)
      this.seen.delete(this.seen.values().next().value!);
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  configure(config: ChatConfig) {
    const prev = this.config;
    this.config = config;
    if (!config.spotlight) this.pinned = undefined;
    if (!config.hype || prev.reactions !== config.reactions)
      this.active = undefined;
    this.removeWhere((m) => !accepts(config, m));
    this.flush();
  }
  private removeWhere(remove: (m: ChatMessage) => boolean) {
    const keep = (entry: RecordEntry) => !remove(entry.message);
    this.recent = this.recent.filter(keep);
    if (this.pinned && !keep(this.pinned)) this.pinned = undefined;
    if (this.active) this.active.entries = this.active.entries.filter(keep);
  }
  receive = (event: ChatEvent) => {
    const now = Date.now();
    if (event.type === "message") {
      const m = event.message,
        c = this.config;
      if (this.seen.has(m.id)) return;
      this.remember(m.id);
      if (!accepts(c, m)) return;
      if (
        c.repeats &&
        this.recent.some(
          (e) =>
            now - e.at < 10000 &&
            sameUser(m, e.message) &&
            m.text.trim().toLowerCase() === e.message.text.trim().toLowerCase(),
        )
      )
        return;
      const entry = { message: m, at: now };
      this.recent.push(entry);
      if (this.recent.length > 500) this.recent.shift();
      if (c.hype) this.trackHype(entry);
      // Coalesce bursts into at most 25 frames/s. Moderation bypasses batching.
      if (now - this.lastFlush < 40) {
        clearTimeout(this.timer);
        this.timer = setTimeout(this.flush, 40 - (now - this.lastFlush));
      } else this.flush();
      return;
    }
    if (event.type === "spotlight") {
      const found = this.recent.find((e) => e.message.id === event.id);
      this.pinned =
        found && this.config.spotlight ? { ...found, at: now } : undefined;
    } else {
      this.moderation++;
      if (event.type === "clear") {
        this.recent = [];
        this.active = undefined;
        this.pinned = undefined;
        this.cooldownUntil = 0;
      } else {
        if (event.type === "remove") this.remember(event.id);
        this.removeWhere((m) =>
          event.type === "remove"
            ? m.id === event.id
            : m.userId === event.userId,
        );
      }
    }
    this.flush();
  };
  private trackHype(entry: RecordEntry) {
    const c = this.config,
      { message, at } = entry;
    const reaction = message.text.trim().toLowerCase();
    if (reaction.length > 48 || !list(c.reactions).includes(reaction)) return;
    const key = reactionKey(message);
    if (this.active && at < this.active.until) {
      if (this.active.key === key && this.active.entries.length < 500) {
        this.active.entries.push(entry);
        entry.collapsed = true;
      }
      return;
    }
    if (at < this.cooldownUntil) return;
    const entries = this.recent.filter(
      (e) =>
        e.at >= this.cooldownUntil &&
        at - e.at <= c.hypeWindow * 1000 &&
        reactionKey(e.message) === key,
    );
    if (new Set(entries.map((e) => e.message.userId)).size < c.hypeMin) return;
    const until = at + c.hypeDuration * 1000;
    for (const entry of entries) entry.collapsed = true;
    this.active = { key, until, id: message.id, entries };
    this.cooldownUntil = until + c.cooldown * 1000;
  }
  private flush = () => {
    clearTimeout(this.timer);
    const now = Date.now(),
      c = this.config;
    this.lastFlush = now;
    let next = Infinity;
    const pending = (deadline: number) => {
      if (deadline <= now) return false;
      next = Math.min(next, deadline);
      return true;
    };
    if (this.pinned && !pending(this.pinned.at + c.spotDuration * 1000))
      this.pinned = undefined;
    let hype: ChatFrame["hype"] = null;
    if (this.active) {
      const { entries, until, id } = this.active;
      const viewers = new Set(entries.map((e) => e.message.userId)).size;
      if (viewers >= c.hypeMin && pending(until)) {
        const first = entries[0].message;
        hype = {
          id,
          provider: first.provider,
          reaction: first.text.trim(),
          count: entries.length,
          viewers,
          emote: first.fragments?.find((f) => f.emote)?.emote,
        };
      } else this.active = undefined;
    }
    const last = this.recent.at(-1),
      busyAt = this.recent.at(-13);
    const busy = !!busyAt && pending(busyAt.at + 1000);
    const hidden = !!(
      last &&
      c.idle &&
      !pending(last.at + c.idle * 1000) &&
      !this.pinned &&
      !hype
    );
    const messages = this.recent
      .filter((e) => !e.collapsed)
      .slice(-c.limit)
      .filter((e) => !c.lifetime || pending(e.at + c.lifetime * 1000))
      .map((e) => e.message);
    this.frame = {
      messages,
      pinned: this.pinned?.message ?? null,
      hype,
      busy,
      hidden,
      moderation: this.moderation,
    };
    if (Number.isFinite(next)) this.timer = setTimeout(this.flush, next - now);
    for (const listener of this.listeners) listener();
  };
  dispose() {
    clearTimeout(this.timer);
    this.listeners.clear();
    this.recent = [];
    this.seen.clear();
    this.pinned = undefined;
    this.active = undefined;
    this.cooldownUntil = 0;
    this.lastFlush = 0;
    this.frame = emptyChat();
  }
}
