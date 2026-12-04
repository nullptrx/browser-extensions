import { EDGE, launch, cdp, sleep, serve, attach, ev } from "./lib.mjs";

// Usage: node scripts/checks/browser/window.mjs [browser binary]
// The "open tools in a tab / in their own window" setting: where a tool opens, and moving the open page across.
const srv = await serve();
const b = await launch(process.argv[2] || EDGE);
process.on("uncaughtException", (e) => { console.log("FAIL", e.message.slice(0, 300)); b.p.kill(); process.exit(1); });
const c = await cdp(b.ws); await sleep(1500);
async function open(url) {
  const { targetId } = await c.send("Target.createTarget", { url });
  const s = await attach(c, targetId); await sleep(1500);
  return { s, targetId };
}
const page = await open("http://127.0.0.1:9412/a.json");
const ext = (await ev(c, page.s, "document.querySelector('iframe').src")).split("/").slice(0, 3).join("/");
const apps = async () => (await c.send("Target.getTargets")).targetInfos.filter((t) => t.type === "page" && t.url.includes("/app.html"));
const where = async () => { const a = await apps(); if (a.length !== 1) return `${a.length} app pages`; const s = await attach(c, a[0].targetId); return (await ev(c, s, "chrome.windows.getCurrent().then(w=>w.type+' '+w.width+'x'+w.height)")) + " " + a[0].url.split("?")[1]; };
const pick = async (mode, tool) => { const p = await open(ext + "/popup.html"); await ev(c, p.s, `chrome.storage.sync.set({openIn:'${mode}'})`); await sleep(300); await c.send("Runtime.evaluate", { expression: `[...document.querySelectorAll('li button')].find(b=>b.innerText.includes(${JSON.stringify(tool)})).click()`, userGesture: true }, p.s); await sleep(2000); };
await pick("tab", "JSON"); console.log("tab setting, first open   :", await where());
await pick("window", "QR code"); console.log("window setting, next open :", await where());
await pick("window", "Timestamp"); console.log("window setting, reuse     :", await where());
await pick("tab", "JSON"); console.log("back to tab               :", await where());
// Changing the setting inside the app moves the page itself.
const a = (await apps())[0]; const s = await attach(c, a.targetId);
const set = (v) => `(()=>{const e=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='window'));e.value='${v}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`;
await ev(c, s, "window.__kept = 1");
await ev(c, s, set("window")); await sleep(1500); console.log("moved by the app's setting:", await where(), "| page kept:", await ev(c, s, "window.__kept === 1"));
await ev(c, s, set("tab")); await sleep(1500); console.log("and back                  :", await where(), "| page kept:", await ev(c, s, "window.__kept === 1"));
await ev(c, s, "chrome.storage.sync.set({openIn:'tab'})");
c.close(); b.p.kill(); srv.close();
