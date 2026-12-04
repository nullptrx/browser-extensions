"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale } from "../../i18n";
import { Segmented } from "../controls";
import { Check, card, download, errorText, mainBtn, mono, okText, pillBtn, textInput, useCopy, warnText, well } from "../ui";
import { usePref } from "../usePref";
import { brief, diff, find, pathText, toCsv, toGo, toStringLiteral, toTypeScript, toYaml, type Step } from "./convert";
import { getAt, stepsOf } from "./edit";
import { excerpt, parse, stats, unwrap, write, type JsonNode, type Located } from "./json";
import JsonEdit from "./JsonEdit";
import JsonTree from "./JsonTree";
import { TARGETS, VIEWS, sample, ui, type Mode, type Target, type View } from "./strings";

const EXT: Record<Target, [name: string, type: string]> = {
  yaml: ["data.yaml", "text/yaml"],
  csv: ["data.csv", "text/csv"],
  ts: ["types.ts", "text/plain"],
  go: ["types.go", "text/plain"],
  string: ["data.txt", "text/plain"],
};
const NO_PATHS = new Set<string>();

type Indent = "2" | "4" | "tab";
const MAX_FILE = 50 * 1024 * 1024;
const MAX_COLOURED = 300_000;
const MAX_SHOWN = 2_000_000;
const MAX_UNDO = 50;

const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const byteLength = (s: string) => new Blob([s]).size;

const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(?:true|false|null)\b|-?\d[\d.eE+-]*/g;

/** The output with keys, strings, numbers and literals in different colours. */
export function coloured(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] && m[2]) out.push(<span key={k++} className="text-[var(--foreground)]">{m[1]}</span>, m[2]);
    else if (m[1]) out.push(<span key={k++} className="text-emerald-700 dark:text-emerald-400">{m[1]}</span>);
    else if (m[0] === "true" || m[0] === "false" || m[0] === "null") out.push(<span key={k++} className="text-violet-700 dark:text-violet-400">{m[0]}</span>);
    else out.push(<span key={k++} className="text-sky-700 dark:text-sky-400">{m[0]}</span>);
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

