import { spawn } from "node:child_process";
import fs, { mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { attach, cdp, BROWSER, ev, sleep, unpackedId } from "./lib.mjs";

// Usage: node scripts/checks/browser/couplet.mjs [browser binary] [folder for screenshots]
// Couplet (couplet/dist, build it first with `npm run couplet:build`) in a real browser. A local server plays an
// OpenAI-compatible AI service whose "translation" is 【译】 plus the text (tags kept), so every check can
// say exactly what was sent and what came back. It also serves the test pages and documents, and a fake
// YouTube (www.youtube.com is mapped to it).
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../../../couplet/dist");
const SHOTS = process.argv[3];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const PORT = 9450;
const ORIGIN = `http://127.0.0.1:${PORT}`;

let failed = 0;
const check = (ok, what, got) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `  (got ${JSON.stringify(got)?.slice(0, 400)})`}`);
  if (!ok) failed++;
};

/* ---------- The fake AI service ---------- */

const calls = [];
const tr = (s) => `【译】${s}`;
function ai(body) {
  const sys = body.messages[0].content;
  const user = body.messages[1].content;
  if (Array.isArray(user)) {
    // A picture: one block in the top-left quarter.
    calls.push({ kind: "image", sys, user: user[0].text, image: user[1].image_url.url.slice(0, 40) });
    return JSON.stringify({ blocks: [{ box: [100, 100, 400, 150], text: "HELLO", translation: "你好" }] });
  }
  calls.push({ kind: "text", sys, user });
  if (user.includes("JSON array")) {
    const arr = JSON.parse(user.slice(user.indexOf("\n\n") + 2));
    return "```json\n" + JSON.stringify(arr.map(tr)) + "\n```";
  }
  return tr(user);
}

/* ---------- Test pages and documents ---------- */

const para = (i) => `<p id="p${i}">Paragraph number ${i} talks about <a href="/link${i}">a useful link</a> and <b>bold words</b>, with code <code>npm run ${i}</code> kept as it is.</p>`;
const article = `<!doctype html><html lang="en"><head><title>A test article</title></head><body style="font:16px/1.5 sans-serif;max-width:720px;margin:auto">
<header><nav id="nav"><a href="/">Home page</a> <a href="/about">About this site</a></nav></header>
<main><article>
<h1 id="h1">How Couplet reads a page</h1>
${para(1)}
<p id="zh">这一段已经是中文了，不需要再翻译。</p>
<p id="mail">Write to ann@example.com about the order.</p>
<ul><li id="li1">First item of the list</li><li id="li2">Second item, a little longer than the first one</li></ul>
<div id="mixed">Loose text inside a div <div id="inner">An inner block with its own sentence.</div> and more loose text after it.</div>
<table><tr><td id="td">A table cell with words</td></tr></table>
<div id="flexrow" style="display:flex;align-items:center;gap:12px">Data center <svg width="14" height="14"><rect width="14" height="14"/></svg> <a href="/net">network</a><div id="badge" style="display:inline-flex;gap:8px"><i style="display:inline-block;width:7px;height:7px"></i>Likely a proxy</div></div>
<div id="kv" style="display:flex;justify-content:space-between;align-items:center;width:600px"><span id="kvl" style="color:rgb(136, 136, 136)">Internet provider</span><span id="kvv" style="font-family:monospace"><span class="flag" style="display:inline-block;width:20px;height:14px;background:#ccc"></span> Example Networks Incorporated</span><button>Copy</button></div>
<div id="narrow" style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;width:440px">Data center <svg width="14" height="14"><rect width="14" height="14"/></svg> <a href="/net">network</a><div style="display:inline-flex;gap:8px"><i style="display:inline-block;width:7px;height:7px"></i>Likely a proxy</div></div>
<section id="cont" style="display:contents"><div id="cont1">A block inside a contents section.</div><div id="cont2">Another block inside the same section.</div></section>
<p id="btnp">Filter by <button id="author" type="button">Author name</button></p>
<div id="btnrow"><a id="btn" href="#" style="display:inline-block;padding:.6em 1.2em;border-radius:.5em;background:#2a6;color:#fff">Ask a question now</a></div>
<p id="formp"><label>Customer name for the order: <input id="custname" name="custname"></label></p>
<div id="hdr" style="display:grid;grid-template-columns:auto 1fr;width:700px"><div style="display:flex"><h2 id="htitle" style="max-width:20em;margin:0">Report a problem here</h2></div><div>&nbsp;</div></div>
<div class="breadcrumbs" id="crumbs"><a href="/acme">acme</a> / <a href="/acme/widgets">widgets</a> / <a id="crumbany" href="/acme/widgets/tree/main">widgets</a></div>
<p id="byq">Changed by <a href="/commits?author=ann-lee">ann-lee</a> last week.</p>
<ul role="tree" id="tree"><li role="treeitem"><span id="tr1">packages</span></li><li role="treeitem"><span id="tr2">Overview</span></li></ul>
<table><tr><td id="file"><a href="/acme/widgets/tree/main/fixtures">fixtures</a></td></tr></table>
<div><button id="refbtn" aria-label="main branch"><span>main</span></button></div>
<div role="dialog" aria-label="Select a branch"><ul role="tablist"><li role="tab" id="reftab">branches</li></ul><div role="tabpanel"><ul role="listbox" id="branches"><li role="option"><div style="display:flex;justify-content:space-between"><span id="ref1">develop</span><span id="refdef">default</span></div></li><li role="option"><span id="ref2">release</span></li></ul></div><p id="refall">View every branch</p></div>
<ul role="listbox" aria-label="Sort by"><li role="option" id="sortnew">newest</li></ul>
<div id="tagrow" style="display:flex;flex-wrap:wrap"><ul style="display:inline;padding:0;margin:0"><li style="display:inline"><a href="/questions/tagged/java" style="display:inline-flex">java</a></li> <li style="display:inline"><a href="/questions/tagged/performance" style="display:inline-flex">performance</a></li> <li id="tagli" style="display:inline"><a href="/questions/tagged/branch-prediction" style="display:inline-flex">branch-prediction</a></li></ul></div>
<div id="topics"><a id="topic1" href="/topics/editor">editor</a> <a href="/topics/visual-studio-code">visual-studio-code</a> <a href="/tags/Rust">rust</a></div>
<p id="topicp">Browse more <a href="/topics">topics like these</a> today.</p>
<p id="brlink"><a href="/acme/widgets/tree/ann/fix-login">ann/fix-login</a></p>
<p id="who"><a href="/acme/widgets/commits?author=annlee">Ann Lee (annlee)</a> committed yesterday.</p>
<p id="cvfar" style="margin:0 0 80px">Read the file below</p>
<div id="cvbar" style="display:flex;gap:8px"><span>Blame</span><span id="cvinfo">14 lines (14 loc)</span></div>
<div id="codeview"><div id="cl1" style="white-space:pre;font-family:ui-monospace,monospace">  "scripts": { "build": "yarn workspaces run build" }</div><div id="cl2" style="white-space:pre-wrap;font-family:Menlo,monospace">// Start the playground for local testing</div></div>
<p id="named">Read the <a href="/article.html">article.html</a> notes and the <a href="/guide">guide</a> today.</p>
<p id="rt">Updated <x-when>the full date text</x-when> by the whole team.</p>
<script>customElements.define("x-when", class extends HTMLElement { connectedCallback() { if (!this.shadowRoot) this.attachShadow({ mode: "open" }).textContent = "yesterday"; } });</script>
<pre id="pre">const keep = "code blocks are never translated";</pre>
${Array.from({ length: 40 }, (_, i) => para(i + 2)).join("\n")}
<p id="last">The very last paragraph of the article.</p>
</article></main>
<footer id="foot"><p>Footer text that main-only mode skips.</p></footer>
<script>setTimeout(() => { const p = document.createElement("p"); p.id = "late"; p.textContent = "A paragraph added later by the page."; document.querySelector("#h1").after(p); }, 1500);</script>
</body></html>`;

const autoPage = (lang, text) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body><p id="auto">${text}</p></body></html>`;
const inputs = `<!doctype html><html lang="en"><body><textarea id="ta" style="width:400px;height:80px"></textarea><input id="in" style="width:400px"><div id="ce" contenteditable="true" style="width:400px;height:40px;border:1px solid #999"></div></body></html>`;

