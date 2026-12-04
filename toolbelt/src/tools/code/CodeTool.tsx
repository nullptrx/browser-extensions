import { useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../../shared/i18n";
import { Segmented } from "../../../../shared/tools/controls";
import { Check, card, download, errorText, mainBtn, mono, okText, pillBtn, textInput, useCopy, warnText, well } from "../../../../shared/tools/ui";
import { usePref } from "../../../../shared/tools/usePref";
import { DEFAULTS, actionsFor, byteLength, detect, outputName, type Action, type Indent, type Lang, type Options, type Outcome, type Strength } from "./code";
import { sample, ui, type LangChoice } from "./strings";

const MAX_FILE = 10 * 1024 * 1024;
const MAX_SHOWN = 500_000;
const LANGS: LangChoice[] = ["auto", "js", "css", "html"];
const ACTIONS: Action[] = ["beautify", "minify", "obfuscate"];

const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);

/** One worker, restarted when a newer job makes the running one pointless. */
function useTransform() {
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  const [state, setState] = useState<{ busy: boolean; outcome: Outcome | null; failed: boolean }>({ busy: false, outcome: null, failed: false });

  useEffect(() => () => worker.current?.terminate(), []);

  function run(text: string, lang: Lang, action: Action, options: Options) {
    const id = ++job.current;
    if (!text.trim()) {
      worker.current?.terminate();
      worker.current = null;
      setState({ busy: false, outcome: null, failed: false });
      return;
    }
    // A job still running is for input that has since changed: drop it rather than wait for it.
    if (state.busy) {
      worker.current?.terminate();
      worker.current = null;
    }
    try {
      worker.current ??= new Worker(new URL("./code.worker.ts", import.meta.url), { type: "module" });
    } catch {
      setState({ busy: false, outcome: null, failed: true });
      return;
    }
    const w = worker.current;
    w.onmessage = (e: MessageEvent<{ id: number; outcome: Outcome }>) => {
      if (e.data.id === job.current) setState({ busy: false, outcome: e.data.outcome, failed: false });
    };
    w.onerror = () => {
      if (id === job.current) setState({ busy: false, outcome: null, failed: true });
    };
    setState((s) => ({ ...s, busy: true, failed: false }));
    w.postMessage({ id, text, lang, action, options });
  }
  return [state, run] as const;
}

