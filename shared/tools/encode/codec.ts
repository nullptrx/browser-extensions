/** Base64, URL encoding, JWT reading and Unicode escapes for /tools/encode-decode/. No DOM. */
import { parse, write } from "../json/json";

/* ---------- Base64 ---------- */

export const utf8 = (text: string) => new TextEncoder().encode(text);

/** The text, or null when the bytes aren't valid UTF-8 (a picture, a zip, some other encoding). */
export function bytesToText(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function toBase64(bytes: Uint8Array, urlSafe = false): string {
  let binary = "";
  // In pieces: String.fromCharCode with a few hundred thousand arguments overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(binary);
  return urlSafe ? b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : b64;
}

export type Decoded =
  | { ok: true; bytes: Uint8Array; variant: "standard" | "url"; mime?: string }
  /** `chars`: a character Base64 doesn't use, at index `at` of the input. `length`: one character too many or too few. */
  | { ok: false; reason: "chars" | "length" | "empty"; at?: number; found?: string };

/** Reads standard or URL-safe Base64, with or without padding, line breaks, or a `data:` prefix. */
export function fromBase64(input: string): Decoded {
  let text = input;
  let mime: string | undefined;
  let skipped = 0;
  const data = /^\s*data:([^;,]*)[^,]*;base64,/i.exec(text);
  if (data) {
    mime = data[1] || undefined;
    skipped = data[0].length;
    text = text.slice(skipped);
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/[A-Za-z0-9+/=_\s-]/.test(c)) continue;
    return { ok: false, reason: "chars", at: skipped + i, found: String.fromCodePoint(text.codePointAt(i)!) };
  }
  const variant = /[-_]/.test(text) ? "url" : "standard";
  const clean = text.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const body = clean.replace(/=+$/, "");
  if (!body) return { ok: false, reason: "empty" };
  const pad = body.indexOf("=");
  if (pad >= 0) return { ok: false, reason: "chars", at: skipped + input.slice(skipped).indexOf("="), found: "=" };
  if (body.length % 4 === 1) return { ok: false, reason: "length" };
  const binary = atob(body + "=".repeat((4 - (body.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { ok: true, bytes, variant, mime };
}

/** What kind of file the bytes are, from their first few bytes. Only kinds worth previewing or naming. */
export function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  const ascii = (from: number, s: string) => [...s].every((ch, i) => b[from + i] === ch.charCodeAt(0));
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { mime: "image/png", ext: "png" };
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (ascii(0, "GIF8")) return { mime: "image/gif", ext: "gif" };
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return { mime: "image/webp", ext: "webp" };
  if (ascii(4, "ftypavif")) return { mime: "image/avif", ext: "avif" };
  if (starts(0x00, 0x00, 0x01, 0x00)) return { mime: "image/x-icon", ext: "ico" };
  if (ascii(0, "%PDF")) return { mime: "application/pdf", ext: "pdf" };
  if (starts(0x50, 0x4b, 0x03, 0x04)) return { mime: "application/zip", ext: "zip" };
  if (starts(0x1f, 0x8b)) return { mime: "application/gzip", ext: "gz" };
  if (ascii(0, "wOF2")) return { mime: "font/woff2", ext: "woff2" };
  return null;
}

/** The first bytes as hex, for data that isn't text. */
export function hexPreview(bytes: Uint8Array, max = 256): string {
  const lines: string[] = [];
  for (let i = 0; i < Math.min(bytes.length, max); i += 16) {
    lines.push([...bytes.subarray(i, Math.min(i + 16, max))].map((v) => v.toString(16).padStart(2, "0")).join(" "));
  }
  return lines.join("\n") + (bytes.length > max ? "\n…" : "");
}

/* ---------- URL encoding ---------- */

/** `component` escapes everything that isn't a letter, digit or - _ . ! ~ * ' ( ); `uri` keeps the characters that give a URL its shape. */
export function urlEncode(text: string, mode: "component" | "uri"): string {
  // A lone surrogate (half an emoji) makes encodeURIComponent throw, so it becomes U+FFFD first.
  const safe = text.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (m) => (m.length === 2 ? m : "�"));
  return mode === "component" ? encodeURIComponent(safe) : encodeURI(safe);
}

/** Decodes every %XX run that is valid UTF-8 and leaves the rest as it is. `bad` counts the runs left alone. */
export function urlDecode(text: string, plusIsSpace = false): { text: string; bad: number } {
  let bad = 0;
  const source = plusIsSpace ? text.replace(/\+/g, " ") : text;
  const out = source.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      // Part of the run may still be fine: decode byte sequences one character at a time.
      const bytes = new Uint8Array(run.length / 3);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(run.substr(i * 3 + 1, 2), 16);
      let result = "";
      for (let i = 0; i < bytes.length; ) {
        const lead = bytes[i];
        const size = lead < 0x80 ? 1 : lead >= 0xc2 && lead < 0xe0 ? 2 : lead >= 0xe0 && lead < 0xf0 ? 3 : lead >= 0xf0 && lead < 0xf5 ? 4 : 0;
        const piece = size ? bytesToText(bytes.subarray(i, i + size)) : null;
        if (piece !== null && i + size <= bytes.length) {
          result += piece;
          i += size;
        } else {
          result += run.substr(i * 3, 3);
          bad++;
          i++;
        }
      }
      return result;
    }
  });
  bad += (source.match(/%(?![0-9a-fA-F]{2})/g) ?? []).length; // a % that isn't followed by two hex digits
  return { text: out, bad };
}

