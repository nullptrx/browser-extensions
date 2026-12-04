// Checks toolbelt/src/tools/password/password.ts with a seeded generator, so every run draws the same values.
import assert from "node:assert/strict";
import {
  DEFAULT_SYMBOLS, LOOKALIKES, alphabet, clampCount, clampKeyBytes, clampLength, encodeKey, entropyBits, kindOf, password, passwords, randomInt, randomKey, randomKeys,
  shuffle, strength, uuid4, uuid7, uuids, type Kind, type Random,
} from "../../toolbelt/src/tools/password/password.ts";

let n = 0;
const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const ok = (v: boolean, why = "") => { assert.ok(v, why); n++; };

/** mulberry32, one byte per step. */
function seeded(seed: number): Random {
  let a = seed >>> 0;
  return (bytes) => {
    for (let i = 0; i < bytes.length; i++) {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      bytes[i] = ((t ^ (t >>> 14)) >>> 0) & 0xff;
    }
  };
}
const ALL: Kind[] = ["lower", "upper", "digits", "symbols"];

// randomInt: in range, and even. A plain `byte % n` would favour small values for n = 200 by about 28%.
{ const r = seeded(1);
  eq(randomInt(1, r), 0);
  for (const size of [2, 3, 10, 62, 200, 256, 257, 1000, 70000]) { let max = 0, min = size; for (let i = 0; i < 3000; i++) { const v = randomInt(size, r); max = Math.max(max, v); min = Math.min(min, v); ok(Number.isInteger(v) && v >= 0 && v < size); } }
  const counts = new Array(200).fill(0); const N = 400_000;
  for (let i = 0; i < N; i++) counts[randomInt(200, r)]++;
  const low = counts.slice(0, 56).reduce((a, b) => a + b, 0) / 56, high = counts.slice(56).reduce((a, b) => a + b, 0) / 144;
  ok(Math.abs(low / high - 1) < 0.01, `low ${low} high ${high}`);
  const expected = N / 200; const chi = counts.reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
  ok(chi < 280, `chi-square ${chi}`);                                // 199 degrees of freedom: 280 is far out in the tail
  assert.throws(() => randomInt(0, r)); assert.throws(() => randomInt(2 ** 33, r)); n += 2; }
// the fill function is asked for bytes, never for more than four at a time
{ const sizes = new Set<number>(); const inner = seeded(2); const r: Random = (b) => { sizes.add(b.length); inner(b); }; randomInt(5, r); randomInt(300, r); eq([...sizes].sort(), [1, 4]); }

// shuffle: a permutation, and every order of three about equally often
{ const r = seeded(3); const seen = new Map<string, number>();
  for (let i = 0; i < 60000; i++) { const k = shuffle([1, 2, 3], r).join(""); seen.set(k, (seen.get(k) ?? 0) + 1); }
  eq(seen.size, 6); for (const c of seen.values()) ok(Math.abs(c / 10000 - 1) < 0.05, String(c));
  eq(shuffle([...Array(50).keys()], r).sort((a, b) => a - b), [...Array(50).keys()]); eq(shuffle([], r), []); eq(shuffle([7], r), [7]); }

// alphabets
eq(alphabet({ kinds: ["lower"] }).all.join(""), "abcdefghijklmnopqrstuvwxyz"); eq(alphabet({ kinds: ["digits"] }).all.join(""), "0123456789"); eq(alphabet({ kinds: ALL }).all.length, 26 + 26 + 10 + DEFAULT_SYMBOLS.length);
eq(alphabet({ kinds: ["symbols", "lower"] }).sets.map((s) => s.kind), ["lower", "symbols"]); eq(alphabet({ kinds: [] }), { sets: [], all: [] });
eq(alphabet({ kinds: ["lower"], noLookalikes: true }).all.join(""), "abcdefghijkmnpqrstuvwxyz"); eq(alphabet({ kinds: ["upper"], noLookalikes: true }).all.join(""), "ABCDEFGHJKLMNPQRSTUVWXYZ"); eq(alphabet({ kinds: ["digits"], noLookalikes: true }).all.join(""), "23456789");
eq(alphabet({ kinds: ALL, noLookalikes: true }).all.some((c) => LOOKALIKES.includes(c)), false);
eq(alphabet({ kinds: ["symbols"], symbols: "!!@@ #a1 \t|€" }).all.join(""), "!@#|"); eq(alphabet({ kinds: ["symbols"], symbols: "!|", noLookalikes: true }).all.join(""), "!"); eq(alphabet({ kinds: ["symbols"], symbols: "abc 123" }), { sets: [], all: [] });
eq(alphabet({ kinds: ["symbols"], symbols: "" }), { sets: [], all: [] }); eq(alphabet({ kinds: ["lower", "symbols"], symbols: "" }).sets.length, 1);
{ const a = alphabet({ kinds: ALL, symbols: "-_.~" }); eq(new Set(a.all).size, a.all.length); eq(a.sets.map((s) => s.chars.length), [26, 26, 10, 4]); }

