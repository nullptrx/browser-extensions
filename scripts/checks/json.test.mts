import { parse, write, stats, unwrap, excerpt } from "../../shared/tools/json/json.ts";
import assert from "node:assert/strict";
let n = 0;
const ok = (name: string, f: () => void) => { f(); n++; };
const fmt = (s: string, indent: number | "\t" = 0, o = {}) => { const r = parse(s); assert.ok(r.ok, s + " -> " + JSON.stringify((r as any).error)); return write((r as any).node, { indent, ...o }); };

// strict JSON round-trips identically to JSON.parse/stringify
const samples = ['{"a":1,"b":[true,false,null],"c":{"d":"x\\ny","e":-1.5e+10}}', '[]', '{}', '"s"', '0', '-0', '[1,[2,[3,[]]],{}]', '{"\\u4e2d":"\\ud83d\\ude00 \\/ \\b\\f"}', ' \n[ 1 , 2 ]\t'];
for (const s of samples) ok(s, () => { const r = parse(s); assert.ok(r.ok && r.fixes.length === 0 && !r.error); assert.deepEqual(JSON.parse(fmt(s)), JSON.parse(s)); assert.deepEqual(JSON.parse(fmt(s, 2)), JSON.parse(s)); });
ok("pretty equals JSON.stringify", () => { const s = '{"a":1,"b":[true,{"c":null}],"d":{},"e":[]}'; assert.equal(fmt(s, 2), JSON.stringify(JSON.parse(s), null, 2)); assert.equal(fmt(s, "\t"), JSON.stringify(JSON.parse(s), null, "\t")); assert.equal(fmt(s, 0), JSON.stringify(JSON.parse(s))); });
ok("big numbers kept", () => { assert.equal(fmt('{"id":12345678901234567890,"p":1.10,"e":1E5}'), '{"id":12345678901234567890,"p":1.10,"e":1E5}'); const r: any = parse('[12345678901234567890, 9007199254740991, 9007199254740993]'); const st = stats(r.node); assert.equal(st.bigNumbers, 2); assert.equal(st.bigExample, "9007199254740993"); });
ok("duplicate keys kept and reported", () => { const r: any = parse('{"a":1,"a":2,"b":{"c":1,"c":2}}'); assert.equal(write(r.node, { indent: 0 }), '{"a":1,"a":2,"b":{"c":1,"c":2}}'); assert.deepEqual(stats(r.node).duplicates.sort(), ["a", "c"]); });
ok("sort keys", () => assert.equal(fmt('{"b":1,"a":{"z":1,"y":2},"A":0}', 0, { sortKeys: true }), '{"A":0,"a":{"y":2,"z":1},"b":1}'));
ok("ascii", () => assert.equal(fmt('{"中":"é😀"}', 0, { ascii: true }), '{"\\u4e2d":"\\u00e9\\ud83d\\ude00"}'));
ok("stats", () => { const r: any = parse('{"a":[1,2,{"b":null}],"c":"x"}'); const st = stats(r.node); assert.equal(st.depth, 3); assert.equal(st.keys, 3); assert.equal(st.values, 7); });

