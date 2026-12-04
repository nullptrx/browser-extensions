/**
 * Reading rule lists into entries: Clash (rule-provider payloads in YAML or text, and the `rules:` of a
 * config), AutoProxy / GFWList (plain or Base64), SwitchyOmega's own rule list formats, and plain domain
 * lists (one per line, with the v2ray prefixes `domain:`, `full:`, `keyword:`, `regexp:`).
 *
 * The meanings follow the sources: SwitchyOmega's omega-pac/src/rule_list.coffee and conditions.coffee,
 * and mihomo's documentation of rules and rule-providers. Lines that can't be used in a browser are
 * returned in `skipped` with the reason, never dropped silently.
 */
import { hostWildcard, parseCidr, validRegex, wildcardRegex, type Entry } from "./engine";
import type { ListFormat } from "./model";

export type Skip =
  /** GEOIP, GEOSITE, PROCESS-NAME, SRC-*, ports, logic rules: things a browser's proxy settings can't see. */
  | "unsupported"
  /** RULE-SET refers to a provider by name; that provider's own address has to be added as a list. */
  | "ruleSet"
  /** A pattern that isn't valid (a broken regular expression, a bad address range). */
  | "invalid"
  /** SwitchyOmega conditions that depend on the time or day, or on the number of labels in the host. */
  | "condition"
  /** Clash's REJECT policies: proxy settings can send a request somewhere, but not block it. */
  | "reject";

export type Parsed = {
  format: Exclude<ListFormat, "auto">;
  entries: Entry[];
  /** Lines not used, with why: first 200 kept, `skippedCount` has them all. */
  skipped: { line: string; why: Skip; type?: string }[];
  skippedCount: number;
  /** Policy names, in order of first appearance (Clash rules and SwitchyOmega `@with result` lists). */
  policies: string[];
};

const MAX_SKIPPED = 200;

function result(format: Parsed["format"]): Parsed & { skip: (line: string, why: Skip, type?: string) => void; policy: (p: string) => string } {
  const r: Parsed = { format, entries: [], skipped: [], skippedCount: 0, policies: [] };
  const seen = new Set<string>();
  return Object.assign(r, {
    skip(line: string, why: Skip, type?: string) {
      r.skippedCount++;
      if (r.skipped.length < MAX_SKIPPED) r.skipped.push(type ? { line, why, type } : { line, why });
    },
    policy(p: string) {
      if (!seen.has(p)) {
        seen.add(p);
        r.policies.push(p);
      }
      return p;
    },
  });
}

const finish = (r: Parsed): Parsed => ({ format: r.format, entries: r.entries, skipped: r.skipped, skippedCount: r.skippedCount, policies: r.policies });

/* ---------- Detecting ---------- */

