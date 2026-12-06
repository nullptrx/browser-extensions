/** Small pieces shared by the popup and the options page. */
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { answerOf, type Decision, type Origin } from "./core/engine";
import { DIRECT, findList, findProfile, SYSTEM, type Profile, type State, type Theme } from "./core/model";
import type { TempRules } from "./core/traffic";
import { loadState, onSession, onStored, saveState, sessionGet } from "./store";
import { langOf, strings, type Strings } from "./strings";

export function useStrings(state: State | null): Strings {
  const lang = langOf(state?.options.language ?? "auto");
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);
  return strings[lang];
}

/* ---------- Theme ---------- */

/**
 * The theme goes on <html data-theme> as "light" or "dark", which style.css reads: the chosen one, or for
 * "system" the browser's, followed as it changes. The choice is also kept in localStorage so the next page opens
 * in it at once, before the saved state has been read.
 */
const THEME_KEY = "veer-theme";
const systemDark = matchMedia("(prefers-color-scheme: dark)");
let chosen: Theme = (localStorage.getItem(THEME_KEY) as Theme | null) ?? "system";
function applyTheme() {
  document.documentElement.dataset.theme = chosen === "system" ? (systemDark.matches ? "dark" : "light") : chosen;
}
applyTheme();
systemDark.addEventListener("change", applyTheme);

export function useTheme(state: State | null) {
  const theme = state?.options.theme;
  useEffect(() => {
    if (!theme) return;
    chosen = theme;
    applyTheme();
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
}

/* ---------- Looks ---------- */

/** A panel: the compact card the options page is built from. */
export const panel = "rounded-[14px] border border-[var(--line)] bg-[var(--card)]";
/** A form field. */
export const input =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-2.5 py-1.5 text-[12.5px] outline-none focus:border-[var(--muted)]";
/** A drop-down with a border. */
export const select =
  "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1 text-[12.5px] outline-none focus:border-[var(--muted)] disabled:opacity-50";
/** A drop-down that looks like text with a small arrow until it is pointed at (see style.css). */
export const ghostSelect = "ghost-select";
/** A small text button. */
export const link = "whitespace-nowrap text-[11.5px] text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-50";
/** The one dark button a screen may have. */
export const darkBtn = "whitespace-nowrap rounded-full bg-[var(--button)] px-3 py-1 text-[11.5px] text-[var(--button-fg)] hover:opacity-90 disabled:opacity-50";
/** A small outlined button. */
export const smallBtn = "whitespace-nowrap rounded-full border border-[var(--line)] px-2.5 py-0.5 text-[11.5px] hover:border-[var(--muted)] disabled:opacity-50";
export const errorText = "text-[var(--red)]";
export const faint = "text-[var(--faint)]";

/* ---------- Names and colours ---------- */

export const nameOf = (state: State, id: string, t: Strings) =>
  id === DIRECT ? t.direct : id === SYSTEM ? t.system : findProfile(state, id)?.name ?? "?";

export const colorOf = (state: State, id: string) => (id === DIRECT ? "#8a8f98" : id === SYSTEM ? "#6f7b8a" : findProfile(state, id)?.color ?? "#8a8f98");

/** One line describing a profile: its server, its PAC source or how many rules it has. */
export function summaryOf(p: Profile, t: Strings): string {
  if (p.kind === "fixed") return `${p.host}:${p.port}`;
  if (p.kind === "pac") return p.source === "url" ? (p.url || t.kinds.pac).replace(/^https?:\/\//, "") : t.kinds.pac;
  return t.rulesCount(p.rules.filter((r) => r.on).length);
}

export function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />;
}

/** A profile's dot and name. */
export function Target({ state, id, t }: { state: State; id: string; t: Strings }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Dot color={colorOf(state, id)} />
      <span className="truncate">{nameOf(state, id, t)}</span>
    </span>
  );
}

/* ---------- Decisions ---------- */

/** The profile a decision ends at: a proxy, a PAC profile, or DIRECT. */
export function finalOf(state: State, d: Decision): string {
  if (d.answer === "DIRECT") return DIRECT;
  const last = d.path[d.path.length - 1];
  if (d.answer === "PAC") return last.profile;
  return state.profiles.find((p) => p.kind === "fixed" && answerOf(p) === d.answer)?.id ?? DIRECT;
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
  const what = e?.v ? `: ${origin.exception ? "@@" : ""}${e.v}` : "";
  return `${list?.name ?? t.types.list}${what}${e?.policy ? ` → ${e.policy}` : ""}`;
}

/**
 * Why a request goes where it goes, one short line per auto switch profile passed: "Rule 2 · Domain github.com",
 * "Rule 4 · GFWList: google.com", "No match, everything else". Temporary rules are counted with the rules.
 */
export function whyOf(state: State, d: Decision, t: Strings, temp: TempRules = {}): string[] {
  return d.path
    .filter((s) => s.origin || s.fallback)
    .map((s) => {
      if (s.fallback) return t.byFallback;
      const o = s.origin!;
      const tr = temp[s.profile]?.find((r) => r.id === o.rule);
      if (tr) return `${t.temp} · ${t.types[tr.type]} ${tr.pattern}`;
      const p = findProfile(state, s.profile);
      const i = p?.kind === "switch" ? p.rules.findIndex((r) => r.id === o.rule) : -1;
      const what = describeOrigin(state, s.profile, o, t);
      return i >= 0 ? `${t.ruleN(i + 1)} · ${what}` : what;
    });
}

/* ---------- A small menu ---------- */

/** Calls `close` on a click outside `box` or on Escape, while `open`. */
export function useDismiss(box: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [box, open, close]);
}

