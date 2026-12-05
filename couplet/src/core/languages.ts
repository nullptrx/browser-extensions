/**
 * The languages Couplet offers, with each service's own code for them.
 *
 * `code` is what Couplet stores (BCP 47, as browsers use it). `google`, `microsoft` and `deepl` are the codes
 * those services expect; a missing one means the service can't translate into that language.
 */
export interface Language {
  code: string;
  en: string;
  zh: string;
  /** The language's own name, shown next to the translated name. */
  self: string;
  google?: string;
  microsoft?: string;
  /** DeepL's target code (it uses EN-US / PT-BR style codes for some targets). */
  deepl?: string;
  /** DeepL's source code, which is plainer than its target code. */
  deeplSource?: string;
}

const L = (code: string, en: string, zh: string, self: string, o: Partial<Language> = {}): Language => ({
  code,
  en,
  zh,
  self,
  google: code,
  microsoft: code,
  deepl: code.toUpperCase(),
  deeplSource: code.toUpperCase(),
  ...o,
});

export const languages: Language[] = [
  L("en", "English", "英语", "English", { deepl: "EN-US", deeplSource: "EN" }),
  L("zh-CN", "Chinese (Simplified)", "简体中文", "简体中文", { google: "zh-CN", microsoft: "zh-Hans", deepl: "ZH-HANS", deeplSource: "ZH" }),
  L("zh-TW", "Chinese (Traditional)", "繁体中文", "繁體中文", { google: "zh-TW", microsoft: "zh-Hant", deepl: "ZH-HANT", deeplSource: "ZH" }),
  L("ja", "Japanese", "日语", "日本語"),
  L("ko", "Korean", "韩语", "한국어"),
  L("fr", "French", "法语", "Français"),
  L("de", "German", "德语", "Deutsch"),
  L("es", "Spanish", "西班牙语", "Español"),
  L("pt", "Portuguese", "葡萄牙语", "Português", { microsoft: "pt", deepl: "PT-BR", deeplSource: "PT" }),
  L("it", "Italian", "意大利语", "Italiano"),
  L("ru", "Russian", "俄语", "Русский"),
  L("uk", "Ukrainian", "乌克兰语", "Українська"),
  L("pl", "Polish", "波兰语", "Polski"),
  L("nl", "Dutch", "荷兰语", "Nederlands"),
  L("sv", "Swedish", "瑞典语", "Svenska"),
  L("da", "Danish", "丹麦语", "Dansk"),
  L("fi", "Finnish", "芬兰语", "Suomi"),
  L("nb", "Norwegian", "挪威语", "Norsk", { google: "no", deepl: "NB", deeplSource: "NB" }),
  L("cs", "Czech", "捷克语", "Čeština"),
  L("el", "Greek", "希腊语", "Ελληνικά"),
  L("hu", "Hungarian", "匈牙利语", "Magyar"),
  L("ro", "Romanian", "罗马尼亚语", "Română"),
  L("tr", "Turkish", "土耳其语", "Türkçe"),
  L("ar", "Arabic", "阿拉伯语", "العربية"),
  L("he", "Hebrew", "希伯来语", "עברית", { google: "iw" }),
  L("fa", "Persian", "波斯语", "فارسی", { deepl: undefined, deeplSource: undefined }),
  L("hi", "Hindi", "印地语", "हिन्दी", { deepl: undefined, deeplSource: undefined }),
  L("bn", "Bengali", "孟加拉语", "বাংলা", { deepl: undefined, deeplSource: undefined }),
  L("th", "Thai", "泰语", "ไทย"),
  L("vi", "Vietnamese", "越南语", "Tiếng Việt"),
  L("id", "Indonesian", "印尼语", "Bahasa Indonesia"),
  L("ms", "Malay", "马来语", "Bahasa Melayu", { deepl: undefined, deeplSource: undefined }),
  L("fil", "Filipino", "菲律宾语", "Filipino", { google: "tl", deepl: undefined, deeplSource: undefined }),
];

export const AUTO = "auto";

export const findLanguage = (code: string): Language | undefined =>
  languages.find((l) => l.code === code) ?? languages.find((l) => l.code.split("-")[0] === code.split("-")[0]);

/** The language's name for the interface, e.g. "Japanese" or "日语". */
export const languageName = (code: string, ui: "en" | "zh"): string => {
  if (code === AUTO) return ui === "zh" ? "自动检测" : "Detect";
  const l = findLanguage(code);
  return l ? l[ui] : code;
};

/** The language name in English, for prompts to AI models. */
export const promptName = (code: string): string => (code === AUTO ? "the source language" : findLanguage(code)?.en ?? code);

/**
 * Picks the target language from the browser's languages: the first one Couplet knows that isn't English,
 * since a reader whose browser is in English alone most likely wants English.
 */
export function defaultTarget(browserLanguages: readonly string[]): string {
  for (const b of browserLanguages) {
    const lower = b.toLowerCase();
    if (lower.startsWith("zh")) return /tw|hk|mo|hant/.test(lower) ? "zh-TW" : "zh-CN";
    const l = findLanguage(b);
    if (l) return l.code;
  }
  return "en";
}

/** Same language, ignoring regions where they don't matter: "en-GB" ~ "en", but "zh-CN" ≁ "zh-TW". */
export function sameLanguage(a: string, b: string): boolean {
  const norm = (c: string) => {
    const lower = c.toLowerCase();
    if (lower.startsWith("zh")) return /tw|hk|mo|hant/.test(lower) ? "zh-tw" : "zh-cn";
    if (lower === "no" || lower === "nn") return "nb";
    if (lower === "iw") return "he";
    if (lower === "tl") return "fil";
    return lower.split("-")[0];
  };
  return norm(a) === norm(b);
}
