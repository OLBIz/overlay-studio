import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { t } from "../shared/i18n";
import type { Item } from "../shared/model";
import { copy, go, send } from "./state";

export function useWidgetConfig<C extends Item["config"]>(
  id: string,
  initial: C,
) {
  const [config, setConfig] = useState(initial),
    [saved, setSaved] = useState("Saved");
  const pending = useRef<C | undefined>(undefined),
    timer = useRef<number>(0),
    revision = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current)
        void send({ type: "config", id, config: pending.current });
    },
    [id],
  );
  function change(value: C) {
    setConfig(value);
    setSaved("Saving…");
    pending.current = value;
    revision.current++;
    if (timer.current) return;
    timer.current = window.setTimeout(async () => {
      timer.current = 0;
      const latest = pending.current,
        version = revision.current;
      if (!latest) return;
      pending.current = undefined;
      const ok = await send({ type: "config", id, config: latest });
      if (version === revision.current) setSaved(ok ? "Saved" : "Save failed");
    }, 65);
  }
  return { config, saved, change };
}
export function EditorHeader({ item, saved }: { item: Item; saved: string }) {
  return (
    <div className="edit-head flex items-center gap-3">
      <button
        className="icon"
        title={t("Back to overlays")}
        onClick={() => go("My Overlays")}
      >
        <ArrowLeft />
      </button>
      <h2>{item.name}</h2>
      <small className="saved">
        {saved === "Saved" && <Check />}
        {t(saved)}
      </small>
      <button className="btn primary ml-auto" onClick={() => copy(item.id)}>
        <Copy />
        {t("Copy OBS URL")}
      </button>
    </div>
  );
}
