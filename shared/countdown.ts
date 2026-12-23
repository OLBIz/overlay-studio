import { z } from "zod";
export const modes = [
  "Starting Soon",
  "Be Right Back",
  "Ending Soon",
  "Scene Transition",
  "Custom Countdown",
  "Scheduled Countdown",
  "Stopwatch",
] as const;
export const sizes = {
  Cinematic: [800, 300],
  Orbit: [360, 360],
  Island: [480, 120],
  "Flip Clock": [720, 240],
} as const;
export const captions = [
  ["STREAM STARTING", "SEE YOU SOON", "GET READY", "LIVE"],
  ["BE RIGHT BACK", "TAKING A BREAK", "GET READY", "WE ARE BACK"],
  ["ENDING SOON", "THANKS FOR WATCHING", "SEE YOU SOON", "THANK YOU"],
  ["NEXT SCENE", "STAY TUNED", "GET READY", "READY"],
  ["COUNTDOWN", "", "GET READY", "DONE"],
  ["STARTS IN", "SEE YOU SOON", "GET READY", "READY"],
  ["STOPWATCH", "ELAPSED", "", "DONE"],
];
const ruCaptions = [
  ["НАЧАЛО СТРИМА", "ДО СКОРОЙ ВСТРЕЧИ", "ПРИГОТОВЬТЕСЬ", "В ЭФИРЕ"],
  ["СКОРО ВЕРНУСЬ", "ПЕРЕРЫВ", "ПРИГОТОВЬТЕСЬ", "МЫ ВЕРНУЛИСЬ"],
  ["ЗАВЕРШЕНИЕ", "СПАСИБО ЗА ПРОСМОТР", "ДО ВСТРЕЧИ", "СПАСИБО"],
  ["СЛЕДУЮЩАЯ СЦЕНА", "ОСТАВАЙТЕСЬ С НАМИ", "ПРИГОТОВЬТЕСЬ", "ГОТОВО"],
  ["ОБРАТНЫЙ ОТСЧЁТ", "", "ПРИГОТОВЬТЕСЬ", "ГОТОВО"],
  ["ДО НАЧАЛА", "ДО СКОРОЙ ВСТРЕЧИ", "ПРИГОТОВЬТЕСЬ", "ГОТОВО"],
  ["СЕКУНДОМЕР", "ПРОШЛО", "", "ГОТОВО"],
];
export function labels(mode: (typeof modes)[number], ru = false) {
  const [title, subtitle, ready, finish] = (ru ? ruCaptions : captions)[
    modes.indexOf(mode)
  ];
  return { title, subtitle, ready, finish };
}
// Sample both sides of zone transitions, then round-trip every candidate through Intl.
export function localTargets(local: string, zone: string) {
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(local) ||
    !zone ||
    /^[+-]/.test(zone)
  )
    return [];
  const naive = Date.parse(local + "Z");
  if (
    !Number.isFinite(naive) ||
    !new Date(naive).toISOString().startsWith(local)
  )
    return [];
  try {
    const fmt = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const at = (utc: number) =>
      Date.parse(fmt.format(utc).replace(" ", "T") + "Z");
    const offsets = new Set(
      [-2, -1, 0, 1, 2].map((day) => {
        const sample = naive + day * 86400000;
        return at(sample) - sample;
      }),
    );
    return [...offsets]
      .map((o) => naive - o)
      .filter((n) => at(n) === naive)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}
const target = z
  .strictObject({
    local: z.string().max(19),
    zone: z.string().max(80),
    utc: z.int().positive(),
  })
  .refine((t) => localTargets(t.local, t.zone).includes(t.utc));
