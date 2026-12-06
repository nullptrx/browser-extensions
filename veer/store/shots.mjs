// Store images for Veer: screenshots (1280×800) and promo tiles (440×280, 1400×560), in English and Chinese.
// Usage: npm run veer:build && node --import ./scripts/checks/hooks.mjs veer/store/shots.mjs [browser binary]
// Loads veer/dist in a headless Chrome for Testing with a made-up but realistic setup, captures the pages, then lays each one out
// on a page with a headline and captures that. Fetches GFWList and a Clash rule list for realistic counts (falls back
// to a short sample offline). Output: veer/store/images/.
import { spawn } from "node:child_process";
import fs, { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attach, BROWSER, cdp, ev, sleep, unpackedId } from "../../scripts/checks/browser/lib.mjs";
import { toBackup } from "../src/core/backup.ts";
import { parseList } from "../src/core/lists.ts";
import { freshLog, noteFailure, noteRequest, tabKey } from "../src/core/traffic.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, "../dist");
const OUT = resolve(HERE, "images");
fs.mkdirSync(OUT, { recursive: true });
// The coin, drawn as in src/icon.ts (a 16-unit grid), as SVG so it stays sharp at promo sizes.
const ICON = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#66a1ef"/><stop offset="1" stop-color="#2b7de9"/></linearGradient><mask id="m"><rect width="16" height="16" fill="#fff"/><path d="M4.5 5.35 L8 11.5 L11.5 5.35" stroke="#000" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></mask></defs><circle cx="8" cy="8" r="8" fill="url(#g)" mask="url(#m)"/></svg>`,
).toString("base64")}`;

/* ---------- Demo data ---------- */

async function text(url, fallback) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (r.ok) return await r.text();
  } catch {}
  console.log("warning: couldn't download", url, "- using a short sample, so the counts in the pictures will be small");
  return fallback;
}
const GFW_URL = "https://raw.githubusercontent.com/gfwlist/gfwlist/master/gfwlist.txt";
const CLASH_URL = "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/proxy.txt";
const gfw = await text(GFW_URL, "[AutoProxy 0.2.9]\n||google.com\n||youtube.com\n||twitter.com\n@@||cn.example.com\n");
const clash = await text(CLASH_URL, "payload:\n  - '+.google.com'\n  - '+.github.com'\n");
const listOf = (id, name, url, body, ago) => {
  const p = parseList(body, "auto");
  return { id, name, url, format: "auto", detected: p.format, updatedAt: Date.now() - ago, error: "", entries: p.entries.length, skipped: p.skippedCount, policies: p.policies };
};
const lists = [listOf("gfw", "GFWList", GFW_URL, gfw, 2 * 3600e3), listOf("clash", "Loyalsoldier proxy", CLASH_URL, clash, 5 * 3600e3)];

const state = (language) => ({
  version: 1,
  active: "auto",
  profiles: [
    { id: "clash", kind: "fixed", name: "Clash", color: "#2b7de9", scheme: "http", host: "127.0.0.1", port: 7890, username: "", password: "", bypass: ["<local>", "127.0.0.1", "[::1]"] },
    { id: "office", kind: "fixed", name: language === "zh" ? "公司代理" : "Office", color: "#e0763a", scheme: "https", host: "proxy.corp.example", port: 443, username: "me", password: "x", bypass: ["<local>", "*.corp.example"] },
    {
      id: "auto",
      kind: "switch",
      name: language === "zh" ? "自动切换" : "Auto",
      color: "#2f9c5c",
      fallback: "direct",
      rules: [
        { id: "r1", on: true, type: "domain", pattern: "github.com", target: "clash", note: "" },
        { id: "r2", on: true, type: "host", pattern: "*.corp.example", target: "office", note: language === "zh" ? "内网" : "Intranet" },
        { id: "r3", on: true, type: "ip", pattern: "10.0.0.0/8", target: "direct", note: "" },
        { id: "r4", on: true, type: "list", list: "gfw", target: "clash", policies: {}, exceptions: "direct", note: "" },
        { id: "r5", on: true, type: "list", list: "clash", target: "clash", policies: {}, exceptions: "direct", note: "" },
      ],
    },
    { id: "pac", kind: "pac", name: "PAC", color: "#6a5be0", source: "url", url: "https://example.com/proxy.pac", script: "", fetched: "", fetchedAt: 0, error: "" },
  ],
  lists,
  options: { refreshHours: 24, resolveIp: false, badge: true, quickSwitch: "auto", language },
});

// What the service worker would have recorded while browsing: the requests of a github.com tab (shown in the popup),
// a temporary rule added from the popup, and how many requests each rule decided (shown in the rules table).
const TAB = 7;
const tabLog = (() => {
  const log = freshLog("https://github.com/");
  const hit = (url, n) => {
    for (let i = 0; i < n; i++) noteRequest(log, url);
  };
  hit("https://github.com/", 34);
  hit("https://api.github.com/", 11);
  hit("https://github.githubassets.com/a.js", 16);
  hit("https://avatars.githubusercontent.com/u/1", 9);
  hit("https://objects.githubusercontent.com/o", 5);
  hit("https://collector.github.com/", 3);
  hit("https://fonts.gstatic.com/f", 4);
  hit("https://www.google-analytics.com/g", 2);
  hit("https://cdn.jsdelivr.net/x", 3);
  noteFailure(log, "https://fonts.gstatic.com/f", "net::ERR_TIMED_OUT");
  return log;
})();
const session = {
  [tabKey(TAB)]: tabLog,
  temp: { auto: [{ id: "t1", on: true, type: "domain", pattern: "huggingface.co", target: "clash", note: "" }] },
  hits: { "auto|t1": 14, "auto|r1": 268, "auto|r2": 41, "auto|r3": 7, "auto|r4": 1532, "auto|r4|x": 96, "auto|r5": 873, "auto|*": 4210 },
};

/* ---------- Browser ---------- */

const port = 9337;
const browser = spawn(process.argv[2] || BROWSER, [`--user-data-dir=${mkdtempSync(join(tmpdir(), "browser-ext-veer-"))}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", `--load-extension=${DIST}`, `--disable-extensions-except=${DIST}`, "about:blank"], { stdio: "ignore" });
process.on("uncaughtException", (e) => {
  console.log("FAIL", e.message);
  browser.kill();
  process.exit(1);
});
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  await sleep(200);
  try {
    ws = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl;
  } catch {}
}
const c = await cdp(ws);
await sleep(1500);
// The browser runs service workers of its own built-in extensions too, so find Veer's by its ID.
const ext = `chrome-extension://${await unpackedId(DIST)}`;
if (!(await c.send("Target.getTargets")).targetInfos.some((t) => t.type === "service_worker" && t.url === `${ext}/background.js`)) throw new Error("Veer's service worker isn't running");

