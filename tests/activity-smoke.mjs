import { URL } from "node:url";
import { _electron as electron, chromium } from "playwright-core";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "activity-e2e-"));
console.log(dir);
const launch = () =>
  electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
  });
const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
let app = await launch();
try {
  const p = await app.firstWindow();
  p.setDefaultTimeout(7500);
  const errors = [];
  p.on("pageerror", (err) => errors.push(String(err)));
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const shot = async (n) => {
    await p.waitForTimeout(550);
    await p.screenshot({ path: join(dir, n + ".png") });
  };
  await click("Settings");
  await p.getByLabel("HTTP port").fill("27323");
  await p.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await click("Connections");
  const client = p.getByRole("textbox", { name: "Twitch Client ID" });
  assert.equal(
    await p.getByRole("button", { name: "Connect Twitch" }).isDisabled(),
    true,
  );
  await app.evaluate(({ shell }) => {
    globalThis.activityOpenedUrls = [];
    globalThis.activityOriginalFetch = globalThis.fetch;
    globalThis.activityOriginalOpen = shell.openExternal;
    shell.openExternal = async (url) => {
      globalThis.activityOpenedUrls.push(url);
      if (globalThis.activityOpenedUrls.length === 2)
        throw Error("No default browser");
    };
    globalThis.fetch = async (url, ...args) => {
      if (url === "https://id.twitch.tv/oauth2/device") {
        return globalThis.Response.json({
          device_code: "internal-test-id",
          user_code: "ABCDEF",
          verification_uri: "https://www.twitch.tv/activate?device-code=ABCDEF",
          interval: 2,
          expires_in: 60,
        });
      }
      if (url === "https://id.twitch.tv/oauth2/token")
        return globalThis.Response.json(
          { message: "authorization_pending" },
          { status: 400 },
        );
      return globalThis.activityOriginalFetch(url, ...args);
    };
  });
  await click("Get Client ID");
  await client.fill(" testClient12345 ");
  await click("Connect Twitch");
  await p.getByText("ABCDEF", { exact: true }).waitFor();
  await p.getByText(/The browser did not open/).waitFor();
  await click("Open Twitch activation page");
  const opened = await app.evaluate(() => globalThis.activityOpenedUrls);
  assert.deepEqual(opened, [
    "https://dev.twitch.tv/console/apps",
    "https://www.twitch.tv/activate?device-code=ABCDEF",
    "https://www.twitch.tv/activate?device-code=ABCDEF",
  ]);
  await click("Cancel");
  await client.waitFor();
  await app.evaluate(({ shell }) => {
    shell.openExternal = globalThis.activityOriginalOpen;
    globalThis.fetch = globalThis.activityOriginalFetch;
  });
  await click("Widget Library");
  await shot("library");
  await click("Alerts");
  await click("Add overlay");
  await click("Create overlay");
  await p.locator(".activity-card[data-phase=expanded]").waitFor();
  await shot("editor");
  const url = await p.locator(".source code").innerText();
  assert.match(url, /overlay\/activity\//);
  const obs = await browser.newPage({ viewport: { width: 340, height: 88 } });
  obs.setDefaultTimeout(7500);
  obs.on("pageerror", (err) => errors.push(String(err)));
  await obs.goto(url);
  const origin = await obs.evaluate(() => performance.timeOrigin);
  await obs.locator(".activity-card[data-phase=idle]").waitFor();
  assert.equal(await obs.locator("button").count(), 0);
  assert.equal(
    await obs.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  await click("Clear queue");
  await click("Combo");
  await p.getByText("×5", { exact: true }).waitFor();
  await shot("combo");
  assert.equal(
    await obs.locator(".activity-card").getAttribute("data-phase"),
    "idle",
  );
  await click("Send to OBS");
  await obs.getByText("×5", { exact: true }).waitFor();
  for (const preset of ["Glass", "Minimal", "Terminal", "Island"]) {
    await click(preset);
    await obs.locator('.activity-card[data-preset="' + preset + '"]').waitFor();
    await shot(preset);
  }
  await click("Clear queue");
  await click("Long username");
  await p.locator(".activity-name").waitFor();
  await shot("long");
  await click("Clear queue");
  await click("Event queue");
  await p.locator(".activity-card[data-phase=expanded]").waitFor();
  await click("Skip");
  await p.getByText("Incoming raid", { exact: true }).first().waitFor();
  await click("Clear queue");
  await click("Raid");
  await click("Send to OBS");
  await obs.getByText("Incoming raid", { exact: true }).waitFor();
  await click("Terminal");
  await obs.locator('[data-preset="Terminal"]').waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), origin);
  await click("Events");
  await shot("events");
  await click("Sound");
  const wav = Buffer.alloc(8044);
  wav.write("RIFF");
  wav.writeUInt32LE(8036, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(8000, 40);
  wav.fill(128, 44);
  const file = join(dir, "test.wav");
  writeFileSync(file, wav);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, file);
  await click("Import audio");
  await p.getByText("Imported", { exact: true }).first().waitFor();
  await click("Test sound");
  await p.getByRole("switch", { name: "Enable sound" }).click();
  await click("Clear OBS queue");
  await click("Clear queue");
  await click("Follower");
  const soundRequest = obs.waitForResponse(
    (r) => r.url().includes("/sounds/") && r.status() === 200,
  );
  await click("Send to OBS");
  await soundRequest;
  await click("Animations");
  await p.getByRole("switch", { name: "Reduced motion" }).click();
  await p.getByRole("combobox", { name: "Idle" }).click();
  await p.getByRole("option", { name: "Hide", exact: true }).click();
  await click("Clear OBS queue");
  await obs.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".activity-card")).opacity ===
      "0",
  );
  await click("Send to OBS");
  await obs
    .locator('.activity-card[data-phase="expanded"][data-reduced="true"]')
    .waitFor();
  await obs.waitForFunction(
    () =>
      document.querySelector(".activity-card").getBoundingClientRect().width ===
      340,
  );
  await click("Sound");
  await click("Русский");
  await click("Светлая тема");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(970, 660),
  );
  await shot("compact");
  await app.close();
  app = await launch();
  const p2 = await app.firstWindow();
  p2.setDefaultTimeout(7500);
  await p2.getByText("Stream Activity", { exact: true }).first().waitFor();
  await obs
    .locator('.activity-card[data-preset="Terminal"][data-phase="idle"]')
    .waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), origin);
  const saved = JSON.parse(readFileSync(join(dir, "studio.json"), "utf8"));
  assert.equal(saved.items[1].kind, "music");
  assert.ok(saved.items[0].config.sound);
  const path = saved.items[0].config.events.follower.sound;
  assert.match(path, /\.wav$/);
  assert.equal(
    (await fetch(new URL("/sounds/" + saved.items[0].id + "/" + path, url)))
      .status,
    200,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS Stream Activity, preview isolation, combos, OBS, persistence and sounds",
  );
} finally {
  await browser.close();
  await app.close();
}
