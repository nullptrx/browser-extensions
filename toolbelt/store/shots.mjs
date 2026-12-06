// Store images for Toolbelt: screenshots (1280×800) and promo tiles (440×280, 1400×560), in English and Chinese.
// Usage: npm run toolbelt:build && node toolbelt/store/shots.mjs [browser binary]
// Loads toolbelt/dist in a headless Chrome for Testing, opens a JSON document from a local server and a few tools with
// made-up input, captures them, then lays each one out on a page with a headline and captures that. Needs python3 with
// Pillow for the icon at promo size. Output: toolbelt/store/images/.
import { execFileSync } from "node:child_process";
import fs, { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attach, BROWSER, cdp, ev, launch, sleep, unpackedId } from "../../scripts/checks/browser/lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, "../dist");
const OUT = resolve(HERE, "images");
fs.mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "browser-ext-toolbelt-"));
execFileSync("python3", [resolve(HERE, "../scripts/icons.py"), join(tmp, "icon.png")]);
const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
const ICON = dataUrl(join(tmp, "icon.png"), "image/png");
const TOOL_ICONS = ["json-formatter", "encode-decode", "timestamp", "code-format", "radix", "qr-code", "image-base64", "password", "totp"].map((n) =>
  dataUrl(resolve(HERE, `../src/icons/${n}.webp`), "image/webp"),
);

/* ---------- Demo data ---------- */

// An API response, opened as a page so the viewer formats it.
const ORDER = {
  id: "ord_8f3k2m9q",
  status: "shipped",
  created: "2026-11-28T09:41:07Z",
  customer: { id: 48213, name: "Avery Chen", email: "avery@example.com", vip: true },
  items: [
    { sku: "KB-75-BRN", title: "Mechanical keyboard, 75%", qty: 1, price: 129.0 },
    { sku: "MS-PRO-BLK", title: "Wireless mouse", qty: 2, price: 39.5 },
    { sku: "CB-USBC-2M", title: "USB-C cable, 2 m", qty: 3, price: 9.9 },
  ],
  shipping: { carrier: "UPS", tracking: "1Z999AA10123456784", eta: "2026-12-02", address: { city: "Seattle", country: "US" } },
  total: 247.7,
  currency: "USD",
  tags: ["gift", "express"],
  notes: null,
};
const srv = http.createServer((q, r) => {
  if (q.url.startsWith("/v2/orders/")) r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(ORDER));
  else r.writeHead(404).end("no");
});
await new Promise((ok) => srv.listen(9414, "127.0.0.1", ok));

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const JWT = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: "48213", name: "Avery Chen", role: "admin", iat: 1764900000, exp: 1764986400 })}.Xk3o2qH4pV9mL1sT7wR0cY5nB8eD6fJ2aU4iO1zQ_gM`;
const LIST = JSON.stringify([
  { id: 1, name: "Avery", email: "avery@example.com", roles: ["admin"], lastLogin: "2026-12-01T08:00:00Z" },
  { id: 2, name: "Sam", email: "sam@example.com", roles: ["editor", "viewer"], lastLogin: null },
  { id: 3, name: "Riley", roles: [], team: { id: 7, name: "Design" } },
], null, 2);

/* ---------- Browser ---------- */

const b = await launch(process.argv[2] || BROWSER, 9338);
process.on("uncaughtException", (e) => {
  console.log("FAIL", e.message);
  b.p.kill();
  process.exit(1);
});
const c = await cdp(b.ws);
await sleep(1500);
const ext = `chrome-extension://${await unpackedId(DIST)}`;

async function page(w, h, scale = 2) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s);
  await c.send("Page.enable", {}, s);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: scale, mobile: false }, s);
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, s);
  return s;
}
const go = async (s, url, wait = 1500) => {
  await c.send("Page.navigate", { url }, s);
  await sleep(wait);
};
const png = async (s, clip) => Buffer.from((await c.send("Page.captureScreenshot", clip ? { clip: { ...clip, scale: 1 } } : {}, s)).data, "base64").toString("base64");
const setValue = (sel, v) =>
  `(() => { const i = document.querySelector(${JSON.stringify(sel)}); const P = i instanceof HTMLTextAreaElement ? HTMLTextAreaElement : i instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event(i instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); })()`;
