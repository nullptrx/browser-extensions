/**
 * Turns the profiles into what Chrome runs: a PAC script for switch profiles (and for proxies with bypass
 * rules used inside them), and tells, for one address, which profile and which rule would be used.
 *
 * Speed matters because Chrome calls the PAC script for every request. Rules that only look at the host
 * name (domain, exact host, `*.example.com`, and the same entries of rule lists) go into two lookup tables,
 * so a request costs a few table lookups however long the lists are. Only keyword, regex, wildcard and IP
 * rules are checked one by one, and only those placed before the best table match.
 *
 * `route` here and `FindProxyForURL` in the generated script do the same thing; the checks compare them.
 */
import { DIRECT, SYSTEM, findList, findProfile, type FixedProfile, type Profile, type Rule, type State } from "./model";

/* ---------- Entries: one condition each, from a rule or a list line ---------- */

export type EntryType =
  /** the host is exactly this */
  | "exact"
  /** the host is this domain or below it */
  | "suffix"
  /** the host is below this domain, not the domain itself */
  | "subs"
  | "keyword"
  | "hostRegex"
  | "urlRegex"
  | "cidr";
export type Entry = { t: EntryType; v: string; policy?: string; exception?: boolean };

const escape = (s: string) => s.replace(/[.+^${}()|[\]\\/]/g, "\\$&");

/** A wildcard pattern (`*` any run of characters, `?` one) as an anchored regular expression. */
export const wildcardRegex = (pattern: string) => "^" + escape(pattern).replace(/\*/g, ".*").replace(/\?/g, ".") + "$";

/**
 * A host wildcard, as SwitchyOmega reads it: `*.x` is the domain x and everything below it, `**.x` only what
 * is below it, a leading `.` means `*.`, and a name without wildcards is exact.
 */
export function hostWildcard(pattern: string): Entry {
  let p = pattern.trim().toLowerCase();
  if (p.startsWith(".")) p = "*" + p;
  if (/^\*\*\.[^*?]+$/.test(p)) return { t: "subs", v: p.slice(3) };
  if (/^\*\.[^*?]+$/.test(p)) return { t: "suffix", v: p.slice(2) };
  if (!/[*?]/.test(p)) return { t: "exact", v: p };
  return { t: "hostRegex", v: wildcardRegex(p) };
}

/** The entry a rule of the given type and pattern stands for, or null when the pattern can't be used. */
export function entryOf(type: Exclude<Rule["type"], "list">, pattern: string): Entry | null {
  const p = pattern.trim();
  if (!p) return null;
  switch (type) {
    case "domain":
      return { t: "suffix", v: p.toLowerCase().replace(/^(\*?\.)+/, "") };
    case "host":
      return hostWildcard(p);
    case "keyword":
      return { t: "keyword", v: p.toLowerCase() };
    case "hostRegex":
      return validRegex(p) ? { t: "hostRegex", v: p } : null;
    case "url":
      return { t: "urlRegex", v: wildcardRegex(p) };
    case "urlRegex":
      return validRegex(p) ? { t: "urlRegex", v: p } : null;
    case "ip":
      return parseCidr(p) ? { t: "cidr", v: p } : null;
  }
}

export function validRegex(p: string): boolean {
  try {
    new RegExp(p);
    return true;
  } catch {
    return false;
  }
}

/* ---------- IP addresses ---------- */

/** An IPv4 or IPv6 address as 32 or 128 bits (an array of 16-bit groups), or null. */
export function parseIp(s: string): number[] | null {
  const ip = s.replace(/^\[|\]$/g, "");
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const b = v4.slice(1).map(Number);
    return b.every((x) => x <= 255) ? [(b[0] << 8) | b[1], (b[2] << 8) | b[3]] : null;
  }
  if (!ip.includes(":") || !/^[0-9a-f:.]+$/i.test(ip)) return null;
  let tail: number[] = [];
  let text = ip;
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (dotted) {
    const t = parseIp(dotted[1]);
    if (!t) return null;
    tail = t;
    text = ip.slice(0, -dotted[1].length) + "0:0";
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const part = (h: string) => (h ? h.split(":") : []);
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...rest];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  const out = groups.map((g) => parseInt(g, 16));
  if (tail.length) out.splice(6, 2, ...tail);
  return out;
}

