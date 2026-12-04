// Checks veer/src/core/engine.ts: rule matching, first-match order, nested profiles, bypass lists, IP
// ranges, and that the generated PAC script (run in a sandbox the way Chrome runs it) gives the same
// answers as `route` for thousands of addresses.
import assert from "node:assert/strict";
import vm from "node:vm";
import { bypassEntry, compile, entryOf, hostWildcard, inCidr, parseCidr, parseIp, route, toPac, wildcardRegex, type Entry, type ListEntries } from "../../veer/src/core/engine.ts";
import { DIRECT, initialState, newFixed, newPac, newSwitch, type ListRule, type PatternRule, type State } from "../../veer/src/core/model.ts";

let n = 0;
const eq = (a: unknown, b: unknown, why?: string) => { if (why === undefined) assert.deepEqual(a, b); else assert.deepEqual(a, b, why); n++; };
const ok = (v: boolean, why = "") => { assert.ok(v, why); n++; };

/** Runs a PAC script with the helpers Chrome provides that it uses (only dnsResolve here). */
function pacOf(script: string, dns: Record<string, string> = {}) {
  const sandbox: Record<string, unknown> = { dnsResolve: (h: string) => dns[h] ?? null, isPlainHostName: (h: string) => !h.includes(".") };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { timeout: 2000 });
  return (url: string, host?: string) => (sandbox.FindProxyForURL as (u: string, h: string) => string)(url, host ?? new URL(url).hostname.replace(/^\[|\]$/g, ""));
}