const imagePage = `<!doctype html><html lang="en"><body><canvas id="c" width="600" height="400" style="display:none"></canvas><img id="local" width="600" height="400" alt=""><img id="remote" src="http://localhost:${PORT}/remote.png" width="300" height="200" alt="">
<script>const c = document.getElementById("c"), x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0,0,600,400); x.fillStyle = "#000"; x.font = "48px sans-serif"; x.fillText("HELLO", 80, 120); document.getElementById("local").src = c.toDataURL("image/png");</script></body></html>`;

const videoPage = `<!doctype html><html lang="en"><body><video id="v" width="640" height="360" style="background:#000"></video>
<script>const v = document.getElementById("v"); const t = v.addTextTrack("subtitles", "English", "en"); t.addCue(new VTTCue(0, 5, "Hello from the video")); t.addCue(new VTTCue(5, 10, "Second line")); t.mode = "showing";</script></body></html>`;

const ytJson = JSON.stringify({ events: [{ tStartMs: 0, dDurationMs: 4000, segs: [{ utf8: "Welcome to the channel" }] }, { tStartMs: 4000, dDurationMs: 3000, segs: [{ utf8: "Today we test captions" }] }] });
const youtube = `<!doctype html><html lang="en"><head><title>Test video - YouTube</title></head><body><div class="html5-video-player" style="position:relative;width:640px;height:360px;background:#000"><video style="width:640px;height:360px"></video><div class="ytp-caption-window-container"><span class="ytp-caption-segment" style="font-family:Georgia;color:rgb(0, 255, 255);background:rgba(0, 0, 0, 0.3);font-size:20px">native caption</span></div></div>
<script>setTimeout(() => { const x = new XMLHttpRequest(); x.open("GET", "/api/timedtext?v=abc&lang=en&fmt=json3"); x.send(); }, 1200);</script></body></html>`;

// A two-page PDF with a heading and two paragraphs, written by hand.
function pdf() {
  const pages = [
    [["F2", 20, 72, 760, "A Short Report"], ["F1", 11, 72, 720, "This report has a first paragraph that runs"], ["F1", 11, 72, 706, "over two lines of the page."], ["F1", 11, 72, 670, "A second paragraph starts after a gap."]],
    [["F1", 11, 72, 740, "The second page has one paragraph."], ["F1", 9, 300, 40, "2"]],
  ];
  const objs = [];
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  pages.forEach((lines) => {
    const stream = lines.map(([f, size, x, y, s]) => `BT /${f} ${size} Tf ${x} ${y} Td (${s}) Tj ET`).join("\n");
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objs.length + 2} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function epub() {
  const z = new JSZip();
  z.file("mimetype", "application/epub+zip", { compression: "STORE" });
  z.file("META-INF/container.xml", `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  z.file("OEBPS/content.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Test Book</dc:title><dc:identifier id="id">x</dc:identifier><dc:language>en</dc:language></metadata><manifest><item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`);
  const ch = (h, ps) => `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${h}</title></head><body><h1>${h}</h1>${ps.map((p) => `<p>${p}</p>`).join("")}</body></html>`;
  z.file("OEBPS/text/ch1.xhtml", ch("Chapter One", ["It was a bright cold day in April.", "The clocks were striking thirteen."]));
  z.file("OEBPS/text/ch2.xhtml", ch("Chapter Two", ["Another chapter begins here."]));
  return z.generateAsync({ type: "nodebuffer" });
}

const srt = "1\n00:00:01,000 --> 00:00:02,000\nHello there\n\n2\n00:00:03,000 --> 00:00:04,000\nGeneral Kenobi\n";
const md = "# Title of the note\n\nA paragraph of the note\nthat spans two lines.\n\n- first point\n- second point\n\n```js\nconst code = 1;\n```\n";
const html = `<!doctype html><html><head><title>t</title></head><body><h2>Section heading</h2><p>Body text of the page.</p></body></html>`;

const files = { "/report.pdf": ["application/pdf", pdf()], "/book.epub": ["application/epub+zip", await epub()], "/subs.srt": ["text/plain", srt], "/note.md": ["text/markdown", md], "/page.html": ["text/html", html] };

function handle(q, r) {
  const path = q.url.split("?")[0];
  if (path === "/down/v1/chat/completions") return r.writeHead(503).end("{}");
  if (path === "/v1/models") {
    calls.push({ kind: "models", auth: q.headers.authorization });
    return r.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ data: [{ id: "mock-large" }, { id: "mock" }, { id: "other-model" }] }));
  }
  if (path === "/anthropic/v1/messages") {
    // A Claude-compatible service: the Anthropic Messages format, answered by the same mock.
    let body = "";
    q.on("data", (d) => (body += d));
    q.on("end", () => {
      const b = JSON.parse(body);
      calls.push({ kind: "claude", key: q.headers["x-api-key"], auth: q.headers.authorization, model: b.model, top_p: b.top_p });
      const text = ai({ messages: [{ role: "system", content: b.system }, ...b.messages] });
      r.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ content: [{ type: "text", text }] }));
    });
    return;
  }
  if (q.method === "OPTIONS") return r.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST" }).end();
  if (path === "/v1/chat/completions") {
    let body = "";
    q.on("data", (d) => (body += d));
    q.on("end", () => {
      r.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ choices: [{ message: { content: ai(JSON.parse(body)) } }] }));
    });
    return;
  }
  const host = q.headers.host ?? "";
  if (host.includes("youtube.com")) {
    if (path === "/api/timedtext") return r.writeHead(200, { "Content-Type": "application/json" }).end(ytJson);
    return r.writeHead(200, { "Content-Type": "text/html" }).end(youtube);
  }
  const pages = { "/fail.html": `<!doctype html><html lang="en"><body><nav id="fnav" style="display:flex;gap:16px"><a href="#">Products</a><a href="#">Pricing</a></nav><p id="flong">A long paragraph that the service fails to translate, so its message is written out in full underneath it for the reader.</p></body></html>`, "/auto-en.html": autoPage("en", "This page is written in English and should translate as soon as it opens, because it is not in the reader's language."), "/auto-zh.html": autoPage("zh-CN", "这个网页本来就是中文写的，所以打开的时候不应该自动翻译，读者直接就能看懂里面的内容。"), "/article.html": article, "/inputs.html": inputs, "/image.html": imagePage, "/video.html": videoPage };
  if (pages[path]) return r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pages[path]);
  if (path === "/remote.png") {
    // A cross-origin picture (localhost vs 127.0.0.1), so the canvas can't read it and the worker fetches it.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    return r.writeHead(200, { "Content-Type": "image/png" }).end(png);
  }
  if (files[path]) return r.writeHead(200, { "Content-Type": files[path][0] }).end(files[path][1]);
  r.writeHead(404).end("no");
}
const server = http.createServer(handle);
await new Promise((ok) => server.listen(PORT, "127.0.0.1", ok));
// youtube.com is on the browser's HTTPS-only list, so the fake YouTube needs HTTPS: a throwaway self-signed certificate.
const certDir = mkdtempSync(join(tmpdir(), "browser-ext-couplet-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=www.youtube.com", "-addext", "subjectAltName=DNS:www.youtube.com", "-keyout", join(certDir, "k.pem"), "-out", join(certDir, "c.pem")], { stdio: "ignore" });
const TLS_PORT = PORT + 2;
const tls = https.createServer({ key: fs.readFileSync(join(certDir, "k.pem")), cert: fs.readFileSync(join(certDir, "c.pem")) }, handle);
await new Promise((ok) => tls.listen(TLS_PORT, "127.0.0.1", ok));

/* ---------- Browser ---------- */

