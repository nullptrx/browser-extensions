import * as c from "../../shared/tools/encode/codec.ts";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
let n = 0; const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
// Base64 against Node's Buffer
for (const s of ["", "a", "ab", "abc", "hello world", "你好，世界", "😀 emoji", "a".repeat(100000)]) {
  eq(c.toBase64(c.utf8(s)), Buffer.from(s).toString("base64")); eq(c.toBase64(c.utf8(s), true), Buffer.from(s).toString("base64url"));
  if (s) { const d: any = c.fromBase64(Buffer.from(s).toString("base64")); eq(c.bytesToText(d.bytes), s); const u: any = c.fromBase64(Buffer.from(s).toString("base64url")); eq(c.bytesToText(u.bytes), s); }
}
for (let k = 0; k < 300; k++) { const b = randomBytes(k); const d: any = c.fromBase64(c.toBase64(b)); if (k) { assert.ok(d.ok); assert.deepEqual(Buffer.from(d.bytes), b); const u: any = c.fromBase64(c.toBase64(b, true)); assert.deepEqual(Buffer.from(u.bytes), b); } } n++;
eq((c.fromBase64("aGVs\nbG8g\r\n d29ybGQ=") as any).variant, "standard"); eq(c.bytesToText((c.fromBase64("aGVs\nbG8g\r\n d29ybGQ=") as any).bytes), "hello world");
eq((c.fromBase64("_-8") as any).variant, "url");
const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"); const uri: any = c.fromBase64("data:image/png;base64," + png.toString("base64")); eq(uri.mime, "image/png"); eq(c.sniff(uri.bytes), { mime: "image/png", ext: "png" }); eq(c.bytesToText(uri.bytes), null);
eq(c.fromBase64("aGVsbG8*"), { ok: false, reason: "chars", at: 7, found: "*" }); eq(c.fromBase64("abcde"), { ok: false, reason: "length" }); eq(c.fromBase64("  "), { ok: false, reason: "empty" }); eq((c.fromBase64("ab=cd") as any).reason, "chars"); eq((c.fromBase64("ab=cd") as any).at, 2);
eq(c.sniff(Buffer.from("%PDF-1.7")), { mime: "application/pdf", ext: "pdf" }); eq(c.sniff(Buffer.from("hello")), null); eq(c.sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))!.ext, "jpg");
eq(c.hexPreview(Buffer.from("hello")), "68 65 6c 6c 6f");
// URL
eq(c.urlEncode("a b&c=d/你好?", "component"), "a%20b%26c%3Dd%2F%E4%BD%A0%E5%A5%BD%3F"); eq(c.urlEncode("https://a.com/路径?q=a b", "uri"), "https://a.com/%E8%B7%AF%E5%BE%84?q=a%20b"); eq(c.urlEncode("\ud83d", "component"), "%EF%BF%BD");
eq(c.urlDecode("a%20b%26c%3Dd%2F%E4%BD%A0%E5%A5%BD"), { text: "a b&c=d/你好", bad: 0 }); eq(c.urlDecode("a+b", true), { text: "a b", bad: 0 }); eq(c.urlDecode("a+b"), { text: "a+b", bad: 0 });
eq(c.urlDecode("100%"), { text: "100%", bad: 1 }); eq(c.urlDecode("%E4%BD%A0%FF%41"), { text: "你%FFA", bad: 1 }); eq(c.urlDecode("%E4%BD"), { text: "%E4%BD", bad: 2 }); eq(c.urlDecode("%2520"), { text: "%20", bad: 0 });
const sp = c.splitUrl("https://user@example.com:8443/a%20b/c?q=%E4%BD%A0%E5%A5%BD&x=1&x=2&e=#frag%20ment")!;
eq(sp.rows, [["scheme", "https"], ["host", "example.com"], ["user", "user"], ["port", "8443"], ["path", "/a b/c"], ["fragment", "frag ment"]]); eq(sp.params, [["q", "你好"], ["x", "1"], ["x", "2"], ["e", ""]]);
eq(c.splitUrl("?a=1&b=%20"), { rows: [], params: [["a", "1"], ["b", " "]] }); eq(c.splitUrl("a=1&b=2")!.params.length, 2); eq(c.splitUrl("hello world"), null); eq(c.splitUrl("x=1"), null); eq(c.splitUrl("https://exa mple.com"), null);
// JWT made with Node's crypto
const b64u = (o: unknown) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const mk = (h: unknown, p: unknown) => { const body = b64u(h) + "." + b64u(p); return body + "." + createHmac("sha256", "secret").update(body).digest("base64url"); };
const tok = mk({ alg: "HS256", typ: "JWT" }, { sub: "1234567890", name: "张三", iat: 1796292000, exp: 1796295600, id: 12345678901234567890n.toString() });
const j: any = c.readJwt("Bearer " + tok); assert.ok(j.ok); eq(j.alg, "HS256"); eq(JSON.parse(j.payload).name, "张三"); eq(j.exp, 1796295600000); eq(j.times.map((x: any) => x.claim), ["iat", "exp"]); eq(j.header, '{\n  "alg": "HS256",\n  "typ": "JWT"\n}');
const big: any = c.readJwt(b64u({ alg: "none" }) + "." + b64u('{"id":12345678901234567890}') + "."); assert.ok(big.ok); assert.ok(big.payload.includes("12345678901234567890")); eq(big.signature, ""); eq(big.alg, "none"); n++;
eq(c.readJwt("a.b"), { ok: false, reason: "parts" }); eq(c.readJwt("a.b.c.d.e"), { ok: false, reason: "encrypted" }); eq(c.readJwt("!!!.e30.x"), { ok: false, reason: "header" }); eq(c.readJwt(""), { ok: false, reason: "empty" }); eq(c.readJwt(b64u({ alg: "HS256" }) + ".////." + "x"), { ok: false, reason: "payload" });
const opaque: any = c.readJwt(b64u({ alg: "HS256" }) + "." + b64u("plain text") + ".sig"); eq(opaque.opaque, true); eq(opaque.payload, "plain text");
eq((c.readJwt('"' + tok.slice(0, 40) + "\n" + tok.slice(40) + '"') as any).ok, true);
// Unicode
eq(c.unicodeEscape("你好 a😀"), "\\u4f60\\u597d a\\ud83d\\ude00"); eq(c.unicodeEscape("ab", true), "\\u0061\\u0062");
eq(c.unicodeUnescape("\\u4f60\\u597d a\\ud83d\\ude00"), { text: "你好 a😀", count: 4 }); eq(c.unicodeUnescape("\\u{1F600} \\x41 &#20013;&#x6587; &lt;b&gt; &amp;amp; x"), { text: "😀 A 中文 <b> &amp; x", count: 7 });
eq(c.unicodeUnescape("&#9999999; \\u12 plain"), { text: "&#9999999; \\u12 plain", count: 0 });
for (const s of ["你好，世界", "😀👨‍👩‍👧", "mixed 文字 text"]) eq(c.unicodeUnescape(c.unicodeEscape(s)).text, s);

