import { useEffect, useState } from "react";
import { Check } from "../../../shared/tools/ui";
import { languages } from "../core/languages";
import type { Settings, SiteRule } from "../core/settings";
import { input, textarea } from "../ui";
import { lines, Note, Section, smallBtn, type PageProps } from "./parts";

/** A textarea that saves when it loses focus, so typing a new line isn't undone by the save. */
export function LinesField({ value, onSave, label, rows = 4, mono = true }: { value: string; onSave: (v: string) => void; label: string; rows?: number; mono?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <textarea
      className={mono ? textarea : input}
      rows={rows}
      spellCheck={false}
      value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onSave(text)}
    />
  );
}

export function Sites({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const setRule = (id: string, patch: Partial<SiteRule>) => set({ rules: s.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const modeSites = Object.entries(s.modeSites);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.sites}</h1>
      <Section title={t.alwaysSites} note={t.sitesNote}>
        <LinesField label={t.alwaysSites} value={s.alwaysSites.join("\n")} onSave={(v) => set({ alwaysSites: lines(v) })} />
      </Section>
      <Section title={t.neverSites}>
        <LinesField label={t.neverSites} value={s.neverSites.join("\n")} onSave={(v) => set({ neverSites: lines(v) })} />
      </Section>
      <Section title={t.autoLanguages}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {languages
            .filter((l) => l.code !== s.target)
            .map((l) => (
              <Check
                key={l.code}
                label={l[t.lang]}
                checked={s.autoLanguages.includes(l.code)}
                onChange={(on) => set({ autoLanguages: on ? [...s.autoLanguages, l.code] : s.autoLanguages.filter((x) => x !== l.code) })}
              />
            ))}
        </div>
      </Section>
      <Section title={t.siteModes}>
        {modeSites.length ? (
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {modeSites.map(([site, mode]) => (
              <li key={site} className="flex items-center gap-3">
                <span className="font-mono text-[12.5px]">{site}</span>
                <span className="text-[var(--muted)]">{t.modes[mode]}</span>
                <button
                  type="button"
                  className="ml-auto text-[12px] text-[var(--muted)] hover:text-[var(--foreground)]"
                  onClick={() => {
                    const next = { ...s.modeSites };
                    delete next[site];
                    set({ modeSites: next });
                  }}
                >
                  {t.remove}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Note>{t.none}</Note>
        )}
      </Section>
      <Section title={t.rules} note={t.rulesNote}>
        {s.rules.map((r) => (
          <div key={r.id} className="grid gap-2 rounded-2xl border border-[var(--line)] p-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
              {t.ruleMatch}
              <LinesField label={t.ruleMatch} rows={2} value={r.match} onSave={(match) => setRule(r.id, { match })} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
              {t.ruleInclude}
              <LinesField label={t.ruleInclude} rows={2} value={r.include} onSave={(include) => setRule(r.id, { include })} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
              {t.ruleExclude}
              <LinesField label={t.ruleExclude} rows={2} value={r.exclude} onSave={(exclude) => setRule(r.id, { exclude })} />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
              {t.ruleCss}
              <LinesField label={t.ruleCss} rows={2} value={r.css} onSave={(css) => setRule(r.id, { css })} />
            </label>
            <button type="button" className={`${smallBtn} justify-self-start`} onClick={() => set({ rules: s.rules.filter((x) => x.id !== r.id) })}>
              {t.remove}
            </button>
          </div>
        ))}
        <button type="button" className={`${smallBtn} self-start`} onClick={() => set({ rules: [...s.rules, { id: Math.random().toString(36).slice(2, 9), match: "", include: "", exclude: "", css: "" }] })}>
          + {t.addRule}
        </button>
      </Section>
      <Section title={t.customCss} note={t.customCssNote}>
        <LinesField label={t.customCss} value={s.css} onSave={(css) => set({ css })} />
      </Section>
    </div>
  );
}
