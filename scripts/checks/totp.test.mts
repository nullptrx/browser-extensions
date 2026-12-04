// Checks toolbelt/src/tools/totp/totp.ts against the published test vectors (RFC 4648 Base32,
// RFC 4226 HOTP, RFC 6238 TOTP) and against Python's own hmac module for random secrets.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  STANDARD, base32Decode, base32Encode, fromUri, grouped, hotp, newSecret, secondsLeft, stepAt, toUri, totp, verify, type Algorithm, type Digits,
} from "../../toolbelt/src/tools/totp/totp.ts";

let n = 0;
const eq = (a: unknown, b: unknown, why?: string) => { if (why === undefined) assert.deepEqual(a, b); else assert.deepEqual(a, b, why); n++; };
const ok = (v: boolean, why = "") => { assert.ok(v, why); n++; };
const bytes = (s: string) => new TextEncoder().encode(s);

// Base32, RFC 4648 section 10.
const B32: [string, string][] = [["", ""], ["f", "MY======"], ["fo", "MZXQ===="], ["foo", "MZXW6==="], ["foob", "MZXW6YQ="], ["fooba", "MZXW6YTB"], ["foobar", "MZXW6YTBOI======"]];
for (const [plain, coded] of B32) {
  eq(base32Encode(bytes(plain), true), coded);
  eq(base32Encode(bytes(plain)), coded.replace(/=/g, ""));
  if (plain) {
    eq(base32Decode(coded), bytes(plain));
    eq(base32Decode(coded.replace(/=/g, "").toLowerCase()), bytes(plain), "lower case, no padding");
  }
}
eq(base32Decode("mzxw 6ytb-oi"), bytes("foobar"), "spaces and dashes");
for (const bad of ["", "   ", "MZXW1", "MZXW8YTB", "M", "MZX", "MZXW6Y"]) eq(base32Decode(bad), null, bad);
eq(grouped("JBSWY3DPEHPK3PXP"), "JBSW Y3DP EHPK 3PXP");
eq(grouped("ABCDE"), "ABCD E");
for (let i = 0; i < 50; i++) {
  const s = newSecret();
  ok(/^[A-Z2-7]{32}$/.test(s), s);
  eq(base32Decode(s)!.length, 20);
  eq(base32Encode(base32Decode(s)!), s);
}
ok(newSecret() !== newSecret());
eq(newSecret(10).length, 16);

// HOTP, RFC 4226 appendix D.
const HOTP = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
for (let c = 0; c < HOTP.length; c++) eq(await hotp(bytes("12345678901234567890"), c), HOTP[c], `hotp ${c}`);

// TOTP, RFC 6238 appendix B (8 digits, 30-second steps, a seed of the hash's own length).
const SEEDS: Record<Algorithm, Uint8Array> = {
  SHA1: bytes("12345678901234567890"),
  SHA256: bytes("12345678901234567890123456789012"),
  SHA512: bytes("1234567890123456789012345678901234567890123456789012345678901234"),
};
const RFC6238: [number, string, string, string][] = [
  [59, "94287082", "46119246", "90693936"],
  [1111111109, "07081804", "68084774", "25091201"],
  [1111111111, "14050471", "67062674", "99943326"],
  [1234567890, "89005924", "91819424", "93441116"],
  [2000000000, "69279037", "90698825", "38618901"],
  [20000000000, "65353130", "77737706", "47863826"],
];
for (const [t, sha1, sha256, sha512] of RFC6238) {
  for (const [alg, want] of [["SHA1", sha1], ["SHA256", sha256], ["SHA512", sha512]] as [Algorithm, string][])
    eq(await totp(SEEDS[alg], t * 1000, { algorithm: alg, digits: 8, period: 30 }), want, `${alg} at ${t}`);
}
eq(stepAt(59_000, 30), 1);
eq(stepAt(60_000, 30), 2);
eq(secondsLeft(59_000, 30), 1);
eq(secondsLeft(60_000, 30), 30);
eq(secondsLeft(60_500, 30), 30);
eq(secondsLeft(89_999, 30), 1);

// Against Python's hmac, for random secrets, every algorithm, digit count and period, and a counter past 2^32.
const cases: { key: string; ms: number; alg: Algorithm; digits: Digits; period: number }[] = [];
for (let i = 0; i < 60; i++) {
  const alg = (["SHA1", "SHA256", "SHA512"] as Algorithm[])[i % 3];
  cases.push({ key: newSecret(10 + (i % 4) * 10), ms: Math.floor(Math.random() * 4e12), alg, digits: ([6, 7, 8] as Digits[])[i % 3], period: i % 2 ? 60 : 30 });
}
cases.push({ key: newSecret(), ms: 2 ** 33 * 30_000 + 12_345, alg: "SHA1", digits: 6, period: 30 });
const py = `
import sys, json, hmac, hashlib, base64, struct
out = []
for c in json.load(sys.stdin):
    key = base64.b32decode(c["key"] + "=" * (-len(c["key"]) % 8))
    counter = (c["ms"] // 1000) // c["period"]
    mac = hmac.new(key, struct.pack(">Q", counter), {"SHA1": hashlib.sha1, "SHA256": hashlib.sha256, "SHA512": hashlib.sha512}[c["alg"]]).digest()
    o = mac[-1] & 15
    code = (struct.unpack(">I", mac[o:o + 4])[0] & 0x7fffffff) % 10 ** c["digits"]
    out.append(str(code).zfill(c["digits"]))
print(json.dumps(out))`;
const want = JSON.parse(execFileSync("python3", ["-I", "-c", py], { input: JSON.stringify(cases) }).toString()) as string[];
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  eq(await totp(base32Decode(c.key)!, c.ms, { algorithm: c.alg, digits: c.digits, period: c.period }), want[i], JSON.stringify(c));
}

