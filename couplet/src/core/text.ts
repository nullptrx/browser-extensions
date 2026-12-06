/**
 * Plain-text helpers with no browser dependencies: what's worth translating, what's already in the target
 * language, how to split work into requests, and the placeholders that keep private details and glossary
 * terms away from the translation service.
 */
import { sameLanguage } from "./languages";

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

const HAN = /[㐀-鿿豈-﫿]/g;
const KANA = /[぀-ヿㇰ-ㇿ]/g;
const HANGUL = /[가-힯ᄀ-ᇿ]/g;
const CYRILLIC = /[Ѐ-ӿ]/g;
const ARABIC = /[؀-ۿݐ-ݿ]/g;
const HEBREW = /[֐-׿]/g;
const THAI = /[฀-๿]/g;
const DEVANAGARI = /[ऀ-ॿ]/g;
const GREEK = /[Ͱ-Ͽ]/g;
const LATIN = /[A-Za-zÀ-ɏ]/g;
const LETTER = /\p{L}/gu;

/** Characters that are clearly traditional (with a simplified form that differs), and the reverse. */
const TRADITIONAL = /[們這來為個說時會對還開關學點發現後進與東過動見從經裡體區處應當實義國間樣門將長員幾問題讓認書號話種氣與總請譯網頁電較聽讀寫]/g;
const SIMPLIFIED = /[们这来为个说时会对还开关学点发现后进与东过动见从经里体区处应当实义国间样门将长员几问题让认书号话种气与总请译网页电较听读写]/g;

/**
 * Whether the text is already in `target`, judged from its script. `undefined` means the script can't
 * tell (a Latin-script text and a Latin-script target), and the caller should ask a language detector.
 */
export function inTarget(text: string, target: string): boolean | undefined {
  const letters = count(text, LETTER);
  if (letters === 0) return true;
  const share = (re: RegExp) => count(text, re) / letters;
  const t = target.toLowerCase();
  if (t.startsWith("zh")) {
    if (share(KANA) > 0.05 || share(HAN) < 0.5) return false;
    const trad = count(text, TRADITIONAL);
    const simp = count(text, SIMPLIFIED);
    if (trad === simp) return true;
    return /tw|hk|hant/.test(t) ? trad > simp : simp > trad;
  }
  if (t === "ja") {
    if (share(KANA) > 0.02) return true;
    // All kanji and no kana: a Japanese heading or a Chinese sentence. Let the detector decide.
    return share(HAN) > 0.5 ? undefined : false;
  }
  if (t === "ko") return share(HANGUL) > 0.4;
  const script: Record<string, RegExp> = { ru: CYRILLIC, uk: CYRILLIC, ar: ARABIC, fa: ARABIC, he: HEBREW, th: THAI, hi: DEVANAGARI, el: GREEK };
  if (script[t]) return share(script[t]) > 0.5 ? (t === "ru" || t === "uk" || t === "ar" || t === "fa" ? undefined : true) : false;
  // A Latin-script target: anything mostly in another script needs translating.
  if (share(LATIN) < 0.5) return false;
  return undefined;
}

/** The detector's answer, applied: undefined or unreliable detections count as "not the target". */
export const detectedIsTarget = (detected: string | undefined, target: string) => !!detected && detected !== "und" && sameLanguage(detected, target);

