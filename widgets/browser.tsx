import { useSyncExternalStore } from "react";
import { chatSnapshot } from "../shared/chat";
import type { z } from "zod";
import {
  activityMessage,
  activityDefaults,
  type ActivityConfig,
} from "../shared/activity";
import { activitySnapshot } from "../shared/model";
import { ActivityQueue } from "../shared/activityQueue";
import { AlertSound } from "./sound";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { receiveLevels } from "./RhythmBars";
import { levelsSchema, snapshotSchema, type Snapshot } from "../shared/model";
import { renderers } from "./renderers";
function BrowserSource() {
  const [viewport, resize] = useState(() => [innerWidth, innerHeight]);
  useEffect(() => {
    function measure() {
      resize([innerWidth, innerHeight]);
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const [activity, setActivity] = useState<ActivityConfig>();
  const [chat, setChat] = useState<z.infer<typeof chatSnapshot>>();
  const [queue] = useState(() => new ActivityQueue(activityDefaults));
  const [frame, setFrame] = useState<Snapshot>();
  useEffect(() => {
    let enabled = false;
    let socket: WebSocket,
      timer: number,
      closed = false,
      delay = 500;
    function connect() {
      socket = new WebSocket(
        "ws://" + location.host + "/ws/" + location.pathname.split("/").pop(),
      );
      socket.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (location.pathname.startsWith("/overlay/chat/")) {
            const next = chatSnapshot.parse(msg);
            setChat(next.enabled ? next : undefined);
            delay = 500;
            return;
          }
          if (location.pathname.startsWith("/overlay/activity/")) {
            if (msg.type === "snapshot") {
              const next = activitySnapshot.parse(msg);
              enabled = next.enabled;
              queue.configure(next.config);
              if (!enabled) queue.clear();
              setActivity(enabled ? next.config : undefined);
              delay = 500;
            } else if (enabled) queue.receive(activityMessage.parse(msg));
            return;
          }
          if (msg.type === "rhythm") {
            const levels = levelsSchema.safeParse(msg.levels);
            if (levels.success) receiveLevels(levels.data);
            return;
          }
          const next = snapshotSchema.parse(msg);
          delay = 500;
          setFrame(next);
        } catch {
          socket.close();
        }
      };
      socket.onclose = (e) => {
        enabled = false;
        queue.clear();
        setActivity(undefined);
        setChat(undefined);
        setFrame(undefined);
        if (!closed && e.code !== 4004) {
          timer = window.setTimeout(connect, delay);
          delay = Math.min(delay * 2, 10000);
        }
      };
    }
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      socket.close();
      queue.clear();
    };
  }, [queue]);
  if (chat) {
    const View = renderers.chat;
    const { config, frame } = chat;
    const scale = Math.min(
      config.scale,
      viewport[0] / config.width,
      viewport[1] / config.height,
    );
    return <View config={{ ...config, scale }} frame={frame} />;
  }
  if (activity)
    return (
      <ActivitySource config={activity} queue={queue} viewport={viewport} />
    );
  if (!frame) return null;
  const View = renderers[frame.kind];
  const { config } = frame;
  const factor = Math.min(viewport[0] / config.width, viewport[1] / 96);
  const scale = config.fitSource ? factor : config.scale;
  return <View {...frame} config={{ ...config, scale }} />;
}
function ActivitySource({
  config,
  queue,
  viewport,
}: {
  config: ActivityConfig;
  queue: ActivityQueue;
  viewport: number[];
}) {
  const frame = useSyncExternalStore(queue.subscribe, queue.snapshot);
  const [audio] = useState(() => new AlertSound());
  const event = frame.events[0];
  useEffect(() => () => audio.dispose(), [audio]);
  useEffect(() => {
    if (!event || !config.sound) return;
    void audio
      .play(config, event.type)
      .catch(() => console.warn("Alert sound unavailable"));
    return () => audio.stop();
  }, [event?.id, audio, config.sound]);
  const scale = Math.min(
    config.scale,
    viewport[0] / config.width,
    viewport[1] / config.height,
  );
  const View = renderers.activity;
  return <View config={{ ...config, scale }} frame={frame} />;
}
createRoot(document.getElementById("root")!).render(<BrowserSource />);
