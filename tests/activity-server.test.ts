import { it, expect, vi } from "vitest";
import { once } from "node:events";
import WebSocket from "ws";
import { OverlayServer } from "../server/http";
import { initial, makeItem, activitySnapshot } from "../shared/model";
import { sample } from "../providers/mockActivity";
it("routes one activity instance, sends no music or credentials, drops stale events on reconnect", async () => {
  const data = initial(),
    a = makeItem("Activity", "activity"),
    b = makeItem("Other", "activity");
  data.items.push(a, b);
  const track = vi.fn(() => {
    throw Error("Music should not be read");
  });
  const server = new OverlayServer(
    () => data,
    track,
    process.cwd(),
    () => {},
  );
  const origin = "http://127.0.0.1:" + (await server.listen(0));
  const open = (id: string) =>
    new WebSocket(origin.replace("http", "ws") + "/ws/" + id, { origin });
  const read = async (ws: WebSocket) =>
    JSON.parse(String((await once(ws, "message"))[0]));
  try {
    expect((await fetch(origin + "/overlay/activity/" + a.id)).ok).toBe(true);
    expect((await fetch(origin + "/overlay/music/" + a.id)).status).toBe(404);
    const first = open(a.id);
    expect(activitySnapshot.parse(await read(first)).config).toEqual(a.config);
    const second = open(b.id);
    await read(second);
    const msg = { type: "event" as const, event: sample("raid") };
    const next = read(first);
    server.activity(a.id, msg);
    expect(await next).toEqual(msg);
    const update = read(second);
    b.config.width = 382;
    server.publish();
    expect((await update).config.width).toBe(382);
    expect(server.sources[a.id]).toBe(1);
    first.terminate();
    await once(first, "close");
    const replay = open(a.id);
    expect((await read(replay)).type).toBe("snapshot");
    const disabled = read(replay);
    a.enabled = false;
    server.activity(a.id, msg);
    server.publish();
    expect(await disabled).toMatchObject({ type: "snapshot", enabled: false });
    expect(track).not.toHaveBeenCalled();
  } finally {
    await server.close();
  }
});
