import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Upload, RotateCcw } from "lucide-react";
import { Choice, ColorField } from "../Controls";
import { Row, slider } from "../SettingFields";
import { Toggle } from "../Preview";
import { useStudio } from "../state";
import type {
  Field,
  Instance,
  Frame,
  Review,
  Values,
  Permission,
  Layout,
} from "../../creator/contracts";
import { initialValue, valid } from "../../creator/settings";
import { tr, run, useCreator, syncItem } from "./state";

export function Surface({
  scope,
  layout,
  editor = false,
  zoom = 0,
  entry,
  height = 230,
  version = "",
}: {
  scope: string;
  layout: Layout;
  editor?: boolean;
  zoom?: number;
  entry?: string;
  height?: number;
  version?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, resize] = useState(1);
  const theme = useStudio((s) => s.studio?.theme);
  function palette() {
    if (!editor) return;
    const css = getComputedStyle(document.documentElement);
    const colors = Object.fromEntries(
      [
        "canvas",
        "surface",
        "elevated",
        "accent",
        "on-accent",
        "text",
        "text-secondary",
        "border",
        "success",
        "error",
      ].map((k) => [k, css.getPropertyValue("--" + k).trim()]),
    );
    ref.current
      ?.querySelector("iframe")
      ?.contentWindow?.postMessage(
        { type: "overlay.palette", theme, colors },
        "*",
      );
  }
  useEffect(palette, [theme, editor]);
  const [frame, setFrame] = useState<Frame>();
  const [failed, fail] = useState(false);
  const live = useCreator((s) => s.live);
  const port = useStudio((s) => s.studio?.port);
  const { width, height: h, scale, opacity } = layout;
  useLayoutEffect(() => {
    const box = ref.current!;
    const observer = new ResizeObserver(() =>
      resize(Math.min(box.clientWidth / width, box.clientHeight / h)),
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [width, h]);
  useEffect(() => {
    let closed = false,
      id: string | undefined;
    const stop = window.creator.watch((notice) => {
      if (id && notice.stopped === id) {
        setFrame(undefined);
        fail(true);
      }
    });
    setFrame(undefined);
    fail(false);
    void run({
      op: "launch",
      scope,
      editor,
      entry,
      live: !scope.startsWith("draft:") || !!live,
      grants: live as Permission[] | undefined,
    }).then((r) => {
      if (!r.frame) {
        fail(true);
        return;
      }
      id = r.frame.id;
      if (closed) void run({ op: "release", id });
      else setFrame(r.frame);
    });
    return () => {
      closed = true;
      stop();
      if (id) void run({ op: "release", id });
    };
  }, [scope, editor, entry, version, live, port]);
  return (
    <div
      ref={ref}
      className={editor ? "cr-custom" : "cr-display"}
      style={editor ? { height } : undefined}
    >
      {frame ? (
        <iframe
          onLoad={palette}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          title={editor ? "Custom editor" : "Widget preview"}
          src={frame.src}
          width={editor ? "100%" : width}
          height={editor ? "100%" : h}
          style={
            editor
              ? {}
              : {
                  transform:
                    "translate(-50%, -50%) scale(" +
                    (zoom || fit) * scale +
                    ")",
                  opacity,
                }
          }
        />
      ) : (
        <small>
          {failed
            ? tr("Preview unavailable", "Предпросмотр недоступен")
            : tr("Loading…", "Загрузка…")}
        </small>
      )}
    </div>
  );
}
type Context = {
  scope: string;
  item: Instance;
  review: Review;
  version: string;
};
type Inputs = Context & { field: Field; change: (v: Values) => void };
function Input(props: Inputs) {
  const { scope, item, field: f, change, version } = props;
  const v = item.settings[f.id] ?? initialValue(f);
  const set = (value: Values[string]) => {
    if (valid(f, value)) change({ [f.id]: value });
  };
  const label = f.label,
    options = f.options ?? [];
  switch (f.type) {
    case "separator":
      return <h3 className="cr-separator">{label}</h3>;
    case "toggle":
      return (
        <Row title={label}>
          <Toggle label={label} value={!!v} onChange={set} />
        </Row>
      );
    case "slider":
      return slider(
        label,
        Number(v),
        set,
        f.min ?? 0,
        f.max ?? 100,
        f.step ?? 1,
        f.unit === "%" ? " %" : f.unit,
      );
    case "number":
      return (
        <Row title={label}>
          <input
            aria-label={label}
            className="field"
            key={String(v)}
            type="number"
            defaultValue={Number(v)}
            min={f.min ?? 0}
            max={f.max ?? 100}
            step={f.step ?? 1}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              if (e.target.validity.valid && e.target.value)
                set(+e.target.value);
              else e.target.value = String(v);
            }}
          />
          {f.unit}
        </Row>
      );
    case "gradient":
    case "color":
      return (
        <div>
          {Array.isArray(v) && (
            <div
              className="gradient-strip"
              style={{
                background: "linear-gradient(90deg," + v.join(",") + ")",
              }}
            />
          )}
          {(Array.isArray(v) ? v : [String(v)]).map((c, i) => (
            <Row
              key={i}
              title={label + (Array.isArray(v) ? " " + (i + 1) : "")}
            >
              <ColorField
                label={label}
                initial={String(
                  Array.isArray(v)
                    ? (initialValue(f) as string[])[i]
                    : initialValue(f),
                )}
                value={c}
                onChange={(color) =>
                  set(
                    Array.isArray(v)
                      ? v.map((old, j) => (j === i ? color : old))
                      : color,
                  )
                }
              />
            </Row>
          ))}
        </div>
      );
    case "select":
    case "font":
      return (
        <Row title={label}>
          <Choice
            label={label}
            options={
              f.options ?? ["Inter", "Segoe UI", "Georgia", "Consolas", "Arial"]
            }
            value={String(v)}
            font={f.type === "font"}
            onChange={set}
          />
        </Row>
      );
    case "multiselect":
    case "preset":
      return (
        <div>
          <p>{label}</p>
          <div className="cr-pills">
            {(f.type === "preset" ? Object.keys(f.presets ?? {}) : options).map(
              (k) => (
                <button
                  key={k}
                  className="btn"
                  aria-pressed={Array.isArray(v) ? v.includes(k) : v === k}
                  onClick={() =>
                    Array.isArray(v)
                      ? set(
                          v.includes(k) ? v.filter((t) => t !== k) : [...v, k],
                        )
                      : change({ ...f.presets?.[k], [f.id]: k })
                  }
                >
                  {k}
                </button>
              ),
            )}
          </div>
        </div>
      );
    case "button":
      return (
        <button
          className="btn"
          onClick={() => run({ op: "action", scope, field: f.id })}
        >
          {label}
        </button>
      );
    case "image":
    case "video":
    case "audio":
      return (
        <Row title={label}>
          <button
            className="btn"
            onClick={() => run({ op: "asset", scope, field: f.id })}
          >
            <Upload />
            {v ? tr("Replace", "Заменить") : tr("Choose", "Выбрать")}
          </button>
          {v && (
            <button
              className="icon"
              title={tr("Reset", "Сброс")}
              onClick={() =>
                run({ op: "asset", scope, field: f.id, clear: true })
              }
            >
              <RotateCcw />
            </button>
          )}
        </Row>
      );
    case "custom":
      return (
        <>
          <p>{label}</p>
          <Surface
            editor
            scope={scope}
            entry={f.entry}
            version={version}
            layout={item.layout}
            height={f.height}
          />
        </>
      );
    case "textarea":
      return (
        <label>
          {label}
          <textarea
            className="field"
            maxLength={f.maxLength ?? 8192}
            value={String(v)}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      );
    case "keybind":
      return (
        <Row title={label}>
          <input
            aria-label={label}
            className="field"
            readOnly
            value={String(v)}
            placeholder="…"
            onKeyDown={(e) => {
              if (e.key === "Tab") return;
              e.preventDefault();
              set(
                e.key === "Backspace"
                  ? ""
                  : [
                      e.ctrlKey ? "Ctrl" : "",
                      e.shiftKey ? "Shift" : "",
                      e.altKey ? "Alt" : "",
                      e.code,
                    ]
                      .filter(Boolean)
                      .join("+"),
              );
            }}
          />
        </Row>
      );
    case "text":
      return (
        <Row title={label}>
          <input
            className="field"
            aria-label={label}
            value={String(v)}
            maxLength={f.maxLength ?? 8192}
            onChange={(e) => set(e.target.value)}
          />
        </Row>
      );
  }
}
export function SettingsPanel(props: Context) {
  const { item, scope, review, version } = props;
  const ed = review.manifest.editor;
  const queue = useRef<Values>({});
  const job = useRef<number>(0);
  const matches = (test?: Field["visibleWhen"]) =>
    !test ||
    JSON.stringify(item.settings[test.field]) === JSON.stringify(test.equals);
  function flush() {
    clearTimeout(job.current);
    job.current = 0;
    const patch = queue.current;
    queue.current = {};
    if (Object.keys(patch).length) void run({ op: "patch", scope, patch });
  }
  useEffect(() => () => flush(), [scope]);
  function change(patch: Values) {
    syncItem({ ...item, settings: { ...item.settings, ...patch } });
    Object.assign(queue.current, patch);
    if (!job.current) job.current = window.setTimeout(flush, 40);
  }
  return (
    <div className="cr-form">
      {ed?.mode !== "custom" &&
        review.schema.groups
          .filter((g) => matches(g.visibleWhen))
          .map((group) => (
            <details open key={group.id}>
              <summary>
                <ChevronDown />
                {group.label}
              </summary>
              {group.fields
                .filter((f) => matches(f.visibleWhen))
                .map((f) => (
                  <fieldset
                    key={f.id}
                    title={f.hint}
                    disabled={!matches(f.enabledWhen)}
                  >
                    <Input {...props} field={f} change={change} />
                    {f.description && <small>{f.description}</small>}
                  </fieldset>
                ))}
            </details>
          ))}
      {ed && "entry" in ed && (
        <details open>
          <summary>
            <ChevronDown />
            {tr("Custom controls", "Панель автора")}
          </summary>
          <Surface
            editor
            scope={scope}
            layout={item.layout}
            version={version}
            height={300}
          />
        </details>
      )}
      {!ed && (
        <p>
          {tr(
            "This widget has no author controls.",
            "В этом виджете нет настроек автора.",
          )}
        </p>
      )}
    </div>
  );
}
