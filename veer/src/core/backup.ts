/**
 * Backups: this extension's own file, and SwitchyOmega / ZeroOmega backups (OmegaOptions.bak,
 * ZeroOmegaOptions-….bak), read according to SwitchyOmega's omega-pac and omega-target sources.
 */
import { bypassEntry, entryOf } from "./engine";
import { omegaCondition } from "./lists";
import {
  COLORS,
  DEFAULT_OPTIONS,
  DIRECT,
  SYSTEM,
  newId,
  normalise,
  type ConditionType,
  type FixedProfile,
  type ListFormat,
  type PacProfile,
  type Profile,
  type Rule,
  type RuleList,
  type Scheme,
  type State,
  type SwitchProfile,
} from "./model";

/** A backup: the state, and the text of every list (lists can be long, so they are kept apart in storage). */
export type Backup = { format: "veer-backup"; version: 1; exported: string; state: State; texts: Record<string, string> };

export function toBackup(state: State, texts: Record<string, string>): Backup {
  return { format: "veer-backup", version: 1, exported: new Date().toISOString(), state, texts };
}

/** What reading a file gave: something to add or to replace with, and notes about what didn't carry over. */
export type Imported = { from: "veer" | "switchyomega"; state: State; texts: Record<string, string>; notes: Note[] };
export type Note =
  | { kind: "condition"; profile: string; type: string; count: number }
  | { kind: "perScheme"; profile: string }
  | { kind: "keyword"; profile: string; count: number }
  | { kind: "virtual"; profile: string }
  | { kind: "pacFile"; profile: string }
  | { kind: "missing"; profile: string; target: string };

export type ReadProblem = "notJson" | "unknown" | "schema";

export function readBackup(text: string): Imported | { problem: ReadProblem } {
  let data: unknown;
  const t = text.trim().replace(/^﻿/, "");
  try {
    // SwitchyOmega also accepts its options as Base64 text.
    data = JSON.parse(t.startsWith("{") ? t : new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s+/g, "")), (c) => c.charCodeAt(0))));
  } catch {
    return { problem: "notJson" };
  }
  if (!data || typeof data !== "object") return { problem: "unknown" };
  const o = data as Record<string, unknown>;
  if (o.format === "veer-backup") {
    const texts = o.texts && typeof o.texts === "object" ? (o.texts as Record<string, string>) : {};
    return { from: "veer", state: normalise(o.state as State), texts, notes: [] };
  }
  if ("schemaVersion" in o || Object.keys(o).some((k) => k.startsWith("+"))) {
    if (o.schemaVersion !== undefined && o.schemaVersion !== 2) return { problem: "schema" };
    return fromSwitchyOmega(o);
  }
  return { problem: "unknown" };
}

/* ---------- SwitchyOmega ---------- */

type OmegaProxy = { scheme?: string; host?: string; port?: number | string };
type OmegaCondition = { conditionType: string; pattern?: string; ip?: string; prefixLength?: number };
type OmegaProfile = {
  name: string;
  profileType: string;
  color?: string;
  fallbackProxy?: OmegaProxy;
  proxyForHttp?: OmegaProxy;
  proxyForHttps?: OmegaProxy;
  proxyForFtp?: OmegaProxy;
  bypassList?: OmegaCondition[];
  auth?: Record<string, { username?: string; password?: string } | undefined>;
  rules?: { condition: OmegaCondition; profileName: string; note?: string }[];
  defaultProfileName?: string;
  matchProfileName?: string;
  pacUrl?: string;
  pacScript?: string;
  format?: string;
  sourceUrl?: string;
  ruleList?: string;
};

const SCHEMES: Scheme[] = ["http", "https", "socks4", "socks5"];

