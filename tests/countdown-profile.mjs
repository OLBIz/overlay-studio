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
  await page.getByLabel("HTTP port").fill("27333");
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

  const cdp = await a.context().newCDPSession(a);
  await cdp.send("Performance.enable");
  const metrics = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    return Object.fromEntries(
      metrics
        .filter((m) =>
          [
            "JSHeapUsedSize",
            "JSEventListeners",
            "Nodes",
            "LayoutCount",
            "TaskDuration",
          ].includes(m.name),
        )
        .map((m) => [m.name, m.value]),
    );
  };
  const read = (p) =>
    p.evaluate(() => {
      const el = document.querySelector(".cd-root");
      const bar = el.querySelector(".cd-fill");
      return {
        rtt: +el.dataset.rtt,
        frames: globalThis.pending.size,
        end:
          performance.timeOrigin +
          performance.now() +
          Number(bar.style.transform.slice(7, -1)) * 310000,
      };
    });
  await page.evaluate(async (id) => {
    const studio = globalThis.studio,
      state = await studio.send({ type: "read" });
    const item = state.items.find((i) => i.id === id);
    await studio.send({
      type: "config",
      id,
      config: { ...item.config, duration: 310 },
    });
    const { frame } = await studio.clock(id);
    await studio.clock(id, {
      op: "start",
      expectedRevision: frame.revision,
      commandId: globalThis.crypto.randomUUID(),
    });
  }, id);
  await a.locator('[data-status="running"]').waitFor();
  console.log(browser.version());
  const start = performance.now();
  for (let i = 0; i <= 10; i++) {
    await a.waitForTimeout(
      Math.max(1000, start + 30000 * i - performance.now()),
    );
    const [x, y] = await Promise.all([read(a), read(b)]);
    console.log(
      Math.round((performance.now() - start) / 1000),
      await metrics(),
      {
        skew: Math.abs(x.end - y.end),
        rtt: [x.rtt, y.rtt],
        cycles: [x.frames, y.frames],
      },
    );
    assert.ok(x.frames === 1 && y.frames === 1);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await app.close();
}
