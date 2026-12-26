import { _electron as electron, chromium } from "playwright-core";
import { mkdtempSync, readFileSync } from "node:fs";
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
  await click("Settings");
  await p.getByLabel("HTTP port").fill("27321");
  await p.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await p.getByText("Server online").waitFor({ state: "attached" });
  await click("Home");
  await shot("overview");
  await click("Library");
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
  await obs.setViewportSize({ width: 800, height: 600 });
  await obs.goto(url);
  await obs.locator(".island").waitFor();
  await shot("editor");
  for (const [w, h, expected] of [
    [800, 600, 800],
    [370, 96, 370],
    [500, 96, 370],
    [640, 180, 640],
  ]) {
    await obs.setViewportSize({ width: w, height: h });
    await obs.waitForFunction(
      (width) =>
        Math.abs(
          document.querySelector(".island").getBoundingClientRect().width -
            width,
        ) < 0.1,
      expected,
    );
  }
  await obs.setViewportSize({ width: 800, height: 600 });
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
  for (const page of [p, obs])
    await page.waitForFunction(() => {
      const el = document.querySelector('.island[data-preset="Adaptive"]');
      return el && getComputedStyle(el).color !== "rgb(196, 181, 253)";
    });
  const color = (page) =>
    page.locator(".island").evaluate((el) => getComputedStyle(el).color);
  // The two renderers finish their color transitions independently.
  const deadline = Date.now() + 7000;
  let colors;
  do {
    colors = await Promise.all([color(p), color(obs)]);
    if (colors[0] === colors[1]) break;
    await p.waitForTimeout(100);
  } while (Date.now() < deadline);
  assert.equal(colors[0], colors[1]);
  assert.notEqual(colors[1], "rgb(196, 181, 253)");
  await p.getByRole("combobox", { name: "Font" }).click();
  await shot("fonts");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await p.getByRole("combobox", { name: "Cover art" }).click();
  await p.getByRole("option", { name: "Right" }).click();
  await click("Glass");
  await click("Accent");
  await p.getByLabel("Hex color").fill("69DAAB");
  await shot("palette");
  await p.keyboard.press("Escape");
  await obs.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".island")).color ===
      "rgb(105, 218, 171)",
  );
  await p.getByRole("switch", { name: "Fit OBS source" }).click();
  await p.getByLabel("Scale", { exact: true }).press("ArrowRight");
  await obs.waitForFunction(
    () => document.querySelector(".widget-box")?.offsetWidth === 389,
  );
  await click("Reset to defaults");
  await click("Confirm");
  await obs.waitForFunction(
    () => document.querySelector(".widget-box")?.offsetWidth === 800,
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
  for (const name of ["Yandex Music", "Apple Music", "YouTube Music"])
    await p.getByText(name, { exact: true }).waitFor();
  await click("Link player");
  await p.locator(".music-services .source-list").waitFor();
  await p.locator(".music-services button[aria-expanded=true]").click();
  await click("Follow Windows");
  await p.locator(".source-now").waitFor();
  await p
    .locator(".source-now")
    .getByText("Searching…", { exact: true })
    .waitFor({ state: "detached", timeout: 14000 });
  assert.equal(
    await p.evaluate(
      async () =>
        (await globalThis.studio.send({ type: "read" })).live.connection,
    ),
    "connected",
  );
  if (await p.locator(".source-now img").count()) {
    await p.locator(".source-now img").evaluate((img) => img.decode());
    console.log("Windows thumbnail decoded");
  }
  if (
    await p.evaluate(
      async () =>
        (await globalThis.studio.send({ type: "read" })).live.providerId ===
        "windows-private",
    )
  ) {
    await obs.locator(".island").waitFor({ state: "detached" });
  }
  await click("Stop tracking");
  await obs.locator(".island").waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await click("Find players");
  await p.getByRole("button", { name: "Find players" }).waitFor();
  await p
    .locator(".windows-player")
    .getByText(/No compatible player found|Use in OBS/)
    .first()
    .waitFor();
  await shot("connections");
  await app.evaluate(() => {
    const child = process.getBuiltinModule("child_process");
    const { PassThrough } = process.getBuiltinModule("stream");
    const { EventEmitter } = process.getBuiltinModule("events");
    const spawn = child.spawn;
    child.spawn = (file, args, options) => {
      if (options?.env?.OVERLAY_PLAYER !== "@windows:current")
        return spawn(file, args, options);
      child.spawn = spawn;
      const session = new EventEmitter();
      session.stdout = new PassThrough();
      session.kill = () => session.stdout.end();
      session.stdout.write(
        JSON.stringify({
          source: "Spotify.exe",
          title: "Track from Windows",
          artist: "Artist from Windows",
          playing: true,
          cover: "iVBORw0KGgo=",
        }) + "\n",
      );
      return session;
    };
  });
  await click("Follow Windows");
  await obs.locator(".island").waitFor({ state: "detached" });
  await click("Home");
  await click("Edit overlay");
  await click("Show Spotify track in OBS");
  await obs.getByText("Track from Windows", { exact: true }).waitFor();
  await obs.getByText("Artist from Windows", { exact: true }).waitFor();
  assert.equal(await obs.locator(".cover img").count(), 0);
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await p.getByRole("switch", { name: "Spotify track in OBS" }).click();
  await obs.locator(".island").waitFor({ state: "detached" });
  await click("Use demo in OBS");
  await obs.getByText(title, { exact: true }).waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await click("Connections");
  // Exercise linking without opening an external account or recording the user's session.
  await app.evaluate((_, cover) => {
    const child = process.getBuiltinModule("child_process");
    const { PassThrough } = process.getBuiltinModule("stream");
    const { EventEmitter } = process.getBuiltinModule("events");
    const oldSpawn = child.spawn,
      oldExec = child.execFile;
    child.execFile = (file, args, opts, done) => {
      if (opts?.env?.OVERLAY_PLAYER !== "")
        return oldExec(file, args, opts, done);
      child.execFile = oldExec;
      done(null, { stdout: '["YandexMusic.exe"]' });
    };
    child.spawn = (file, args, opts) => {
      if (file.endsWith("OverlayMeter.exe") && args[0] === "YandexMusic.exe") {
        child.spawn = oldSpawn;
        const meter = new EventEmitter();
        meter.stdout = new PassThrough();
        meter.kill = () => {
          meter.stdout.end();
          delete globalThis.testMeter;
        };
        globalThis.testMeter = meter.stdout;
        meter.stdout.write("p0\n");
        return meter;
      }
      if (opts?.env?.OVERLAY_PLAYER !== "YandexMusic.exe")
        return oldSpawn(file, args, opts);
      const proc = new EventEmitter();
      proc.stdout = new PassThrough();
      proc.kill = () => proc.stdout.end();
      proc.stdout.write(
        JSON.stringify({
          source: "YandexMusic.exe",
          title: "Session test",
          artist: "Test artist",
          playing: true,
          position: 2250,
          duration: 140000,
          cover,
        }) + "\n",
      );
      return proc;
    };
  }, readFileSync("public/solar.webp").toString("base64"));
  await click("Link player");
  await click("Link and use");
  await obs.getByText("Session test", { exact: true }).waitFor();
  await obs
    .locator(".cover img[src^='data:image/webp']")
    .evaluate((el) => el.decode());
  await click("Home");
  const bars = ".live-eq i:nth-child(4)";
  const pulse = async (page, expected) =>
    page.waitForFunction(
      ([selector, value]) =>
        document.querySelector(selector)?.style.transform ===
        "scaleY(" + value + ")",
      [bars, valueFor(expected)],
    );
  function valueFor(active) {
    return active ? 1 : 0.13;
  }
  await obs.locator(bars).waitFor();
  await p.locator(bars).waitFor();
  await app.evaluate(() => globalThis.testMeter.write("p9500\n"));
  await Promise.all([pulse(obs, true), pulse(p, true)]);
  await app.evaluate(() => globalThis.testMeter.write("p0\n".repeat(22)));
  await Promise.all([pulse(obs, false), pulse(p, false)]);
  // A loud, compressed track used to pin all seven bars to a static arch.
  // Check visible pixel heights after the CSS transition, not just inline styles.
  await app.evaluate(() => globalThis.testMeter.write("p372\n".repeat(60)));
  await obs.waitForTimeout(100);
  const height = (page) =>
    page
      .locator(".live-eq i:nth-child(4)")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().height /
          el.parentElement.getBoundingClientRect().height,
      );
  const rest = await Promise.all([height(p), height(obs)]);
  await app.evaluate(() => globalThis.testMeter.write("p389\n"));
  await obs.waitForTimeout(100);
  const hit = await Promise.all([height(p), height(obs)]);
  for (let i = 0; i < 2; i++)
    assert.ok(
      hit[i] - rest[i] > 0.4,
      "Compressed beat must be visible after CSS smoothing",
    );
  await obs.waitForTimeout(350);
  for (const page of [p, obs])
    assert.ok((await height(page)) < 0.2, "Bars settle when input stalls");
  await click("Edit overlay");
  await p.getByLabel("Sensitivity").press("ArrowRight");
  await p
    .getByText("Following the player’s volume.", { exact: true })
    .waitFor();
  await p.getByRole("switch", { name: "Rhythm bars" }).click();
  await obs.locator(".live-eq").waitFor({ state: "detached" });
  await p.getByRole("switch", { name: "Rhythm bars" }).click();
  await obs.locator(".live-eq").waitFor();
  await p
    .getByText("Following the player’s volume.", { exact: true })
    .waitFor();
  await click("Connections");
  await click("Use demo");
  await obs.getByText(title, { exact: true }).waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await click("Settings");
  await shot("settings");
  await p.getByRole("switch", { name: "Minimize to system tray" }).click();
  await p
    .locator('[aria-label="Minimize to system tray"][aria-checked="false"]')
    .waitFor();
  await click("My Widgets");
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
  await click("Русский");
  await click("Светлая тема");
  await click("Главная");
  await shot("light");
  await click("Редактировать");
  await shot("ru-editor");
  await click("Акцент");
  await shot("ru-palette");
  await p.keyboard.press("Escape");
  await p.getByRole("combobox", { name: "Шрифт" }).click();
  await shot("ru-fonts");
  await p.keyboard.press("Escape");
  await click("Подключения");
  await shot("ru-connections");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(970, 660),
  );
  await shot("ru-compact");
  assert.equal(
    await p
      .locator(".windows-player")
      .evaluate((el) => el.scrollWidth === el.clientWidth),
    true,
  );
  await click("Настройки");
  await shot("ru-settings");
  await app.close();
  app = await launch();
  const p2 = await app.firstWindow();
  p2.setDefaultTimeout(7000);
  await p2.getByRole("button", { name: "Мои виджеты" }).waitFor();
  assert.equal(await p2.locator("html").getAttribute("data-theme"), "light");
  await p2.getByRole("button", { name: "Тёмная тема" }).click();
  await p2.getByRole("button", { name: "English" }).click();
  await p2.getByRole("button", { name: "Connections", exact: true }).click();
  await p2.getByTitle("Unlink player").click();
  await p2.getByTitle("Unlink player").waitFor({ state: "detached" });
  await p2.getByRole("button", { name: "My Widgets" }).click();
  await p2.getByText("Test scene", { exact: true }).waitFor();
  await obs.locator('.island[data-preset="Solid"]').waitFor();
  assert.equal(await obs.evaluate(() => performance.timeOrigin), nav);
  await p2.getByRole("button", { name: "Settings", exact: true }).click();
  await p2
    .locator('[aria-label="Minimize to system tray"][aria-checked="false"]')
    .waitFor();
  await p2.getByLabel("HTTP port").fill("27322");
  await p2.getByRole("button", { name: "Apply" }).click();
  await p2.getByText("127.0.0.1:27322", { exact: true }).waitFor({ state: "attached" });
  assert.equal((await fetch(url.replace(":27321/", ":27322/"))).status, 200);
  assert.deepEqual(errors, []);
  console.log("PASS desktop, OBS, persistence");
} finally {
  await browser.close();
  await app.close();
}
