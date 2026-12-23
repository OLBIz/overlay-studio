import type { ChatEvent } from "../shared/chat";
export interface ChatProvider {
  connect(): void;
  disconnect(): void;
  readonly status: "connected" | "disconnected" | "loading" | "error";
  subscribe(listener: (event: ChatEvent) => void): () => void;
}

export class ChatEvents {
  private listeners = new Set<(event: ChatEvent) => void>();
  subscribe(listener: (event: ChatEvent) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit = (event: ChatEvent) => {
    for (const listener of this.listeners) listener(event);
  };
}
