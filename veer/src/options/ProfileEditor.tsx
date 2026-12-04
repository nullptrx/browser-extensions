import { useEffect, useMemo, useRef, useState, type DragEvent, type HTMLAttributes, type ReactNode } from "react";
import { entryOf, route, validRegex, type Decision, type Plan } from "../core/engine";
import {
  COLORS,
  CONDITION_TYPES,
  DEFAULT_PORT,
  DIRECT,
  findProfile,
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
import { fallbackKey, hitKey, putDomainRule, type Hits, type TempRules } from "../core/traffic";
import { mutateTemp, planFor, updatePac } from "../store";
import type { Strings } from "../strings";
import { colorOf, Dot, errorText, faint, finalOf, ghostSelect, input, link, Menu, nameOf, panel, select, smallBtn, TargetOptions, useDismiss, useSession, useStrings, whyOf, type Save } from "../ui";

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
    <div className="flex flex-col gap-3">
      <header className="flex min-h-[30px] flex-wrap items-center gap-x-2.5 gap-y-1">
        <ColorPicker color={profile.color} onPick={(color) => set({ color })} t={t} />
        <input
          aria-label={t.name}
          value={profile.name}
          onChange={(e) => set({ name: e.target.value })}
          className="ghost-input max-w-[360px] !w-auto text-[17px] font-semibold tracking-[-0.01em] [field-sizing:content]"
          style={{ marginLeft: -2 }}
        />
        <span className={`text-[11.5px] ${faint}`}>{t.kindShort[profile.kind]}</span>
        <span className="flex-1" />
        {state.active === profile.id ? (
          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--green)]">
            <Dot color="currentColor" size={5} />
            {t.active}
          </span>
        ) : (
          <button type="button" className={`${link} text-[var(--foreground)]`} onClick={() => save({ ...state, active: profile.id })}>
            {t.use}
          </button>
        )}
        <button type="button" className={`${link} ml-1.5`} onClick={duplicate}>
          {t.duplicate}
        </button>
        <Menu
          label={t.more_}
          button={<span className={`${link} px-1 text-[14px] tracking-[1px]`}>···</span>}
          items={[{ id: "remove", label: <span className={errorText}>{t.remove}</span> }]}
          onPick={remove}
          width={120}
        />
      </header>
      {profile.kind === "fixed" && <FixedEditor p={profile} set={set} t={t} />}
      {profile.kind === "pac" && <PacEditor p={profile} set={set} t={t} />}
      {profile.kind === "switch" && <SwitchEditor state={state} p={profile} set={set} t={t} go={go} />}
    </div>
  );
}

