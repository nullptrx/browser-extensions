// Checks veer/src/core/lists.ts (Clash, AutoProxy/GFWList, SwitchyOmega formats, domain lists) and
// veer/src/core/backup.ts (SwitchyOmega backups, own backups, merging), then routes real addresses
// through what was read to see the meanings come out as their sources describe.
import assert from "node:assert/strict";
import vm from "node:vm";
import { compile, route, toPac, type Entry } from "../../veer/src/core/engine.ts";
import { detect, parseList } from "../../veer/src/core/lists.ts";
import { merge, readBackup, toBackup } from "../../veer/src/core/backup.ts";
import { DIRECT, SYSTEM, initialState, newFixed, newSwitch, type ListRule, type State } from "../../veer/src/core/model.ts";

let n = 0;
const eq = (a: unknown, b: unknown, why?: string) => { if (why === undefined) assert.deepEqual(a, b); else assert.deepEqual(a, b, why); n++; };
const ok = (v: boolean, why = "") => { assert.ok(v, why); n++; };

/** A switch profile with just this list (matches → a proxy, exceptions → direct), and a function to ask where a URL goes. */
function through(entries: Entry[], policies: Record<string, string> = {}) {
  const s = initialState();
  const proxy = newFixed("P");
  proxy.bypass = [];
  const other = newFixed("O");
  Object.assign(other, { host: "10.9.9.9", port: 1, bypass: [] });
  const sw = newSwitch("S", DIRECT);
  const rule: ListRule = { id: "l", on: true, type: "list", list: "x", target: proxy.id, policies: Object.fromEntries(Object.entries(policies).map(([k, v]) => [k, v === "O" ? other.id : v === "P" ? proxy.id : v])), exceptions: DIRECT, note: "" };
  sw.rules = [rule];
  s.profiles = [proxy, other, sw];
  s.lists = [{ id: "x", name: "x", url: "", format: "auto", detected: "", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: [] }];
  const plan = compile(s, sw.id, { x: entries });
  const box: Record<string, unknown> = { dnsResolve: () => null };
  vm.createContext(box);
  vm.runInContext(toPac(plan), box);
  return (url: string) => {
    const a = route(plan, url).answer;
    const b = (box.FindProxyForURL as (u: string, h: string) => string)(url, new URL(url).hostname);
    assert.equal(a, b, `route and PAC differ on ${url}`);
    return a === "DIRECT" ? "direct" : a.includes("10.9.9.9") ? "other" : "proxy";
  };
}

// ---------- Detecting ----------
eq(detect("[AutoProxy 0.2.9]\n||google.com"), "autoproxy");
eq(detect("payload:\n  - '+.google.com'"), "clash");
eq(detect("DOMAIN-SUFFIX,google.com\nDOMAIN,x.com"), "clash");
eq(detect("mode: rule\nrules:\n  - DOMAIN-SUFFIX,google.com,Proxy"), "clash");
eq(detect("[SwitchyOmega Conditions]\n*.google.com"), "switchy");
eq(detect("; Summary\n#BEGIN\n[Wildcard]\n*.google.com/*\n#END"), "switchy");
eq(detect("google.com\nyoutube.com\n"), "domains");
eq(detect("||google.com\n@@||baidu.com"), "autoproxy");

