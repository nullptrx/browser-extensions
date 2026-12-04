import { useEffect, useMemo, useState, type ReactNode } from "react";
import { card, errorText, mono, pillBtn, warnText } from "../../../shared/tools/ui";
import { entryOf, route, validRegex, type Decision } from "../core/engine";
import {
  COLORS,
  CONDITION_TYPES,
  DEFAULT_PORT,
  DIRECT,
  newId,
  SCHEMES,
  SYSTEM,
  type ConditionType,
  type FixedProfile,
  type ListRule,
  type PacProfile,
  type PatternRule,
  type Profile,
  type Rule,
  type State,
  type SwitchProfile,
} from "../core/model";
import { planFor, updatePac } from "../store";
import type { Strings } from "../strings";
import { Explain, input, nameOf, select, TargetOptions, useStrings, type Save } from "../ui";

/** Profiles whose rules send traffic to `id`, by name. */
function usersOf(state: State, id: string): string[] {
  return state.profiles
    .filter(
      (p) =>
        p.kind === "switch" &&
        p.id !== id &&
        (p.fallback === id || p.rules.some((r) => r.target === id || (r.type === "list" && (r.exceptions === id || Object.values(r.policies).includes(id))))),
    )
    .map((p) => p.name);
}

export function ProfileEditor({ state, profile, save, go }: { state: State; profile: Profile; save: Save; go: (v: string) => void }) {
  const t = useStrings(state);
  const set = (patch: Partial<Profile>) => save({ ...state, profiles: state.profiles.map((p) => (p.id === profile.id ? ({ ...p, ...patch } as Profile) : p)) });

  function remove() {
    const users = usersOf(state, profile.id);
    if (users.length) return alert(t.usedBy(users.join(", ")));
    if (!confirm(t.removeConfirm(profile.name))) return;
    save({
      ...state,
      active: state.active === profile.id ? SYSTEM : state.active,
      profiles: state.profiles.filter((p) => p.id !== profile.id),
      options: { ...state.options, quickSwitch: state.options.quickSwitch === profile.id ? "" : state.options.quickSwitch },
    });
    go("");
  }

  function duplicate() {
    const copy = { ...structuredClone(profile), id: newId(), name: t.copyName(profile.name) } as Profile;
    if (copy.kind === "switch") copy.rules = copy.rules.map((r) => ({ ...r, id: newId() }));
    save({ ...state, profiles: [...state.profiles, copy] });
    go(`profile/${copy.id}`);
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <input aria-label={t.name} value={profile.name} onChange={(e) => set({ name: e.target.value })} className="min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-2 py-1 text-[22px] font-semibold outline-none hover:border-[var(--line)] focus:border-[var(--muted)]" />
        <span className="text-[12.5px] text-[var(--muted)]">{t.kinds[profile.kind]}</span>
        {state.active === profile.id ? (
          <span className="rounded-full bg-[var(--button)] px-3 py-1.5 text-[13px] text-[var(--button-fg)]">{t.active}</span>
        ) : (
          <button type="button" className={pillBtn} onClick={() => save({ ...state, active: profile.id })}>
            {t.use}
          </button>
        )}
        <button type="button" className={pillBtn} onClick={duplicate}>
          {t.duplicate}
        </button>
        <button type="button" className={`${pillBtn} ${errorText}`} onClick={remove}>
          {t.remove}
        </button>
      </header>
      <div className="flex items-center gap-2 px-2" role="radiogroup" aria-label={t.color}>
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={profile.color === c}
            aria-label={c}
            onClick={() => set({ color: c })}
            className={`h-6 w-6 rounded-full ${profile.color === c ? "ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--background)]" : ""}`}
            style={{ background: c }}
          />
        ))}
      </div>
      {profile.kind === "fixed" && <FixedEditor p={profile} set={set} t={t} />}
      {profile.kind === "pac" && <PacEditor p={profile} set={set} t={t} />}
      {profile.kind === "switch" && <SwitchEditor state={state} p={profile} set={set} t={t} go={go} />}
    </div>
  );
}

function Section({ title, note, children, aside }: { title: string; note?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={`${card} flex flex-col gap-3 p-5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {aside}
      </div>
      {note && <p className="-mt-1 text-[12.5px] text-[var(--muted)]">{note}</p>}
      {children}
    </section>
  );
}

function Label({ text, children, wide }: { text: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? "flex-1" : ""}`}>
      <span className="text-[12.5px] text-[var(--muted)]">{text}</span>
      {children}
    </label>
  );
}

/* ---------- Proxy server ---------- */

