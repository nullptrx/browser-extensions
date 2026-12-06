import { spawn } from "node:child_process";
import fs, { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attach, cdp, BROWSER, ev, sleep, unpackedId } from "./lib.mjs";

// Usage: node scripts/checks/browser/proxy.mjs [browser binary] [folder for screenshots]
// The proxy switcher (veer/dist, build it first with `npm run veer:build`) in a real browser: two local
// HTTP proxies that answer every request themselves, so a page's text says which proxy (if any) carried it.
// The test hosts end in .test and don't exist, so a request that goes direct fails to load.
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../../../veer/dist");
const SHOTS = process.argv[3];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let failed = 0;
const check = (ok, what, got) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `  (got ${JSON.stringify(got)})`}`);
  if (!ok) failed++;
};

/* ---------- Two proxies ---------- */

const seen = [];
function proxy(name, port, login) {
  const s = http.createServer((q, r) => {
    if (login && q.headers["proxy-authorization"] !== "Basic " + Buffer.from(login).toString("base64")) {
      seen.push(`${name} 407 ${q.url}`);
      return r.writeHead(407, { "Proxy-Authenticate": 'Basic realm="test"', "Content-Type": "text/plain" }).end("login needed");
    }
    const u = new URL(q.url);
    seen.push(`${name} ${u.host}${u.pathname}`);
    r.writeHead(200, { "Content-Type": "text/html" }).end(`<title>${name}</title><pre id=r>${name} ${u.host}${u.pathname}${login ? " authed" : ""}</pre>`);
  });
  // https goes through CONNECT; noting the host is enough to show where it was routed.
  s.on("connect", (q, sock) => {
    seen.push(`${name} CONNECT ${q.url}`);
    sock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
  });
  return new Promise((ok) => s.listen(port, "127.0.0.1", () => ok(s)));
}
const P1 = 9431, P2 = 9432, P3 = 9433, DOWN = 9439;
// A list to subscribe to, served from loopback (which Chrome never sends through a proxy).
const LISTS = 9440;
const listServer = http.createServer((q, r) => {
  if (q.url === "/gfw.txt") return r.writeHead(200, { "Content-Type": "text/plain" }).end(Buffer.from("[AutoProxy 0.2.9]\n! c\n||gfw.test\n@@||ok.gfw.test\n|http://plain.test/\n").toString("base64"));
  r.writeHead(404).end();
});
await new Promise((ok) => listServer.listen(LISTS, "127.0.0.1", ok));
const servers = [listServer, await proxy("P1", P1), await proxy("P2", P2, "alice:s3cret"), await proxy("P3", P3, "bob:right")];

/* ---------- Browser ---------- */

const dir = mkdtempSync(join(tmpdir(), "browser-ext-veer-"));
const bin = process.argv[2] || BROWSER;
const port = 9334;
const browser = spawn(bin, [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", "--no-default-browser-check", `--load-extension=${DIST}`, `--disable-extensions-except=${DIST}`, "--window-size=1280,860", "about:blank"], { stdio: "ignore" });
const bye = (code) => {
  browser.kill();
  servers.forEach((s) => s.close());
  process.exit(code);
};
process.on("uncaughtException", (e) => {
  console.log("FAIL", e.message.slice(0, 400));
  bye(1);
});
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try {
    const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    ws = v.webSocketDebuggerUrl;
    console.log("#", v.Browser);
  } catch {}
}
const c = await cdp(ws);
await sleep(1500);
const errors = [];
c.on((m) => {
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
});

const { targetInfos } = await c.send("Target.getTargets");
// The browser runs service workers of its own built-in extensions too, so find Veer's by its ID.
const id = await unpackedId(DIST);
const worker = targetInfos.find((t) => t.type === "service_worker" && t.url === `chrome-extension://${id}/background.js`);
if (!worker) throw new Error("the extension's service worker isn't running");
const ext = worker.url.split("/").slice(0, 3).join("/");

async function open(url, w = 1280, h = 900) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s);
  await c.send("Page.enable", {}, s);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  await c.send("Page.navigate", { url }, s);
  await sleep(1200);
  return { s, targetId };
}
const shot = async (s, name, full = false) => {
  if (!SHOTS) return;
  const p = full ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: await ev(c, s, "innerWidth"), height: await ev(c, s, "document.documentElement.scrollHeight"), scale: 1 } } : {};
  fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await c.send("Page.captureScreenshot", p, s)).data, "base64"));
};

