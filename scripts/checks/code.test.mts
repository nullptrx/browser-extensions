// Checks toolbelt/src/tools/code: language detection, file names, and that each action gives code that
// still runs (JavaScript results are executed and compared with the original's result).
import assert from "node:assert/strict";
import vm from "node:vm";
import { DEFAULTS, actionsFor, byteLength, detect, outputName, type Options } from "../../toolbelt/src/tools/code/code.ts";
import { transform } from "../../toolbelt/src/tools/code/process.ts";

let n = 0;
const eq = (a: unknown, b: unknown, why?: string) => { if (why === undefined) assert.deepEqual(a, b); else assert.deepEqual(a, b, why); n++; };
const ok = (v: unknown, why: string) => { assert.ok(v, why); n++; };
const opts = (o: Partial<Options> = {}): Options => ({ ...DEFAULTS, ...o });

// ---- detect ----
for (const [text, lang] of [
  ["<!doctype html><html></html>", "html"], ["  <div class=\"a\">x</div>", "html"], ["<!-- c --><p>x</p>", "html"], ["<svg viewBox='0 0 1 1'/>", "html"],
  ["body { margin: 0 }", "css"], [".a,.b{color:red;background:#fff}", "css"], ["@media (min-width: 600px) { .a { color: red } }", "css"], [":root{--x:1px}", "css"], ["/* c */\n#id > a:hover{ text-decoration: none; }", "css"],
  ["const a = 1;", "js"], ["function f(){return {a:1}}", "js"], ["if (a < b) { x = { y: 1 } }", "js"], ["export default { name: 'x' }", "js"], ["a => ({ b: a })", "js"], ["", "js"], ["var o = { color: 'red' };", "js"], ["x = a<b>c", "js"],
] as const) eq(detect(text), lang, text);
eq([actionsFor("js"), actionsFor("css"), actionsFor("html")], [["beautify", "minify", "obfuscate"], ["beautify", "minify"], ["beautify", "minify"]]);
eq([outputName(undefined, "js", "minify"), outputName("app.js", "js", "minify"), outputName("app.min.js", "js", "beautify"), outputName("a.b.css", "css", "minify"), outputName("page.htm", "html", "beautify"), outputName("lib.mjs", "js", "obfuscate"), outputName(".js", "js", "minify")],
  ["code.min.js", "app.min.js", "app.js", "a.b.min.css", "page.html", "lib.obf.js", "code.min.js"]);
eq([byteLength("abc"), byteLength("中文"), byteLength("")], [3, 6, 0]);

// ---- JavaScript: every action keeps the behaviour ----
const SRC = `
/*! keep me */
// a comment
function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
const greet = (name) => { console.log("hi"); return "Hello, " + name + "! " + [1, 2, 3].map((x) => x * 2).join("-"); };
var result = { fib: fib(15), text: greet("世界"), re: /a+b/.test("aaab"), tpl: \`\${1 + 1} items\` };
`;
const runJs = (code: string) => { const ctx = { console: { log() {} }, result: undefined as unknown }; vm.runInNewContext(code + "\n;globalThis.__r = result;", ctx); return JSON.stringify((ctx as Record<string, unknown>).__r); };
const want = runJs(SRC);
eq(want, JSON.stringify({ fib: 610, text: "Hello, 世界! 2-4-6", re: true, tpl: "2 items" }));
const get = async (...a: Parameters<typeof transform>) => { const r = await transform(...a); assert(r.ok, JSON.stringify(r)); return r.text; };

{ const out = await get(SRC, "js", "beautify", opts());
  eq(runJs(out), want); ok(out.includes("\n  return n < 2") || out.includes("\n    return n < 2"), "indented"); ok(out.includes("// a comment"), "comments stay");
  ok((await get(SRC, "js", "beautify", opts({ indent: "tab" }))).includes("\n\treturn"), "tabs");
  ok((await get(SRC, "js", "beautify", opts({ indent: "4" }))).includes("\n    return n < 2"), "4 spaces");
  eq(await get(out, "js", "beautify", opts()), out, "beautifying twice changes nothing"); }
{ const out = await get(SRC, "js", "minify", opts());
  eq(runJs(out), want); ok(out.length < SRC.length * 0.75, "smaller"); ok(out.includes("keep me"), "licence comment kept"); ok(!out.includes("a comment"), "other comments gone"); ok(out.includes("console.log"), "console kept by default");
  const bare = await get(SRC, "js", "minify", opts({ keepLicense: false, dropConsole: true }));
  eq(runJs(bare), want); ok(!bare.includes("keep me") && !bare.includes("console.log"), "licence and console removed");
  // Top-level names are never renamed by minify, with or without mangling.
  ok(out.includes("fib") && out.includes("greet"), "top-level names stay");
  const local = "function outer(longLocalName){return [longLocalName,longLocalName.length,longLocalName+longLocalName]}var result=outer(String(Date.now()));";
  ok(!(await get(local, "js", "minify", opts())).includes("longLocalName"), "locals renamed"); ok((await get(local, "js", "minify", opts({ mangle: false }))).includes("longLocalName"), "locals kept without mangle"); }
