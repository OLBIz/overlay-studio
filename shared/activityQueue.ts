import type { ActivityConfig, StreamEvent, ActivityMessage } from "./activity";

type Entry = { event: StreamEvent; at: number };
export type ActivityFrame = {
  phase: "idle" | "entering" | "expanded" | "exiting";
  events: StreamEvent[];
  pending: number;
  startedAt: number;
  endsAt: number;
  dropped: number;
};
const emptyFrame = (): ActivityFrame => ({
  phase: "idle",
  events: [],
  pending: 0,
  startedAt: 0,
  endsAt: 0,
  dropped: 0,
});

// One clock per source. Only phase changes and queue mutations notify React.
export class ActivityQueue {
  private waiting: Entry[] = [];
  private lastArrival = 0;
  private seen = new Set<string>();
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private frame = emptyFrame();
  constructor(private config: ActivityConfig) {}
  snapshot = () => this.frame;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private report(patch: Partial<ActivityFrame> = {}) {
    this.frame = { ...this.frame, ...patch, pending: this.waiting.length };
    this.listeners.forEach((fn) => fn());
  }
  private schedule(fn: () => void, ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        fn();
      },
      Math.max(0, ms),
    );
  }
  private accepts(e: StreamEvent) {
    return (
      this.config.events[e.type].enabled &&
      (e.type !== "donation" || (e.amount ?? 0) >= this.config.minDonation)
    );
  }
  configure(c: ActivityConfig) {
    const previous = this.config;
    this.config = c;
    this.waiting = this.waiting.filter(({ event }) => this.accepts(event));
    this.sort();
    const current = this.frame.events[0];
    if (current && !this.accepts(current)) this.skip();
    else if (
      current &&
      this.frame.phase !== "exiting" &&
      (previous.duration !== c.duration || previous.comboMax !== c.comboMax)
    ) {
      const { startedAt, events } = this.frame;
      const endsAt =
        events.length === 1
          ? startedAt + c.duration * 1000
          : Math.min(
              startedAt + c.comboMax * 1000,
              Math.max(startedAt, this.lastArrival) + c.duration * 1000,
            );
      this.report({ endsAt });
      if (this.frame.phase === "expanded") this.hold();
    } else if (this.frame.pending !== this.waiting.length) this.report();
  }
  receive(msg: ActivityMessage) {
    if (msg.type === "event") this.push(msg.event);
    else if (msg.type === "clear") this.clear();
    else this.skip();
  }
  push(event: StreamEvent) {
    if (this.seen.has(event.id) || !this.accepts(event)) return;
    this.seen.add(event.id);
    if (this.seen.size > 5000)
      this.seen.delete(this.seen.values().next().value!);
    const entry = { event, at: Date.now() };
    this.waiting.push(entry);
    if (this.frame.phase === "idle" && !this.timer) {
      this.next();
      return;
    }
    if (this.frame.phase === "expanded" || this.frame.phase === "entering") {
      const first = this.frame.events[0];
      if (
        first.type === event.type &&
        first.provider === event.provider &&
        this.merge()
      )
        return;
    }
    this.sort();
    this.report();
  }
  private sort() {
    const priority = (e: Entry) => this.config.events[e.event.type].priority;
    this.waiting.sort((a, b) => priority(b) - priority(a) || a.at - b.at);
    const excess = this.waiting.length - this.config.queueLimit;
    if (excess > 0) {
      this.waiting.length = this.config.queueLimit;
      this.frame = { ...this.frame, dropped: this.frame.dropped + excess };
    }
  }
  private merge() {
    const c = this.config,
      { events, startedAt, endsAt } = this.frame,
      first = events[0];
    if (
      !c.combo ||
      !c.events[first.type].combo ||
      events.length >= 500 ||
      Date.now() >= startedAt + c.comboMax * 1000
    )
      return false;
    const matches = new Set<Entry>();
    let last = this.lastArrival;
    for (const entry of this.waiting) {
      if (
        entry.event.type !== first.type ||
        entry.event.provider !== first.provider
      )
        continue;
      if (
        entry.at - last > c.comboWindow * 1000 ||
        matches.size + events.length >= 500
      )
        break;
      last = entry.at;
      matches.add(entry);
    }
    if (!matches.size || events.length + matches.size < c.comboMin)
      return false;
    this.lastArrival = last;
    this.waiting = this.waiting.filter((entry) => !matches.has(entry));
    const end = Math.min(
      startedAt + c.comboMax * 1000,
      Math.max(endsAt, Date.now() + c.duration * 1000),
    );
    this.report({
      events: [...events, ...Array.from(matches, (entry) => entry.event)],
      endsAt: end,
    });
    if (this.frame.phase === "expanded") this.hold();
    return true;
  }
  private next() {
    const next = this.waiting.shift();
    if (!next) return;
    this.lastArrival = next.at;
    const startedAt = Date.now();
    this.frame = {
      ...this.frame,
      phase: "entering",
      events: [next.event],
      startedAt,
      endsAt: startedAt + this.config.duration * 1000,
    };
    if (!this.merge()) this.report();
    this.schedule(
      () => {
        this.report({ phase: "expanded" });
        this.hold();
      },
      this.config.reduced ? 0 : 450 / this.config.speed,
    );
  }
  private hold() {
    this.schedule(() => this.skip(), this.frame.endsAt - Date.now());
  }
  skip() {
    if (this.frame.phase === "idle" || this.frame.phase === "exiting") return;
    if (!this.config.delay && this.waiting.length) {
      // Switch content inside the open shell, without an idle frame between alerts.
      clearTimeout(this.timer);
      this.next();
      return;
    }
    this.report({ phase: "exiting" });
    this.schedule(
      () => {
        this.report({ phase: "idle", events: [] });
        this.schedule(() => this.next(), this.config.delay * 1000);
      },
      this.config.reduced ? 0 : 340 / this.config.speed,
    );
  }
  clear() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.waiting = [];
    this.report(emptyFrame());
  }
}
