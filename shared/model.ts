import {
  frameSchema,
  countdownDefinition,
  countdownSchema,
  obsEndpoint,
  localOBS,
  type ClockReply,
  type ClockCommand,
  type obsRequest,
  type ObsStatus,
  type Cue,
} from "./countdown";
import {
  activitySchema,
  twitchClientIdSchema,
  activityDefinition,
  scenarios,
  type TwitchStatus,
  type ActivityMessage,
} from "./activity";
import { serviceKeys, boundService } from "./services";
import {
  chatDefinition,
  chatSchema,
  chatScenarios,
  type ChatFrame,
} from "./chat";
import { z } from "zod";
import {
  definition,
  configSchema,
  defaults,
  kinds,
  configForWidget,
  type Kind,
} from "../widgets/schema";
export { configSchema, defaults };
export type { Config } from "../widgets/schema";
const kind = z.enum(kinds);
const id = z.uuid(),
  name = z.string().trim().min(1).max(54),
  port = z.int().min(1024).max(65535);
const common = { id, name, enabled: z.boolean() };
export const itemSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...common,
    kind: z.literal("countdown"),
    version: z.literal(1),
    config: countdownSchema,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("chat"),
    version: z.literal(chatDefinition.version),
    config: chatSchema,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("music"),
    version: z.literal(definition.version),
    config: configSchema,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("activity"),
    version: z.literal(activityDefinition.version),
    config: activitySchema,
  }),
]);
export type Item = z.infer<typeof itemSchema>;
export type CountdownItem = Extract<Item, { kind: "countdown" }>;
export type ChatItem = Extract<Item, { kind: "chat" }>;
export type MusicItem = Extract<Item, { kind: "music" }>;
export type ActivityItem = Extract<Item, { kind: "activity" }>;
export function makeItem(name: string, kind: "countdown"): CountdownItem;
export function makeItem(name: string, kind: "chat"): ChatItem;
export function makeItem(name: string, kind: "activity"): ActivityItem;
export function makeItem(name: string, kind?: "music"): MusicItem;
export function makeItem(name: string, kind: Kind): Item;
export function makeItem(name: string, kind: Kind = "music"): Item {
  const base = { id: crypto.randomUUID(), name, enabled: true };
  if (kind === "countdown")
    return {
      ...base,
      kind,
      version: 1,
      config: structuredClone(countdownDefinition.defaults),
    };
  if (kind === "chat")
    return {
      ...base,
      kind,
      version: chatDefinition.version,
      config: structuredClone(chatDefinition.defaults),
    };
  if (kind === "activity")
    return {
      ...base,
      kind,
      version: activityDefinition.version,
      config: structuredClone(activityDefinition.defaults),
    };
  return {
    ...base,
    kind,
    version: definition.version,
    config: { ...defaults },
  };
}
const language = z.enum(["en", "ru"]),
  theme = z.enum(["dark", "light"]);
const service = z.enum(serviceKeys);
// Fill absent v1 chat options only when loading profiles. IPC still requires a complete config.
const storedItem = z.preprocess((value) => {
  if (
    value &&
    typeof value === "object" &&
    "kind" in value &&
    value.kind === "countdown" &&
    "version" in value &&
    value.version === 1 &&
    "config" in value &&
    value.config &&
    typeof value.config === "object"
  ) {
    const defaults = countdownDefinition.defaults;
    const result = countdownSchema.safeParse({ ...defaults, ...value.config });
    return { ...value, config: result.success ? result.data : defaults };
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("kind" in value) ||
    value.kind !== "chat"
  )
    return value;
  if (
    !("version" in value) ||
    value.version !== chatDefinition.version ||
    !("config" in value) ||
    !value.config ||
    typeof value.config !== "object" ||
    Array.isArray(value.config)
  )
    return value;
  return { ...value, config: { ...chatDefinition.defaults, ...value.config } };
}, itemSchema);
const appId = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[^@\0][^\0]*$/);
export const dataSchema = z
  .object({
    version: z.literal(1),
    obsEndpoint: obsEndpoint.default(localOBS),
    items: z.array(storedItem).max(100),
    port,
    tray: z.boolean(),
    startup: z.boolean(),
    language: language.default("en"),
    theme: theme.default("dark"),
    player: z.string().max(512).default(""),
    bindings: z.partialRecord(service, appId).default({}),
    twitchClientId: z
      .string()
      .regex(/^[a-zA-Z0-9]{0,64}$/)
      .default(""),
    clientId: z.string().regex(/^([a-zA-Z0-9]{32})?$/),
  })
  .strict()
  .refine((d) => {
    const key = boundService(d.player);
    return !key || !!d.bindings[key];
  });
