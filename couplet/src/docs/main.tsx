import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Segmented } from "../../../shared/tools/controls";
import { card, Check, download } from "../../../shared/tools/ui";
import { allEngines, featureEngine, type EngineId, type Mode, type Settings } from "../core/settings";
import { detectFormat, parseAss, parseSrtVtt, writeAss, writeSrt, writeVtt, type AssFile, type Cue, type SubtitleFormat } from "../core/subtitles";
import "../style.css";
import { engineName, type Strings } from "../strings";
import { translateTexts } from "../translator";
import { input, LanguageSelect, Logo, select, useSettings } from "../ui";
import { blocksOf, insertTranslations, openEpub, openPdf, pageList, pdfParagraphs, textBlocks, textOfEl, writeEpub, writeText, type Epub, type Para, type TextBlock } from "./extract";

type Kind = "pdf" | "epub" | "text" | "subtitles";

/** A loaded file, ready to translate. */
type Loaded =
  | { kind: "pdf"; name: string; doc: Awaited<ReturnType<typeof openPdf>>; pages: number }
  | { kind: "epub"; name: string; book: Epub; data: ArrayBuffer }
  | { kind: "text"; name: string; format: "txt" | "md" | "html"; blocks?: TextBlock[]; html?: Document; elements?: Element[] }
  | { kind: "subtitles"; name: string; format: SubtitleFormat; cues: Cue[]; ass?: AssFile };

function kindOf(name: string, type: string): Kind | null {
  const ext = name.toLowerCase().split(/[?#]/)[0].split(".").pop() ?? "";
  if (ext === "pdf" || type.includes("pdf")) return "pdf";
  if (ext === "epub" || type.includes("epub")) return "epub";
  if (["srt", "vtt", "ass", "ssa"].includes(ext)) return "subtitles";
  if (["txt", "md", "markdown", "html", "htm", "xhtml", "text"].includes(ext) || type.startsWith("text/")) return "text";
  return null;
}

const baseName = (n: string) => n.replace(/\.[^.]+$/, "") || "document";

async function load(name: string, type: string, data: ArrayBuffer): Promise<Loaded> {
  const kind = kindOf(name, type);
  if (kind === "pdf") {
    const doc = await openPdf(data);
    return { kind, name, doc, pages: doc.numPages };
  }
  if (kind === "epub") return { kind, name, book: await openEpub(data.slice(0)), data };
  const text = new TextDecoder().decode(data);
  if (kind === "subtitles" || detectFormat(text, name)) {
    const format = detectFormat(text, name) ?? "srt";
    if (format === "ass") {
      const ass = parseAss(text);
      return { kind: "subtitles", name, format, ass, cues: ass.lines.map((l) => l.cue) };
    }
    return { kind: "subtitles", name, format, cues: parseSrtVtt(text) };
  }
  if (/\.(html?|xhtml)$/i.test(name) || /^\s*(<!doctype html|<html)/i.test(text)) {
    const html = new DOMParser().parseFromString(text, "text/html");
    return { kind: "text", name, format: "html", html, elements: blocksOf(html) };
  }
  const md = /\.(md|markdown)$/i.test(name);
  return { kind: "text", name, format: md ? "md" : "txt", blocks: textBlocks(text, md) };
}

function Docs() {
  const { s, save, t } = useSettings();
  const [file, setFile] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(new URLSearchParams(location.search).get("url") ?? "");
  const [drag, setDrag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = `${t.docsTitle} · ${t.brand}`;
  }, [t]);

  async function open(name: string, type: string, data: ArrayBuffer) {
    setError("");
    setFile(null);
    setBusy(true);
    try {
      setFile(await load(name, type, data));
    } catch (e) {
      setError(`${t.loadFailed} ${String((e as Error).message ?? e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function fromUrl(u: string) {
    if (!u.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(u, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}`);
      const name = decodeURIComponent(new URL(u).pathname.split("/").pop() || "document.pdf");
      await open(name, res.headers.get("content-type") ?? "", await res.arrayBuffer());
    } catch (e) {
      setError(`${t.loadFailed} ${String((e as Error).message ?? e)}`);
      setBusy(false);
    }
  }

  useEffect(() => {
    const u = new URLSearchParams(location.search).get("url");
    if (u) void fromUrl(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!s) return null;

  return (
    <div
      className="mx-auto flex min-h-screen max-w-[980px] flex-col gap-5 p-4 md:p-8"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) f.arrayBuffer().then((b) => open(f.name, f.type, b));
      }}
    >
      <header className="no-print flex items-center gap-3">
        <Logo size={30} />
        <div className="flex flex-col">
          <h1 className="text-[20px] font-semibold">{t.docsTitle}</h1>
          <p className="text-[12.5px] text-[var(--muted)]">{t.docsLead}</p>
        </div>
      </header>

      <section className={`${card} no-print flex flex-col gap-4 p-5 ${drag ? "outline-2 outline-dashed outline-[var(--muted)]" : ""}`}>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => picker.current?.click()} className="rounded-full bg-[var(--button)] px-5 py-2.5 text-[14px] font-semibold text-[var(--button-fg)] hover:opacity-90">
            {t.choose}
          </button>
          <span className="text-[13px] text-[var(--muted)]">{t.drop}</span>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".pdf,.epub,.txt,.md,.markdown,.html,.htm,.xhtml,.srt,.vtt,.ass,.ssa"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) f.arrayBuffer().then((b) => open(f.name, f.type, b));
            }}
          />
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void fromUrl(url);
          }}
        >
          <input className={input} value={url} placeholder={`${t.orUrl}: https://…/paper.pdf`} onChange={(e) => setUrl(e.target.value)} aria-label={t.orUrl} />
          <button type="submit" className="rounded-full border border-[var(--line)] px-4 text-[13px] hover:border-[var(--muted)]">
            {t.load}
          </button>
        </form>
        <p className="text-[12px] text-[var(--muted)]">{(["pdf", "epub", "text", "subtitles"] as const).map((k) => t.kinds[k]).join(" · ")}</p>
        {busy && !file && <span className="spin text-[13px] text-[var(--muted)]">{t.loading}</span>}
        {error && <p className="text-[13px] text-red-600 dark:text-red-400">{error}</p>}
      </section>

      {file && <Job key={file.name + file.kind} file={file} s={s} save={save} t={t} />}
    </div>
  );
}

