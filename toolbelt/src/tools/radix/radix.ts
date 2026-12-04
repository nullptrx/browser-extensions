/**
 * Number base conversion on BigInt, so values of any length convert exactly. No DOM.
 *
 * A number is kept as a sign, a whole part and a fraction written as numerator / denominator, which is
 * exact for anything typed in any base. Converting the fraction to another base may never end (0.1 in
 * decimal has no finite binary form), so `fractionDigits` says whether the digits it returns are exact,
 * repeat from some position, or were simply cut off.
 */

// No BigInt literals: the project compiles for ES2017.
const B0 = BigInt(0);
const B1 = BigInt(1);

export const MIN_BASE = 2;
export const MAX_BASE = 36;
export const WIDTHS = [8, 16, 32, 64] as const;
export type Width = (typeof WIDTHS)[number];

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";

export type Value = {
  negative: boolean;
  /** The whole part, never negative; the sign is in `negative`. */
  int: bigint;
  /** The fraction is num / den with 0 <= num < den. den is 1 when there is no fraction. */
  num: bigint;
  den: bigint;
};

export type Parsed =
  | { ok: true; value: Value; /** The base the digits were read in: the chosen one, or the prefix's. */ base: number; /** "0x", "0b" or "0o" when one was used. */ prefix?: string }
  | { ok: false; reason: "empty" }
  /** `char` is not a digit of `base`. */
  | { ok: false; reason: "digit"; char: string; base: number }
  /** Two points, a sign in the middle, a prefix with nothing after it. */
  | { ok: false; reason: "format" };

const PREFIXES: [letter: string, base: number][] = [
  ["x", 16],
  ["b", 2],
  ["o", 8],
];

export const validBase = (b: number) => Number.isInteger(b) && b >= MIN_BASE && b <= MAX_BASE;

const digitValue = (c: string) => {
  const v = DIGITS.indexOf(c.toLowerCase());
  return v;
};

function readDigits(text: string, base: number): bigint | { char: string } {
  const big = BigInt(base);
  let out = B0;
  // Characters, not UTF-16 units, so a stray emoji is reported whole.
  for (const c of text) {
    const v = c.length === 1 ? digitValue(c) : -1;
    if (v < 0 || v >= base) return { char: c };
    out = out * big + BigInt(v);
  }
  return out;
}

/**
 * Reads a number written in `base`. Spaces, `_` and `,` between digits are ignored, as is a leading `+`.
 *
 * With `autoPrefix`, `0x`, `0b` and `0o` switch the base to 16, 2 and 8, but only where the prefix can't
 * be mistaken for digits: in base 16 `0b11` is the hex number B11, so it is read as that.
 * A prefix that agrees with the chosen base (`0x` in base 16) is always accepted.
 */
export function parseNumber(text: string, base: number, autoPrefix = true): Parsed {
  let s = text.replace(/[\s_, 　，]/g, "");
  if (!s) return { ok: false, reason: "empty" };
  let negative = false;
  if (s[0] === "-" || s[0] === "+" || s[0] === "−") {
    negative = s[0] !== "+";
    s = s.slice(1);
  }
  let prefix: string | undefined;
  if (s.length >= 2 && s[0] === "0") {
    const letter = s[1].toLowerCase();
    const hit = PREFIXES.find((p) => p[0] === letter);
    // The letter is a digit of the chosen base when its value is below the base.
    if (hit && (hit[1] === base || (autoPrefix && digitValue(letter) >= base))) {
      prefix = "0" + letter;
      base = hit[1];
      s = s.slice(2);
      if (!s) return { ok: false, reason: "format" };
    }
  }
  const parts = s.split(/[.．。]/);
  if (parts.length > 2) return { ok: false, reason: "format" };
  const [whole, frac = ""] = parts;
  if (!whole && !frac) return { ok: false, reason: s ? "format" : "empty" };
  const int = readDigits(whole, base);
  if (typeof int !== "bigint") return /^[-+−]$/.test(int.char) ? { ok: false, reason: "format" } : { ok: false, reason: "digit", char: int.char, base };
  const num = readDigits(frac, base);
  if (typeof num !== "bigint") return /^[-+−]$/.test(num.char) ? { ok: false, reason: "format" } : { ok: false, reason: "digit", char: num.char, base };
  let den = B1;
  const big = BigInt(base);
  for (let i = 0; i < [...frac].length; i++) den *= big;
  const zero = int === B0 && num === B0;
  return { ok: true, value: { negative: negative && !zero, int, num, den }, base, prefix };
}

/** The whole number as a signed BigInt, ignoring any fraction. */
export const toBigInt = (v: Value) => (v.negative ? -v.int : v.int);
export const hasFraction = (v: Value) => v.num !== B0;

/** A non-negative whole number written in `base`, lower case. */
export function intDigits(n: bigint, base: number): string {
  if (n < B0) n = -n;
  return n.toString(base);
}

export type Fraction = {
  /** Digits after the point, without the point: all of them, or up to the end of the first repeat. Empty when there is no fraction. */
  digits: string;
  /** exact: these are all the digits. repeats: the digits from `repeatFrom` on repeat for ever. cut: there are more. */
  state: "exact" | "repeats" | "cut";
  repeatFrom?: number;
};

