import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale } from "../../../../shared/i18n";
import { decode, draw, encode, toSvg, type Matrix } from "../../../../shared/tools/qr/qr";
import { Field, Segmented } from "../../../../shared/tools/controls";
import { card, errorText, mono, okText, pillBtn, textInput, useCopy, warnText, well } from "../../../../shared/tools/ui";
import { ui, type ImageProblem } from "./strings";
import {
  ALGORITHMS,
  DIGITS,
  PERIODS,
  STANDARD,
  base32Decode,
  fromUri,
  grouped,
  newSecret,
  secondsLeft,
  stepAt,
  toUri,
  totp,
  verify,
  type Algorithm,
  type Digits,
  type Params,
} from "./totp";

type Text = (typeof ui)[Locale];
const QR_LOOK = { style: "square" as const, fg: "#111111", bg: "#ffffff", margin: 3 };
/** How far either side of now a typed code is looked for. */
const REACH = 2;

/** "123 456", "1234 5678": the code split in the middle, the way the apps show it. */
const spaced = (code: string) => (code.length >= 6 ? `${code.slice(0, Math.floor(code.length / 2))} ${code.slice(Math.floor(code.length / 2))}` : code);

/** The current time, ticking four times a second so the countdown moves smoothly. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The time left in this period as a ring, with the seconds in the middle. */
function Countdown({ now, period, label }: { now: number; period: number; label: string }) {
  const left = secondsLeft(now, period);
  const fraction = (period * 1000 - (now % (period * 1000))) / (period * 1000);
  const r = 19;
  const length = 2 * Math.PI * r;
  const urgent = left <= 5;
  return (
    <div className="relative grid h-12 w-12 flex-none place-items-center" role="timer" aria-label={label}>
      <svg width="48" height="48" viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          stroke={urgent ? "#d97706" : "var(--foreground)"}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - fraction)}
          className="transition-[stroke-dashoffset] duration-200 ease-linear"
        />
      </svg>
      <span className={`text-[13px] font-semibold tabular-nums ${urgent ? warnText : ""}`}>{left}</span>
    </div>
  );
}

function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="mr-auto text-[15px] font-semibold">{children}</h2>
      {aside}
    </div>
  );
}

/** Pixels of an image file, for reading a QR code out of it. */
async function pixelsOf(file: Blob): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  // Large screenshots are scaled down: QR codes read fine at this size and it keeps the decoder quick.
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

