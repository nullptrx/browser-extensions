import { BROWSER, launch, cdp, sleep, serve, attach, ev } from "./lib.mjs";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

// Usage: node scripts/checks/browser/totp.mjs [browser binary] [folder for screenshots]
// The folding sidebar and the two-factor (TOTP) tool, in the built extension.
const SHOTS = process.argv[3];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const srv = await serve();
const b = await launch(process.argv[2] || BROWSER);
process.on("uncaughtException", (e) => { console.log("FAIL", e.message.slice(0, 400)); b.p.kill(); process.exit(1); });
console.log("#", b.version);
const c = await cdp(b.ws); await sleep(1500);
const errors = [];
c.on((m) => { if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
async function open(url, w = 1280, h = 900) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  const s = await attach(c, targetId);
  await c.send("Runtime.enable", {}, s); await c.send("Page.enable", {}, s);
  await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  await c.send("Page.navigate", { url }, s); await sleep(1500);
  return { s, targetId };
}
const shot = async (s, name, full = false) => {
  if (!SHOTS) return;
  const p = full ? { captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1280, height: await ev(c, s, "document.documentElement.scrollHeight"), scale: 1 } } : {};
  fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from((await c.send("Page.captureScreenshot", p, s)).data, "base64"));
};
const type = (sel, v) => `(()=>{const i=document.querySelector(${JSON.stringify(sel)});const P=i instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;Object.getOwnPropertyDescriptor(P.prototype,'value').set.call(i,${JSON.stringify(v)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`;
const click = (re) => `(()=>{const b=[...document.querySelectorAll('button,[role=radio],summary')].find(b=>${re}.test(b.innerText.trim()));if(!b)throw new Error('no button '+${JSON.stringify(String(re))});b.click()})()`;
/** The code Python's hmac gives for a Base32 secret at a moment (ms), as an independent check. */
const pyTotp = (secret, ms, alg = "sha1", digits = 6, period = 30) =>
  execFileSync("python3", ["-I", "-c", `import base64,hmac,hashlib,struct,sys
k=base64.b32decode(sys.argv[1]+'='*(-len(sys.argv[1])%8));m=hmac.new(k,struct.pack('>Q',int(sys.argv[2])//1000//int(sys.argv[5])),getattr(hashlib,sys.argv[3])).digest();o=m[-1]&15
print(str((struct.unpack('>I',m[o:o+4])[0]&0x7fffffff)%10**int(sys.argv[4])).zfill(int(sys.argv[4])))`, secret, String(ms), alg, String(digits), String(period)]).toString().trim();

const page = await open("http://127.0.0.1:9412/a.json");
const ext = (await ev(c, page.s, "document.querySelector('iframe').src")).split("/").slice(0, 3).join("/");
await c.send("Target.closeTarget", { targetId: page.targetId });

// ---------- sidebar ----------
const app = await open(ext + "/app.html?tool=json");
const asideW = "document.querySelector('aside').getBoundingClientRect().width + ' main.left=' + Math.round(document.querySelector('main').getBoundingClientRect().left)";
console.log("sidebar full     :", await ev(c, app.s, asideW));
await ev(c, app.s, "document.querySelector('aside button[aria-expanded]').click()"); await sleep(400);
console.log("after fold       :", await ev(c, app.s, asideW), "| links:", await ev(c, app.s, "document.querySelectorAll('aside nav a').length"));
await shot(app.s, "rail");
await ev(c, app.s, "[...document.querySelectorAll('aside nav a')].find(a=>a.getAttribute('aria-label').includes('TOTP')).click()"); await sleep(1200);
console.log("rail pick        :", await ev(c, app.s, "location.search + ' | ' + document.querySelector('h1').innerText"));
await c.send("Page.reload", {}, app.s); await sleep(1500);
console.log("after reload     :", await ev(c, app.s, asideW));
await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "b", code: "KeyB", modifiers: 4, windowsVirtualKeyCode: 66 }, app.s);
await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "b", code: "KeyB", modifiers: 4, windowsVirtualKeyCode: 66 }, app.s); await sleep(400);
console.log("⌘B               :", await ev(c, app.s, asideW));
await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "b", code: "KeyB", modifiers: 4, windowsVirtualKeyCode: 66 }, app.s);
await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "b", code: "KeyB", modifiers: 4, windowsVirtualKeyCode: 66 }, app.s); await sleep(400);
await ev(c, app.s, "[...document.querySelectorAll('aside button')].find(b=>/Search/.test(b.getAttribute('aria-label'))).click()"); await sleep(400);
console.log("rail search icon :", await ev(c, app.s, asideW + " + ' focus=' + (document.activeElement?.type)"));

