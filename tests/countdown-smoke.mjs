import { _electron, chromium } from "playwright-core";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const profile = mkdtempSync(join(tmpdir(), "countdown-"));
console.log(profile);
const launch = () =>
  _electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + profile],
  });
let app = await launch();
const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(7500);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Settings");
  await page.getByLabel("HTTP port").fill("27332");
  await page.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await click("Widget Library");
  await click("Tools");
  await click("Add overlay");
  await click("Create overlay");
  await page.locator(".cd-clock").waitFor();
  const url = await page.locator(".source code").innerText(),
    id = url.split("/").pop();
  assert.match(url, /overlay\/countdown\//);
  const open = async () => {
    const p = await browser.newPage({ viewport: { width: 800, height: 300 } });
    p.setDefaultTimeout(7000);
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.addInitScript(() => {
      const original = globalThis.requestAnimationFrame.bind(globalThis),
        cancel = globalThis.cancelAnimationFrame.bind(globalThis);
      const pending = new Set();
      globalThis.pending = pending;
      globalThis.requestAnimationFrame = (fn) => {
        const key = original((t) => {
          pending.delete(key);
          fn(t);
        });
        pending.add(key);
        return key;
      };
      globalThis.cancelAnimationFrame = (key) => {
        pending.delete(key);
        cancel(key);
      };
    });
    await p.goto(url);
    await p.locator(".cd-clock").waitFor();
    return p;
  };
  const a = await open(),
    b = await open();
  assert.equal(
    await a.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  await click("Start");
  await a.locator('[data-status="running"]').waitFor();
  const samples = await a.evaluate(async () => {
    const data = [];
    for (let i = 0; i < 18; i++) {
      await new Promise((resolve) => globalThis.requestAnimationFrame(resolve));
      data.push([
        document.querySelector(".cd-clock").textContent,
        document.querySelector(".cd-fill").style.transform,
      ]);
    }
    return data;
  });
  assert.ok(
    samples.some(
      ([time, value], i) =>
        i && time === samples[i - 1][0] && value !== samples[i - 1][1],
    ),
  );
  assert.equal(await a.evaluate(() => globalThis.pending.size), 1);
  await click("Pause");
  await b.locator('[data-status="paused"]').waitFor();
  await b.reload();
  await b.locator('[data-status="paused"]').waitFor();
  assert.equal(
    await a.locator(".cd-clock").innerText(),
    await b.locator(".cd-clock").innerText(),
  );
  await click("Resume");
  for (const name of ["Orbit", "Island", "Flip Clock", "Cinematic"]) {
    await click(name);
    await a.locator('[data-preset="' + name + '"]').waitFor();
    await a.waitForTimeout(500);
    await a.screenshot({
      path: join(profile, name + ".png"),
      omitBackground: true,
    });
  }
  await page.screenshot({ path: join(profile, "editor.png") });
  await a.reload();
  await a.locator('[data-status="running"]').waitFor();
  assert.equal(await a.evaluate(() => globalThis.pending.size), 1);
  const command = (op, extra = {}) =>
    page.evaluate(
      async ({ id, op, extra }) => {
        const { frame } = await globalThis.studio.clock(id);
        return globalThis.studio.clock(id, {
          op,
          commandId: globalThis.crypto.randomUUID(),
          expectedRevision: frame.revision,
          ...extra,
        });
      },
      { id, op, extra },
    );
  await click("Completion");
  await page.getByLabel("Hold", { exact: true }).press("Home");
  await page.getByText("Saved", { exact: true }).waitFor();
  await command("finish", { confirm: true });
  await a.locator('[data-phase="completion"]').waitFor();
  await a.waitForFunction(
    () => getComputedStyle(document.querySelector(".cd-root")).opacity === "0",
  );
  await command("reset", { confirm: true });
  await click("General");
  await page.getByRole("combobox", { name: "Mode", exact: true }).waitFor();
  for (const mode of [
    "Be Right Back",
    "Ending Soon",
    "Scene Transition",
    "Custom Countdown",
    "Scheduled Countdown",
    "Stopwatch",
    "Starting Soon",
  ]) {
    await page.getByRole("combobox", { name: "Mode", exact: true }).click();
    await page.getByRole("option", { name: mode, exact: true }).click();
    if (mode === "Scheduled Countdown") {
      await page.getByLabel("Time zone").fill("UTC");
      await page.getByLabel("Local date and time").fill("2099-12-01T10:00");
    }
    await click("Start");
    await a.locator('[data-status="running"]').waitFor();
    if (mode === "Stopwatch")
      assert.equal(await a.locator(".cd-fill").count(), 0);
    if (mode === "Scheduled Countdown")
      assert.equal(
        await page.getByRole("button", { name: "Pause", exact: true }).count(),
        0,
      );
    await click("Reset");
    await click("Confirm");
    await a.locator('[data-status="idle"]').waitFor();
  }
  await click("Island");
  await click("Smart Features");
  await page.getByRole("switch", { name: "Music Sync" }).click();
  await a.locator(".cd-song img").waitFor();
  await a.locator(".cd-song img").evaluate((img) => {
    img.src = "data:image/png;base64,abc";
  });
  await a.locator(".cd-song svg").waitFor();
  await click("Demo");
  await click("Final");
  await page.locator('[data-phase="final"]').waitFor();
  assert.equal(await a.locator(".cd-root").getAttribute("data-status"), "idle");
  await click("Live preview");
  await click("General");
  await page.getByLabel("Duration (s)").fill("172800");
  await page.getByLabel("Top label").fill("Привет! ".repeat(14));
  await click("Start");
  await a.locator('[data-status="running"]').waitFor();
  await a.getByText(/1d 23:/).waitFor();
  await a.emulateMedia({ reducedMotion: "reduce" });
  await a.reload();
  await a.locator('[data-reduced="true"]').waitFor();
  await a.waitForTimeout(500);
  assert.ok(
    await a.evaluate(() =>
      [...document.querySelectorAll(".cd-title,.cd-clock,.cd-song")].every(
        (e) => {
          const r = e.getBoundingClientRect(),
            box = document.querySelector(".cd-panel").getBoundingClientRect();
          return (
            r.width > 0 &&
            r.left >= box.left - 1 &&
            r.right <= box.right + 1 &&
            r.bottom <= box.bottom + 1
          );
        },
      ),
    ),
  );
  await a.screenshot({ path: join(profile, "long.png"), omitBackground: true });
  const send = (input) =>
    page.evaluate((input) => globalThis.studio.send(input), input);
  await send({ type: "toggle", id });
  await a.locator(".cd-root").waitFor({ state: "detached" });
  await a.waitForTimeout(200);
  assert.equal(await a.evaluate(() => globalThis.pending.size), 0);
  await send({ type: "toggle", id });
  await a.locator('[data-status="running"]').waitFor();
  await a.waitForTimeout(500);
  assert.equal(await a.evaluate(() => globalThis.pending.size), 1);
  const before = await a.locator(".cd-root").getAttribute("data-run");
  const duplicated = await send({ type: "duplicate", id });
  const duplicate = duplicated.items[0];
  assert.notEqual(duplicate.id, id);
  assert.equal(duplicate.config.obs.enabled, false);
  assert.equal(
    (await page.evaluate((id) => globalThis.studio.clock(id), duplicate.id))
      .frame.status,
    "idle",
  );
  await send({ type: "delete", id: duplicate.id });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(970, 660),
  );
  await click("Русский");
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(profile, "ru.png") });
  await app.close();
  app = await launch();
  const restored = await app.firstWindow();
  await restored.waitForFunction(
    async (id) =>
      (await globalThis.studio.send({ type: "read" })).sources[id] === 2,
    id,
    { timeout: 15000 },
  );
  assert.equal(await a.locator(".cd-root").getAttribute("data-run"), before);
  const frame = await restored.evaluate(
    async (id) => (await globalThis.studio.clock(id)).frame,
    id,
  );
  assert.equal(frame.runId, before);
  await restored.evaluate(
    (id) => globalThis.studio.send({ type: "delete", id }),
    id,
  );
  await a.locator(".cd-root").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log("PASS Countdown editor, smooth frames, two sources and refresh");
} finally {
  await browser.close();
  await app.close();
}
