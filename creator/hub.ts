import type { Permission, Scenario } from "./contracts";
import type { Playback } from "../shared/model";
import type { ClockFrame, ObsStatus } from "../shared/countdown";
import type { TwitchStatus } from "../shared/activity";

export type Providers = {
  music: () => Playback;
  timer: (id?: string) => ClockFrame | undefined;
  obs: () => ObsStatus;
  twitch: () => TwitchStatus;
  stream: () => Promise<unknown>;
};
export class DataHub {
  private stream: unknown = null;
  private login?: string;
  private refresh = 0;
  constructor(private source: Providers) {}
  read(grants: Permission[], timer?: string) {
    const out: Record<string, unknown> = {};
    if (grants.includes("music.read")) {
      const p = this.source.music();
      const allowed = p.providerId === "windows" || p.providerId === "demo";
      out.music =
        allowed && p.connection === "connected" && p.trackId
          ? {
              title: p.title,
              artist: p.artist,
              album: p.album,
              artworkUrl: p.artworkUrl.startsWith("data:image/")
                ? p.artworkUrl
                : "",
              durationMs: p.durationMs,
              positionMs: Math.min(
                p.durationMs,
                p.positionMs +
                  (p.isPlaying ? Math.max(0, Date.now() - p.lastUpdated) : 0),
              ),
              isPlaying: p.isPlaying,
              provider: p.providerId,
            }
          : null;
    }
    if (grants.includes("timer.read")) {
      const f = this.source.timer(timer);
      out.timer = f
        ? {
            status: f.status,
            mode: f.mode,
            remainingMs: f.remainingMs,
            elapsedMs: f.elapsedMs,
            durationMs: f.progressBaseMs,
            phase: f.phase,
          }
        : null;
    }
    if (grants.includes("obs.read")) {
      const obs = this.source.obs();
      out.obs = {
        connected: obs.connected,
        scene: obs.connected ? (obs.current?.name ?? null) : null,
      };
    }
    if (
      grants.some((p) =>
        ["chat.read", "stream.read", "events.read"].includes(p),
      )
    ) {
      const s = this.source.twitch();
      if (grants.includes("chat.read"))
        out.chatStatus =
          s.connection === "connected" && !s.chat
            ? "unavailable"
            : s.connection;
      if (grants.includes("events.read")) out.eventsStatus = s.connection;
      if (grants.includes("stream.read")) {
        const login = s.connection === "connected" ? s.login : undefined;
        if (this.login !== login) {
          this.login = login;
          this.stream = null;
          this.refresh = 0;
        }
        if (login && Date.now() >= this.refresh) {
          this.refresh = Date.now() + 30000;
          void this.source
            .stream()
            .catch(() => null)
            .then((info) => {
              if (login === this.login) this.stream = info;
            });
        }
        out.stream = this.stream;
      }
    }
    return out;
  }
}
export function simulate(
  scenario: Scenario,
  text = "Hello!",
  now = Date.now(),
): [string, unknown] {
  switch (scenario) {
    case "Track":
    case "Pause":
      return [
        "music",
        {
          provider: "demo",
          title: text === "Hello!" ? "Night Shift" : text,
          artist: "Demo Artist",
          album: "Studio",
          artworkUrl: "",
          durationMs: 180000,
          positionMs: 36000,
          isPlaying: scenario === "Track",
        },
      ];
    case "Disconnect":
      return ["music", null];
    case "Chat":
      return [
        "chat",
        {
          type: "message",
          message: {
            id: "demo",
            userId: "1",
            username: "luna",
            displayName: "Luna",
            text,
            color: "#c4b5fd",
            badges: [],
            roles: [],
            timestamp: now,
            provider: "demo",
          },
        },
      ];
    case "Delete":
      return ["chat", { type: "remove", id: "demo" }];
    case "Clear":
      return ["chat", { type: "clear" }];
    case "Timer":
      return [
        "timer",
        {
          remainingMs: 60000,
          durationMs: 60000,
          elapsedMs: 0,
          mode: "Starting Soon",
          phase: "normal",
          status: "running",
        },
      ];
    case "Stream":
      return [
        "stream",
        {
          live: true,
          viewers: 120,
          title: "Test stream",
          game: "Creative",
          startedAt: new Date(now).toISOString(),
        },
      ];
    case "Scene":
      return ["obs", { connected: true, scene: "Studio" }];
    default:
      return [
        "events",
        {
          id: crypto.randomUUID(),
          type: scenario.toLowerCase(),
          provider: "demo",
          username: "luna",
          displayName: "Luna",
          count: 5,
          amount: 10,
          viewers: 24,
          months: 3,
          timestamp: now,
        },
      ];
  }
}
