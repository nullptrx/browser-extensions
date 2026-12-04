import { read, writeAll, fromWallClock, offsetMinutes, isoWeek, dayOfYear, relative, guessUnit, parts, addSteps, span, dayShift, daysInMonth, batch, batchCsv, COMMON_ZONES, isZone } from "../../shared/tools/time/time.ts";
import assert from "node:assert/strict";
let n = 0; const eq = (a: unknown, b: unknown) => { assert.deepEqual(a, b); n++; };
const SH = "Asia/Shanghai", NY = "America/New_York", KTM = "Asia/Kathmandu";
const T = Date.UTC(2026, 11, 3, 10, 0, 0); // 1796292000
const ms = (s: string, z = SH, u: any = "auto") => { const r = read(s, z, u); assert.ok(r.ok, s + " " + JSON.stringify(r)); return (r as any).ms; };
eq(T, 1796292000000);
// numbers in every unit
eq(ms("1796292000"), T); eq(ms("1796292000000"), T); eq(ms("1796292000000000"), T); eq(ms("1796292000000000000"), T);
eq(ms("1796292000.5"), T + 500); eq(ms("1796292000123"), T + 123); eq(ms(" 1,796,292,000 "), T); eq(ms("-1"), -1000); eq(ms("0"), 0);
eq((read("1796292000", SH) as any).unit, "s"); eq((read("1796292000000", SH) as any).unit, "ms"); eq((read("1796292000000000", SH) as any).unit, "us"); eq((read("1796292000000000000", SH) as any).unit, "ns");
eq(ms("1796292000", SH, "ms"), 1796292000); eq(ms("12", SH, "us"), 0.012); eq(ms("1796292000123456789", SH, "ns"), 1796292000123.4568);
eq(guessUnit(11), "s"); eq(guessUnit(12), "ms");
eq((read("99999999999999999999999", SH) as any).reason, "range"); eq((read("", SH) as any).reason, "empty"); eq((read("hello", SH) as any).reason, "unknown"); eq((read("2026-13-01", SH) as any).reason, "unknown");
// dates
eq(ms("2026-12-03T10:00:00Z"), T); eq(ms("2026-12-03T10:00:00.000Z"), T); eq(ms("2026-12-03 18:00:00"), T); eq(ms("2026-12-03 18:00"), T); eq(ms("2026/12/03 18:00:00"), T);
eq(ms("2026-12-03T18:00:00+08:00"), T); eq(ms("2026-12-03T18:00:00+0800"), T); eq(ms("2026-12-03 05:00:00", NY), T); eq(ms("2026-12-03T05:00:00-05:00", SH), T);
eq(ms("2026-12-03 15:45:00", KTM), T); eq(ms("2026年12月3日 18时00分00秒"), T); eq(ms("2026年12月3日 18点"), T); eq(ms("2026年12月3日 18点30分"), T + 1800000);
eq(ms("2026年12月3日18:00"), T); eq(ms("2026-12-03 18：00：00"), T);
eq(ms("2026-12-03"), Date.UTC(2026, 11, 2, 16)); eq(ms("2026-12-03", "UTC"), Date.UTC(2026, 11, 3)); eq(ms("2026-12-03 18:00:00.250"), T + 250);
eq(ms("Thu, 03 Dec 2026 10:00:00 GMT"), T); eq(ms("2026-12-03 10:00:00 UTC"), T);
eq((read("2026-12-03 18:00", SH) as any).zoned, false); eq((read("2026-12-03T10:00Z", SH) as any).zoned, true);
// each date-only/time reading agrees with JS Date in the machine's zone
// DST: New York 2026-03-08 02:00 -> 03:00 (gap), 2026-11-01 01:30 happens twice
eq(offsetMinutes(Date.UTC(2026, 6, 1), NY), -240); eq(offsetMinutes(Date.UTC(2026, 0, 1), NY), -300); eq(offsetMinutes(T, KTM), 345); eq(offsetMinutes(T, SH), 480);
eq(ms("2026-03-08 01:59:59", NY), Date.UTC(2026, 2, 8, 6, 59, 59)); eq(ms("2026-03-08 03:00:00", NY), Date.UTC(2026, 2, 8, 7, 0, 0));
const gap = ms("2026-03-08 02:30:00", NY); assert.ok(gap === Date.UTC(2026, 2, 8, 7, 30) || gap === Date.UTC(2026, 2, 8, 6, 30), String(gap)); n++;
const twice = ms("2026-11-01 01:30:00", NY); assert.ok(twice === Date.UTC(2026, 10, 1, 5, 30) || twice === Date.UTC(2026, 10, 1, 6, 30)); n++;
// writing
const w = writeAll(T + 250, SH);
eq(w.seconds, "1796292000"); eq(w.millis, "1796292000250"); eq(w.isoUtc, "2026-12-03T10:00:00.250Z"); eq(w.isoUtc, new Date(T + 250).toISOString());
eq(w.isoZone, "2026-12-03T18:00:00.250+08:00"); eq(w.zoneTime, "2026-12-03 18:00:00.250"); eq(w.utcTime, "2026-12-03 10:00:00.250"); eq(w.http, "Thu, 03 Dec 2026 10:00:00 GMT");
eq(w.offset, 480); eq(w.weekday, 4); eq(w.week, "2026-W49"); eq(w.dayOfYear, 337);
eq(writeAll(T, NY).isoZone, "2026-12-03T05:00:00-05:00"); eq(writeAll(T, KTM).isoZone, "2026-12-03T15:45:00+05:45"); eq(writeAll(0, "UTC").isoZone, "1970-01-01T00:00:00+00:00");
eq(writeAll(-1, "UTC").isoUtc, "1969-12-31T23:59:59.999Z"); eq(writeAll(-1, "UTC").seconds, "-1"); eq(writeAll(-62198755200000, "UTC").isoUtc, new Date(-62198755200000).toISOString());
// round trip across many moments and zones
for (const z of [SH, NY, KTM, "Europe/London", "Australia/Lord_Howe", "Pacific/Apia", "UTC"]) for (let t = Date.UTC(1971, 0, 1); t < Date.UTC(2040, 0, 1); t += 86400000 * 37 + 3600000 * 5 + 61000) { const o = writeAll(t, z); const back = ms(o.isoZone, "UTC"); assert.equal(back, t, z + " " + o.isoZone); assert.equal(o.isoUtc, new Date(t).toISOString()); const p = parts(t, z); const wall = fromWallClock(p.year, p.month, p.day, p.hour, p.minute, p.second, 0, z); assert.ok(Math.abs(wall - t) <= 3600000, z + " " + o.zoneTime); }
n++;
// ISO weeks: known cases
eq(isoWeek(2021, 1, 3), { year: 2020, week: 53 }); eq(isoWeek(2024, 12, 30), { year: 2025, week: 1 }); eq(isoWeek(2026, 1, 1), { year: 2026, week: 1 }); eq(isoWeek(2027, 1, 1), { year: 2026, week: 53 });
eq(dayOfYear(2024, 12, 31), 366); eq(dayOfYear(2026, 1, 1), 1);
eq(relative(T - 3 * 86400000, T), { value: -3, unit: "day" }); eq(relative(T + 90 * 60000, T), { value: 1, unit: "hour" }); eq(relative(T + 500, T), { value: 0, unit: "second" });
// ---- calendar arithmetic ----
const at = (s: string, z = SH) => ms(s, z);
const show = (t: number, z = SH) => writeAll(t, z).zoneTime;
eq(daysInMonth(2024, 2), 29); eq(daysInMonth(2026, 2), 28); eq(daysInMonth(2100, 2), 28); eq(daysInMonth(2000, 2), 29); eq(daysInMonth(2026, 12), 31); eq(daysInMonth(2026, 4), 30);
eq(show(addSteps(at("2026-01-31 10:00:00"), 1, "month", SH)), "2026-02-28 10:00:00"); eq(show(addSteps(at("2024-01-31 10:00:00"), 1, "month", SH)), "2024-02-29 10:00:00");
eq(show(addSteps(at("2026-03-31 10:00:00"), -1, "month", SH)), "2026-02-28 10:00:00"); eq(show(addSteps(at("2026-11-30 23:59:59"), 3, "month", SH)), "2027-02-28 23:59:59");
eq(show(addSteps(at("2024-02-29 08:00:00"), 1, "year", SH)), "2025-02-28 08:00:00"); eq(show(addSteps(at("2024-02-29 08:00:00"), 4, "year", SH)), "2028-02-29 08:00:00"); eq(show(addSteps(at("2026-01-15 08:00:00"), -13, "month", SH)), "2024-12-15 08:00:00");
eq(show(addSteps(at("2026-12-28 08:00:00"), 1, "week", SH)), "2027-01-04 08:00:00"); eq(show(addSteps(at("2026-03-01 00:00:00"), -1, "day", SH)), "2026-02-28 00:00:00"); eq(show(addSteps(at("2026-12-03 18:00:00.250"), 30, "day", SH)), "2027-01-02 18:00:00.250");
eq(addSteps(T, 2, "hour", SH), T + 7200000); eq(addSteps(T, -90, "minute", SH), T - 5400000); eq(addSteps(T, 45, "second", SH), T + 45000);
// a calendar day across a daylight-saving change keeps the clock time, so it is 23 or 25 hours long
{ const a = at("2026-03-07 12:00:00", NY); const b = addSteps(a, 1, "day", NY); eq(show(b, NY), "2026-03-08 12:00:00"); eq(b - a, 23 * 3600000);
  const c = at("2026-10-31 12:00:00", NY); const d = addSteps(c, 1, "day", NY); eq(show(d, NY), "2026-11-01 12:00:00"); eq(d - c, 25 * 3600000); eq(addSteps(a, 24, "hour", NY) - a, 24 * 3600000); }