// ---------- Clash rule-provider payloads ----------
{
  const p = parseList(`payload:
  - '+.google.com'
  - '.sub.test'
  - '*.one.test'
  - 'exact.test'
  - "*.*.two.test"
  # a comment
  - '10.0.0.0/8'
`);
  eq(p.format, "clash");
  eq(p.skippedCount, 0);
  const go = through(p.entries);
  eq(go("https://google.com/"), "proxy");
  eq(go("https://mail.google.com/"), "proxy");
  eq(go("https://xgoogle.com/"), "direct");
  eq(go("https://sub.test/"), "direct", ".x is only below x");
  eq(go("https://a.b.sub.test/"), "proxy");
  eq(go("https://one.test/"), "direct", "*.x is exactly one label");
  eq(go("https://a.one.test/"), "proxy");
  eq(go("https://a.b.one.test/"), "direct");
  eq(go("https://exact.test/"), "proxy");
  eq(go("https://www.exact.test/"), "direct", "a plain name in a domain payload is exact");
  eq(go("https://a.b.two.test/"), "proxy");
  eq(go("https://b.two.test/"), "direct");
  eq(go("http://10.1.2.3/"), "proxy");
}
{
  // Text format, classical behaviour, and lines a browser can't use.
  const p = parseList(`# classical, text
DOMAIN,exact.test
DOMAIN-SUFFIX,google.com
DOMAIN-KEYWORD,tube
DOMAIN-REGEX,^ads?\\d*\\.
DOMAIN-WILDCARD,img?.wild.test
IP-CIDR,192.168.0.0/16,no-resolve
IP-CIDR6,2001:db8::/32
GEOIP,CN
PROCESS-NAME,curl
DST-PORT,22
AND,((DOMAIN,a.com),(NETWORK,UDP))
RULE-SET,foo
IP-CIDR,999.0.0.0/8
// another comment
`, "clash");
  eq(p.entries.length, 7);
  eq(p.skippedCount, 6);
  eq(p.skipped.map((s) => [s.type, s.why]), [["GEOIP", "unsupported"], ["PROCESS-NAME", "unsupported"], ["DST-PORT", "unsupported"], ["AND", "unsupported"], ["RULE-SET", "ruleSet"], ["IP-CIDR", "invalid"]]);
  const go = through(p.entries);
  eq(go("https://exact.test/"), "proxy");
  eq(go("https://a.exact.test/"), "direct");
  eq(go("https://google.com/"), "proxy", "DOMAIN-SUFFIX includes the domain itself");
  eq(go("https://content-google.com/"), "direct", "but not a name that only ends the same way");
  eq(go("https://www.youtube.com/"), "proxy");
  eq(go("https://ad3.example.test/"), "proxy");
  eq(go("https://img1.wild.test/"), "proxy");
  eq(go("https://img12.wild.test/"), "direct");
  eq(go("http://192.168.4.4/"), "proxy");
  eq(go("http://[2001:db8::1]/"), "proxy");
}
{
  // The rules of a Clash config: policies per line, MATCH at the end.
  const p = parseList(`port: 7890
proxies:
  - name: "hk"
    type: ss
rules:
  - DOMAIN-SUFFIX,cn.test,DIRECT
  - DOMAIN-KEYWORD,google,Proxy
  - IP-CIDR,10.0.0.0/8,DIRECT,no-resolve
  - GEOIP,CN,DIRECT
  - MATCH,Final
dns:
  enable: true
`);
  eq(p.format, "clash");
  eq(p.policies, ["DIRECT", "Proxy", "Final"]);
  eq(p.entries.length, 4);
  eq(p.skippedCount, 1);
  const go = through(p.entries, { DIRECT: DIRECT, Final: "O" });
  eq(go("https://www.cn.test/"), "direct");
  eq(go("https://google.co.test/"), "proxy", "Proxy isn't mapped: the rule's own target");
  eq(go("http://10.0.0.5/"), "direct");
  eq(go("https://anything.test/"), "other", "MATCH catches the rest");
}
{
  // DIRECT needs no mapping; REJECT can't be done with proxy settings, so those lines are skipped.
  const p = parseList("rules:\n  - DOMAIN-SUFFIX,ads.test,REJECT\n  - DOMAIN,t.test,REJECT-DROP\n  - DOMAIN-SUFFIX,cn.test,DIRECT\n  - DOMAIN-SUFFIX,g.test,Proxy\n  - MATCH,DIRECT\n");
  eq(p.entries.length, 3);
  eq(p.skipped.map((x) => x.why), ["reject", "reject"]);
  const go = through(p.entries, {});
  eq(go("https://www.cn.test/"), "direct", "DIRECT without a mapping goes direct");
  eq(go("https://g.test/"), "proxy");
  eq(go("https://ads.test/"), "direct", "MATCH,DIRECT");
  eq(go("https://elsewhere.test/"), "direct");
  eq(parseList("payload:\n  - MATCH,REJECT\n").skipped[0]?.why, "reject");
}

