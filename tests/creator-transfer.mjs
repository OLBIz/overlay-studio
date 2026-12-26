import { _electron, chromium } from "playwright-core";
import { mkdtempSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const launch = async (port) => {
  const dir = mkdtempSync(join(tmpdir(), "creator-transfer-"));
  const app = await _electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
  });
  const page = await app.firstWindow();
  await page.evaluate(
    (port) =>
      globalThis.studio.send({
        type: "settings",
        port,
        tray: false,
        startup: false,
      }),
    port,
  );
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (options) => ({
      filePath: dir + "/" + options.defaultPath,
    });
  }, dir);
  const pick = async (file) =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file] });
    }, file);
  const run = (cmd) => page.evaluate((cmd) => globalThis.creator.run(cmd), cmd);
  return { app, dir, pick, run, page };
};
const browser = await chromium.launch({ channel: "msedge", headless: true });
const source = await browser.newPage();
source.setDefaultTimeout(7500);
const first = await launch(27350);
let second;
try {
  await first.pick(resolve("examples/pet"));
  const { files } = await first.run({ op: "import", kind: "folder" });
  const id = randomUUID();
  const d = await first.run({ op: "draft", id, files });
  assert.equal(d.review.manifest.id, "creator.pet");
  await first.run({ op: "export", id, source: false });
  const file = join(first.dir, "Stream Pet.owidget");
  assert.equal(readFileSync(file).subarray(0, 2).toString(), "PK");
  await first.app.close();
  second = await launch(27351);
  const { run, pick, page } = second;
  await pick(file);
  const transfer = await run({ op: "import", kind: "package" });
  assert.deepEqual(transfer.files, files);
  await run({ op: "draft", id, files: transfer.files });
  const installed = await run({ op: "install", id, grants: [] });
  assert.deepEqual(installed.catalog.packages[0].grants, []);
  const { id: pet } = await run({ op: "create", packageId: "creator.pet" });
  const url = "http://127.0.0.1:27351/overlay/community/";
  await source.goto(url + pet);
  const guest = () => source.frames()[1];
  await source.frameLocator("iframe").locator("img").waitFor();
  await guest().waitForFunction(() => globalThis.Overlay.runtime.connected);
  assert.equal(
    await guest().evaluate(() =>
      globalThis.Overlay.chat.getCurrent().then(
        () => true,
        () => false,
      ),
    ),
    false,
  );
  await pick(resolve("public/solar.webp"));
  await run({ op: "asset", scope: pet, field: "sprite" });
  await guest().waitForFunction(() => {
    const img = document.querySelector("img");
    return img.src.endsWith(".webp") && img.naturalWidth > 0;
  });
  await run({ op: "item", id: pet, action: "export", withAssets: true });
  await run({ op: "item", id: pet, action: "reset" });
  await guest().waitForFunction(() =>
    document.querySelector("img").src.endsWith("pet.svg"),
  );
  await pick(join(second.dir, "creator.pet.oconfig"));
  await run({ op: "item", id: pet, action: "import" });
  await guest().waitForFunction(() =>
    document.querySelector("img").src.endsWith(".webp"),
  );
  await run({
    op: "manage",
    packageId: "creator.pet",
    grants: ["chat.read", "events.read"],
  });
  await source.waitForTimeout(500);
  await guest().waitForFunction(() =>
    globalThis.Overlay?.runtime.permissions.includes("chat.read"),
  );
  await run({ op: "manage", packageId: "creator.pet", grants: [] });
  await source.waitForTimeout(500);
  await guest().waitForFunction(
    () =>
      globalThis.Overlay?.runtime.connected &&
      !globalThis.Overlay.runtime.permissions.length,
  );
  const manifest = {
    manifestVersion: 1,
    id: "test.control",
    name: "Control",
    version: "1.0.0",
    permissions: ["storage"],
    entry: "x.html",
    editor: { mode: "custom", entry: "tools/y.html" },
  };
  const encode = (value) => Buffer.from(value).toString("base64");
  const draft = randomUUID();
  const custom = {
    "manifest.json": encode(JSON.stringify(manifest)),
    "x.html": encode(
      '<p>ok</p><script>Overlay.settings.onChange(s=>document.querySelector("p").textContent=s.label||"ok")</script>',
    ),
    "tools/y.html": encode(
      '<button onclick="Overlay.settings.set({label:123})">Set</button>',
    ),
  };
  await run({ op: "draft", id: draft, files: custom });
  await run({ op: "install", id: draft, grants: ["storage"] });
  const { id: instance } = await run({ op: "create", packageId: manifest.id });
  await source.goto(url + instance);
  await source.frameLocator("iframe").locator("p").waitFor();
  await guest().waitForFunction(() => globalThis.Overlay.runtime.connected);
  const { frame } = await run({
    op: "launch",
    scope: instance,
    editor: true,
    live: true,
  });
  await page.evaluate((url) => {
    const el = document.createElement("iframe");
    el.sandbox = "allow-scripts";
    el.src = url;
    document.body.append(el);
  }, frame.src);
  const editor = page.frameLocator("iframe");
  await editor.getByRole("button").waitFor();
  await page
    .frames()[1]
    .waitForFunction(() => globalThis.Overlay.runtime.connected);
  await editor.getByRole("button").click();
  await source.frameLocator("iframe").getByText("123").waitFor();
  assert.equal(
    await guest().evaluate(async () => {
      await globalThis.Overlay.storage.set("visits", 3);
      return globalThis.Overlay.storage.get("visits");
    }),
    3,
  );
  const duplicate = await run({
    op: "item",
    id: instance,
    action: "duplicate",
  });
  await source.goto(url + duplicate.id);
  await source.frameLocator("iframe").locator("p").waitFor();
  await guest().waitForFunction(() => globalThis.Overlay.runtime.connected);
  assert.equal(
    await guest().evaluate(() => globalThis.Overlay.storage.get("visits")),
    null,
  );
  assert.equal(
    await guest().evaluate(() =>
      globalThis.Overlay.storage.set("large", "a".repeat(68000)).then(
        () => true,
        () => false,
      ),
    ),
    false,
  );
  assert.equal(
    await guest().evaluate(() => typeof globalThis.require),
    "undefined",
  );
  console.log(
    "PASS Transfer, asset import/export, permission changes, custom editor, isolated storage",
  );
} finally {
  await browser.close();
  if (second) await second.app.close();
  else await first.app.close().catch(() => {});
}
