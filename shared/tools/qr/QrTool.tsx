"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale } from "../../i18n";
import { ColorInput, Field, Segmented } from "../controls";
import { Check, card, download, errorText, mainBtn, mono, okText, pillBtn, textInput, useCopy, warnText, well } from "../ui";
import { usePref } from "../usePref";
import {
  classify, emptyContact, geoText, mailText, readPlace, smsText, splitPlace, telText, vcardText, type Contact, type Mail, type Payload, type Sms,
} from "./payload";
import { LEVELS, contrast, decode, draw, encode, toSvg, wifiText, type Level, type Matrix, type Style, type Wifi } from "./qr";
import { KINDS, ui, type Kind, type Mode } from "./strings";
import { batchLines, fileNames, zipStore } from "./zip";

type Margin = "0" | "2" | "4";
type Size = "256" | "512" | "1024" | "2048";
const SIZES: Size[] = ["256", "512", "1024", "2048"];
const PREVIEW = 320;
const HEX = /^#[0-9a-f]{6}$/i;
const BATCH_LIMIT = 200;
const BATCH_SHOWN = 24;

type Logo = { image: HTMLImageElement; href: string };
type Text = (typeof ui)[Locale];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = src;
  });
}

const fileUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const chip = (on: boolean) =>
  `flex-none rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition ${
    on ? "bg-[var(--button)] text-[var(--button-fg)]" : "border border-[var(--line)] text-[var(--muted)] hover:border-[var(--muted)] hover:text-[var(--foreground)]"
  }`;

const selectClass = "rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-[13px] outline-none";

/* ---------- The look, shared by Create and Batch ---------- */

/** Shape, colours, quiet zone, error correction, logo and image size. Remembered, except the logo. */
function useLook() {
  const [style, setStyle] = usePref<Style>("qr", "style", "square", ["square", "dots"]);
  const [savedFg, setFg] = usePref("qr", "fg", "#111111");
  const [savedBg, setBg] = usePref("qr", "bg", "#ffffff");
  const [margin, setMargin] = usePref<Margin>("qr", "margin", "4", ["0", "2", "4"]);
  const [savedLevel, setLevel] = usePref<Level>("qr", "level", "M", LEVELS);
  const [size, setSize] = usePref<Size>("qr", "size", "1024", SIZES);
  const [logo, setLogo] = useState<Logo | null>(null);
  const fg = HEX.test(savedFg) ? savedFg : "#111111";
  const bg = HEX.test(savedBg) ? savedBg : "#ffffff";
  const level: Level = logo ? "H" : savedLevel;
  const look = useMemo(() => ({ style, fg, bg, margin: Number(margin) }), [style, fg, bg, margin]);

  /** The code on a new canvas `px` wide. */
  const render = useCallback(
    (m: Matrix, px: number) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = px;
      draw(canvas.getContext("2d")!, m, { ...look, logo: logo?.image }, px);
      return canvas;
    },
    [look, logo],
  );
  const svg = useCallback((m: Matrix, px: number) => toSvg(m, { ...look, logo: logo ? { href: logo.href } : undefined }, px), [look, logo]);

  const colours = contrast(fg, bg);
  const warnings = (t: Text) => [colours.ratio < 3 ? t.lowContrast : !colours.fgDarker ? t.inverted : "", margin === "0" ? t.noMargin : ""].filter(Boolean);

  return { style, setStyle, fg, setFg, bg, setBg, margin, setMargin, level, setLevel, size, setSize, logo, setLogo, look, render, svg, warnings };
}

type LookState = ReturnType<typeof useLook>;

