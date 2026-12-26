import type { Frame } from "./contracts";
let active: Frame | null = null;
let view: HTMLIFrameElement | undefined;
function show(next: Frame | null) {
  if (!next || active?.src !== next.src) {
    view?.remove();
    view = undefined;
    if (next) {
      view = document.createElement("iframe");
      view.sandbox.add("allow-scripts");
      view.referrerPolicy = "no-referrer";
      view.src = next.src;
      document.body.append(view);
    }
  }
  active = next;
  if (view && next) {
    const { width, height, scale, opacity } = next.layout;
    view.width = String(width);
    view.height = String(height);
    view.style.opacity = String(opacity);
    view.style.transform =
      "scale(" +
      Math.min(innerWidth / width, innerHeight / height) * scale +
      ")";
  }
}
addEventListener("resize", () => show(active));
function connect() {
  const ws = new WebSocket(
    "ws://" +
      location.host +
      "/community/" +
      location.pathname.split("/").pop(),
  );
  ws.onmessage = (e) => show(JSON.parse(e.data));
  ws.onclose = () => {
    show(null);
    setTimeout(connect, 1200);
  };
}
connect();
