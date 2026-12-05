/**
 * Everything the user can set, with defaults, and `normalise` to bring stored or imported settings up to the
 * current shape (missing fields get defaults, unknown values are dropped).
 */
import { AUTO, findLanguage } from "./languages";
import type { Term } from "./text";

export type EngineId = "google" | "browser" | "microsoft" | "deepl" | "openai" | "claude" | "gemini";
export const ENGINES: EngineId[] = ["google", "browser", "microsoft", "deepl", "openai", "claude", "gemini"];
export const AI_ENGINES: EngineId[] = ["openai", "claude", "gemini"];
export const isAi = (e: EngineId) => AI_ENGINES.includes(e);

/** Where a translation is used; each can have its own service. */
export type Feature = "page" | "selection" | "input" | "subtitles" | "documents" | "images";
export const FEATURES: Feature[] = ["page", "selection", "input", "subtitles", "documents", "images"];

export type Style =
  | "plain"
  | "faded"
  | "underline"
  | "dashed"
  | "dotted"
  | "wavy"
  | "highlight"
  | "marker"
  | "background"
  | "divider"
  | "quote"
  | "card"
  | "border"
  | "italic"
  | "bold"
  | "blur";
export const STYLES: Style[] = [
  "plain",
  "faded",
  "underline",
  "dashed",
  "dotted",
  "wavy",
  "highlight",
  "marker",
  "background",
  "divider",
  "quote",
  "card",
  "border",
  "italic",
  "bold",
  "blur",
];

export type Mode = "bilingual" | "translation";
export type Modifier = "Shift" | "Alt" | "Control" | "Meta" | "off";
export type SelectionMode = "icon" | "instant" | "off";

/** One OpenAI-compatible provider's address, with a name for the menu. */
export interface OpenAiPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  /** Shown next to the key field. */
  keyUrl?: string;
}