// repairs
const fix = (s: string, want: string, fixes: string[]) => ok("fix " + s, () => { const r: any = parse(s); assert.ok(r.ok, JSON.stringify(r.error)); assert.equal(write(r.node, { indent: 0 }), want); assert.deepEqual(r.fixes.slice().sort(), fixes.slice().sort()); assert.ok(r.error); JSON.parse(want); assert.throws(() => JSON.parse(s)); });
fix('{"a":1,}', '{"a":1}', ["trailingComma"]);
fix('[1,2,]', '[1,2]', ["trailingComma"]);
fix("{'a':'it\\'s'}", '{"a":"it\'s"}', ["singleQuote", "escape"]);
fix('{a:1,$b_2:2}', '{"a":1,"$b_2":2}', ["unquotedKey"]);
fix('// c\n{"a":1 /* x */}', '{"a":1}', ["comment"]);
fix('{"a":True,"b":None,"c":False,"d":undefined,"e":NaN,"f":-Infinity}', '{"a":true,"b":null,"c":false,"d":null,"e":null,"f":null}', ["literal"]);
fix('[+1,.5,5.,0x1F,-0xff,007,1.50]', '[1,0.5,5,31,-255,7,1.50]', ["number"]);
fix('{"a":"line1\nline2\t"}', '{"a":"line1\\nline2\\t"}', ["control"]);
fix('{“a”：1，“b”：‘x’}', '{"a":1,"b":"x"}', ["smartQuote", "fullwidth"]);
fix('{"a":1 "b":2}', '{"a":1,"b":2}', ["missingComma"]);
fix('[1 2\n"x" {"a":1}]', '[1,2,"x",{"a":1}]', ["missingComma"]);
fix('{"a": 1}', '{"a":1}', ["space"]);
fix('{"a":"\\x41\\q"}', '{"a":"Aq"}', ["escape"]);
ok("bom is fine", () => { const r: any = parse('﻿{"a":1}'); assert.ok(r.ok && !r.fixes.length); });

// fatal
const bad = (s: string, code: string, line: number, col: number) => ok("bad " + s, () => { const r: any = parse(s); assert.equal(r.ok, false, s); assert.deepEqual([r.error.code, r.error.line, r.error.col], [code, line, col]); if (code !== 'deep') assert.throws(() => JSON.parse(s)); });
bad('', "empty", 1, 1);
bad('   ', "empty", 1, 1);
bad('{"a":1', "end", 1, 7);
bad('{"a"}', "colon", 1, 5);
bad('{"a":1}x', "extra", 1, 8);
bad('{"a":1}\n{"b":2}', "extra", 2, 1);
bad('["abc', "unterminated", 1, 2);
bad('["\\u12g4"]', "unicode", 1, 3);
bad('[1,,2]', "char", 1, 4);
bad('{"a":@}', "char", 1, 6);
bad('[-]', "char", 1, 2);
bad('{\n  "a": 1,\n  "b": hello\n}', "char", 3, 8);
bad('[1,]x', "trailingComma", 1, 3); // first deviation is reported, not the later fatal one
bad('[' .repeat(1001) + ']'.repeat(1001), "deep", 1, 1001);
ok("deep ok at limit", () => { const r: any = parse('['.repeat(1000) + ']'.repeat(1000)); assert.ok(r.ok); assert.equal(stats(r.node).depth, 1000); write(r.node, { indent: 2 }); });
ok("error for repairable", () => { const r: any = parse('{\n  "a": 1,\n}'); assert.deepEqual([r.error.code, r.error.line, r.error.col], ["trailingComma", 2, 9]); });
ok("unwrap", () => { const r: any = parse(JSON.stringify(JSON.stringify({ a: [1, 2] }))); const u = unwrap(r.node)!; assert.equal(write(u, { indent: 0 }), '{"a":[1,2]}'); assert.equal(unwrap((parse('"hello"') as any).node), null); assert.equal(unwrap((parse('"{oops"') as any).node), null); });
ok("excerpt", () => { const s = '{\n  "b": hello\n}'; const r: any = parse(s); const e = excerpt(s, r.error); assert.equal(e.text, '  "b": hello'); assert.equal(e.caret, 7); const long = '[' + '1,'.repeat(100) + '@]'; const r2: any = parse(long); const e2 = excerpt(long, r2.error, 20); assert.equal(e2.text[e2.caret], "@"); });
ok("large", () => { const big = JSON.stringify(Array.from({ length: 200000 }, (_, k) => ({ id: k, name: "item " + k, tags: ["a", "b"], ok: k % 2 === 0 }))); const t0 = performance.now(); const r: any = parse(big); const out = write(r.node, { indent: 2 }); const ms = performance.now() - t0; assert.equal(out, JSON.stringify(JSON.parse(big), null, 2)); console.log("large", (big.length / 1e6).toFixed(1) + " MB parse+write", ms.toFixed(0) + " ms"); });
console.log(n, "checks passed");
