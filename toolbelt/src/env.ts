import { useCallback, useEffect, useState } from "react";
import type { Locale } from "../../shared/i18n";

/** True inside the installed extension; false when a page is opened from the dev server. */
export const inExtension = typeof chrome !== "undefined" && !!chrome.runtime?.id;

export const pageUrl = (page: string) => (inExtension ? chrome.runtime.getURL(page) : `./${page}`);

/* ---------- Settings (synced with the browser profile) ---------- */

export type Settings = {
  /** Replace pages that are a JSON document with the tree viewer. */
  autoJson: boolean;
  /** "auto" follows the browser's language. */
  language: "auto" | Locale;
  /** Where a tool opens: a browser tab, or a window of its own with no tab strip or address bar. */
  openIn: "tab" | "window";
};
export const DEFAULTS: Settings = { autoJson: true, language: "auto", openIn: "tab" };
const LOCAL_KEY = "toolbelt.settings";

export async function loadSettings(): Promise<Settings> {
  try {
    if (inExtension) return { ...DEFAULTS, ...((await chrome.storage.sync.get(DEFAULTS)) as Partial<Settings>) };
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export async function saveSettings(patch: Partial<Settings>) {
  try {
    if (inExtension) await chrome.storage.sync.set(patch);
    else localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...(await loadSettings()), ...patch }));
  } catch {
    // Storage can be unavailable; the page still works with the defaults.
  }
}

const browserLocale = (): Locale => {
  const lang = (inExtension ? chrome.i18n.getUILanguage() : navigator.language).toLowerCase();
  return lang.startsWith("zh") ? "zh" : "en";
};

/** The settings, loaded once and kept in step with changes made in another page of the extension. */
export function useSettings(): [Settings, (patch: Partial<Settings>) => void, boolean] {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    loadSettings().then((s) => {
      if (!alive) return;
      setSettings(s);
      setReady(true);
    });
    if (!inExtension) return;
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "sync") return;
      setSettings((s) => {
        const next = { ...s } as Record<string, unknown>;
        for (const k of Object.keys(changes)) if (k in DEFAULTS) next[k] = changes[k].newValue ?? (DEFAULTS as Record<string, unknown>)[k];
        return next as Settings;
      });
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    saveSettings(patch);
  }, []);
  return [settings, update, ready];
}

export const localeOf = (s: Settings): Locale => (s.language === "auto" ? browserLocale() : s.language);

const WINDOW = { type: "popup" as const, width: 1180, height: 820 };

/** The app page that is already open, if any, and whether it is in a window of its own. */
async function findApp(): Promise<{ tabId: number; windowId: number; alone: boolean } | null> {
  const base = chrome.runtime.getURL("app.html");
  // The extension's own open pages. (tabs.query would need the "tabs" permission to report their addresses.)
  const page = (await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB] })).find((c) => c.documentUrl?.startsWith(base) && c.tabId >= 0);
  if (!page) return null;
  const win = await chrome.windows.get(page.windowId);
  return { tabId: page.tabId, windowId: page.windowId, alone: win.type === "popup" };
}

/** Opens a tool in the app page, in a tab or in its own window as the setting says, reusing the page when it is open. */
export async function openTool(id: string) {
  const url = `${pageUrl("app.html")}?tool=${encodeURIComponent(id)}`;
  if (!inExtension) {
    window.open(url, "_blank");
    return;
  }
  const { openIn } = await loadSettings();
  try {
    const found = await findApp();
    if (found && found.alone === (openIn === "window")) {
      await chrome.tabs.update(found.tabId, { url, active: true });
      await chrome.windows.update(found.windowId, { focused: true });
      return;
    }
    // Open in the other kind of place: close the old one so there is only ever one Toolbelt page.
    if (found) await chrome.tabs.remove(found.tabId);
  } catch {
    // Fall through to opening a new one.
  }
  if (openIn === "window") await chrome.windows.create({ url, ...WINDOW });
  else await chrome.tabs.create({ url });
}

/** Moves the app page this code runs in between a tab and its own window, keeping what is on it. */
export async function moveApp(to: Settings["openIn"]) {
  if (!inExtension) return;
  try {
    const tab = await chrome.tabs.getCurrent();
    if (!tab || tab.id === undefined) return;
    const win = await chrome.windows.get(tab.windowId);
    if ((win.type === "popup") === (to === "window")) return;
    if (to === "window") {
      await chrome.windows.create({ tabId: tab.id, ...WINDOW });
      return;
    }
    const normal = (await chrome.windows.getAll({ windowTypes: ["normal"] })).find((w) => w.id !== undefined);
    if (normal?.id !== undefined) {
      await chrome.tabs.move(tab.id, { windowId: normal.id, index: -1 });
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(normal.id, { focused: true });
    } else await chrome.windows.create({ tabId: tab.id, type: "normal" });
  } catch {
    // The setting is saved either way; it applies the next time a tool is opened.
  }
}
