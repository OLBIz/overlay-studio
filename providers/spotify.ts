import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { empty, type MusicProvider, type Playback } from "../shared/model";
const api = z.object({
  progress_ms: z.number().nullish(),
  is_playing: z.boolean(),
  item: z.object({
    id: z.string().regex(/^[A-Za-z0-9]+$/),
    type: z.literal("track"),
    name: z.string(),
    duration_ms: z.number().positive(),
    artists: z.array(z.object({ name: z.string() })),
    album: z.object({
      name: z.string(),
      images: z.array(z.object({ url: z.string() })),
    }),
  }),
});
export function normalize(raw: unknown): Playback {
  const p = empty("spotify"),
    r = api.safeParse(raw);
  if (!r.success) return p;
  const { item, progress_ms, is_playing } = r.data;
  return {
    ...p,
    trackId: item.id,
    title: item.name,
    artist: item.artists.map((a) => a.name).join(", "),
    album: item.album.name,
    artworkUrl:
      item.album.images.find((i) =>
        /^https:\/\/i\.scdn\.co\/image\/[a-z0-9]+$/i.test(i.url),
      )?.url ?? "",
    durationMs: item.duration_ms,
    positionMs: Math.min(item.duration_ms, Math.max(0, progress_ms ?? 0)),
    isPlaying: is_playing,
  };
}
export interface Vault {
  read(): string;
  write(value: string): void;
  remove(): void;
  available(): boolean;
}
const random = () => randomBytes(42).toString("base64url");
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
});
export class SpotifyProvider implements MusicProvider {
  readonly id = "spotify";
  current: Playback = { ...empty(this.id), connection: "disconnected" };
  message = "";
  private changed = () => {};
  private pending?: { verifier: string; state: string; redirect_uri: string };
  private access = "";
  private expires = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private failures = 0;
  private blockedUntil = 0;
  private controller = new AbortController();
  constructor(
    private client: () => string,
    private vault: Vault,
    private open: (url: string) => Promise<void>,
  ) {}
  private set(connection: Playback["connection"], message = "") {
    this.current = { ...empty(this.id), connection };
    this.message = message;
    this.changed();
  }
  start(fn: () => void) {
    this.changed = fn;
    if (!this.client()) return;
    try {
      if (!this.vault.available())
        return this.set("error", "Secure storage is unavailable.");
      if (this.vault.read()) this.retry();
    } catch {
      this.set(
        "error",
        "Could not unlock credentials. Disconnect and sign in again.",
      );
    }
  }
  async authorize(port: number) {
    if (Date.now() < this.blockedUntil)
      return this.set(
        "error",
        "Request limit reached. Retry after " +
          new Date(this.blockedUntil).toLocaleString(),
      );
    this.stop();
    this.vault.remove();
    if (!this.vault.available())
      return this.set(
        "error",
        "Secure storage unavailable. Sign-in requires protected storage.",
      );
    const verifier = random(),
      state = random(),
      redirect_uri = "http://127.0.0.1:" + port + "/callback";
    this.pending = { verifier, state, redirect_uri };
    this.set("loading", "Complete sign-in in your browser.");
    const params = new URLSearchParams({
      response_type: "code",
      client_id: this.client(),
      redirect_uri,
      state,
      scope: "user-read-currently-playing",
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    this.timer = setTimeout(() => {
      this.pending = undefined;
      this.set("error", "Sign-in expired. Connect again.");
    }, 180000);
    try {
      await this.open("https://accounts.spotify.com/authorize?" + params);
    } catch {
      this.stop();
      this.set("error", "Cannot open the system browser.");
    }
  }
  callback(q: URLSearchParams) {
    const ctx = this.pending;
    if (!ctx || ctx.state !== q.get("state")) return false;
    this.pending = undefined;
    clearTimeout(this.timer);
    const code = q.get("code");
    if (!code || q.has("error")) {
      this.set("error", "Authorization was denied.");
      return true;
    }
    this.set("loading", "Verifying access…");
    void this.poll({
      grant_type: "authorization_code",
      code,
      redirect_uri: ctx.redirect_uri,
      code_verifier: ctx.verifier,
    });
    return true;
  }
  retry() {
    if (Date.now() < this.blockedUntil)
      return this.set(
        "error",
        "Please wait until " +
          new Date(this.blockedUntil).toLocaleTimeString() +
          " to retry.",
      );
    clearTimeout(this.timer);
    this.failures = 0;
    this.set("loading", "Checking playback…");
    void this.poll();
  }
  private async poll(grant?: Record<string, string>) {
    const gen = this.generation;
    const request = (url: string, options: RequestInit) =>
      fetch(url, {
        ...options,
        signal: AbortSignal.any([
          this.controller.signal,
          AbortSignal.timeout(10000),
        ]),
      });
    const later = (ms: number) => {
      this.timer = setTimeout(() => void this.poll(), ms);
    };
    try {
      if (grant || !this.access || Date.now() >= this.expires) {
        const refresh = grant ? "" : this.vault.read();
        if (!grant && !refresh)
          return this.set("error", "Sign in again to continue.");
        const response = await request(
          "https://accounts.spotify.com/api/token",
          {
            method: "POST",
            body: new URLSearchParams({
              client_id: this.client(),
              ...(grant ?? {
                grant_type: "refresh_token",
                refresh_token: refresh,
              }),
            }),
          },
        );
        if (gen !== this.generation) return;
        if (response.status === 429) return this.limit(response, true);
        if (!response.ok) {
          if (response.status >= 500) throw Error();
          const reason = (await response.json().catch(() => null))?.error;
          if (gen !== this.generation) return;
          if (reason === "invalid_grant") this.vault.remove();
          return this.set(
            "error",
            reason === "invalid_client"
              ? "Invalid client. Check the Client ID in your Developer Dashboard."
              : "Authorization expired or invalid. Please reconnect.",
          );
        }
        const t = tokenSchema.parse(await response.json());
        if (gen !== this.generation) return;
        if (t.refresh_token) this.vault.write(t.refresh_token);
        else if (!refresh)
          return this.set("error", "Missing refresh token. Reconnect.");
        this.access = t.access_token;
        this.expires = Date.now() + t.expires_in * 1000 - 60000;
      }
      const r = await request(
        "https://api.spotify.com/v1/me/player/currently-playing",
        { headers: { Authorization: "Bearer " + this.access } },
      );
      if (gen !== this.generation) return;
      if (r.status === 429) {
        const body = await r.json().catch(() => null);
        if (gen === this.generation)
          this.limit(
            r,
            (body?.error?.reason ?? body?.reason) === "QUOTA_EXCEEDED",
          );
        return;
      }
      if (r.status === 401) {
        this.access = "";
        if (!this.failures++) return later(1000);
        return this.set("error", "Authorization expired. Please reconnect.");
      }
      if (r.status === 403)
        return this.set(
          "error",
          "Access denied. Check the app tier, scope and allowed users.",
        );
      if (!r.ok) throw Error();
      const next = normalize(r.status === 204 ? null : await r.json());
      if (gen !== this.generation) return;
      this.failures = 0;
      this.message = "";
      this.current = next;
      this.changed();
      later(next.isPlaying ? 12000 : 25000);
    } catch {
      if (gen !== this.generation) return;
      const retry = !grant && ++this.failures <= 3;
      this.set(
        "error",
        retry
          ? "Connection failed. Retrying…"
          : "Check your network and secure storage, then reconnect.",
      );
      if (retry) later(15000 * this.failures);
    }
  }
  private limit(r: Response, stop: boolean) {
    const wait = Math.max(1, Number(r.headers.get("retry-after")) || 60) * 1000;
    this.blockedUntil = Date.now() + wait;
    const retry = !stop && ++this.failures <= 3 && wait < 2147483647;
    this.set(
      "error",
      (retry
        ? "Rate limited. Retrying at "
        : "Request limit reached. Retry after ") +
        new Date(this.blockedUntil).toLocaleString(),
    );
    if (retry) this.timer = setTimeout(() => void this.poll(), wait);
  }
  stop() {
    this.generation++;
    this.controller.abort();
    this.controller = new AbortController();
    clearTimeout(this.timer);
    this.pending = undefined;
    this.access = "";
    this.failures = 0;
  }
  disconnect() {
    this.stop();
    this.vault.remove();
    this.set("disconnected");
  }
}