// passwords
{ const r = seeded(4);
  for (const length of [4, 5, 8, 16, 64, 128]) for (const kinds of [["lower"], ["digits"], ["lower", "upper"], ["upper", "digits", "symbols"], ALL] as Kind[][]) for (const noLookalikes of [false, true]) for (const requireEach of [false, true]) {
    const o = { length, kinds, noLookalikes, requireEach }; const a = alphabet(o); const p = password(o, r);
    eq(p.length, length); ok([...p].every((c) => a.all.includes(c)), p);
    if (noLookalikes) ok(![...p].some((c) => LOOKALIKES.includes(c)), p);
    if (requireEach) for (const s of a.sets) ok([...p].some((c) => s.chars.includes(c)), `${p} lacks ${s.kind}`);
  }
  eq(password({ length: 16, kinds: [] }, r), ""); eq(password({ length: 16, kinds: ["symbols"], symbols: "abc" }, r), ""); eq(password({ length: 1, kinds: ["lower"] }, r).length, 4); eq(password({ length: 5000, kinds: ["lower"] }, r).length, 128); eq(password({ length: NaN, kinds: ["lower"] }, r).length, 16);
  eq(new Set(password({ length: 64, kinds: ["symbols"], symbols: "#" }, r)).size, 1);
  // with every kind required at the shortest length, each kind appears exactly once and in no fixed position
  const firstKind = new Map<Kind, number>();
  for (let i = 0; i < 8000; i++) { const p = password({ length: 4, kinds: ALL, requireEach: true }, r); eq([...p].map(kindOf).sort(), ["digits", "lower", "symbols", "upper"]); firstKind.set(kindOf(p[0]), (firstKind.get(kindOf(p[0])) ?? 0) + 1); n--; }
  n++; for (const k of ALL) ok(Math.abs(firstKind.get(k)! / 2000 - 1) < 0.08, `${k} first ${firstKind.get(k)}`);
  // every character of the alphabet comes up, and about equally often
  const o = { length: 100, kinds: ALL, requireEach: true }; const a = alphabet(o); const counts = new Map<string, number>(); const rounds = 3000;
  for (let i = 0; i < rounds; i++) for (const c of password(o, r)) counts.set(c, (counts.get(c) ?? 0) + 1);
  eq(counts.size, a.all.length); const mean = (rounds * 100) / a.all.length; for (const [c, k] of counts) ok(Math.abs(k / mean - 1) < 0.07, `${c} ${k} of ${mean}`);
  eq(passwords(5, { length: 12, kinds: ALL }, r).length, 5); eq(passwords(0, { length: 12, kinds: ALL }, r).length, 1); eq(passwords(1000, { length: 4, kinds: ["digits"] }, r).length, 100); eq(passwords(3, { length: 12, kinds: [] }, r), []);
  eq(new Set(passwords(100, { length: 20, kinds: ALL }, r)).size, 100);
  // the same seed gives the same passwords
  eq(passwords(3, { length: 12, kinds: ALL, requireEach: true }, seeded(9)), passwords(3, { length: 12, kinds: ALL, requireEach: true }, seeded(9))); }
eq([clampLength(3), clampLength(4), clampLength(16.4), clampLength(999), clampCount(0), clampCount(2.6), clampCount(500), clampKeyBytes(1), clampKeyBytes(32), clampKeyBytes(1e6), clampKeyBytes(NaN)], [4, 4, 16, 128, 1, 3, 100, 8, 32, 128, 32]);
eq([kindOf("a"), kindOf("Z"), kindOf("5"), kindOf("#")], ["lower", "upper", "digits", "symbols"]);

