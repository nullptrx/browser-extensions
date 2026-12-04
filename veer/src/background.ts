/**
 * The service worker: puts the active profile into Chrome's proxy settings, answers proxy logins, keeps
 * subscribed lists and PAC addresses up to date, and shows on the toolbar icon where the current tab goes.
 *
 * Listeners are registered at the top level so Chrome can wake the worker for them.
 */
import { answerOf, hostOf, route, toPac, type Plan } from "./core/engine";
import { DIRECT, findProfile, initialState, SYSTEM, type FixedProfile, type Profile, type State } from "./core/model";
import { addError, inExtension, loadState, onStored, planFor, refreshAll, saveState } from "./store";

const ALARM = "refresh";

/** The state and switch plan last applied, for the badge. Rebuilt when the worker wakes up. */
let current: { state: State; plan: Plan | null } | null = null;

async function ensureCurrent() {
  if (!current) {
    const state = await loadState();
    current = { state, plan: await planFor(state) };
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
  const plan = await planFor(state);
  current = { state, plan };
  await chrome.proxy.settings.set({ value: proxyValue(state, plan), scope: "regular" });
  await scheduleRefresh(state);
  await badgeAll();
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

/* ---------- Badge ---------- */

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

const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? "";

async function badge(tabId: number | undefined, url: string) {
  const { state, plan } = await ensureCurrent();
  const active = state.active === DIRECT ? "Direct" : state.active === SYSTEM ? "System" : findProfile(state, state.active)?.name ?? "System";
  const to = destination(state, plan, url);
  const show = state.options.badge && to !== DIRECT && state.active !== SYSTEM;
  const text = show && typeof to !== "string" ? initial(to.name) : "";
  const title = `${chrome.runtime.getManifest().short_name ?? "Veer"}: ${active}${typeof to !== "string" && to.id !== state.active ? ` → ${to.name}` : ""}`;
  const target = tabId === undefined ? {} : { tabId };
  await chrome.action.setBadgeText({ ...target, text });
  if (typeof to !== "string") {
    await chrome.action.setBadgeBackgroundColor({ ...target, color: to.color });
    await chrome.action.setBadgeTextColor({ ...target, color: "#ffffff" });
  }
  await chrome.action.setTitle({ ...target, title });
}

async function badgeAll() {
  await badge(undefined, "");
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => (t.id === undefined ? null : badge(t.id, t.url ?? "").catch(() => {}))));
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

  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === ALARM) refreshAll().catch(() => {});
  });

  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.url || info.status === "loading") badge(tabId, tab.url ?? "").catch(() => {});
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
