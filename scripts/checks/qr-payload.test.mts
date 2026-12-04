import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 as nodeCrc } from "node:zlib";
import { randomBytes } from "node:crypto";
import * as p from "../../shared/tools/qr/payload";
import * as z from "../../shared/tools/qr/zip";
import { encode, decode, rasterise, wifiText } from "../../shared/tools/qr/qr";

let n = 0;
const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };

// ---- contact cards ----
const full: p.Contact = { name: "张三; Jr, PhD", phone: "+86 138 0000 0000", email: "zs@example.com", org: "Acme, Inc.; R&D", title: "Engineer\\Lead", url: "https://example.com/a;b", address: "1 Main St.\nSuite 5, Springfield" };
const card = p.vcardText(full);
eq(card.split("\n")[0], "BEGIN:VCARD"); eq(card.split("\n")[1], "VERSION:3.0"); eq(card.split("\n").pop(), "END:VCARD");
assert.ok(card.includes(String.raw`N:张三\; Jr\, PhD;;;;`)); n++;
assert.ok(card.includes(String.raw`ORG:Acme\, Inc.\; R&D`)); n++;
assert.ok(card.includes("TITLE:Engineer\\\\Lead")); n++;
assert.ok(card.includes("ADR:;;1 Main St.\\nSuite 5\\, Springfield;;;;")); n++;
eq(card.split("\n").length, 11); // no raw line break leaked into a value
eq(p.parseContact(card), full);
eq(p.vcardText(p.emptyContact), ""); eq(p.vcardText({ ...p.emptyContact, org: "Acme" }), "");
eq(p.vcardText({ ...p.emptyContact, phone: "123" }), "BEGIN:VCARD\nVERSION:3.0\nN:;;;;\nFN:\nTEL;TYPE=CELL:123\nEND:VCARD");
eq(p.parseContact({ ...p.emptyContact, phone: "123" } && p.vcardText({ ...p.emptyContact, phone: "123" })), { ...p.emptyContact, phone: "123" });
// cards written by other software: CRLF, folded lines, groups, parameters, several numbers, N without FN
eq(p.parseContact("BEGIN:VCARD\r\nVERSION:2.1\r\nN:Doe;John;Q;Dr.;\r\nitem1.TEL;CELL;VOICE:+1 555 0100\r\nTEL;WORK:555-0101\r\nEMAIL;TYPE=INTERNET:john@exam\r\n ple.com\r\nORG:Acme;Sales\r\nADR;TYPE=WORK:;;1 Main St;Springfield;IL;62701;USA\r\nEND:VCARD\r\n"),
  { name: "Dr. John Q Doe", phone: "+1 555 0100, 555-0101", email: "john@example.com", org: "Acme Sales", title: "", url: "", address: "1 Main St, Springfield, IL, 62701, USA" });
eq(p.parseContact("BEGIN:VCARD\nVERSION:4.0\nFN:Jane\nTEL;VALUE=uri:tel:+15550100\nEND:VCARD")!.phone, "+15550100");
eq(p.parseContact("MECARD:N:Doe,John;TEL:13800000000;EMAIL:j@x.com;URL:https\\://x.com;ADR:,,1 Main St,City;;"), { name: "John Doe", phone: "13800000000", email: "j@x.com", org: "", title: "", url: "https://x.com", address: "1 Main St, City" });
eq(p.parseContact("hello"), null); eq(p.parseContact("BEGIN:VCARD\nVERSION:3.0\nEND:VCARD"), null);

// ---- email ----
eq(p.mailText({ to: "a@b.com", subject: "", body: "" }), "mailto:a@b.com");
eq(p.mailText({ to: " a@b.com ", subject: "Hi & bye?", body: "line 1\nline 2 你好" }), "mailto:a@b.com?subject=Hi%20%26%20bye%3F&body=line%201%0D%0Aline%202%20%E4%BD%A0%E5%A5%BD");
eq(p.mailText({ to: "", subject: "x", body: "y" }), "");
for (const m of [{ to: "a@b.com", subject: "Hi & bye? 100%", body: "line 1\nline 2 你好 = +" }, { to: "a+tag@b.com", subject: "", body: "x" }, { to: "a@b.com", subject: "只有主题", body: "" }]) eq(p.parseMail(p.mailText(m)), m);
eq(new URL(p.mailText({ to: "a@b.com", subject: "s", body: "b" })).protocol, "mailto:");
eq(p.parseMail(String.raw`MATMSG:TO:a@b.com;SUB:Hello\; there;BODY:Text;;`), { to: "a@b.com", subject: "Hello; there", body: "Text" });
eq(p.parseMail("MAILTO:a@b.com?Subject=%E4%BD%A0&cc=x@y.com"), { to: "a@b.com", subject: "你", body: "" });
eq(p.parseMail("mailto:a@b.com?subject=100%"), { to: "a@b.com", subject: "100%", body: "" }); // a stray % doesn't throw
eq(p.parseMail("a@b.com"), null);

