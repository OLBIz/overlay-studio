import { useEffect, useRef } from "react";
import { EditorView, basicSetup } from "codemirror";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { json, jsonParseLinter } from "@codemirror/lang-json";
import { linter } from "@codemirror/lint";
import { Compartment } from "@codemirror/state";
import { useStudio } from "../state";
import { oneDark } from "@codemirror/theme-one-dark";
import { openSearchPanel } from "@codemirror/search";
import { Search, Braces } from "lucide-react";
import { manifestSchema } from "../../creator/contracts";
import { problem, tr } from "./state";
import type { CompletionContext } from "@codemirror/autocomplete";
const methods = [
  "onReady",
  "music.getCurrent",
  "music.onChange",
  "chat.onMessage",
  "chat.onClear",
  "chat.onRemoveUser",
  "chat.onDelete",
  "chat.onStatus",
  "events.onEvent",
  "events.onStatus",
  "timer.getCurrent",
  "timer.onChange",
  "stream.getCurrent",
  "stream.onChange",
  "obs.getCurrent",
  "obs.onChange",
  "assets.url",
  "settings.getCurrent",
  "settings.onChange",
  "settings.set",
  "settings.reset",
  "settings.onAction",
  "storage.get",
  "storage.set",
  "storage.remove",
  "editor.pickAsset",
  "editor.action",
  "runtime.permissions",
  "runtime.mode",
  "runtime.instanceId",
  "runtime.connected",
  "runtime.onConnection",
  "runtime.sdkVersion",
];
function complete(context: CompletionContext) {
  const token = context.matchBefore(/[\w.]+/);
  if (!token || !token.text.startsWith("Ov")) return null;
  return {
    from: token.from,
    options: methods.map((name) => ({
      label: "Overlay." + name,
      type: "property",
    })),
  };
}
export function Code({
  name,
  source,
  onChange,
  jump,
}: {
  name: string;
  source: string;
  onChange: (text: string) => void;
  jump?: { line: number };
}) {
  const parent = useRef<HTMLDivElement>(null),
    view = useRef<EditorView>(undefined);
  const change = useRef(onChange);
  const theme = useStudio((s) => s.studio?.theme);
  const palette = useRef(new Compartment());
  change.current = onChange;
  const ext = name.split(".").pop()!.toLowerCase();
  const parser = (
    {
      html: "html",
      htm: "html",
      css: "css",
      js: "babel",
      mjs: "babel",
      jsx: "babel",
      json: "json",
      ts: "typescript",
      tsx: "typescript",
    } as Record<string, string>
  )[ext];
  useEffect(() => {
    const lang =
      parser === "html"
        ? html()
        : parser === "css"
          ? css()
          : parser === "json"
            ? [
                json(),
                linter(jsonParseLinter()),
                linter((v) => {
                  if (name !== "manifest.json") return [];
                  try {
                    const parsed = manifestSchema.safeParse(
                      JSON.parse(v.state.doc.toString()),
                    );
                    return parsed.success
                      ? []
                      : parsed.error.issues.map((i) => ({
                          from: 0,
                          to: Math.min(v.state.doc.length, 1),
                          severity: "error" as const,
                          message: i.path.join(".") + " " + i.message,
                        }));
                  } catch {
                    return [];
                  }
                }),
              ]
            : parser
              ? javascript({ jsx: true, typescript: parser === "typescript" })
              : [];
    const editor = new EditorView({
      parent: parent.current!,
      doc: source,
      extensions: [
        basicSetup,
        palette.current.of(theme === "dark" ? oneDark : []),
        lang,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": name }),
        EditorView.updateListener.of((v) => {
          if (v.docChanged) change.current(v.state.doc.toString());
        }),
        javascript().language.data.of({ autocomplete: complete }),
        html().language.data.of({ autocomplete: complete }),
      ],
    });
    view.current = editor;
    return () => editor.destroy();
  }, [name]);
  useEffect(() => {
    view.current?.dispatch({
      effects: palette.current.reconfigure(theme === "dark" ? oneDark : []),
    });
  }, [theme]);
  useEffect(() => {
    const v = view.current;
    if (!jump || !v) return;
    const pos = v.state.doc.line(
      Math.min(v.state.doc.lines, Math.max(1, jump.line)),
    ).from;
    v.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
    v.focus();
  }, [jump]);
  async function format() {
    const v = view.current;
    if (!v) return;
    const doc = v.state.doc.toString();
    try {
      const [prettier, ...plugins] = await Promise.all([
        import("prettier/standalone"),
        import("prettier/plugins/html"),
        import("prettier/plugins/babel"),
        import("prettier/plugins/estree"),
        import("prettier/plugins/postcss"),
        import("prettier/plugins/typescript"),
      ]);
      const result = await prettier.format(doc, { parser, plugins });
      if (v === view.current && v.state.doc.toString() === doc)
        v.dispatch({ changes: { from: 0, to: doc.length, insert: result } });
    } catch (e) {
      problem(e);
    }
  }
  return (
    <div className="cr-code">
      <div ref={parent} />
      <div className="cr-code-tools">
        <button
          className="icon"
          title={tr("Find and replace", "Найти и заменить")}
          onClick={() => openSearchPanel(view.current!)}
        >
          <Search />
        </button>
        {parser && (
          <button
            className="icon"
            title={tr("Format", "Форматировать")}
            onClick={format}
          >
            <Braces />
          </button>
        )}
      </div>
    </div>
  );
}