export type Data = z.infer<typeof dataSchema>;
export const initial = (): Data => ({
  version: 1,
  obsEndpoint: localOBS,
  items: [makeItem("Now Playing")],
  port: 17321,
  tray: true,
  startup: false,
  twitchClientId: "",
  clientId: "",
  player: "",
  bindings: {},
  language: "en",
  theme: "dark",
});
export const playbackSchema = z
  .object({
    providerId: z.string(),
    trackId: z.string(),
    title: z.string(),
    artist: z.string(),
    album: z.string(),
    artworkUrl: z.string(),
    durationMs: z.number().nonnegative(),
    positionMs: z.number().nonnegative(),
    isPlaying: z.boolean(),
    lastUpdated: z.number(),
    connection: z.enum(["connected", "disconnected", "loading", "error"]),
  })
  .strict();
export type Playback = z.infer<typeof playbackSchema>;
export const empty = (providerId: string): Playback => ({
  providerId,
  trackId: "",
  title: "",
  artist: "",
  album: "",
  artworkUrl: "",
  durationMs: 0,
  positionMs: 0,
  isPlaying: false,
  lastUpdated: Date.now(),
  connection: "connected",
});
export function forBroadcast(
  track: Playback,
  showSpotifyTrack = false,
): Playback {
  if (track.providerId !== "windows-private") return track;
  if (!showSpotifyTrack) return empty("windows");
  return {
    providerId: "windows",
    trackId: track.trackId,
    title: track.title,
    artist: track.artist,
    album: "",
    artworkUrl: "",
    durationMs: track.durationMs,
    positionMs: track.positionMs,
    isPlaying: track.isPlaying,
    lastUpdated: track.lastUpdated,
    connection: track.connection,
  };
}
export const position = (p: Playback, now = Date.now()) =>
  Math.max(
    0,
    Math.min(
      p.durationMs,
      p.positionMs + (p.isPlaying ? Math.max(0, now - p.lastUpdated) : 0),
    ),
  );
