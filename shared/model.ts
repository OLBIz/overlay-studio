import { serviceKeys, boundService } from "./services";
import { z } from "zod";
import {
  definition,
  configSchema,
  defaults,
  catalog,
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
export const itemSchema = z
  .object({
    id,
    name,
    kind,
    version: z.int(),
    enabled: z.boolean(),
    config: configForWidget,
  })
  .strict()
  .refine(
    (i) =>
      catalog[i.kind].version === i.version &&
      catalog[i.kind].schema.safeParse(i.config).success,
  );
export type Item = z.infer<typeof itemSchema>;
export function makeItem(name: string, kind: Kind = definition.id): Item {
  const w = catalog[kind];
  return {
    id: crypto.randomUUID(),
    name,
    kind,
    version: w.version,
    enabled: true,
    config: { ...w.defaults },
  };
}
const language = z.enum(["en", "ru"]),
  theme = z.enum(["dark", "light"]);
const service = z.enum(serviceKeys);
const appId = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[^@\0][^\0]*$/);
export const dataSchema = z
  .object({
    version: z.literal(1),
    items: z.array(itemSchema).max(100),
    port,
    tray: z.boolean(),
    startup: z.boolean(),
    language: language.default("en"),
    theme: theme.default("dark"),
    player: z.string().max(512).default(""),
    bindings: z.partialRecord(service, appId).default({}),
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
  items: [makeItem("Now Playing")],
  port: 17321,
  tray: true,
  startup: false,
  clientId: "",
  player: "",
  bindings: {},
  language: "en",
  theme: "dark",
});
const playbackSchema = z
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
export const snapshotSchema = z
  .object({
    kind,
    type: z.literal("snapshot"),
    config: configForWidget,
    enabled: z.boolean(),
    track: playbackSchema,
  })
  .strict()
  .refine(
    (frame) => catalog[frame.kind].schema.safeParse(frame.config).success,
  );
export type Snapshot = z.infer<typeof snapshotSchema>;
export const action = z.discriminatedUnion("type", [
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
  z.object({ type: z.literal("theme"), theme }),
  z.object({ type: z.literal("scan") }),
  z.object({ type: z.literal("openService"), service }),
  z.object({
    type: z.literal("bind"),
    service,
    source: appId.or(z.literal("")),
  }),
  z.object({ type: z.literal("player"), source: z.string().max(512) }),
  z.object({ type: z.literal("read") }),
]);
export type Action = z.infer<typeof action>;
export type Status = { online: boolean; clients: number; error: string };
export type MeterMode = "off" | "player" | "system" | "unavailable";
export const levelsSchema = z.array(z.int().min(0).max(100)).length(7);
export type Studio = Data & {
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
