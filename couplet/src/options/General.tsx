import { useRef } from "react";
import { STYLES, type Mode, type Settings, type Style } from "../core/settings";
import { STYLE_CSS } from "../content/styles";
import { languageOptions, Seg, Tick } from "../ui";
import { listRow, PageHead, panel, PanelTitle, type PageProps } from "./parts";

/** The accent colours offered as swatches; "Custom" opens the colour picker. */
const SWATCHES = ["#2f7cf6", "#0e9f8c", "#e0763a", "#d6457a", "#6a5be0", "#8a8f98"];

export function General({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const picker = useRef<HTMLInputElement>(null);
  const custom = !SWATCHES.includes(s.color.toLowerCase());
  return (
    <>
      <PageHead title={t.nav.general} />
      <section className={panel}>
        <div className={listRow}>
          {t.targetLanguage}
          <select aria-label={t.targetLanguage} className="ghost-select ml-auto" value={s.target} onChange={(e) => set({ target: e.target.value })}>
            {languageOptions(t)}
          </select>
        </div>
        <div className={listRow}>
          {t.sourceLanguage}
          <select aria-label={t.sourceLanguage} className="ghost-select ml-auto" value={s.source} onChange={(e) => set({ source: e.target.value })}>
            {languageOptions(t, t.lang === "zh" ? "自动检测" : "Detect")}
          </select>
        </div>
        <div className={listRow}>
          {t.pop.show}
          <span className="ml-auto">
            <Seg<Mode>
              label={t.pop.show}
              value={s.mode}
              options={[
                ["bilingual", t.modes.bilingual],
                ["translation", t.modes.translation],
              ]}
              onChange={(mode) => set({ mode })}
            />
          </span>
        </div>
        <button type="button" role="checkbox" aria-checked={s.mainOnly} onClick={() => set({ mainOnly: !s.mainOnly })} className={`${listRow} w-full text-left hover:bg-[var(--hover)]`}>
          <span>
            {t.mainOnly} <span className="text-[11px] text-[var(--faint)]">{t.mainOnlyNote}</span>
          </span>
          <span className="ml-auto">
            <Tick on={s.mainOnly} />
          </span>
        </button>
        <div className={listRow}>
          {t.uiLanguage}
          <select aria-label={t.uiLanguage} className="ghost-select ml-auto" value={s.ui} onChange={(e) => set({ ui: e.target.value as Settings["ui"] })}>
            <option value="auto">{t.o.followBrowser}</option>
            <option value="en">English</option>
            <option value="zh">简体中文</option>
          </select>
        </div>
      </section>

      <section className={panel}>
        <PanelTitle>
          {t.o.styleHead}
          <span className="flex-1" />
          <span className="inline-flex items-center gap-2" role="radiogroup" aria-label={t.color}>
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={s.color.toLowerCase() === c}
                aria-label={c}
                onClick={() => set({ color: c })}
                className="h-4 w-4 rounded-full"
                style={{ background: c, boxShadow: s.color.toLowerCase() === c ? `0 0 0 2px var(--card), 0 0 0 3.5px ${c}` : undefined }}
              />
            ))}
            <button type="button" onClick={() => picker.current?.click()} className={`inline-flex items-center gap-1.5 text-[11.5px] ${custom ? "text-[var(--foreground)]" : "text-[var(--muted)]"} hover:text-[var(--foreground)]`}>
              {custom && <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />}
              {t.o.custom}
            </button>
            <input ref={picker} type="color" value={s.color} onChange={(e) => set({ color: e.target.value })} className="sr-only" tabIndex={-1} aria-label={t.color} />
          </span>
        </PanelTitle>
        <div className="grid grid-cols-4 gap-1.5 px-3 pt-1 pb-3 md:grid-cols-8" role="radiogroup" aria-label={t.style}>
          {STYLES.map((st) => (
            <StyleTile key={st} style={st} on={s.style === st} color={s.color} label={t.styles[st]} onPick={() => set({ style: st })} />
          ))}
        </div>
      </section>
    </>
  );
}

/** One style as a small sample: an English line with a Chinese translation in that style. */
function StyleTile({ style, on, color, label, onPick }: { style: Style; on: boolean; color: string; label: string; onPick: () => void }) {
  const css = Object.fromEntries(
    STYLE_CSS[style]
      .split(";")
      .filter(Boolean)
      .map((d) => {
        const i = d.indexOf(":");
        return [d.slice(0, i).trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), d.slice(i + 1).trim()];
      }),
  );
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`flex min-w-0 flex-col gap-0.5 rounded-lg px-2 pt-[7px] pb-1.5 text-left font-serif ${on ? "bg-[color-mix(in_srgb,var(--accent)_6%,transparent)] shadow-[inset_0_0_0_1.5px_var(--accent)]" : "shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1px_var(--muted)]"}`}
      style={{ ["--couplet-c" as string]: color }}
    >
      <span className="truncate text-[10.5px] text-[var(--faint)]">Hello, world.</span>
      <span className="text-[11.5px] whitespace-nowrap">
        <span className={style === "blur" ? "hover:!blur-none" : ""} style={css}>
          你好，世界。
        </span>
      </span>
      <span className={`mt-[3px] font-sans text-[10.5px] ${on ? "font-medium text-[var(--foreground)]" : "text-[var(--muted)]"}`}>{label}</span>
    </button>
  );
}
