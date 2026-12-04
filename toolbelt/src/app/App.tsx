import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { htmlLang, type Locale } from "../../../shared/i18n";
import { localeOf, moveApp, useSettings, type Settings } from "../env";
import { shell } from "../strings";
import { ToolIcon } from "../ToolIcon";
import { groups, searchTools, tools, type ToolEntry } from "../tools";

const toolFromUrl = () => {
  const id = new URLSearchParams(location.search).get("tool");
  return tools.find((t) => t.id === id) ?? tools[0];
};

/**
 * Text handed over by the page that opened this one (the JSON page viewer's "Edit in Toolbelt").
 * The opener waits for "ready" and answers with the text; nothing is written to storage.
 */
function useHandoff(): string | undefined {
  const [text, setText] = useState<string>();
  useEffect(() => {
    if (!window.opener || new URLSearchParams(location.search).get("handoff") !== "1") return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== window.opener) return;
      if (e.data?.type === "toolbelt-handoff" && typeof e.data.text === "string") setText(e.data.text);
    };
    window.addEventListener("message", onMessage);
    window.opener.postMessage({ type: "toolbelt-ready" }, location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return text;
}

function ToolList({ locale, current, onPick, query }: { locale: Locale; current: string; onPick: (t: ToolEntry) => void; query: string }) {
  const t = shell[locale];
  const found = useMemo(() => searchTools(query), [query]);
  if (!found.length) return <p className="px-3 py-2 text-[13px] text-[var(--muted)]">{t.noMatch}</p>;
  return (
    <nav className="flex flex-col gap-4">
      {groups.map((g) => {
        const list = found.filter((x) => x.group === g.id);
        if (!list.length) return null;
        return (
          <div key={g.id} className="flex flex-col gap-0.5">
            <h2 className="px-3 pb-1 text-[11px] font-medium tracking-wide text-[var(--muted)]">{g.name[locale]}</h2>
            {list.map((x) => (
              <a
                key={x.id}
                href={`?tool=${x.id}`}
                aria-current={x.id === current ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  onPick(x);
                }}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition ${
                  x.id === current ? "bg-[var(--card)] font-medium shadow-[0_0_0_1px_var(--line)]" : "text-[var(--muted)] hover:bg-[color-mix(in_srgb,var(--foreground)_5%,transparent)] hover:text-[var(--foreground)]"
                }`}
              >
                <ToolIcon tool={x} size={24} />
                <span className="min-w-0 truncate">{x.name[locale]}</span>
              </a>
            ))}
          </div>
        );
      })}
    </nav>
  );
}

/** The folded sidebar: one icon per tool, the groups split by a short line. */
function ToolRail({ locale, current, onPick }: { locale: Locale; current: string; onPick: (t: ToolEntry) => void }) {
  return (
    <nav className="flex flex-col items-center gap-1">
      {groups.map((g, i) => (
        <div key={g.id} className="flex flex-col items-center gap-1">
          {i > 0 && <span aria-hidden className="my-1.5 h-px w-6 bg-[var(--line)]" />}
          {tools
            .filter((x) => x.group === g.id)
            .map((x) => (
              <a
                key={x.id}
                href={`?tool=${x.id}`}
                title={x.name[locale]}
                aria-label={x.name[locale]}
                aria-current={x.id === current ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  onPick(x);
                }}
                className={`grid h-10 w-10 place-items-center rounded-xl transition ${
                  x.id === current ? "bg-[var(--card)] shadow-[0_0_0_1px_var(--line)]" : "opacity-75 hover:bg-[color-mix(in_srgb,var(--foreground)_5%,transparent)] hover:opacity-100"
                }`}
              >
                <ToolIcon tool={x} size={26} />
              </a>
            ))}
        </div>
      ))}
    </nav>
  );
}

const railBtn = "grid h-9 w-9 place-items-center rounded-xl text-[var(--muted)] transition hover:bg-[color-mix(in_srgb,var(--foreground)_6%,transparent)] hover:text-[var(--foreground)]";

/** A panel with a line down its left side and an arrow: the sidebar toggle. */
function SidebarGlyph({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2.25" y="3" width="13.5" height="12" rx="2.5" />
      <path d="M6.75 3v12" />
      <path d={open ? "M11.5 7.25 9.75 9l1.75 1.75" : "M10 7.25 11.75 9 10 10.75"} />
    </svg>
  );
}

const SearchGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
    <circle cx="8" cy="8" r="4.75" />
    <path d="m11.5 11.5 3.5 3.5" />
  </svg>
);

const GearGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 5h7M13.5 5H15M3 13h1.5M8 13h7" />
    <circle cx="11.75" cy="5" r="1.75" />
    <circle cx="6.25" cy="13" r="1.75" />
  </svg>
);

const RAIL_KEY = "toolbelt.sidebar";
const readRail = () => {
  try {
    return localStorage.getItem(RAIL_KEY) === "rail";
  } catch {
    return false;
  }
};

function SettingsBox({ locale, settings, update }: { locale: Locale; settings: Settings; update: (p: Partial<Settings>) => void }) {
  const t = shell[locale];
  return (
    <div className="flex flex-col gap-3 border-t border-[var(--line)] px-3 pt-4 text-[13px]">
      <label className="flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" checked={settings.autoJson} onChange={(e) => update({ autoJson: e.target.checked })} className="mt-0.5 h-4 w-4 flex-none accent-[var(--button)]" />
        <span className="flex flex-col gap-0.5">
          <span>{t.autoJson}</span>
          <span className="text-[12px] leading-relaxed text-[var(--muted)]">{t.autoJsonNote}</span>
        </span>
      </label>
      <label className="flex items-center justify-between gap-2">
        <span className="text-[var(--muted)]">{t.language}</span>
        <select
          value={settings.language}
          onChange={(e) => update({ language: e.target.value as Settings["language"] })}
          className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-[13px] outline-none"
        >
          {(["auto", "zh", "en"] as const).map((v) => (
            <option key={v} value={v}>
              {t.languages[v]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center justify-between gap-2">
        <span className="text-[var(--muted)]">{t.openIn}</span>
        <select
          value={settings.openIn}
          onChange={(e) => {
            const openIn = e.target.value as Settings["openIn"];
            update({ openIn });
            moveApp(openIn);
          }}
          className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-1 text-[13px] outline-none"
        >
          {(["tab", "window"] as const).map((v) => (
            <option key={v} value={v}>
              {t.openIns[v]}
            </option>
          ))}
        </select>
      </label>
      <a href="https://www.2140s.com/tools/" target="_blank" rel="noreferrer" className="text-[12px] text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]">
        {t.website} ↗
      </a>
    </div>
  );
}

export default function App() {
  const [settings, update, ready] = useSettings();
  const locale = localeOf(settings);
  const t = shell[locale];
  const [tool, setTool] = useState(toolFromUrl);
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState(false);
  // Folded to a column of icons (wide screens only; narrow ones use the drawer). Remembered in this browser.
  const [rail, setRail] = useState(readRail);
  const searchRef = useRef<HTMLInputElement>(null);
  const handoff = useHandoff();

  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
    document.title = `${tool.name[locale]} · ${t.brand}`;
  }, [locale, tool, t]);

  useEffect(() => {
    try {
      localStorage.setItem(RAIL_KEY, rail ? "rail" : "full");
    } catch {
      // Not remembered; the sidebar still folds.
    }
  }, [rail]);

  /** Opens the folded sidebar and puts the cursor in the search box. */
  function unfoldToSearch() {
    setRail(false);
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  useEffect(() => {
    const onPop = () => setTool(toolFromUrl());
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (e.key === "/" && !typing) {
        e.preventDefault();
        if (window.matchMedia("(min-width: 1024px)").matches) setRail(false);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (e.key.toLowerCase() === "b" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setRail((r) => !r);
      }
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function pick(next: ToolEntry) {
    setMenu(false);
    if (next.id === tool.id) return;
    // The tools read the hash for their own sub-views, so a new tool starts without one.
    history.pushState(null, "", `?tool=${next.id}`);
    setTool(next);
    window.scrollTo(0, 0);
  }

  const Tool = tool.component;
  const side = (
    <>
      <div className="relative px-1">
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const first = searchTools(query)[0];
            if (first) pick(first);
          }}
          placeholder={t.search}
          aria-label={t.search}
          spellCheck={false}
          className="w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-[13.5px] outline-none placeholder:text-[var(--muted)] focus:border-[var(--muted)]"
        />
        {!query && <kbd className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 rounded border border-[var(--line)] px-1.5 font-mono text-[11px] text-[var(--muted)]">/</kbd>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ToolList locale={locale} current={tool.id} onPick={pick} query={query} />
      </div>
      <SettingsBox locale={locale} settings={settings} update={update} />
    </>
  );

  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const foldTitle = `${rail ? t.unfold : t.fold} (${mac ? "⌘" : "Ctrl+"}B)`;

  return (
    <div className={`min-h-dvh transition-[padding] duration-200 ${rail ? "lg:pl-[68px]" : "lg:pl-[264px]"}`}>
      {rail ? (
        <aside aria-label={t.menu} className="fixed inset-y-0 left-0 hidden w-[68px] flex-col items-center gap-3 border-r border-[var(--line)] py-5 lg:flex">
          <img src="./icons/icon-48.png" alt={t.brand} title={t.brand} width={24} height={24} className="mb-1 rounded-md" />
          <button type="button" onClick={() => setRail(false)} title={foldTitle} aria-label={t.unfold} aria-expanded={false} className={railBtn}>
            <SidebarGlyph open={false} />
          </button>
          <button type="button" onClick={unfoldToSearch} title={`${t.search} (/)`} aria-label={t.search} className={railBtn}>
            <SearchGlyph />
          </button>
          <div className="min-h-0 w-full flex-1 overflow-y-auto border-t border-[var(--line)] pt-3">
            <ToolRail locale={locale} current={tool.id} onPick={pick} />
          </div>
          <button type="button" onClick={() => setRail(false)} title={t.settings} aria-label={t.settings} className={railBtn}>
            <GearGlyph />
          </button>
        </aside>
      ) : (
        <aside aria-label={t.menu} className="fixed inset-y-0 left-0 hidden w-[264px] flex-col gap-4 border-r border-[var(--line)] px-3 py-5 lg:flex">
          <div className="flex items-center gap-2.5 pl-3">
            <img src="./icons/icon-48.png" alt="" width={24} height={24} className="rounded-md" />
            <span className="mr-auto text-[15px] font-semibold tracking-tight">{t.brand}</span>
            <button type="button" onClick={() => setRail(true)} title={foldTitle} aria-label={t.fold} aria-expanded className={railBtn}>
              <SidebarGlyph open />
            </button>
          </div>
          {side}
        </aside>
      )}

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--background)_88%,transparent)] px-4 py-3 backdrop-blur lg:hidden">
        <img src="./icons/icon-48.png" alt="" width={22} height={22} className="rounded-md" />
        <span className="mr-auto text-[15px] font-semibold tracking-tight">{t.brand}</span>
        <button type="button" onClick={() => setMenu(true)} aria-expanded={menu} className="rounded-full border border-[var(--line)] px-3 py-1.5 text-[13px]">
          {t.menu}
        </button>
      </header>
      {menu && (
        <div className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true" aria-label={t.menu}>
          <button type="button" aria-label={t.close} onClick={() => setMenu(false)} className="absolute inset-0 bg-black/40" />
          <div className="absolute inset-y-0 left-0 flex w-[min(300px,86vw)] flex-col gap-4 bg-[var(--background)] px-3 py-5 shadow-2xl">{side}</div>
        </div>
      )}

      <main className="mx-auto flex max-w-[1240px] flex-col gap-6 px-4 py-6 sm:px-8 lg:py-9">
        <div className="flex items-center gap-4">
          <ToolIcon tool={tool} size={48} />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-[24px] leading-tight font-semibold tracking-tight">{tool.name[locale]}</h1>
            <p className="text-[14px] leading-relaxed text-[var(--muted)]">{tool.summary[locale]}</p>
          </div>
        </div>
        {ready && (
          <Suspense fallback={<p className="text-[13px] text-[var(--muted)]">{t.loading}</p>}>
            {/* A tool keeps its state in itself: a new key gives the next tool, or handed-over text, a fresh start. */}
            <Tool key={`${tool.id}:${locale}:${handoff ? 1 : 0}`} locale={locale} initialText={tool.id === "json" ? handoff : undefined} />
          </Suspense>
        )}
        <p className="text-[12px] leading-relaxed text-[var(--muted)]">{t.local}</p>
      </main>
    </div>
  );
}
