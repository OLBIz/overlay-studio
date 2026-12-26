import { it, expect, vi } from "vitest";
import { join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { once } from "node:events";
import WebSocket from "ws";
import { Creator } from "../creator/service";
import { OverlayServer } from "../server/http";
import { initial, empty } from "../shared/model";
import { offline } from "../shared/countdown";
import { commands } from "../creator/api";
import { encode } from "../creator/packages";
vi.mock("electron", () => ({ dialog: {}, clipboard: {}, shell: {} }));

it("binds live SDK data, writes, simulator and revocation to host-side scope", async () => {
  const root = mkdtempSync(join(tmpdir(), "creator-runtime-"));
  writeFileSync(join(root, "sdk.js"), "");
  writeFileSync(join(root, "source.js"), "");
  const data = initial();
  const creator = new Creator(
    root,
    root,
    () => data.port,
    {
      music: () => empty("windows"),
      timer: () => undefined,
      obs: () => offline,
      twitch: () => ({
        connection: "connected",
        login: "alice",
        code: "private",
        message: "private",
        chat: true,
      }),
      stream: async () => ({ live: false }),
    },
    () => {},
  );
  const server = new OverlayServer(
    () => data,
    () => empty("windows"),
    root,
    () => {},
    undefined,
    undefined,
    undefined,
    undefined,
    creator.host,
  );
  const run = (cmd: unknown) => creator.run(commands.parse(cmd));
  const read = async (ws: WebSocket) =>
    JSON.parse((await once(ws, "message"))[0].toString());
  const draft = crypto.randomUUID();
  const m = {
    manifestVersion: 1,
    id: "test.a",
    name: "test",
    entry: "main.html",
    version: "1.0.0",
    permissions: ["events.read", "storage", "chat.read"],
    editor: { mode: "custom", entry: "config.html" },
  };
  const files = encode(
    new Map([
      ["manifest.json", Buffer.from(JSON.stringify(m))],
      ["main.html", Buffer.from("main")],
      ["config.html", Buffer.from("settings")],
    ]),
  );
  try {
    data.port = await server.listen(0);
    await creator.load();
    await run({ op: "draft", id: draft, files });
    await run({ op: "install", id: draft, grants: ["chat.read", "storage"] });
    const { id } = await run({ op: "create", packageId: m.id });
    const open = async (scope: string, editor = false, live = true) => {
      const { frame } = await run({ op: "launch", scope, editor, live });
      const ws = new WebSocket(
        "ws://localhost:" + data.port + "/p/" + frame!.id + "/socket",
        { origin: "null" },
      );
      const initial = await read(ws);
      expect(JSON.stringify(initial)).not.toContain("private");
      return { ws, initial, frame: frame! };
    };
    const guest = await open(id!),
      editor = await open(id!, true);
    expect(guest.initial.data.chatStatus).toBe("connected");
    expect(editor.initial.init.permissions).toEqual([]);
    const denied = new WebSocket(
      "ws://localhost:" + data.port + "/p/" + guest.frame.id + "/socket",
      { origin: "http://example.invalid" },
    );
    await once(denied, "error");
    const call = async (ws: WebSocket, cmd: object) => {
      ws.send(JSON.stringify({ ...cmd, request: 1 }));
      return read(ws);
    };
    expect((await call(guest.ws, { op: "reset" })).error).toBe("Editor only");
    expect((await call(editor.ws, { op: "get", key: "test" })).error).toBe(
      "Storage denied",
    );
    await call(guest.ws, { op: "put", key: "test", value: 123 });
    expect((await call(guest.ws, { op: "get", key: "test" })).result).toBe(123);
    await call(guest.ws, { op: "remove", key: "test" });
    expect(
      (await call(guest.ws, { op: "get", key: "test" })).result,
    ).toBeNull();
    const next = read(guest.ws);
    creator.runtime.event("events", { type: "follower" });
    creator.runtime.event("chat", { type: "clear" });
    expect((await next).data).toEqual({ chat: { type: "clear" } });
    const mock = await open("draft:" + draft, false, false);
    const test = read(mock.ws);
    await run({
      op: "simulate",
      scope: "draft:" + draft,
      scenario: "Raid",
      text: "x",
    });
    expect((await test).data.events.type).toBe("raid");
    const patch = read(guest.ws);
    editor.ws.send(
      JSON.stringify({ op: "set", request: 5, patch: { amount: 4 } }),
    );
    expect((await patch).data.settings.amount).toBe(4);
    const closed = once(guest.ws, "close");
    await run({ op: "manage", packageId: m.id, grants: [] });
    await closed;
    expect((await fetch(guest.frame.src)).status).toBe(404);
    await run({ op: "item", id, action: "delete" });
    await run({ op: "manage", packageId: m.id });
    await run({ op: "forget", id: draft });
    expect((await run({ op: "list" })).catalog).toMatchObject({
      instances: [],
      drafts: [],
      packages: [],
    });
  } finally {
    creator.runtime.dispose();
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
