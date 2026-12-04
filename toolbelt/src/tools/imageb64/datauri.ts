/**
 * Images as Base64 text and back: type detection from the file's first bytes, data URIs, and the
 * snippets people paste them into. No DOM; `btoa` and `atob` exist in browsers and in Node.
 */

export type ImageKind = "png" | "jpeg" | "gif" | "webp" | "avif" | "heic" | "bmp" | "ico" | "svg";
export type ImageType = { kind: ImageKind; mime: string; ext: string };

const TYPES: Record<ImageKind, ImageType> = {
  png: { kind: "png", mime: "image/png", ext: "png" },
  jpeg: { kind: "jpeg", mime: "image/jpeg", ext: "jpg" },
  gif: { kind: "gif", mime: "image/gif", ext: "gif" },
  webp: { kind: "webp", mime: "image/webp", ext: "webp" },
  avif: { kind: "avif", mime: "image/avif", ext: "avif" },
  heic: { kind: "heic", mime: "image/heic", ext: "heic" },
  bmp: { kind: "bmp", mime: "image/bmp", ext: "bmp" },
  ico: { kind: "ico", mime: "image/x-icon", ext: "ico" },
  svg: { kind: "svg", mime: "image/svg+xml", ext: "svg" },
};

const ascii = (b: Uint8Array, at: number, length: number) => {
  let s = "";
  for (let i = at; i < at + length && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};

/** The image type the bytes begin as, or null when they aren't an image this page knows. */
export function sniff(b: Uint8Array): ImageType | null {
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return TYPES.png;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return TYPES.jpeg;
  if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) return TYPES.gif;
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return TYPES.webp;
  if (b.length >= 12 && ascii(b, 4, 4) === "ftyp") {
    // The major brand, then the compatible brands up to the end of the box.
    const size = Math.min(b.length, Math.max(16, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0), 64);
    const brands = [ascii(b, 8, 4)];
    for (let at = 16; at + 4 <= size; at += 4) brands.push(ascii(b, at, 4));
    if (brands.some((x) => x === "avif" || x === "avis")) return TYPES.avif;
    if (brands.some((x) => ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(x))) return TYPES.heic;
  }
  if (b.length >= 14 && b[0] === 0x42 && b[1] === 0x4d && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) return TYPES.bmp;
  if (b.length >= 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b[4] !== 0 && b[5] === 0) return TYPES.ico;
  if (looksLikeSvg(b)) return TYPES.svg;
  return null;
}

