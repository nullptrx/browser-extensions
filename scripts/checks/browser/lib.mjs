import { spawn } from "node:child_process";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
/** Shared by pages.mjs and tools.mjs: a small server of test documents, a browser with the built extension loaded, and a bare DevTools-protocol client. */
export const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../../../toolbelt/dist");
/** Chrome for Testing: Google's Chromium build for automation, which (unlike Chrome 137+) still takes --load-extension and doesn't auto-update. */
export const BROWSER = "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const big = JSON.stringify({ user: { name: "苏", tags: ["a", "b"], id: 12345678901234567890 }, list: Array.from({ length: 250 }, (_, i) => ({ i, ok: i % 2 === 0 })) });
export function serve(port = 9412) {
  const routes = {
    "/a.json": ["application/json", big, {}],
    "/csp.json": ["application/json; charset=utf-8", big, { "Content-Security-Policy": "default-src 'none'" }],
    "/sandbox.json": ["application/json", big, { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" }],
    "/plain.txt": ["text/plain", big, {}],
    "/notjson.txt": ["text/plain", "hello {world}", {}],
    "/jsonp.js": ["application/javascript", `cb(${big});`, {}],
    "/bad.json": ["application/json", `{"a": 1, "b": }`, {}],
    "/loose.json": ["application/json", `{a: 1, 'b': [1,2,], /* c */ }`, {}],
    "/page.html": ["text/html", "<pre>{\"a\":1}</pre>", {}],
  };
  const s = http.createServer((q, r) => {
    const hit = routes[q.url.split("?")[0]];
    if (!hit) return r.writeHead(404).end("no");
    r.writeHead(200, { "Content-Type": hit[0], ...hit[2] }).end(hit[1]);
  });
  return new Promise((ok) => s.listen(port, "127.0.0.1", () => ok(s)));
}
export async function launch(bin, port = 9333, extra = []) {
  const dir = mkdtempSync(join(tmpdir(), "browser-ext-"));
  const p = spawn(bin, [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", "--no-default-browser-check", `--load-extension=${DIST}`, `--disable-extensions-except=${DIST}`, "--window-size=1280,860", ...extra, "about:blank"], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); return { p, ws: v.webSocketDebuggerUrl, port, version: v.Browser }; } catch {}
  }
  p.kill(); throw new Error("no debugger");
}
export function cdp(url) {
  const ws = new WebSocket(url); let id = 0; const wait = new Map(); const subs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else subs.forEach((f) => f(m)); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const i = ++id; wait.set(i, [ok, no]); ws.send(JSON.stringify(sessionId ? { id: i, method, params, sessionId } : { id: i, method, params })); });
  return new Promise((ok) => (ws.onopen = () => ok({ send, on: (f) => subs.push(f), close: () => ws.close() })));
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function attach(c, targetId) { return (await c.send("Target.attachToTarget", { targetId, flatten: true })).sessionId; }
export async function ev(c, s, expression) {
  const r = await c.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, s);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

/** The ID Chrome gives an unpacked extension: the first 32 hex digits of SHA-256 of its folder's path, as a–p. */
export async function unpackedId(dir) {
  const { createHash } = await import("node:crypto");
  const { realpathSync } = await import("node:fs");
  return [...createHash("sha256").update(realpathSync(dir)).digest("hex").slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join("");
}
