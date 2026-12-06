import { useRef } from "react";
import { type Mode, type Settings } from "../core/settings";
import { SUBTITLE_BACKGROUNDS, SUBTITLE_COLORS, SUBTITLE_FONTS, subtitleLook, type SubtitleBackground, type SubtitleFont } from "../core/subtitleLook";
import { Seg } from "../ui";
import { UsePicker } from "./Services";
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
  const picker = useRef<HTMLInputElement>(null);
  const sub = s.subtitles;
  const look = subtitleLook(sub);
  const custom = !SUBTITLE_COLORS.includes(sub.color);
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
              <span className="tabular w-9 text-right text-[12.5px] text-[var(--muted)]">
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
            <TickRow label={t.matchVideo} note={t.matchVideoNote} on={sub.matchVideo} onChange={(matchVideo) => subs({ matchVideo })} />
            <ListRow label={t.subtitleFont} note={sub.matchVideo ? t.whenNoStyle : undefined}>
              <Seg<SubtitleFont> label={t.subtitleFont} value={sub.font} options={SUBTITLE_FONTS.map((f) => [f, t.subtitleFonts[f]])} onChange={(font) => subs({ font })} />
            </ListRow>
            <ListRow label={t.subtitleBackground} note={sub.matchVideo ? t.whenNoStyle : undefined}>
              <Seg<SubtitleBackground>
                label={t.subtitleBackground}
                value={sub.background}
                options={SUBTITLE_BACKGROUNDS.map((b) => [b, t.subtitleBackgrounds[b]])}
                onChange={(background) => subs({ background })}
              />
            </ListRow>
            <TickRow label={t.subtitleBold} note={sub.matchVideo ? t.whenNoStyle : undefined} on={sub.bold} onChange={(bold) => subs({ bold })} />
            <ListRow label={t.subtitleColor}>
              <span className="inline-flex items-center gap-2" role="radiogroup" aria-label={t.subtitleColor}>
                {SUBTITLE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={sub.color === c}
                    aria-label={c}
                    onClick={() => subs({ color: c })}
                    className="h-4 w-4 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,.18)]"
                    style={{ background: c, boxShadow: sub.color === c ? `inset 0 0 0 1px rgba(0,0,0,.18), 0 0 0 2px var(--card), 0 0 0 3.5px var(--muted)` : undefined }}
                  />
                ))}
                <button type="button" onClick={() => picker.current?.click()} className={`inline-flex items-center gap-1.5 text-[12.5px] ${custom ? "text-[var(--foreground)]" : "text-[var(--muted)]"} hover:text-[var(--foreground)]`}>
                  {custom && <span className="h-3 w-3 rounded-full" style={{ background: sub.color }} />}
                  {t.o.custom}
                </button>
                <input ref={picker} type="color" value={sub.color} onChange={(e) => subs({ color: e.target.value })} className="sr-only" tabIndex={-1} aria-label={t.subtitleColor} />
              </span>
            </ListRow>
            {/* What Couplet's own style looks like, on a dark frame like a video's. */}
            <div className="border-t border-[var(--line)] px-3.5 py-3">
              <div
                data-preview
                aria-label={t.subtitlePreview}
                className="flex h-[112px] flex-col items-center justify-end gap-0.5 rounded-lg pb-3.5 text-center"
                style={{ background: "linear-gradient(160deg,#5b6b7a,#2b3440 55%,#4a3f36)", fontFamily: look.font }}
              >
                {(sub.mode === "translation" ? ["tr"] : sub.translationFirst ? ["tr", "or"] : ["or", "tr"]).map((k) => (
                  <span
                    key={k}
                    className="rounded px-2 leading-[1.35]"
                    style={{ background: look.background, textShadow: look.shadow, fontWeight: look.weight, color: k === "tr" ? look.color : "#fff", fontSize: `${(18 * sub.size) / 100}px` }}
                  >
                    {k === "tr" ? t.subTranslation : t.subOriginal}
                  </span>
                ))}
              </div>
            </div>
          </>
        )}
      </ListPanel>
      <ListPanel title={t.pictures} note={t.picturesNote}>
        <ListRow label={t.o.f.images} note={t.o.needsVision}>
          <UsePicker s={s} t={t} save={save} f="images" />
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
          <span className="text-[12.5px] text-[var(--faint)]">px</span>
        </ListRow>
      </ListPanel>
    </>
  );
}
