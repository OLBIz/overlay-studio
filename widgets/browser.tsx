import type { Sample, CountdownConfig } from "../shared/countdown";
import type { Playback } from "../shared/model";
import { useSyncExternalStore } from "react";
import { chatSnapshot } from "../shared/chat";
import type { z } from "zod";
import {
  activityMessage,
  activityDefaults,
  type ActivityConfig,
} from "../shared/activity";
import { countdownSnapshot, activitySnapshot } from "../shared/model";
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
  const [clock, setClock] = useState<{
    sample: Sample;
    config: CountdownConfig;
    track?: Playback | null;
    ru: boolean;
  }>();
  const [missing, setMissing] = useState(false);
  const [activity, setActivity] = useState<ActivityConfig>();
  const [chat, setChat] = useState<z.infer<typeof chatSnapshot>>();
  const [queue] = useState(() => new ActivityQueue(activityDefaults));
  const [frame, setFrame] = useState<Snapshot>();
  useEffect(() => {
    let enabled = false;
    const countdown = location.pathname.startsWith("/overlay/countdown/");
    let interval = 0,
      stale = 0;
    function ping() {
      if (countdown && socket.readyState === WebSocket.OPEN)
        socket.send("ping:" + performance.now());
    }
    function visible() {
      if (!document.hidden) ping();
    }
    if (countdown) document.addEventListener("visibilitychange", visible);
    let socket: WebSocket,
      timer: number,
      closed = false,
      delay = 500;
    function connect() {
      socket = new WebSocket(
        "ws://" + location.host + "/ws/" + location.pathname.split("/").pop(),
      );
      let latest = -1,
        rtt = 0,
        first = true;
      if (countdown)
        socket.onopen = () => {
          clearTimeout(stale);
          stale = 0;
          ping();
          interval = window.setInterval(ping, 5000);
        };
      socket.onmessage = (e) => {
        try {
          if (countdown) {
            const msg = countdownSnapshot.parse(JSON.parse(e.data));
            if (
              msg.kind !== "countdown" ||
              msg.frame.instanceId !== location.pathname.split("/").pop() ||
              msg.frame.revision < latest
            )
              return;
            const now = performance.now();
            if (msg.echo !== undefined) rtt = Math.max(0, now - msg.echo);
            latest = msg.frame.revision;
            const sample = {
              ...msg.frame,
              rtt,
              anchor: now - rtt / 2,
              resync: first,
            };
            setClock((old) =>
              msg.enabled
                ? {
                    sample,
                    config: msg.config,
                    ru: msg.ru,
                    track: msg.track === undefined ? old?.track : msg.track,
                  }
                : undefined,
            );
            delay = 500;
            first = false;
            return;
          }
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
        clearInterval(interval);
        if (countdown) {
          if (e.code === 4004) {
            setClock(undefined);
            setMissing(true);
          } else if (!closed && !stale)
            stale = window.setTimeout(() => {
              stale = 0;
              setClock((c) => (c ? { ...c, track: null } : c));
            }, 10000);
        }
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
      clearInterval(interval);
      clearTimeout(stale);
      document.removeEventListener("visibilitychange", visible);
      clearTimeout(timer);
      socket.close();
      queue.clear();
    };
  }, [queue]);
  if (missing)
    return <div style={{ color: "#bbb" }}>Timer deleted · Таймер удалён</div>;
  if (clock) {
    const View = renderers.countdown,
      c = clock.config;
    const scale = Math.min(
      c.scale,
      viewport[0] / c.width,
      viewport[1] / c.height,
    );
    return <View {...clock} config={{ ...c, scale }} />;
  }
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