export interface MusicProvider {
  readonly id: string;
  current: Playback;
  start(onChange: () => void): void;
  stop(): void;
}
export function musicMetadata(p: Playback, config: CountdownItem["config"]) {
  if (!config.music) return null;
  const v = forBroadcast(p, config.showSpotifyTrack);
  if (
    !["windows", "demo"].includes(v.providerId) ||
    !v.isPlaying ||
    v.connection !== "connected" ||
    !v.trackId
  )
    return null;
  return { ...v, artworkUrl: config.cover ? v.artworkUrl : "" };
}
export const countdownSnapshot = z.strictObject({
  kind: z.literal("countdown"),
  type: z.literal("snapshot"),
  enabled: z.boolean(),
  config: countdownSchema,
  frame: frameSchema,
  echo: z.number().nonnegative().optional(),
  track: playbackSchema.nullable().optional(),
  ru: z.boolean(),
});
export const snapshotSchema = z.strictObject({
  kind: z.literal("music"),
  type: z.literal("snapshot"),
  config: configSchema,
  enabled: z.boolean(),
  track: playbackSchema,
});
export const activitySnapshot = z.strictObject({
  kind: z.literal("activity"),
  type: z.literal("snapshot"),
  config: activitySchema,
  enabled: z.boolean(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export const action = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("clockOpen"), id }),
  z.strictObject({
    type: z.literal("chatTest"),
    id,
    scenario: z.enum(chatScenarios).exclude(["Load test"]),
    text: z.string().max(500),
  }),
  z.strictObject({
    type: z.literal("chatPin"),
    id,
    messageId: z.string().min(1).max(128).nullable(),
  }),
  z.strictObject({
    type: z.literal("chatControl"),
    id,
    op: z.enum(["open", "clear", "sync", "unsubscribe", "deleteTest"]),
  }),
  z.object({
    type: z.literal("window"),
    op: z.enum(["minimize", "maximize", "close"]),
  }),
  z.object({ type: z.literal("create"), kind, name }),
  z.object({ type: z.literal("rename"), name, id }),
  z.object({ type: z.literal("config"), id, config: configForWidget }),
  ...(["toggle", "duplicate", "delete", "copy"] as const).map((type) =>
    z.object({ type: z.literal(type), id }),
  ),
  z.object({
    type: z.literal("settings"),
    port,
    tray: z.boolean(),
    startup: z.boolean(),
  }),
  z.object({
    type: z.literal("connect"),
    clientId: z.string().regex(/^[a-zA-Z0-9]{32}$/),
  }),
  z.object({
    type: z.literal("spotify"),
    op: z.enum(["disconnect", "open", "retry"]),
  }),
  z.object({ type: z.literal("language"), language }),
  z.object({
    type: z.literal("theme"),
    theme: z.enum(["light", "dark", "system"]),
  }),
  z.object({ type: z.literal("scan") }),
  z.object({ type: z.literal("openService"), service }),
  z.object({
    type: z.literal("bind"),
    service,
    source: appId.or(z.literal("")),
  }),
  z.object({ type: z.literal("player"), source: z.string().max(512) }),
  z.object({
    type: z.literal("twitchConnect"),
    clientId: twitchClientIdSchema,
  }),
  z.object({ type: z.literal("twitchDisconnect") }),
  z.object({
    type: z.literal("twitchBrowser"),
    page: z.enum(["console", "activation"]),
  }),
  z.object({
    type: z.literal("activityTest"),
    id,
    scenario: z.enum(scenarios).exclude(["error", "load"]),
  }),
  z.object({
    type: z.literal("activityControl"),
    id,
    op: z.enum(["skip", "clear", "open"]),
  }),
  z.object({ type: z.literal("read") }),
]);
export type Action = z.infer<typeof action>;
export type Status = { online: boolean; clients: number; error: string };
export type MeterMode = "off" | "player" | "system" | "unavailable";
export const levelsSchema = z.array(z.int().min(0).max(100)).length(7);
export type Studio = Data & {
  systemTheme: boolean;
  firstVisit: boolean;
  obsStatus: Pick<ObsStatus, "connected" | "error" | "version" | "current">;
  twitch: TwitchStatus;
  sources: Record<string, number>;
  meter: MeterMode;
  status: Status;
  demo: Playback;
  live: Playback;
  players: string[];
  activeApp: string;
  spotify: Playback;
  message: string;
  maximized: boolean;
  warning: string;
};
export type Bridge = {
  clock: (id: string, cmd?: ClockCommand) => Promise<ClockReply>;
  obs: (id: string, request: z.infer<typeof obsRequest>) => Promise<ObsStatus>;
  cue: (fn: (cue: Cue) => void) => () => void;
  chat: (fn: (id: string, frame: ChatFrame) => void) => () => void;
  activity: (fn: (id: string, message: ActivityMessage) => void) => () => void;
  importSound: () => Promise<string | undefined>;
  sound: (file: string) => Promise<Uint8Array>;
  rhythm: (fn: (levels: number[], personal: boolean) => void) => () => void;
  send: (action: Action) => Promise<Studio>;
  watch: (fn: (s: Studio) => void) => () => void;
};
declare global {
  interface Window {
    studio: Bridge;
  }
}
export const urlFor = (port: number, id: string, kind: Kind = definition.id) =>
  "http://127.0.0.1:" + port + "/overlay/" + kind + "/" + id;
