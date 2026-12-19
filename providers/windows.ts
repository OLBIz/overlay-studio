import { execFile, spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { isSpotifyApp, automatic } from "../shared/services";
import { z } from "zod";
import {
  empty,
  position,
  type MusicProvider,
  type Playback,
} from "../shared/model";

const read = z.object({
  source: z.string().max(512).optional(),
  title: z.string().optional(),
  artist: z.string().optional(),
  album: z.string().optional(),
  playing: z.boolean().optional(),
  position: z.number().optional(),
  duration: z.number().optional(),
  cover: z.string().max(7000000).optional(),
  error: z.boolean().optional(),
});
export function normalizeSession(input: unknown, previous: Playback): Playback {
  const x = read.parse(input),
    base = empty("windows");
  if (x.error) return { ...base, connection: "error" };
  if (!x.title) return base;
  const trackId = createHash("sha256")
    .update(JSON.stringify([x.source, x.title, x.artist, x.album]))
    .digest("hex");
  const durationMs = Math.max(0, x.duration ?? 0);
  const positionMs = Math.min(durationMs, Math.max(0, x.position ?? 0));
  let artworkUrl = previous.trackId === trackId ? previous.artworkUrl : "";
  if (x.cover !== undefined) {
    const mime = x.cover.startsWith("/9j/")
      ? "jpeg"
      : x.cover.startsWith("iVBOR")
        ? "png"
        : x.cover.startsWith("UklG")
          ? "webp"
          : "";
    artworkUrl = mime ? "data:image/" + mime + ";base64," + x.cover : "";
  }
  const next = {
    ...base,
    providerId: isSpotifyApp(x.source ?? "") ? "windows-private" : "windows",
    title: x.title,
    artist: x.artist ?? "",
    album: x.album ?? "",
    trackId,
    artworkUrl,
    durationMs,
    positionMs,
    isPlaying: !!x.playing,
  };
  if (
    previous.trackId === trackId &&
    previous.isPlaying === next.isPlaying &&
    previous.durationMs === durationMs &&
    previous.artworkUrl === artworkUrl &&
    Math.abs(position(previous) - positionMs) < 1500
  )
    return previous;
  return next;
}
const executable = join(
  process.env.SystemRoot ?? "C:\\Windows",
  "System32/WindowsPowerShell/v1.0/powershell.exe",
);
const args = () => [
  "-NoProfile",
  "-NonInteractive",
  "-Command",
  readFileSync(join(__dirname, "session.ps1"), "utf8"),
];
export const allowedPlayer = (id: string) =>
  !!id && !id.startsWith("@") && !isSpotifyApp(id);
export function forBroadcast(track: Playback): Playback {
  return track.providerId === "windows-private" ? empty("windows") : track;
}
export async function players() {
  if (process.platform !== "win32") return [];
  const { stdout } = await promisify(execFile)(executable, args(), {
    timeout: 10000,
    windowsHide: true,
    env: { ...process.env, OVERLAY_PLAYER: "" },
  });
  return z
    .array(z.string().max(512))
    .parse(JSON.parse(stdout))
    .filter(allowedPlayer);
}
export class WindowsMusicProvider implements MusicProvider {
  readonly id = "windows";
  current = empty(this.id);
  activeApp = "";
  private child?: ChildProcess;
  constructor(private source: () => string) {}
  start(changed: () => void) {
    this.stop();
    this.current = { ...empty(this.id), connection: "loading" };
    const source = this.source();
    if (
      (source !== automatic && !allowedPlayer(source)) ||
      process.platform !== "win32"
    ) {
      this.current.connection = "error";
      changed();
      return;
    }
    const proc = (this.child = spawn(executable, args(), {
      windowsHide: true,
      env: { ...process.env, OVERLAY_PLAYER: source },
      stdio: ["ignore", "pipe", "ignore"],
    }));
    const fail = () => {
      if (proc === this.child) {
        this.stop();
        this.current = { ...empty(this.id), connection: "error" };
        changed();
      }
    };
    proc.once("error", fail);
    proc.once("close", fail);
    const lines = createInterface({ input: proc.stdout });
    lines.on("line", (line) => {
      if (proc !== this.child) return;
      try {
        const input = JSON.parse(line);
        const next = normalizeSession(input, this.current);
        this.activeApp = next.trackId ? (input.source ?? "") : "";
        if (
          next === this.current ||
          (!next.trackId &&
            !this.current.trackId &&
            next.connection === this.current.connection)
        )
          return;
        this.current = next;
        changed();
      } catch {
        fail();
      }
    });
  }
  stop() {
    const proc = this.child;
    this.child = undefined;
    this.activeApp = "";
    proc?.kill();
    this.current = empty(this.id);
  }
}