// An extension page to drive storage from.
const opt = await open(`${ext}/options.html`);
const store = (expr) => ev(c, opt.s, expr);

/** Saves a state (in the shape of veer/src/core/model.ts) and waits for the worker to apply it. */
const setting = () => store("new Promise(r => chrome.proxy.settings.get({}, d => r(JSON.stringify(d.value))))");
async function use(state) {
  const before = await setting();
  await store(`chrome.storage.local.set({ state: ${JSON.stringify(state)} })`);
  // Until Chrome's setting changes (or 2 s, when the new state gives the same setting).
  for (let i = 0; i < 20 && (await setting()) === before; i++) await sleep(100);
  await sleep(150);
}

/** The proxy mode Chrome has, once it is `want` (waiting up to 3 s for the worker to apply it). */
async function mode(want) {
  let got;
  for (let i = 0; i < 30; i++) {
    got = await store("new Promise(r => chrome.proxy.settings.get({}, d => r(d.value.mode + ' ' + d.levelOfControl)))");
    if (got === `${want} controlled_by_this_extension`) return true;
    await sleep(100);
  }
  console.log("     mode is", got);
  return false;
}

/** Loads a page in a normal tab and says what came back: a proxy's line, or "failed". */
const tab = await open("about:blank");
async function visit(url) {
  seen.length = 0;
  await c.send("Page.navigate", { url }, tab.s);
  await sleep(900);
  return ev(c, tab.s, "document.getElementById('r')?.innerText ?? 'failed'");
}

const fixed = (id, name, port, extra = {}) => ({ id, kind: "fixed", name, color: "#2b7de9", scheme: "http", host: "127.0.0.1", port, username: "", password: "", bypass: [], ...extra });
const options = { refreshHours: 0, resolveIp: false, badge: true, quickSwitch: "auto", language: "en" };
const base = (active, profiles, lists = []) => ({ version: 1, active, profiles, lists, options });

/* ---------- Fixed proxy ---------- */

await use(base("p1", [fixed("p1", "Proxy one", P1, { bypass: ["skip.test", "*.inner.test"] })]));
check(await mode("fixed_servers"), "fixed profile sets fixed_servers", null);
let got = await visit("http://site-a.test/x");
check(got === "P1 site-a.test/x", "fixed: request goes through P1", got);
got = await visit("http://skip.test/");
check(got === "failed" && !seen.length, "fixed: bypass list host goes direct", [got, seen]);
got = await visit("http://a.inner.test/");
check(got === "failed" && !seen.length, "fixed: *.inner.test bypassed", [got, seen]);
got = await visit("http://inner.test/");
check(got === "P1 inner.test/", "fixed: inner.test itself not bypassed by *.inner.test", got);

/* ---------- Login ---------- */

await use(base("p2", [fixed("p2", "Locked", P2, { username: "alice", password: "s3cret" })]));
got = await visit("http://site-b.test/y");
check(got === "P2 site-b.test/y authed", "login: the extension answers the proxy's 407", [got, seen]);
// A different proxy, since Chrome keeps a login that worked and sends it again by itself.
await use(base("p3", [fixed("p3", "Wrong", P3, { username: "bob", password: "wrong" })]));
got = await visit("http://site-c.test/z");
const tries = seen.filter((x) => x.startsWith("P3 407") && x.endsWith("/z")).length;
check(got === "failed" && tries >= 1 && tries <= 3, "login: a wrong password isn't retried in a loop", [got, seen]);

/* ---------- Auto switch with rules and a Clash list ---------- */