const text = z.string().max(120),
  color = z.string().regex(/^#[0-9a-f]{6}$/i),
  flag = z.boolean(),
  range = (a: number, b: number) => z.int().min(a).max(b),
  ratio = z.number().min(0).max(1);
export const sceneSchema = z.strictObject({
  name: z.string().min(1).max(512),
  uuid: z.string().max(64),
  collection: z.string().min(1).max(512),
});
export type Scene = z.infer<typeof sceneSchema>;
export const obsEndpoint = z.strictObject({
  host: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/),
  port: range(1, 65535),
});
export const localOBS = { host: "127.0.0.1", port: 4455 };
export const automation = z.strictObject({
  enabled: flag,
  target: sceneSchema.nullable(),
  guard: flag,
  delay: range(0, 120),
});
export const countdownSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    mode: z.enum(modes),
    preset: z.enum(["Cinematic", "Orbit", "Island", "Flip Clock"]),
    duration: range(1, 604800),
    target: target.nullable(),
    title: text,
    subtitle: text,
    ready: text,
    finish: text,
    hours: flag,
    width: range(220, 1920),
    height: range(80, 1080),
    scale: z.number().min(0.5).max(2),
    padding: range(0, 32),
    align: z.enum(["Left", "Center", "Right"]),
    font: z.enum(["Inter", "Segoe UI", "Georgia", "Consolas"]),
    fontSize: range(24, 180),
    background: color,
    panel: flag,
    opacity: ratio,
    radius: range(0, 100),
    shadow: flag,
    border: flag,
    accent: color,
    attentionColor: color,
    finalColor: color,
    completeColor: color,
    text: color,
    secondary: color,
    progress: flag,
    thickness: range(1, 14),
    diameter: range(100, 960),
    reverse: flag,
    dot: flag,
    attention: range(0, 3600),
    final: range(0, 3600),
    pulse: ratio,
    reduced: flag,
    animate: flag,
    flipMs: range(80, 900),
    enterMs: range(0, 1500),
    exitMs: range(0, 2000),
    end: z.enum(["Hide", "Keep text", "Keep zeros"]),
    hold: range(0, 600),
    sound: flag,
    volume: ratio,
    beeps: flag,
    chime: flag,
    output: z.string().max(256),
    adaptive: flag,
    music: flag,
    cover: flag,
    musicSize: range(10, 30),
    musicWidth: range(80, 900),
    musicWrap: flag,
    placeholder: flag,
    inside: flag,
    showSpotifyTrack: flag,
    obs: automation,
  })
  .refine(
    (c) =>
      c.final <= c.attention &&
      (!c.obs.enabled || (c.obs.target !== null && c.mode !== "Stopwatch")),
  );
