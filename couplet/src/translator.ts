/**
 * Translating from a page (the content script, the popup, the documents page): sends the work to the service
 * worker, or for the browser's own on-device translator runs it right here, since that only exists in pages.
 */
import { EngineError, limits } from "./core/engines";
import { AUTO, findLanguage, sameLanguage } from "./core/languages";
import { prepare } from "./core/pipeline";
import { featureEngine, type EngineId, type Settings } from "./core/settings";
import { isFailure, type TranslateReply, type TranslateRequest } from "./messages";

export type Request = Omit<TranslateRequest, "type">;

/** The page translating: its address picks the site's own service and expert. */
const here = () => (typeof location !== "undefined" && /^(https?|file):/.test(location.href) ? location.href : undefined);

export const engineFor = (s: Settings, r: Pick<Request, "feature" | "engine" | "url">): EngineId => r.engine ?? featureEngine(s, r.feature, r.url ?? here());

/** Whether the service keeps inline tags, so the caller knows whether to send rich text or plain text. */
export const keepsTags = (s: Settings, r: Pick<Request, "feature" | "engine" | "url">) => limits(engineFor(s, r)).html;

/**
 * Sends a message to Couplet's service worker. A page opened before Couplet was updated keeps the old content
 * script, which can't reach the new one: that's said as "outdated", so the page can ask for a refresh.
 */
export async function ask<T>(message: unknown): Promise<T> {
  const gone = () => new EngineError("outdated", "Couplet was updated after this page opened");
  if (!globalThis.chrome?.runtime?.id) throw gone();
  try {
    return (await chrome.runtime.sendMessage(message)) as T;
  } catch (e) {
    if (!chrome.runtime?.id || /context invalidated/i.test(String((e as Error)?.message ?? e))) throw gone();
    throw e;
  }
}

export async function translateTexts(s: Settings, r: Request): Promise<string[]> {
  if (!r.texts.length) return [];
  r = { ...r, url: r.url ?? here() };
  const engine = engineFor(s, r);
  if (engine === "browser") {
    const p = prepare(s, engine, r.texts);
    return p.restore(await onDevice(p.texts, r.from, r.to));
  }
  const reply = await ask<TranslateReply | undefined>({ type: "translate", ...r } satisfies TranslateRequest);
  if (!reply) throw new EngineError("network", "no reply");
  if (isFailure(reply)) throw new EngineError(reply.error.code, reply.error.message);
  return reply.results;
}

// ---------------------------------------------------------------------------------------------------------
// The browser's Translator and LanguageDetector APIs (Chrome 138 and later, on desktop).

interface TranslatorLike {
  translate(text: string): Promise<string>;
}
interface Factory {
  availability(o: Record<string, string>): Promise<"unavailable" | "downloadable" | "downloading" | "available">;
  create(o: Record<string, unknown>): Promise<TranslatorLike>;
}
interface DetectorFactory {
  create(): Promise<{ detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]> }>;
}
const g = globalThis as unknown as { Translator?: Factory; LanguageDetector?: DetectorFactory };

export const hasOnDevice = () => !!g.Translator;

/** The API's language codes: plain ones, and zh / zh-Hant for Chinese. */
const apiCode = (code: string) => {
  const c = findLanguage(code)?.code ?? code;
  if (c === "zh-CN") return "zh";
  if (c === "zh-TW") return "zh-Hant";
  return c.split("-")[0];
};

const made = new Map<string, Promise<TranslatorLike>>();
let detector: Promise<Awaited<ReturnType<DetectorFactory["create"]>>> | null = null;

async function detect(text: string): Promise<string | undefined> {
  if (!g.LanguageDetector) return undefined;
  detector ??= g.LanguageDetector.create();
  const r = await (await detector).detect(text.slice(0, 2000));
  return r[0] && r[0].confidence > 0.5 ? r[0].detectedLanguage : undefined;
}

async function onDevice(texts: string[], from: string, to: string): Promise<string[]> {
  if (!g.Translator) throw new EngineError("setup", "browser-missing");
  let source = from;
  if (source === AUTO) {
    source = (await detect(texts.join("\n"))) ?? (await chromeDetect(texts.join("\n"))) ?? "";
    if (!source) throw new EngineError("language", "detect");
  }
  if (sameLanguage(source, to)) return texts;
  const key = `${apiCode(source)}>${apiCode(to)}`;
  if (!made.has(key)) {
    const o = { sourceLanguage: apiCode(source), targetLanguage: apiCode(to) };
    made.set(
      key,
      g.Translator.availability(o).then((a) => {
        if (a === "unavailable") throw new EngineError("language", key);
        return g.Translator!.create(o);
      }),
    );
    made.get(key)!.catch(() => made.delete(key));
  }
  const tr = await made.get(key)!;
  const out: string[] = [];
  for (const t of texts) out.push(t.trim() ? await tr.translate(t) : t);
  return out;
}

const chromeDetect = (text: string) =>
  new Promise<string | undefined>((resolve) => {
    if (typeof chrome === "undefined" || !chrome.i18n?.detectLanguage) return resolve(undefined);
    chrome.i18n.detectLanguage(text.slice(0, 2000), (r) => {
      const l = r?.languages?.[0];
      resolve(r?.isReliable && l ? l.language : undefined);
    });
  });

/** chrome.i18n.detectLanguage, as a promise; undefined when it isn't sure. */
export const detectLanguage = chromeDetect;