// ---- SMS and phone ----
eq(p.smsText({ number: "+86 (138) 0000-0000", message: "Hi: there" }), "SMSTO:+8613800000000:Hi: there");
eq(p.smsText({ number: " ", message: "x" }), "");
eq(p.parseSms("SMSTO:+8613800000000:Hi: there\nline 2"), { number: "+8613800000000", message: "Hi: there\nline 2" });
eq(p.parseSms("sms:10086"), { number: "10086", message: "" }); eq(p.parseSms("sms:10086?body=hello%20you"), { number: "10086", message: "hello you" });
eq(p.parseSms("sms:"), null); eq(p.parseSms("smsfoo:1"), null);
eq(p.telText(" +1 (555) 010-0199 "), "tel:+15550100199"); eq(p.telText("*100#"), "tel:*100#"); eq(p.telText(""), "");
eq(p.parseTel("tel:+15550100199"), "+15550100199"); eq(p.parseTel("TEL:010-1234 5678"), "010-1234 5678"); eq(p.parseTel("tel:abc"), null); eq(p.parseTel("telephone"), null);

// ---- place ----
eq(p.readPlace("31.2304", "121.4737"), { lat: 31.2304, lng: 121.4737 }); eq(p.readPlace("-33.8688", "151.2093"), { lat: -33.8688, lng: 151.2093 });
eq(p.readPlace("90.1", "0"), null); eq(p.readPlace("0", "180.5"), null); eq(p.readPlace("", "1"), null); eq(p.readPlace("1e2", "1"), null); eq(p.readPlace("12abc", "1"), null);
eq(p.geoText({ lat: 31.2304, lng: 121.4737 }), "geo:31.2304,121.4737"); eq(p.geoText({ lat: -0.12345678, lng: 100 }), "geo:-0.123457,100");
eq(p.parseGeo("geo:31.2304,121.4737"), { lat: 31.2304, lng: 121.4737 }); eq(p.parseGeo("GEO:-33.86,151.2,50;u=30"), { lat: -33.86, lng: 151.2 }); eq(p.parseGeo("geo:37.78,-122.4?q=cafe"), { lat: 37.78, lng: -122.4 });
eq(p.parseGeo("geo:91,0"), null); eq(p.parseGeo("geo:abc"), null);
eq(p.splitPlace("31.2304, 121.4737"), ["31.2304", "121.4737"]); eq(p.splitPlace("(31.2304，121.4737)"), ["31.2304", "121.4737"]); eq(p.splitPlace("-33.8 151.2"), ["-33.8", "151.2"]); eq(p.splitPlace("31.2304"), null);

// ---- recognising ----
eq(p.classify(wifiText({ ssid: "Café; 5G", password: 'p:a"ss\\', security: "WPA", hidden: false })), { kind: "wifi", wifi: { ssid: "Café; 5G", password: 'p:a"ss\\', security: "WPA", hidden: false } });
eq(p.classify(card).kind, "contact"); eq(p.classify("mailto:a@b.com").kind, "mail"); eq(p.classify("SMSTO:1:x").kind, "sms"); eq(p.classify("tel:+1555").kind, "tel"); eq(p.classify("geo:1,2").kind, "geo");
eq(p.classify(" https://example.com/a?b=1 "), { kind: "link", url: "https://example.com/a?b=1", host: "example.com" });
eq(p.classify("https://例子.测试/x").kind, "link");
eq(p.classify("hello world").kind, "text"); eq(p.classify("https://a b").kind, "text"); eq(p.classify("javascript:alert(1)").kind, "text"); eq(p.classify("Telephone: 123").kind, "text");

