/**
 * Reading and writing what the extension keeps, shared by the service worker, the popup and the options page.
 *
 * chrome.storage.local holds:
 * - "state": the State (profiles, lists, options, the active profile)
 * - "list:<id>": the text of each rule list, apart from the state because it can be megabytes
 * chrome.storage.session (memory only, cleared when the browser closes) holds:
 * - "errors": the last proxy errors Chrome reported
 * - "temp": temporary rules (TempRules)
 * - "hits": how many requests each rule decided (Hits)
 * - "tab:<id>": the hosts each tab's page requested (TabLog)
 *
 * Opened from the dev server (no chrome.* APIs) the same keys live in localStorage, so the pages can be worked on.
 */
import { compile, type Entry, type ListEntries, type Plan } from "./core/engine";
import { parseList, type Parsed } from "./core/lists";
import { DIRECT, findProfile, listTextKey, normalise, SYSTEM, type PacProfile, type RuleList, type State } from "./core/model";
import { tabKey, withTemp, type Hits, type TabLog, type TempRules } from "./core/traffic";

export const inExtension = typeof chrome !== "undefined" && !!chrome.runtime?.id;

/* ---------- Raw storage ---------- */

const DEV_PREFIX = "veer.";
const devListeners = new Set<(keys: string[]) => void>();

async function get<T>(key: string): Promise<T | undefined> {
  if (inExtension) return (await chrome.storage.local.get(key))[key] as T | undefined;
  const raw = localStorage.getItem(DEV_PREFIX + key);
  return raw === null ? undefined : (JSON.parse(raw) as T);
}

