import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { manifestSchema, settingsSchema } from "../creator/contracts";
import { collect, validate } from "../creator/packages";
import { unpack } from "../creator/archive";

it("publishes the validator schemas and public type reference intact", () => {
  const guide = readFileSync(
    "docs/OVERLAY_DEVELOPER_GUIDE.md",
    "utf8",
  ).replaceAll("\r", "");
  const types = readFileSync("docs/overlay.d.ts", "utf8")
    .replaceAll("\r", "")
    .trim();
  expect(guide).toContain(types);
  for (const [name, validator] of [
    ["manifest", manifestSchema],
    ["settings", settingsSchema],
  ] as const) {
    expect(
      JSON.parse(readFileSync("docs/" + name + ".schema.json", "utf8")),
    ).toEqual(z.toJSONSchema(validator));
  }
});
it.each(["clock", "retro", "motion", "pet", "timer"])(
  "ships all source files for %s",
  async (name) => {
    const files = await unpack(
      readFileSync("examples/packages/" + name + ".owidget"),
    );
    const source = await collect(["examples/" + name]);
    expect([...files.keys()].sort()).toEqual([...source.keys()].sort());
    for (const [key, data] of source) {
      const content = files.get(key)!;
      if (key.endsWith(".png")) expect(content.equals(data)).toBe(true);
      else
        expect(content.toString().replaceAll("\r", "")).toBe(
          data.toString().replaceAll("\r", ""),
        );
    }
    expect(validate(files).warnings).toEqual([]);
  },
);
