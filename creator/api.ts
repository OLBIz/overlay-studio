import { z } from "zod";
import {
  values,
  layout,
  key,
  permission,
  scenarios,
  type Catalog,
  type Review,
  type Project,
  type Frame,
  type Instance,
  type Notice,
} from "./contracts";
const id = z.uuid(),
  scope = z.string().regex(/^(draft:)?[0-9a-f-]{36}$/);
const files = z.record(z.string().max(200), z.string().max(48 * 1024 * 1024));
export const commands = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ op: z.literal("relative"), id, path: z.string().max(200) }),
  z.strictObject({
    op: z.literal("open"),
    id: id.optional(),
    packageId: key.optional(),
    example: z.int().min(0).max(5).optional(),
  }),
  z.strictObject({
    op: z.literal("import"),
    kind: z.enum(["folder", "package", "files", "assets", "drop"]),
    paths: z.array(z.string().max(2000)).max(512).optional(),
  }),
  z.strictObject({ op: z.literal("draft"), id, files }),
  z.strictObject({ op: z.literal("forget"), id }),
  z.strictObject({
    op: z.literal("install"),
    id,
    grants: z.array(permission),
    expected: id.optional(),
  }),
  z.strictObject({ op: z.literal("export"), id, source: z.boolean() }),
  z.strictObject({
    op: z.literal("docs"),
    snippet: z.string().min(1).max(128000).optional(),
    file: z.enum([
      "OVERLAY_DEVELOPER_GUIDE.md",
      "overlay.d.ts",
      "manifest.schema.json",
      "settings.schema.json",
    ]),
  }),
  z.strictObject({
    op: z.literal("manage"),
    packageId: key,
    grants: z.array(permission).optional(),
  }),
  z.strictObject({ op: z.literal("create"), packageId: key }),
  z.strictObject({
    op: z.literal("item"),
    id,
    action: z.enum([
      "toggle",
      "duplicate",
      "copy",
      "delete",
      "reset",
      "export",
      "import",
      "open",
    ]),
    withAssets: z.boolean().optional(),
  }),
  z.strictObject({
    op: z.literal("patch"),
    scope,
    patch: values.optional(),
    layout: layout.optional(),
    name: z.string().trim().min(1).max(120).optional(),
    timer: id.nullable().optional(),
    reset: z.boolean().optional(),
  }),
  z.strictObject({
    op: z.literal("preset"),
    id,
    name: key,
    action: z.enum(["save", "load", "delete"]),
  }),
  z.strictObject({
    op: z.literal("asset"),
    scope,
    field: key,
    clear: z.boolean().optional(),
  }),
  z.strictObject({ op: z.literal("action"), scope, field: key }),
  z.strictObject({
    op: z.literal("launch"),
    scope,
    editor: z.boolean(),
    entry: z.string().max(200).optional(),
    live: z.boolean(),
    grants: z.array(permission).optional(),
  }),
  z.strictObject({ op: z.literal("release"), id }),
  z.strictObject({
    op: z.literal("simulate"),
    scope,
    scenario: z.enum(scenarios),
    text: z.string().max(500),
  }),
]);
export type Command = z.infer<typeof commands>;
export type Reply = {
  catalog?: Catalog;
  files?: Project;
  id?: string;
  review?: Review;
  issue?: string;
  frame?: Frame;
  item?: Instance;
  success?: boolean;
};
export type CreatorAPI = {
  run: (cmd: Command) => Promise<Reply>;
  watch: (fn: (notice: Notice) => void) => () => void;
  drop: (files: File[]) => Promise<Reply>;
};
declare global {
  interface Window {
    creator: CreatorAPI;
  }
}
export const sourceURL = (port: number, id: string) =>
  "http://127.0.0.1:" + port + "/overlay/community/" + id;
export const examples = [
  "Blank",
  "Custom Clock",
  "Retro Cassette",
  "Stream Pet",
  "Animation Playground",
  "Custom Countdown",
];
