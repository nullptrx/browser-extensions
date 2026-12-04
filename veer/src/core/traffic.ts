/**
 * What the extension notices about requests while the browser runs, kept in memory only
 * (chrome.storage.session, gone when the browser closes):
 * - per tab, the hosts the page requested, how many times, and whether requests to them failed;
 * - per rule, how many requests it decided;
 * - temporary rules, which work like ordinary rules until the browser restarts.
 *
 * Plain data and pure functions; the service worker feeds them and the pages read them.
 */
import type { Decision } from "./engine";
import type { PatternRule, State } from "./model";
import { siteOf } from "./sites";

/* ---------- Hosts a tab requested ---------- */

export type HostLog = {
  /** Requests started. */
  n: number;
  /** One address seen for the host, so rules that look at the whole address can be checked. */
  url: string;
  /** Requests that failed, and the last failure's Chrome error (net::ERR_…). */
  bad: number;
  error: string;
};

export type TabLog = {
  /** The page's own host. */
  page: string;
  hosts: Record<string, HostLog>;
};

/** Hosts kept per tab; a page with more stops adding new ones. */
export const MAX_HOSTS = 300;

const WEB = /^(https?|wss?|ftp):/;

export const tabKey = (tabId: number) => `tab:${tabId}`;

export function hostOfUrl(url: string): string {
  if (!WEB.test(url)) return "";
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return "";
  }
}

/** A new log for a page that just started loading. */
export const freshLog = (pageUrl: string): TabLog => ({ page: hostOfUrl(pageUrl), hosts: {} });

/** Counts a request. Returns false when nothing changed (not a web address, or the tab already has too many hosts). */
export function noteRequest(log: TabLog, url: string): boolean {
  const host = hostOfUrl(url);
  if (!host) return false;
  const h = log.hosts[host];
  if (h) {
    h.n++;
    return true;
  }
  if (Object.keys(log.hosts).length >= MAX_HOSTS) return false;
  log.hosts[host] = { n: 1, url, bad: 0, error: "" };
  return true;
}

/** Why a request failed, in a few kinds people can act on, or null for failures that say nothing about the proxy. */
export type Failure = "timeout" | "reset" | "refused" | "closed" | "proxy" | "dns" | "cert" | "other";

export function failureOf(error: string): Failure | null {
  const e = error.replace(/^net::/, "");
  // Cancelled by the page, by navigation, or by a blocker; served from cache; not a network problem.
  if (/^ERR_(ABORTED|BLOCKED_BY_CLIENT|BLOCKED_BY_RESPONSE|BLOCKED_BY_ORB|CACHE_MISS|INSECURE_RESPONSE|UNKNOWN_URL_SCHEME|HTTP2_PING_FAILED|NETWORK_CHANGED|INTERNET_DISCONNECTED)$/.test(e)) return null;
  if (/TIMED_OUT/.test(e)) return "timeout";
  if (/^ERR_(PROXY|TUNNEL|SOCKS|MANDATORY_PROXY)/.test(e)) return "proxy";
  if (/RESET/.test(e)) return "reset";
  if (/REFUSED/.test(e)) return "refused";
  if (/^ERR_(CONNECTION_CLOSED|EMPTY_RESPONSE|CONNECTION_FAILED|SOCKET_NOT_CONNECTED)/.test(e)) return "closed";
  if (/NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|DNS/.test(e)) return "dns";
  if (/^ERR_(SSL|CERT)/.test(e)) return "cert";
  return "other";
}

/** Notes a failed request. Returns false when the failure is one to ignore. */
export function noteFailure(log: TabLog, url: string, error: string): boolean {
  const host = hostOfUrl(url);
  const h = host && log.hosts[host];
  if (!h || !failureOf(error)) return false;
  h.bad++;
  h.error = error;
  return true;
}

/* ---------- Grouping for the popup ---------- */

export type HostRow = { host: string; n: number; url: string; failure: Failure | null; error: string; to: string };
export type SiteGroup = { site: string; n: number; hosts: HostRow[]; failed: HostRow[]; to: string | "mixed"; own: boolean };

/**
 * The hosts of a tab grouped by site, the page's own site first, then sites with failures, then by requests.
 * `to(url, host)` says where a request would go (a profile id, or DIRECT).
 */
export function groupLog(log: TabLog, to: (url: string, host: string) => string): SiteGroup[] {
  const groups = new Map<string, SiteGroup>();
  const ownSite = log.page ? siteOf(log.page) : "";
  for (const [host, h] of Object.entries(log.hosts)) {
    const site = siteOf(host);
    let g = groups.get(site);
    if (!g) {
      g = { site, n: 0, hosts: [], failed: [], to: "", own: site === ownSite };
      groups.set(site, g);
    }
    const row: HostRow = { host, n: h.n, url: h.url, failure: h.bad ? failureOf(h.error) : null, error: h.error, to: to(h.url, host) };
    g.n += h.n;
    g.hosts.push(row);
    if (row.failure) g.failed.push(row);
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.hosts.sort((a, b) => (b.failure ? 1 : 0) - (a.failure ? 1 : 0) || b.n - a.n || a.host.localeCompare(b.host));
    const targets = new Set(g.hosts.map((h) => h.to));
    g.to = targets.size === 1 ? g.hosts[0].to : "mixed";
  }
  return out.sort((a, b) => Number(b.own) - Number(a.own) || Number(b.failed.length > 0) - Number(a.failed.length > 0) || b.n - a.n || a.site.localeCompare(b.site));
}

/* ---------- Rule hits ---------- */

/** profileId|ruleId, profileId|ruleId|x for a list's exceptions, profileId|* for the fallback. */
export type Hits = Record<string, number>;

export const hitKey = (profile: string, rule: string, exception = false) => `${profile}|${rule}${exception ? "|x" : ""}`;
export const fallbackKey = (profile: string) => `${profile}|*`;

/** Adds one request's decision to the counts: every auto switch profile it passed through counts the rule that sent it on. */
export function countHit(hits: Hits, d: Decision) {
  for (const step of d.path) {
    let key = "";
    if (step.origin && !step.origin.rule.startsWith("bypass:")) key = hitKey(step.profile, step.origin.rule, step.origin.exception);
    else if (step.fallback) key = fallbackKey(step.profile);
    if (key) hits[key] = (hits[key] ?? 0) + 1;
  }
}

/* ---------- Temporary rules ---------- */

/** Temporary rules by auto switch profile id. They are checked before the profile's own rules. */
export type TempRules = Record<string, PatternRule[]>;

/** The state with each auto switch profile's temporary rules in front of its own. */
export function withTemp(state: State, temp: TempRules): State {
  if (!Object.values(temp).some((r) => r.length)) return state;
  return {
    ...state,
    profiles: state.profiles.map((p) => (p.kind === "switch" && temp[p.id]?.length ? { ...p, rules: [...temp[p.id], ...p.rules] } : p)),
  };
}

/** A domain rule for `domain` going to `target`, put first in `rules` in place of any other domain rule for the same name. */
export function putDomainRule<R extends { type: string; pattern?: string }>(rules: R[], rule: R): R[] {
  return [rule, ...rules.filter((r) => !(r.type === rule.type && r.pattern === rule.pattern))];
}
