/** Types and small helpers for the code tool. No DOM, no heavy imports: the work itself is in process.ts. */

export type Lang = "js" | "css" | "html";
export type Action = "beautify" | "minify" | "obfuscate";
export type Strength = "low" | "medium" | "high";
export type Indent = "2" | "4" | "tab";

export type Options = {
  indent: Indent;
  /** Minify: shorten local variable and function names. */
  mangle: boolean;
  /** Minify: remove console.* calls. */
  dropConsole: boolean;
  /** Minify: keep comments that start with /*! or contain @license or @preserve. */
  keepLicense: boolean;
  strength: Strength;
  /** Obfuscate: also rename top-level names. Breaks code that other scripts call by name. */
  renameGlobals: boolean;
  /** Obfuscate: write strings as \uXXXX escapes. */
  unicode: boolean;
  /** Obfuscate: make the code stop working when it is reformatted. */
  selfDefending: boolean;
  /** Obfuscate: make the browser's debugger hard to use while the code runs. */
  debugProtection: boolean;
};

export const DEFAULTS: Options = {
  indent: "2",
  mangle: true,
  dropConsole: false,
  keepLicense: true,
  strength: "medium",
  renameGlobals: false,
  unicode: false,
  selfDefending: false,
  debugProtection: false,
};

export type Outcome = { ok: true; text: string } | { ok: false; message: string; line?: number; col?: number };

/** Which actions make sense for a language. Only JavaScript can be obfuscated. */
export const actionsFor = (lang: Lang): Action[] => (lang === "js" ? ["beautify", "minify", "obfuscate"] : ["beautify", "minify"]);

/**
 * A guess at the language of pasted code. HTML is recognised by a tag at the start; CSS by rule blocks or
 * at-rules without any JavaScript keywords; everything else is treated as JavaScript.
 */
export function detect(text: string): Lang {
  const s = text.trimStart().slice(0, 4000);
  if (/^<!doctype\s|^<\?xml|^<!--|^<[a-zA-Z][\w:-]*(\s[^<>]*)?\/?>/i.test(s)) return "html";
  const jsWords = /\b(function|const|let|var|return|import|export|class|if|for|while|typeof|new|async|await)\b|=>|===?/;
  const cssAt = /^\s*@(charset|import|media|font-face|keyframes|supports|layer|container|property|namespace|page)\b/m;
  const cssRule = /(^|[}\n;])\s*[^{}();=]+\{\s*(\/\*[^]*?\*\/\s*)*(--[\w-]+|[a-z-]+)\s*:[^{}]*?(;|\})/i;
  if (cssAt.test(s)) return "css";
  if (cssRule.test(s) && !jsWords.test(s.replace(/\/\*[^]*?\*\/|"[^"]*"|'[^']*'/g, ""))) return "css";
  return "js";
}

export const extension: Record<Lang, string> = { js: "js", css: "css", html: "html" };

/** `app.js` + minify -> `app.min.js`; without a name, `code.min.js`. */
export function outputName(source: string | undefined, lang: Lang, action: Action): string {
  const base = (source ?? "code").replace(/\.(m?js|cjs|css|html?|txt)$/i, "").replace(/\.(min|obf|pretty)$/i, "") || "code";
  const tag = action === "minify" ? ".min" : action === "obfuscate" ? ".obf" : "";
  return `${base}${tag}.${extension[lang]}`;
}

export const byteLength = (s: string) => new TextEncoder().encode(s).length;