// ---------- AutoProxy / GFWList ----------
const GFW = `[AutoProxy 0.2.9]
! Checksum: x
! comment
||google.com
||blocked.test/path
|https://prefix.test/
.keyword.test
plain.test
/^https?:\\/\\/regex\\.test\\//
*.wild.test/abc
@@||ok.google.com
@@|http://allowed.test
`;
{
  const p = parseList(GFW);
  eq(p.format, "autoproxy");
  eq(p.entries.length, 9);
  eq(p.entries.filter((e) => e.exception).length, 2);
  const go = through(p.entries);
  eq(go("https://google.com/"), "proxy");
  eq(go("https://www.google.com/"), "proxy");
  eq(go("https://ok.google.com/"), "direct", "@@ exceptions win over the list's other lines");
  eq(go("https://a.ok.google.com/"), "direct", "@@||x covers what is below x too");
  eq(go("https://blocked.test/"), "proxy");
  eq(go("https://prefix.test/"), "proxy");
  eq(go("https://prefix.test.other/"), "direct");
  eq(go("http://www.keyword.test/x"), "proxy");
  eq(go("https://www.keyword.test/"), "direct", "plain lines are keywords for http only (SwitchyOmega)");
  eq(go("http://plain.test/"), "proxy");
  eq(go("https://regex.test/"), "proxy");
  eq(go("http://a.wild.test/abc"), "proxy");
  eq(go("http://allowed.test/x"), "direct");
  eq(go("https://elsewhere.test/"), "direct");
  // The same list, Base64-encoded as GFWList publishes it (wrapped at 64 columns).
  const b64 = Buffer.from(GFW).toString("base64").replace(/(.{64})/g, "$1\n");
  const q = parseList(b64);
  eq(q.format, "autoproxy");
  eq(q.entries, p.entries);
  eq(parseList(b64, "autoproxy").entries, p.entries);
}

// ---------- SwitchyOmega formats ----------
{
  const p = parseList(`[SwitchyOmega Conditions]
; comment
@note hi
*.google.com
H: **.sub.test
HR: ^re\\.test$
U: http://url.test/*
UR: ^https://ur\\.test/
K: kw
Ip: 10.0.0.0/8
!internal.google.com
Lv: 2~3
T: 9~17
B: <local>
`);
  eq(p.format, "switchy");
  eq(p.skippedCount, 2);
  const go = through(p.entries);
  eq(go("https://google.com/"), "proxy");
  eq(go("https://internal.google.com/"), "direct");
  eq(go("https://sub.test/"), "direct");
  eq(go("https://a.sub.test/"), "proxy");
  eq(go("https://re.test/"), "proxy");
  eq(go("http://url.test/x"), "proxy");
  eq(go("https://ur.test/"), "proxy");
  eq(go("http://kw.example/"), "proxy");
  eq(go("http://10.2.3.4/"), "proxy");
  eq(go("http://printer/"), "proxy");
}
{
  const p = parseList(`[SwitchyOmega Conditions]
@with result
*.google.com +proxy
*.cn.test +direct
* +direct
`);
  eq(p.policies, ["proxy", "direct"]);
  const go = through(p.entries, { direct: DIRECT });
  eq(go("https://www.google.com/"), "proxy");
  eq(go("https://cn.test/"), "direct");
}
{
  const p = parseList(`; legacy
#BEGIN

[Wildcard]
*.google.com/*
!*.ok.google.com/*
@http://raw.test/*
plainword

[RegExp]
^https://re\\.test/

#END
ignored.test
`);
  eq(p.format, "switchy");
  const go = through(p.entries);
  eq(go("https://www.google.com/"), "proxy");
  eq(go("https://a.ok.google.com/"), "direct");
  eq(go("http://raw.test/x"), "proxy");
  eq(go("http://x.test/plainword"), "proxy");
  eq(go("https://re.test/"), "proxy");
  eq(go("https://ignored.test/"), "direct");
}

// ---------- Domain lists ----------
{
  const p = parseList(`# my list
google.com
.youtube.com
+.twitter.com
full:exact.test
domain:dom.test
keyword:kwd
regexp:^r\\d\\.test$
server=/dnsmasq.test/114.114.114.114
10.0.0.0/8
not a domain!
`, "domains");
  eq(p.format, "domains");
  eq(detect("google.com\nfull:exact.test\ndomain:dom.test\n"), "domains");
  eq(p.skippedCount, 1);
  const go = through(p.entries);
  eq(go("https://google.com/"), "proxy");
  eq(go("https://www.google.com/"), "proxy");
  eq(go("https://youtube.com/"), "proxy");
  eq(go("https://twitter.com/"), "proxy");
  eq(go("https://exact.test/"), "proxy");
  eq(go("https://a.exact.test/"), "direct");
  eq(go("https://a.dom.test/"), "proxy");
  eq(go("https://xkwdx.test/"), "proxy");
  eq(go("https://r7.test/"), "proxy");
  eq(go("https://a.dnsmasq.test/"), "proxy");
}

