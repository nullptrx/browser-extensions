// Store images for Veer: screenshots (1280×800) and promo tiles (440×280, 1400×560), in English and Chinese.
// Usage: npm run veer:build && node --import ./scripts/checks/hooks.mjs veer/store/shots.mjs [browser binary]
// Loads veer/dist in a headless Edge with a made-up but realistic setup, captures the pages, then lays each one out
// on a page with a headline and captures that. Fetches GFWList and a Clash rule list for realistic counts (falls back
// to a short sample offline). Output: veer/store/images/.
import { spawn } from "node:child_process";
import fs, { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attach, cdp, EDGE, ev, sleep } from "../../scripts/checks/browser/lib.mjs";
import { parseList } from "../src/core/lists.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, "../dist");
const OUT = resolve(HERE, "images");
fs.mkdirSync(OUT, { recursive: true });
const ICON = fs.readFileSync(resolve(HERE, "../src/icon.webp")).toString("base64");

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

const omegaBackup = JSON.stringify({
  "+proxy": { name: "proxy", profileType: "FixedProfile", color: "#99ccee", fallbackProxy: { scheme: "socks5", host: "127.0.0.1", port: 1080 }, bypassList: [{ conditionType: "BypassCondition", pattern: "<local>" }] },
  "+auto switch": {
    name: "auto switch",
    profileType: "SwitchProfile",
    color: "#99dd99",
    defaultProfileName: "__ruleListOf_auto switch",
    rules: [
      { condition: { conditionType: "HostWildcardCondition", pattern: "*.github.com" }, profileName: "proxy" },
      { condition: { conditionType: "KeywordCondition", pattern: "google" }, profileName: "proxy" },
      { condition: { conditionType: "WeekdayCondition", startDay: 1, endDay: 5 }, profileName: "direct" },
    ],
  },
  "+__ruleListOf_auto switch": { name: "__ruleListOf_auto switch", profileType: "RuleListProfile", format: "AutoProxy", matchProfileName: "proxy", defaultProfileName: "direct", sourceUrl: GFW_URL, ruleList: "" },
  "-startupProfileName": "auto switch",
  schemaVersion: 2,
});

/* ---------- Browser ---------- */