async function page(w, h) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s);
  await c.send("Page.enable", {}, s);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: false }, s);
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, s);
  return s;
}
const go = async (s, url, wait = 1200) => {
  await c.send("Page.navigate", { url }, s);
  await sleep(wait);
};
const png = async (s, clip) => Buffer.from((await c.send("Page.captureScreenshot", clip ? { clip: { ...clip, scale: 1 } } : {}, s)).data, "base64").toString("base64");
const setValue = (sel, v) =>
  `(() => { const i = document.querySelector(${JSON.stringify(sel)}); const P = i instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`;

const words = {
  en: {
    popup: ["Switch proxies in one click", "See where every domain on the page goes, and send a slow one through a proxy in two clicks."],
    domains: ["Every domain the page uses", "Grouped by site, with the failed ones first. Pick a route for a whole site, just for now or for good."],
    rules: ["Route each site by your own rules", "Domains, wildcards, keywords, regex, IP ranges and rule lists, checked from the top, with a count of what each rule caught."],
    lists: ["Subscribe to Clash and GFWList rules", "Domain rules are looked up in a table, so even 100,000-line lists stay fast."],
    backup: ["Take your setup anywhere", "Export every profile, rule and list to one file, and import it on another computer."],
    tag: "Switch proxies by site",
    sub: "Rules · Clash & GFWList · PAC · Import & export",
    name: "Veer",
  },
  zh: {
    popup: ["一键切换代理", "本页每个域名走哪儿一目了然，哪个卡住了，点两下让它走代理。"],
    domains: ["本页用到的域名都在这儿", "按网站归在一起，打不开的排在前面。整个网站走哪儿，可以临时改，也可以记成规则。"],
    rules: ["按自己的规则自动选代理", "域名、通配符、关键字、正则、IP 段和订阅的规则列表，从上往下匹配，每条规则管了多少请求也看得到。"],
    lists: ["订阅 Clash 和 GFWList 规则", "域名规则查表匹配，10 万行的列表也不会拖慢上网。"],
    backup: ["设置随时备份，换台电脑接着用", "情景模式、规则和列表都导出成一个文件，到另一台电脑上导入就行。"],
    tag: "按网站自动切换代理",
    sub: "自定义规则 · Clash 和 GFWList · PAC · 导入导出",
    name: "Veer",
  },
};

