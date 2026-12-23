import { describe, it, expect } from "vitest";
import { CountdownEngine } from "../desktop/countdown";
import {
  defaults,
  progress,
  digits,
  phaseOf,
  localTargets,
  countdownSchema,
  type CountdownConfig,
  type ClockCommand,
} from "../shared/countdown";
function harness(patch: Partial<CountdownConfig> = {}) {
  const clock = { mono: 0, wall: Date.UTC(2030, 0, 1) };
  const id = crypto.randomUUID(),
    config = { ...defaults, ...patch };
  let record: unknown;
  const open = () =>
    new CountdownEngine(
      id,
      config,
      () => clock,
      (v) => {
        record = structuredClone(v);
      },
      record,
    );
  const engine = open();
  const cmd = (op: ClockCommand["op"], extra: Partial<ClockCommand> = {}) =>
    engine.command({
      op,
      commandId: crypto.randomUUID(),
      expectedRevision: engine.snapshot().revision,
      ...extra,
    });
  function advance(ms: number) {
    clock.mono += ms;
    clock.wall += ms;
  }
  return { clock, engine, cmd, advance, open };
}
describe("Countdown", () => {
  it("tracks the original deadline even with no callbacks or a wall clock jump", () => {
    const { clock, cmd, advance, engine } = harness();
    cmd("start");
    clock.wall += 3600000;
    advance(298999);
    expect(engine.snapshot().remainingMs).toBe(1001);
    advance(4000);
    const s = engine.snapshot();
    expect(s.status).toBe("completed");
    expect(s.completedAt).toBe(clock.wall - 2999);
    expect(engine.snapshot()).toEqual(s);
  });
  it("preserves fractional pauses and running checkpoints", () => {
    const { cmd, advance, open } = harness();
    const start = cmd("start");
    advance(287655);
    cmd("pause");
    advance(99999);
    expect(open().snapshot().remainingMs).toBe(12345);
    expect(cmd("resume").runId).toBe(start.runId);
    advance(0.75);
    expect(cmd("pause").remainingMs).toBe(12344.25);
    cmd("resume");
    advance(20000);
    expect(open().snapshot().status).toBe("completed");
  });
  it("rejects stale/repeated commands and requires a separate finish at zero", () => {
    const { cmd, advance, engine } = harness();
    const commandId = crypto.randomUUID();
    const s = cmd("start", { commandId });
    expect(cmd("start", { commandId })).toEqual(s);
    expect(() => cmd("start")).toThrow();
    expect(() => cmd("pause", { expectedRevision: 0 })).toThrow();
    advance(299999);
    expect(() => cmd("adjust", { delta: -30000 })).toThrow();
    cmd("reset", { confirm: true });
    advance(1000);
    expect(engine.snapshot().status).toBe("idle");
  });
  it("uses a stable denominator and clamps between ticks", () => {
    const { cmd, advance, engine } = harness();
    cmd("start");
    for (const ms of [16.7, 33.3, 500, 1000]) {
      advance(ms);
      expect(progress(engine.snapshot().remainingMs!, 300000)).toBeCloseTo(
        1 - engine.snapshot().elapsedMs! / 300000,
        7,
      );
    }
    expect(cmd("adjust", { delta: 30000 }).progressBaseMs).toBe(330000);
    expect(cmd("adjust", { delta: -30000 }).progressBaseMs).toBe(330000);
    expect([
      progress(0, 0),
      progress(1, 0),
      progress(-1, 5),
      progress(15, 10),
      progress(NaN, 1),
    ]).toEqual([0, 0, 0, 1, 0]);
  });
  it("rounds at zero and evaluates phase priority", () => {
    expect(
      [1001, 1000, 0, -1, 3600000, 90000000].map((v) => digits(v, false)),
    ).toEqual(["00:02", "00:01", "00:00", "00:00", "01:00:00", "1d 01:00:00"]);
    expect([30001, 30000, 5000, 0].map((v) => phaseOf(defaults, v))).toEqual([
      "normal",
      "attention",
      "final",
      "completion",
    ]);
    const { cmd } = harness({ duration: 3 });
    expect(cmd("start").phase).toBe("final");
    expect(cmd("adjust", { delta: 30000 }).phase).toBe("normal");
    expect(countdownSchema.safeParse({ ...defaults, final: 40 }).success).toBe(
      false,
    );
  });
  it("distinguishes DST folds, gaps and invalid dates", () => {
    const local = "2030-11-03T01:30",
      zone = "America/New_York";
    const times = localTargets(local, zone);
    expect(times[1] - times[0]).toBe(3600000);
    expect(localTargets("2030-03-10T02:10", zone)).toEqual([]);
    expect(localTargets("2030-02-31T12:00", zone)).toEqual([]);
    expect(localTargets(local, "bad")).toEqual([]);
    const { cmd, clock, engine } = harness({
      mode: "Scheduled Countdown",
      target: { local, zone, utc: times[0] },
    });
    cmd("start");
    expect(() => cmd("pause")).toThrow();
    clock.wall = times[0];
    expect(engine.snapshot().status).toBe("completed");
    expect(() => cmd("start")).toThrow();
  });
  it("restores stopwatch without countdown fields", () => {
    const { cmd, advance, open } = harness({ mode: "Stopwatch" });
    cmd("start");
    advance(3245);
    expect(open().snapshot()).toMatchObject({
      elapsedMs: 3245,
      remainingMs: null,
      progressBaseMs: 0,
      phase: "normal",
    });
    expect(digits(3245, true)).toBe("00:03");
    cmd("pause");
    advance(1000);
    expect(cmd("finish", { confirm: true }).elapsedMs).toBe(3245);
  });
});
it("keeps live duration fixed and does not lose a deadline on late edits", () => {
  const { cmd, engine, advance, clock } = harness();
  const started = cmd("start");
  engine.configure({ ...defaults, duration: 20 });
  expect(engine.snapshot()).toMatchObject({
    runId: started.runId,
    remainingMs: 300000,
  });
  expect(() => engine.configure({ ...defaults, mode: "Stopwatch" })).toThrow();
  advance(301500);
  engine.configure({ ...defaults, fontSize: 120 });
  expect(engine.snapshot().completedAt).toBe(clock.wall - 1500);
});
it("does not commit a failed write or repeat beeps after a correction", () => {
  const time = { mono: 0, wall: 0 },
    sounds: boolean[] = [];
  let reject = true;
  const engine = new CountdownEngine(
    crypto.randomUUID(),
    { ...defaults, sound: true, duration: 5 },
    () => time,
    () => {
      if (reject) throw Error("disk");
    },
    undefined,
    (c) => sounds.push(c.finish),
  );
  const start = {
    commandId: crypto.randomUUID(),
    expectedRevision: 0,
    op: "start",
  } as const;
  expect(() => engine.command(start)).toThrow("disk");
  expect(engine.snapshot().status).toBe("idle");
  reject = false;
  engine.command(start);
  time.mono = 1001;
  engine.snapshot();
  engine.command({
    op: "adjust",
    commandId: crypto.randomUUID(),
    expectedRevision: engine.revision,
    delta: 2000,
  });
  time.mono += 2000;
  engine.snapshot();
  time.mono += 4000;
  engine.snapshot();
  engine.snapshot();
  expect(sounds).toEqual([false, false, true]);
});
