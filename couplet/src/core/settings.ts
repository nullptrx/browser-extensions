/**
 * Everything the user can set, with defaults, and `normalise` to bring stored or imported settings up to the
 * current shape (missing fields get defaults, unknown values are dropped).
 */
import { AUTO, findLanguage, sameLanguage } from "./languages";
import type { Term } from "./text";
import { SUBTITLE_BACKGROUNDS, SUBTITLE_COLORS, SUBTITLE_FONTS, type SubtitleBackground, type SubtitleFont } from "./subtitleLook";

/** A service: one of the fixed ones, or one of the user's OpenAI-compatible services ("openai:<its id>"). */
export type EngineId = "google" | "browser" | "microsoft" | "deepl" | "claude" | "gemini" | `openai:${string}`;
export const isOpenAi = (e: string): e is `openai:${string}` => e.startsWith("openai:");
export const isAi = (e: EngineId) => isOpenAi(e) || e === "claude" || e === "gemini";

/** Every service the user can pick, in menu order: the user's OpenAI-compatible services sit with the AIs. */
export const allEngines = (c: EngineConfig): EngineId[] => ["google", "browser", "deepl", "microsoft", ...c.openai.map((o) => `openai:${o.id}` as const), "claude", "gemini"];
export const aiEngines = (c: EngineConfig): EngineId[] => allEngines(c).filter(isAi);

/** The OpenAI-compatible service an engine id names, if it still exists. */
export const openAiService = (c: EngineConfig, e: EngineId): OpenAiService | undefined => (isOpenAi(e) ? c.openai.find((o) => o.id === e.slice(7)) : undefined);

/** Where a translation is used; each follows the default service or has its own. */
export type Feature = "page" | "selection" | "input" | "subtitles" | "documents" | "images";
/** A use's service: the default one, or its own. */
export const FOLLOW = "default";
export type EngineChoice = EngineId | typeof FOLLOW;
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

/** A few lines added to the AI prompt for a kind of text; see experts.ts. */
export interface Expert {
  id: string;
  /** Built-in experts have no name here (the interface names them); custom ones carry the user's. */
  name?: string;
  /** Added to the prompt in the {{extra}} slot. {{to}} and {{from}} are filled in. */
  prompt: string;
}
export const AUTO_EXPERT = "auto";
/** The built-in experts' ids, besides "auto"; their prompts are in experts.ts. */
export const BUILT_IN_EXPERT_IDS = ["general", "idiomatic", "plain", "spoken", "tech", "academic", "news", "fiction", "social", "legal", "medical", "finance"];

/**
 * How Couplet talks to one AI service: what each request carries and how many go out. Each AI service has its own,
 * because what a service allows (requests per second, batch sizes) differs from one to the next.
 */
export interface AiTuning {
  /** JSON merged into every request body (a key set to null is removed); empty: only Couplet's own choices. */
  body: string;
  /** Requests started per second at most. */
  rps: number;
  /** Requests waiting for a reply at once, at most. */
  concurrency: number;
  /** Paragraphs and characters per request, at most. */
  items: number;
  chars: number;
  temperature: number;
}
/** Small batches, many at once: each reply is short, so paragraphs come back quickly. */
export const DEFAULT_TUNING: AiTuning = { body: "", rps: 5, concurrency: 20, items: 4, chars: 1200, temperature: 0 };
/** A model on this computer works through one request at a time anyway. */
export const LOCAL_TUNING: AiTuning = { ...DEFAULT_TUNING, rps: 10, concurrency: 2 };
export const isLocalUrl = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);

/** One of the user's own AI services at an address they choose: OpenAI-compatible, or Claude-compatible. */
export interface OpenAiService {
  id: string;
  /** Shown in menus: "DeepSeek", "Ollama", or whatever the user calls it. */
  name: string;
  /** The preset it started from (for the icon and the key link); "custom" if none. */
  preset: string;
  baseUrl: string;
  key: string;
  model: string;
  /** The request format: OpenAI's chat completions, or Anthropic's messages. */
  api: "openai" | "anthropic";
  tuning: AiTuning;
}

