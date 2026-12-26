import WebSocket from "ws";
import { z } from "zod";
import {
  eventSchema,
  twitchActivationPage,
  type StreamEvent,
  type StreamEventProvider,
  type TwitchStatus,
} from "../shared/activity";
import type { Vault } from "./spotify";
import {
  badgeImages,
  chatScope,
  chatTopics,
  normalizeChat,
} from "./twitchChat";
import { ChatEvents } from "./chatProvider";

const oauth = "https://id.twitch.tv/oauth2/";
const endpoint = "wss://eventsub.wss.twitch.tv/ws";
const isChatTopic = (type: string | undefined) =>
  !!type?.startsWith("channel.chat.");
export const scopes = [
  "moderator:read:followers",
  "channel:read:subscriptions",
  "bits:read",
];
const topics = {
  "channel.follow": "follower",
  "channel.subscribe": "subscriber",
  "channel.subscription.message": "resub",
  "channel.subscription.gift": "gift",
  "channel.raid": "raid",
  "channel.cheer": "bits",
} as const;
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
});
const account = z.object({
  user_id: z.string().regex(/^\d+$/),
  client_id: z.string(),
  login: z.string(),
  expires_in: z.number().nonnegative(),
  scopes: z.array(z.string()),
});
const deviceSchema = z.object({
  device_code: z.string(),
  user_code: z.string(),
  verification_uri: z.url(),
  interval: z.int().positive(),
  expires_in: z.int().positive(),
});
const notification = z.object({
  metadata: z.object({
    message_id: z.string(),
    message_timestamp: z.string(),
    subscription_type: z.enum(Object.keys(topics) as (keyof typeof topics)[]),
    message_type: z.literal("notification"),
  }),
  payload: z.object({
    event: z.object({
      user_login: z.string().nullish(),
      user_name: z.string().nullish(),
      is_anonymous: z.boolean().optional(),
      is_gift: z.boolean().optional(),
      from_broadcaster_user_login: z.string().optional(),
      from_broadcaster_user_name: z.string().optional(),
      cumulative_months: z.int().positive().optional(),
      viewers: z.int().nonnegative().optional(),
      total: z.int().positive().optional(),
      bits: z.int().positive().optional(),
    }),
  }),
});
export function normalizeTwitch(input: unknown): StreamEvent | undefined {
  const parsed = notification.safeParse(input);
  if (!parsed.success) return;
  const {
    metadata: m,
    payload: { event: e },
  } = parsed.data;
  const type = topics[m.subscription_type];
  if (
    (type === "subscriber" && e.is_gift) ||
    (type === "raid" && e.viewers === undefined) ||
    (type === "bits" && !e.bits) ||
    (type === "resub" && !e.cumulative_months) ||
    (type === "gift" && !e.total)
  )
    return;
  const raid = type === "raid";
  const result = eventSchema.safeParse({
    id: m.message_id,
    provider: "twitch",
    type,
    timestamp: Date.parse(m.message_timestamp),
    username: e.is_anonymous
      ? "Anonymous"
      : raid
        ? e.from_broadcaster_user_login
        : e.user_login,
    displayName: e.is_anonymous
      ? undefined
      : raid
        ? e.from_broadcaster_user_name
        : (e.user_name ?? undefined),
    viewers: e.viewers,
    amount: e.bits,
    months: e.cumulative_months,
    count: e.total,
  });
  return result.success ? result.data : undefined;
}
const envelope = z.object({
  metadata: z.object({
    message_type: z.string(),
    message_id: z.string().optional(),
    message_timestamp: z.string().optional(),
    subscription_type: z.string().optional(),
  }),
  payload: z.object({
    session: z
      .object({
        id: z.string().optional(),
        keepalive_timeout_seconds: z.number().positive().nullish(),
        reconnect_url: z.string().nullish(),
      })
      .optional(),
  }),
});
class AuthorizationError extends Error {}
const reconnect = "Sign in again to continue.";
type Timer = ReturnType<typeof setTimeout>;
export class TwitchProvider implements StreamEventProvider {
  readonly id = "twitch";
  status: TwitchStatus = { connection: "disconnected", message: "" };
  private emit?: (event: StreamEvent) => void;
  readonly chat = new ChatEvents();
  private badges = new Map<string, string>();
  private chatRevoked = false;
  private resetAt = 0;
  private notify?: () => void;
  private controller = new AbortController();
  private activationUrl?: string;
  private credentials?: z.infer<typeof tokenSchema>;
  private user?: z.infer<typeof account>;
  private socket?: WebSocket;
  private moving?: WebSocket;
  private timer?: Timer;
  private watchdog?: Timer;
  private validation?: Timer;
  private failures = 0;
  private seen = new Set<string>();
  constructor(
    private client: () => string,
    private vault: Vault,
    private open: (url: string) => Promise<void>,
    private connect = (url: string) =>
      new WebSocket(url, { handshakeTimeout: 10000, maxPayload: 128 * 1024 }),
  ) {}
  private set(
    connection: TwitchStatus["connection"],
    message = "",
    code?: string,
    chat = false,
  ) {
    if (this.status.chat && !chat) this.chat.emit({ type: "clear" });
    this.status = { connection, message, code, login: this.user?.login, chat };
    this.notify?.();
  }
  start(emit: (event: StreamEvent) => void, notify: () => void) {
    this.emit = emit;
    this.notify = notify;
    if (!this.client()) return;
    try {
      if (!this.vault.available()) throw Error();
      const stored = this.vault.read();
      if (!stored) {
        this.set("error", reconnect);
        return;
      }
      this.credentials = tokenSchema.parse(JSON.parse(stored));
      this.set("loading");
      void this.verify(this.controller.signal);
    } catch {
      this.set(
        "error",
        "Check your network and secure storage, then reconnect.",
      );
    }
  }
  private reset() {
    this.activationUrl = undefined;
    this.controller.abort();
    this.controller = new AbortController();
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    clearTimeout(this.validation);
    const current = this.socket,
      moving = this.moving;
    this.socket = undefined;
    this.moving = undefined;
    this.chatRevoked = false;
    current?.close();
    moving?.close();
  }
  stop() {
    this.reset();
    this.credentials = undefined;
    this.user = undefined;
    this.seen.clear();
    this.badges.clear();
  }
  disconnect() {
    this.stop();
    this.vault.remove();
    this.set("disconnected");
  }
  private failed(message: string) {
    this.stop();
    this.set("error", message);
  }
  private async request(
    signal: AbortSignal,
    url: string,
    options: RequestInit = {},
  ) {
    const response = await fetch(url, {
      ...options,
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      redirect: "error",
    });
    signal.throwIfAborted();
    return response;
  }
  private post(
    signal: AbortSignal,
    route: string,
    fields: Record<string, string>,
  ) {
    return this.request(signal, oauth + route, {
      method: "POST",
      body: new URLSearchParams({ client_id: this.client(), ...fields }),
    });
  }
  authorize() {
    this.stop();
    this.failures = 0;
    this.set("loading");
    const signal = this.controller.signal;
    void this.device(signal).catch((error: unknown) => {
      if (!signal.aborted)
        this.failed(
          error instanceof AuthorizationError
            ? error.message
            : "Check your Twitch Client ID and network.",
        );
    });
  }
  async openActivation() {
    await this.open(this.activationUrl ?? twitchActivationPage);
  }
  private async device(signal: AbortSignal) {
    if (!this.vault.available()) {
      this.failed("Secure storage is unavailable.");
      return;
    }
    this.vault.remove();
    const requested = [...scopes, chatScope].join(" ");
    const response = await this.post(signal, "device", {
      scopes: requested,
    });
    if (!response.ok && response.status < 500 && response.status !== 429) {
      throw new AuthorizationError(
        "Twitch rejected the request. Check the Client ID and Public client type.",
      );
    }
    const device = deviceSchema.parse(await response.json());
    signal.throwIfAborted();
    const url = new URL(device.verification_uri);
    if (
      url.origin !== "https://www.twitch.tv" ||
      !["/activate", "/activate/"].includes(url.pathname) ||
      url.username ||
      url.password
    )
      throw Error("Invalid Twitch activation URL");
    this.activationUrl = url.href;
    const expires = Date.now() + device.expires_in * 1000;
    this.set("loading", "Complete sign-in in your browser.", device.user_code);
    let interval = device.interval * 1000;
    const schedule = () => {
      if (!signal.aborted) this.timer = setTimeout(() => void poll(), interval);
    };
    const poll = async () => {
      if (Date.now() >= expires) {
        this.failed("Sign-in expired. Connect again.");
        return;
      }
      try {
        const result = await this.post(signal, "token", {
          device_code: device.device_code,
          scopes: requested,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        });
        const body = await result.json();
        signal.throwIfAborted();
        if (!result.ok) {
          if (body.message === "slow_down") interval += 5000;
          else if (
            body.message !== "authorization_pending" &&
            result.status < 500
          ) {
            this.failed("Authorization was denied.");
            return;
          }
          schedule();
          return;
        }
        this.persist(body);
        this.activationUrl = undefined;
        this.set("loading", "Verifying access…");
        void this.verify(signal);
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof AuthorizationError) this.failed(error.message);
        else schedule();
      }
    };
    schedule();
    void this.openActivation().catch(() => {
      if (!signal.aborted && this.status.code === device.user_code)
        this.set(
          "loading",
          "The browser did not open. Open the Twitch activation page and enter the code below.",
          device.user_code,
        );
    });
  }
  private persist(raw: unknown) {
    const tokens = tokenSchema.parse(raw);
    try {
      this.vault.write(JSON.stringify(tokens));
    } catch {
      throw new AuthorizationError("Secure storage is unavailable.");
    }
    this.credentials = tokens;
  }
  private async verify(signal: AbortSignal, refresh = false) {
    try {
      if (!this.credentials) return;
      const validate = () =>
        this.request(signal, oauth + "validate", {
          headers: { Authorization: "OAuth " + this.credentials!.access_token },
        });
      let result = refresh ? undefined : await validate();
      if (!result || result.status === 401) {
        const response = await this.post(signal, "token", {
          grant_type: "refresh_token",
          refresh_token: this.credentials.refresh_token,
        });
        if (response.status === 400 || response.status === 401)
          throw new AuthorizationError(reconnect);
        if (!response.ok) throw Error();
        const body = await response.json();
        signal.throwIfAborted();
        this.persist(body);
        result = await validate();
      }
      if (result.status === 401) throw new AuthorizationError(reconnect);
      if (!result.ok) throw Error();
      const user = account.parse(await result.json());
      signal.throwIfAborted();
      if (
        user.client_id !== this.client() ||
        !scopes.every((scope) => user.scopes.includes(scope))
      )
        throw new AuthorizationError("Check Twitch permissions and reconnect.");
      this.user = user;
      if (this.status.chat && !user.scopes.includes(chatScope)) {
        this.set("connected", "Reconnect Twitch to read chat.");
      }
      clearTimeout(this.validation);
      this.validation = setTimeout(
        () => void this.verify(signal, user.expires_in <= 3600),
        Math.max(1000, Math.min(3540, user.expires_in - 60) * 1000),
      );
      if (!this.socket) this.listen(endpoint);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AuthorizationError) this.failed(error.message);
      else this.retry();
    }
  }
  private retry() {
    this.reset();
    this.set("loading", "Connection failed. Retrying…");
    const wait = Math.max(
      this.resetAt - Date.now(),
      Math.min(30000, 1000 * 2 ** Math.min(this.failures++, 5)),
    );
    this.timer = setTimeout(
      () => void this.verify(this.controller.signal),
      wait,
    );
  }
  private listen(url: string, migrate = false) {
    const socket = this.connect(url);
    if (migrate) this.moving = socket;
    else this.socket = socket;
    let timeout = 12000;
    const arm = () => {
      clearTimeout(this.watchdog);
      this.watchdog = setTimeout(() => this.retry(), timeout);
    };
    arm();
    socket.on("error", () => socket.close());
    socket.on("close", () => {
      if (socket === this.moving || (socket === this.socket && !this.moving))
        this.retry();
    });
    socket.on("message", (raw) => {
      if (socket !== this.socket && socket !== this.moving) return;
      let input: unknown;
      try {
        input = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const msg = envelope.safeParse(input);
      if (!msg.success) return;
      const {
        payload: { session },
        metadata: { message_type: type },
      } = msg.data;
      if (type === "session_welcome" && session?.id) {
        timeout = ((session.keepalive_timeout_seconds ?? 10) + 1) * 1000;
        arm();
        if (socket === this.moving) {
          const old = this.socket;
          this.socket = socket;
          this.moving = undefined;
          old?.close();
        } else void this.subscribe(socket, session.id, this.controller.signal);
      } else if (
        type === "session_reconnect" &&
        session?.reconnect_url &&
        !this.moving
      ) {
        const next = URL.parse(session.reconnect_url);
        if (next?.origin === "wss://eventsub.wss.twitch.tv")
          this.listen(session.reconnect_url, true);
        else this.retry();
      } else if (type === "revocation") {
        if (isChatTopic(msg.data.metadata.subscription_type)) {
          this.chatRevoked = true;
          if (this.status.connection === "connected")
            this.set("connected", "Reconnect Twitch to read chat.");
          return;
        }
        this.failed("Check Twitch permissions and reconnect.");
        this.vault.remove();
      } else if (type === "notification" || type === "session_keepalive") {
        if (!this.moving) arm();
        if (type === "notification") {
          const {
            message_id: id,
            message_timestamp,
            subscription_type,
          } = msg.data.metadata;
          if (
            !id ||
            this.seen.has(id) ||
            !message_timestamp ||
            !(Math.abs(Date.now() - Date.parse(message_timestamp)) <= 600000)
          )
            return;
          this.seen.add(id);
          if (this.seen.size > 10000)
            this.seen.delete(this.seen.values().next().value!);
          if (isChatTopic(subscription_type)) {
            if (!this.status.chat || !this.user) return;
            const event = normalizeChat(input, this.user.user_id, this.badges);
            if (event) this.chat.emit(event);
          } else {
            const event = normalizeTwitch(input);
            if (event) this.emit?.(event);
          }
        }
      }
    });
  }
  async streamInfo() {
    const signal = this.controller?.signal,
      user = this.user?.user_id;
    if (
      !user ||
      !signal ||
      !this.credentials ||
      this.status.connection !== "connected"
    )
      return null;
    const response = await this.request(
      signal,
      "https://api.twitch.tv/helix/streams?user_id=" + user,
      {
        headers: {
          "Client-Id": this.client(),
          Authorization: "Bearer " + this.credentials.access_token,
        },
      },
    );
    if (!response.ok || this.user?.user_id !== user) return null;
    const { data } = z
      .object({
        data: z.array(
          z.object({
            title: z.string(),
            game_name: z.string(),
            viewer_count: z.number(),
            started_at: z.string(),
          }),
        ),
      })
      .parse(await response.json());
    const live = data[0];
    return live
      ? {
          live: true,
          title: live.title,
          game: live.game_name,
          viewers: live.viewer_count,
          startedAt: live.started_at,
        }
      : { live: false };
  }
  private async subscribe(socket: WebSocket, id: string, signal: AbortSignal) {
    const user = this.user!.user_id;
    const headers = {
      "Client-Id": this.client(),
      Authorization: "Bearer " + this.credentials!.access_token,
      "Content-Type": "application/json",
    };
    try {
      const readChat = this.user!.scopes.includes(chatScope);
      const subscriptions = [
        ...Object.keys(topics),
        ...(readChat ? chatTopics : []),
      ];
      const results = await Promise.all(
        subscriptions.map(async (type) => {
          const condition =
            type === "channel.raid"
              ? { to_broadcaster_user_id: user }
              : {
                  broadcaster_user_id: user,
                  ...(isChatTopic(type) ? { user_id: user } : {}),
                  ...(type === "channel.follow"
                    ? { moderator_user_id: user }
                    : {}),
                };
          const response = await this.request(
            signal,
            "https://api.twitch.tv/helix/eventsub/subscriptions",
            {
              method: "POST",
              headers,
              body: JSON.stringify({
                type,
                version: type === "channel.follow" ? "2" : "1",
                condition,
                transport: { method: "websocket", session_id: id },
              }),
            },
          );
          await response.arrayBuffer();
          if (response.status === 429) {
            const reset =
              Number(response.headers.get("ratelimit-reset")) * 1000;
            if (Number.isFinite(reset))
              this.resetAt = Math.max(this.resetAt, reset);
          }
          if (response.status >= 500 || response.status === 429) throw Error();
          return response.status === 202 ? "" : type;
        }),
      );
      if (signal.aborted || socket !== this.socket) return;
      const failed = results.filter(Boolean);
      if (failed.length === results.length) {
        this.failed("Check Twitch permissions and reconnect.");
        return;
      }
      this.failures = 0;
      const chatReady =
        readChat && !this.chatRevoked && !failed.some(isChatTopic);
      if (chatReady && !this.badges.size) {
        const base = "https://api.twitch.tv/helix/chat/badges";
        void Promise.all(
          [base + "/global", base + "?broadcaster_id=" + user].map(
            async (url) => {
              const response = await this.request(signal, url, { headers });
              return response.ok
                ? badgeImages(await response.json())
                : new Map<string, string>();
            },
          ),
        )
          .then(([global, local]) => {
            if (!signal.aborted) this.badges = new Map([...global, ...local]);
          })
          .catch(() => {
            /* Role icons remain available offline. */
          });
      }
      this.set(
        "connected",
        failed.length
          ? "Unavailable events · " + failed.join(", ")
          : this.chatRevoked
            ? "Reconnect Twitch to read chat."
            : "",
        undefined,
        chatReady,
      );
    } catch {
      if (!signal.aborted) this.retry();
    }
  }
}
