import { z } from "zod";

export const permission = z.enum([
  "music.read",
  "chat.read",
  "events.read",
  "timer.read",
  "stream.read",
  "obs.read",
  "storage",
]);
export type Permission = z.infer<typeof permission>;
const label = z.string().trim().min(1).max(120);
export const key = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9._-]{0,79}$/)
  .refine((k) => !["constructor", "prototype", "__proto__"].includes(k));
const path = z.string().min(1).max(200);
const html = path.regex(/\.html?$/i);
export const dimensions = z.strictObject({
  width: z.int().min(16).max(7680),
  height: z.int().min(16).max(4320),
});
export const manifestSchema = z.strictObject({
  manifestVersion: z.literal(1),
  id: key,
  name: label,
  version: z
    .string()
    .regex(/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/),
  sdkVersion: z.literal("1.0").optional(),
  author: label.optional(),
  description: z.string().max(800).optional(),
  entry: html,
  preview: path.regex(/\.(png|jpe?g|webp|gif|avif)$/i).optional(),
  dimensions: dimensions.optional(),
  editor: z
    .discriminatedUnion("mode", [
      z.strictObject({ mode: z.literal("native"), schema: path }),
      z.strictObject({
        mode: z.literal("custom"),
        entry: html,
        schema: path.optional(),
      }),
      z.strictObject({ mode: z.literal("hybrid"), entry: html, schema: path }),
    ])
    .optional(),
  permissions: z.array(permission).max(7),
});
export type Manifest = z.infer<typeof manifestSchema>;
export const value = z.union([
  z.string().max(8192),
  z.boolean(),
  z.number(),
  z.array(z.string().max(256)).max(64),
]);
export const values = z.record(key, value);
export type Values = z.infer<typeof values>;
const condition = z.strictObject({ field: key, equals: value });
const field = z.strictObject({
  id: key,
  label,
  type: z.enum([
    "slider",
    "toggle",
    "color",
    "gradient",
    "select",
    "multiselect",
    "text",
    "number",
    "textarea",
    "font",
    "image",
    "audio",
    "video",
    "preset",
    "button",
    "separator",
    "keybind",
    "custom",
  ]),
  default: value.optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
  unit: z.string().max(12).optional(),
  options: z.array(label).min(1).max(64).optional(),
  maxLength: z.int().min(1).max(8192).optional(),
  description: z.string().max(500).optional(),
  hint: z.string().max(500).optional(),
  visibleWhen: condition.optional(),
  enabledWhen: condition.optional(),
  presets: z.record(label, values).optional(),
  entry: html.optional(),
  height: z.int().min(60).max(1400).optional(),
});
export const settingsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  groups: z
    .array(
      z.strictObject({
        id: key,
        label,
        visibleWhen: condition.optional(),
        fields: z.array(field).max(100),
      }),
    )
    .max(40),
});
export type Schema = z.infer<typeof settingsSchema>;
export type Field = z.infer<typeof field>;
export const layout = dimensions.extend({
  scale: z.number().min(0.1).max(4),
  opacity: z.number().min(0).max(1),
});
export type Layout = z.infer<typeof layout>;
export const instanceSchema = z.strictObject({
  id: z.uuid(),
  packageId: key,
  name: label,
  enabled: z.boolean(),
  layout,
  settings: values,
  presets: z.record(key, values),
  assets: z.record(key, z.string().regex(/^[0-9a-f]{64}\.[a-z0-9]+$/)),
  timer: z.uuid().optional(),
});
export type Instance = z.infer<typeof instanceSchema>;
export type Info = {
  manifest: Manifest;
  schema: Schema;
  grants: Permission[];
  preview?: string;
  revision: string;
};
export type Catalog = {
  packages: Info[];
  instances: Instance[];
  drafts: { id: string; name: string }[];
  warning: string;
};
export type Project = Record<string, string>; // Base64 bytes, independent of OS paths.
export type Review = {
  manifest: Manifest;
  schema: Schema;
  preview?: string;
  warnings?: string[];
};
export type Frame = { src: string; layout: Layout; id: string };
export type Log = { level: string; text: string; file?: string; line?: number };
export type Notice = {
  stopped?: string;
  scope?: string;
  log?: Log;
  pick?: string;
  item?: Instance;
};
export const scenarios = [
  "Track",
  "Pause",
  "Disconnect",
  "Chat",
  "Delete",
  "Clear",
  "Follower",
  "Subscriber",
  "Resub",
  "Gift",
  "Raid",
  "Bits",
  "Donation",
  "Timer",
  "Stream",
  "Scene",
] as const;
export type Scenario = (typeof scenarios)[number];
export const emptySchema: Schema = { schemaVersion: 1, groups: [] };
export const defaultLayout = (m: Manifest) => ({
  ...(m.dimensions ?? { width: 640, height: 360 }),
  scale: 1,
  opacity: 1,
});
export const codecs: Record<string, string> = {
  html: "text/html",
  htm: "text/html",
  js: "text/javascript",
  mjs: "text/javascript",
  css: "text/css",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  txt: "text/plain",
  md: "text/plain",
  obj: "text/plain",
  bin: "application/octet-stream",
};
export function mime(name: string) {
  const ext = name.split(".").pop()!.toLowerCase();
  return Object.hasOwn(codecs, ext) ? codecs[ext] : "application/octet-stream";
}
export const textFile = (name: string) =>
  /\.(html?|[cm]?js|tsx?|jsx|css|json|txt|svg|md|glsl|vert|frag|xml|gltf)$/i.test(
    name,
  );