export function parseCidr(s: string): { ip: number[]; bits: number } | null {
  const [a, b] = s.trim().split("/");
  const ip = parseIp(a);
  if (!ip) return null;
  const max = ip.length * 16;
  const bits = b === undefined ? max : /^\d+$/.test(b) ? Number(b) : NaN;
  return Number.isInteger(bits) && bits >= 0 && bits <= max ? { ip, bits } : null;
}

export function inCidr(ip: number[], range: { ip: number[]; bits: number }): boolean {
  if (ip.length !== range.ip.length) return false;
  let left = range.bits;
  for (let i = 0; i < ip.length && left > 0; i++, left -= 16) {
    const mask = left >= 16 ? 0xffff : (0xffff << (16 - left)) & 0xffff;
    if ((ip[i] & mask) !== (range.ip[i] & mask)) return false;
  }
  return true;
}

/* ---------- Compiling ---------- */

/** What one profile turns into, ready to be written into the PAC script as data. */
export type Block = {
  /** host → [order, result] */
  self: Record<string, [number, number]>;
  /** domain → [order, result] for hosts strictly below it */
  subs: Record<string, [number, number]>;
  /** checked one by one: [order, kind, value, result], in order. Kinds: k keyword, h host regex, u URL regex, i CIDR. */
  lin: [number, "k" | "h" | "u" | "i", string, number][];
  fallback: number;
  /** The results: a PAC answer ("PROXY a:1"), "@key" for another block, or "#key" for an embedded PAC script. */
  res: string[];
};

/** Where a matched order came from, for explaining a decision. Kept out of the PAC script. */
export type Origin = { rule: string; entry?: Entry; exception?: boolean };

export type Plan = {
  /** The block that runs first. */
  root: string;
  blocks: Record<string, Block>;
  /** PAC scripts used as targets: key → script text. */
  pacs: Record<string, string>;
  /** key → profile id, for explaining. */
  profileOf: Record<string, string>;
  origins: Record<string, Record<number, Origin>>;
  resolve: boolean;
  /** Problems found while compiling (a missing list, a loop), for the options page. */
  warnings: string[];
  /** Keys of blocks that are a proxy's bypass list rather than an auto switch profile. */
  bypass: string[];
};

/** Lists are given as parsed entries, keyed by list id. */
export type ListEntries = Record<string, Entry[]>;

/** Rule i, entry j: orders sort by rule first, then by entry. */
const ORDER = 2 ** 21;
export const orderOf = (rule: number, entry: number) => rule * ORDER + entry;

/** What the PAC script answers to send a request to this proxy. */
export const answerOf = (p: FixedProfile) => {
  const at = `${p.host.includes(":") && !p.host.startsWith("[") ? `[${p.host}]` : p.host}:${p.port}`;
  // SOCKS5 first, then SOCKS (v4) for PAC engines that don't know the SOCKS5 keyword.
  return p.scheme === "http" ? `PROXY ${at}` : p.scheme === "https" ? `HTTPS ${at}` : p.scheme === "socks5" ? `SOCKS5 ${at}; SOCKS ${at}` : `SOCKS ${at}`;
};

/**
 * A bypass list entry, read the way Chrome reads its own bypass list (used as-is when a proxy is the active
 * profile, so a proxy behaves the same inside a switch profile): `<local>` is a host without dots,
 * `*.x` and `.x` are only the hosts below x, `foo.com` is exact, other `*` are wildcards, and IPs and
 * CIDR ranges match addresses. An optional scheme and port are accepted and ignored.
 */
export function bypassEntry(pattern: string): Entry | null {
  const p = pattern.trim().toLowerCase();
  if (!p) return null;
  if (p === "<local>") return { t: "hostRegex", v: "^[^.:]+$" };
  const bare = p.replace(/^[a-z]+:\/\//, "");
  const range = bare.replace(/^\[([^\]]+)\](:\d+)?$/, "$1").replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1");
  if (parseCidr(range)) return { t: "cidr", v: range };
  const host = bare.replace(/:\d+$/, "");
  if (/^(\*?\.)[^*?]+$/.test(host)) return { t: "subs", v: host.replace(/^\*?\./, "") };
  if (!/[*?]/.test(host)) return { t: "exact", v: host };
  return { t: "hostRegex", v: wildcardRegex(host) };
}

