import { useRef } from "react";
import { download, Check } from "../../../shared/tools/ui";
import { DEFAULT_SYSTEM_PROMPT, type Settings } from "../core/settings";
import type { Term } from "../core/text";
import { input, textarea } from "../ui";
import { Note, Row, Section, smallBtn, type PageProps } from "./parts";

/** One CSV line into fields (quotes allowed). */
function csvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === "," || c === "\t") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

export const termsFromCsv = (text: string): Term[] =>
  text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map(csvLine)
    .filter((f) => f[0] && f[1] !== undefined && !/^(source|term|原词)$/i.test(f[0]))
    .map(([source, target, note]) => ({ source, target: target ?? "", ...(note ? { note } : {}) }));

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function Ai({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const setAi = (patch: Partial<Settings["ai"]>) => save({ ...s, ai: { ...s.ai, ...patch } });
  const file = useRef<HTMLInputElement>(null);
  const terms = s.glossary;
  const setTerm = (i: number, patch: Partial<Term>) => set({ glossary: terms.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const num = (label: string, v: number, min: number, max: number, step: number, on: (v: number) => void) => (
    <Row label={label}>
      <input type="number" className={`${input} w-[110px]`} value={v} min={min} max={max} step={step} onChange={(e) => on(Number(e.target.value))} aria-label={label} />
    </Row>
  );
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.ai}</h1>
      <Section title={t.prompt} note={t.promptNote}>
        <textarea className={`${textarea} min-h-[170px]`} value={s.ai.systemPrompt} placeholder={DEFAULT_SYSTEM_PROMPT} onChange={(e) => setAi({ systemPrompt: e.target.value })} aria-label={t.prompt} />
        <Row label={t.extra} note={t.extraNote}>
          <input className={`${input} max-w-[420px]`} value={s.ai.extra} placeholder={t.extraPlaceholder} onChange={(e) => setAi({ extra: e.target.value })} aria-label={t.extra} />
        </Row>
        <Check checked={s.ai.pageContext} onChange={(pageContext) => setAi({ pageContext })} label={t.pageContext} />
        {num(t.temperature, s.ai.temperature, 0, 2, 0.1, (temperature) => setAi({ temperature }))}
        {num(t.batchItems, s.ai.batchItems, 1, 100, 1, (batchItems) => setAi({ batchItems }))}
        {num(t.batchChars, s.ai.batchChars, 200, 20000, 100, (batchChars) => setAi({ batchChars }))}
        {num(t.concurrency, s.ai.concurrency, 1, 10, 1, (concurrency) => setAi({ concurrency }))}
        {s.ai.systemPrompt && (
          <button type="button" className={`${smallBtn} self-start`} onClick={() => setAi({ systemPrompt: "" })}>
            {t.reset}
          </button>
        )}
      </Section>

      <Section title={t.glossary} note={t.glossaryNote}>
        {terms.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1.5 text-[12px] text-[var(--muted)]">
              <span>{t.term}</span>
              <span>{t.termTarget}</span>
              <span>{t.termNote}</span>
              <span />
            </div>
            {terms.map((x, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1.5">
                <input className={input} value={x.source} onChange={(e) => setTerm(i, { source: e.target.value })} aria-label={t.term} />
                <input className={input} value={x.target} onChange={(e) => setTerm(i, { target: e.target.value })} aria-label={t.termTarget} />
                <input className={input} value={x.note ?? ""} onChange={(e) => setTerm(i, { note: e.target.value || undefined })} aria-label={t.termNote} />
                <button type="button" className="px-2 text-[var(--muted)] hover:text-[var(--foreground)]" aria-label={t.remove} onClick={() => set({ glossary: terms.filter((_, k) => k !== i) })}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={smallBtn} onClick={() => set({ glossary: [...terms, { source: "", target: "" }] })}>
            + {t.addTerm}
          </button>
          <button type="button" className={smallBtn} onClick={() => file.current?.click()}>
            {t.importCsv}
          </button>
          {terms.length > 0 && (
            <button type="button" className={smallBtn} onClick={() => download("﻿" + terms.map((x) => [x.source, x.target, x.note ?? ""].map(csvCell).join(",")).join("\n"), "couplet-glossary.csv", "text/csv")}>
              {t.exportCsv}
            </button>
          )}
          <input
            ref={file}
            type="file"
            accept=".csv,.tsv,.txt,text/csv"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const add = termsFromCsv(await f.text());
              const known = new Set(terms.map((x) => x.source.toLowerCase()));
              set({ glossary: [...terms, ...add.filter((x) => !known.has(x.source.toLowerCase()))] });
            }}
          />
        </div>
        <Check checked={s.glossaryForMachine} onChange={(glossaryForMachine) => set({ glossaryForMachine })} label={t.glossaryForMachine} />
      </Section>

      <Section title={t.privacy}>
        <Check checked={s.privacy} onChange={(privacy) => set({ privacy })} label={t.privacy} />
        <Note>{t.privacyNote}</Note>
      </Section>
    </div>
  );
}
