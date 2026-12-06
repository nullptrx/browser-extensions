/**
 * The translation services. Each turns a list of texts into a list of translations with one or a few
 * requests. `fetch` is passed in so the checks can run them in Node against a fake server.
 *
 * The browser's own translator (the Translator API) isn't here: it only exists in pages, not in the
 * service worker, so `translator.ts` calls it directly.
 */
import { findLanguage, promptName, AUTO } from "./languages";
import { DEFAULT_SYSTEM_PROMPT, isAi, isLocalUrl, openAiService, tuningOf, type AiTuning, type EngineConfig, type EngineId, type Settings } from "./settings";
import { batches, fill, splitLong, type Term } from "./text";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** What the text is, for the AI prompt. */
export type Kind = "page" | "selection" | "input" | "subtitles" | "documents";

export interface Job {
  texts: string[];
  from: string;
  to: string;
  /** The texts may contain inline tags (<a i=0>…</a>) to keep. */
  html: boolean;
  kind: Kind;
  title?: string;
  terms?: Term[];
  /** The expert's lines for the prompt (AI services only), before {{to}} and {{from}} are filled in. */
  expert?: string;
}

/** "outdated": Couplet was updated (or reloaded) after this page opened, and the page's copy can't reach it any more. */
export type ErrorCode = "key" | "quota" | "network" | "server" | "language" | "format" | "setup" | "outdated";

export class EngineError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Which services can keep inline tags, and how much one request can carry (AI services: see the AI settings). */
const LIMITS = {
  google: { html: true, chars: 4500, items: 100 },
  browser: { html: false, chars: 100000, items: 1 },
  microsoft: { html: true, chars: 40000, items: 500 },
  deepl: { html: true, chars: 60000, items: 50 },
  ai: { html: true, chars: 2400, items: 20 },
};
export const limits = (engine: EngineId) => (isAi(engine) ? LIMITS.ai : LIMITS[engine as keyof typeof LIMITS]);

/** Whether the service has what it needs (a key, a model) before Couplet tries it. */
export function ready(engine: EngineId, c: EngineConfig): EngineError | null {
  const need = (ok: boolean, what: string) => (ok ? null : new EngineError("setup", what));
  switch (engine) {
    case "microsoft":
      return need(!!c.microsoft.key, "microsoft.key");
    case "deepl":
      return need(!!c.deepl.key, "deepl.key");
    case "claude":
      return need(!!c.claude.key, "claude.key");
    case "gemini":
      return need(!!c.gemini.key, "gemini.key");
    default: {
      if (!engine.startsWith("openai:")) return null;
      const o = openAiService(c, engine);
      if (!o) return new EngineError("setup", "openai.missing");
      if (!o.baseUrl) return new EngineError("setup", "openai.baseUrl");
      if (!o.model) return new EngineError("setup", "openai.model");
      // Local servers (Ollama, LM Studio) need no key.
      return need(!!o.key || (o.api === "openai" && isLocalUrl(o.baseUrl)), "openai.key");
    }
  }
}

/** Waits before trying a failed request again: a dropped connection or a busy server often works a moment later. */
const RETRY_WAITS = [800, 2000];
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function call(fetcher: Fetch, url: string, init: RequestInit): Promise<unknown> {
  let res: Response | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetcher(url, init);
    } catch (e) {
      if (attempt < RETRY_WAITS.length && !(init.signal?.aborted ?? false)) {
        await sleep(RETRY_WAITS[attempt]);
        continue;
      }
      throw new EngineError("network", String((e as Error)?.message ?? e));
    }
    if ((res.status === 429 || res.status >= 500) && attempt < RETRY_WAITS.length) {
      await sleep(RETRY_WAITS[attempt]);
      continue;
    }
    break;
  }
  const body = await res.text();
  if (!res.ok) {
    let detail = body.slice(0, 300);
    try {
      const j = JSON.parse(body);
      detail = j?.error?.message ?? j?.message ?? j?.error ?? detail;
      if (typeof detail !== "string") detail = JSON.stringify(detail);
    } catch {
      /* keep the raw text */
    }
    const code: ErrorCode = res.status === 401 || res.status === 403 ? "key" : res.status === 429 || res.status === 456 ? "quota" : res.status >= 500 ? "server" : "server";
    throw new EngineError(code, `${res.status}: ${detail}`);
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new EngineError("format", body.slice(0, 200));
  }
}

