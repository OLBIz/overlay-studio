import { useState, useEffect } from "react";
import {
  Download,
  CodeXml,
  Search,
  FileCheck2,
  Copy,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { toast, go, views } from "../state";
import { Examples } from "./Shared";
import { tr, run, importProject } from "./state";
import guide from "../../docs/OVERLAY_DEVELOPER_GUIDE.md?raw";
import types from "../../docs/overlay.d.ts?raw";
import manifest from "../../docs/manifest.schema.json?raw";
import settings from "../../docs/settings.schema.json?raw";
const docs = {
  "OVERLAY_DEVELOPER_GUIDE.md": guide,
  "overlay.d.ts": types,
  "manifest.schema.json": manifest,
  "settings.schema.json": settings,
};
type Excerpt = { source: string; file: keyof typeof docs };
function Snippet({ source, file }: Excerpt) {
  return (
    <div className="snippet">
      <button
        className="icon"
        title={tr("Copy code", "Скопировать код")}
        onClick={async () => {
          if ((await run({ op: "docs", file, snippet: source })).success)
            toast(tr("Copied", "Скопировано"));
        }}
      >
        <Copy />
      </button>
      <pre>
        <code>{source}</code>
      </pre>
    </div>
  );
}
function Section({ source, file }: Excerpt) {
  if (!source.startsWith("#")) return <Snippet file={file} source={source} />;
  const body = source.slice(source.indexOf("\n")).trim();
  return body.split(/^```\w*\s*$/m).map((text, index) =>
    index % 2 ? (
      <Snippet file={file} key={index} source={text.trim()} />
    ) : (
      <div key={index}>
        {text
          .trim()
          .split(/\n\n|\n(?=\* )/)
          .map((part, i) =>
            part.startsWith("### ") ? (
              <h3 key={i}>{part.slice(4)}</h3>
            ) : (
              <p key={i}>{part.replace(/^\* /, "• ")}</p>
            ),
          )}
      </div>
    ),
  );
}
export function DeveloperCenter() {
  const [file, select] = useState<keyof typeof docs>(
    views.docs.file as keyof typeof docs,
  );
  const [query, search] = useState(views.docs.query);
  const [chapter, jump] = useState(views.docs.chapter);
  useEffect(() => {
    views.docs = { file, chapter, query };
  }, [file, chapter, query]);
  const sections = docs[file]
    .replaceAll("\r", "")
    .split(/\n(?=##?#? )/)
    .map((text, index) => ({
      text,
      index,
      title: text.startsWith("#")
        ? text.split("\n")[0].replace(/^#+ /, "")
        : file,
    }))
    .filter((s) => s.text.toLowerCase().includes(query.toLowerCase().trim()));
  const active = sections.findIndex((s) => s.index === chapter);
  const pos = Math.max(0, active),
    current = sections[pos];
  function visit(index: number) {
    jump(index);
    document.querySelector(".reading")?.scrollTo(0, 0);
  }
  return (
    <div className="page cr-doc">
      <header className="page-head">
        <div>
          <h1>Developer Center</h1>
          <p>Overlay SDK 1.0 · .owidget v1</p>
        </div>
        <div className="cr-line">
          <button
            className="btn"
            onClick={() => importProject("package", false)}
          >
            <FileCheck2 />
            {tr("Validate", "Проверить")}
          </button>
          <button className="btn primary" onClick={() => go("Creator Studio")}>
            <CodeXml />
            Creator Studio
          </button>
        </div>
      </header>

      <div className="cr-line cr-doc-nav">
        {(Object.keys(docs) as (keyof typeof docs)[]).map((k) => (
          <button
            key={k}
            aria-pressed={file === k}
            onClick={() => {
              visit(0);
              select(k);
              search("");
            }}
          >
            {k === Object.keys(docs)[0] ? "Developer Guide" : k}
          </button>
        ))}
      </div>
      <div className="cr-line mt-4">
        <label className="field flex-1">
          <Search />
          <input
            aria-label={tr("Find a section", "Найти раздел")}
            placeholder={tr("Find a section", "Найти раздел")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              visit(0);
            }}
          />
        </label>
        <button
          className="btn"
          onClick={async () => {
            if ((await run({ op: "docs", file })).success)
              toast(tr("Saved", "Сохранено"));
          }}
        >
          <Download />
          {tr("Download", "Скачать")}
        </button>
      </div>
      {current ? (
        <div className="reader">
          <aside aria-label={tr("Contents", "Оглавление")}>
            {sections.map((s) => (
              <button
                key={s.index}
                className={s.text.startsWith("###") ? "sub" : ""}
                aria-current={
                  current.index === s.index ? "location" : undefined
                }
                onClick={() => visit(s.index)}
              >
                {s.title}
              </button>
            ))}
          </aside>
          <article className="cr-book reading" key={file + current.index}>
            <h2>{current.title}</h2>
            <Section file={file} source={current.text} />
            {current.index === 0 && file === "OVERLAY_DEVELOPER_GUIDE.md" && (
              <Examples />
            )}
            <div className="cr-line book-nav">
              {pos > 0 && (
                <button
                  className="link"
                  onClick={() => visit(sections[pos - 1].index)}
                >
                  <ArrowLeft />
                  {sections[pos - 1].title}
                </button>
              )}
              {pos < sections.length - 1 && (
                <button
                  className="link ml-auto"
                  onClick={() => visit(sections[pos + 1].index)}
                >
                  {sections[pos + 1].title}
                  <ArrowRight />
                </button>
              )}
            </div>
          </article>
        </div>
      ) : (
        <div className="empty">{tr("No matches", "Ничего не найдено")}</div>
      )}
    </div>
  );
}
