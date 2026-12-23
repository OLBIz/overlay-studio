import { z } from "zod";

const id = z.string().min(1).max(128);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
export const roles = ["broadcaster", "moderator", "vip", "subscriber"] as const;
export type Role = (typeof roles)[number];
export const chatMessage = z.strictObject({
  id,
  channelId: id,
  userId: id,
  username: id,
  displayName: id,
  badges: z
    .array(z.strictObject({ set: id, version: id, image: z.uuid().optional() }))
    .max(12),
  provider: z.enum(["twitch", "demo"]),
  timestamp: z.int().nonnegative(),
  text: z.string().min(1).max(2000),
  fragments: z
    .array(
      z.strictObject({
        text: z.string().max(2000),
        emote: z
          .string()
          .regex(/^[a-zA-Z0-9_-]{1,128}$/)
          .optional(),
      }),
    )
    .max(500)
    .optional(),
  color: hex.optional(),
  roles: z.array(z.enum(roles)).max(4),
  reply: id.optional(),
  bits: z.int().positive().optional(),
});
export type ChatMessage = z.infer<typeof chatMessage>;
export const chatEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("message"), message: chatMessage }),
  z.strictObject({ type: z.literal("remove"), id }),
  z.strictObject({ type: z.literal("removeUser"), userId: id }),
  z.strictObject({ type: z.literal("clear") }),
  z.strictObject({ type: z.literal("spotlight"), id: id.nullable() }),
]);
export type ChatEvent = z.infer<typeof chatEvent>;
export const chatPresets = ["Bubble", "Glass", "Minimal", "Terminal"] as const;
export const chatSchema = z.strictObject({
  preset: z.enum(chatPresets),
  width: z.int().min(240).max(900),
  height: z.int().min(160).max(1200),
  scale: z.number().min(0.5).max(2),
  background: hex,
  accent: hex,
  text: hex,
  opacity: z.number().min(0).max(1),
  radius: z.int().min(0).max(40),
  font: z.enum(["Inter", "Segoe UI", "Georgia", "Consolas"]),
  fontSize: z.int().min(12).max(36),
  border: hex,
  borderOpacity: z.number().min(0).max(1),
  shadow: z.boolean(),
  secondary: hex,
  padding: z.int().min(2).max(32),
  badgeSize: z.int().min(10).max(36),
  emoteSize: z.int().min(14).max(64),
  direction: z.enum(["Up", "Down"]),
  align: z.enum(["Left", "Center", "Right"]),
  username: z.boolean(),
  gap: z.int().min(0).max(24),
  badges: z.boolean(),
  avatars: z.boolean(),
  timestamps: z.boolean(),
  colors: z.boolean(),
  emotes: z.boolean(),
  limit: z.int().min(1).max(50),
  lifetime: z.int().min(0).max(300),
  grouping: z.boolean(),
  groupWindow: z.int().min(1).max(60),
  groupLimit: z.int().min(2).max(10),
  hype: z.boolean(),
  hypeWindow: z.int().min(1).max(30),
  hypeMin: z.int().min(2).max(50),
  hypeDuration: z.int().min(1).max(60),
  spotlight: z.boolean(),
  spotDuration: z.int().min(2).max(60),
  spotMods: z.boolean(),
  spotVip: z.boolean(),
  reactions: z.string().max(500),
  cooldown: z.int().min(0).max(120),
  repeats: z.boolean(),
  maxLength: z.int().min(10).max(2000),
  idle: z.int().min(0).max(300),
  typewriter: z.boolean(),
  pop: z.boolean(),
  exit: z.enum(["Fade", "Slide", "None"]),
  commands: z.boolean(),
  bots: z.boolean(),
  links: z.boolean(),
  ignored: z.string().max(500),
  blocked: z.string().max(500),
  motion: z.enum(["Slide", "Fade", "Spring", "None"]),
  speed: z.number().min(0.5).max(2),
  reduced: z.boolean(),
});
export type ChatConfig = z.infer<typeof chatSchema>;
export const chatDefaults: ChatConfig = {
  preset: "Bubble",
  width: 400,
  height: 600,
  scale: 1,
  background: "#141419",
  accent: "#C4B5FD",
  text: "#F4F4F5",
  opacity: 1,
  radius: 14,
  border: "#ffffff",
  borderOpacity: 0.1,
  shadow: true,
  secondary: "#92929E",
  padding: 12,
  badgeSize: 16,
  emoteSize: 28,
  direction: "Up",
  align: "Left",
  username: true,
  font: "Inter",
  fontSize: 18,
  gap: 9,
  badges: true,
  avatars: false,
  timestamps: false,
  colors: true,
  emotes: true,
  limit: 12,
  lifetime: 45,
  grouping: true,
  groupWindow: 5,
  groupLimit: 4,
  hype: true,
  hypeWindow: 5,
  hypeMin: 4,
  hypeDuration: 6,
  spotlight: true,
  spotDuration: 8,
  spotMods: false,
  spotVip: true,
  reactions: "🔥, ❤️, 💜, GG, W, Kappa, PogChamp",
  cooldown: 5,
  repeats: false,
  maxLength: 500,
  idle: 0,
  typewriter: false,
  pop: true,
  exit: "Fade",
  commands: true,
  bots: true,
  links: false,
  ignored: "",
  blocked: "",
  motion: "Spring",
  speed: 1,
  reduced: false,
};
export const chatDefinition = {
  id: "chat",
  name: "Stream Chat",
  category: "Chat",
  version: 1,
  description:
    "Live Twitch chat with grouped messages, Hype Mode and Spotlight.",
  schema: chatSchema,
  defaults: chatDefaults,
} as const;
export const chatScenarios = [
  "Message",
  "Smart Grouping",
  "Hype Mode",
  "Spotlight Mode",
  "Long message",
  "Cyrillic",
  "Emotes",
  "VIP",
  "Moderator",
  "Load test",
] as const;
export type ChatScenario = (typeof chatScenarios)[number];
export const chatFrame = z.strictObject({
  messages: z.array(chatMessage).max(50),
  pinned: chatMessage.nullable(),
  hype: z
    .strictObject({
      id,
      provider: z.enum(["demo", "twitch"]),
      reaction: id,
      count: z.int().positive(),
      viewers: z.int().positive(),
      emote: id.regex(/^[a-zA-Z0-9_-]+$/).optional(),
    })
    .nullable(),
  busy: z.boolean(),
  hidden: z.boolean(),
  moderation: z.int().nonnegative(),
});
export type ChatFrame = z.infer<typeof chatFrame>;
export const chatSnapshot = z.strictObject({
  kind: z.literal("chat"),
  type: z.literal("snapshot"),
  enabled: z.boolean(),
  config: chatSchema,
  frame: chatFrame,
});
export const chatSize = (c: ChatConfig) => ({
  width: Math.ceil(c.width * c.scale),
  height: Math.ceil(c.height * c.scale),
});