/** An Omega condition as a rule of ours: the same meaning where one exists, else null with why. */
function ruleOf(c: OmegaCondition, target: string, note: string): { rules: Rule[]; skip?: string; keyword?: boolean } {
  const make = (type: ConditionType, pattern: string): Rule => ({ id: newId(), on: true, type, pattern, target, note });
  const pattern = c.pattern ?? "";
  switch (c.conditionType) {
    case "HostWildcardCondition":
      // A "|" separates alternatives; each is a host rule with SwitchyOmega's own wildcard meaning.
      return { rules: pattern.split("|").map((p) => p.trim()).filter(Boolean).map((p) => make("host", p)) };
    case "UrlWildcardCondition":
      return { rules: pattern.split("|").map((p) => p.trim()).filter(Boolean).map((p) => make("url", p)) };
    case "HostRegexCondition":
      return { rules: [make("hostRegex", pattern)] };
    case "UrlRegexCondition":
      return { rules: [make("urlRegex", pattern)] };
    case "KeywordCondition": {
      // Only http addresses, as in SwitchyOmega; written out as the regular expression that means that.
      const e = omegaCondition("KeywordCondition", pattern);
      return typeof e === "string" || !e.length ? { rules: [], skip: c.conditionType } : { rules: [make("urlRegex", e[0].v)], keyword: true };
    }
    case "IpCondition":
      return c.ip ? { rules: [make("ip", `${c.ip.replace(/^\[|\]$/g, "")}/${c.prefixLength ?? (c.ip.includes(":") ? 128 : 32)}`)] } : { rules: [], skip: c.conditionType };
    case "BypassCondition": {
      const e = bypassEntry(pattern);
      if (!e) return { rules: [], skip: c.conditionType };
      const r =
        e.t === "cidr" ? make("ip", e.v) : e.t === "exact" ? make("host", e.v) : e.t === "subs" ? make("host", `**.${e.v}`) : e.t === "suffix" ? make("domain", e.v) : make("hostRegex", e.v);
      return { rules: [r] };
    }
    case "TrueCondition":
      return { rules: [make("hostRegex", "^")] };
    case "FalseCondition": {
      const r = make("host", pattern || "-");
      r.on = false;
      return { rules: [r] };
    }
    default:
      return { rules: [], skip: c.conditionType };
  }
}

