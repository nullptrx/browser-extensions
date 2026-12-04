// Checks toolbelt/src/tools/imageb64/datauri.ts.
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { base64Length, bytesText, dataUri, fromBase64, parseInput, sniff, snippet, svgDataUri, toBase64, typeOfMime } from "../../toolbelt/src/tools/imageb64/datauri.ts";

let n = 0;
const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const bytes = (...v: (number | string)[]) => new Uint8Array(v.flatMap((x) => (typeof x === "string" ? [...Buffer.from(x, "latin1")] : [x])));
const kind = (b: Uint8Array) => sniff(b)?.kind ?? null;
const text = (s: string) => new Uint8Array(Buffer.from(s));

// a real 1 × 1 PNG, built here
function png(): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body)); return Buffer.concat([len, body, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.from([0, 255, 0, 0, 255]))), chunk("IEND", Buffer.alloc(0))]));
}
const PNG = png();

// type detection
eq(kind(PNG), "png"); eq(sniff(PNG), { kind: "png", mime: "image/png", ext: "png" });
eq(kind(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, "JFIF")), "jpeg"); eq(sniff(bytes(0xff, 0xd8, 0xff, 0xe1))!.ext, "jpg");
eq(kind(bytes("GIF89a", 1, 0, 1, 0)), "gif"); eq(kind(bytes("GIF87a")), "gif"); eq(kind(bytes("GIF88a")), null);
eq(kind(bytes("RIFF", 36, 0, 0, 0, "WEBPVP8 ")), "webp"); eq(kind(bytes("RIFF", 36, 0, 0, 0, "WAVEfmt ")), null);
eq(kind(bytes(0, 0, 0, 28, "ftypavif", 0, 0, 0, 0, "avifmif1miaf")), "avif"); eq(kind(bytes(0, 0, 0, 28, "ftypmif1", 0, 0, 0, 0, "mif1avifmiaf")), "avif"); eq(kind(bytes(0, 0, 0, 24, "ftypheic", 0, 0, 0, 0, "mif1heic")), "heic");
eq(kind(bytes(0, 0, 0, 24, "ftypisom", 0, 0, 2, 0, "isomiso2")), null);   // an MP4
eq(kind(bytes("BM", 70, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0)), "bmp"); eq(kind(bytes("BMP is not a bitmap")), null);
eq(kind(bytes(0, 0, 1, 0, 1, 0, 16, 16)), "ico"); eq(kind(bytes(0, 0, 1, 0, 0, 0)), null);
eq(kind(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), "svg"); eq(kind(text('﻿<?xml version="1.0"?>\n<!-- made by hand -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n<svg viewBox="0 0 1 1"/>')), "svg");
eq(kind(text("  \n<SVG>")), "svg"); eq(kind(text("<svgfoo>")), null); eq(kind(text("<html><svg></svg></html>")), null); eq(kind(text("hello")), null); eq(kind(new Uint8Array()), null); eq(kind(bytes(0x89, "PNG")), null);
eq(sniff(text("<svg/>"))!.mime, "image/svg+xml");
eq([typeOfMime("image/jpg")?.kind, typeOfMime("IMAGE/PNG")?.kind, typeOfMime("image/vnd.microsoft.icon")?.kind, typeOfMime("image/svg+xml")?.ext, typeOfMime("text/plain")], ["jpeg", "png", "ico", "svg", null]);

// Base64 both ways, against Node's
for (const size of [0, 1, 2, 3, 4, 5, 255, 256, 0x8000 * 3 - 1, 0x8000 * 3, 0x8000 * 3 + 1, 300_000]) {
  const b = new Uint8Array(size); for (let i = 0; i < size; i++) b[i] = (i * 31 + (i >> 8) * 7 + 5) & 0xff;
  const want = Buffer.from(b).toString("base64");
  eq(toBase64(b), want); eq(toBase64(b).length, base64Length(size));
  if (size) { const d = fromBase64(want); assert.ok(d.ok); eq(Buffer.from(d.bytes).equals(Buffer.from(b)), true); }
}
// ten megabytes neither overflows the stack nor takes long
{ const b = new Uint8Array(10 * 1024 * 1024); for (let i = 0; i < b.length; i += 997) b[i] = i & 0xff; const t0 = Date.now(); const s = toBase64(b); const d = fromBase64(s); assert.ok(d.ok); eq(d.bytes.length, b.length); eq(d.bytes[997 * 5], b[997 * 5]); eq(s.length, base64Length(b.length)); eq(Date.now() - t0 < 5000, true); }
const dec = (s: string) => { const d = fromBase64(s); return d.ok ? Buffer.from(d.bytes).toString("latin1") : d; };
eq(dec("aGVsbG8="), "hello"); eq(dec("aGVsbG8"), "hello"); eq(dec("aGVs\nbG8=\r\n"), "hello"); eq(dec("  a G V s b G 8 = "), "hello"); eq(dec("-_-_"), Buffer.from("+/+/", "base64").toString("latin1")); eq(dec("+/+/"), dec("-_-_"));
eq(dec("YQ=="), "a"); eq(dec("YQ"), "a"); eq(dec("YWI="), "ab"); eq(dec("YWI"), "ab");
eq(fromBase64(""), { ok: false, reason: "empty" }); eq(fromBase64("  \n "), { ok: false, reason: "empty" }); eq(fromBase64("aGVsbG8*"), { ok: false, reason: "chars", char: "*" }); eq(fromBase64("你好"), { ok: false, reason: "chars", char: "你" });
eq(fromBase64("a😀"), { ok: false, reason: "chars", char: "😀" }); eq(fromBase64("aGVsb"), { ok: false, reason: "length" }); eq(fromBase64("a"), { ok: false, reason: "length" }); eq(fromBase64("aG=Vs"), { ok: false, reason: "chars", char: "=" });
eq([base64Length(0), base64Length(1), base64Length(3), base64Length(4), base64Length(1000)], [0, 4, 4, 8, 1336]);