export type MenuItem = { id: string; label: ReactNode; color?: string; checked?: boolean };

/**
 * A button that opens a list of choices below it. `footer` goes under the choices (a "temporary" switch, say).
 * Closes on a choice, a click elsewhere or Escape.
 */
export function Menu({
  label,
  button,
  title,
  items,
  onPick,
  footer,
  align = "right",
  width = 200,
  size = "small",
}: {
  label: string;
  button: ReactNode;
  title?: ReactNode;
  items: MenuItem[];
  onPick: (id: string) => void;
  footer?: ReactNode;
  align?: "left" | "right";
  width?: number;
  /** "large" for the options page (14px text), "small" for the popup. */
  size?: "small" | "large";
}) {
  const big = size === "large";
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useDismiss(box, open, () => setOpen(false));
  return (
    <span ref={box} className="relative inline-flex min-w-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)} className="inline-flex min-w-0 items-center rounded-md">
        {button}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-30 mt-1 rounded-[9px] bg-[var(--card)] p-1 ${big ? "text-[13.5px]" : "text-[12px]"} font-normal text-[var(--foreground)] shadow-[0_0_0_1px_var(--line),0_10px_28px_-8px_rgb(0_0_0/0.28)] ${align === "right" ? "right-0" : "left-0"}`}
          style={{ width }}
        >
          {title && <div className="truncate px-2 pt-1 pb-0.5 font-mono text-[10.5px] text-[var(--faint)]">{title}</div>}
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitemradio"
              aria-checked={!!it.checked}
              onClick={() => {
                setOpen(false);
                onPick(it.id);
              }}
              className={`flex ${big ? "h-8 px-2.5" : "h-[26px] px-2"} w-full items-center gap-2 rounded-md text-left hover:bg-[var(--hover)]`}
            >
              {it.color && <Dot color={it.color} />}
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.checked && <span className="text-[11px]">✓</span>}
            </button>
          ))}
          {footer && <div className="mt-1 border-t border-[var(--line)] pt-1">{footer}</div>}
        </div>
      )}
    </span>
  );
}

/** The small arrow after a value that opens a menu. */
export const Chevron = () => <span aria-hidden className="chev" />;

/** Where rules may send traffic, as menu items: direct first, then every profile except `except`. */
export function targetItems(state: State, t: Strings, except: string, current?: string): MenuItem[] {
  return [DIRECT, ...state.profiles.filter((p) => p.id !== except).map((p) => p.id)].map((id) => ({ id, label: nameOf(state, id, t), color: colorOf(state, id), checked: id === current }));
}

/** Options for a native "send to" drop-down: direct first, then every profile except `except`. */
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

/* ---------- State ---------- */

export type Save = (s: State) => void;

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

/** A memory-only value (temporary rules, hit counts, a tab's hosts), kept current. */
export function useSession<T>(key: string | null, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const read = () =>
      sessionGet<T>(key).then((v) => {
        if (alive) setValue(v ?? fallback);
      });
    read();
    const stop = onSession((keys) => {
      if (keys.includes(key)) read();
    });
    return () => {
      alive = false;
      stop();
    };
    // `fallback` is a constant at each call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return value;
}