/** Base64 text (an AutoProxy list is often published that way), decoded; null when it isn't Base64. */
function fromBase64(text: string): string | null {
  const t = text.replace(/\s+/g, "");
  if (t.length < 8 || !/^[A-Za-z0-9+/]+=*$/.test(t)) return null;
  try {
    const bin = atob(t);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const CLASSICAL = /^\s*(?:-\s*)?['"]?(DOMAIN(?:-SUFFIX|-KEYWORD|-REGEX|-WILDCARD)?|IP-CIDR6?|IP-SUFFIX|IP-ASN|GEOIP|GEOSITE|MATCH|FINAL|RULE-SET|PROCESS-[A-Z-]+|SRC-[A-Z-]+|DST-PORT|IN-[A-Z]+|AND|OR|NOT|NETWORK|UID|DSCP|SUB-RULE|USER-AGENT|URL-REGEX)\s*,/m;

export function detect(text: string): Exclude<ListFormat, "auto"> {
  const head = text.trimStart().slice(0, 2000);
  if (/^\[AutoProxy/i.test(head) || head.startsWith("W0F1dG9Qcm94")) return "autoproxy";
  if (/^\[SwitchyOmega Conditions\]/i.test(head) || /^#BEGIN\s*$/m.test(text.slice(0, 20000))) return "switchy";
  if (/^\s*payload\s*:/m.test(head) || /^\s*rules\s*:/m.test(text) || CLASSICAL.test(head) || /^\s*(?:-\s*)?['"]?\+\./m.test(head)) return "clash";
  // AutoProxy lists without the header still have its markers.
  if (/^(\|\||@@|\||!)/m.test(head)) return "autoproxy";
  return "domains";
}

export function parseList(text: string, format: ListFormat = "auto"): Parsed {
  let body = text.replace(/^﻿/, "");
  if (format === "auto" || format === "autoproxy") {
    // Base64 only uses letters, digits, + / and =, so readable lists never decode by accident.
    const decoded = fromBase64(body);
    if (decoded && (format === "autoproxy" || /^\[AutoProxy/i.test(decoded.trimStart()) || /^(\|\||@@)/m.test(decoded))) body = decoded;
  }
  const f = format === "auto" ? detect(body) : format;
  if (f === "clash") return parseClash(body);
  if (f === "autoproxy") return parseAutoProxy(body);
  if (f === "switchy") return /^\s*\[SwitchyOmega Conditions\]/i.test(body) ? parseOmegaConditions(body) : parseSwitchy(body);
  return parseDomains(body);
}

const lines = (text: string) => text.split(/\r\n|\r|\n/);

/* ---------- Clash ---------- */

/** A Clash domain-behaviour entry: `+.x` domain and below, `.x` below only, `*` one label, plain exact. */
function clashDomain(d: string): Entry | null {
  const v = d.trim().toLowerCase();
  if (!v) return null;
  if (v.startsWith("+.")) return { t: "suffix", v: v.slice(2) };
  if (v.startsWith(".")) return { t: "subs", v: v.slice(1) };
  if (v.includes("*")) return { t: "hostRegex", v: "^" + v.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^.]+") + "$" };
  return { t: "exact", v };
}

const unquote = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, "$2");

/** The items of a YAML sequence (`- item` lines, or one `[a, b]` flow list) after a `key:` line, or of the whole text. */
function yamlItems(text: string): string[] | null {
  const all = lines(text);
  const at = all.findIndex((l) => /^\s*(payload|rules)\s*:/.test(l));
  if (at < 0) return null;
  const flow = /:\s*\[(.*)\]\s*$/.exec(all[at]);
  if (flow) return flow[1].split(",").map(unquote).filter(Boolean);
  const out: string[] = [];
  const indent = /^(\s*)/.exec(all[at])![1].length;
  for (let i = at + 1; i < all.length; i++) {
    const l = all[i];
    if (!l.trim() || /^\s*#/.test(l)) continue;
    const m = /^(\s*)-\s?(.*)$/.exec(l);
    if (!m) {
      // A new key at the same or a lower level ends the sequence.
      if (/^(\s*)\S/.exec(l)![1].length <= indent) break;
      continue;
    }
    out.push(unquote(m[2].replace(/\s+#.*$/, "")));
  }
  return out;
}

export function parseClash(text: string): Parsed {
  const r = result("clash");
  const items = yamlItems(text) ?? lines(text).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("//"));
  for (const raw of items) {
    const item = raw.trim();
    if (!item) continue;
    const comma = item.indexOf(",");
    const head = comma < 0 ? "" : item.slice(0, comma).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9-]*$/.test(head)) {
      // A domain or an address range (rule-provider payloads with the domain or ipcidr behaviour).
      const cidr = parseCidr(item);
      if (cidr) {
        r.entries.push({ t: "cidr", v: item });
        continue;
      }
      const e = /^[\w*+.-]+$/.test(item) ? clashDomain(item) : null;
      if (e) r.entries.push(e);
      else r.skip(item, "invalid");
      continue;
    }
    const parts = item.split(",").map((x) => x.trim());
    const type = parts[0].toUpperCase();
    if (/^REJECT/i.test(type === "MATCH" || type === "FINAL" ? parts[1] ?? "" : parts[2] ?? "")) {
      r.skip(item, "reject", type);
      continue;
    }
    if (type === "MATCH" || type === "FINAL") {
      // Everything that gets this far.
      const e: Entry = { t: "keyword", v: "" };
      if (parts[1]) e.policy = r.policy(parts[1]);
      r.entries.push(e);
      continue;
    }
    const value = parts[1] ?? "";
    // In a config the third field is the policy; in a rule-provider it is absent. Options follow it.
    const policy = parts[2] && !/^(no-resolve|src)$/i.test(parts[2]) ? parts[2] : undefined;
    let e: Entry | null = null;
    switch (type) {
      case "DOMAIN":
        e = value ? { t: "exact", v: value.toLowerCase() } : null;
        break;
      case "DOMAIN-SUFFIX":
        e = value ? { t: "suffix", v: value.toLowerCase().replace(/^\./, "") } : null;
        break;
      case "DOMAIN-KEYWORD":
        e = value ? { t: "keyword", v: value.toLowerCase() } : null;
        break;
      case "DOMAIN-REGEX":
        e = value && validRegex(value) ? { t: "hostRegex", v: value } : null;
        break;
      case "DOMAIN-WILDCARD":
        // mihomo: `*` any run of characters, `?` one character.
        e = value ? { t: "hostRegex", v: wildcardRegex(value.toLowerCase()) } : null;
        break;
      case "IP-CIDR":
      case "IP-CIDR6":
        e = parseCidr(value) ? { t: "cidr", v: value } : null;
        break;
      case "RULE-SET":
        r.skip(item, "ruleSet", type);
        continue;
      default:
        r.skip(item, "unsupported", type);
        continue;
    }
    if (!e) {
      r.skip(item, "invalid", type);
      continue;
    }
    if (policy) e.policy = r.policy(policy);
    r.entries.push(e);
  }
  return finish(r);
}

/* ---------- AutoProxy / GFWList ---------- */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** SwitchyOmega's KeywordCondition: the text anywhere in an http (not https) address. */
export const httpKeyword = (k: string): Entry => ({ t: "urlRegex", v: "^(?=http:).*" + escapeRe(k) });

export function parseAutoProxy(text: string): Parsed {
  const r = result("autoproxy");
  for (const raw of lines(text)) {
    let line = raw.trim();
    if (!line || line.startsWith("!") || line.startsWith("[")) continue;
    const exception = line.startsWith("@@");
    if (exception) line = line.slice(2);
    let e: Entry | null;
    if (line.length > 1 && line.startsWith("/") && line.endsWith("/")) {
      const re = line.slice(1, -1);
      e = validRegex(re) ? { t: "urlRegex", v: re } : null;
    } else if (line.startsWith("||")) {
      // The host part only: what follows a "/" or "^" can't narrow a host rule.
      const host = line.slice(2).split(/[/^]/)[0];
      e = host ? hostWildcard(`*.${host}`) : null;
    } else if (line.startsWith("|")) e = { t: "urlRegex", v: wildcardRegex(line.slice(1) + "*") };
    else if (!line.includes("*")) e = httpKeyword(line);
    else e = { t: "urlRegex", v: wildcardRegex(`http://*${line}*`) };
    if (!e) {
      r.skip(raw.trim(), "invalid");
      continue;
    }
    if (exception) e.exception = true;
    r.entries.push(e);
  }
  return finish(r);
}

/* ---------- SwitchyOmega's own formats ---------- */

/** The legacy Switchy list: `#BEGIN` … `#END`, `[Wildcard]` and `[RegExp]` sections, `!` for exceptions. */
export function parseSwitchy(text: string): Parsed {
  const r = result("switchy");
  let on = false;
  let section: "wildcard" | "regexp" = "wildcard";
  for (const raw of lines(text)) {
    const line = raw.trim();
    if (!on) {
      if (/^#BEGIN\b/.test(line)) on = true;
      continue;
    }
    if (/^#END\b/.test(line)) break;
    if (!line || line.startsWith(";") || line.startsWith("#")) continue;
    if (/^\[wildcard\]$/i.test(line)) {
      section = "wildcard";
      continue;
    }
    if (/^\[regexp\]$/i.test(line)) {
      section = "regexp";
      continue;
    }
    let p = line;
    const exception = p.startsWith("!");
    if (exception) p = p.slice(1);
    let e: Entry | null;
    if (section === "regexp") e = validRegex(p) ? { t: "urlRegex", v: p } : null;
    else {
      if (p.startsWith("@")) p = p.slice(1);
      else {
        if (!p.includes("://") && !p.startsWith("*")) p = "*" + p;
        if (!p.endsWith("*")) p += "*";
      }
      const host = /^\*:\/\/([^/]+)\/\*$/.exec(p);
      e = host ? hostWildcard(host[1]) : { t: "urlRegex", v: wildcardRegex(p) };
    }
    if (!e) {
      r.skip(line, "invalid");
      continue;
    }
    if (exception) e.exception = true;
    r.entries.push(e);
  }
  return finish(r);
}

/** One SwitchyOmega condition as entries (a `|` in wildcard patterns separates alternatives). */
export function omegaCondition(type: string, pattern: string): Entry[] | Skip {
  const alts = (p: string) => p.split("|").map((x) => x.trim()).filter(Boolean);
  switch (type) {
    case "HostWildcardCondition":
      return alts(pattern).map(hostWildcard);
    case "UrlWildcardCondition":
      return alts(pattern).map((p) => ({ t: "urlRegex", v: wildcardRegex(p) }));
    case "HostRegexCondition":
      return validRegex(pattern) ? [{ t: "hostRegex", v: pattern }] : "invalid";
    case "UrlRegexCondition":
      return validRegex(pattern) ? [{ t: "urlRegex", v: pattern }] : "invalid";
    case "KeywordCondition":
      return pattern ? [httpKeyword(pattern)] : "invalid";
    case "IpCondition": {
      const range = pattern.replace(/^\[|\]$/g, "");
      return parseCidr(range) ? [{ t: "cidr", v: range }] : "invalid";
    }
    case "TrueCondition":
      return [{ t: "keyword", v: "" }];
    case "FalseCondition":
      return [];
    default:
      return "condition";
  }
}

const OMEGA_TYPES: Record<string, string> = {
  "": "HostWildcardCondition",
  h: "HostWildcardCondition",
  w: "HostWildcardCondition",
  hostwildcard: "HostWildcardCondition",
  hr: "HostRegexCondition",
  hostregex: "HostRegexCondition",
  u: "UrlWildcardCondition",
  urlwildcard: "UrlWildcardCondition",
  ur: "UrlRegexCondition",
  urlregex: "UrlRegexCondition",
  k: "KeywordCondition",
  keyword: "KeywordCondition",
  ip: "IpCondition",
  b: "BypassCondition",
  bypass: "BypassCondition",
  lv: "HostLevelsCondition",
  t: "TimeCondition",
  wd: "WeekdayCondition",
  disabled: "FalseCondition",
  true: "TrueCondition",
  false: "FalseCondition",
};

/** `[SwitchyOmega Conditions]`: one `Type: pattern` per line, `!` for exceptions, and with `@with result`, `+Profile` at the end. */
export function parseOmegaConditions(text: string): Parsed {
  const r = result("switchy");
  let withResult = false;
  for (const raw of lines(text)) {
    let line = raw.trim();
    if (!line || line.startsWith(";") || /^\[SwitchyOmega Conditions\]/i.test(line)) continue;
    if (line.startsWith("@")) {
      if (/^@with\s+result/i.test(line)) withResult = true;
      continue;
    }
    let policy: string | undefined;
    if (withResult) {
      const m = /^(.*?)\s+\+(.+)$/.exec(line);
      if (!m) continue;
      line = m[1];
      policy = m[2].trim();
      // `* +Profile` names the default; the list rule's own fallback handles that here.
      if (line === "*") {
        r.policy(policy);
        continue;
      }
    }
    const exception = line.startsWith("!");
    if (exception) line = line.slice(1);
    const m = /^([A-Za-z]*)\s*:\s*(.*)$/.exec(line);
    const type = OMEGA_TYPES[(m ? m[1] : "").toLowerCase()];
    const pattern = m ? m[2] : line;
    if (!type) {
      r.skip(raw.trim(), "condition");
      continue;
    }
    const got = type === "BypassCondition" ? bypassAsEntries(pattern) : omegaCondition(type, pattern);
    if (typeof got === "string") {
      r.skip(raw.trim(), got, type);
      continue;
    }
    for (const e of got) {
      if (exception) e.exception = true;
      if (policy) e.policy = r.policy(policy);
      r.entries.push(e);
    }
  }
  return finish(r);
}

/** A bypass condition inside a rule list. Kept here to avoid a cycle with engine's bypassEntry. */
function bypassAsEntries(pattern: string): Entry[] | Skip {
  const p = pattern.trim().toLowerCase();
  if (p === "<local>") return [{ t: "hostRegex", v: "^[^.:]+$" }, { t: "exact", v: "127.0.0.1" }, { t: "exact", v: "::1" }];
  if (parseCidr(p)) return [{ t: "cidr", v: p }];
  const host = p.replace(/^[a-z]+:\/\//, "").replace(/:\d+$/, "");
  if (/^(\*?\.)[^*?]+$/.test(host)) return [{ t: "subs", v: host.replace(/^\*?\./, "") }];
  return /[*?]/.test(host) ? [{ t: "hostRegex", v: wildcardRegex(host) }] : [{ t: "exact", v: host }];
}

/* ---------- Domain lists ---------- */

/** One domain per line: each covers the domain and everything below it. `#` comments; v2ray prefixes understood. */
export function parseDomains(text: string): Parsed {
  const r = result("domains");
  for (const raw of lines(text)) {
    const line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#") || line.startsWith("//") || line.startsWith("!")) continue;
    // dnsmasq: server=/example.com/1.2.3.4 and ipset=/example.com/name
    const dnsmasq = /^(?:server|ipset|nftset|address)=\/([^/]+)\//.exec(line);
    const value = dnsmasq ? dnsmasq[1] : line;
    const pre = /^(domain|full|keyword|regexp):(.*)$/i.exec(value);
    let e: Entry | null = null;
    if (pre) {
      const v = pre[2].replace(/\s*@\S+$/, "").trim();
      const kind = pre[1].toLowerCase();
      e = kind === "domain" ? { t: "suffix", v: v.toLowerCase() } : kind === "full" ? { t: "exact", v: v.toLowerCase() } : kind === "keyword" ? { t: "keyword", v: v.toLowerCase() } : validRegex(v) ? { t: "hostRegex", v } : null;
    } else if (parseCidr(value)) e = { t: "cidr", v: value };
    else if (/^[\w*+.-]+$/.test(value)) {
      const v = value.toLowerCase();
      e = v.startsWith("+.") ? { t: "suffix", v: v.slice(2) } : v.includes("*") ? hostWildcard(v) : { t: "suffix", v: v.replace(/^\./, "") };
    }
    if (e && e.v) r.entries.push(e);
    else r.skip(line, "invalid");
  }
  return finish(r);
}
