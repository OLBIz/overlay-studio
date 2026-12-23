import { z } from "zod";

export const eventTypes = [
  "follower",
  "subscriber",
  "resub",
  "gift",
  "donation",
  "raid",
  "bits",
] as const;
export type EventType = (typeof eventTypes)[number];
export const scenarios = [
  ...eventTypes,
  "combo",
  "queue",
  "long",
  "subscriptions",
  "load",
  "error",
] as const;
export type Scenario = (typeof scenarios)[number];
const text = z.string().trim().min(1).max(128);
const count = z.int().nonnegative();
export const eventSchema = z.strictObject({
  id: text,
  provider: text,
  type: z.enum(eventTypes),
  username: text,
  displayName: text.optional(),
  amount: z.number().nonnegative().optional(),
  currency: z.string().max(12).optional(),
  months: count.optional(),
  viewers: count.optional(),
  count: count.optional(),
  timestamp: count,
  metadata: z
    .record(
      z.string().max(48),
      z.union([z.string().max(256), z.number(), z.boolean()]),
    )
    .optional(),
});
export type StreamEvent = z.infer<typeof eventSchema>;
export interface StreamEventProvider {
  readonly id: string;
  start(emit: (event: StreamEvent) => void, status: () => void): void;
  stop(): void;
}
export const activityMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("event"), event: eventSchema }),
  z.strictObject({ type: z.literal("skip") }),
  z.strictObject({ type: z.literal("clear") }),
]);
export type ActivityMessage = z.infer<typeof activityMessage>;
const hex = z.string().regex(/^#[0-9a-f]{6}$/i),
  unit = z.number().min(0).max(1);
export const soundFile = z.string().regex(/^[a-f0-9]{64}\.(mp3|wav|ogg)$/);
export const tones = ["Chime", "Bloom", "Pulse", "Silent"] as const;
const rule = z.strictObject({
  enabled: z.boolean(),
  priority: z.int().min(0).max(9),
  color: hex,
  label: z.string().max(60),
  description: z.string().max(180),
  combo: z.boolean(),
  sound: z.union([z.enum(tones), soundFile]),
});
export const presets = ["Island", "Glass", "Minimal", "Terminal"] as const;
export const activitySchema = z.strictObject({
  preset: z.enum(presets),
  width: z.int().min(260).max(620),
  height: z.int().min(76).max(160),
  scale: z.number().min(0.5).max(2),
  background: hex,
  opacity: unit,
  border: hex,
  radius: z.int().min(0).max(48),
  terminalColor: hex,
  font: z.enum(["Inter", "Segoe UI", "Georgia", "Consolas"]),
  fontSize: z.int().min(14).max(26),
  iconSize: z.int().min(16).max(40),
  label: z.boolean(),
  username: z.boolean(),
  description: z.boolean(),
  progress: z.boolean(),
  events: z.record(z.enum(eventTypes), rule),
  minDonation: z.number().min(0).max(10000000),
  queueLimit: z.int().min(1).max(500),
  speed: z.number().min(0.5).max(2),
  enter: z.enum(["Expand", "Fade", "Slide"]),
  exit: z.enum(["Collapse", "Fade", "Slide"]),
  duration: z.number().min(1).max(30),
  delay: z.number().min(0).max(5),
  idle: z.enum(["Collapse", "Hide"]),
  iconMotion: z.boolean(),
  progressMotion: z.boolean(),
  reduced: z.boolean(),
  combo: z.boolean(),
  comboWindow: z.number().min(0.5).max(15),
  comboMin: z.int().min(2).max(10),
  comboMax: z.number().min(2).max(90),
  comboMessage: z.string().max(180),
  sound: z.boolean(),
  volume: unit,
});
export type ActivityConfig = z.infer<typeof activitySchema>;
function eventRule(
  label: string,
  description: string,
  color: string,
  priority: number,
  combo: boolean,
  sound: (typeof tones)[number],
) {
  return { enabled: true, label, description, color, priority, combo, sound };
}
export const activityDefaults: ActivityConfig = {
  preset: "Island",
  width: 340,
  height: 88,
  scale: 1,
  background: "#141419",
  opacity: 1,
  border: "#ffffff",
  radius: 30,
  terminalColor: "#9DEDC0",
  font: "Inter",
  fontSize: 19,
  iconSize: 25,
  label: true,
  username: true,
  description: true,
  progress: true,
  events: {
    follower: eventRule(
      "New follower",
      "Just followed",
      "#B9A5FF",
      1,
      true,
      "Chime",
    ),
    subscriber: eventRule(
      "New subscriber",
      "Just subscribed",
      "#F2C879",
      3,
      true,
      "Bloom",
    ),
    resub: eventRule(
      "Resubscription",
      "Subscribed for {months} months",
      "#E9A8F2",
      3,
      true,
      "Bloom",
    ),
    gift: eventRule(
      "Gift subscription",
      "Gifted {count} subscriptions",
      "#F2A8C4",
      4,
      true,
      "Chime",
    ),
    donation: eventRule(
      "Donation",
      "Donated {amount} {currency}",
      "#78DCB1",
      5,
      false,
      "Bloom",
    ),
    raid: eventRule(
      "Incoming raid",
      "Joined with {viewers} viewers",
      "#8FBAFF",
      6,
      false,
      "Pulse",
    ),
    bits: eventRule(
      "Bits",
      "Cheered {amount} Bits",
      "#A78BFA",
      4,
      false,
      "Pulse",
    ),
  },
  minDonation: 0,
  queueLimit: 50,
  speed: 1,
  enter: "Expand",
  exit: "Collapse",
  duration: 5,
  delay: 0.4,
  idle: "Collapse",
  iconMotion: true,
  progressMotion: true,
  reduced: false,
  combo: true,
  comboWindow: 3,
  comboMin: 2,
  comboMax: 15,
  comboMessage: "The community is growing",
  sound: false,
  volume: 0.45,
};
export const activityDefinition = {
  id: "activity",
  name: "Stream Activity",
  category: "Alerts",
  version: 1,
  description:
    "Animated stream alerts with dynamic transitions, customizable styles and intelligent event combos.",
  defaults: activityDefaults,
  schema: activitySchema,
} as const;
export function formatMessage(template: string, event: StreamEvent) {
  return template.replace(
    /\{(username|amount|currency|months|viewers|count)\}/g,
    (
      _,
      key: "username" | "amount" | "currency" | "months" | "viewers" | "count",
    ) => String(event[key] ?? ""),
  );
}
export function activitySize(c: ActivityConfig) {
  return {
    width: Math.ceil(c.width * c.scale),
    height: Math.ceil(c.height * c.scale),
  };
}
export const twitchClientIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9]{10,64}$/);
export const twitchActivationPage = "https://www.twitch.tv/activate";
export const twitchDeveloperConsole = "https://dev.twitch.tv/console/apps";
export type TwitchStatus = {
  chat?: boolean;
  connection: "connected" | "disconnected" | "loading" | "error";
  message: string;
  login?: string;
  code?: string;
};
