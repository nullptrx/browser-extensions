// Checks veer/src/core/sites.ts and traffic.ts: grouping hosts by site, the hosts a tab requested and their
// failures, rule hit counts, and temporary rules (they must win over the profile's own rules, in route() and in
// the generated PAC script alike).
import assert from "node:assert/strict";
import vm from "node:vm";
import { compile, route, toPac } from "../../veer/src/core/engine.ts";
import { DIRECT, newFixed, newSwitch, type PatternRule, type State } from "../../veer/src/core/model.ts";
import { domainChoices, siteOf } from "../../veer/src/core/sites.ts";
import { countHit, failureOf, fallbackKey, freshLog, groupLog, hitKey, MAX_HOSTS, noteFailure, noteRequest, putDomainRule, withTemp, type Hits } from "../../veer/src/core/traffic.ts";

let n = 0;
const eq = (a: unknown, b: unknown, why?: string) => { if (why === undefined) assert.deepEqual(a, b); else assert.deepEqual(a, b, why); n++; };
const ok = (v: boolean, why = "") => { assert.ok(v, why); n++; };

// ---------- Sites ----------
eq(siteOf("avatars.githubusercontent.com"), "githubusercontent.com");
eq(siteOf("github.com"), "github.com");
eq(siteOf("www.bbc.co.uk"), "bbc.co.uk");
eq(siteOf("news.sina.com.cn"), "sina.com.cn");
eq(siteOf("a.b.example.de"), "example.de");
eq(siteOf("10.0.0.1"), "10.0.0.1");
eq(siteOf("::1"), "::1");
eq(siteOf("localhost"), "localhost");
eq(siteOf("WWW.Example.COM."), "example.com");
eq(domainChoices("www.example.co.uk"), ["example.co.uk", "www.example.co.uk"]);
eq(domainChoices("a.b.github.com"), ["github.com", "b.github.com", "a.b.github.com"]);
eq(domainChoices("github.com"), ["github.com"]);
eq(domainChoices("192.168.1.1"), ["192.168.1.1"]);

// ---------- A tab's hosts ----------
eq(failureOf("net::ERR_TIMED_OUT"), "timeout");
eq(failureOf("net::ERR_CONNECTION_TIMED_OUT"), "timeout");
eq(failureOf("net::ERR_CONNECTION_RESET"), "reset");
eq(failureOf("net::ERR_CONNECTION_REFUSED"), "refused");
eq(failureOf("net::ERR_PROXY_CONNECTION_FAILED"), "proxy");
eq(failureOf("net::ERR_TUNNEL_CONNECTION_FAILED"), "proxy");
eq(failureOf("net::ERR_NAME_NOT_RESOLVED"), "dns");
eq(failureOf("net::ERR_CERT_AUTHORITY_INVALID"), "cert");
eq(failureOf("net::ERR_CONNECTION_CLOSED"), "closed");
eq(failureOf("net::ERR_FAILED"), "other");
for (const quiet of ["net::ERR_ABORTED", "net::ERR_BLOCKED_BY_CLIENT", "net::ERR_CACHE_MISS", "net::ERR_INTERNET_DISCONNECTED"]) eq(failureOf(quiet), null, quiet);

const log = freshLog("https://github.com/anthropics");
eq(log.page, "github.com");
ok(noteRequest(log, "https://github.com/a"));
ok(noteRequest(log, "https://github.com/b"));
ok(noteRequest(log, "https://api.github.com/x"));
ok(noteRequest(log, "https://avatars.githubusercontent.com/u/1"));
ok(noteRequest(log, "https://objects.githubusercontent.com/o"));
ok(noteRequest(log, "https://www.google-analytics.com/g"));
ok(!noteRequest(log, "data:text/plain,x"), "not a web address");
ok(!noteRequest(log, "chrome-extension://abc/x.js"));
eq(log.hosts["github.com"].n, 2);
eq(log.hosts["github.com"].url, "https://github.com/a", "keeps the first address");
ok(noteFailure(log, "https://avatars.githubusercontent.com/u/2", "net::ERR_TIMED_OUT"));
ok(!noteFailure(log, "https://github.com/c", "net::ERR_ABORTED"), "aborted requests aren't failures");
ok(!noteFailure(log, "https://never.example/x", "net::ERR_TIMED_OUT"), "a host never requested");
eq(log.hosts["avatars.githubusercontent.com"].bad, 1);

const full = freshLog("https://x.test/");
for (let i = 0; i < MAX_HOSTS; i++) noteRequest(full, `https://h${i}.x.test/`);
ok(!noteRequest(full, "https://one-more.x.test/"), "stops adding hosts at the limit");
ok(noteRequest(full, "https://h1.x.test/again"), "still counts known hosts");

const groups = groupLog(log, (_url, host) => (host.endsWith("github.com") ? "proxy" : DIRECT));
eq(groups.map((g) => g.site), ["github.com", "githubusercontent.com", "google-analytics.com"], "own site, then failures, then by requests");
eq(groups[0].own, true);
eq(groups[0].n, 3);
eq(groups[0].to, "proxy");
eq(groups[1].failed.map((h) => h.host), ["avatars.githubusercontent.com"]);
eq(groups[1].hosts[0].host, "avatars.githubusercontent.com", "failed hosts first in their group");
eq(groups[1].hosts[0].failure, "timeout");
const mixed = groupLog(log, (_url, host) => (host === "api.github.com" ? DIRECT : "proxy"));
eq(mixed[0].to, "mixed");

// ---------- Hits and temporary rules ----------
const proxy = { ...newFixed("P"), id: "p", scheme: "http" as const, host: "127.0.0.1", port: 9, bypass: [] };
const sw = { ...newSwitch("Auto", DIRECT), id: "auto" };
const rule = (id: string, pattern: string, target: string): PatternRule => ({ id, on: true, type: "domain", pattern, target, note: "" });
sw.rules = [rule("r1", "github.com", "p"), rule("r2", "example.com", DIRECT)];
const state: State = { version: 1, active: "auto", profiles: [proxy, sw], lists: [], options: { refreshHours: 0, resolveIp: false, badge: false, quickSwitch: "auto", language: "en" } };

const hits: Hits = {};
const plan = compile(state, "auto", {});
countHit(hits, route(plan, "https://github.com/"));
countHit(hits, route(plan, "https://api.github.com/"));
countHit(hits, route(plan, "https://other.test/"));
eq(hits, { [hitKey("auto", "r1")]: 2, [fallbackKey("auto")]: 1 });

// A temporary rule for example.com wins over the profile's own example.com rule.
const temp = { auto: [rule("t1", "example.com", "p")] };
eq(withTemp(state, {}), state, "no temporary rules: the same state");
const tplan = compile(withTemp(state, temp), "auto", {});
const d = route(tplan, "https://www.example.com/");
eq(d.answer, "PROXY 127.0.0.1:9");
eq(d.path[0].origin?.rule, "t1");
const pac = vm.createContext({ dnsResolve: () => null });
vm.runInContext(toPac(tplan), pac);
eq((pac.FindProxyForURL as (u: string, h: string) => string)("https://www.example.com/", "www.example.com"), "PROXY 127.0.0.1:9", "the PAC script agrees");
eq(state.profiles[1].kind === "switch" && state.profiles[1].rules.length, 2, "the saved state is untouched");

// Writing a rule for a domain replaces the earlier rule for the same domain and puts it first.
const put = putDomainRule(sw.rules, rule("r3", "example.com", "p"));
eq(put.map((r) => r.id), ["r3", "r1"]);

console.log(`${n} checks passed`);