// spans
const sp = (a: string, b: string, z = SH) => { const s = span(at(a, z), at(b, z), z); return [s.negative, s.years, s.months, s.days, s.hours, s.minutes, s.seconds]; };
eq(sp("2026-01-01 00:00:00", "2026-01-01 00:00:00"), [false, 0, 0, 0, 0, 0, 0]); eq(sp("2024-02-29 00:00:00", "2026-12-03 18:30:05"), [false, 2, 9, 4, 18, 30, 5]);
eq(sp("2026-01-31 00:00:00", "2026-02-28 00:00:00"), [false, 0, 1, 0, 0, 0, 0]); eq(sp("2026-01-31 00:00:00", "2026-03-01 00:00:00"), [false, 0, 1, 1, 0, 0, 0]); eq(sp("2026-01-31 12:00:00", "2026-02-28 11:00:00"), [false, 0, 0, 27, 23, 0, 0]);
eq(sp("2026-12-03 18:00:00", "2025-12-03 18:00:01"), [true, 0, 11, 29, 23, 59, 59]); eq(sp("2000-01-01 00:00:00", "2026-12-03 00:00:00"), [false, 26, 11, 2, 0, 0, 0]); eq(sp("2026-03-07 12:00:00", "2026-03-08 12:00:00", NY), [false, 0, 0, 1, 0, 0, 0]);
// every span, added back largest part first, lands on the later moment
{ let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const z of [SH, NY, KTM, "UTC", "Australia/Lord_Howe"]) for (let k = 0; k < 400; k++) {
    const a = Math.floor(rnd() * 4e12 / 1000) * 1000 - 1e12, b = a + Math.floor(rnd() * 3e11 / 1000) * 1000; const s = span(a, b, z);
    let t = addSteps(a, s.years * 12 + s.months, "month", z); t = addSteps(t, s.days, "day", z); t += (s.hours * 3600 + s.minutes * 60 + s.seconds) * 1000;
    assert.equal(t, b, `${z} ${a} ${b} ${JSON.stringify(s)}`); assert.ok(s.months < 12 && s.days < 31 && s.hours < 26 && s.days >= 0 && s.hours >= 0, JSON.stringify(s));
  } n++; }
