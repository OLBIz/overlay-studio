import { z } from "zod";
import { ChatEvents, type ChatProvider } from "./chatProvider";
import type { TwitchProvider } from "./twitch";
import { chatMessage, type ChatEvent } from "../shared/chat";

export const chatTopics = [
  "channel.chat.message",
  "channel.chat.message_delete",
  "channel.chat.clear_user_messages",
  "channel.chat.clear",
] as const;
export const chatScope = "user:read:chat";
export class TwitchChatProvider extends ChatEvents implements ChatProvider {
  private off?: () => void;
  constructor(private twitch: TwitchProvider) {
    super();
  }
  get status() {
    if (!this.off) return "disconnected";
    const { connection, chat } = this.twitch.status;
    return connection === "connected" && !chat ? "error" : connection;
  }
  connect() {
    this.off ??= this.twitch.chat.subscribe(this.emit);
  }
  disconnect() {
    this.off?.();
    this.off = undefined;
  }
}
const badgeSets = z.object({
  data: z.array(
    z.object({
      set_id: z.string(),
      versions: z.array(z.object({ id: z.string(), image_url_2x: z.string() })),
    }),
  ),
});
export function badgeImages(raw: unknown) {
  const result = new Map<string, string>();
  const parsed = badgeSets.safeParse(raw);
  if (parsed.success)
    for (const set of parsed.data.data)
      for (const version of set.versions) {
        const asset = version.image_url_2x.match(
          /^https:\/\/static-cdn\.jtvnw\.net\/badges\/v1\/([a-f0-9-]+)\/2$/i,
        )?.[1];
        if (asset && z.uuid().safeParse(asset).success)
          result.set(set.set_id + "/" + version.id, asset);
      }
  return result;
}
const id = z.string().min(1).max(128);
const packet = z.object({
  metadata: z.object({
    message_type: z.literal("notification"),
    subscription_type: z.enum(chatTopics),
    message_id: id,
    message_timestamp: z.string(),
  }),
  payload: z.object({
    event: z.object({
      broadcaster_user_id: id,
      message_id: id.optional(),
      target_user_id: id.optional(),
      chatter_user_id: id.optional(),
      chatter_user_login: z.string().optional(),
      chatter_user_name: z.string().optional(),

      color: z.string().optional(),
      badges: z.array(z.object({ set_id: id, id })).optional(),

      message: z
        .object({
          text: z.string(),
          fragments: z
            .array(
              z.object({
                text: z.string(),
                emote: z.object({ id }).nullish(),
              }),
            )
            .optional(),
        })
        .optional(),
      reply: z.object({ parent_user_name: z.string() }).nullish(),
      cheer: z.object({ bits: z.int().positive() }).nullish(),
    }),
  }),
});

export function normalizeChat(
  raw: unknown,
  channelId: string,
  images = new Map<string, string>(),
): ChatEvent | undefined {
  const result = packet.safeParse(raw);
  if (!result.success) return;
  const {
    metadata,
    payload: { event },
  } = result.data;
  if (event.broadcaster_user_id !== channelId) return;
  switch (metadata.subscription_type) {
    case "channel.chat.clear":
      return { type: "clear" };
    case "channel.chat.clear_user_messages":
      if (event.target_user_id)
        return { type: "removeUser", userId: event.target_user_id };
      return;
    case "channel.chat.message_delete":
      if (event.message_id) return { type: "remove", id: event.message_id };
      return;
  }
  const badges = event.badges?.map((b) => b.set_id) ?? [];
  const message = chatMessage.safeParse({
    id: event.message_id,
    userId: event.chatter_user_id,
    channelId,
    username: event.chatter_user_login,
    badges: (event.badges ?? [])
      .slice(0, 12)
      .map(({ set_id, id }) => ({
        set: set_id,
        version: id,
        image: images.get(set_id + "/" + id),
      })),
    displayName: event.chatter_user_name || event.chatter_user_login,
    timestamp: Date.parse(metadata.message_timestamp),
    text: event.message?.text,
    fragments: event.message?.fragments?.map((part) => ({
      text: part.text,
      emote:
        part.emote?.id && /^[a-zA-Z0-9_-]+$/.test(part.emote.id)
          ? part.emote.id
          : undefined,
    })),
    color: event.color || undefined,
    roles: ["broadcaster", "moderator", "vip", "subscriber"].filter(
      (role) =>
        badges.includes(role) ||
        (role === "subscriber" && badges.includes("founder")),
    ),
    reply: event.reply?.parent_user_name,
    bits: event.cheer?.bits,

    provider: "twitch",
  });
  if (!message.success) return;
  const m = message.data;
  if (m.fragments && m.fragments.map((part) => part.text).join("") !== m.text)
    delete m.fragments;
  return { type: "message", message: m };
}
