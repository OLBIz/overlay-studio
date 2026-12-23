import { ChatEvents, type ChatProvider } from "./chatProvider";
import type {
  ChatMessage,
  ChatConfig,
  ChatScenario,
  Role,
} from "../shared/chat";

const people = [
  ["luna", "LunaSky", "#c4b5fd"],
  ["sora", "sora", "#73e7c1"],
  ["kai", "KaiWave", "#ffb984"],
  ["nova", "nova", "#fa9fd6"],
  ["milo", "milo", "#87caff"],
];
export function sampleMessage(
  index: number,
  text: string,
  role?: Role,
): ChatMessage {
  const [username, displayName, color] = people[index % people.length];
  const suffix = index >= people.length ? String(index) : "";
  return {
    id: crypto.randomUUID(),
    provider: "demo",
    channelId: "demo",
    userId: "demo-" + index,
    username: username + suffix,
    displayName: displayName + suffix,
    color,
    timestamp: Date.now(),
    text,
    roles: role ? [role] : [],
    badges: role ? [{ set: role, version: "1" }] : [],
  };
}
export function sampleChat(ru = false) {
  return [
    sampleMessage(0, ru ? "Всем привет! 👋" : "Hey everyone! 👋", "subscriber"),
    sampleMessage(
      1,
      ru ? "Какой красивый свет ✨" : "Love the lighting ✨",
      "moderator",
    ),
    sampleMessage(1, ru ? "Что за трек играет?" : "What’s this track?"),
    sampleMessage(
      2,
      ru ? "Вот это момент! 🔥" : "That was so close! 🔥",
      "vip",
    ),
    sampleMessage(3, "GG 💜"),
  ];
}
export class MockChatProvider extends ChatEvents implements ChatProvider {
  status: ChatProvider["status"] = "disconnected";
  private timer?: ReturnType<typeof setInterval>;
  private index = 0;
  connect() {
    this.status = "connected";
  }
  disconnect() {
    this.cancel();
    this.status = "disconnected";
  }
  cancel() {
    clearInterval(this.timer);
  }
  run(scenario: ChatScenario, c: ChatConfig, custom = "", ru = false) {
    if (this.status !== "connected") return;
    this.cancel();
    const post = (message: ChatMessage) =>
      this.emit({ type: "message", message });
    const user = this.index++ % people.length;
    const series = (
      count: number,
      interval: number,
      make: (n: number) => ChatMessage,
    ) => {
      let n = 0;
      post(make(n++));
      this.timer = setInterval(() => {
        post(make(n++));
        if (n === count) this.cancel();
      }, interval);
    };
    switch (scenario) {
      case "Smart Grouping": {
        const lines = ru
          ? ["Секунду…", "Вы тоже это видели?", "Нужен повтор! 🎬"]
          : ["Wait…", "Did you see that?", "We need a replay! 🎬"];
        series(3, 360, (i) => sampleMessage(user, lines[i]));
        return;
      }
      case "Hype Mode": {
        const reaction = c.reactions
          .split(/[,\n]/)
          .map((s) => s.trim())
          .find(Boolean);
        if (reaction)
          series(
            Math.max(8, c.hypeMin + 2),
            Math.min(120, Math.floor((c.hypeWindow * 800) / c.hypeMin)),
            (i) => sampleMessage(i, reaction),
          );
        return;
      }
      case "Load test":
        series(500, 10, (i) =>
          sampleMessage(
            i % 30,
            (ru ? "Сообщение " : "Message ") + (i + 1) + " ✦",
          ),
        );
        return;
      case "Spotlight Mode": {
        const message = sampleMessage(
          user,
          ru ? "Следующий трек выбирает чат 💜" : "Chat picks the next song 💜",
          "vip",
        );
        post(message);
        this.emit({ type: "spotlight", id: message.id });
        return;
      }
      case "Emotes": {
        const m = sampleMessage(user, "🔥 💜 ✨ 😎 🚀");
        m.fragments = m.text.split(" ").map((text) => ({ text: text + " " }));
        post(m);
        return;
      }
      case "VIP":
        post(
          sampleMessage(
            user,
            ru ? "Мой любимый трек!" : "My favorite song!",
            "vip",
          ),
        );
        return;
      case "Moderator":
        post(
          sampleMessage(
            user,
            ru ? "Добро пожаловать!" : "Welcome to the stream!",
            "moderator",
          ),
        );
        return;
      case "Cyrillic":
        post(sampleMessage(user, "Привет, как настроение? Ёжик на связи 🦔"));
        return;
      case "Long message":
        post(
          sampleMessage(
            user,
            (ru
              ? "Проверяем перенос длинных слов и эмодзи. "
              : "Testing wrapping and Unicode. ") +
              "OverlayStudio".repeat(12) +
              " 🎵",
          ),
        );
        return;
      default:
        post(
          sampleMessage(
            user,
            custom.trim() || (ru ? "Всем привет! 👋" : "Hey everyone! 👋"),
          ),
        );
    }
  }
}
