// Checks toolbelt/src/tools/radix/radix.ts.
import assert from "node:assert/strict";
import { asSigned, bits, format, fractionDigits, group, groupSize, hasFraction, intDigits, narrowest, parseNumber, toBigInt, validBase } from "../../toolbelt/src/tools/radix/radix.ts";

let n = 0;
const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const val = (s: string, base: number, auto = true) => { const r = parseNumber(s, base, auto); if (!r.ok) assert.fail(`${s} in ${base}: ${JSON.stringify(r)}`); return r; };
const int = (s: string, base: number, auto = true) => toBigInt(val(s, base, auto).value);
const out = (s: string, from: number, to: number, o = {}) => format(val(s, from).value, to, o).text;

// whole numbers in the common bases
eq(int("255", 10), 255n); eq(int("ff", 16), 255n); eq(int("FF", 16), 255n); eq(int("377", 8), 255n); eq(int("11111111", 2), 255n); eq(int("73", 36), 255n); eq(int("zz", 36), 1295n);
eq(int("0", 10), 0n); eq(int("000", 2), 0n); eq(int("-255", 10), -255n); eq(int("+255", 10), 255n); eq(int("−12", 10), -12n);
eq(val("-0", 10).value.negative, false); eq(val("-0.0", 10).value.negative, false);
// separators
eq(int("1_000_000", 10), 1000000n); eq(int("1,000,000", 10), 1000000n); eq(int(" 1111 0000 ", 2), 240n); eq(int("ff_ff", 16), 65535n); eq(int("1，000", 10), 1000n);
// prefixes
eq(int("0xff", 10), 255n); eq(val("0xff", 10).base, 16); eq(val("0xff", 10).prefix, "0x"); eq(int("0XFF", 10), 255n); eq(int("0b1010", 10), 10n); eq(int("0o17", 10), 15n); eq(int("-0x10", 10), -16n);
eq(int("0b11", 16), 0xb11n); eq(val("0b11", 16).base, 16); eq(val("0b11", 16).prefix, undefined);   // B is a hex digit
eq(int("0b11", 12), 0xb11n - 0xb11n + BigInt(11 * 144 + 12 + 1));                                      // base 12 has the digit b too
eq(int("0x1f", 16), 31n); eq(int("0x1f", 16, false), 31n); eq(int("0b101", 2, false), 5n); eq(int("0o17", 8, false), 15n);
eq(parseNumber("0xff", 10, false), { ok: false, reason: "digit", char: "x", base: 10 });
eq(int("0x10", 36), BigInt(36 * 36 * 33 + 36));                                                        // x is a digit in base 36
eq(parseNumber("0x", 10), { ok: false, reason: "format" }); eq(parseNumber("0b", 10), { ok: false, reason: "format" });
// errors
eq(parseNumber("", 10), { ok: false, reason: "empty" }); eq(parseNumber("  _ ", 10), { ok: false, reason: "empty" }); eq(parseNumber("-", 10), { ok: false, reason: "empty" });
eq(parseNumber("12a", 10), { ok: false, reason: "digit", char: "a", base: 10 }); eq(parseNumber("102", 2), { ok: false, reason: "digit", char: "2", base: 2 });
eq(parseNumber("8", 8), { ok: false, reason: "digit", char: "8", base: 8 }); eq(parseNumber("fg", 16), { ok: false, reason: "digit", char: "g", base: 16 });
eq(parseNumber("0b12", 10), { ok: false, reason: "digit", char: "2", base: 2 }); eq(parseNumber("1.2.3", 10), { ok: false, reason: "format" });
eq(parseNumber("1-2", 10), { ok: false, reason: "format" }); eq(parseNumber("12 😀", 10), { ok: false, reason: "digit", char: "😀", base: 10 }); eq(parseNumber("1é", 16), { ok: false, reason: "digit", char: "é", base: 16 });
eq(parseNumber(".", 10), { ok: false, reason: "format" });
// very large numbers stay exact
const big = "123456789012345678901234567890123456789012345678901234567890";
eq(out(big, 10, 10), big); eq(out(out(big, 10, 16), 16, 10), big); eq(out(out(big, 10, 2), 2, 10), big); eq(out(out(big, 10, 36), 36, 10), big); eq(out(out(big, 10, 7), 7, 10), big);
eq(out("ffffffffffffffffffffffffffffffff", 16, 10), "340282366920938463463374607431768211455");
for (let b = 2; b <= 36; b++) eq(out(out("-987654321987654321", 10, b), b, 10), "-987654321987654321");
eq(intDigits(-255n, 16), "ff");
// case and grouping
eq(out("255", 10, 16), "ff"); eq(out("255", 10, 16, { upper: true }), "FF"); eq(out("65535", 10, 2, { grouped: true }), "1111 1111 1111 1111"); eq(out("1000000", 10, 10, { grouped: true }), "1 000 000");
eq(out("-1000000", 10, 10, { grouped: true }), "-1 000 000"); eq(out("4095", 10, 16, { grouped: true, upper: true }), "FFF"); eq(out("65536", 10, 16, { grouped: true }), "1 0000"); eq(out("511", 10, 8, { grouped: true }), "777");
eq(out("4096", 10, 8, { grouped: true }), "10 000"); eq(format(val("65535", 10).value, 2, { grouped: true }).plain, "1111111111111111");
eq(group("1234567", 3), "1 234 567"); eq(group("1234567", 3, false), "123 456 7"); eq(group("12", 3), "12"); eq(group("123456", 3, true, ","), "123,456"); eq(group("abc", 0), "abc");
eq([groupSize(2), groupSize(16), groupSize(10), groupSize(8), groupSize(36)], [4, 4, 3, 3, 3]);
// fractions
eq(hasFraction(val("1.5", 10).value), true); eq(hasFraction(val("1.0", 10).value), false); eq(hasFraction(val("15", 10).value), false);
eq(out("0.5", 10, 2), "0.1"); eq(out("0.75", 10, 2), "0.11"); eq(out("10.625", 10, 2), "1010.101"); eq(out("0.1", 2, 10), "0.5"); eq(out("ff.8", 16, 10), "255.5"); eq(out(".5", 10, 16), "0.8"); eq(out("5.", 10, 2), "101");
eq(out("-0.5", 10, 2), "-0.1"); eq(out("0.1", 3, 10, { fractionMax: 10 }), "0.3333333333"); eq(out("0.z", 36, 10, { fractionMax: 40 }), "0.97" + "2".repeat(38));
eq(format(val("0.5", 10).value, 2).fraction, { digits: "1", state: "exact" });
eq(format(val("0.1", 10).value, 2, { fractionMax: 32 }).fraction, { digits: "00011", state: "repeats", repeatFrom: 1 });
eq(out("0.1", 10, 2, { fractionMax: 32 }), "0.0" + "0011".repeat(7) + "001"); eq(out("0.1", 10, 2, { fractionMax: 3 }), "0.000");
eq(format(val("0.1", 10).value, 2, { fractionMax: 4 }).fraction, { digits: "0001", state: "cut" });
eq(format(val("0.1", 10).value, 2, { fractionMax: 5 }).fraction, { digits: "00011", state: "repeats", repeatFrom: 1 });
eq(format(val("0.1", 3).value, 10, { fractionMax: 8 }).fraction, { digits: "3", state: "repeats", repeatFrom: 0 });
eq(fractionDigits(1n, 7n, 10, 20), { digits: "142857", state: "repeats", repeatFrom: 0 }); eq(fractionDigits(1n, 6n, 10, 20), { digits: "16", state: "repeats", repeatFrom: 1 });
eq(fractionDigits(1n, 7n, 10, 3), { digits: "142", state: "cut" }); eq(fractionDigits(0n, 1n, 10, 5), { digits: "", state: "exact" }); eq(fractionDigits(1n, 8n, 2, 3), { digits: "001", state: "exact" });
eq(fractionDigits(1n, 3n, 10, 0), { digits: "", state: "cut" });
eq(out("3.14159", 10, 16, { fractionMax: 6, upper: true }), "3.243F3E"); eq(out("0.123456", 10, 10, { grouped: true }), "0.123 456"); eq(out("0.2", 10, 2, { grouped: true, fractionMax: 10 }), "0.0011 0011 00");
// fixed widths
eq(bits(255n, 8), { width: 8, fits: true, fitsUnsigned: true, fitsSigned: false, pattern: 255n, unsigned: 255n, signed: -1n, bin: "11111111", hex: "ff" });
eq(bits(-1n, 8), { width: 8, fits: true, fitsUnsigned: false, fitsSigned: true, pattern: 255n, unsigned: 255n, signed: -1n, bin: "11111111", hex: "ff" });
eq(bits(127n, 8).fitsSigned, true); eq(bits(128n, 8).fitsSigned, false); eq(bits(-128n, 8).fitsSigned, true); eq(bits(-129n, 8).fits, false); eq(bits(256n, 8).fits, false);
eq(bits(256n, 8).bin, "00000000"); eq(bits(-129n, 8).signed, 127n); eq(bits(0n, 16).hex, "0000"); eq(bits(-2n, 16).hex, "fffe"); eq(bits(-1n, 32).unsigned, 4294967295n);
eq(bits(-1n, 64).unsigned, 18446744073709551615n); eq(bits(-(2n ** 63n), 64).hex, "8000000000000000"); eq(bits(2n ** 63n, 64).signed, -(2n ** 63n)); eq(bits(2n ** 64n, 64).fits, false);
eq(bits(2n ** 64n - 1n, 64).fitsUnsigned, true); eq(bits(5n, 8).bin, "00000101"); eq(bits(-5n, 8).bin, "11111011"); eq(bits(40000n, 16).signed, -25536n);
eq(asSigned(0xffn, 8), -1n); eq(asSigned(0x7fn, 8), 127n); eq(asSigned(0x80n, 8), -128n); eq(asSigned(0xffffn, 16), -1n); eq(asSigned(0xffn, 16), 255n); eq(asSigned(0x1ffn, 8), -1n); eq(asSigned(-1n, 8), -1n);
eq([narrowest(0n), narrowest(255n), narrowest(-128n), narrowest(256n), narrowest(-129n), narrowest(70000n), narrowest(2n ** 32n), narrowest(2n ** 64n - 1n), narrowest(2n ** 64n), narrowest(-(2n ** 63n) - 1n)], [8, 8, 8, 16, 16, 32, 64, 64, undefined, undefined]);
eq([validBase(2), validBase(36), validBase(1), validBase(37), validBase(2.5), validBase(NaN)], [true, true, false, false, false, false]);

console.log(`${n} checks passed`);
