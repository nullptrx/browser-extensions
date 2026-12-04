import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { parse, type JsonNode } from "../../shared/tools/json/json.ts";
import * as c from "../../shared/tools/json/convert.ts";
let n = 0;
const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const node = (s: string): JsonNode => { const r = parse(s); assert.ok(r.ok); return r.node; };
const tmp = process.env.CHECK_TMP;

// ---- paths ----
eq(c.pathText([]), "$"); eq(c.pathText(["a", 0, "b c", "x-y", "$ok", "1a"]), '$.a[0]["b c"]["x-y"].$ok["1a"]');

// ---- search ----
{ const d = node('{"name":"Ada","tags":["Admin","x"],"n":{"Name2":12,"ok":true}}');
  eq(c.find(d, "name").hits.map((h) => [c.pathText(h.steps), h.where]), [["$.name", "key"], ["$.n.Name2", "key"]]);
  eq(c.find(d, "ad").hits.map((h) => c.pathText(h.steps)), ["$.name", "$.tags[0]"]);
  eq(c.find(d, "12").hits.map((h) => c.pathText(h.steps)), ["$.n.Name2"]); eq(c.find(d, "TRUE").hits.length, 1); eq(c.find(d, "").hits, []);
  const big = node(JSON.stringify(Array.from({ length: 50 }, () => "hit"))); const f = c.find(big, "hit", 10); eq(f.hits.length, 10); eq(f.more, true); }

// ---- comparison ----
const d = (a: string, b: string) => c.diff(node(a), node(b)).changes;
eq(d('{"a":1,"b":[1,2]}', '{"b":[1,2],"a":1.0}'), []);
eq(d('{"a":1,"b":2}', '{"a":2,"c":3}'), [{ path: "$.a", kind: "changed", before: "1", after: "2" }, { path: "$.b", kind: "removed", before: "2" }, { path: "$.c", kind: "added", after: "3" }]);
eq(d("[1,2,3]", "[1,5]"), [{ path: "$[1]", kind: "changed", before: "2", after: "5" }, { path: "$[2]", kind: "removed", before: "3" }]);
eq(d('{"a":{"b":[{"c":null}]}}', '{"a":{"b":[{"c":"x"},{"d":1}]}}'), [{ path: "$.a.b[0].c", kind: "changed", before: "null", after: '"x"' }, { path: "$.a.b[1]", kind: "added", after: '{"d":1}' }]);
eq(d('{"a":[1]}', '{"a":{"0":1}}'), [{ path: "$.a", kind: "changed", before: "[1]", after: '{"0":1}' }]);
eq(d("12345678901234567890", "12345678901234567891").length, 1); eq(d("1e2", "100"), []); eq(d('"1"', "1").length, 1); eq(d("true", "false").length, 1);
{ const r = c.diff(node(JSON.stringify(Array.from({ length: 30 }, (_, i) => i))), node("[]"), 10); eq(r.changes.length, 10); eq(r.more, true); }

// ---- YAML: PyYAML must read back the same data ----
const docs = [
  '{"name":"Ada Lovelace","age":36,"tags":["a","b c"],"empty":{},"none":[],"nested":{"k":[{"x":1,"y":[1,[2,3]]},{"x":null}],"t":true}}',
  '{"yes":"no","n":"null","num":"12","date":"2020-01-01","colon":"a: b","hash":"a #b","lead":" x","trail":"x ","multi":"l1\\nl2","quote":"say \\"hi\\"","dash":"- x","empty":"","中文":"你好，世界","emoji":"😀","key with space":1,"-k":2,"~":"~","tab":"a\\tb","ver":"1.0","path":"a/b.c-d","at":"@x","star":"*x","pct":"%x","q":"?x"}',
  '[[1,2],[],[[3]],{"a":[]}]', '"just a string"', "42", "null", "[]", "{}", '[{"a":1,"b":{"c":[{"d":1},{"e":[true,false,null]}]}}]', '{"big":12345678901234567890,"neg":-1.5,"zero":0}',
];
const py = "import sys,json,yaml\nprint(json.dumps(yaml.safe_load(sys.stdin.read()),ensure_ascii=False,sort_keys=True))";
for (const s of docs) {
  const y = c.toYaml(node(s));
  const back = JSON.parse(execFileSync("python3", ["-c", py], { input: y, encoding: "utf8" }));
  eq(back, JSON.parse(s));
}
eq(c.toYaml(node('{"a":{"b":[1,{"c":"x"}]},"d":"e"}')), "a:\n  b:\n    - 1\n    - c: x\nd: e\n");

// ---- CSV: Python's csv module must read back the same cells ----
{ const r = c.toCsv(node('[{"id":1,"name":"Ada, \\"A\\"","addr":{"city":"上海","zip":null},"tags":["a","b"]},{"id":2,"extra":"line1\\nline2","addr":{"city":" x "}}]'))!;
  eq([r.rows, r.columns], [2, 6]);
  const back = JSON.parse(execFileSync("python3", ["-c", "import sys,json,csv,io\nprint(json.dumps(list(csv.reader(io.StringIO(sys.stdin.read(),newline='')))))"], { input: r.text, encoding: "utf8" }));
  eq(back, [["id", "name", "addr.city", "addr.zip", "tags", "extra"], ["1", 'Ada, "A"', "上海", "", '["a","b"]', ""], ["2", "", " x ", "", "", "line1\nline2"]]);
  eq(c.toCsv(node("[1,\"a\",null]"))!.text, "value\r\n1\r\na\r\n\r\n"); eq(c.toCsv(node('{"a":1,"b":{"c":2}}'))!.text, "a,b.c\r\n1,2\r\n");
  eq(c.toCsv(node("[]")), null); eq(c.toCsv(node('"x"')), null); }

