import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi, afterEach } from "vitest";
import { Timers } from "../desktop/timers";
import { Store } from "../desktop/store";
import {
  makeItem,
  empty,
  initial,
  musicMetadata,
  urlFor,
} from "../shared/model";
import { defaults } from "../shared/countdown";
const clean: (() => void)[] = [];
afterEach(() => {
  while (clean.length) clean.pop()!();
  vi.useRealTimers();
});
function folder() {
  const dir = mkdtempSync(join(tmpdir(), "overlay-timers-"));
  clean.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
it("migrates only Countdown, leaving previous URLs and settings untouched", () => {
  const file = join(folder(), "studio.json");
  const old = initial();
  old.items.push(makeItem("Chat", "chat"), makeItem("Events", "activity"));
  const item = makeItem("Timer", "countdown");
  const urls = old.items.map((i) => urlFor(old.port, i.id, i.kind));
  writeFileSync(
    file,
    JSON.stringify({
      ...old,
      obsEndpoint: undefined,
      items: [...old.items, { ...item, config: { duration: 45 } }],
    }),
  );
  const store = new Store(file),
    restored = store.load();
  expect(restored.items.slice(0, 3)).toEqual(old.items);
  expect(
    restored.items.slice(0, 3).map((i) => urlFor(restored.port, i.id, i.kind)),
  ).toEqual(urls);
  expect(restored.items[3]).toMatchObject({
    config: { duration: 45, adaptive: true },
  });
  store.save(restored);
  expect(existsSync(file + ".tmp")).toBe(false);
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(restored);
});
it("counts through suspend and sleep only once, repairs corrupt files and drops deleted timers", async () => {
  vi.useFakeTimers();
  const dir = folder(),
    item = makeItem("timer", "countdown"),
    second = makeItem("other", "countdown");
  const file = join(dir, "timer-" + item.id + ".json");
  writeFileSync(file, "{bad");
  const sound = vi.fn(),
    timers = new Timers(dir, () => {}, sound);
  timers.sync([item, second]);
  expect(existsSync(file + ".invalid")).toBe(true);
  const start = await timers.request(item.id, {
    op: "start",
    commandId: crypto.randomUUID(),
    expectedRevision: 0,
  });
  expect(start.frame.status).toBe("running");
  vi.advanceTimersByTime(6000);
  timers.checkpoint();
  vi.advanceTimersByTime(60000);
  timers.checkpoint();
  expect(timers.frame(item.id)?.remainingMs).toBe(234000);
  expect(timers.frame(second.id)?.status).toBe("idle");
  timers.dispose();
  const next = new Timers(dir, () => {}, sound);
  vi.advanceTimersByTime(300000);
  next.sync([item, second]);
  expect(next.frame(item.id)?.status).toBe("completed");
  expect(sound).not.toHaveBeenCalled();
  next.sync([second]);
  expect(next.frame(item.id)).toBeUndefined();
  expect(existsSync(file)).toBe(false);
  next.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("respects music opt-in and drops private, paused, missing and failed data", () => {
  const track = {
    ...empty("windows"),
    title: "Свет",
    artist: "Ada",
    trackId: "a",
    isPlaying: true,
    artworkUrl: "data:image/png;base64,abc",
  };
  const c = { ...defaults, music: true };
  expect(musicMetadata(track, defaults)).toBeNull();
  expect(musicMetadata(track, c)).toEqual(track);
  expect(
    musicMetadata({ ...track, trackId: "b", title: "New" }, c)?.title,
  ).toBe("New");
  expect(
    musicMetadata({ ...track, providerId: "windows-private" }, c),
  ).toBeNull();
  expect(
    musicMetadata(
      { ...track, providerId: "windows-private" },
      { ...c, showSpotifyTrack: true },
    )?.artworkUrl,
  ).toBe("");
  expect(musicMetadata({ ...track, connection: "error" }, c)).toBeNull();
  expect(musicMetadata({ ...track, isPlaying: false }, c)).toBeNull();
  expect(musicMetadata(empty("windows"), c)).toBeNull();
});
import { once } from "node:events";
import WebSocket from "ws";
import { OverlayServer } from "../server/http";
import { estimate, sampleFrame } from "../shared/countdown";
it("keeps OBS credentials and control off the overlay socket and drops art when disabled", async () => {
  const data = initial(),
    item = makeItem("UTC", "countdown");
  const track = {
    ...empty("windows"),
    isPlaying: true,
    title: "Song",
    trackId: "track",
    artworkUrl: "data:image/png;base64,abc",
  };
  const music = vi.fn(() => track);
  item.config.output = "private device";
  item.config.obs = {
    enabled: true,
    guard: true,
    delay: 0,
    target: { name: "private scene", collection: "private show", uuid: "a" },
  };
  data.items.push(item);
  const timer = new Timers(
    folder(),
    () => {},
    () => {},
  );
  timer.sync(data.items);
  const server = new OverlayServer(
    () => data,
    music,
    process.cwd(),
    () => {},
    undefined,
    undefined,
    undefined,
    timer.frame,
  );
  const origin = "http://127.0.0.1:" + (await server.listen(0));
  const read = async (ws: WebSocket) =>
    JSON.parse(String((await once(ws, "message"))[0]));
  try {
    const ws = new WebSocket(origin.replace("http", "ws") + "/ws/" + item.id, {
      origin,
    });
    const first = await read(ws);
    expect(JSON.stringify(first)).not.toContain("private");
    expect(music).not.toHaveBeenCalled();
    expect(first.frame.status).toBe("idle");
    const pong = read(ws);
    ws.send("ping:45.7");
    expect((await pong).echo).toBe(45.7);
    item.config.music = true;
    const song = read(ws);
    server.publish(true);
    expect((await song).track.title).toBe("Song");
    const duplicate = read(ws);
    server.publish();
    expect((await duplicate).track).toBeUndefined();
    item.config.music = false;
    const stop = read(ws);
    server.publish();
    expect((await stop).track).toBeNull();
    music.mockClear();
    server.publish(true);
    expect(music).not.toHaveBeenCalled();
    ws.send('{"op":"start"}');
    expect((await once(ws, "close"))[0]).toBe(1008);
    expect(timer.frame(item.id)?.status).toBe("idle");
    data.items.pop();
    expect((await fetch(origin + "/overlay/countdown/" + item.id)).status).toBe(
      404,
    );
  } finally {
    timer.dispose();
    await server.close();
  }
});
it("projects elapsed and remaining in a browser using its own anchor", () => {
  const sample = sampleFrame(defaults, 5000, "running");
  expect(estimate(sample, sample.anchor + 16.7)).toBeCloseTo(4983.3);
  expect(estimate({ ...sample, status: "paused" }, sample.anchor + 4000)).toBe(
    5000,
  );
  expect(estimate(sample, sample.anchor + 10000)).toBe(0);
  const up = sampleFrame({ ...defaults, mode: "Stopwatch" }, 1400, "running");
  expect(estimate(up, up.anchor + 1000)).toBe(2400);
});