const clash = "payload:\n  - DOMAIN-SUFFIX,b.test,Locked\n  - DOMAIN-KEYWORD,video,Proxy\n  - DOMAIN,exact.test,Proxy\n  - GEOIP,CN,DIRECT\n  - MATCH,DIRECT\n";
const list = { id: "l1", name: "clash", url: "", format: "auto", detected: "", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: [] };
const auto = {
  id: "auto",
  kind: "switch",
  name: "Auto",
  color: "#2f9c5c",
  fallback: "direct",
  rules: [
    { id: "r1", on: true, type: "domain", pattern: "a.test", target: "p1", note: "" },
    { id: "r2", on: true, type: "host", pattern: "**.sub.test", target: "p1", note: "" },
    { id: "r3", on: false, type: "domain", pattern: "off.test", target: "p1", note: "" },
    { id: "r4", on: true, type: "list", list: "l1", target: "p1", policies: { Locked: "p2" }, exceptions: "direct", note: "" },
  ],
};
await store(`chrome.storage.local.set({ "list:l1": ${JSON.stringify(clash)} })`);
await use(base("auto", [fixed("p1", "Proxy one", P1), fixed("p2", "Locked", P2, { username: "alice", password: "s3cret", color: "#e0763a" }), auto], [list]));
check(await mode("pac_script"), "switch profile sets a PAC script", null);
const cases = [
  ["http://a.test/1", "P1 a.test/1"],
  ["http://www.a.test/2", "P1 www.a.test/2"],
  ["http://xa.test/", "failed"],
  ["http://sub.test/", "failed"],
  ["http://x.sub.test/", "P1 x.sub.test/"],
  ["http://off.test/", "failed"],
  ["http://b.test/", "P2 b.test/ authed"],
  ["http://cdn.b.test/", "P2 cdn.b.test/ authed"],
  ["http://myvideo.test/", "P1 myvideo.test/"],
  ["http://exact.test/", "P1 exact.test/"],
  ["http://www.exact.test/", "failed"],
  ["http://other.test/", "failed"],
];
for (const [url, want] of cases) {
  got = await visit(url);
  check(got === want, `switch: ${url} → ${want}`, [got, seen]);
}
await visit("https://secure.a.test/path");
check(seen.includes("P1 CONNECT secure.a.test:443"), "switch: https to a.test tunnels through P1", seen);

// The toolbar icon is painted for each tab (setIcon, then the title, so the title shows the painting worked).
await visit("http://www.a.test/badge");
const badgeTab = await store("chrome.tabs.query({}).then(ts => ts.find(t => (t.url||'').includes('www.a.test'))?.id ?? -1)");
await sleep(300);
const title = await store(`chrome.action.getTitle({ tabId: ${badgeTab} })`);
const badge = await store(`chrome.action.getBadgeText({ tabId: ${badgeTab} })`);
check(title === "Veer: Auto → Proxy one" && badge === "", "toolbar: tab on a.test is painted as going to Proxy one", [title, badge]);
await visit("http://other.test/");
await sleep(300);
const title2 = await store(`chrome.action.getTitle({ tabId: ${badgeTab} })`);
check(title2 === "Veer: Auto", "toolbar: tab going direct is painted as direct", title2);

/* ---------- What a tab requested, rule hits and temporary rules ---------- */

await visit("http://other.test/log");
await sleep(600);
const tabLog = await store(`chrome.storage.session.get('tab:${badgeTab}').then(r => r['tab:${badgeTab}'])`);
check(tabLog?.page === "other.test" && tabLog.hosts["other.test"]?.n >= 1 && tabLog.hosts["other.test"].bad >= 1, "log: the tab's hosts and failures are kept in memory", tabLog);
const hitCounts = await store("chrome.storage.session.get('hits').then(r => r.hits ?? {})");
// The Clash list ends with MATCH,DIRECT, so rule 4 decides everything the earlier rules don't.
check(hitCounts["auto|r1"] >= 2 && hitCounts["auto|r2"] >= 1 && hitCounts["auto|r4"] >= 4 && !hitCounts["auto|r3"], "hits: each rule counts the requests it decided", hitCounts);

/** Sets the temporary rules and waits for the worker to apply them. */
async function useTemp(temp) {
  const before = await setting();
  await store(`chrome.storage.session.set({ temp: ${JSON.stringify(temp)} })`);
  for (let i = 0; i < 20 && (await setting()) === before; i++) await sleep(100);
  await sleep(150);
}
await useTemp({ auto: [{ id: "t1", on: true, type: "domain", pattern: "other.test", target: "p1", note: "" }] });
got = await visit("http://other.test/");
check(got === "P1 other.test/", "temporary rule: other.test now goes through P1", got);
const savedRules = await store("chrome.storage.local.get('state').then(({state}) => state.profiles.find(p => p.id === 'auto').rules.length)");
check(savedRules === 4, "temporary rule: the saved profile is untouched", savedRules);
await useTemp({});
got = await visit("http://other.test/");
check(got === "failed", "temporary rule: gone once removed", got);

/* ---------- PAC script profile ---------- */

const pac = { id: "pac", kind: "pac", name: "Script", color: "#c256a8", source: "script", url: "", script: `function FindProxyForURL(url, host) { return dnsDomainIs(host, ".pac.test") ? "PROXY 127.0.0.1:${P1}" : "DIRECT"; }`, fetched: "", fetchedAt: 0, error: "" };
await use(base("pac", [pac]));
got = await visit("http://www.pac.test/");
check(got === "P1 www.pac.test/", "pac script: matching host goes to P1", got);
got = await visit("http://nopac.test/");
check(got === "failed", "pac script: other host goes direct", got);

