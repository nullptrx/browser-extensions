// Store images for Couplet: screenshots (1280×800) and promo tiles (440×280, 1400×560), in English and Chinese.
// Usage: npm run couplet:build && node --import ./scripts/checks/hooks.mjs couplet/store/shots.mjs [browser binary]
// Loads couplet/dist in a headless Chrome for Testing. A local server stands in for an OpenAI-compatible service and answers from
// hand-written translations below, so the pictures show real text. The English pictures translate a French page
// into English, the Chinese ones an English page into Chinese. Output: couplet/store/images/.
import { spawn } from "node:child_process";
import fs, { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { attach, cdp, BROWSER, ev, sleep, unpackedId } from "../../scripts/checks/browser/lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(HERE, "../dist");
const OUT = resolve(HERE, "images");
fs.mkdirSync(OUT, { recursive: true });
const ICON = fs.readFileSync(resolve(HERE, "../src/icon.webp")).toString("base64");
const PORT = 9451;
const ORIGIN = `http://127.0.0.1:${PORT}`;

/* ---------- Demo text: [English, Chinese, French] ---------- */

const TITLE = ["The quiet science of stale bread", "面包变硬背后的科学", "La science discrète du pain rassis"];
const ARTICLE = [
  ["h1", ...TITLE],
  [
    "p",
    "Bread does not go stale because it dries out. A loaf sealed in plastic still turns hard within days, even though it keeps almost all of its water.",
    "面包变硬并不是因为变干了。用塑料袋封好的面包几乎没有失去水分，几天之内照样会变硬。",
    "Le pain ne rassit pas parce qu’il sèche. Une miche enfermée dans du plastique durcit en quelques jours, alors qu’elle garde presque toute son eau.",
  ],
  [
    "p",
    "The real cause is starch. In the oven, heat and moisture loosen the starch grains into a soft, open gel. As the loaf cools, the long starch chains slowly pack back together into tight crystals, and the crumb firms up.",
    "真正的原因在淀粉。烘烤时，高温和水分让淀粉颗粒松散开来，变成柔软、蓬松的凝胶。面包冷却以后，长长的淀粉链又慢慢挤回一起，结成紧密的晶体，面包心也就变硬了。",
    "La vraie cause, c’est l’amidon. Au four, la chaleur et l’humidité relâchent les grains d’amidon en un gel souple et aéré. Quand le pain refroidit, les longues chaînes d’amidon se resserrent lentement en cristaux serrés, et la mie se raffermit.",
  ],
  [
    "p",
    "This is why bread stales fastest in the refrigerator. Cool temperatures just above freezing speed up the crystals, room temperature slows them, and a freezer stops them almost completely.",
    "所以面包放在冰箱里老化得最快。略高于冰点的低温会加速结晶，室温会减慢结晶，而冷冻几乎能让它完全停下来。",
    "C’est pourquoi le pain rassit plus vite au réfrigérateur. Le froid juste au-dessus de zéro accélère la formation des cristaux, la température ambiante la ralentit, et le congélateur l’arrête presque entièrement.",
  ],
  ["h2", "Bringing it back", "让它重新变软", "Lui redonner vie"],
  [
    "p",
    "It is also why a few minutes in a hot oven can rescue a day-old loaf. The heat melts the crystals again, and the bread stays soft until it cools.",
    "这也是为什么隔夜的面包放进热烤箱几分钟就能恢复。热量让晶体重新融化，在冷却之前面包都是软的。",
    "C’est aussi pourquoi quelques minutes dans un four chaud sauvent le pain de la veille. La chaleur fait fondre les cristaux, et le pain reste moelleux jusqu’à ce qu’il refroidisse.",
  ],
  [
    "p",
    "Bakers slow staling with fat, sugar, or a portion of cooked flour mixed into the dough, all of which get in the way of the starch as it tries to settle.",
    "面包师会在面团里加油脂、糖或者一部分烫过的面粉来延缓老化，这些东西都会妨碍淀粉重新排列。",
    "Les boulangers ralentissent le rassissement avec de la matière grasse, du sucre ou une part de farine cuite ajoutée à la pâte, qui gênent tous l’amidon quand il cherche à se réorganiser.",
  ],
  [
    "p",
    "To keep a loaf longer, store it cut side down on a board for a day or two, then slice and freeze the rest. Toast the slices straight from the freezer.",
    "想让面包放得久一些，可以切面朝下放在案板上，保存一两天，剩下的切片冷冻。吃的时候直接从冷冻室拿出来烤。",
    "Pour garder une miche plus longtemps, posez-la côté coupé contre une planche pendant un jour ou deux, puis tranchez et congelez le reste. Faites griller les tranches sans les décongeler.",
  ],
];
const CUES = [
  ["Today we're baking a simple country loaf, start to finish.", "今天我们从头到尾烤一个简单的乡村面包。", "Aujourd’hui, on fait un pain de campagne tout simple, du début à la fin."],
  ["First, mix the flour and water and let them rest.", "先把面粉和水混合，静置一会儿。", "D’abord, on mélange la farine et l’eau, puis on laisse reposer."],
];
const VIDEO_TITLE = ["Baking a country loaf at home", "在家烤乡村面包", "Faire un pain de campagne à la maison"];
const BOOK = [
  ["h1", "Flour and water", "面粉和水", "La farine et l’eau"],
  ...ARTICLE.slice(1, 4),
  ["h1", "The second rise", "第二次发酵", "La deuxième pousse"],
  ...ARTICLE.slice(5, 7),
];

// Source language index and target per store language.
const SETUP = { en: { src: 2, dst: 0, target: "en", ui: "en" }, zh: { src: 0, dst: 1, target: "zh-CN", ui: "zh" } };
const table = new Map();
for (const row of [["6 min read", "阅读约 6 分钟", "6 min de lecture"], ...ARTICLE.map((r) => r.slice(1)), TITLE, ...CUES, VIDEO_TITLE, ...BOOK.map((r) => r.slice(1))]) {
  table.set(row[2], row[0]); // French → English
  table.set(row[0], row[1]); // English → Chinese
}
const missing = new Set();
const tr = (s) => {
  const out = table.get(s.trim());
  if (out === undefined) missing.add(s);
  return out ?? s;
};

/* ---------- Local server ---------- */

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const htmlLang = ["en", "zh", "fr"];
const articlePage = (i) => `<!doctype html><html lang="${htmlLang[i]}"><head><meta charset="utf-8"><title>${esc(TITLE[i])}</title><style>
  body{margin:0;background:#fbfaf7;color:#1d1d1f;font:18px/1.65 Georgia,"Times New Roman",serif}
  header{border-bottom:1px solid #e7e3da;padding:18px 0;font:600 15px/1 -apple-system,"Segoe UI",sans-serif;letter-spacing:.02em}
  header div,article{max-width:720px;margin:0 auto;padding:0 24px} header span{color:#b5562b}
  article{padding-top:36px} h1{font-size:40px;line-height:1.2;margin:0 0 6px} .by{font:14px -apple-system,"Segoe UI",sans-serif;color:#86868b;margin-bottom:28px}
  h2{font-size:26px;margin:34px 0 8px}
</style></head><body><header><div translate="no"><span>●</span> Crumb &amp; Crust</div></header><article>
${ARTICLE.map(([tag, ...t], k) => `<${tag}>${esc(t[i])}</${tag}>${k === 0 ? `<div class="by">${["6 min read", "阅读约 6 分钟", "6 min de lecture"][i]}</div>` : ""}`).join("\n")}
</article></body></html>`;

const poster = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#5a3a24"/><stop offset="1" stop-color="#2a1a10"/></linearGradient><radialGradient id="l" cx=".5" cy=".45" r=".5"><stop offset="0" stop-color="#e6a35e"/><stop offset=".7" stop-color="#b8692e"/><stop offset="1" stop-color="#7a4018"/></radialGradient></defs><rect width="1280" height="720" fill="url(#g)"/><rect y="470" width="1280" height="250" fill="#c9a77e"/><rect y="470" width="1280" height="10" fill="#a98458"/><ellipse cx="640" cy="440" rx="330" ry="170" fill="url(#l)"/><path d="M450 400 q60 -50 120 0 M570 370 q60 -50 120 0 M690 400 q60 -50 120 0" stroke="#f3d1a0" stroke-width="14" fill="none" stroke-linecap="round"/><ellipse cx="640" cy="610" rx="360" ry="22" fill="#000" opacity=".12"/></svg>`).toString("base64")}`;
const videoPage = (i) => `<!doctype html><html lang="${htmlLang[i]}"><head><meta charset="utf-8"><title>${esc(VIDEO_TITLE[i])}</title><style>
  body{margin:0;background:#0f0f0f;color:#f1f1f1;font:15px -apple-system,"Segoe UI",sans-serif}
  .wrap{max-width:900px;margin:0 auto;padding:24px} video{width:100%;aspect-ratio:16/9;display:block;border-radius:14px;background:#000}
  h1{font-size:22px;margin:16px 0 6px} .meta{color:#aaa;font-size:14px}
</style></head><body><div class="wrap"><video id="v" poster="${poster}"></video><h1>${esc(VIDEO_TITLE[i])}</h1><div class="meta">Crumb &amp; Crust · 12:48</div></div>
<script>const v = document.getElementById("v"); const t = v.addTextTrack("subtitles", "${htmlLang[i]}", "${htmlLang[i]}");
${CUES.map((c, k) => `t.addCue(new VTTCue(${k * 6}, ${k * 6 + 6}, ${JSON.stringify(c[i])}));`).join("")} t.mode = "showing";</script></body></html>`;

async function epub(i) {
  const z = new JSZip();
  z.file("mimetype", "application/epub+zip", { compression: "STORE" });
  z.file("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  z.file("OEBPS/content.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Bread</dc:title><dc:identifier id="id">bread</dc:identifier><dc:language>${htmlLang[i]}</dc:language></metadata><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>`);
  z.file("OEBPS/ch1.xhtml", `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>1</title></head><body>${BOOK.map(([tag, ...t]) => `<${tag}>${esc(t[i])}</${tag}>`).join("")}</body></html>`);
  return z.generateAsync({ type: "nodebuffer" });
}
const books = { 0: await epub(0), 2: await epub(2) };

const server = http.createServer((q, r) => {
  const u = new URL(q.url, ORIGIN);
  if (u.pathname === "/v1/chat/completions") {
    let body = "";
    q.on("data", (d) => (body += d));
    q.on("end", () => {
      const user = JSON.parse(body).messages[1].content;
      const content = user.includes("JSON array") ? JSON.stringify(JSON.parse(user.slice(user.indexOf("\n\n") + 2)).map(tr)) : tr(user);
      r.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
    return;
  }
  const i = Number(u.searchParams.get("l") ?? 0);
  if (u.pathname === "/article.html") return r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(articlePage(i));
  if (u.pathname === "/video.html") return r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(videoPage(i));
  if (u.pathname === "/bread.epub") return r.writeHead(200, { "Content-Type": "application/epub+zip" }).end(books[i]);
  r.writeHead(404).end();
});
await new Promise((ok) => server.listen(PORT, "127.0.0.1", ok));

/* ---------- Browser ---------- */

const port = 9338;
const browser = spawn(
  process.argv[2] || BROWSER,
  [`--user-data-dir=${mkdtempSync(join(tmpdir(), "browser-ext-couplet-shots-"))}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", `--load-extension=${DIST}`, `--disable-extensions-except=${DIST}`, "about:blank"],
  { stdio: "ignore" },
);
const bye = (code) => {
  browser.kill();
  server.close();
  process.exit(code);
};
process.on("uncaughtException", (e) => {
  console.log("FAIL", e.stack);
  bye(1);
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
const go = async (s, url, wait = 1200) => {
  await c.send("Page.navigate", { url }, s);
  await sleep(wait);
};
const png = async (s, clip) => Buffer.from((await c.send("Page.captureScreenshot", clip ? { clip: { ...clip, scale: 1 } } : {}, s)).data, "base64").toString("base64");
const until = async (fn, ms = 8000) => {
  for (let i = 0; i < ms / 100; i++) {
    if (await fn()) return true;
    await sleep(100);
  }
  return false;
};

const words = {
  en: {
    page: ["Read any page in two languages", "Each paragraph keeps its translation right underneath. Or show the translation alone."],
    popup: ["One click, or automatic", "Translate this page, pick a service, or translate every page that isn't in your language as it opens."],
    video: ["Subtitles in both languages", "YouTube captions and videos with subtitle tracks get bilingual lines over the player."],
    docs: ["PDFs, e-books and subtitles", "Download EPUBs and subtitle files in two languages, or print a PDF side by side."],
    services: ["Free, or your own AI", "Google and your browser's translator need no key. Or bring OpenAI, Claude, Gemini, DeepSeek, DeepL…"],
    tag: "Bilingual web page translation",
    sub: "Pages · Selection · Subtitles · PDFs · Pictures",
    name: "Couplet",
  },
  zh: {
    page: ["双语对照读网页", "每段原文下面紧跟着译文，也可以只看译文。"],
    popup: ["一键翻译，也能自动翻", "翻译当前网页、换翻译服务，或者让不是你的语言的网页一打开就翻译。"],
    video: ["双语字幕", "YouTube 和带字幕轨的视频，在播放器上显示双语字幕。"],
    docs: ["PDF、电子书、字幕文件", "EPUB 和字幕翻完还是原格式，下载就能用；PDF 可以双语打印。"],
    services: ["免费，或者用你自己的 AI", "谷歌和浏览器自带翻译不用密钥；也可以接 OpenAI、Claude、Gemini、DeepSeek、DeepL 等。"],
    tag: "双语对照网页翻译",
    sub: "网页 · 划词 · 字幕 · PDF · 图片",
    name: "Couplet",
  },
};

const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
const frame = (title, note, img, kind) => `<!doctype html><meta charset=utf-8><style>
  *{box-sizing:border-box;margin:0} body{width:1280px;height:800px;overflow:hidden;background:#f1f3f5;font-family:${FONT};color:#1f2023;-webkit-font-smoothing:antialiased}
  h1{font-size:44px;font-weight:700;letter-spacing:-.01em} p{font-size:20px;line-height:1.5;color:#5f6368;margin-top:14px}
  .wide{padding:56px 80px 0} .wide img{display:block;margin-top:40px;width:1120px;border-radius:18px 18px 0 0;box-shadow:0 0 0 1px #e3e5e8,0 18px 50px rgba(0,0,0,.10)}
  .side{display:flex;align-items:center;gap:80px;height:800px;padding:0 110px} .side div{flex:1} .side img{width:380px;border-radius:18px;box-shadow:0 0 0 1px #e3e5e8,0 24px 60px rgba(0,0,0,.14)}
  .brand{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:600;margin-bottom:36px} .brand img{width:44px;box-shadow:none;border-radius:0}
</style>${kind === "side" ? `<div class=side><div><div class=brand><img src="data:image/webp;base64,${ICON}">${note[1]}</div><h1>${title}</h1><p>${note[0]}</p></div><img src="data:image/png;base64,${img}"></div>` : `<div class=wide><h1>${title}</h1><p>${note[0]}</p><img src="data:image/png;base64,${img}"></div>`}`;

const promo = (w, h, t) => `<!doctype html><meta charset=utf-8><style>
  *{margin:0;box-sizing:border-box} body{width:${w}px;height:${h}px;overflow:hidden;font-family:${FONT};-webkit-font-smoothing:antialiased;
  background:radial-gradient(circle at 80% 20%,#dbe9ff 0,transparent 55%),linear-gradient(135deg,#f8f9fa,#e8edf6);color:#1f2023;display:flex;align-items:center;gap:${h * (w < 600 ? 0.09 : 0.12)}px;padding:0 ${h * (w < 600 ? 0.13 : 0.2)}px}
  img{width:${h * (w < 600 ? 0.4 : 0.5)}px;border-radius:22%} h1{font-size:${h * (w < 600 ? 0.13 : 0.15)}px;font-weight:700;letter-spacing:-.01em;white-space:nowrap}
  h2{font-size:${h * (w < 600 ? 0.07 : 0.085)}px;font-weight:600;margin-top:${h * 0.03}px;${w < 600 ? "line-height:1.25" : "white-space:nowrap"}}
  p{font-size:${h * 0.055}px;color:#5f6368;margin-top:${h * 0.05}px;${w < 600 ? "display:none" : ""}}
</style><img src="data:image/webp;base64,${ICON}"><div><h1>${t.name}</h1><h2>${t.tag}</h2><p>${t.sub}</p></div>`;

async function render(html, name, w = 1280, h = 800) {
  const file = join(mkdtempSync(join(tmpdir(), "browser-ext-shot-")), "f.html");
  fs.writeFileSync(file, html);
  const s = await page(w, h, 1);
  await go(s, "file://" + file, 800);
  fs.writeFileSync(join(OUT, name), Buffer.from(await png(s), "base64"));
  console.log("wrote", name);
}

const opt = await page(1280, 900);
await go(opt, `${ext}/options.html#general`);
const x = (expr) => ev(c, opt, expr);
const tabMsg = (urlPart, msg) =>
  x(`chrome.tabs.query({}).then(ts => chrome.tabs.sendMessage(ts.find(t => (t.url ?? "").includes(${JSON.stringify(urlPart)})).id, ${JSON.stringify(msg)}))`);

for (const lang of ["en", "zh"]) {
  const t = words[lang];
  const { src, target, ui } = SETUP[lang];
  const engines = { page: "openai", selection: "openai", input: "openai", subtitles: "openai", documents: "openai", images: "openai" };
  const settings = { target, ui, style: "plain", engines, config: { openai: { preset: "deepseek", baseUrl: `${ORIGIN}/v1`, key: "sk-demo", model: "deepseek-chat" } }, ball: { enabled: false }, subtitles: { mode: "bilingual", size: 90 } };
  await x(`chrome.storage.local.clear().then(() => chrome.storage.local.set({ settings: ${JSON.stringify(settings)} }))`);
  await x(`chrome.runtime.sendMessage({ type: "clearCache" })`);
  await sleep(600);

  // 1. A translated article.
  const art = await page(1120, 760);
  const artUrl = `${ORIGIN}/article.html?l=${src}`;
  await go(art, artUrl, 1500);
  await tabMsg(`article.html?l=${src}`, { type: "toggle" });
  await until(() => ev(c, art, "document.querySelectorAll('couplet-t').length >= 4 && !document.querySelector('couplet-t.couplet-wait')"));
  await sleep(400);
  await render(frame(t.page[0], [t.page[1]], await png(art, { x: 0, y: 0, width: 1120, height: 760 })), `${lang}-1-page.png`);

  // 2. The popup over that article.
  const pop = await page(340, 760);
  await go(pop, `${ext}/popup.html?url=${encodeURIComponent(artUrl)}`, 1800);
  const popH = await ev(c, pop, "document.body.scrollHeight");
  await render(frame(t.popup[0], [t.popup[1], t.name], await png(pop, { x: 0, y: 0, width: 340, height: popH }), "side"), `${lang}-2-popup.png`);

  // 3. A video with bilingual subtitles.
  const vid = await page(1120, 760);
  await go(vid, `${ORIGIN}/video.html?l=${src}`, 1500);
  await until(() => ev(c, vid, "!!document.querySelector('.couplet-subs .tr')?.textContent"));
  await sleep(400);
  await render(frame(t.video[0], [t.video[1]], await png(vid, { x: 0, y: 0, width: 1120, height: 760 })), `${lang}-3-video.png`);

  // 4. An EPUB on the documents page.
  const docs = await page(1120, 900);
  await go(docs, `${ext}/docs.html?url=${encodeURIComponent(`${ORIGIN}/bread.epub?l=${src}`)}`, 1800);
  await until(() => ev(c, docs, "[...document.querySelectorAll('button')].some(b => b.textContent === 'Translate' || b.textContent === '开始翻译')"));
  await ev(c, docs, "[...document.querySelectorAll('button')].find(b => b.textContent === 'Translate' || b.textContent === '开始翻译').click()");
  await until(() => ev(c, docs, "document.querySelectorAll('.reader .couplet-t, .reader [lang]').length > 0 && /Done|完成/.test(document.querySelector('[role=status]')?.textContent ?? '')"), 10000);
  // Leave the address box empty: it showed the local test server.
  await ev(c, docs, "(() => { const i = document.querySelector('input[aria-label]:not([type=file])'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await sleep(400);
  const top = await ev(c, docs, "Math.max(0, document.querySelector('.reader').getBoundingClientRect().top + scrollY - 300)");
  await ev(c, docs, "document.documentElement.style.scrollbarWidth = 'none'");
  await ev(c, docs, `scrollTo(0, ${top})`);
  await sleep(300);
  await render(frame(t.docs[0], [t.docs[1]], await png(docs, { x: 0, y: top, width: 1120, height: 760 })), `${lang}-4-documents.png`);

  // 5. The services page, with a DeepSeek key filled in.
  await x(`chrome.storage.local.get("settings").then(({ settings: s }) => { s.config.openai.baseUrl = "https://api.deepseek.com/v1"; s.config.openai.key = "sk-demo"; return chrome.storage.local.set({ settings: s }); })`);
  await go(opt, `${ext}/options.html#services`, 1200);
  const sy = await x("document.querySelector('section#browser')?.getBoundingClientRect().top + scrollY - 140 || 0");
  await x("document.documentElement.style.scrollbarWidth = 'none'");
  await x(`scrollTo(0, ${sy})`);
  await sleep(300);
  await render(frame(t.services[0], [t.services[1]], await png(opt, { x: 0, y: sy, width: 1280, height: 900 })), `${lang}-5-services.png`);

  await render(promo(440, 280, t), `${lang}-promo-small.png`, 440, 280);
  await render(promo(1400, 560, t), `${lang}-promo-large.png`, 1400, 560);
}
if (missing.size) console.log("warning: no hand-written translation for:", [...missing]);
bye(0);