/** Whether a piece of text is worth sending: it has letters, and isn't just a number, a URL or an address. */
export function worthTranslating(text: string): boolean {
  const s = text.trim();
  if (!s) return false;
  const letters = count(s, LETTER);
  if (letters === 0) return false;
  // One CJK character is a word; one Latin letter isn't.
  if (letters === 1 && count(s, HAN) + count(s, HANGUL) + count(s, KANA) === 0) return false;
  if (/^(https?:\/\/|www\.)\S+$/i.test(s)) return false;
  if (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(s)) return false;
  if (/^[@#$][\w.-]+$/.test(s)) return false;
  // A dotfile or dot-folder (.github, .claude).
  if (/^\.[\p{L}\d][\p{L}\d._-]*$/u.test(s)) return false;
  // A single token that reads as a name rather than a word: a username with digits (sethakh293-spec), a
  // repository and issue (react/react#38626), a version (v19.3.1), a file (index.ts), a query (is:issue).
  if (!/\s/.test(s) && /\p{L}/u.test(s) && (/\d/.test(s) || /[\p{L}\d][/#@_:.][\p{L}\d]/u.test(s))) return false;
  return true;
}

/** Splits items into groups by count and total length, keeping their order. An item longer than `maxChars` gets a group of its own. */
export function batches<T>(items: T[], size: (t: T) => number, maxChars: number, maxItems: number): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let chars = 0;
  for (const it of items) {
    const n = size(it);
    if (cur.length && (cur.length >= maxItems || chars + n > maxChars)) {
      out.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(it);
    chars += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Splits a long text at sentence ends so each piece is under `max` characters (for services with a size limit). */
export function splitLong(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const parts = text.match(/[^.!?。！？\n]+[.!?。！？\n]*\s*/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const p of parts) {
    if (cur && cur.length + p.length > max) {
      out.push(cur);
      cur = "";
    }
    if (p.length > max) {
      for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
    } else cur += p;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Placeholders. Google, Microsoft, DeepL and AI models all keep ⟦n⟧ in place (checked against Google with
// several languages), so masked text comes back with the same markers wherever the grammar moved them.

export const placeholder = (n: number) => `⟦${n}⟧`;
const PLACEHOLDER = /⟦\s*(\d+)\s*⟧/g;

export interface Masked {
  text: string;
  /** What each placeholder stands for, by number. */
  values: string[];
}

const PRIVATE: RegExp[] = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, // e-mail addresses
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, // IPv4 addresses
  /(?<![\w-])\+?\d[\d -]{8,}\d(?![\w-])/g, // phone, card and ID numbers: ten digits or more, spaces and dashes allowed
  /\b[A-Z]{1,2}\d{6,9}\b/g, // passport-style numbers
];

/** Replaces e-mail addresses, IP addresses and long numbers (phones, cards, IDs) with placeholders, starting at `from`. */
export function maskPrivate(text: string, from = 0): Masked {
  const values: string[] = [];
  let out = text;
  for (const re of PRIVATE) {
    out = out.replace(re, (m) => {
      // Keep years, prices and short numbers: only mask a run with ten or more digits, or a non-digit pattern.
      if (/^[+\d -]+$/.test(m) && m.replace(/\D/g, "").length < 10) return m;
      values.push(m);
      return placeholder(from + values.length - 1);
    });
  }
  return { text: out, values };
}

/** Puts the values back. A placeholder the service dropped is lost; one it invented is left out. */
export function unmask(text: string, values: string[], from = 0): string {
  return text.replace(PLACEHOLDER, (m, n) => {
    const v = values[Number(n) - from];
    return v === undefined ? m : v;
  });
}

export interface Term {
  source: string;
  target: string;
  /** Optional note for AI models (part of speech, context). */
  note?: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWordy = (s: string) => /^[\p{L}\p{N}]/u.test(s) && /[\p{L}\p{N}]$/u.test(s) && /[A-Za-z]/.test(s);
const termRe = (t: Term) => {
  const src = t.source.trim();
  return new RegExp(isWordy(src) ? `(?<![\\p{L}\\p{N}])${escapeRe(src)}(?![\\p{L}\\p{N}])` : escapeRe(src), "giu");
};

/** The glossary terms that occur in the text (whole words for Latin-script terms, ignoring case). */
export const termsIn = (text: string, terms: Term[]): Term[] => terms.filter((t) => t.source.trim() && termRe(t).test(text));

/**
 * For machine translation: replaces each glossary term with a placeholder whose value is the term's
 * translation, so `unmask` puts the wanted wording in. Longer terms go first so "New York Times" wins over "New York".
 */
export function maskTerms(text: string, terms: Term[], from = 0): Masked {
  const values: string[] = [];
  let out = text;
  for (const t of [...terms].sort((a, b) => b.source.length - a.source.length)) {
    if (!t.source.trim()) continue;
    out = out.replace(termRe(t), () => {
      values.push(t.target);
      return placeholder(from + values.length - 1);
    });
  }
  return { text: out, values };
}

/** Fills {{name}} variables; unknown ones become empty. */
export const fill = (template: string, vars: Record<string, string>) => template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? "");

/** A short stable hash (FNV-1a, 53 bits) for cache keys. */
export function hash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)).padEnd(8, "0");
}
