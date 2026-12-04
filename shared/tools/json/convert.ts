/**
 * Other ways to write a parsed JSON document: YAML, CSV, TypeScript types, Go structs, a string literal.
 * Also paths (`$.a[0].b`), search and a structural comparison of two documents. No DOM.
 */
import { write, type JsonNode } from "./json";

/* ---------- Paths ---------- */

export type Step = string | number;

const IDENT = /^[A-Za-z_$][\w$]*$/;

/** A JSONPath-style address: `$.user.tags[0]`, with keys that aren't plain names written as `["a b"]`. */
export function pathText(steps: Step[]): string {
  let out = "$";
  for (const s of steps) out += typeof s === "number" ? `[${s}]` : IDENT.test(s) ? `.${s}` : `[${JSON.stringify(s)}]`;
  return out;
}

/** The value as short text, for a table cell or a comparison line. */
export const brief = (node: JsonNode) => write(node, { indent: 0 });

export type Hit = { steps: Step[]; where: "key" | "value" };

/** Keys and scalar values containing the text, ignoring case. Stops at `max` matches. */
export function find(root: JsonNode, query: string, max = 500): { hits: Hit[]; more: boolean } {
  const q = query.toLowerCase();
  const hits: Hit[] = [];
  let more = false;
  if (!q) return { hits, more };
  const add = (h: Hit) => {
    if (hits.length < max) hits.push(h);
    else more = true;
  };
  // An explicit stack, so that deep documents can't overflow the call stack.
  const todo: { node: JsonNode; steps: Step[] }[] = [{ node: root, steps: [] }];
  while (todo.length && !more) {
    const { node, steps } = todo.pop()!;
    if (node.t === "object") {
      for (let i = node.entries.length - 1; i >= 0; i--) todo.push({ node: node.entries[i].value, steps: [...steps, node.entries[i].key] });
      for (const e of node.entries) if (e.key.toLowerCase().includes(q)) add({ steps: [...steps, e.key], where: "key" });
    } else if (node.t === "array") {
      for (let i = node.items.length - 1; i >= 0; i--) todo.push({ node: node.items[i], steps: [...steps, i] });
    } else {
      const text = node.t === "string" ? node.v : node.t === "number" ? node.raw : node.v;
      if (text.toLowerCase().includes(q)) add({ steps, where: "value" });
    }
  }
  return { hits, more };
}

/* ---------- Comparison ---------- */

export type Change = { path: string; kind: "added" | "removed" | "changed"; before?: string; after?: string };

const sameNumber = (a: string, b: string) => {
  if (a === b) return true;
  const x = Number(a);
  const y = Number(b);
  // 1.0 and 1 are the same value; numbers too large to compare exactly are compared as written.
  return Number.isFinite(x) && x === y && Math.abs(x) <= Number.MAX_SAFE_INTEGER;
};

/**
 * What differs between two documents. Object keys are matched by name whatever their order; array items by position.
 * `max` limits the list; `more` says it was cut.
 */
export function diff(a: JsonNode, b: JsonNode, max = 1000): { changes: Change[]; more: boolean } {
  const changes: Change[] = [];
  let more = false;
  const add = (c: Change) => {
    if (changes.length < max) changes.push(c);
    else more = true;
  };
  const walk = (x: JsonNode, y: JsonNode, steps: Step[], depth: number) => {
    if (more) return;
    if (x.t === "object" && y.t === "object" && depth < 900) {
      // The last of repeated keys wins, as it does in most parsers.
      const right = new Map<string, JsonNode>();
      for (const e of y.entries) right.set(e.key, e.value);
      const left = new Map<string, JsonNode>();
      for (const e of x.entries) left.set(e.key, e.value);
      for (const [key, value] of left) {
        const other = right.get(key);
        if (other === undefined) add({ path: pathText([...steps, key]), kind: "removed", before: brief(value) });
        else walk(value, other, [...steps, key], depth + 1);
      }
      for (const [key, value] of right) if (!left.has(key)) add({ path: pathText([...steps, key]), kind: "added", after: brief(value) });
      return;
    }
    if (x.t === "array" && y.t === "array" && depth < 900) {
      const n = Math.max(x.items.length, y.items.length);
      for (let i = 0; i < n; i++) {
        if (i >= x.items.length) add({ path: pathText([...steps, i]), kind: "added", after: brief(y.items[i]) });
        else if (i >= y.items.length) add({ path: pathText([...steps, i]), kind: "removed", before: brief(x.items[i]) });
        else walk(x.items[i], y.items[i], [...steps, i], depth + 1);
      }
      return;
    }
    const same =
      x.t === "string" && y.t === "string" ? x.v === y.v
      : x.t === "number" && y.t === "number" ? sameNumber(x.raw, y.raw)
      : x.t === "literal" && y.t === "literal" ? x.v === y.v
      : x.t === y.t && brief(x) === brief(y);
    if (!same) add({ path: pathText(steps), kind: "changed", before: brief(x), after: brief(y) });
  };
  walk(a, b, [], 0);
  return { changes, more };
}

