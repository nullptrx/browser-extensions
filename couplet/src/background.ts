/**
 * The service worker: it talks to the translation services (its host permissions let it reach them without
 * CORS trouble), keeps the translation cache, and wires up the context menu and keyboard shortcuts.
 */
import { dictionary, EngineError, listModels, translate, translateImage, type Fetch } from "./core/engines";
import { cacheKey, prepare, settingsKey } from "./core/pipeline";
import { expertFor } from "./core/experts";
import { featureEngine, isAi, type Settings } from "./core/settings";
import { iconImages, type IconState } from "./icon";
import type { Failure, ToTab, ToWorker, TranslateRequest } from "./messages";
import { loadSettings, onSettings, uiLang } from "./store";
import { strings } from "./strings";

let settings: Settings | null = null;
const current = async () => (settings ??= await loadSettings());
onSettings((s) => {
  settings = s;
  menus(s);
});

const fetcher: Fetch = (url, init) => fetch(url, { ...init, credentials: "omit", cache: "no-store" });

// ---------------------------------------------------------------------------------------------------------
// Cache: IndexedDB, one record per translated text.

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("couplet-cache", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("t");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}

interface Entry {
  v: string;
  /** When it was stored, in days since 1970. */
  d: number;
}
const today = () => Math.floor(Date.now() / 86400000);

async function cacheGet(keys: string[], maxDays: number): Promise<(string | undefined)[]> {
  if (!maxDays) return keys.map(() => undefined);
  const store = (await db()).transaction("t").objectStore("t");
  return Promise.all(
    keys.map(
      (k) =>
        new Promise<string | undefined>((resolve) => {
          const r = store.get(k);
          r.onsuccess = () => {
            const e = r.result as Entry | undefined;
            resolve(e && today() - e.d <= maxDays ? e.v : undefined);
          };
          r.onerror = () => resolve(undefined);
        }),
    ),
  );
}

async function cachePut(entries: [string, string][]) {
  if (!entries.length) return;
  const tx = (await db()).transaction("t", "readwrite");
  const store = tx.objectStore("t");
  const d = today();
  for (const [k, v] of entries) store.put({ v, d } satisfies Entry, k);
}

async function cachePrune(maxDays: number) {
  const tx = (await db()).transaction("t", "readwrite");
  const req = tx.objectStore("t").openCursor();
  const limit = today() - maxDays;
  req.onsuccess = () => {
    const c = req.result;
    if (!c) return;
    if ((c.value as Entry).d < limit) c.delete();
    c.continue();
  };
}

async function cacheCount(): Promise<number> {
  const store = (await db()).transaction("t").objectStore("t");
  return new Promise((resolve) => {
    const r = store.count();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(0);
  });
}

// ---------------------------------------------------------------------------------------------------------

const fail = (e: unknown, engine: TranslateRequest["engine"] = "google"): Failure => ({
  error: e instanceof EngineError ? { code: e.code, message: e.message, engine } : { code: "network", message: String((e as Error)?.message ?? e), engine },
});

/** Same texts asked for twice at once (two frames, a quick re-scroll) share one request. */
const inflight = new Map<string, Promise<string>>();

async function onTranslate(m: TranslateRequest) {
  const s = await current();
  const engine = m.engine ?? featureEngine(s, m.feature, m.url);
  if (engine === "browser") return fail(new EngineError("setup", "browser"), engine);
  try {
    const expert = isAi(engine) ? expertFor(s, m.url).prompt : "";
    const sk = settingsKey(s, engine, expert);
    const keys = m.texts.map((t) => cacheKey(sk, m.from, m.to, m.html, t));
    const cached = await cacheGet(keys, s.cacheDays);
    const results: string[] = m.texts.map((_, i) => cached[i] ?? "");
    const missing = m.texts.map((_, i) => i).filter((i) => cached[i] === undefined);
    const waiting = missing.filter((i) => inflight.has(keys[i]));
    const todo = missing.filter((i) => !inflight.has(keys[i]));
    // Hold on to the shared requests now: each one leaves the map when it finishes, maybe while we wait for ours.
    const shared = waiting.map((i) => inflight.get(keys[i])!);
    if (todo.length) {
      const p = prepare(s, engine, todo.map((i) => m.texts[i]));
      const run = translate(engine, s, { texts: p.texts, from: m.from, to: m.to, html: m.html, kind: m.kind, title: m.title, terms: p.terms, expert }, fetcher).then(p.restore);
      todo.forEach((i, k) => {
        const one = run.then((r) => r[k] ?? "");
        inflight.set(keys[i], one);
        one.finally(() => inflight.delete(keys[i])).catch(() => {});
      });
      const got = await run;
      todo.forEach((i, k) => (results[i] = got[k] ?? ""));
      cachePut(todo.filter((_, k) => got[k]).map((i) => [keys[i], results[i]])).catch(() => {});
    }
    for (const [k, i] of waiting.entries()) results[i] = await shared[k].catch(() => "");
    return { results, cached: m.texts.length - missing.length };
  } catch (e) {
    return fail(e, engine);
  }
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function fetchImage(src: string): Promise<{ data: string; mime: string }> {
  if (src.startsWith("data:")) {
    const [head, data] = src.split(",", 2);
    return { data, mime: head.slice(5).split(";")[0] || "image/png" };
  }
  const res = await fetch(src, { credentials: "include" });
  if (!res.ok) throw new EngineError("network", `${res.status} ${src}`);
  const blob = await res.blob();
  let mime = blob.type || "image/jpeg";
  let buf = await blob.arrayBuffer();
  // AI services take PNG, JPEG, WebP and GIF; turn anything else (AVIF, SVG…) into PNG.
  if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) {
    const bmp = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0);
    const png = await canvas.convertToBlob({ type: "image/png" });
    buf = await png.arrayBuffer();
    mime = "image/png";
  }
  return { data: toBase64(buf), mime };
}

