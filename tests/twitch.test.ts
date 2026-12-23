import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { TwitchProvider, normalizeTwitch, scopes } from "../providers/twitch";
import { chatScope, TwitchChatProvider } from "../providers/twitchChat";
import type WebSocket from "ws";
const client = "client12345678";
function packet(type: string, event: object) {
  return {
    metadata: {
      message_id: "abc",
      message_type: "notification",
      message_timestamp: new Date().toISOString(),
      subscription_type: type,
    },
    payload: { event },
  };
}
it("maps Twitch notifications without trusting arbitrary metadata, gift recipients or malformed events", () => {
  const user = { user_login: "neo", user_name: "Neo" };
  for (const [type, raw, expected] of [
    ["follow", user, { type: "follower", displayName: "Neo" }],
    ["subscribe", user, { type: "subscriber" }],
    [
      "subscription.message",
      { ...user, cumulative_months: 8 },
      { type: "resub", months: 8 },
    ],
    [
      "subscription.gift",
      { is_anonymous: true, total: 5 },
      { type: "gift", count: 5, username: "Anonymous" },
    ],
    [
      "raid",
      { from_broadcaster_user_login: "host", viewers: 50 },
      { type: "raid", viewers: 50, username: "host" },
    ],
    ["cheer", { ...user, bits: 20 }, { type: "bits", amount: 20 }],
  ] as const)
    expect(normalizeTwitch(packet("channel." + type, raw))).toMatchObject(
      expected,
    );
  expect(
    normalizeTwitch(packet("channel.subscribe", { ...user, is_gift: true })),
  ).toBeUndefined();
  expect(normalizeTwitch(packet("channel.raid", user))).toBeUndefined();
  expect(normalizeTwitch(packet("channel.chat", user))).toBeUndefined();
  expect(normalizeTwitch({})).toBeUndefined();
});
class Socket extends EventEmitter {
  close() {
    this.emit("close");
  }
  sendFrame(type: string, session: object = {}) {
    this.emit(
      "message",
      Buffer.from(
        JSON.stringify({
          metadata: { message_type: type },
          payload: { session },
        }),
      ),
    );
  }
  welcome() {
    this.sendFrame("session_welcome", {
      id: "s",
      keepalive_timeout_seconds: 10,
    });
  }
}
const access = {
  access_token: "private",
  refresh_token: "rotating",
  expires_in: 14400,
};
const validate = {
  user_id: "123",
  client_id: client,
  login: "neo",
  scopes,
  expires_in: 14400,
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
function setup(saved = "", available = true) {
  const vault = {
    read: () => saved,
    write: vi.fn((v: string) => {
      saved = v;
    }),
    remove: vi.fn(() => {
      saved = "";
    }),
    available: () => available,
  };
  const sockets: Socket[] = [],
    emit = vi.fn(),
    open = vi.fn(async () => {});
  const api = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/validate")) return response(validate);
    if (url.endsWith("/device"))
      return response({
        device_code: "device",
        user_code: "ABCDEF",
        verification_uri: "https://www.twitch.tv/activate?device-code=ABCDEF",
        interval: 2,
        expires_in: 60,
      });
    if (url.endsWith("/token")) return response(access);
    if (url.endsWith("/subscriptions") && init?.method === "POST")
      return response({}, 202);
    throw Error("Unexpected request");
  });
  vi.stubGlobal("fetch", api);
  const provider = new TwitchProvider(
    () => client,
    vault,
    open,
    () => {
      const socket = new Socket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  );
  provider.start(emit, vi.fn());
  return { provider, sockets, emit, api, vault, open };
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("polls device auth, verifies scopes, subscribes, migrates sockets, deduplicates and retries on disconnect", async () => {
  const { provider, api, sockets, emit, open, vault } = setup();
  provider.authorize();
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveBeenCalledOnce();
  expect(provider.status.code).toBe("ABCDEF");
  api.mockResolvedValueOnce(
    response({ message: "authorization_pending" }, 400),
  );
  await vi.advanceTimersByTimeAsync(4100);
  expect(vault.write).toHaveBeenCalledOnce();
  sockets[0].welcome();
  await vi.advanceTimersByTimeAsync(1);
  expect(provider.status.connection).toBe("connected");
  expect(JSON.stringify(provider.status)).not.toContain("private");
  const requests = () =>
    api.mock.calls.filter(([url]) => url.endsWith("/subscriptions"));
  expect(requests()).toHaveLength(6);
  const event = JSON.stringify(packet("channel.follow", { user_login: "neo" }));
  sockets[0].emit("message", event);
  sockets[0].sendFrame("session_keepalive");
  sockets[0].sendFrame("session_reconnect", {
    reconnect_url: "wss://eventsub.wss.twitch.tv/ws?x=abc",
  });
  sockets[1].welcome();
  sockets[1].emit("message", event);
  expect(emit).toHaveBeenCalledOnce();
  expect(requests()).toHaveLength(6);
  sockets[1].close();
  await vi.advanceTimersByTimeAsync(3000);
  sockets[2].welcome();
  await vi.advanceTimersByTimeAsync(0);
  expect(requests()).toHaveLength(12);
  await vi.advanceTimersByTimeAsync(17000);
  expect(sockets.length).toBeGreaterThan(3);
  provider.disconnect();
  expect(vault.remove).toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
it("restores encrypted credentials, refreshes expired tokens and handles revocation", async () => {
  const { provider, sockets, api, vault } = setup(JSON.stringify(access));
  await vi.advanceTimersByTimeAsync(0);
  sockets[0].welcome();
  await vi.advanceTimersByTimeAsync(0);
  api.mockResolvedValueOnce(response({}, 401));
  sockets[0].close();
  await vi.advanceTimersByTimeAsync(3000);
  expect(vault.write).toHaveBeenCalled();
  sockets[1].welcome();
  await vi.advanceTimersByTimeAsync(0);
  sockets[1].sendFrame("revocation");
  expect(provider.status.connection).toBe("error");
  provider.stop();
});
it("refuses insecure storage, cancelled and expired sign-in", async () => {
  const blocked = setup("", false);
  blocked.provider.authorize();
  await vi.advanceTimersByTimeAsync(1);
  expect(blocked.provider.status.connection).toBe("error");
  expect(blocked.open).not.toHaveBeenCalled();
  const { provider, api } = setup();
  provider.authorize();
  await vi.advanceTimersByTimeAsync(10);
  provider.disconnect();
  await vi.advanceTimersByTimeAsync(3000);
  expect(api).toHaveBeenCalledOnce();
  api.mockResolvedValueOnce(response({}, 400));
  provider.authorize();
  await vi.advanceTimersByTimeAsync(10);
  expect(provider.status.connection).toBe("error");
});
it("rejects wrong accounts and reports partial subscription errors", async () => {
  const { provider, api, sockets } = setup();
  provider.authorize();
  await vi.advanceTimersByTimeAsync(10);
  api
    .mockResolvedValueOnce(response(access))
    .mockResolvedValueOnce(response({ ...validate, client_id: "other" }));
  await vi.advanceTimersByTimeAsync(2100);
  expect(provider.status.connection).toBe("error");
  expect(sockets).toHaveLength(0);
  provider.authorize();
  await vi.advanceTimersByTimeAsync(2100);
  api.mockResolvedValueOnce(response({}, 403));
  sockets[0].welcome();
  await vi.advanceTimersByTimeAsync(0);
  expect(provider.status.message).toContain("channel.follow");
  provider.stop();
});

it("backs off on transient EventSub errors and rejects foreign migration URLs", async () => {
  const { provider, api, sockets } = setup(JSON.stringify(access));
  await vi.advanceTimersByTimeAsync(1);
  api.mockResolvedValueOnce(response({}, 429));
  sockets[0].welcome();
  await vi.advanceTimersByTimeAsync(1200);
  expect(sockets).toHaveLength(2);
  sockets[1].welcome();
  await vi.advanceTimersByTimeAsync(1);
  sockets[1].emit("message", "{");
  sockets[1].emit("message", "{}");
  sockets[1].sendFrame("session_reconnect", {
    reconnect_url: "wss://example.org/ws",
  });
  expect(provider.status.connection).toBe("loading");
  await vi.advanceTimersByTimeAsync(1200);
  sockets[2].emit("error", Error("offline"));
  expect(provider.status.connection).toBe("loading");
  provider.stop();
});
it("handles declined, expired and rate-limited device codes", async () => {
  const { provider, api } = setup();
  provider.authorize();
  await vi.advanceTimersByTimeAsync(1);
  api
    .mockResolvedValueOnce(response({ message: "slow_down" }, 400))
    .mockResolvedValueOnce(response({ message: "denied" }, 400));
  await vi.advanceTimersByTimeAsync(5000);
  expect(provider.status.connection).toBe("loading");
  await vi.advanceTimersByTimeAsync(5000);
  expect(provider.status.connection).toBe("error");
  api.mockResolvedValueOnce(
    response({
      device_code: "abc",
      user_code: "ABC",
      verification_uri: "https://www.twitch.tv/activate",
      expires_in: 1,
      interval: 2,
    }),
  );
  provider.authorize();
  await vi.advanceTimersByTimeAsync(2100);
  expect(provider.status.message).toMatch(/expired/);
  provider.stop();
});
it("handles absent credentials, inaccessible storage and failed token rotation", async () => {
  const denied = setup("bad", false);
  expect(denied.provider.status.connection).toBe("error");
  const { provider, api, sockets } = setup(JSON.stringify(access));
  await vi.advanceTimersByTimeAsync(1);
  api
    .mockResolvedValueOnce(response({}, 401))
    .mockResolvedValueOnce(response({}, 400));
  sockets[0].close();
  await vi.advanceTimersByTimeAsync(1100);
  expect(provider.status.connection).toBe("error");
  provider.stop();
});
it("refreshes before expiry without interrupting an active session", async () => {
  const { provider, api, sockets } = setup();
  provider.authorize();
  await vi.advanceTimersByTimeAsync(50);
  api
    .mockResolvedValueOnce(response(access))
    .mockResolvedValueOnce(response({ ...validate, expires_in: 65 }));
  await vi.advanceTimersByTimeAsync(2000);
  sockets[0].welcome();
  await vi.advanceTimersByTimeAsync(5500);
  expect(api.mock.calls.filter(([url]) => url.endsWith("/token"))).toHaveLength(
    2,
  );
  expect(sockets).toHaveLength(1);
  expect(provider.status.connection).toBe("connected");
  provider.stop();
});

it("keeps the activation code and polling when the system browser fails to open", async () => {
  const { provider, open, api, vault } = setup();
  open.mockRejectedValueOnce(Error("no browser"));
  provider.authorize();
  await vi.advanceTimersByTimeAsync(0);
  expect(provider.status).toMatchObject({
    connection: "loading",
    code: "ABCDEF",
    message: expect.stringContaining("The browser did not open."),
  });
  await provider.openActivation();
  expect(open).toHaveBeenLastCalledWith(
    "https://www.twitch.tv/activate?device-code=ABCDEF",
  );
  expect(api).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(2100);
  expect(vault.write).toHaveBeenCalledOnce();
  expect(provider.status.code).toBeUndefined();
  provider.stop();
});

it("reports a rejected client before opening a browser", async () => {
  const { provider, open, api } = setup();
  api.mockResolvedValueOnce(response({ message: "invalid client" }, 400));
  provider.authorize();
  await vi.advanceTimersByTimeAsync(0);
  expect(provider.status).toMatchObject({
    connection: "error",
    message: expect.stringContaining("Client ID and Public client type"),
  });
  expect(open).not.toHaveBeenCalled();
});

it("shares the authorized socket, restores chat subscriptions and keeps old activity permissions valid", async () => {
  const { provider, api, sockets, emit } = setup();
  const chat = new TwitchChatProvider(provider);
  const onChat = vi.fn();
  chat.subscribe(onChat);
  chat.connect();
  provider.authorize();
  await vi.advanceTimersByTimeAsync(1);
  expect(String(api.mock.calls[0][1]?.body)).toContain("user%3Aread%3Achat");
  const withChat = { ...validate, scopes: [...scopes, chatScope] };
  api
    .mockResolvedValueOnce(response(access))
    .mockResolvedValueOnce(response(withChat));
  await vi.advanceTimersByTimeAsync(2100);
  sockets[0].welcome();
  await vi.advanceTimersByTimeAsync(0);
  const requests = () =>
    api.mock.calls
      .filter(([url]) => url.endsWith("/subscriptions"))
      .map(([, options]) => JSON.parse(String(options?.body)))
      .filter((r) => r.type.startsWith("channel.chat."));
  expect(requests()).toHaveLength(4);
  expect(requests()[0]).toMatchObject({
    condition: { user_id: "123", broadcaster_user_id: "123" },
    transport: { session_id: "s" },
    version: "1",
  });
  expect(chat.status).toBe("connected");
  const payload = JSON.stringify(
    packet("channel.chat.message", {
      broadcaster_user_id: "123",
      message_id: "message-1",
      chatter_user_login: "sky",
      chatter_user_id: "7",
      message: { text: "Hello" },
    }),
  );
  sockets[0].emit("message", payload);
  sockets[0].emit("message", payload);
  expect(onChat).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ type: "message" }),
  );
  expect(emit).not.toHaveBeenCalled();
  api.mockResolvedValueOnce(response(withChat));
  sockets[0].close();
  await vi.advanceTimersByTimeAsync(1200);
  sockets[1].welcome();
  await vi.advanceTimersByTimeAsync(1);
  expect(requests()).toHaveLength(8);
  expect(chat.status).toBe("connected");
  sockets[1].close();
  await vi.advanceTimersByTimeAsync(1200);
  sockets[2].welcome();
  await vi.advanceTimersByTimeAsync(1);
  expect(provider.status).toMatchObject({
    connection: "connected",
    chat: false,
  });
  expect(requests()).toHaveLength(8);
  chat.disconnect();
  provider.stop();
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["rejected", "revoked"])(
  "stops relaying Twitch chat when message deletion is %s",
  async (scenario) => {
    const { provider, api, sockets, emit } = setup();
    const onChat = vi.fn();
    provider.chat.subscribe(onChat);
    provider.authorize();
    await vi.advanceTimersByTimeAsync(1);
    api
      .mockResolvedValueOnce(response(access))
      .mockResolvedValueOnce(
        response({ ...validate, scopes: [...scopes, chatScope] }),
      );
    await vi.advanceTimersByTimeAsync(2100);
    await vi.advanceTimersByTimeAsync(1);
    if (scenario === "rejected") {
      const request = api.getMockImplementation()!;
      api.mockImplementation((url, options) =>
        url.endsWith("/subscriptions") &&
        JSON.parse(String(options?.body)).type === "channel.chat.message_delete"
          ? Promise.resolve(response({}, 403))
          : request(url, options),
      );
    }
    const socket = sockets[0];
    socket.welcome();
    await vi.advanceTimersByTimeAsync(1);
    if (scenario === "revoked") {
      expect(provider.status.chat).toBe(true);
      socket.emit(
        "message",
        JSON.stringify({
          metadata: {
            message_type: "revocation",
            subscription_type: "channel.chat.message_delete",
          },
          payload: {},
        }),
      );
      expect(onChat).toHaveBeenCalledExactlyOnceWith({ type: "clear" });
      onChat.mockClear();
    }
    socket.emit(
      "message",
      JSON.stringify(
        packet("channel.chat.message", {
          broadcaster_user_id: "123",
          message_id: "message-1",
          chatter_user_login: "sky",
          chatter_user_id: "7",
          message: { text: "Hello" },
        }),
      ),
    );
    const follow = packet("channel.follow", { user_login: "sky" });
    follow.metadata.message_id = "follow";
    socket.emit("message", JSON.stringify(follow));
    expect(onChat).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledOnce();
    expect(provider.status).toMatchObject({
      connection: "connected",
      chat: false,
    });
    provider.stop();
  },
);