/** Up to `max` digits of num / den in `base`. */
export function fractionDigits(num: bigint, den: bigint, base: number, max: number): Fraction {
  if (num === B0) return { digits: "", state: "exact" };
  const big = BigInt(base);
  const seen = new Map<string, number>();
  let r = num;
  let digits = "";
  for (let i = 0; i < max; i++) {
    // Remainders of a huge denominator are long strings; stop tracking them once the map gets big.
    if (seen.size < 5000) {
      const key = r.toString(36);
      const at = seen.get(key);
      if (at !== undefined) return { digits, state: "repeats", repeatFrom: at };
      seen.set(key, i);
    }
    r *= big;
    digits += DIGITS[Number(r / den)];
    r %= den;
    if (r === B0) return { digits, state: "exact" };
  }
  // The period may end exactly where the digits do.
  const at = seen.get(r.toString(36));
  if (at !== undefined) return { digits, state: "repeats", repeatFrom: at };
  return { digits, state: "cut" };
}

/** Digits in groups of `size`: counted from the right for a whole number, from the left for a fraction. */
export function group(digits: string, size: number, fromRight = true, sep = " "): string {
  if (size <= 0 || digits.length <= size) return digits;
  const out: string[] = [];
  if (fromRight) {
    for (let end = digits.length; end > 0; end -= size) out.unshift(digits.slice(Math.max(0, end - size), end));
  } else {
    for (let at = 0; at < digits.length; at += size) out.push(digits.slice(at, at + size));
  }
  return out.join(sep);
}

/** How digits of a base are usually grouped: fours for binary and hex, threes otherwise. */
export const groupSize = (base: number) => (base === 2 || base === 16 ? 4 : 3);

export type FormatOptions = { upper?: boolean; grouped?: boolean; fractionMax?: number };
export type Formatted = {
  /** The number as text, ready to show. */
  text: string;
  /** The same without grouping, for copying. */
  plain: string;
  fraction: Fraction;
};

export function format(v: Value, base: number, { upper = false, grouped = false, fractionMax = 32 }: FormatOptions = {}): Formatted {
  const fraction = fractionDigits(v.num, v.den, base, fractionMax);
  const cased = (s: string) => (upper ? s.toUpperCase() : s);
  const whole = cased(intDigits(v.int, base));
  // A repeating fraction is written out to the length asked for, so 1/3 shows as 0.3333… and not as 0.3.
  let shownDigits = fraction.digits;
  if (fraction.state === "repeats" && fraction.repeatFrom !== undefined) {
    const period = fraction.digits.slice(fraction.repeatFrom);
    while (period && shownDigits.length < fractionMax) shownDigits += period;
    shownDigits = shownDigits.slice(0, Math.max(fractionMax, fraction.digits.length));
  }
  const frac = cased(shownDigits);
  const sign = v.negative ? "-" : "";
  const size = groupSize(base);
  const plain = sign + whole + (frac ? "." + frac : "");
  const text = grouped ? sign + group(whole, size) + (frac ? "." + group(frac, size, false) : "") : plain;
  return { text, plain, fraction };
}

/* ---------- Fixed-width bits ---------- */

export type Bits = {
  width: Width;
  /** False when the number needs more bits than `width`, as signed and as unsigned. */
  fits: boolean;
  /** The number can be stored as an unsigned / a signed value of this width. */
  fitsUnsigned: boolean;
  fitsSigned: boolean;
  /** The stored pattern (the number modulo 2^width). */
  pattern: bigint;
  /** The pattern read back as an unsigned and as a signed (two's complement) number. */
  unsigned: bigint;
  signed: bigint;
  /** `width` binary digits and `width / 4` hex digits. */
  bin: string;
  hex: string;
};

/** A bit pattern of `width` bits read as a two's complement number. */
export function asSigned(pattern: bigint, width: number): bigint {
  const size = B1 << BigInt(width);
  const p = ((pattern % size) + size) % size;
  return p >= size >> B1 ? p - size : p;
}

/** How a whole number is stored in `width` bits. A number that doesn't fit is wrapped, as a cast would do. */
export function bits(n: bigint, width: Width): Bits {
  const size = B1 << BigInt(width);
  const half = size >> B1;
  const fitsUnsigned = n >= B0 && n < size;
  const fitsSigned = n >= -half && n < half;
  const pattern = ((n % size) + size) % size;
  return {
    width,
    fits: fitsUnsigned || fitsSigned,
    fitsUnsigned,
    fitsSigned,
    pattern,
    unsigned: pattern,
    signed: asSigned(pattern, width),
    bin: pattern.toString(2).padStart(width, "0"),
    hex: pattern.toString(16).padStart(width / 4, "0"),
  };
}

/** The narrowest of 8, 16, 32 and 64 bits that holds the number, or undefined when none does. */
export function narrowest(n: bigint): Width | undefined {
  return WIDTHS.find((w) => bits(n, w).fits);
}
