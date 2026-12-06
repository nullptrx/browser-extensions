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
  type Scheme,
  type State,
  type SwitchProfile,
} from "../core/model";
import { fallbackKey, hitKey, putDomainRule, type Hits, type TempRules } from "../core/traffic";
import { mutateTemp, planFor, updatePac } from "../store";
import type { Strings } from "../strings";
import { colorOf, Dot, errorText, faint, finalOf, Menu, nameOf, useDismiss, useSession, useStrings, whyOf, type Save } from "../ui";
import { Block, btn, card, code, note, PageHead, PickMenu, primaryBtn, ProfilePick, Row, Seg, smallBtn, Switch, textLink } from "./parts";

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
    <div>
      <PageHead
        lead={<ColorPicker color={profile.color} onPick={(color) => set({ color })} t={t} />}
        title={
          <input
            aria-label={t.name}
            value={profile.name}
            onChange={(e) => set({ name: e.target.value })}
            className="ghost-input !w-auto max-w-[420px] text-[24px] font-semibold tracking-[-0.01em] [field-sizing:content]"
            style={{ marginLeft: -4 }}
          />
        }
        tag={t.kindShort[profile.kind]}
        actions={
          <>
            {state.active === profile.id ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 px-1.5 text-[13px] font-medium text-[var(--green)]">
                <Dot color="currentColor" size={7} />
                {t.active}
              </span>
            ) : (
              <button type="button" className={primaryBtn} onClick={() => save({ ...state, active: profile.id })}>
                {t.use}
              </button>
            )}
            <Menu
              label={t.more_}
              size="large"
              button={<span className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg text-[18px] tracking-[1px] text-[var(--muted)] hover:bg-[var(--hover)]">···</span>}
              items={[
                { id: "duplicate", label: t.duplicate },
                { id: "remove", label: <span className={errorText}>{t.remove}</span> },
              ]}
              onPick={(id) => (id === "remove" ? remove() : duplicate())}
              width={150}
            />
          </>
        }
      >
        {t.leads[profile.kind]}
      </PageHead>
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
    <span ref={box} className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={t.color}
        title={t.color}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="h-3.5 w-3.5 rounded-full"
        style={{ background: color, boxShadow: "0 0 0 3px var(--background), 0 0 0 4px var(--line)" }}
      />
      {open && (
        <div role="radiogroup" aria-label={t.color} className="absolute top-full left-[-8px] z-30 mt-2.5 flex gap-2 rounded-[10px] bg-[var(--card)] p-2.5 shadow-[0_0_0_1px_var(--line),0_10px_28px_-8px_rgb(0_0_0/0.28)]">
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
              className="h-[22px] w-[22px] rounded-full"
              style={{ background: c, boxShadow: color === c ? `0 0 0 2px var(--card), 0 0 0 4px ${c}` : undefined }}
            />
          ))}
        </div>
      )}
    </span>
  );
}

const warn = "text-[var(--amber)]";

/* ---------- Proxy server ---------- */

/** "socks5://user@127.0.0.1:7890", "127.0.0.1:7890" or "[::1]:1080", split up; null when there's nothing to split. */
export function splitAddress(text: string): { scheme?: Scheme; host: string; port?: number } | null {
  const m = /^\s*(?:([a-z0-9]+):\/\/)?(?:[^@/\s]*@)?(\[[0-9a-f:.]+\]|[^:/\s[\]]+)(?::(\d{1,5}))?\/?\s*$/i.exec(text);
  if (!m || (!m[1] && !m[3])) return null;
  const s = m[1]?.toLowerCase();
  const scheme: Scheme | undefined = s === "http" || s === "https" || s === "socks4" ? s : s === "socks5" || s === "socks5h" || s === "socks" ? "socks5" : s === "socks4a" ? "socks4" : undefined;
  return { scheme, host: m[2], port: m[3] ? Number(m[3]) : undefined };
}

/** Proxy apps people often run on their own computer, and the port each listens on for SOCKS5. */
const PRESETS = [
  { name: "Clash", port: 7890 },
  { name: "v2rayN", port: 10808 },
  { name: "Surge", port: 6153 },
  { name: "Shadowsocks", port: 1080 },
];

