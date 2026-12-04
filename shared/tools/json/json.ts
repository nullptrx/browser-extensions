/**
 * JSON reading and writing for /tools/json-formatter/. No DOM, so it can be reused elsewhere.
 *
 * The parser keeps numbers as the text they were written with (so 12345678901234567890 and 1.10 come
 * out unchanged) and keeps duplicate keys and key order. It reads strict JSON, and also the common
 * near-JSON that people paste (comments, trailing commas, single quotes, unquoted keys, Python and
 * JavaScript literals…), recording each kind of deviation so the caller can say what was repaired.
 */

export type JsonNode =
  | { t: "object"; entries: { key: string; value: JsonNode }[] }
  | { t: "array"; items: JsonNode[] }
  | { t: "string"; v: string }
  | { t: "number"; raw: string }
  | { t: "literal"; v: "true" | "false" | "null" };

/** Deviations from strict JSON that can be repaired. */
export const FIXABLE = [
  "comment",
  "trailingComma",
  "missingComma",
  "singleQuote",
  "smartQuote",
  "unquotedKey",
  "literal",
  "number",
  "control",
  "escape",
  "fullwidth",
  "space",
] as const;
export type Fixable = (typeof FIXABLE)[number];

/** Problems that stop the parser. */
export type Fatal = "empty" | "end" | "char" | "colon" | "unterminated" | "unicode" | "extra" | "deep";
export type Problem = Fixable | Fatal;

export type Located = { code: Problem; pos: number; line: number; col: number; found?: string };

export type ParseResult =
  /** `fixes` is empty for valid JSON. Otherwise `error` is the first place strict JSON breaks. */
  { ok: true; node: JsonNode; fixes: Fixable[]; error?: Located } | { ok: false; error: Located };

const MAX_DEPTH = 1000;

class Fail extends Error {
  code: Problem;
  pos: number;
  constructor(code: Problem, pos: number) {
    super(code);
    this.code = code;
    this.pos = pos;
  }
}

const STRICT_NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const LOOSE_NUMBER = /[+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|Infinity|NaN)/y;
const WORD = /[A-Za-z_$][\w$]*/y;
const BARE_KEY = /[\w$][\w$-]*/y;

const isWordChar = (c: string) => /[\w$]/.test(c);

