/**
 * Read-aloud picks its own voice: the best one on this computer for the language, instead of whichever the browser
 * lists first (on a Mac that is often one of Apple's robotic Eloquence voices). Voices on the computer come
 * before the browser's online ones, which send the text to Google or Microsoft to be spoken; an online voice is
 * used only when the computer has no proper voice for the language (none, or only Eloquence and novelty ones).
 */
import { inTarget } from "./text";

/** The parts of a SpeechSynthesisVoice the choice looks at. */
export interface VoiceInfo {
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

/** macOS's sound-effect and old-style voices: fun, but not for reading anything out. */
const NOVELTY = new Set(
  "Albert,Bad News,Bahh,Bells,Boing,Bubbles,Cellos,Good News,Jester,Organ,Superstar,Trinoids,Whisper,Wobble,Zarvox,Fred,Junior,Ralph,Kathy".split(","),
);
/** macOS's Eloquence voices ("Eddy (Chinese (Taiwan))"): there in every language, and robotic in all of them. */
const ELOQUENCE = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)(\s*\(|$)/;

const tag = (lang: string) => lang.replace(/_/g, "-").toLowerCase();
const primary = (lang: string) => tag(lang).split("-")[0];
/** Cantonese voices come as zh-HK (or yue); they read Mandarin text in Cantonese. */
const cantonese = (lang: string) => /^(zh-hk|zh-mo|yue)/.test(tag(lang));

/**
 * How well a voice's language fits: 0 not at all, 1 another dialect (a Cantonese voice for Mandarin), 2 the
 * language in another region, 3 the very one asked for (or any region when none was asked for).
 */
function fit(voice: string, want: string): number {
  const v = tag(voice);
  const w = tag(want);
  if (primary(v) !== primary(w) && !(primary(w) === "zh" && primary(v) === "yue")) return 0;
  if (cantonese(v) !== cantonese(w)) return 1;
  if (v === w || !w.includes("-")) return 3;
  return 2;
}

/** How good a voice sounds, 0–9, judged from its name and where it runs. */
function quality(v: VoiceInfo): number {
  const name = v.name.trim();
  if (NOVELTY.has(name)) return 0;
  if (ELOQUENCE.test(name)) return 1;
  if (!v.localService) return /natural|neural/i.test(name) ? 4 : 3;
  if (/premium/i.test(name)) return 8;
  if (/enhanced|natural|neural|siri/i.test(name)) return 7;
  return v.default ? 6 : 5;
}

/**
 * The best voice for `lang`, or undefined when no voice speaks it (or no language is known), which leaves the
 * choice to the browser. `prefer` is the browser's own languages, to break ties between regions.
 */
export function bestVoice<V extends VoiceInfo>(voices: readonly V[], lang: string, prefer: readonly string[] = []): V | undefined {
  if (!lang) return undefined;
  const liked = new Set(prefer.map(tag));
  let best: V | undefined;
  let top = 0;
  for (const v of voices) {
    const f = fit(v.lang, lang);
    if (!f) continue;
    // Language fit first (a Taiwan voice for Traditional Chinese beats a better mainland one), then how it
    // sounds, then a region the user reads in.
    const score = f * 100 + quality(v) * 10 + (liked.has(tag(v.lang)) ? 1 : 0);
    if (score > top) [best, top] = [v, score];
  }
  return best;
}

/**
 * The language a bit of text is in, when its script says so on its own: Japanese, Korean, or Simplified or
 * Traditional Chinese. undefined for everything else (Latin, Cyrillic and so on need a detector).
 */
export function scriptLanguage(text: string): string | undefined {
  if (!/\p{L}/u.test(text)) return undefined;
  if (inTarget(text, "ja") === true) return "ja";
  if (inTarget(text, "ko") === true) return "ko";
  if (inTarget(text, "zh-CN") === true) return "zh-CN";
  if (inTarget(text, "zh-TW") === true) return "zh-TW";
  return undefined;
}
