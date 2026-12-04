/**
 * The service worker: puts the active profile into Chrome's proxy settings, answers proxy logins, keeps
 * subscribed lists and PAC addresses up to date, and shows on the toolbar icon where the current tab goes.
 *
 * It also notes, in memory only, which hosts each tab's page requests and which of those requests fail, and how
 * many requests each rule decides, for the popup and the options page.
 *
 * Listeners are registered at the top level so Chrome can wake the worker for them.
 */
import { answerOf, hostOf, route, toPac, type Plan } from "./core/engine";
import { DIRECT, findProfile, initialState, SYSTEM, type FixedProfile, type Profile, type State } from "./core/model";
import { countHit, failureOf, freshLog, hostOfUrl, noteFailure, noteRequest, tabKey, type Hits, type TabLog } from "./core/traffic";
import { GREY, iconImages, type Look } from "./icon";
import { addError, inExtension, loadHits, loadState, loadTemp, onSession, onStored, planFor, refreshAll, saveState, sessionGet, sessionRemove, sessionSet } from "./store";

const ALARM = "refresh";

/** The state and switch plan last applied, for the toolbar icon. Rebuilt when the worker wakes up. */
let current: { state: State; plan: Plan | null } | null = null;

async function ensureCurrent() {
  if (!current) {
    const state = await loadState();
    current = { state, plan: await planFor(state, state.active, await loadTemp()) };
  }
  return current;
}

/* ---------- Applying ---------- */

function proxyValue(state: State, plan: Plan | null): chrome.proxy.ProxyConfig {
  const p = findProfile(state, state.active);
  if (state.active === DIRECT) return { mode: "direct" };
  if (!p) return { mode: "system" };
  if (p.kind === "fixed") {
    return {
      mode: "fixed_servers",
      rules: { singleProxy: { scheme: p.scheme, host: p.host.replace(/^\[|\]$/g, ""), port: p.port }, bypassList: p.bypass.filter((b) => b.trim()) },
    };
  }
  if (p.kind === "pac") {
    if (p.source === "url") return { mode: "pac_script", pacScript: { url: p.url, mandatory: false } };
    return { mode: "pac_script", pacScript: { data: p.script, mandatory: false } };
  }
  return { mode: "pac_script", pacScript: { data: toPac(plan!), mandatory: false } };
}

async function apply() {
  const state = await loadState();
  const plan = await planFor(state, state.active, await loadTemp());
  current = { state, plan };
  await chrome.proxy.settings.set({ value: proxyValue(state, plan), scope: "regular" });
  await scheduleRefresh(state);
  await paintAll();
}

/** Several storage writes in a row (an import, a list update) apply once. */
let timer: ReturnType<typeof setTimeout> | undefined;
function applySoon() {
  clearTimeout(timer);
  timer = setTimeout(() => apply().catch((e) => console.error("apply", e)), 150);
}

async function scheduleRefresh(state: State) {
  const minutes = state.options.refreshHours * 60;
  const old = await chrome.alarms.get(ALARM);
  if (!minutes) {
    if (old) await chrome.alarms.clear(ALARM);
    return;
  }
  // Checked every hour at most; refreshAll skips what isn't due yet.
  const period = Math.min(minutes, 60);
  if (old?.periodInMinutes !== period) await chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: period });
}

/* ---------- Toolbar icon ---------- */

/** Where requests to a URL end up: a fixed proxy, a PAC profile, or DIRECT. */
function destination(state: State, plan: Plan | null, url: string): Profile | typeof DIRECT {
  const p = findProfile(state, state.active);
  if (!p) return DIRECT;
  if (p.kind !== "switch" || !plan) return p;
  if (!/^(https?|wss?|ftp):/.test(url)) return DIRECT;
  const d = route(plan, url, hostOf(url));
  if (d.answer === "DIRECT") return DIRECT;
  if (d.answer === "PAC") return findProfile(state, d.path[d.path.length - 1].profile) ?? DIRECT;
  return state.profiles.find((q): q is FixedProfile => q.kind === "fixed" && answerOf(q) === d.answer) ?? DIRECT;
}