// ---------- A large list stays fast ----------
{
  const lines = Array.from({ length: 100_000 }, (_, i) => `DOMAIN-SUFFIX,site${i}.test`).join("\n");
  const t0 = performance.now();
  const p = parseList(lines);
  const parsed = performance.now() - t0;
  eq(p.entries.length, 100_000);
  const go = through(p.entries);
  const t1 = performance.now();
  for (let i = 0; i < 20_000; i++) go(`https://a.b.site${(i * 7919) % 150_000}.test/`);
  const per = (performance.now() - t1) / 20_000;
  ok(parsed < 1500, `parsing 100k lines took ${parsed.toFixed(0)} ms`);
  // Each call above runs both route and the PAC script; together still well under a tenth of a millisecond.
  ok(per < 0.1, `a lookup took ${per.toFixed(4)} ms`);
  console.log(`100k-line list: parsed in ${parsed.toFixed(0)} ms, route + PAC per address ${(per * 1000).toFixed(1)} µs`);
}

// ---------- SwitchyOmega backups ----------
const BAK = {
  schemaVersion: 2,
  "-startupProfileName": "auto switch",
  "-downloadInterval": 720,
  "-enableQuickSwitch": false,
  "+proxy": {
    profileType: "FixedProfile", name: "proxy", color: "#99ccee",
    fallbackProxy: { scheme: "socks5", host: "127.0.0.1", port: 1080 },
    bypassList: [{ conditionType: "BypassCondition", pattern: "127.0.0.1" }, { conditionType: "BypassCondition", pattern: "<local>" }],
    auth: { fallbackProxy: { username: "me", password: "pw" } },
  },
  "+http": { profileType: "FixedProfile", name: "http", fallbackProxy: { scheme: "http", host: "h.test", port: 3128 }, proxyForHttps: { scheme: "http", host: "other.test", port: 1 } },
  "+auto switch": {
    profileType: "SwitchProfile", name: "auto switch", color: "#99dd99", defaultProfileName: "__ruleListOf_auto switch",
    rules: [
      { condition: { conditionType: "HostWildcardCondition", pattern: "internal.example.com" }, profileName: "direct" },
      { condition: { conditionType: "HostWildcardCondition", pattern: "*.example.com|*.example.org" }, profileName: "proxy" },
      { condition: { conditionType: "KeywordCondition", pattern: "kw" }, profileName: "http" },
      { condition: { conditionType: "IpCondition", ip: "10.0.0.0", prefixLength: 8 }, profileName: "direct" },
      { condition: { conditionType: "TimeCondition", startHour: 9, endHour: 17 }, profileName: "proxy" },
      { condition: { conditionType: "BypassCondition", pattern: ".lan" }, profileName: "direct" },
      { condition: { conditionType: "UrlRegexCondition", pattern: "^https://re\\.test/" }, profileName: "pac" },
    ],
  },
  "+__ruleListOf_auto switch": {
    profileType: "RuleListProfile", name: "__ruleListOf_auto switch", format: "AutoProxy", sourceUrl: "https://example.test/gfwlist.txt",
    ruleList: "[AutoProxy]\n||blocked.test\n@@||ok.blocked.test\n", matchProfileName: "proxy", defaultProfileName: "direct",
  },
  "+pac": { profileType: "PacProfile", name: "pac", pacUrl: "", pacScript: "function FindProxyForURL(u, h) { return 'PROXY 7.7.7.7:7'; }" },
  "+shared list": { profileType: "RuleListProfile", name: "shared list", format: "Switchy", ruleList: "#BEGIN\n[Wildcard]\n*.shared.test/*\n#END", matchProfileName: "http", defaultProfileName: "direct" },
  "+uses list": { profileType: "SwitchProfile", name: "uses list", defaultProfileName: "direct", rules: [{ condition: { conditionType: "HostWildcardCondition", pattern: "*" }, profileName: "shared list" }] },
};
{
  const r = readBackup(JSON.stringify(BAK));
  ok(!("problem" in r));
  if ("problem" in r) throw new Error();
  eq(r.from, "switchyomega");
  const s = r.state;
  const byName = (name: string) => s.profiles.find((p) => p.name === name)!;
  eq(s.profiles.map((p) => p.name).sort(), ["auto switch", "http", "pac", "proxy", "shared list", "uses list"]);
  const proxy = byName("proxy");
  ok(proxy.kind === "fixed" && proxy.scheme === "socks5" && proxy.port === 1080 && proxy.username === "me" && proxy.password === "pw");
  eq(proxy.kind === "fixed" && proxy.bypass, ["127.0.0.1", "<local>"]);
  const auto = byName("auto switch");
  eq(s.active, auto.id, "startup profile");
  eq(s.options.refreshHours, 12);
  eq(s.lists.map((l) => [l.name, l.format, l.url]), [["auto switch", "autoproxy", "https://example.test/gfwlist.txt"], ["shared list", "switchy", ""]]);
  ok(auto.kind === "switch" && auto.fallback === DIRECT && auto.rules.length === 8, "rules, plus the folded rule list");
  eq(r.notes.map((x) => x.kind).sort(), ["condition", "keyword", "perScheme"]);
  // Route through the imported setup.
  const texts: Record<string, string> = r.texts;
  const lists = Object.fromEntries(s.lists.map((l) => [l.id, parseList(texts[l.id], l.format).entries]));
  const plan = compile(s, auto.id, lists);
  eq(plan.warnings, []);
  const box: Record<string, unknown> = { dnsResolve: () => null };
  vm.createContext(box);
  vm.runInContext(toPac(plan), box);
  const pac = (url: string) => (box.FindProxyForURL as (u: string, h: string) => string)(url, new URL(url).hostname);
  const S5 = "SOCKS5 127.0.0.1:1080; SOCKS 127.0.0.1:1080";
  eq(pac("https://internal.example.com/"), "DIRECT");
  eq(pac("https://example.com/"), S5, "*.example.com includes example.com in SwitchyOmega");
  eq(pac("https://a.example.org/"), S5, "| alternatives");
  eq(pac("http://kw.test/"), "PROXY h.test:3128");
  eq(pac("https://kw.test/"), "DIRECT", "keyword: http only");
  eq(pac("http://10.1.1.1/"), "DIRECT");
  eq(pac("http://nas.lan/"), "DIRECT");
  eq(pac("https://re.test/"), "PROXY 7.7.7.7:7", "an embedded PAC script");
  eq(pac("https://blocked.test/"), S5, "the folded rule list");
  eq(pac("https://ok.blocked.test/"), "DIRECT");
  eq(pac("https://elsewhere.test/"), "DIRECT");
  // The imported proxy's bypass list, when it is the profile in use.
  const direct = compile(s, proxy.id, lists);
  eq(route(direct, "http://localhost/").answer, "DIRECT");
  eq(route(direct, "http://127.0.0.1/").answer, "DIRECT");
  eq(route(direct, "https://example.net/").answer, S5);
  const uses = byName("uses list");
  const p2 = compile(s, uses.id, lists);
  eq(route(p2, "https://a.shared.test/").answer, "PROXY h.test:3128");
  eq(route(p2, "https://no.test/").answer, "DIRECT");
  // Base64 backups read the same.
  const b = readBackup(Buffer.from(JSON.stringify(BAK)).toString("base64"));
  ok(!("problem" in b) && b.state.profiles.length === 6);
  eq(readBackup("not json at all {"), { problem: "notJson" });
  eq(readBackup('{"schemaVersion": 3}'), { problem: "schema" });
  eq(readBackup('{"hello": 1}'), { problem: "unknown" });
}

