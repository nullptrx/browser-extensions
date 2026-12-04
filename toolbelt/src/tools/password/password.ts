/**
 * Random passwords, UUIDs and keys. No DOM.
 *
 * Every function takes the source of randomness as `random`, a function that fills a byte array, so the
 * checks can run it with a seeded generator. Left out, it is the browser's cryptographic generator.
 * Choices are made by rejection sampling: a byte that would make some characters likelier than others
 * is thrown away and another one is drawn.
 */

export type Random = (bytes: Uint8Array) => void;

const secure: Random = (bytes) => {
  crypto.getRandomValues(bytes);
};

/** A whole number from 0 to n - 1, each equally likely. n is at most 2^32. */
export function randomInt(n: number, random: Random = secure): number {
  if (!(n >= 1) || n > 0x100000000) throw new RangeError("n");
  if (n === 1) return 0;
  if (n <= 256) {
    const limit = 256 - (256 % n);
    const b = new Uint8Array(1);
    for (;;) {
      random(b);
      if (b[0] < limit) return b[0] % n;
    }
  }
  const limit = 0x100000000 - (0x100000000 % n);
  const b = new Uint8Array(4);
  for (;;) {
    random(b);
    const v = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
    if (v < limit) return v % n;
  }
}

/** Fisher–Yates: every order equally likely. */
export function shuffle<T>(items: T[], random: Random = secure): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, random);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/* ---------- Passwords ---------- */

export const KINDS = ["lower", "upper", "digits", "symbols"] as const;
export type Kind = (typeof KINDS)[number];

export const DEFAULT_SYMBOLS = "!@#$%^&*-_=+?";
/** Characters that are easy to mistake for one another when read or typed from a screen or paper. */
export const LOOKALIKES = "0Oo1lI|";
export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;
export const MAX_COUNT = 100;

const SETS: Record<Exclude<Kind, "symbols">, string> = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
};

export type PasswordOptions = {
  length: number;
  kinds: Kind[];
  /** The symbols to draw from when "symbols" is chosen. */
  symbols?: string;
  /** Leave out LOOKALIKES. */
  noLookalikes?: boolean;
  /** Every password has at least one character of each chosen kind. */
  requireEach?: boolean;
};

export type Alphabet = {
  /** The characters of each chosen kind that has any left, in the order of KINDS. No character is in two sets. */
  sets: { kind: Kind; chars: string[] }[];
  all: string[];
};

/** The characters a password is drawn from. Letters, digits and spaces typed into the symbol box don't count as symbols. */
export function alphabet(o: Pick<PasswordOptions, "kinds" | "symbols" | "noLookalikes">): Alphabet {
  const drop = new Set(o.noLookalikes ? [...LOOKALIKES] : []);
  const used = new Set<string>();
  const sets: Alphabet["sets"] = [];
  for (const kind of KINDS) {
    if (!o.kinds.includes(kind)) continue;
    const source = kind === "symbols" ? [...(o.symbols ?? DEFAULT_SYMBOLS)].filter((c) => !/[\sA-Za-z0-9]/.test(c) && c.length === 1 && c >= "!" && c <= "~") : [...SETS[kind]];
    const chars: string[] = [];
    for (const c of source) {
      if (drop.has(c) || used.has(c)) continue;
      used.add(c);
      chars.push(c);
    }
    if (chars.length) sets.push({ kind, chars });
  }
  return { sets, all: sets.flatMap((s) => s.chars) };
}

export const clampLength = (n: number) => Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.round(Number.isFinite(n) ? n : 16)));
export const clampCount = (n: number) => Math.min(MAX_COUNT, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));

/**
 * One password, or "" when no characters are left to draw from.
 *
 * With `requireEach`, whole passwords are drawn until one has every kind, so each allowed password is
 * equally likely and no position is special. If that keeps failing (it can't, in practice, at these
 * lengths), one character of each kind is placed and the result shuffled.
 */
export function password(o: PasswordOptions, random: Random = secure): string {
  const a = alphabet(o);
  const length = clampLength(o.length);
  if (!a.all.length) return "";
  const draw = () => {
    const out: string[] = [];
    for (let i = 0; i < length; i++) out.push(a.all[randomInt(a.all.length, random)]);
    return out;
  };
  if (!o.requireEach || a.sets.length < 2 || a.sets.length > length) return draw().join("");
  const has = a.sets.map((s) => new Set(s.chars));
  for (let attempt = 0; attempt < 5000; attempt++) {
    const out = draw();
    if (has.every((set) => out.some((c) => set.has(c)))) return out.join("");
  }
  const out = a.sets.map((s) => s.chars[randomInt(s.chars.length, random)]);
  while (out.length < length) out.push(a.all[randomInt(a.all.length, random)]);
  return shuffle(out, random).join("");
}

export function passwords(count: number, o: PasswordOptions, random: Random = secure): string[] {
  const out: string[] = [];
  for (let i = 0; i < clampCount(count); i++) out.push(password(o, random));
  return out.filter(Boolean);
}