/* ---------- YAML ---------- */

const YAML_PLAIN = /^[A-Za-z_\u00c0-\uffff][\w\u00c0-\uffff ./-]*$/;
const YAML_WORDS = /^(?:true|false|null|yes|no|on|off|y|n|nan|inf)$/i;

/** A string as a YAML scalar: plain when that can't be misread, double-quoted otherwise. */
function yamlString(s: string): string {
  if (YAML_PLAIN.test(s) && !YAML_WORDS.test(s) && !/\s$/.test(s) && !/[\u2028\u2029\ufeff\ufffe\uffff]/.test(s)) return s;
  return JSON.stringify(s);
}

const yamlScalar = (n: JsonNode) => (n.t === "string" ? yamlString(n.v) : n.t === "number" ? n.raw : n.t === "literal" ? n.v : "");
const isEmpty = (n: JsonNode) => (n.t === "object" && !n.entries.length) || (n.t === "array" && !n.items.length);

/** Block-style YAML, two spaces per level. */
export function toYaml(root: JsonNode): string {
  const lines: string[] = [];
  const emit = (node: JsonNode, indent: number, lead: string) => {
    // `lead` is what the first line starts with ("- " for an array item); later lines are indented to match it.
    const pad = " ".repeat(indent);
    if (node.t === "object" && node.entries.length) {
      node.entries.forEach((e, i) => {
        const start = i === 0 ? lead : pad;
        const v = e.value;
        if (v.t === "object" || v.t === "array") {
          if (isEmpty(v)) lines.push(`${start}${yamlString(e.key)}: ${v.t === "object" ? "{}" : "[]"}`);
          else {
            lines.push(`${start}${yamlString(e.key)}:`);
            emit(v, indent + 2, " ".repeat(indent + 2));
          }
        } else lines.push(`${start}${yamlString(e.key)}: ${yamlScalar(v)}`);
      });
    } else if (node.t === "array" && node.items.length) {
      node.items.forEach((v, i) => {
        const start = i === 0 ? lead : pad;
        if (isEmpty(v)) lines.push(`${start}- ${v.t === "object" ? "{}" : "[]"}`);
        else if (v.t === "object" || v.t === "array") emit(v, indent + 2, `${start}- `);
        else lines.push(`${start}- ${yamlScalar(v)}`);
      });
    } else lines.push(lead + (node.t === "object" ? "{}" : node.t === "array" ? "[]" : yamlScalar(node)));
  };
  emit(root, 0, "");
  return lines.join("\n") + "\n";
}

/* ---------- CSV ---------- */