export default function TotpTool({ locale }: { locale: Locale }) {
  const t: Text = ui[locale];
  // Nothing here is saved: a secret must not outlive the page, and the rest belongs to that secret.
  const [secretText, setSecretText] = useState("");
  const [issuer, setIssuer] = useState("");
  const [name, setName] = useState("");
  const [params, setParams] = useState<Params>(STANDARD);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [typed, setTyped] = useState("");
  const [dragging, setDragging] = useState(false);
  const [copied, copy] = useCopy();
  const fileRef = useRef<HTMLInputElement>(null);
  const now = useNow();

  // A fresh secret to start from, made after the first render so it is never part of server-rendered HTML.
  useEffect(() => setSecretText((s) => s || newSecret()), []);

  const pastedUri = /^\s*otpauth/i.test(secretText);
  const key = useMemo(() => (pastedUri ? null : base32Decode(secretText)), [secretText, pastedUri]);
  const secret = key ? secretText.replace(/[\s=-]/g, "").toUpperCase() : "";
  const nonStandard = params.algorithm !== STANDARD.algorithm || params.digits !== STANDARD.digits || params.period !== STANDARD.period;

  /** Fills everything in from an otpauth:// address. Returns whether it could. */
  function applyUri(text: string, from?: "image"): boolean {
    const r = fromUri(text);
    if (!r.ok) {
      setNotice({ text: t.uriProblems[r.problem], error: true });
      return false;
    }
    const a = r.account;
    setSecretText(grouped(a.secret));
    setIssuer(a.issuer);
    setName(a.account);
    setParams({ algorithm: a.algorithm, digits: a.digits, period: a.period });
    setTyped("");
    const what = [a.issuer, a.account].filter(Boolean).join(" · ") || grouped(a.secret).slice(0, 9) + "…";
    const parts = [from === "image" ? t.readFrom(what) : "", r.unusual.length ? t.unusual(r.unusual.join(", ")) : ""].filter(Boolean);
    setNotice(parts.length ? { text: parts.join(" "), error: false } : null);
    return true;
  }

  async function readImage(file: Blob | null | undefined) {
    if (!file || !file.type.startsWith("image/")) return;
    let problem: ImageProblem | null = null;
    try {
      const px = await pixelsOf(file);
      const text = await decode(px.data, px.width, px.height);
      if (!text) problem = "noCode";
      else if (/^otpauth-migration:/i.test(text)) problem = "migration";
      else if (!/^otpauth:/i.test(text)) problem = "notOtpauth";
      else if (!applyUri(text, "image")) return;
    } catch {
      problem = "unreadable";
    }
    if (problem) setNotice({ text: t.imageProblems[problem], error: true });
  }

  // Pasting an otpauth:// address into the secret box fills in the form.
  // (Filling in replaces the address with its secret, so this runs once per paste.)
  useEffect(() => {
    if (pastedUri) applyUri(secretText.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pastedUri, secretText]);

  /* ---------- Codes ---------- */

  const step = stepAt(now, params.period);
  const [codes, setCodes] = useState<{ step: number; prev: string; cur: string; next: string } | null>(null);
  useEffect(() => {
    if (!key) {
      setCodes(null);
      return;
    }
    let alive = true;
    const at = (d: number) => totp(key, (step + d) * params.period * 1000, params);
    Promise.all([at(-1), at(0), at(1)]).then(([prev, cur, next]) => alive && setCodes({ step, prev, cur, next }));
    return () => {
      alive = false;
    };
  }, [key, step, params]);

  const [result, setResult] = useState<{ code: string; offset: number | null } | null>(null);
  const typedClean = typed.replace(/\s/g, "");
  useEffect(() => {
    if (!key || typedClean.length !== params.digits || !/^\d+$/.test(typedClean)) {
      setResult(null);
      return;
    }
    let alive = true;
    // Checked once, at the moment the last digit is typed, the way a server would.
    verify(key, typedClean, Date.now(), params, REACH).then((offset) => alive && setResult({ code: typedClean, offset }));
    return () => {
      alive = false;
    };
  }, [key, typedClean, params]);

  /* ---------- QR code ---------- */

  const uri = key ? toUri({ secret, issuer, account: name, ...params }) : "";
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  useEffect(() => {
    if (!uri) {
      setMatrix(null);
      return;
    }
    let alive = true;
    encode(uri, "M").then((m) => alive && setMatrix(m));
    return () => {
      alive = false;
    };
  }, [uri]);
  const svg = useMemo(() => (matrix ? toSvg(matrix, QR_LOOK, 220) : ""), [matrix]);

  function downloadPng() {
    if (!matrix) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 600;
    draw(canvas.getContext("2d")!, matrix, QR_LOOK, 600);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(issuer || name || "totp").replace(/[^\w一-鿿.-]+/g, "_")}-qr.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  }

  const time = new Date(now).toLocaleTimeString(locale === "zh" ? "zh-CN" : "en-GB", { hour12: false });
  const resultText =
    result && (result.offset === null ? t.wrong(t.minutes(REACH * params.period)) : t.results[String(result.offset)]);
  const resultTone = result ? (result.offset === null ? errorText : Math.abs(result.offset) <= 1 ? okText : warnText) : "";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* ---------- The account ---------- */}
      <section
        aria-label={t.account}
        onPaste={(e) => {
          const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
          if (!file) return;
          e.preventDefault();
          readImage(file);
        }}
        onDragOver={(e) => {
          if (![...e.dataTransfer.types].includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          readImage(e.dataTransfer.files[0]);
        }}
        className={`${card} flex min-w-0 flex-col gap-5 self-start p-5 ${dragging ? "outline-2 outline-offset-2 outline-dashed outline-[var(--muted)]" : ""}`}
      >
        <CardTitle
          aside={
            <>
              <button
                type="button"
                className={pillBtn}
                onClick={() => {
                  setSecretText(newSecret());
                  setTyped("");
                  setNotice(null);
                }}
              >
                {t.newSecret}
              </button>
              <button type="button" className={pillBtn} onClick={() => fileRef.current?.click()}>
                {t.readImage}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  readImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </>
          }
        >
          {t.account}
        </CardTitle>

        <Field label={t.secret} note={t.secretNote}>
          <textarea
            value={secretText}
            onChange={(e) => {
              setSecretText(e.target.value);
              setNotice(null);
            }}
            placeholder={t.secretPlaceholder}
            aria-label={t.secret}
            aria-invalid={!!secretText.trim() && !key && !pastedUri}
            rows={2}
            spellCheck={false}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            className={`${textInput} ${mono} resize-none break-all`}
          />
        </Field>
        {secretText.trim() && !key && !pastedUri && <p className={`-mt-3 text-[13px] ${errorText}`}>{t.badSecret}</p>}
        {notice && <p className={`-mt-3 text-[13px] leading-relaxed ${notice.error ? errorText : "text-[var(--muted)]"}`}>{notice.text}</p>}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
          <Field label={t.issuer}>
            <input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder={t.issuerPlaceholder} aria-label={t.issuer} autoComplete="off" className={textInput} />
          </Field>
          <Field label={t.name}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} aria-label={t.name} autoComplete="off" spellCheck={false} className={textInput} />
          </Field>
        </div>
        <p className="-mt-3 text-[12px] leading-relaxed text-[var(--muted)]">{t.labelNote}</p>

        <details className="group rounded-2xl border border-[var(--line)] px-4 py-3" open={nonStandard || undefined}>
          <summary className="cursor-pointer text-[13px] font-medium select-none">
            {t.advanced}
            <span className="ml-2 font-normal text-[var(--muted)]">
              {params.algorithm} · {params.digits} · {t.seconds(params.period)}
            </span>
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <Field label={t.algorithm}>
              <Segmented label={t.algorithm} value={params.algorithm} options={ALGORITHMS.map((a) => [a, a.replace("SHA", "SHA-")])} onChange={(algorithm: Algorithm) => setParams({ ...params, algorithm })} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label={t.digits}>
                <Segmented label={t.digits} value={String(params.digits)} options={DIGITS.map((d) => [String(d), String(d)])} onChange={(d) => setParams({ ...params, digits: Number(d) as Digits })} />
              </Field>
              <Field label={t.period}>
                <Segmented
                  label={t.period}
                  value={String(params.period)}
                  options={[...new Set([...PERIODS, params.period])].map((p) => [String(p), t.seconds(p)])}
                  onChange={(p) => setParams({ ...params, period: Number(p) })}
                />
              </Field>
            </div>
            {nonStandard && <p className={`text-[12px] leading-relaxed ${warnText}`}>{t.nonStandard}</p>}
          </div>
        </details>

        <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.local}</p>
      </section>

      {/* ---------- Codes, checking, and the QR code ---------- */}
      <div className="flex min-w-0 flex-col gap-5">
        {!key ? (
          <section className={`${card} p-5`}>
            <p className="text-[14px] text-[var(--muted)]">{t.empty}</p>
          </section>
        ) : (
          <>
            <section className={`${card} flex flex-col gap-4 p-5`} aria-label={t.codeTitle}>
              <CardTitle>{t.codeTitle}</CardTitle>
              <div className="flex flex-wrap items-center gap-4">
                <Countdown now={now} period={params.period} label={t.left(secondsLeft(now, params.period))} />
                <button
                  type="button"
                  onClick={() => codes && copy(codes.cur, "code")}
                  title={t.copyCode}
                  className="font-mono text-[40px] leading-none font-semibold tracking-[0.06em] tabular-nums transition hover:opacity-75"
                  aria-live="polite"
                >
                  {codes ? spaced(codes.cur) : "··· ···"}
                </button>
                <button type="button" className={`${pillBtn} ml-auto`} onClick={() => codes && copy(codes.cur, "code")}>
                  {copied === "code" ? t.copied : t.copyCode}
                </button>
              </div>
              {codes && (
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
                  <div className="flex gap-2">
                    <dt className="text-[var(--muted)]">{t.previous}</dt>
                    <dd className={`${mono} tabular-nums`}>{spaced(codes.prev)}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="text-[var(--muted)]">{t.next}</dt>
                    <dd className={`${mono} tabular-nums`}>{spaced(codes.next)}</dd>
                  </div>
                </dl>
              )}
              <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.clockNote(time)}</p>

              <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-4">
                <h3 className="text-[13px] font-medium">{t.verifyTitle}</h3>
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value.replace(/[^\d\s]/g, ""))}
                  placeholder={t.verifyPlaceholder(params.digits)}
                  aria-label={t.verifyTitle}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={params.digits + 2}
                  className={`${textInput} ${mono} max-w-[260px] text-[18px] tracking-[0.12em]`}
                />
                <p role="status" aria-live="polite" className={`text-[13px] leading-relaxed ${result ? resultTone : "text-[var(--muted)]"}`}>
                  {resultText ?? t.verifyNote}
                </p>
              </div>
            </section>

            <section className={`${card} flex flex-col gap-4 p-5`} aria-label={t.scanTitle}>
              <CardTitle>{t.scanTitle}</CardTitle>
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                <div
                  className="w-[220px] max-w-full flex-none self-center overflow-hidden rounded-2xl border border-[var(--line)] sm:self-start [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
                  role="img"
                  aria-label={uri}
                  // The SVG is built here from the address: no outside markup goes into it.
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t.scanNote}</p>
                  <div className={`${well} flex flex-col gap-1 px-4 py-3`}>
                    <span className="text-[12px] text-[var(--muted)]">{t.manual}</span>
                    <span className={`${mono} text-[15px] break-all`}>{grouped(secret)}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={pillBtn} onClick={() => copy(secret, "secret")}>
                      {copied === "secret" ? t.copied : t.copySecret}
                    </button>
                    <button type="button" className={pillBtn} onClick={() => copy(uri, "uri")}>
                      {copied === "uri" ? t.copied : t.copyUri}
                    </button>
                    <button type="button" className={pillBtn} onClick={downloadPng} disabled={!matrix}>
                      {t.downloadQr}
                    </button>
                  </div>
                  <code className={`${mono} text-[12px] break-all text-[var(--muted)]`}>{uri}</code>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
