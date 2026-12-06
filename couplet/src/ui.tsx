/** Small pieces shared by the popup, the options page and the documents page. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ready } from "./core/engines";
import { languageName, languages, AUTO } from "./core/languages";
import { AUTO_EXPERT, isOpenAi, OPENAI_PRESETS, openAiService, type EngineId, type Settings } from "./core/settings";
import { Icon } from "./icons";
import { loadSettings, onSettings, saveSettings, uiLang } from "./store";
import { strings, type Strings } from "./strings";

export function useSettings(): { s: Settings | null; save: (s: Settings) => void; t: Strings } {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    let alive = true;
    loadSettings().then((x) => alive && setS(x));
    const stop = onSettings((x) => alive && setS(x));
    return () => {
      alive = false;
      stop();
    };
  }, []);
  const save = useCallback((next: Settings) => {
    setS(next);
    void saveSettings(next);
  }, []);
  const lang = s ? uiLang(s) : navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);
  return { s, save, t: strings[lang] };
}

export const select =
  "rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 py-1.5 text-[13px] outline-none focus:border-[var(--muted)] disabled:opacity-50";
export const input =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--muted)]";
export const textarea = `${input} font-mono text-[12.5px] leading-relaxed`;

/** A language menu; `auto` adds "Detect" at the top. */
export function LanguageSelect({ value, onChange, auto, t, className = select, label }: { value: string; onChange: (v: string) => void; auto?: boolean; t: Strings; className?: string; label: string }) {
  return (
    <select className={className} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {auto && <option value={AUTO}>{languageName(AUTO, t.lang)}</option>}
      {languages.map((l) => (
        <option key={l.code} value={l.code}>
          {l[t.lang]}
          {l[t.lang] !== l.self ? ` · ${l.self}` : ""}
        </option>
      ))}
    </select>
  );
}

/** The languages as <option>s; with `autoLabel`, "Detect" (shown as that label) comes first. */
export function languageOptions(t: Strings, autoLabel?: string) {
  return (
    <>
      {autoLabel !== undefined && <option value={AUTO}>{autoLabel}</option>}
      {languages.map((l) => (
        <option key={l.code} value={l.code}>
          {l[t.lang]}
        </option>
      ))}
    </>
  );
}

export const Logo = ({ size = 28 }: { size?: number }) => <img src={new URL("./icon.webp", import.meta.url).href} alt="" width={size} height={size} className="shrink-0" />;

/* ---------- Services and experts ---------- */

