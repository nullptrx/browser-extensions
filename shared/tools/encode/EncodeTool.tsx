"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale } from "../../i18n";
import { Segmented } from "../controls";
import { offsetText, relative, writeAll } from "../time/time";
import { Check, card, download, errorText, mainBtn, mono, okText, pillBtn, textInput, useCopy, warnText, well } from "../ui";
import { usePref } from "../usePref";
import {
  bytesFromText, bytesToText, detect, digests, fromBase64, fromHex, gunzip, gzip, gzipSupported, hexEscape, hexPreview, hexUnescape, htmlEncode, htmlToJs,
  pairsToJson, parseCookie, protoDecode, readJwt, sniff, splitUrl, stringEscape, stringUnescape, toBase64, toHex, unicodeEscape, unicodeUnescape,
  urlDecode, urlEncode, utf8, type Guess,
} from "./codec";
import { DECODE_ONLY, ENCODE_ONLY, GROUPS, MODES, ui, type Direction, type Mode } from "./strings";

/** The largest file each format takes, in MB. Formats not listed here take text only. */
const FILE_LIMIT: Partial<Record<Mode, number>> = { base64: 20, gzip: 50, hash: 100 };
const MAX_SHOWN = 200_000;

const SAMPLES: Partial<Record<Mode, string>> = {
  jwt: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
  params: "https://example.com/search?q=%E4%BD%A0%E5%A5%BD&page=2&tag=a&tag=b#top",
  cookie: "session=abc123; theme=dark; lang=zh-CN; last=%2Ftools%2F",
  proto: "08 96 01 12 07 74 65 73 74 69 6e 67 1a 03 08 96 01",
};

const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const guessMode = (g: Guess): Mode => (g === "hexEscape" ? "xescape" : g);

/** Named and numeric entities, with the browser's own table. A textarea's content is parsed as text, so no markup in the input is ever built. */
function htmlDecode(text: string): string {
  const el = document.createElement("textarea");
  el.innerHTML = text.replace(/</g, "&lt;");
  return el.textContent ?? "";
}

type Loaded = { name: string; type: string; bytes: Uint8Array };

/** What the right-hand side shows: text to copy, plus anything extra for this format. */
type Outcome = {
  text: string;
  error?: string;
  note?: ReactNode;
  extra?: ReactNode;
  file?: { bytes: Uint8Array; name: string; mime: string };
  hashes?: [string, string][];
  /** File name for Download when the result is text. */
  name?: string;
};