for (const strength of ["low", "medium", "high"] as const) {
  const out = await get(SRC, "js", "obfuscate", opts({ strength }));
  eq(runJs(out), want, strength); ok(!out.includes("Hello, ") || strength === "low", `${strength}: strings hidden`); ok(out.includes("result"), "the global the page reads stays");
}
{ const out = await get(SRC, "js", "obfuscate", opts({ strength: "low", unicode: true })); eq(runJs(out), want); ok(/\\x[0-9a-f]{2}|\\u[0-9a-f]{4}/i.test(out), "escapes"); }
{ const out = await get(SRC, "js", "obfuscate", opts({ strength: "low", renameGlobals: true })); ok(!/\bgreet\b/.test(out), "globals renamed when asked"); }
{ const out = await get(SRC, "js", "obfuscate", opts({ strength: "low", selfDefending: true })); eq(runJs(out), want, "self-defending code runs untouched"); }
// Modules.
{ const mod = "import { a } from './a.js';\nexport const b = () => a + 1;\nexport default class Thing { run() { return b(); } }\n";
  for (const action of ["beautify", "minify", "obfuscate"] as const) { const out = await get(mod, "js", action, opts({ strength: "low" })); ok(/import\s*\{?\s*a\b|from\s*['"]\.\/a\.js['"]/.test(out) && out.includes("export"), `module ${action}`); } }
// Syntax errors come back with a position instead of throwing.
for (const action of ["minify", "obfuscate"] as const) { const r = await transform("function (", "js", action, opts()); eq([r.ok, !r.ok && typeof r.line === "number" && r.message.length > 0], [false, true], action); }
eq(await transform("   \n", "js", "minify", opts()), { ok: true, text: "" });
{ const r = await transform("a{}", "css", "obfuscate", opts()); eq(r.ok, false); }

// ---- CSS ----
const CSS = "/*! lic */\n/* note */\n.a , .b {\n  color : #ff0000 ;\n  margin: 0px 0px 0px 0px;\n}\n@media (min-width:600px){ .a{ display:none } }\n";
{ const out = await get(CSS, "css", "minify", opts()); ok(out.includes(".a,.b{color:red;margin:0}"), out); ok(out.includes("lic") && !out.includes("note"), "comments"); ok(!(await get(CSS, "css", "minify", opts({ keepLicense: false }))).includes("lic"), "no licence");
  const pretty = await get(out, "css", "beautify", opts()); ok(pretty.includes(".a,\n.b {\n  color: red;") , pretty); eq(await get(pretty, "css", "minify", opts()), out, "round trip"); }

// ---- HTML ----
// The HTML minifier's browser bundle probes XMLHttpRequest and reads `location` when it loads. Node has neither, so give it an XMLHttpRequest that
// counts requests: the check below confirms that minifying never sends any, even with a remote @import.
let sent = 0;
(globalThis as Record<string, unknown>).XMLHttpRequest = class { responseType = ""; open() {} setRequestHeader() {} send() { sent++; } abort() {} };
(globalThis as Record<string, unknown>).location ??= new URL("http://localhost/");
const HTML = "<!DOCTYPE html>\n<html>\n  <head>\n    <!-- gone -->\n    <style>  body { margin : 0 }  </style>\n    <script type=\"text/javascript\">  var longName = 1 ;  console.log( longName ) ;  </script>\n  </head>\n  <body>\n    <p>Hello   <b>there</b>  world</p>\n    <pre>  keep\n   this  </pre>\n  </body>\n</html>\n";
{ const out = await get(HTML, "html", "minify", opts()); ok(out.length < HTML.length * 0.7, "smaller"); ok(!out.includes("gone"), "comment"); ok(out.includes("<pre>  keep\n   this  </pre>"), "pre untouched"); ok(out.includes("body{margin:0}"), "inline css"); ok(out.includes("Hello <b>there</b> world"), "word spaces kept"); ok(!out.includes("text/javascript"), "default type removed");
  const pretty = await get(out, "html", "beautify", opts()); ok(pretty.includes("\n  <p>") || pretty.includes("\n<p>") || pretty.includes("<p>Hello"), "beautified"); ok(pretty.split("\n").length > 8, "several lines"); ok(pretty.includes("<pre>  keep\n   this  </pre>"), "pre untouched by beautify"); }

{ const out = await get('<style>@import url("https://example.com/remote.css"); .a { color: #ff0000 }</style><p style="color: #ff0000 ;">x</p>', "html", "minify", opts());
  ok(out.includes("@import") && out.includes("example.com/remote.css"), "the @import is left as written"); ok(out.includes(".a{color:red}"), out); ok(out.includes('style="color:red"'), out); eq(sent, 0, "no network request"); }

console.log(`${n} checks passed`);
