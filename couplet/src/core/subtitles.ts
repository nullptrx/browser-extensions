/**
 * Subtitle files (SRT, WebVTT, ASS/SSA) and YouTube's caption data: reading them into cues, and writing
 * them back with translations.
 */

export interface Cue {
  /** Milliseconds. */
  start: number;
  end: number;
  text: string;
}

export type SubtitleFormat = "srt" | "vtt" | "ass";

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");

/** 00:01:02,345 (SRT) or 00:01:02.345 (VTT). */
export function formatTime(ms: number, sep: "," | "."): string {
  const t = Math.max(0, Math.round(ms));
  return `${pad(t / 3600000)}:${pad((t / 60000) % 60)}:${pad((t / 1000) % 60)}${sep}${pad(t % 1000, 3)}`;
}

/** 0:01:02.34 (ASS, centiseconds). */
export function formatAssTime(ms: number): string {
  const t = Math.max(0, Math.round(ms / 10));
  return `${Math.floor(t / 360000)}:${pad((t / 6000) % 60)}:${pad((t / 100) % 60)}.${pad(t % 100)}`;
}

/** Reads "01:02:03,456", "01:02.456", "1:02:03.45" (ASS) into milliseconds; NaN if it isn't a time. */
export function parseTime(s: string): number {
  const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?$/);
  if (!m) return NaN;
  const frac = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
  return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + frac;
}

export function detectFormat(text: string, name = ""): SubtitleFormat | null {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "srt" || ext === "vtt" || ext === "ass") return ext;
  if (ext === "ssa") return "ass";
  const head = text.replace(/^﻿/, "").trimStart();
  if (head.startsWith("WEBVTT")) return "vtt";
  if (/^\[Script Info\]/i.test(head)) return "ass";
  if (/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(head)) return "srt";
  return null;
}

/** SRT and WebVTT share their cue syntax: an optional id line, a time line, then text until a blank line. */
export function parseSrtVtt(text: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->");
    const start = parseTime(a);
    const end = parseTime(b.trim().split(/\s+/)[0]);
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    const body = lines
      .slice(i + 1)
      .join("\n")
      .replace(/<\/?(?:[biu]|font[^>]*|c(?:\.[\w.]+)?|v(?:\s[^>]*)?|lang[^>]*|ruby|rt)>/gi, "")
      .replace(/<\d{2}:\d{2}[:.\d]*>/g, "")
      .trim();
    if (body) cues.push({ start, end, text: body });
  }
  return cues;
}

/** One ASS dialogue line, with everything around its text kept so it can be written back unchanged. */
export interface AssLine {
  /** The text before the Text field ("Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,"). */
  prefix: string;
  cue: Cue;
  /** Override tags at the start of the text ({\an8} etc.), kept for the translation too. */
  tags: string;
}

export interface AssFile {
  /** Everything except the Dialogue lines, with "\u0000N" where the Nth dialogue line goes. */
  template: string[];
  lines: AssLine[];
}

export function parseAss(text: string): AssFile {
  const template: string[] = [];
  const lines: AssLine[] = [];
  let fields: string[] = ["Layer", "Start", "End", "Style", "Name", "MarginL", "MarginR", "MarginV", "Effect", "Text"];
  let inEvents = false;
  for (const raw of text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw;
    if (/^\[.*\]\s*$/.test(line)) inEvents = /^\[Events\]/i.test(line);
    if (inEvents && /^Format:/i.test(line)) fields = line.slice(7).split(",").map((f) => f.trim());
    if (inEvents && /^Dialogue:/i.test(line)) {
      const n = fields.length;
      const rest = line.slice(line.indexOf(":") + 1);
      const parts: string[] = [];
      let cur = rest;
      for (let i = 0; i < n - 1; i++) {
        const c = cur.indexOf(",");
        if (c < 0) break;
        parts.push(cur.slice(0, c));
        cur = cur.slice(c + 1);
      }
      const body = cur;
      const prefix = line.slice(0, line.length - body.length);
      const start = parseTime(parts[fields.indexOf("Start")] ?? "");
      const end = parseTime(parts[fields.indexOf("End")] ?? "");
      const tags = body.match(/^(\{[^}]*\})+/)?.[0] ?? "";
      const plain = body
        .slice(tags.length)
        .replace(/\{[^}]*\}/g, "")
        .replace(/\\[Nn]/g, "\n")
        .replace(/\\h/g, " ")
        .trim();
      template.push(`\u0000${lines.length}`);
      lines.push({ prefix, cue: { start: Number.isNaN(start) ? 0 : start, end: Number.isNaN(end) ? 0 : end, text: plain }, tags });
      continue;
    }
    template.push(line);
  }
  return { template, lines };
}