export interface EngineConfig {
  microsoft: { key: string; region: string };
  deepl: { key: string; /** Formality for languages that have it. */ formality: "default" | "more" | "less" };
  openai: OpenAiService[];
  /** baseUrl: empty for Anthropic's own API, or another service that speaks the same (Anthropic Messages) format. */
  claude: { key: string; model: string; baseUrl: string; tuning: AiTuning };
  gemini: { key: string; model: string; tuning: AiTuning };
}

/** An AI service's tuning (machine services have none; they get the defaults, which nothing reads). */
export const tuningOf = (c: EngineConfig, e: EngineId): AiTuning =>
  openAiService(c, e)?.tuning ?? (e === "claude" ? c.claude.tuning : e === "gemini" ? c.gemini.tuning : DEFAULT_TUNING);

export interface AiOptions {
  /** Replaces the built-in system prompt when not empty. Variables: {{to}} {{from}} {{title}} {{terms}} {{extra}} {{kind}}. */
  systemPrompt: string;
  /** The expert used unless a site has its own: "auto", a built-in one or a custom one's id. */
  expert: string;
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
  /** The default service, for every use that doesn't have its own. */
  engine: EngineId;
  engines: Record<Feature, EngineChoice>;
  config: EngineConfig;
  ai: AiOptions;
  /** The user's own experts (built-in ones aren't stored). */
  experts: Expert[];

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
  /** Pages in any language other than the target are translated as soon as they open. */
  autoForeign: boolean;
  /** Sites where the page is shown translation-only even though the default is bilingual (and the reverse). */
  modeSites: Record<string, Mode>;
  /** Sites whose pages use another service than the default page service (keyed by siteKey). */
  serviceSites: Record<string, EngineId>;
  /** Sites with their own expert (keyed by siteKey). */
  expertSites: Record<string, string>;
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
  subtitles: {
    enabled: boolean;
    youtube: boolean;
    others: boolean;
    mode: Mode;
    /** Translation first. */
    translationFirst: boolean;
    size: number;
    /** Take the font, size, colour and background from the video's own captions when they can be read. */
    matchVideo: boolean;
    font: SubtitleFont;
    bold: boolean;
    /** The translation's colour; the original stays white. */
    color: string;
    background: SubtitleBackground;
  };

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
    engine: "google",
    engines: { page: FOLLOW, selection: FOLLOW, input: FOLLOW, subtitles: FOLLOW, documents: FOLLOW, images: FOLLOW },
    config: {
      microsoft: { key: "", region: "" },
      deepl: { key: "", formality: "default" },
      openai: [],
      claude: { key: "", model: "claude-haiku-5-5", baseUrl: "", tuning: DEFAULT_TUNING },
      gemini: { key: "", model: "gemini-2.5-flash", tuning: DEFAULT_TUNING },
    },
    ai: { systemPrompt: "", expert: AUTO_EXPERT, pageContext: true },
    experts: [],
    mode: "bilingual",
    style: "plain",
    color: "#2f7cf6",
    mainOnly: false,
    alwaysSites: [],
    neverSites: [],
    autoForeign: false,
    modeSites: {},
    serviceSites: {},
    expertSites: {},
    rules: [],
    css: "",
    hoverKey: "Shift",
    selection: "icon",
    dictionary: true,
    input: { enabled: true, target: target === "en" ? "zh-CN" : "en", spaces: 3 },
    ball: { enabled: true, side: "right", top: 62, hiddenSites: [] },
    speechRate: 1,
    // The translation alone, white with an outline, a little smaller than the player's own.
    subtitles: { enabled: true, youtube: true, others: true, mode: "translation", translationFirst: false, size: 70, matchVideo: false, font: "default", bold: false, color: SUBTITLE_COLORS[0], background: "none" },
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
  const cl = obj(config.claude);
  const ge = obj(config.gemini);
  const ai = obj(r.ai);
  const input = obj(r.input);
  const ball = obj(r.ball);
  const subs = obj(r.subtitles);
  const images = obj(r.images);
  const modeSites = obj(r.modeSites);
  const target = lang(r.target, d.target);
  const zh = browserLanguages.some((l) => l.toLowerCase().startsWith("zh"));

