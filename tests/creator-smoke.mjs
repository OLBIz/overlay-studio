import { _electron, chromium } from "playwright-core";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const profile = mkdtempSync(join(tmpdir(), "creator-smoke-"));
console.log(profile);
const launch = () =>
  _electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + profile],
  });
let app = await launch();
const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
function monitor(page) {
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error")
      console.log("browser:", msg.text().slice(0, 200));
  });
}
const p = await app.firstWindow();
monitor(p);
const cmd = (data) => p.evaluate((cmd) => globalThis.creator.run(cmd), data);
const click = (label) =>
  p.getByRole("button", { name: label, exact: true }).first().click();
const shot = async (label) => {
  await p.waitForTimeout(380);
  await p.screenshot({ path: join(profile, label + ".png"), timeout: 5000 });
};
const preview = p.frameLocator('iframe[title="Widget preview"]');
const panel = p.frameLocator('iframe[title="Custom editor"]');
const obs = await browser.newPage({ viewport: { width: 800, height: 400 } });
monitor(obs);
const guest = obs.frameLocator("iframe");
try {
  await click("Settings");
  await p.getByLabel("HTTP port").fill("27348");
  await p.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await p.getByText("Server online").waitFor({ state: "attached" });
  await app.evaluate(({ dialog, clipboard }, dir) => {
    dialog.showSaveDialog = async (options) => ({
      filePath: dir + "/" + options.defaultPath,
    });
    clipboard.writeText = () => {};
  }, profile);
  await click("Developer Center");
  await shot("developer");
  await click("Download");
  await p.waitForTimeout(250);
  assert.ok(existsSync(join(profile, "OVERLAY_DEVELOPER_GUIDE.md")));
  await click("Creator Studio");
  await shot("home");
  await p.getByText("Animation Playground", { exact: true }).click();
  await shot("workspace");
  await preview.locator("i").waitFor();
  await click("Controls");
  await panel.locator("output").filter({ hasText: "cubic" }).waitFor();
  await panel.locator("svg").click({ position: { x: 50, y: 80 } });
  await shot("hybrid");
  await click(".owidget");
  await click("Install");
  await click("Install package");
  await click("Community");
  await shot("library");
  await click("Add overlay");
  await panel.locator("svg").waitFor();
  await shot("instance");
  const { catalog } = await cmd({ op: "list" });
  const id = catalog.instances[0].id;
  const url = "http://127.0.0.1:27348/overlay/community/" + id;
  await obs.goto(url);
  await guest.locator("i").waitFor();
  const frame = () => obs.frames()[1];
  await frame().waitForFunction(() => globalThis.Overlay?.runtime.connected);
  assert.equal(
    await frame().evaluate(() => globalThis.Overlay.runtime.mode),
    "obs",
  );
  assert.equal(await frame().evaluate(() => globalThis.origin), "null");
  assert.equal(
    await frame().evaluate(() => typeof globalThis.studio),
    "undefined",
  );
  assert.equal(
    await frame().evaluate(() =>
      globalThis.Overlay.settings.set({ x: 1 }).then(
        () => true,
        () => false,
      ),
    ),
    false,
  );
  const nav = await frame().evaluate(() => performance.timeOrigin);
  await p.getByLabel("Duration", { exact: true }).press("ArrowRight");
  await frame().waitForFunction(
    () =>
      document.querySelector("i").getAnimations()[0]?.effect.getTiming()
        .duration === 1500,
  );
  assert.equal(await frame().evaluate(() => performance.timeOrigin), nav);
  await panel.locator("svg").click({ position: { x: 50, y: 80 } });
  await frame().waitForFunction(
    () =>
      !document
        .querySelector("i")
        .getAnimations()[0]
        ?.effect.getTiming()
        .easing.includes("0.32"),
  );
  const dup = await cmd({ op: "item", id, action: "duplicate" });
  await cmd({ op: "patch", scope: dup.id, patch: { duration: 900 } });
  assert.equal(
    (await cmd({ op: "list" })).catalog.instances.find((i) => i.id === id)
      .settings.duration,
    1500,
  );
  await click("Creator Studio");
  await click("All projects");
  await p.getByText("Stream Pet", { exact: true }).first().click();
  await preview.locator("img").waitFor();
  await click("Send");
  await preview.getByText("Hello, Luna!").waitFor();
  await shot("pet");
  await click("All projects");
  await p.getByText("Retro Cassette", { exact: true }).first().click();
  await preview.getByText("Night Shift").waitFor();
  await shot("retro");
  await click("All projects");
  await p.getByText("Custom Clock", { exact: true }).first().click();
  await preview.locator("time").waitFor();
  await click("All projects");
  await p.getByText("Custom Countdown", { exact: true }).first().click();
  await preview
    .locator("b")
    .filter({ hasText: /\d\d:\d\d/ })
    .waitFor();
  assert.equal(
    JSON.parse(readFileSync(join(profile, "studio.json"))).items[0].kind,
    "music",
  );
  await app.close();
  app = await launch();
  await app.firstWindow();
  await guest.locator("i").waitFor({ timeout: 15000 });
  await frame().waitForFunction(
    () =>
      document.querySelector("i").getAnimations()[0]?.effect.getTiming()
        .duration === 1500,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS Creator Studio, all templates, SDK, hybrid editor, source sync, restart",
  );
} catch (e) {
  console.log(
    "errors",
    errors,
    "frames",
    p.frames().map((f) => f.url()),
  );
  if (!p.isClosed()) await shot("failure").catch(() => {});
  throw e;
} finally {
  await browser.close();
  await app.close();
}
