import { it, expect } from "vitest";
import { configure, checkSettings } from "../creator/settings";
import { manifestSchema, settingsSchema } from "../creator/contracts";
import { Library } from "../creator/packages";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const m = manifestSchema.parse({
  manifestVersion: 1,
  id: "creator.test",
  name: "Clock",
  version: "1.0.0",
  entry: "a.html",
  permissions: [],
  editor: { mode: "hybrid", schema: "fields.json", entry: "control.html" },
});
const s = settingsSchema.parse({
  schemaVersion: 1,
  groups: [
    {
      id: "g",
      label: "G",
      fields: [
        { id: "go", label: "Go", type: "toggle" },
        {
          id: "speed",
          label: "Speed",
          type: "slider",
          min: 1,
          max: 10,
          step: 2,
          default: 3,
          visibleWhen: { field: "go", equals: true },
        },
      ],
    },
  ],
});
it("validates dependencies, ranges, steps and free-form custom values", () => {
  checkSettings(m, s);
  expect(configure(m, s, {})).toEqual({ go: false, speed: 3 });
  for (const speed of [0, 4, 11, "x"])
    expect(() => configure(m, s, { speed }, true)).toThrow();
  expect(() => configure(m, s, { unseen: 1 }, true)).toThrow();
  expect(
    configure(
      { ...m, editor: { mode: "custom", entry: "control.html" } },
      s,
      { curve: ["x", "y"] },
      true,
    ).curve,
  ).toEqual(["x", "y"]);
});
it("duplicates independently, migrates values and preserves identifiers", async () => {
  const dir = mkdtempSync(join(tmpdir(), "creator-config-"));
  try {
    const lib = new Library(dir);
    const files = new Map([
      ["manifest.json", Buffer.from(JSON.stringify(m))],
      ["fields.json", Buffer.from(JSON.stringify(s))],
      ["a.html", Buffer.from("A")],
      ["control.html", Buffer.from("B")],
    ]);
    await lib.install(files, []);
    const first = lib.create(m.id),
      second = lib.create(m.id, first);
    lib.save({ ...first, settings: { speed: 7, go: true } });
    expect(lib.instance(second.id).settings.speed).toBe(3);
    const updated = structuredClone(s);
    updated.groups[0].fields[1].max = 5;
    files.set("fields.json", Buffer.from(JSON.stringify(updated)));
    await lib.install(files, [], lib.get(m.id).revision);
    expect(lib.instance(first.id).settings).toEqual({ speed: 3, go: true });
    expect(lib.instance(second.id).settings).toEqual({ speed: 3, go: false });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