/**
 * How many passwords the settings can produce, as bits (log2 of the count). With `requireEach` the
 * passwords missing a kind are subtracted (inclusion–exclusion), so the figure is exact, not an upper bound.
 */
export function entropyBits(o: PasswordOptions): number {
  const a = alphabet(o);
  const length = clampLength(o.length);
  const n = a.all.length;
  if (!n) return 0;
  const pow = (base: number) => BigInt(base) ** BigInt(length);
  let total = pow(n);
  if (o.requireEach && a.sets.length >= 2 && a.sets.length <= length) {
    total = BigInt(0);
    for (let mask = 0; mask < 1 << a.sets.length; mask++) {
      let left = n;
      let parity = 0;
      for (let i = 0; i < a.sets.length; i++) {
        if (mask & (1 << i)) {
          left -= a.sets[i].chars.length;
          parity ^= 1;
        }
      }
      const term = left > 0 ? pow(left) : BigInt(0);
      total += parity ? -term : term;
    }
  }
  return log2(total);
}

/** log2 of a positive BigInt of any size. */
function log2(n: bigint): number {
  if (n <= BigInt(0)) return 0;
  const s = n.toString(2);
  // The top 53 bits as a number, plus the bits below them.
  const top = Number(BigInt("0b" + s.slice(0, 53)));
  return Math.log2(top) + (s.length - Math.min(53, s.length));
}

export type Strength = "weak" | "fair" | "strong" | "veryStrong";
export const strength = (bits: number): Strength => (bits < 50 ? "weak" : bits < 75 ? "fair" : bits < 110 ? "strong" : "veryStrong");

/** Which kind a character of a generated password belongs to, for colouring. */
export const kindOf = (c: string): Kind => (/[a-z]/.test(c) ? "lower" : /[A-Z]/.test(c) ? "upper" : /[0-9]/.test(c) ? "digits" : "symbols");

/* ---------- UUIDs ---------- */

export type UuidVersion = "v4" | "v7";
export type UuidStyle = { upper?: boolean; hyphens?: boolean; braces?: boolean };

const hex = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
  return s;
};

function styled(b: Uint8Array, { upper = false, hyphens = true, braces = false }: UuidStyle): string {
  let s = hex(b);
  if (hyphens) s = `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
  if (upper) s = s.toUpperCase();
  return braces ? `{${s}}` : s;
}

/** RFC 9562 version 4: 122 random bits. */
export function uuid4(style: UuidStyle = {}, random: Random = secure): string {
  const b = new Uint8Array(16);
  random(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return styled(b, style);
}

/** RFC 9562 version 7: the time in milliseconds since 1970 in the first 48 bits, then 74 random bits. Sorts by time. */
export function uuid7(style: UuidStyle = {}, random: Random = secure, now: number = Date.now()): string {
  const b = new Uint8Array(16);
  random(b);
  const ms = Math.max(0, Math.floor(now));
  const high = Math.floor(ms / 0x100000000);
  const low = ms >>> 0;
  b[0] = (high >>> 8) & 0xff;
  b[1] = high & 0xff;
  b[2] = (low >>> 24) & 0xff;
  b[3] = (low >>> 16) & 0xff;
  b[4] = (low >>> 8) & 0xff;
  b[5] = low & 0xff;
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  return styled(b, style);
}

export function uuids(count: number, version: UuidVersion, style: UuidStyle = {}, random: Random = secure, now: number = Date.now()): string[] {
  const out: string[] = [];
  for (let i = 0; i < clampCount(count); i++) out.push(version === "v7" ? uuid7(style, random, now) : uuid4(style, random));
  // Version 7 values made in the same millisecond differ only in their random part; list them in order.
  return version === "v7" ? out.sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0)) : out;
}

/* ---------- Random keys ---------- */

export const KEY_ENCODINGS = ["hex", "base64", "base64url"] as const;
export type KeyEncoding = (typeof KEY_ENCODINGS)[number];
export const MIN_KEY_BYTES = 8;
export const MAX_KEY_BYTES = 128;
export const clampKeyBytes = (n: number) => Math.min(MAX_KEY_BYTES, Math.max(MIN_KEY_BYTES, Math.round(Number.isFinite(n) ? n : 32)));

export function encodeKey(b: Uint8Array, encoding: KeyEncoding): string {
  if (encoding === "hex") return hex(b);
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  const b64 = btoa(s);
  return encoding === "base64" ? b64 : b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** `bytes` random bytes as text, for an API secret or a token. */
export function randomKey(bytes: number, encoding: KeyEncoding, random: Random = secure): string {
  const b = new Uint8Array(clampKeyBytes(bytes));
  random(b);
  return encodeKey(b, encoding);
}

export function randomKeys(count: number, bytes: number, encoding: KeyEncoding, random: Random = secure): string[] {
  const out: string[] = [];
  for (let i = 0; i < clampCount(count); i++) out.push(randomKey(bytes, encoding, random));
  return out;
}
