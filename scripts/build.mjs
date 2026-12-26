import { build } from "esbuild";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { copyFileSync, mkdirSync } from "node:fs";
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
await build({entryPoints:["creator/sdk.ts","creator/source.ts"],bundle:true,format:"iife",platform:"browser",target:"chrome112",outdir:"dist/desktop"});
copyFileSync("providers/session.ps1", "dist/desktop/session.ps1");
if (process.platform === "win32") {
  mkdirSync("dist/native", { recursive: true });
  const compiler = join(
    process.env.SystemRoot,
    "Microsoft.NET",
    "Framework64",
    "v4.0.30319",
    "csc.exe",
  );
  execFileSync(
    compiler,
    [
      "/nologo",
      "/optimize+",
      "/platform:x64",
      "/out:dist\\native\\OverlayMeter.exe",
      "providers\\AudioMeter.cs",
    ],
    { stdio: "inherit", windowsHide: true },
  );
}