function FixedEditor({ p, set, t }: { p: FixedProfile; set: (x: Partial<FixedProfile>) => void; t: Strings }) {
  const portOk = Number.isInteger(p.port) && p.port > 0 && p.port < 65536;
  return (
    <>
      <Section title={t.kinds.fixed}>
        <div className="flex flex-wrap gap-3">
          <Label text={t.scheme}>
            <select
              className={select}
              value={p.scheme}
              onChange={(e) => {
                const scheme = e.target.value as FixedProfile["scheme"];
                // Move the port along with the protocol when it was still the old default.
                set({ scheme, port: p.port === DEFAULT_PORT[p.scheme] ? DEFAULT_PORT[scheme] : p.port });
              }}
            >
              {SCHEMES.map((s) => (
                <option key={s} value={s}>
                  {t.schemes[s]}
                </option>
              ))}
            </select>
          </Label>
          <Label text={t.host} wide>
            <input className={`${input} font-mono`} value={p.host} spellCheck={false} onChange={(e) => set({ host: e.target.value.trim() })} placeholder="127.0.0.1" />
          </Label>
          <Label text={t.port}>
            <input className={`${input} w-[100px] font-mono ${portOk ? "" : "border-red-500"}`} inputMode="numeric" value={p.port || ""} onChange={(e) => set({ port: Number(e.target.value.replace(/\D/g, "")) })} />
          </Label>
        </div>
        {!p.host && <p className={`text-[12.5px] ${errorText}`}>{t.badHost}</p>}
        {!portOk && <p className={`text-[12.5px] ${errorText}`}>{t.badPort}</p>}
      </Section>
      <Section title={t.login} note={t.loginNote}>
        <div className="flex flex-wrap gap-3">
          <Label text={t.username} wide>
            <input className={input} value={p.username} autoComplete="off" spellCheck={false} onChange={(e) => set({ username: e.target.value })} disabled={p.scheme.startsWith("socks")} />
          </Label>
          <Label text={t.password} wide>
            <input className={input} type="password" value={p.password} autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} disabled={p.scheme.startsWith("socks")} />
          </Label>
        </div>
      </Section>
      <Section title={t.bypass} note={t.bypassNote}>
        <BypassBox value={p.bypass} onChange={(bypass) => set({ bypass })} />
      </Section>
    </>
  );
}

/** A textarea for a list of lines that keeps what is being typed (blank lines, trailing spaces) until it loses focus. */
function BypassBox({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join("\n"));
  useEffect(() => setText(value.join("\n")), [value]);
  return (
    <textarea
      className={`${input} ${mono} min-h-[140px]`}
      spellCheck={false}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))}
    />
  );
}

/* ---------- PAC ---------- */

function PacEditor({ p, set, t }: { p: PacProfile; set: (x: Partial<PacProfile>) => void; t: Strings }) {
  const [busy, setBusy] = useState(false);
  return (
    <Section title={t.kinds.pac} note={t.pacNote}>
      <div role="radiogroup" className="flex w-fit rounded-full border border-[var(--line)] p-0.5">
        {(["url", "script"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={p.source === v}
            onClick={() => set({ source: v })}
            className={`rounded-full px-3 py-1 text-[13px] ${p.source === v ? "bg-[var(--button)] text-[var(--button-fg)]" : "text-[var(--muted)]"}`}
          >
            {t.pacFrom[v]}
          </button>
        ))}
      </div>
      {p.source === "url" ? (
        <>
          <div className="flex gap-2">
            <input className={`${input} font-mono`} value={p.url} spellCheck={false} placeholder="https://example.com/proxy.pac" onChange={(e) => set({ url: e.target.value.trim() })} aria-label={t.pacUrl} />
            <button
              type="button"
              className={pillBtn}
              disabled={!p.url || busy}
              onClick={() => {
                setBusy(true);
                updatePac(p.id).finally(() => setBusy(false));
              }}
            >
              {busy ? t.updating : t.fetchNow}
            </button>
          </div>
          {p.error ? <p className={`text-[12.5px] ${errorText}`}>{t.listError(p.error)}</p> : <p className="text-[12.5px] text-[var(--muted)]">{p.fetchedAt ? t.fetched(t.ago(Date.now() - p.fetchedAt)) : t.notFetched}</p>}
        </>
      ) : (
        <ScriptBox value={p.script} onChange={(script) => set({ script })} label={t.pacScript} />
      )}
    </Section>
  );
}

function ScriptBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <textarea aria-label={label} className={`${input} ${mono} min-h-[320px]`} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onChange(text)} />;
}

/* ---------- Auto switch ---------- */

const ruleOk = (r: Rule) => r.type === "list" || !!entryOf(r.type, r.pattern);

