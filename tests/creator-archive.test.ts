import { it, expect } from "vitest";
import { pack, unpack, safeName } from "../creator/archive";
import { ZipFile } from "yazl";
import { buffer } from "node:stream/consumers";

it("roundtrips UTF-8 and binary assets", async () => {
  const files = new Map([
    ["manifest.json", Buffer.from("{}")],
    ["assets/лого.png", Buffer.from([1, 0, 9, 255])],
  ]);
  expect(await unpack(await pack(files))).toEqual(files);
});
it.each([
  "../test",
  "a/../b",
  "C:/temp",
  "a//b",
  "a\\b",
  "/test",
  "nul.png",
  "bad.",
  "folder/constructor",
  ".env.local",
  "nested/obs.bin",
  ".git/config",
  "@instance/file",
])("rejects unsafe path %s", (path) => {
  expect(() => safeName(path)).toThrow();
});
it("rejects truncated archives, links and case collisions", async () => {
  const files = new Map([
    ["test", Buffer.from("one")],
    ["TEST", Buffer.from("two")],
  ]);
  const bytes = await pack(files);
  await expect(unpack(bytes)).rejects.toThrow("Duplicate");
  await expect(unpack(bytes.subarray(0, 20))).rejects.toThrow();
  const zip = new ZipFile();
  zip.addBuffer(Buffer.from("foo"), "link", { mode: 0o120777 });
  zip.end();
  await expect(unpack(await buffer(zip.outputStream))).rejects.toThrow(
    "Unsupported",
  );
});
