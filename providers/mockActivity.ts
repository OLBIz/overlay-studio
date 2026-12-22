import {
  eventTypes,
  type Scenario,
  type StreamEvent,
  type EventType,
  type StreamEventProvider,
} from "../shared/activity";
const names = [
  "neonwave",
  "juniper",
  "orbitfox",
  "moonlit",
  "sora",
  "atlas",
  "pixeldrift",
];
export function sample(type: EventType, index = 0): StreamEvent {
  const details = {
    follower: {},
    subscriber: {},
    resub: { months: 12 },
    gift: { count: 5 },
    donation: { amount: 25, currency: "USD" },
    raid: { viewers: 128 },
    bits: { amount: 500 },
  }[type];
  return {
    id: crypto.randomUUID(),
    provider: "demo",
    type,
    username: names[index % names.length],
    timestamp: Date.now(),
    ...details,
  };
}
export class MockStreamEventProvider implements StreamEventProvider {
  readonly id = "demo";
  private emit?: (event: StreamEvent) => void;
  private error?: () => void;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  start(emit: (event: StreamEvent) => void, error: () => void) {
    this.emit = emit;
    this.error = error;
  }
  run(
    scenario: Scenario,
    minimum = 2,
    comboType: EventType = "follower",
    minDonation = 0,
  ) {
    if (scenario === "error") {
      this.cancel();
      this.error?.();
      return;
    }
    if (scenario === "long") {
      this.emit?.({
        ...sample("follower"),
        username: "neonwave_the_incredibly_long_username_0123456789",
      });
      return;
    }
    const burst = scenario === "combo" || scenario === "subscriptions";
    const total = burst
      ? Math.max(5, minimum)
      : scenario === "load"
        ? 200
        : scenario === "queue"
          ? 7
          : 1;
    const interval = scenario === "load" ? 8 : burst ? 400 : 160;
    const fire = (index: number) => {
      const type =
        scenario === "subscriptions"
          ? "subscriber"
          : scenario === "combo"
            ? comboType
            : scenario === "queue" || scenario === "load"
              ? eventTypes[index % eventTypes.length]
              : scenario;
      const event = sample(type, index);
      if (type === "donation")
        event.amount = Math.max(event.amount ?? 0, minDonation);
      this.emit?.(event);
      if (index + 1 < total) {
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          fire(index + 1);
        }, interval);
        this.timers.add(timer);
      }
    };
    fire(0);
  }
  cancel() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }
  stop() {
    this.cancel();
    this.emit = undefined;
    this.error = undefined;
  }
}
