import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { action, dataSchema, initial } from "../shared/model";
const read = (path: string) => readFileSync(path, "utf8");
const tokens = read("app/themes.css").split(':root[data-theme="light"]');
function lightness(hex: string) {
  const channels = hex
    .match(/../g)!
    .map((s) => parseInt(s, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
it.each(["graphite", "canvas"])(
  "checks %s contrast against actual surfaces",
  (name) => {
    const colors = Object.fromEntries(
      [
        ...tokens[name === "canvas" ? 1 : 0].matchAll(
          /--([\w-]+):\s*(#[\da-fA-F]+|white);/g,
        ),
      ].map(([, k, v]) => [
        k,
        v === "white"
          ? "ffffff"
          : v.length === 4
            ? v
                .slice(1)
                .split("")
                .map((n) => n + n)
                .join("")
            : v.slice(1),
      ]),
    );
    function check(a: string, b: string, min = 4.5) {
      const x = lightness(colors[a]),
        y = lightness(colors[b]);
      expect(
        (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05),
        a + " on " + b,
      ).toBeGreaterThanOrEqual(min);
    }
    for (const bg of ["surface", "canvas", "elevated", "sidebar"]) {
      for (const fg of [
        "text",
        "text-secondary",
        "accent",
        "error",
        "success",
        "warning",
      ])
        check(fg, bg);
      check("control-line", bg, 3);
    }
    check("on-accent", "accent");
  },
);
it("keeps all five original paths in each brand variant", () => {
  for (const variant of ["", "-dark", "-ink", "-paper"]) {
    const geometry = read("public/mark" + variant + ".svg")
      .trim()
      .replace(/fill="#[0-9a-f]+"/gi, "");
    expect(createHash("sha256").update(geometry).digest("hex")).toBe(
      "b9ffed53d52c8a739824ed317a07fc060e450e949d4fbf20362397c1144ce410",
    );
  }
});
it("keeps stored settings compatible in system mode", () => {
  const old = initial();
  for (const theme of ["light", "dark", "system"])
    expect(action.parse({ type: "theme", theme })).toEqual({
      type: "theme",
      theme,
    });
  expect(dataSchema.parse(old)).toEqual(old);
  expect(dataSchema.safeParse({ ...old, theme: "system" }).success).toBe(false);
});