const dir = mkdtempSync(join(tmpdir(), "browser-ext-couplet-"));
const bin = process.argv[2] || BROWSER;
const port = 9335;
const browser = spawn(
  bin,
  [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", "--no-default-browser-check", `--load-extension=${DIST}`, `--disable-extensions-except=${DIST}`, "--window-size=1280,860", `--host-resolver-rules=MAP www.youtube.com 127.0.0.1:${TLS_PORT}`, "--ignore-certificate-errors", "--autoplay-policy=no-user-gesture-required", "about:blank"],
  { stdio: "ignore" },
);
const bye = (code) => {
  browser.kill();
  server.close();
  tls.close();
  process.exit(code);
};
process.on("uncaughtException", (e) => {
  console.log("FAIL", e.stack?.slice(0, 600));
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
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
});

const { targetInfos } = await c.send("Target.getTargets");
// The browser has built-in extensions with a background.js of their own, so find Couplet by its ID.
const ext = `chrome-extension://${await unpackedId(DIST)}`;
if (!targetInfos.some((t) => t.type === "service_worker" && t.url === `${ext}/background.js`)) throw new Error("the extension's service worker isn't running");

async function open(url, w = 1280, h = 860) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s);
  await c.send("Page.enable", {}, s);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  await c.send("Page.navigate", { url }, s);
  await sleep(1500);
  return { s, targetId };
}
const shot = async (s, name, full = false) => {
  if (!SHOTS) return;
  const p = full ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: await ev(c, s, "innerWidth"), height: Math.min(4000, await ev(c, s, "document.documentElement.scrollHeight")), scale: 1 } } : {};
  fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await c.send("Page.captureScreenshot", p, s)).data, "base64"));
};
const until = async (fn, ms = 6000) => {
  for (let i = 0; i < ms / 100; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(100);
  }
  return fn();
};

// The options page drives storage and sends commands to tabs, as the popup and the worker would.
const opt = await open(`${ext}/options.html#general`);
const x = (expr) => ev(c, opt.s, expr);
const settings = (patch) =>
  x(`chrome.storage.local.get("settings").then(({ settings: s }) => chrome.storage.local.set({ settings: Object.assign(s ?? {}, ${JSON.stringify(patch)}) }))`);
await x(`chrome.storage.local.set({ settings: { target: "zh-CN", ui: "en" } })`);
// A local address gets a local server's settings (two requests at once); these checks are about layout, so the mock
// answers in the batches and at the pace of the earlier defaults.
const mock = { openai: { preset: "custom", baseUrl: `${ORIGIN}/v1`, key: "test-key", model: "mock", tuning: { rps: 50, concurrency: 6, items: 10, chars: 1600 } } };
// The rest of this part checks the main-content-only option, so turn it on.
await settings({ mainOnly: true, engines: { page: "openai", selection: "openai", input: "openai", subtitles: "openai", documents: "openai", images: "openai" }, config: mock });
const toTab = (urlPart, msg) => x(`chrome.tabs.query({}).then(ts => chrome.tabs.sendMessage(ts.find(t => (t.url ?? t.pendingUrl ?? "").includes(${JSON.stringify(urlPart)})).id, ${JSON.stringify(msg)}))`);

/* ---------- Page translation ---------- */

