import { aiEngines, type Mode, type Settings } from "../core/settings";
import { Seg } from "../ui";
import { EnginePicker } from "./Services";
import {
  ListPanel,
  ListRow,
  PageHead,
  range,
  TickRow,
  type PageProps,
} from "./parts";

export function Media({ s, save, t }: PageProps) {
  const subs = (patch: Partial<Settings["subtitles"]>) =>
    save({ ...s, subtitles: { ...s.subtitles, ...patch } });
  const imgs = (patch: Partial<Settings["images"]>) =>
    save({ ...s, images: { ...s.images, ...patch } });
  const off = !s.subtitles.enabled;
  return (
    <>
      <PageHead title={t.nav.media} />
      <ListPanel title={t.subtitles} note={t.subtitlesNote}>
        <TickRow
          label={t.subtitlesEnabled}
          on={s.subtitles.enabled}
          onChange={(enabled) => subs({ enabled })}
        />
        {!off && (
          <>
            <TickRow
              indent
              label={t.subtitlesYoutube}
              on={s.subtitles.youtube}
              onChange={(youtube) => subs({ youtube })}
            />
            <TickRow
              indent
              label={t.subtitlesOthers}
              on={s.subtitles.others}
              onChange={(others) => subs({ others })}
            />
            <ListRow label={t.subtitleMode}>
              <Seg<Mode>
                label={t.subtitleMode}
                value={s.subtitles.mode}
                options={[
                  ["bilingual", t.modes.bilingual],
                  ["translation", t.modes.translation],
                ]}
                onChange={(mode) => subs({ mode })}
              />
            </ListRow>
            <TickRow
              label={t.translationFirst}
              on={s.subtitles.translationFirst}
              onChange={(translationFirst) => subs({ translationFirst })}
            />
            <ListRow label={t.subtitleSize}>
              <span className="tabular w-9 text-right text-[11.5px] text-[var(--muted)]">
                {s.subtitles.size}%
              </span>
              <input
                type="range"
                className={range}
                min={50}
                max={200}
                step={10}
                value={s.subtitles.size}
                onChange={(e) => subs({ size: Number(e.target.value) })}
                aria-label={t.subtitleSize}
              />
            </ListRow>
          </>
        )}
      </ListPanel>
      <ListPanel title={t.pictures} note={t.picturesNote}>
        <ListRow label={t.o.f.images} note={t.o.needsVision}>
          <EnginePicker
            s={s}
            t={t}
            value={s.engines.images}
            list={aiEngines(s.config)}
            onPick={(e) =>
              e && save({ ...s, engines: { ...s.engines, images: e } })
            }
          />
        </ListRow>
        <TickRow
          label={t.imageButton}
          on={s.images.hoverButton}
          onChange={(hoverButton) => imgs({ hoverButton })}
        />
        <ListRow label={t.minSize}>
          <input
            type="number"
            className="ghost-input tabular ml-0 w-[64px] text-right"
            min={50}
            max={1000}
            step={10}
            value={s.images.minSize}
            onChange={(e) => imgs({ minSize: Number(e.target.value) })}
            aria-label={t.minSize}
          />
          <span className="text-[11.5px] text-[var(--faint)]">px</span>
        </ListRow>
      </ListPanel>
    </>
  );
}
