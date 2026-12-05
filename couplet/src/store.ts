/**
 * The settings in storage, shared by the service worker, the content script and the pages. No React here:
 * the service worker and the content script import it too.
 *
 * Settings live in chrome.storage.local only (not sync), because they can hold API keys. On the dev server,
 * where there is no chrome.storage, they live in localStorage.
 */
import { normalise, type Settings } from "./core/settings";

const hasChrome = typeof chrome !== "undefined" && !!chrome.storage?.local;
const KEY = "settings";
const langs = () => (typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : ["en"]);

export async function loadSettings(): Promise<Settings> {
  if (hasChrome) {
    const got = await chrome.storage.local.get(KEY);
    return normalise(got[KEY], langs());
  }
  try {
    return normalise(JSON.parse(localStorage.getItem(`couplet.${KEY}`) ?? "null"), langs());
  } catch {
    return normalise(null, langs());
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  if (hasChrome) await chrome.storage.local.set({ [KEY]: s });
  else {
    localStorage.setItem(`couplet.${KEY}`, JSON.stringify(s));
    window.dispatchEvent(new StorageEvent("storage", { key: `couplet.${KEY}` }));
  }
}

/** Calls back with the new settings whenever any page saves them. Returns a function that stops listening. */
export function onSettings(cb: (s: Settings) => void): () => void {
  if (hasChrome) {
    const on = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && changes[KEY]) cb(normalise(changes[KEY].newValue, langs()));
    };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }
  const on = (e: StorageEvent) => {
    if (e.key === `couplet.${KEY}`) loadSettings().then(cb);
  };
  window.addEventListener("storage", on);
  return () => window.removeEventListener("storage", on);
}

/** The interface language: the user's choice, else the browser's. */
export const uiLang = (s: Pick<Settings, "ui">): "en" | "zh" =>
  s.ui !== "auto" ? s.ui : typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("zh") ? "zh" : "en";
