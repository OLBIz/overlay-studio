import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { snapshotSchema, type Snapshot } from "../shared/model";
import { renderers } from "./renderers";
function BrowserSource() {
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
          const next = snapshotSchema.parse(JSON.parse(e.data));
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
  return <View {...frame} />;
}
createRoot(document.getElementById("root")!).render(<BrowserSource />);
