import { useEffect, useRef, useState, type ReactNode } from "react";
import { download } from "../../../shared/tools/ui";
import { BUILT_IN_EXPERTS, expertFor } from "../core/experts";
import { AUTO_EXPERT, DEFAULT_SYSTEM_PROMPT, siteKey, type Expert, type Settings } from "../core/settings";
import type { Term } from "../core/text";
import { Icon } from "../icons";
import { expertName } from "../strings";
import { ExpertIcon, input, textarea, Tick } from "../ui";
import { link, listRow, Note, PageHead, panel, PanelTitle, Row, smallBtn, type PageProps } from "./parts";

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
  const [open, setOpen] = useState<string | null>(null);
  const [probe, setProbe] = useState("");
  const o = t.o;
  const toggle = (id: string) => setOpen(open === id ? null : id);

  const setExpert = (id: string, patch: Partial<Expert>) => set({ experts: s.experts.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  function addExpert(from?: Expert) {
    const id = `x${Date.now().toString(36)}`;
    const name = from ? o.copyOf(expertName(s, t, from.id)) : o.newExpertName;
    set({ experts: [...s.experts, { id, name, prompt: from?.prompt ?? "" }] });
    setOpen(id);
  }
  function removeExpert(id: string) {
    set({
      experts: s.experts.filter((e) => e.id !== id),
      ai: s.ai.expert === id ? { ...s.ai, expert: AUTO_EXPERT } : s.ai,
      expertSites: Object.fromEntries(Object.entries(s.expertSites).filter(([, e]) => e !== id)),
    });
    setOpen(null);
  }

  // The address box: which expert a page would get, and why.
  const probeUrl = /^[a-z]+:\/\//i.test(probe.trim()) ? probe.trim() : probe.trim() ? `https://${probe.trim()}` : "";
  const probed = probeUrl ? expertFor(s, probeUrl) : null;
  const probeWhy = probeUrl && siteKey(probeUrl) in s.expertSites ? t.pop.forSite : s.ai.expert === AUTO_EXPERT ? o.bySite : "";

  const row = (id: string, note: string, tag: ReactNode, form: ReactNode) => {
    const isOpen = open === id;
    const inUse = s.ai.expert === id;
    return (
      <div key={id}>
        <button
          type="button"
          aria-expanded={isOpen}
          data-on={inUse}
          onClick={() => toggle(id)}
          style={{ "--c": "var(--accent)" } as React.CSSProperties}
          className={`pick-row flex min-h-[34px] w-full items-center gap-3.5 border-t border-[var(--line)] px-3.5 text-left font-normal ${isOpen ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}
        >
          <span className={`inline-flex w-[132px] shrink-0 items-center gap-[9px] ${inUse ? "font-medium" : ""}`}>
            <ExpertIcon s={s} id={id} />
            <span className="truncate">{expertName(s, t, id)}</span>
          </span>
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--muted)]">{note}</span>
          {tag && <span className="text-[11.5px] whitespace-nowrap text-[var(--faint)]">{tag}</span>}
          <span className={`text-[var(--faint)] transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
        </button>
        {isOpen && <div className="grid grid-cols-[132px_1fr] gap-x-3.5 bg-[var(--hover)] px-3.5 pt-0.5 pb-3">{form}</div>}
      </div>
    );
  };
  const actions = (id: string, children?: ReactNode) => (
    <span className="col-start-2 flex items-center gap-3.5 pt-1.5">
      {children}
      <span className="flex-1" />
      {s.ai.expert !== id && (
        <button type="button" className={smallBtn} onClick={() => setAi({ expert: id })}>
          {o.use}
        </button>
      )}
    </span>
  );
  const promptBox = (text: string) => (
    <>
      <span className="pt-1.5 text-[12.5px] text-[var(--muted)]">{o.sentToAi}</span>
      <p className="rounded-md bg-[var(--card)] px-2 py-1.5 font-mono text-[12.5px] leading-normal shadow-[inset_0_0_0_1px_var(--line)]">{text}</p>
    </>
  );

  return (
    <>
      <PageHead title={t.nav.ai}>
        <span className="text-[12.5px] text-[var(--faint)]">{o.aiOnly}</span>
      </PageHead>

      <section className={panel}>
        <label className="flex items-center gap-2.5 border-b border-[var(--line)] bg-[var(--hover)] px-3 py-2">
          <Icon name="search" size={14} className="text-[var(--faint)]" />
          <input value={probe} onChange={(e) => setProbe(e.target.value)} placeholder={o.testUrl} spellCheck={false} className="min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-[var(--faint)]" />
          {probed && (
            <span className="flex items-center gap-1.5 text-[13px] whitespace-nowrap">
              → <b className="font-medium">{expertName(s, t, probed.id)}</b>
              {probeWhy && <span className="text-[var(--faint)]">· {probeWhy}</span>}
            </span>
          )}
        </label>
        <PanelTitle>{o.experts}</PanelTitle>
        <div className="[&>div:first-child>button]:border-t-0">
          {row(AUTO_EXPERT, t.expertNotes.auto, s.ai.expert === AUTO_EXPERT ? o.inUse : "", <>
            <span />
            <span className="pt-1.5">
              <Note>{t.expertNotes.auto}</Note>
            </span>
            {actions(AUTO_EXPERT)}
          </>)}
          {BUILT_IN_EXPERTS.map((e) =>
            row(e.id, t.expertNotes[e.id], s.ai.expert === e.id ? o.inUse : "", <>
              {promptBox(e.prompt || "—")}
              {actions(
                e.id,
                <>
                  <span className="text-[12px] text-[var(--faint)]">{o.builtIn}</span>
                  <button type="button" className={`${link} text-[var(--foreground)]`} onClick={() => addExpert(e)}>
                    {o.duplicate}
                  </button>
                </>,
              )}
            </>),
          )}
          {s.experts.map((e) =>
            row(e.id, e.prompt.split("\n")[0], s.ai.expert === e.id ? o.inUse : t.customExpert, <>
              <span className="flex h-[30px] items-center text-[12.5px] text-[var(--muted)]">{o.name}</span>
              <span className="flex h-[30px] items-center">
                <input className={`${input} h-6 max-w-[260px] py-0 text-[13px]`} value={e.name ?? ""} onChange={(ev) => setExpert(e.id, { name: ev.target.value })} aria-label={o.name} />
              </span>
              <span className="pt-1.5 text-[12.5px] text-[var(--muted)]">{o.sentToAi}</span>
              <span className="flex flex-col gap-1 pt-1">
                <BlurText className={`${textarea} min-h-[84px] text-[12.5px]`} value={e.prompt} onSave={(prompt) => setExpert(e.id, { prompt })} label={o.sentToAi} />
                <Note>{o.sentNote}</Note>
              </span>
              {actions(
                e.id,
                <button type="button" className={link} onClick={() => removeExpert(e.id)}>
                  {t.remove}
                </button>,
              )}
            </>),
          )}
          <div>
            <button type="button" onClick={() => addExpert()} className="flex min-h-9 w-full items-center border-t border-[var(--line)] bg-[var(--hover)] px-3.5 text-left text-[12.5px] hover:bg-[color-mix(in_srgb,var(--foreground)_6%,transparent)]">
              {o.newExpert}
            </button>
          </div>
        </div>
      </section>

      <section className={panel}>
        <Expander id="glossary" open={open} toggle={toggle} label={t.glossary} note={o.glossaryRowNote} side={<span className="text-[var(--muted)]">{o.terms(s.glossary.filter((x) => x.source).length)}</span>}>
          <Glossary s={s} save={save} t={t} />
        </Expander>
        <button type="button" role="checkbox" aria-checked={s.privacy} onClick={() => set({ privacy: !s.privacy })} className={`${listRow} w-full text-left hover:bg-[var(--hover)]`}>
          <span>
            {t.privacy} <span className="text-[12px] text-[var(--faint)]">{o.privacyRowNote}</span>
          </span>
          <span className="ml-auto">
            <Tick on={s.privacy} />
          </span>
        </button>
        <Expander id="advanced" open={open} toggle={toggle} label={o.advanced} note={o.aiAdvancedNote}>
          <div className="flex flex-col gap-2">
            <Note>{t.promptNote}</Note>
            <BlurText className={`${textarea} min-h-[150px] text-[12.5px]`} value={s.ai.systemPrompt} placeholder={DEFAULT_SYSTEM_PROMPT} onSave={(systemPrompt) => setAi({ systemPrompt })} label={t.prompt} />
            {s.ai.systemPrompt && (
              <button type="button" className={`${smallBtn} self-start`} onClick={() => setAi({ systemPrompt: "" })}>
                {t.reset}
              </button>
            )}
            <button type="button" role="checkbox" aria-checked={s.ai.pageContext} onClick={() => setAi({ pageContext: !s.ai.pageContext })} className="flex min-h-[30px] items-center gap-2 text-left">
              <Tick on={s.ai.pageContext} />
              {t.pageContext}
            </button>
            <Num label={t.temperature} v={s.ai.temperature} min={0} max={2} step={0.1} on={(temperature) => setAi({ temperature })} />
            <Num label={t.batchItems} v={s.ai.batchItems} min={1} max={100} step={1} on={(batchItems) => setAi({ batchItems })} />
            <Num label={t.batchChars} v={s.ai.batchChars} min={200} max={20000} step={100} on={(batchChars) => setAi({ batchChars })} />
            <Num label={t.concurrency} v={s.ai.concurrency} min={1} max={10} step={1} on={(concurrency) => setAi({ concurrency })} />
          </div>
        </Expander>
      </section>
    </>
  );
}

const Num = ({ label, v, min, max, step, on }: { label: string; v: number; min: number; max: number; step: number; on: (v: number) => void }) => (
  <Row label={label}>
    <input type="number" className={`${input} h-6 w-[96px] py-0 text-[13px]`} value={v} min={min} max={max} step={step} onChange={(e) => on(Number(e.target.value))} aria-label={label} />
  </Row>
);

/** A list row that opens to show more below it. */
export function Expander({ id, open, toggle, label, note, side, children }: { id: string; open: string | null; toggle: (id: string) => void; label: ReactNode; note?: ReactNode; side?: ReactNode; children: ReactNode }) {
  const isOpen = open === id;
  return (
    <div className="border-t border-[var(--line)] first:border-t-0">
      <button type="button" aria-expanded={isOpen} onClick={() => toggle(id)} className={`${listRow} w-full border-t-0 text-left ${isOpen ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}>
        <span>
          {label} {note && <span className="text-[12px] text-[var(--faint)]">{note}</span>}
        </span>
        <span className="ml-auto inline-flex items-center gap-2">
          {side}
          <span className={`text-[var(--faint)] transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
        </span>
      </button>
      {isOpen && <div className="bg-[var(--hover)] px-3.5 pt-1 pb-3.5">{children}</div>}
    </div>
  );
}

/** A textarea that saves when it loses focus, so typing isn't interrupted by saves. */
export function BlurText({ value, onSave, label, className, placeholder }: { value: string; onSave: (v: string) => void; label: string; className: string; placeholder?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <textarea className={className} value={text} placeholder={placeholder} spellCheck={false} aria-label={label} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onSave(text)} />;
}

function Glossary({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const file = useRef<HTMLInputElement>(null);
  const terms = s.glossary;
  const setTerm = (i: number, patch: Partial<Term>) => set({ glossary: terms.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const cell = `${input} h-6 py-0 text-[13px]`;
  return (
    <div className="flex flex-col gap-2">
      {terms.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1 text-[12px] text-[var(--faint)]">
            <span>{t.term}</span>
            <span>{t.termTarget}</span>
            <span>{t.termNote}</span>
            <span className="w-5" />
          </div>
          {terms.map((x, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1">
              <input className={cell} value={x.source} onChange={(e) => setTerm(i, { source: e.target.value })} aria-label={t.term} />
              <input className={cell} value={x.target} onChange={(e) => setTerm(i, { target: e.target.value })} aria-label={t.termTarget} />
              <input className={cell} value={x.note ?? ""} onChange={(e) => setTerm(i, { note: e.target.value || undefined })} aria-label={t.termNote} />
              <button type="button" className="w-5 text-[var(--muted)] hover:text-[var(--foreground)]" aria-label={t.remove} onClick={() => set({ glossary: terms.filter((_, k) => k !== i) })}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3.5">
        <button type="button" className={smallBtn} onClick={() => set({ glossary: [...terms, { source: "", target: "" }] })}>
          + {t.addTerm}
        </button>
        <button type="button" className={link} onClick={() => file.current?.click()}>
          {t.importCsv}
        </button>
        {terms.length > 0 && (
          <button type="button" className={link} onClick={() => download("\ufeff" + terms.map((x) => [x.source, x.target, x.note ?? ""].map(csvCell).join(",")).join("\n"), "couplet-glossary.csv", "text/csv")}>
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
      <button type="button" role="checkbox" aria-checked={s.glossaryForMachine} onClick={() => set({ glossaryForMachine: !s.glossaryForMachine })} className="flex min-h-[26px] items-center gap-2 text-left">
        <Tick on={s.glossaryForMachine} />
        {t.glossaryForMachine}
      </button>
    </div>
  );
}