/** `initialText` is what the input holds when the tool opens (the extension passes the page it is showing). */
export default function JsonTool({ locale, initialText = "" }: { locale: Locale; initialText?: string }) {
  const t = ui[locale];
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initialText);
  const [fileNote, setFileNote] = useState("");
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = usePref<Mode>("json", "mode", "format", ["format", "minify"]);
  const [indent, setIndent] = usePref<Indent>("json", "indent", "2", ["2", "4", "tab"]);
  const [sortKeys, setSortKeys] = usePref("json", "sortKeys", false);
  const [ascii, setAscii] = usePref("json", "ascii", false);
  const [view, setView] = usePref<View>("json", "view", "text", VIEWS);
  const [target, setTarget] = usePref<Target>("json", "target", "yaml", TARGETS);
  const [query, setQuery] = useState("");
  // The tree's selection, as an index path into the current document, so that it survives an edit.
  const [sel, setSel] = useState<number[] | null>(null);
  const [undo, setUndo] = useState<string[]>([]);
  // Set by a double click in the tree: the value editor of that row takes the focus.
  const [focusEditor, setFocusEditor] = useState<{ k: number; path: string } | null>(null);
  const [other, setOther] = useState("");
  const [copied, copy] = useCopy();

  const source = useDeferredValue(text);
  const result = useMemo(() => (source.trim() ? parse(source) : null), [source]);
  const output = useMemo(
    () =>
      result?.ok ? write(result.node, { indent: mode === "minify" ? 0 : indent === "tab" ? "\t" : Number(indent), sortKeys, ascii }) : "",
    [result, mode, indent, sortKeys, ascii],
  );
  const info = useMemo(() => (result?.ok ? stats(result.node) : null), [result]);
  const inner = useMemo(() => (result?.ok ? unwrap(result.node) : null), [result]);
  const shown = useMemo(
    () => (output.length <= MAX_COLOURED ? coloured(output) : output.length <= MAX_SHOWN ? output : output.slice(0, MAX_SHOWN)),
    [output],
  );

  const node = result?.ok ? result.node : null;
  const picked = useMemo(() => {
    if (!node || !sel) return null;
    const at = getAt(node, sel);
    const steps = stepsOf(node, sel);
    return at && steps ? { steps, node: at, at: sel } : null;
  }, [node, sel]);
  // Drop the selection once the document has caught up with the input and no longer has that place.
  useEffect(() => {
    if (sel && node && source === text && !picked) setSel(null);
  }, [sel, node, source, text, picked]);

  /** Writes an edited document back into the input. Key order is left alone, whatever "Sort keys" says. */
  function applyEdit(next: JsonNode, select: number[]) {
    if (next === node) return;
    setUndo((u) => [...u.slice(-(MAX_UNDO - 1)), text]);
    setText(write(next, { indent: indent === "tab" ? "\t" : Number(indent), ascii }));
    setSel(select);
  }
  function undoEdit() {
    if (!undo.length) return;
    setText(undo[undo.length - 1]);
    setUndo(undo.slice(0, -1));
  }

  const search = useDeferredValue(query.trim());
  const found = useMemo(() => {
    if (view !== "tree" || !node || !search) return null;
    const { hits, more } = find(node, search);
    const marked = new Set<string>();
    const forced = new Set<string>();
    for (const h of hits) {
      marked.add(pathText(h.steps));
      for (let i = 0; i < h.steps.length; i++) forced.add(pathText(h.steps.slice(0, i)));
    }
    return { count: hits.length, more, marked, forced };
  }, [view, node, search]);
  // Rows above the selection open too, so a child that was just added or moved to is in view.
  const forced = useMemo(() => {
    if (!picked || !picked.steps.length) return found?.forced ?? NO_PATHS;
    const all = new Set(found?.forced);
    for (let i = 0; i < picked.steps.length; i++) all.add(pathText(picked.steps.slice(0, i)));
    return all;
  }, [found, picked]);

  const converted = useMemo(() => {
    if (view !== "convert" || !node) return null;
    if (target === "csv") {
      const csv = toCsv(node);
      return csv ? { text: csv.text, note: t.csvInfo(csv.rows, csv.columns) } : { text: "", error: t.csvNo };
    }
    return { text: target === "yaml" ? toYaml(node) : target === "ts" ? toTypeScript(node) : target === "go" ? toGo(node) : toStringLiteral(node) };
  }, [view, node, target, t]);

  const otherSource = useDeferredValue(other);
  const otherResult = useMemo(() => (view === "compare" && otherSource.trim() ? parse(otherSource) : null), [view, otherSource]);
  const compared = useMemo(() => (node && otherResult?.ok ? diff(node, otherResult.node) : null), [node, otherResult]);

  async function openFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE) {
      setFileNote(t.tooBig);
      return;
    }
    setFileNote("");
    setText(await file.text());
  }

  function showInInput(at: Located) {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(at.pos, Math.min(at.pos + 1, text.length));
    // Scroll the caret's line to the middle of the box.
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.scrollTop = Math.max(0, (at.line - 1) * lineHeight - el.clientHeight / 2);
    el.scrollIntoView({ block: "nearest" });
  }

  const problem = (at: Located) => {
    const ex = excerpt(source, at);
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[13px] leading-relaxed">
          <span className="font-medium">{t.at(at.line, at.col)}</span>
          <span className="text-[var(--muted)]"> · {t.problems[at.code](at.found?.trim() ? at.found : undefined)}</span>
        </p>
        {ex.text.trim() && (
          <pre className={`${mono} ${well} overflow-x-auto px-3 py-2`}>
            {ex.text}
            {"\n"}
            <span className={errorText}>{" ".repeat(ex.caret)}^</span>
          </pre>
        )}
        <button type="button" onClick={() => showInInput(at)} className={`${pillBtn} self-start`}>
          {t.show}
        </button>
      </div>
    );
  };

  const repaired = result?.ok && result.fixes.length > 0;
  const chip = "rounded-full border border-[var(--line)] px-2.5 py-0.5";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={`${card} flex flex-col gap-4 p-5`} aria-label={t.input}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[15px] font-semibold">{t.input}</h2>
          <button type="button" onClick={() => fileRef.current?.click()} className={pillBtn}>
            {t.openFile}
          </button>
          <button type="button" onClick={() => setText(sample)} className={pillBtn}>
            {t.sample}
          </button>
          <button type="button" onClick={() => setText("")} disabled={!text} className={pillBtn}>
            {t.clear}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.txt,.jsonc,.json5,.geojson,.webmanifest,application/json,text/plain"
            className="sr-only"
            onChange={(e) => {
              openFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            setDragging(false);
            if (e.dataTransfer.files.length) {
              e.preventDefault();
              openFile(e.dataTransfer.files[0]);
            }
          }}
          aria-label={t.input}
          placeholder={t.placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={`${textInput} ${mono} h-[46dvh] min-h-[240px] resize-y whitespace-pre lg:h-[62dvh] ${dragging ? "border-[var(--muted)]" : ""}`}
        />
        <p className={`text-[12px] ${fileNote ? errorText : "text-[var(--muted)]"}`}>{fileNote || t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.output}>
        <div className="max-w-[380px]">
          <Segmented label={t.view} value={view} options={VIEWS.map((v) => [v, t.views[v]])} onChange={setView} />
        </div>
        {view === "text" && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="w-[190px]">
            <Segmented label={t.mode} value={mode} options={(["format", "minify"] as Mode[]).map((m) => [m, t.modes[m]])} onChange={setMode} />
          </div>
          {mode === "format" && (
            <label className="flex items-center gap-2 text-[13px]">
              <span className="text-[var(--muted)]">{t.indent}</span>
              <select
                value={indent}
                onChange={(e) => setIndent(e.target.value as Indent)}
                className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-[13px] outline-none"
              >
                {(["2", "4", "tab"] as Indent[]).map((v) => (
                  <option key={v} value={v}>
                    {t.indents[v]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Check checked={sortKeys} onChange={setSortKeys} label={t.sortKeys} />
          <Check checked={ascii} onChange={setAscii} label={t.ascii} />
        </div>
        )}

        <div className="flex flex-col gap-3" role="status" aria-live="polite">
          {result && (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              {!result.ok ? (
                <span className={`rounded-full bg-red-600/10 px-2.5 py-0.5 ${errorText}`}>{t.invalid}</span>
              ) : repaired ? (
                <span className={`rounded-full bg-amber-500/10 px-2.5 py-0.5 ${warnText}`}>{t.repaired}</span>
              ) : (
                <span className={`rounded-full bg-[#2f9c5c]/10 px-2.5 py-0.5 ${okText}`}>{t.valid}</span>
              )}
              {result.ok && info && (
                <>
                  <span className={chip}>{t.size(bytes(byteLength(source)), bytes(byteLength(output)))}</span>
                  <span className={chip}>{t.values(info.values)}</span>
                  {info.depth > 0 && <span className={chip}>{t.depth(info.depth)}</span>}
                </>
              )}
            </div>
          )}
          {result && !result.ok && problem(result.error)}
        </div>

        {view === "text" && (
          <>
        <pre
          className={`${mono} ${well} min-h-[160px] flex-1 overflow-auto p-4 text-[var(--muted)] lg:max-h-[62dvh] ${mode === "minify" ? "whitespace-pre-wrap break-all" : ""}`}
          tabIndex={0}
          aria-label={t.output}
        >
          {output ? shown : <span className="font-sans">{t.empty}</span>}
        </pre>
        {output.length > MAX_SHOWN && <p className="text-[12px] text-[var(--muted)]">{t.cut}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => copy(output, "copy")} disabled={!output} className={mainBtn}>
            {copied === "copy" ? t.copied : t.copy}
          </button>
          <button type="button" onClick={() => download(output, mode === "minify" ? "data.min.json" : "data.json", "application/json")} disabled={!output} className={pillBtn}>
            {t.download}
          </button>
          {repaired && (
            <button type="button" onClick={() => setText(output)} className={pillBtn}>
              {t.useRepaired}
            </button>
          )}
        </div>
          </>
        )}

        {view === "tree" && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.search}
                aria-label={t.search}
                spellCheck={false}
                autoCapitalize="off"
                className={`${textInput} min-w-0 flex-1 basis-[200px]`}
              />
              {found && <span className="text-[13px] text-[var(--muted)]">{t.matches(found.count, found.more)}</span>}
              {undo.length > 0 && (
                <button type="button" onClick={undoEdit} className={pillBtn}>
                  ↶ {t.edit.undoCount(undo.length)}
                </button>
              )}
            </div>
            <div className={`${mono} ${well} min-h-[160px] flex-1 overflow-auto p-3 lg:max-h-[54dvh]`}>
              {node ? (
                <JsonTree
                  // A new search starts from the default open state again.
                  key={search}
                  root={node}
                  t={t}
                  forced={forced}
                  hits={found?.marked ?? NO_PATHS}
                  picked={picked ? pathText(picked.steps) : ""}
                  onPick={(_steps, _node, at) => {
                    setSel(at);
                    setFocusEditor(null);
                  }}
                  onEdit={(at) => {
                    setSel(at);
                    setFocusEditor((f) => ({ k: (f?.k ?? 0) + 1, path: at.join(".") }));
                  }}
                />
              ) : (
                <span className="font-sans text-[var(--muted)]">{t.treeEmpty}</span>
              )}
            </div>
            {picked && node ? (
              <>
              <div className="flex flex-wrap items-center gap-2">
                <code className={`${mono} ${well} min-w-0 flex-1 basis-[200px] break-all px-3 py-2`}>
                  {pathText(picked.steps)}
                  {picked.at.length === 0 && <span className="font-sans text-[var(--muted)]"> · {t.edit.root}</span>}
                </code>
                <button type="button" onClick={() => copy(pathText(picked.steps), "path")} className={mainBtn}>
                  {copied === "path" ? t.copied : t.copyPath}
                </button>
                <button
                  type="button"
                  onClick={() => copy(picked.node.t === "string" ? picked.node.v : picked.node.t === "object" || picked.node.t === "array" ? write(picked.node, { indent: 2 }) : brief(picked.node), "value")}
                  className={pillBtn}
                >
                  {copied === "value" ? t.copied : t.copyValue}
                </button>
              </div>
              <JsonEdit key={picked.at.join(".")} root={node} at={picked.at} node={picked.node} t={t.edit} focus={focusEditor?.path === picked.at.join(".") ? focusEditor.k : 0} onApply={applyEdit} />
              <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.edit.rewrites}</p>
              </>
            ) : (
              node && <p className="text-[12px] text-[var(--muted)]">{t.pickHint}</p>
            )}
          </>
        )}

        {view === "convert" && (
          <>
            <div className="flex flex-col gap-2">
              <Segmented label={t.target} value={target} options={TARGETS.map((v) => [v, t.targets[v]])} onChange={setTarget} />
              <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.targetNotes[target]}</p>
            </div>
            {converted?.error ? (
              <p className={`text-[14px] leading-relaxed ${errorText}`}>{converted.error}</p>
            ) : (
              <pre className={`${mono} ${well} min-h-[160px] flex-1 overflow-auto p-4 lg:max-h-[54dvh]`} tabIndex={0} aria-label={t.targets[target]}>
                {converted?.text ? converted.text.slice(0, MAX_SHOWN) : <span className="font-sans text-[var(--muted)]">{t.convertEmpty}</span>}
              </pre>
            )}
            {(converted?.text.length ?? 0) > MAX_SHOWN && <p className="text-[12px] text-[var(--muted)]">{t.cut}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => copy(converted?.text ?? "", "converted")} disabled={!converted?.text} className={mainBtn}>
                {copied === "converted" ? t.copied : t.copy}
              </button>
              <button type="button" onClick={() => download(converted?.text ?? "", EXT[target][0], EXT[target][1])} disabled={!converted?.text} className={pillBtn}>
                {t.download}
              </button>
              {converted?.note && <span className="text-[13px] text-[var(--muted)]">{converted.note}</span>}
            </div>
          </>
        )}

        {view === "compare" && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="mr-auto text-[13px] font-medium">{t.other}</h3>
              <button
                type="button"
                onClick={() => {
                  setOther(text);
                  setText(other);
                }}
                disabled={!text && !other}
                className={pillBtn}
              >
                ⇄ {t.swapSides}
              </button>
            </div>
            <textarea
              value={other}
              onChange={(e) => setOther(e.target.value)}
              aria-label={t.other}
              placeholder={t.otherPlaceholder}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className={`${textInput} ${mono} h-[22dvh] min-h-[140px] resize-y whitespace-pre`}
            />
            <div role="status" aria-live="polite" className="flex flex-col gap-3">
              {otherResult && !otherResult.ok ? (
                <p className={`text-[13px] leading-relaxed ${errorText}`}>
                  {t.otherInvalid} {t.at(otherResult.error.line, otherResult.error.col)} · {t.problems[otherResult.error.code](otherResult.error.found?.trim() ? otherResult.error.found : undefined)}
                </p>
              ) : !compared ? (
                <p className="text-[13px] text-[var(--muted)]">{t.compareEmpty}</p>
              ) : compared.changes.length === 0 ? (
                <p className={`text-[14px] ${okText}`}>{t.same}</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2 text-[13px]">
                    {(["changed", "added", "removed"] as const).map((k) => {
                      const count = compared.changes.filter((c) => c.kind === k).length;
                      return count ? (
                        <span key={k} className={`rounded-full px-2.5 py-0.5 ${k === "added" ? `bg-[#2f9c5c]/10 ${okText}` : k === "removed" ? `bg-red-600/10 ${errorText}` : `bg-amber-500/10 ${warnText}`}`}>
                          {t.counts[k](count)}
                        </span>
                      ) : null;
                    })}
                  </div>
                  <ul className="flex flex-col divide-y divide-[var(--line)] overflow-auto rounded-2xl border border-[var(--line)] lg:max-h-[40dvh]">
                    {compared.changes.map((c, i) => (
                      <li key={i} className={`${mono} flex flex-col gap-0.5 px-3 py-2`}>
                        <span className="break-all text-[var(--foreground)]">{c.path}</span>
                        {c.before !== undefined && <span className={`break-all ${errorText}`}>− {c.before.length > 300 ? c.before.slice(0, 300) + "…" : c.before}</span>}
                        {c.after !== undefined && <span className={`break-all ${okText}`}>+ {c.after.length > 300 ? c.after.slice(0, 300) + "…" : c.after}</span>}
                      </li>
                    ))}
                  </ul>
                  {compared.more && <p className="text-[12px] text-[var(--muted)]">{t.diffMore}</p>}
                </>
              )}
            </div>
          </>
        )}

        <div className="flex flex-col gap-3" role="status" aria-live="polite">
          {result?.ok && repaired && result.error && (
            <div className="flex flex-col gap-2 text-[13px] leading-relaxed">
              <p>
                {t.repairedNote} <span className="text-[var(--muted)]">{result.fixes.map((f) => t.fixes[f]).join(locale === "zh" ? "、" : ", ")}{locale === "zh" ? "。" : "."}</span>
              </p>
              <p className="font-medium">{t.firstProblem}</p>
              {problem(result.error)}
            </div>
          )}
          {inner && (
            <p className="flex flex-wrap items-center gap-2 text-[13px]">
              {t.wrapped}
              <button type="button" onClick={() => setText(write(inner, { indent: 2 }))} className={pillBtn}>
                {t.unwrap}
              </button>
            </p>
          )}
          {info && info.duplicates.length > 0 && (
            <p className={`text-[13px] leading-relaxed ${warnText}`}>{t.duplicates(info.duplicates.map((k) => `"${k}"`).join(locale === "zh" ? "、" : ", "))}</p>
          )}
          {info && info.bigNumbers > 0 && <p className={`text-[13px] leading-relaxed ${warnText}`}>{t.big(info.bigNumbers, info.bigExample!)}</p>}
        </div>
      </section>
    </div>
  );
}