function fromSwitchyOmega(o: Record<string, unknown>): Imported {
  const notes: Note[] = [];
  const omega = Object.entries(o)
    .filter(([k, v]) => k.startsWith("+") && v && typeof v === "object")
    .map(([k, v]) => ({ name: k.slice(1), ...(v as Omega) }));
  type Omega = Omit<OmegaProfile, "name">;
  const byName = new Map(omega.map((p) => [p.name, p as OmegaProfile]));
  const ids = new Map<string, string>([
    ["direct", DIRECT],
    ["system", SYSTEM],
  ]);
  for (const p of omega) if (!ids.has(p.name)) ids.set(p.name, newId());
  const ref = (name: string | undefined, from: string) => {
    const n = name ?? "direct";
    const id = ids.get(n);
    if (!id) {
      notes.push({ kind: "missing", profile: from, target: n });
      return DIRECT;
    }
    return id;
  };

  const lists: RuleList[] = [];
  const texts: Record<string, string> = {};
  /** The list made from a RuleListProfile, made once. */
  const listOf = new Map<string, string>();
  function listFor(p: OmegaProfile): string {
    let id = listOf.get(p.name);
    if (id) return id;
    id = newId();
    listOf.set(p.name, id);
    const format: ListFormat = /autoproxy/i.test(p.format ?? "") ? "autoproxy" : /switchy/i.test(p.format ?? "") ? "switchy" : "auto";
    const name = p.name.startsWith("__ruleListOf_") ? p.name.slice("__ruleListOf_".length) : p.name;
    lists.push({ id, name, url: p.sourceUrl ?? "", format, detected: "", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: [] });
    texts[id] = p.ruleList ?? "";
    return id;
  }
  const isRuleList = (name: string | undefined) => !!name && /RuleListProfile$/.test(byName.get(name)?.profileType ?? "");
  const listRule = (p: OmegaProfile, note: string): Rule => ({
    id: newId(),
    on: true,
    type: "list",
    list: listFor(p),
    target: ref(p.matchProfileName, p.name),
    policies: {},
    exceptions: ref(p.defaultProfileName, p.name),
    note,
  });

  // A rule list that is only a switch profile's default (how SwitchyOmega's UI attaches one, as
  // "__ruleListOf_<name>") is folded into that switch profile instead of becoming a profile of its own.
  const folded = new Set<string>();
  const refCount = new Map<string, number>();
  const count = (n?: string) => n && refCount.set(n, (refCount.get(n) ?? 0) + 1);
  for (const p of omega) {
    count(p.defaultProfileName);
    count(p.matchProfileName);
    for (const r of p.rules ?? []) count(r.profileName);
  }
  const startup = typeof o["-startupProfileName"] === "string" ? (o["-startupProfileName"] as string) : "";
  count(startup);

  const profiles: Profile[] = [];
  omega.forEach((p, i) => {
    const id = ids.get(p.name)!;
    const color = typeof p.color === "string" && /^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : COLORS[i % COLORS.length];
    const base = { id, name: p.name, color };
    const type = p.profileType;
    if (type === "FixedProfile") {
      const proxy = p.fallbackProxy ?? p.proxyForHttps ?? p.proxyForHttp ?? p.proxyForFtp ?? {};
      if ((["proxyForHttp", "proxyForHttps", "proxyForFtp"] as const).some((k) => p[k] && JSON.stringify(p[k]) !== JSON.stringify(proxy))) notes.push({ kind: "perScheme", profile: p.name });
      const scheme = (SCHEMES as string[]).includes(proxy.scheme ?? "http") ? ((proxy.scheme ?? "http") as Scheme) : "http";
      const auth = p.auth?.fallbackProxy ?? p.auth?.all ?? p.auth?.proxyForHttps ?? p.auth?.proxyForHttp;
      const fixed: FixedProfile = {
        ...base,
        kind: "fixed",
        scheme,
        host: proxy.host ?? "",
        port: Number(proxy.port) || 8080,
        username: auth?.username ?? "",
        password: auth?.password ?? "",
        bypass: (p.bypassList ?? []).map((b) => b.pattern ?? "").filter(Boolean),
      };
      profiles.push(fixed);
    } else if (type === "PacProfile" || type === "AutoDetectProfile") {
      const url = p.pacUrl ?? "";
      if (url.startsWith("file:")) notes.push({ kind: "pacFile", profile: p.name });
      const pac: PacProfile = { ...base, kind: "pac", source: url ? "url" : "script", url, script: p.pacScript ?? "", fetched: "", fetchedAt: 0, error: "" };
      profiles.push(pac);
    } else if (type === "SwitchProfile" || type === "VirtualProfile") {
      if (type === "VirtualProfile") notes.push({ kind: "virtual", profile: p.name });
      const rules: Rule[] = [];
      const skipped = new Map<string, number>();
      let keywords = 0;
      for (const r of p.rules ?? []) {
        // A rule that sends traffic to a rule list profile goes there in our model too: to its switch profile.
        const target = ref(r.profileName, p.name);
        const got = ruleOf(r.condition ?? { conditionType: "" }, target, r.note ?? "");
        if (got.skip) skipped.set(got.skip, (skipped.get(got.skip) ?? 0) + 1);
        if (got.keyword) keywords++;
        rules.push(...got.rules);
      }
      for (const [t, n] of skipped) notes.push({ kind: "condition", profile: p.name, type: t, count: n });
      if (keywords) notes.push({ kind: "keyword", profile: p.name, count: keywords });
      let fallback = ref(p.defaultProfileName, p.name);
      const dflt = p.defaultProfileName;
      if (dflt && isRuleList(dflt) && refCount.get(dflt) === 1) {
        const rl = byName.get(dflt)!;
        rules.push(listRule(rl, ""));
        fallback = ref(rl.defaultProfileName, rl.name);
        folded.add(dflt);
      }
      const sw: SwitchProfile = { ...base, kind: "switch", rules, fallback };
      profiles.push(sw);
    }
  });
  // Rule list profiles used anywhere else become a switch profile with the one list rule.
  for (const p of omega) {
    if (!isRuleList(p.name) || folded.has(p.name)) continue;
    const id = ids.get(p.name)!;
    const name = p.name.startsWith("__ruleListOf_") ? p.name.slice("__ruleListOf_".length) : p.name;
    profiles.push({ id, name, color: p.color ?? COLORS[1], kind: "switch", rules: [listRule(p, "")], fallback: ref(p.defaultProfileName, p.name) });
  }
  // Folded rule list profiles leave no profile behind; anything still pointing at them can't exist (count was 1).
  for (const name of folded) ids.delete(name);

  const known = new Set([DIRECT, SYSTEM, ...profiles.map((p) => p.id)]);
  const minutes = Number(o["-downloadInterval"]);
  const state: State = normalise({
    version: 1,
    active: startup && ids.get(startup) && known.has(ids.get(startup)!) ? ids.get(startup)! : SYSTEM,
    profiles,
    lists,
    options: { ...DEFAULT_OPTIONS, refreshHours: minutes > 0 ? Math.max(1, Math.round(minutes / 60)) : minutes === -1 ? 0 : DEFAULT_OPTIONS.refreshHours, quickSwitch: profiles.find((p) => p.kind === "switch")?.id ?? "" },
  });
  return { from: "switchyomega", state, texts, notes };
}

