import { it, expect, vi, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { spawn } from "node:child_process";
import { RhythmMeter } from "../providers/rhythm";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
function session() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    kill: vi.fn(),
  });
  vi.mocked(spawn).mockReturnValueOnce(
    child as unknown as ReturnType<typeof spawn>,
  );
  return child;
}
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});
it("changes meter sources without leaking stale frames and suppresses repeated silence", () => {
  const a = session(),
    b = session(),
    draw = vi.fn(),
    status = vi.fn();
  const meter = new RhythmMeter("meter", draw, status);
  meter.follow("player A");
  meter.follow("player A");
  expect(spawn).toHaveBeenCalledTimes(1);
  a.stdout.write("invalid\np0\np0\n");
  expect(draw).toHaveBeenCalledTimes(1);
  expect(meter.mode).toBe("player");
  meter.follow("player B");
  expect(a.kill).toHaveBeenCalledOnce();
  a.stdout.write("p9000\n");
  expect(draw).toHaveBeenCalledTimes(1);
  b.stdout.write("s9000\n");
  expect(draw.mock.lastCall?.[0][3]).toBe(100);
  expect(meter.mode).toBe("system");
  meter.follow("");
  expect(meter.mode).toBe("off");
  expect(b.kill).toHaveBeenCalledOnce();
});
it("restarts a hung helper even if its process is still alive", () => {
  vi.useFakeTimers();
  const a = session(),
    b = session();
  const draw = vi.fn();
  const meter = new RhythmMeter("meter", draw, vi.fn());
  meter.follow("player");
  a.stdout.write("p8300\n");
  vi.advanceTimersByTime(9000);
  expect(a.kill).toHaveBeenCalledOnce();
  expect(spawn).toHaveBeenCalledTimes(2);
  b.stdout.write("p4000\n");
  expect(meter.mode).toBe("player");
  meter.stop();
  expect(vi.getTimerCount()).toBe(0);
});
it("retries a failed helper once and cancels pending restarts when playback stops", () => {
  vi.useFakeTimers();
  const a = session(),
    b = session();
  const meter = new RhythmMeter("meter", vi.fn(), vi.fn());
  meter.follow("player");
  a.emit("error", new Error("unavailable"));
  a.emit("close");
  expect(meter.mode).toBe("unavailable");
  vi.advanceTimersByTime(5000);
  expect(spawn).toHaveBeenCalledTimes(2);
  b.emit("close");
  meter.stop();
  vi.advanceTimersByTime(10000);
  expect(spawn).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
