import { Check, ChevronDown, RotateCcw } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  useState,
  useId,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { HexColorPicker, HexColorInput } from "react-colorful";
import { t } from "../shared/i18n";
import "./controls.css";

type Control = {
  label: string;
  value: string;
  onChange: (value: string) => void;
};
function Popup({
  label,
  button,
  children,
  list = false,
}: {
  label: string;
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  list?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    id = useId();
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    const el = box.current!,
      anchor = trigger.current!;
    function position() {
      const r = anchor.getBoundingClientRect();
      if (r.top < 60 || r.bottom > innerHeight) {
        setOpen(false);
        return;
      }
      el.style.left =
        Math.max(
          10,
          Math.min(innerWidth - el.offsetWidth - 10, r.right - el.offsetWidth),
        ) + "px";
      el.style.top =
        Math.max(
          55,
          r.bottom + el.offsetHeight + 16 > innerHeight
            ? r.top - el.offsetHeight - 7
            : r.bottom + 7,
        ) + "px";
    }
    function dismiss(e: Event) {
      if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node))
        setOpen(false);
    }
    position();
    if (list)
      el.querySelector<HTMLElement>("[aria-selected=true]")?.focus({
        preventScroll: true,
      });
    else el.querySelector("input")?.select();
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open, list]);
  return (
    <>
      <button
        ref={trigger}
        className="studio-control"
        role={list ? "combobox" : undefined}
        aria-label={label}
        aria-haspopup={list ? "listbox" : "dialog"}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
          if (e.key === "Escape") close();
        }}
      >
        {button}
        <ChevronDown />
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            id={id}
            role={list ? "listbox" : "dialog"}
            aria-label={label}
            className={"studio-popup " + (list ? "options" : "palette")}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                close();
              }
              if (!list) return;
              const items = Array.from(
                box.current!.querySelectorAll<HTMLButtonElement>(
                  "[role=option]",
                ),
              );
              const current = items.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              const index = (
                {
                  ArrowUp: current - 1,
                  ArrowDown: current + 1,
                  Home: 0,
                  End: items.length - 1,
                } as Record<string, number>
              )[e.key];
              if (index !== undefined) {
                e.preventDefault();
                items[(index + items.length) % items.length].focus();
              }
              if (e.key === "Tab") close();
            }}
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}
export function Choice({
  label,
  value,
  onChange,
  options,
  font = false,
}: Control & { options: string[]; font?: boolean }) {
  const face = (v: string) =>
    font ? { fontFamily: v === "Inter" ? "Inter Variable" : v } : undefined;
  return (
    <Popup
      label={label}
      list
      button={<span style={face(value)}>{t(value)}</span>}
    >
      {(close) =>
        options.map((v) => (
          <button
            key={v}
            role="option"
            aria-selected={value === v}
            tabIndex={-1}
            style={face(v)}
            onClick={() => {
              onChange(v);
              close();
            }}
          >
            {t(v)}
            {value === v && <Check />}
          </button>
        ))
      }
    </Popup>
  );
}
const colors = [
  "#101013",
  "#ffffff",
  "#c4b5fd",
  "#7abaff",
  "#69daab",
  "#ffd18a",
  "#ff9696",
  "#f59bd6",
];
export function ColorField({
  label,
  value,
  onChange,
  initial,
}: Control & { initial: string }) {
  const swatch = <i style={{ background: value }} />;
  return (
    <Popup
      label={label}
      button={
        <>
          {swatch}
          <span>{value.toUpperCase()}</span>
        </>
      }
    >
      {() => (
        <>
          <div className="color-heading">
            {label}
            <button title={t("Reset color")} onClick={() => onChange(initial)}>
              <RotateCcw />
            </button>
          </div>
          <HexColorPicker color={value} onChange={onChange} />
          <div className="hex-line">
            {swatch}
            <HexColorInput
              color={value}
              aria-label={t("Hex color")}
              onChange={(v) => {
                if (/^#[a-f0-9]{6}$/i.test(v)) onChange(v);
              }}
              prefixed
            />
            <span>HEX</span>
          </div>
          <div className="color-presets">
            {colors.map((v) => (
              <button
                key={v}
                aria-label={v}
                style={{ background: v }}
                onClick={() => onChange(v)}
              >
                {v === value.toLowerCase() && <Check />}
              </button>
            ))}
          </div>
        </>
      )}
    </Popup>
  );
}