  // OpenAI-compatible services. Before 1.1 there was one, as an object, and engines named it "openai".
  // Batch sizes, concurrency and temperature were once one setting for every AI service. Numbers the user chose
  // (not one of the old defaults) become each service's starting point; the old defaults give way to the new ones.
  const oldDefault = (i: unknown, c: unknown, n: unknown) => (i === 20 && c === 2400 && n === 3) || (i === 10 && c === 1600 && n === 6);
  const chosen: Partial<AiTuning> = {
    ...(typeof ai.batchItems === "number" && !oldDefault(ai.batchItems, ai.batchChars, ai.concurrency)
      ? { items: ai.batchItems, chars: num(ai.batchChars, DEFAULT_TUNING.chars, 100, 20000), concurrency: num(ai.concurrency, DEFAULT_TUNING.concurrency, 1, 200) }
      : {}),
    ...(typeof ai.temperature === "number" && ai.temperature !== 0.2 ? { temperature: ai.temperature } : {}),
  };
  const base = tuning(chosen, DEFAULT_TUNING);
  const local = tuning(chosen, LOCAL_TUNING);
  const openai = openAiServices(config.openai, engines, (url) => (isLocalUrl(url) ? local : base));
  const legacyOpenAi = openai.length && !Array.isArray(config.openai) ? `openai:${openai[0].id}` : "";
  const cfg = { openai } as EngineConfig;
  const known = allEngines(cfg);
  const engine = (v: unknown, fallback: EngineId, list = known): EngineId => {
    const e = v === "openai" ? legacyOpenAi : v;
    return list.includes(e as EngineId) ? (e as EngineId) : fallback;
  };
  // The default service; older settings didn't have one, and the page service plays its part.
  const hasDefault = typeof r.engine === "string";
  const defaultEngine = engine(hasDefault ? r.engine : engines.page, "google");

  // Experts. Before 1.1 there was one "extra instructions" box; it becomes a custom expert, in use.
  const experts: Expert[] = [];
  for (const x of Array.isArray(r.experts) ? r.experts : []) {
    const o = obj(x);
    const id = str(o.id);
    if (!id || id === AUTO_EXPERT || BUILT_IN_EXPERT_IDS.includes(id) || experts.some((e) => e.id === id)) continue;
    experts.push({ id, name: str(o.name) || id, prompt: str(o.prompt) });
  }
  let expert = str(ai.expert);
  const extra = str(ai.extra).trim();
  if (extra && !("expert" in ai) && !experts.some((e) => e.id === "extra")) {
    experts.push({ id: "extra", name: zh ? "我的附加说明" : "My instructions", prompt: extra });
    expert = "extra";
  }
  const expertIds = [AUTO_EXPERT, ...BUILT_IN_EXPERT_IDS, ...experts.map((e) => e.id)];
  if (!expertIds.includes(expert)) expert = d.ai.expert;

