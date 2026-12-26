import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from "react";
import {
  Sun,
  Moon,
  Monitor,
  Check,
  Minus,
  Plus,
  ChevronDown,
  AlertCircle,
} from "lucide-react";
import { tr } from "./creator/state";
import { send, useStudio } from "./state";
import { t } from "../shared/i18n";

export function Button({
  className = "",
  busy,
  children,
  ...rest
}: ComponentProps<"button"> & { busy?: boolean }) {
  return (
    <button
      {...rest}
      className={"btn " + className}
      disabled={busy || rest.disabled}
      aria-busy={busy}
    >
      {busy ? <span className="spinner" /> : null}
      {children}
    </button>
  );
}
export function IconButton({
  title,
  ...rest
}: ComponentProps<"button"> & { title: string }) {
  return (
    <button
      type="button"
      className="icon"
      title={title}
      aria-label={title}
      {...rest}
    />
  );
}
export function SearchBox({
  value,
  placeholder,
  change,
}: {
  value: string;
  placeholder: string;
  change: (s: string) => void;
}) {
  return (
    <label className="field search">
      <Search />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
import { Search } from "lucide-react";
export function Appearance() {
  const s = useStudio((x) => x.studio)!;
  return (
    <div
      role="group"
      aria-label={t("Appearance")}
      className="segments appearance"
    >
      {(["light", "dark", "system"] as const).map((theme, i) => {
        const Icon = [Sun, Moon, Monitor][i],
          active = (s.systemTheme ? "system" : s.theme) === theme;
        return (
          <button
            key={theme}
            aria-pressed={active}
            onClick={() => send({ type: "theme", theme })}
          >
            <Icon />
            {
              [
                tr("Light", "Светлая"),
                tr("Dark", "Тёмная"),
                tr("System", "Системная"),
              ][i]
            }
            {active && <Check />}
          </button>
        );
      })}
    </div>
  );
}
export function Status({
  label,
  ok,
  error,
}: {
  label: string;
  ok: boolean;
  error?: boolean;
}) {
  return (
    <span
      className={
        "status " + (error ? "error" : ok ? "connected" : "disconnected")
      }
    >
      {ok ? <Check /> : error ? <AlertCircle /> : <i className="dot" />}
      {label}
    </span>
  );
}
export function usePreference<T extends string | number | boolean>(
  key: string,
  initial: T,
) {
  const [value, set] = useState<T>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("layout." + key) ?? "null");
      if (typeof v === typeof initial) return v;
    } catch {
      /* Recover invalid preferences. */
    }
    return initial;
  });
  const last = useRef(value);
  last.current = value;
  useEffect(() => {
    const timer = setTimeout(
      () => localStorage.setItem("layout." + key, JSON.stringify(value)),
      140,
    );
    return () => clearTimeout(timer);
  }, [key, value]);
  useEffect(
    () => () =>
      localStorage.setItem("layout." + key, JSON.stringify(last.current)),
    [key],
  );
  return [value, set] as const;
}
export function Splitter({
  label,
  value,
  min,
  max,
  change,
  reverse = false,
  horizontal = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (n: number) => void;
  reverse?: boolean;
  horizontal?: boolean;
}) {
  const start = useRef(0);
  const clamp = (delta: number) =>
    change(
      Math.min(
        max,
        Math.max(min, Math.round(value + (reverse ? -delta : delta))),
      ),
    );
  return (
    <div
      className={"splitter" + (horizontal ? " horizontal" : "")}
      role="separator"
      aria-label={label}
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      onPointerDown={(e) => {
        start.current =
          (horizontal ? e.clientY : e.clientX) - (reverse ? -value : value);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          clamp(
            (horizontal ? e.clientY : e.clientX) -
              start.current -
              (reverse ? -value : value),
          );
      }}
      onKeyDown={(e) => {
        if (e.key === "Home") change(min);
        else if (e.key === "End") change(max);
        else if (e.key === (horizontal ? "ArrowUp" : "ArrowLeft")) clamp(-12);
        else if (e.key === (horizontal ? "ArrowDown" : "ArrowRight")) clamp(12);
        else return;
        e.preventDefault();
      }}
    />
  );
}
export function InspectorResize() {
  const [width, resize] = usePreference<number>("inspector", 340);
  return (
    <div
      className="resize-slot"
      ref={(el) => {
        el?.parentElement?.style.setProperty(
          "--inspector",
          Math.max(300, Math.min(540, width)) + "px",
        );
      }}
    >
      <Splitter
        label={t("Settings")}
        value={width}
        min={300}
        max={540}
        reverse
        change={resize}
      />
    </div>
  );
}
export function InspectorSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="inspector-section" open>
      <summary>
        {title}
        <ChevronDown />
      </summary>
      {children}
    </details>
  );
}
export function Zoom({
  value,
  set,
}: {
  value: number;
  set: (n: number) => void;
}) {
  return (
    <div className="zoom-tools">
      <IconButton
        title={tr("Zoom out", "Уменьшить")}
        disabled={value === 0.25}
        onClick={() => set((value || 1) - 0.25)}
      >
        <Minus />
      </IconButton>
      <button title={t("Fit preview")} onClick={() => set(0)}>
        {value ? Math.round(value * 100) + "%" : tr("Fit", "Вписать")}
      </button>
      <IconButton
        title={tr("Zoom in", "Увеличить")}
        disabled={value === 3}
        onClick={() => set((value || 1) + 0.25)}
      >
        <Plus />
      </IconButton>
    </div>
  );
}
export function Loading({ error }: { error?: string }) {
  return (
    <div className="loading" role={error ? "alert" : "status"}>
      <i className="brand-mark" />
      <b>Overlay Studio</b>
      {error ? (
        <>
          <p>{error}</p>
          <Button onClick={() => send({ type: "read" })}>{t("Retry")}</Button>
        </>
      ) : (
        <span className="skeleton" />
      )}
    </div>
  );
}
