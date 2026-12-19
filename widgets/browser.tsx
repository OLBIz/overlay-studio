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
  const [frame, setFrame] = useState<Snapshot>();
  useEffect(() => {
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
    };
  }, []);
  if (!frame) return null;
  const View = renderers[frame.kind];
  const { config } = frame;
  const factor = Math.min(viewport[0] / config.width, viewport[1] / 96);
  const scale = config.fitSource ? factor : config.scale;
  return <View {...frame} config={{ ...config, scale }} />;
}
createRoot(document.getElementById("root")!).render(<BrowserSource />);