// ---------- TOTP ----------
const s = app.s;
const secret = await ev(c, s, "document.querySelector('textarea').value.replace(/\\s/g,'')");
const shown = await ev(c, s, "document.querySelector('[aria-live=polite].font-mono').innerText.replace(/\\s/g,'')");
console.log("first secret     :", /^[A-Z2-7]{32}$/.test(secret) ? "32 chars Base32" : secret);
console.log("code vs python   :", shown, pyTotp(secret, Date.now()), shown === pyTotp(secret, Date.now()) ? "same" : "DIFFERENT (or the step just turned)");
const neigh = await ev(c, s, "document.querySelector('dl').innerText.replace(/\\s+/g,' ')");
console.log("prev/next        :", neigh, "| python:", pyTotp(secret, Date.now() - 30000), pyTotp(secret, Date.now() + 30000));
const verifyBox = "input[inputmode=numeric]";
const status = "document.querySelector('[role=status]').innerText";
for (const [name, d] of [["current", 0], ["previous", -30000], ["next", 30000], ["two back", -60000], ["far", -600000]]) {
  await ev(c, s, type(verifyBox, "")); await sleep(100);
  await ev(c, s, type(verifyBox, pyTotp(secret, Date.now() + d))); await sleep(400);
  console.log(`verify ${name.padEnd(10)}:`, await ev(c, s, status));
}
await ev(c, s, type(verifyBox, "12 3")); await sleep(200);
console.log("verify partial   :", await ev(c, s, status));
// QR: read back what is drawn and compare with the address shown
const uriShown = await ev(c, s, "document.querySelector('code').innerText");
console.log("uri              :", uriShown);
await ev(c, s, type("input[aria-label=Issuer]", "2140 Studio")); await ev(c, s, type("input[aria-label='Account name']", "su@example.com")); await sleep(500);
const uri2 = await ev(c, s, "document.querySelector('code').innerText");
console.log("uri with labels  :", uri2);
const qrRead = await ev(c, s, `(async()=>{const svg=document.querySelector('[role=img] svg').outerHTML;const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(svg);await img.decode();const cv=document.createElement('canvas');cv.width=cv.height=440;const x=cv.getContext('2d');x.drawImage(img,0,0,440,440);const blob=await new Promise(r=>cv.toBlob(r,'image/png'));window.__qr=blob;return blob.size})()`);
console.log("qr png bytes     :", qrRead);
await shot(s, "totp", true);
// New secret, then read the QR picture back in: everything should return to the first account.
await ev(c, s, click("/^New secret$/")); await sleep(300);
await ev(c, s, type("input[aria-label=Issuer]", "")); await ev(c, s, type("input[aria-label='Account name']", ""));
await ev(c, s, `(()=>{const dt=new DataTransfer();dt.items.add(new File([window.__qr],'qr.png',{type:'image/png'}));const i=document.querySelector('input[type=file]');i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(1500);
console.log("read QR image    :", await ev(c, s, "[document.querySelector('textarea').value, document.querySelector('input[aria-label=Issuer]').value, document.querySelector(\"input[aria-label='Account name']\").value].join(' | ')"), "|", await ev(c, s, "document.querySelector('section p.text-\\\\[13px\\\\]')?.innerText ?? ''"));
console.log("same as before   :", (await ev(c, s, "document.querySelector('code').innerText")) === uri2);
// Paste an address with other settings.
await ev(c, s, type("textarea", "otpauth://totp/ACME:me@x.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME&algorithm=SHA256&digits=8&period=60")); await sleep(600);
const p2 = await ev(c, s, "document.querySelector('[aria-live=polite].font-mono').innerText.replace(/\\s/g,'')");
console.log("pasted SHA256/8/60:", p2, "python:", pyTotp("JBSWY3DPEHPK3PXP", Date.now(), "sha256", 8, 60), "| summary:", await ev(c, s, "document.querySelector('summary').innerText"), "| warn:", await ev(c, s, "!!document.querySelector('details[open]')"));
await ev(c, s, type("textarea", "otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP&counter=1")); await sleep(300);
console.log("pasted hotp      :", await ev(c, s, "document.querySelector('section p.text-red-600, section p[class*=text-red]')?.innerText"));
await ev(c, s, type("textarea", "hello1")); await sleep(300);
console.log("bad secret       :", await ev(c, s, "document.querySelector('section p[class*=text-red]')?.innerText"), "| right side:", await ev(c, s, "document.querySelectorAll('section')[1].innerText.slice(0,60)"));
// A picture without a QR code.
await ev(c, s, `(async()=>{const cv=document.createElement('canvas');cv.width=cv.height=64;cv.getContext('2d').fillRect(0,0,30,30);const b=await new Promise(r=>cv.toBlob(r,'image/png'));const dt=new DataTransfer();dt.items.add(new File([b],'x.png',{type:'image/png'}));const i=document.querySelector('input[type=file]');i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(1000);
console.log("no QR in image   :", await ev(c, s, "[...document.querySelectorAll('section p')].map(p=>p.innerText).find(t=>/QR|二维码/.test(t) && !/Paste|粘贴/.test(t))"));
// Chinese, narrow.
const z = await open(ext + "/app.html?tool=totp", 390, 900);
await ev(c, z.s, "chrome.storage.sync.set({language:'zh'})"); await sleep(800);
console.log("zh narrow        :", await ev(c, z.s, "document.querySelector('h1').innerText + ' | overflowX=' + (document.documentElement.scrollWidth > innerWidth)"));
await shot(z.s, "totp-zh-narrow", false);
const zw = await open(ext + "/app.html?tool=totp"); await shot(zw.s, "totp-zh");
await ev(c, z.s, "chrome.storage.sync.set({language:'auto'})");
console.log("errors:", errors.length ? errors.slice(0, 8) : "none");
c.close(); b.p.kill(); srv.close();
