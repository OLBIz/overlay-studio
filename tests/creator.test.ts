import { it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Library, validate } from "../creator/packages";
import { Host } from "../creator/host";
import express from "express";
import { createServer } from "node:http";
const base = mkdtempSync(join(tmpdir(), "creator-unit-"));
afterEach(() => rmSync(base, { recursive: true, force: true }));
const manifest = {
  manifestVersion: 1,
  id: "test.a",
  name: "Test",
  version: "1.0.0",
  permissions: [],
  entry: "dist/start.html",
};
function project(patch: object = {}) {
  return new Map([
    ["manifest.json", Buffer.from(JSON.stringify({ ...manifest, ...patch }))],
    ["dist/start.html", Buffer.from("<h1>Test</h1>")],
  ]);
}
it("validates compatibility, permissions and entry paths", () => {
  for (const patch of [
    { entry: "../test.html" },
    { entry: "missing.html" },
    { permissions: ["system"] },
    { sdkVersion: "2.0" },
    { manifestVersion: 2 },
  ])
    expect(() => validate(project(patch))).toThrow();
  expect(validate(project()).manifest).toEqual(manifest);
});
it("keeps the previous revision on failed updates and never silently expands grants", async () => {
  const lib = new Library(base);
  await lib.install(project(), []);
  const id = lib.create("test.a").id;
  const old = lib.get("test.a").revision;
  await expect(
    lib.install(project({ entry: "none.html" }), [], old),
  ).rejects.toThrow();
  await expect(lib.install(project(), [])).rejects.toThrow();
  expect(() => lib.grant("test.a", ["chat.read"])).toThrow();
  const restored = new Library(base);
  await restored.load();
  expect(restored.instance(id).enabled).toBe(true);
  expect(restored.get("test.a").revision).toBe(old);
  await restored.install(project({ permissions: ["chat.read"] }), [], old);
  expect(restored.get("test.a").grants).toEqual([]);
  expect(() => restored.remove("test.a")).toThrow();
});
it("sends a sandbox CSP, serves only the scoped entry and expires it", async () => {
  const host = new Host("", "", async () => undefined);
  const app = express(),
    server = createServer(app);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const frame = host.issue(addr.port, {
    files: project(),
    entry: manifest.entry,
    assets: () => new Map(),
    layout: () => ({ width: 200, height: 200, opacity: 1, scale: 1 }),
    connect: () => {},
  });
  app.use((req, res) => {
    if (!host.handle(req, res, "127.0.0.1:" + addr.port)) res.sendStatus(403);
  });
  try {
    const response = await fetch(frame.src);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain(
      "sandbox allow-scripts;",
    );
    expect(response.headers.get("content-security-policy")).not.toContain(
      "allow-same-origin",
    );
    expect((await fetch(new URL("/callback", frame.src))).status).toBe(404);
    host.revoke(frame.id);
    expect((await fetch(frame.src)).status).toBe(404);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