/** The bypass entries the switches stand for. Anything else is listed under "others". */
const BYPASS_GROUPS = {
  local: ["127.0.0.1", "[::1]", "localhost"],
  plain: ["<local>"],
  lan: ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"],
} as const;
type BypassGroup = keyof typeof BYPASS_GROUPS;
const grouped = new Set<string>(Object.values(BYPASS_GROUPS).flat());

function FixedEditor({ p, set, t }: { p: FixedProfile; set: (x: Partial<FixedProfile>) => void; t: Strings }) {
  const portOk = Number.isInteger(p.port) && p.port > 0 && p.port < 65536;
  const [loginOpen, setLoginOpen] = useState(!!(p.username || p.password));

  function take(text: string): boolean {
    const a = splitAddress(text);
    if (!a) return false;
    set({ host: a.host, ...(a.port ? { port: a.port } : {}), ...(a.scheme ? { scheme: a.scheme } : {}) });
    return true;
  }

  return (
    <>
      <Block title={t.whereTitle} sub={t.whereSub}>
        <div className={`${card} flex flex-col gap-3.5 px-5 py-[18px] max-[620px]:px-4`}>
          <Seg
            label={t.scheme}
            value={p.scheme}
            options={SCHEMES.map((s) => ({ id: s, label: t.schemes[s] }))}
            onChange={(scheme) => set({ scheme, port: p.port === DEFAULT_PORT[p.scheme] ? DEFAULT_PORT[scheme] : p.port })}
          />
          <div className="field-box">
            <span aria-hidden className="shrink-0 pr-0.5 pl-3.5 font-mono text-[15px] text-[var(--faint)]">
              {p.scheme}://
            </span>
            <input
              aria-label={t.host}
              aria-invalid={!p.host}
              className="min-w-[96px] flex-[0_1_220px] px-1"
              value={p.host}
              spellCheck={false}
              placeholder="127.0.0.1"
              onChange={(e) => set({ host: e.target.value.trim() })}
              onPaste={(e) => {
                if (take(e.clipboardData.getData("text"))) e.preventDefault();
              }}
              onBlur={(e) => {
                if (e.target.value.includes(":") && !e.target.value.startsWith("[")) take(e.target.value);
              }}
            />
            <span aria-hidden className="font-mono text-[16px] text-[var(--faint)]">
              :
            </span>
            <input
              aria-label={t.port}
              aria-invalid={!portOk}
              className={`w-[84px] shrink-0 pr-3.5 pl-1.5 ${portOk ? "" : "text-[var(--red)]"}`}
              inputMode="numeric"
              value={p.port || ""}
              onChange={(e) => set({ port: Number(e.target.value.replace(/\D/g, "").slice(0, 5)) })}
            />
          </div>
          {!p.host && <p className={`-mt-1.5 text-[13px] ${errorText}`}>{t.badHost}</p>}
          {!portOk && <p className={`-mt-1.5 text-[13px] ${errorText}`}>{t.badPort}</p>}
          <p className={`-mt-1.5 ${note}`}>{t.pasteHint}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-0.5 text-[13px] text-[var(--faint)]">{t.presets}</span>
            {PRESETS.map((x) => (
              <button key={x.name} type="button" className="chip" onClick={() => set({ scheme: "socks5", host: "127.0.0.1", port: x.port })}>
                {x.name}
                <span className="font-mono text-[12px] text-[var(--faint)]">{x.port}</span>
              </button>
            ))}
          </div>
        </div>
      </Block>
      <Block title={t.bypass} sub={t.bypassSub(p.name)}>
        <Bypass value={p.bypass} onChange={(bypass) => set({ bypass })} t={t} />
      </Block>
      <section className={`${card} mb-8`}>
        <button type="button" aria-expanded={loginOpen} onClick={() => setLoginOpen(!loginOpen)} className="flex w-full items-center gap-3 px-5 py-4 text-left max-[620px]:px-4">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{t.loginTitle}</span>
            <span className={`block ${note}`}>{t.loginDesc}</span>
          </span>
          <span aria-hidden className={`text-[18px] text-[var(--faint)] transition-transform ${loginOpen ? "rotate-90" : ""}`}>
            ›
          </span>
        </button>
        {loginOpen && (
          <div className="flex flex-col gap-3 px-5 pb-[18px] max-[620px]:px-4">
            <div className="grid grid-cols-1 gap-3.5 min-[620px]:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className={note}>{t.username}</span>
                <input className="field" value={p.username} autoComplete="off" spellCheck={false} onChange={(e) => set({ username: e.target.value })} disabled={p.scheme.startsWith("socks")} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={note}>{t.password}</span>
                <input className="field" type="password" value={p.password} autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} disabled={p.scheme.startsWith("socks")} />
              </label>
            </div>
            {p.scheme.startsWith("socks") && <p className={note}>{t.loginSocks}</p>}
          </div>
        )}
      </section>
    </>
  );
}

