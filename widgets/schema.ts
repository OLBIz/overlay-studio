import { countdownDefinition } from "../shared/countdown";
import { activityDefinition } from "../shared/activity";
import { chatDefinition } from "../shared/chat";
import { z } from "zod";
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
export const configSchema = z
  .object({
    preset: z.enum(["Glass", "Solid", "Adaptive"]),
    fitSource: z.boolean().default(true),
    width: z.int().min(280).max(620),
    scale: z.number().min(0.5).max(2),
    background: hex,
    accent: hex,
    opacity: z.number().min(0).max(1),
    radius: z.int().min(0).max(48),
    font: z.enum(["Inter", "Segoe UI", "Georgia", "Consolas"]),
    artwork: z.enum(["Left", "Right", "Hidden"]),
    label: z.boolean(),
    artist: z.boolean(),
    showSpotifyTrack: z.boolean().default(false),
    time: z.boolean(),
    progress: z.boolean(),
    equalizer: z.boolean(),
    sensitivity: z.number().min(0.5).max(2).default(1),
    speed: z.number().min(0.5).max(2),
    pause: z.enum(["Collapse", "Keep visible", "Hide"]),
    hideAfter: z.int().min(0).max(120),
    automatic: z.boolean(),
  })
  .strict();
export type Config = z.infer<typeof configSchema>;
export const defaults: Config = {
  preset: "Glass",
  width: 370,
  fitSource: true,
  scale: 1,
  background: "#100f19",
  accent: "#c4b5fd",
  opacity: 0.86,
  radius: 23,
  font: "Inter",
  artwork: "Left",
  label: true,
  artist: true,
  showSpotifyTrack: false,
  time: true,
  progress: true,
  equalizer: true,
  sensitivity: 1,
  speed: 1,
  pause: "Collapse",
  hideAfter: 30,
  automatic: false,
};
export const definition = {
  id: "music",
  name: "Now Playing",
  description: "Display the current track, album art and playback progress.",
  category: "Music",
  version: 1,
  schema: configSchema,
  defaults,
} as const;
export const catalog = {
  music: definition,
  activity: activityDefinition,
  chat: chatDefinition,
  countdown: countdownDefinition,
} as const;
export type Kind = keyof typeof catalog;
export const kinds = Object.keys(catalog) as [Kind, ...Kind[]];
export const configForWidget = z.union(
  Object.values(catalog).map((w) => w.schema),
);
