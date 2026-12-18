import { build } from "esbuild";
import { createRequire } from "node:module";
import { copyFileSync } from "node:fs";
createRequire(import.meta.url)("electron");
copyFileSync(
  "node_modules/@fontsource-variable/inter/LICENSE",
  "dist/ui/Inter-LICENSE.txt",
);
await build({
  entryPoints: ["desktop/main.ts", "desktop/preload.ts"],
  platform: "node",
  format: "cjs",
  target: "node22",
  bundle: true,
  packages: "external",
  outdir: "dist/desktop",
  outExtension: { ".js": ".cjs" },
});
