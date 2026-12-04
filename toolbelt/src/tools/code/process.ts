/**
 * Beautify, minify and obfuscate. No DOM, so it runs in a worker (and in Node for the checks).
 * Each library is imported only when its action is first used: together they are several megabytes.
 */
import type { Action, Lang, Options, Outcome } from "./code";

const indentOf = (o: Options) => (o.indent === "tab" ? { indent_with_tabs: true, indent_size: 4 } : { indent_with_tabs: false, indent_size: Number(o.indent) });

/** An import or export statement at the start of a line means the file is a module. */
const isModule = (text: string) => /^\s*(import\s*[\w{*'"]|export\s+(default|const|let|var|function|class|async|\{|\*))/m.test(text);

const LICENSE = /^!|@license|@preserve|@cc_on/i;

/** CommonJS packages arrive as `{ default }` in Node and as named exports from the bundler. */
const interop = <T extends object>(m: T): T => ((m as { default?: T }).default && !("minify" in m) && !("js" in m) ? (m as { default: T }).default : m);

type Positioned = { message?: string; line?: number; col?: number; column?: number };
function failure(e: unknown): Outcome {
  const p = (e ?? {}) as Positioned;
  const col = p.col ?? p.column;
  return { ok: false, message: String(p.message ?? e).split("\n")[0], line: p.line, col: typeof col === "number" ? col + 1 : undefined };
}

async function beautify(text: string, lang: Lang, o: Options): Promise<string> {
  const lib = interop(await import("js-beautify"));
  const base = { ...indentOf(o), end_with_newline: true, preserve_newlines: true, max_preserve_newlines: 2 };
  if (lang === "css") return lib.css(text, base);
  if (lang === "html") return lib.html(text, { ...base, indent_inner_html: false, wrap_line_length: 0, extra_liners: [], js: base, css: base } as Parameters<typeof lib.html>[1]);
  // (js-beautify reads the nested `js` and `css` settings for inline scripts and styles; its types leave them out.)
  return lib.js(text, { ...base, space_in_empty_paren: false, brace_style: "collapse" });
}

async function minify(text: string, lang: Lang, o: Options): Promise<Outcome> {
  if (lang === "css") {
    const { minify: css } = interop(await import("csso"));
    return { ok: true, text: css(text, { comments: o.keepLicense ? "exclamation" : false }).css };
  }
  if (lang === "html") {
    const { minify: html } = await import("html-minifier-terser/dist/htmlminifier.esm.bundle");
    const csso = interop(await import("csso"));
    // The bundle's own CSS minifier fetches remote @import rules to inline them. This one never touches the network.
    const minifyCss = (css: string, type?: string) => {
      try {
        return type === "inline" ? csso.minifyBlock(css).css : csso.minify(css).css;
      } catch {
        return css;
      }
    };
    const out = await html(text, {
      collapseWhitespace: true,
      conservativeCollapse: false,
      removeComments: true,
      removeRedundantAttributes: true,
      removeScriptTypeAttributes: true,
      removeStyleLinkTypeAttributes: true,
      useShortDoctype: true,
      minifyCSS: minifyCss as unknown as boolean,
      minifyJS: { mangle: o.mangle, compress: { drop_console: o.dropConsole } },
      ignoreCustomComments: o.keepLicense ? [/^!/, /@license/i] : [],
    });
    return { ok: true, text: out };
  }
  const { minify: js } = await import("terser");
  const out = await js(text, {
    module: isModule(text),
    compress: { drop_console: o.dropConsole, passes: 2 },
    mangle: o.mangle,
    format: { comments: o.keepLicense ? LICENSE : false },
  });
  return { ok: true, text: out.code ?? "" };
}

async function obfuscate(text: string, o: Options): Promise<Outcome> {
  // Reject code that doesn't parse with a positioned message; the obfuscator's own errors are less clear.
  const { minify: check } = await import("terser");
  await check(text, { module: isModule(text), compress: false, mangle: false });
  // The random-number library inside the obfuscator assigns to a global named `chance` when it finds itself
  // in a worker. In a module worker that assignment fails unless the name already exists.
  (globalThis as { chance?: unknown }).chance ??= null;
  const lib = (await import("javascript-obfuscator")) as unknown as { default?: typeof import("javascript-obfuscator") } & typeof import("javascript-obfuscator");
  const api = lib.default ?? lib;
  const preset = ({ low: "low-obfuscation", medium: "medium-obfuscation", high: "high-obfuscation" } as const)[o.strength];
  const result = api.obfuscate(text, {
    optionsPreset: preset,
    target: "browser",
    sourceType: isModule(text) ? "module" : "script",
    renameGlobals: o.renameGlobals,
    unicodeEscapeSequence: o.unicode,
    selfDefending: o.selfDefending,
    debugProtection: o.debugProtection,
    // Self-defending code only works on one line.
    compact: true,
    seed: 0,
    sourceMap: false,
  });
  return { ok: true, text: result.getObfuscatedCode() };
}

export async function transform(text: string, lang: Lang, action: Action, options: Options): Promise<Outcome> {
  if (!text.trim()) return { ok: true, text: "" };
  try {
    if (action === "beautify") return { ok: true, text: await beautify(text, lang, options) };
    if (action === "minify") return await minify(text, lang, options);
    if (lang !== "js") return { ok: false, message: "Only JavaScript can be obfuscated." };
    return await obfuscate(text, options);
  } catch (e) {
    return failure(e);
  }
}
