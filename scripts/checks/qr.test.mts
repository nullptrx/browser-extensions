import * as q from "../../shared/tools/qr/qr.ts";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
let n = 0; const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const texts = ["https://www.2140s.com/tools/qr-code/", "12345678901234567890", "HELLO WORLD $%*+-./:", "你好，世界！二维码", "emoji 😀 and ünïcödé", "a", "WIFI:T:WPA;S:Home;P:pa\\;ss;;", "x".repeat(500), "中".repeat(300)];
for (const text of texts) for (const level of q.LEVELS) {
  const m = await q.encode(text, level); assert.ok(m, text.slice(0, 20) + level);
  assert.equal(m.size, m.version * 4 + 17);
  for (const scale of [3, 8]) { const img = q.rasterise(m, scale); assert.equal(await q.decode(img.data, img.width, img.width), text, `${text.slice(0, 20)} ${level} x${scale}`); }
  n++;
}
// version grows with level; numeric and alphanumeric are smaller than bytes
const v = async (t: string, l: q.Level) => (await q.encode(t, l))!.version;
assert.ok((await v("x".repeat(100), "L")) < (await v("x".repeat(100), "H"))); assert.ok((await v("1".repeat(100), "M")) < (await v("a".repeat(100), "M"))); assert.ok((await v("A".repeat(100), "M")) < (await v("a".repeat(100), "M"))); n += 3;
eq(await v("https://www.2140s.com", "M"), 2);
eq(await q.encode("x".repeat(3000), "H"), null); assert.ok(await q.encode("x".repeat(2953), "L")); eq(await q.encode("x".repeat(2954), "L"), null); n++;
// Wi-Fi
eq(q.wifiText({ ssid: "Home", password: "secret", security: "WPA", hidden: false }), "WIFI:T:WPA;S:Home;P:secret;;");
eq(q.wifiText({ ssid: "Café; \"5G\"", password: "a:b,c\\d", security: "WPA", hidden: true }), String.raw`WIFI:T:WPA;S:Café\; \"5G\";P:a\:b\,c\\d;H:true;;`);
eq(q.wifiText({ ssid: "Open", password: "ignored", security: "nopass", hidden: false }), "WIFI:T:nopass;S:Open;;");
for (const w of [{ ssid: "Home", password: "secret", security: "WPA", hidden: false }, { ssid: "Café; \"5G\"", password: "a:b,c\\d;", security: "WPA", hidden: true }, { ssid: "老王家", password: "", security: "nopass", hidden: false }, { ssid: "x", password: "12345", security: "WEP", hidden: false }] as q.Wifi[]) eq(q.parseWifi(q.wifiText(w)), w);
eq(q.parseWifi("WIFI:S:NoType;P:x;;")!.security, "nopass"); eq(q.parseWifi("WIFI:T:WPA2;S:n;P:p;;")!.security, "WPA"); eq(q.parseWifi("https://x"), null); eq(q.parseWifi("WIFI:T:WPA;;"), null);
// shapes
const m = (await q.encode("https://www.2140s.com/", "H"))!;
const sq = q.darkPath(m, "square"); const count = m.dark.filter(Boolean).length; const runs = sq.split("M").length - 1; assert.ok(runs > 0 && runs <= count); n++;
let area = 0; for (const mm of sq.matchAll(/h(\d+)v1/g)) area += Number(mm[1]); eq(area, count);
const box = q.logoBox(m.size); eq((m.size - box.side) % 2, 0); assert.ok(box.side / m.size > 0.18 && box.side / m.size < 0.27); n++;
const dots = q.darkPath(m, "dots"); assert.ok(!/NaN|undefined/.test(dots + sq)); n++;
eq(Math.round(q.contrast("#000000", "#ffffff").ratio), 21); eq(q.contrast("#ffffff", "#000000").fgDarker, false); assert.ok(q.contrast("#777777", "#888888").ratio < 1.5); n++;
const look = { style: "dots" as const, fg: "#1f3c96", bg: "#ffffff", margin: 4 };
const dir = process.argv[2];
if (dir) {
writeFileSync(dir + "/dots.svg", q.toSvg(m, look, 600)); writeFileSync(dir + "/square.svg", q.toSvg(m, { ...look, style: "square", fg: "#000000" }, 600));
writeFileSync(dir + "/logo.svg", q.toSvg(m, { ...look, logo: { href: "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#e0794a"/></svg>').toString("base64") } }, 600));
const zh = (await q.encode("你好，世界！这是一个中文二维码 😀", "M"))!; writeFileSync(dir + "/zh.svg", q.toSvg(zh, { ...look, style: "square", fg: "#000000" }, 600));
}
console.log(n, "checks passed");
