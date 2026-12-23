import { language, t } from "../shared/i18n";
import { useLayoutEffect, useRef, useState } from "react";
import { Maximize2, Image as ImageIcon, Grid2X2, Check } from "lucide-react";
import type { Item, Playback } from "../shared/model";
import { widgets } from "../widgets/registry";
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
    [grid, setGrid] = useState(false);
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
          (el.clientHeight - 44) / (height * scale),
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
    <div ref={ref} className={"stage " + (grid ? "grid-bg" : "")}>
      {!mini && (
        <div className="badge">
          <i className="dot" />
          {t(
            item.kind !== "music"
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
            <button
              className="icon"
              title={t(grid ? "Show landscape" : "Show transparency grid")}
              onClick={() => setGrid(!grid)}
            >
              {grid ? <ImageIcon /> : <Grid2X2 />}
            </button>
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
      <div className="stage-fit" style={{ transform: "scale(" + fit + ")" }}>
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
      {editor && (
        <small className="dims">
          {item.kind === "music" && item.config.fitSource
            ? "OBS · 800 × " + Math.ceil((800 * 96) / width)
            : Math.ceil(width * scale) + " × " + Math.ceil(96 * scale)}{" "}
          {t("px")} {fit < 1 ? " · " + Math.round(fit * 100) + "%" : ""}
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
