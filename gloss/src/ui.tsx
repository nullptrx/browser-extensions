/** Small pieces shared by the popup, the options page and the documents page. */
import { useCallback, useEffect, useState } from "react";
import { languageName, languages, AUTO } from "./core/languages";
import type { Settings } from "./core/settings";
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

export const Logo = ({ size = 28 }: { size?: number }) => <img src={new URL("./icon.webp", import.meta.url).href} alt="" width={size} height={size} className="shrink-0" />;