chrome.runtime.onMessage.addListener((msg: ToWorker, sender, reply) => {
  (async () => {
    const s = await current();
    switch (msg.type) {
      case "translate":
        return onTranslate(msg);
      case "dictionary":
        try {
          return { dict: await dictionary(msg.word, msg.to, fetcher) };
        } catch (e) {
          return fail(e);
        }
      case "image": {
        const engine = featureEngine(s, "images");
        try {
          const img = msg.data && msg.mime ? { data: msg.data, mime: msg.mime } : await fetchImage(msg.src);
          return { blocks: await translateImage(engine, s, img, msg.to, fetcher) };
        } catch (e) {
          return fail(e, engine);
        }
      }
      case "fetchBytes": {
        try {
          const res = await fetch(msg.url, { credentials: "include" });
          if (!res.ok) return { error: `${res.status}` };
          return { data: toBase64(await res.arrayBuffer()), type: res.headers.get("content-type") ?? "" };
        } catch (e) {
          return { error: String((e as Error).message ?? e) };
        }
      }
      case "openDocs":
        await chrome.tabs.create({ url: chrome.runtime.getURL(`docs.html${msg.url ? `?url=${encodeURIComponent(msg.url)}` : ""}`), index: sender.tab ? sender.tab.index + 1 : undefined });
        return {};
      case "openOptions":
        await chrome.tabs.create({ url: chrome.runtime.getURL(`options.html${msg.hash ? `#${msg.hash}` : ""}`) });
        return {};
      case "models":
        try {
          return { models: await listModels(msg.engine, msg.config, fetcher) };
        } catch (e) {
          return fail(e, msg.engine);
        }
      case "clearCache": {
        const tx = (await db()).transaction("t", "readwrite");
        tx.objectStore("t").clear();
        await new Promise((r) => (tx.oncomplete = r));
        return { count: 0 };
      }
      case "cacheSize":
        return { count: await cacheCount() };
      case "icon":
        if (msg.dark !== dark) {
          dark = msg.dark;
          chrome.storage.session?.set({ dark }).catch(() => {});
          void setIcon("idle");
        }
        if (sender.tab?.id !== undefined && sender.frameId === 0) {
          await setIcon(msg.state, sender.tab.id);
          await setTranslated(sender.tab.id, msg.state !== "idle", sender.tab.active);
        }
        return {};
    }
  })().then(reply, (e) => reply(fail(e)));
  return true;
});

// ---------------------------------------------------------------------------------------------------------
// Toolbar icon: grey until the page is translated; a grey ring on pages Couplet can't run on.

/** Whether the browser was last seen in dark mode (the worker can't ask; pages tell it). Kept across restarts. */
let dark = false;
chrome.storage.session?.get("dark").then((r) => (dark = !!r.dark)).catch(() => {});

async function setIcon(state: IconState, tabId?: number) {
  await chrome.action.setIcon({ imageData: iconImages(state, dark), ...(tabId === undefined ? {} : { tabId }) }).catch(() => {});
}

/**
 * Pages the content script can't reach: the browser's own pages and the extension stores. Without the "tabs"
 * permission the worker sees no URL for the browser's own pages, so a missing URL counts as one of them.
 */
const blockedUrl = (url: string | undefined) =>
  !url || !/^(https?|file):/.test(url) || /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)/.test(url);

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  // A new page starts grey; the content script colours it once it translates.
  if (info.status === "loading") {
    void setIcon(blockedUrl(tab.url) ? "blocked" : "idle", tabId);
    void setTranslated(tabId, false, tab.active);
  }
});

