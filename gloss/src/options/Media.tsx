import { Segmented } from "../../../shared/tools/controls";
import { Check } from "../../../shared/tools/ui";
import { AI_ENGINES, type EngineId, type Mode, type Settings } from "../core/settings";
import { input, select } from "../ui";
import { Note, Row, Section, type PageProps } from "./parts";

export function Media({ s, save, t }: PageProps) {
  const subs = (patch: Partial<Settings["subtitles"]>) => save({ ...s, subtitles: { ...s.subtitles, ...patch } });
  const imgs = (patch: Partial<Settings["images"]>) => save({ ...s, images: { ...s.images, ...patch } });
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.media}</h1>
      <Section title={t.subtitles} note={t.subtitlesNote}>
        <Check checked={s.subtitles.enabled} onChange={(enabled) => subs({ enabled })} label={t.subtitlesEnabled} />
        <div className="flex flex-col gap-2 pl-6">
          <Check checked={s.subtitles.youtube} onChange={(youtube) => subs({ youtube })} label={t.subtitlesYoutube} />
          <Check checked={s.subtitles.others} onChange={(others) => subs({ others })} label={t.subtitlesOthers} />
        </div>
        <Row label={t.subtitleMode}>
          <div className="w-[240px]">
            <Segmented<Mode>
              label={t.subtitleMode}
              value={s.subtitles.mode}
              options={[
                ["bilingual", t.modes.bilingual],
                ["translation", t.modes.translation],
              ]}
              onChange={(mode) => subs({ mode })}
            />
          </div>
        </Row>
        <Check checked={s.subtitles.translationFirst} onChange={(translationFirst) => subs({ translationFirst })} label={t.translationFirst} />
        <Row label={`${t.subtitleSize} (${s.subtitles.size}%)`}>
          <input type="range" min={50} max={200} step={10} value={s.subtitles.size} onChange={(e) => subs({ size: Number(e.target.value) })} aria-label={t.subtitleSize} />
        </Row>
      </Section>
      <Section title={t.pictures} note={t.picturesNote}>
        <Row label={t.features.images}>
          <select className={select} value={s.engines.images} onChange={(e) => save({ ...s, engines: { ...s.engines, images: e.target.value as EngineId } })}>
            {AI_ENGINES.map((e) => (
              <option key={e} value={e}>
                {t.engines[e]}
              </option>
            ))}
          </select>
        </Row>
        <Check checked={s.images.hoverButton} onChange={(hoverButton) => imgs({ hoverButton })} label={t.imageButton} />
        <Row label={t.minSize}>
          <input type="number" className={`${input} w-[110px]`} min={50} max={1000} step={10} value={s.images.minSize} onChange={(e) => imgs({ minSize: Number(e.target.value) })} aria-label={t.minSize} />
        </Row>
        <Note>{t.imageNeedsAi}</Note>
      </Section>
    </div>
  );
}