// data URIs
const B64 = toBase64(PNG); const URI = dataUri("image/png", B64);
eq(URI.startsWith("data:image/png;base64,iVBORw0KGgo"), true);
const got = (s: string) => { const r = parseInput(s); return r.ok ? { kind: r.type?.kind ?? null, same: Buffer.from(r.bytes).equals(Buffer.from(PNG)), declared: r.declared, wasUri: r.wasUri } : r; };
const fine = { kind: "png", same: true, declared: "image/png", wasUri: true };
eq(got(URI), fine); eq(got(`  ${URI}\n`), fine); eq(got(`url("${URI}")`), fine); eq(got(`background-image: url('${URI}');`), fine); eq(got(`background: url(${URI}) no-repeat;`), fine);
eq(got(`<img src="${URI}" alt="x">`), fine); eq(got(`![logo](${URI})`), fine); eq(got(`"${URI}"`), fine); eq(got(URI.replace("data:", "DATA:")), fine);
eq(got(URI.replace(/(.{60})/g, "$1\n")), fine);                                         // wrapped lines
eq(got(`data:image/png;charset=utf-8;base64,${B64}`), fine); eq(got(`data:;base64,${B64}`), { ...fine, declared: undefined }); eq(got(`data:image/jpeg;base64,${B64}`), { ...fine, declared: "image/jpeg" });   // the content decides
eq(got(B64), { kind: "png", same: true, declared: undefined, wasUri: false }); eq(got(`"${B64}"`), { kind: "png", same: true, declared: undefined, wasUri: false }); eq(got(B64.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")), { kind: "png", same: true, declared: undefined, wasUri: false });
eq(got(toBase64(text("just text"))), { kind: null, same: false, declared: undefined, wasUri: false });
eq(parseInput(""), { ok: false, reason: "empty" }); eq(parseInput("data:image/png;base64"), { ok: false, reason: "uri" }); eq(parseInput("data:image/png;base64,@@@"), { ok: false, reason: "chars", char: "@" });
eq(parseInput("not base64 at all!"), { ok: false, reason: "chars", char: "!" }); eq(parseInput("data:image/svg+xml,%E0%A4%A"), { ok: false, reason: "uri" }); eq(parseInput("data:image/png;base64,"), { ok: false, reason: "empty" });
// a declared type is used when the bytes say nothing
{ const r = parseInput(`data:image/png;base64,${toBase64(text("xx"))}`); assert.ok(r.ok); eq(r.type?.kind, "png"); }

// SVG as URL-encoded text
const SVG = `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">\n  <path fill="#f60" d="M0 0h10v10z" transform="translate(1 2)"/>\n  <text x="1" y="9">50% 中文 &amp; more</text>\n</svg>\n`;
const SU = svgDataUri(SVG);
eq(SU.startsWith("data:image/svg+xml,%3C%3Fxml version='1.0'%3F%3E%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E"), true);
eq(/["#<>\n]/.test(SU), false); eq(SU.includes("%23f60"), true); eq(SU.includes("50%25"), true);
eq(SU.length < dataUri("image/svg+xml", toBase64(text(SVG))).length, true);
for (const wrap of [(u: string) => u, (u: string) => `url("${u}")`, (u: string) => `background-image: url("${u}");`, (u: string) => `<img src="${u}" alt="">`, (u: string) => `<img src="${u}"/>`]) {
  const r = parseInput(wrap(SU)); assert.ok(r.ok); const back = Buffer.from(r.bytes).toString();
  eq(r.type?.kind, "svg"); eq(back, `<?xml version='1.0'?><svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><path fill='#f60' d='M0 0h10v10z' transform='translate(1 2)'/><text x='1' y='9'>50% 中文 &amp; more</text></svg>`);
}
// an SVG that uses single quotes keeps its double quotes, encoded
{ const s = `<svg xmlns="http://www.w3.org/2000/svg"><text font-family="'A B'">x</text></svg>`; const u = svgDataUri(s); eq(u.includes('"'), false); eq(u.includes("%22"), true); const r = parseInput(`url("${u}")`); assert.ok(r.ok); eq(Buffer.from(r.bytes).toString(), s); }

// snippets
eq(snippet("uri", URI, B64), URI); eq(snippet("base64", URI, B64), B64); eq(snippet("css", URI, B64), `background-image: url("${URI}");`);
eq(snippet("html", URI, B64), `<img src="${URI}" alt="">`); eq(snippet("html", URI, B64, { alt: 'A "b" <c> & d', width: 16, height: 9 }), `<img src="${URI}" alt="A &quot;b&quot; &lt;c> &amp; d" width="16" height="9">`);
eq(snippet("markdown", URI, B64, { alt: "lo[g]o" }), `![logo](${URI})`); eq(snippet("markdown", SU, ""), `![](${SU.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29")})`);
eq(snippet("css", SU, ""), `background-image: url("${SU}");`);
for (const f of ["css", "html", "markdown"] as const) eq(got(snippet(f, URI, B64, { alt: "x", width: 1, height: 1 })), fine);
{ const r = parseInput(snippet("markdown", SU, "")); assert.ok(r.ok); eq(r.type?.kind, "svg"); }
eq([bytesText(0), bytesText(1023), bytesText(1024), bytesText(1536), bytesText(1024 * 1024), bytesText(5.5 * 1024 * 1024)], ["0 B", "1023 B", "1.0 KB", "1.5 KB", "1.00 MB", "5.50 MB"]);

console.log(`${n} checks passed`);