// ---------------------------------------------------------------------------------------------------------
// "Don't translate this" in the context menu, only while the tab in front is translated. Menus are the same in
// every tab, so it is shown or hidden as tabs and windows come to the front. Kept across worker restarts.

const translatedTabs = new Set<number>();
const restored = chrome.storage.session
  ?.get("translatedTabs")
  .then((r) => (r.translatedTabs as number[] | undefined)?.forEach((id) => translatedTabs.add(id)))
  .catch(() => {});

async function setTranslated(tabId: number, on: boolean, front: boolean | undefined) {
  await restored;
  if (on === translatedTabs.has(tabId)) {
    if (front) showExclude(on);
    return;
  }
  if (on) translatedTabs.add(tabId);
  else translatedTabs.delete(tabId);
  chrome.storage.session?.set({ translatedTabs: [...translatedTabs] }).catch(() => {});
  if (front) showExclude(on);
}

const showExclude = (on: boolean) => chrome.contextMenus.update("exclude", { visible: on }).catch(() => {});

async function frontTab() {
  await restored;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  showExclude(tab?.id !== undefined && translatedTabs.has(tab.id));
}

chrome.tabs.onActivated.addListener(() => void frontTab());
chrome.windows.onFocusChanged.addListener((w) => w !== chrome.windows.WINDOW_ID_NONE && void frontTab());
chrome.tabs.onRemoved.addListener((tabId) => void setTranslated(tabId, false, false));

// ---------------------------------------------------------------------------------------------------------
// Context menu and shortcuts

const send = (tabId: number | undefined, m: ToTab, frameId?: number) => {
  if (tabId === undefined || tabId < 0) return;
  chrome.tabs.sendMessage(tabId, m, frameId === undefined ? {} : { frameId }).catch(() => {});
};

async function menus(s: Settings) {
  const t = strings[uiLang(s)];
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: "page", title: t.menuPage, contexts: ["page", "frame", "link"] });
  chrome.contextMenus.create({ id: "selection", title: t.menuSelection, contexts: ["selection"] });
  chrome.contextMenus.create({ id: "image", title: t.menuImage, contexts: ["image"] });
  chrome.contextMenus.create({ id: "exclude", title: t.menuExclude, contexts: ["page", "frame", "link"], visible: false });
  chrome.contextMenus.create({ id: "docs", title: t.menuDocs, contexts: ["action"] });
  chrome.contextMenus.create({ id: "pdf", title: t.menuPdf, contexts: ["page", "link"], targetUrlPatterns: ["*://*/*.pdf", "*://*/*.pdf?*", "file:///*.pdf"], documentUrlPatterns: ["*://*/*.pdf", "*://*/*.pdf?*", "file:///*.pdf"] });
  await frontTab();
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const id = info.menuItemId;
  if (id === "page") send(tab?.id, { type: "toggle" });
  else if (id === "selection") send(tab?.id, { type: "selection", text: info.selectionText ?? "" }, info.frameId);
  else if (id === "image" && info.srcUrl) send(tab?.id, { type: "image", src: info.srcUrl }, info.frameId);
  else if (id === "exclude") send(tab?.id, { type: "exclude" }, info.frameId ?? 0);
  else if (id === "docs") chrome.tabs.create({ url: chrome.runtime.getURL("docs.html") });
  else if (id === "pdf") {
    const url = info.linkUrl ?? info.pageUrl ?? tab?.url;
    chrome.tabs.create({ url: chrome.runtime.getURL(`docs.html${url ? `?url=${encodeURIComponent(url)}` : ""}`) });
  }
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "toggle-page") send(tab?.id, { type: "toggle" });
  else if (command === "translate-whole") send(tab?.id, { type: "translatePage", whole: true });
  else if (command === "toggle-mode") send(tab?.id, { type: "toggleMode" });
  else if (command === "translate-images") send(tab?.id, { type: "images" });
});

chrome.runtime.onInstalled.addListener(async (d) => {
  void setIcon("idle");
  const s = await current();
  await menus(s);
  if (d.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("options.html#welcome") });
});
chrome.runtime.onStartup.addListener(async () => {
  void setIcon("idle");
  const s = await current();
  await menus(s);
  if (s.cacheDays) cachePrune(s.cacheDays).catch(() => {});
});
