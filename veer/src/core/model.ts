/**
 * What the extension keeps: profiles (where traffic goes), subscribed rule lists, and which profile is on.
 * Plain data, saved in chrome.storage.local and in backups as JSON.
 */

/** The two profiles every setup has. Their ids are fixed; everything else gets a random id. */
export const DIRECT = "direct";
export const SYSTEM = "system";

export type Scheme = "http" | "https" | "socks4" | "socks5";
export const SCHEMES: Scheme[] = ["http", "https", "socks5", "socks4"];
export const DEFAULT_PORT: Record<Scheme, number> = { http: 8080, https: 443, socks4: 1080, socks5: 1080 };

type Base = { id: string; name: string; color: string };

/** One proxy server for everything, apart from the addresses in `bypass`. */
export type FixedProfile = Base & {
  kind: "fixed";
  scheme: Scheme;
  host: string;
  port: number;
  /** Sent when the proxy asks for a login. Kept only in this browser (chrome.storage.local). */
  username: string;
  password: string;
  /** Chrome's bypass list syntax: `<local>`, `*.example.com`, `example.com`, `10.0.0.0/8`, `[::1]`. */
  bypass: string[];
};

/** A PAC script, from an address or written here. */
export type PacProfile = Base & {
  kind: "pac";
  source: "url" | "script";
  url: string;
  script: string;
  /** The last script fetched from `url`, so the profile can also be used inside a switch profile. */
  fetched: string;
  fetchedAt: number;
  error: string;
};

/** Chooses a profile for each request by going down its rules; the first one that matches decides. */
export type SwitchProfile = Base & {
  kind: "switch";
  rules: Rule[];
  /** Where a request goes when no rule matches. */
  fallback: string;
};

export type Profile = FixedProfile | PacProfile | SwitchProfile;
export type Kind = Profile["kind"];

/**
 * What a rule looks at:
 * - domain: the host is this domain or below it (google.com, www.google.com). Like Clash's DOMAIN-SUFFIX.
 * - host: a wildcard pattern for the whole host: `*.example.com` (which also matches example.com itself, as in
 *   SwitchyOmega), `example.com`, `*google*`, `a?.example.com`.
 * - keyword: the host contains this text. Like Clash's DOMAIN-KEYWORD.
 * - hostRegex: a regular expression for the host.
 * - url: a wildcard pattern for the whole address. Chrome hides the path of https addresses from proxy
 *   settings, so for https only the scheme, host and port can be matched.
 * - urlRegex: a regular expression for the whole address (same limit).
 * - ip: an address range in CIDR form (10.0.0.0/8, fd00::/8). Only addresses typed as IPs match, unless
 *   "look up IPs" is on.
 * - list: every entry of a subscribed rule list.
 */
export type ConditionType = "domain" | "host" | "keyword" | "hostRegex" | "url" | "urlRegex" | "ip";
export const CONDITION_TYPES: ConditionType[] = ["domain", "host", "keyword", "hostRegex", "url", "urlRegex", "ip"];

export type PatternRule = { id: string; on: boolean; type: ConditionType; pattern: string; target: string; note: string };
export type ListRule = {
  id: string;
  on: boolean;
  type: "list";
  list: string;
  /** Where matching entries go. */
  target: string;
  /** For lists whose entries name a policy (Clash rules): where each policy goes. Unlisted policies use `target`. */
  policies: Record<string, string>;
  /** Where exception entries (AutoProxy's @@ lines) go. */
  exceptions: string;
  note: string;
};
export type Rule = PatternRule | ListRule;

/* ---------- Rule lists ---------- */

export type ListFormat = "auto" | "clash" | "autoproxy" | "switchy" | "domains";
export const LIST_FORMATS: ListFormat[] = ["auto", "clash", "autoproxy", "switchy", "domains"];