function LookCard({ t, s, className = "" }: { t: Text; s: LookState; className?: string }) {
  const logoRef = useRef<HTMLInputElement>(null);
  async function pickLogo(file: File | undefined) {
    if (!file) return;
    try {
      const href = await fileUrl(file);
      s.setLogo({ image: await loadImage(href), href });
    } catch {
      s.setLogo(null);
    }
  }
  return (
    <section className={`${card} flex flex-col gap-5 p-5 ${className}`} aria-label={t.look}>
      <Field label={t.style}>
        <div className="max-w-[300px]">
          <Segmented label={t.style} value={s.style} options={(["square", "dots"] as Style[]).map((x) => [x, t.styles[x]])} onChange={s.setStyle} />
        </div>
      </Field>
      <div className="flex flex-wrap gap-2">
        <ColorInput value={s.fg} onChange={s.setFg} label={t.fg} />
        <ColorInput value={s.bg} onChange={s.setBg} label={t.bg} />
      </div>
      <Field label={t.margin}>
        <div className="max-w-[300px]">
          <Segmented label={t.margin} value={s.margin} options={(["4", "2", "0"] as Margin[]).map((m) => [m, t.margins[m]])} onChange={s.setMargin} />
        </div>
      </Field>
      <Field label={t.level} note={s.logo ? t.logoNote : t.levelNotes[s.level]}>
        <div className="max-w-[300px]">
          <Segmented label={t.level} value={s.level} options={LEVELS.map((l) => [l, l])} onChange={(l) => !s.logo && s.setLevel(l)} />
        </div>
      </Field>
      <Field label={t.logo}>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => logoRef.current?.click()} className={pillBtn}>
            {t.addLogo}
          </button>
          {s.logo && (
            <button type="button" onClick={() => s.setLogo(null)} className={pillBtn}>
              {t.removeLogo}
            </button>
          )}
          <input
            ref={logoRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              pickLogo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </Field>
    </section>
  );
}

function SizeSelect({ t, s }: { t: Text; s: LookState }) {
  return (
    <label className="flex items-center gap-2 text-[13px]">
      <span className="text-[var(--muted)]">{t.size}</span>
      <select value={s.size} onChange={(e) => s.setSize(e.target.value as Size)} className={selectClass}>
        {SIZES.map((x) => (
          <option key={x} value={x}>
            {x} px
          </option>
        ))}
      </select>
    </label>
  );
}

/* ---------- Create ---------- */

/** One labelled text box of a form. */
function Line({ label, value, onChange, type = "text", mono: fixed = false, inputMode }: { label: string; value: string; onChange: (v: string) => void; type?: string; mono?: boolean; inputMode?: "tel" | "email" | "url" | "decimal" | "text" }) {
  return (
    <Field label={label}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        type={type}
        inputMode={inputMode}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        className={`${textInput} ${fixed ? "font-mono" : ""}`}
      />
    </Field>
  );
}

