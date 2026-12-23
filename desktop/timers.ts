import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Item } from "../shared/model";
import {
  runtimeSchema,
  type ClockCommand,
  type ClockReply,
  type Cue,
} from "../shared/countdown";
import { CountdownEngine, now } from "./countdown";
import { ObsAdapter } from "./obs";
import { atomicWrite } from "./store";
export class Timers {
  readonly obs = new ObsAdapter();
  private engines = new Map<string, CountdownEngine>();
  private queues = new Map<string, Promise<void>>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private failures = new Set<string>();
  private disposed = false;
  constructor(
    private base: string,
    private publish: (id: string) => void,
    private cue: (c: Cue) => void,
  ) {}
  private file(id: string) {
    return join(this.base, "timer-" + id + ".json");
  }
  validate(items: Item[]) {
    for (const item of items)
      if (item.kind === "countdown")
        this.engines.get(item.id)?.validate(item.config);
  }
  sync(items: Item[]) {
    for (const [id] of this.engines) {
      if (items.some((i) => i.id === id && i.kind === "countdown")) continue;
      clearTimeout(this.timers.get(id));
      this.timers.delete(id);
      this.engines.delete(id);
      this.failures.delete(id);
      rmSync(this.file(id), { force: true });
    }
    for (const item of items) {
      if (item.kind !== "countdown") continue;
      const id = item.id,
        file = this.file(id);
      let engine = this.engines.get(id);
      if (!engine) {
        let record;
        if (existsSync(file)) {
          try {
            record = runtimeSchema.parse(
              JSON.parse(readFileSync(file, "utf8")),
            );
          } catch {
            renameSync(file, file + ".invalid");
            this.failures.add(id);
          }
        }
        engine = new CountdownEngine(
          id,
          item.config,
          now,
          (r) => atomicWrite(file, runtimeSchema.parse(r)),
          record,
          this.cue,
        );
        this.engines.set(id, engine);
      } else if (engine.config !== item.config) engine.configure(item.config);
      else continue;
      this.schedule(engine);
    }
  }
  private schedule(engine: CountdownEngine) {
    const id = engine.id;
    clearTimeout(this.timers.get(id));
    const run = () => {
      if (this.disposed || this.engines.get(id) !== engine) return;
      try {
        engine.snapshot();
        const entry = engine.takeDue();
        if (entry) {
          const valid = () => !this.disposed && this.engines.get(id) === engine;
          void this.obs
            .transition(
              entry.target,
              entry.guard ? entry.source : null,
              () =>
                valid() &&
                entry.status === "pending" &&
                engine.mark(entry, "sending"),
            )
            .then((result) => {
              if (valid() && engine.mark(entry, result.status, result.reason))
                this.publish(id);
            })
            .catch(() => this.failures.add(id));
        }
        this.publish(id);
      } catch {
        this.failures.add(id);
      }
      this.timers.set(id, setTimeout(run, engine.nextWake()));
    };
    run();
  }
  frame = (id: string) => this.engines.get(id)?.snapshot();
  request(id: string, cmd?: ClockCommand): Promise<ClockReply> {
    if (!cmd) return this.execute(id);
    const result = (this.queues.get(id) ?? Promise.resolve()).then(() =>
      this.execute(id, cmd),
    );
    const done = result.then(
      () => {},
      () => {},
    );
    this.queues.set(id, done);
    void done.then(() => {
      if (this.queues.get(id) === done) this.queues.delete(id);
    });
    return result;
  }
  private async execute(id: string, cmd?: ClockCommand): Promise<ClockReply> {
    const e = this.engines.get(id);
    if (!e) throw Error("Overlay no longer exists.");
    let error = this.failures.has(id) ? "Check timer storage." : undefined;
    if (cmd)
      try {
        const source =
          (cmd.op === "arm" || (cmd.op === "start" && cmd.withOBS)) &&
          e.config.obs.target
            ? await this.obs.source(e.config.obs.target)
            : undefined;
        if (this.engines.get(id) !== e)
          throw Error("Overlay no longer exists.");
        e.command(cmd, source);
        this.failures.delete(id);
        error = undefined;
        this.schedule(e);
      } catch (err) {
        error =
          err instanceof Error && !("code" in err)
            ? err.message
            : "Check timer storage.";
      }
    return {
      frame: e.snapshot(),
      journal: e.journal,
      obs: this.obs.status,
      error,
    };
  }
  checkpoint() {
    for (const e of this.engines.values())
      try {
        e.checkpoint();
        if (!this.disposed) this.schedule(e);
      } catch {
        this.failures.add(e.id);
      }
  }
  dispose() {
    this.disposed = true;
    this.timers.forEach(clearTimeout);
    this.checkpoint();
    this.obs.disconnect();
  }
}
