import { it, expect } from "vitest";
import { normalizeSession, allowedPlayer } from "../providers/windows";
import {
  automatic,
  identifyPlayer,
  playerName,
  sourceName,
  serviceSource,
  resolvePlayer,
} from "../shared/services";
import {
  action,
  dataSchema,
  initial,
  empty,
  forBroadcast,
} from "../shared/model";
it("recognizes desktop music clients, keeps browser bindings explicit", () => {
  expect(identifyPlayer("ru.yandex.desktop.YandexMusic")).toBe("yandex");
  expect(identifyPlayer("AppleInc.AppleMusicWin_123!App")).toBe("apple");
  expect(identifyPlayer("YouTube Music.exe")).toBe("youtube");
  expect(identifyPlayer("chrome.exe")).toBeUndefined();
  expect(playerName("Chrome")).toBe("Google Chrome");
  expect(sourceName(serviceSource("yandex"))).toBe("Yandex Music");
  expect(sourceName(automatic)).toBe("Automatic detection");
});
it("stores independent bindings and rejects invalid service launches and orphan bindings", () => {
  const config = {
    ...initial(),
    player: serviceSource("yandex"),
    bindings: { yandex: "YandexMusic.exe", youtube: "Chrome" },
  };
  const restored = dataSchema.parse(JSON.parse(JSON.stringify(config)));
  expect(resolvePlayer(restored.player, restored.bindings)).toBe(
    "YandexMusic.exe",
  );
  expect(resolvePlayer(serviceSource("youtube"), restored.bindings)).toBe(
    "Chrome",
  );
  expect(resolvePlayer(automatic, restored.bindings)).toBe(automatic);
  expect(dataSchema.safeParse({ ...config, bindings: {} }).success).toBe(false);
  expect(
    action.safeParse({ type: "openService", service: "https://example.com" })
      .success,
  ).toBe(false);
  expect(
    action.safeParse({ type: "bind", service: "apple", source: automatic })
      .success,
  ).toBe(false);
  expect(allowedPlayer(automatic)).toBe(false);
});
it("switches apps mid-song without reusing artwork and accepts late thumbnails", () => {
  const song = {
    title: "One",
    artist: "A",
    playing: true,
    source: "YandexMusic",
  };
  const a = normalizeSession(
    { ...song, cover: "iVBORw0KGgo=" },
    empty("windows"),
  );
  expect(forBroadcast(a)).toBe(a);
  const b = normalizeSession({ ...song, source: "AppleMusic" }, a);
  expect(b.trackId).not.toBe(a.trackId);
  expect(b.artworkUrl).toBe("");
  const c = normalizeSession(
    { ...song, source: "AppleMusic", cover: "/9j/AAAA" },
    b,
  );
  expect(c.artworkUrl).toContain("image/jpeg");
  expect(normalizeSession({ error: true }, c).connection).toBe("error");
  expect(normalizeSession({}, c).artworkUrl).toBe("");
});
it("renders the Windows Spotify thumbnail locally and clears the previous OBS frame", () => {
  const preview = normalizeSession(
    {
      title: "Private",
      cover: "iVBORw0KGgo=",
      source: "Spotify.exe",
      playing: true,
    },
    empty("windows"),
  );
  expect(preview.artworkUrl).not.toBe("");
  expect(forBroadcast(preview)).toMatchObject({
    providerId: "windows",
    title: "",
    trackId: "",
    artworkUrl: "",
  });
  expect(forBroadcast(preview, true)).toMatchObject({
    providerId: "windows",
    trackId: preview.trackId,
    title: "Private",
    isPlaying: true,
    artworkUrl: "",
    album: "",
  });
});