// ---------- IP parsing ----------
eq(parseIp("10.1.2.3"), [0x0a01, 0x0203]);
eq(parseIp("256.1.1.1"), null);
eq(parseIp("::1"), [0, 0, 0, 0, 0, 0, 0, 1]);
eq(parseIp("[2001:db8::8a2e:370:7334]"), [0x2001, 0xdb8, 0, 0, 0, 0x8a2e, 0x370, 0x7334]);
eq(parseIp("::ffff:1.2.3.4"), [0, 0, 0, 0, 0, 0xffff, 0x0102, 0x0304]);
eq(parseIp("1:2:3:4:5:6:7:8"), [1, 2, 3, 4, 5, 6, 7, 8]);
for (const bad of ["1:2:3", "1::2::3", "example.com", "1.2.3", "::g", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7::8"]) eq(parseIp(bad), null, bad);
ok(inCidr(parseIp("10.200.0.1")!, parseCidr("10.0.0.0/8")!));
ok(!inCidr(parseIp("11.0.0.1")!, parseCidr("10.0.0.0/8")!));
ok(inCidr(parseIp("192.168.1.77")!, parseCidr("192.168.1.64/26")!));
ok(!inCidr(parseIp("192.168.1.128")!, parseCidr("192.168.1.64/26")!));
ok(inCidr(parseIp("fd12::1")!, parseCidr("fd00::/8")!));
ok(!inCidr(parseIp("fe80::1")!, parseCidr("fd00::/8")!));
ok(!inCidr(parseIp("10.0.0.1")!, parseCidr("::/0")!), "v4 never in a v6 range");
ok(inCidr(parseIp("1.2.3.4")!, parseCidr("0.0.0.0/0")!));
ok(inCidr(parseIp("1.2.3.4")!, parseCidr("1.2.3.4")!));
eq(parseCidr("10.0.0.0/33"), null);
eq(parseCidr("10.0.0.0/x"), null);

// ---------- Patterns ----------
eq(hostWildcard("*.example.com"), { t: "suffix", v: "example.com" });
eq(hostWildcard(".example.com"), { t: "suffix", v: "example.com" });
eq(hostWildcard("**.example.com"), { t: "subs", v: "example.com" });
eq(bypassEntry("*.example.com"), { t: "subs", v: "example.com" });
eq(bypassEntry(".example.com"), { t: "subs", v: "example.com" });
eq(bypassEntry("example.com"), { t: "exact", v: "example.com" });
eq(bypassEntry("*example.com"), { t: "hostRegex", v: "^.*example\\.com$" });
eq(bypassEntry("http://example.com:8080"), { t: "exact", v: "example.com" });
eq(bypassEntry("[::1]"), { t: "cidr", v: "::1" });
eq(bypassEntry("127.0.0.1:8080"), { t: "cidr", v: "127.0.0.1" });
eq(bypassEntry("10.0.0.0/8"), { t: "cidr", v: "10.0.0.0/8" });
eq(hostWildcard("Example.COM"), { t: "exact", v: "example.com" });
eq(hostWildcard("*google*"), { t: "hostRegex", v: "^.*google.*$" });
eq(wildcardRegex("http://a.com/*?x"), "^http:\\/\\/a\\.com\\/.*.x$");
eq(entryOf("domain", ".Google.com"), { t: "suffix", v: "google.com" });
eq(entryOf("domain", "*.google.com"), { t: "suffix", v: "google.com" });
eq(entryOf("urlRegex", "("), null);
eq(entryOf("ip", "10.0.0.0/8"), { t: "cidr", v: "10.0.0.0/8" });
eq(entryOf("ip", "nope"), null);
eq(newFixed("x").scheme, "socks5", "new proxies start as SOCKS5 (Clash's 7890 takes both)");
eq(entryOf("keyword", "  "), null);

// ---------- A setup to route through ----------
function setup(): { state: State; lists: ListEntries; ids: Record<string, string> } {
  const state = initialState();
  state.profiles = [];
  const proxy = newFixed("Proxy");
  proxy.scheme = "http";
  proxy.host = "127.0.0.1";
  proxy.port = 7890;
  proxy.bypass = [];
  const socks = newFixed("Socks");
  Object.assign(socks, { scheme: "socks5", host: "10.0.0.2", port: 1080, bypass: ["<local>", "*.lan", "192.168.0.0/16"] });
  const https = newFixed("Secure");
  Object.assign(https, { scheme: "https", host: "proxy.example.net", port: 443, bypass: [] });
  const inner = newSwitch("Inner", proxy.id);
  const pac = newPac("Script");
  pac.source = "script";
  pac.script = 'function FindProxyForURL(url, host) { if (host == "pac.test") return "PROXY 9.9.9.9:99"; return "DIRECT"; }';
  const auto = newSwitch("Auto", DIRECT);
  const r = (type: PatternRule["type"], pattern: string, target: string, on = true): PatternRule => ({ id: `${type}:${pattern}`, on, type, pattern, target, note: "" });
  const list = (id: string, target: string, policies: Record<string, string> = {}): ListRule => ({ id: `list:${id}`, on: true, type: "list", list: id, target, policies, exceptions: DIRECT, note: "" });
  inner.rules = [r("domain", "inner.test", https.id)];
  auto.rules = [
    r("host", "exact.test", proxy.id),
    r("domain", "google.com", proxy.id),
    r("keyword", "tube", socks.id),
    r("domain", "mail.google.com", https.id), // never reached: google.com is earlier
    r("urlRegex", "^http://plain\\.test/path", https.id),
    r("ip", "10.0.0.0/8", socks.id),
    r("ip", "fd00::/8", https.id),
    r("host", "*.nested.test", inner.id),
    r("domain", "pac.test", pac.id),
    r("domain", "off.test", proxy.id, false),
    list("gfw", proxy.id),
    list("clash", proxy.id, { DIRECT: DIRECT, Secure: https.id }),
    r("domain", "late.test", socks.id),
    r("url", "*://wild.test:8080/*", https.id),
  ];
  state.profiles = [proxy, socks, https, inner, pac, auto];
  state.lists = [
    { id: "gfw", name: "gfw", url: "", format: "autoproxy", detected: "autoproxy", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: [] },
    { id: "clash", name: "clash", url: "", format: "clash", detected: "clash", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: ["DIRECT", "Secure", "Other"] },
  ];
  const gfw: Entry[] = [
    { t: "suffix", v: "blocked.test" },
    { t: "suffix", v: "late.test" },
    { t: "exact", v: "ok.blocked.test", exception: true },
    { t: "urlRegex", v: "^http://kw\\.test/" },
  ];
  const clash: Entry[] = [
    { t: "suffix", v: "cn.test", policy: "DIRECT" },
    { t: "subs", v: "sub.test", policy: "Secure" },
    { t: "keyword", v: "other", policy: "Other" },
    { t: "cidr", v: "203.0.113.0/24", policy: "DIRECT" },
  ];
  return { state, lists: { gfw, clash }, ids: { proxy: proxy.id, socks: socks.id, https: https.id, inner: inner.id, pac: pac.id, auto: auto.id } };
}

const { state, lists, ids } = setup();
const plan = compile(state, ids.auto, lists);
eq(plan.warnings, []);
const pac = pacOf(toPac(plan), { "dns.test": "10.1.1.1" });

const P = "PROXY 127.0.0.1:7890", S = "SOCKS5 10.0.0.2:1080; SOCKS 10.0.0.2:1080", H = "HTTPS proxy.example.net:443";
const CASES: [string, string][] = [
  ["https://exact.test/", P],
  ["https://www.exact.test/", "DIRECT"],
  ["https://google.com/", P],
  ["https://mail.google.com/", P], // first match wins
  ["https://notgoogle.com/", "DIRECT"],
  ["https://www.youtube.com/", S],
  ["http://plain.test/path/x", H],
  ["http://plain.test/other", "DIRECT"],
  ["http://10.20.30.40/", S],
  ["http://[fd00::5]/", H],
  ["http://dns.test/", "DIRECT"], // IP rules don't look hosts up unless asked
  ["https://a.nested.test/", P], // into Inner, its fallback
  ["https://inner.test/", "DIRECT"], // inner.test itself isn't *.nested.test
  ["https://x.inner.nested.test/", P],
  ["https://pac.test/", "PROXY 9.9.9.9:99"],
  ["https://off.test/", "DIRECT"],
  ["https://blocked.test/", P],
  ["https://ok.blocked.test/", "DIRECT"], // exception
  ["https://deep.ok.blocked.test/", P],
  ["http://kw.test/a", P],
  ["https://late.test/", P], // the list comes before the later rule
  ["https://cn.test/", "DIRECT"],
  ["https://www.cn.test/", "DIRECT"],
  ["https://sub.test/", "DIRECT"], // subs only
  ["https://a.sub.test/", H],
  ["https://another.test/", P], // policy "Other" isn't mapped: the rule's target
  ["http://203.0.113.9/", "DIRECT"],
  ["http://wild.test:8080/x", H],
  ["http://wild.test/x", "DIRECT"],
  ["https://unknown.test/", "DIRECT"],
];
for (const [url, want] of CASES) {
  const d = route(plan, url);
  const got = d.answer === "PAC" ? pac(url) : d.answer;
  eq(got, want, `route ${url}`);
  eq(pac(url), want, `pac ${url}`);
}
// Explaining a decision.
{
  const d = route(plan, "https://www.youtube.com/");
  // Socks has a bypass list, so it is a profile of its own in the plan.
  eq(d.path.map((x) => x.profile), [ids.auto, ids.socks]);
  eq(d.path[0].origin?.rule, "keyword:tube");
  const n2 = route(plan, "https://a.nested.test/");
  eq(n2.path.map((x) => x.profile), [ids.auto, ids.inner]);
  ok(!!n2.path[1].fallback);
  const e = route(plan, "https://ok.blocked.test/");
  ok(!!e.path[0].origin?.exception);
  const f = route(plan, "https://unknown.test/");
  ok(!!f.path[0].fallback);
  ok(route(plan, "http://dns.test/").needsDns, "an IP rule was skipped for want of a lookup");
}
// With lookups on, the host is resolved for IP rules.
{
  const s2 = setup();
  s2.state.options.resolveIp = true;
  const p2 = compile(s2.state, s2.ids.auto, s2.lists);
  const run = pacOf(toPac(p2), { "dns.test": "10.1.1.1", "cn.dns.test": "203.0.113.5" });
  eq(run("http://dns.test/"), S);
  eq(run("http://cn.dns.test/"), "DIRECT");
  eq(run("https://google.com/"), P, "a table match before the IP rules needs no lookup");
}
// A fixed proxy with a bypass list, used directly as the root.
{
  const s3 = setup();
  const p3 = compile(s3.state, s3.ids.socks, s3.lists);
  const run = pacOf(toPac(p3));
  eq(run("http://printer/"), "DIRECT");
  eq(run("http://nas.lan/"), "DIRECT");
  eq(run("http://lan.test/"), S, "*.lan is only below lan");
  eq(run("http://lan/"), "DIRECT");
  eq(run("http://192.168.3.4/"), "DIRECT");
  eq(run("https://example.com/"), S);
  eq(route(p3, "http://nas.lan/").answer, "DIRECT");
}
// Loops and missing pieces don't hang or throw.
{
  const s4 = setup();
  const a = newSwitch("A", DIRECT), b = newSwitch("B", DIRECT);
  a.rules = [{ id: "x", on: true, type: "domain", pattern: "loop.test", target: b.id, note: "" }];
  b.rules = [{ id: "y", on: true, type: "domain", pattern: "loop.test", target: a.id, note: "" }, { id: "z", on: true, type: "list", list: "gone", target: DIRECT, policies: {}, exceptions: DIRECT, note: "" }];
  s4.state.profiles.push(a, b);
  const p4 = compile(s4.state, a.id, s4.lists);
  ok(p4.warnings.some((w) => w.startsWith("loop")), "loop reported");
  ok(p4.warnings.some((w) => w.startsWith("missing list")), "missing list reported");
  eq(pacOf(toPac(p4))("https://loop.test/"), "DIRECT");
  eq(route(p4, "https://loop.test/").answer, "DIRECT");
}

// ---------- route and the PAC script agree, on random rules and addresses ----------
{
  let seed = 7;
  const rand = (k: number) => ((seed = (seed * 1103515245 + 12345) >>> 0) >>> 8) % k;
  const words = ["a", "b", "cdn", "api", "mail", "x"];
  const tlds = ["test", "example", "co.test"];
  const name = () => `${words[rand(words.length)]}${rand(3) ? "" : rand(9)}.${tlds[rand(tlds.length)]}`;
  for (let round = 0; round < 20; round++) {
    const s = setup();
    const auto = s.state.profiles.find((p) => p.id === s.ids.auto)!;
    if (auto.kind !== "switch") throw new Error();
    const targets = [DIRECT, s.ids.proxy, s.ids.socks, s.ids.https, s.ids.inner];
    const types = ["domain", "host", "keyword", "hostRegex", "url", "urlRegex", "ip"] as const;
    auto.rules = Array.from({ length: 40 }, (_, i) => {
      const type = types[rand(types.length)];
      const pattern =
        type === "domain" ? name() : type === "host" ? (rand(2) ? `*.${name()}` : rand(2) ? name() : `*${words[rand(words.length)]}*`) : type === "keyword" ? words[rand(words.length)]
        : type === "hostRegex" ? `^${words[rand(words.length)]}\\d?\\.` : type === "url" ? `*://${name()}/*` : type === "urlRegex" ? `^https?://[^/]*${words[rand(words.length)]}` : `10.${rand(4)}.0.0/${8 + rand(16)}`;
      return { id: `r${i}`, on: rand(10) > 0, type, pattern, target: targets[rand(targets.length)], note: "" } as PatternRule;
    });
    const p = compile(s.state, s.ids.auto, s.lists);
    const run = pacOf(toPac(p));
    for (let i = 0; i < 150; i++) {
      const host = rand(6) ? `${rand(2) ? words[rand(words.length)] + "." : ""}${name()}` : `10.${rand(4)}.${rand(256)}.${rand(256)}`;
      const url = `${rand(2) ? "https" : "http"}://${host}/${rand(2) ? "" : "p"}`;
      const d = route(p, url);
      const want = run(url);
      if (d.answer !== "PAC") eq(d.answer, want, `${url} round ${round}`);
    }
  }
}

console.log(`${n} checks passed`);
