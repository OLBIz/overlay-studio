import { build } from "esbuild";
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { z } from "zod";
import { createRequire } from "node:module";
const bundle = await build({
  stdin: {
    contents:
      'export * from "./creator/contracts";export * from "./creator/packages";export * from "./creator/archive";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: "cjs",
  packages: "external",
  platform: "node",
  outfile: "dist/creator-tools.cjs",
});
if (bundle.errors.length) throw Error("Creator tools unavailable");
const { manifestSchema, settingsSchema, pack, validate, collect } =
  createRequire(import.meta.url)("../dist/creator-tools.cjs");
mkdirSync("dist/desktop", { recursive: true });
mkdirSync("examples/packages", { recursive: true });
for (const [file, schema] of [
  ["manifest", manifestSchema],
  ["settings", settingsSchema],
]) {
  const path = "docs/" + file + ".schema.json";
  const content = JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n";
  if (process.argv.includes("--generate")) writeFileSync(path, content);
  else if (readFileSync(path, "utf8").replaceAll("\r", "") !== content)
    throw Error("Outdated schema: " + path);
  copyFileSync(path, "dist/desktop/" + file + ".schema.json");
}
for (const [i, name] of [
  "blank",
  "clock",
  "retro",
  "pet",
  "motion",
  "timer",
].entries()) {
  const files = await collect(["examples/" + name]);
  validate(files);
  const bytes = await pack(files);
  writeFileSync("dist/desktop/example-" + i + ".owidget", bytes);
  if (i && process.argv.includes("--generate"))
    writeFileSync("examples/packages/" + name + ".owidget", bytes);
}
for (const name of ["OVERLAY_DEVELOPER_GUIDE.md", "overlay.d.ts"])
  copyFileSync("docs/" + name, "dist/desktop/" + name);