// entropy
const near = (a: number, b: number, tol = 1e-6) => ok(Math.abs(a - b) < tol, `${a} vs ${b}`);
near(entropyBits({ length: 16, kinds: ["lower"] }), 16 * Math.log2(26)); near(entropyBits({ length: 4, kinds: ["digits"] }), 4 * Math.log2(10)); near(entropyBits({ length: 128, kinds: ALL }), 128 * Math.log2(62 + DEFAULT_SYMBOLS.length), 1e-4);
near(entropyBits({ length: 8, kinds: ["digits"], noLookalikes: true }), 8 * Math.log2(8)); eq(entropyBits({ length: 16, kinds: [] }), 0);
// requiring each kind: counted by brute force on a tiny alphabet (2 symbols + 10 digits, length 4)
{ const o = { length: 4, kinds: ["digits", "symbols"] as Kind[], symbols: "#!", requireEach: true }; let count = 0; const chars = alphabet(o).all;
  for (const a of chars) for (const b of chars) for (const c of chars) for (const d of chars) { const s = a + b + c + d; if (/[0-9]/.test(s) && /[#!]/.test(s)) count++; }
  near(entropyBits(o), Math.log2(count)); eq(count, 12 ** 4 - 10 ** 4 - 2 ** 4); }
near(entropyBits({ length: 4, kinds: ALL, symbols: "#", requireEach: true }), Math.log2(24 * 26 * 26 * 10));
ok(entropyBits({ length: 16, kinds: ALL, requireEach: true }) < entropyBits({ length: 16, kinds: ALL })); ok(entropyBits({ length: 16, kinds: ALL }) - entropyBits({ length: 16, kinds: ALL, requireEach: true }) < 1);
near(entropyBits({ length: 16, kinds: ["lower"], requireEach: true }), 16 * Math.log2(26));
eq([strength(0), strength(49.9), strength(50), strength(74.9), strength(75), strength(109), strength(110), strength(800)], ["weak", "weak", "fair", "fair", "strong", "strong", "veryStrong", "veryStrong"]);

// UUIDs
{ const r = seeded(5); const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/; const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  for (let i = 0; i < 500; i++) { ok(V4.test(uuid4({}, r))); ok(V7.test(uuid7({}, r, 1796292000000 + i))); }
  const variants = new Set<string>(); for (let i = 0; i < 400; i++) variants.add(uuid4({}, r)[19]); eq([...variants].sort().join(""), "89ab");
  eq(uuid4({ upper: true }, seeded(6)), uuid4({}, seeded(6)).toUpperCase()); eq(uuid4({ hyphens: false }, seeded(6)), uuid4({}, seeded(6)).replace(/-/g, "")); eq(uuid4({ braces: true }, seeded(6)), `{${uuid4({}, seeded(6))}}`);
  eq(uuid4({ upper: true, hyphens: false, braces: true }, seeded(6)).length, 34); eq(uuid4({}, seeded(6)).length, 36);
  // version 7: the first 48 bits are the time, so later ones sort later
  const T = 1796292000123; const u = uuid7({}, r, T); eq(parseInt(u.replace(/-/g, "").slice(0, 12), 16), T); eq(uuid7({}, r, 0).slice(0, 13), "00000000-0000"); eq(uuid7({}, r, 2 ** 48 - 1).slice(0, 13), "ffffffff-ffff"); eq(uuid7({}, r, T + 0.9).slice(0, 13), u.slice(0, 13));
  const series = Array.from({ length: 200 }, (_, i) => uuid7({}, r, T + i * 3)); eq([...series].sort(), series);
  const batch = uuids(50, "v7", {}, r, T); eq([...batch].sort(), batch); eq(new Set(batch).size, 50); ok(batch.every((x) => x.startsWith(u.slice(0, 13))));
  const upper = uuids(20, "v7", { upper: true, braces: true }, r, T); ok(upper.every((x) => /^\{[0-9A-F-]{36}\}$/.test(x))); eq([...upper].sort(), upper);
  eq(uuids(5, "v4", {}, r).length, 5); eq(uuids(500, "v4", {}, r).length, 100); eq(new Set(uuids(100, "v4", {}, r)).size, 100); ok(uuids(3, "v4", { hyphens: false }, r).every((x) => /^[0-9a-f]{32}$/.test(x) && x[12] === "4")); }

// keys
{ const b = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255, 62, 63]);
  eq(encodeKey(b, "hex"), "0001fafbfcfdfeff3e3f"); eq(encodeKey(b, "base64"), Buffer.from(b).toString("base64")); eq(encodeKey(b, "base64url"), Buffer.from(b).toString("base64url")); ok(/[+/]/.test(encodeKey(b, "base64")) && /=$/.test(encodeKey(new Uint8Array(8), "base64")));
  const r = seeded(7);
  for (const size of [8, 16, 24, 32, 33, 64, 128]) { eq(randomKey(size, "hex", r).length, size * 2); eq(Buffer.from(randomKey(size, "base64", r), "base64").length, size); const u = randomKey(size, "base64url", r); ok(/^[A-Za-z0-9_-]+$/.test(u)); eq(Buffer.from(u, "base64url").length, size); }
  eq(randomKey(1, "hex", r).length, 16); eq(randomKey(4096, "hex", r).length, 256); eq(randomKey(32, "hex", seeded(8)), randomKey(32, "hex", seeded(8))); eq(Buffer.from(randomKey(32, "base64", seeded(8)), "base64").toString("hex"), randomKey(32, "hex", seeded(8)));
  eq(randomKeys(7, 32, "hex", r).length, 7); eq(new Set(randomKeys(100, 16, "hex", r)).size, 100); eq(randomKeys(999, 8, "hex", r).length, 100); }
// the default source is the system's generator
{ const a = password({ length: 32, kinds: ALL }), b = password({ length: 32, kinds: ALL }); ok(a !== b && a.length === 32); ok(uuid4() !== uuid4()); ok(randomKey(32, "hex") !== randomKey(32, "hex")); ok(Math.abs(parseInt(uuid7().replace(/-/g, "").slice(0, 12), 16) - Date.now()) < 5000); }

console.log(`${n} checks passed`);
