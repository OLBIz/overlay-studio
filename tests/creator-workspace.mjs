import { _electron } from "playwright-core";
import { build } from "esbuild";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "creator-workspace-"));
const folder = join(dir, "compiled");
mkdirSync(join(folder, "web"), { recursive: true });
await build({
  stdin: {
    contents:
      'import React from "react";import {createRoot} from "react-dom/client";const title:string="Compiled app";createRoot(document.querySelector("main")).render(<h1>{title}</h1>)',
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  format: "esm",
  outfile: join(folder, "web", "bundle.js"),
});
const html = '<main></main><script type="module" src="bundle.js"></script>';
writeFileSync(join(folder, "web", "app.html"), html);
writeFileSync(
  join(folder, "manifest.json"),
  JSON.stringify({
    manifestVersion: 1,
    id: "demo.compiled",
    name: "React",
    version: "1.0.0",
    permissions: [],
    entry: "web/app.html",
  }),
);
const app = await _electron.launch({
  executablePath: process.argv[2] || undefined,
  args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(7500);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Settings");
  await page.getByLabel("HTTP port").fill("27353");
  await page.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await page.getByText("Server online").waitFor({ state: "attached" });
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
  }, folder);
  await click("Creator Studio");
  await click("Folder");
  await click("Cancel");
  const preview = page.frameLocator('iframe[title="Widget preview"]');
  await preview.getByText("Compiled app").waitFor();
  const content = page.locator(".cm-content");
  const replace = async (text) => {
    await content.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText(text);
    await page.keyboard.press("Control+s");
  };
  await replace('<h1>Trace</h1><script>throw Error("Creator trace")</script>');
  await page
    .locator(".cr-log")
    .getByText(/Creator trace/)
    .waitFor();
  await replace("<h1>Recovered</h1>");
  await preview.getByText("Recovered").waitFor();
  await page.getByTitle("Format", { exact: true }).click();
  await page.getByTitle("New file", { exact: true }).click();
  await page.getByLabel("Path", { exact: true }).fill("tools/demo.js");
  await page.locator("dialog").getByText("Save", { exact: true }).click();
  await replace("console.log('hello')");
  await page.getByTitle("tools/demo.js", { exact: true }).first().waitFor();
  await page.getByTitle("Rename or move").click();
  await page.getByLabel("Path", { exact: true }).fill("extra/sample.js");
  await page.locator("dialog").getByText("Save", { exact: true }).click();
  await page.getByTitle("extra/sample.js").first().waitFor();
  await click("All projects");
  await page.getByText("React", { exact: true }).click();
  await preview.getByText("Recovered").waitFor();
  await page.getByTitle("extra/sample.js").first().waitFor();
  await click("All projects");
  await page.getByText("Retro Cassette", { exact: true }).first().click();
  await click("Controls");
  const slider = page.getByLabel("Rotation", { exact: true });
  await slider.waitFor();
  await page.getByRole("switch", { name: "Spin reels" }).click();
  await slider.waitFor({ state: "detached" });
  await click("Preview");
  await click("Use live data");
  await page.getByRole("switch", { name: "music.read" }).click();
  await page
    .locator("dialog")
    .getByRole("button", { name: "Live preview" })
    .click();
  await preview.getByText("Afterglow").waitFor();
  await click("All projects");
  await page.evaluate(() => {
    const input = document.createElement("input");
    input.type = "file";
    document.body.append(input);
  });
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles(join(process.cwd(), "examples/packages/clock.owidget"));
  const drop = await page.evaluate(async () =>
    globalThis.creator.drop([
      ...document.querySelector('input[type="file"]').files,
    ]),
  );
  assert.ok(drop.files["manifest.json"]);
  console.log(
    "PASS compiled React application, diagnostics, recovery, edits, folders, conditional controls, live provider, drop bridge",
  );
} finally {
  await app.close();
}