export type UrlParts = {
  /** Empty for a bare query string. */
  rows: [name: "scheme" | "host" | "port" | "path" | "fragment" | "user", value: string][];
  params: [string, string][];
};

/** A URL taken apart, with its query parameters decoded. Null when the text isn't a URL or a query string. */
export function splitUrl(input: string): UrlParts | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    let u: URL;
    try {
      u = new URL(text);
    } catch {
      return null;
    }
    const rows: UrlParts["rows"] = [
      ["scheme", u.protocol.replace(/:$/, "")],
      ["host", u.hostname],
    ];
    if (u.username) rows.push(["user", safeDecode(u.username)]);
    if (u.port) rows.push(["port", u.port]);
    if (u.pathname && u.pathname !== "/") rows.push(["path", safeDecode(u.pathname)]);
    if (u.hash) rows.push(["fragment", safeDecode(u.hash.slice(1))]);
    return { rows, params: [...u.searchParams] };
  }
  const query = text.replace(/^\?/, "");
  if (/^[^=&?#]+=[^#]*$/.test(query) && (query.includes("&") || text.startsWith("?"))) return { rows: [], params: [...new URLSearchParams(query)] };
  return null;
}

const safeDecode = (s: string) => urlDecode(s).text;

/* ---------- JWT ---------- */

export type TimeClaim = "exp" | "nbf" | "iat" | "auth_time";
export const TIME_CLAIMS: TimeClaim[] = ["iat", "nbf", "exp", "auth_time"];

export type Jwt =
  | {
      ok: true;
      header: string;
      payload: string;
      /** The payload when it isn't JSON (allowed by the standard, rare in practice). */
      opaque: boolean;
      alg?: string;
      signature: string;
      times: { claim: TimeClaim; ms: number }[];
      exp?: number;
      nbf?: number;
    }
  | { ok: false; reason: "empty" | "parts" | "encrypted" | "header" | "payload" };

function pretty(text: string): string | null {
  const r = parse(text);
  return r.ok && !r.fixes.length ? write(r.node, { indent: 2 }) : null;
}

/** Reads a JSON Web Token's header and payload. Does not check the signature (that needs the key). */
export function readJwt(input: string): Jwt {
  const token = input
    .trim()
    .replace(/^authorization:\s*/i, "")
    .replace(/^bearer\s+/i, "")
    .replace(/^["']|["']$/g, "")
    .replace(/\s+/g, "");
  if (!token) return { ok: false, reason: "empty" };
  const parts = token.split(".");
  if (parts.length === 5) return { ok: false, reason: "encrypted" };
  if (parts.length !== 3) return { ok: false, reason: "parts" };
  const text = (part: string) => {
    const d = fromBase64(part);
    return d.ok ? bytesToText(d.bytes) : null;
  };
  const headerText = text(parts[0]);
  const header = headerText === null ? null : pretty(headerText);
  if (header === null) return { ok: false, reason: "header" };
  const payloadText = text(parts[1]);
  if (payloadText === null) return { ok: false, reason: "payload" };
  const payload = pretty(payloadText);
  let alg: string | undefined;
  const times: { claim: TimeClaim; ms: number }[] = [];
  let claims: Record<string, unknown> = {};
  try {
    const h = JSON.parse(headerText!);
    if (h && typeof h.alg === "string") alg = h.alg;
    const p = payload === null ? null : JSON.parse(payloadText);
    if (p && typeof p === "object" && !Array.isArray(p)) claims = p;
  } catch {
    // `pretty` already accepted both, so this can't happen; an empty claims list is the safe fallback.
  }
  for (const claim of TIME_CLAIMS) {
    const v = claims[claim];
    if (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 8.64e12) times.push({ claim, ms: v * 1000 });
  }
  const at = (c: TimeClaim) => times.find((x) => x.claim === c)?.ms;
  return { ok: true, header, payload: payload ?? payloadText, opaque: payload === null, alg, signature: parts[2], times, exp: at("exp"), nbf: at("nbf") };
}

/* ---------- Unicode escapes ---------- */

/** Writes characters outside ASCII (or every character) as \uXXXX, the form JavaScript, JSON, Java and .properties files use. */
export function unicodeEscape(text: string, all = false): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out += all || code > 126 ? "\\u" + code.toString(16).padStart(4, "0") : text[i];
  }
  return out;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };

/** A run of \xNN as text: UTF-8 when the bytes are valid UTF-8 (\xE4\xBD\xA0 is one character), otherwise one character per byte. */
function hexRun(run: string): string {
  const bytes = new Uint8Array(run.length / 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(run.substr(i * 4 + 2, 2), 16);
  return bytesToText(bytes) ?? String.fromCharCode(...bytes);
}

/** Turns \uXXXX, \u{…}, \xXX, &#…; and &#x…; (and the few named HTML entities everyone uses) back into characters. */
export function unicodeUnescape(text: string): { text: string; count: number } {
  let count = 0;
  const point = (hex: string, radix: number, original: string) => {
    const code = parseInt(hex, radix);
    if (!(code >= 0 && code <= 0x10ffff)) return original;
    count++;
    return String.fromCodePoint(code);
  };
  const out = text.replace(
    /\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|((?:\\x[0-9a-fA-F]{2})+)|&#[xX]([0-9a-fA-F]{1,6});|&#(\d{1,7});|&(amp|lt|gt|quot|apos|nbsp);/g,
    (m, braced, four, run, entHex, entDec, named) => {
      if (four) {
        count++;
        return String.fromCharCode(parseInt(four, 16)); // surrogate halves join up on their own
      }
      if (run) {
        count += run.length / 4;
        return hexRun(run);
      }
      if (named) {
        count++;
        return NAMED[named];
      }
      return entDec ? point(entDec, 10, m) : point(braced ?? entHex, 16, m);
    },
  );
  return { text: out, count };
}

/* ---------- Hex and \x escapes ---------- */

export function toHex(bytes: Uint8Array, spaced = false, upper = false): string {
  const parts: string[] = [];
  for (const b of bytes) parts.push(b.toString(16).padStart(2, "0"));
  const out = parts.join(spaced ? " " : "");
  return upper ? out.toUpperCase() : out;
}

/** Reads hex written in any of the usual ways: 48656c6c6f, 48 65 6c, 0x48,0x65, 48:65:6c, \x48\x65. */
export function fromHex(input: string): { ok: true; bytes: Uint8Array } | { ok: false; reason: "chars" | "odd" | "empty"; found?: string } {
  const clean = input.replace(/\\x|0x/gi, "").replace(/[\s,:;-]+/g, "");
  if (!clean) return { ok: false, reason: "empty" };
  const bad = /[^0-9a-fA-F]/.exec(clean);
  if (bad) return { ok: false, reason: "chars", found: String.fromCodePoint(clean.codePointAt(bad.index)!) };
  if (clean.length % 2) return { ok: false, reason: "odd" };
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
  return { ok: true, bytes };
}

/** Writes the UTF-8 bytes of non-ASCII characters (or of every character) as \xNN, the form C, Python bytes and shell printf use. */
export function hexEscape(text: string, all = false): string {
  let out = "";
  for (const ch of text) {
    if (!all && ch.charCodeAt(0) < 127 && ch >= " ") out += ch;
    else for (const b of utf8(ch)) out += "\\x" + b.toString(16).padStart(2, "0");
  }
  return out;
}

export function hexUnescape(text: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(/(?:\\x[0-9a-fA-F]{2})+/g, (run) => {
    count += run.length / 4;
    return hexRun(run);
  });
  return { text: out, count };
}

/* ---------- HTML ---------- */

/** `deep` writes every character as a numeric entity; otherwise only the five that matter in HTML. */
export function htmlEncode(text: string, deep = false): string {
  if (deep) return [...text].map((ch) => `&#${ch.codePointAt(0)};`).join("");
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** HTML as a JavaScript string: a template literal, or an array of quoted lines joined with line breaks. */
export function htmlToJs(html: string, template = false): string {
  if (template) return "const html = `" + html.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${") + "`;";
  const lines = html.replace(/\r\n?/g, "\n").split("\n");
  return "const html = [\n" + lines.map((l) => "  '" + l.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "',").join("\n") + '\n].join("\\n");';
}

/* ---------- String literals ---------- */

/** The text as it must be written inside a double-quoted string in JavaScript, JSON, Java or C. */
export function stringEscape(text: string): string {
  return JSON.stringify(text).slice(1, -1);
}

const SIMPLE_ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0", "\\": "\\", '"': '"', "'": "'", "/": "/", "`": "`" };

/** The reverse: \n, \t, \", \\, \uXXXX and \xNN become the characters they stand for. Matching quotes around the whole text are removed. */
export function stringUnescape(input: string): { text: string; count: number } {
  let text = input;
  const t = text.trim();
  if (t.length >= 2 && /["'`]/.test(t[0]) && t[t.length - 1] === t[0]) text = t.slice(1, -1);
  let count = 0;
  const out = text.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|((?:\\x[0-9a-fA-F]{2})+)|\\([nrtbfv0\\"'/`])/g, (m, braced, four, run, simple) => {
    count++;
    if (simple) return SIMPLE_ESCAPES[simple];
    if (run) return hexRun(run);
    if (four) return String.fromCharCode(parseInt(four, 16));
    const code = parseInt(braced, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
  return { text: out, count };
}

/* ---------- Hashes ---------- */

/** MD5 as lowercase hex. Written out here because the browser's crypto API doesn't include it. */
export function md5(input: Uint8Array): string {
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const len = input.length;
  const padded = new Uint8Array((((len + 8) >> 6) + 1) << 6);
  padded.set(input);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, (len * 8) >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(len / 0x20000000), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = view.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) [F, g] = [(B & C) | (~B & D), i];
      else if (i < 32) [F, g] = [(D & B) | (~D & C), (5 * i + 1) % 16];
      else if (i < 48) [F, g] = [B ^ C ^ D, (3 * i + 5) % 16];
      else [F, g] = [C ^ (B | ~D), (7 * i) % 16];
      F = (F + A + K[i] + M[g]) >>> 0;
      const s = S[(i >> 4) * 4 + (i % 4)];
      A = D;
      D = C;
      C = B;
      B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const o = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => o.setUint32(i * 4, v, true));
  return toHex(out);
}

export const HASHES = ["MD5", "SHA-1", "SHA-256", "SHA-512"] as const;

/** All four digests of the bytes, as lowercase hex. */
export async function digests(bytes: Uint8Array): Promise<[name: (typeof HASHES)[number], hex: string][]> {
  const sha = async (name: string) => toHex(new Uint8Array(await crypto.subtle.digest(name, bytes as BufferSource)));
  return [
    ["MD5", md5(bytes)],
    ["SHA-1", await sha("SHA-1")],
    ["SHA-256", await sha("SHA-256")],
    ["SHA-512", await sha("SHA-512")],
  ];
}

/* ---------- Gzip ---------- */

async function pipe(bytes: Uint8Array, stream: TransformStream<Uint8Array, Uint8Array>): Promise<Uint8Array> {
  const result = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>));
  return new Uint8Array(await result.arrayBuffer());
}

export const gzipSupported = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

export const gzip = (bytes: Uint8Array) => pipe(bytes, new CompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);

/** Unpacks gzip, or a zlib stream (the 0x78 header PNG chunks and many APIs use). Null when the data is neither or is damaged. */
export async function gunzip(bytes: Uint8Array): Promise<Uint8Array | null> {
  const format = bytes[0] === 0x1f && bytes[1] === 0x8b ? "gzip" : bytes[0] === 0x78 ? "deflate" : null;
  if (!format) return null;
  try {
    return await pipe(bytes, new DecompressionStream(format) as unknown as TransformStream<Uint8Array, Uint8Array>);
  } catch {
    return null;
  }
}

/** Bytes from text that is either Base64 or hex, whichever it is. */
export function bytesFromText(text: string): Uint8Array | null {
  const hex = /^[\s0-9a-fA-F:,-]+$/.test(text) || /\\x|0x/i.test(text) ? fromHex(text) : null;
  if (hex?.ok) return hex.bytes;
  const b64 = fromBase64(text);
  return b64.ok ? b64.bytes : null;
}

/* ---------- Cookies and query strings ---------- */

/** A Cookie header (or document.cookie) as name and value pairs, values percent-decoded. */
export function parseCookie(input: string): [string, string][] {
  const text = input.trim().replace(/^(?:set-)?cookie:\s*/i, "");
  const out: [string, string][] = [];
  for (const part of text.split(/;\s*/)) {
    if (!part.trim()) continue;
    const eq = part.indexOf("=");
    const name = (eq < 0 ? part : part.slice(0, eq)).trim();
    const value = eq < 0 ? "" : part.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
    out.push([name, urlDecode(value).text]);
  }
  return out;
}

/** Pairs as a JSON object; a name that repeats becomes an array. */
export function pairsToJson(pairs: [string, string][]): string {
  const obj: Record<string, string | string[]> = Object.create(null);
  for (const [k, v] of pairs) {
    const had = obj[k];
    obj[k] = had === undefined ? v : Array.isArray(had) ? [...had, v] : [had, v];
  }
  return JSON.stringify(obj, null, 2);
}

/* ---------- Protocol Buffers without a schema ---------- */

type ProtoValue = string | number | ProtoMessage | ProtoValue[];
type ProtoMessage = { [field: string]: ProtoValue };

function protoMessage(b: Uint8Array, depth: number): ProtoMessage | null {
  const out: ProtoMessage = {};
  let i = 0;
  const varint = (): bigint | null => {
    let v = BigInt(0);
    for (let shift = 0; shift < 70; shift += 7) {
      if (i >= b.length) return null;
      const byte = b[i++];
      v |= BigInt(byte & 0x7f) << BigInt(shift);
      if (!(byte & 0x80)) return v;
    }
    return null;
  };
  const add = (field: number, value: ProtoValue) => {
    const key = String(field);
    const had = out[key];
    out[key] = had === undefined ? value : Array.isArray(had) ? [...had, value] : [had, value];
  };
  while (i < b.length) {
    const tag = varint();
    if (tag === null) return null;
    const field = Number(tag >> BigInt(3));
    const wire = Number(tag & BigInt(7));
    if (field < 1 || field > 536870911) return null;
    if (wire === 0) {
      const v = varint();
      if (v === null) return null;
      add(field, v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString());
    } else if (wire === 1 || wire === 5) {
      const size = wire === 1 ? 8 : 4;
      if (i + size > b.length) return null;
      const view = new DataView(b.buffer, b.byteOffset + i, size);
      // The schema would say whether this is an integer or a float; show both readings.
      add(field, wire === 1 ? `fixed64 ${view.getBigUint64(0, true)} / double ${view.getFloat64(0, true)}` : `fixed32 ${view.getUint32(0, true)} / float ${view.getFloat32(0, true)}`);
      i += size;
    } else if (wire === 2) {
      const len = varint();
      if (len === null || i + Number(len) > b.length) return null;
      const chunk = b.subarray(i, i + Number(len));
      i += Number(len);
      const text = bytesToText(chunk);
      // Readable text is most likely a string; otherwise try a nested message; otherwise raw bytes.
      const printable = text !== null && !/[\u0000-\u0008\u000e-\u001f]/.test(text);
      const nested = !printable && depth < 32 && chunk.length ? protoMessage(chunk, depth + 1) : null;
      add(field, printable ? text : nested ?? "0x" + toHex(chunk));
    } else return null; // groups (3, 4) are long obsolete; anything else isn't protobuf
  }
  return out;
}

/** Decodes Protocol Buffers bytes without their .proto file: field numbers instead of names, types guessed. Null when the bytes don't parse. */
export function protoDecode(bytes: Uint8Array): string | null {
  if (!bytes.length) return null;
  const m = protoMessage(bytes, 0);
  return m && Object.keys(m).length ? JSON.stringify(m, null, 2) : null;
}

/* ---------- Guessing what a piece of text is ---------- */

export type Guess = "jwt" | "url" | "unicode" | "hexEscape" | "html" | "string" | "gzip" | "base64" | "hex" | "proto" | "cookie" | "params";

/** Formats this text could be decoded as, most likely first. Used to suggest a decoder for whatever was pasted. */
export function detect(input: string): Guess[] {
  const text = input.trim();
  if (text.length < 4) return [];
  const out: Guess[] = [];
  if (/^(?:bearer\s+)?eyJ[\w-]+\.[\w-]+\.[\w-]*$/i.test(text)) return ["jwt"];
  if (/^(?:https?:\/\/\S+\?|\?)\S*=/.test(text) || (/^[^=&\s;]+=[^&\s]*(?:&[^=&\s;]+=[^&\s]*)+$/.test(text) && !text.includes("; "))) out.push("params");
  if (/%[0-9a-fA-F]{2}/.test(text)) out.push("url");
  if (/\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/.test(text)) out.push("unicode");
  if (/\\x[0-9a-fA-F]{2}/.test(text)) out.push("hexEscape");
  if (/&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z]{2,8});/.test(text)) out.push("html");
  if (/\\[nrt"\\]/.test(text)) out.push("string");
  if (/^(?:cookie:\s*)?[^=;\s]+=[^;]*(?:;\s*[^=;\s]+=[^;]*)+;?$/i.test(text)) out.push("cookie");
  if (/^(?:[0-9a-fA-F]{2}[\s:]?){4,}$/.test(text)) {
    const h = fromHex(text);
    if (h.ok) {
      if (h.bytes[0] === 0x1f && h.bytes[1] === 0x8b) out.push("gzip");
      out.push("hex");
      if (bytesToText(h.bytes) === null && protoDecode(h.bytes)) out.push("proto");
    }
  }
  if (/^[A-Za-z0-9+/_-]{8,}={0,2}$/.test(text.replace(/\s+/g, "")) && !out.includes("hex")) {
    const d = fromBase64(text);
    if (d.ok) {
      if (d.bytes[0] === 0x1f && d.bytes[1] === 0x8b) out.push("gzip");
      // Any word of letters is technically Base64; only suggest it when the result is text or a known file.
      else if ((bytesToText(d.bytes) !== null && !/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(bytesToText(d.bytes)!)) || sniff(d.bytes)) out.push("base64");
    }
  }
  return out;
}