export function parse(src: string): ParseResult {
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0; // a byte order mark from a file is not worth mentioning
  let depth = 0;
  let first: { code: Problem; pos: number } | null = null;
  const fixes = new Set<Fixable>();

  const relax = (code: Fixable, pos: number) => {
    first ??= { code, pos };
    fixes.add(code);
  };

  function ws() {
    for (;;) {
      const c = src.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) i++;
      else if (c === 0xa0 || c === 0x3000 || c === 0xfeff || c === 0x2028 || c === 0x2029 || c === 0x200b) relax("space", i++);
      else if (c === 47 && src[i + 1] === "/") {
        relax("comment", i);
        const end = src.indexOf("\n", i);
        i = end < 0 ? src.length : end;
      } else if (c === 47 && src[i + 1] === "*") {
        relax("comment", i);
        const end = src.indexOf("*/", i + 2);
        if (end < 0) throw new Fail("end", src.length);
        i = end + 2;
      } else return;
    }
  }

  /** Reads a string starting at the opening quote. `close` lists the characters that end it. */
  function string(close: string): string {
    const start = i++;
    let out = "";
    let run = i;
    for (;;) {
      if (i >= src.length) throw new Fail("unterminated", start);
      const ch = src[i];
      if (close.includes(ch)) {
        out += src.slice(run, i++);
        return out;
      }
      if (ch === "\\") {
        out += src.slice(run, i);
        const e = src[i + 1];
        if (e === undefined) throw new Fail("unterminated", start);
        const simple = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" }[e];
        if (simple !== undefined) {
          out += simple;
          i += 2;
        } else if (e === "u") {
          const hex = src.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Fail("unicode", i);
          out += String.fromCharCode(parseInt(hex, 16));
          i += 6;
        } else {
          relax("escape", i);
          const hex = src.slice(i + 2, i + 4);
          if (e === "x" && /^[0-9a-fA-F]{2}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          } else if (e === "\n" || e === "\r") {
            i += e === "\r" && src[i + 2] === "\n" ? 3 : 2; // a backslash at the end of a line continues the string
          } else {
            out += e; // \' and anything else: keep the character
            i += 2;
          }
        }
        run = i;
        continue;
      }
      if (ch < " ") relax("control", i); // a real newline or tab inside a string; written back escaped
      i++;
    }
  }

  function number(): JsonNode {
    STRICT_NUMBER.lastIndex = i;
    const strict = STRICT_NUMBER.exec(src);
    if (strict) {
      const next = src[i + strict[0].length];
      if (next === undefined || !(isWordChar(next) || next === "." || next === "+")) {
        i += strict[0].length;
        return { t: "number", raw: strict[0] };
      }
    }
    LOOSE_NUMBER.lastIndex = i;
    const loose = LOOSE_NUMBER.exec(src);
    if (!loose) throw new Fail("char", i);
    const text = loose[0];
    const next = src[i + text.length];
    if (next !== undefined && (isWordChar(next) || next === ".")) throw new Fail("char", i + text.length);
    if (/Infinity|NaN/.test(text)) {
      relax("literal", i);
      i += text.length;
      return { t: "literal", v: "null" };
    }
    relax("number", i);
    i += text.length;
    const neg = text[0] === "-";
    const body = text.replace(/^[+-]/, "");
    if (/^0[xX]/.test(body)) return { t: "number", raw: (neg ? "-" : "") + BigInt(body).toString() };
    const [mantissa, exp] = body.split(/[eE]/);
    const [int, frac] = mantissa.split(".");
    const raw = (int.replace(/^0+(?=\d)/, "") || "0") + (frac ? "." + frac : "") + (exp ? "e" + exp : "");
    return { t: "number", raw: (neg ? "-" : "") + raw };
  }

  function quoted(): string | null {
    const c = src[i];
    if (c === '"') return string('"');
    if (c === "'") {
      relax("singleQuote", i);
      return string("'");
    }
    if (c === "“" || c === "”") {
      relax("smartQuote", i);
      return string("“”");
    }
    if (c === "‘" || c === "’") {
      relax("smartQuote", i);
      return string("‘’");
    }
    return null;
  }

  /** True at a comma, including the full-width one typed with a Chinese input method. */
  function comma(): boolean {
    if (src[i] === ",") return true;
    if (src[i] === "，") {
      relax("fullwidth", i);
      return true;
    }
    return false;
  }

  const startsValue = (c: string | undefined) => c !== undefined && /["'“”‘’{[\w$+.-]/.test(c);

  function value(): JsonNode {
    if (i >= src.length) throw new Fail("end", i);
    const c = src[i];
    if (c === "{") return object();
    if (c === "[") return array();
    const s = quoted();
    if (s !== null) return { t: "string", v: s };
    if (c === "-" || c === "+" || c === "." || (c >= "0" && c <= "9")) return number();
    WORD.lastIndex = i;
    const word = WORD.exec(src)?.[0];
    if (!word) throw new Fail("char", i);
    if (word === "true" || word === "false" || word === "null") {
      i += word.length;
      return { t: "literal", v: word };
    }
    const lower = word.toLowerCase();
    const mapped =
      lower === "true" || lower === "false"
        ? lower
        : lower === "null" || lower === "none" || lower === "nil" || lower === "undefined" || lower === "nan" || lower === "infinity"
          ? "null"
          : null;
    if (!mapped) throw new Fail("char", i);
    relax("literal", i);
    i += word.length;
    return { t: "literal", v: mapped as "true" | "false" | "null" };
  }

  function object(): JsonNode {
    if (++depth > MAX_DEPTH) throw new Fail("deep", i);
    i++;
    const entries: { key: string; value: JsonNode }[] = [];
    let lastComma = -1;
    for (;;) {
      ws();
      if (i >= src.length) throw new Fail("end", i);
      if (src[i] === "}") {
        if (lastComma >= 0) relax("trailingComma", lastComma);
        i++;
        break;
      }
      let key = quoted();
      if (key === null) {
        BARE_KEY.lastIndex = i;
        const bare = BARE_KEY.exec(src)?.[0];
        if (!bare) throw new Fail("char", i);
        relax("unquotedKey", i);
        key = bare;
        i += bare.length;
      }
      ws();
      if (src[i] === "：") relax("fullwidth", i);
      else if (src[i] !== ":") throw new Fail(i >= src.length ? "end" : "colon", i);
      i++;
      ws();
      entries.push({ key, value: value() });
      ws();
      lastComma = -1;
      if (comma()) lastComma = i++;
      else if (src[i] === "}") continue;
      else if (i >= src.length) throw new Fail("end", i);
      else if (startsValue(src[i])) relax("missingComma", i);
      else throw new Fail("char", i);
    }
    depth--;
    return { t: "object", entries };
  }

  function array(): JsonNode {
    if (++depth > MAX_DEPTH) throw new Fail("deep", i);
    i++;
    const items: JsonNode[] = [];
    let lastComma = -1;
    for (;;) {
      ws();
      if (i >= src.length) throw new Fail("end", i);
      if (src[i] === "]") {
        if (lastComma >= 0) relax("trailingComma", lastComma);
        i++;
        break;
      }
      items.push(value());
      ws();
      lastComma = -1;
      if (comma()) lastComma = i++;
      else if (src[i] === "]") continue;
      else if (i >= src.length) throw new Fail("end", i);
      else if (startsValue(src[i])) relax("missingComma", i);
      else throw new Fail("char", i);
    }
    depth--;
    return { t: "array", items };
  }

  const locate = (code: Problem, pos: number): Located => {
    const before = src.slice(0, pos);
    const lineStart = before.lastIndexOf("\n") + 1;
    let line = 1;
    for (let k = before.indexOf("\n"); k >= 0; k = before.indexOf("\n", k + 1)) line++;
    const ch = pos < src.length ? String.fromCodePoint(src.codePointAt(pos)!) : undefined;
    return { code, pos, line, col: pos - lineStart + 1, found: ch };
  };

  try {
    ws();
    if (i >= src.length) throw new Fail("empty", 0);
    const node = value();
    ws();
    if (i < src.length) throw new Fail("extra", i);
    const f = first as { code: Problem; pos: number } | null;
    return { ok: true, node, fixes: FIXABLE.filter((x) => fixes.has(x)), error: f ? locate(f.code, f.pos) : undefined };
  } catch (e) {
    if (!(e instanceof Fail)) {
      if (e instanceof RangeError) return { ok: false, error: locate("deep", i) };
      throw e;
    }
    // A strict parser would have stopped at the first deviation, so that is the one to report.
    const f = first as { code: Problem; pos: number } | null;
    return { ok: false, error: f && f.pos <= e.pos ? locate(f.code, f.pos) : locate(e.code, e.pos) };
  }
}

