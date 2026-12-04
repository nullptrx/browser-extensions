"use client";

import { useDeferredValue, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import type { Locale } from "../../i18n";
import { Field, Segmented } from "../controls";
import { card, download, errorText, mainBtn, mono, pillBtn, textInput, useCopy } from "../ui";
import { usePref } from "../usePref";
import { TABS, ui, type Tab } from "./strings";
import {
  BATCH_FORMATS, COMMON_ZONES, STEPS, addSteps, batch, batchCsv, dayShift, isZone, offsetText, read, relative, span, writeAll,
  type BatchFormat, type Reading, type Step, type Unit,
} from "./time";

type UnitChoice = Unit | "auto";
const UNIT_CHOICES: UnitChoice[] = ["auto", "s", "ms", "us", "ns"];
const DEFAULT_ZONES = ["UTC", "America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Shanghai", "Asia/Tokyo"];
const MAX_ROWS = 500;

type T = (typeof ui)[Locale];
/** What every tab needs: the chosen zone and unit, the clock, and the controls to change them. */
type Shared = {
  t: T;
  locale: Locale;
  zone: string;
  deviceZone: string;
  unit: UnitChoice;
  now: number | null;
  zoneField: ReactNode;
  unitField: ReactNode;
  copied: string | null;
  copy: (text: string, id?: string) => void;
};

const grid = "grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]";
const inputClass = `${textInput} font-mono text-[15px]`;

/** A box that takes a timestamp or a date; empty means the current second. */
function useMoment(text: string, s: Shared): { reading: Reading; live: boolean; ms: number | null } {
  const reading = useMemo(() => read(text, s.zone, s.unit), [text, s.zone, s.unit]);
  const live = !text.trim();
  return { reading, live, ms: reading.ok ? reading.ms : live && s.now !== null ? Math.floor(s.now / 1000) * 1000 : null };
}

function MomentInput({ label, value, onChange, s, bad }: { label: string; value: string; onChange: (v: string) => void; s: Shared; bad: boolean }) {
  return (
    <Field label={label} note={bad ? <span className={errorText}>{s.t.unreadMoment}</span> : s.t.emptyNow}>
      <div className="flex gap-2">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={s.t.placeholder}
          aria-label={label}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          className={inputClass}
        />
        <button type="button" onClick={() => onChange(String(Math.floor(Date.now() / 1000)))} className={pillBtn}>
          {s.t.now}
        </button>
      </div>
    </Field>
  );
}

function Rows({ rows, s }: { rows: [id: string, label: string, value: string][]; s: Shared }) {
  return (
    <dl className="flex flex-col divide-y divide-[var(--line)]">
      {rows.map(([id, label, value]) => (
        <div key={id} className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <dt className="text-[12px] text-[var(--muted)]">{label}</dt>
            <dd className={`${mono} mt-0.5 whitespace-pre-wrap break-all text-[14px]`}>{value}</dd>
          </div>
          <button type="button" onClick={() => s.copy(value.replace(/ {2}.*$/, ""), id)} className={pillBtn} aria-label={`${s.t.copy}: ${label}`}>
            {s.copied === id ? s.t.copied : s.t.copy}
          </button>
        </div>
      ))}
    </dl>
  );
}

/* ---------- Convert ---------- */

function Convert({ s }: { s: Shared }) {
  const { t, zone, now, locale } = s;
  const [text, setText] = useState("");
  const { reading, live, ms: moment } = useMoment(text, s);
  const out = useMemo(() => (moment === null ? null : writeAll(moment, zone)), [moment, zone]);

  const rel = useMemo(() => {
    if (moment === null || now === null) return "";
    const r = relative(moment, now);
    return new Intl.RelativeTimeFormat(locale === "zh" ? "zh-CN" : "en", { numeric: "auto" }).format(r.value, r.unit);
  }, [moment, now, locale]);

  const rows: [string, string, string][] = out
    ? [
        ["seconds", t.rows.seconds, out.seconds],
        ["millis", t.rows.millis, out.millis],
        ["zoneTime", t.rows.zoneTime(zone), `${out.zoneTime}  ${t.weekdays[out.weekday - 1]}  UTC${offsetText(out.offset)}`],
        ["utcTime", t.rows.utcTime, out.utcTime],
        ["isoZone", t.rows.isoZone, out.isoZone],
        ["isoUtc", t.rows.isoUtc, out.isoUtc],
        ...(out.http ? [["http", t.rows.http, out.http] as [string, string, string]] : []),
        ...(live ? [] : [["relative", t.rows.relative, rel] as [string, string, string]]),
        ["week", t.rows.week, `${out.week}, ${t.day(out.dayOfYear)}`],
      ]
    : [];

  const note = live
    ? t.live
    : reading.ok
      ? reading.kind === "number"
        ? t.readNumber(t.unitNames[reading.unit], reading.guessed)
        : reading.zoned
          ? t.readZoned
          : t.readLocal(zone)
      : reading.reason === "range"
        ? t.bad.range
        : t.bad.unknown;

  return (
    <div className={grid}>
      <section className={`${card} flex flex-col gap-5 self-start p-5`} aria-label={t.input}>
        <Field label={t.input} note={<span className={!live && !reading.ok ? errorText : undefined}>{note}</span>}>
          <div className="flex gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t.placeholder}
              aria-label={t.input}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              className={inputClass}
            />
            <button type="button" onClick={() => setText(String(Math.floor(Date.now() / 1000)))} className={pillBtn}>
              {t.now}
            </button>
            <button type="button" onClick={() => setText("")} disabled={!text} className={pillBtn}>
              {t.clear}
            </button>
          </div>
        </Field>
        {s.unitField}
        {s.zoneField}
        <p className="text-[12px] text-[var(--muted)]">{t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col p-2`} aria-label={t.results} aria-live={live ? "off" : "polite"}>
        {rows.length === 0 ? <p className="p-4 text-[14px] text-[var(--muted)]">{live ? "…" : note}</p> : <Rows rows={rows} s={s} />}
      </section>
    </div>
  );
}

/* ---------- Batch ---------- */

function Batch({ s }: { s: Shared }) {
  const { t, zone, unit } = s;
  const [text, setText] = useState("");
  const [format, setFormat] = usePref<BatchFormat>("timestamp", "batchFormat", "local", BATCH_FORMATS);
  const source = useDeferredValue(text);
  const rows = useMemo(() => batch(source, zone, unit, format), [source, zone, unit, format]);
  const bad = rows.filter((r) => !r.ok).length;

  return (
    <div className={grid}>
      <section className={`${card} flex flex-col gap-5 self-start p-5`} aria-label={t.batchInput}>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-auto text-[13px] font-medium">{t.batchInput}</span>
            <button type="button" onClick={() => setText(t.batchPlaceholder + "\nnot a date")} className={pillBtn}>
              {t.example}
            </button>
            <button type="button" onClick={() => setText("")} disabled={!text} className={pillBtn}>
              {t.clear}
            </button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.batchPlaceholder}
            aria-label={t.batchInput}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={9}
            className={`${textInput} ${mono} min-h-[200px] resize-y whitespace-pre`}
          />
        </div>
        <Field label={t.format}>
          <Segmented label={t.format} value={format} options={BATCH_FORMATS.map((f) => [f, t.formats[f]])} onChange={setFormat} />
        </Field>
        {s.unitField}
        {s.zoneField}
        <p className="text-[12px] text-[var(--muted)]">{t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col gap-4 self-start p-5`} aria-label={t.results}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[15px] font-semibold">{t.results}</h2>
          {rows.length > 0 && (
            <span className={`text-[13px] ${bad ? errorText : "text-[var(--muted)]"}`} role="status">
              {t.batchSummary(rows.length - bad, bad)}
            </span>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="text-[14px] text-[var(--muted)]">{t.batchEmpty}</p>
        ) : (
          <ol className="flex max-h-[60dvh] flex-col divide-y divide-[var(--line)] overflow-y-auto rounded-2xl border border-[var(--line)]">
            {rows.slice(0, MAX_ROWS).map((r) => (
              <li key={r.line} className="flex flex-col gap-x-4 gap-y-0.5 px-3 py-2 sm:flex-row sm:items-baseline">
                <span className={`${mono} min-w-0 break-all text-[12px] text-[var(--muted)] sm:w-[42%] sm:flex-none`} title={t.lineNo(r.line)}>
                  {r.input}
                </span>
                {r.ok ? (
                  <span className={`${mono} min-w-0 break-all text-[14px]`}>{r.output}</span>
                ) : (
                  <span className={`text-[13px] ${errorText}`}>
                    {t.lineNo(r.line)}: {t.unreadable}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        {rows.length > MAX_ROWS && <p className="text-[12px] text-[var(--muted)]">{t.batchCut(MAX_ROWS)}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => s.copy(rows.map((r) => r.output).join("\n"), "batch")} disabled={!rows.length} className={mainBtn}>
            {s.copied === "batch" ? t.copied : t.copyAll}
          </button>
          <button type="button" onClick={() => download("﻿" + batchCsv(rows, t.csvHead), "timestamps.csv", "text/csv")} disabled={!rows.length} className={pillBtn}>
            {t.csv}
          </button>
        </div>
      </section>
    </div>
  );
}

/* ---------- Calculate ---------- */

function Calculate({ s }: { s: Shared }) {
  const { t, zone, locale } = s;
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");
  const [startText, setStartText] = useState("");
  const [amountText, setAmountText] = useState("1");
  const [sign, setSign] = usePref<"add" | "subtract">("timestamp", "sign", "add", ["add", "subtract"]);
  const [step, setStep] = usePref<Step>("timestamp", "step", "day", STEPS);
  const from = useMoment(fromText, s);
  const to = useMoment(toText, s);
  const start = useMoment(startText, s);

  const between = useMemo(() => (from.ms === null || to.ms === null ? null : { ms: to.ms - from.ms, parts: span(from.ms, to.ms, zone) }), [from.ms, to.ms, zone]);
  const number = (n: number) => n.toLocaleString(locale === "zh" ? "zh-CN" : "en", { maximumFractionDigits: 2 });
  const plain = (n: number) => String(Math.round(n * 100) / 100);
  const abs = between ? Math.abs(between.ms) : 0;
  const totals: [string, string, number][] = [
    ["days", t.totals.days, abs / 86400000],
    ["hours", t.totals.hours, abs / 3600000],
    ["minutes", t.totals.minutes, abs / 60000],
    ["seconds", t.totals.seconds, abs / 1000],
  ];

  const amount = /^\d{1,7}$/.test(amountText.trim()) ? Number(amountText.trim()) : null;
  const moved = useMemo(() => {
    if (start.ms === null || amount === null) return null;
    const ms = addSteps(start.ms, sign === "add" ? amount : -amount, step, zone);
    return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? writeAll(ms, zone) : null;
  }, [start.ms, amount, sign, step, zone]);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <section className={`${card} flex min-w-0 flex-col gap-5 self-start p-5`} aria-label={t.diffTitle}>
          <h2 className="text-[15px] font-semibold">{t.diffTitle}</h2>
          <MomentInput label={t.from} value={fromText} onChange={setFromText} s={s} bad={!from.live && !from.reading.ok} />
          <MomentInput label={t.to} value={toText} onChange={setToText} s={s} bad={!to.live && !to.reading.ok} />
          {between && (
            <div className="flex flex-col gap-3" role="status" aria-live="polite">
              <div className="flex flex-col gap-1">
                <span className="text-[12px] text-[var(--muted)]">{t.onCalendar}</span>
                <span className="text-[17px] font-semibold leading-snug">{t.spanText(between.parts)}</span>
                {between.parts.negative && <span className="text-[13px] text-[var(--muted)]">{t.backwards}</span>}
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[12px] text-[var(--muted)]">{t.inTotal}</span>
                <dl className="grid grid-cols-2 gap-2">
                  {totals.map(([id, label, value]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => s.copy(plain(value), "total-" + id)}
                      title={t.copy}
                      className="flex min-w-0 flex-col rounded-2xl border border-[var(--line)] px-3 py-2 text-left hover:border-[var(--muted)]"
                    >
                      <dd className={`${mono} break-all text-[15px]`}>{number(value)}</dd>
                      <dt className="text-[12px] text-[var(--muted)]">{s.copied === "total-" + id ? t.copied : label}</dt>
                    </button>
                  ))}
                </dl>
              </div>
            </div>
          )}
        </section>

        <section className={`${card} flex min-w-0 flex-col gap-5 self-start p-5`} aria-label={t.addTitle}>
          <h2 className="text-[15px] font-semibold">{t.addTitle}</h2>
          <MomentInput label={t.start} value={startText} onChange={setStartText} s={s} bad={!start.live && !start.reading.ok} />
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-[150px]">
              <Segmented label={t.sign} value={sign} options={(["add", "subtract"] as const).map((v) => [v, t.signs[v]])} onChange={setSign} />
            </div>
            <input
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              inputMode="numeric"
              aria-label={t.amount}
              className={`${inputClass} w-[96px] flex-none ${amount === null ? "border-red-500" : ""}`}
            />
            <select value={step} onChange={(e) => setStep(e.target.value as Step)} aria-label={t.step} className={`${textInput} w-auto min-w-[104px] flex-1 appearance-auto`}>
              {STEPS.map((v) => (
                <option key={v} value={v}>
                  {t.steps[v]}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.addNote}</p>
          {moved && (
            <div className="-mx-3 -mb-3" role="status" aria-live="polite">
              <Rows
                s={s}
                rows={[
                  ["m-zone", t.rows.zoneTime(zone), `${moved.zoneTime}  ${t.weekdays[moved.weekday - 1]}  UTC${offsetText(moved.offset)}`],
                  ["m-seconds", t.rows.seconds, moved.seconds],
                  ["m-millis", t.rows.millis, moved.millis],
                  ["m-iso", t.rows.isoZone, moved.isoZone],
                ]}
              />
            </div>
          )}
        </section>
      </div>
      <section className={`${card} flex flex-col gap-5 p-5 sm:flex-row sm:items-start`}>
        <div className="min-w-0 flex-1">{s.zoneField}</div>
        <div className="min-w-0 flex-1">{s.unitField}</div>
      </section>
    </div>
  );
}

/* ---------- Time zones ---------- */

function Zones({ s, all }: { s: Shared; all: string[] }) {
  const { t, zone, deviceZone } = s;
  const listId = useId();
  const [text, setText] = useState("");
  const [saved, setSaved] = usePref<string[]>("timestamp", "zones", DEFAULT_ZONES);
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);
  const { reading, live, ms } = useMoment(text, s);

  const shown = useMemo(() => [deviceZone, ...saved.filter((z, i) => z !== deviceZone && saved.indexOf(z) === i && isZone(z))], [saved, deviceZone]);
  const choices = all.length ? all : COMMON_ZONES;

  function add() {
    const q = query.trim().toLowerCase().replace(/\s+/g, "_");
    if (!q) return;
    const found =
      choices.find((z) => z.toLowerCase() === q) ??
      choices.find((z) => z.toLowerCase().split("/").pop() === q) ??
      choices.find((z) => z.toLowerCase().includes(q)) ??
      (isZone(query.trim()) ? query.trim() : undefined);
    if (!found) return setMissing(true);
    setMissing(false);
    setQuery("");
    if (!shown.includes(found)) setSaved([...saved, found]);
  }

  return (
    <div className={grid}>
      <section className={`${card} flex flex-col gap-5 self-start p-5`} aria-label={t.moment}>
        <MomentInput label={t.moment} value={text} onChange={setText} s={s} bad={!live && !reading.ok} />
        <Field label={t.addZone} note={missing ? <span className={errorText}>{t.noSuchZone}</span> : undefined}>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMissing(false);
              }}
              list={listId}
              placeholder={t.addPlaceholder}
              aria-label={t.addZone}
              spellCheck={false}
              autoComplete="off"
              className={textInput}
            />
            <datalist id={listId}>
              {choices.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
            <button type="submit" disabled={!query.trim()} className={pillBtn}>
              {t.add}
            </button>
          </form>
        </Field>
        {s.zoneField}
        <p className="text-[12px] text-[var(--muted)]">{t.local}</p>
      </section>

      <section className={`${card} flex min-w-0 flex-col p-2`} aria-label={t.zonesTitle} aria-live={live ? "off" : "polite"}>
        {ms === null ? (
          <p className="p-4 text-[14px] text-[var(--muted)]">{live ? "…" : t.unreadMoment}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--line)]">
            {shown.map((z) => {
              const w = writeAll(ms, z);
              const shift = t.shift(dayShift(ms, z, zone));
              return (
                <li key={z} className="flex items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-[12px] text-[var(--muted)]">
                      <span className="break-all">{z === deviceZone ? `${z} (${t.device})` : z}</span>
                      <span className="font-mono">UTC{offsetText(w.offset)}</span>
                      {shift && <span className="rounded-full border border-[var(--line)] px-1.5">{shift}</span>}
                    </div>
                    <div className={`${mono} mt-0.5 break-all text-[14px]`}>
                      {w.zoneTime} <span className="font-sans text-[13px] text-[var(--muted)]">{t.weekdays[w.weekday - 1]}</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => s.copy(w.isoZone, "z-" + z)} className={pillBtn} aria-label={`${t.copy}: ${z}`}>
                    {s.copied === "z-" + z ? t.copied : t.copy}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaved(saved.filter((x) => x !== z))}
                    disabled={z === deviceZone}
                    aria-label={`${t.remove}: ${z}`}
                    title={t.remove}
                    className={`${pillBtn} px-2.5 ${z === deviceZone ? "invisible" : ""}`}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------- The tool ---------- */

export default function TimestampTool({ locale }: { locale: Locale }) {
  const t = ui[locale];
  const [tab, setTab] = usePref<Tab>("timestamp", "tab", "convert", TABS);
  const [unit, setUnit] = usePref<UnitChoice>("timestamp", "unit", "auto", UNIT_CHOICES);
  const [savedZone, setSavedZone] = usePref("timestamp", "zone", "");
  // Unknown until the page runs in the browser: the static HTML can't know the visitor's clock or zone.
  const [now, setNow] = useState<number | null>(null);
  const [deviceZone, setDeviceZone] = useState("UTC");
  const [zones, setZones] = useState<string[]>([]);
  const [copied, copy] = useCopy();

  useEffect(() => {
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    setDeviceZone(device);
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : COMMON_ZONES;
    setZones(["UTC", ...all.filter((z) => z !== "UTC")]);
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const zone = savedZone && isZone(savedZone) ? savedZone : deviceZone;

  const zoneField = (
    <Field label={t.zone}>
      <select
        value={zone}
        onChange={(e) => setSavedZone(e.target.value === deviceZone ? "" : e.target.value)}
        aria-label={t.zone}
        className={`${textInput} appearance-auto`}
      >
        <option value={deviceZone}>{t.yourZone(deviceZone)}</option>
        {zones
          .filter((z) => z !== deviceZone)
          .map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        {/* A saved zone this browser doesn't list, so the select still shows it. */}
        {zone !== deviceZone && !zones.includes(zone) && <option value={zone}>{zone}</option>}
      </select>
    </Field>
  );
  const unitField = (
    <Field label={t.unit}>
      <Segmented label={t.unit} value={unit} options={UNIT_CHOICES.map((u) => [u, t.units[u]])} onChange={setUnit} />
    </Field>
  );
  const shared: Shared = { t, locale, zone, deviceZone, unit, now, zoneField, unitField, copied, copy };

  return (
    <div className="flex flex-col gap-5">
      <div className="w-full max-w-[460px]">
        <Segmented label={t.tabsLabel} value={tab} options={TABS.map((v) => [v, t.tabs[v]])} onChange={setTab} />
      </div>
      {tab === "convert" && <Convert s={shared} />}
      {tab === "batch" && <Batch s={shared} />}
      {tab === "calc" && <Calculate s={shared} />}
      {tab === "zones" && <Zones s={shared} all={zones} />}
    </div>
  );
}