const page = await open(`${ORIGIN}/article.html`);
const q = (expr) => ev(c, page.s, expr);
// The page adds a paragraph of its own after 1.5 s; leave it out of the comparison.
const articleHtml = `document.querySelector('article').innerHTML.replace(/<p id="late">.*?<\\/p>/, '')`;
await sleep(500);
const before = await q(articleHtml);
calls.length = 0;
await toTab("/article.html", { type: "toggle" });
await until(() => q("document.querySelector('#p1 couplet-t:not(.couplet-wait)') !== null"));
const t1 = await q("document.querySelector('#p1 couplet-t')?.innerHTML ?? ''");
check(t1.includes("【译】") && /<a href="\/link1">a useful link<\/a>/.test(t1) && /<b>bold words<\/b>/.test(t1), "paragraph translated with its link and bold kept", t1);
check(t1.includes("<code>npm run 1</code>"), "inline code copied, not translated", t1);
check(await q("document.querySelector('#h1 couplet-t')?.textContent") === "【译】How Couplet reads a page", "heading translated", await q("document.querySelector('#h1').innerHTML"));
check(await q("document.querySelector('#zh couplet-t') === null"), "a paragraph already in Chinese is left alone", await q("document.querySelector('#zh').innerHTML"));
check(await q("document.querySelector('#nav couplet-t') === null && document.querySelector('#foot couplet-t') === null"), "main content only: nav and footer skipped", null);
check(await q("document.querySelector('#pre couplet-t') === null"), "pre blocks skipped", null);
check(await q("document.querySelector('#li2 couplet-t')?.textContent") === "【译】Second item, a little longer than the first one", "list items translated", await q("document.querySelector('#li2').innerHTML"));
check(await q("document.querySelector('#inner couplet-t')?.textContent") === "【译】An inner block with its own sentence.", "nested block translated on its own", null);
const mixed = await q("[...document.querySelector('#mixed').childNodes].map(n => n.nodeName + ':' + (n.textContent||'').trim().slice(0,30)).join(' | ')");
check(/#text:Loose text inside a div \| COUPLET-T:【译】Loose text inside a div \| DIV/.test(mixed) && /#text:and more loose text after it. \| COUPLET-T/.test(mixed), "text runs around a block each get their translation in place", mixed);
check(await q("document.querySelector('#td couplet-t')?.textContent") === "【译】A table cell with words", "table cell translated", null);
const flexT = await q("[...document.querySelectorAll('#flexrow > couplet-t')].map(t => t.innerHTML)");
check(flexT.length === 1 && flexT[0].includes("<svg") && flexT[0].includes('<a href="/net">network</a>') && !(await q("document.querySelector('#flexrow > a couplet-t')")), "a flex row's text, icon and link are translated together", flexT);
const kv = await q("[document.querySelectorAll('#kv > couplet-t').length, document.querySelector('#kvl couplet-t')?.textContent, document.querySelector('#kvv couplet-t')?.textContent]");
check(kv[0] === 0 && kv[1] === "【译】Internet provider" && /^【译】 ?Example Networks Incorporated$/.test(kv[2]), "a flex row's label and value are translated apart", kv);
const oneLine = "(() => { const r = [...document.querySelector('#narrow').children].map(c => c.getBoundingClientRect()); return r.every(x => x.top < r[0].bottom - 1); })()";
check(await q(oneLine) && !!(await q("document.querySelector('#narrow > couplet-o.couplet-stack > couplet-t')")), "bilingual in a narrow flex row: the translation goes under the original, the badge stays on the line", await q("document.querySelector('#narrow').innerHTML.slice(0, 600)"));
const cont = await q("[document.querySelector('#cont1 couplet-t')?.textContent, document.querySelector('#cont2 couplet-t')?.textContent, document.querySelectorAll('#cont > couplet-t, #cont + couplet-t').length]");
check(cont[0] === "【译】A block inside a contents section." && cont[1] === "【译】Another block inside the same section." && cont[2] === 0, "blocks inside a display:contents section are translated one by one", cont);
const btn = await q("[!!document.querySelector('#btn > couplet-t'), document.querySelectorAll('#btnrow > couplet-t').length]");
check(btn[0] && btn[1] === 0, "a button on its own is translated inside the button, not copied", btn);
await until(() => q("document.querySelector('#rt couplet-t:not(.couplet-wait)') !== null"));
check(calls.some((cl) => cl.user.includes("notranslate>the full date text</code>")), "an element that draws its own shadow DOM is copied, not translated", calls.map((cl) => cl.user).find((u) => u.includes("full date")) ?? await q("document.querySelector('#rt').innerHTML"));
check(await q("document.querySelector('#author couplet-t')?.textContent") === "【译】Author name", "a button's text is translated inside the button", await q("document.querySelector('#btnp').innerHTML"));
const btnPad = await q("getComputedStyle(document.querySelector('#btn')).paddingLeft");
const sentBatch = calls.find((cl) => cl.user.includes("JSON array"));
check(!!sentBatch && sentBatch.sys.includes("Chinese (Simplified)") && sentBatch.sys.includes("A test article"), "AI gets a batch with target language and page title", sentBatch?.sys.slice(0, 300));
check(await q("document.querySelector('#last couplet-t') === null"), "paragraphs far below aren't translated yet", null);
await q("document.querySelector('#last').scrollIntoView()");
check(await until(() => q("document.querySelector('#last couplet-t:not(.couplet-wait)')?.textContent === '【译】The very last paragraph of the article.'")), "scrolling down translates what comes into view", await q("document.querySelector('#last').innerHTML"));
await q("scrollTo(0,0)");
check(await until(() => q("document.querySelector('#late couplet-t:not(.couplet-wait)')?.textContent === '【译】A paragraph added later by the page.'")), "a paragraph the page adds later is translated", await q("document.querySelector('#late')?.innerHTML"));
await q("document.querySelector('#li1').firstChild.textContent = 'First item, changed by the page'");
check(await until(() => q("document.querySelector('#li1 couplet-t:not(.couplet-wait)')?.textContent === '【译】First item, changed by the page'")), "a paragraph the page changes is translated again", await q("document.querySelector('#li1').innerHTML"));
await shot(page.s, "couplet-1-bilingual");

// Right-click "Don't translate this part": the block's translation goes, the site gets a rule, undo brings it back.
const rulesNow = () => x(`chrome.storage.local.get("settings").then(r => r.settings.rules)`);
await q("document.querySelector('#li2').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true }))");
await toTab("/article.html", { type: "exclude" });
check(await until(() => q("!document.querySelector('#li2 couplet-t')")), "excluded block: its translation is removed", await q("document.querySelector('#li2').innerHTML"));
const exRules = await rulesNow();
check(exRules.length === 1 && exRules[0].match === "127.0.0.1" && !!exRules[0].exclude && (await q(`document.querySelector(${JSON.stringify(exRules[0].exclude)}) === document.querySelector('#li2')`)), "excluded block: a rule for the site with a selector that finds it", exRules);
const toastText = await q("[...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot.textContent).join('|')");
check(toastText.includes("Won't translate this here again") && toastText.includes("Undo"), "excluded block: a message with undo", toastText);
check(await q("!!document.querySelector('#li1 couplet-t')"), "excluded block: the rest stays translated", null);
await shot(page.s, "couplet-1b-excluded");
const diag = await toTab("/article.html", { type: "diagnose" });
check(diag?.url === `${ORIGIN}/article.html` && diag.page.active && diag.page.states.done > 5 && diag.page.exclude[0]?.matches === 1, "diagnose: the page's state and how many elements each rule finds", diag);
await q("[...document.querySelectorAll('couplet-ui')].flatMap(u => [...u.shadowRoot.querySelectorAll('button')]).find(b => b.textContent === 'Undo').click()");
check(await until(async () => (await rulesNow()).length === 0), "undo: the rule made for it is gone", await rulesNow());
check(await until(() => q("document.querySelector('#li2 couplet-t:not(.couplet-wait)')?.textContent === '【译】Second item, a little longer than the first one'")), "undo: the block is translated again", await q("document.querySelector('#li2').innerHTML"));

// Translation only, and back.
await toTab("/article.html", { type: "setMode", mode: "translation" });
await sleep(400);
const onlyState = await q("[getComputedStyle(document.querySelector('#p1')).fontSize, getComputedStyle(document.querySelector('#p1 couplet-t')).fontSize, document.querySelector('#p1 a:not(couplet-t a)').offsetParent === null, document.querySelector('#mixed couplet-o.couplet-off') !== null]");
const savedOnly = await x(`chrome.storage.local.get("settings").then(r => [r.settings.mode, r.settings.modeSites])`);
check(savedOnly[0] === "translation" && JSON.stringify(savedOnly[1]) === "{}", "choosing translation only in the popup becomes the default everywhere", savedOnly);
check(onlyState[0] === "0px" && onlyState[1] === "16px" && onlyState[2] && onlyState[3], "translation only: originals hidden, translations at their size", onlyState);
// In a flex row the translation's pieces take the original's places, gaps included, so nothing moves.
const flexOnly = await q("(() => { const t = document.querySelector('#flexrow > couplet-t'); const b = document.querySelector('#badge'); return [getComputedStyle(t).display, getComputedStyle(document.querySelector('#flexrow > couplet-o')).display, getComputedStyle(b).display, getComputedStyle(b.querySelector('couplet-t')).display]; })()");
check(flexOnly.join() === "contents,none,flex,contents", "translation only in flex rows: laid out like the original", flexOnly);
// A label/value row keeps each cell's look, and the cells stay where they were.
const kvOnly = await q("(() => { const l = document.querySelector('#kvl couplet-t'), v = document.querySelector('#kvv couplet-t'); return [getComputedStyle(l).color, getComputedStyle(v).fontFamily, Math.round(document.querySelector('#kvv').getBoundingClientRect().x) > 200, !!document.querySelector('#kv > button').offsetWidth, v.querySelector('.flag')?.offsetWidth]; })()");
check(kvOnly.join() === "rgb(136, 136, 136),monospace,true,true,20", "translation only in a label/value row: each cell keeps its style, place and empty flag", kvOnly);
const btnOnly = await q("[getComputedStyle(document.querySelector('#btn')).paddingLeft, getComputedStyle(document.querySelector('#btn')).borderTopLeftRadius]");
check(!(await q("!!document.querySelector('#crumbs couplet-t')")), "names in a breadcrumb aren't translated", await q("document.querySelector('#crumbs').innerHTML"));
const named = calls.map((cl) => cl.user).join("\n").split(/\n|","/).find((u) => u.includes("notes and the")) ?? "";
const byq = calls.map((cl) => cl.user).join("\n").split(/\n|","/).find((u) => u.includes("last week")) ?? "";
check(/<code i=\d+ class=notranslate>ann-lee<\/code>/.test(byq), "a link named by a value in its address is sent as is", byq);
check(/<code i=\d+ class=notranslate>article\.html<\/code>/.test(named) && /<a i=\d+>guide<\/a>/.test(named), "a link naming this page is sent as is, an ordinary link for translating", named);
check(!(await q("!!document.querySelector('#tree li:first-child couplet-t, #file couplet-t')")) && await q("!!document.querySelector('#tree li:last-child couplet-t')"), "file and folder names in a tree or file list aren't translated, a word in a tree is", await q("document.querySelector('#tree').innerHTML + document.querySelector('#file').innerHTML"));
const refs = await q("['#refbtn', '#ref1', '#ref2', '#brlink', '#reftab', '#refall', '#refdef', '#sortnew'].map(id => !!document.querySelector(id + ' couplet-t'))");
check(refs.join() === "false,false,false,false,true,true,true,true", "branch names (labelled button, picker items, branch links) aren't translated; the picker's tab, a default badge, other words and other pickers' items are", refs);
// A popover the page adds inside an inline list item after the page was translated (Stack Overflow's tag card).
await q(`document.querySelector('#tagli').insertAdjacentHTML('beforeend', '<div class="pop" style="position:absolute;z-index:5;background:#fff;width:360px"><div><div id="popt">branch-prediction</div><div id="popn"><span>93 watchers</span> <span>384 questions</span></div><div id="popd">Why is it faster to process a sorted array than an unsorted one?</div><div style="display:flex"><button id="popw">Watch tag</button></div></div></div>')`);
const popT = await until(() => q("document.querySelector('#popd couplet-t:not(.couplet-wait)')?.textContent ?? ''"));
check(popT === "【译】Why is it faster to process a sorted array than an unsorted one?", "a popover added inside an inline list item is translated", await q("document.querySelector('#tagli').innerHTML"));
await q("document.querySelector('#tagli .pop').remove()");
check(await q("!document.querySelector('#topics couplet-t') && !!document.querySelector('#topicp couplet-t')"), "topic and tag links aren't translated; a sentence linking to topics is", await q("document.querySelector('#topics').innerHTML"));
const whoSent = calls.map((cl) => cl.user).join("\n").split(/\n|","/).find((u) => u.includes("committed yesterday")) ?? "";
check(/<code i=\d+ class=notranslate>Ann Lee \(annlee\)<\/code>/.test(whoSent), "a person's name with their account is sent as is", whoSent);
check(!(await q("!!document.querySelector('#codeview couplet-t')")), "code drawn as divs in a monospace font with kept spacing isn't translated", await q("document.querySelector('#codeview').innerHTML"));
check(!(await q("!!document.querySelector('#cvbar couplet-t')")) && await q("!!document.querySelector('#cvfar couplet-t')"), "a code view's toolbar isn't translated, text further above is", await q("document.querySelector('#cvbar').outerHTML"));
const waitBox = await q("(() => { const t = document.createElement('couplet-t'); t.className = 'couplet-wait'; document.querySelector('#td').append(t); const d = getComputedStyle(t).display; t.remove(); return d; })()");
check(waitBox === "inline", "the waiting dots sit after the text, not on a line below", waitBox);
const hdrW = await q("Math.round(document.querySelector('#htitle').getBoundingClientRect().width)");
check(hdrW > 60, "translation only: a title capped in em in an auto grid column keeps its width", hdrW);
// A paragraph with a form field keeps its original (a copied field would do nothing); the translation sits beside it.
await until(() => q("!!document.querySelector('#formp couplet-t:not(.couplet-wait)')"));
const field = await q("(() => { const r = document.querySelector('#custname').getBoundingClientRect(); return [Math.round(r.width) > 50, document.querySelectorAll('couplet-t input').length, document.querySelector('#formp couplet-t').textContent]; })()");
check(field[0] && field[1] === 0 && field[2].includes("【译】"), "translation only: a paragraph with a form field keeps the real field, translation beside it", field);
check(btnOnly[0] === btnPad && btnOnly[1] !== "0px", "translation only: a button sized in em keeps its padding and corners", [btnPad, ...btnOnly]);
await shot(page.s, "couplet-2-translation-only");
// A row of tag links has nothing to translate: the page's own links stay, so its hover cards open where it expects.
const rowOnly = await q("[document.querySelectorAll('#tagrow couplet-t, #tagrow couplet-o').length, !!document.querySelector('#tagli a').offsetParent]");
check(rowOnly.join() === "0,true", "translation only: a row of tag links stays the page's own, not a copy", await q("document.querySelector('#tagrow').innerHTML"));
await q(`document.querySelector('#tagli').insertAdjacentHTML('beforeend', '<div class="pop" style="position:absolute;z-index:5;background:#fff;width:360px"><div><div id="popd2">Why is it faster to process a sorted array than an unsorted list?</div></div></div>')`);
const popOnly = await until(() => q("(() => { const t = document.querySelector('#popd2 couplet-t:not(.couplet-wait)'); return t && getComputedStyle(t).fontSize !== '0px' && getComputedStyle(document.querySelector('#popd2')).fontSize === '0px' ? t.textContent : ''; })()"));
check(popOnly === "【译】Why is it faster to process a sorted array than an unsorted list?", "translation only: a popover added later shows its translation in place of the original", await q("document.querySelector('#tagli').innerHTML"));
await q("document.querySelector('#tagli .pop').remove()");
await toTab("/article.html", { type: "setMode", mode: "bilingual" });
await sleep(300);
check(await q("getComputedStyle(document.querySelector('#p1')).fontSize === '16px' && !document.querySelector('couplet-o.couplet-off')"), "back to bilingual", null);
check(await q(oneLine), "back to bilingual: the narrow flex row still on one line", await q("document.querySelector('#narrow').innerHTML.slice(0, 600)"));
const savedBack = await x(`chrome.storage.local.get("settings").then(r => [r.settings.mode, r.settings.modeSites])`);
check(savedBack[0] === "bilingual" && JSON.stringify(savedBack[1]) === "{}", "choosing bilingual again makes it the default again", savedBack);

// Style change applies live.
await settings({ style: "underline", color: "#e0763a" });
check(await until(() => q("getComputedStyle(document.querySelector('#p1 couplet-t .couplet-body')).textDecorationLine === 'underline'")), "changing the style restyles the page", null);

// Restore.
await toTab("/article.html", { type: "toggle" });
await sleep(400);
const after = await q(articleHtml);
check(!(await q("document.querySelector('couplet-t, couplet-o, .couplet-hide')")) && after.replace("First item, changed by the page", "First item of the list") === before, "show original: the page is exactly as before", (() => { const a = after.replace("First item, changed by the page", "First item of the list"); let i = 0; while (i < a.length && a[i] === before[i]) i++; return [i, a.slice(Math.max(0, i - 80), i + 200), before.slice(Math.max(0, i - 80), i + 120)]; })());

// Whole page includes nav and footer.
await toTab("/article.html", { type: "translatePage", whole: true });
await q("document.querySelector('#foot').scrollIntoView()");
check(await until(() => q("document.querySelector('#foot couplet-t:not(.couplet-wait)') !== null")), "whole page: footer translated too", null);
await toTab("/article.html", { type: "restore" });
await q("scrollTo(0,0)");

// Cache: the same page again sends nothing new.
calls.length = 0;
await toTab("/article.html", { type: "toggle" });
await until(() => q("document.querySelector('#p1 couplet-t:not(.couplet-wait)') !== null"));
await sleep(500);
check(calls.filter((cl) => cl.kind === "text").length === 0, "second time from the cache: no requests", calls.length);
await toTab("/article.html", { type: "restore" });

// Privacy mode: the e-mail address never reaches the service, and comes back in the translation.
await x(`chrome.runtime.sendMessage({ type: "clearCache" })`);
await settings({ privacy: true, glossary: [{ source: "order", target: "订单" }] });
calls.length = 0;
await toTab("/article.html", { type: "toggle" });
await until(() => q("document.querySelector('#mail couplet-t:not(.couplet-wait)') !== null"));
const sentMail = calls.map((cl) => cl.user).join("\n");
check(!sentMail.includes("ann@example.com") && sentMail.includes("⟦0⟧"), "privacy mode: address replaced before sending", sentMail.slice(0, 200));
check((await q("document.querySelector('#mail couplet-t').textContent")).includes("ann@example.com"), "privacy mode: address back in the translation", await q("document.querySelector('#mail couplet-t').textContent"));
check(calls.some((cl) => cl.sys.includes("order → 订单")), "glossary terms in the AI prompt", calls[0]?.sys.slice(-200));
await toTab("/article.html", { type: "restore" });
await settings({ privacy: false, glossary: [] });

// Hover: hold Shift over a paragraph.
const r = await q("(() => { document.querySelector('#p3').scrollIntoView({ block: 'center' }); const b = document.querySelector('#p3').getBoundingClientRect(); return [b.left + 20, b.top + 8]; })()");
await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r[0], y: r[1] }, page.s);
await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 }, page.s);
await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 }, page.s);
check(await until(() => q("document.querySelector('#p3 couplet-t:not(.couplet-wait)') !== null")), "hover + Shift translates that paragraph", null);
check(await q("document.querySelectorAll('couplet-t').length") === 1, "and only that one", await q("document.querySelectorAll('couplet-t').length"));
await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 }, page.s);
await sleep(300);
check(await q("document.querySelector('#p3 couplet-t') === null"), "Shift again hides it", null);