export type WriteOptions = {
  /** Spaces per level, "\t" for tabs, or 0 for one line with no spaces. */
  indent: number | "\t";
  sortKeys?: boolean;
  /** Write every character outside ASCII as \uXXXX. */
  ascii?: boolean;
};

const quote = (s: string, ascii?: boolean) => {
  const q = JSON.stringify(s);
  return ascii ? q.replace(/[\u0080-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) : q;
};

export function write(root: JsonNode, { indent, sortKeys, ascii }: WriteOptions): string {
  const unit = indent === "\t" ? "\t" : " ".repeat(indent);
  const pretty = unit !== "";
  const out: string[] = [];
  const pad = (level: number) => (pretty ? "\n" + unit.repeat(level) : "");

  function emit(node: JsonNode, level: number) {
    switch (node.t) {
      case "string":
        out.push(quote(node.v, ascii));
        return;
      case "number":
        out.push(node.raw);
        return;
      case "literal":
        out.push(node.v);
        return;
      case "array": {
        if (!node.items.length) {
          out.push("[]");
          return;
        }
        out.push("[");
        node.items.forEach((item, k) => {
          out.push((k ? "," : "") + pad(level + 1));
          emit(item, level + 1);
        });
        out.push(pad(level) + "]");
        return;
      }
      case "object": {
        if (!node.entries.length) {
          out.push("{}");
          return;
        }
        const entries = sortKeys ? [...node.entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)) : node.entries;
        out.push("{");
        entries.forEach((entry, k) => {
          out.push((k ? "," : "") + pad(level + 1) + quote(entry.key, ascii) + (pretty ? ": " : ":"));
          emit(entry.value, level + 1);
        });
        out.push(pad(level) + "}");
      }
    }
  }

  emit(root, 0);
  return out.join("");
}