/** The brand coin, for when the icon isn't coloured by state. */
const PLAIN: Look = { kind: "proxy", color: "#2b7de9" };

/** How the toolbar icon looks for a tab showing `url` (see icon.ts). */
function lookOf(state: State, plan: Plan | null, url: string, error: boolean): Look {
  if (!state.options.badge) return PLAIN;
  const active = findProfile(state, state.active);
  if (state.active === DIRECT) return { kind: "direct", color: GREY, error };
  if (!active) return { kind: "system", color: GREY, error };
  const to = destination(state, plan, url);
  const color = to === DIRECT ? GREY : to.color;
  if (active.kind === "switch") return { kind: "auto", color, ring: active.color, error };
  return { kind: "proxy", color, error };
}

/** Whether a request from the tab's current page couldn't reach the proxy. */
const proxyFailed = (log: TabLog | null | undefined) => !!log && Object.values(log.hosts).some((h) => h.error && failureOf(h.error) === "proxy");

async function paint(tabId: number | undefined, url: string) {
  const { state, plan } = await ensureCurrent();
  const name = (id: string) => (id === DIRECT ? "Direct" : id === SYSTEM ? "System" : findProfile(state, id)?.name ?? "System");
  const to = destination(state, plan, url);
  const title = `${chrome.runtime.getManifest().short_name ?? "Veer"}: ${name(state.active)}${typeof to !== "string" && to.id !== state.active ? ` → ${to.name}` : ""}`;
  const error = tabId !== undefined && proxyFailed(logs.get(tabId));
  const target = tabId === undefined ? {} : { tabId };
  await chrome.action.setIcon({ ...target, imageData: iconImages(lookOf(state, plan, url, error)) });
  // Earlier versions showed the profile's first letter here.
  await chrome.action.setBadgeText({ ...target, text: "" });
  await chrome.action.setTitle({ ...target, title });
}

async function paintAll() {
  await paint(undefined, "");
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => (t.id === undefined ? null : paint(t.id, t.url ?? "").catch(() => {}))));
}

/** Paints a tab again with its current address (after a proxy failure shows up or clears). */
async function repaint(tabId: number) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab) await paint(tabId, tab.url ?? "");
}

/* ---------- Proxy logins ---------- */

/** Requests already given a login once: a second challenge means the login was wrong, so Chrome asks the user. */
const answered = new Set<string>();

function credentialsFor(state: State, host: string, port: number): FixedProfile | undefined {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return state.profiles.find(
    (p): p is FixedProfile => p.kind === "fixed" && !!p.username && p.host.toLowerCase().replace(/^\[|\]$/g, "") === h && p.port === port,
  );
}

/* ---------- What tabs request ---------- */

// Kept in memory while the worker runs and written to chrome.storage.session shortly after each change, so the
// popup can read it and a restarted worker can carry on. Events are handled one at a time, in order.
const logs = new Map<number, TabLog>();
let hits: Hits | null = null;
const dirty = new Set<number>();
let hitsDirty = false;
let queue = Promise.resolve();
let flushTimer: ReturnType<typeof setTimeout> | undefined;

function later(f: () => Promise<void> | void) {
  queue = queue.then(f).catch((e) => console.error("log", e));
}

async function logOf(tabId: number): Promise<TabLog | null> {
  let log = logs.get(tabId);
  if (!log) {
    const stored = await sessionGet<TabLog>(tabKey(tabId));
    if (!stored) return null;
    log = stored;
    logs.set(tabId, log);
  }
  return log;
}

function flushSoon() {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => later(flush), 400);
}

async function flush() {
  const items: Record<string, unknown> = {};
  for (const id of dirty) {
    const log = logs.get(id);
    if (log) items[tabKey(id)] = log;
  }
  if (hitsDirty && hits) items.hits = hits;
  dirty.clear();
  hitsDirty = false;
  if (Object.keys(items).length) await sessionSet(items);
}

