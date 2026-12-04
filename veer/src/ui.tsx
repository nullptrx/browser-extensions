/** Small pieces shared by the popup and the options page. */
import { useCallback, useEffect, useState } from "react";
import { answerOf, type Decision, type Origin } from "./core/engine";
import { DIRECT, findList, findProfile, SYSTEM, type Profile, type State } from "./core/model";
import { loadState, onStored, saveState } from "./store";
import { langOf, strings, type Strings } from "./strings";

export function useStrings(state: State | null): Strings {
  const lang = langOf(state?.options.language ?? "auto");
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);
  return strings[lang];
}

export const nameOf = (state: State, id: string, t: Strings) =>
  id === DIRECT ? t.direct : id === SYSTEM ? t.system : findProfile(state, id)?.name ?? "?";

export const colorOf = (state: State, id: string) => (id === DIRECT ? "#8a8f98" : id === SYSTEM ? "#5f6b7a" : findProfile(state, id)?.color ?? "#8a8f98");

/** One line describing a profile: its server, its PAC source or how many rules it has. */
export function summaryOf(p: Profile, t: Strings): string {
  if (p.kind === "fixed") return `${t.schemes[p.scheme]} ${p.host}:${p.port}`;
  if (p.kind === "pac") return p.source === "url" ? p.url || t.kinds.pac : t.kinds.pac;
  return `${t.kinds.switch} · ${t.rulesCount(p.rules.filter((r) => r.on).length)}`;
}

export function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />;
}

/** The rule (and list entry) that matched, in words. */
export function describeOrigin(state: State, profileId: string, origin: Origin | undefined, t: Strings): string {
  if (!origin) return "";
  const p = findProfile(state, profileId);
  if (origin.rule.startsWith("bypass:")) return `${t.bypass}: ${p && p.kind === "fixed" ? p.bypass[Number(origin.rule.slice(7))] : ""}`;
  if (!p || p.kind !== "switch") return "";
  const rule = p.rules.find((r) => r.id === origin.rule);
  if (!rule) return "";
  if (rule.type !== "list") return `${t.types[rule.type]} ${rule.pattern}`;
  const list = findList(state, rule.list);
  const e = origin.entry;
  return `${list?.name ?? t.types.list}${e ? `: ${origin.exception ? "@@" : ""}${e.v}${e.policy ? ` → ${e.policy}` : ""}` : ""}`;
}

/** Options for a "send to" menu: direct first, then every profile except `except` and the system one. */
export function TargetOptions({ state, except, t }: { state: State; except?: string; t: Strings }) {
  return (
    <>
      <option value={DIRECT}>{t.direct}</option>
      {state.profiles
        .filter((p) => p.id !== except)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </>
  );
}

export type Save = (s: State) => void;

export const select =
  "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1.5 text-[13px] outline-none focus:border-[var(--muted)] disabled:opacity-50";
export const input =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--muted)]";

/** Where a request goes and which rules sent it there. */
export function Explain({ state, decision }: { state: State; decision: Decision }) {
  const t = useStrings(state);
  const last = decision.path[decision.path.length - 1];
  const final =
    decision.answer === "DIRECT" ? DIRECT : decision.answer === "PAC" ? last.profile : state.profiles.find((p) => p.kind === "fixed" && answerOf(p) === decision.answer)?.id ?? "";
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-[var(--card)] px-3 py-2 text-[12.5px] shadow-[0_0_0_1px_var(--line)]">
      <span className="flex items-center gap-2">
        <span className="text-[var(--muted)]">{t.goesTo}</span>
        <Dot color={final ? colorOf(state, final) : "#8a8f98"} size={8} />
        <span className="font-medium">{final ? nameOf(state, final, t) : decision.answer}</span>
      </span>
      {decision.path
        .filter((s) => s.origin || s.fallback)
        .map((s, i) => (
          <span key={i} className="truncate text-[11.5px] text-[var(--muted)]" title={describeOrigin(state, s.profile, s.origin, t)}>
            {nameOf(state, s.profile, t)}: {s.fallback ? t.byFallback : `${t.via} ${describeOrigin(state, s.profile, s.origin, t)}`}
          </span>
        ))}
      {decision.needsDns && !state.options.resolveIp && <span className="text-[11.5px] text-[var(--muted)]">{t.needsDns}</span>}
    </div>
  );
}


/** The state, kept current with changes from any page; `save` writes a whole new state. */
export function useStore(): { state: State | null; save: (s: State) => void } {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () =>
      loadState().then((s) => {
        if (alive) setState(s);
      });
    read();
    const stop = onStored((keys) => {
      if (keys.includes("state")) read();
    });
    return () => {
      alive = false;
      stop();
    };
  }, []);
  const save = useCallback((s: State) => {
    setState(s);
    saveState(s);
  }, []);
  return { state, save };
}