export interface Layout {
  /** "bilingual" keeps both, "translation" only the translation. */
  mode: "bilingual" | "translation";
  translationFirst: boolean;
}

const combine = (orig: string, trans: string, l: Layout, br = "\n") => {
  if (l.mode === "translation" || !orig.trim()) return trans || orig;
  if (!trans.trim()) return orig;
  return l.translationFirst ? `${trans}${br}${orig}` : `${orig}${br}${trans}`;
};

export function writeSrt(cues: Cue[], translations: string[], l: Layout): string {
  return cues.map((c, i) => `${i + 1}\n${formatTime(c.start, ",")} --> ${formatTime(c.end, ",")}\n${combine(c.text, translations[i] ?? "", l)}\n`).join("\n");
}

export function writeVtt(cues: Cue[], translations: string[], l: Layout): string {
  return `WEBVTT\n\n${cues.map((c, n) => `${formatTime(c.start, ".")} --> ${formatTime(c.end, ".")}\n${combine(c.text, translations[n] ?? "", l)}\n`).join("\n")}`;
}

export function writeAss(file: AssFile, translations: string[], l: Layout): string {
  const esc = (s: string) => s.replace(/\n/g, "\\N");
  return file.template
    .map((t) => {
      if (!t.startsWith("\u0000")) return t;
      const line = file.lines[Number(t.slice(1))];
      const n = Number(t.slice(1));
      const trans = translations[n] ?? "";
      // The translation is a little smaller under the original, so two lines still fit.
      const body =
        l.mode === "translation" || !line.cue.text
          ? esc(trans || line.cue.text)
          : !trans
            ? esc(line.cue.text)
            : l.translationFirst
              ? `${esc(trans)}\\N{\\fscx80\\fscy80}${esc(line.cue.text)}`
              : `${esc(line.cue.text)}\\N{\\fscx80\\fscy80}${esc(trans)}`;
      return `${line.prefix}${line.tags}${body}`;
    })
    .join("\n");
}

// ---------------------------------------------------------------------------------------------------------
// YouTube's "json3" caption format

interface Json3 {
  events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string; tOffsetMs?: number }[]; aAppend?: number }[];
}

/**
 * Cues from YouTube caption data. Automatic captions (speech recognition) arrive a few words at a time with
 * no punctuation; these are joined into lines of up to ~`maxWords` words, ending early at punctuation or a pause.
 */
export function fromYouTube(data: Json3, auto: boolean, maxWords = 18): Cue[] {
  const raw: Cue[] = [];
  for (const e of data.events ?? []) {
    if (!e.segs || e.aAppend) continue;
    const text = e.segs
      .map((s) => s.utf8 ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    raw.push({ start: e.tStartMs ?? 0, end: (e.tStartMs ?? 0) + (e.dDurationMs ?? 0), text });
  }
  if (!auto) return mergeOverlaps(raw);
  const out: Cue[] = [];
  let cur: Cue | null = null;
  for (const c of raw) {
    const words = (s: string) => (/[぀-ヿ㐀-鿿가-힯]/.test(s) ? s.length / 3 : s.split(" ").length);
    const pause = cur ? c.start - cur.end > 1200 : false;
    if (cur && !pause && words(cur.text) + words(c.text) <= maxWords && !/[.!?。！？]$/.test(cur.text)) {
      cur.text = `${cur.text} ${c.text}`;
      cur.end = Math.max(cur.end, c.end);
    } else {
      if (cur) out.push(cur);
      cur = { ...c };
    }
  }
  if (cur) out.push(cur);
  // Automatic captions overlap (each shows until the next line has scrolled in); end each where the next begins.
  for (let k = 0; k < out.length - 1; k++) if (out[k].end > out[k + 1].start) out[k].end = out[k + 1].start;
  return out;
}

/** YouTube sometimes splits one line into several events with the same times; join them. */
function mergeOverlaps(cues: Cue[]): Cue[] {
  const out: Cue[] = [];
  for (const c of cues) {
    const last = out[out.length - 1];
    if (last && last.start === c.start && last.end === c.end) last.text = `${last.text}\n${c.text}`;
    else out.push({ ...c });
  }
  return out;
}

/** The cue showing at a time (the latest one that has started and not ended). */
export function cueAt(cues: Cue[], ms: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= ms) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found >= 0 && cues[found].end > ms ? found : -1;
}