/** The bypass list: switches for the usual groups, the other entries as tags, and a box to add one. Or as text. */
function Bypass({ value, onChange, t }: { value: string[]; onChange: (v: string[]) => void; t: Strings }) {
  const [asText, setAsText] = useState(false);
  const [adding, setAdding] = useState("");
  const others = value.filter((v) => !grouped.has(v));
  const has = (g: BypassGroup) => BYPASS_GROUPS[g].some((v) => value.includes(v));
  const toggle = (g: BypassGroup, on: boolean) => {
    const set = new Set<string>(BYPASS_GROUPS[g]);
    onChange(on ? [...value.filter((v) => !set.has(v)), ...BYPASS_GROUPS[g]] : value.filter((v) => !set.has(v)));
  };
  const add = () => {
    const items = adding.split(/[\s,;]+/).map((s) => s.trim()).filter((s) => s && !value.includes(s));
    if (items.length) onChange([...value, ...items]);
    setAdding("");
  };
  const tags = (list: readonly string[]) => (
    <span className="flex flex-wrap gap-1">
      {list.map((v) => (
        <code key={v} className={code}>
          {v}
        </code>
      ))}
    </span>
  );
  return (
    <>
      {asText ? (
        <BypassBox value={value} onChange={onChange} />
      ) : (
        <div className={card}>
          <Row title={t.bypassGroups.local.title} desc={tags(BYPASS_GROUPS.local)}>
            <Switch on={has("local")} onChange={(on) => toggle("local", on)} label={t.bypassGroups.local.title} />
          </Row>
          <Row title={t.bypassGroups.plain.title} desc={t.bypassGroups.plain.desc}>
            <Switch on={has("plain")} onChange={(on) => toggle("plain", on)} label={t.bypassGroups.plain.title} />
          </Row>
          <Row title={t.bypassGroups.lan.title} desc={<span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">{tags(BYPASS_GROUPS.lan)}{t.bypassGroups.lan.desc}</span>}>
            <Switch on={has("lan")} onChange={(on) => toggle("lan", on)} label={t.bypassGroups.lan.title} />
          </Row>
          {others.length > 0 && (
            <div className="border-t border-[var(--line)] px-5 py-3.5 max-[620px]:px-4">
              <div>{t.bypassOther}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {others.map((v) => (
                  <span key={v} className="chip !pr-1.5 font-mono !text-[13px]">
                    {v}
                    <button type="button" aria-label={`${t.remove} ${v}`} title={t.remove} onClick={() => onChange(value.filter((x) => x !== v))} className="grid h-5 w-5 place-items-center rounded-full text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--foreground)]">
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
          <form
            className="flex gap-2 border-t border-[var(--line)] px-5 pt-3 pb-3.5 max-[620px]:px-4"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input className="field !h-9 font-mono !text-[13.5px]" value={adding} spellCheck={false} placeholder={t.bypassAdd} aria-label={t.bypassAdd} onChange={(e) => setAdding(e.target.value)} />
            <button type="submit" className={smallBtn} disabled={!adding.trim()}>
              {t.addShort}
            </button>
          </form>
        </div>
      )}
      <button type="button" className={`mt-2.5 ${textLink}`} onClick={() => setAsText(!asText)}>
        {asText ? t.editAsList : t.editAsText}
      </button>
      {asText && <p className={`mt-1 ${note}`}>{t.bypassNote}</p>}
    </>
  );
}

/** A textarea for a list of lines that keeps what is being typed (blank lines, trailing spaces) until it loses focus. */
function BypassBox({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join("\n"));
  useEffect(() => setText(value.join("\n")), [value]);
  return (
    <textarea
      className="field min-h-[160px] font-mono !text-[13px] leading-relaxed"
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
    <Block title={t.pacTitle} sub={t.pacNote}>
      <div className={`${card} flex flex-col gap-3.5 px-5 py-[18px] max-[620px]:px-4`}>
        <Seg label={t.pacTitle} value={p.source} options={(["url", "script"] as const).map((v) => ({ id: v, label: t.pacFrom[v] }))} onChange={(source) => set({ source })} />
        {p.source === "url" ? (
          <>
            <div className="flex items-center gap-2">
              <input className="field font-mono" value={p.url} spellCheck={false} placeholder="https://example.com/proxy.pac" onChange={(e) => set({ url: e.target.value.trim() })} aria-label={t.pacUrl} />
              <button
                type="button"
                className={btn}
                disabled={!p.url || busy}
                onClick={() => {
                  setBusy(true);
                  updatePac(p.id).finally(() => setBusy(false));
                }}
              >
                {busy ? t.updating : t.fetchNow}
              </button>
            </div>
            {p.error ? <p className={`text-[13px] ${errorText}`}>{t.listError(p.error)}</p> : <p className={note}>{p.fetchedAt ? t.fetched(t.ago(Date.now() - p.fetchedAt)) : t.notFetched}</p>}
          </>
        ) : (
          <ScriptBox value={p.script} onChange={(script) => set({ script })} label={t.pacScript} />
        )}
      </div>
    </Block>
  );
}

function ScriptBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <textarea aria-label={label} className="field min-h-[360px] font-mono !text-[13px] leading-relaxed" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onChange(text)} />;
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

/** Columns hidden on narrow screens: the grip, the note and the hit count. */
const wideOnly = "max-[620px]:hidden";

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
  const addPattern = (r: Omit<PatternRule, "id" | "on" | "note">) => setRules([...p.rules, { id: newId(), on: true, note: "", ...r } as PatternRule]);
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
    <div data-switch-editor>
      <div className={`${card} flex min-h-[46px] flex-wrap items-center gap-x-2.5 gap-y-1 px-4 py-2`}>
        <svg aria-hidden viewBox="0 0 24 24" className={`h-[15px] w-[15px] shrink-0 ${faint}`}>
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          className="h-[30px] min-w-[160px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--faint)]"
          value={q}
          placeholder={t.searchOrTest}
          spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t.searchOrTest}
        />
        {decision && (
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-[var(--muted)] max-[620px]:basis-full" title={`${t.answer}: ${decision.answer === "PAC" ? t.kinds.pac : decision.answer}`}>
            <span>{t.goTo}</span>
            <Dot color={colorOf(state, target)} size={8} />
            <b className="font-medium text-[var(--foreground)]">{nameOf(state, target, t)}</b>
            <span className="truncate">· {whyOf(state, decision, t, temp).join(" → ")}</span>
          </span>
        )}
      </div>
      {decision?.needsDns && <p className={`mt-2 px-1 text-[13px] ${warn}`}>{t.needsDns}</p>}
      <p className={`mt-2 mb-5 px-0.5 text-[12.5px] ${faint}`}>{t.testNote}</p>

      <div className={`${card} overflow-hidden`}>
        <table className="rules text-[14px]">
          <thead>
            <tr>
              <th className={`w-[22px] ${wideOnly}`} />
              <th className="w-[26px]" />
              <th className="w-[1%]">{t.cType}</th>
              <th>{t.cPattern}</th>
              <th className="w-[1%]">{t.cVia}</th>
              <th className={`w-[18%] ${wideOnly}`}>{t.cNote}</th>
              <th className={`w-[1%] !text-right ${wideOnly}`} title={t.hitsNote}>
                {t.cHits}
              </th>
              <th className="w-[1%]" />
            </tr>
          </thead>
          <tbody>
            {shownTemp.map((r) => (
              <tr key={r.id} className={`rule-row temp ${hitRule === r.id ? "hit" : ""}`}>
                <td className={wideOnly} />
                <td />
                <td>
                  <span className="type-tag inline-block !bg-[color-mix(in_srgb,#e0a03a_20%,transparent)] !text-[var(--amber)]" title={t.tempNote}>
                    {t.temp}
                  </span>
                </td>
                <td className="max-w-0 truncate font-mono text-[13.5px]">
                  {r.pattern}
                  <span className="ml-2.5 font-sans text-[12.5px] text-[var(--faint)]">{t.tempNote}</span>
                </td>
                <td>
                  <Via state={state} p={p} value={r.target} onChange={(target) => changeTemp({ ...r, target }, r.id)} label={t.target} t={t} />
                </td>
                <td className={wideOnly}>
                  <button type="button" className={textLink} title={t.keepNote} onClick={() => keep(r)}>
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
                <td colSpan={8} className={`!pl-5 text-[13px] ${faint}`}>
                  {t.noMatches}
                </td>
              </tr>
            )}
            {!words && !p.rules.length && !mine.length && (
              <tr>
                <td colSpan={8} className={`!h-auto !py-4 !pl-5 text-[13px] whitespace-normal ${faint}`}>
                  {t.noRules}
                </td>
              </tr>
            )}
            <tr className={`last ${over === p.rules.length ? "over" : ""}`} onDragOver={dragOver(p.rules.length)} onDrop={drop(p.rules.length)}>
              <td className={wideOnly} />
              <td colSpan={2} className="text-[13px] text-[var(--muted)]">
                {t.fallback}
              </td>
              <td className="max-w-0 truncate text-[var(--muted)]">{t.fallbackWhat}</td>
              <td>
                <ProfilePick state={state} t={t} value={p.fallback} onChange={(fallback) => set({ fallback })} except={p.id} label={t.fallback} />
              </td>
              <td className={wideOnly} />
              <HitCell n={hits[fallbackKey(p.id)]} />
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <Composer state={state} p={p} t={t} first={firstProxy} add={addPattern} addList={addList} />
      {warnings.length > 0 && (
        <ul className={`mt-3 flex flex-col gap-1 px-1 text-[13px] ${warn}`}>
          {warnings.map((w) => (
            <li key={w}>{t.warningText(w)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Adding a rule, as a sentence: "Send [domain] [google.com] to [Clash] [Add rule]". */
function Composer({ state, p, t, first, add, addList }: { state: State; p: SwitchProfile; t: Strings; first: string; add: (r: Omit<PatternRule, "id" | "on" | "note">) => void; addList: () => void }) {
  const [type, setType] = useState<ConditionType>("domain");
  const [pattern, setPattern] = useState("");
  const [target, setTarget] = useState(first);
  const draft: PatternRule = { id: "", on: true, type, pattern: pattern.trim(), target, note: "" };
  const bad = badPattern(draft);
  return (
    <form
      className={`${card} mt-3.5 px-5 py-4 max-[620px]:px-4`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.pattern || bad) return;
        add({ type, pattern: draft.pattern, target });
        setPattern("");
      }}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span>{t.send}</span>
        <PickMenu label={t.condition} value={type} options={CONDITION_TYPES.map((c) => ({ id: c, label: t.types[c] }))} onChange={setType} />
        <input
          className="field min-w-[180px] flex-1 !h-9 font-mono"
          value={pattern}
          placeholder={t.placeholders[type]}
          spellCheck={false}
          aria-label={t.pattern}
          aria-invalid={bad}
          onChange={(e) => setPattern(e.target.value)}
        />
        <span>{t.to}</span>
        <ProfilePick state={state} t={t} value={target} onChange={setTarget} except={p.id} label={t.target} />
        <button type="submit" className={`${primaryBtn} !h-[32px] !px-3 !text-[13px]`} disabled={!draft.pattern || bad}>
          {t.addRuleRow}
        </button>
      </div>
      <p className={`mt-2.5 ${bad ? errorText + " text-[13px]" : note}`}>{bad ? t.badPattern : t.typeNotes[type]}</p>
      <div className="mt-3 border-t border-dashed border-[var(--line)] pt-3">
        <button type="button" className={textLink} onClick={addList} title={state.lists.length ? undefined : t.noLists}>
          + {t.addListRule}
        </button>
      </div>
    </form>
  );
}

/** Where a rule sends traffic. */
function Via({ state, p, value, onChange, label, t }: { state: State; p: SwitchProfile; value: string; onChange: (v: string) => void; label: string; t: Strings }) {
  return <ProfilePick state={state} t={t} value={value} onChange={onChange} except={p.id} label={label} />;
}

function HitCell({ n, off }: { n: number | undefined; off?: boolean }) {
  return <td className={`tabular text-right text-[12.5px] text-[var(--faint)] ${wideOnly}`}>{off ? "—" : n ? n.toLocaleString() : "0"}</td>;
}

function RemoveBtn({ t, onClick }: { t: Strings; onClick: () => void }) {
  return (
    <button type="button" className={`grid h-6 w-6 place-items-center rounded-md text-[16px] leading-none ${faint} hover:bg-[var(--hover)] hover:text-[var(--foreground)]`} onClick={onClick} aria-label={t.remove} title={t.remove}>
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
        <td className={wideOnly}>
          {move && (
            <button
              type="button"
              aria-label={t.drag}
              title={t.drag}
              className={`grip cursor-grab text-[12px] tracking-[-2px] ${faint} hover:text-[var(--foreground)] active:cursor-grabbing`}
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
          <input type="checkbox" checked={r.on} onChange={(e) => change({ ...r, on: e.target.checked })} aria-label={t.enabled} className="h-[15px] w-[15px] align-middle accent-[var(--switch-on)]" />
        </td>
        <td>
          <select
            className="type-tag"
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
                <select className="ghost-select min-w-0 font-medium" aria-label={t.types.list} value={r.list} onChange={(e) => change({ ...r, list: e.target.value, policies: {} })}>
                  {!list && <option value={r.list}>?</option>}
                  {state.lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {list && <span className={`ml-2 shrink-0 text-[12.5px] ${faint}`}>{t.entries(list.entries)}</span>}
              </>
            ) : (
              <input
                className="ghost-input font-mono text-[13.5px]"
                value={r.pattern}
                placeholder={t.placeholders[r.type]}
                spellCheck={false}
                onChange={(e) => change({ ...r, pattern: e.target.value })}
                aria-label={t.pattern}
                aria-invalid={bad}
                title={bad ? t.badPattern : undefined}
              />
            )}
            {hit && <span className="ml-2 shrink-0 text-[12px] text-[var(--blue)]">{t.via}</span>}
          </span>
        </td>
        <td>
          <Via state={state} p={p} value={r.target} onChange={(target) => change({ ...r, target })} label={t.target} t={t} />
        </td>
        <td className={`max-w-0 ${wideOnly}`}>
          <input className="ghost-input note-input text-[13px] text-[var(--muted)]" value={r.note} placeholder={`+ ${t.note}`} onChange={(e) => change({ ...r, note: e.target.value })} aria-label={t.note} />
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
    <td colSpan={2} className={`!pl-2.5 text-[12.5px] ${faint}`} title={title}>
      └ {text}
    </td>
  );
  return (
    <>
      {list.policies.map((name) => (
        <tr key={name} className={`sub ${r.on ? "" : "off"}`}>
          <td className={wideOnly} />
          <td />
          {label(<span className="font-mono">{name}</span>, `${t.policies} — ${t.policiesNote}`)}
          <td>
            <ProfilePick
              state={state}
              t={t}
              label={name}
              value={r.policies[name] ?? ""}
              except={p.id}
              extra={[{ id: "", label: name.toUpperCase() === "DIRECT" ? t.direct : nameOf(state, r.target, t) }]}
              onChange={(id) => {
                const policies = { ...r.policies };
                if (id) policies[name] = id;
                else delete policies[name];
                change({ ...r, policies });
              }}
            />
          </td>
          <td className={wideOnly} />
          <td className={wideOnly} />
          <td />
        </tr>
      ))}
      {(format === "autoproxy" || format === "switchy") && (
        <tr className={`sub ${r.on ? "" : "off"}`}>
          <td className={wideOnly} />
          <td />
          {label(t.exceptions)}
          <td>
            <Via state={state} p={p} value={r.exceptions} onChange={(exceptions) => change({ ...r, exceptions })} label={t.exceptions} t={t} />
          </td>
          <td className={wideOnly} />
          <HitCell n={hits[hitKey(p.id, r.id, true)]} off={!r.on} />
          <td />
        </tr>
      )}
    </>
  );
}

