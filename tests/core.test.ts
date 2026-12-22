import { normalizeSession, allowedPlayer } from "../providers/windows";
import { empty } from "../shared/model";
import { expect, it, vi, afterEach } from "vitest";
import {
  configSchema,
  defaults,
  initial,
  makeItem,
  action,
  position,
  snapshotSchema,
  urlFor,
  dataSchema,
} from "../shared/model";
import { MockMusicProvider } from "../providers/mock";
import { normalize } from "../providers/spotify";
import { OverlayServer } from "../server/http";
import { Store } from "../desktop/store";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { once } from "node:events";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("enforces bounds, IDs, colors and action contracts", () => {
  expect(configSchema.parse(defaults)).toEqual(defaults);
  for (const patch of [
    { width: 0 },
    { accent: "url(evil)" },
    { scale: Infinity },
    { opacity: 2 },
    { speed: 0 },
    { font: "bogus" },
  ])
    expect(configSchema.safeParse({ ...defaults, ...patch }).success).toBe(
      false,
    );
  expect(action.safeParse({ type: "delete", id: "../" }).success).toBe(false);
  expect(action.safeParse({ type: "window", op: "exec" }).success).toBe(false);
});
it("round trips and quarantines unreadable settings", () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-")),
    file = join(dir, "studio.json");
  const store = new Store(file),
    data = store.load();
  store.save({ ...data, port: 17400 });
  expect(new Store(file).load().port).toBe(17400);
  writeFileSync(file, "broken");
  expect(new Store(file).load().port).toBe(17321);
  expect(readFileSync(file + ".invalid", "utf8")).toBe("broken");
});
it("isolates demo actions, projects progress and cleans up", () => {
  vi.useFakeTimers();
  const m = new MockMusicProvider(),
    changed = vi.fn();
  m.start(changed);
  const t = m.current;
  expect(position(t, t.lastUpdated + 750)).toBe(t.positionMs + 750);
  m.run("pause");
  expect(m.current.isPlaying).toBe(false);
  m.run("resume");
  m.run("next");
  expect(m.current.trackId).not.toBe(t.trackId);
  m.run("long");
  expect(m.current.title.length).toBeGreaterThan(45);
  m.run("none");
  expect(m.current.trackId).toBe("");
  m.run("resume");
  vi.advanceTimersByTime(300000);
  expect(changed).toHaveBeenCalled();
  m.stop();
  expect(vi.getTimerCount()).toBe(0);
});
it("normalizes Spotify track, no content and unsupported items", () => {
  expect(normalize(null).trackId).toBe("");
  expect(normalize({ item: { type: "episode" } }).trackId).toBe("");
  const t = normalize({
    progress_ms: 3000,
    is_playing: true,
    item: {
      type: "track",
      id: "abc",
      duration_ms: 2000,
      name: "T",
      album: { name: "A", images: [{ url: "https://i.scdn.co/image/a" }] },
      artists: [{ name: "B" }, { name: "C" }],
    },
  });
  expect(t).toMatchObject({
    artworkUrl: "https://i.scdn.co/image/a",
    title: "T",
    positionMs: 2000,
    artist: "B, C",
    album: "A",
    isPlaying: true,
    providerId: "spotify",
  });
});
it("serves only known overlays and streams full updates, handles collision", async () => {
  const data = initial(),
    item = data.items[0],
    m = new MockMusicProvider();
  const s = new OverlayServer(
    () => data,
    () => m.current,
    process.cwd(),
    () => {},
  );
  const port = await s.listen(0),
    origin = "http://127.0.0.1:" + port;
  const other = new OverlayServer(
    () => data,
    () => m.current,
    process.cwd(),
    () => {},
  );
  try {
    await expect(other.listen(port)).rejects.toMatchObject({
      code: "EADDRINUSE",
    });
    expect((await fetch(origin + "/overlay/music/unknown")).status).toBe(404);
    const html = await fetch(origin + "/overlay/music/" + item.id);
    expect(html.ok).toBe(true);
    expect(html.headers.get("content-security-policy")).toBeTruthy();
    const ws = new WebSocket(origin.replace("http", "ws") + "/ws/" + item.id, {
      origin,
    });
    const read = async () =>
      snapshotSchema.parse(JSON.parse(String((await once(ws, "message"))[0])));
    expect((await read()).config).toEqual(defaults);
    item.config.width = 409;
    const next = read();
    s.publish();
    expect((await next).config.width).toBe(409);
    const close = once(ws, "close");
    data.items = [];
    s.publish();
    await close;
  } finally {
    await s.close();
  }
});
it("streams the exact player image to OBS and removes it when a new track lacks artwork", async () => {
  const data = initial();
  const cover = readFileSync(
    join(process.cwd(), "public", "tides.webp"),
  ).toString("base64");
  let track = normalizeSession(
    { title: "First", cover, playing: true },
    empty("windows"),
  );
  const server = new OverlayServer(
    () => data,
    () => track,
    process.cwd(),
    () => {},
  );
  const port = await server.listen(0);
  const host = "127.0.0.1:" + port;
  const socket = new WebSocket("ws://" + host + "/ws/" + data.items[0].id, {
    origin: "http://" + host,
  });
  const read = async () =>
    snapshotSchema.parse(JSON.parse(String((await once(socket, "message"))[0])))
      .track;
  try {
    expect(await read()).toMatchObject({
      providerId: "windows",
      artworkUrl: "data:image/webp;base64," + cover,
    });
    const rhythm = once(socket, "message");
    const levels = [1, 2, 3, 4, 5, 6, 7];
    server.publishLevels(levels);
    expect(JSON.parse(String((await rhythm)[0]))).toEqual({
      type: "rhythm",
      levels,
    });
    if (data.items[0].kind !== "music") throw Error("Expected music");
    data.items[0].config.equalizer = false;
    server.publishLevels(levels);
    track = normalizeSession({ title: "Second", playing: true }, track);
    const update = read();
    server.publish();
    expect(await update).toMatchObject({ title: "Second", artworkUrl: "" });
  } finally {
    socket.terminate();
    await server.close();
  }
});
it("saves the Spotify text option per widget and only sends it to the selected source", async () => {
  const data = initial();
  const selected = data.items[0];
  const other = makeItem("Other scene");
  data.items.push(other);
  if (selected.kind !== "music") throw Error("Expected music");
  selected.config.showSpotifyTrack = true;
  const store = new Store(
    join(mkdtempSync(join(tmpdir(), "overlay-test-")), "studio.json"),
  );
  store.save(data);
  const restored = store.load();
  const track = normalizeSession(
    {
      source: "Spotify.exe",
      title: "Test track",
      artist: "Test artist",
      album: "Private album",
      cover: "iVBORw0KGgo=",
      playing: true,
    },
    empty("windows"),
  );
  const server = new OverlayServer(
    () => restored,
    () => track,
    process.cwd(),
    () => {},
  );
  const host = "127.0.0.1:" + (await server.listen(0));
  async function read(id: string) {
    const socket = new WebSocket("ws://" + host + "/ws/" + id, {
      origin: "http://" + host,
    });
    try {
      const [message] = await once(socket, "message");
      return snapshotSchema.parse(JSON.parse(String(message)));
    } finally {
      socket.terminate();
    }
  }
  try {
    expect((await read(selected.id)).track).toMatchObject({
      title: "Test track",
      artist: "Test artist",
      artworkUrl: "",
      album: "",
    });
    expect((await read(other.id)).track).toMatchObject({
      title: "",
      trackId: "",
    });
  } finally {
    await server.close();
  }
});
it("rejects future data versions, malformed snapshots and unsupported widgets", () => {
  const data = initial();
  expect(urlFor(data.port, data.items[0].id)).toBe(
    "http://127.0.0.1:17321/overlay/music/" + data.items[0].id,
  );
  expect(dataSchema.safeParse({ ...data, version: 2 }).success).toBe(false);
  expect(
    dataSchema.safeParse({ ...data, items: [{ ...data.items[0], version: 5 }] })
      .success,
  ).toBe(false);
  expect(
    action.safeParse({ type: "create", kind: "video", name: "Unknown" })
      .success,
  ).toBe(false);
  expect(
    snapshotSchema.safeParse({
      type: "snapshot",
      config: defaults,
      track: { access_token: "hidden" },
    }).success,
  ).toBe(false);
});
it("enforces loopback Origin, callback state and the Spotify output boundary", async () => {
  const data = initial(),
    item = data.items[0];
  const s = new OverlayServer(
    () => data,
    () => normalize(null),
    join(process.cwd(), "public"),
    () => {},
    (q) => q.get("state") === "valid",
  );
  const port = await s.listen(0),
    origin = "http://127.0.0.1:" + port,
    endpoint = "ws://127.0.0.1:" + port + "/ws/" + item.id;
  try {
    expect((await fetch(origin + "/callback?state=bad")).status).toBe(400);
    expect((await fetch(origin + "/callback?state=valid")).status).toBe(200);
    expect((await fetch(origin + "/violet.webp")).ok).toBe(true);
    expect((await fetch(origin + "/index.html")).status).toBe(404);
    const foreign = new WebSocket(endpoint, { origin: "https://example.com" });
    await once(foreign, "error");
    const socket = new WebSocket(endpoint, { origin });
    const spy = vi.fn();
    socket.on("message", spy);
    await once(socket, "close");
    expect(spy).not.toHaveBeenCalled();
    expect(s.count).toBe(0);
  } finally {
    await s.close();
  }
});
it("keeps the player thumbnail across position updates and clears it on a new song", () => {
  const x = {
    title: "Song",
    artist: "Artist",
    cover: "iVBORw0KGgo=",
    playing: true,
    duration: 90000,
    position: 4500,
  };
  const track = normalizeSession(x, empty("windows"));
  expect(track.artworkUrl).toBe("data:image/png;base64," + x.cover);
  expect(normalizeSession({ ...x, cover: undefined }, track).artworkUrl).toBe(
    track.artworkUrl,
  );
  expect(
    normalizeSession({ ...x, title: "Second", cover: undefined }, track)
      .artworkUrl,
  ).toBe("");
  expect(normalizeSession({}, track).trackId).toBe("");
  expect(allowedPlayer("SpotifyAB.SpotifyMusic")).toBe(false);
  expect(allowedPlayer("AudioPlayer")).toBe(true);
});
it("upgrades old settings while keeping the same overlay URL and appearance", () => {
  const old = initial();
  const raw = JSON.parse(JSON.stringify(old));
  delete raw.player;
  delete raw.language;
  delete raw.theme;
  delete raw.items[0].config.fitSource;
  const migrated = dataSchema.parse(raw);
  expect(migrated.items[0].id).toBe(old.items[0].id);
  expect(migrated).toMatchObject({ language: "en", theme: "dark", player: "" });
  if (migrated.items[0].kind !== "music") throw Error("Expected music");
  expect(migrated.items[0].config.fitSource).toBe(true);
  expect(
    action.safeParse({ type: "language", language: "invalid" }).success,
  ).toBe(false);
});