// The floating button stays put when its menu opens.
const ballAt = () => q("(() => { const r = [...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot).find(r => r?.querySelector('.ball')); return Math.round(r.querySelector('.ball').getBoundingClientRect().top); })()");
const ballTop = await ballAt();
await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1260, y: ballTop + 18 }, page.s);
await sleep(300);
const menuOpen = await q("[...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot).find(r => r?.querySelector('.ball')).querySelector('.menu').getBoundingClientRect().height > 0");
check(menuOpen && (await ballAt()) === ballTop, "the floating button doesn't move when its menu opens", [menuOpen, ballTop, await ballAt()]);
await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 400 }, page.s);

// Selection: select a word, release the mouse, click the button.
await q("(() => { const t = document.querySelector('#li1').firstChild; const rg = document.createRange(); rg.setStart(t, 0); rg.setEnd(t, 5); getSelection().removeAllRanges(); getSelection().addRange(rg); })()");
const sel = await q("(() => { const b = getSelection().getRangeAt(0).getBoundingClientRect(); return [b.right, b.bottom]; })()");
await c.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: sel[0], y: sel[1], button: "left", clickCount: 1 }, page.s);
await sleep(300);
const dot = await q("[...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot.querySelector('.dot')).find(Boolean) ? 1 : 0");
check(dot === 1, "selecting text shows the Couplet button", dot);
await q("[...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot.querySelector('.dot')).find(Boolean).click()");
const bubble = await until(() => q("(() => { const b = [...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot.querySelector('.bubble .out')).find(Boolean); return b && !b.querySelector('.spin') ? b.textContent : ''; })()"));
check(bubble === "【译】First", "the bubble shows the translation", bubble);
await shot(page.s, "couplet-3-selection");
await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, page.s);

// The floating button.
const ballThere = await q("[...document.querySelectorAll('couplet-ui')].some(u => u.shadowRoot.querySelector('.ball'))");
check(ballThere, "floating button on the page", ballThere);