function Job({ file, s, save, t }: { file: Loaded; s: Settings; save: (s: Settings) => void; t: Strings }) {
  const [engine, setEngine] = useState<EngineId | "">("");
  const [mode, setMode] = useState<Mode>("bilingual");
  const [first, setFirst] = useState(false);
  const [pages, setPages] = useState("");
  const [items, setItems] = useState<{ text: string; kind?: "h" | "p"; page?: number; group?: number }[] | null>(null);
  const [out, setOut] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  // The texts to translate, read from the file (for PDFs, from the chosen pages).
  async function readItems() {
    if (file.kind === "pdf") {
      const paras: Para[] = await pdfParagraphs(file.doc, pageList(pages, file.pages), () => stop.current);
      return paras.map((p) => ({ text: p.text, kind: p.kind, page: p.page }));
    }
    if (file.kind === "epub") return file.book.chapters.flatMap((c, gi) => c.blocks.map((b) => ({ text: textOfEl(b), kind: /^h\d$/i.test(b.tagName) ? ("h" as const) : ("p" as const), group: gi })));
    if (file.kind === "text") {
      if (file.format === "html") return file.elements!.map((e) => ({ text: textOfEl(e), kind: /^h\d$/i.test(e.tagName) ? ("h" as const) : ("p" as const) }));
      return file.blocks!.map((b) => ({ text: b.text, kind: /#/.test(b.prefix) ? ("h" as const) : ("p" as const) }));
    }
    return file.cues.map((c) => ({ text: c.text }));
  }

  useEffect(() => {
    // Show what's in the file before translating (PDF pages are read when translating, as they can be many).
    if (file.kind !== "pdf") readItems().then(setItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run() {
    stop.current = false;
    setRunning(true);
    setStatus(t.loading);
    try {
      const list = file.kind === "pdf" ? await readItems() : items ?? (await readItems());
      setItems(list);
      if (!list.length || !list.some((x) => x.text.trim())) {
        setStatus(t.noText);
        return;
      }
      const results = list.map(() => "");
      setOut([...results]);
      const todo = list.map((x, i) => i).filter((i) => list[i].text.trim());
      const chunk = file.kind === "subtitles" ? 60 : 30;
      let done = 0;
      setStatus(t.progressDoc(0, todo.length));
      for (let k = 0; k < todo.length; k += chunk) {
        if (stop.current) {
          setStatus(t.stopped);
          return;
        }
        const idx = todo.slice(k, k + chunk);
        const tr = await translateTexts(s, {
          feature: "documents",
          engine: engine || undefined,
          texts: idx.map((i) => list[i].text),
          from: s.source,
          to: s.target,
          html: false,
          kind: file.kind === "subtitles" ? "subtitles" : "documents",
          title: baseName(file.name),
        });
        idx.forEach((i, j) => (results[i] = tr[j] ?? ""));
        done += idx.length;
        setOut([...results]);
        setStatus(t.progressDoc(done, todo.length));
      }
      setStatus(t.done);
    } catch (e) {
      setStatus(`${t.failed} ${String((e as Error).message ?? e)}`);
    } finally {
      setRunning(false);
    }
  }

  const finished = !!items && out.length === items.length && out.some(Boolean);
  const layout = { mode, translationFirst: first };

  async function save1() {
    const name = baseName(file.name);
    const suffix = `${s.target}${mode === "bilingual" ? " bilingual" : ""}`;
    if (file.kind === "subtitles") {
      const text = file.format === "ass" && file.ass ? writeAss(file.ass, out, layout) : file.format === "vtt" ? writeVtt(file.cues, out, layout) : writeSrt(file.cues, out, layout);
      return download(text, `${name}.${s.target}.${file.format}`);
    }
    if (file.kind === "epub") {
      const groups = file.book.chapters.map(() => [] as string[]);
      items!.forEach((it, i) => groups[it.group ?? 0].push(out[i] ?? ""));
      // A fresh copy of the book each time, so saving twice doesn't add the translations twice.
      const blob = await writeEpub(await openEpub(file.data.slice(0)), groups, { mode }, s.target, suffix);
      return download(blob, `${name}.${s.target}.epub`);
    }
    if (file.kind === "text" && file.format !== "html") return download(writeText(file.blocks!, out, { mode }, file.format === "md"), `${name}.${s.target}.${file.format}`);
    if (file.kind === "text" && file.html) {
      const doc = file.html.cloneNode(true) as Document;
      insertTranslations(doc, blocksOf(doc), out, { mode }, s.target);
      return download(`<!DOCTYPE html>\n${doc.documentElement.outerHTML}`, `${name}.${s.target}.html`, "text/html");
    }
    // PDF: a web page with the bilingual text, which prints to a new PDF.
    download(standalone(name, items!, out, mode, s.target), `${name}.${s.target}.html`, "text/html");
  }

  const total = items ? items.filter((x) => x.text.trim()).length : 0;
  const chars = items ? items.reduce((a, x) => a + x.text.length, 0) : 0;
  const note = file.kind === "pdf" ? t.pdfNote : file.kind === "epub" ? t.epubNote : file.kind === "text" ? t.textNote : t.subtitlesFileNote;

  return (
    <>
      <section className={`${card} no-print flex flex-col gap-4 p-5`}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[15px] font-semibold break-all">{file.name}</h2>
          <span className="text-[12.5px] text-[var(--muted)]">
            {file.kind === "pdf" ? `${file.pages} ${t.pages.toLowerCase()}` : items ? t.estimate(chars, total) : ""}
          </span>
        </div>
        <p className="text-[12.5px] text-[var(--muted)]">{note}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-[13px]">
          <label className="flex items-center gap-2">
            {t.to}
            <LanguageSelect t={t} label={t.to} value={s.target} onChange={(target) => save({ ...s, target })} />
          </label>
          <label className="flex items-center gap-2">
            {t.useService}
            <select className={select} value={engine} onChange={(e) => setEngine(e.target.value as EngineId | "")}>
              <option value="">{t.defaultService(engineName(s, t, featureEngine(s, "documents")))}</option>
              {allEngines(s.config).map((e) => (
                <option key={e} value={e}>
                  {engineName(s, t, e)}
                </option>
              ))}
            </select>
          </label>
          {file.kind === "pdf" && (
            <label className="flex items-center gap-2">
              {t.pages}
              <input className={`${input} w-[120px]`} value={pages} placeholder={`${t.allPages} (1-${file.pages})`} onChange={(e) => setPages(e.target.value)} aria-label={t.pages} />
            </label>
          )}
          <div className="w-[230px]">
            <Segmented<Mode>
              label={t.layout}
              value={mode}
              options={[
                ["bilingual", t.modes.bilingual],
                ["translation", t.modes.translation],
              ]}
              onChange={setMode}
            />
          </div>
          {file.kind === "subtitles" && mode === "bilingual" && <Check checked={first} onChange={setFirst} label={t.translationFirst} />}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {running ? (
            <button type="button" onClick={() => (stop.current = true)} className="rounded-full border border-[var(--line)] px-5 py-2.5 text-[14px] font-semibold hover:border-[var(--muted)]">
              {t.stop}
            </button>
          ) : (
            <button type="button" onClick={run} className="rounded-full bg-[var(--button)] px-5 py-2.5 text-[14px] font-semibold text-[var(--button-fg)] hover:opacity-90">
              {t.start}
            </button>
          )}
          {finished && !running && (
            <>
              <button type="button" onClick={save1} className="rounded-full border border-[var(--line)] px-4 py-2 text-[13.5px] font-medium hover:border-[var(--muted)]">
                {t.download}
              </button>
              {file.kind !== "subtitles" && (
                <button type="button" onClick={() => print()} className="rounded-full border border-[var(--line)] px-4 py-2 text-[13.5px] font-medium hover:border-[var(--muted)]">
                  {t.print}
                </button>
              )}
            </>
          )}
          <span role="status" aria-live="polite" className="text-[13px] text-[var(--muted)]">
            {status}
          </span>
        </div>
      </section>

      {items && (
        <article className={`${card} reader flex flex-col gap-3 p-6 md:p-10`}>
          {items.map((it, i) =>
            it.text.trim() ? (
              <div key={i} className={`flex flex-col gap-1 ${it.kind === "h" ? "pt-2" : ""}`}>
                {(mode === "bilingual" || !out[i]) && (
                  <p className={`${it.kind === "h" ? "text-[19px] font-semibold" : "text-[15px]"} leading-relaxed ${file.kind === "subtitles" ? "text-[14px]" : ""}`}>
                    {file.kind === "subtitles" && <span className="mr-2 font-mono text-[12px] text-[var(--muted)]">{fmt(file.cues[i].start)}</span>}
                    {it.text}
                  </p>
                )}
                {out[i] && (
                  <p lang={s.target} className={`${it.kind === "h" ? "text-[19px] font-semibold" : "text-[15px]"} leading-relaxed ${mode === "bilingual" ? "text-[color-mix(in_srgb,var(--foreground)_72%,transparent)]" : ""}`}>
                    {out[i]}
                  </p>
                )}
              </div>
            ) : null,
          )}
        </article>
      )}
    </>
  );
}

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** A self-contained web page with the translated document, for PDFs (opens anywhere, prints to PDF). */
function standalone(title: string, items: { text: string; kind?: "h" | "p" }[], out: string[], mode: Mode, lang: string): string {
  const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const body = items
    .map((it, i) => {
      if (!it.text.trim()) return "";
      const tag = it.kind === "h" ? "h2" : "p";
      const orig = mode === "bilingual" || !out[i] ? `<${tag}>${esc(it.text)}</${tag}>` : "";
      const tr = out[i] ? `<${tag} class="t" lang="${lang}">${esc(out[i])}</${tag}>` : "";
      return orig + tr;
    })
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{max-width:760px;margin:40px auto;padding:0 20px;font:16px/1.7 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#171717}h2{font-size:20px;margin:1.4em 0 .3em}p{margin:.6em 0 .2em}.t{color:#4a4d52;margin-top:0}</style></head><body>${body}</body></html>`;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Docs />
  </StrictMode>,
);
