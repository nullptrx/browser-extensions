"use client";

import { useEffect, useMemo, useState } from "react";
import type { Locale } from "../../../../shared/i18n";
import { Field, Segmented } from "../../../../shared/tools/controls";
import { Check, card, download, errorText, mainBtn, mono, pillBtn, textInput, useCopy, well } from "../../../../shared/tools/ui";
import { usePref } from "../../../../shared/tools/usePref";
import {
  DEFAULT_SYMBOLS,
  KEY_ENCODINGS,
  KINDS,
  MAX_COUNT,
  MAX_KEY_BYTES,
  MAX_LENGTH,
  MIN_KEY_BYTES,
  MIN_LENGTH,
  alphabet,
  clampCount,
  clampKeyBytes,
  clampLength,
  entropyBits,
  kindOf,
  passwords,
  randomKeys,
  strength,
  uuids,
  type KeyEncoding,
  type Kind,
  type Strength,
  type UuidVersion,
} from "./password";
import { MODES, ui, type Mode } from "./strings";

type Text = (typeof ui)[Locale];
const UUID_VERSIONS: UuidVersion[] = ["v4", "v7"];
const KEY_SIZES = [16, 24, 32, 48, 64];
const numberBox = "w-[5.5em] rounded-full border border-[var(--line)] bg-[var(--card)] px-3 py-1.5 text-center text-[13px] outline-none focus:border-[var(--muted)]";
const optionBtn = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition ${
    on ? "border-[var(--button)] bg-[var(--button)] text-[var(--button-fg)]" : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--muted)] hover:text-[var(--foreground)]"
  }`;
// Digits and symbols are tinted so they can be told from letters when a password is typed by hand.
const kindColor: Record<Kind, string> = { lower: "", upper: "", digits: "text-sky-600 dark:text-sky-400", symbols: "text-amber-700 dark:text-amber-400" };
const STRENGTH_LEVEL: Record<Strength, number> = { weak: 1, fair: 2, strong: 3, veryStrong: 4 };
const STRENGTH_COLOR: Record<Strength, string> = { weak: "bg-red-500", fair: "bg-amber-500", strong: "bg-[#2f9c5c]", veryStrong: "bg-[#2f9c5c]" };

/** A number box that keeps whatever is being typed and settles on a valid value when left. */
function NumberBox({ value, onChange, min, max, label }: { value: number; onChange: (n: number) => void; min: number; max: number; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isInteger(n) && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => setDraft(null)}
      className={numberBox}
    />
  );
}

function StrengthMeter({ bits, chars, t }: { bits: number; chars: number; t: Text }) {
  const s = strength(bits);
  return (
    <div className={`${well} flex flex-col gap-2 px-4 py-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[14px] font-semibold">{t.strengths[s]}</p>
        <p className="text-[12px] text-[var(--muted)]">{t.entropy(bits >= 100 ? Math.round(bits).toString() : bits.toFixed(1))}</p>
      </div>
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= STRENGTH_LEVEL[s] ? STRENGTH_COLOR[s] : "bg-[var(--line)]"}`} />
        ))}
      </div>
      <p className="text-[12px] leading-relaxed text-[var(--muted)]">
        {t.strengthNotes[s]} {t.entropyNote(chars)}
      </p>
    </div>
  );
}

export default function PasswordTool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const [mode, setMode] = usePref<Mode>("password", "mode", "password", MODES);
  const [count, setCount] = usePref("password", "count", 5);

  const [length, setLength] = usePref("password", "length", 20);
  const [kinds, setKinds] = usePref<Kind[]>("password", "kinds", [...KINDS], KINDS);
  const [symbols, setSymbols] = usePref("password", "symbols", DEFAULT_SYMBOLS);
  const [noLookalikes, setNoLookalikes] = usePref("password", "noLookalikes", false);
  const [requireEach, setRequireEach] = usePref("password", "requireEach", true);

  const [version, setVersion] = usePref<UuidVersion>("password", "uuidVersion", "v4", UUID_VERSIONS);
  const [uuidUpper, setUuidUpper] = usePref("password", "uuidUpper", false);
  const [uuidHyphens, setUuidHyphens] = usePref("password", "uuidHyphens", true);
  const [uuidBraces, setUuidBraces] = usePref("password", "uuidBraces", false);

  const [keyBytes, setKeyBytes] = usePref("password", "keyBytes", 32);
  const [encoding, setEncoding] = usePref<KeyEncoding>("password", "keyEncoding", "hex", KEY_ENCODINGS);

  const [nonce, setNonce] = useState(0);
  // Generated values live only in this component's state: they are never written to storage.
  const [items, setItems] = useState<string[]>([]);
  const [copied, copy] = useCopy();

  const n = clampCount(count);
  const len = clampLength(length);
  const bytes = clampKeyBytes(keyBytes);
  const kindsKey = KINDS.filter((k) => kinds.includes(k)).join(",");
  const options = useMemo(
    () => ({ length: len, kinds: kindsKey ? (kindsKey.split(",") as Kind[]) : [], symbols, noLookalikes, requireEach }),
    [len, kindsKey, symbols, noLookalikes, requireEach],
  );
  const chars = useMemo(() => alphabet(options).all.length, [options]);

  // In an effect, not during render: random values must not differ between the static HTML and the page.
  useEffect(() => {
    setItems(
      mode === "password"
        ? passwords(n, options)
        : mode === "uuid"
          ? uuids(n, version, { upper: uuidUpper, hyphens: uuidHyphens, braces: uuidBraces })
          : randomKeys(n, bytes, encoding),
    );
  }, [mode, n, options, version, uuidUpper, uuidHyphens, uuidBraces, bytes, encoding, nonce]);

  const toggleKind = (kind: Kind, on: boolean) => setKinds((prev) => KINDS.filter((k) => (k === kind ? on : prev.includes(k))));
  const all = items.join("\n");

  return (
    <div className="flex flex-col gap-5">
      <div className="w-full max-w-[420px]">
        <Segmented label={t.mode} value={mode} options={MODES.map((m) => [m, t.modes[m]])} onChange={setMode} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className={`${card} flex min-w-0 flex-col gap-5 self-start p-5`} aria-label={t.settings}>
          {mode === "password" && (
            <>
              <Field label={t.length}>
                <div className="flex items-center gap-3">
                  <input type="range" min={MIN_LENGTH} max={64} value={Math.min(len, 64)} onChange={(e) => setLength(Number(e.target.value))} aria-label={t.length} className="min-w-0 flex-1 accent-[var(--button)]" />
                  <NumberBox value={len} onChange={setLength} min={MIN_LENGTH} max={MAX_LENGTH} label={t.length} />
                </div>
              </Field>
              <Field label={t.kinds}>
                <div className="flex flex-col gap-2.5">
                  {KINDS.map((k) => (
                    <Check key={k} checked={kinds.includes(k)} onChange={(on) => toggleKind(k, on)} label={t.kindNames[k]} />
                  ))}
                </div>
              </Field>
              {kinds.includes("symbols") && (
                <Field label={t.symbols} note={t.symbolsNote}>
                  <div className="flex items-center gap-2">
                    <input value={symbols} onChange={(e) => setSymbols(e.target.value)} aria-label={t.symbols} spellCheck={false} autoCapitalize="off" autoCorrect="off" className={`${textInput} ${mono} min-w-0 flex-1`} />
                    <button type="button" onClick={() => setSymbols(DEFAULT_SYMBOLS)} disabled={symbols === DEFAULT_SYMBOLS} className={pillBtn}>
                      {t.symbolsReset}
                    </button>
                  </div>
                </Field>
              )}
              <div className="flex flex-col gap-2.5">
                <Check checked={noLookalikes} onChange={setNoLookalikes} label={t.noLookalikes} />
                <Check checked={requireEach} onChange={setRequireEach} label={t.requireEach} />
              </div>
            </>
          )}

          {mode === "uuid" && (
            <>
              <Field label={t.version} note={t.versionNotes[version]}>
                <Segmented label={t.version} value={version} options={UUID_VERSIONS.map((v) => [v, t.versions[v]])} onChange={setVersion} />
              </Field>
              <Field label={t.uuidFormat}>
                <div className="flex flex-col gap-2.5">
                  <Check checked={uuidHyphens} onChange={setUuidHyphens} label={t.uuidHyphens} />
                  <Check checked={uuidUpper} onChange={setUuidUpper} label={t.uuidUpper} />
                  <Check checked={uuidBraces} onChange={setUuidBraces} label={t.uuidBraces} />
                </div>
              </Field>
            </>
          )}

          {mode === "key" && (
            <>
              <Field label={t.keyBytes} note={t.keyBits(bytes * 8)}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {KEY_SIZES.map((size) => (
                    <button key={size} type="button" aria-pressed={bytes === size} onClick={() => setKeyBytes(size)} className={optionBtn(bytes === size)}>
                      {size}
                    </button>
                  ))}
                  <NumberBox value={bytes} onChange={setKeyBytes} min={MIN_KEY_BYTES} max={MAX_KEY_BYTES} label={t.keyBytes} />
                  <span className="text-[13px] text-[var(--muted)]">{t.keyBytesUnit}</span>
                </div>
              </Field>
              <Field label={t.encoding}>
                <Segmented label={t.encoding} value={encoding} options={KEY_ENCODINGS.map((e) => [e, t.encodings[e]])} onChange={setEncoding} />
              </Field>
            </>
          )}

          <label className="flex items-center gap-3 text-[13px] font-medium">
            <span>{t.count}</span>
            <NumberBox value={n} onChange={setCount} min={1} max={MAX_COUNT} label={t.count} />
          </label>
          <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.local}</p>
        </section>

        <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.results}>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setNonce((v) => v + 1)} className={mainBtn}>
              {t.regenerate}
            </button>
            {items.length > 1 && (
              <button type="button" onClick={() => copy(all, "all")} className={pillBtn}>
                {copied === "all" ? t.copied : t.copyAll}
              </button>
            )}
            <button type="button" onClick={() => download(all + "\n", `${t.fileName[mode]}.txt`)} disabled={!items.length} className={pillBtn}>
              {t.download}
            </button>
          </div>

          {mode === "password" && chars === 0 ? (
            <p className={`text-[14px] leading-relaxed ${errorText}`}>{t.noChars}</p>
          ) : (
            <>
              {mode === "password" && <StrengthMeter bits={entropyBits(options)} chars={chars} t={t} />}
              <ul className="flex flex-col divide-y divide-[var(--line)]">
                {items.map((item, i) => (
                  <li key={i} className="flex items-center gap-3 py-2.5">
                    <code className="min-w-0 flex-1 break-all font-mono text-[15px] leading-relaxed" translate="no">
                      {mode === "password"
                        ? [...item].map((c, j) => (
                            <span key={j} className={kindColor[kindOf(c)]}>
                              {c}
                            </span>
                          ))
                        : item}
                    </code>
                    <button type="button" onClick={() => copy(item, `i${i}`)} className={pillBtn} aria-label={`${t.copy} ${i + 1}`}>
                      {copied === `i${i}` ? t.copied : t.copy}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
