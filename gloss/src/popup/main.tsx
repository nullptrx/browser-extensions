import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Segmented } from "../../../shared/tools/controls";
import { Check } from "../../../shared/tools/ui";
import { languageName } from "../core/languages";
import { ENGINES, siteKey, type EngineId, type Mode } from "../core/settings";
import type { TabState, ToTab } from "../messages";
import "../style.css";
import { LanguageSelect, Logo, select, useSettings } from "../ui";

const hasChrome = typeof chrome !== "undefined" && !!chrome.tabs;

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  if (!hasChrome) return undefined;
  // The popup's "?url=" stands in for the current tab (store screenshots, checks): use the tab showing that page.
  const fake = new URLSearchParams(location.search).get("url");
  if (fake) return (await chrome.tabs.query({})).find((t) => t.url === fake);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function send(tabId: number | undefined, m: ToTab) {
  if (tabId === undefined) return Promise.resolve(undefined);
  return chrome.tabs.sendMessage(tabId, m).catch(() => undefined);
}

function Popup() {
  const { s, save, t } = useSettings();
  const [tab, setTab] = useState<chrome.tabs.Tab>();
  const [state, setState] = useState<TabState | null | undefined>(undefined);
  const fakeUrl = new URLSearchParams(location.search).get("url");
  const url = fakeUrl ?? tab?.url ?? "";
  const site = siteKey(url);

  useEffect(() => {
    activeTab().then(setTab);
  }, []);
  useEffect(() => {
    if (!tab?.id) {
      if (!hasChrome || fakeUrl) setState({ translated: false, busy: false, mode: "bilingual", done: 0, pending: 0, video: false, images: 0, pageLanguage: "en" });
      return;
    }
    let stop = false;
    const poll = async () => {
      const r = (await send(tab.id, { type: "state" })) as TabState | undefined;
      if (!stop) setState(r ?? null);
    };
    poll();
    const timer = setInterval(poll, 700);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [tab, fakeUrl]);

  if (!s) return <div className="h-[200px] w-[340px]" />;

  const isPdf = /\.pdf($|[?#])/i.test(url);
  const blocked = state === null;
  const set = (patch: Partial<typeof s>) => save({ ...s, ...patch });
  const toggleList = (list: string[], on: boolean) => (on ? [...list.filter((x) => x !== site), site] : list.filter((x) => x !== site));
  const pageLang = state?.pageLanguage;
  const pageLangName = pageLang ? languageName(pageLang, t.lang) : "";
  const pageLangCode = pageLang?.split("-")[0];

  return (
    <div className="flex w-[340px] flex-col gap-3.5 p-4">
      <header className="flex items-center gap-2.5">
        <Logo size={26} />
        <span className="text-[15px] font-semibold">{t.brand}</span>
        <span className="text-[12px] text-[var(--muted)]">{t.tagline}</span>
        <button type="button" onClick={() => chrome.runtime.openOptionsPage()} className="ml-auto text-[12.5px] text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]">
          {t.options}
        </button>
      </header>

      {blocked && !isPdf ? (
        <p className="rounded-xl bg-[var(--card)] p-3 text-[12.5px] leading-relaxed text-[var(--muted)] shadow-[0_0_0_1px_var(--line)]">{t.cantRun}</p>
      ) : (
        !blocked && (
          <>
            <button
              type="button"
              onClick={async () => {
                await send(tab?.id, { type: "toggle" });
                window.close();
              }}
              className="rounded-full bg-[var(--button)] px-5 py-2.5 text-[14px] font-semibold text-[var(--button-fg)] transition hover:opacity-90"
            >
              {state?.translated ? t.showOriginal : t.translatePage}
              <span className="ml-2 text-[12px] font-normal opacity-60">Alt+A</span>
            </button>
            <Segmented<Mode>
              label={t.displayMode}
              value={state?.translated ? state.mode : s.modeSites[site] ?? s.mode}
              options={[
                ["bilingual", t.modes.bilingual],
                ["translation", t.modes.translation],
              ]}
              onChange={(mode) => send(tab?.id, { type: "setMode", mode })}
            />
            {state?.translated && (
              <p className="-mt-1 text-center text-[12px] text-[var(--muted)]">{state.error ? `⚠ ${state.error.slice(0, 120)}` : t.progress(state.done, state.pending)}</p>
            )}
          </>
        )
      )}

      {isPdf && (
        <button type="button" onClick={() => chrome.runtime.sendMessage({ type: "openDocs", url })} className="rounded-full border border-[var(--line)] px-4 py-2 text-[13.5px] font-medium hover:border-[var(--muted)]">
          {t.thisPdf}
        </button>
      )}

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <LanguageSelect t={t} label={t.from} auto value={s.source} onChange={(source) => set({ source })} className={`${select} w-full min-w-0`} />
        <button
          type="button"
          title={t.swap}
          aria-label={t.swap}
          disabled={s.source === "auto"}
          onClick={() => set({ source: s.target, target: s.source })}
          className="rounded-full px-1.5 text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-30"
        >
          ⇄
        </button>
        <LanguageSelect t={t} label={t.to} value={s.target} onChange={(target) => set({ target })} className={`${select} w-full min-w-0`} />
      </div>

      <label className="flex items-center justify-between gap-3 text-[13px]">
        <span className="text-[var(--muted)]">{t.pageService}</span>
        <select className={`${select} max-w-[190px]`} value={s.engines.page} onChange={(e) => set({ engines: { ...s.engines, page: e.target.value as EngineId } })}>
          {ENGINES.map((e) => (
            <option key={e} value={e}>
              {t.engines[e]}
            </option>
          ))}
        </select>
      </label>

      {site && !blocked && (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-3">
          <Check checked={s.alwaysSites.includes(site)} onChange={(on) => set({ alwaysSites: toggleList(s.alwaysSites, on), neverSites: on ? s.neverSites.filter((x) => x !== site) : s.neverSites })} label={t.alwaysSite(site)} />
          <Check checked={s.neverSites.includes(site)} onChange={(on) => set({ neverSites: toggleList(s.neverSites, on), alwaysSites: on ? s.alwaysSites.filter((x) => x !== site) : s.alwaysSites })} label={t.neverSite(site)} />
          {pageLangCode && pageLang && !pageLang.toLowerCase().startsWith(s.target.split("-")[0].toLowerCase()) && (
            <Check
              checked={s.autoLanguages.some((l) => l.split("-")[0] === pageLangCode)}
              onChange={(on) => set({ autoLanguages: on ? [...s.autoLanguages, pageLangCode] : s.autoLanguages.filter((l) => l.split("-")[0] !== pageLangCode) })}
              label={t.alwaysLanguage(pageLangName)}
            />
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-t border-[var(--line)] pt-3">
        {!blocked && (
          <>
            <Small onClick={() => send(tab?.id, { type: "translatePage", whole: true })}>{t.translateWhole}</Small>
            {!!state?.images && <Small onClick={() => send(tab?.id, { type: "images" }).then(() => window.close())}>{t.translateImages}</Small>}
          </>
        )}
        <Small onClick={() => chrome.runtime.sendMessage({ type: "openDocs" })}>{t.documents}</Small>
      </div>
    </div>
  );
}

const Small = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} className="rounded-full border border-[var(--line)] px-3 py-1.5 text-[12.5px] hover:border-[var(--muted)]">
    {children}
  </button>
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
