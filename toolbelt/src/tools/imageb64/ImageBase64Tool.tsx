"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../../shared/i18n";
import { Field, Segmented } from "../../../../shared/tools/controls";
import { Check, card, download, errorText, mainBtn, mono, pillBtn, textInput, useCopy, warnText } from "../../../../shared/tools/ui";
import { usePref } from "../../../../shared/tools/usePref";
import { FORMATS, bytesText, dataUri, parseInput, sniff, snippet, svgDataUri, toBase64, typeOfMime, type Format, type ImageType } from "./datauri";
import { MODES, ui, type Mode } from "./strings";

type Text = (typeof ui)[Locale];
const MAX_FILE = 20 * 1024 * 1024;
const WARN_CHARS = 1024 * 1024;
const MAX_SHOWN = 20_000;
const SAMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="#2f9c8f"/><circle cx="34" cy="38" r="10" fill="#fff"/><path d="M14 76l22-24 14 14 12-12 20 22z" fill="#fff" opacity=".9"/></svg>';

const checker = {
  backgroundImage: "conic-gradient(color-mix(in srgb, var(--foreground) 9%, transparent) 25%, transparent 0 50%, color-mix(in srgb, var(--foreground) 9%, transparent) 0 75%, transparent 0)",
  backgroundSize: "16px 16px",
} as const;
const grid = "grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]";
const optionBtn = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition ${
    on ? "border-[var(--button)] bg-[var(--button)] text-[var(--button-fg)]" : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--muted)] hover:text-[var(--foreground)]"
  }`;
const count = (n: number, locale: Locale) => n.toLocaleString(locale === "zh" ? "zh-CN" : "en-US");

/** A blob: address for the bytes, released when they change or the page goes away. */
function useObjectUrl(bytes: Uint8Array | null, mime: string | undefined): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!bytes || !mime) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [bytes, mime]);
  return url;
}

/** The picture on a checkerboard, reporting its pixel size once the browser has decoded it. */
function Preview({ url, t, onSize }: { url: string; t: Text; onSize: (size: { w: number; h: number } | null) => void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-[160px] items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] p-4" style={checker}>
        {failed ? (
          <p className="max-w-[26em] rounded-xl bg-[var(--card)] px-3 py-2 text-center text-[13px] leading-relaxed text-[var(--muted)]">{t.noPreview}</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a local blob: address
          <img
            src={url}
            alt={t.preview}
            className="max-h-[320px] max-w-full object-contain"
            onLoad={(e) => onSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => {
              setFailed(true);
              onSize(null);
            }}
          />
        )}
      </div>
    </div>
  );
}

function Facts({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[var(--muted)]">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Loaded = { name: string; bytes: Uint8Array; type: ImageType; base64: string; svg?: string };

function Encode({ t, locale }: { t: Text; locale: Locale }) {
  const [image, setImage] = useState<Loaded | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [problem, setProblem] = useState<keyof Text["errors"] | "">("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [format, setFormat] = usePref<Format>("imageb64", "format", "uri", FORMATS);
  const [svgText, setSvgText] = usePref("imageb64", "svgText", true);
  const [alt, setAlt] = useState("");
  const [copied, copy] = useCopy();
  const fileRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  async function open(file: File | undefined | null) {
    if (!file) return;
    const id = ++run.current;
    setProblem("");
    if (file.size > MAX_FILE) {
      setProblem("tooBig");
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id !== run.current) return;
      const type = sniff(bytes) ?? typeOfMime(file.type);
      if (!type) {
        setProblem("notImage");
        return;
      }
      setSize(null);
      setImage({ name: file.name, bytes, type, base64: toBase64(bytes), svg: type.kind === "svg" ? new TextDecoder().decode(bytes) : undefined });
    } catch {
      if (id === run.current) setProblem("read");
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  // An image copied from anywhere can be pasted straight in.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      open(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const url = useObjectUrl(image?.bytes ?? null, image?.type.mime);
  const asText = image?.svg !== undefined && svgText;
  const uri = useMemo(() => (image ? (asText ? svgDataUri(image.svg!) : dataUri(image.type.mime, image.base64)) : ""), [image, asText]);
  const output = useMemo(() => (image ? snippet(format, uri, image.base64, { alt, width: size?.w, height: size?.h }) : ""), [image, format, uri, alt, size]);
  // What the image costs once inlined: the data URI, or the bare Base64 when that is what was asked for.
  const inlined = format === "base64" ? (image?.base64.length ?? 0) : uri.length;
  const change = image && image.bytes.length ? Math.round((inlined / image.bytes.length - 1) * 100) : 0;
  const stem = image ? image.name.replace(/\.[^.]+$/, "") || "image" : "image";

  return (
    <div className={grid}>
      <section className={`${card} flex min-w-0 flex-col gap-4 self-start p-5`}>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            open(e.dataTransfer.files[0]);
          }}
          className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-7 text-center ${dragging ? "border-[var(--foreground)]" : "border-[var(--line)]"}`}
        >
          <p className="break-all text-[14px]">{image ? image.name || t.dropAgain : t.drop}</p>
          <p className="text-[12px] text-[var(--muted)]">{t.accepts}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className={mainBtn}>
              {t.choose}
            </button>
            {image && (
              <button
                type="button"
                onClick={() => {
                  run.current++;
                  setImage(null);
                  setSize(null);
                  setProblem("");
                }}
                className={pillBtn}
              >
                {t.clear}
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.svg,.ico,.avif"
            className="sr-only"
            onChange={(e) => {
              open(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <div role="status" aria-live="polite" className="text-[13px] leading-relaxed empty:hidden">
          {busy ? <p className="text-[var(--muted)]">{t.reading}</p> : problem ? <p className={errorText}>{t.errors[problem]}</p> : null}
        </div>
        {image && (
          <>
            <Preview url={url} t={t} onSize={setSize} />
            <Facts
              rows={[
                [t.facts.type, `${t.kinds[image.type.kind]} · ${image.type.mime}`],
                ...(size ? [[t.facts.pixels, t.pixels(size.w, size.h)] as [string, string]] : []),
                [t.facts.file, bytesText(image.bytes.length)],
                [t.facts.base64, `${t.chars(count(inlined, locale))} · ${change >= 0 ? t.growth(change) : t.smaller(-change)}`],
              ]}
            />
            {inlined > WARN_CHARS && <p className={`text-[13px] leading-relaxed ${warnText}`}>{t.large}</p>}
          </>
        )}
        <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.output}>
        <Field label={t.format} note={t.formatNotes[format]}>
          <div role="radiogroup" aria-label={t.format} className="flex flex-wrap gap-1.5">
            {FORMATS.map((f) => (
              <button key={f} type="button" role="radio" aria-checked={format === f} onClick={() => setFormat(f)} className={optionBtn(format === f)}>
                {t.formats[f]}
              </button>
            ))}
          </div>
        </Field>
        {(format === "html" || format === "markdown") && (
          <label className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-[var(--muted)]">{t.alt}</span>
            <input value={alt} onChange={(e) => setAlt(e.target.value)} className={`${textInput} min-w-0 flex-1 basis-[180px]`} />
          </label>
        )}
        {image?.svg !== undefined && format !== "base64" && <Check checked={svgText} onChange={setSvgText} label={t.svgText} />}
        <textarea
          readOnly
          value={output.length > MAX_SHOWN ? output.slice(0, MAX_SHOWN) + "…" : output}
          aria-label={t.output}
          placeholder={t.outputEmpty}
          spellCheck={false}
          className={`${textInput} ${mono} h-[38dvh] min-h-[200px] flex-1 resize-y break-all`}
        />
        {output.length > MAX_SHOWN && <p className="text-[12px] text-[var(--muted)]">{t.shownPart(count(MAX_SHOWN, locale))}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => copy(output)} disabled={!output} className={mainBtn}>
            {copied ? t.copied : t.copy}
          </button>
          <button type="button" onClick={() => download(output, `${stem}.${format === "css" ? "css" : format === "html" ? "html" : format === "markdown" ? "md" : "txt"}`)} disabled={!output} className={pillBtn}>
            {t.download}
          </button>
        </div>
      </section>
    </div>
  );
}

function Decode({ t }: { t: Text }) {
  const [text, setText] = useState("");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const source = useDeferredValue(text);
  const parsed = useMemo(() => (source.trim() ? parseInput(source) : null), [source]);
  const good = parsed?.ok ? parsed : null;
  const url = useObjectUrl(good?.type ? good.bytes : null, good?.type?.mime);
  useEffect(() => setSize(null), [url]);

  const mismatch = good?.type && good.declared && good.declared.startsWith("image/") && typeOfMime(good.declared)?.kind !== good.type.kind ? good.declared : "";

  return (
    <div className={grid}>
      <section className={`${card} flex min-w-0 flex-col gap-4 self-start p-5`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[15px] font-semibold">{t.paste}</h2>
          <button type="button" onClick={() => setText(svgDataUri(SAMPLE_SVG))} className={pillBtn}>
            {t.sample}
          </button>
          <button type="button" onClick={() => setText("")} disabled={!text} className={pillBtn}>
            {t.clear}
          </button>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={t.paste}
          placeholder={t.pastePlaceholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={`${textInput} ${mono} h-[38dvh] min-h-[200px] resize-y break-all`}
        />
        <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.pasteNote}</p>
        <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 p-5`} aria-label={t.decoded} aria-live="polite">
        <h2 className="text-[15px] font-semibold">{t.decoded}</h2>
        {!parsed || (!parsed.ok && parsed.reason === "empty" && !source.includes("data:")) ? (
          <p className="text-[14px] text-[var(--muted)]">{t.decodeEmpty}</p>
        ) : !parsed.ok ? (
          <p className={`text-[14px] leading-relaxed ${errorText}`}>
            {parsed.reason === "chars" ? t.decodeErrors.chars(parsed.char ?? "") : parsed.reason === "length" ? t.decodeErrors.length : t.decodeErrors.uri}
          </p>
        ) : !parsed.type ? (
          <>
            <p className={`text-[14px] leading-relaxed ${errorText}`}>{t.decodeErrors.notImage(bytesText(parsed.bytes.length))}</p>
            <button type="button" onClick={() => download(new Blob([parsed.bytes as BlobPart]), "decoded.bin")} className={`${pillBtn} self-start`}>
              {t.downloadBin}
            </button>
          </>
        ) : (
          <>
            <Preview url={url} t={t} onSize={setSize} />
            <Facts
              rows={[
                [t.facts.type, `${t.kinds[parsed.type.kind]} · ${parsed.type.mime}`],
                ...(size ? [[t.facts.pixels, t.pixels(size.w, size.h)] as [string, string]] : []),
                [t.facts.file, bytesText(parsed.bytes.length)],
              ]}
            />
            {mismatch && <p className={`text-[13px] leading-relaxed ${warnText}`}>{t.declared(mismatch)}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => download(new Blob([parsed.bytes as BlobPart], { type: parsed.type!.mime }), `image.${parsed.type!.ext}`)} className={mainBtn}>
                {t.downloadImage(parsed.type.ext)}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default function ImageBase64Tool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const [mode, setMode] = usePref<Mode>("imageb64", "mode", "encode", MODES);
  return (
    <div className="flex flex-col gap-5">
      <div className="w-full max-w-[380px]">
        <Segmented label={t.mode} value={mode} options={MODES.map((m) => [m, t.modes[m]])} onChange={setMode} />
      </div>
      {mode === "encode" ? <Encode t={t} locale={locale} /> : <Decode t={t} />}
    </div>
  );
}
