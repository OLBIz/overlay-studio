import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import type { MeterMode } from "../shared/model";

// Follow the local dynamic range instead of normalizing every beat to the
// loudest peak. A limited master may only change by a few percent per hit.
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const taps = [4, 2, 1, 0, 1, 3, 5];
const weights = [0.65, 0.91, 0.77, 1, 0.86, 0.96, 0.58];
export class Pulse {
  private recent: number[] = [];
  private average = 0;
  private previous = 0;
  private envelope = 0;
  private history = Array<number>(6).fill(0);
  sample(peak: number) {
    const value = peak < 0.0008 ? 0 : clamp(peak);
    this.recent.push(value);
    if (this.recent.length > 48) this.recent.shift();
    const sorted = [...this.recent].sort((a, b) => a - b);
    const low = sorted[Math.floor((sorted.length - 1) * 0.15)];
    const high = sorted[Math.ceil((sorted.length - 1) * 0.9)];
    // Limit expansion of meter quantization noise on quiet tracks.
    const span = Math.max(0.0015, high * 0.065, high - low);
    const body = clamp((value - low) / span);
    const rise = clamp((value - this.previous) / span);
    const accent = clamp((value - this.average) / span);
    const target = clamp(
      0.1 * clamp(value / Math.max(0.003, high)) +
        0.36 * body +
        0.48 * accent +
        0.43 * rise,
    );
    this.average += (value - this.average) * 0.21;
    this.previous = value;
    this.envelope = Math.max(target, this.envelope * (value ? 0.64 : 0.52));
    if (this.envelope < 0.01) this.envelope = 0;
    this.history.unshift(this.envelope);
    this.history.pop();
    // Propagate the impact out from the middle. Vary the balance of the
    // attack and tail so the bars do not rise together into a single arch.
    return taps.map((lag, i) =>
      Math.round(100 * this.history[lag] * weights[i]),
    );
  }
}
export class RhythmMeter {
  mode: MeterMode = "off";
  private proc?: ChildProcess;
  private source = "";
  private retry?: ReturnType<typeof setTimeout>;
  private watchdog?: ReturnType<typeof setTimeout>;
  constructor(
    private executable: string,
    private update: (levels: number[]) => void,
    private status: () => void,
  ) {}
  private setMode(mode: MeterMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.status();
  }
  follow(source: string) {
    if (this.source === source) return;
    this.stop();
    this.source = source;
    if (!source) return;
    this.start();
  }
  private start() {
    const pulse = new Pulse();
    const proc = (this.proc = spawn(this.executable, [this.source], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    }));
    const fail = () => {
      if (proc !== this.proc) return;
      this.proc = undefined;
      clearTimeout(this.watchdog);
      this.setMode("unavailable");
      this.retry = setTimeout(() => this.start(), 5000);
    };
    // Even silence produces meter frames. Recover if the audio driver stalls
    // without closing the helper's stdout.
    this.watchdog = setTimeout(() => {
      if (proc !== this.proc) return;
      fail();
      proc.kill();
    }, 3000);
    proc.once("error", fail);
    proc.once("close", fail);
    let silent = false;
    createInterface({ input: proc.stdout }).on("line", (line) => {
      if (proc !== this.proc || !/^[pse]\d{1,5}$/.test(line)) return;
      this.watchdog?.refresh();
      this.setMode(
        line[0] === "p" ? "player" : line[0] === "s" ? "system" : "unavailable",
      );
      const levels = pulse.sample(Number(line.slice(1)) / 10000);
      const quiet = !levels.some(Boolean);
      if (silent && quiet) return;
      silent = quiet;
      this.update(levels);
    });
  }
  stop() {
    clearTimeout(this.retry);
    clearTimeout(this.watchdog);
    const proc = this.proc;
    this.proc = undefined;
    proc?.kill();
    this.source = "";
    this.mode = "off";
  }
}
