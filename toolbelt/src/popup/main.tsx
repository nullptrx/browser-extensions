import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { htmlLang } from "../../../shared/i18n";
import { localeOf, openTool, useSettings } from "../env";
import { shell } from "../strings";
import "../style.css";
import { ToolIcon } from "../ToolIcon";
import { searchTools } from "../tools";

function Popup() {
  const [settings, update] = useSettings();
  const locale = localeOf(settings);
  const t = shell[locale];
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const found = useMemo(() => searchTools(query), [query]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
  }, [locale]);
  useEffect(() => setActive(0), [query]);
  useEffect(() => inputRef.current?.focus(), []);

  const open = (id: string) => openTool(id).then(() => window.close());

  return (
    <div className="flex w-[340px] flex-col gap-3 p-3">
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(found.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter" && found[active]) open(found[active].id);
        }}
        placeholder={t.search}
        aria-label={t.search}
        spellCheck={false}
        className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-[13.5px] outline-none placeholder:text-[var(--muted)] focus:border-[var(--muted)]"
      />
      {found.length ? (
        <ul className="flex flex-col gap-0.5">
          {found.map((x, i) => (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => open(x.id)}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left ${i === active ? "bg-[var(--card)] shadow-[0_0_0_1px_var(--line)]" : ""}`}
              >
                <ToolIcon tool={x} size={32} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[13.5px] font-medium">{x.name[locale]}</span>
                  <span className="truncate text-[12px] text-[var(--muted)]">{x.summary[locale]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2.5 py-3 text-[13px] text-[var(--muted)]">{t.noMatch}</p>
      )}
      <label className="flex cursor-pointer items-center gap-2.5 border-t border-[var(--line)] px-2.5 pt-3 pb-1 text-[13px]">
        <input type="checkbox" checked={settings.autoJson} onChange={(e) => update({ autoJson: e.target.checked })} className="h-4 w-4 accent-[var(--button)]" />
        {t.autoJson}
      </label>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-1.5 pb-1 text-[13px]">
        <span className="text-[var(--muted)]">{t.openIn}</span>
        <div role="radiogroup" aria-label={t.openIn} className="flex rounded-full border border-[var(--line)] p-0.5">
          {(["tab", "window"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={settings.openIn === v}
              onClick={() => update({ openIn: v })}
              className={`rounded-full px-2.5 py-0.5 text-[12.5px] ${settings.openIn === v ? "bg-[var(--button)] text-[var(--button-fg)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}
            >
              {t.openIns[v]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