// ---- every kind survives being made into a code and read back ----
for (const text of [card, p.mailText({ to: "a@b.com", subject: "你好", body: "x\ny" }), p.smsText({ number: "10086", message: "余额" }), p.telText("+8613800000000"), p.geoText({ lat: 31.2304, lng: 121.4737 })]) {
  const m = (await encode(text, "M"))!; const img = rasterise(m, 6);
  eq(await decode(img.data, img.width, img.width), text);
}

// ---- CRC-32 and ZIP ----
eq(z.crc32(new TextEncoder().encode("123456789")), 0xcbf43926); eq(z.crc32(new Uint8Array()), 0);
for (let k = 0; k < 50; k++) { const b = randomBytes(k * 37); assert.equal(z.crc32(b), nodeCrc(b)); } n++;
{
  const files = [
    { name: "01-example.com.png", data: new Uint8Array(randomBytes(5000)) },
    { name: "02-你好 世界.svg", data: new TextEncoder().encode("<svg>二维码</svg>") },
    { name: "03-empty.txt", data: new Uint8Array() },
    ...Array.from({ length: 200 }, (_, i) => ({ name: `many/${i}.bin`, data: new Uint8Array(randomBytes(i)) })),
  ];
  const bytes = z.zipStore(files, new Date(2026, 11, 3, 14, 30, 8));
  const dir = mkdtempSync(join(tmpdir(), "qrzip-"));
  try {
    const file = join(dir, "t.zip");
    writeFileSync(file, bytes);
    const tested = execFileSync("unzip", ["-t", file], { encoding: "utf8" });
    assert.ok(/No errors detected/.test(tested), tested.slice(-200)); n++;
    const listed = execFileSync("python3", ["-I", "-c", `
import zipfile, sys, json, hashlib
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
print(json.dumps([[i.filename, i.file_size, i.compress_type, hashlib.sha256(z.read(i)).hexdigest(), list(i.date_time)] for i in z.infolist()]))`, file], { encoding: "utf8" });
    const { createHash } = await import("node:crypto");
    const got = JSON.parse(listed) as [string, number, number, string, number[]][];
    eq(got.length, files.length);
    got.forEach(([name, size, method, hash, when], i) => {
      assert.equal(name, files[i].name); assert.equal(size, files[i].data.length); assert.equal(method, 0);
      assert.equal(hash, createHash("sha256").update(files[i].data).digest("hex")); assert.deepEqual(when, [2026, 12, 3, 14, 30, 8]);
    }); n++;
    execFileSync("unzip", ["-q", "-o", file, "-d", join(dir, "out")]);
    eq(readFileSync(join(dir, "out", "02-你好 世界.svg"), "utf8"), "<svg>二维码</svg>");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
eq(z.zipStore([]).length, 22);

// ---- file names and batch lines ----
eq(z.fileNames(["https://example.com/a?b=1", "https://www.例子.com/路径/", "hello world", "a/b\\c:d*e?f\"g<h>i|j", "...", "", "x".repeat(100), "https://example.com/a?b=1"], "png"),
  ["01-example.com-a-b-1.png", "02-例子.com-路径.png", "03-hello-world.png", "04-a-b-c-d-e-f-g-h-i-j.png", "05.png", "06.png", "07-" + "x".repeat(40) + ".png", "08-example.com-a-b-1.png"]);
eq(new Set(z.fileNames(Array(150).fill("same"), "svg")).size, 150); eq(z.fileNames(Array(150).fill("same"), "svg")[0], "001-same.svg");
for (const name of z.fileNames(["CON", "a\u0000b\tc", "😀 emoji", "tel:+1 555", "WIFI:T:WPA;S:x;P:y;;"], "png")) assert.ok(!/[\u0000-\u001f<>:"/\\|?*]/.test(name) && !/^\./.test(name), name); n++;
eq(z.batchLines(" a \r\n\r\nb\n   \nc", 10), { lines: ["a", "b", "c"], dropped: 0 }); eq(z.batchLines("a\nb\nc", 2), { lines: ["a", "b"], dropped: 1 }); eq(z.batchLines("", 5), { lines: [], dropped: 0 });

console.log(`${n} checks passed`);