/** The profile's colour: a dot that opens the palette. */
function ColorPicker({ color, onPick, t }: { color: string; onPick: (c: string) => void; t: Strings }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useDismiss(box, open, () => setOpen(false));
  return (
    <span ref={box} className="relative inline-flex">
      <button
        type="button"
        aria-label={t.color}
        title={t.color}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="h-3 w-3 rounded-full"
        style={{ background: color, boxShadow: "0 0 0 2.5px var(--background), 0 0 0 3.5px var(--line)" }}
      />
      {open && (
        <div role="radiogroup" aria-label={t.color} className="absolute top-full left-[-6px] z-30 mt-2 flex gap-1.5 rounded-[9px] bg-[var(--card)] p-2 shadow-[0_0_0_1px_var(--line),0_10px_28px_-8px_rgb(0_0_0/0.28)]">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              onClick={() => {
                onPick(c);
                setOpen(false);
              }}
              className={`h-[18px] w-[18px] rounded-full ${color === c ? "ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--card)]" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </span>
  );
}

function Section({ title, note, children, aside }: { title: string; note?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={`${panel} flex flex-col gap-2.5 p-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {aside}
      </div>
      {note && <p className="-mt-1.5 text-[11.5px] text-[var(--muted)]">{note}</p>}
      {children}
    </section>
  );
}

function Label({ text, children, wide }: { text: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? "flex-1" : ""}`}>
      <span className="text-[11.5px] text-[var(--muted)]">{text}</span>
      {children}
    </label>
  );
}

const code = "font-mono text-[12px] leading-relaxed";
const warn = "text-[var(--amber)]";

/* ---------- Proxy server ---------- */

function FixedEditor({ p, set, t }: { p: FixedProfile; set: (x: Partial<FixedProfile>) => void; t: Strings }) {
  const portOk = Number.isInteger(p.port) && p.port > 0 && p.port < 65536;
  return (
    <>
      <Section title={t.kinds.fixed}>
        <div className="flex flex-wrap gap-3">
          <Label text={t.scheme}>
            <select
              className={`${select} !py-1.5`}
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
            <input className={`${input} !w-[90px] font-mono ${portOk ? "" : "!border-[var(--red)]"}`} inputMode="numeric" value={p.port || ""} onChange={(e) => set({ port: Number(e.target.value.replace(/\D/g, "")) })} />
          </Label>
        </div>
        {!p.host && <p className={`text-[11.5px] ${errorText}`}>{t.badHost}</p>}
        {!portOk && <p className={`text-[11.5px] ${errorText}`}>{t.badPort}</p>}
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
      className={`${input} ${code} min-h-[120px]`}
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
            className={`rounded-full px-2.5 py-0.5 text-[12px] ${p.source === v ? "bg-[var(--button)] text-[var(--button-fg)]" : "text-[var(--muted)]"}`}
          >
            {t.pacFrom[v]}
          </button>
        ))}
      </div>
      {p.source === "url" ? (
        <>
          <div className="flex items-center gap-2">
            <input className={`${input} font-mono`} value={p.url} spellCheck={false} placeholder="https://example.com/proxy.pac" onChange={(e) => set({ url: e.target.value.trim() })} aria-label={t.pacUrl} />
            <button
              type="button"
              className={smallBtn}
              disabled={!p.url || busy}
              onClick={() => {
                setBusy(true);
                updatePac(p.id).finally(() => setBusy(false));
              }}
            >
              {busy ? t.updating : t.fetchNow}
            </button>
          </div>
          {p.error ? <p className={`text-[11.5px] ${errorText}`}>{t.listError(p.error)}</p> : <p className="text-[11.5px] text-[var(--muted)]">{p.fetchedAt ? t.fetched(t.ago(Date.now() - p.fetchedAt)) : t.notFetched}</p>}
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
  return <textarea aria-label={label} className={`${input} ${code} min-h-[320px]`} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onChange(text)} />;
}

/* ---------- Auto switch ---------- */

const ruleOk = (r: Rule) => r.type === "list" || !!entryOf(r.type, r.pattern);
const badPattern = (r: PatternRule) => !!r.pattern && (!ruleOk(r) || ((r.type === "hostRegex" || r.type === "urlRegex") && !validRegex(r.pattern)));

/** What's typed in the search box, as an address to test, or null when it is words to look for. */
function addressOf(q: string): string | null {
  const s = q.trim();
  if (!s || /\s/.test(s)) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
  // A host name with a dot and a top-level part of letters, or an IP address, maybe with a port and a path.
  if (/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*(:\d+)?(\/.*)?$/i.test(s) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(s)) return `https://${s}${s.includes("/") ? "" : "/"}`;
  return null;
}

/** The widths of the rule table's columns: grip, switch, type, pattern, via, note, hits, remove. */
const COLS = [14, 20, 124, undefined, 132, 120, 54, 14];

function SwitchEditor({ state, p, set, t, go }: { state: State; p: SwitchProfile; set: (x: Partial<SwitchProfile>) => void; t: Strings; go: (v: string) => void }) {
  const temp = useSession<TempRules>("temp", {});
  const hits = useSession<Hits>("hits", {});
  const mine = temp[p.id] ?? [];
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    planFor(state, p.id, temp).then((x) => alive && setPlan(x));
    return () => {
      alive = false;
    };
  }, [state, p.id, temp]);

  const address = addressOf(q);
  const decision: Decision | null = useMemo(() => (plan && address ? route(plan, address) : null), [plan, address]);
  const hitRule = decision?.path.find((s) => s.profile === p.id)?.origin?.rule;
  const words = address ? "" : q.trim().toLowerCase();

  const setRules = (rules: Rule[]) => set({ rules });
  const change = (i: number, r: Rule) => setRules(p.rules.map((x, j) => (j === i ? r : x)));
  /** Moves rule `from` so it sits just before what is now at `to` (rules.length for the end). */
  const moveTo = (from: number, to: number) => {
    if (to === from || to === from + 1) return;
    const rules = [...p.rules];
    const [r] = rules.splice(from, 1);
    rules.splice(to > from ? to - 1 : to, 0, r);
    setRules(rules);
  };
  const firstProxy = state.profiles.find((x) => x.kind === "fixed")?.id ?? DIRECT;
  const addPattern = () => setRules([...p.rules, { id: newId(), on: true, type: "domain", pattern: "", target: firstProxy, note: "" }]);
  const addList = () =>
    state.lists.length
      ? setRules([...p.rules, { id: newId(), on: true, type: "list", list: state.lists[0].id, target: firstProxy, policies: {}, exceptions: DIRECT, note: "" }])
      : go("lists");

  const matches = (r: Rule) => {
    if (!words) return true;
    const text = [r.type === "list" ? state.lists.find((l) => l.id === r.list)?.name : r.pattern, r.note, t.types[r.type], nameOf(state, r.target, t)].join(" ").toLowerCase();
    return text.includes(words);
  };
  const shown = p.rules.map((r, i) => ({ r, i })).filter(({ r }) => matches(r));
  const shownTemp = mine.filter(matches);

  const keep = (r: PatternRule) => {
    setRules(putDomainRule(p.rules, { ...r, id: newId() }));
    mutateTemp((tr) => {
      tr[p.id] = (tr[p.id] ?? []).filter((x) => x.id !== r.id);
    });
  };
  const changeTemp = (r: PatternRule | null, id: string) =>
    mutateTemp((tr) => {
      const list = tr[p.id] ?? [];
      tr[p.id] = r ? list.map((x) => (x.id === id ? r : x)) : list.filter((x) => x.id !== id);
    });

  const drop = (to: number) => (e: DragEvent) => {
    e.preventDefault();
    if (dragged !== null) moveTo(dragged, to);
    setDragged(null);
    setOver(null);
    setArmed(null);
  };
  const dragOver = (to: number) => (e: DragEvent) => {
    if (dragged === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (over !== to) setOver(to);
  };

  const target = decision ? finalOf(state, decision) : "";
  const warnings = [...new Set(plan?.warnings ?? [])];

  return (
    <div className="flex flex-col gap-1.5">
      <div className={`${panel} overflow-hidden`}>
        <div className="flex min-h-[38px] items-center gap-2.5 border-b border-[var(--line)] bg-[var(--hover)] px-3">
          <svg aria-hidden viewBox="0 0 24 24" className={`h-[13px] w-[13px] shrink-0 ${faint}`}>
            <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            className="min-w-0 flex-1 bg-transparent font-mono text-[12px] outline-none placeholder:font-sans placeholder:text-[var(--faint)]"
            value={q}
            placeholder={t.searchOrTest}
            spellCheck={false}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t.searchOrTest}
          />
          {decision && (
            <span className="flex min-w-0 items-center gap-1.5 text-[12px]" title={`${t.answer}: ${decision.answer === "PAC" ? t.kinds.pac : decision.answer}`}>
              <span>{t.goTo}</span>
              <Dot color={colorOf(state, target)} />
              <b className="font-medium">{nameOf(state, target, t)}</b>
              <span className={`truncate ${faint}`}>· {whyOf(state, decision, t, temp).join(" → ")}</span>
            </span>
          )}
        </div>
        {decision?.needsDns && <p className={`border-b border-[var(--line)] px-3 py-1.5 text-[11.5px] ${warn}`}>{t.needsDns}</p>}
        <table className="rules text-[12.5px]">
          <colgroup>
            {COLS.map((w, i) => (
              <col key={i} style={w ? { width: w } : undefined} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th />
              <th />
              <th>{t.cType}</th>
              <th>{t.cPattern}</th>
              <th>{t.cVia}</th>
              <th>{t.cNote}</th>
              <th className="!text-right" title={t.hitsNote}>
                {t.cHits}
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shownTemp.map((r) => (
              <tr key={r.id} className={`rule-row temp ${hitRule === r.id ? "hit" : ""}`}>
                <td />
                <td />
                <td className="text-[var(--muted)]">{t.types[r.type]}</td>
                <td className="font-mono text-[12px]">
                  {r.pattern}
                  <span className="ml-2 font-sans text-[10.5px] text-[var(--amber)]" title={t.tempNote}>
                    {t.temp}
                  </span>
                </td>
                <td>
                  <Via state={state} p={p} value={r.target} onChange={(target) => changeTemp({ ...r, target }, r.id)} label={t.target} t={t} />
                </td>
                <td>
                  <button type="button" className={`${link} text-[var(--foreground)]`} title={t.keepNote} onClick={() => keep(r)}>
                    {t.keep}
                  </button>
                </td>
                <HitCell n={hits[hitKey(p.id, r.id)]} />
                <td>
                  <RemoveBtn t={t} onClick={() => changeTemp(null, r.id)} />
                </td>
              </tr>
            ))}
            {shown.map(({ r, i }) => (
              <RuleRows
                key={r.id}
                state={state}
                p={p}
                r={r}
                t={t}
                hits={hits}
                hit={hitRule === r.id}
                change={(x) => change(i, x)}
                remove={() => setRules(p.rules.filter((_, j) => j !== i))}
                move={words ? undefined : (by) => moveTo(i, by > 0 ? i + 2 : i - 1)}
                first={i === 0}
                last={i === p.rules.length - 1}
                drag={{
                  draggable: armed === i,
                  className: `${over === i ? "over" : ""}`,
                  onDragStart: (e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", r.id);
                    setDragged(i);
                  },
                  onDragOver: dragOver(i),
                  onDrop: drop(i),
                  onDragEnd: () => {
                    setDragged(null);
                    setOver(null);
                    setArmed(null);
                  },
                }}
                arm={() => setArmed(i)}
                disarm={() => setArmed(null)}
              />
            ))}
            {words && !shown.length && !shownTemp.length && (
              <tr>
                <td colSpan={8} className={`text-[12px] ${faint}`}>
                  {t.noMatches}
                </td>
              </tr>
            )}
            <tr className={`last ${over === p.rules.length ? "over" : ""}`} onDragOver={dragOver(p.rules.length)} onDrop={drop(p.rules.length)}>
              <td />
              <td />
              <td colSpan={2}>
                <button type="button" className={`${link} text-[12px] text-[var(--foreground)]`} onClick={addPattern}>
                  + {t.addRuleRow}
                </button>
                <button type="button" className={`${link} ml-3.5 text-[12px]`} onClick={addList} title={state.lists.length ? undefined : t.noLists}>
                  + {t.addListRule}
                </button>
              </td>
              <td colSpan={2}>
                <span className="inline-flex items-center gap-1.5">
                  <span className={`mr-1.5 text-[11.5px] ${faint}`}>{t.fallback}</span>
                  <Dot color={colorOf(state, p.fallback)} />
                  <select className={`${ghostSelect} font-medium`} value={p.fallback} onChange={(e) => set({ fallback: e.target.value })} aria-label={t.fallback}>
                    <TargetOptions state={state} except={p.id} t={t} />
                  </select>
                </span>
              </td>
              <HitCell n={hits[fallbackKey(p.id)]} />
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className={`px-1 text-[11px] ${faint}`}>{t.rulesNote}</p>
      {warnings.length > 0 && (
        <ul className={`flex flex-col gap-1 px-1 text-[11.5px] ${warn}`}>
          {warnings.map((w) => (
            <li key={w}>{t.warningText(w)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A rule's "via" drop-down with the target's colour in front. */
function Via({ state, p, value, onChange, label, t, small }: { state: State; p: SwitchProfile; value: string; onChange: (v: string) => void; label: string; t: Strings; small?: boolean }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 ${small ? "text-[11.5px] text-[var(--muted)]" : ""}`}>
      <Dot color={colorOf(state, value)} />
      <select className={ghostSelect} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {!findProfile(state, value) && value !== DIRECT && <option value={value}>?</option>}
        <TargetOptions state={state} except={p.id} t={t} />
      </select>
    </span>
  );
}

function HitCell({ n, off }: { n: number | undefined; off?: boolean }) {
  return <td className="tabular text-right text-[11.5px] text-[var(--muted)]">{off ? <span className={faint}>—</span> : n ? n.toLocaleString() : <span className={faint}>0</span>}</td>;
}

function RemoveBtn({ t, onClick }: { t: Strings; onClick: () => void }) {
  return (
    <button type="button" className={`text-[14px] leading-none ${faint} hover:text-[var(--foreground)]`} onClick={onClick} aria-label={t.remove} title={t.remove}>
      ×
    </button>
  );
}

type RowDrag = Pick<HTMLAttributes<HTMLTableRowElement>, "onDragStart" | "onDragOver" | "onDrop" | "onDragEnd" | "className"> & { draggable: boolean };

/** One rule as a table row, and for a list rule the rows under it (where its exceptions and policies go). */
function RuleRows({
  state,
  p,
  r,
  t,
  hits,
  hit,
  change,
  remove,
  move,
  first,
  last,
  drag,
  arm,
  disarm,
}: {
  state: State;
  p: SwitchProfile;
  r: Rule;
  t: Strings;
  hits: Hits;
  hit: boolean;
  change: (r: Rule) => void;
  remove: () => void;
  move?: (by: number) => void;
  first: boolean;
  last: boolean;
  drag: RowDrag;
  arm: () => void;
  disarm: () => void;
}) {
  const list = r.type === "list" ? state.lists.find((l) => l.id === r.list) : undefined;
  const bad = r.type !== "list" && badPattern(r);
  return (
    <>
      <tr {...drag} className={`rule-row ${hit ? "hit" : ""} ${r.on ? "" : "off"} ${drag.className}`}>
        <td>
          {move && (
            <button
              type="button"
              aria-label={t.drag}
              title={t.drag}
              className={`cursor-grab text-[10px] tracking-[-2px] opacity-70 ${faint} hover:opacity-100 active:cursor-grabbing`}
              onMouseDown={arm}
              onMouseUp={disarm}
              onKeyDown={(e) => {
                const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                if (!by || (by < 0 && first) || (by > 0 && last)) return;
                e.preventDefault();
                move(by);
              }}
            >
              ⋮⋮
            </button>
          )}
        </td>
        <td>
          <input type="checkbox" checked={r.on} onChange={(e) => change({ ...r, on: e.target.checked })} aria-label={t.enabled} className="h-3.5 w-3.5 align-middle accent-[var(--button)]" />
        </td>
        <td>
          <select
            className={ghostSelect}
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
        </td>
        <td className="max-w-0">
          <span className="flex items-center">
            {r.type === "list" ? (
              <>
                <select className={`${ghostSelect} min-w-0`} aria-label={t.types.list} value={r.list} onChange={(e) => change({ ...r, list: e.target.value, policies: {} })}>
                  {!list && <option value={r.list}>?</option>}
                  {state.lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {list && <span className={`ml-2 shrink-0 text-[11px] ${faint}`}>{t.countShort(list.entries)}</span>}
              </>
            ) : (
              <input
                className="ghost-input font-mono text-[12px]"
                value={r.pattern}
                placeholder={t.placeholders[r.type]}
                spellCheck={false}
                onChange={(e) => change({ ...r, pattern: e.target.value })}
                aria-label={t.pattern}
                aria-invalid={bad}
                title={bad ? t.badPattern : undefined}
              />
            )}
            {hit && <span className="ml-2 shrink-0 text-[10.5px] text-[var(--blue)]">{t.via}</span>}
          </span>
        </td>
        <td>
          <Via state={state} p={p} value={r.target} onChange={(target) => change({ ...r, target })} label={t.target} t={t} />
        </td>
        <td className="max-w-0">
          <input className="ghost-input note-input text-[12px] text-[var(--muted)]" value={r.note} placeholder={`+ ${t.note}`} onChange={(e) => change({ ...r, note: e.target.value })} aria-label={t.note} />
        </td>
        <HitCell n={hits[hitKey(p.id, r.id)]} off={!r.on} />
        <td>
          <RemoveBtn t={t} onClick={remove} />
        </td>
      </tr>
      {r.type === "list" && list && <ListSubRows state={state} p={p} r={r} t={t} hits={hits} change={change} />}
    </>
  );
}

/** For a list rule: where each of the list's policies goes, and where AutoProxy exceptions go. */
function ListSubRows({ state, p, r, t, hits, change }: { state: State; p: SwitchProfile; r: ListRule; t: Strings; hits: Hits; change: (r: Rule) => void }) {
  const list = state.lists.find((l) => l.id === r.list)!;
  const format = list.format === "auto" ? list.detected : list.format;
  const label = (text: ReactNode, title?: string) => (
    <td colSpan={2} className={`!pl-2.5 text-[11px] ${faint}`} title={title}>
      └ {text}
    </td>
  );
  return (
    <>
      {list.policies.map((name) => (
        <tr key={name} className={`sub ${r.on ? "" : "off"}`}>
          <td />
          <td />
          {label(<span className="font-mono">{name}</span>, `${t.policies} — ${t.policiesNote}`)}
          <td>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--muted)]">
              <Dot color={colorOf(state, r.policies[name] ?? (name.toUpperCase() === "DIRECT" ? DIRECT : r.target))} />
              <select
                className={ghostSelect}
                aria-label={name}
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
            </span>
          </td>
          <td />
          <td />
          <td />
        </tr>
      ))}
      {(format === "autoproxy" || format === "switchy") && (
        <tr className={`sub ${r.on ? "" : "off"}`}>
          <td />
          <td />
          {label(t.exceptions)}
          <td>
            <Via state={state} p={p} value={r.exceptions} onChange={(exceptions) => change({ ...r, exceptions })} label={t.exceptions} t={t} small />
          </td>
          <td />
          <HitCell n={hits[hitKey(p.id, r.id, true)]} off={!r.on} />
          <td />
        </tr>
      )}
    </>
  );
}

export { Section, Label };