async function getMany(keys: string[]): Promise<Record<string, unknown>> {
  if (!keys.length) return {};
  if (inExtension) return chrome.storage.local.get(keys);
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = await get(k);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

async function set(items: Record<string, unknown>) {
  if (inExtension) return chrome.storage.local.set(items);
  for (const [k, v] of Object.entries(items)) localStorage.setItem(DEV_PREFIX + k, JSON.stringify(v));
  devListeners.forEach((f) => f(Object.keys(items)));
}

async function remove(keys: string[]) {
  if (inExtension) return chrome.storage.local.remove(keys);
  for (const k of keys) localStorage.removeItem(DEV_PREFIX + k);
  devListeners.forEach((f) => f(keys));
}

/** Calls `f` with the changed keys whenever stored data changes (in any page of the extension). */
export function onStored(f: (keys: string[]) => void): () => void {
  if (!inExtension) {
    devListeners.add(f);
    return () => devListeners.delete(f);
  }
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local") f(Object.keys(changes));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

/* ---------- Memory-only storage ---------- */

// Opened from the dev server, the session keys live in sessionStorage.
const SESSION_PREFIX = "veer.session.";
const devSessionListeners = new Set<(keys: string[]) => void>();

export async function sessionGet<T>(key: string): Promise<T | undefined> {
  if (inExtension) {
    try {
      return (await chrome.storage.session.get(key))[key] as T | undefined;
    } catch {
      return undefined;
    }
  }
  const raw = sessionStorage.getItem(SESSION_PREFIX + key);
  return raw === null ? undefined : (JSON.parse(raw) as T);
}

export async function sessionSet(items: Record<string, unknown>) {
  if (inExtension) return chrome.storage.session.set(items);
  for (const [k, v] of Object.entries(items)) sessionStorage.setItem(SESSION_PREFIX + k, JSON.stringify(v));
  devSessionListeners.forEach((f) => f(Object.keys(items)));
}

export async function sessionRemove(keys: string[]) {
  if (inExtension) return chrome.storage.session.remove(keys);
  for (const k of keys) sessionStorage.removeItem(SESSION_PREFIX + k);
  devSessionListeners.forEach((f) => f(keys));
}

/** Like onStored, for the memory-only keys. */
export function onSession(f: (keys: string[]) => void): () => void {
  if (!inExtension) {
    devSessionListeners.add(f);
    return () => devSessionListeners.delete(f);
  }
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "session") f(Object.keys(changes));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export const loadTemp = async () => (await sessionGet<TempRules>("temp")) ?? {};
export const saveTemp = (temp: TempRules) => sessionSet({ temp });

/** Reads the latest temporary rules, changes them and saves them. */
export async function mutateTemp(change: (t: TempRules) => TempRules | void) {
  const t = await loadTemp();
  await saveTemp(change(t) ?? t);
}

export const loadHits = async () => (await sessionGet<Hits>("hits")) ?? {};
export const loadTabLog = (tabId: number) => sessionGet<TabLog>(tabKey(tabId));
export const clearTabLog = (tabId: number) => sessionRemove([tabKey(tabId)]);

/* ---------- State ---------- */

export async function loadState(): Promise<State> {
  return normalise(await get<State>("state"));
}

export const saveState = (state: State) => set({ state });

/** Reads the latest state, changes it and saves it, so edits from two places don't undo each other. */
export async function mutate(change: (s: State) => State | void): Promise<State> {
  const s = await loadState();
  const next = change(s) ?? s;
  await saveState(next);
  return next;
}

export async function loadText(listId: string): Promise<string> {
  return (await get<string>(listTextKey(listId))) ?? "";
}

export async function loadTexts(ids: string[]): Promise<Record<string, string>> {
  const raw = await getMany(ids.map(listTextKey));
  const out: Record<string, string> = {};
  for (const id of ids) out[id] = (raw[listTextKey(id)] as string) ?? "";
  return out;
}

export const saveText = (listId: string, text: string) => set({ [listTextKey(listId)]: text });
export const removeTexts = (ids: string[]) => remove(ids.map(listTextKey));

/** Replaces everything: a restored backup. */
export async function replaceAll(state: State, texts: Record<string, string>) {
  const old = await loadState();
  const gone = old.lists.map((l) => l.id).filter((id) => !(id in texts));
  if (gone.length) await removeTexts(gone);
  const items: Record<string, unknown> = { state };
  for (const [id, text] of Object.entries(texts)) items[listTextKey(id)] = text;
  await set(items);
}

/* ---------- Proxy errors ---------- */

export type ProxyError = { at: number; error: string; details: string };

export const loadErrors = async () => (await sessionGet<ProxyError[]>("errors")) ?? [];

export async function addError(e: ProxyError) {
  const errors = [e, ...(await loadErrors())].slice(0, 20);
  await sessionSet({ errors });
}

export const clearErrors = () => sessionRemove(["errors"]);

/* ---------- Parsed lists and plans ---------- */

/** Parsed lists, kept while the page or worker lives. A list is parsed again when its text changes. */
const parsed = new Map<string, { stamp: string; result: Parsed }>();

const stampOf = (l: RuleList, text: string) => `${l.format}|${l.updatedAt}|${text.length}`;

export function parseCached(l: RuleList, text: string): Parsed {
  const stamp = stampOf(l, text);
  const hit = parsed.get(l.id);
  if (hit && hit.stamp === stamp) return hit.result;
  const result = parseList(text, l.format);
  parsed.set(l.id, { stamp, result });
  return result;
}

/** The entries of every list, read from storage and parsed (or taken from the cache). */
export async function listEntries(state: State): Promise<ListEntries> {
  const texts = await loadTexts(state.lists.map((l) => l.id));
  const out: Record<string, Entry[]> = {};
  for (const l of state.lists) out[l.id] = parseCached(l, texts[l.id]).entries;
  return out;
}

/** The compiled plan for an auto switch profile, temporary rules included (pass `temp` when it is already at hand). */
export async function planFor(state: State, rootId = state.active, temp?: TempRules): Promise<Plan | null> {
  const p = findProfile(state, rootId);
  if (!p || p.kind !== "switch") return null;
  return compile(withTemp(state, temp ?? (await loadTemp())), rootId, await listEntries(state));
}

/* ---------- Updating from the network ---------- */

const TIMEOUT = 30_000;

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const message = (e: unknown) => (e instanceof Error ? (e.name === "TimeoutError" ? "Timed out" : e.message) : String(e));

/**
 * Stores new text for a list (fetched from its address when `text` isn't given) and records what parsing
 * found. On a failed fetch the old text stays in use and the error is kept on the list.
 */
export async function updateList(id: string, text?: string): Promise<{ ok: true; parsed: Parsed } | { ok: false; error: string }> {
  const state = await loadState();
  const list = state.lists.find((l) => l.id === id);
  if (!list) return { ok: false, error: "missing" };
  let body = text;
  if (body === undefined) {
    try {
      body = await fetchText(list.url);
    } catch (e) {
      const error = message(e);
      await mutate((s) => {
        const l = s.lists.find((x) => x.id === id);
        if (l) l.error = error;
      });
      return { ok: false, error };
    }
  }
  const updatedAt = Date.now();
  const result = parseList(body, list.format);
  parsed.set(id, { stamp: stampOf({ ...list, updatedAt }, body), result });
  await saveText(id, body);
  await mutate((s) => {
    const l = s.lists.find((x) => x.id === id);
    if (!l) return;
    Object.assign(l, { updatedAt, error: "", detected: result.format, entries: result.entries.length, skipped: result.skippedCount, policies: result.policies });
  });
  return { ok: true, parsed: result };
}

/** Fetches a PAC profile's script, so the profile also works inside a switch profile. */
export async function updatePac(id: string): Promise<{ ok: boolean; error?: string }> {
  const state = await loadState();
  const p = findProfile(state, id);
  if (!p || p.kind !== "pac" || !p.url) return { ok: false, error: "missing" };
  let fields: Partial<PacProfile>;
  try {
    const script = await fetchText(p.url);
    if (!/FindProxyForURL/.test(script)) throw new Error("No FindProxyForURL in the file");
    fields = { fetched: script, fetchedAt: Date.now(), error: "" };
  } catch (e) {
    fields = { error: message(e) };
  }
  await mutate((s) => {
    const q = findProfile(s, id);
    if (q && q.kind === "pac") Object.assign(q, fields);
  });
  return { ok: !fields.error, error: fields.error };
}

/** Updates every subscribed list and PAC address that is older than the refresh interval (or all, with `force`). */
export async function refreshAll(force = false) {
  const state = await loadState();
  const age = state.options.refreshHours * 3600_000;
  const due = (at: number) => force || (age > 0 && Date.now() - at >= age - 60_000);
  for (const l of state.lists) if (l.url && due(l.updatedAt)) await updateList(l.id);
  for (const p of state.profiles) if (p.kind === "pac" && p.source === "url" && p.url && due(p.fetchedAt)) await updatePac(p.id);
}

export const isBuiltIn = (id: string) => id === DIRECT || id === SYSTEM;