const logo = (file: string) => new URL(`./logos/${file}`, import.meta.url).href;
/** Each company's own mark, unchanged, for the service pickers only (never in Couplet's own icon or listing). */
const LOGOS: Record<string, string> = {
  google: logo("google-translate.png"),
  microsoft: logo("microsoft.png"),
  deepl: logo("deepl.svg"),
  openai: logo("openai.svg"),
  claude: logo("claude.svg"),
  gemini: logo("gemini.svg"),
  deepseek: logo("deepseek.svg"),
  openrouter: logo("openrouter.svg"),
  ollama: logo("ollama.png"),
};
/** Colours for services without a logo: the first letters of the name go on a tile of this colour. */
const TILE: Record<string, string> = { groq: "#f55036", moonshot: "#3b3e44", qwen: "#615ced", zhipu: "#3859ff", siliconflow: "#7c3aed", xai: "#3b3e44", lmstudio: "#4d5bce" };
const hue = (name: string) => `hsl(${[...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)} 45% 48%)`;
const initials = (name: string) => {
  const words = name.replace(/\(.*\)/, "").trim().split(/[\s_-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
};

const origin = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
};
/** A custom service at a known provider's address (api.openai.com, api.deepseek.com, …) gets that provider's mark. */
const presetAt = (url: string) => (origin(url) ? OPENAI_PRESETS.find((p) => p.baseUrl && origin(p.baseUrl) === origin(url))?.id : undefined);

/** A service's tile: its logo on white, or its initials on a colour; greyed out when it isn't ready. */
export function ServiceIcon({ s, engine, size = "", off }: { s: Settings; engine: EngineId; size?: "" | "lg"; off?: boolean }) {
  const o = openAiService(s.config, engine);
  const key = o ? (o.api === "anthropic" ? "claude" : o.preset === "custom" ? (presetAt(o.baseUrl) ?? "custom") : o.preset) : engine;
  const cls = `svc ${size} ${off ? "off" : ""}`;
  if (LOGOS[key])
    return (
      <i aria-hidden className={`${cls} logo`}>
        <img src={LOGOS[key]} alt="" />
      </i>
    );
  if (engine === "browser")
    return (
      <i aria-hidden className={cls} style={{ "--c": "#6b7380" } as React.CSSProperties}>
        <Icon name="browser" size={size === "lg" ? 16 : 10} strokeWidth={2.4} />
      </i>
    );
  const name = o?.name ?? "AI";
  return (
    <i aria-hidden className={cls} style={{ "--c": TILE[key] ?? hue(name) } as React.CSSProperties}>
      {initials(name)}
    </i>
  );
}

/** Whether a service has what it needs (a key, an address) to be picked. */
export const serviceReady = (s: Settings, engine: EngineId) => engine === "browser" || !ready(engine, s.config);
/** Services that run on this computer: the browser's translator and local OpenAI-compatible servers. */
export const onDevice = (s: Settings, engine: EngineId) =>
  engine === "browser" || (isOpenAi(engine) && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(openAiService(s.config, engine)?.baseUrl ?? ""));

const EXPERT_TILE: Record<string, [string, string]> = {
  auto: ["A", "#2f7cf6"],
  general: ["文", "#62666b"],
  idiomatic: ["意", "#c2862a"],
  plain: ["Aa", "#1e9e9a"],
  spoken: ["Hi", "#7a63d4"],
  tech: ["</>", "#2b7de9"],
  academic: ["∑", "#6a5be0"],
  news: ["N", "#c4552b"],
  fiction: ["“", "#b0458a"],
  social: ["#", "#e0763a"],
  legal: ["§", "#5f6b7a"],
  medical: ["+", "#d64545"],
  finance: ["%", "#2f9c5c"],
};

/** An expert's tile: a sign for a built-in one, the first letter of a custom one's name. */
export function ExpertIcon({ s, id, small }: { s: Settings; id: string; small?: boolean }) {
  const [sign, c] = EXPERT_TILE[id] ?? [(s.experts.find((e) => e.id === id)?.name ?? "?").slice(0, 1).toUpperCase(), "#a07a12"];
  return (
    <i aria-hidden className={`xi ${small ? "sm" : ""}`} style={{ "--c": c } as React.CSSProperties}>
      {sign}
    </i>
  );
}
export const isAutoExpert = (id: string) => id === AUTO_EXPERT;

/* ---------- Menus and switches ---------- */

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

export type MenuItem =
  | { id: string; label: ReactNode; icon?: ReactNode; side?: ReactNode; checked?: boolean; dim?: boolean }
  | { sep: true }
  | { head: ReactNode };

/** A button that opens a list of choices below it. Closes on a choice, a click elsewhere or Escape. */
export function Menu({
  label,
  button,
  items,
  onPick,
  footer,
  align = "right",
  width = 216,
  className = "",
}: {
  label: string;
  button: ReactNode;
  items: MenuItem[];
  onPick: (id: string) => void;
  footer?: (close: () => void) => ReactNode;
  align?: "left" | "right";
  width?: number;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<React.CSSProperties>({});
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(box, open, close);
  // The list is fixed to the window, so a panel that clips its contents can't cut it off. It opens upward when
  // there's no room below, and closes when the page scrolls away from it. It's placed again when its items
  // change (a list that arrives after "Fetching…"); once it has gone up it stays up while open, so it doesn't jump.
  const up = useRef(false);
  useLayoutEffect(() => {
    if (!open) up.current = false;
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const h = list.current?.scrollHeight ?? 0;
    const below = innerHeight - r.bottom - 8;
    const x = align === "right" ? { left: Math.max(4, r.right - width) } : { left: Math.max(4, Math.min(r.left, innerWidth - width - 4)) };
    up.current ||= h > below && r.top > below;
    setAt(up.current ? { ...x, bottom: innerHeight - r.top + 4, maxHeight: r.top - 8 } : { ...x, top: r.bottom + 4, maxHeight: below });
  }, [open, align, width, items.length]);
  useLayoutEffect(() => {
    if (!open) return;
    const away = (e: Event) => !list.current?.contains(e.target as Node) && close();
    addEventListener("scroll", away, true);
    addEventListener("resize", close);
    return () => {
      removeEventListener("scroll", away, true);
      removeEventListener("resize", close);
    };
  }, [open, close]);
  return (
    <span ref={box} className={`relative inline-flex min-w-0 ${className}`}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)} className="inline-flex min-w-0 items-center gap-[5px] rounded-md">
        {button}
      </button>
      {open && (
        <div
          ref={list}
          role="menu"
          className="fixed z-50 overflow-y-auto rounded-[9px] bg-[var(--card)] p-1 text-[12px] font-normal text-[var(--foreground)] shadow-[0_0_0_1px_var(--line),0_10px_28px_-8px_rgb(0_0_0/0.28)]"
          style={{ width, ...at, visibility: "top" in at || "bottom" in at ? undefined : "hidden" }}
        >
          {items.map((it, i) =>
            "sep" in it ? (
              <div key={i} className="mx-1.5 my-[3px] h-px bg-[var(--line)]" />
            ) : "head" in it ? (
              <div key={i} className="px-2 pt-1 pb-[3px] text-[10.5px] text-[var(--faint)]">
                {it.head}
              </div>
            ) : (
              <button
                key={it.id}
                type="button"
                role="menuitemradio"
                aria-checked={!!it.checked}
                onClick={() => {
                  setOpen(false);
                  onPick(it.id);
                }}
                className={`flex h-[26px] w-full items-center gap-2 rounded-md px-2 text-left whitespace-nowrap hover:bg-[var(--hover)] ${it.dim ? "text-[var(--faint)]" : ""}`}
              >
                {it.icon}
                <span className="min-w-0 truncate">{it.label}</span>
                {it.side !== undefined && <span className="ml-auto pl-2 text-[10.5px] text-[var(--faint)]">{it.side}</span>}
                {it.checked && <span className={`${it.side !== undefined ? "ml-2" : "ml-auto"} text-[11px]`}>✓</span>}
              </button>
            ),
          )}
          {footer && footer(close)}
        </div>
      )}
    </span>
  );
}

/** The small arrow after a value that opens a menu. */
export const Chevron = () => <span aria-hidden className="chev" />;

/** Two or three choices side by side. */
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <span role="group" aria-label={label} className="seg">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </span>
  );
}

/** A tick box drawn like the rest of the interface. */
export function Tick({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[3.5px] ${on ? "bg-[var(--button)]" : "shadow-[inset_0_0_0_1.3px_var(--faint)]"}`}
    >
      {on && <span className="mt-[-1px] h-[3.5px] w-[6px] -rotate-45 border-b-[1.4px] border-l-[1.4px] border-[var(--button-fg)]" />}
    </span>
  );
}
