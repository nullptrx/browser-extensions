import { BROWSER, launch, cdp, sleep, serve, attach, ev } from "./lib.mjs";
import fs from "node:fs";

// Usage: node scripts/checks/browser/tools.mjs [browser binary] [folder for screenshots]
const SHOTS = process.argv[3];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const srv = await serve();
const b = await launch(process.argv[2] || BROWSER, 9333, process.argv.slice(4));
process.on("uncaughtException", (e) => { console.log("FAIL", e.message.slice(0, 300)); b.p.kill(); process.exit(1); });
console.log("#", b.version);
const c = await cdp(b.ws); await sleep(1500);
const errors = [];
c.on((m) => { if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
async function open(url, w = 1280, h = 860) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s); await c.send("Page.enable", {}, s);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  await c.send("Page.navigate", { url }, s); await sleep(1500);
  return { s, targetId };
}
const shot = async (s, name) => SHOTS && fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await c.send("Page.captureScreenshot", {}, s)).data, "base64"));
const type = (sel, v) => `(()=>{const i=document.querySelector(${JSON.stringify(sel)});const P=i instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;Object.getOwnPropertyDescriptor(P.prototype,'value').set.call(i,${JSON.stringify(v)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`;
const click = (re, scope = "document") => `(()=>{const b=[...${scope}.querySelectorAll('button,[role=radio]')].find(b=>${re}.test(b.innerText.trim()));if(!b)throw new Error('no button '+${JSON.stringify(re)});b.click()})()`;
// find extension + handoff from the page viewer
const page = await open("http://127.0.0.1:9412/a.json");
const ext = (await ev(c, page.s, "document.querySelector('iframe').src")).split("/").slice(0, 3).join("/");
const ft = (await c.send("Target.getTargets")).targetInfos.find((t) => t.type === "iframe");
const f = await attach(c, ft.targetId);
await ev(c, f, click("/Expand all/")); await sleep(500);
console.log("expand all rows:", await ev(c, f, "document.querySelectorAll('main li').length"));
await c.send("Target.setDiscoverTargets", { discover: true });
await c.send("Runtime.evaluate", { expression: click("/Edit in Toolbelt/"), userGesture: true }, f); await sleep(2500);
const appT = (await c.send("Target.getTargets")).targetInfos.find((t) => t.type === "page" && t.url.includes("app.html"));
console.log("handoff tab:", appT?.url);
if (appT) { const a = await attach(c, appT.targetId); console.log("  input starts:", JSON.stringify(await ev(c, a, "document.querySelector('textarea').value.slice(0,50)"))); }
// JSON node editing in the app
const j = await open(ext + "/app.html?tool=json");
await ev(c, j.s, type("textarea", '{"name":"old","n":1,"list":[1,2,3]}')); await sleep(400);
await ev(c, j.s, click("/^Tree$/")); await sleep(500);
const val = "document.querySelector('textarea').value.replace(/\\s+/g,'')";
const row = (label) => `(()=>{const b=[...document.querySelectorAll('li button.flex-1')].find(b=>b.innerText.startsWith(${JSON.stringify(label)}));if(!b)throw new Error('no row');b.click()})()`;
await ev(c, j.s, row("name")); await sleep(300);
await ev(c, j.s, type("textarea[aria-label=Value]", '"new"')); await sleep(200);
await ev(c, j.s, click("/^Save$/")); await sleep(300);
console.log("edit value :", await ev(c, j.s, val));
await ev(c, j.s, type("input[aria-label=Key]", "title")); await sleep(200); await ev(c, j.s, click("/^Rename$/")); await sleep(300);
console.log("rename     :", await ev(c, j.s, val));
await ev(c, j.s, row("list")); await sleep(300);
await ev(c, j.s, type("input[aria-label^=Value]", "4")); await sleep(200); await ev(c, j.s, click("/^Add$/")); await sleep(300);
console.log("add child  :", await ev(c, j.s, val));
await ev(c, j.s, row("n")); await sleep(300); await ev(c, j.s, click("/Duplicate/")); await sleep(300);
console.log("duplicate  :", await ev(c, j.s, val));
await ev(c, j.s, click("/Move down/")); await sleep(300); console.log("move down  :", await ev(c, j.s, val));
await ev(c, j.s, click("/Delete/")); await sleep(300); console.log("delete     :", await ev(c, j.s, val));
await ev(c, j.s, click("/^↶/")); await sleep(300); console.log("undo       :", await ev(c, j.s, val));
await shot(j.s, "json-edit");
// radix
const r = await open(ext + "/app.html?tool=radix");
await ev(c, r.s, type("textarea", "255")); await sleep(500);
console.log("radix 255  :", JSON.stringify(await ev(c, r.s, "document.querySelectorAll('section')[1].innerText.replace(/\\n+/g,' | ').slice(0,200)")));
await shot(r.s, "radix-filled");
// image -> base64 with a real PNG through the file input
const im = await open(ext + "/app.html?tool=image-base64");
await ev(c, im.s, `(async()=>{const cv=document.createElement('canvas');cv.width=cv.height=8;cv.getContext('2d').fillRect(0,0,4,4);const blob=await new Promise(r=>cv.toBlob(r,'image/png'));const dt=new DataTransfer();dt.items.add(new File([blob],'dot.png',{type:'image/png'}));const i=document.querySelector('input[type=file]');i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(800);
console.log("image->b64 :", JSON.stringify(await ev(c, im.s, "document.querySelectorAll('textarea')[0]?.value.slice(0,60)")));
await shot(im.s, "image-filled");
// zh + narrow
const z = await open(ext + "/app.html?tool=password", 390, 800);
await ev(c, z.s, "chrome.storage.sync.set({language:'zh'})"); await sleep(600);
console.log("zh narrow  :", await ev(c, z.s, "document.querySelector('h1').innerText + ' | overflowX=' + (document.documentElement.scrollWidth > innerWidth) + ' | lang=' + document.documentElement.lang"));
await shot(z.s, "zh-narrow");
const zc = await open(ext + "/app.html?tool=code"); await shot(zc.s, "zh-code");
const zp = await open("http://127.0.0.1:9412/loose.json"); await shot(zp.s, "zh-viewer");
await ev(c, z.s, "chrome.storage.sync.set({language:'auto'})");
console.log("errors:", errors.length ? errors.slice(0, 8) : "none");
c.close(); b.p.kill(); srv.close();
