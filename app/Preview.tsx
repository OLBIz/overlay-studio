import { language, t } from "../shared/i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { Maximize2, Check } from "lucide-react";
import type { Item, Playback } from "../shared/model";
import { widgets } from "../widgets/registry";
import { Zoom } from "./System";
import { Choice } from "./Controls";
import { modal } from "./state";
export function Preview({
  item,
  track,
  editor = false,
  expand = false,
  mini = false,
}: {
  item: Item;
  track: Playback;
  editor?: boolean;
  expand?: boolean;
  mini?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, resize] = useState(1),
    [bg, setGrid] = useState("Landscape"),
    [magnify, magnification] = useState(0);
  const { width } = item.config;
  const scale =
    item.kind === "music" && item.config.fitSource ? 1 : item.config.scale;
  const height =
    item.kind === "music"
      ? 96
      : item.kind === "chat" && mini
        ? 198
        : item.config.height;
  useLayoutEffect(() => {
    const el = ref.current!;
    function measure() {
      resize(
        Math.min(
          mini ? 0.74 : 1,
          (el.clientWidth - 34) / (width * scale),
          (el.clientHeight - (mini ? 16 : 68)) / (height * scale),
        ),
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [width, height, scale, mini]);
  const Music = widgets.music.preview,
    Chat = widgets.chat.preview,
    Activity = widgets.activity.preview;
  return (
    <div
      ref={ref}
      className={"stage " + (bg === "Checkerboard" ? "grid-bg" : "")}
      style={{
        background:
          bg === "Light" ? "white" : bg === "Dark" ? "black" : undefined,
      }}
    >
      {!mini && (
        <div className="badge">
          <i className="dot" />
          {t(
            item.kind !== "music" || track.providerId === "demo"
              ? "Demo preview"
              : ["windows-private", "spotify"].includes(track.providerId)
                ? "Private preview"
                : editor
                  ? "Preview"
                  : "Live preview",
          )}
        </div>
      )}
      {(expand || editor) && (
        <div className="stage-actions">
          {editor && (
            <Choice
              label={t("Preview background")}
              value={bg}
              onChange={setGrid}
              options={["Landscape", "Checkerboard", "Light", "Dark"]}
            />
          )}
          {expand && (
            <button
              className="icon"
              title={t("Expand preview")}
              onClick={() => modal({ type: "preview", item })}
            >
              <Maximize2 />
            </button>
          )}
        </div>
      )}
      <div
        className="stage-fit"
        style={{ transform: "scale(" + (magnify || fit) + ")" }}
      >
        {item.kind === "countdown" ? (
          <widgets.countdown.preview
            config={item.config}
            ru={language === "ru"}
          />
        ) : item.kind === "chat" ? (
          <Chat
            key={item.id}
            mini={mini}
            config={mini ? { ...item.config, height } : item.config}
          />
        ) : item.kind === "activity" ? (
          <Activity key={item.id} config={item.config} />
        ) : (
          <Music track={track} config={{ ...item.config, scale }} />
        )}
      </div>
      {editor && <Zoom value={magnify} set={magnification} />}
      {editor && (
        <small className="dims">
          {item.kind === "music" && item.config.fitSource
            ? "OBS · 800 × " + Math.ceil((800 * 96) / width)
            : Math.ceil(width * scale) + " × " + Math.ceil(96 * scale)}{" "}
          {t("px")}{" "}
          {fit < 1 || magnify
            ? " · " + Math.round((magnify || fit) * 100) + "%"
            : ""}
        </small>
      )}
    </div>
  );
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-label={label}
      aria-checked={value}
      className="switch"
      onClick={() => onChange(!value)}
    >
      <span>{value && <Check size={9} />}</span>
    </button>
  );
}