const click = (re) =>
  `(() => { const b = [...document.querySelectorAll('button,[role=radio],[role=tab]')].find((b) => ${re}.test(b.innerText.trim())); if (!b) throw new Error('no button ' + ${JSON.stringify(String(re))}); b.click(); })()`;

const words = {
  en: {
    viewer: ["JSON pages, readable", "Open an API response and it's shown as a tree you can fold and search. Click a row to copy its path or value."],
    popup: ["Every tool a click away", "Search from the toolbar and jump straight in."],
    json: ["Format, repair, edit and convert JSON", "Browse and edit as a tree, compare two documents, or turn JSON into YAML, CSV, TypeScript or Go."],
    encode: ["Encode and decode anything", "Base64, URL, JWT, Unicode, HTML entities, hashes, gzip and more, with times in tokens spelled out."],
    code: ["Beautify, minify, obfuscate", "Tidy or shrink JavaScript, CSS and HTML, and obfuscate JavaScript, all inside your browser."],
    tag: "Developer tools, all local",
    sub: "JSON · Encoding · Timestamps · QR codes · Code · Passwords",
    name: "Toolbelt",
    sample: /^Example$/,
  },
  zh: {
    viewer: ["JSON 网页，一眼看清", "打开接口返回的 JSON，直接显示成可折叠、可搜索的树。点一行就能复制它的路径或值。"],
    popup: ["所有工具，点一下就到", "在工具栏里搜索，直接打开要用的工具。"],
    json: ["JSON 格式化、修复、编辑、转换", "树形浏览和编辑，比对两份 JSON，或者转成 YAML、CSV、TypeScript、Go。"],
    encode: ["各种编码解码", "Base64、URL、JWT、Unicode、HTML 实体、摘要、gzip 等，令牌里的时间直接换算成日期。"],
    code: ["代码美化、压缩、混淆", "整理或压缩 JavaScript、CSS、HTML，混淆 JavaScript，全在浏览器里完成。"],
    tag: "开发小工具，全部本地运行",
    sub: "JSON · 编码解码 · 时间戳 · 二维码 · 代码 · 密码",
    name: "Toolbelt",
    sample: /^示例$/,
  },
};

const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
const frame = (title, note, img, kind) => `<!doctype html><meta charset=utf-8><style>
  *{box-sizing:border-box;margin:0} body{width:1280px;height:800px;overflow:hidden;background:#f1f3f5;font-family:${FONT};color:#1f2023;-webkit-font-smoothing:antialiased}
  h1{font-size:44px;font-weight:700;letter-spacing:-.01em} p{font-size:20px;line-height:1.5;color:#5f6368;margin-top:14px}
  .wide{padding:48px 80px 0} .wide img{display:block;margin-top:32px;width:1120px;border-radius:18px 18px 0 0;box-shadow:0 0 0 1px #e3e5e8,0 18px 50px rgba(0,0,0,.10)}
  .side{display:flex;align-items:center;gap:80px;height:800px;padding:0 110px} .side div{flex:1} .side img{width:380px;border-radius:18px;box-shadow:0 0 0 1px #e3e5e8,0 24px 60px rgba(0,0,0,.14)}
  .brand{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:600;margin-bottom:36px} .brand img{width:44px;box-shadow:none;border-radius:0}
</style>${kind === "side" ? `<div class=side><div><div class=brand><img src="${ICON}">${note[1]}</div><h1>${title}</h1><p>${note[0]}</p></div><img src="data:image/png;base64,${img}"></div>` : `<div class=wide><h1>${title}</h1><p>${note[0]}</p><img src="data:image/png;base64,${img}"></div>`}`;

