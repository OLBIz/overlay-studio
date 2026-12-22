import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  activityDefaults,
  activitySchema,
  eventSchema,
  formatMessage,
  eventTypes,
} from "../shared/activity";
import { ActivityQueue } from "../shared/activityQueue";
import { MockStreamEventProvider, sample } from "../providers/mockActivity";
import { dataSchema, initial, makeItem } from "../shared/model";
const config = () => structuredClone(activityDefaults);
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
it("adds isolated versioned instances to old music settings", () => {
  const data = initial(),
    first = makeItem("A", "activity"),
    second = makeItem("B", "activity");
  const old = JSON.parse(JSON.stringify(data));
  delete old.twitchClientId;
  const restored = dataSchema.parse({
    ...old,
    items: [...old.items, first, second],
  });
  expect(restored.items[0]).toEqual(data.items[0]);
  first.config.events.follower.color = "#abcdef";
  expect(second.config.events.follower.color).toBe("#B9A5FF");
  expect(
    dataSchema.safeParse({ ...old, items: [{ ...first, kind: "music" }] })
      .success,
  ).toBe(false);
  expect(activitySchema.safeParse({ ...config(), width: 0 }).success).toBe(
    false,
  );
  expect(
    activitySchema.safeParse({ ...config(), background: "url(bad)" }).success,
  ).toBe(false);
});
it("keeps template substitutions literal and validates events", () => {
  const e = {
    ...sample("follower"),
    username: "<img onerror={count}>",
    displayName: undefined,
    months: 3,
    viewers: 10,
    amount: 42,
    currency: "EUR",
    count: 2,
  };
  expect(
    formatMessage(
      "{username} {amount} {currency} {months} {viewers} {count}",
      e,
    ),
  ).toBe("<img onerror={count}> 42 EUR 3 10 2");
  expect(eventSchema.safeParse({ ...e, amount: -3 }).success).toBe(false);
  expect(eventSchema.safeParse({ ...e, id: "" }).success).toBe(false);
});
it("runs all four phases independently of rendering, skips duplicates and respects gaps", () => {
  const c = config(),
    q = new ActivityQueue(c),
    e = sample("follower");
  const listener = vi.fn(),
    off = q.subscribe(listener);
  q.push(e);
  q.push(e);
  q.push(sample("donation"));
  expect(q.snapshot().phase).toBe("entering");
  expect(q.snapshot().pending).toBe(1);
  vi.advanceTimersByTime(600);
  expect(q.snapshot().phase).toBe("expanded");
  q.skip();
  expect(q.snapshot().phase).toBe("exiting");
  vi.advanceTimersByTime(350);
  expect(q.snapshot().phase).toBe("idle");
  vi.advanceTimersByTime(1000);
  expect(q.snapshot().events[0].type).toBe("donation");
  vi.runAllTimers();
  expect(q.snapshot().phase).toBe("idle");
  expect(listener).toHaveBeenCalled();
  off();
  q.clear();
  expect(vi.getTimerCount()).toBe(0);
});
it("groups only matching sources and types after the threshold and caps extensions", () => {
  const c = config();
  c.comboMin = 3;
  c.comboMax = 6;
  const q = new ActivityQueue(c);
  q.push(sample("follower"));
  const start = Date.now();
  q.push(sample("follower"));
  expect(q.snapshot().events).toHaveLength(1);
  q.push({ ...sample("follower"), provider: "twitch" });
  vi.advanceTimersByTime(1800);
  q.push(sample("follower"));
  expect(q.snapshot().events).toHaveLength(3);
  expect(q.snapshot().pending).toBe(1);
  expect(q.snapshot().endsAt - start).toBe(6000);
  vi.advanceTimersByTime(4300);
  expect(q.snapshot().phase).toBe("exiting");
  q.clear();
});
it("filters by donation amount and enabled state, keeps donations individual, bounds backlog with stable priority", () => {
  const c = config();
  c.events.bits.enabled = false;
  c.minDonation = 10;
  c.queueLimit = 3;
  c.events.raid.priority = 9;
  const q = new ActivityQueue(c);
  q.push(sample("bits"));
  q.push({ ...sample("donation"), amount: 1 });
  expect(q.snapshot().phase).toBe("idle");
  for (let i = 0; i < 200; i++) q.push({ ...sample("donation"), amount: 50 });
  expect(q.snapshot().pending).toBe(3);
  expect(q.snapshot().events).toHaveLength(1);
  q.push(sample("raid"));
  q.skip();
  vi.advanceTimersByTime(1000);
  expect(q.snapshot().events[0].type).toBe("raid");
  q.configure({ ...c, queueLimit: 1 });
  expect(q.snapshot().pending).toBe(1);
  q.clear();
  expect(vi.getTimerCount()).toBe(0);
});
it("combines a waiting burst but keeps separate bursts outside the time window", () => {
  const c = config();
  c.comboWindow = 1;
  const q = new ActivityQueue(c);
  q.push(sample("raid"));
  q.push(sample("subscriber"));
  q.push(sample("subscriber"));
  vi.advanceTimersByTime(1500);
  q.push(sample("subscriber"));
  q.skip();
  vi.advanceTimersByTime(1000);
  expect(q.snapshot().events).toHaveLength(2);
  expect(q.snapshot().pending).toBe(1);
  q.configure({
    ...c,
    events: {
      ...c.events,
      subscriber: { ...c.events.subscriber, enabled: false },
    },
  });
  vi.runAllTimers();
  expect(q.snapshot().events).toHaveLength(0);
});
it("simulates demo scenarios and cancels outstanding events", () => {
  const provider = new MockStreamEventProvider(),
    emit = vi.fn(),
    error = vi.fn();
  provider.start(emit, error);
  for (const type of eventTypes) provider.run(type);
  expect(emit).toHaveBeenCalledTimes(7);
  provider.run("error");
  expect(error).toHaveBeenCalled();
  for (const kind of [
    "queue",
    "combo",
    "subscriptions",
    "long",
    "load",
  ] as const) {
    provider.run(kind);
    vi.runAllTimers();
  }
  expect(emit.mock.calls.length).toBeGreaterThan(100);
  expect(
    emit.mock.calls.every(([e]) => eventSchema.parse(e).provider === "demo"),
  ).toBe(true);
  provider.run("combo");
  provider.stop();
  expect(vi.getTimerCount()).toBe(0);
});