/** A subscribed (or pasted) rule list. Its text is stored separately under `listTextKey(id)`, since it can be large. */
export type RuleList = {
  id: string;
  name: string;
  /** Empty for a list pasted in by hand. */
  url: string;
  format: ListFormat;
  /** What `auto` found the last time the list was read. */
  detected: Exclude<ListFormat, "auto"> | "";
  updatedAt: number;
  /** The last failed update, if the most recent one failed. The old text is kept and still used. */
  error: string;
  /** Counts from the last parse, for the list view. */
  entries: number;
  skipped: number;
  /** Policy names found in the list (Clash rules name one per line). */
  policies: string[];
};
export const listTextKey = (id: string) => `list:${id}`;

/* ---------- Everything ---------- */

export type Options = {
  /** Hours between automatic updates of subscribed lists and PAC addresses. 0 turns updates off. */
  refreshHours: number;
  /** Look hosts up in DNS for IP-range rules. Slower: every request waits for the lookup. */
  resolveIp: boolean;
  /** Show the profile's initial on the toolbar icon. */
  badge: boolean;
  /** Profile the popup's "add this site" button adds rules to. */
  quickSwitch: string;
  /** Language of the popup and options page; "auto" follows the browser. */
  language: "auto" | "en" | "zh";
  /** Light or dark pages; "system" follows the browser. */
  theme: Theme;
};

export type Theme = "system" | "light" | "dark";
export const THEMES: Theme[] = ["system", "light", "dark"];

export type State = {
  version: 1;
  /** The profile in use: DIRECT, SYSTEM or a profile's id. */
  active: string;
  profiles: Profile[];
  lists: RuleList[];
  options: Options;
};

export const COLORS = ["#2b7de9", "#2f9c5c", "#e0763a", "#c256a8", "#6a5be0", "#2a9fc4", "#d6497f", "#8a8f98"];

export const newId = () => Math.random().toString(36).slice(2, 10);

export function newFixed(name: string, color = COLORS[0]): FixedProfile {
  return { id: newId(), kind: "fixed", name, color, scheme: "socks5", host: "127.0.0.1", port: 7890, username: "", password: "", bypass: ["<local>", "127.0.0.1", "[::1]"] };
}
export function newPac(name: string, color = COLORS[2]): PacProfile {
  return { id: newId(), kind: "pac", name, color, source: "url", url: "", script: 'function FindProxyForURL(url, host) {\n  return "DIRECT";\n}\n', fetched: "", fetchedAt: 0, error: "" };
}
export function newSwitch(name: string, fallback: string, color = COLORS[1]): SwitchProfile {
  return { id: newId(), kind: "switch", name, color, rules: [], fallback };
}

export const DEFAULT_OPTIONS: Options = { refreshHours: 24, resolveIp: false, badge: true, quickSwitch: "", language: "auto", theme: "system" };

/** A first setup: a proxy at the port local tools such as Clash use, and an automatic profile that sends nothing to it yet. */
export function initialState(): State {
  const proxy = newFixed("Proxy");
  const auto = newSwitch("Auto", DIRECT);
  return { version: 1, active: SYSTEM, profiles: [proxy, auto], lists: [], options: { ...DEFAULT_OPTIONS, quickSwitch: auto.id } };
}

/** Fills in anything a saved or imported state is missing, so older saves keep working. */
export function normalise(s: Partial<State> | undefined): State {
  const base = initialState();
  if (!s || !Array.isArray(s.profiles)) return base;
  const profiles = s.profiles.filter((p) => p && typeof p.id === "string" && ["fixed", "pac", "switch"].includes(p.kind));
  const ids = new Set([DIRECT, SYSTEM, ...profiles.map((p) => p.id)]);
  return {
    version: 1,
    active: s.active && ids.has(s.active) ? s.active : SYSTEM,
    profiles,
    lists: Array.isArray(s.lists) ? s.lists : [],
    options: { ...DEFAULT_OPTIONS, ...s.options, theme: THEMES.includes(s.options?.theme as Theme) ? (s.options!.theme as Theme) : "system" },
  };
}

export const findProfile = (s: State, id: string) => s.profiles.find((p) => p.id === id);
export const findList = (s: State, id: string) => s.lists.find((l) => l.id === id);

/** Profiles a rule may send traffic to: direct, and any profile except the system one. */
export const targetsOf = (s: State, except?: string) => [DIRECT, ...s.profiles.filter((p) => p.id !== except).map((p) => p.id)];