export function compile(state: State, rootId: string, lists: ListEntries): Plan {
  const plan: Plan = { root: "", blocks: {}, pacs: {}, profileOf: {}, origins: {}, resolve: state.options.resolveIp, warnings: [], bypass: [] };
  const keys = new Map<string, string>();
  const visiting = new Set<string>();

  /** The result text for sending traffic to a profile, compiling that profile on first use. */
  function resultFor(id: string): string {
    if (id === DIRECT || id === SYSTEM) return "DIRECT";
    const p = findProfile(state, id);
    if (!p) {
      plan.warnings.push(`missing profile ${id}`);
      return "DIRECT";
    }
    if (p.kind === "fixed" && !p.bypass.some((b) => bypassEntry(b))) return answerOf(p);
    if (p.kind === "pac") {
      const script = p.source === "script" ? p.script : p.fetched;
      if (!script.trim()) {
        plan.warnings.push(`empty PAC ${p.id}`);
        return "DIRECT";
      }
      const key = keyOf(p.id);
      plan.pacs[key] = script;
      return "#" + key;
    }
    return "@" + compileProfile(p);
  }

  function keyOf(id: string) {
    let k = keys.get(id);
    if (!k) {
      k = `p${keys.size}`;
      keys.set(id, k);
      plan.profileOf[k] = id;
    }
    return k;
  }

  function compileProfile(p: Profile): string {
    const key = keyOf(p.id);
    if (plan.blocks[key] || visiting.has(key)) {
      if (visiting.has(key)) plan.warnings.push(`loop at ${p.id}`);
      return key;
    }
    visiting.add(key);
    const block: Block = { self: {}, subs: {}, lin: [], fallback: 0, res: [] };
    const origins: Record<number, Origin> = {};
    const resIndex = new Map<string, number>();
    const res = (text: string) => {
      let i = resIndex.get(text);
      if (i === undefined) {
        i = block.res.length;
        block.res.push(text);
        resIndex.set(text, i);
      }
      return i;
    };
    const add = (order: number, e: Entry, r: number, origin: Origin) => {
      const v = e.v;
      const put = (table: Record<string, [number, number]>) => {
        // Rules are added in order, so the first one for a name already has the smaller order.
        if (!table[v]) table[v] = [order, r];
      };
      if (e.t === "exact") put(block.self);
      else if (e.t === "suffix") {
        put(block.self);
        put(block.subs);
      } else if (e.t === "subs") put(block.subs);
      else block.lin.push([order, e.t === "keyword" ? "k" : e.t === "hostRegex" ? "h" : e.t === "urlRegex" ? "u" : "i", v, r]);
      origins[order] = origin;
    };

    if (p.kind === "fixed") {
      plan.bypass.push(key);
      const direct = res("DIRECT");
      p.bypass.forEach((b, i) => {
        const e = bypassEntry(b);
        if (e) add(orderOf(i, 0), e, direct, { rule: `bypass:${i}`, entry: e });
      });
      block.fallback = res(answerOf(p));
    } else if (p.kind === "switch") {
      p.rules.forEach((rule, i) => {
        if (!rule.on) return;
        if (rule.type !== "list") {
          const e = entryOf(rule.type, rule.pattern);
          if (e) add(orderOf(i, 0), e, res(resultFor(rule.target)), { rule: rule.id, entry: e });
          return;
        }
        const entries = lists[rule.list];
        if (!entries || !findList(state, rule.list)) {
          plan.warnings.push(`missing list ${rule.list}`);
          return;
        }
        const target = res(resultFor(rule.target));
        const exceptions = res(resultFor(rule.exceptions));
        const policyRes: Record<string, number> = {};
        for (const [name, id] of Object.entries(rule.policies)) policyRes[name] = res(resultFor(id));
        // Exceptions come before the other entries of their list, as in AutoProxy.
        let j = 0;
        for (const e of entries) if (e.exception) add(orderOf(i, j++), e, exceptions, { rule: rule.id, entry: e, exception: true });
        // Clash's built-in DIRECT policy goes direct unless the rule says otherwise.
        const direct = res("DIRECT");
        const policyOf = (e: Entry) => (!e.policy ? target : e.policy in policyRes ? policyRes[e.policy] : e.policy.toUpperCase() === "DIRECT" ? direct : target);
        for (const e of entries) if (!e.exception) add(orderOf(i, j++), e, policyOf(e), { rule: rule.id, entry: e });
      });
      block.fallback = res(resultFor(p.fallback));
    }
    block.lin.sort((a, b) => a[0] - b[0]);
    plan.blocks[key] = block;
    plan.origins[key] = origins;
    visiting.delete(key);
    return key;
  }

  const root = findProfile(state, rootId);
  plan.root = root ? (root.kind === "pac" ? "" : compileProfile(root)) : "";
  return plan;
}

