import { Segmented } from "../../../shared/tools/controls";
import { Check } from "../../../shared/tools/ui";
import { ENGINES, AI_ENGINES, FEATURES, STYLES, type EngineId, type Mode, type Settings, type Style } from "../core/settings";
import { STYLE_CSS } from "../content/styles";
import { LanguageSelect, select } from "../ui";
import { Row, Section, type PageProps } from "./parts";

export function General({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.general}</h1>
      <Section>
        <Row label={t.targetLanguage}>
          <LanguageSelect t={t} label={t.targetLanguage} value={s.target} onChange={(target) => set({ target })} />
        </Row>
        <Row label={t.sourceLanguage}>
          <LanguageSelect t={t} label={t.sourceLanguage} auto value={s.source} onChange={(source) => set({ source })} />
        </Row>
        <Row label={t.uiLanguage}>
          <select className={select} value={s.ui} onChange={(e) => set({ ui: e.target.value as Settings["ui"] })}>
            {(["auto", "en", "zh"] as const).map((v) => (
              <option key={v} value={v}>
                {t.uiLanguages[v]}
              </option>
            ))}
          </select>
        </Row>
      </Section>

      <Section title={t.servicesFor} note={t.servicesForNote}>
        {FEATURES.map((f) => (
          <Row key={f} label={t.features[f]}>
            <select className={select} value={s.engines[f]} onChange={(e) => set({ engines: { ...s.engines, [f]: e.target.value as EngineId } })}>
              {(f === "images" ? AI_ENGINES : ENGINES).map((e) => (
                <option key={e} value={e}>
                  {t.engines[e]}
                </option>
              ))}
            </select>
          </Row>
        ))}
      </Section>

      <Section title={t.style}>
        <Row label={t.displayMode} note={t.modeNote}>
          <div className="w-[260px]">
            <Segmented<Mode>
              label={t.displayMode}
              value={s.mode}
              options={[
                ["bilingual", t.modes.bilingual],
                ["translation", t.modes.translation],
              ]}
              onChange={(mode) => set({ mode })}
            />
          </div>
        </Row>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t.style}>
          {STYLES.map((st) => (
            <StyleTile key={st} style={st} on={s.style === st} color={s.color} label={t.styles[st]} onPick={() => set({ style: st })} />
          ))}
        </div>
        <Row label={t.color}>
          <input type="color" value={s.color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-14 cursor-pointer rounded-lg border border-[var(--line)] bg-transparent" aria-label={t.color} />
        </Row>
        <div className="flex flex-col gap-1">
          <Check checked={s.mainOnly} onChange={(mainOnly) => set({ mainOnly })} label={t.mainOnly} />
          <p className="pl-6 text-[12px] text-[var(--muted)]">{t.mainOnlyNote}</p>
        </div>
      </Section>
    </div>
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
      className={`flex flex-col gap-1.5 rounded-xl border p-2.5 text-left text-[12px] ${on ? "border-[var(--foreground)]" : "border-[var(--line)] hover:border-[var(--muted)]"}`}
      style={{ ["--couplet-c" as string]: color }}
    >
      <span className="text-[var(--muted)]">Hello, world.</span>
      <span>
        <span className={style === "blur" ? "hover:!blur-none" : ""} style={css}>
          你好，世界。
        </span>
      </span>
      <span className="mt-auto text-[11.5px] font-medium">{label}</span>
    </button>
  );
}