export default function EncodeTool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = usePref<Mode>("encode", "mode", "base64", MODES);
  const [savedDirection, setDirection] = usePref<Direction>("encode", "direction", "encode", ["encode", "decode"]);
  const [urlSafe, setUrlSafe] = usePref("encode", "urlSafe", false);
  const [dataUri, setDataUri] = usePref("encode", "dataUri", false);
  const [urlMode, setUrlMode] = usePref<"component" | "uri">("encode", "urlMode", "component", ["component", "uri"]);
  const [plus, setPlus] = usePref("encode", "plus", false);
  const [escapeAll, setEscapeAll] = usePref("encode", "escapeAll", false);
  const [spaced, setSpaced] = usePref("encode", "hexSpaced", true);
  const [upper, setUpper] = usePref("encode", "upper", false);
  const [deep, setDeep] = usePref("encode", "htmlDeep", false);
  const [jsStyle, setJsStyle] = usePref<"lines" | "template">("encode", "jsStyle", "lines", ["lines", "template"]);
  const [gzOut, setGzOut] = usePref<"base64" | "hex">("encode", "gzOut", "base64", ["base64", "hex"]);
  const [autoSwitch, setAutoSwitch] = usePref("encode", "autoSwitch", true);
  const [text, setText] = useState("");
  const [file, setFile] = useState<Loaded | null>(null);
  const [fileError, setFileError] = useState("");
  const [now, setNow] = useState(0);
  const [zone, setZone] = useState("UTC");
  const [later, setLater] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, copy] = useCopy();
  const [picking, setPicking] = useState(false);

  // The format drawer (small screens): Escape closes it, and the page behind doesn't scroll while it is open.
  useEffect(() => {
    if (!picking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicking(false);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, [picking]);

  const direction: Direction = DECODE_ONLY.includes(mode) ? "decode" : ENCODE_ONLY.includes(mode) ? "encode" : savedDirection;
  const twoWay = !DECODE_ONLY.includes(mode) && !ENCODE_ONLY.includes(mode);
  const fileLimit = mode === "base64" && direction === "decode" ? undefined : FILE_LIMIT[mode];
  const usingFile = fileLimit !== undefined && file !== null;

  useEffect(() => {
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    // A link such as /tools/encode-decode/#jwt opens that format.
    const wanted = location.hash.slice(1) as Mode;
    if (MODES.includes(wanted)) {
      setMode(wanted);
      if (!DECODE_ONLY.includes(wanted) && !ENCODE_ONLY.includes(wanted)) setDirection("decode");
    }
  }, [setMode, setDirection]);
  // The clock is read when the token changes, not on every render.
  useEffect(() => setNow(Date.now()), [text, mode]);

  const table = (rows: [string, string][]) => (
    <dl className="flex flex-col divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)]">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex gap-3 px-3 py-2 text-[13px]">
          <dt className="w-[34%] flex-none break-all text-[var(--muted)]">{k}</dt>
          <dd className="min-w-0 flex-1 break-all font-mono">{v || <span className="font-sans text-[var(--muted)]">{t.noValue}</span>}</dd>
        </div>
      ))}
    </dl>
  );
  const heading = (s: string) => <h3 className="text-[13px] font-medium">{s}</h3>;

  /** Decoded bytes as text when they are text, otherwise as a file to download with its first bytes shown. */
  const fromBytes = (bytes: Uint8Array, textNote?: ReactNode, mimeHint?: string): Outcome => {
    const asText = bytesToText(bytes);
    const kind = sniff(bytes);
    if (asText !== null && !kind) return { text: asText, note: textNote };
    return {
      text: "",
      note: t.binary(kind ? kind.mime : t.binaryUnknown, size(bytes.length)),
      file: { bytes, name: `decoded.${kind?.ext ?? "bin"}`, mime: kind?.mime ?? mimeHint ?? "application/octet-stream" },
      extra: (
        <>
          {heading(t.hex)}
          <pre className={`${mono} ${well} overflow-x-auto p-3`}>{hexPreview(bytes, 128)}</pre>
        </>
      ),
    };
  };

  /** Everything that can be worked out at once. Null for the two formats that take a moment (hashes, Gzip). */
  const instant = useMemo<Outcome | null>(() => {
    if (mode === "hash" || mode === "gzip") return null;
    const encoding = direction === "encode";

    if (mode === "base64") {
      if (encoding) {
        if (file) {
          const b64 = toBase64(file.bytes, urlSafe && !dataUri);
          return { text: dataUri ? `data:${file.type || sniff(file.bytes)?.mime || "application/octet-stream"};base64,${b64}` : b64 };
        }
        return { text: text ? toBase64(utf8(text), urlSafe) : "" };
      }
      if (!text.trim()) return { text: "" };
      const d = fromBase64(text);
      if (!d.ok) return { text: "", error: d.reason === "chars" ? t.b64Bad.chars(d.found ?? "", (d.at ?? 0) + 1) : t.b64Bad[d.reason] };
      return fromBytes(d.bytes, t.b64Variant[d.variant], d.mime);
    }

    if (mode === "hex") {
      if (encoding) return { text: text ? toHex(utf8(text), spaced, upper) : "" };
      if (!text.trim()) return { text: "" };
      const d = fromHex(text);
      if (!d.ok) return { text: "", error: d.reason === "chars" ? t.hexBad.chars(d.found ?? "") : t.hexBad[d.reason] };
      return fromBytes(d.bytes, size(d.bytes.length));
    }

    if (mode === "url") {
      if (!text) return { text: "" };
      if (encoding) return { text: urlEncode(text, urlMode) };
      const d = urlDecode(text, plus);
      const split = splitUrl(text);
      return {
        text: d.text,
        note: d.bad ? <span className={warnText}>{t.urlBad(d.bad)}</span> : undefined,
        extra: split && (
          <>
            {split.rows.length > 0 && (
              <>
                {heading(t.parts)}
                {table(split.rows.map(([k, v]) => [t.partNames[k], v]))}
              </>
            )}
            {split.params.length > 0 && (
              <>
                {heading(t.params)}
                {table(split.params)}
              </>
            )}
          </>
        ),
      };
    }

    if (mode === "params" || mode === "cookie") {
      if (!text.trim()) return { text: "" };
      const pairs = mode === "cookie" ? parseCookie(text) : (splitUrl(text)?.params ?? []);
      if (!pairs.length || (mode === "cookie" && !text.includes("="))) return { text: "", error: t.pairsNone };
      return { text: pairsToJson(pairs), note: t.pairs(pairs.length), name: "result.json", extra: table(pairs) };
    }

    if (mode === "proto") {
      if (!text.trim()) return { text: "" };
      const bytes = bytesFromText(text);
      if (!bytes) return { text: "", error: t.protoBadInput };
      const json = protoDecode(bytes);
      if (json === null) return { text: "", error: t.protoBad };
      return { text: json, note: size(bytes.length), name: "result.json", extra: <p className="text-[13px] leading-relaxed text-[var(--muted)]">{t.protoNote}</p> };
    }

    if (mode === "jwt") {
      const j = readJwt(text);
      if (!j.ok) return { text: "", error: t.jwtBad[j.reason] };
      const state = j.nbf !== undefined && now < j.nbf ? "notYet" : j.exp === undefined ? "noExp" : now >= j.exp ? "expired" : "valid";
      const rel = new Intl.RelativeTimeFormat(locale === "zh" ? "zh-CN" : "en", { numeric: "auto" });
      const when = (ms: number) => {
        const w = writeAll(ms, zone);
        const r = relative(ms, now);
        return `${w.zoneTime} UTC${offsetText(w.offset)} · ${rel.format(r.value, r.unit)}`;
      };
      const box = (label: string, body: string) => (
        <>
          {heading(label)}
          <pre className={`${mono} ${well} overflow-x-auto whitespace-pre-wrap break-all p-3`}>{body}</pre>
        </>
      );
      return {
        text: j.payload,
        name: "payload.json",
        note: (
          <span className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 ${
                state === "valid" ? `bg-[#2f9c5c]/10 ${okText}` : state === "noExp" ? "border border-[var(--line)]" : `bg-red-600/10 ${errorText}`
              }`}
            >
              {t.state[state]}
            </span>
            {j.alg && <span className="rounded-full border border-[var(--line)] px-2.5 py-0.5 font-mono">{j.alg}</span>}
          </span>
        ),
        extra: (
          <>
            {box(t.header, j.header)}
            {j.times.length > 0 && (
              <>
                {heading(t.times)}
                {table(j.times.map((x) => [t.claims[x.claim], when(x.ms)]))}
              </>
            )}
            {heading(t.signature)}
            <p className="text-[13px] leading-relaxed text-[var(--muted)]">
              {j.alg?.toLowerCase() === "none" ? <span className={warnText}>{t.algNone}</span> : j.signature ? t.notVerified : <span className={warnText}>{t.noSignature}</span>}
            </p>
            {j.opaque && <p className="text-[13px] text-[var(--muted)]">{t.opaque}</p>}
          </>
        ),
      };
    }

    if (!text) return { text: "" };
    if (mode === "htmljs") return { text: htmlToJs(text, jsStyle === "template"), name: "html.js" };
    if (mode === "html") {
      if (encoding) return { text: htmlEncode(text, deep) };
      return { text: htmlDecode(text), note: t.unescaped((text.match(/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,30});/gi) ?? []).length) };
    }
    if (mode === "string") {
      if (encoding) return { text: stringEscape(text) };
      const u = stringUnescape(text);
      return { text: u.text, note: t.unescaped(u.count) };
    }
    if (mode === "xescape") {
      if (encoding) return { text: hexEscape(text, escapeAll) };
      const u = hexUnescape(text);
      return { text: u.text, note: t.unescaped(u.count) };
    }
    if (encoding) return { text: unicodeEscape(text, escapeAll) };
    const u = unicodeUnescape(text);
    return { text: u.text, note: t.unescaped(u.count) };
    // `table`, `heading` and `fromBytes` only read `t`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, direction, text, file, urlSafe, dataUri, urlMode, plus, escapeAll, spaced, upper, deep, jsStyle, now, zone, locale, t]);

  // Hashes and Gzip are worked out off the render path; a result that arrives after the input changed is dropped.
  useEffect(() => {
    setLater(null);
  }, [mode, direction]);
  useEffect(() => {
    if (mode !== "hash" && mode !== "gzip") return;
    let live = true;
    const source = usingFile ? file.bytes : null;
    const run = async (): Promise<Outcome> => {
      if (mode === "hash") {
        const bytes = source ?? (text ? utf8(text) : null);
        if (!bytes) return { text: "" };
        return { text: "", hashes: await digests(bytes) };
      }
      if (!gzipSupported()) return { text: "", error: t.gzNone };
      if (direction === "encode") {
        const bytes = source ?? (text ? utf8(text) : null);
        if (!bytes) return { text: "" };
        const packed = await gzip(bytes);
        return {
          text: gzOut === "hex" ? toHex(packed) : toBase64(packed),
          note: t.gzSizes(size(bytes.length), size(packed.length), Math.round((packed.length / bytes.length) * 100)),
          file: { bytes: packed, name: `${usingFile ? file.name : "result.txt"}.gz`, mime: "application/gzip" },
        };
      }
      const packed = source ?? (text.trim() ? bytesFromText(text) : undefined);
      if (packed === undefined) return { text: "" };
      if (packed === null) return { text: "", error: t.gzBadInput };
      const raw = await gunzip(packed);
      if (!raw) return { text: "", error: t.gzBad };
      return fromBytes(raw, t.unpacked(size(packed.length), size(raw.length)));
    };
    setBusy(true);
    // One frame first, so "Working…" is on screen before a large file is hashed.
    new Promise((r) => setTimeout(r, 0))
      .then(run)
      .then((o) => {
        if (!live) return;
        setLater(o);
        setBusy(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, direction, text, file, usingFile, gzOut, t]);

  const outcome: Outcome = instant ?? later ?? { text: "" };

  // A decoded picture is shown, from memory; the address is released when it changes.
  const [preview, setPreview] = useState("");
  useEffect(() => {
    const f = outcome.file;
    if (!f || !/^image\/(png|jpeg|gif|webp|avif|x-icon)$/.test(f.mime)) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.mime }));
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [outcome.file]);

  const guesses = useMemo(
    () => (usingFile ? [] : detect(text).map(guessMode).filter((m) => !(m === mode && direction === "decode"))),
    [text, usingFile, mode, direction],
  );

  function choose(m: Mode, decode = false) {
    setMode(m);
    if (decode && !DECODE_ONLY.includes(m)) setDirection("decode");
    setFileError("");
  }

  async function openFile(f: File | undefined) {
    if (!f || fileLimit === undefined) return;
    if (f.size > fileLimit * 1024 * 1024) {
      setFileError(t.fileTooBig(fileLimit));
      return;
    }
    setFileError("");
    setFile({ name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
  }

  async function fillSample() {
    setFile(null);
    setFileError("");
    const plain = t.sampleText;
    if (direction === "encode") return setText(mode === "htmljs" ? t.sampleHtml : plain);
    const made: Partial<Record<Mode, () => string | Promise<string>>> = {
      base64: () => toBase64(utf8(plain)),
      url: () => urlEncode(plain, "component"),
      hex: () => toHex(utf8(plain), true),
      unicode: () => unicodeEscape(plain),
      xescape: () => hexEscape(plain),
      html: () => htmlEncode(plain),
      string: () => `"${stringEscape(plain)}"`,
      gzip: async () => (gzipSupported() ? toBase64(await gzip(utf8(plain))) : ""),
    };
    setText(SAMPLES[mode] ?? (await made[mode]?.()) ?? "");
  }

  function swap() {
    setFile(null);
    setText(outcome.text);
    setDirection(direction === "encode" ? "decode" : "encode");
  }

  const out = outcome.text;
  const fileOut = outcome.file;
  const mainLabel = mode === "jwt" ? t.payload : mode === "params" || mode === "cookie" || mode === "proto" ? t.asJson : t.output;
  const chip = (on: boolean) =>
    `rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition ${
      on ? "bg-[var(--button)] text-[var(--button-fg)]" : "border border-[var(--line)] text-[var(--muted)] hover:border-[var(--muted)] hover:text-[var(--foreground)]"
    }`;
  const hashValue = (v: string) => (upper ? v.toUpperCase() : v);

  return (
    <div className="flex flex-col gap-5">
      <nav className={`${card} hidden flex-wrap gap-x-8 gap-y-4 p-5 md:flex`} aria-label={t.mode}>
        {GROUPS.map(([group, modes]) => (
          <div key={group} className="flex flex-col gap-2">
            <span className="text-[12px] font-medium text-[var(--muted)]">{t.groups[group]}</span>
            <div className="flex flex-wrap gap-1.5">
              {modes.map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => choose(m)} className={chip(mode === m)}>
                  {t.modes[m]}
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Small screens: one row naming the current format; the full list slides in from the side. */}
      <button
        type="button"
        onClick={() => setPicking(true)}
        aria-haspopup="dialog"
        aria-expanded={picking}
        className={`${card} flex items-center gap-3 px-5 py-3.5 text-left md:hidden`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[12px] text-[var(--muted)]">{t.groups[GROUPS.find(([, m]) => m.includes(mode))![0]]}</span>
          <span className="text-[16px] font-semibold">{t.modes[mode]}</span>
        </span>
        <span className="flex-none rounded-full border border-[var(--line)] px-3 py-1.5 text-[13px]">{t.change}</span>
      </button>
      <div className={`fixed inset-0 z-50 md:hidden ${picking ? "" : "pointer-events-none"}`} aria-hidden={!picking}>
        <div
          onClick={() => setPicking(false)}
          className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${picking ? "opacity-100" : "opacity-0"}`}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.mode}
          className={`absolute inset-y-0 left-0 flex w-[300px] max-w-[84vw] flex-col overflow-y-auto overscroll-contain border-r border-[var(--line)] bg-[var(--card)] pb-[env(safe-area-inset-bottom)] transition-transform duration-200 ${
            picking ? "translate-x-0" : "invisible -translate-x-full"
          }`}
        >
          <div className="sticky top-0 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--card)] px-5 py-3.5">
            <h2 className="mr-auto text-[15px] font-semibold">{t.mode}</h2>
            <button type="button" onClick={() => setPicking(false)} className={pillBtn}>
              {t.close}
            </button>
          </div>
          {GROUPS.map(([group, modes]) => (
            <div key={group} className="flex flex-col px-3 pt-4 last:pb-4">
              <span className="px-2 pb-1 text-[12px] font-medium text-[var(--muted)]">{t.groups[group]}</span>
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  tabIndex={picking ? 0 : -1}
                  onClick={() => {
                    choose(m);
                    setPicking(false);
                  }}
                  className={`rounded-xl px-3 py-2.5 text-left text-[15px] ${mode === m ? "bg-[var(--button)] font-medium text-[var(--button-fg)]" : "active:bg-[color-mix(in_srgb,var(--foreground)_6%,transparent)]"}`}
                >
                  {t.modes[m]}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {twoWay && (
          <div className="w-[200px] flex-none">
            <Segmented
              label={t.direction}
              value={direction}
              options={(["encode", "decode"] as Direction[]).map((d) => [d, t.directions[d]])}
              onChange={setDirection}
            />
          </div>
        )}
        <p className="min-w-0 flex-1 basis-[260px] text-[13px] leading-relaxed text-[var(--muted)]">{t.hints[mode]}</p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className={`${card} flex flex-col gap-4 self-start p-5`} aria-label={t.input}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-[15px] font-semibold">{t.input}</h2>
            <button type="button" onClick={fillSample} className={pillBtn}>
              {t.sample}
            </button>
            {fileLimit !== undefined && (
              <button type="button" onClick={() => fileRef.current?.click()} className={pillBtn}>
                {t.file}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setText("");
                setFile(null);
                setFileError("");
              }}
              disabled={!text && !file}
              className={pillBtn}
            >
              {t.clear}
            </button>
            <input
              ref={fileRef}
              type="file"
              className="sr-only"
              onChange={(e) => {
                openFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {usingFile ? (
            <div className={`${well} flex items-center gap-3 px-4 py-3 text-[14px]`}>
              <span className="min-w-0 flex-1 break-all">{t.fileNote(file.name, size(file.bytes.length))}</span>
              <button type="button" onClick={() => setFile(null)} className={pillBtn}>
                {t.removeFile}
              </button>
            </div>
          ) : (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                if (!autoSwitch || direction !== "decode") return;
                const el = e.currentTarget;
                if (text && !(el.selectionStart === 0 && el.selectionEnd === text.length)) return;
                const found = detect(e.clipboardData.getData("text")).map(guessMode);
                if (found.length && !found.includes(mode)) choose(found[0], true);
              }}
              onDragOver={(e) => fileLimit !== undefined && e.preventDefault()}
              onDrop={(e) => {
                if (fileLimit !== undefined && e.dataTransfer.files.length) {
                  e.preventDefault();
                  openFile(e.dataTransfer.files[0]);
                }
              }}
              aria-label={t.input}
              placeholder={(t.placeholders[mode] as Partial<Record<Direction, string>>)[direction] ?? ""}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              rows={9}
              className={`${textInput} ${mono} min-h-[180px] resize-y break-all`}
            />
          )}
          {fileError && <p className={`text-[13px] ${errorText}`}>{fileError}</p>}

          {guesses.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
              <span className="mr-1 text-[var(--muted)]">{t.looksLike}</span>
              {guesses.map((m) => (
                <button key={m} type="button" onClick={() => choose(m, true)} className={pillBtn}>
                  {t.modes[m]}
                </button>
              ))}
            </div>
          )}

          {mode === "base64" && direction === "encode" && (
            <div className="flex flex-col gap-2.5">
              <Check checked={urlSafe && !(usingFile && dataUri)} onChange={setUrlSafe} label={t.urlSafe} />
              {usingFile && <Check checked={dataUri} onChange={setDataUri} label={t.dataUri} />}
            </div>
          )}
          {mode === "hex" && direction === "encode" && (
            <div className="flex flex-wrap gap-x-5 gap-y-2.5">
              <Check checked={spaced} onChange={setSpaced} label={t.spaced} />
              <Check checked={upper} onChange={setUpper} label={t.upper} />
            </div>
          )}
          {mode === "url" && direction === "encode" && (
            <div className="flex flex-col gap-2">
              <div className="max-w-[340px]">
                <Segmented
                  label={t.urlMode}
                  value={urlMode}
                  options={(["component", "uri"] as const).map((m) => [m, t.urlModes[m]])}
                  onChange={setUrlMode}
                />
              </div>
              <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.urlModeNote[urlMode]}</p>
            </div>
          )}
          {mode === "url" && direction === "decode" && <Check checked={plus} onChange={setPlus} label={t.plus} />}
          {(mode === "unicode" || mode === "xescape") && direction === "encode" && <Check checked={escapeAll} onChange={setEscapeAll} label={t.escapeAll} />}
          {mode === "html" && direction === "encode" && <Check checked={deep} onChange={setDeep} label={t.deep} />}
          {mode === "htmljs" && (
            <div className="max-w-[340px]">
              <Segmented label={t.jsStyle} value={jsStyle} options={(["lines", "template"] as const).map((m) => [m, t.jsStyles[m]])} onChange={setJsStyle} />
            </div>
          )}
          {mode === "hash" && <Check checked={upper} onChange={setUpper} label={t.upper} />}
          {mode === "gzip" && direction === "encode" && (
            <div className="max-w-[260px]">
              <Segmented label={t.gzOut} value={gzOut} options={(["base64", "hex"] as const).map((m) => [m, t.gzOuts[m]])} onChange={setGzOut} />
            </div>
          )}
          {direction === "decode" && <Check checked={autoSwitch} onChange={setAutoSwitch} label={t.autoSwitch} />}
          <p className="text-[12px] text-[var(--muted)]">{t.local}</p>
        </section>

        <section className={`${card} flex min-w-0 flex-col gap-4 self-start p-5`} aria-label={t.output}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-[15px] font-semibold">{mainLabel}</h2>
            {busy && !instant ? <div className="text-[13px] text-[var(--muted)]">{t.working}</div> : outcome.note && <div className="text-[13px] text-[var(--muted)]">{outcome.note}</div>}
          </div>
          <div role="status" aria-live="polite" className="flex flex-col gap-4">
            {outcome.error ? (
              <p className={`text-[14px] leading-relaxed ${errorText}`}>{outcome.error}</p>
            ) : outcome.hashes ? (
              <>
                <dl className="flex flex-col divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)]">
                  {outcome.hashes.map(([name, hex]) => (
                    <div key={name} className="flex items-center gap-3 px-3 py-2.5">
                      <dt className="w-[62px] flex-none text-[13px] text-[var(--muted)]">{name}</dt>
                      <dd className="min-w-0 flex-1 break-all font-mono text-[13px] leading-relaxed">{hashValue(hex)}</dd>
                      <button type="button" onClick={() => copy(hashValue(hex), name)} className={pillBtn}>
                        {copied === name ? t.copied : t.copy}
                      </button>
                    </div>
                  ))}
                </dl>
                <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.hashNote}</p>
              </>
            ) : fileOut && !out ? (
              preview && (
                // eslint-disable-next-line @next/next/no-img-element -- a picture decoded in the browser
                <img src={preview} alt="" className="max-h-[320px] max-w-full self-start rounded-xl border border-[var(--line)] object-contain" />
              )
            ) : (
              <pre className={`${mono} ${well} max-h-[46dvh] min-h-[120px] overflow-auto whitespace-pre-wrap break-all p-4`}>
                {out ? out.slice(0, MAX_SHOWN) : <span className="font-sans text-[var(--muted)]">{t.empty}</span>}
              </pre>
            )}
            {out.length > MAX_SHOWN && <p className="text-[12px] text-[var(--muted)]">{t.cut}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {outcome.hashes ? (
              <button
                type="button"
                onClick={() => copy(outcome.hashes!.map(([n, v]) => `${n}  ${hashValue(v)}`).join("\n"), "copy")}
                className={mainBtn}
              >
                {copied === "copy" ? t.copied : t.copyAll}
              </button>
            ) : (
              <>
                {(out || !fileOut) && (
                  <>
                    <button type="button" onClick={() => copy(out, "copy")} disabled={!out} className={mainBtn}>
                      {copied === "copy" ? t.copied : t.copy}
                    </button>
                    <button type="button" onClick={() => download(out, outcome.name ?? "result.txt")} disabled={!out} className={pillBtn}>
                      {t.download}
                    </button>
                  </>
                )}
                {fileOut && (
                  <button
                    type="button"
                    onClick={() => download(new Blob([fileOut.bytes as BlobPart], { type: fileOut.mime }), fileOut.name)}
                    className={out ? pillBtn : mainBtn}
                  >
                    {out ? t.gzFile : t.downloadFile}
                  </button>
                )}
                {twoWay && (out || !fileOut) && (
                  <button type="button" onClick={swap} disabled={!out} className={pillBtn}>
                    ⇄ {t.swap}
                  </button>
                )}
              </>
            )}
          </div>
          {!outcome.error && outcome.extra}
        </section>
      </div>
    </div>
  );
}
