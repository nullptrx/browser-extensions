/** Reading timestamps and dates, and writing them out, for /tools/timestamp/. No DOM. */

export type Unit = "s" | "ms" | "us" | "ns";
export const UNITS: Unit[] = ["s", "ms", "us", "ns"];

export type Reading =
  /** `ms` is the moment; `unit` is what a number was read as; `guessed` when the unit came from its length. */
  | { ok: true; ms: number; kind: "number"; unit: Unit; guessed: boolean }
  /** `zoned` is false when the text named no time zone, so the chosen one was used. */
  | { ok: true; ms: number; kind: "date"; zoned: boolean }
  | { ok: false; reason: "empty" | "unknown" | "range" };

/** The furthest a JavaScript date can go either side of 1970. */
const LIMIT = 8.64e15;

/**
 * Seconds have up to 11 digits (until the year 5138), milliseconds 12 to 14, microseconds 15 to 17,
 * nanoseconds more. The same rule the other way round is ambiguous only for dates in early 1970.
 */
export function guessUnit(digits: number): Unit {
  return digits <= 11 ? "s" : digits <= 14 ? "ms" : digits <= 17 ? "us" : "ns";
}

/** Minutes east of UTC in `zone` at the moment `ms`. */
export function offsetMinutes(ms: number, zone: string): number {
  const p = parts(ms, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The calendar date and clock time in `zone` at the moment `ms`. Weekday: 1 Monday … 7 Sunday. */
export function parts(ms: number, zone: string): Parts {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      era: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    formatters.set(zone, f);
  }
  const m: Record<string, string> = {};
  for (const part of f.formatToParts(ms)) m[part.type] = part.value;
  const year = m.era === "BC" ? 1 - Number(m.year) : Number(m.year);
  return {
    year,
    month: Number(m.month),
    day: Number(m.day),
    hour: Number(m.hour) % 24,
    minute: Number(m.minute),
    second: Number(m.second),
    weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(m.weekday) + 1,
  };
}

/**
 * The moment when clocks in `zone` show this date and time. A time in an hour that daylight saving skips
 * doesn't exist; the result is then off by the size of the jump. A time that happens twice gives one of the two.
 */
export function fromWallClock(y: number, mo: number, d: number, h: number, mi: number, s: number, milli: number, zone: string): number {
  const wall = new Date(0);
  wall.setUTCFullYear(y, mo - 1, d); // Date.UTC would read years 0 to 99 as 1900 to 1999
  wall.setUTCHours(h, mi, s, milli);
  const guess = wall.getTime();
  let t = guess - offsetMinutes(guess, zone) * 60000;
  const again = offsetMinutes(t, zone);
  if (guess - again * 60000 !== t) t = guess - again * 60000;
  return t;
}

export function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const WALL = /^([+-]?\d{1,6})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|UTC|GMT|[+-]\d{2}(?::?\d{2})?)?$/i;