// A PAC profile inside an auto switch, using its script.
await use(base("auto2", [pac, { id: "auto2", kind: "switch", name: "Auto 2", color: "#2f9c5c", fallback: "pac", rules: [] }]));
got = await visit("http://deep.pac.test/");
check(got === "P1 deep.pac.test/", "pac inside a switch: the embedded script decides", got);

/* ---------- Direct and system ---------- */

await use(base("direct", [fixed("p1", "Proxy one", P1)]));
check(await mode("direct"), "direct profile sets direct", null);
got = await visit("http://site-a.test/");
check(got === "failed" && !seen.length, "direct: nothing reaches the proxy", [got, seen]);

/* ---------- A proxy that is down: the error is recorded ---------- */

await store("chrome.storage.session.remove('errors')");
await use(base("down", [fixed("down", "Down", DOWN)]));
await visit("http://site-a.test/");
await sleep(500);
const errs = await store("chrome.storage.session.get('errors').then(r => r.errors ?? [])");
check(errs.length > 0 && /PROXY|TUNNEL|CONNECTION/i.test(errs[0].error), "proxy errors are recorded", errs);

/* ---------- Pages ---------- */

await use(base("auto", [fixed("p1", "Proxy one", P1), fixed("p2", "Locked", P2, { username: "alice", password: "s3cret", color: "#e0763a" }), auto], [list]));
// Fill in the list's counts the way the options page does.
await store(`chrome.storage.local.get('state').then(({state}) => { state.lists[0] = { ...state.lists[0], entries: 3, skipped: 2, detected: 'clash', policies: ['Locked', 'Proxy', 'DIRECT'], updatedAt: Date.now() }; return chrome.storage.local.set({ state }); })`);
await sleep(400);

const popup = await open(`${ext}/popup.html`, 360, 640);
const popText = await ev(c, popup.s, "document.body.innerText");
check(/Proxy one/.test(popText) && /Auto/.test(popText) && /Direct/.test(popText), "popup lists the profiles", popText.slice(0, 200));
await shot(popup.s, "popup");
// The popup opened for the tab whose last page (site-a.test, through the proxy that was down) failed.
const logPopup = await open(`${ext}/popup.html?url=${encodeURIComponent("http://site-a.test/")}&tab=${badgeTab}`, 360, 640);
const logText = await ev(c, logPopup.s, "document.body.innerText");
check(/On this page/.test(logText) && /site-a\.test/.test(logText) && /Proxy unreachable/.test(logText), "popup: the page's failed hosts are listed", logText.slice(0, 400));
await shot(logPopup.s, "popup-log");
await c.send("Target.closeTarget", { targetId: logPopup.targetId });
// Switch to Proxy one from the popup.
await ev(c, popup.s, "[...document.querySelectorAll('[role=radio]')].find(b => /Proxy one/.test(b.innerText)).click()");
await sleep(600);
check(await mode("fixed_servers"), "popup: clicking a profile switches to it", null);

await c.send("Page.navigate", { url: `${ext}/options.html#profile/auto` }, opt.s);
await sleep(1200);
const optText = await ev(c, opt.s, "document.body.innerText");
check(/Pattern/.test(optText) && /Hits/.test(optText) && /Everything else/.test(optText), "options: the auto switch editor shows", optText.slice(0, 200));
const typeIn = (sel, v) => `(() => { const i = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`;
const search = 'input[placeholder^="Search rules"]';
await ev(c, opt.s, typeIn(search, "http://cdn.b.test/"));
await sleep(500);
const explain = await ev(c, opt.s, "document.querySelector('[data-switch-editor]').innerText");
check(/Goes to\s*Locked/.test(explain) && /Rule 4 · clash: b\.test → Locked/.test(explain), "options: testing an address explains the rule", explain.slice(0, 200));
const hitRow = await ev(c, opt.s, "document.querySelectorAll('.rules tr.hit').length");
check(hitRow === 1, "options: the rule that matched is marked", hitRow);
await shot(opt.s, "options-switch", true);
await ev(c, opt.s, typeIn(search, "sub"));
await sleep(300);
const filtered = await ev(c, opt.s, "[...document.querySelectorAll('.rules input[aria-label=Pattern]')].map(i => i.value)");
check(JSON.stringify(filtered) === JSON.stringify(["**.sub.test"]), "options: words in the box filter the rules", filtered);
await ev(c, opt.s, typeIn(search, ""));
await c.send("Page.navigate", { url: `${ext}/options.html#lists` }, opt.s);
await sleep(1000);
await shot(opt.s, "options-lists", true);
await c.send("Page.navigate", { url: `${ext}/options.html#profile/p1` }, opt.s);
await sleep(1000);
await shot(opt.s, "options-fixed", true);