const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
const frame = (title, note, img, kind) => `<!doctype html><meta charset=utf-8><style>
  *{box-sizing:border-box;margin:0} body{width:1280px;height:800px;overflow:hidden;background:#f1f3f5;font-family:${FONT};color:#1f2023;-webkit-font-smoothing:antialiased}
  h1{font-size:44px;font-weight:700;letter-spacing:-.01em} p{font-size:20px;line-height:1.5;color:#5f6368;margin-top:14px}
  .wide{padding:56px 80px 0} .wide img{display:block;margin-top:40px;width:1120px;border-radius:18px 18px 0 0;box-shadow:0 0 0 1px #e3e5e8,0 18px 50px rgba(0,0,0,.10)}
  .side{display:flex;align-items:center;gap:80px;height:800px;padding:0 110px} .side div{flex:1} .side img{width:340px;border-radius:18px;box-shadow:0 0 0 1px #e3e5e8,0 24px 60px rgba(0,0,0,.14)}
  .brand{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:600;margin-bottom:36px} .brand img{width:44px;box-shadow:none;border-radius:0}
</style>${kind === "side" ? `<div class=side><div><div class=brand><img src="${ICON}">${note[1]}</div><h1>${title}</h1><p>${note[0]}</p></div><img src="data:image/png;base64,${img}"></div>` : `<div class=wide><h1>${title}</h1><p>${note[0]}</p><img src="data:image/png;base64,${img}"></div>`}`;

const promo = (w, h, t) => `<!doctype html><meta charset=utf-8><style>
  *{margin:0;box-sizing:border-box} body{width:${w}px;height:${h}px;overflow:hidden;font-family:${FONT};-webkit-font-smoothing:antialiased;
  background:radial-gradient(circle at 80% 20%,#dbe9ff 0,transparent 55%),linear-gradient(135deg,#f8f9fa,#e8edf6);color:#1f2023;display:flex;align-items:center;gap:${h * (w < 600 ? 0.09 : 0.12)}px;padding:0 ${h * (w < 600 ? 0.13 : 0.2)}px}
  img{width:${h * (w < 600 ? 0.4 : 0.5)}px} h1{font-size:${h * (w < 600 ? 0.13 : 0.15)}px;font-weight:700;letter-spacing:-.01em;white-space:nowrap}
  h2{font-size:${h * (w < 600 ? 0.07 : 0.085)}px;font-weight:600;margin-top:${h * 0.03}px;white-space:nowrap}
  p{font-size:${h * 0.055}px;color:#5f6368;margin-top:${h * 0.05}px;${w < 600 ? "display:none" : ""}}
</style><img src="${ICON}"><div><h1>${t.name}</h1><h2>${t.tag}</h2><p>${t.sub}</p></div>`;