  return {
    version: 1,
    ui: pick(r.ui, ["auto", "en", "zh"] as const, d.ui),
    target: target === AUTO ? d.target : target,
    source: lang(r.source, d.source),
    engine: defaultEngine,
    engines: Object.fromEntries(
      FEATURES.map((f) => {
        const raw = engines[f];
        if (raw === FOLLOW || raw === undefined) return [f, FOLLOW];
        const e = f === "images" ? engine(raw, "gemini", known.filter(isAi)) : engine(raw, defaultEngine);
        // Before the default service, every use named its own: the ones on the page service now follow the
        // default, and so does the old images default (Gemini) when it never got a key.
        if (!hasDefault && (e === defaultEngine || (f === "images" && e === "gemini" && !str(ge.key)))) return [f, FOLLOW];
        return [f, e];
      }),
    ) as Settings["engines"],
    config: {
      microsoft: { key: str(ms.key), region: str(ms.region) },
      deepl: { key: str(dl.key), formality: pick(dl.formality, ["default", "more", "less"] as const, "default") },
      openai,
      claude: { key: str(cl.key), model: str(cl.model, d.config.claude.model) || d.config.claude.model, baseUrl: str(cl.baseUrl).trim(), tuning: tuning(cl.tuning, base) },
      gemini: { key: str(ge.key), model: str(ge.model, d.config.gemini.model) || d.config.gemini.model, tuning: tuning(ge.tuning, base) },
    },
    ai: {
      systemPrompt: str(ai.systemPrompt),
      expert,
      pageContext: bool(ai.pageContext, d.ai.pageContext),
    },
    experts,
    mode: pick(r.mode, ["bilingual", "translation"] as const, d.mode),
    style: pick(r.style, STYLES, d.style),
    color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : d.color,
    mainOnly: bool(r.mainOnly, d.mainOnly),
    alwaysSites: strings(r.alwaysSites),
    neverSites: strings(r.neverSites),
    // Earlier versions turned this on language by language; any language turned on means "on".
    autoForeign: bool(r.autoForeign, strings(r.autoLanguages).length > 0),
    modeSites: Object.fromEntries(Object.entries(modeSites).filter(([, m]) => m === "bilingual" || m === "translation")) as Record<string, Mode>,
    serviceSites: Object.fromEntries(
      Object.entries(obj(r.serviceSites))
        .map(([k, v]) => [k, engine(v, "" as EngineId)])
        .filter(([, v]) => v),
    ),
    expertSites: Object.fromEntries(Object.entries(obj(r.expertSites)).filter(([, v]) => typeof v === "string" && expertIds.includes(v))) as Record<string, string>,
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
      matchVideo: bool(subs.matchVideo, d.subtitles.matchVideo),
      font: pick(subs.font, SUBTITLE_FONTS, d.subtitles.font),
      bold: bool(subs.bold, d.subtitles.bold),
      color: typeof subs.color === "string" && /^#[0-9a-f]{6}$/i.test(subs.color) ? subs.color.toLowerCase() : d.subtitles.color,
      background: pick(subs.background, SUBTITLE_BACKGROUNDS, d.subtitles.background),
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

/** A new Claude-compatible service's address and model, until the user changes them. */
export const CLAUDE_COMPATIBLE = { baseUrl: "https://api.anthropic.com", model: "claude-haiku-5-5" };

function tuning(raw: unknown, base: AiTuning): AiTuning {
  const t = obj(raw);
  return {
    body: str(t.body),
    rps: num(t.rps, base.rps, 0.1, 100),
    concurrency: Math.round(num(t.concurrency, base.concurrency, 1, 200)),
    items: Math.round(num(t.items, base.items, 1, 100)),
    chars: Math.round(num(t.chars, base.chars, 100, 20000)),
    temperature: num(t.temperature, base.temperature, 0, 2),
  };
}

/** The OpenAI-compatible services from stored settings: a list now, a single object before 1.1. */
function openAiServices(raw: unknown, engines: Record<string, unknown>, base: (url: string) => AiTuning): OpenAiService[] {
  const one = (o: Record<string, unknown>, fallbackId: string): OpenAiService => {
    const api = pick(o.api, ["openai", "anthropic"] as const, "openai");
    const preset = api === "anthropic" ? "custom" : pick(o.preset, OPENAI_PRESETS.map((p) => p.id), "custom");
    const p = OPENAI_PRESETS.find((x) => x.id === preset)!;
    const baseUrl = str(o.baseUrl, api === "anthropic" ? CLAUDE_COMPATIBLE.baseUrl : p.baseUrl);
    return {
      id: str(o.id).replace(/[^\w-]/g, "") || fallbackId,
      name: str(o.name).trim() || (api === "anthropic" ? "Claude" : preset === "custom" ? "OpenAI" : p.name),
      preset,
      baseUrl,
      key: str(o.key),
      model: str(o.model, api === "anthropic" ? CLAUDE_COMPATIBLE.model : p.model),
      api,
      tuning: tuning(o.tuning, base(baseUrl)),
    };
  };
  if (Array.isArray(raw)) {
    const out: OpenAiService[] = [];
    raw.forEach((x, i) => {
      const s = one(obj(x), `s${i + 1}`);
      if (!out.some((o) => o.id === s.id)) out.push(s);
    });
    return out;
  }
  const o = obj(raw);
  if (!Object.keys(o).length) return [];
  // Keep the old service if it was set up or in use; an untouched default isn't worth a row.
  const used = Object.values(engines).includes("openai");
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(str(o.baseUrl));
  if (!used && !str(o.key) && !local) return [];
  const s = one(o, str(o.preset) && str(o.preset) !== "custom" ? str(o.preset) : "openai");
  return [{ ...s, name: s.name.replace(/ \((local|DashScope|Moonshot)\)$/, "") }];
}

/** The service a feature uses on a page: the site's own for page translation, else the feature's. */
export function featureEngine(s: Settings, feature: Feature, url?: string): EngineId {
  const site = feature === "page" && url ? s.serviceSites[siteKey(url)] : undefined;
  if (site) return site;
  const own = s.engines[feature];
  if (own !== FOLLOW) return own;
  // Pictures need an AI that reads images: the default if it is one, else the first AI that is set up.
  if (feature === "images" && !isAi(s.engine)) return aiEngines(s.config).find((e) => configured(s.config, e)) ?? "gemini";
  return s.engine;
}

/** Whether a service has what it needs to run: a key, or (for an OpenAI-compatible one) an address and model, and a key unless it is local. */
export function configured(c: EngineConfig, e: EngineId): boolean {
  if (e === "google" || e === "browser") return true;
  if (e === "microsoft" || e === "deepl" || e === "claude" || e === "gemini") return !!c[e].key;
  const o = openAiService(c, e);
  return !!o && !!o.baseUrl && !!o.model && (!!o.key || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(o.baseUrl));
}

/** A service is gone (an OpenAI-compatible one removed): whatever used it goes back to the default, or Google. */
export function withoutEngine(s: Settings, gone: EngineId): Settings {
  const engine = s.engine === gone ? "google" : s.engine;
  return {
    ...s,
    engine,
    engines: Object.fromEntries(FEATURES.map((f) => [f, s.engines[f] === gone ? FOLLOW : s.engines[f]])) as Settings["engines"],
    serviceSites: Object.fromEntries(Object.entries(s.serviceSites).filter(([, e]) => e !== gone)),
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

const lines = (v: string) =>
  v
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

/** The rule that holds a site's own exclusions: the one whose sites are just this site. */
const ownRule = (s: Settings, site: string) => s.rules.find((r) => lines(r.match).join("\n").toLowerCase() === site);

/**
 * Adds a selector to the site's "never translate" list (the page's right-click "Don't translate this"), in the
 * rule for just that site, made if there isn't one yet.
 */
export function addExclusion(s: Settings, url: string, selector: string): Settings {
  const site = siteKey(url);
  if (!site || !selector.trim()) return s;
  const own = ownRule(s, site);
  if (own) {
    if (lines(own.exclude).includes(selector)) return s;
    return { ...s, rules: s.rules.map((r) => (r === own ? { ...r, exclude: [...lines(r.exclude), selector].join("\n") } : r)) };
  }
  return { ...s, rules: [...s.rules, { id: Math.random().toString(36).slice(2, 9), match: site, include: "", exclude: selector, css: "" }] };
}

/** Takes a selector back out of the site's own rule (undo), and the rule too if nothing is left in it. */
export function removeExclusion(s: Settings, url: string, selector: string): Settings {
  const own = ownRule(s, siteKey(url));
  if (!own || !lines(own.exclude).includes(selector)) return s;
  const exclude = lines(own.exclude)
    .filter((x) => x !== selector)
    .join("\n");
  const empty = !exclude && !own.include.trim() && !own.css.trim();
  return { ...s, rules: empty ? s.rules.filter((r) => r !== own) : s.rules.map((r) => (r === own ? { ...r, exclude } : r)) };
}

/** Site rules as JSON to paste into a bug report or share: no ids, no empty fields, one entry per line kept as a list. */
export function rulesJson(rules: SiteRule[]): string {
  const out = rules.map((r) => {
    const o: Record<string, string[]> = { match: lines(r.match) };
    for (const k of ["include", "exclude"] as const) if (lines(r[k]).length) o[k] = lines(r[k]);
    if (r.css.trim()) o.css = r.css.trim().split("\n");
    return o;
  });
  return JSON.stringify(out, null, 2);
}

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
  return s.autoForeign && !!pageLanguage && pageLanguage !== "und" && !sameLanguage(pageLanguage, s.target);
}

export const modeFor = (s: Settings, url: string): Mode => s.modeSites[siteKey(url)] ?? s.mode;
