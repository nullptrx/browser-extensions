// Checks shared/tools/json/edit.ts: editing a parsed document by index path.
import assert from "node:assert/strict";
import { pathText } from "../../shared/tools/json/convert.ts";
import { duplicateAt, getAt, insertInto, moveAt, removeAt, renameAt, replaceAt, siblingsOf, stepsOf, valueFromText } from "../../shared/tools/json/edit.ts";
import { parse, write, type JsonNode } from "../../shared/tools/json/json.ts";

let n = 0;
const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const same = (a: unknown, b: unknown) => { assert.ok(a === b, "expected the same object"); n++; };
const doc = (s: string): JsonNode => { const r = parse(s); assert.ok(r.ok && r.fixes.length === 0, s); return r.node; };
const text = (node: JsonNode) => write(node, { indent: 0 });
const val = (s: string) => valueFromText(s, false)!;

const SRC = '{"id":12345678901234567890,"user":{"name":"Ann","tags":["a","b","c"],"name":"dup"},"list":[{"x":1},{"x":2}],"price":1.10}';
const root = doc(SRC);
const before = text(root);
const user = getAt(root, [1])!;
const list = getAt(root, [2])!;

// getAt
same(getAt(root, []), root);
eq(text(getAt(root, [1, 0])!), '"Ann"');
eq(text(getAt(root, [1, 2])!), '"dup"'); // the second "name": only an index path can reach it
eq(text(getAt(root, [1, 1, 2])!), '"c"');
eq(text(getAt(root, [2, 1, 0])!), "2");
for (const bad of [[9], [1, 9], [0, 0], [1, 0, 0], [-1], [1.5], [2, 1, 0, 0]]) eq(getAt(root, bad), null);

// stepsOf and siblingsOf
eq(stepsOf(root, []), []);
eq(stepsOf(root, [1, 1, 2]), ["user", "tags", 2]);
eq(stepsOf(root, [1, 2]), ["user", "name"]);
eq(pathText(stepsOf(root, [2, 1, 0])!), "$.list[1].x");
eq(stepsOf(root, [1, 9]), null);
eq(stepsOf(root, [0, 0]), null);
eq([siblingsOf(root, []), siblingsOf(root, [0]), siblingsOf(root, [1, 1, 0]), siblingsOf(root, [2, 0]), siblingsOf(root, [0, 0])], [0, 4, 3, 2, 0]);

// replaceAt: nested, the root, the duplicate key, an invalid path
{ const r = replaceAt(root, [1, 1, 1], val("42"));
  eq(text(r), SRC.replace('"b"', "42"));
  same(getAt(r, [2]), list); same(getAt(r, [0]), getAt(root, [0])); same(getAt(r, [1, 0]), getAt(root, [1, 0]));
  assert.ok(getAt(r, [1]) !== user && r !== root); n++; }
eq(text(replaceAt(root, [1, 2], val('{"deep":[null]}'))), SRC.replace('"dup"', '{"deep":[null]}'));
{ const whole = val("[1,2]"); same(replaceAt(root, [], whole), whole); }
same(replaceAt(root, [9], val("1")), root);
same(replaceAt(root, [0, 0], val("1")), root);
same(replaceAt(root, [1, 1, 3], val("1")), root);

// removeAt
eq(text(removeAt(root, [1, 0])), SRC.replace('"name":"Ann",', ""));
eq(text(removeAt(root, [1, 2])), SRC.replace(',"name":"dup"', ""));
eq(text(removeAt(root, [1, 1, 0])), SRC.replace('"a",', ""));
eq(text(removeAt(root, [3])), SRC.replace(',"price":1.10', ""));
{ const r = removeAt(root, [2, 0]); eq(text(getAt(r, [2])!), '[{"x":2}]'); same(getAt(r, [2, 0]), getAt(root, [2, 1])); same(getAt(r, [1]), user); }
same(removeAt(root, []), root);
same(removeAt(root, [7]), root);
same(removeAt(root, [1, 1, 5]), root);
eq(text(removeAt(doc("[1]"), [0])), "[]");
eq(text(removeAt(doc('{"a":1}'), [0])), "{}");

// renameAt
eq(text(renameAt(root, [1, 0], "first")), SRC.replace('"name":"Ann"', '"first":"Ann"'));
eq(text(renameAt(root, [1, 2], "name2")), SRC.replace('"name":"dup"', '"name2":"dup"'));
eq(text(renameAt(root, [0], "")), SRC.replace('"id"', '""'));
{ const r = renameAt(root, [2], "items"); same(getAt(r, [2]), list); eq(stepsOf(r, [2, 0]), ["items", 0]); }
same(renameAt(root, [1, 0], "name"), root); // already has that key
same(renameAt(root, [1, 1, 0], "x"), root); // an array item has no key
same(renameAt(root, [], "x"), root);
same(renameAt(root, [5], "x"), root);