/** Reads a Unix timestamp in any unit, or a date. Dates without a zone are taken as clock time in `zone`. */
export function read(input: string, zone: string, unit: Unit | "auto" = "auto"): Reading {
  const text = input.trim();
  if (!text) return { ok: false, reason: "empty" };

  const num = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text.replace(/[,_\s](?=\d)/g, ""));
  if (num) {
    const [, sign, int, frac = ""] = num;
    const u = unit === "auto" ? guessUnit(int.replace(/^0+/, "").length) : unit;
    // Split the digits rather than divide, so 19-digit nanoseconds don't lose their low digits first.
    const shift = { s: -3, ms: 0, us: 3, ns: 6 }[u];
    const digits = int + frac;
    const point = int.length - shift;
    const whole = point <= 0 ? "0" : digits.slice(0, point).padEnd(point, "0");
    const rest = point <= 0 ? digits.padStart(digits.length - point, "0") : digits.slice(point);
    const ms = (sign === "-" ? -1 : 1) * Number(whole + "." + (rest || "0"));
    if (!Number.isFinite(ms) || Math.abs(ms) > LIMIT) return { ok: false, reason: "range" };
    return { ok: true, ms, kind: "number", unit: u, guessed: unit === "auto" };
  }

  // 2026年12月3日 14时30分05秒, and full-width colons
  const tidy = text
    .replace(/\s*年\s*|\s*月\s*/g, "-")
    .replace(/\s*日\s*/g, " ")
    .replace(/\s*[时時点]\s*|\s*分\s*(?=\d)/g, ":")
    .replace(/\s*[分秒]\s*/g, "")
    .replace(/：/g, ":")
    .trim()
    .replace(/(\d):$/, "$1:00"); // "18点" with no minutes
  const w = WALL.exec(tidy);
  if (w) {
    const [, y, mo, d, h = "0", mi = "0", s = "0", f = "", z] = w;
    const n = [y, mo, d, h, mi, s].map(Number);
    const milli = Number((f + "000").slice(0, 3));
    if (n[1] < 1 || n[1] > 12 || n[2] < 1 || n[2] > 31 || n[3] > 24 || n[4] > 59 || n[5] > 60) return { ok: false, reason: "unknown" };
    let ms: number;
    if (z) {
      const off = /^[+-]/.test(z) ? (z[0] === "-" ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.replace(":", "").slice(3, 5) || 0)) : 0;
      const utc = new Date(0);
      utc.setUTCFullYear(n[0], n[1] - 1, n[2]);
      utc.setUTCHours(n[3], n[4], n[5], milli);
      ms = utc.getTime() - off * 60000;
    } else {
      ms = fromWallClock(n[0], n[1], n[2], n[3], n[4], n[5], milli, zone);
    }
    if (!Number.isFinite(ms) || Math.abs(ms) > LIMIT) return { ok: false, reason: "range" };
    return { ok: true, ms, kind: "date", zoned: Boolean(z) };
  }

  // Anything else the browser understands that names its own zone, such as "Thu, 03 Dec 2026 10:00:00 GMT".
  if (/(?:GMT|UTC|Z|[+-]\d{2}:?\d{2})\s*$/i.test(text)) {
    const ms = Date.parse(text);
    if (Number.isFinite(ms)) return { ok: true, ms, kind: "date", zoned: true };
  }
  return { ok: false, reason: "unknown" };
}

const p2 = (n: number) => String(n).padStart(2, "0");
const year = (y: number) => (y >= 0 && y <= 9999 ? String(y).padStart(4, "0") : (y < 0 ? "-" : "+") + String(Math.abs(y)).padStart(6, "0"));

/** +08:00, -03:30, or Z-less +00:00. */
export function offsetText(minutes: number): string {
  const a = Math.abs(minutes);
  return (minutes < 0 ? "-" : "+") + p2(Math.floor(a / 60)) + ":" + p2(a % 60);
}

/** ISO 8601 week: weeks start on Monday, and week 1 is the one with the year's first Thursday. */
export function isoWeek(y: number, mo: number, d: number): { year: number; week: number } {
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day); // the Thursday of this week
  const start = new Date(0);
  start.setUTCFullYear(date.getUTCFullYear(), 0, 1);
  return { year: date.getUTCFullYear(), week: Math.ceil(((date.getTime() - start.getTime()) / 86400000 + 1) / 7) };
}

export function dayOfYear(y: number, mo: number, d: number): number {
  const a = new Date(0);
  a.setUTCFullYear(y, mo - 1, d);
  const b = new Date(0);
  b.setUTCFullYear(y, 0, 1);
  return Math.round((a.getTime() - b.getTime()) / 86400000) + 1;
}

