import { StrictMode, useDeferredValue, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../style.css";
import { find, pathText, type Step } from "../../../shared/tools/json/convert";
import { parse, stats, write, type JsonNode } from "../../../shared/tools/json/json";
import { coloured } from "../../../shared/tools/json/JsonTool";
import JsonTree from "../../../shared/tools/json/JsonTree";
import { download, errorText, mono, okText, pillBtn, useCopy, warnText } from "../../../shared/tools/ui";
import { inExtension, localeOf, pageUrl, saveSettings, useSettings } from "../env";
import { shell } from "../strings";

/** What the content script hands over: the page's text, and whether it was wrapped in a JSONP call. */
type Doc = { text: string; kind: "json" | "jsonp"; url: string };
type View = "tree" | "text" | "raw";

/** Longer text than this is cut on screen (copy and download still give all of it). */
const SHOWN = 2 * 1024 * 1024;
/** "Expand all" opens at most this many objects and arrays, so a huge document can't freeze the page. */
const MAX_OPEN = 3000;
const NONE = new Set<string>();

const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** The page's text, sent by the content script once this frame says it is ready. */
function useDoc(): Doc | null {
  const [doc, setDoc] = useState<Doc | null>(null);
  useEffect(() => {
    if (window.parent === window) {
      // Opened on its own (development): ?src= names a file to show.
      const src = inExtension ? null : new URLSearchParams(location.search).get("src");
      if (src)
        fetch(src)
          .then((r) => r.text())
          .then((text) => setDoc({ text, kind: "json", url: new URL(src, location.href).href }))
          .catch(() => setDoc({ text: "", kind: "json", url: src }));
      return;
    }
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const d = e.data as Partial<Doc> & { type?: string };
      if (d?.type === "toolbelt-json" && typeof d.text === "string") setDoc({ text: d.text, kind: d.kind === "jsonp" ? "jsonp" : "json", url: typeof d.url === "string" ? d.url : "" });
    };
    window.addEventListener("message", onMessage);
    // Nothing private is in this message, and the page's origin isn't known here.
    window.parent.postMessage({ type: "toolbelt-viewer-ready" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return doc;
}

const closeViewer = (back: boolean) => window.parent.postMessage({ type: "toolbelt-viewer-close", back }, "*");

function fileName(url: string) {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
    const clean = last.replace(/[^\w.\-一-鿿]+/g, "_");
    if (clean) return /\.json$/i.test(clean) ? clean : `${clean}.json`;
  } catch {
    // Fall through to the default name.
  }
  return "data.json";
}

/** Every object and array that has something in it, up to the limit, so they can all be opened. */
function containers(root: JsonNode): Set<string> {
  const out = new Set<string>();
  const stack: [JsonNode, Step[]][] = [[root, []]];
  while (stack.length && out.size < MAX_OPEN) {
    const [node, steps] = stack.pop()!;
    if (node.t === "object" && node.entries.length) {
      out.add(pathText(steps));
      for (let i = Math.min(node.entries.length, 100) - 1; i >= 0; i--) stack.push([node.entries[i].value, [...steps, node.entries[i].key]]);
    } else if (node.t === "array" && node.items.length) {
      out.add(pathText(steps));
      for (let i = Math.min(node.items.length, 100) - 1; i >= 0; i--) stack.push([node.items[i], [...steps, i]]);
    }
  }
  return out;
}

function Viewer() {
  const [settings, , ready] = useSettings();
  const t = shell[localeOf(settings)].viewer;
  const doc = useDoc();
  const [view, setView] = useState<View>("tree");
  const [query, setQuery] = useState("");
  const [openAll, setOpenAll] = useState(false);
  const [fold, setFold] = useState(0);
  const [picked, setPicked] = useState<{ steps: Step[]; node: JsonNode } | null>(null);
  const [copied, copy] = useCopy();

  const parsed = useMemo(() => (doc ? parse(doc.text) : null), [doc]);
  const node = parsed?.ok ? parsed.node : null;
  const formatted = useMemo(() => (node ? write(node, { indent: 2 }) : ""), [node]);
  const info = useMemo(() => (node ? stats(node) : null), [node]);
  const size = useMemo(() => (doc ? new Blob([doc.text]).size : 0), [doc]);

  // A broken document has no tree to show.
  const shownView: View = node ? view : "raw";

  const search = useDeferredValue(query.trim());
  const found = useMemo(() => {
    if (!node || !search) return null;
    const { hits, more } = find(node, search);
    const marked = new Set<string>();
    const forced = new Set<string>();
    for (const h of hits) {
      marked.add(pathText(h.steps));
      for (let i = 0; i < h.steps.length; i++) forced.add(pathText(h.steps.slice(0, i)));
    }
    return { count: hits.length, more, marked, forced };
  }, [node, search]);
  const all = useMemo(() => (node && openAll ? containers(node) : NONE), [node, openAll]);
  const forced = found ? found.forced : all;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setView("tree");
        requestAnimationFrame(() => document.getElementById("viewer-search")?.focus());
      } else if (e.key === "Escape" && typing) {
        setQuery("");
        (e.target as HTMLInputElement).blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function edit() {
    if (!doc) return;
    const w = window.open(`${pageUrl("app.html")}?tool=json&handoff=1`, "_blank");
    if (!w) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== w || e.origin !== location.origin || e.data?.type !== "toolbelt-ready") return;
      w.postMessage({ type: "toolbelt-handoff", text: doc.text }, location.origin);
      window.removeEventListener("message", onMessage);
    };
    window.addEventListener("message", onMessage);
  }

  if (!ready || !doc) return <p className="p-6 text-[13px] text-[var(--muted)]">{t.waiting}</p>;

  const status = !parsed?.ok ? (
    <span className={errorText}>{t.invalid}</span>
  ) : parsed.fixes.length ? (
    <span className={warnText}>{t.repaired}</span>
  ) : (
    <span className={okText}>{doc.kind === "jsonp" ? t.jsonp : t.valid}</span>
  );
  const out = shownView === "raw" ? doc.text : formatted;
  const seg = (v: View, label: string) => (
    <button
      key={v}
      type="button"
      role="radio"
      aria-checked={shownView === v}
      disabled={!node && v !== "raw"}
      onClick={() => setView(v)}
      className={`rounded-full px-3 py-1 text-[13px] whitespace-nowrap disabled:opacity-40 ${shownView === v ? "bg-[var(--button)] text-[var(--button-fg)]" : "hover:bg-[color-mix(in_srgb,var(--foreground)_6%,transparent)]"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--line)] bg-[var(--card)] px-4 py-2.5">
        <div role="radiogroup" aria-label={t.views} className="flex rounded-full border border-[var(--line)] p-0.5">
          {seg("tree", t.tree)}
          {seg("text", t.text)}
          {seg("raw", t.raw)}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          {status}
          <span className="text-[var(--muted)]">
            {bytes(size)}
            {info ? ` · ${t.values(info.values)}` : ""}
          </span>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {shownView === "tree" && (
            <>
              <div className="flex items-center gap-2">
                <input
                  id="viewer-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`${t.search}  /`}
                  aria-label={t.search}
                  className="w-[220px] max-w-full rounded-full border border-[var(--line)] bg-[var(--background)] px-3.5 py-1.5 text-[13px] outline-none focus:border-[var(--muted)]"
                />
                {found && <span className="text-[12px] whitespace-nowrap text-[var(--muted)]">{t.matches(found.count, found.more)}</span>}
              </div>
              <button
                type="button"
                className={pillBtn}
                onClick={() => {
                  setOpenAll(!openAll);
                  setFold(fold + 1);
                }}
              >
                {openAll ? t.collapse : t.expand}
              </button>
            </>
          )}
          <button type="button" className={pillBtn} onClick={() => copy(out, "all")}>
            {copied === "all" ? t.copied : t.copy}
          </button>
          <button type="button" className={pillBtn} onClick={() => download(out, fileName(doc.url), "application/json")}>
            {t.download}
          </button>
          <button type="button" className="rounded-full bg-[var(--button)] px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-[var(--button-fg)] hover:opacity-90" onClick={edit}>
            {t.edit}
          </button>
        </div>
      </header>

      <main className={`${mono} min-h-0 flex-1 overflow-auto px-4 py-3`}>
        {shownView === "tree" && node ? (
          <JsonTree
            key={`${search}:${fold}`}
            root={node}
            t={t}
            forced={forced}
            hits={found?.marked ?? NONE}
            picked={picked ? pathText(picked.steps) : ""}
            onPick={(steps, n) => setPicked({ steps, node: n })}
          />
        ) : (
          <>
            {out.length > SHOWN && <p className={`mb-3 font-sans text-[12px] ${warnText}`}>{t.cut}</p>}
            <pre className="break-all whitespace-pre-wrap">{shownView === "text" ? coloured(out.slice(0, SHOWN)) : out.slice(0, SHOWN)}</pre>
          </>
        )}
      </main>

      <footer className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--line)] bg-[var(--card)] px-4 py-2 text-[12px]">
        {shownView === "tree" && picked ? (
          <>
            <code className="min-w-0 truncate font-mono text-[12px]">{pathText(picked.steps)}</code>
            <button type="button" className={pillBtn} onClick={() => copy(pathText(picked.steps), "path")}>
              {copied === "path" ? t.copied : t.copyPath}
            </button>
            <button type="button" className={pillBtn} onClick={() => copy(picked.node.t === "string" ? picked.node.v : write(picked.node, { indent: 2 }), "value")}>
              {copied === "value" ? t.copied : t.copyValue}
            </button>
          </>
        ) : (
          <span className="text-[var(--muted)]">{shownView === "tree" ? t.pickHint : ""}</span>
        )}
        {window.parent !== window && (
          <span className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" className="text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline" onClick={() => closeViewer(true)}>
              {t.showRaw}
            </button>
            <button
              type="button"
              className="text-[var(--muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
              onClick={async () => {
                await saveSettings({ autoJson: false });
                closeViewer(false);
              }}
            >
              {t.turnOff}
            </button>
          </span>
        )}
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Viewer />
  </StrictMode>,
);
