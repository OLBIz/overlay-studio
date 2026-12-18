import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { SpotifyProvider } from "../providers/spotify";
const client = "a".repeat(32);
const tokens = (rotate = true) =>
  Response.json({
    access_token: "access",
    expires_in: 3600,
    ...(rotate ? { refresh_token: "rotated" } : {}),
  });
const none = () => new Response(null, { status: 204 });
const network = vi.fn<typeof fetch>();
function setup(value = "", available = true) {
  const vault = {
    read: () => value,
    write: (s: string) => {
      value = s;
    },
    available: () => available,
    remove: () => {
      value = "";
    },
  };
  const open = vi.fn(async (_url: string) => {
    void _url;
  });
  const p = new SpotifyProvider(() => client, vault, open);
  p.start(vi.fn());
  return { p, open, vault };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", network.mockReset());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const drain = () => vi.advanceTimersByTimeAsync(1);
it("uses PKCE, validates callback state once, stores only rotated refresh tokens and disconnects", async () => {
  const { p, open, vault } = setup();
  await p.authorize(17321);
  const url = new URL(open.mock.calls[0][0]);
  expect(url.origin).toBe("https://accounts.spotify.com");
  expect(url.searchParams.get("redirect_uri")).toBe(
    "http://127.0.0.1:17321/callback",
  );
  expect(url.searchParams.get("scope")).toBe("user-read-currently-playing");
  expect(p.callback(new URLSearchParams("state=invalid"))).toBe(false);
  network.mockResolvedValueOnce(tokens()).mockResolvedValueOnce(none());
  const cb = new URLSearchParams({
    state: url.searchParams.get("state")!,
    code: "code",
  });
  expect(p.callback(cb)).toBe(true);
  expect(p.callback(cb)).toBe(false);
  await drain();
  const body = network.mock.calls[0][1]!.body as URLSearchParams;
  expect(
    createHash("sha256").update(body.get("code_verifier")!).digest("base64url"),
  ).toBe(url.searchParams.get("code_challenge"));
  expect(body.has("client_secret")).toBe(false);
  expect(vault.read()).toBe("rotated");
  expect(p.current.connection).toBe("connected");
  p.disconnect();
  expect(vault.read()).toBe("");
  expect(p.current.connection).toBe("disconnected");
});
it("refreshes after 401 once and retains an unchanged refresh token", async () => {
  network
    .mockResolvedValueOnce(tokens(false))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(tokens(false))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  const { p, vault } = setup("initial");
  await vi.advanceTimersByTimeAsync(30000);
  expect(network).toHaveBeenCalledTimes(4);
  expect(p.message).toMatch(/expired/);
  expect(vault.read()).toBe("initial");
});
it("distinguishes invalid grant and invalid client", async () => {
  for (const error of ["invalid_grant", "invalid_client"]) {
    network.mockResolvedValueOnce(Response.json({ error }, { status: 400 }));
    const { p, vault } = setup("stored");
    await drain();
    expect(vault.read()).toBe(error === "invalid_client" ? "stored" : "");
    expect(p.current.connection).toBe("error");
  }
});
it("honors Retry-After and makes no automatic quota retries", async () => {
  const limit = (quota = false) =>
    Response.json(
      { error: quota ? { reason: "QUOTA_EXCEEDED" } : {} },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  network
    .mockResolvedValueOnce(tokens())
    .mockResolvedValueOnce(limit())
    .mockResolvedValueOnce(limit(true))
    .mockResolvedValueOnce(none());
  const { p } = setup("stored");
  await vi.advanceTimersByTimeAsync(59000);
  p.retry();
  expect(network).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(90000);
  expect(network).toHaveBeenCalledTimes(3);
  p.retry();
  await drain();
  expect(p.current.connection).toBe("connected");
  p.stop();
});
it("bounds retries on a network failure and stops on forbidden access", async () => {
  network
    .mockResolvedValueOnce(tokens())
    .mockRejectedValue(new Error("offline"));
  const { p } = setup("stored");
  await vi.advanceTimersByTimeAsync(180000);
  expect(network).toHaveBeenCalledTimes(5);
  network.mockResolvedValueOnce(new Response(null, { status: 403 }));
  p.retry();
  await drain();
  expect(p.message).toMatch(/denied/);
});
it("does not open a browser without protected storage", async () => {
  const { p, open } = setup("", false);
  await p.authorize(17321);
  expect(open).not.toHaveBeenCalled();
  expect(p.message).toMatch(/storage/);
});
it("handles denied, timed out and failed sign-in", async () => {
  const { p, open } = setup();
  await p.authorize(17321);
  const q = new URL(open.mock.calls[0][0]).searchParams;
  q.set("error", "access_denied");
  p.callback(q);
  expect(p.message).toMatch(/denied/);
  await p.authorize(17321);
  await vi.advanceTimersByTimeAsync(180001);
  expect(p.message).toMatch(/expired/);
  open.mockRejectedValueOnce(new Error());
  await p.authorize(17321);
  expect(p.message).toMatch(/browser/);
  p.retry();
  await drain();
  expect(p.message).toMatch(/Sign in/);
});
it("ignores a delayed response after disconnect", async () => {
  const pending = Promise.withResolvers<Response>();
  network.mockReturnValueOnce(pending.promise);
  const { p, vault } = setup("stored");
  p.disconnect();
  pending.resolve(tokens());
  await drain();
  expect(p.current.connection).toBe("disconnected");
  expect(vault.read()).toBe("");
});