// insertInto
eq(text(insertInto(root, [1], "age", val("30"))), SRC.replace('"name":"dup"}', '"name":"dup","age":30}'));
eq(text(insertInto(root, [1, 1], null, val('"d"'))), SRC.replace('"c"]', '"c","d"]'));
eq(text(insertInto(root, [1, 1], "ignored", val("null"), 0)), SRC.replace('["a"', '[null,"a"'));
eq(text(insertInto(root, [1], "k", val("[]"), 1)), SRC.replace('"tags"', '"k":[],"tags"'));
eq(text(insertInto(root, [], "last", val("true"))), SRC.slice(0, -1) + ',"last":true}');
eq(text(insertInto(root, [1], "name", val("3"))), SRC.replace('"name":"dup"}', '"name":"dup","name":3}')); // repeating a key is the caller's call
eq(text(insertInto(doc("[]"), [], null, val("1"))), "[1]");
eq(text(insertInto(doc("{}"), [], "a", val("{}"))), '{"a":{}}');
same(insertInto(root, [1], null, val("1")), root); // an object needs a key
same(insertInto(root, [0], "k", val("1")), root); // a number can't hold anything
same(insertInto(root, [1, 1], null, val("1"), 4), root);
same(insertInto(root, [1, 1], null, val("1"), -1), root);
same(insertInto(root, [8], "k", val("1")), root);
{ const r = insertInto(root, [2, 0], "y", val("0")); same(getAt(r, [2, 1]), getAt(root, [2, 1])); same(getAt(r, [1]), user); }

// duplicateAt
eq(text(duplicateAt(root, [1, 1, 0])), SRC.replace('["a",', '["a","a",'));
eq(text(duplicateAt(root, [3])), SRC.slice(0, -1) + ',"price_copy":1.10}');
eq(text(duplicateAt(root, [0])), SRC.replace('"user"', '"id_copy":12345678901234567890,"user"'));
{ const r = duplicateAt(root, [2, 0]); eq(text(getAt(r, [2])!), '[{"x":1},{"x":1},{"x":2}]'); same(getAt(r, [2, 1]), getAt(root, [2, 0])); }
{ const twice = duplicateAt(duplicateAt(doc('{"a":1,"b":2}'), [0]), [0]); eq(text(twice), '{"a":1,"a_copy2":1,"a_copy":1,"b":2}');
  eq(text(duplicateAt(twice, [0])), '{"a":1,"a_copy3":1,"a_copy2":1,"a_copy":1,"b":2}'); }
same(duplicateAt(root, []), root);
same(duplicateAt(root, [4]), root);

// moveAt
eq(text(moveAt(root, [1, 1, 0], 1)), SRC.replace('"a","b"', '"b","a"'));
eq(text(moveAt(root, [1, 1, 2], -1)), SRC.replace('"b","c"', '"c","b"'));
eq(text(moveAt(root, [3], -1)), SRC.replace('"list":[{"x":1},{"x":2}],"price":1.10', '"price":1.10,"list":[{"x":1},{"x":2}]'));
eq(text(moveAt(root, [1, 0], 1)), SRC.replace('"name":"Ann","tags":["a","b","c"]', '"tags":["a","b","c"],"name":"Ann"'));
{ const r = moveAt(root, [2, 0], 1); same(getAt(r, [2, 1]), getAt(root, [2, 0])); same(getAt(r, [2, 0]), getAt(root, [2, 1])); eq(text(moveAt(r, [2, 1], -1)), before); }
same(moveAt(root, [0], -1), root);
same(moveAt(root, [3], 1), root);
same(moveAt(root, [1, 1, 2], 1), root);
same(moveAt(root, [], 1), root);
same(moveAt(root, [9], 1), root);

// valueFromText
eq(valueFromText("hello", true), { t: "string", v: "hello" });
eq(valueFromText("", true), { t: "string", v: "" });
eq(valueFromText("12", true), { t: "string", v: "12" });
eq(valueFromText("12", false), { t: "number", raw: "12" });
eq(valueFromText(" 12345678901234567890 ", false), { t: "number", raw: "12345678901234567890" });
eq(valueFromText("1.10", false), { t: "number", raw: "1.10" });
eq(valueFromText("-0.5e3", false), { t: "number", raw: "-0.5e3" });
eq(valueFromText("true", false), { t: "literal", v: "true" });
eq(valueFromText("null", false), { t: "literal", v: "null" });
eq(valueFromText('"a\\nb"', false), { t: "string", v: "a\nb" });
eq(text(valueFromText('{ "a": [1, 2] }', false)!), '{"a":[1,2]}');
// Near-JSON that the main parser would repair is refused here.
for (const bad of ["", "  ", "hello", "{a:1}", "[1,]", "'x'", "True", "01", "NaN", "1 2", '{"a":1} // note', "undefined"]) eq(valueFromText(bad, false), null);

// Big numbers survive an edit elsewhere, and nothing above changed the original document.
eq(text(replaceAt(root, [1, 0], val('"Bob"'))).startsWith('{"id":12345678901234567890,'), true);
eq(text(replaceAt(root, [3], val("98765432109876543210.5"))).endsWith('"price":98765432109876543210.5}'), true);
eq(text(root), before);
same(getAt(root, [1]), user);

console.log(`${n} checks passed`);