// ---- hex and \x ----
import { createHash } from "node:crypto";
import { gzipSync, deflateSync, gunzipSync } from "node:zlib";
eq(c.toHex(c.utf8("你好")), "e4bda0e5a5bd"); eq(c.toHex(c.utf8("Hi"), true, true), "48 69");
for (const h of ["e4bda0e5a5bd", "E4 BD A0 E5 A5 BD", "0xe4,0xbd,0xa0,0xe5,0xa5,0xbd", "e4:bd:a0:e5:a5:bd", "\\xe4\\xbd\\xa0\\xe5\\xa5\\xbd"]) eq(c.bytesToText((c.fromHex(h) as any).bytes), "你好");
eq(c.fromHex("abc"), { ok: false, reason: "odd" }); eq(c.fromHex("zz11"), { ok: false, reason: "chars", found: "z" }); eq(c.fromHex("  "), { ok: false, reason: "empty" });
eq(c.hexEscape("a你"), "a\\xe4\\xbd\\xa0"); eq(c.hexEscape("ab", true), "\\x61\\x62"); eq(c.hexUnescape("a\\xe4\\xbd\\xa0 \\xff"), { text: "a你 ÿ", count: 4 });
eq(c.unicodeUnescape("\\xe4\\xbd\\xa0\\u597d").text, "你好");
for (const s of ["你好，世界", "😀 mixed text", "line\nbreak"]) { eq(c.hexUnescape(c.hexEscape(s)).text, s); eq(c.hexUnescape(c.hexEscape(s, true)).text, s); }
// ---- html ----
eq(c.htmlEncode(`<a href="x">Tom & 'Jerry'</a>`), "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;"); eq(c.htmlEncode("a中😀", true), "&#97;&#20013;&#128512;"); eq(c.unicodeUnescape(c.htmlEncode("a中😀 <b>", true)).text, "a中😀 <b>");
eq(c.htmlToJs("<div>\n  <p class='x'>it\\s</p>\n</div>"), "const html = [\n  '<div>',\n  '  <p class=\\'x\\'>it\\\\s</p>',\n  '</div>',\n].join(\"\\n\");");
for (const h of ["<div>\n  <p class='x'>it\\s `q` ${v}</p>\n</div>", "plain"]) { eq(new Function(c.htmlToJs(h) + " return html;")(), h); eq(new Function(c.htmlToJs(h, true) + " return html;")(), h); }
// ---- string literals ----
eq(c.stringEscape('say "hi"\n\ttab \\ end'), 'say \\"hi\\"\\n\\ttab \\\\ end'); eq(c.stringUnescape('"say \\"hi\\"\\n\\ttab \\\\ end"'), { text: 'say "hi"\n\ttab \\ end', count: 5 });
eq(c.stringUnescape("\\u4f60\\x41\\u{1F600}\\q").text, "你A😀\\q");
for (const s of ['a "quoted" \\ value\nnext\tline', "你好 😀", "{\"a\":\"b\\n\"}"]) eq(c.stringUnescape(c.stringEscape(s)).text, s);
// ---- hashes against Node ----
for (const s of ["", "a", "abc", "message digest", "你好，世界", "x".repeat(55), "x".repeat(56), "x".repeat(63), "x".repeat(64), "x".repeat(65), "x".repeat(1000003)]) {
  const b = c.utf8(s); eq(c.md5(b), createHash("md5").update(b).digest("hex"));
}
for (let k = 0; k < 200; k++) { const b = randomBytes(k * 7); assert.equal(c.md5(b), createHash("md5").update(b).digest("hex")); } n++;
eq(c.md5(c.utf8("")), "d41d8cd98f00b204e9800998ecf8427e");
{ const b = c.utf8("hello 你好"); const d = await c.digests(b); eq(d.map((x) => x[0]), ["MD5", "SHA-1", "SHA-256", "SHA-512"]); for (const [name, hex] of d) eq(hex, createHash(name.toLowerCase().replace("-", "")).update(b).digest("hex")); }
// ---- gzip against Node's zlib ----
{ const text = "压缩 this text ".repeat(200); const packed = await c.gzip(c.utf8(text)); eq(packed[0], 0x1f); eq(packed[1], 0x8b); assert.ok(packed.length < text.length / 4); n++;
  eq(c.bytesToText((await c.gunzip(packed))!), text); eq(c.bytesToText((await c.gunzip(gzipSync(text)))!), text); eq(c.bytesToText((await c.gunzip(deflateSync(text)))!), text);
  eq(await c.gunzip(c.utf8("not gzip")), null); eq(await c.gunzip(packed.subarray(0, 20)), null);
  eq(c.bytesToText((await c.gunzip(c.bytesFromText(Buffer.from(packed).toString("base64"))!))!), text); eq(c.bytesToText((await c.gunzip(c.bytesFromText(Buffer.from(packed).toString("hex"))!))!), text); }
