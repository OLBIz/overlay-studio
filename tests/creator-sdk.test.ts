import { it, expect, vi } from "vitest";
import { DataHub, simulate } from "../creator/hub";
import { sdkRequest } from "../creator/runtime";
import { empty } from "../shared/model";
import { offline } from "../shared/countdown";
import { scenarios } from "../creator/contracts";
it("shares normalized data only within granted scopes", () => {
  const music = vi.fn(() => ({
    ...empty("windows"),
    title: "Test",
    trackId: "a",
  }));
  const hub = new DataHub({
    music,
    obs: () => offline,
    timer: () => undefined,
    stream: async () => null,
    twitch: () => ({
      connection: "disconnected",
      message: "private",
      code: "secret",
    }),
  });
  expect(hub.read([])).toEqual({});
  expect(music).not.toHaveBeenCalled();
  expect(
    hub.read(["chat.read", "stream.read", "events.read", "obs.read"]),
  ).toEqual({
    obs: { connected: false, scene: null },
    chatStatus: "disconnected",
    eventsStatus: "disconnected",
    stream: null,
  });
  expect(hub.read(["music.read"])).toMatchObject({ music: { title: "Test" } });
  music.mockReturnValue({
    ...empty("windows-private"),
    trackId: "b",
    title: "private",
  });
  expect(hub.read(["music.read"])).toEqual({ music: null });
});
it("validates the SDK allowlist, keys, messages and quotas", () => {
  for (const bad of [
    { op: "transition" },
    { op: "reset", request: 1, scope: "another" },
    { op: "put", key: "__proto__", request: 3 },
    { op: "log", level: "log", text: "x".repeat(1500) },
  ])
    expect(sdkRequest.safeParse(bad).success).toBe(false);
  for (const scenario of scenarios)
    expect(["chat", "events", "music", "timer", "stream", "obs"]).toContain(
      simulate(scenario)[0],
    );
});