function SwitchEditor({ state, p, set, t, go }: { state: State; p: SwitchProfile; set: (x: Partial<SwitchProfile>) => void; t: Strings; go: (v: string) => void }) {
  const setRules = (rules: Rule[]) => set({ rules });
  const change = (i: number, r: Rule) => setRules(p.rules.map((x, j) => (j === i ? r : x)));
  const move = (i: number, by: number) => {
    const rules = [...p.rules];
    const [r] = rules.splice(i, 1);
    rules.splice(i + by, 0, r);
    setRules(rules);
  };
  const firstProxy = state.profiles.find((x) => x.kind === "fixed")?.id ?? DIRECT;
  const addPattern = () => setRules([...p.rules, { id: newId(), on: true, type: "domain", pattern: "", target: firstProxy, note: "" }]);
  const addList = () =>
    state.lists.length
      ? setRules([...p.rules, { id: newId(), on: true, type: "list", list: state.lists[0].id, target: firstProxy, policies: {}, exceptions: DIRECT, note: "" }])
      : go("lists");

  return (
    <>
      <Section title={t.rules} note={t.rulesNote}>
        {p.rules.length > 0 && (
          <ol className="flex flex-col gap-2">
            {p.rules.map((r, i) => (
              <RuleRow key={r.id} state={state} p={p} r={r} t={t} change={(x) => change(i, x)} remove={() => setRules(p.rules.filter((_, j) => j !== i))} up={i > 0 ? () => move(i, -1) : undefined} down={i < p.rules.length - 1 ? () => move(i, 1) : undefined} />
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={pillBtn} onClick={addPattern}>
            + {t.addRuleRow}
          </button>
          <button type="button" className={pillBtn} onClick={addList} title={state.lists.length ? undefined : t.noLists}>
            + {t.addListRule}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-3 text-[13px]">
          <span className="font-medium">{t.fallback}</span>
          <span className="text-[var(--muted)]">{t.to}</span>
          <select className={select} value={p.fallback} onChange={(e) => set({ fallback: e.target.value })} aria-label={t.fallback}>
            <TargetOptions state={state} except={p.id} t={t} />
          </select>
        </div>
      </Section>
      <TestBox state={state} p={p} t={t} />
    </>
  );
}

function RuleRow({
  state,
  p,
  r,
  t,
  change,
  remove,
  up,
  down,
}: {
  state: State;
  p: SwitchProfile;
  r: Rule;
  t: Strings;
  change: (r: Rule) => void;
  remove: () => void;
  up?: () => void;
  down?: () => void;
}) {
  const ok = ruleOk(r);
  const list = r.type === "list" ? state.lists.find((l) => l.id === r.list) : undefined;
  const icon = "flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--background)] hover:text-[var(--foreground)] disabled:opacity-30";
  return (
    <li className={`flex flex-col gap-2 rounded-2xl border p-2.5 ${r.on ? "border-[var(--line)]" : "border-dashed border-[var(--line)] opacity-60"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <input type="checkbox" checked={r.on} onChange={(e) => change({ ...r, on: e.target.checked })} aria-label={t.enabled} className="h-4 w-4 accent-[var(--button)]" />
        <select
          className={select}
          aria-label={t.condition}
          value={r.type}
          onChange={(e) => {
            const type = e.target.value as ConditionType | "list";
            if (type === "list") {
              if (!state.lists.length) return;
              change({ id: r.id, on: r.on, type: "list", list: state.lists[0].id, target: r.target, policies: {}, exceptions: DIRECT, note: r.note });
            } else change({ id: r.id, on: r.on, type, pattern: r.type === "list" ? "" : r.pattern, target: r.target, note: r.note } as PatternRule);
          }}
          title={t.typeNotes[r.type]}
        >
          {CONDITION_TYPES.map((c) => (
            <option key={c} value={c}>
              {t.types[c]}
            </option>
          ))}
          <option value="list" disabled={!state.lists.length}>
            {t.types.list}
          </option>
        </select>
        {r.type === "list" ? (
          <select className={`${select} min-w-[160px] flex-1`} aria-label={t.types.list} value={r.list} onChange={(e) => change({ ...r, list: e.target.value, policies: {} })}>
            {!list && <option value={r.list}>?</option>}
            {state.lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        ) : (
          <PatternInput r={r} ok={ok} placeholder={t.placeholders[r.type]} label={t.pattern} onChange={(pattern) => change({ ...r, pattern })} />
        )}
        <span className="text-[12.5px] text-[var(--muted)]">{t.to}</span>
        <select className={select} aria-label={t.target} value={r.target} onChange={(e) => change({ ...r, target: e.target.value })}>
          <TargetOptions state={state} except={p.id} t={t} />
        </select>
        <span className="ml-auto flex">
          <button type="button" className={icon} onClick={up} disabled={!up} aria-label={t.moveUp} title={t.moveUp}>
            ↑
          </button>
          <button type="button" className={icon} onClick={down} disabled={!down} aria-label={t.moveDown} title={t.moveDown}>
            ↓
          </button>
          <button type="button" className={icon} onClick={remove} aria-label={t.remove} title={t.remove}>
            ×
          </button>
        </span>
      </div>
      {!ok && r.type !== "list" && r.pattern && <p className={`pl-6 text-[12px] ${errorText}`}>{t.badPattern}</p>}
      {r.type === "list" && list && <ListRuleExtras state={state} p={p} r={r} t={t} change={change} />}
      <input className="ml-6 w-[calc(100%-1.5rem)] bg-transparent text-[12px] text-[var(--muted)] outline-none placeholder:text-[var(--muted)]/60" value={r.note} placeholder={t.note} onChange={(e) => change({ ...r, note: e.target.value })} aria-label={t.note} />
    </li>
  );
}

/** The pattern field; regular expressions are checked as they're typed. */
function PatternInput({ r, ok, placeholder, label, onChange }: { r: PatternRule; ok: boolean; placeholder: string; label: string; onChange: (v: string) => void }) {
  const bad = r.pattern && (!ok || ((r.type === "hostRegex" || r.type === "urlRegex") && !validRegex(r.pattern)));
  return <input className={`${input} min-w-[180px] flex-1 font-mono ${bad ? "border-red-500" : ""}`} value={r.pattern} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)} aria-label={label} />;
}

/** For a list rule: where each of the list's policies goes, and where AutoProxy exceptions go. */
function ListRuleExtras({ state, p, r, t, change }: { state: State; p: SwitchProfile; r: ListRule; t: Strings; change: (r: Rule) => void }) {
  const list = state.lists.find((l) => l.id === r.list)!;
  const format = list.format === "auto" ? list.detected : list.format;
  return (
    <div className="ml-6 flex flex-col gap-2 text-[12.5px]">
      {list.policies.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[var(--muted)]">
            {t.policies} — {t.policiesNote}
          </span>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {list.policies.map((name) => (
              <label key={name} className="flex items-center gap-1.5">
                <span className="font-mono">{name}</span>
                <span className="text-[var(--muted)]">→</span>
                <select
                  className={select}
                  value={r.policies[name] ?? ""}
                  onChange={(e) => {
                    const policies = { ...r.policies };
                    if (e.target.value) policies[name] = e.target.value;
                    else delete policies[name];
                    change({ ...r, policies });
                  }}
                >
                  <option value="">{name.toUpperCase() === "DIRECT" ? t.direct : nameOf(state, r.target, t)}</option>
                  <TargetOptions state={state} except={p.id} t={t} />
                </select>
              </label>
            ))}
          </div>
        </div>
      )}
      {(format === "autoproxy" || format === "switchy") && (
        <label className="flex items-center gap-1.5">
          <span className="text-[var(--muted)]">{t.exceptions}</span>
          <select className={select} value={r.exceptions} onChange={(e) => change({ ...r, exceptions: e.target.value })}>
            <TargetOptions state={state} except={p.id} t={t} />
          </select>
        </label>
      )}
    </div>
  );
}

function TestBox({ state, p, t }: { state: State; p: SwitchProfile; t: Strings }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<{ decision: Decision | null; warnings: string[] }>({ decision: null, warnings: [] });
  const full = useMemo(() => {
    const u = url.trim();
    if (!u) return "";
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}/`;
  }, [url]);

  useEffect(() => {
    let alive = true;
    planFor(state, p.id).then((plan) => {
      if (!alive || !plan) return;
      setResult({ decision: full ? route(plan, full) : null, warnings: [...new Set(plan.warnings)] });
    });
    return () => {
      alive = false;
    };
  }, [state, p.id, full]);

  return (
    <Section title={t.test}>
      <input className={`${input} font-mono`} value={url} placeholder={t.testPlaceholder} spellCheck={false} onChange={(e) => setUrl(e.target.value)} aria-label={t.test} />
      {result.decision && (
        <>
          <Explain state={state} decision={result.decision} />
          <p className="font-mono text-[12px] text-[var(--muted)]">
            {t.answer}: {result.decision.answer === "PAC" ? t.kinds.pac : result.decision.answer}
          </p>
        </>
      )}
      {result.warnings.length > 0 && (
        <ul className={`flex flex-col gap-1 text-[12.5px] ${warnText}`}>
          {result.warnings.map((w) => (
            <li key={w}>{t.warningText(w)}</li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export { Section, Label };
