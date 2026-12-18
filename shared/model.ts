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
export const dataSchema = z
  .object({
    version: z.literal(1),
    items: z.array(itemSchema).max(100),
    port,
    tray: z.boolean(),
    startup: z.boolean(),
    clientId: z.string().regex(/^([a-zA-Z0-9]{32})?$/),
  })
  .strict();
export type Data = z.infer<typeof dataSchema>;
export const initial = (): Data => ({
  version: 1,
  items: [makeItem("Now Playing")],
  port: 17321,
  tray: true,
  startup: false,
  clientId: "",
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
  z.object({ type: z.literal("read") }),
]);
export type Action = z.infer<typeof action>;
export type Status = { online: boolean; clients: number; error: string };
export type Studio = Data & {
  status: Status;
  demo: Playback;
  spotify: Playback;
  message: string;
  maximized: boolean;
  warning: string;
};
export type Bridge = {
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