function Create({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const s = useLook();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [kind, setKind] = usePref<Kind>("qr", "kind", "text", KINDS);
  const [text, setText] = useState("");
  const [wifi, setWifi] = useState<Wifi>({ ssid: "", password: "", security: "WPA", hidden: false });
  const [contact, setContact] = useState<Contact>(emptyContact);
  const [mail, setMail] = useState<Mail>({ to: "", subject: "", body: "" });
  const [sms, setSms] = useState<Sms>({ number: "", message: "" });
  const [tel, setTel] = useState("");
  const [geo, setGeo] = useState({ lat: "", lng: "" });
  const [matrix, setMatrix] = useState<Matrix | null | "tooLong">(null);
  const [check, setCheck] = useState<"ok" | "fail" | null>(null);
  const [copied, setCopied] = useState(false);

  const { level, look, logo, render } = s;
  const place = readPlace(geo.lat, geo.lng);
  const content =
    kind === "text" ? text
    : kind === "wifi" ? (wifi.ssid ? wifiText(wifi) : "")
    : kind === "contact" ? vcardText(contact)
    : kind === "mail" ? mailText(mail)
    : kind === "sms" ? smsText(sms)
    : kind === "tel" ? telText(tel)
    : place ? geoText(place) : "";

  useEffect(() => {
    let stale = false;
    if (!content) {
      setMatrix(null);
      return;
    }
    encode(content, level).then((m) => {
      if (!stale) setMatrix(m ?? "tooLong");
    });
    return () => {
      stale = true;
    };
  }, [content, level]);

  const grid = matrix && matrix !== "tooLong" ? matrix : null;

  // The preview, and a read-back of the same design with our own decoder.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid) {
      setCheck(null);
      return;
    }
    const px = Math.round(PREVIEW * Math.min(3, window.devicePixelRatio || 1));
    canvas.width = canvas.height = px;
    draw(canvas.getContext("2d")!, grid, { ...look, logo: logo?.image }, px);
    let stale = false;
    const timer = setTimeout(async () => {
      // At least 10 pixels per module, as on a sensibly sized print; dense codes need a larger test image.
      const side = Math.min(2048, Math.max(512, (grid.size + look.margin * 2) * 10));
      const pixels = render(grid, side).getContext("2d")!.getImageData(0, 0, side, side);
      const read = await decode(pixels.data, side, side);
      if (!stale) setCheck(read === content ? "ok" : "fail");
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [grid, look, logo, content, render]);

  const blob = (px: number) => new Promise<Blob>((resolve) => render(grid!, px).toBlob((b) => resolve(b!), "image/png"));

  async function copyImage() {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob(Number(s.size)) })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const area = (label: string, value: string, onChange: (v: string) => void, rows = 3) => (
    <Field label={label}>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} rows={rows} className={`${textInput} resize-y`} />
    </Field>
  );
  const two = "grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={`${card} flex min-w-0 flex-col gap-4 p-5 lg:col-start-1 lg:row-start-1`} aria-label={t.content}>
        {/* One line that scrolls sideways on a phone; wraps where there is room. */}
        <div role="radiogroup" aria-label={t.kind} className="-mx-5 flex gap-1.5 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={chip(kind === k)}>
              {t.kinds[k]}
            </button>
          ))}
        </div>

        {kind === "text" && (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={t.content}
            placeholder={t.textPlaceholder}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={4}
            className={`${textInput} min-h-[104px] resize-y break-all`}
          />
        )}
        {kind === "wifi" && (
          <div className="flex flex-col gap-4">
            <Line label={t.ssid} value={wifi.ssid} onChange={(ssid) => setWifi({ ...wifi, ssid })} />
            {wifi.security !== "nopass" && <Line label={t.password} value={wifi.password} onChange={(password) => setWifi({ ...wifi, password })} mono />}
            <Field label={t.security}>
              <Segmented
                label={t.security}
                value={wifi.security}
                options={(["WPA", "WEP", "nopass"] as Wifi["security"][]).map((x) => [x, t.securities[x]])}
                onChange={(security) => setWifi({ ...wifi, security })}
              />
            </Field>
            <Check checked={wifi.hidden} onChange={(hidden) => setWifi({ ...wifi, hidden })} label={t.hidden} />
          </div>
        )}
        {kind === "contact" && (
          <div className="flex flex-col gap-4">
            <Line label={t.contact.name} value={contact.name} onChange={(name) => setContact({ ...contact, name })} />
            <div className={two}>
              <Line label={t.contact.phone} value={contact.phone} onChange={(phone) => setContact({ ...contact, phone })} inputMode="tel" />
              <Line label={t.contact.email} value={contact.email} onChange={(email) => setContact({ ...contact, email })} inputMode="email" />
            </div>
            <div className={two}>
              <Line label={t.contact.org} value={contact.org} onChange={(org) => setContact({ ...contact, org })} />
              <Line label={t.contact.title} value={contact.title} onChange={(title) => setContact({ ...contact, title })} />
            </div>
            <Line label={t.contact.url} value={contact.url} onChange={(url) => setContact({ ...contact, url })} inputMode="url" />
            <Line label={t.contact.address} value={contact.address} onChange={(address) => setContact({ ...contact, address })} />
          </div>
        )}
        {kind === "mail" && (
          <div className="flex flex-col gap-4">
            <Line label={t.mail.to} value={mail.to} onChange={(to) => setMail({ ...mail, to })} inputMode="email" />
            <Line label={t.mail.subject} value={mail.subject} onChange={(subject) => setMail({ ...mail, subject })} />
            {area(t.mail.body, mail.body, (body) => setMail({ ...mail, body }))}
          </div>
        )}
        {kind === "sms" && (
          <div className="flex flex-col gap-4">
            <Line label={t.number} value={sms.number} onChange={(number) => setSms({ ...sms, number })} inputMode="tel" />
            {area(t.message, sms.message, (message) => setSms({ ...sms, message }))}
          </div>
        )}
        {kind === "tel" && <Line label={t.number} value={tel} onChange={setTel} inputMode="tel" />}
        {kind === "geo" && (
          <div className="flex flex-col gap-3">
            <div className={two}>
              <Line
                label={t.lat}
                value={geo.lat}
                onChange={(lat) => {
                  const both = splitPlace(lat);
                  setGeo(both ? { lat: both[0], lng: both[1] } : { ...geo, lat });
                }}
                mono
              />
              <Line label={t.lng} value={geo.lng} onChange={(lng) => setGeo({ ...geo, lng })} mono />
            </div>
            {geo.lat.trim() && geo.lng.trim() && !place && <p className={`text-[13px] leading-relaxed ${errorText}`}>{t.geoBad}</p>}
          </div>
        )}

        {t.kindNotes[kind] && <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t.kindNotes[kind]}</p>}
        {kind !== "text" && content && (
          <details className="text-[13px]">
            <summary className="cursor-pointer text-[var(--muted)]">{t.raw}</summary>
            <pre className={`${mono} ${well} mt-2 max-h-[200px] overflow-auto whitespace-pre-wrap break-all p-3`}>{content}</pre>
          </details>
        )}
        <p className="text-[12px] text-[var(--muted)]">{t.local}</p>
      </section>

      <section className={`${card} flex flex-col items-center gap-4 p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-4 lg:self-start`} aria-label={t.preview}>
        <div className="grid aspect-square w-full max-w-[320px] place-items-center overflow-hidden rounded-2xl border border-[var(--line)]" style={{ background: grid ? s.bg : undefined }}>
          <canvas ref={canvasRef} className={`h-full w-full ${grid ? "" : "hidden"}`} role="img" aria-label={t.preview} />
          {!grid && <p className={`px-6 text-center text-[14px] ${matrix === "tooLong" ? errorText : "text-[var(--muted)]"}`}>{matrix === "tooLong" ? t.tooLong : t.empty}</p>}
        </div>
        <div className="flex min-h-[3rem] w-full flex-col items-center gap-1 text-center text-[13px] leading-relaxed" role="status" aria-live="polite">
          {grid && (
            <>
              <p className="text-[var(--muted)]">{t.info(grid.version, grid.size, level)}</p>
              {check === "ok" && <p className={okText}>{t.checkOk}</p>}
              {check === "fail" && <p className={errorText}>{t.checkFail}</p>}
              {s.warnings(t).map((w) => (
                <p key={w} className={warnText}>
                  {w}
                </p>
              ))}
            </>
          )}
        </div>
        <SizeSelect t={t} s={s} />
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" disabled={!grid} onClick={async () => download(await blob(Number(s.size)), "qr-code.png")} className={mainBtn}>
            {t.png}
          </button>
          <button type="button" disabled={!grid} onClick={() => download(s.svg(grid!, Number(s.size)), "qr-code.svg", "image/svg+xml")} className={pillBtn}>
            {t.svg}
          </button>
          <button type="button" disabled={!grid} onClick={copyImage} className={pillBtn}>
            {copied ? t.copied : t.copyImage}
          </button>
        </div>
      </section>

      <LookCard t={t} s={s} className="lg:col-start-1 lg:row-start-2" />
    </div>
  );
}

