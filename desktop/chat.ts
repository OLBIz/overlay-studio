import { ChatFeed, emptyChat } from "../shared/chatFeed";
import { MockChatProvider } from "../providers/mockChat";
import type { ChatProvider } from "../providers/chatProvider";
import type { ChatFrame, ChatEvent } from "../shared/chat";
import type { Item, ChatItem, Action } from "../shared/model";

type Instance = {
  feed: ChatFeed;
  mock: MockChatProvider;
  config: ChatItem["config"];
};
export class ChatSessions {
  private instances = new Map<string, Instance>();
  private off: () => void;
  constructor(
    private provider: ChatProvider,
    private publish: (id: string, frame: ChatFrame) => void,
  ) {
    this.off = provider.subscribe((event: ChatEvent) => {
      for (const { feed } of this.instances.values()) feed.receive(event);
    });
    provider.connect();
  }
  sync(items: Item[]) {
    const enabled = items.filter(
      (item): item is ChatItem => item.kind === "chat" && item.enabled,
    );
    for (const [id, instance] of this.instances) {
      if (enabled.some((item) => item.id === id)) continue;
      instance.feed.dispose();
      instance.mock.disconnect();
      this.instances.delete(id);
      this.publish(id, emptyChat());
    }
    for (const { id, config } of enabled) {
      const current = this.instances.get(id);
      if (!current) {
        const feed = new ChatFeed(config),
          mock = new MockChatProvider();
        feed.subscribe(() => this.publish(id, feed.snapshot()));
        mock.subscribe(feed.receive);
        mock.connect();
        this.instances.set(id, { feed, mock, config });
      } else if (current.config !== config) {
        current.config = config;
        current.feed.configure(config);
      }
    }
  }
  snapshot = (id: string) =>
    this.instances.get(id)?.feed.snapshot() ?? emptyChat();
  handle(
    cmd: Extract<Action, { type: "chatPin" | "chatControl" | "chatTest" }>,
    ru: boolean,
  ) {
    const instance = this.instances.get(cmd.id);
    if (!instance)
      throw Error("Enable the widget in My Overlays to show it in OBS.");
    const { feed, mock, config } = instance;
    if (cmd.type === "chatTest") {
      mock.run(cmd.scenario, config, cmd.text, ru);
    } else if (cmd.type === "chatPin") {
      if (
        cmd.messageId &&
        !feed.snapshot().messages.some((m) => m.id === cmd.messageId)
      )
        throw Error("Message unavailable.");
      feed.receive({ type: "spotlight", id: cmd.messageId });
    } else if (cmd.op === "clear") {
      mock.cancel();
      feed.receive({ type: "clear" });
    } else if (cmd.op === "deleteTest") {
      feed.deleteLastTest();
    }
  }
  dispose() {
    this.off();
    this.provider.disconnect();
    for (const { feed, mock } of this.instances.values()) {
      mock.disconnect();
      feed.dispose();
    }
    this.instances.clear();
  }
}
