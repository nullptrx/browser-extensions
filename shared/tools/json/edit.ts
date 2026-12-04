/**
 * Editing a parsed JSON document. No DOM.
 *
 * A node is addressed by its index path: at each level, the position in the parent's `entries` or `items`.
 * Unlike a key path this is exact when an object repeats a key. Every operation returns a new root and
 * leaves the old one untouched; subtrees that didn't change are the same objects as before. An operation
 * that can't be done (a path that doesn't exist, removing the root, renaming an array item…) returns the
 * root it was given, so `next === root` means "nothing happened".
 */
import type { Step } from "./convert";
import { parse, type JsonNode } from "./json";

export type At = readonly number[];

const child = (node: JsonNode, i: number): JsonNode | null =>
  node.t === "object" ? (node.entries[i]?.value ?? null) : node.t === "array" ? (node.items[i] ?? null) : null;

/** The node at a path, or null when the path doesn't exist. */
export function getAt(root: JsonNode, at: At): JsonNode | null {
  let node: JsonNode | null = root;
  for (const i of at) {
    if (!node || !Number.isInteger(i) || i < 0) return null;
    node = child(node, i);
  }
  return node;
}

/** Rebuilds the nodes along `at`, replacing the node at its end with `change(node)`. `change` returns null to refuse. */
function update(root: JsonNode, at: At, change: (node: JsonNode) => JsonNode | null): JsonNode {
  function go(node: JsonNode, depth: number): JsonNode | null {
    if (depth === at.length) return change(node);
    const i = at[depth];
    const old = Number.isInteger(i) && i >= 0 ? child(node, i) : null;
    if (!old) return null;
    const next = go(old, depth + 1);
    if (!next) return null;
    if (next === old) return node;
    if (node.t === "object") {
      const entries = node.entries.slice();
      entries[i] = { key: entries[i].key, value: next };
      return { t: "object", entries };
    }
    if (node.t === "array") {
      const items = node.items.slice();
      items[i] = next;
      return { t: "array", items };
    }
    return null;
  }
  return go(root, 0) ?? root;
}

/** Changes the container that holds the node at `at`. The root has no container, so it is returned as is. */
function inParent(root: JsonNode, at: At, change: (parent: JsonNode, i: number) => JsonNode | null): JsonNode {
  if (!at.length || !getAt(root, at)) return root;
  const i = at[at.length - 1];
  return update(root, at.slice(0, -1), (parent) => change(parent, i));
}

/** Puts `node` in place of the node at `at`. An empty path replaces the whole document. */
export const replaceAt = (root: JsonNode, at: At, node: JsonNode): JsonNode => update(root, at, () => node);

/** Removes a member or an item. The root can't be removed. */
export const removeAt = (root: JsonNode, at: At): JsonNode =>
  inParent(root, at, (parent, i) =>
    parent.t === "object"
      ? { t: "object", entries: parent.entries.filter((_, k) => k !== i) }
      : parent.t === "array"
        ? { t: "array", items: parent.items.filter((_, k) => k !== i) }
        : null,
  );

/** Gives an object member another key. Does nothing for array items and the root. */
export const renameAt = (root: JsonNode, at: At, key: string): JsonNode =>
  inParent(root, at, (parent, i) => {
    if (parent.t !== "object") return null;
    if (parent.entries[i].key === key) return parent;
    const entries = parent.entries.slice();
    entries[i] = { key, value: entries[i].value };
    return { t: "object", entries };
  });

/**
 * Adds a member to the object, or an item to the array, at `at`. An object needs a key; an array ignores it.
 * `position` is where the new child goes (default: at the end).
 */
export function insertInto(root: JsonNode, at: At, key: string | null, node: JsonNode, position?: number): JsonNode {
  return update(root, at, (parent) => {
    const count = parent.t === "object" ? parent.entries.length : parent.t === "array" ? parent.items.length : -1;
    if (count < 0) return null;
    const p = position === undefined ? count : position;
    if (!Number.isInteger(p) || p < 0 || p > count) return null;
    if (parent.t === "object") {
      if (key === null) return null;
      const entries = parent.entries.slice();
      entries.splice(p, 0, { key, value: node });
      return { t: "object", entries };
    }
    if (parent.t === "array") {
      const items = parent.items.slice();
      items.splice(p, 0, node);
      return { t: "array", items };
    }
    return null;
  });
}

/** A key the object doesn't have yet: `name_copy`, then `name_copy2`, `name_copy3`… */
function freeKey(entries: { key: string }[], key: string): string {
  const taken = new Set(entries.map((e) => e.key));
  let out = `${key}_copy`;
  for (let k = 2; taken.has(out); k++) out = `${key}_copy${k}`;
  return out;
}

/** Inserts a copy right after the node. In an object the copy gets a key that isn't taken. */
export const duplicateAt = (root: JsonNode, at: At): JsonNode =>
  inParent(root, at, (parent, i) => {
    if (parent.t === "object") {
      const entries = parent.entries.slice();
      entries.splice(i + 1, 0, { key: freeKey(entries, entries[i].key), value: entries[i].value });
      return { t: "object", entries };
    }
    if (parent.t === "array") {
      const items = parent.items.slice();
      items.splice(i + 1, 0, items[i]);
      return { t: "array", items };
    }
    return null;
  });

/** Swaps the node with the one before (-1) or after (+1) it. Does nothing at the ends. */
export const moveAt = (root: JsonNode, at: At, by: -1 | 1): JsonNode =>
  inParent(root, at, (parent, i) => {
    const j = i + by;
    if (parent.t === "object") {
      if (j < 0 || j >= parent.entries.length) return null;
      const entries = parent.entries.slice();
      [entries[i], entries[j]] = [entries[j], entries[i]];
      return { t: "object", entries };
    }
    if (parent.t === "array") {
      if (j < 0 || j >= parent.items.length) return null;
      const items = parent.items.slice();
      [items[i], items[j]] = [items[j], items[i]];
      return { t: "array", items };
    }
    return null;
  });

/** The key path (`["users", 0, "name"]`) of an index path, for `pathText`. Null when the path doesn't exist. */
export function stepsOf(root: JsonNode, at: At): Step[] | null {
  const steps: Step[] = [];
  let node: JsonNode = root;
  for (const i of at) {
    const next = Number.isInteger(i) && i >= 0 ? child(node, i) : null;
    if (!next) return null;
    steps.push(node.t === "object" ? node.entries[i].key : i);
    node = next;
  }
  return steps;
}

/** How many members or items the container holding `at` has; 0 for the root. */
export function siblingsOf(root: JsonNode, at: At): number {
  if (!at.length) return 0;
  const parent = getAt(root, at.slice(0, -1));
  return parent?.t === "object" ? parent.entries.length : parent?.t === "array" ? parent.items.length : 0;
}

/**
 * The value someone typed into the editor. With `asString` the text itself is the value. Otherwise it
 * must be strict JSON (nothing is repaired here, so a typo isn't silently turned into something else);
 * null means it isn't. Numbers keep the text they were written with.
 */
export function valueFromText(text: string, asString: boolean): JsonNode | null {
  if (asString) return { t: "string", v: text };
  if (!text.trim()) return null;
  const r = parse(text);
  return r.ok && r.fixes.length === 0 ? r.node : null;
}
