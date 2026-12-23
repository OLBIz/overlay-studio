import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { accepts, ChatFeed, groupMessages } from "../shared/chatFeed";
import {
  chatDefaults as config,
  chatSchema,
  chatSnapshot,
  type ChatMessage,
} from "../shared/chat";
import { MockChatProvider, sampleMessage } from "../providers/mockChat";
import { badgeImages, normalizeChat } from "../providers/twitchChat";
import { action, dataSchema, initial, makeItem } from "../shared/model";
import { ChatSessions } from "../desktop/chat";
import { OverlayServer } from "../server/http";
import { WebSocket } from "ws";
import { once } from "node:events";
import { join } from "node:path";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
const post = (feed: ChatFeed, ...messages: ChatMessage[]) => {
  for (const message of messages) feed.receive({ type: "message", message });
  vi.advanceTimersByTime(45);
};
it("checks config, legacy profiles and validated editor actions", () => {
  const data = initial();
  expect(dataSchema.parse(data)).toEqual(data);
  const a = makeItem("Chat", "chat"),
    b = makeItem("Chat", "chat");
  a.config.limit = 1;
  expect(b.config.limit).toBe(12);
  expect(a.id).not.toBe(b.id);
  const profile = dataSchema.parse({
    ...data,
    items: [{ ...a, config: { width: 480 } }],
  });
  expect(profile.items[0].config).toEqual({ ...config, width: 480 });
  expect(
    dataSchema.parse({
      ...data,
      items: [...data.items, makeItem("Alerts", "activity"), a, b],
    }).items,
  ).toHaveLength(4);
  expect(chatSchema.safeParse({ ...config, accent: "url(x)" }).success).toBe(
    false,
  );
  expect(
    action.safeParse({ type: "chatPin", id: a.id, messageId: null }).success,
  ).toBe(true);
  for (const scenario of ["Load test", "<img>"])
    expect(
      action.safeParse({ type: "chatTest", id: a.id, scenario, text: "" })
        .success,
    ).toBe(false);
});
it("filters before grouping and hype, deduplicates messages and suppresses repeats per sender", () => {
  const c = {
    ...config,
    links: true,
    blocked: "alpha, слово",
    ignored: "sora",
    maxLength: 22,
    repeats: true,
    hypeMin: 2,
  };
  for (const text of [
    "!test",
    "/mod",
    "https://t.co/a",
    "example.org",
    "СЛОВО",
    "ALPHA",
    "x".repeat(23),
  ])
    expect(accepts(c, sampleMessage(0, text))).toBe(false);
  expect(accepts(c, { ...sampleMessage(0, "ok"), username: "NightBot" })).toBe(
    false,
  );
  const feed = new ChatFeed(c);
  const m = sampleMessage(0, "🔥");
  post(feed, m, m, sampleMessage(0, "🔥"), sampleMessage(1, "🔥"));
  expect(feed.snapshot().messages).toEqual([m]);
  expect(feed.snapshot().hype).toBeNull();
  post(feed, sampleMessage(2, "🔥"));
  expect(feed.snapshot().hype).toMatchObject({ count: 2, viewers: 2 });
  expect(feed.snapshot().messages).toEqual([]);
  feed.dispose();
});
it("groups only consecutive messages in the same channel, provider, time window and size cap", () => {
  const a = sampleMessage(0, "one"),
    b = sampleMessage(0, "two");
  const groups = groupMessages(
    [
      a,
      b,
      a,
      { ...a, channelId: "other" },
      a,
      { ...a, provider: "twitch" },
      sampleMessage(2, "hello"),
      a,
      { ...a, timestamp: a.timestamp + 5001 },
    ],
    { ...config, groupLimit: 2 },
  );
  expect(groups.map((g) => g.length)).toEqual([2, 1, 1, 1, 1, 1, 1, 1]);
  expect(groupMessages([a, b], { ...config, grouping: false })).toHaveLength(2);
});
it("removes individual messages, pins, timeouts and late deliveries immediately", () => {
  const feed = new ChatFeed(config);
  const a = sampleMessage(0, "hello"),
    b = sampleMessage(0, "world"),
    other = sampleMessage(1, "test");
  post(feed, a, b, other);
  feed.receive({ type: "spotlight", id: b.id });
  expect(feed.snapshot().pinned).toEqual(b);
  feed.receive({ type: "remove", id: b.id });
  expect(feed.snapshot().pinned).toBeNull();
  expect(feed.snapshot().messages).toEqual([a, other]);
  feed.receive({ type: "spotlight", id: a.id });
  feed.receive({ type: "removeUser", userId: a.userId });
  expect(feed.snapshot().messages).toEqual([other]);
  expect(feed.snapshot().pinned).toBeNull();
  feed.receive({ type: "clear" });
  const late = sampleMessage(2, "late");
  feed.receive({ type: "remove", id: late.id });
  post(feed, b, other, late);
  expect(feed.snapshot().messages).toHaveLength(0);
  feed.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("counts distinct viewers and messages separately, discounts moderation and enforces cooldown", () => {
  const feed = new ChatFeed({
    ...config,
    hypeMin: 2,
    hypeWindow: 1,
    hypeDuration: 2,
    cooldown: 3,
  });
  const fire = (n: number) => sampleMessage(n, "🔥");
  post(feed, fire(1));
  vi.advanceTimersByTime(1100);
  post(feed, fire(2), fire(2));
  expect(feed.snapshot().hype).toBeNull();
  const third = fire(3);
  post(feed, third, fire(4));
  expect(feed.snapshot().hype).toMatchObject({ count: 4, viewers: 3 });
  feed.receive({ type: "remove", id: third.id });
  expect(feed.snapshot().hype).toMatchObject({ count: 3, viewers: 2 });
  feed.receive({ type: "removeUser", userId: fire(2).userId });
  expect(feed.snapshot().hype).toBeNull();
  post(feed, fire(5), fire(6));
  expect(feed.snapshot().hype).toBeNull();
  vi.advanceTimersByTime(5000);
  post(feed, fire(5), fire(6));
  expect(feed.snapshot().hype?.count).toBe(2);
  vi.advanceTimersByTime(2050);
  expect(feed.snapshot().hype).toBeNull();
  expect(feed.snapshot().messages).toHaveLength(3);
  feed.dispose();
});
it("batches bursts, keeps recent messages bounded and expires idle, pin and display timers", () => {
  const feed = new ChatFeed({
    ...config,
    limit: 8,
    idle: 2,
    lifetime: 4,
    spotDuration: 3,
  });
  const render = vi.fn();
  const off = feed.subscribe(render);
  post(
    feed,
    ...Array.from({ length: 1000 }, (_, i) => sampleMessage(i, "text")),
  );
  expect(feed.snapshot().messages).toHaveLength(8);
  expect(feed.snapshot().busy).toBe(true);
  expect(render.mock.calls.length).toBeLessThanOrEqual(2);
  feed.receive({ type: "spotlight", id: feed.snapshot().messages[0].id });
  vi.advanceTimersByTime(2500);
  expect(feed.snapshot().hidden).toBe(false);
  vi.advanceTimersByTime(550);
  expect(feed.snapshot()).toMatchObject({
    busy: false,
    pinned: null,
    hidden: true,
  });
  vi.advanceTimersByTime(1000);
  expect(feed.snapshot().messages).toEqual([]);
  off();
  feed.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("deletes the visible test message when a later Hype batch has expired", () => {
  const feed = new ChatFeed({ ...config, hypeMin: 2, hypeDuration: 1 });
  const visible = sampleMessage(0, "Test");
  post(feed, visible, sampleMessage(1, "🔥"), sampleMessage(2, "🔥"));
  vi.advanceTimersByTime(1100);
  expect(feed.snapshot().messages).toEqual([visible]);
  feed.deleteLastTest();
  expect(feed.snapshot().messages).toEqual([]);
  feed.dispose();
});
it("normalizes Twitch metadata, scopes channels, restricts emote and badge assets and maps moderation", () => {
  const image = crypto.randomUUID();
  const images = badgeImages({
    data: [
      {
        set_id: "moderator",
        versions: [
          {
            id: "1",
            image_url_2x:
              "https://static-cdn.jtvnw.net/badges/v1/" + image + "/2",
          },
          { id: "2", image_url_2x: "https://example.org/badge" },
        ],
      },
    ],
  });
  expect(images.size).toBe(1);
  const event = {
    broadcaster_user_id: "123",
    chatter_user_id: "7",
    chatter_user_login: "sky",
    chatter_user_name: "Sky",
    message_id: "m",
    badges: [{ set_id: "moderator", id: "1" }],
    message: {
      text: "Hello Kappa",
      fragments: [{ text: "Hello " }, { text: "Kappa", emote: { id: "25" } }],
    },
  };
  const packet = (type: string, data: object = event) => ({
    metadata: {
      subscription_type: "channel.chat." + type,
      message_id: "transport",
      message_type: "notification",
      message_timestamp: new Date().toISOString(),
    },
    payload: { event: data },
  });
  expect(normalizeChat(packet("message"), "123", images)).toMatchObject({
    type: "message",
    message: {
      id: "m",
      channelId: "123",
      userId: "7",
      displayName: "Sky",
      roles: ["moderator"],
      badges: [{ image }],
      fragments: [{ text: "Hello " }, { emote: "25" }],
    },
  });
  expect(normalizeChat(packet("message"), "456")).toBeUndefined();
  expect(
    normalizeChat(packet("message", { ...event, color: "javascript:" }), "123"),
  ).toBeUndefined();
  expect(normalizeChat(packet("clear"), "123")).toEqual({ type: "clear" });
  expect(
    normalizeChat(
      packet("clear_user_messages", { ...event, target_user_id: "7" }),
      "123",
    ),
  ).toEqual({ type: "removeUser", userId: "7" });
  expect(normalizeChat(packet("message_delete"), "123")).toEqual({
    type: "remove",
    id: "m",
  });
});
it("runs isolated offline scenarios and stops pending work on disconnect", () => {
  const provider = new MockChatProvider(),
    feed = new ChatFeed(config);
  const off = provider.subscribe(feed.receive);
  provider.connect();
  for (const key of [
    "Message",
    "VIP",
    "Moderator",
    "Cyrillic",
    "Long message",
    "Emotes",
    "Smart Grouping",
    "Spotlight Mode",
    "Hype Mode",
    "Load test",
  ] as const) {
    feed.receive({ type: "clear" });
    provider.run(key, config, "Привет", true);
    vi.advanceTimersByTime(1100);
    const frame = feed.snapshot();
    expect(
      chatSnapshot.parse({
        kind: "chat",
        type: "snapshot",
        config,
        enabled: true,
        frame,
      }).frame,
    ).toEqual(frame);
    if (key === "Spotlight Mode") expect(frame.pinned).toBeTruthy();
    else if (key === "Hype Mode") expect(frame.hype?.count).toBe(8);
    else expect(frame.messages.length).toBeGreaterThan(0);
  }
  provider.disconnect();
  off();
  feed.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("reconnects to isolated current snapshots without credentials, filtered words or stale pins", async () => {
  vi.useRealTimers();
  const data = initial(),
    a = makeItem("a", "chat"),
    b = makeItem("b", "chat");
  a.config.blocked = "secret-word";
  b.config.ignored = "luna";
  data.items.push(a, b);
  data.twitchClientId = "localClientID";
  const source = new MockChatProvider();
  const chats: ChatSessions = new ChatSessions(source, (id) =>
    server.publish(false, id),
  );
  chats.sync(data.items);
  const server: OverlayServer = new OverlayServer(
    () => data,
    () => {
      throw Error("unexpected music");
    },
    join(process.cwd(), "dist/ui"),
    () => {},
    undefined,
    undefined,
    chats.snapshot,
  );
  const origin = "http://127.0.0.1:" + (await server.listen(0));
  const snapshot = async (id: string) => {
    const socket = new WebSocket(origin.replace("http:", "ws:") + "/ws/" + id, {
      origin,
    });
    const [body] = await once(socket, "message");
    socket.close();
    expect(String(body)).not.toMatch(/secret-word|localClientID/);
    return chatSnapshot.parse(JSON.parse(String(body)));
  };
  try {
    const m = sampleMessage(0, "message");
    source.emit({ type: "message", message: m });
    chats.handle({ type: "chatPin", id: a.id, messageId: m.id }, false);
    expect((await snapshot(a.id)).frame.pinned).toEqual(m);
    expect((await snapshot(b.id)).frame.messages).toEqual([]);
    source.emit({ type: "remove", id: m.id });
    expect((await snapshot(a.id)).frame).toMatchObject({
      pinned: null,
      messages: [],
    });
    chats.sync([b]);
    expect(chats.snapshot(a.id).messages).toEqual([]);
  } finally {
    chats.dispose();
    await server.close();
  }
});