export const OPENAI_PRESETS: OpenAiPreset[] = [
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-5-mini", keyUrl: "https://platform.openai.com/api-keys" },
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", keyUrl: "https://platform.deepseek.com/api_keys" },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-5-mini", keyUrl: "https://openrouter.ai/keys" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", keyUrl: "https://console.groq.com/keys" },
  { id: "moonshot", name: "Kimi (Moonshot)", baseUrl: "https://api.moonshot.cn/v1", model: "kimi-latest", keyUrl: "https://platform.moonshot.cn/console/api-keys" },
  { id: "qwen", name: "Qwen (DashScope)", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", keyUrl: "https://bailian.console.aliyun.com/" },
  { id: "zhipu", name: "Zhipu GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash", keyUrl: "https://open.bigmodel.cn/usercenter/apikeys" },
  { id: "siliconflow", name: "SiliconFlow", baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen2.5-7B-Instruct", keyUrl: "https://cloud.siliconflow.cn/account/ak" },
  { id: "xai", name: "xAI Grok", baseUrl: "https://api.x.ai/v1", model: "grok-3-mini", keyUrl: "https://console.x.ai/" },
  { id: "ollama", name: "Ollama (local)", baseUrl: "http://localhost:11434/v1", model: "qwen2.5:7b" },
  { id: "lmstudio", name: "LM Studio (local)", baseUrl: "http://localhost:1234/v1", model: "" },
  { id: "custom", name: "Custom", baseUrl: "", model: "" },
];

export interface EngineConfig {
  microsoft: { key: string; region: string };
  deepl: { key: string; /** Formality for languages that have it. */ formality: "default" | "more" | "less" };
  openai: { preset: string; baseUrl: string; key: string; model: string };
  claude: { key: string; model: string };
  gemini: { key: string; model: string };
}

export interface AiOptions {
  /** Replaces the built-in system prompt when not empty. Variables: {{to}} {{from}} {{title}} {{terms}} {{kind}}. */
  systemPrompt: string;
  /** Extra instructions appended to the built-in prompt (style, audience), used when systemPrompt is empty. */
  extra: string;
  temperature: number;
  /** Paragraphs per request and characters per request. */
  batchItems: number;
  batchChars: number;
  /** Requests at once. */
  concurrency: number;
  /** Send the page title as context. */
  pageContext: boolean;
}

export interface SiteRule {
  id: string;
  /** Host patterns, one per line: example.com, *.example.com, or a full URL prefix. */
  match: string;
  /** CSS selectors to translate (only these), one per line; empty means find paragraphs automatically. */
  include: string;
  /** CSS selectors never to translate, one per line. */
  exclude: string;
  /** Extra CSS added to matching pages. */
  css: string;
}

export interface Settings {
  version: 1;
  /** Interface language. */
  ui: "auto" | "en" | "zh";
  target: string;
  source: string;
  engines: Record<Feature, EngineId>;
  config: EngineConfig;
  ai: AiOptions;

  // Page translation
  mode: Mode;
  style: Style;
  /** Accent colour used by the highlight, marker, underline and border styles. */
  color: string;
  /** Translate only the main content (skip navigation, headers, footers and sidebars) unless asked for the whole page. */
  mainOnly: boolean;
  /** Sites always translated / never translated (host patterns). */
  alwaysSites: string[];
  neverSites: string[];
  /** Pages in these languages are translated as soon as they open. */
  autoLanguages: string[];
  /** Sites where the page is shown translation-only even though the default is bilingual (and the reverse). */
  modeSites: Record<string, Mode>;
  rules: SiteRule[];
  /** Added to every page that Couplet translates. */
  css: string;

  // Interaction
  hoverKey: Modifier;
  selection: SelectionMode;
  /** Show the dictionary (meanings, pronunciation) for single words in the selection bubble. */
  dictionary: boolean;
  input: { enabled: boolean; target: string; /** Spaces tapped quickly in a row that trigger translation. */ spaces: number };
  ball: { enabled: boolean; side: "right" | "left"; top: number; hiddenSites: string[] };
  /** Speech voice per language for read-aloud ("" = the browser's default). */
  speechRate: number;

  // Video
  subtitles: { enabled: boolean; youtube: boolean; others: boolean; mode: Mode; /** Translation first. */ translationFirst: boolean; size: number };

  // Images
  images: { hoverButton: boolean; minSize: number };

  // Privacy and glossary
  privacy: boolean;
  glossary: Term[];
  /** Also apply the glossary to Google, Microsoft, DeepL and the browser's own translator (by placeholders). */
  glossaryForMachine: boolean;

  cacheDays: number;
}

export const DEFAULT_SYSTEM_PROMPT = `You are a professional translator. Translate from {{from}} into {{to}}.
- Translate meaning, not word by word; write natural {{to}} as a native writer would, keeping the tone and register.
- Keep names, code, URLs, numbers and markers like ⟦1⟧ unchanged. Keep HTML-like tags such as <a i=0>…</a> and put them around the matching translated words.
- Translate each item on its own. Never merge, split, skip, explain or add anything.{{title}}{{terms}}{{extra}}`;

export function defaultSettings(browserLanguages: readonly string[] = ["en"]): Settings {
  let target = "en";
  for (const b of browserLanguages) {
    const lower = b.toLowerCase();
    if (lower.startsWith("zh")) {
      target = /tw|hk|mo|hant/.test(lower) ? "zh-TW" : "zh-CN";
      break;
    }
    const l = findLanguage(b);
    if (l && l.code !== "en") {
      target = l.code;
      break;
    }
  }
  return {
    version: 1,
    ui: "auto",
    target,
    source: AUTO,
    engines: { page: "google", selection: "google", input: "google", subtitles: "google", documents: "google", images: "openai" },
    config: {
      microsoft: { key: "", region: "" },
      deepl: { key: "", formality: "default" },
      openai: { preset: "openai", baseUrl: OPENAI_PRESETS[0].baseUrl, key: "", model: OPENAI_PRESETS[0].model },
      claude: { key: "", model: "claude-haiku-5-5" },
      gemini: { key: "", model: "gemini-2.5-flash" },
    },
    ai: { systemPrompt: "", extra: "", temperature: 0.2, batchItems: 20, batchChars: 2400, concurrency: 3, pageContext: true },
    mode: "bilingual",
    style: "plain",
    color: "#2f7cf6",
    mainOnly: true,
    alwaysSites: [],
    neverSites: [],
    autoLanguages: [],
    modeSites: {},
    rules: [],
    css: "",
    hoverKey: "Shift",
    selection: "icon",
    dictionary: true,
    input: { enabled: true, target: target === "en" ? "zh-CN" : "en", spaces: 3 },
    ball: { enabled: true, side: "right", top: 62, hiddenSites: [] },
    speechRate: 1,
    subtitles: { enabled: true, youtube: true, others: true, mode: "bilingual", translationFirst: false, size: 100 },
    images: { hoverButton: true, minSize: 160 },
    privacy: false,
    glossary: [],
    glossaryForMachine: false,
    cacheDays: 30,
  };
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const lang = (v: unknown, fallback: string) => (typeof v === "string" && (v === AUTO || findLanguage(v)) ? (v === AUTO ? v : findLanguage(v)!.code) : fallback);

/** Brings stored, older or imported settings to the current shape. Never throws. */
export function normalise(raw: unknown, browserLanguages: readonly string[] = ["en"]): Settings {
  const d = defaultSettings(browserLanguages);
  const r = obj(raw);
  const engines = obj(r.engines);
  const config = obj(r.config);
  const ms = obj(config.microsoft);
  const dl = obj(config.deepl);
  const oa = obj(config.openai);
  const cl = obj(config.claude);
  const ge = obj(config.gemini);
  const ai = obj(r.ai);
  const input = obj(r.input);
  const ball = obj(r.ball);
  const subs = obj(r.subtitles);
  const images = obj(r.images);
  const modeSites = obj(r.modeSites);
  const target = lang(r.target, d.target);
  return {
    version: 1,
    ui: pick(r.ui, ["auto", "en", "zh"] as const, d.ui),
    target: target === AUTO ? d.target : target,
    source: lang(r.source, d.source),
    engines: Object.fromEntries(
      Object.entries(d.engines).map(([f, e]) => [f, f === "images" ? pick(engines[f], AI_ENGINES, e) : pick(engines[f], ENGINES, e)]),
    ) as Settings["engines"],
    config: {
      microsoft: { key: str(ms.key), region: str(ms.region) },
      deepl: { key: str(dl.key), formality: pick(dl.formality, ["default", "more", "less"] as const, "default") },
      openai: {
        preset: pick(oa.preset, OPENAI_PRESETS.map((p) => p.id), d.config.openai.preset),
        baseUrl: str(oa.baseUrl, d.config.openai.baseUrl),
        key: str(oa.key),
        model: str(oa.model, d.config.openai.model),
      },
      claude: { key: str(cl.key), model: str(cl.model, d.config.claude.model) || d.config.claude.model },
      gemini: { key: str(ge.key), model: str(ge.model, d.config.gemini.model) || d.config.gemini.model },
    },
    ai: {
      systemPrompt: str(ai.systemPrompt),
      extra: str(ai.extra),
      temperature: num(ai.temperature, d.ai.temperature, 0, 2),
      batchItems: Math.round(num(ai.batchItems, d.ai.batchItems, 1, 100)),
      batchChars: Math.round(num(ai.batchChars, d.ai.batchChars, 200, 20000)),
      concurrency: Math.round(num(ai.concurrency, d.ai.concurrency, 1, 10)),
      pageContext: bool(ai.pageContext, d.ai.pageContext),
    },
    mode: pick(r.mode, ["bilingual", "translation"] as const, d.mode),
    style: pick(r.style, STYLES, d.style),
    color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : d.color,
    mainOnly: bool(r.mainOnly, d.mainOnly),
    alwaysSites: strings(r.alwaysSites),
    neverSites: strings(r.neverSites),
    autoLanguages: strings(r.autoLanguages).filter((l) => findLanguage(l)),
    modeSites: Object.fromEntries(Object.entries(modeSites).filter(([, m]) => m === "bilingual" || m === "translation")) as Record<string, Mode>,
    rules: (Array.isArray(r.rules) ? r.rules : []).map((x, i) => {
      const o = obj(x);
      return { id: str(o.id) || `r${i}`, match: str(o.match), include: str(o.include), exclude: str(o.exclude), css: str(o.css) };
    }),
    css: str(r.css),
    hoverKey: pick(r.hoverKey, ["Shift", "Alt", "Control", "Meta", "off"] as const, d.hoverKey),
    selection: pick(r.selection, ["icon", "instant", "off"] as const, d.selection),
    dictionary: bool(r.dictionary, d.dictionary),
    input: { enabled: bool(input.enabled, d.input.enabled), target: lang(input.target, d.input.target), spaces: Math.round(num(input.spaces, d.input.spaces, 2, 5)) },
    ball: {
      enabled: bool(ball.enabled, d.ball.enabled),
      side: pick(ball.side, ["right", "left"] as const, d.ball.side),
      top: num(ball.top, d.ball.top, 5, 95),
      hiddenSites: strings(ball.hiddenSites),
    },
    speechRate: num(r.speechRate, d.speechRate, 0.5, 2),
    subtitles: {
      enabled: bool(subs.enabled, d.subtitles.enabled),
      youtube: bool(subs.youtube, d.subtitles.youtube),
      others: bool(subs.others, d.subtitles.others),
      mode: pick(subs.mode, ["bilingual", "translation"] as const, d.subtitles.mode),
      translationFirst: bool(subs.translationFirst, d.subtitles.translationFirst),
      size: Math.round(num(subs.size, d.subtitles.size, 50, 200)),
    },
    images: { hoverButton: bool(images.hoverButton, d.images.hoverButton), minSize: Math.round(num(images.minSize, d.images.minSize, 50, 1000)) },
    privacy: bool(r.privacy, d.privacy),
    glossary: (Array.isArray(r.glossary) ? r.glossary : [])
      .map((x) => obj(x))
      // Rows with an empty term are kept (the user may be typing one); they never match anything.
      .filter((o) => typeof o.source === "string" && typeof o.target === "string")
      .map((o) => ({ source: String(o.source), target: String(o.target), ...(typeof o.note === "string" && o.note ? { note: o.note } : {}) })),
    glossaryForMachine: bool(r.glossaryForMachine, d.glossaryForMachine),
    cacheDays: Math.round(num(r.cacheDays, d.cacheDays, 0, 365)),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Sites

/**
 * Whether a URL matches a site pattern: "example.com" (and its subdomains), "*.example.com" (subdomains only),
 * "example.com/docs" (a path prefix) or a full "https://…" prefix.
 */
export function matchesSite(url: string, pattern: string): boolean {
  const p = pattern.trim().toLowerCase();
  if (!p) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (/^[a-z]+:\/\//.test(p)) return url.toLowerCase().startsWith(p);
  const [hostPart, ...pathParts] = p.split("/");
  const path = pathParts.length ? "/" + pathParts.join("/") : "";
  const host = u.hostname.toLowerCase();
  let hostOk: boolean;
  if (hostPart.startsWith("*.")) hostOk = host.endsWith(hostPart.slice(1));
  else hostOk = host === hostPart || host.endsWith("." + hostPart);
  return hostOk && (!path || u.pathname.toLowerCase().startsWith(path));
}

export const matchesAny = (url: string, patterns: string[]) => patterns.some((p) => matchesSite(url, p));

/** The site rules that apply to a URL; each rule's `match` holds one pattern per line. */
export const rulesFor = (s: Settings, url: string) => s.rules.filter((r) => r.match.split("\n").some((m) => matchesSite(url, m)));

/** The key used for per-site choices (the host without "www."). */
export const siteKey = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Whether a page should be translated when it opens, and why not. */
export function autoTranslate(s: Settings, url: string, pageLanguage: string | undefined): boolean {
  if (matchesAny(url, s.neverSites)) return false;
  if (matchesAny(url, s.alwaysSites)) return true;
  if (!pageLanguage) return false;
  return s.autoLanguages.some((l) => l.split("-")[0] === pageLanguage.toLowerCase().split("-")[0] && !(l.startsWith("zh") && !pageLanguage.toLowerCase().startsWith("zh")));
}

export const modeFor = (s: Settings, url: string): Mode => s.modeSites[siteKey(url)] ?? s.mode;