const promo = (w, h, t) => {
  const small = w < 600;
  return `<!doctype html><meta charset=utf-8><style>
  *{margin:0;box-sizing:border-box} body{width:${w}px;height:${h}px;overflow:hidden;font-family:${FONT};-webkit-font-smoothing:antialiased;
  background:radial-gradient(circle at 85% 15%,#dbe9ff 0,transparent 55%),linear-gradient(135deg,#f8f9fa,#e8edf6);color:#1f2023;display:flex;align-items:center;gap:${h * (small ? 0.09 : 0.1)}px;padding:0 ${h * 0.13}px}
  .icon{width:${h * 0.4}px;flex:none} h1{font-size:${h * (small ? 0.13 : 0.14)}px;font-weight:700;letter-spacing:-.01em;white-space:nowrap}
  h2{font-size:${h * (small ? 0.07 : 0.075)}px;font-weight:600;margin-top:${h * 0.03}px;white-space:nowrap}
  p{font-size:${h * 0.05}px;color:#5f6368;margin-top:${h * 0.045}px;white-space:nowrap}
  .tools{display:grid;grid-template-columns:repeat(3,${h * 0.13}px);gap:${h * 0.03}px;margin-left:auto} .tools img{width:100%;border-radius:22%}
  p{display:none} ${small ? ".tools{display:none}" : ""}
</style><img class=icon src="${ICON}"><div><h1>${t.name}</h1><h2>${t.tag}</h2><p>${t.sub}</p></div><div class=tools>${TOOL_ICONS.map((s) => `<img src="${s}">`).join("")}</div>`;
};

async function render(html, name, w = 1280, h = 800) {
  const file = join(tmp, `${name}.html`);
  fs.writeFileSync(file, html);
  const s = await page(w, h, 1);
  await go(s, "file://" + file, 800);
  fs.writeFileSync(join(OUT, name), Buffer.from(await png(s), "base64"));
  console.log("wrote", name);
}

// Pages captured a little wider than they're shown (1120 px), so the whole tool list fits.
const W = 1500;
const H = 850;
const app = await page(W, H);
const appShot = () => png(app, { x: 0, y: 0, width: W, height: H });
await go(app, `${ext}/app.html?tool=json`);
for (const lang of ["en", "zh"]) {
  const t = words[lang];
  await ev(c, app, `chrome.storage.sync.set({ language: ${JSON.stringify(lang)}, autoJson: true, openIn: "tab" })`);
  await sleep(500);

  // A JSON document opened as a page.
  const viewer = await page(W, H);
  await go(viewer, "http://127.0.0.1:9414/v2/orders/ord_8f3k2m9q", 2500);
  await render(frame(t.viewer[0], [t.viewer[1]], await png(viewer, { x: 0, y: 0, width: W, height: H })), `${lang}-1-viewer.png`);

  // The popup, with a search typed.
  const pop = await page(340, 700);
  await go(pop, `${ext}/popup.html`);
  // Down to the end of the tool list; the settings below it are left out.
  const popShot = async () => png(pop, { x: 0, y: 0, width: 340, height: await ev(c, pop, "Math.ceil(Math.max(...[...document.querySelectorAll('button')].filter((b) => b.querySelector('img')).map((b) => b.getBoundingClientRect().bottom)) + 12)") });
  await render(frame(t.popup[0], [t.popup[1], t.name], await popShot(), "side"), `${lang}-2-popup.png`);

  // JSON tool: a list converted to TypeScript (the view and target are the tool's saved preferences).
  await go(app, `${ext}/app.html?tool=json`);
  await ev(c, app, `localStorage.setItem("toolbelt.prefs.json", JSON.stringify({ ...JSON.parse(localStorage.getItem("toolbelt.prefs.json") ?? "{}"), view: "convert", target: "ts" }))`);
  await go(app, `${ext}/app.html?tool=json`);
  await ev(c, app, setValue("textarea", LIST));
  await sleep(1000);
  await render(frame(t.json[0], [t.json[1]], await appShot()), `${lang}-3-json.png`);

  // Encode and decode: a JWT.
  await go(app, `${ext}/app.html?tool=encode#jwt`);
  await ev(c, app, setValue("textarea", JWT));
  await sleep(800);
  await render(frame(t.encode[0], [t.encode[1]], await appShot()), `${lang}-4-encode.png`);

  // Code: the example, beautified.
  await go(app, `${ext}/app.html?tool=code`);
  await ev(c, app, click(t.sample));
  await sleep(1500);
  await render(frame(t.code[0], [t.code[1]], await appShot()), `${lang}-5-code.png`);

  await render(promo(440, 280, t), `${lang}-promo-small.png`, 440, 280);
  await render(promo(1400, 560, t), `${lang}-promo-large.png`, 1400, 560);
}
await ev(c, app, `chrome.storage.sync.set({ language: "auto" })`);
b.p.kill();
srv.close();
process.exit(0);
