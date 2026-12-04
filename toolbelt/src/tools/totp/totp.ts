/**
 * Time-based one-time passwords (RFC 6238, built on HOTP from RFC 4226), the secret's Base32 text
 * (RFC 4648) and the otpauth:// address that authenticator apps read from a QR code.
 * Uses Web Crypto only, so it runs the same in the page and in Node.
 */

export type Algorithm = "SHA1" | "SHA256" | "SHA512";
export const ALGORITHMS: Algorithm[] = ["SHA1", "SHA256", "SHA512"];
export const DIGITS = [6, 7, 8] as const;
export type Digits = (typeof DIGITS)[number];
export const PERIODS = [30, 60] as const;

export type Params = { algorithm: Algorithm; digits: Digits; period: number };
/** What every authenticator app supports. Anything else, some apps ignore or refuse. */
export const STANDARD: Params = { algorithm: "SHA1", digits: 6, period: 30 };

/* ---------- Base32 ---------- */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array, pad = false): string {
  let out = "";
  let bits = 0;
  let value = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  if (pad) while (out.length % 8) out += "=";
  return out;
}

/**
 * The bytes of a Base32 secret, or null when it isn't one. Spaces, dashes, lower case and missing
 * padding are accepted, since that is how sites print secrets for typing in by hand.
 */
export function base32Decode(text: string): Uint8Array | null {
  const clean = text.replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
  if (!clean || !/^[A-Z2-7]+$/.test(clean)) return null;
  // Lengths of 1, 3 and 6 characters (mod 8) can't come from whole bytes.
  if ([1, 3, 6].includes(clean.length % 8)) return null;
  const out = new Uint8Array(Math.floor((clean.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let i = 0;
  for (const c of clean) {
    value = ((value << 5) | ALPHABET.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out[i++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
    }
  }
  return out;
}

/** The secret in groups of four, the way it is easiest to type into an app. */
export const grouped = (secret: string) => secret.replace(/(.{4})(?=.)/g, "$1 ");

/** A new random secret. 20 bytes (160 bits) is the length RFC 4226 recommends for SHA-1. */
export function newSecret(bytes = 20): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(bytes)));
}

/* ---------- Codes ---------- */

const HASH: Record<Algorithm, string> = { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" };

/** HOTP (RFC 4226): the code for one counter value. */
export async function hotp(key: Uint8Array, counter: number, algorithm: Algorithm = "SHA1", digits: number = 6): Promise<string> {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: HASH[algorithm] }, false, ["sign"]);
  const msg = new Uint8Array(8);
  // The counter is a 64-bit big-endian number; split it so values past 2^32 stay exact.
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  new DataView(msg.buffer).setUint32(4, counter >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg));
  const at = mac[mac.length - 1] & 15;
  const bin = ((mac[at] & 127) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

/** Which time step a moment (in milliseconds) falls in. */
export const stepAt = (ms: number, period: number) => Math.floor(ms / 1000 / period);

/** Seconds left before the code changes. */
export const secondsLeft = (ms: number, period: number) => period - (Math.floor(ms / 1000) % period);

/** TOTP (RFC 6238): the code for a moment, in milliseconds since 1970. */
export const totp = (key: Uint8Array, ms: number, p: Params) => hotp(key, stepAt(ms, p.period), p.algorithm, p.digits);

/**
 * Where `code` matches near `ms`: 0 for the current code, -1 for the one before, +1 for the next one,
 * or null when it matches none within `reach` steps either way.
 */
export async function verify(key: Uint8Array, code: string, ms: number, p: Params, reach = 2): Promise<number | null> {
  const clean = code.replace(/\s/g, "");
  if (!new RegExp(`^\\d{${p.digits}}$`).test(clean)) return null;
  const now = stepAt(ms, p.period);
  // Nearest first, so a code that is both (it happens, one time in a million) reports the nearer step.
  for (const d of [0, -1, 1, -2, 2].filter((x) => Math.abs(x) <= reach)) {
    if (now + d >= 0 && (await hotp(key, now + d, p.algorithm, p.digits)) === clean) return d;
  }
  return null;
}

/* ---------- otpauth:// ---------- */

export type Account = Params & { secret: string; issuer: string; account: string };

/**
 * The address apps read from the QR code (the "Key Uri Format" Google Authenticator documented):
 * otpauth://totp/Issuer:account?secret=…&issuer=… . Settings at their usual values are left out, which
 * is what the most apps understand.
 */
export function toUri(a: Account): string {
  const issuer = a.issuer.trim();
  const account = a.account.trim();
  // Some apps refuse an address with an empty label, so one that has neither name gets a neutral one.
  const label = issuer ? `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}` : encodeURIComponent(account || "TOTP");
  const q = [`secret=${a.secret.replace(/[\s=-]/g, "").toUpperCase()}`];
  if (issuer) q.push(`issuer=${encodeURIComponent(issuer)}`);
  if (a.algorithm !== STANDARD.algorithm) q.push(`algorithm=${a.algorithm}`);
  if (a.digits !== STANDARD.digits) q.push(`digits=${a.digits}`);
  if (a.period !== STANDARD.period) q.push(`period=${a.period}`);
  return `otpauth://totp/${label}?${q.join("&")}`;
}

export type UriProblem = "notOtpauth" | "hotp" | "noSecret" | "badSecret";

/** Reads an otpauth://totp/ address, from a QR code or pasted. */
export function fromUri(text: string): { ok: true; account: Account; unusual: string[] } | { ok: false; problem: UriProblem } {
  const m = /^otpauth:\/\/([a-z]+)\/([^?#]*)(?:\?([^#]*))?/i.exec(text.trim());
  if (!m) return { ok: false, problem: "notOtpauth" };
  if (m[1].toLowerCase() === "hotp") return { ok: false, problem: "hotp" };
  if (m[1].toLowerCase() !== "totp") return { ok: false, problem: "notOtpauth" };
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s.replace(/\+/g, "%20"));
    } catch {
      return s;
    }
  };
  const q = new Map<string, string>();
  for (const part of (m[3] ?? "").split("&")) {
    if (!part) continue;
    const at = part.indexOf("=");
    q.set(decode(at < 0 ? part : part.slice(0, at)).toLowerCase(), decode(at < 0 ? "" : part.slice(at + 1)));
  }
  const secret = (q.get("secret") ?? "").replace(/[\s=-]/g, "").toUpperCase();
  if (!secret) return { ok: false, problem: "noSecret" };
  if (!base32Decode(secret)) return { ok: false, problem: "badSecret" };
  const label = decode(m[2]);
  const colon = label.indexOf(":");
  const labelIssuer = colon >= 0 ? label.slice(0, colon).trim() : "";
  const account = (colon >= 0 ? label.slice(colon + 1) : label).trim();
  const unusual: string[] = [];
  const alg = (q.get("algorithm") ?? "SHA1").toUpperCase();
  const algorithm = (ALGORITHMS as string[]).includes(alg) ? (alg as Algorithm) : (unusual.push(`algorithm=${alg}`), "SHA1");
  const d = Number(q.get("digits") ?? 6);
  const digits = (DIGITS as readonly number[]).includes(d) ? (d as Digits) : (unusual.push(`digits=${q.get("digits")}`), 6);
  const per = Number(q.get("period") ?? 30);
  const period = Number.isInteger(per) && per >= 1 && per <= 600 ? per : (unusual.push(`period=${q.get("period")}`), 30);
  return { ok: true, account: { secret, issuer: q.get("issuer")?.trim() || labelIssuer, account, algorithm, digits, period }, unusual };
}