it("follows transport commands with zero gap, reduced motion and changed duration", () => {
  const c = config();
  c.reduced = true;
  c.delay = 0;
  c.combo = false;
  const q = new ActivityQueue(c);
  q.receive({ type: "event", event: sample("subscriber") });
  q.receive({ type: "event", event: sample("subscriber") });
  vi.advanceTimersByTime(800);
  q.configure({ ...c, duration: 1 });
  vi.advanceTimersByTime(210);
  expect(q.snapshot().events[0].type).toBe("subscriber");
  expect(q.snapshot().pending).toBe(0);
  q.receive({ type: "skip" });
  vi.advanceTimersByTime(10);
  expect(q.snapshot().phase).toBe("idle");
  q.receive({ type: "clear" });
  expect(vi.getTimerCount()).toBe(0);
});
it("handles large combo groups with bounded retention and independent per-event toggles", () => {
  const c = config();
  c.events.follower.combo = false;
  const q = new ActivityQueue(c);
  q.push(sample("follower"));
  q.push(sample("follower"));
  expect(q.snapshot().pending).toBe(1);
  q.clear();
  for (let i = 0; i < 5100; i++) q.push(sample("subscriber"));
  expect(q.snapshot().events).toHaveLength(500);
  expect(q.snapshot().pending).toBe(50);
  expect(q.snapshot().dropped).toBe(4550);
  q.clear();
});
it("cancels a simulated outage, honors custom donation thresholds and resumes", () => {
  const demo = new MockStreamEventProvider(),
    emit = vi.fn();
  demo.start(emit, vi.fn());
  demo.run("load");
  demo.run("error");
  expect(vi.getTimerCount()).toBe(0);
  demo.run("donation", 2, "follower", 500);
  expect(emit.mock.lastCall?.[0].amount).toBe(500);
  demo.stop();
});
