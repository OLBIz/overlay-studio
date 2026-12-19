import { it, expect } from "vitest";
import { Pulse } from "../providers/rhythm";
import { defaults, configSchema, levelsSchema } from "../shared/model";

it("detects repeated kicks on top of music and decays under sustained sound", () => {
  const meter = new Pulse();
  const frames = Array.from({ length: 100 }, (_, i) =>
    meter.sample(i % 20 === 0 ? 0.85 : 0.06),
  );
  for (const i of [20, 40, 60, 80]) {
    expect(frames[i][3]).toBeGreaterThan(85);
    expect(frames[i - 1][3]).toBeLessThan(30);
    expect(frames[i + 1][2]).toBeGreaterThan(frames[i][2]);
    expect(frames[i + 5][6]).toBeGreaterThan(frames[i][6]);
  }
});
it("holds still during silence and settles after a real transient", () => {
  const meter = new Pulse();
  expect(meter.sample(0)).toEqual(Array(7).fill(0));
  expect(meter.sample(0.002)[3]).toBeGreaterThan(0);
  for (let i = 0; i < 20; i++) meter.sample(0);
  expect(meter.sample(0.0002)).toEqual(Array(7).fill(0));
  const steady = Array.from({ length: 80 }, () => meter.sample(0.25));
  expect(steady[79]).toEqual(steady[60]);
});
it("keeps beats visible when peaks differ by only a few percent", () => {
  const meter = new Pulse();
  const wave = [
    0.0389, 0.0386, 0.0378, 0.0374, 0.0372, 0.0371, 0.0374, 0.0372, 0.0373,
    0.0371, 0.0374, 0.0373, 0.0371, 0.0375, 0.0373, 0.0371,
  ];
  const frames = Array.from({ length: 160 }, (_, i) =>
    meter.sample(wave[i % wave.length]),
  );
  for (const i of [80, 96, 112, 128]) {
    expect(frames[i][3] - frames[i - 1][3]).toBeGreaterThan(45);
    expect(frames[i + 2][1] - frames[i][1]).toBeGreaterThan(25);
  }
});
it("recovers from a loud intro when the rest of the track is quiet", () => {
  const meter = new Pulse();
  for (let i = 0; i < 60; i++) meter.sample(0.92);
  const frames = Array.from({ length: 100 }, (_, i) =>
    meter.sample(i % 16 === 0 ? 0.008 : 0.003),
  );
  expect(frames[96][3]).toBeGreaterThan(70);
  expect(frames[95][3]).toBeLessThan(25);
});
it("accepts only seven bounded intensities, migrates sensitivity and validates the control", () => {
  expect(levelsSchema.safeParse([1, 1, 1, 1, 1, 1, 101]).success).toBe(false);
  expect(levelsSchema.safeParse([0, 1]).success).toBe(false);
  expect(levelsSchema.safeParse(new Pulse().sample(1)).success).toBe(true);
  expect(
    configSchema.parse({ ...defaults, sensitivity: undefined }).sensitivity,
  ).toBe(1);
  expect(
    configSchema.safeParse({ ...defaults, sensitivity: 2.1 }).success,
  ).toBe(false);
});
