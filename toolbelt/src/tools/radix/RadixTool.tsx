"use client";

import { useDeferredValue, useMemo, useState } from "react";
import type { Locale } from "../../../../shared/i18n";
import { Field, Segmented } from "../../../../shared/tools/controls";
import { Check, card, errorText, mono, pillBtn, textInput, useCopy, warnText, well } from "../../../../shared/tools/ui";
import { usePref } from "../../../../shared/tools/usePref";
import { bits, format, group, hasFraction, narrowest, parseNumber, toBigInt, validBase, type Width } from "./radix";
import { BASE_CHOICES, WIDTH_CHOICES, ui, type BaseChoice, type WidthChoice } from "./strings";

const SAMPLE = "0xCAFE_F00D";
const FRACTION_CHOICES = ["8", "16", "32", "64"];
const numberBox = "w-[5.5em] rounded-full border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-center text-[13px] outline-none focus:border-[var(--muted)]";

function clampBase(text: string): number | null {
  const n = Number(text);
  return text.trim() !== "" && validBase(n) ? n : null;
}

export default function RadixTool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const [text, setText] = useState("");
  const [choice, setChoice] = usePref<BaseChoice>("radix", "base", "10", BASE_CHOICES);
  const [otherIn, setOtherIn] = usePref("radix", "otherIn", "36");
  const [customOut, setCustomOut] = usePref("radix", "customOut", "36");
  const [autoPrefix, setAutoPrefix] = usePref("radix", "autoPrefix", true);
  const [grouped, setGrouped] = usePref("radix", "grouped", true);
  const [upper, setUpper] = usePref("radix", "upper", false);
  const [fractionMax, setFractionMax] = usePref("radix", "fraction", "32", FRACTION_CHOICES);
  const [widthChoice, setWidthChoice] = usePref<WidthChoice>("radix", "width", "auto", WIDTH_CHOICES);
  const [copied, copy] = useCopy();

  const inBase = choice === "other" ? clampBase(otherIn) : Number(choice);
  const outBase = clampBase(customOut);
  const source = useDeferredValue(text);
  const parsed = useMemo(() => (inBase === null ? null : parseNumber(source, inBase, autoPrefix)), [source, inBase, autoPrefix]);
  const value = parsed?.ok ? parsed.value : null;

  const rows = useMemo(() => {
    if (!value) return [];
    const bases = [2, 8, 10, 16];
    if (outBase !== null && !bases.includes(outBase)) bases.push(outBase);
    return bases.map((base) => ({ base, ...format(value, base, { upper, grouped, fractionMax: Number(fractionMax) }) }));
  }, [value, outBase, upper, grouped, fractionMax]);

  const whole = value ? toBigInt(value) : null;
  const auto = whole !== null ? narrowest(whole) : undefined;
  const width: Width | undefined = widthChoice === "auto" ? auto : (Number(widthChoice) as Width);
  const stored = whole !== null && width ? bits(whole, width) : null;

  const note =
    inBase === null ? (
      <span className={errorText}>{t.errors.base}</span>
    ) : !parsed || (!parsed.ok && parsed.reason === "empty") ? (
      t.readAs(inBase)
    ) : !parsed.ok ? (
      <span className={errorText}>
        {parsed.reason === "digit" ? `${t.errors.digit(parsed.char, parsed.base)} ${t.errors.digitHint(parsed.base)}` : t.errors.format}
      </span>
    ) : parsed.prefix && parsed.base !== inBase ? (
      t.readPrefix(parsed.prefix, parsed.base)
    ) : (
      t.readAs(parsed.base)
    );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="flex min-w-0 flex-col gap-5 self-start">
        <section className={`${card} flex flex-col gap-5 p-5`} aria-label={t.input}>
          <Field label={t.input} note={note}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label={t.input}
              placeholder={t.placeholder}
              rows={2}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className={`${textInput} min-h-[64px] resize-y break-all font-mono text-[15px]`}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setText(SAMPLE)} className={pillBtn}>
              {t.sample}
            </button>
            <button type="button" onClick={() => setText("")} disabled={!text} className={pillBtn}>
              {t.clear}
            </button>
          </div>
          <Field label={t.inputBase}>
            <Segmented label={t.inputBase} value={choice} options={BASE_CHOICES.map((b) => [b, t.bases[b]])} onChange={setChoice} />
            {choice === "other" && (
              <label className="flex items-center gap-2 text-[13px]">
                <span className="text-[var(--muted)]">{t.otherBase}</span>
                <input type="number" min={2} max={36} value={otherIn} onChange={(e) => setOtherIn(e.target.value)} className={numberBox} />
              </label>
            )}
          </Field>
          <Field label={t.options}>
            <div className="flex flex-col gap-2.5">
              <Check checked={autoPrefix} onChange={setAutoPrefix} label={t.autoPrefix} />
              <Check checked={grouped} onChange={setGrouped} label={t.grouped} />
              <Check checked={upper} onChange={setUpper} label={t.upper} />
              {value && hasFraction(value) && (
                <label className="flex items-center gap-2 text-[13px]">
                  <span>{t.fractionDigits}</span>
                  <select value={fractionMax} onChange={(e) => setFractionMax(e.target.value)} className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-[13px] outline-none">
                    {FRACTION_CHOICES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </Field>
          <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.local}</p>
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <section className={`${card} flex min-w-0 flex-col p-2`} aria-label={t.results} aria-live="polite">
          {rows.length === 0 ? (
            <p className="p-4 text-[14px] text-[var(--muted)]">{t.empty}</p>
          ) : (
            <dl className="flex flex-col divide-y divide-[var(--line)]">
              {rows.map((r) => {
                const isCustom = ![2, 8, 10, 16].includes(r.base);
                const f = r.fraction;
                return (
                  <div key={r.base} className="flex items-start gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <dt className="text-[12px] text-[var(--muted)]">{isCustom ? t.custom(r.base) : t.rows[r.base]}</dt>
                      <dd className={`${mono} mt-0.5 break-all text-[15px]`}>{r.text}</dd>
                      {f.state !== "exact" && (
                        <p className="mt-0.5 break-all text-[12px] text-[var(--muted)]">
                          {f.state === "repeats" ? t.repeats(upper ? f.digits.slice(f.repeatFrom).toUpperCase() : f.digits.slice(f.repeatFrom)) : t.cut}
                        </p>
                      )}
                    </div>
                    <button type="button" onClick={() => copy(r.plain, `b${r.base}`)} className={pillBtn} aria-label={`${t.copy}: ${isCustom ? t.custom(r.base) : t.rows[r.base]}`}>
                      {copied === `b${r.base}` ? t.copied : t.copy}
                    </button>
                  </div>
                );
              })}
            </dl>
          )}
          <label className="flex items-center gap-2 border-t border-[var(--line)] px-3 py-3 text-[13px]">
            <span className="text-[var(--muted)]">{t.customBase}</span>
            <input type="number" min={2} max={36} value={customOut} onChange={(e) => setCustomOut(e.target.value)} aria-invalid={outBase === null} className={numberBox} />
            {outBase === null && <span className={`text-[12px] ${errorText}`}>{t.errors.base}</span>}
          </label>
        </section>

        <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.bits}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-[15px] font-semibold">{t.bits}</h2>
            <div className="w-full max-w-[300px]">
              <Segmented label={t.width} value={widthChoice} options={WIDTH_CHOICES.map((w) => [w, t.widths[w]])} onChange={setWidthChoice} />
            </div>
          </div>
          {whole === null ? (
            <p className="text-[13px] text-[var(--muted)]">{t.bitsEmpty}</p>
          ) : !stored ? (
            <p className={`text-[13px] leading-relaxed ${warnText}`}>{t.tooBigAll}</p>
          ) : (
            <>
              {!stored.fits && <p className={`text-[13px] leading-relaxed ${warnText}`}>{t.tooBig(stored.width)}</p>}
              <div className={`${well} overflow-x-auto px-4 py-3`}>
                <p className="text-[12px] text-[var(--muted)]">
                  {t.pattern} · {t.bitsUnit(stored.width)}
                </p>
                <p className={`${mono} mt-1 text-[15px] leading-loose`}>
                  {group(stored.bin, 8).split(" ").map((byte, i) => (
                    <span key={i} className="mr-4 inline-block whitespace-nowrap last:mr-0">
                      {byte.slice(0, 4)}
                      <span className="inline-block w-[0.45em]" />
                      {byte.slice(4)}
                    </span>
                  ))}
                </p>
              </div>
              <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {(
                  [
                    ["unsigned", t.unsigned, stored.unsigned.toString()],
                    ["signed", t.signed, stored.signed.toString()],
                    ["hex", t.hexPattern, "0x" + (upper ? stored.hex.toUpperCase() : stored.hex)],
                  ] as const
                ).map(([id, label, v]) => (
                  <div key={id} className="flex min-w-0 items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <dt className="text-[12px] text-[var(--muted)]">{label}</dt>
                      <dd className={`${mono} mt-0.5 break-all text-[14px]`}>{v}</dd>
                    </div>
                    <button type="button" onClick={() => copy(v, id)} className={pillBtn} aria-label={`${t.copy}: ${label}`}>
                      {copied === id ? t.copied : t.copy}
                    </button>
                  </div>
                ))}
              </dl>
              {(whole < BigInt(0) || (value && hasFraction(value))) && (
                <p className="text-[12px] leading-relaxed text-[var(--muted)]">
                  {whole < BigInt(0) && stored.fits ? t.negativeNote : ""}
                  {whole < BigInt(0) && stored.fits && value && hasFraction(value) ? " " : ""}
                  {value && hasFraction(value) ? t.fractionNote : ""}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