// day shift between zones
eq(dayShift(T, SH, "UTC"), 0); eq(dayShift(Date.UTC(2026, 11, 3, 20), SH, "UTC"), 1); eq(dayShift(Date.UTC(2026, 11, 3, 2), NY, SH), -1); eq(dayShift(Date.UTC(2026, 11, 31, 20), "Pacific/Kiritimati", "Pacific/Pago_Pago"), 1); eq(dayShift(Date.UTC(2026, 11, 31, 10, 30), "Pacific/Kiritimati", "Pacific/Pago_Pago"), 2);
for (const z of COMMON_ZONES) assert.ok(isZone(z), z); n++;
// batch
{ const rows = batch("1796292000\n\n  2026-12-03 18:00:00  \r\nnot a date\n1796292000123\n", SH, "auto", "iso");
  eq(rows.map((r) => [r.line, r.ok, r.output]), [[1, true, "2026-12-03T18:00:00+08:00"], [3, true, "2026-12-03T18:00:00+08:00"], [4, false, ""], [5, true, "2026-12-03T18:00:00.123+08:00"]]);
  eq(batch("1796292000", NY, "auto", "local")[0].output, "2026-12-03 05:00:00"); eq(batch("2026-12-03 18:00:00", SH, "auto", "s")[0].output, "1796292000"); eq(batch("2026-12-03T10:00:00Z", NY, "auto", "ms")[0].output, "1796292000000"); eq(batch("1796292000", SH, "ms", "s")[0].output, "1796292");
  eq(batchCsv([{ line: 1, input: "Thu, 03 Dec 2026 10:00:00 GMT", ok: true, output: "1796292000" }, { line: 2, input: 'a "b"', ok: false, output: "" }], ["Input", "Result"]), 'Input,Result\r\n"Thu, 03 Dec 2026 10:00:00 GMT",1796292000\r\n"a ""b""",\r\n'); eq(batch("", SH, "auto", "s"), []); }
console.log(n, "checks passed");