/* ---------- Subscribing to a list from the options page ---------- */

const setInput = (sel, v) => `(() => { const i = document.querySelector(${JSON.stringify(sel)}); const P = i instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`;
const clickText = (re) => `(() => { const b = [...document.querySelectorAll('button')].find(b => ${re}.test(b.innerText.trim())); if (!b) throw new Error('no button ${re}'); b.click(); })()`;
await c.send("Page.navigate", { url: `${ext}/options.html#lists` }, opt.s);
await sleep(900);
await ev(c, opt.s, clickText(/^Add a rule list$/));
await sleep(200);
await ev(c, opt.s, setInput('input[placeholder="https://…/rules.yaml"]', `http://127.0.0.1:${LISTS}/gfw.txt`));
await sleep(200);
await ev(c, opt.s, clickText(/^Add the list$/));
await sleep(1500);
const gfw = await store("chrome.storage.local.get('state').then(({state}) => ({ list: state.lists.find(l => l.name === 'gfw'), rule: state.profiles.find(p => p.id === 'auto').rules[0] }))");
check(gfw.list && gfw.list.entries === 3 && gfw.list.detected === "autoproxy" && gfw.list.url.endsWith("/gfw.txt"), "lists: subscribing by address fetches and parses (Base64 GFWList)", gfw.list);
check(gfw.rule?.type === "list" && gfw.rule.list === gfw.list?.id && gfw.rule.target === "p1", "lists: the new list is added at the top of the auto switch", gfw.rule);
await use(await store("chrome.storage.local.get('state').then(({state}) => ({ ...state, active: 'auto' }))"));
got = await visit("http://www.gfw.test/");
check(got === "P1 www.gfw.test/", "lists: ||gfw.test goes through P1", got);
got = await visit("http://ok.gfw.test/");
check(got === "failed", "lists: @@ exception goes direct", got);

/* ---------- Importing a SwitchyOmega backup ---------- */

const omega = {
  "+proxy": { name: "proxy", profileType: "FixedProfile", color: "#99ccee", fallbackProxy: { scheme: "http", host: "127.0.0.1", port: P1 }, bypassList: [{ conditionType: "BypassCondition", pattern: "<local>" }] },
  "+auto switch": { name: "auto switch", profileType: "SwitchProfile", color: "#99dd99", defaultProfileName: "direct", rules: [{ condition: { conditionType: "HostWildcardCondition", pattern: "*.omega.test" }, profileName: "proxy" }] },
  "-startupProfileName": "auto switch",
  schemaVersion: 2,
};
await c.send("Page.navigate", { url: `${ext}/options.html#backup` }, opt.s);
await sleep(900);
await ev(c, opt.s, setInput("textarea", JSON.stringify(omega)));
await sleep(300);
const preview = await ev(c, opt.s, "document.body.innerText");
check(/SwitchyOmega backup: 2 profiles/.test(preview), "import: the backup is recognised", preview.slice(preview.indexOf("Import"), preview.indexOf("Import") + 300));
await shot(opt.s, "options-import", true);
await ev(c, opt.s, clickText(/^Add to what I have$/));
await sleep(800);
const after = await store("chrome.storage.local.get('state').then(({state}) => state.profiles.map(p => p.name))");
check(after.includes("auto switch") && after.includes("proxy") && after.includes("Auto"), "import: profiles added beside the existing ones", after);
const omegaAuto = await store("chrome.storage.local.get('state').then(({state}) => state.profiles.find(p => p.name === 'auto switch').id)");
await use(await store(`chrome.storage.local.get('state').then(({state}) => ({ ...state, active: ${JSON.stringify(omegaAuto)} }))`));
got = await visit("http://omega.test/");
check(got === "P1 omega.test/", "import: *.omega.test (SwitchyOmega wildcard) includes omega.test itself", got);
got = await visit("http://elsewhere.test/");
check(got === "failed", "import: default is direct", got);

check(!errors.length, "no page errors", errors);
console.log(failed ? `${failed} failed` : "all passed");
bye(failed ? 1 : 0);