export type CountdownConfig = z.infer<typeof countdownSchema>;
export const defaults: CountdownConfig = {
  schemaVersion: 1,
  mode: modes[0],
  preset: "Cinematic",
  duration: 300,
  target: null,
  ...labels(modes[0]),
  hours: false,
  width: 800,
  height: 300,
  scale: 1,
  padding: 12,
  align: "Center",
  font: "Inter",
  fontSize: 122,
  background: "#141419",
  panel: false,
  opacity: 0.94,
  radius: 24,
  shadow: true,
  border: false,
  accent: "#C4B5FD",
  attentionColor: "#F2A879",
  finalColor: "#FF907D",
  completeColor: "#78DCB1",
  text: "#F4F4F5",
  secondary: "#92929E",
  progress: true,
  thickness: 3,
  diameter: 310,
  reverse: false,
  dot: true,
  attention: 30,
  final: 5,
  pulse: 0.25,
  reduced: false,
  animate: true,
  flipMs: 350,
  enterMs: 260,
  exitMs: 400,
  end: "Hide",
  hold: 3,
  sound: false,
  volume: 0.35,
  beeps: true,
  chime: true,
  output: "",
  adaptive: true,
  music: false,
  cover: true,
  musicSize: 14,
  musicWidth: 360,
  musicWrap: false,
  placeholder: false,
  inside: true,
  showSpotifyTrack: false,
  obs: { enabled: false, target: null, guard: true, delay: 0 },
};
export const countdownDefinition = {
  id: "countdown",
  name: "Countdown",
  category: "Tools",
  description: "Count down to your next scene.",
  schema: countdownSchema,
  version: 1,
  defaults,
} as const;
export function progress(ms: number, base: number) {
  return base > 0 && Number.isFinite(ms)
    ? Math.min(1, Math.max(0, ms / base))
    : 0;
}
export function phaseOf(c: CountdownConfig, ms: number | null) {
  return ms === null
    ? "normal"
    : ms <= 0
      ? "completion"
      : ms <= c.final * 1000
        ? "final"
        : ms <= c.attention * 1000
          ? "attention"
          : "normal";
}
export function digits(ms: number, up: boolean, hours = false, ru = false) {
  const n = Math.max(0, up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
  const pad = (v: number) => String(Math.floor(v) % 60).padStart(2, "0");
  return (
    (n >= 86400 ? Math.floor(n / 86400) + (ru ? "д " : "d ") : "") +
    (hours || n >= 3600 ? pad((n / 3600) % 24) + ":" : "") +
    pad(n / 60) +
    ":" +
    pad(n)
  );
}
export const commandSchema = z.strictObject({
  commandId: z.uuid(),
  expectedRevision: z.int().nonnegative(),
  op: z.enum([
    "start",
    "pause",
    "resume",
    "reset",
    "adjust",
    "finish",
    "arm",
    "cancel",
  ]),
  delta: range(-604800000, 604800000).optional(),
  confirm: flag.optional(),
  withOBS: flag.optional(),
});
export type ClockCommand = z.infer<typeof commandSchema>;
export const obsRequest = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("connect"),
    endpoint: obsEndpoint,
    password: z.string().max(512).optional(),
  }),
  z.strictObject({
    op: z.literal("test"),
    target: sceneSchema,
    confirm: z.literal(true),
    commandId: z.uuid(),
  }),
  z.strictObject({ op: z.enum(["refresh", "disconnect"]) }),
]);
export type ObsStatus = {
  connected: boolean;
  version: string;
  scenes: Scene[];
  current: Scene | null;
  error: string;
};
export const offline: ObsStatus = {
  connected: false,
  version: "",
  scenes: [],
  current: null,
  error: "",
};
export const logSchema = z.strictObject({
  instanceId: z.uuid(),
  runId: z.uuid(),
  actionId: z.uuid(),
  target: sceneSchema,
  source: sceneSchema,
  guard: flag,
  delay: range(0, 120),
  status: z.enum([
    "armed",
    "pending",
    "sending",
    "succeeded",
    "failed",
    "unknown",
    "skipped",
    "cancelled",
  ]),
  reason: text,
  at: z.number(),
  requestedAt: z.number().optional(),
});
export type Entry = z.infer<typeof logSchema>;
export const runtimeSchema = z.strictObject({
  schemaVersion: z.literal(1),
  instanceId: z.uuid(),
  runId: z.uuid().nullable(),
  revision: z.int().nonnegative(),
  mode: z.enum(modes),
  status: z.enum(["idle", "running", "paused", "completed"]),
  checkpoint: z.number(),
  value: z.number().nonnegative(),
  progressBaseMs: z.number().nonnegative(),
  deadline: z.number().nullable(),
  completedAt: z.number().nullable(),
  commands: z.array(z.uuid()).max(128),
  journal: z.array(logSchema).max(25),
  lowest: z.int().nonnegative(),
});
export type Runtime = z.infer<typeof runtimeSchema>;
export const frameSchema = runtimeSchema
  .pick({
    instanceId: true,
    runId: true,
    mode: true,
    status: true,
    revision: true,
    progressBaseMs: true,
    completedAt: true,
  })
  .extend({
    phase: z.enum(["normal", "attention", "final", "completion"]),
    measuredAt: z.number(),
    remainingMs: z.number().nonnegative().nullable(),
    elapsedMs: z.number().nonnegative(),
    age: z.number().nonnegative(),
    armed: flag,
  });
export type ClockFrame = z.infer<typeof frameSchema>;
export type ClockReply = {
  frame: ClockFrame;
  journal: Entry[];
  obs: ObsStatus;
  error?: string;
};
export type Sample = ClockFrame & {
  anchor: number;
  rtt?: number;
  resync?: boolean;
};
export function estimate(s: Sample, now: number) {
  const dt = s.status === "running" ? Math.max(0, now - s.anchor) : 0;
  return s.remainingMs === null
    ? s.elapsedMs + dt
    : Math.max(0, s.remainingMs - dt);
}
export type Cue = Pick<CountdownConfig, "volume" | "output"> & {
  finish: boolean;
};
export function sampleFrame(
  c: CountdownConfig,
  ms = c.duration * 1000,
  status: ClockFrame["status"] = "idle",
): Sample {
  const up = c.mode === "Stopwatch";
  return {
    instanceId: "demo",
    runId: null,
    revision: 0,
    mode: c.mode,
    status,
    phase: status === "completed" ? "completion" : phaseOf(c, up ? null : ms),
    remainingMs: up ? null : ms,
    elapsedMs: up ? ms : 0,
    progressBaseMs: up ? 0 : Math.max(ms, c.duration * 1000),
    age: 0,
    measuredAt: Date.now(),
    completedAt: null,
    anchor: performance.now(),
    armed: false,
  };
}