eq(c.bytesFromText("***"), null);
{ const text = "解压 me ".repeat(50); eq(gunzipSync(await c.gzip(c.utf8(text))).toString("utf8"), text); }
// ---- cookies and pairs ----
eq(c.parseCookie("Cookie: sid=abc123; theme=dark; name=%E5%BC%A0%E4%B8%89; flag; q=\"a=b\""), [["sid", "abc123"], ["theme", "dark"], ["name", "张三"], ["flag", ""], ["q", "a=b"]]);
eq(JSON.parse(c.pairsToJson([["a", "1"], ["b", "x"], ["a", "2"], ["a", "3"], ["__proto__", "p"]])), JSON.parse('{"a":["1","2","3"],"b":"x","__proto__":"p"}'));
// ---- protobuf: the examples from the protobuf encoding documentation, and hand-built messages ----
const hex = (h: string) => (c.fromHex(h) as any).bytes;
eq(JSON.parse(c.protoDecode(hex("08 96 01"))!), { "1": 150 });
eq(JSON.parse(c.protoDecode(hex("12 07 74 65 73 74 69 6e 67"))!), { "2": "testing" });
eq(JSON.parse(c.protoDecode(hex("1a 03 08 96 01"))!), { "3": { "1": 150 } });
eq(JSON.parse(c.protoDecode(hex("08 01 08 02 08 03"))!), { "1": [1, 2, 3] });
eq(JSON.parse(c.protoDecode(hex("0a 06 e4 bd a0 e5 a5 bd 10 ff ff ff ff ff ff ff ff ff 01"))!), { "1": "你好", "2": "18446744073709551615" });
eq(JSON.parse(c.protoDecode(hex("0d 00 00 80 3f 11 00 00 00 00 00 00 f0 3f"))!), { "1": "fixed32 1065353216 / float 1", "2": "fixed64 4607182418800017408 / double 1" });
eq(JSON.parse(c.protoDecode(hex("0a 03 00 ff fe"))!), { "1": "0x00fffe" });
eq(c.protoDecode(hex("08")), null); eq(c.protoDecode(hex("0b 01")), null); eq(c.protoDecode(hex("12 09 74 65")), null); eq(c.protoDecode(hex("00 01")), null); eq(c.protoDecode(new Uint8Array()), null);
// ---- detection ----
eq(c.detect(tok), ["jwt"]); eq(c.detect("Bearer " + tok), ["jwt"]);
eq(c.detect("a%20b%E4%BD%A0"), ["url"]); eq(c.detect("https://x.com/p?q=%E4%BD%A0&a=1"), ["params", "url"]); eq(c.detect("a=1&b=2"), ["params"]);
eq(c.detect("\\u4f60\\u597d"), ["unicode"]); eq(c.detect("\\xe4\\xbd\\xa0"), ["hexEscape"]); eq(c.detect("&lt;b&gt; &#20013;"), ["html"]); eq(c.detect('line\\n\\"q\\"'), ["string"]);
eq(c.detect("sid=abc123; theme=dark"), ["cookie"]); eq(c.detect("Cookie: a=1; b=2"), ["cookie"]);
eq(c.detect("e4 bd a0 e5 a5 bd"), ["hex"]); eq(c.detect("0896011a0308960112070074"), ["hex"]); eq(c.detect("08 96 01 1a 03 08 96 01 10 ff 01"), ["hex", "proto"]);
eq(c.detect(Buffer.from("hello world, 你好").toString("base64")), ["base64"]); eq(c.detect(gzipSync("hello hello hello").toString("base64")), ["gzip"]); eq(c.detect(gzipSync("hello").toString("hex")), ["gzip", "hex"]);
eq(c.detect("hello world"), []); eq(c.detect("password"), []); eq(c.detect("abc"), []); eq(c.detect("The quick brown fox"), []);
console.log(n, "checks passed");