export type Written = {
  seconds: string;
  millis: string;
  /** 2026-12-03T10:00:00.000Z */
  isoUtc: string;
  /** 2026-12-03T18:00:00+08:00, with milliseconds only when there are some. */
  isoZone: string;
  /** 2026-12-03 18:00:00 */
  zoneTime: string;
  utcTime: string;
  /** Thu, 03 Dec 2026 10:00:00 GMT */
  http: string;
  offset: number;
  weekday: number;
  week: string;
  dayOfYear: number;
};

export function writeAll(ms: number, zone: string): Written {
  const whole = Math.floor(ms);
  const milli = ((whole % 1000) + 1000) % 1000;
  const z = parts(whole, zone);
  const u = parts(whole, "UTC");
  const off = offsetMinutes(whole, zone);
  const clock = (p: Parts) => `${p2(p.hour)}:${p2(p.minute)}:${p2(p.second)}`;
  const date = (p: Parts) => `${year(p.year)}-${p2(p.month)}-${p2(p.day)}`;
  const frac = milli ? "." + String(milli).padStart(3, "0") : "";
  const wk = isoWeek(z.year, z.month, z.day);
  const inRange = u.year >= 0 && u.year <= 9999;
  return {
    seconds: String(Math.floor(whole / 1000)),
    millis: String(whole),
    isoUtc: `${date(u)}T${clock(u)}.${String(milli).padStart(3, "0")}Z`,
    isoZone: `${date(z)}T${clock(z)}${frac}${offsetText(off)}`,
    zoneTime: `${date(z)} ${clock(z)}${frac}`,
    utcTime: `${date(u)} ${clock(u)}${frac}`,
    http: inRange ? new Date(whole).toUTCString() : "",
    offset: off,
    weekday: z.weekday,
    week: `${year(wk.year)}-W${p2(wk.week)}`,
    dayOfYear: dayOfYear(z.year, z.month, z.day),
  };
}

/** The largest unit that fits, for "3 days ago". */
export function relative(ms: number, now: number): { value: number; unit: Intl.RelativeTimeFormatUnit } {
  const diff = ms - now;
  const abs = Math.abs(diff);
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [31556952000, "year"],
    [2629746000, "month"],
    [86400000, "day"],
    [3600000, "hour"],
    [60000, "minute"],
    [1000, "second"],
  ];
  for (const [size, unit] of steps) if (abs >= size) return { value: Math.trunc(diff / size), unit };
  return { value: 0, unit: "second" };
}

/* ---------- Calendar arithmetic ---------- */

export type Step = "year" | "month" | "week" | "day" | "hour" | "minute" | "second";
export const STEPS: Step[] = ["year", "month", "week", "day", "hour", "minute", "second"];

export function daysInMonth(y: number, mo: number): number {
  const d = new Date(0);
  d.setUTCFullYear(y, mo, 0); // day 0 of the next month
  return d.getUTCDate();
}

/**
 * The moment `amount` steps after `ms` (before, when negative). Years, months, weeks and days move the date on
 * the calendar of `zone` and keep the clock time, so a day across a daylight-saving change is 23 or 25 hours.
 * A day that the target month doesn't have becomes its last day: 31 January plus one month is 28 or 29 February.
 * Hours, minutes and seconds are exact lengths of time.
 */
export function addSteps(ms: number, amount: number, step: Step, zone: string): number {
  if (step === "hour") return ms + amount * 3600000;
  if (step === "minute") return ms + amount * 60000;
  if (step === "second") return ms + amount * 1000;
  const whole = Math.floor(ms);
  const milli = ((whole % 1000) + 1000) % 1000;
  const p = parts(whole, zone);
  let { year, month, day } = p;
  if (step === "year" || step === "month") {
    const index = year * 12 + (month - 1) + (step === "year" ? amount * 12 : amount);
    year = Math.floor(index / 12);
    month = (((index % 12) + 12) % 12) + 1;
    day = Math.min(day, daysInMonth(year, month));
  } else {
    const d = new Date(0);
    d.setUTCFullYear(year, month - 1, day + amount * (step === "week" ? 7 : 1));
    year = d.getUTCFullYear();
    month = d.getUTCMonth() + 1;
    day = d.getUTCDate();
  }
  return fromWallClock(year, month, day, p.hour, p.minute, p.second, milli, zone) + (ms - whole);
}