const port = 9337;
const browser = spawn(process.argv[2] || EDGE, [`--user-data-dir=${mkdtempSync(join(tmpdir(), "browser-ext-veer-"))}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", `--load-extension=${DIST}`, `--disable-extensions-except=${DIST}`, "about:blank"], { stdio: "ignore" });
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
const worker = (await c.send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && /^chrome-extension:\/\/[a-p]{32}\/background\.js$/.test(t.url));
const ext = worker.url.replace("/background.js", "");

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
    popup: ["Switch proxies in one click", "See which rule sent the current site where, and add a rule for it in two clicks."],
    rules: ["Route each site by your own rules", "Domains, wildcards, keywords, regex, IP ranges and subscribed rule lists, checked from the top."],
    lists: ["Subscribe to Clash and GFWList rules", "Domain rules are looked up in a table, so even 100,000-line lists stay fast."],
    import: ["Bring your SwitchyOmega setup", "Import a SwitchyOmega or ZeroOmega backup. Anything that can't carry over is listed."],
    tag: "Switch proxies by site",
    sub: "Rules · Clash & GFWList · PAC · SwitchyOmega import",
    name: "Veer",
  },
  zh: {
    popup: ["一键切换代理", "看清当前网站走哪个代理、命中哪条规则，两下就能加规则。"],
    rules: ["按自己的规则自动选代理", "域名、通配符、关键字、正则、IP 段和订阅的规则列表，从上往下匹配。"],
    lists: ["订阅 Clash 和 GFWList 规则", "域名规则查表匹配，10 万行的列表也不会拖慢上网。"],
    import: ["从 SwitchyOmega 搬过来", "直接导入 SwitchyOmega 或 ZeroOmega 的备份，没能原样导入的逐条列出。"],
    tag: "按网站自动切换代理",
    sub: "自定义规则 · Clash 和 GFWList · PAC · 导入 SwitchyOmega",
    name: "Veer",
  },
};

const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
const frame = (title, note, img, kind) => `<!doctype html><meta charset=utf-8><style>
  *{box-sizing:border-box;margin:0} body{width:1280px;height:800px;overflow:hidden;background:#f3f3ef;font-family:${FONT};color:#171717;-webkit-font-smoothing:antialiased}
  h1{font-size:44px;font-weight:700;letter-spacing:-.01em} p{font-size:20px;line-height:1.5;color:#62666b;margin-top:14px}
  .wide{padding:56px 80px 0} .wide img{display:block;margin-top:40px;width:1120px;border-radius:18px 18px 0 0;box-shadow:0 0 0 1px #e4e4e0,0 18px 50px rgba(0,0,0,.10)}
  .side{display:flex;align-items:center;gap:80px;height:800px;padding:0 110px} .side div{flex:1} .side img{width:380px;border-radius:18px;box-shadow:0 0 0 1px #e4e4e0,0 24px 60px rgba(0,0,0,.14)}
  .brand{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:600;margin-bottom:36px} .brand img{width:44px;box-shadow:none;border-radius:0}
</style>${kind === "side" ? `<div class=side><div><div class=brand><img src="data:image/webp;base64,${ICON}">${note[1]}</div><h1>${title}</h1><p>${note[0]}</p></div><img src="data:image/png;base64,${img}"></div>` : `<div class=wide><h1>${title}</h1><p>${note[0]}</p><img src="data:image/png;base64,${img}"></div>`}`;

const promo = (w, h, t) => `<!doctype html><meta charset=utf-8><style>
  *{margin:0;box-sizing:border-box} body{width:${w}px;height:${h}px;overflow:hidden;font-family:${FONT};-webkit-font-smoothing:antialiased;
  background:radial-gradient(circle at 80% 20%,#dbe9ff 0,transparent 55%),linear-gradient(135deg,#f7f7f5,#e9efe8);color:#171717;display:flex;align-items:center;gap:${h * (w < 600 ? 0.09 : 0.12)}px;padding:0 ${h * (w < 600 ? 0.13 : 0.2)}px}
  img{width:${h * (w < 600 ? 0.4 : 0.5)}px} h1{font-size:${h * (w < 600 ? 0.13 : 0.15)}px;font-weight:700;letter-spacing:-.01em;white-space:nowrap}
  h2{font-size:${h * (w < 600 ? 0.07 : 0.085)}px;font-weight:600;margin-top:${h * 0.03}px;white-space:nowrap}
  p{font-size:${h * 0.055}px;color:#62666b;margin-top:${h * 0.05}px;${w < 600 ? "display:none" : ""}}
</style><img src="data:image/webp;base64,${ICON}"><div><h1>${t.name}</h1><h2>${t.tag}</h2><p>${t.sub}</p></div>`;

async function render(html, name, w = 1280, h = 800) {
  const file = join(mkdtempSync(join(tmpdir(), "browser-ext-shot-")), "f.html");
  fs.writeFileSync(file, html);
  const s = await page(w, h);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  await go(s, "file://" + file, 800);
  fs.writeFileSync(join(OUT, name), Buffer.from(await png(s), "base64"));
  console.log("wrote", name);
}

const opt = await page(1280, 900);
await go(opt, `${ext}/options.html`);
for (const lang of ["en", "zh"]) {
  const t = words[lang];
  const texts = { "list:gfw": gfw, "list:clash": clash };
  await ev(c, opt, `chrome.storage.local.clear().then(() => chrome.storage.local.set(${JSON.stringify({ state: state(lang), ...texts })}))`);
  await sleep(800);

  // Popup, over github.com.
  const pop = await page(340, 760);
  await go(pop, `${ext}/popup.html?url=${encodeURIComponent("https://github.com/")}`, 1500);
  const popH = await ev(c, pop, "document.body.scrollHeight");
  const popImg = await png(pop, { x: 0, y: 0, width: 340, height: popH });
  await render(frame(t.popup[0], [t.popup[1], t.name], popImg, "side"), `${lang}-1-popup.png`);

  // Auto switch rules with a tested address.
  await go(opt, `${ext}/options.html#profile/auto`);
  await ev(c, opt, setValue('input[placeholder^="https://www.example"]', "https://www.youtube.com/"));
  await sleep(1500);
  await render(frame(t.rules[0], [t.rules[1]], await png(opt, { x: 0, y: 0, width: 1280, height: 900 })), `${lang}-2-rules.png`);

  await go(opt, `${ext}/options.html#lists`);
  await render(frame(t.lists[0], [t.lists[1]], await png(opt, { x: 0, y: 0, width: 1280, height: 900 })), `${lang}-3-lists.png`);

  await go(opt, `${ext}/options.html#backup`);
  await ev(c, opt, setValue("textarea", omegaBackup));
  await sleep(600);
  // The export card is left out so the import preview fits.
  await ev(c, opt, "document.querySelector('main section').style.display = 'none'");
  await sleep(300);
  await render(frame(t.import[0], [t.import[1]], await png(opt, { x: 0, y: 0, width: 1280, height: 900 })), `${lang}-4-import.png`);

  await render(promo(440, 280, t), `${lang}-promo-small.png`, 440, 280);
  await render(promo(1400, 560, t), `${lang}-promo-large.png`, 1400, 560);
}
console.log("lists:", lists.map((l) => `${l.name} ${l.entries} entries, ${l.skipped} skipped`).join("; "));
browser.kill();
process.exit(0);