function onRequest(d: chrome.webRequest.OnBeforeRequestDetails): undefined {
  const host = d.tabId < 0 ? "" : hostOfUrl(d.url);
  if (!host) return undefined;
  later(async () => {
    let log = d.type === "main_frame" ? null : await logOf(d.tabId);
    if (d.type === "main_frame" && proxyFailed(logs.get(d.tabId))) later(() => repaint(d.tabId));
    if (!log) {
      // A new page, or a tab whose page started before the extension did.
      log = freshLog(d.type === "main_frame" ? d.url : "");
      logs.set(d.tabId, log);
    }
    if (noteRequest(log, d.url)) dirty.add(d.tabId);
    const { plan } = await ensureCurrent();
    if (plan) {
      hits ??= await loadHits();
      countHit(hits, route(plan, d.url, host));
      hitsDirty = true;
    }
    flushSoon();
  });
  return undefined;
}

function onFailure(d: chrome.webRequest.OnErrorOccurredDetails) {
  if (d.tabId < 0) return;
  later(async () => {
    const log = await logOf(d.tabId);
    if (log && noteFailure(log, d.url, d.error)) {
      dirty.add(d.tabId);
      flushSoon();
      if (failureOf(d.error) === "proxy") await repaint(d.tabId);
    }
  });
}

/* ---------- Listeners ---------- */

if (inExtension) {
  chrome.runtime.onInstalled.addListener(async () => {
    const stored = await chrome.storage.local.get("state");
    if (!stored.state) await saveState(initialState());
    await apply();
  });
  chrome.runtime.onStartup.addListener(() => {
    apply().catch(() => {});
    refreshAll().catch(() => {});
  });

  onStored((keys) => {
    if (keys.some((k) => k === "state" || k.startsWith("list:"))) applySoon();
  });
  onSession((keys) => {
    if (keys.includes("temp")) applySoon();
  });

  chrome.webRequest.onBeforeRequest.addListener(onRequest, { urls: ["<all_urls>"] });
  chrome.webRequest.onErrorOccurred.addListener(onFailure, { urls: ["<all_urls>"] });
  chrome.tabs.onRemoved.addListener((tabId) => {
    later(async () => {
      logs.delete(tabId);
      dirty.delete(tabId);
      await sessionRemove([tabKey(tabId)]);
    });
  });

  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) refreshAll().catch(() => {});
  });

  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.url || info.status === "loading") paint(tabId, tab.url ?? "").catch(() => {});
  });

  chrome.proxy.onProxyError.addListener((e) => {
    addError({ at: Date.now(), error: e.error, details: e.details }).catch(() => {});
  });

  chrome.webRequest.onAuthRequired.addListener(
    (details, callback) => {
      const done = callback as (r: chrome.webRequest.BlockingResponse) => void;
      if (!details.isProxy || !details.challenger || answered.has(details.requestId)) {
        done({});
        return undefined;
      }
      loadState()
        .then((state) => {
          const p = credentialsFor(state, details.challenger!.host, details.challenger!.port);
          if (!p) return done({});
          answered.add(details.requestId);
          done({ authCredentials: { username: p.username, password: p.password } });
        })
        .catch(() => done({}));
      return undefined;
    },
    { urls: ["<all_urls>"] },
    ["asyncBlocking"],
  );
  const forget = (d: { requestId: string }) => answered.delete(d.requestId);
  chrome.webRequest.onCompleted.addListener(forget, { urls: ["<all_urls>"] });
  chrome.webRequest.onErrorOccurred.addListener(forget, { urls: ["<all_urls>"] });

  // Pages can ask for an update right away (the "update now" buttons write through store.ts themselves;
  // this is for the popup, which closes before a long fetch would finish).
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    // Pages clear a tab's list here, so a write from this worker can't bring it back.
    if (msg?.type === "clearTab" && typeof msg.tabId === "number") {
      later(async () => {
        logs.set(msg.tabId, { page: logs.get(msg.tabId)?.page ?? "", hosts: {} });
        dirty.add(msg.tabId);
        await flush();
      });
      queue.then(() => reply({ ok: true }));
      return true;
    }
    if (msg?.type === "refreshAll") {
      refreshAll(true).then(
        () => reply({ ok: true }),
        (e) => reply({ ok: false, error: String(e) }),
      );
      return true;
    }
    return false;
  });
}