export default function CodeTool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string>();
  const [fileNote, setFileNote] = useState("");
  const [dragging, setDragging] = useState(false);
  const [choice, setChoice] = usePref<LangChoice>("code", "lang", "auto", LANGS);
  const [action, setAction] = usePref<Action>("code", "action", "beautify", ACTIONS);
  const [indent, setIndent] = usePref<Indent>("code", "indent", DEFAULTS.indent, ["2", "4", "tab"]);
  const [mangle, setMangle] = usePref("code", "mangle", DEFAULTS.mangle);
  const [dropConsole, setDropConsole] = usePref("code", "dropConsole", DEFAULTS.dropConsole);
  const [keepLicense, setKeepLicense] = usePref("code", "keepLicense", DEFAULTS.keepLicense);
  const [strength, setStrength] = usePref<Strength>("code", "strength", DEFAULTS.strength, ["low", "medium", "high"]);
  const [renameGlobals, setRenameGlobals] = usePref("code", "renameGlobals", DEFAULTS.renameGlobals);
  const [unicode, setUnicode] = usePref("code", "unicode", DEFAULTS.unicode);
  const [selfDefending, setSelfDefending] = usePref("code", "selfDefending", DEFAULTS.selfDefending);
  const [debugProtection, setDebugProtection] = usePref("code", "debugProtection", DEFAULTS.debugProtection);
  const [copied, copy] = useCopy();
  const [state, run] = useTransform();

  const guessed = useMemo(() => detect(text), [text]);
  const lang: Lang = choice === "auto" ? guessed : choice;
  const allowed = actionsFor(lang).includes(action);
  const options = useMemo<Options>(
    () => ({ indent, mangle, dropConsole, keepLicense, strength, renameGlobals, unicode, selfDefending, debugProtection }),
    [indent, mangle, dropConsole, keepLicense, strength, renameGlobals, unicode, selfDefending, debugProtection],
  );

  // Typing settles for a moment before the work starts; heavier work waits a little longer.
  useEffect(() => {
    if (!allowed) return;
    const timer = setTimeout(() => run(text, lang, action, options), action === "obfuscate" ? 450 : 200);
    return () => clearTimeout(timer);
    // `run` is recreated every render and reads the latest state itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, lang, action, options, allowed]);

  async function openFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE) {
      setFileNote(t.tooBig);
      return;
    }
    setFileNote("");
    setFileName(file.name);
    setText(await file.text());
  }

  const outcome = allowed ? state.outcome : null;
  const output = outcome?.ok ? outcome.text : "";
  const before = useMemo(() => byteLength(text), [text]);
  const after = useMemo(() => byteLength(output), [output]);
  const chip = "rounded-full border border-[var(--line)] px-2.5 py-0.5";
  const change =
    !output || !before
      ? null
      : after <= before
        ? { text: t.smaller(Math.round((1 - after / before) * 100)), tone: action === "beautify" ? "" : okText }
        : { text: t.larger((after / before).toFixed(after / before < 10 ? 1 : 0)), tone: action === "minify" ? warnText : "" };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.input}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[15px] font-semibold">{t.input}</h2>
          <button type="button" onClick={() => fileRef.current?.click()} className={pillBtn}>
            {t.openFile}
          </button>
          <button
            type="button"
            onClick={() => {
              setFileName(undefined);
              setText(sample);
            }}
            className={pillBtn}
          >
            {t.sample}
          </button>
          <button
            type="button"
            onClick={() => {
              setFileName(undefined);
              setText("");
            }}
            disabled={!text}
            className={pillBtn}
          >
            {t.clear}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".js,.mjs,.cjs,.css,.html,.htm,.txt,text/javascript,text/css,text/html,text/plain"
            className="sr-only"
            onChange={(e) => {
              openFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="w-full max-w-[340px]">
            <Segmented label={t.language} value={choice} options={LANGS.map((v) => [v, t.langs[v]])} onChange={setChoice} />
          </div>
          {choice === "auto" && text.trim() && <span className="text-[13px] text-[var(--muted)]">{t.detected(t.langs[guessed])}</span>}
        </div>
        <textarea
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
          className={`${textInput} ${mono} h-[44dvh] min-h-[240px] resize-y whitespace-pre lg:h-[58dvh] ${dragging ? "border-[var(--muted)]" : ""}`}
        />
        <p className={`text-[12px] ${fileNote ? errorText : "text-[var(--muted)]"}`}>{fileNote || t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.output}>
        <div className="w-full max-w-[340px]">
          <Segmented label={t.action} value={action} options={ACTIONS.map((a) => [a, t.actions[a]])} onChange={setAction} />
        </div>

        {action === "beautify" && (
          <label className="flex items-center gap-2 text-[13px]">
            <span className="text-[var(--muted)]">{t.indent}</span>
            <select value={indent} onChange={(e) => setIndent(e.target.value as Indent)} className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-[13px] outline-none">
              {(["2", "4", "tab"] as Indent[]).map((v) => (
                <option key={v} value={v}>
                  {t.indents[v]}
                </option>
              ))}
            </select>
          </label>
        )}
        {action === "minify" && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {lang !== "css" && <Check checked={mangle} onChange={setMangle} label={t.mangle} />}
            {lang !== "css" && <Check checked={dropConsole} onChange={setDropConsole} label={t.dropConsole} />}
            <Check checked={keepLicense} onChange={setKeepLicense} label={t.keepLicense} />
          </div>
        )}
        {action === "obfuscate" && allowed && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <div className="w-full max-w-[300px]">
                <Segmented label={t.strength} value={strength} options={(["low", "medium", "high"] as Strength[]).map((s) => [s, t.strengths[s]])} onChange={setStrength} />
              </div>
              <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.strengthNotes[strength]}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Check checked={renameGlobals} onChange={setRenameGlobals} label={t.renameGlobals} />
              <Check checked={unicode} onChange={setUnicode} label={t.unicode} />
              <Check checked={selfDefending} onChange={setSelfDefending} label={t.selfDefending} />
              <Check checked={debugProtection} onChange={setDebugProtection} label={t.debugProtection} />
            </div>
            {renameGlobals && <p className={`text-[12px] leading-relaxed ${warnText}`}>{t.renameGlobalsNote}</p>}
          </div>
        )}

        <div className="flex min-h-[26px] flex-wrap items-center gap-2 text-[13px]" role="status" aria-live="polite">
          {!allowed ? (
            <span className={warnText}>{t.obfuscateOnlyJs}</span>
          ) : state.failed ? (
            <span className={errorText}>{t.failed}</span>
          ) : (
            <>
              {output && <span className={chip}>{t.size(bytes(before), bytes(after))}</span>}
              {change && <span className={`${chip} ${change.tone}`}>{change.text}</span>}
              {state.busy && <span className="text-[var(--muted)]">{t.working}</span>}
            </>
          )}
        </div>

        {outcome && !outcome.ok ? (
          <div className={`${well} flex flex-col gap-1 px-4 py-3 text-[13px] leading-relaxed`}>
            <p className={`font-medium ${errorText}`}>{t.error}</p>
            <p className={`${mono} break-words`}>
              {outcome.line ? `${t.at(outcome.line, outcome.col)} · ` : ""}
              {outcome.message}
            </p>
          </div>
        ) : (
          <pre
            className={`${mono} ${well} min-h-[160px] flex-1 overflow-auto p-4 lg:max-h-[58dvh] ${action === "beautify" ? "" : "break-all whitespace-pre-wrap"} ${state.busy ? "opacity-60" : ""}`}
            tabIndex={0}
            aria-label={t.output}
          >
            {output ? output.slice(0, MAX_SHOWN) : <span className="font-sans text-[var(--muted)]">{t.empty}</span>}
          </pre>
        )}
        {output.length > MAX_SHOWN && <p className="text-[12px] text-[var(--muted)]">{t.cut}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => copy(output)} disabled={!output} className={mainBtn}>
            {copied ? t.copied : t.copy}
          </button>
          <button type="button" onClick={() => download(output, outputName(fileName, lang, action), "text/plain")} disabled={!output} className={pillBtn}>
            {t.download}
          </button>
          <button type="button" onClick={() => setText(output)} disabled={!output || output === text} className={pillBtn}>
            {t.useResult}
          </button>
        </div>
        {action === "obfuscate" && allowed && <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.obfuscateNote}</p>}
      </section>
    </div>
  );
}
