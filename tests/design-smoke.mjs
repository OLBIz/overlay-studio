import { _electron } from "playwright-core";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "studio-design-"));
console.log(dir);
const launch = () =>
  _electron.launch({
    executablePath: process.argv[2] || undefined,
    args: [
      ...(process.argv[2] ? [] : ["."]),
      "--user-data-dir=" + dir,
      "--force-device-scale-factor=1.25",
    ],
  });
let app = await launch(),
  page = await app.firstWindow();
const errors = [];
const monitor = () => {
  page.setDefaultTimeout(7500);
  page.on("pageerror", (e) => errors.push(String(e)));
};
monitor();
const click = (n) =>
  page.getByRole("button", { name: n, exact: true }).first().click();
const shot = async (n) => {
  await page.waitForTimeout(380);
  await page.screenshot({ path: join(dir, n + ".png"), scale: "css" });
};
const data = () => JSON.parse(readFileSync(join(dir, "studio.json"), "utf8"));
const system = async (mode) => {
  await app.evaluate(({ nativeTheme }, v) => {
    nativeTheme.themeSource = v;
  }, mode);
};
const theme = (mode) =>
  page.waitForFunction(
    (v) => document.documentElement.dataset.theme === v,
    mode,
  );
const size = (w, h) =>
  app.evaluate(
    ({ BrowserWindow }, [x, y]) =>
      BrowserWindow.getAllWindows()[0].setSize(x, y),
    [w, h],
  );
const noOverflow = async () => {
  await page.waitForTimeout(310);
  const bad = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        ".viewport,.page,.editor,.edit-body,.workspace,.inspector,.cr-work,.cr-top,.cr-panes,.cr-right,.cr-doc,.reader,.instance-row,.page-head,.welcome,.my-filter,.obs-connect,.settings",
      ),
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 2)
      .map((el) => el.className + " " + el.scrollWidth + "/" + el.clientWidth),
  );
  assert.deepEqual(bad, []);
};
try {
  await click("Skip");
  await click("Settings");
  await page.getByLabel("HTTP port").fill("27361");
  await page.getByRole("button", { name: /^(Apply|Start server)$/ }).click();
  await page.locator(".server").filter({ hasText: "27361" }).waitFor();
  const original = data().items;
  await click("System");
  await system("light");
  await theme("light");
  await system("dark");
  await theme("dark");
  await click("Русский");
  await click("Главная");
  await size(1320, 864);
  await shot("home-dark");
  await click("Светлая тема");
  await theme("light");
  await shot("home-light");
  await click("Редактировать");
  await page.locator(".zoom-tools .icon").last().click();
  await page.getByRole("separator").press("ArrowLeft");
  await shot("editor-light");
  await click("Тёмная тема");
  await shot("editor-dark");
  assert.deepEqual(data().items, original);
  await page.locator(".edit-head .icon").click();
  await page.locator(".home").waitFor();
  await click("Библиотека");
  await shot("library-dark");
  await click("Светлая тема");
  await shot("library-light");
  await click("Мои виджеты");
  await page.locator(".instance-row").first().click({ button: "right" });
  await page.getByRole("menuitem").first().waitFor();
  await page.keyboard.press("End");
  assert.ok(
    await page
      .getByRole("menuitem")
      .last()
      .evaluate((el) => el === document.activeElement),
  );
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached" });
  await page.locator(".instance-row .icon").nth(1).click();
  const dialog = page.getByRole("dialog");
  assert.equal(
    await dialog.evaluate((el) => el.contains(document.activeElement)),
    true,
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await page.locator(".instance-row .icon").nth(1).click();
  await dialog
    .locator("input")
    .fill("Трансляция очень длинное имя без пробелов " + "Д".repeat(12));
  await dialog.locator("input").press("Enter");
  await dialog.waitFor({ state: "detached" });
  await page.locator(".my-filter input").fill("no matches");
  assert.equal(await page.locator(".instance-row").count(), 0);
  await page.locator(".my-filter input").fill("");
  await size(970, 660);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const name of [
    "Главная",
    "Мои виджеты",
    "Библиотека",
    "Подключения",
    "Настройки",
    "Creator Studio",
    "Developer Center",
  ]) {
    await click(name);
    await noOverflow();
  }
  assert.equal(
    await page.evaluate(
      () => getComputedStyle(document.querySelector(".btn")).transitionDuration,
    ),
    "0s",
  );
  await page.locator(".cr-doc input").fill("первый проект");
  await page.locator(".snippet").first().waitFor();
  await app.evaluate(({ clipboard }) => {
    let captured = "";
    clipboard.writeText = (s) => {
      captured = s;
    };
    clipboard.readText = () => captured;
  });
  await page.locator(".snippet button").first().click();
  await page.getByText("Скопировано", { exact: true }).waitFor();
  assert.match(
    await app.evaluate(({ clipboard }) => clipboard.readText()),
    /manifestVersion/,
  );
  await assert.rejects(
    page.evaluate(() =>
      globalThis.creator.run({
        op: "docs",
        file: "overlay.d.ts",
        snippet: "not an actual excerpt",
      }),
    ),
  );
  await page.locator(".cr-doc input").fill("");
  await click("Creator Studio");
  await page.getByText("Animation Playground", { exact: true }).first().click();
  await page
    .frameLocator('iframe[title="Widget preview"]')
    .locator("i")
    .waitFor();
  await noOverflow();
  await shot("compact");
  await size(1320, 864);
  const divider = page.getByRole("separator").first();
  await divider.press("ArrowRight");
  const width = await divider.getAttribute("aria-valuenow");
  await page.locator(".cr-code .cm-content").click();
  await shot("studio-light");
  await click("Тёмная тема");
  await shot("studio-dark");
  await page.locator(".cr-mode button").nth(1).click();
  const frame = page.frameLocator('iframe[title="Custom editor"]');
  await frame.locator("svg").waitFor();
  await frame.locator("body").evaluate(() => {
    globalThis.addEventListener("message", (e) => {
      if (e.data.type === "overlay.palette")
        document.body.dataset.received = e.data.colors.accent;
    });
  });
  await click("Светлая тема");
  await frame.locator('body[data-received="#435cb5" i]').waitFor();
  await shot("hybrid");
  await click("Настройки");
  await click("Системная");
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  monitor();
  await page.locator(".home").waitFor();
  assert.equal(await page.locator(".welcome").count(), 0);
  await system("dark");
  await theme("dark");
  await system("light");
  await theme("light");
  await click("Creator Studio");
  await page.locator(".draft-row button").first().click();
  await page.locator(".cr-work").waitFor();
  assert.equal(await dividerFor(page), width);
  assert.equal(data().items[0].id, original[0].id);
  assert.equal(data().port, 27361);
  assert.deepEqual(errors, []);
  console.log(
    "PASS theme persistence, system change, preview isolation, compact navigation, keyboard, DPI, custom controls, layout",
  );
} finally {
  await app.close();
}
function dividerFor(p) {
  return p.getByRole("separator").first().getAttribute("aria-valuenow");
}