// ---------------------------------------------------------------------------------------------------------
// Machine translation

async function google(texts: string[], from: string, to: string, html: boolean, fetcher: Fetch): Promise<string[]> {
  const sl = from === AUTO ? "auto" : findLanguage(from)?.google ?? from;
  const tl = findLanguage(to)?.google ?? to;
  const params = new URLSearchParams({ client: "gtx", sl, tl });
  if (html) params.set("format", "html");
  const body = new URLSearchParams();
  for (const t of texts) body.append("q", t);
  const data = await call(fetcher, `https://translate.googleapis.com/translate_a/t?${params}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: body.toString(),
  });
  // One text with a fixed source comes back as a bare string or ["…"]; with auto, as [["…","en"]] or ["…","en"].
  if (typeof data === "string") return [data];
  if (!Array.isArray(data)) throw new EngineError("format", JSON.stringify(data).slice(0, 200));
  if (texts.length === 1 && data.length === 2 && typeof data[0] === "string" && typeof data[1] === "string" && sl === "auto") return [data[0]];
  const out = data.map((d) => (typeof d === "string" ? d : Array.isArray(d) && typeof d[0] === "string" ? d[0] : ""));
  if (out.length !== texts.length) throw new EngineError("format", `expected ${texts.length}, got ${out.length}`);
  return out;
}

async function microsoft(texts: string[], from: string, to: string, html: boolean, c: EngineConfig["microsoft"], fetcher: Fetch): Promise<string[]> {
  const tl = findLanguage(to)?.microsoft;
  if (!tl) throw new EngineError("language", to);
  const params = new URLSearchParams({ "api-version": "3.0", to: tl, textType: html ? "html" : "plain" });
  if (from !== AUTO) params.set("from", findLanguage(from)?.microsoft ?? from);
  const headers: Record<string, string> = { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": c.key };
  if (c.region) headers["Ocp-Apim-Subscription-Region"] = c.region;
  const data = (await call(fetcher, `https://api.cognitive.microsofttranslator.com/translate?${params}`, {
    method: "POST",
    headers,
    body: JSON.stringify(texts.map((Text) => ({ Text }))),
  })) as { translations?: { text: string }[] }[];
  return data.map((d) => d.translations?.[0]?.text ?? "");
}