// ---- TypeScript and Go ----
const sample = '{"id":1,"user_name":"a","score":1.5,"ok":true,"none":null,"mixed":[1,"a"],"tags":["x"],"items":[{"sku":"a","qty":1},{"sku":"b","note":null,"qty":2.5}],"address":{"city":"x","geo":{"lat":1.1,"lng":2}},"weird key":1,"matrix":[[1,2],[3]],"empty":[],"categories":[{"id":1}],"api_url":"u"}';
const ts = c.toTypeScript(node(sample));
eq(ts.includes("export interface Root {"), true); eq(ts.includes("  items: Item[];"), true); eq(ts.includes("  note?: null;"), true); eq(ts.includes('  "weird key": number;'), true);
eq(ts.includes("  mixed: (string | number)[];"), true); eq(ts.includes("  matrix: number[][];"), true); eq(ts.includes("  empty: unknown[];"), true); eq(ts.includes("  categories: Category[];"), true); eq(ts.includes("  none: null;"), true);
eq(c.toTypeScript(node('[{"a":1},{"a":"x","b":2}]')), "export type Root = RootItem[];\n\nexport interface RootItem {\n  a: string | number;\n  b?: number;\n}\n");
eq(c.toTypeScript(node("[1,2]")), "export type Root = number[];\n"); eq(c.toTypeScript(node('"x"')), "export type Root = string;\n"); eq(c.toTypeScript(node("{}")), "export interface Root {\n}\n");
eq(c.toTypeScript(node('{"item":{"item":{"a":1}},"items":[{"b":1}]}')).match(/interface (\w+)/g), ["interface Root", "interface Item", "interface Item2", "interface Item3"]);
const go = c.toGo(node(sample));
eq(go.includes("type Root struct {"), true); eq(/\tID\s+int64\s+`json:"id"`/.test(go), true); eq(/\tUserName\s+string\s+`json:"user_name"`/.test(go), true); eq(/\tScore\s+float64/.test(go), true);
eq(/\tNone\s+any/.test(go), true); eq(/\tMixed\s+\[\]any/.test(go), true); eq(/\tItems\s+\[\]Item/.test(go), true); eq(/\tNote\s+any\s+`json:"note,omitempty"`/.test(go), true); eq(/\tQty\s+float64/.test(go), true);
eq(/\tAPIURL\s+string\s+`json:"api_url"`/.test(go), true); eq(/\tMatrix\s+\[\]\[\]int64/.test(go), true); eq(/\tWeirdKey\s+int64\s+`json:"weird key"`/.test(go), true);
eq(c.toGo(node('[{"a":null},{"a":"x"}]')), 'type Root []RootItem\n\ntype RootItem struct {\n\tA *string `json:"a"`\n}\n');
if (tmp) {
  // The generated types must accept the document they came from, under the strict compiler.
  mkdirSync(tmp, { recursive: true });
  const cases = [sample, '[{"a":1},{"a":"x","b":2}]', docs[0], docs[8], '{"class":1,"a-b":{"default":[{"x":1},{"x":null,"y":[]}]}}'];
  cases.forEach((s, i) => writeFileSync(`${tmp}/t${i}.ts`, c.toTypeScript(node(s)) + `\nexport const value: Root = ${s};\n`));
  execFileSync("npx", ["tsc", "--noEmit", "--strict", "--target", "es2020", "--skipLibCheck", "--typeRoots", `${tmp}/none`, ...cases.map((_, i) => `${tmp}/t${i}.ts`)], { stdio: "inherit" }); n++;
  // And the Go structs must decode it with unknown fields refused (skipped when Go isn't installed).
  let hasGo = true;
  try { execFileSync("go", ["version"]); } catch { hasGo = false; }
  if (hasGo) cases.forEach((s, i) => {
    const src = "package main\n\nimport (\n\t\"bytes\"\n\t\"encoding/json\"\n)\n\n" + c.toGo(node(s)) + "\nfunc main() {\n\tvar v Root\n\td := json.NewDecoder(bytes.NewReader([]byte(" + JSON.stringify(s) + ")))\n\td.DisallowUnknownFields()\n\tif err := d.Decode(&v); err != nil {\n\t\tpanic(err)\n\t}\n}\n";
    writeFileSync(`${tmp}/g${i}.go`, src);
    eq(execFileSync("gofmt", ["-l", `${tmp}/g${i}.go`], { encoding: "utf8" }), "");
    execFileSync("go", ["run", `${tmp}/g${i}.go`], { stdio: "inherit" }); n++;
  });
}
eq(c.toGo(node('{"a":9223372036854775807,"b":9223372036854775808,"c":-9223372036854775808,"d":-9223372036854775809}')), 'type Root struct {\n\tA int64       `json:"a"`\n\tB json.Number `json:"b"`\n\tC int64       `json:"c"`\n\tD json.Number `json:"d"`\n}\n');
eq(c.toStringLiteral(node('{"a": "b\\n", "c": [1]}')), '"{\\"a\\":\\"b\\\\n\\",\\"c\\":[1]}"');
console.log(`${n} checks passed`);