export type Span = { negative: boolean; years: number; months: number; days: number; hours: number; minutes: number; seconds: number };

/**
 * The time from `from` to `to` as a calendar would count it in `zone`: whole years and months first, then whole
 * days, then what is left of the clock. Adding the parts back to the earlier moment, largest first, gives the later one.
 */
export function span(from: number, to: number, zone: string): Span {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const a = parts(lo, zone);
  const b = parts(hi, zone);
  let months = (b.year - a.year) * 12 + (b.month - a.month);
  if (addSteps(lo, months, "month", zone) > hi) months--;
  const anchor = addSteps(lo, months, "month", zone);
  const c = parts(anchor, zone);
  const dayNumber = (p: { year: number; month: number; day: number }) => {
    const d = new Date(0);
    d.setUTCFullYear(p.year, p.month - 1, p.day);
    return Math.round(d.getTime() / 86400000);
  };
  let days = dayNumber(b) - dayNumber(c);
  if (days > 0 && addSteps(anchor, days, "day", zone) > hi) days--;
  if (days < 0) days = 0;
  const rest = Math.floor((hi - addSteps(anchor, days, "day", zone)) / 1000);
  return {
    negative: to < from,
    years: Math.floor(months / 12),
    months: months % 12,
    days,
    hours: Math.floor(rest / 3600),
    minutes: Math.floor((rest % 3600) / 60),
    seconds: rest % 60,
  };
}

/** How many calendar days the date in `zone` is ahead of (positive) or behind the date in `base` at the same moment. */
export function dayShift(ms: number, zone: string, base: string): number {
  const n = (z: string) => {
    const p = parts(ms, z);
    const d = new Date(0);
    d.setUTCFullYear(p.year, p.month - 1, p.day);
    return Math.round(d.getTime() / 86400000);
  };
  return n(zone) - n(base);
}

/** Shown when the browser can't list its own time zones. */
export const COMMON_ZONES = [
  "UTC", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York", "America/Sao_Paulo", "Europe/London", "Europe/Paris",
  "Europe/Berlin", "Europe/Moscow", "Africa/Cairo", "Africa/Johannesburg", "Asia/Dubai", "Asia/Kolkata", "Asia/Bangkok", "Asia/Singapore",
  "Asia/Shanghai", "Asia/Hong_Kong", "Asia/Taipei", "Asia/Seoul", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland",
];

/* ---------- Many values at once ---------- */

export type BatchFormat = "iso" | "local" | "s" | "ms";
export const BATCH_FORMATS: BatchFormat[] = ["local", "iso", "s", "ms"];
export type BatchRow = { line: number; input: string; ok: boolean; output: string };

/** One value per line, each read like the single box reads it. Blank lines are skipped; `line` counts from 1. */
export function batch(text: string, zone: string, unit: Unit | "auto", format: BatchFormat): BatchRow[] {
  const out: BatchRow[] = [];
  text.split(/\r\n?|\n/).forEach((raw, i) => {
    const input = raw.trim();
    if (!input) return;
    const r = read(input, zone, unit);
    if (!r.ok) {
      out.push({ line: i + 1, input, ok: false, output: "" });
      return;
    }
    const w = writeAll(r.ms, zone);
    out.push({ line: i + 1, input, ok: true, output: format === "iso" ? w.isoZone : format === "local" ? w.zoneTime : format === "s" ? w.seconds : w.millis });
  });
  return out;
}

/** Two columns, input and result, quoted where CSV needs it. */
export function batchCsv(rows: BatchRow[], head: [string, string]): string {
  const cell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [head, ...rows.map((r) => [r.input, r.output] as [string, string])].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