async function deepl(texts: string[], from: string, to: string, html: boolean, c: EngineConfig["deepl"], fetcher: Fetch): Promise<string[]> {
  const tl = findLanguage(to)?.deepl;
  if (!tl) throw new EngineError("language", to);
  const host = c.key.trim().endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com";
  const body: Record<string, unknown> = { text: texts, target_lang: tl };
  if (from !== AUTO && findLanguage(from)?.deeplSource) body.source_lang = findLanguage(from)!.deeplSource;
  if (html) body.tag_handling = "html";
  if (c.formality !== "default") body.formality = c.formality === "more" ? "prefer_more" : "prefer_less";
  const data = (await call(fetcher, `${host}/v2/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `DeepL-Auth-Key ${c.key.trim()}` },
    body: JSON.stringify(body),
  })) as { translations?: { text: string }[] };
  return (data.translations ?? []).map((t) => t.text);
}

// ---------------------------------------------------------------------------------------------------------
// AI models

export interface Chat {
  system: string;
  user: string;
  /** A picture to send with the message, as base64 without the data: prefix. */
  image?: { data: string; mime: string };
  /** The service's own temperature unless given. */
  temperature?: number;
  /** Ask for JSON (where the service has a switch for it). */
  json?: boolean;
}

/** The lowest reasoning levels, in order: "none" (gpt-5.1 and later), "minimal" (gpt-5), "low" (o-series). */
const EFFORTS = ["none", "minimal", "low"];
/** Gemini 3's lowest thinking levels, in order ("minimal" is Flash only). */
const LEVELS = ["minimal", "low"];
/** What each model has turned down (a parameter, or one value of it), for as long as the service worker runs. */
const refused = new Map<string, Set<string>>();
const refusedBy = (model: string) => {
  let s = refused.get(model);
  if (!s) refused.set(model, (s = new Set()));
  return s;
};

/** A parameter a model may turn down: whether the request has it, the words of the refusal, and how to drop it. */
interface Fallback {
  has: () => boolean;
  words: RegExp;
  drop: () => void;
}
/** Sends a request; when the service turns it down (400) over a parameter it carries, drops that and sends again. */
async function withFallbacks(fallbacks: Fallback[], send: () => Promise<unknown>): Promise<unknown> {
  for (let tries = 0; ; tries++) {
    try {
      return await send();
    } catch (e) {
      const msg = e instanceof EngineError ? e.message : "";
      const f = tries < 6 && /^400\b/.test(msg) ? fallbacks.find((x) => x.has() && x.words.test(msg)) : undefined;
      if (!f) throw e;
      f.drop();
    }
  }
}

/** The user's request-body JSON for a service, or null when it's empty or not valid JSON. */
export function bodyOf(t: AiTuning): Record<string, unknown> | null {
  if (!t.body.trim()) return null;
  try {
    const v = JSON.parse(t.body);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
/** Puts the user's keys over a request body; a key set to null is taken out. */
function merge(body: Record<string, unknown>, extra: Record<string, unknown> | null) {
  for (const [k, v] of Object.entries(extra ?? {})) {
    if (v === null) delete body[k];
    else if (v && typeof v === "object" && !Array.isArray(v) && body[k] && typeof body[k] === "object" && !Array.isArray(body[k]))
      merge(body[k] as Record<string, unknown>, v as Record<string, unknown>);
    else body[k] = v;
  }
}

/** Whether an OpenAI-compatible model reasons first (gpt-5 and later, o-series), which wants no temperature. */
const reasons = (model: string) => {
  const name = model.replace(/^[\w-]+\//, "");
  return /^(gpt-([5-9]|\d\d)|o\d)/.test(name) && !/chat/.test(name);
};

/**
 * What Couplet adds to a service's requests on its own, beyond the model, messages and temperature: the lowest
 * reasoning level for models that reason. The options page shows it as the request body's starting point.
 */
export function autoBody(engine: EngineId, c: EngineConfig): Record<string, unknown> {
  const oa = openAiService(c, engine);
  if (oa && oa.api === "openai") return reasons(oa.model) ? { reasoning_effort: EFFORTS[0] } : {};
  if (engine === "gemini") {
    if (/^gemini-2\.5-flash/.test(c.gemini.model)) return { generationConfig: { thinkingConfig: { thinkingBudget: 0 } } };
    if (/^gemini-([3-9]|\d\d)/.test(c.gemini.model)) return { generationConfig: { thinkingConfig: { thinkingLevel: LEVELS[0] } } };
  }
  return {};
}

/**
 * Requests to one service go out at most `rps` a second and at most `concurrency` at once, across every job: pages,
 * selections, subtitles and images share them. A page sends each batch as its own job, so batches show as they
 * arrive, and this keeps them within what the service allows.
 */
const lanes = new Map<string, { busy: number; waiting: (() => void)[]; next: number }>();
async function paced<T>(key: string, t: AiTuning, run: () => Promise<T>): Promise<T> {
  let lane = lanes.get(key);
  if (!lane) lanes.set(key, (lane = { busy: 0, waiting: [], next: 0 }));
  const l = lane;
  while (l.busy >= Math.max(1, t.concurrency)) await new Promise<void>((go) => l.waiting.push(go));
  l.busy++;
  try {
    const now = Date.now();
    const at = Math.max(now, l.next);
    l.next = at + 1000 / Math.max(0.1, t.rps);
    if (at > now) await sleep(at - now);
    return await run();
  } finally {
    l.busy--;
    l.waiting.shift()?.();
  }
}

export const ANTHROPIC = "https://api.anthropic.com";
/** An Anthropic-format address without a trailing /v1: Anthropic's own, or a compatible service's. */
export const anthropicBase = (url: string) => (url.trim() || ANTHROPIC).replace(/\/+$/, "").replace(/\/v1$/, "");
/** The built-in Claude service's address. */
export const claudeBase = (c: EngineConfig) => anthropicBase(c.claude.baseUrl);

function anthropicHeaders(base: string, key: string): Record<string, string> {
  const h: Record<string, string> = {
    "x-api-key": key,
    "anthropic-version": "2023-06-01",
    // Required for requests that come from a browser (an extension's service worker counts).
    "anthropic-dangerous-direct-browser-access": "true",
  };
  // Some compatible services want the key as a bearer token instead; Anthropic itself takes only x-api-key.
  if (base !== ANTHROPIC) h.Authorization = `Bearer ${key}`;
  return h;
}

/** Where an Anthropic-format service is and how to reach it: the built-in Claude, or a Claude-compatible one. */
function anthropicOf(engine: EngineId, c: EngineConfig): { base: string; key: string; model: string } | null {
  const oa = openAiService(c, engine);
  if (oa?.api === "anthropic") return { base: anthropicBase(oa.baseUrl), key: oa.key, model: oa.model };
  if (engine === "claude") return { base: claudeBase(c), key: c.claude.key, model: c.claude.model };
  return null;
}

/** Sends one chat turn to the chosen AI service and returns its text reply. */
export async function chat(engine: EngineId, c: EngineConfig, m: Chat, fetcher: Fetch): Promise<string> {
  const tune = tuningOf(c, engine);
  const extra = bodyOf(tune);
  const temperature = m.temperature ?? tune.temperature;
  const oa = openAiService(c, engine);
  const an = anthropicOf(engine, c);
  if (an) {
    const content = m.image
      ? [
          { type: "image", source: { type: "base64", media_type: m.image.mime, data: m.image.data } },
          { type: "text", text: m.user },
        ]
      : m.user;
    const body: Record<string, unknown> = { model: an.model, max_tokens: 8192, system: m.system, temperature, messages: [{ role: "user", content }] };
    merge(body, extra);
    const data = (await paced(engine, tune, () =>
      call(fetcher, `${an.base}/v1/messages`, { method: "POST", headers: { "Content-Type": "application/json", ...anthropicHeaders(an.base, an.key) }, body: JSON.stringify(body) }),
    )) as { content?: { type: string; text?: string }[] };
    return (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  }
  if (oa) {
    const base = oa.baseUrl.replace(/\/+$/, "");
    const content = m.image
      ? [
          { type: "text", text: m.user },
          { type: "image_url", image_url: { url: `data:${m.image.mime};base64,${m.image.data}` } },
        ]
      : m.user;
    const body: Record<string, unknown> = {
      model: oa.model,
      messages: [
        { role: "system", content: m.system },
        { role: "user", content },
      ],
    };
    // Reasoning models (gpt-5 and later, o-series) refuse a temperature; others take it. Reasoning models are asked
    // to think as little as they allow: translating needs none, and thinking is most of their wait.
    const reasoning = reasons(oa.model);
    const no = refusedBy(`${base} ${oa.model}`);
    if (!reasoning && !no.has("temperature")) body.temperature = temperature;
    const effort = reasoning ? EFFORTS.find((x) => !no.has(x)) : undefined;
    if (effort) body.reasoning_effort = effort;
    merge(body, extra);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (oa.key) headers.Authorization = `Bearer ${oa.key}`;
    if (base.includes("openrouter.ai")) {
      headers["HTTP-Referer"] = "https://github.com/";
      headers["X-Title"] = "Couplet";
    }
    // A model that turns down the temperature or a reasoning level is asked again without it (or with the next
    // level), and isn't offered it again while the service worker runs.
    const data = await withFallbacks(
      [
        {
          has: () => "temperature" in body,
          words: /temperature/i,
          drop: () => {
            no.add("temperature");
            delete body.temperature;
          },
        },
        {
          has: () => "reasoning_effort" in body,
          words: /reasoning|effort/i,
          drop: () => {
            no.add(String(body.reasoning_effort));
            const next = EFFORTS.find((x) => !no.has(x));
            if (next) body.reasoning_effort = next;
            else delete body.reasoning_effort;
          },
        },
      ],
      () => paced(engine, tune, () => call(fetcher, `${base}/chat/completions`, { method: "POST", headers, body: JSON.stringify(body) })),
    );
    const d = data as { choices?: { message?: { content?: string } }[] };
    return d.choices?.[0]?.message?.content ?? "";
  }
  if (engine === "gemini") {
    const parts: unknown[] = [{ text: m.user }];
    if (m.image) parts.unshift({ inline_data: { mime_type: m.image.mime, data: m.image.data } });
    const generationConfig: Record<string, unknown> = { temperature };
    if (m.json) generationConfig.responseMimeType = "application/json";
    // Gemini 2.5 Flash thinks unless told not to; Gemini 3 is asked for its lowest level.
    const no = refusedBy(`gemini ${c.gemini.model}`);
    if (/^gemini-2\.5-flash/.test(c.gemini.model) && !no.has("thinkingBudget")) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    else if (/^gemini-([3-9]|\d\d)/.test(c.gemini.model)) {
      const level = LEVELS.find((x) => !no.has(x));
      if (level) generationConfig.thinkingConfig = { thinkingLevel: level };
    }
    const req: Record<string, unknown> = { systemInstruction: { parts: [{ text: m.system }] }, contents: [{ role: "user", parts }], generationConfig };
    merge(req, extra);
    const gc = req.generationConfig as Record<string, unknown>;
    const data = (await withFallbacks(
      [
        {
          has: () => !!gc.thinkingConfig,
          words: /thinking/i,
          drop: () => {
            const level = (gc.thinkingConfig as { thinkingLevel?: string }).thinkingLevel;
            no.add(level ?? "thinkingBudget");
            const next = level ? LEVELS.find((x) => !no.has(x)) : undefined;
            if (next) gc.thinkingConfig = { thinkingLevel: next };
            else delete gc.thinkingConfig;
          },
        },
      ],
      () =>
        paced(engine, tune, () =>
          call(fetcher, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.gemini.model)}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": c.gemini.key },
            body: JSON.stringify(req),
          }),
        ),
    )) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  }
  throw new EngineError("setup", engine);
}

/**
 * The models a service offers, for the options page's "Fetch models": an OpenAI-compatible service's /models,
 * Anthropic's model list, and the Gemini models that generate content. Sorted, without duplicates.
 */
export async function listModels(engine: EngineId, c: EngineConfig, fetcher: Fetch): Promise<string[]> {
  const sorted = (ids: (string | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));
  const an = anthropicOf(engine, c);
  if (an) {
    if (!an.key) throw new EngineError("setup", engine === "claude" ? "claude.key" : "openai.key");
    const data = (await call(fetcher, `${an.base}/v1/models?limit=1000`, { headers: anthropicHeaders(an.base, an.key) })) as { data?: { id?: string }[] };
    return sorted((data.data ?? []).map((m) => m.id));
  }
  const oa = openAiService(c, engine);
  if (oa) {
    if (!oa.baseUrl) throw new EngineError("setup", "openai.baseUrl");
    const headers: Record<string, string> = {};
    if (oa.key) headers.Authorization = `Bearer ${oa.key}`;
    const data = (await call(fetcher, `${oa.baseUrl.replace(/\/+$/, "")}/models`, { headers })) as { data?: { id?: string }[]; models?: { id?: string; name?: string }[] };
    return sorted([...(data.data ?? []).map((m) => m.id), ...(data.models ?? []).map((m) => m.id ?? m.name)]);
  }
  if (engine === "gemini") {
    if (!c.gemini.key) throw new EngineError("setup", "gemini.key");
    const data = (await call(fetcher, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { headers: { "x-goog-api-key": c.gemini.key } })) as {
      models?: { name?: string; supportedGenerationMethods?: string[] }[];
    };
    return sorted((data.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent") ?? true).map((m) => m.name?.replace(/^models\//, "")));
  }
  throw new EngineError("setup", engine);
}

const KIND_NOTE: Record<Kind, string> = {
  page: "The items are paragraphs, headings and list items from one web page, in order.",
  selection: "The text was selected on a web page.",
  input: "The text is something the user is typing to send (a message, a post or a search); keep it in the user's own voice.",
  subtitles: "The items are consecutive subtitle lines from one video; keep each short enough to read on screen and keep line order.",
  documents: "The items are consecutive paragraphs from one document.",
};

/** The system prompt for a job, from the user's prompt or the built-in one. */
export function systemPrompt(s: Settings, job: Job): string {
  const terms = job.terms?.length
    ? `\nUse these translations for these terms:\n${job.terms.map((t) => `- ${t.source} → ${t.target}${t.note ? ` (${t.note})` : ""}`).join("\n")}`
    : "";
  const title = job.title && s.ai.pageContext ? `\nContext: ${KIND_NOTE[job.kind]} Title: “${job.title}”.` : `\nContext: ${KIND_NOTE[job.kind]}`;
  const expert = job.expert?.trim() ? fill(job.expert.trim(), { from: promptName(job.from), to: promptName(job.to) }) : "";
  const extra = expert ? `\n${expert}` : "";
  return fill(s.ai.systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT, {
    from: promptName(job.from),
    to: promptName(job.to),
    title,
    terms,
    extra,
    kind: job.kind,
  });
}

const stripFence = (s: string) => s.trim().replace(/^```[\w-]*\s*\n?/, "").replace(/\n?```\s*$/, "").trim();

/** Reads a JSON array of `n` strings out of a model's reply, or null if the reply isn't one. */
export function parseArray(reply: string, n: number): string[] | null {
  const s = stripFence(reply);
  const a = s.indexOf("[");
  const b = s.lastIndexOf("]");
  if (a < 0 || b <= a) return null;
  try {
    const arr = JSON.parse(s.slice(a, b + 1));
    if (!Array.isArray(arr) || arr.length !== n) return null;
    return arr.map((x) => (typeof x === "string" ? x : x == null ? "" : String(x)));
  } catch {
    return null;
  }
}

/** A single translation: the reply without quotes or code fences the model may have added. */
export function cleanSingle(reply: string, original: string): string {
  let s = stripFence(reply);
  if (s.length > 1 && /^["“「]/.test(s) && /["”」]$/.test(s) && !/^["“「]/.test(original.trim())) s = s.slice(1, -1);
  return s.trim();
}

async function ai(engine: EngineId, s: Settings, job: Job, fetcher: Fetch): Promise<string[]> {
  const system = systemPrompt(s, job);
  const one = async (text: string) =>
    cleanSingle(await chat(engine, s.config, { system, user: text }, fetcher), text);
  if (job.texts.length === 1) return [await one(job.texts[0])];
  const user = `Translate every string in this JSON array. Reply with only a JSON array of the ${job.texts.length} translations, in the same order.\n\n${JSON.stringify(job.texts)}`;
  const reply = await chat(engine, s.config, { system, user, json: false }, fetcher);
  const arr = parseArray(reply, job.texts.length);
  if (arr) return arr;
  // The model merged or split items: ask again in two halves, side by side (and halve again if need be), which
  // takes a few rounds rather than one request per item in a row.
  const half = Math.ceil(job.texts.length / 2);
  const [a, b] = await Promise.all([ai(engine, s, { ...job, texts: job.texts.slice(0, half) }, fetcher), ai(engine, s, { ...job, texts: job.texts.slice(half) }, fetcher)]);
  return [...a, ...b];
}

// ---------------------------------------------------------------------------------------------------------

/** Translates a job with a service, splitting it into as many requests as the service needs. */
export async function translate(engine: EngineId, s: Settings, job: Job, fetcher: Fetch): Promise<string[]> {
  const problem = ready(engine, s.config);
  if (problem) throw problem;
  if (engine === "browser") throw new EngineError("setup", "browser");
  const lim = limits(engine);
  const aiLike = isAi(engine);
  const tune = tuningOf(s.config, engine);
  const maxChars = aiLike ? tune.chars : lim.chars;
  const maxItems = aiLike ? tune.items : lim.items;

  // Over-long texts are split at sentence ends and joined again after.
  const pieces: { of: number; text: string }[] = [];
  job.texts.forEach((t, i) => splitLong(t, maxChars).forEach((p) => pieces.push({ of: i, text: p })));
  const groups = batches(pieces, (p) => p.text.length, maxChars, maxItems);

  const results: string[][] = new Array(groups.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(aiLike ? tune.concurrency : 4, groups.length) }, async () => {
    while (next < groups.length) {
      const g = next++;
      const texts = groups[g].map((p) => p.text);
      const sub = { ...job, texts };
      if (engine === "google") results[g] = await google(texts, job.from, job.to, job.html, fetcher);
      else if (engine === "microsoft") results[g] = await microsoft(texts, job.from, job.to, job.html, s.config.microsoft, fetcher);
      else if (engine === "deepl") results[g] = await deepl(texts, job.from, job.to, job.html, s.config.deepl, fetcher);
      else results[g] = await ai(engine, s, sub, fetcher);
    }
  });
  await Promise.all(workers);

  const out = job.texts.map(() => "");
  groups.forEach((g, gi) =>
    g.forEach((p, pi) => {
      const t = results[gi][pi] ?? "";
      out[p.of] = out[p.of] ? `${out[p.of]}${/[　-鿿]$/.test(out[p.of]) ? "" : " "}${t}` : t;
    }),
  );
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Dictionary (Google's, free) for a single word

export interface DictEntry {
  pos: string;
  terms: string[];
}

export interface Dict {
  word: string;
  translation: string;
  phonetic?: string;
  entries: DictEntry[];
  definitions: { pos: string; text: string; example?: string }[];
}

export async function dictionary(word: string, to: string, fetcher: Fetch): Promise<Dict> {
  const tl = findLanguage(to)?.google ?? to;
  const params = new URLSearchParams({ client: "gtx", sl: "auto", tl, q: word });
  for (const dt of ["t", "bd", "rm", "md", "ex"]) params.append("dt", dt);
  params.set("dj", "1");
  const d = (await call(fetcher, `https://translate.googleapis.com/translate_a/single?${params}`, {})) as {
    sentences?: { trans?: string; src_translit?: string }[];
    dict?: { pos: string; terms: string[] }[];
    definitions?: { pos: string; entry: { gloss: string; example?: string }[] }[];
  };
  const translation = (d.sentences ?? []).map((s) => s.trans ?? "").join("");
  const phonetic = (d.sentences ?? []).map((s) => s.src_translit).find(Boolean);
  return {
    word,
    translation,
    phonetic,
    entries: (d.dict ?? []).map((e) => ({ pos: e.pos, terms: e.terms.slice(0, 8) })),
    definitions: (d.definitions ?? []).flatMap((def) => def.entry.slice(0, 2).map((e) => ({ pos: def.pos, text: e.gloss, example: e.example?.replace(/<\/?b>/g, "") }))).slice(0, 5),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Pictures

export interface ImageBlock {
  /** [x, y, width, height] in thousandths of the image's width and height. */
  box: [number, number, number, number];
  text: string;
  translation: string;
  /** Vertical text (manga), when the model says so. */
  vertical?: boolean;
}

export const IMAGE_PROMPT = `You read text in images (comics, manga, screenshots, signs, photos) and translate it into {{to}}.
Find every separate piece of text: each speech bubble, caption, sign or label is one block. Ignore sound effects drawn as art unless they are clear words.
Reply with only JSON in this shape:
{"blocks":[{"box":[x,y,width,height],"text":"original text","translation":"translation","vertical":false}]}
box is the rectangle around the block's text, in thousandths of the image width (x, width) and height (y, height), from the top-left corner. For a speech bubble, use the inside of the bubble. If there is no text, reply {"blocks":[]}.`;

export function parseImageBlocks(reply: string): ImageBlock[] {
  const s = stripFence(reply);
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new EngineError("format", s.slice(0, 200));
  let j: unknown;
  try {
    j = JSON.parse(s.slice(a, b + 1));
  } catch {
    throw new EngineError("format", s.slice(0, 200));
  }
  const blocks = (j as { blocks?: unknown }).blocks;
  if (!Array.isArray(blocks)) return [];
  const clamp = (v: unknown) => Math.max(0, Math.min(1000, Number(v) || 0));
  return blocks
    .filter((x) => x && Array.isArray(x.box) && x.box.length === 4 && typeof x.translation === "string")
    .map((x) => {
      let [bx, by, bw, bh] = x.box.map(clamp) as [number, number, number, number];
      if (bx + bw > 1000) bw = 1000 - bx;
      if (by + bh > 1000) bh = 1000 - by;
      return { box: [bx, by, bw, bh] as [number, number, number, number], text: String(x.text ?? ""), translation: x.translation, vertical: !!x.vertical };
    })
    .filter((x) => x.box[2] > 2 && x.box[3] > 2 && x.translation.trim());
}

export async function translateImage(engine: EngineId, s: Settings, image: { data: string; mime: string }, to: string, fetcher: Fetch): Promise<ImageBlock[]> {
  const problem = ready(engine, s.config);
  if (problem) throw problem;
  const reply = await chat(
    engine,
    s.config,
    { system: fill(IMAGE_PROMPT, { to: promptName(to) }), user: `Translate the text in this image into ${promptName(to)}.`, image, temperature: 0.1, json: true },
    fetcher,
  );
  return parseImageBlocks(reply);
}