// ---------- Own backups and merging ----------
{
  const s: State = initialState();
  s.lists = [{ id: "L1", name: "gfw", url: "https://x.test/l", format: "auto", detected: "", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: [] }];
  const sw = s.profiles.find((p) => p.kind === "switch")!;
  if (sw.kind !== "switch") throw new Error();
  sw.rules = [{ id: "r", on: true, type: "list", list: "L1", target: s.profiles[0].id, policies: { X: s.profiles[0].id }, exceptions: DIRECT, note: "" }];
  const back = readBackup(JSON.stringify(toBackup(s, { L1: "||a.test" })));
  ok(!("problem" in back));
  if ("problem" in back) throw new Error();
  eq(back.from, "veer");
  eq(back.state, s);
  eq(back.texts, { L1: "||a.test" });
  const m = merge(s, { L1: "||a.test" }, back);
  eq(m.state.profiles.length, 4);
  eq(m.state.profiles.map((p) => p.name), ["Proxy", "Auto", "Proxy (2)", "Auto (2)"]);
  eq(m.state.lists.map((l) => l.name), ["gfw", "gfw (2)"]);
  const added = m.state.profiles[3];
  if (added.kind !== "switch" || added.rules[0].type !== "list") throw new Error();
  eq(added.rules[0].target, m.state.profiles[2].id, "references follow the new ids");
  eq(added.rules[0].policies.X, m.state.profiles[2].id);
  eq(added.rules[0].list, m.state.lists[1].id);
  eq(m.texts[m.state.lists[1].id], "||a.test");
  eq(m.state.active, s.active, "merging doesn't switch profiles");
  ok(new Set(m.state.profiles.map((p) => p.id)).size === 4 && !m.state.profiles.some((p) => p.id === SYSTEM));
}

console.log(`${n} checks passed`);