// verify: which step a code belongs to.
{
  const key = base32Decode("JBSWY3DPEHPK3PXP")!;
  const now = 1_700_000_015_000;
  const at = async (d: number) => totp(key, now + d * 30_000, STANDARD);
  eq(await verify(key, await at(0), now, STANDARD), 0);
  eq(await verify(key, await at(-1), now, STANDARD), -1);
  eq(await verify(key, await at(1), now, STANDARD), 1);
  eq(await verify(key, await at(-2), now, STANDARD), -2);
  eq(await verify(key, await at(2), now, STANDARD), 2);
  const far = await at(-5);
  if (![await at(0), await at(-1), await at(1), await at(-2), await at(2)].includes(far)) eq(await verify(key, far, now, STANDARD), null);
  eq(await verify(key, await at(-2), now, STANDARD, 1), null, "outside a reach of 1");
  const code = await at(0);
  eq(await verify(key, ` ${code.slice(0, 3)} ${code.slice(3)} `, now, STANDARD), 0, "spaces inside");
  eq(await verify(key, code.slice(1), now, STANDARD), null, "too short");
  eq(await verify(key, "abcdef", now, STANDARD), null);
  // In the first step after 1970 there is no step before it to try.
  eq(await verify(key, await totp(key, 10_000, STANDARD), 10_000, STANDARD), 0);
}

// otpauth:// addresses.
{
  const a = { secret: "JBSWY3DPEHPK3PXP", issuer: "2140 Studio", account: "su@example.com", ...STANDARD };
  const uri = toUri(a);
  eq(uri, "otpauth://totp/2140%20Studio:su%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=2140%20Studio");
  const back = fromUri(uri);
  ok(back.ok);
  if (back.ok) { eq(back.account, a); eq(back.unusual, []); }
  const odd = toUri({ ...a, issuer: "", algorithm: "SHA256", digits: 8, period: 60, secret: "jbsw y3dp ehpk 3pxp" });
  eq(odd, "otpauth://totp/su%40example.com?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256&digits=8&period=60");
  const r = fromUri(odd);
  ok(r.ok);
  if (r.ok) eq(r.account, { secret: "JBSWY3DPEHPK3PXP", issuer: "", account: "su@example.com", algorithm: "SHA256", digits: 8, period: 60 });
  // The issuer from the label when there is no issuer parameter; "+" and lower-case names.
  const g = fromUri("otpauth://totp/ACME%20Co:john.doe@email.com?SECRET=hxdmvjecjjwsrb3hwizr4ifugftmxboz&algorithm=sha1&digits=6&period=30");
  ok(g.ok);
  if (g.ok) { eq(g.account.issuer, "ACME Co"); eq(g.account.account, "john.doe@email.com"); eq(g.account.secret, "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ"); }
  const plus = fromUri("otpauth://totp/Big+Co:me?secret=JBSWY3DPEHPK3PXP");
  ok(plus.ok && plus.account.issuer === "Big Co");
  const weird = fromUri("otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&algorithm=MD5&digits=10&period=0");
  ok(weird.ok);
  if (weird.ok) { eq(weird.unusual, ["algorithm=MD5", "digits=10", "period=0"]); eq([weird.account.algorithm, weird.account.digits, weird.account.period], ["SHA1", 6, 30]); }
  eq(fromUri("otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP&counter=1"), { ok: false, problem: "hotp" });
  eq(fromUri("https://example.com"), { ok: false, problem: "notOtpauth" });
  eq(fromUri("otpauth://totp/x?issuer=a"), { ok: false, problem: "noSecret" });
  eq(fromUri("otpauth://totp/x?secret=not-base32!"), { ok: false, problem: "badSecret" });
  eq(toUri({ ...a, issuer: "", account: "" }), "otpauth://totp/TOTP?secret=JBSWY3DPEHPK3PXP", "no label at all");
  eq(toUri({ ...a, issuer: "Only", account: "" }), "otpauth://totp/Only:?secret=JBSWY3DPEHPK3PXP&issuer=Only");
  const unicode = toUri({ ...a, issuer: "示例", account: "张三" });
  const u = fromUri(unicode);
  ok(u.ok && u.account.issuer === "示例" && u.account.account === "张三", unicode);
  const colon = fromUri(toUri({ ...a, issuer: "A:B", account: "c" }));
  ok(colon.ok && colon.account.issuer === "A:B", "an issuer with a colon survives through the issuer parameter");
}

console.log(`${n} checks passed`);