/** SVG is text: an <svg element after, at most, a byte-order mark, an XML declaration, a doctype and comments. */
function looksLikeSvg(b: Uint8Array): boolean {
  let head: string;
  try {
    head = new TextDecoder("utf-8", { fatal: false }).decode(b.subarray(0, 4096));
  } catch {
    return false;
  }
  let s = head.replace(/^﻿/, "");
  for (;;) {
    const before = s;
    s = s.replace(/^\s+/, "").replace(/^<\?[\s\S]*?\?>/, "").replace(/^<!--[\s\S]*?-->/, "").replace(/^<!DOCTYPE[^>[]*(\[[\s\S]*?\])?[^>]*>/i, "");
    if (s === before) break;
  }
  return /^<svg[\s>/]/i.test(s);
}

export const typeOfMime = (mime: string): ImageType | null => {
  const m = mime.trim().toLowerCase();
  if (m === "image/jpg" || m === "image/pjpeg") return TYPES.jpeg;
  if (m === "image/vnd.microsoft.icon") return TYPES.ico;
  if (m === "image/heif") return TYPES.heic;
  return Object.values(TYPES).find((t) => t.mime === m) ?? null;
};

/* ---------- Base64 ---------- */

/** Base64 of the bytes. Works in pieces, so a file of many megabytes doesn't overflow the call stack. */
export function toBase64(b: Uint8Array): string {
  // A multiple of 3, so every piece but the last ends without padding.
  const STEP = 0x8000 * 3;
  const parts: string[] = [];
  for (let at = 0; at < b.length; at += STEP) {
    const piece = b.subarray(at, at + STEP);
    let s = "";
    for (let i = 0; i < piece.length; i += 0x8000) s += String.fromCharCode.apply(null, piece.subarray(i, i + 0x8000) as unknown as number[]);
    parts.push(btoa(s));
  }
  return parts.join("");
}

export type Decoded = { ok: true; bytes: Uint8Array } | { ok: false; reason: "empty" | "chars" | "length"; /** The first character that isn't Base64. */ char?: string };

/**
 * Bytes from Base64 text. Line breaks and spaces are ignored, the URL-safe alphabet (- and _) is accepted,
 * and padding may be missing.
 */
export function fromBase64(text: string): Decoded {
  let s = text.replace(/\s+/g, "");
  if (!s) return { ok: false, reason: "empty" };
  s = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bad = /[^A-Za-z0-9+/]/.exec(s);
  if (bad) return { ok: false, reason: "chars", char: [...s.slice(bad.index)][0] };
  if (s.length % 4 === 1) return { ok: false, reason: "length" };
  const size = Math.floor((s.length * 3) / 4);
  const out = new Uint8Array(size);
  // A multiple of 4, so each piece decodes on its own.
  const STEP = 0x10000;
  let p = 0;
  for (let at = 0; at < s.length; at += STEP) {
    let piece = s.slice(at, at + STEP);
    if (piece.length % 4) piece += "=".repeat(4 - (piece.length % 4));
    const bin = atob(piece);
    for (let i = 0; i < bin.length; i++) out[p++] = bin.charCodeAt(i);
  }
  return { ok: true, bytes: p === size ? out : out.subarray(0, p) };
}

/** Characters of Base64 (with padding) that `bytes` bytes become. */
export const base64Length = (bytes: number) => Math.ceil(bytes / 3) * 4;

/* ---------- Data URIs ---------- */

export const dataUri = (mime: string, base64: string) => `data:${mime};base64,${base64}`;

/**
 * An SVG as a URL-encoded data URI, which is shorter than Base64 for most SVG files because the text
 * stays text. Double quotes become single quotes where that is safe, so the result can sit inside
 * url("…") and src="…" without further escaping.
 */
export function svgDataUri(svg: string): string {
  let s = svg.replace(/^﻿/, "").trim().replace(/>\s+</g, "><").replace(/\s{2,}/g, " ");
  if (!s.includes("'")) s = s.replace(/"/g, "'");
  const encoded = encodeURIComponent(s)
    // These are fine inside a data URI and inside double quotes; leaving them makes it shorter and readable.
    .replace(/%20/g, " ")
    .replace(/%3D/g, "=")
    .replace(/%3A/g, ":")
    .replace(/%2F/g, "/")
    .replace(/%2C/g, ",")
    .replace(/%3B/g, ";")
    .replace(/%27/g, "'");
  return `data:image/svg+xml,${encoded}`;
}

export type ParsedInput =
  | {
      ok: true;
      bytes: Uint8Array;
      /** What the bytes are, by their content. Null when they aren't a known image. */
      type: ImageType | null;
      /** The media type a data URI declared, if the input was one. */
      declared?: string;
      /** True when the input was a data URI rather than bare Base64. */
      wasUri: boolean;
    }
  | { ok: false; reason: "empty" | "chars" | "length" | "uri"; char?: string };

/**
 * Reads what people paste: a data URI, bare Base64, or either one still wrapped in url("…"), src="…",
 * quotes or a Markdown image.
 */
export function parseInput(text: string): ParsedInput {
  let s = text.trim();
  if (!s) return { ok: false, reason: "empty" };
  const at = s.search(/data:/i);
  // Pull a data URI out of whatever surrounds it. Bare Base64 can't contain "data:", so this is safe.
  if (at >= 0 && at <= 200) {
    s = s.slice(at);
    const m = /^data:([^,]*),/i.exec(s);
    if (!m) return { ok: false, reason: "uri" };
    const meta = m[1].split(";").map((x) => x.trim());
    const isBase64 = meta.some((x) => x.toLowerCase() === "base64");
    const declared = meta[0] && meta[0].includes("/") ? meta[0].toLowerCase() : undefined;
    let payload = s.slice(m[0].length);
    if (isBase64) {
      // Base64 has no quotes or brackets: the payload ends at the first one.
      const stop = payload.search(/["'`)>\]]/);
      if (stop >= 0) payload = payload.slice(0, stop);
      const d = fromBase64(payload);
      if (!d.ok) return d;
      return { ok: true, bytes: d.bytes, type: sniff(d.bytes) ?? (declared ? typeOfMime(declared) : null), declared, wasUri: true };
    }
    // Percent-encoded text, which may itself contain single quotes, brackets and spaces, so finding where a
    // wrapper (url("…"), src="…") ends takes three steps: a double quote always ends it, because encoders
    // escape that one; an SVG ends at its closing tag; otherwise only closing characters at the very end go.
    const quote = payload.indexOf('"');
    if (quote >= 0) payload = payload.slice(0, quote);
    const close = /(?:%3C|<)\/svg\s*(?:%3E|>)/gi;
    let last = -1;
    for (let m2 = close.exec(payload); m2; m2 = close.exec(payload)) last = m2.index + m2[0].length;
    if (last >= 0) payload = payload.slice(0, last);
    else payload = payload.replace(/['`]?\s*\)?\s*;?\s*(?:\/?>)?\s*$/, "");
    let decoded: string;
    try {
      decoded = decodeURIComponent(payload);
    } catch {
      return { ok: false, reason: "uri" };
    }
    const bytes = new TextEncoder().encode(decoded);
    return { ok: true, bytes, type: sniff(bytes) ?? (declared ? typeOfMime(declared) : null), declared, wasUri: true };
  }
  // Bare Base64, possibly in quotes.
  s = s.replace(/^["'`]+|["'`;,]+$/g, "");
  const d = fromBase64(s);
  if (!d.ok) return d;
  return { ok: true, bytes: d.bytes, type: sniff(d.bytes), wasUri: false };
}

/* ---------- Snippets ---------- */

export const FORMATS = ["uri", "base64", "css", "html", "markdown"] as const;
export type Format = (typeof FORMATS)[number];

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function snippet(format: Format, uri: string, base64: string, o: { alt?: string; width?: number; height?: number } = {}): string {
  switch (format) {
    case "uri":
      return uri;
    case "base64":
      return base64;
    case "css":
      return `background-image: url("${uri.replace(/"/g, "%22")}");`;
    case "html": {
      const size = o.width && o.height ? ` width="${o.width}" height="${o.height}"` : "";
      return `<img src="${attr(uri)}" alt="${attr(o.alt ?? "")}"${size}>`;
    }
    case "markdown":
      // A space or a closing bracket would end a Markdown link target.
      return `![${(o.alt ?? "").replace(/[[\]]/g, "")}](${uri.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
  }
}

/** 1536 → "1.5 KB". */
export const bytesText = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);