async function render(html, name, w = 1280, h = 800) {
  const file = join(mkdtempSync(join(tmpdir(), "browser-ext-shot-")), "f.html");
  fs.writeFileSync(file, html);
  const s = await page(w, h);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  await go(s, "file://" + file, 800);
  fs.writeFileSync(join(OUT, name), Buffer.from(await png(s), "base64"));
  console.log("wrote", name);
}

// The options pages at the width they're shown at, so they're neither scaled down nor mostly empty.
const opt = await page(1120, 620);
const optShot = () => png(opt, { x: 0, y: 0, width: 1120, height: 620 });
await go(opt, `${ext}/options.html`);
for (const lang of ["en", "zh"]) {
  const t = words[lang];
  const texts = { "list:gfw": gfw, "list:clash": clash };
  await ev(c, opt, `chrome.storage.local.clear().then(() => chrome.storage.local.set(${JSON.stringify({ state: state(lang), ...texts })}))`);
  await ev(c, opt, `chrome.storage.session.clear().then(() => chrome.storage.session.set(${JSON.stringify(session)}))`);
  await sleep(800);

  // Popup, over a github.com tab with its requests.
  const pop = await page(320, 760);
  await go(pop, `${ext}/popup.html?url=${encodeURIComponent("https://github.com/")}&tab=${TAB}`, 1500);
  const popShot = async () => png(pop, { x: 0, y: 0, width: 320, height: Math.min(await ev(c, pop, "document.body.scrollHeight"), 700) });
  await render(frame(t.popup[0], [t.popup[1], t.name], await popShot(), "side"), `${lang}-1-popup.png`);

  // The same popup's list of the page's domains.
  await ev(c, pop, `[...document.querySelectorAll("section button")].find((b) => b.textContent.startsWith(${JSON.stringify(lang === "zh" ? "本页" : "On this page")})).click()`);
  await sleep(600);
  await render(frame(t.domains[0], [t.domains[1], t.name], await popShot(), "side"), `${lang}-2-domains.png`);

  // Auto switch rules with a tested address.
  await go(opt, `${ext}/options.html#profile/auto`);
  await ev(c, opt, setValue(`input[aria-label="${lang === "zh" ? "搜索规则，或输入网址测试" : "Search rules or test an address"}"]`, "https://www.youtube.com/"));
  await sleep(1500);
  await render(frame(t.rules[0], [t.rules[1]], await optShot()), `${lang}-3-rules.png`);

  await go(opt, `${ext}/options.html#lists`);
  await render(frame(t.lists[0], [t.lists[1]], await optShot()), `${lang}-4-lists.png`);

  // Backup: export, and a Veer backup pasted in to import. The import card's note naming other extensions'
  // backups is left out.
  await go(opt, `${ext}/options.html#backup`);
  await ev(c, opt, setValue("textarea", JSON.stringify(toBackup(state(lang), {}))));
  await sleep(600);
  await ev(c, opt, "[...document.querySelectorAll('main div')].find((d) => !d.children.length && /SwitchyOmega/.test(d.textContent)).style.display = 'none'");
  await sleep(300);
  await render(frame(t.backup[0], [t.backup[1]], await optShot()), `${lang}-5-backup.png`);

  await render(promo(440, 280, t), `${lang}-promo-small.png`, 440, 280);
  await render(promo(1400, 560, t), `${lang}-promo-large.png`, 1400, 560);
}
console.log("lists:", lists.map((l) => `${l.name} ${l.entries} entries, ${l.skipped} skipped`).join("; "));
browser.kill();
process.exit(0);