/* ---------- Batch ---------- */

function Thumb({ matrix, s }: { matrix: Matrix; s: LookState }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { look, logo } = s;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const px = Math.round(120 * Math.min(2, window.devicePixelRatio || 1));
    canvas.width = canvas.height = px;
    draw(canvas.getContext("2d")!, matrix, { ...look, logo: logo?.image }, px);
  }, [matrix, look, logo]);
  return <canvas ref={ref} className="aspect-square w-full rounded-lg border border-[var(--line)]" />;
}

function Batch({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const s = useLook();
  const [text, setText] = useState("");
  const [format, setFormat] = usePref<"png" | "svg">("qr", "batchFormat", "png", ["png", "svg"]);
  const [items, setItems] = useState<{ text: string; line: number; matrix: Matrix | null }[]>([]);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const { level, render, svg } = s;
  const { lines, dropped } = useMemo(() => batchLines(text, BATCH_LIMIT), [text]);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const made = await Promise.all(lines.map(async (line, i) => ({ text: line, line: i + 1, matrix: await encode(line, level) })));
      if (!stale) setItems(made);
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [lines, level]);

  const good = items.filter((x): x is { text: string; line: number; matrix: Matrix } => x.matrix !== null);
  const tooLong = items.filter((x) => !x.matrix).map((x) => x.line);

  async function downloadZip() {
    const px = Number(s.size);
    const names = fileNames(good.map((x) => x.text), format);
    const files: { name: string; data: Uint8Array }[] = [];
    setProgress([0, good.length]);
    try {
      for (let i = 0; i < good.length; i++) {
        let data: Uint8Array;
        if (format === "svg") data = new TextEncoder().encode(svg(good[i].matrix, px));
        else {
          // toDataURL, not toBlob: browsers run toBlob at idle priority, about one picture a second once the tab is in the background.
          const binary = atob(render(good[i].matrix, px).toDataURL("image/png").split(",")[1]);
          data = new Uint8Array(binary.length);
          for (let k = 0; k < binary.length; k++) data[k] = binary.charCodeAt(k);
        }
        files.push({ name: names[i], data });
        setProgress([i + 1, good.length]);
        // Let the progress text paint every few pictures. A message, not a timer: timers are slowed to as little as one a minute in a background tab.
        if (i % 8 === 7)
          await new Promise<void>((r) => {
            const ch = new MessageChannel();
            ch.port1.onmessage = () => r();
            ch.port2.postMessage(0);
          });
      }
      download(new Blob([zipStore(files) as BlobPart], { type: "application/zip" }), "qr-codes.zip");
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={`${card} flex min-w-0 flex-col gap-4 p-5 lg:col-start-1 lg:row-start-1`} aria-label={t.batchInput}>
        <h2 className="text-[15px] font-semibold">{t.batchInput}</h2>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={t.batchInput}
          placeholder={t.batchPlaceholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={8}
          wrap="off"
          className={`${textInput} ${mono} min-h-[200px] resize-y`}
        />
        <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t.batchNote}</p>
        <p className="text-[12px] text-[var(--muted)]">{t.batchLocal}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-4 lg:self-start`} aria-label={t.preview}>
        <div className="flex flex-col gap-1 text-[13px] leading-relaxed" role="status" aria-live="polite">
          {good.length > 0 ? <h2 className="text-[15px] font-semibold">{t.batchCount(good.length)}</h2> : <p className="text-[14px] text-[var(--muted)]">{t.batchEmpty}</p>}
          {dropped > 0 && <p className={warnText}>{t.batchDropped(BATCH_LIMIT, dropped)}</p>}
          {tooLong.length > 0 && <p className={errorText}>{t.batchTooLong(tooLong.join(locale === "zh" ? "、" : ", "))}</p>}
          {good.length > 0 &&
            s.warnings(t).map((w) => (
              <p key={w} className={warnText}>
                {w}
              </p>
            ))}
        </div>
        {good.length > 0 && (
          <>
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {good.slice(0, BATCH_SHOWN).map((x) => (
                <li key={x.line} className="flex min-w-0 flex-col gap-1">
                  <Thumb matrix={x.matrix} s={s} />
                  <span className="truncate text-[11px] text-[var(--muted)]" title={x.text}>
                    {x.line}. {x.text}
                  </span>
                </li>
              ))}
            </ul>
            {good.length > BATCH_SHOWN && <p className="text-[12px] text-[var(--muted)]">{t.batchMore(good.length - BATCH_SHOWN)}</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-2 text-[13px]">
                <span className="text-[var(--muted)]">{t.format}</span>
                <select value={format} onChange={(e) => setFormat(e.target.value as "png" | "svg")} className={selectClass}>
                  <option value="png">PNG</option>
                  <option value="svg">SVG</option>
                </select>
              </label>
              <SizeSelect t={t} s={s} />
            </div>
            <button type="button" onClick={downloadZip} disabled={progress !== null} className={`${mainBtn} self-start`}>
              {progress ? t.zipping(progress[0], progress[1]) : t.zip(good.length)}
            </button>
          </>
        )}
      </section>

      <LookCard t={t} s={s} className="lg:col-start-1 lg:row-start-2" />
    </div>
  );
}

/* ---------- Read ---------- */

type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };

/** Every QR code the browser's own detector finds in a canvas, or the one our decoder finds when there is no such detector. */
async function detectIn(canvas: HTMLCanvasElement): Promise<string[]> {
  const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  if (Native) {
    try {
      const found = (await new Native({ formats: ["qr_code"] }).detect(canvas)).map((x) => x.rawValue).filter(Boolean);
      if (found.length) return [...new Set(found)];
    } catch {
      // Not supported on this system after all: carry on with our own decoder.
    }
  }
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const text = await decode(pixels.data, canvas.width, canvas.height);
  return text ? [text] : [];
}

/** A picture or video frame on a canvas whose longer side is `target` pixels, on white. */
function scaled(source: CanvasImageSource, width: number, height: number, target: number): HTMLCanvasElement {
  const scale = target / Math.max(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; // transparent pictures would otherwise read as black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Finds QR codes in a picture, trying smaller copies too: our decoder reads some codes better scaled down. */
async function readCodes(image: HTMLImageElement): Promise<string[]> {
  const longest = Math.max(image.width, image.height);
  for (const target of [Math.min(2000, Math.max(longest, 600)), 1000, 500]) {
    const found = await detectIn(scaled(image, image.width, image.height, target));
    if (found.length) return found;
  }
  return [];
}

/** The fields of a recognised code, for the table under its text. */
function fieldsOf(p: Payload, t: Text): [string, string][] {
  const rows: [string, string][] =
    p.kind === "wifi" ? [[t.ssid, p.wifi.ssid], [t.password, p.wifi.password], [t.security, t.securities[p.wifi.security]]]
    : p.kind === "contact" ? (Object.keys(t.contact) as (keyof Contact)[]).map((k) => [t.contact[k], p.contact[k]])
    : p.kind === "mail" ? [[t.mail.to, p.mail.to], [t.mail.subject, p.mail.subject], [t.mail.body, p.mail.body]]
    : p.kind === "sms" ? [[t.number, p.sms.number], [t.message, p.sms.message]]
    : p.kind === "tel" ? [[t.number, p.number]]
    : p.kind === "geo" ? [[t.lat, String(p.place.lat)], [t.lng, String(p.place.lng)]]
    : p.kind === "link" ? [[t.host, p.host]]
    : [];
  return rows.filter(([, v]) => v);
}

type Camera = "off" | "starting" | "on" | "denied" | "none" | "unsupported" | "failed";

function Read({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wanted = useRef(false);
  const [state, setState] = useState<{ kind: "idle" | "busy" | "notFound" | "notImage" } | { kind: "found"; codes: string[] }>({ kind: "idle" });
  const [picture, setPicture] = useState("");
  const [dragging, setDragging] = useState(false);
  const [camera, setCamera] = useState<Camera>("off");
  const [copied, copy] = useCopy();

  const stopCamera = useCallback(() => {
    wanted.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCamera((c) => (c === "on" || c === "starting" ? "off" : c));
  }, []);

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return setCamera("unsupported");
    wanted.current = true;
    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      // Closed, or the tab was left, while the permission prompt was open.
      if (!wanted.current) return stream.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      setPicture((old) => {
        if (old) URL.revokeObjectURL(old);
        return "";
      });
      setState({ kind: "idle" });
      setCamera("on");
    } catch (e) {
      wanted.current = false;
      const name = (e as { name?: string }).name;
      setCamera(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "none" : "failed");
    }
  }

  // While the camera is on: show it, and look at a frame four times a second until a code turns up.
  useEffect(() => {
    const video = videoRef.current;
    if (camera !== "on" || !video || !streamRef.current) return;
    video.srcObject = streamRef.current;
    video.play().catch(() => {});
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || video.readyState < 2 || !video.videoWidth) return;
      busy = true;
      try {
        const codes = await detectIn(scaled(video, video.videoWidth, video.videoHeight, Math.min(1000, Math.max(video.videoWidth, video.videoHeight))));
        if (codes.length && wanted.current) {
          setState({ kind: "found", codes });
          stopCamera();
        }
      } finally {
        busy = false;
      }
    }, 250);
    return () => {
      clearInterval(timer);
      video.srcObject = null;
    };
  }, [camera, stopCamera]);

  // The camera never stays on behind the visitor's back: leaving the tab or this view turns it off.
  useEffect(() => {
    const onHide = () => document.hidden && stopCamera();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", stopCamera);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", stopCamera);
      stopCamera();
    };
  }, [stopCamera]);

  const open = useCallback(
    async (file: Blob | undefined | null) => {
      if (!file) return;
      stopCamera();
      setState({ kind: "busy" });
      const url = URL.createObjectURL(file);
      setPicture((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
      try {
        const codes = await readCodes(await loadImage(url));
        setState(codes.length ? { kind: "found", codes } : { kind: "notFound" });
      } catch {
        setPicture("");
        setState({ kind: "notImage" });
      }
    },
    [stopCamera],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        open(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);

  const live = camera === "on" || camera === "starting";
  const cameraProblem: ReactNode =
    camera === "denied" ? t.cameraDenied : camera === "none" ? t.cameraNone : camera === "unsupported" ? t.cameraUnsupported : camera === "failed" ? t.cameraFailed : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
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
          className={`flex min-h-[220px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed p-6 text-center ${dragging ? "border-[var(--foreground)]" : "border-[var(--line)]"}`}
        >
          {live ? (
            <>
              <video ref={videoRef} playsInline muted className="max-h-[320px] w-full rounded-xl bg-black object-contain" />
              <p className="text-[14px] text-[var(--muted)]">{camera === "starting" ? t.cameraStarting : t.cameraOn}</p>
              <button type="button" onClick={stopCamera} className={mainBtn}>
                {t.cameraStop}
              </button>
            </>
          ) : (
            <>
              {picture && (
                // eslint-disable-next-line @next/next/no-img-element -- the visitor's own picture, shown from memory
                <img src={picture} alt="" className="max-h-[260px] max-w-full rounded-xl object-contain" />
              )}
              <p className="text-[14px] text-[var(--muted)]">{t.drop}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className={mainBtn}>
                  {t.choose}
                </button>
                <button type="button" onClick={startCamera} className={pillBtn}>
                  {t.camera}
                </button>
              </div>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              open(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        {cameraProblem && (
          <p className={`text-[13px] leading-relaxed ${errorText}`} role="alert">
            {cameraProblem}
          </p>
        )}
        <p className="text-[12px] leading-relaxed text-[var(--muted)]">{live ? t.cameraLocal : t.readLocal}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 self-start p-5`} role="status" aria-live="polite">
        {state.kind === "idle" && <p className="text-[14px] text-[var(--muted)]">{live ? t.cameraOn : t.drop}</p>}
        {state.kind === "busy" && <p className="text-[14px] text-[var(--muted)]">{t.reading}</p>}
        {state.kind === "notFound" && <p className={`text-[14px] leading-relaxed ${errorText}`}>{t.notFound}</p>}
        {state.kind === "notImage" && <p className={`text-[14px] leading-relaxed ${errorText}`}>{t.notImage}</p>}
        {state.kind === "found" && (
          <>
            <h2 className="text-[15px] font-semibold">{t.found(state.codes.length)}</h2>
            {state.codes.map((code, i) => {
              const payload = classify(code);
              const fields = fieldsOf(payload, t);
              return (
                <div key={i} className={`flex flex-col gap-3 ${i > 0 ? "border-t border-[var(--line)] pt-4" : ""}`}>
                  <span className="self-start rounded-full border border-[var(--line)] px-2.5 py-0.5 text-[12px] text-[var(--muted)]">{t.kindsFound[payload.kind]}</span>
                  {fields.length > 0 && (
                    <dl className="flex flex-col divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] text-[13px]">
                      {fields.map(([k, v], j) => (
                        <div key={k} className="flex items-center gap-3 px-3 py-2">
                          <dt className="w-[28%] flex-none text-[var(--muted)]">{k}</dt>
                          <dd className="min-w-0 flex-1 whitespace-pre-wrap break-all">{v}</dd>
                          <button type="button" onClick={() => copy(v, `f${i}.${j}`)} className={pillBtn}>
                            {copied === `f${i}.${j}` ? t.copied : t.copy}
                          </button>
                        </div>
                      ))}
                    </dl>
                  )}
                  <pre className={`${mono} ${well} max-h-[240px] overflow-auto whitespace-pre-wrap break-all p-4`}>{code}</pre>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => copy(code, `c${i}`)} className={mainBtn}>
                      {copied === `c${i}` ? t.copied : t.copy}
                    </button>
                    {payload.kind === "link" && (
                      <a href={payload.url} target="_blank" rel="noopener noreferrer nofollow" className={pillBtn}>
                        {t.open} ↗
                      </a>
                    )}
                    {payload.kind === "contact" && (
                      <button type="button" onClick={() => download(code, "contact.vcf", "text/vcard")} className={pillBtn}>
                        {t.saveContact}
                      </button>
                    )}
                  </div>
                  {payload.kind === "link" && <p className="text-[12px] text-[var(--muted)]">{t.linkNote}</p>}
                </div>
              );
            })}
          </>
        )}
      </section>
    </div>
  );
}

const MODES: Mode[] = ["create", "batch", "read"];

export default function QrTool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const [mode, setMode] = useState<Mode>("create");
  // #read and #batch open that view directly, so the guide and other pages can link to it.
  useEffect(() => {
    const wanted = location.hash.slice(1) as Mode;
    if (MODES.includes(wanted)) setMode(wanted);
  }, []);
  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-[340px]">
        <Segmented label={t.mode} value={mode} options={MODES.map((m) => [m, t.modes[m]])} onChange={setMode} />
      </div>
      {mode === "create" ? <Create locale={locale} /> : mode === "batch" ? <Batch locale={locale} /> : <Read locale={locale} />}
    </div>
  );
}