/* ---------- Deciding ---------- */

const regexCache = new Map<string, RegExp | null>();
const regex = (s: string) => {
  let r = regexCache.get(s);
  if (r === undefined) {
    try {
      r = new RegExp(s, "i");
    } catch {
      r = null;
    }
    regexCache.set(s, r);
  }
  return r;
};

export type Decision = {
  /** What the PAC script answers, e.g. "PROXY 127.0.0.1:7890" or "DIRECT". */
  answer: string;
  /** The profiles passed through, outermost first, each with the rule that sent the request on (if any). */
  path: { profile: string; origin?: Origin; fallback?: boolean }[];
  /** An IP-range rule could have applied if the host were looked up in DNS. */
  needsDns: boolean;
};

/** Which profile, rule and proxy a URL goes to. `host` is taken from the URL when not given. */
export function route(plan: Plan, url: string, host?: string): Decision {
  const h = (host ?? hostOf(url)).toLowerCase();
  const d: Decision = { answer: "DIRECT", path: [], needsDns: false };
  let key = plan.root;
  for (let depth = 0; depth < 32; depth++) {
    const block = plan.blocks[key];
    if (!block) break;
    const dns = d.needsDns;
    const { order, r } = pick(block, url, h, d);
    const bypass = plan.bypass.includes(key);
    // Chrome compares a bypass list's addresses with IP hosts only, so there is nothing to look up.
    if (bypass) d.needsDns = dns;
    d.path.push({ profile: plan.profileOf[key], origin: order === null ? undefined : plan.origins[key][order], fallback: order === null && !bypass });
    const text = block.res[r];
    if (text.startsWith("@")) {
      key = text.slice(1);
      continue;
    }
    if (text.startsWith("#")) {
      d.answer = "PAC";
      d.path.push({ profile: plan.profileOf[text.slice(1)] });
      return d;
    }
    d.answer = text;
    return d;
  }
  return d;
}

function pick(block: Block, url: string, host: string, d: Decision): { order: number | null; r: number } {
  let best: [number, number] | null = block.self[host] ?? null;
  for (let at = host.indexOf("."); at >= 0; at = host.indexOf(".", at + 1)) {
    const hit = block.subs[host.slice(at + 1)];
    if (hit && (!best || hit[0] < best[0])) best = hit;
  }
  const ip = parseIp(host);
  for (const [order, kind, v, r] of block.lin) {
    if (best && order > best[0]) break;
    let ok = false;
    if (kind === "k") ok = host.includes(v);
    else if (kind === "h") ok = !!regex(v)?.test(host);
    else if (kind === "u") ok = !!regex(v)?.test(url);
    else if (kind === "i") {
      const range = parseCidr(v);
      if (ip) ok = !!range && inCidr(ip, range);
      else d.needsDns = true;
    }
    if (ok) return { order, r };
  }
  return best ? { order: best[0], r: best[1] } : { order: null, r: block.fallback };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return "";
  }
}

/* ---------- The PAC script ---------- */

/**
 * The runtime, as plain ES5 for Chrome's PAC engine. It mirrors `pick` and `route` above, plus DNS
 * lookups for IP rules when the plan asks for them.
 */
