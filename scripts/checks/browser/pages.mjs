import { BROWSER, launch, cdp, sleep, serve, attach, ev } from "./lib.mjs";
import fs from "node:fs";

// Usage: node scripts/checks/browser/pages.mjs [browser binary] [folder for screenshots]
const SHOTS = process.argv[3];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const srv = await serve();
const b = await launch(process.argv[2] || BROWSER, 9333, process.argv.slice(4)); process.on("uncaughtException", (e) => { console.log("FAIL", e.message); b.p.kill(); process.exit(1); });
console.log("#", b.version);
const c = await cdp(b.ws); await sleep(1500);
const errors = [];
c.on((m) => { if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push("log: " + m.params.entry.text); });
let ext;
{
  const { targetId } = await c.send("Target.createTarget", { url: "http://127.0.0.1:9412/a.json" });
  const s0 = await attach(c, targetId); await sleep(1500);
  ext = (await ev(c, s0, "document.querySelector('iframe').src")).split("/").slice(0, 3).join("/");
  await c.send("Target.closeTarget", { targetId });
}
console.log("extension", ext);
async function open(url) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s); await c.send("Log.enable", {}, s); await c.send("Page.enable", {}, s);
  await c.send("Page.navigate", { url }, s);
  return { s, targetId };
}
async function frameSession(pageTargetId) {
  for (const t of (await c.send("Target.getTargets")).targetInfos)
    if (t.type === "iframe" && t.url.startsWith(ext + "/viewer.html") && (t.parentId === pageTargetId || t.openerId === pageTargetId || true)) return attach(c, t.targetId);
  return null;
}
const shot = async (s, name) => SHOTS && fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await c.send("Page.captureScreenshot", {}, s)).data, "base64"));
// --- JSON pages
for (const path of ["a.json", "csp.json", "sandbox.json", "plain.txt", "jsonp.js", "bad.json", "loose.json", "notjson.txt", "page.html"]) {
  const { s, targetId } = await open(`http://127.0.0.1:9412/${path}`);
  await sleep(path === "sandbox.json" ? 3200 : 1500);
  const hasFrame = await ev(c, s, "!!document.querySelector('iframe')");
  let inside = "";
  if (hasFrame) {
    const fs_ = await frameSession(targetId);
    if (!fs_) inside = "(no frame target)"; else inside = await ev(c, fs_, "document.querySelector('header')?.innerText.replace(/\\n+/g,' | ').slice(0,160) + ' || rows=' + document.querySelectorAll('main li').length");
  }
  if (hasFrame && path.match(/bad|loose/)) inside += " || " + await ev(c, await frameSession(targetId), "document.querySelector('main').innerText.slice(0,60)");
  console.log(path.padEnd(14), "frame:", hasFrame, inside);
  if (path === "a.json") {
    await shot(s, "viewer");
    const f = await frameSession(targetId);
    // search, expand all, pick a row
    await ev(c, f, `(()=>{const i=document.getElementById('viewer-search');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'苏');i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await sleep(400);
    console.log("  search:", await ev(c, f, "document.querySelector('header').innerText.match(/\\d+\\+? (match|处)[^|\\n]*/)?.[0] + ' marks=' + document.querySelectorAll('main .bg-amber-400\\\\/40').length"));
    await ev(c, f, `[...document.querySelectorAll('main button')].find(b=>b.innerText.includes('name')).click()`);
    await sleep(200);
    console.log("  footer:", await ev(c, f, "document.querySelector('footer').innerText.replace(/\\n+/g,' | ')"));
    await ev(c, f, `[...document.querySelectorAll('header button')].find(b=>/Formatted|格式化/.test(b.innerText)).click()`); await sleep(300);
    console.log("  formatted:", await ev(c, f, "document.querySelector('main pre').innerText.slice(0,70).replace(/\\n/g,'⏎')"));
    await shot(s, "viewer-text");
    await ev(c, f, `[...document.querySelectorAll('footer button')].find(b=>/original|原始页面/.test(b.innerText)).click()`); await sleep(300);
    console.log("  after close: frame", await ev(c, s, "!!document.querySelector('iframe')"), "button:", await ev(c, s, "document.querySelector('body > button')?.innerText"));
    await ev(c, s, "document.querySelector('body > button').click()"); await sleep(1200);
    console.log("  reopened:", await ev(c, s, "!!document.querySelector('iframe')"));
    const f2 = await frameSession(targetId);
    await ev(c, f2, `[...document.querySelectorAll('footer button')].find(b=>/Don't|不再/.test(b.innerText)).click()`); await sleep(500);
    console.log("  turned off: frame", await ev(c, s, "!!document.querySelector('iframe')"));
    const again = await open("http://127.0.0.1:9412/a.json"); await sleep(1200);
    console.log("  next page while off: frame", await ev(c, again.s, "!!document.querySelector('iframe')"));
    // back on through the app page setting
    const app = await open(ext + "/app.html"); await sleep(1200);
    await ev(c, app.s, "chrome.storage.sync.set({autoJson:true})"); await sleep(300);
    await c.send("Target.closeTarget", { targetId: again.targetId }); await c.send("Target.closeTarget", { targetId: app.targetId });
  }
  await c.send("Target.closeTarget", { targetId }); await sleep(200);
}
// --- code tool under the extension CSP
const app = await open(ext + "/app.html?tool=code"); await sleep(1500);
const setText = (v) => `(()=>{const i=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(i,${JSON.stringify(v)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`;
const click = (re) => `[...document.querySelectorAll('button,[role=radio]')].find(b=>${re}.test(b.innerText.trim())).click()`;
const outText = "document.querySelector('pre[aria-label]')?.innerText.slice(0,150)";
await ev(c, app.s, setText("function add(first, second){ const total = first + second; console.log('sum', total); return total }\nadd(1,2)"));
for (const [name, re] of [["beautify", "/^(Beautify|美化)$/"], ["minify", "/^(Minify|压缩)$/"], ["obfuscate", "/^(Obfuscate|混淆)$/"]]) {
  await ev(c, app.s, click(re)); await sleep(name === "obfuscate" ? 5000 : 2500);
  console.log(name.padEnd(10), JSON.stringify(await ev(c, app.s, outText)));
  if (name === "obfuscate") console.log("   panel:", JSON.stringify(await ev(c, app.s, "document.querySelectorAll('section')[1].innerText.slice(0,500)")));
}
for (const lv of ["/^(Medium|中)/", "/^(Heavy|强)/"]) { try { await ev(c, app.s, click(lv)); await sleep(6000); console.log("strength", lv, JSON.stringify((await ev(c, app.s, outText))?.slice(0, 80))); } catch (e) { console.log("strength", lv, "ERR", e.message.slice(0, 100)); } }
await shot(app.s, "code");
for (const id of ["json", "encode", "timestamp", "radix", "qr", "image-base64", "password"]) {
  const p = await open(ext + "/app.html?tool=" + id); await sleep(1500);
  console.log(id.padEnd(13), await ev(c, p.s, "document.querySelector('main h1, header h1, h1')?.innerText + ' | cards=' + document.querySelectorAll('section').length + ' | overflowX=' + (document.documentElement.scrollWidth > innerWidth)"));
  await shot(p.s, "tool-" + id);
}
const pop = await open(ext + "/popup.html"); await sleep(800);
console.log("popup", await ev(c, pop.s, "document.body.innerText.replace(/\\n+/g,' | ').slice(0,200)"));
await c.send("Emulation.setDeviceMetricsOverride", { width: 340, height: 520, deviceScaleFactor: 2, mobile: false }, pop.s); await sleep(300); await shot(pop.s, "popup");
console.log("errors:", errors.length ? errors.slice(0, 12) : "none");
c.close(); b.p.kill(); srv.close();