const csvCell = (s: string) => (/[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * A table from an array of objects (or one object, or an array of plain values). Nested objects become
 * columns named `a.b`; arrays inside a row are written as JSON. Null when the document isn't table-shaped.
 */
export function toCsv(root: JsonNode): { text: string; rows: number; columns: number } | null {
  const items = root.t === "array" ? root.items : root.t === "object" ? [root] : null;
  if (!items || !items.length) return null;
  const columns: string[] = [];
  const seen = new Set<string>();
  const rows: Map<string, string>[] = [];
  const flatten = (node: JsonNode, prefix: string, into: Map<string, string>, depth: number) => {
    if (node.t === "object" && node.entries.length && depth < 20) {
      for (const e of node.entries) flatten(e.value, prefix ? `${prefix}.${e.key}` : e.key, into, depth + 1);
      return;
    }
    const name = prefix || "value";
    if (!seen.has(name)) {
      seen.add(name);
      columns.push(name);
    }
    into.set(name, node.t === "string" ? node.v : node.t === "number" ? node.raw : node.t === "literal" ? (node.v === "null" ? "" : node.v) : brief(node));
  };
  for (const item of items) {
    const row = new Map<string, string>();
    flatten(item, "", row, 0);
    rows.push(row);
  }
  const text = [columns.map(csvCell).join(","), ...rows.map((r) => columns.map((c) => csvCell(r.get(c) ?? "")).join(","))].join("\r\n") + "\r\n";
  return { text, rows: rows.length, columns: columns.length };
}

/* ---------- Types ---------- */

/** `big` is a whole number outside the range of a signed 64-bit integer. */
type Kind = "string" | "int" | "big" | "float" | "bool" | "null";
type Shape = {
  kinds: Set<Kind>;
  /** Fields seen in objects at this place, with how many of those objects had each. */
  fields?: Map<string, { shape: Shape; count: number }>;
  objects: number;
  /** All the items of arrays at this place, merged. */
  item?: Shape;
  arrays: number;
};

const blank = (): Shape => ({ kinds: new Set(), objects: 0, arrays: 0 });

function learn(shape: Shape, node: JsonNode, depth = 0): void {
  if (node.t === "string") shape.kinds.add("string");
  else if (node.t === "number") {
    const digits = /^-?(\d+)$/.exec(node.raw)?.[1].replace(/^0+(?=\d)/, "");
    const limit = node.raw.startsWith("-") ? "9223372036854775808" : "9223372036854775807";
    shape.kinds.add(digits === undefined ? "float" : digits.length > 19 || (digits.length === 19 && digits > limit) ? "big" : "int");
  }
  else if (node.t === "literal") shape.kinds.add(node.v === "null" ? "null" : "bool");
  else if (node.t === "array") {
    shape.arrays++;
    shape.item ??= blank();
    if (depth < 200) for (const v of node.items) learn(shape.item, v, depth + 1);
  } else {
    shape.objects++;
    shape.fields ??= new Map();
    const here = new Set<string>();
    for (const e of node.entries) {
      let f = shape.fields.get(e.key);
      if (!f) shape.fields.set(e.key, (f = { shape: blank(), count: 0 }));
      if (!here.has(e.key)) f.count++;
      here.add(e.key);
      if (depth < 200) learn(f.shape, e.value, depth + 1);
    }
  }
}

const pascal = (s: string) => {
  const words = s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  return /^[A-Za-z]/.test(name) ? name : name ? `T${name}` : "";
};
const singular = (s: string) => (/ies$/.test(s) ? s.slice(0, -3) + "y" : /(?:[^s]s)$/.test(s) ? s.slice(0, -1) : s);

/** Hands out type names, adding a number when one is taken. */
function namer() {
  const used = new Set<string>();
  return (wanted: string) => {
    let name = wanted || "Item";
    for (let i = 2; used.has(name); i++) name = `${wanted || "Item"}${i}`;
    used.add(name);
    return name;
  };
}

/** TypeScript interfaces describing the document. Fields missing from some objects of a list are optional. */
export function toTypeScript(root: JsonNode, rootName = "Root"): string {
  const shape = blank();
  learn(shape, root);
  const name = namer();
  const blocks: string[] = [];
  const typeOf = (s: Shape, hint: string): string => {
    const parts: string[] = [];
    if (s.kinds.has("string")) parts.push("string");
    if (s.kinds.has("int") || s.kinds.has("big") || s.kinds.has("float")) parts.push("number");
    if (s.kinds.has("bool")) parts.push("boolean");
    if (s.objects) parts.push(declare(s, hint));
    if (s.arrays) {
      const inner = typeOf(s.item!, singular(hint) === hint ? `${hint}Item` : singular(hint));
      parts.push(/[ |]/.test(inner) ? `(${inner})[]` : `${inner}[]`);
    }
    if (s.kinds.has("null")) parts.push("null");
    return parts.length ? parts.join(" | ") : "unknown";
  };
  const declare = (s: Shape, hint: string): string => {
    const id = name(pascal(hint) || "Item");
    const at = blocks.length;
    blocks.push("");
    const lines = [...s.fields!].map(([key, f]) => `  ${IDENT.test(key) ? key : JSON.stringify(key)}${f.count < s.objects ? "?" : ""}: ${typeOf(f.shape, key)};`);
    blocks[at] = `export interface ${id} {\n${lines.join("\n")}${lines.length ? "\n" : ""}}`;
    return id;
  };
  const top = pascal(rootName) || "Root";
  if (shape.objects && !shape.arrays && !shape.kinds.size) declare(shape, top);
  else {
    name(top);
    blocks.unshift(`export type ${top} = ${typeOf(shape, top)};`);
  }
  return blocks.join("\n\n") + "\n";
}

const GO_INITIALISMS = new Set(["id", "url", "uri", "api", "http", "https", "html", "json", "xml", "ip", "uuid", "sql", "ui", "cpu", "tcp", "udp"]);
const goField = (key: string) => {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const name = words.map((w) => (GO_INITIALISMS.has(w.toLowerCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join("");
  return /^[A-Za-z]/.test(name) ? name : `Field${name}`;
};

/** Go structs with `json` tags. Values that can be null or missing become pointers; mixed types become `any`; whole numbers too large for int64 become `json.Number`. */
export function toGo(root: JsonNode, rootName = "Root"): string {
  const shape = blank();
  learn(shape, root);
  const name = namer();
  const blocks: string[] = [];
  const typeOf = (s: Shape, hint: string, optional: boolean): string => {
    const kinds = [...s.kinds].filter((k) => k !== "null");
    const nullable = s.kinds.has("null") || optional;
    const sorts = (kinds.some((k) => k === "int" || k === "big" || k === "float") ? 1 : 0) + (kinds.includes("string") ? 1 : 0) + (kinds.includes("bool") ? 1 : 0) + (s.objects ? 1 : 0) + (s.arrays ? 1 : 0);
    if (sorts !== 1) return "any";
    if (s.arrays) return `[]${typeOf(s.item!, singular(hint) === hint ? `${hint}Item` : singular(hint), false)}`;
    const base = s.objects ? declare(s, hint) : kinds.includes("string") ? "string" : kinds.includes("bool") ? "bool" : kinds.includes("float") ? "float64" : kinds.includes("big") ? "json.Number" : "int64";
    return nullable ? `*${base}` : base;
  };
  const declare = (s: Shape, hint: string): string => {
    const id = name(pascal(hint) || "Item");
    const at = blocks.length;
    blocks.push("");
    const taken = new Set<string>();
    const rows = [...s.fields!].map(([key, f]) => {
      let field = goField(key);
      for (let i = 2; taken.has(field); i++) field = `${goField(key)}${i}`;
      taken.add(field);
      const optional = f.count < s.objects;
      return [field, typeOf(f.shape, key, optional), `\`json:${JSON.stringify(key + (optional ? ",omitempty" : ""))}\``];
    });
    const w0 = Math.max(0, ...rows.map((r) => r[0].length));
    const w1 = Math.max(0, ...rows.map((r) => r[1].length));
    blocks[at] = `type ${id} struct {\n${rows.map((r) => `\t${r[0].padEnd(w0)} ${r[1].padEnd(w1)} ${r[2]}`).join("\n")}${rows.length ? "\n" : ""}}`;
    return id;
  };
  const top = pascal(rootName) || "Root";
  if (shape.objects && !shape.arrays && !shape.kinds.size) declare(shape, top);
  else {
    name(top);
    blocks.unshift(`type ${top} ${typeOf(shape, top, false)}`);
  }
  return blocks.join("\n\n") + "\n";
}

/** The whole document on one line inside a string literal, for pasting into code or another JSON field. */
export const toStringLiteral = (root: JsonNode) => JSON.stringify(brief(root));