export type Stats = {
  /** Every value, containers included. */
  values: number;
  keys: number;
  depth: number;
  /** Keys that appear more than once in the same object (first few). */
  duplicates: string[];
  /** Whole numbers too large for a JavaScript number to hold exactly (first one, and how many). */
  bigNumbers: number;
  bigExample?: string;
};

export function stats(root: JsonNode): Stats {
  const s: Stats = { values: 0, keys: 0, depth: 0, duplicates: [], bigNumbers: 0 };
  const dup = new Set<string>();
  // An explicit stack: a 1000-level document must not overflow the call stack here.
  const stack: [JsonNode, number][] = [[root, 1]];
  while (stack.length) {
    const [node, level] = stack.pop()!;
    s.values++;
    if (node.t === "number") {
      if (/^-?\d{16,}$/.test(node.raw) && !Number.isSafeInteger(Number(node.raw))) {
        s.bigNumbers++;
        s.bigExample ??= node.raw;
      }
    } else if (node.t === "array") {
      s.depth = Math.max(s.depth, level);
      for (const item of node.items) stack.push([item, level + 1]);
    } else if (node.t === "object") {
      s.depth = Math.max(s.depth, level);
      s.keys += node.entries.length;
      const seen = new Set<string>();
      for (const { key, value } of node.entries) {
        if (seen.has(key)) dup.add(key);
        seen.add(key);
        stack.push([value, level + 1]);
      }
    }
  }
  s.duplicates = [...dup].slice(0, 5);
  return s;
}

/**
 * JSON that was itself saved as a JSON string ("{\"a\":1}"), as logs and API fields often do.
 * Returns what is inside, or null when the document isn't that.
 */
export function unwrap(root: JsonNode): JsonNode | null {
  if (root.t !== "string" || !/^\s*[{[]/.test(root.v)) return null;
  const inner = parse(root.v);
  return inner.ok && !inner.fixes.length ? inner.node : null;
}

/** The line a problem is on, cut to a window around it, and where the caret goes under it. */
export function excerpt(src: string, at: Located, width = 72): { text: string; caret: number } {
  const start = src.lastIndexOf("\n", at.pos - 1) + 1;
  let end = src.indexOf("\n", at.pos);
  if (end < 0) end = src.length;
  const col = at.pos - start;
  const from = Math.max(0, col - Math.floor(width / 2));
  const line = src.slice(start, end).replace(/\r$/, "");
  const text = (from > 0 ? "…" : "") + line.slice(from, from + width).replace(/\t/g, " ") + (line.length > from + width ? "…" : "");
  return { text, caret: col - from + (from > 0 ? 1 : 0) };
}
