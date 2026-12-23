import {
  commandSchema,
  countdownSchema,
  phaseOf,
  runtimeSchema,
  type CountdownConfig,
  type Runtime,
  type ClockCommand,
  type ClockFrame,
  type Scene,
  type Entry,
  type Cue,
} from "../shared/countdown";
type Time = { mono: number; wall: number };
export const now = () => ({ mono: performance.now(), wall: Date.now() });
export class CountdownEngine {
  private r: Runtime;
  private anchor: number;
  private completedMono = 0;
  private due = Infinity;
  private lastSecond = Infinity;
  constructor(
    readonly id: string,
    public config: CountdownConfig,
    private time: () => Time,
    private save: (value: Runtime) => void,
    record?: unknown,
    private cue: (c: Cue) => void = () => {},
  ) {
    countdownSchema.parse(config);
    const t = time();
    this.anchor = t.mono;
    this.r = this.initial(t);
    const parsed = runtimeSchema.safeParse(record);
    if (
      !parsed.success ||
      parsed.data.instanceId !== id ||
      parsed.data.mode !== config.mode
    )
      return;
    const r = parsed.data;
    if (
      (r.status !== "idle" && !r.runId) ||
      (r.status === "completed" && r.completedAt === null) ||
      (r.status === "running" &&
        this.scheduled &&
        r.deadline !== config.target?.utc)
    )
      return;
    this.r = r;
    for (const log of r.journal) {
      if (["armed", "pending", "sending"].includes(log.status)) {
        log.status = log.status === "sending" ? "unknown" : "cancelled";
        log.reason = "App restarted";
      }
    }
    if (r.status === "running") {
      this.anchor -= Math.max(0, t.wall - r.checkpoint);
      const v = this.value(t);
      if (!this.up && v <= 0) this.complete(t, false);
      else {
        this.lastSecond = Math.ceil(v / 1000);
        r.lowest = Math.min(r.lowest, this.lastSecond);
      }
    } else if (r.status === "completed")
      this.completedMono = t.mono - Math.max(0, t.wall - r.completedAt!);
    this.commit(t);
  }
  private get up() {
    return this.config.mode === "Stopwatch";
  }
  private get scheduled() {
    return this.config.mode === "Scheduled Countdown";
  }
  private initial(t: Time): Runtime {
    const value = this.up
      ? 0
      : this.scheduled
        ? Math.max(0, (this.config.target?.utc ?? 0) - t.wall)
        : this.config.duration * 1000;
    return {
      schemaVersion: 1,
      instanceId: this.id,
      mode: this.config.mode,
      status: "idle",
      runId: null,
      revision: 0,
      checkpoint: t.wall,
      deadline: null,
      completedAt: null,
      value,
      progressBaseMs: value,
      commands: [],
      journal: [],
      lowest: 2147483647,
    };
  }
  get journal() {
    return this.r.journal;
  }
  get action() {
    const log = this.journal[0];
    return log && log.runId === this.r.runId ? log : undefined;
  }
  get revision() {
    return this.r.revision;
  }
  private value(t: Time) {
    const r = this.r;
    if (r.status === "idle") return this.initial(t).value;
    if (r.status !== "running") return r.value;
    if (this.scheduled) return r.deadline! - t.wall;
    return r.value + (this.up ? 1 : -1) * Math.max(0, t.mono - this.anchor);
  }
  // Runtime references held by an in-flight OBS operation must survive a rollback.
  private transaction(change: () => void) {
    const current = this.r,
      previous = structuredClone(current),
      logs = current.journal;
    const { anchor, due, completedMono, lastSecond, config } = this;
    try {
      change();
    } catch (error) {
      previous.journal.forEach((value, i) => Object.assign(logs[i], value));
      this.r = { ...previous, journal: logs };
      this.anchor = anchor;
      this.due = due;
      this.completedMono = completedMono;
      this.lastSecond = lastSecond;
      this.config = config;
      throw error;
    }
  }
  private commit(t: Time) {
    const r = this.r;
    r.value = Math.max(0, this.value(t));
    this.anchor = t.mono;
    r.checkpoint = t.wall;
    r.revision++;
    this.save(r);
  }
  checkpoint() {
    const t = this.time();
    this.tick(t, true);
    this.commit(t);
  }
  private sound(finish: boolean) {
    const { sound, volume, output, beeps, chime } = this.config;
    if (sound && (finish ? chime : beeps)) this.cue({ volume, output, finish });
  }
  private complete(t: Time, withOBS: boolean, manual = false) {
    const r = this.r,
      v = this.value(t);
    const late = manual ? 0 : Math.max(0, -v);
    r.value = this.up ? v : 0;
    r.status = "completed";
    r.completedAt = t.wall - late;
    this.completedMono = t.mono - late;
    if (this.action?.status === "armed") {
      this.action.status = withOBS ? "pending" : "cancelled";
      this.action.at = t.wall;
      if (withOBS) this.due = this.completedMono + this.action.delay * 1000;
    }
  }
  private tick(t: Time, silent = false) {
    if (this.r.status !== "running" || this.up) return;
    const v = this.value(t),
      sec = Math.ceil(v / 1000);
    if (v <= 0) {
      this.transaction(() => {
        this.complete(t, true);
        this.commit(t);
      });
      if (!silent && v > -800) this.sound(true);
    } else if (sec !== this.lastSecond) {
      this.lastSecond = sec;
      if (sec <= this.config.final && sec < this.r.lowest) {
        this.r.lowest = sec;
        if (!silent && v > (sec - 1) * 1000 + 200) this.sound(false);
      }
    }
  }
  snapshot(): ClockFrame {
    const t = this.time();
    this.tick(t);
    const {
      instanceId,
      runId,
      mode,
      status,
      revision,
      completedAt,
      progressBaseMs,
    } = this.r;
    const v = Math.max(0, this.value(t)),
      base = status === "idle" ? v : progressBaseMs;
    return {
      instanceId,
      runId,
      mode,
      status,
      revision,
      completedAt,
      progressBaseMs: base,
      measuredAt: t.wall,
      phase:
        status === "completed"
          ? "completion"
          : phaseOf(this.config, this.up ? null : v),
      remainingMs: this.up ? null : v,
      elapsedMs: this.up ? v : Math.max(0, base - v),
      age:
        status === "completed" ? Math.max(0, t.mono - this.completedMono) : 0,
      armed: this.action?.status === "armed",
    };
  }
  validate(next: CountdownConfig) {
    if (
      this.r.status !== "idle" &&
      (next.mode !== this.config.mode ||
        (this.scheduled && next.target?.utc !== this.config.target?.utc))
    )
      throw Error("Reset the timer first.");
  }
  configure(next: CountdownConfig) {
    this.validate(next);
    const t = this.time();
    this.tick(t);
    this.transaction(() => {
      if (JSON.stringify(next.obs) !== JSON.stringify(this.config.obs))
        this.cancel();
      this.config = next;
      this.r.mode = next.mode;
      if (this.r.status === "idle")
        this.r.progressBaseMs = this.initial(this.time()).value;
      this.commit(t);
    });
  }
  private cancel() {
    const a = this.action;
    if (a && (a.status === "armed" || a.status === "pending")) {
      a.status = "cancelled";
      a.at = this.time().wall;
    }
    this.due = Infinity;
  }
  command(input: ClockCommand, source?: Scene): ClockFrame {
    const cmd = commandSchema.parse(input),
      t = this.time();
    this.tick(t);
    let r = this.r;
    if (r.commands.includes(cmd.commandId)) return this.snapshot();
    if (cmd.expectedRevision !== r.revision)
      throw Error("Timer changed. Check its current state.");
    const active = r.status === "running" || r.status === "paused";
    const v = this.value(t);
    const requireState = (ok: boolean) => {
      if (!ok) throw Error("Unavailable for this timer.");
    };
    const arm = cmd.op === "arm" || (cmd.op === "start" && cmd.withOBS);
    const obs = this.config.obs;
    if (arm) requireState(!!(obs.enabled && source && obs.target && !this.up));
    this.transaction(() => {
      switch (cmd.op) {
        case "start": {
          requireState(!active);
          const initial = this.initial(t);
          if (this.scheduled && initial.value <= 0)
            throw Error("Select a future date.");
          this.cancel();
          this.r = r = {
            ...initial,
            revision: r.revision,
            commands: r.commands,
            journal: r.journal,
            runId: crypto.randomUUID(),
            status: "running",
            deadline: this.scheduled ? this.config.target!.utc : null,
          };
          this.anchor = t.mono;
          this.lastSecond = Infinity;
          break;
        }
        case "pause":
          requireState(r.status === "running" && !this.scheduled);
          r.value = v;
          r.status = "paused";
          break;
        case "resume":
          requireState(r.status === "paused");
          r.status = "running";
          this.anchor = t.mono;
          break;
        case "reset":
          requireState(!active || !!cmd.confirm);
          this.cancel();
          this.r = r = {
            ...this.initial(t),
            revision: r.revision,
            commands: r.commands,
            journal: r.journal,
          };
          break;
        case "adjust": {
          requireState(active && !this.scheduled && !this.up && !!cmd.delta);
          const delta = cmd.delta!;
          if (v + delta <= 0) throw Error("Confirm finish");
          if (v + delta > 604800000)
            throw Error("Maximum duration is seven days.");
          r.value = v + delta;
          this.anchor = t.mono;
          r.progressBaseMs += Math.max(0, delta);
          break;
        }
        case "finish":
          requireState(
            active &&
              !!cmd.confirm &&
              (!cmd.withOBS || this.action?.status === "armed"),
          );
          this.complete(t, !!cmd.withOBS, true);
          break;
        case "arm":
          requireState(active && this.action?.status !== "armed");
          break;
        case "cancel":
          this.cancel();
          break;
      }
      if (arm)
        r.journal = [
          {
            instanceId: this.id,
            runId: r.runId!,
            actionId: crypto.randomUUID(),
            source: source!,
            target: obs.target!,
            guard: obs.guard,
            delay: obs.delay,
            status: "armed",
            reason: "",
            at: t.wall,
          } as Entry,
          ...r.journal,
        ].slice(0, 25);
      r.commands = [...r.commands, cmd.commandId].slice(-128);
      this.commit(t);
    });
    if (cmd.op === "finish") this.sound(true);
    return this.snapshot();
  }
  nextWake() {
    const t = this.time(),
      v = this.value(t);
    const next =
      this.r.status === "running" && !this.up ? v % 1000 || 1000 : Infinity;
    return Math.max(1, Math.ceil(Math.min(1000, next, this.due - t.mono)));
  }
  takeDue() {
    if (this.action?.status !== "pending" || this.time().mono < this.due)
      return;
    this.due = Infinity;
    return this.action;
  }
  mark(entry: Entry, status: Entry["status"], reason = "") {
    if (
      !this.journal.includes(entry) ||
      !["pending", "sending"].includes(entry.status)
    )
      return false;
    const t = this.time();
    entry.status = status;
    entry.reason = reason;
    entry.at = t.wall;
    this.commit(t);
    if (status === "sending") entry.requestedAt = this.time().wall;
    return true;
  }
}