/* ---------- Adding an import to what is there ---------- */

/**
 * Everything imported, added beside the current profiles and lists with fresh ids, so nothing already
 * there changes. Names that are taken get a number.
 */
export function merge(current: State, currentTexts: Record<string, string>, add: Imported): { state: State; texts: Record<string, string> } {
  const ids = new Map<string, string>([
    [DIRECT, DIRECT],
    [SYSTEM, SYSTEM],
  ]);
  for (const p of add.state.profiles) ids.set(p.id, newId());
  const listIds = new Map<string, string>();
  for (const l of add.state.lists) listIds.set(l.id, newId());
  const map = (id: string) => ids.get(id) ?? DIRECT;
  const taken = new Set(current.profiles.map((p) => p.name));
  const unique = (name: string, names: Set<string>) => {
    let n = name;
    for (let i = 2; names.has(n); i++) n = `${name} (${i})`;
    names.add(n);
    return n;
  };
  const profiles: Profile[] = add.state.profiles.map((p) => {
    const base = { ...p, id: map(p.id), name: unique(p.name, taken) };
    if (base.kind !== "switch") return base;
    return {
      ...base,
      fallback: map(base.fallback),
      rules: base.rules.map((r) =>
        r.type === "list"
          ? { ...r, id: newId(), list: listIds.get(r.list) ?? r.list, target: map(r.target), exceptions: map(r.exceptions), policies: Object.fromEntries(Object.entries(r.policies).map(([k, v]) => [k, map(v)])) }
          : { ...r, id: newId(), target: map(r.target) },
      ),
    };
  });
  const listNames = new Set(current.lists.map((l) => l.name));
  const lists = add.state.lists.map((l) => ({ ...l, id: listIds.get(l.id)!, name: unique(l.name, listNames) }));
  const texts = { ...currentTexts };
  for (const [old, id] of listIds) texts[id] = add.texts[old] ?? "";
  return { state: { ...current, profiles: [...current.profiles, ...profiles], lists: [...current.lists, ...lists] }, texts };
}

/** Rules whose pattern can't be used (an invalid regex, say), for the options page to point out. */
export const brokenRules = (p: SwitchProfile) => p.rules.filter((r) => r.on && r.type !== "list" && !entryOf(r.type, r.pattern));
