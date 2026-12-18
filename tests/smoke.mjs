import { _electron as electron, chromium } from "playwright-core";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "overlay-e2e-"));
const launch = () =>
  electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
  });
const browser = await chromium.launch({ channel: "msedge", headless: true });
let app = await launch();
try {
  const p = await app.firstWindow();
  p.setDefaultTimeout(7000);
  const errors = [];
  await app.evaluate(({ clipboard }) => {
    let captured = "";
    clipboard.writeText = (text) => {
      captured = text;
    };
    clipboard.readText = () => captured;
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const shot = async (n) => {
    await p.waitForTimeout(700);
    await p.screenshot({ path: resolve(dir, n + ".png") });
  };
  console.log(dir);
  await p.getByText("Server online").waitFor();
  await shot("overview");
  await click("Widget Library");
  await shot("library");
  await click("Tools");
  await p.getByText("Countdown", { exact: true }).waitFor();
  await click("All");
  await p.getByLabel("Search widgets").fill("Nothing");
  await p.getByText("No matching widgets").waitFor();
  await p.getByLabel("Search widgets").fill("now");
  await click("Add overlay");
  await p.getByLabel("Overlay name").fill("Test scene");
  await click("Create overlay");
  await click("Copy OBS URL");
  const url = await app.evaluate(({ clipboard }) => clipboard.readText());
  assert.match(url, /127\.0\.0\.1:\d+\/overlay\/music\//);
  const obs = await browser.newPage();
  obs.on("pageerror", (e) => errors.push(String(e)));
  obs.setDefaultTimeout(7000);
  await obs.goto(url);
  await obs.locator(".island").waitFor();
  await shot("editor");
  const nav = await obs.evaluate(() => performance.timeOrigin);
  const art = obs.locator(".cover img");
  await art.evaluate((el) => el.decode());
  assert.equal(await obs.locator("button").count(), 0);
  assert.equal(
    await obs.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  const title = await obs.locator(".song-title").textContent();
  await click("Adaptive");
  await obs.locator('.island[data-preset="Adaptive"]').waitFor();
  await p.waitForTimeout(700);
  const color = (page) =>
    page.locator(".island").evaluate((el) => getComputedStyle(el).color);
  assert.equal(await color(p), await color(obs));
  assert.notEqual(await color(obs), "rgb(196, 181, 253)");
  await p.getByLabel("Cover art").selectOption("Right");
  await p.getByLabel("Scale", { exact: true }).press("ArrowRight");
  await obs.waitForFunction(
    () => document.querySelector(".widget-box")?.offsetWidth === 389,
  );
  await click("Reset to defaults");
  await obs.waitForFunction(
    () => document.querySelector(".widget-box")?.offsetWidth === 370,
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(970, 660),
  );
  await shot("small");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(1220, 824),
  );
  await click("Solid");
  await obs.locator('.island[data-preset="Solid"]').waitFor();
  await click("Pause");
  await p.locator('.island[data-compact="true"]').waitFor();
  await click("Resume");
  await click("Next track");
  await click("Long track title");
  await p.getByText(/The Last Train/).waitFor();
  await click("No music");
  await p.locator(".island").waitFor({ state: "detached" });
  await click("Resume");
  assert.equal(await obs.locator(".song-title").textContent(), title);
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await click("Return to live");
  await click("Connections");
  await shot("connections");
  await click("Settings");
  await shot("settings");
  await p.getByRole("switch", { name: "Minimize to system tray" }).click();
  await p
    .locator('[aria-label="Minimize to system tray"][aria-checked="false"]')
    .waitFor();
  await click("My Overlays");
  await shot("overlays");
  await p.getByTitle("Duplicate", { exact: true }).first().click();
  await p.getByText("Test scene copy", { exact: true }).waitFor();
  await p.getByTitle("Rename", { exact: true }).first().click();
  await p.getByLabel("Overlay name").fill("New scene");
  await click("Save name");
  await p.getByText("New scene", { exact: true }).waitFor();
  await p.getByTitle("Delete", { exact: true }).first().click();
  await p
    .locator("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await p
    .getByText("New scene", { exact: true })
    .waitFor({ state: "detached" });
  const sw = p.getByRole("switch", { name: "Enable Test scene", exact: true });
  await sw.click();
  await obs.locator(".island").waitFor({ state: "detached" });
  await sw.click();
  await obs.locator(".island").waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await app.close();
  app = await launch();
  const p2 = await app.firstWindow();
  p2.setDefaultTimeout(7000);
  await p2.getByRole("button", { name: "My Overlays" }).click();
  await p2.getByText("Test scene", { exact: true }).waitFor();
  await obs.locator('.island[data-preset="Solid"]').waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await p2.getByRole("button", { name: "Settings", exact: true }).click();
  await p2
    .locator('[aria-label="Minimize to system tray"][aria-checked="false"]')
    .waitFor();
  await p2.getByLabel("HTTP port").fill("17322");
  await p2.getByRole("button", { name: "Apply" }).click();
  await p2.getByText("127.0.0.1:17322", { exact: true }).waitFor();
  assert.equal((await fetch(url.replace(":17321/", ":17322/"))).status, 200);
  assert.deepEqual(errors, []);
  console.log("PASS desktop, OBS, persistence");
} finally {
  await browser.close();
  await app.close();
}