/* ---------- Typing ---------- */

const inp = await open(`${ORIGIN}/inputs.html`);
const qi = (expr) => ev(c, inp.s, expr);
async function typeAndTap(sel, text) {
  await qi(`document.querySelector('${sel}').focus()`);
  await c.send("Input.insertText", { text }, inp.s);
  for (let i = 0; i < 3; i++) {
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32 }, inp.s);
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 }, inp.s);
    await sleep(60);
  }
}
await settings({ input: { enabled: true, target: "en", spaces: 3 } });
await sleep(300);
await typeAndTap("#ta", "你好世界");
check(await until(() => qi("document.querySelector('#ta').value === '【译】你好世界'")), "textarea: three spaces translate it", await qi("document.querySelector('#ta').value"));
const asked = calls[calls.length - 1];
check(asked?.sys.includes("into Chinese") === false && asked?.sys.includes("English"), "typing goes into the input language (English)", asked?.sys.slice(0, 120));
await qi("document.querySelector('#ta').focus(); document.execCommand('undo')");
check((await qi("document.querySelector('#ta').value")).startsWith("你好世界"), "undo brings the original back", await qi("document.querySelector('#ta').value"));
await typeAndTap("#in", "/ja good morning");
check(await until(() => qi("document.querySelector('#in').value === '【译】good morning'")), "input: /ja prefix removed", await qi("document.querySelector('#in').value"));
check(calls[calls.length - 1]?.sys.includes("Japanese"), "/ja picks Japanese", calls[calls.length - 1]?.sys.slice(0, 120));
await typeAndTap("#ce", "keep this //translate that");
check(await until(() => qi("document.querySelector('#ce').innerText.trim() === 'keep this 【译】translate that'")), "contenteditable: only the part after // translated", await qi("document.querySelector('#ce').innerText"));

/* ---------- Pictures ---------- */

const img = await open(`${ORIGIN}/image.html`);
const qm = (expr) => ev(c, img.s, expr);
calls.length = 0;
await toTab("/image.html", { type: "image", src: await qm("document.querySelector('#local').src") });
check(await until(() => qm("[...document.querySelectorAll('couplet-ui')].some(u => u.shadowRoot.querySelector('.blk')?.textContent === '你好')")), "picture: translation drawn over the text", null);
const imgCall = calls.find((cl) => cl.kind === "image");
check(imgCall?.image.startsWith("data:image/jpeg;base64,") && imgCall.sys.includes("Chinese (Simplified)"), "picture sent as an image with the vision prompt", imgCall);
const box = await qm("(() => { const b = [...document.querySelectorAll('couplet-ui')].map(u => u.shadowRoot.querySelector('.blk')).find(Boolean).getBoundingClientRect(); const i = document.querySelector('#local').getBoundingClientRect(); return [Math.round(b.left - i.left), Math.round(b.top - i.top), Math.round(b.width), Math.round(b.height)]; })()");
check(JSON.stringify(box) === "[60,40,240,60]", "block placed at the box the model gave (thousandths of the picture)", box);
await shot(img.s, "couplet-4-image");
calls.length = 0;
await toTab("/image.html", { type: "image", src: `http://localhost:${PORT}/remote.png` });
check(await until(() => qm("[...document.querySelectorAll('couplet-ui')].filter(u => u.shadowRoot.querySelector('.blk')).length === 2")), "cross-origin picture fetched by the worker", calls);
check(calls.find((cl) => cl.kind === "image")?.image.startsWith("data:image/png;base64,"), "…and sent as PNG", calls[0]);

/* ---------- Video ---------- */

// Both lines, the translation yellow on a dark box, following the video's own style: what these checks look at.
const SUBS = { enabled: true, youtube: true, others: true, mode: "bilingual", size: 100, matchVideo: true, color: "#ffe17a", background: "box" };
await settings({ subtitles: SUBS });

const vid = await open(`${ORIGIN}/video.html`);
const qv = (expr) => ev(c, vid.s, expr);
check(await until(() => qv("document.querySelector('.couplet-subs .tr')?.textContent === '【译】Hello from the video'"), 8000), "video track: bilingual subtitles over the video", await qv("document.querySelector('.couplet-subs')?.innerText"));
check(await qv("document.querySelector('.couplet-subs .or')?.textContent") === "Hello from the video", "…original line too", null);
check(await qv("document.querySelector('video').textTracks[0].mode") === "hidden", "the browser's own subtitles hidden", null);
// The page's captions have no style of their own, so Couplet's is used; it follows the settings as they change.
const subLook = (q) => q("(() => { const or = getComputedStyle(document.querySelector('.couplet-subs .or')), tr = getComputedStyle(document.querySelector('.couplet-subs .tr')); return [or.color, or.backgroundColor, tr.color, or.fontWeight, or.textShadow !== 'none', or.fontFamily.split(',')[0]]; })()");
const own = await subLook(qv);
check(own[0] === "rgb(255, 255, 255)" && own[1] === "rgba(8, 8, 8, 0.72)" && own[2] === "rgb(255, 225, 122)", "video with no caption style: Couplet's style", own);
await settings({ subtitles: { ...SUBS, font: "serif", bold: true, color: "#8fd4ff", background: "none" } });
const changed = await until(async () => { const l = await subLook(qv); return l[2] === "rgb(143, 212, 255)" && l; });
check(changed && changed[1] === "rgba(0, 0, 0, 0)" && changed[3] === "600" && changed[4] && changed[5] === "Georgia", "subtitle font, bold, colour and outline follow the settings", changed || (await subLook(qv)));
await settings({ subtitles: SUBS });

const yt = await open("https://www.youtube.com/watch?v=abc");
const qy = (expr) => ev(c, yt.s, expr);
check(await until(() => qy("document.querySelector('.couplet-subs .tr')?.textContent === '【译】Welcome to the channel'"), 8000), "YouTube: the player's captions translated", await qy("document.querySelector('.couplet-subs')?.innerText"));
check(await qy("getComputedStyle(document.querySelector('.ytp-caption-window-container')).display") === "none", "YouTube's own captions hidden", null);
// YouTube's captions (in the user's caption settings) give the style; the translation keeps Couplet's colour.
const ytLook = await subLook(qy);
check(ytLook[0] === "rgb(0, 255, 255)" && ytLook[1] === "rgba(0, 0, 0, 0.3)" && ytLook[2] === "rgb(255, 225, 122)" && ytLook[5] === "Georgia" && (await qy("getComputedStyle(document.querySelector('.couplet-subs .or')).fontSize")) === "20px", "YouTube: subtitles take the video's own caption style", ytLook);
await settings({ subtitles: { ...SUBS, matchVideo: false } });
const unmatched = await until(async () => { const l = await subLook(qy); return l[0] === "rgb(255, 255, 255)" && l; });
check(unmatched && unmatched[1] === "rgba(8, 8, 8, 0.72)", "with matching off, Couplet's own style", unmatched || (await subLook(qy)));
await settings({ subtitles: SUBS });
const subCall = calls.find((cl) => cl.user.includes("Welcome to the channel"));
check(subCall?.sys.includes("subtitle lines") && subCall.sys.includes("Test video"), "subtitles prompt with the video title", subCall?.sys.slice(-200));
await shot(yt.s, "couplet-5-youtube");

/* ---------- Documents ---------- */