const RUNTIME = `
var RE = {};
function re(s) { if (!(s in RE)) { try { RE[s] = new RegExp(s, "i"); } catch (e) { RE[s] = null; } } return RE[s]; }
function ip(s) {
  s = s.replace(/^\\[|\\]$/g, "");
  var m = /^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$/.exec(s);
  if (m) { for (var i = 1; i < 5; i++) if (+m[i] > 255) return null; return [(+m[1] << 8) | +m[2], (+m[3] << 8) | +m[4]]; }
  if (s.indexOf(":") < 0 || !/^[0-9a-f:.]+$/i.test(s)) return null;
  var tail = [], d = /(\\d+\\.\\d+\\.\\d+\\.\\d+)$/.exec(s);
  if (d) { tail = ip(d[1]); if (!tail) return null; s = s.slice(0, -d[1].length) + "0:0"; }
  var halves = s.split("::"); if (halves.length > 2) return null;
  var head = halves[0] ? halves[0].split(":") : [], rest = halves.length == 2 && halves[1] ? halves[1].split(":") : [];
  var fill = 8 - head.length - rest.length;
  if (halves.length == 1 ? head.length != 8 : fill < 1) return null;
  var g = head.slice(); for (var k = 0; halves.length == 2 && k < fill; k++) g.push("0"); g = g.concat(rest);
  var out = [];
  for (var j = 0; j < g.length; j++) { if (!/^[0-9a-f]{1,4}$/i.test(g[j])) return null; out.push(parseInt(g[j], 16)); }
  if (tail.length) { out[6] = tail[0]; out[7] = tail[1]; }
  return out;
}
var CIDR = {};
function cidr(s) {
  if (!(s in CIDR)) { var p = s.split("/"), a = ip(p[0]); CIDR[s] = a ? { ip: a, bits: p.length > 1 ? +p[1] : a.length * 16 } : null; }
  return CIDR[s];
}
function inCidr(a, c) {
  if (!c || a.length != c.ip.length) return false;
  for (var i = 0, left = c.bits; i < a.length && left > 0; i++, left -= 16) {
    var mask = left >= 16 ? 0xffff : (0xffff << (16 - left)) & 0xffff;
    if ((a[i] & mask) != (c.ip[i] & mask)) return false;
  }
  return true;
}
function pick(b, url, host) {
  var best = b.self.hasOwnProperty(host) ? b.self[host] : null;
  for (var at = host.indexOf("."); at >= 0; at = host.indexOf(".", at + 1)) {
    var name = host.slice(at + 1);
    if (b.subs.hasOwnProperty(name) && (!best || b.subs[name][0] < best[0])) best = b.subs[name];
  }
  var addr = ip(host), looked = false;
  for (var i = 0; i < b.lin.length; i++) {
    var x = b.lin[i];
    if (best && x[0] > best[0]) break;
    var ok = false;
    if (x[1] == "k") ok = host.indexOf(x[2]) >= 0;
    else if (x[1] == "h") ok = !!(re(x[2]) && re(x[2]).test(host));
    else if (x[1] == "u") ok = !!(re(x[2]) && re(x[2]).test(url));
    else if (x[1] == "i") {
      if (!addr && RESOLVE && !looked) { looked = true; var r = dnsResolve(host); addr = r ? ip(r) : null; }
      ok = !!addr && inCidr(addr, cidr(x[2]));
    }
    if (ok) return x[3];
  }
  return best ? best[1] : b.fallback;
}
function run(key, url, host) {
  for (var depth = 0; depth < 32; depth++) {
    var b = BLOCKS[key], r = b.res[pick(b, url, host)];
    if (r.charAt(0) == "@") { key = r.slice(1); continue; }
    if (r.charAt(0) == "#") return PACS[r.slice(1)](url, host);
    return r;
  }
  return "DIRECT";
}
function FindProxyForURL(url, host) {
  return run(ROOT, url, String(host).toLowerCase());
}
`;

/** The whole PAC script for a plan. */
export function toPac(plan: Plan, label = "Veer"): string {
  const blocks: Record<string, Omit<Block, never>> = plan.blocks;
  // An embedded PAC script runs in its own function, so its FindProxyForURL doesn't replace ours.
  const pacs = Object.entries(plan.pacs)
    .map(([k, s]) => `${JSON.stringify(k)}: (function () {\n${s}\n;return FindProxyForURL;\n})()`)
    .join(",\n");
  return (
    `// Made by ${label}. Changes here are overwritten.\n` +
    `var ROOT = ${JSON.stringify(plan.root)};\n` +
    `var RESOLVE = ${plan.resolve ? "true" : "false"};\n` +
    `var BLOCKS = ${JSON.stringify(blocks)};\n` +
    `var PACS = {\n${pacs}\n};\n` +
    RUNTIME
  );
}
