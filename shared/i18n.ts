/** The two interface languages. Each extension follows the browser's language unless the user picks one. */
export const locales = ["en", "zh"] as const;
export type Locale = (typeof locales)[number];

/** The `lang` attribute for each language. */
export const htmlLang: Record<Locale, string> = { en: "en", zh: "zh-Hans" };

export const localeName: Record<Locale, string> = { en: "English", zh: "中文" };