const docs = await open(`${ext}/docs.html`);
const qd = (expr) => ev(c, docs.s, expr);
// Capture downloads instead of saving them.
const capture = `(() => { window.__dl = []; const orig = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) { const name = this.download; fetch(this.href).then(r => r.arrayBuffer()).then(b => { let s = ""; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); window.__dl.push({ name, b64: btoa(s) }); }); return; } return orig.call(this); }; })()`;
async function doc(file) {
  await qd(capture);
  await qd(`(() => { const i = document.querySelector('input[aria-label]:not([type=file])'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '${ORIGIN}${file}'); i.dispatchEvent(new Event('input', { bubbles: true })); i.form.requestSubmit(); })()`);
  // Wait for the previous document's panel to go, then for the new one.
  await until(() => qd("document.querySelector('[role=status]')?.textContent !== 'Done.'"));
  await until(() => qd("[...document.querySelectorAll('button')].some(b => b.textContent === 'Translate')"));
  await qd("[...document.querySelectorAll('button')].find(b => b.textContent === 'Translate').click()");
  await until(() => qd("document.querySelector('[role=status]')?.textContent === 'Done.'"), 10000);
  const text = await qd("document.querySelector('.reader')?.innerText ?? ''");
  await qd("[...document.querySelectorAll('button')].find(b => b.textContent === 'Download')?.click()");
  const dl = await until(() => qd("window.__dl[0]"));
  return { text, dl, status: await qd("document.querySelector('[role=status]')?.textContent") };
}
let d = await doc("/report.pdf");
check(/A Short Report\n+【译】A Short Report/.test(d.text), "PDF: heading found", d.text.slice(0, 200));
check(d.text.includes("This report has a first paragraph that runs over two lines of the page.\n") && d.text.includes("【译】This report has a first paragraph that runs over two lines of the page."), "PDF: two lines joined into one paragraph", d.text);
check(d.text.includes("【译】A second paragraph starts after a gap.") && d.text.includes("【译】The second page has one paragraph."), "PDF: gap starts a paragraph; second page read", d.text);
check(!/\n2\n/.test(d.text), "PDF: page number dropped", d.text);
check(d.dl?.name === "report.zh-CN.html" && Buffer.from(d.dl.b64, "base64").toString().includes("【译】A Short Report"), "PDF: downloads a bilingual web page", d.dl?.name);
await shot(docs.s, "couplet-6-docs-pdf", true);

d = await doc("/book.epub");
if (!d.dl) console.log("# epub", d.status, d.text.slice(0, 300), errors);
const book = await JSZip.loadAsync(Buffer.from(d.dl.b64, "base64"));
const ch1 = await book.file("OEBPS/text/ch1.xhtml").async("string");
check(ch1.includes('<p class="couplet-t" lang="zh-CN">【译】It was a bright cold day in April.</p>') && ch1.includes('<h1 class="couplet-t" lang="zh-CN">【译】Chapter One</h1>'), "EPUB: translations after each paragraph and heading", ch1.slice(0, 600));
check(Object.keys(book.files)[0] === "mimetype" && (await book.file("OEBPS/content.opf").async("string")).includes("Test Book (zh-CN bilingual)"), "EPUB: mimetype first, title marked", Object.keys(book.files));
check(new DOMParserCheck(ch1).ok, "EPUB: chapter still well-formed XHTML", null);

d = await doc("/subs.srt");
check(Buffer.from(d.dl.b64, "base64").toString() === "1\n00:00:01,000 --> 00:00:02,000\nHello there\n【译】Hello there\n\n2\n00:00:03,000 --> 00:00:04,000\nGeneral Kenobi\n【译】General Kenobi\n", "SRT: bilingual file, times kept", Buffer.from(d.dl.b64, "base64").toString());
d = await doc("/note.md");
const mdOut = Buffer.from(d.dl.b64, "base64").toString();
check(mdOut.includes("# Title of the note\n\n# 【译】Title of the note") && mdOut.includes("- first point  \n  【译】first point") && mdOut.includes("```js\nconst code = 1;\n```") && !mdOut.includes("【译】const"), "Markdown: headings, list items, code left alone", mdOut);
d = await doc("/page.html");
const htmlOut = Buffer.from(d.dl.b64, "base64").toString();
check(htmlOut.includes('<h2 class="couplet-t" lang="zh-CN">【译】Section heading</h2>') && htmlOut.includes('<p class="couplet-t" lang="zh-CN">【译】Body text of the page.</p>'), "HTML file: translations after each block", htmlOut.slice(0, 400));

/* ---------- Translate on open ---------- */

await settings({ autoForeign: true });
const autoEn = await open(`${ORIGIN}/auto-en.html`);
check(await until(() => ev(c, autoEn.s, "document.querySelector('#auto couplet-t:not(.couplet-wait)')?.textContent?.startsWith('【译】') ?? false")), "switch on: a page not in your language translates as it opens", null);
const autoZh = await open(`${ORIGIN}/auto-zh.html`);
await sleep(1500);
check(await ev(c, autoZh.s, "document.querySelector('couplet-t') === null"), "switch on: a page already in your language is left alone", null);
await settings({ autoForeign: false });

/* ---------- A service that fails ---------- */

await settings({ mainOnly: false, config: { openai: { ...mock.openai, baseUrl: `${ORIGIN}/down/v1` } } });
const fail = await open(`${ORIGIN}/fail.html`);
await toTab("/fail.html", { type: "toggle" });
check(await until(() => ev(c, fail.s, "!!document.querySelector('#flong couplet-t.couplet-error')"), 15000), "a failed paragraph shows an error", null);
const failShown = await ev(c, fail.s, "[document.querySelector('#flong couplet-t').textContent, [...document.querySelectorAll('#fnav couplet-t')].map(t => t.className + ':' + t.textContent), Math.round(document.querySelector('#fnav').getBoundingClientRect().height)]");
check(failShown[0].startsWith("Not translated") && failShown[1].length === 2 && failShown[1].every((x) => x === "couplet-error couplet-mark:↻") && failShown[2] < 30, "a paragraph spells the error out; menu items get a small retry mark that keeps the menu on one line", failShown);
await settings({ config: mock });

/* ---------- Options and popup ---------- */

