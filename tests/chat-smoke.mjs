import { _electron as electron, chromium } from "playwright-core";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "chat-e2e-"));
console.log(dir);
const launch = () =>
  electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
  });
const browser = await chromium.launch({ channel: "msedge", headless: true });
let app = await launch();
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(7500);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const select = async (name) => {
    await page.getByRole("combobox", { name: "Test scenario" }).click();
    await page.getByRole("option", { name, exact: true }).click();
  };
  const shot = async (name) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(dir, name + ".png") });
  };
  await click("Settings");
  await page.getByLabel("HTTP port").fill("27325");
  await page.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await click("Widget Library");
  await click("Chat");
  await shot("library");
  await click("Add overlay");
  await click("Create overlay");
  await page.locator(".sc-card").first().waitFor();
  await shot("editor");
  const url = await page.locator(".source code").innerText();
  assert.match(url, /overlay\/chat\//);
  const obs = await browser.newPage({ viewport: { width: 400, height: 600 } });
  obs.setDefaultTimeout(7500);
  obs.on("pageerror", (e) => errors.push(String(e)));
  await obs.goto(url);
  const origin = await obs.evaluate(() => performance.timeOrigin);
  await obs.locator(".stream-chat").waitFor();
  assert.equal(await obs.locator("button").count(), 0);
  assert.equal(
    await obs.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  await click("Clear preview");
  await select("Smart Grouping");
  await click("Test");
  await page.locator(".sc-card .sc-text").nth(2).waitFor();
  assert.equal(await page.locator(".sc-card").count(), 1);
  assert.equal(await obs.locator(".sc-card").count(), 0);
  await click("Send to OBS");
  await obs.locator(".sc-text").nth(2).waitFor();
  assert.equal(await obs.locator(".sc-card").count(), 1);
  await page.locator(".sc-text").last().click();
  await obs.locator(".sc-pin").waitFor();
  await shot("pin");
  await click("Delete last test message");
  await obs.locator(".sc-pin").waitFor({ state: "detached" });
  await obs.waitForFunction(
    () => document.querySelectorAll(".sc-text").length === 2,
  );
  await click("Demo");
  await select("Hype Mode");
  await click("Send to OBS");
  await obs.getByText("×8", { exact: true }).waitFor();
  await shot("hype");
  await obs.screenshot({
    path: join(dir, "hype-obs.png"),
    omitBackground: true,
  });
  await click("Delete last test message");
  await obs.getByText("×7", { exact: true }).waitFor();
  await click("Clear overlay");
  await obs.locator(".sc-hype").waitFor({ state: "detached" });
  await click("Demo");
  await select("Message");
  const sample = "<img src=x onerror=alert(1)> Привет 🌙";
  await page.getByLabel("Test message").fill(sample);
  await click("Send to OBS");
  await obs.getByText(sample, { exact: true }).waitFor();
  assert.equal(await obs.locator(".sc-text img").count(), 0);
  for (const preset of ["Glass", "Minimal", "Terminal", "Bubble"]) {
    await click(preset);
    await obs.locator('[data-preset="' + preset + '"]').waitFor();
  }
  const setPort = async (port) => {
    const state = await page.evaluate(
      (port) =>
        globalThis.studio.send({
          type: "settings",
          port,
          tray: true,
          startup: false,
        }),
      port,
    );
    assert.equal(state.port, port);
  };
  await setPort(27327);
  await obs.locator(".stream-chat").waitFor({ state: "detached" });
  await setPort(27325);
  await obs.getByText(sample, { exact: true }).waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), origin);
  const second = await browser.newPage();
  await second.goto(url);
  await second.getByText(sample, { exact: true }).waitFor();
  await second.close();
  await click("Smart Features");
  await shot("smart");
  await click("Demo");
  await select("Load test");
  await click("Test");
  await page
    .getByText("Message 500 ✦", { exact: true })
    .waitFor({ timeout: 15500 });
  await page.waitForTimeout(450);
  assert.ok((await page.locator(".sc-text").count()) <= 12);
  assert.equal(await obs.locator(".sc-text").count(), 1);
  assert.equal(await obs.evaluate(() => performance.timeOrigin), origin);
  await click("Русский");
  await click("Светлая тема");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(970, 660),
  );
  await shot("compact");
  await app.close();
  const saved = readFileSync(join(dir, "studio.json"), "utf8");
  assert.ok(!saved.includes("onerror"));
  assert.equal(JSON.parse(saved).items[0].kind, "chat");
  app = await launch();
  await app.firstWindow();
  await obs.locator(".stream-chat").waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), origin);
  assert.equal(await obs.locator(".sc-text").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS Stream Chat, preview isolation, live controls, OBS snapshots, load and restart",
  );
} finally {
  await browser.close();
  await app.close();
}
