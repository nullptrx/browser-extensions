/**
 * What happens to texts on the way to a service and back, wherever the service runs: private details and
 * (for machine translation) glossary terms become placeholders, and come back as the original details and
 * the wanted wording. Also the cache key, which changes whenever anything that affects the result does.
 */
import { isAi, openAiService, tuningOf, type EngineId, type Settings } from "./settings";
import { hash, maskPrivate, maskTerms, termsIn, unmask, type Term } from "./text";

export interface Prepared {
  texts: string[];
  /** Glossary terms found in the texts, for the AI prompt. */
  terms: Term[];
  restore: (translations: string[]) => string[];
}

export function prepare(s: Settings, engine: EngineId, texts: string[]): Prepared {
  const all = texts.join("\n");
  const terms = s.glossary.length ? termsIn(all, s.glossary) : [];
  const machineTerms = !isAi(engine) && s.glossaryForMachine ? terms : [];
  const values: string[][] = [];
  const out = texts.map((t, i) => {
    let text = t;
    const v: string[] = [];
    if (s.privacy) {
      const m = maskPrivate(text, v.length);
      text = m.text;
      v.push(...m.values);
    }
    if (machineTerms.length) {
      const m = maskTerms(text, machineTerms, v.length);
      text = m.text;
      v.push(...m.values);
    }
    values[i] = v;
    return text;
  });
  return {
    texts: out,
    terms: isAi(engine) ? terms : [],
    restore: (tr) => tr.map((t, i) => (values[i]?.length ? unmask(t, values[i]) : t)),
  };
}

/** Everything about the settings that changes a translation, as a short string. `expert` is the expert's prompt. */
export function settingsKey(s: Settings, engine: EngineId, expert = ""): string {
  const c = s.config;
  const oa = openAiService(c, engine);
  const model = oa ? `${oa.baseUrl}|${oa.model}` : engine === "claude" ? c.claude.model : engine === "gemini" ? c.gemini.model : engine === "deepl" ? c.deepl.formality : "";
  const ai = isAi(engine) ? `${s.ai.systemPrompt}|${expert}|${s.ai.pageContext}|${tuningOf(c, engine).body}|${tuningOf(c, engine).temperature}` : "";
  const gl = isAi(engine) || s.glossaryForMachine ? JSON.stringify(s.glossary) : "";
  return hash(`${engine}|${model}|${ai}|${gl}|${s.privacy}`);
}

export const cacheKey = (settings: string, from: string, to: string, html: boolean, text: string) => `${settings}|${from}|${to}|${html ? 1 : 0}|${hash(text)}${text.length}`;