for (const p of ["welcome", "general", "services", "ai", "sites", "interaction", "media", "backup"]) {
  await c.send("Page.navigate", { url: `${ext}/options.html#${p}` }, opt.s);
  await sleep(500);
  const h1 = await x("document.querySelector('h1')?.textContent");
  check(!!h1, `options: ${p} page shows (${h1})`, h1);
  await shot(opt.s, `couplet-options-${p}`, true);
}
await c.send("Page.navigate", { url: `${ext}/options.html#services` }, opt.s);
await sleep(500);
// The old single OpenAI setting became one service in the list; open its row and test it.
await x("document.querySelector('[data-service^=\"openai:\"]').click()");
await sleep(200);
await x("[...document.querySelectorAll('button')].find(b => b.textContent === 'Test').click()");
const tested = await until(() => x("document.querySelector('[data-result]')?.textContent ?? ''"));
check(tested.startsWith("Works: “【译】Hello, world."), "options: testing a service", tested);
// "Fetch models": the service's list, filtered, and a pick fills the model field and saves it.
await x("document.querySelector('button[aria-label=\"Fetch models\"] > span').click()");
const listed = await until(() => x("[...document.querySelectorAll('[role=menu] [role=menuitemradio]')].map(b => b.textContent.replace('✓', '').trim()).join()"));
check(listed === "mock,mock-large,other-model" && calls.some((cl) => cl.kind === "models" && cl.auth === "Bearer test-key"), "options: fetch models lists the service's models, sorted, asked with its key", listed);
await x("(() => { const i = document.querySelector('[role=menu] input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'large'); i.dispatchEvent(new Event('input', { bubbles: true })); })()");
const filtered = await until(() => x("[...document.querySelectorAll('[role=menu] [role=menuitemradio]')].map(b => b.textContent.trim()).join()"));
check(filtered === "mock-large", "options: the model list filters as you type", filtered);
await x("document.querySelector('[role=menu] [role=menuitemradio]').click()");
const picked = await until(() => x(`chrome.storage.local.get("settings").then(r => r.settings.config.openai[0].model === "mock-large" && document.querySelector('input[aria-label="Model"]').value)`));
check(picked === "mock-large", "options: picking a model fills the field and saves it", picked);
await x(`chrome.storage.local.get("settings").then(({ settings: s }) => { s.config.openai[0].model = "mock"; return chrome.storage.local.set({ settings: s }); })`);
await shot(opt.s, "couplet-options-models");
// A service worker from before "Fetch models" doesn't answer: say to reload the extension instead of failing silently.
await x("window.__send = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m) => (m.type === 'models' ? Promise.resolve(undefined) : window.__send(m))");
await x("document.querySelector('button[aria-label=\"Fetch models\"] > span').click()");
await sleep(200);
await x("[...document.querySelectorAll('button')].find((b) => b.textContent === 'Fetch again').click()");
const oldWorker = await until(() => x("document.querySelector('[role=menu]')?.innerText ?? ''").then((t) => (t.includes("chrome://extensions") ? t : "")));
check(oldWorker.includes("Reload"), "options: fetch models with an outdated background says to reload the extension", oldWorker);
await x("chrome.runtime.sendMessage = window.__send; document.querySelector('button[aria-label=\"Fetch models\"] > span').click()");
// A Claude-compatible service: the Claude row with another address talks the Anthropic format to it.
await x(`chrome.storage.local.get("settings").then(({ settings: s }) => { s.config.claude = { key: "claude-key", model: "compat-model", baseUrl: "${ORIGIN}/anthropic" }; return chrome.storage.local.set({ settings: s }); })`);
await sleep(300);
await x("document.querySelector('[data-service=\"claude\"]').click()");
await sleep(200);
const claudeRow = await x("document.querySelector('[data-service=\"claude\"]').innerText");
check(claudeRow.includes("127.0.0.1"), "options: a Claude-compatible service shows its address", claudeRow);
await x("[...document.querySelectorAll('button')].find(b => b.textContent === 'Test').click()");
const claudeTested = await until(() => x("[...document.querySelectorAll('[data-result]')].map(e => e.textContent).find(t => t.startsWith('Works')) ?? ''"));
const claudeCall = calls.find((cl) => cl.kind === "claude");
check(claudeTested.startsWith("Works: “【译】Hello, world.") && claudeCall?.key === "claude-key" && claudeCall.model === "compat-model", "options: testing a Claude-compatible service", { claudeTested, claudeCall });
await shot(opt.s, "couplet-options-claude-compatible");
await x(`chrome.storage.local.get("settings").then(({ settings: s }) => { s.config.claude = { ...s.config.claude, key: "", model: "claude-haiku-5-5", baseUrl: "" }; return chrome.storage.local.set({ settings: s }); })`);
// "Add Claude-compatible service": a row of its own, "Claude 1", filled in and tested like the others.
await x(`window.__set = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }`);
await x("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Add Claude-compatible service')).click()");
await until(() => x("!!document.querySelector('[data-service=\"openai:claude1\"][aria-expanded=true]')"));
await x(`__set(document.querySelector('input[aria-label="API address"]'), "${ORIGIN}/anthropic"); __set(document.querySelector('input[aria-label="API key"]'), "own-claude-key")`);
await sleep(200);
const ownRow = await x("document.querySelector('[data-service=\"openai:claude1\"]').innerText");
check(ownRow.includes("Claude 1") && ownRow.includes("Claude-compatible") && ownRow.includes("127.0.0.1"), "options: an added Claude-compatible service is named Claude 1 and tagged", ownRow);
// Its advanced settings: speed, batches and a request body of its own, saved on the service.
await x("[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Advanced')).click()");
await sleep(200);
await x(`__set(document.querySelector('input[aria-label="Requests a second"]'), "3"); __set(document.querySelector('input[aria-label="Paragraphs per request"]'), "500")`);
await x(`__set(document.querySelector('textarea[aria-label="Request body"]'), "{ top_p: 1 }")`);
const badBody = await until(() => x("document.body.innerText.includes(\"This isn't valid JSON\")"));
check(badBody, "options: a request body that isn't JSON says so", badBody);
await x(`__set(document.querySelector('textarea[aria-label="Request body"]'), '{ "top_p": 0.5 }')`);
const tune = await until(() => x(`chrome.storage.local.get("settings").then(r => { const o = r.settings.config.openai.find(o => o.id === "claude1"); return o?.tuning.body.includes("0.5") && o; })`));
check(tune?.api === "anthropic" && tune.tuning.rps === 3 && tune.tuning.items === 100 && tune.tuning.concurrency === 20 && tune.key === "own-claude-key", "options: advanced settings save on the service, kept in range", tune);
await shot(opt.s, "couplet-options-advanced");
const callsBefore = calls.length;
await x("[...document.querySelectorAll('button')].find(b => b.textContent === 'Test').click()");
const ownTested = await until(() => x("[...document.querySelectorAll('[data-result]')].map(e => e.textContent).find(t => t.startsWith('Works')) ?? ''"));
const ownCall = calls.slice(callsBefore).find((cl) => cl.kind === "claude");
check(ownTested.startsWith("Works") && ownCall?.key === "own-claude-key" && ownCall.top_p === 0.5, "options: testing it sends the Anthropic format with its own request body", { ownTested, ownCall });
await x("[...document.querySelectorAll('button')].find(b => b.textContent === 'Remove').click()");
check(await until(() => x(`chrome.storage.local.get("settings").then(r => !r.settings.config.openai.some(o => o.id === "claude1"))`)), "options: removing it", null);
// Logos: OpenAI's own preset, and a custom service at a known provider's address, show that provider's mark.
await x(`chrome.storage.local.get("settings").then(({ settings: s }) => { s.config.openai.push({ id: "o2", name: "OpenAI", preset: "openai", baseUrl: "https://api.openai.com/v1", key: "", model: "gpt-5-mini" }, { id: "d2", name: "My DeepSeek", preset: "custom", baseUrl: "https://api.deepseek.com/v1", key: "", model: "deepseek-chat" }); return chrome.storage.local.set({ settings: s }); })`);
const logos = await until(() => x(`["openai:o2", "openai:d2"].map((id) => document.querySelector('[data-service="' + id + '"] .svc img')?.src ?? "").map((src) => (/OpenAI/.test(decodeURIComponent(src)) ? "openai" : src.split("/").pop())).join()`));
check(/^openai,deepseek[^,]*\.svg$/.test(logos), "options: OpenAI and known providers' addresses show their logos", logos);
await shot(opt.s, "couplet-options-logos");
await x(`chrome.storage.local.get("settings").then(({ settings: s }) => { s.config.openai = s.config.openai.filter((o) => o.id !== "o2" && o.id !== "d2"); return chrome.storage.local.set({ settings: s }); })`);

const pop = await open(`${ext}/popup.html?url=${encodeURIComponent(`${ORIGIN}/article.html`)}`, 380, 600);
const popText = await ev(c, pop.s, "document.body.innerText");
check(popText.includes("Translate page") && popText.includes("127.0.0.1") && popText.includes("OpenAI"), "popup shows (button, site, service)", popText.slice(0, 300));
await shot(pop.s, "couplet-7-popup");
// The popup's "main content only" switch is the same setting as the options page's.
const mainOnlyNow = () => x(`chrome.storage.local.get("settings").then(r => r.settings.mainOnly)`);
const was = await mainOnlyNow();
await ev(c, pop.s, `document.querySelector('[role=group][aria-label="Translate the main content only"] button:${was ? "first-child" : "last-child"}').click()`);
check(await until(async () => (await mainOnlyNow()) === !was), "popup: the main-content-only switch changes the setting", await mainOnlyNow());
await ev(c, pop.s, `document.querySelector('[role=group][aria-label="Translate the main content only"] button:${was ? "last-child" : "first-child"}').click()`);
check(await until(async () => (await mainOnlyNow()) === was), "popup: and back", await mainOnlyNow());
// "Copy diagnostics": the clipboard needs a focused page, so read what the popup would copy by stubbing it.
await ev(c, pop.s, "window.__copied = ''; navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }; document.querySelector('[aria-label=\"Copy diagnostics\"]').click()");
const copiedDiag = await until(() => ev(c, pop.s, "window.__copied"));
check(copiedDiag.startsWith("### Couplet diagnostics") && copiedDiag.includes(`Page: ${ORIGIN}/article.html`) && copiedDiag.includes("Page service: ") && !copiedDiag.includes("test-key"), "popup: copy diagnostics (no keys)", copiedDiag);

const ours = errors.filter((e) => !/Failed to load resource|favicon|net::ERR/.test(e));
check(ours.length === 0, "no errors on any page", ours);

console.log(failed ? `${failed} failed` : "all passed");
bye(failed ? 1 : 0);

/** Node has no DOMParser; a quick well-formedness check of XHTML: every tag opened is closed. */
function DOMParserCheck(xml) {
  const stack = [];
  let ok = true;
  for (const m of xml.replace(/<\?.*?\?>|<!DOCTYPE[^>]*>|<!--.*?-->/gs, "").matchAll(/<(\/?)([\w:-]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) {
      if (stack.pop() !== m[2]) ok = false;
    } else stack.push(m[2]);
  }
  this.ok = ok && stack.length === 0;
}
