import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { allExperts, autoExpert, chosenExpert } from "../core/experts";
import { AUTO, languageName } from "../core/languages";
import { allEngines, autoTranslate, featureEngine, FOLLOW, isAi, matchesAny, siteKey, type EngineId, type Feature, type Mode, type Settings } from "../core/settings";
import { Icon } from "../icons";
import { diagnosticsText } from "../diagnostics";
import type { Diagnosis, TabState, ToTab } from "../messages";
import { engineName, expertName, type Strings } from "../strings";
import "../style.css";
import { Chevron, ExpertIcon, languageOptions, Logo, Menu, onDevice, Seg, serviceReady, ServiceIcon, Tick, useSettings, type MenuItem } from "../ui";

const hasChrome = typeof chrome !== "undefined" && !!chrome.tabs;
const params = new URLSearchParams(location.search);

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  if (!hasChrome) return undefined;
  // The popup's "?url=" stands in for the current tab (store screenshots, checks): use the tab showing that page.
  const fake = params.get("url");
  if (fake) return (await chrome.tabs.query({})).find((t) => t.url === fake);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function send(tabId: number | undefined, m: ToTab) {
  if (tabId === undefined) return Promise.resolve(undefined);
  return chrome.tabs.sendMessage(tabId, m).catch(() => undefined);
}

const openOptions = (hash = "") => (hasChrome ? chrome.runtime.sendMessage({ type: "openOptions", hash }) : undefined);

/** The dev server's stand-in for a tab: "?demo=busy|error|blocked" shows those states. */
function demoState(): TabState | null {
  const base: TabState = { translated: false, busy: false, mode: "bilingual", done: 0, pending: 0, failed: 0, video: false, images: 3, pageLanguage: "en" };
  switch (params.get("demo")) {
    case "blocked":
      return null;
    case "busy":
      return { ...base, translated: true, busy: true, done: 42, pending: 8 };
    case "error":
      return { ...base, translated: true, mode: "translation", done: 18, failed: 3, errorCode: "key", errorEngine: "deepl", pageLanguage: "fr" };
    default:
      return base;
  }
}

function Popup() {
  const { s, save, t } = useSettings();
  const [tab, setTab] = useState<chrome.tabs.Tab>();
  const [state, setState] = useState<TabState | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const fakeUrl = params.get("url") ?? (hasChrome ? null : "https://www.nytimes.com/2026/12/05/science/bread.html");
  const url = fakeUrl ?? tab?.url ?? "";

  useEffect(() => {
    activeTab().then(setTab);
  }, []);
  useEffect(() => {
    if (!hasChrome) return setState(demoState());
    if (!tab?.id) return;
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
  }, [tab]);

  if (!s || state === undefined) return <div className="h-[240px] w-[320px]" />;
  const p = t.pop;
  const isPdf = /\.pdf($|[?#])/i.test(url);
  const site = siteKey(url);
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  // A use that follows the default service changes the default; one with its own changes its own.
  const useService = (f: Feature, e: EngineId): Partial<Settings> => (s.engines[f] === FOLLOW ? { engine: e } : { engines: { ...s.engines, [f]: e } });
  const diagnose = async () => {
    const d = (await send(tab?.id, { type: "diagnose" })) as Diagnosis | undefined;
    const env = { version: hasChrome ? chrome.runtime.getManifest().version : "dev", userAgent: navigator.userAgent };
    await navigator.clipboard.writeText(diagnosticsText(s, url, d ?? null, env));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const head = (
    <div className="flex items-center justify-between px-1 pt-0.5">
      <span className="flex items-center gap-[7px] text-[13px] font-semibold">
        <Logo size={18} />
        {t.brand}
      </span>
      <button type="button" title={p.settings} aria-label={p.settings} onClick={() => (hasChrome ? chrome.runtime.openOptionsPage() : undefined)} className="text-[var(--muted)] hover:text-[var(--foreground)]">
        <Icon name="gear" />
      </button>
    </div>
  );

  // A PDF: one thing to do, in the documents page.
  if (isPdf) {
    const file = url.replace(/^[a-z]+:\/\//, "").replace(/^([^/]+)\/.*\/([^/]+)$/, "$1/…/$2");
    return (
      <Shell>
        {head}
        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[12.5px] font-medium">{file}</span>
            <span className="kbd">PDF</span>
          </div>
        </Card>
        <button type="button" onClick={() => chrome.runtime.sendMessage({ type: "openDocs", url }).then(() => window.close())} className={dark}>
          {p.pdfGo}
        </button>
        <div className="flex flex-col">
          <ServiceRow s={s} t={t} engine={featureEngine(s, "documents")} head={s.engines.documents === FOLLOW ? t.o.defaultService : t.features.documents} onPick={(e) => set(useService("documents", e))} />
        </div>
      </Shell>
    );
  }

  // Pages the content script can't reach.
  if (state === null) {
    return (
      <Shell>
        {head}
        <Card>
          <span className="truncate font-mono text-[12.5px] font-medium">{url ? url.replace(/^([a-z-]+:\/\/[^/?#]*).*/, "$1") : site}</span>
          <span className="text-[11px] text-[var(--muted)]">{p.blocked}</span>
        </Card>
        <Foot>
          <FootLink icon="docs" onClick={() => chrome.runtime.sendMessage({ type: "openDocs" })}>
            {t.documents}
          </FootLink>
          <span className="flex-1" />
          <button type="button" onClick={() => chrome.runtime.openOptionsPage()} className="text-[11.5px] text-[var(--muted)] hover:text-[var(--foreground)]">
            {p.settings}
          </button>
        </Foot>
      </Shell>
    );
  }

  const engine = featureEngine(s, "page", url);
  const pageLang = state.pageLanguage;
  const pageLangCode = pageLang?.split("-")[0];
  const pageLangName = pageLang ? languageName(pageLang, t.lang) : "";
  const always = matchesAny(url, s.alwaysSites);
  const never = matchesAny(url, s.neverSites);
  const langAuto = !!pageLangCode && autoTranslate({ ...s, alwaysSites: [], neverSites: [] }, url, pageLang);
  const why = state.translated ? (always ? p.whyAlways : langAuto ? p.whyLanguage(pageLangName) : "") : "";
  const total = state.done + state.pending;
  const toggleSite = (to: "default" | "always" | "never") =>
    set({
      alwaysSites: to === "always" ? [...s.alwaysSites.filter((x) => x !== site), site] : s.alwaysSites.filter((x) => x !== site),
      neverSites: to === "never" ? [...s.neverSites.filter((x) => x !== site), site] : s.neverSites.filter((x) => x !== site),
    });
  const pickService = (e: EngineId) =>
    s.serviceSites[site] ? set({ serviceSites: { ...s.serviceSites, [site]: e } }) : set(useService("page", e));

  return (
    <Shell>
      {head}

      <Card>
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-[7px] font-mono text-[12.5px] font-medium">
            <i aria-hidden className="favi not-italic">
              {(site[0] ?? "?").toUpperCase()}
            </i>
            <span className="truncate">{site}</span>
          </span>
          <Languages s={s} t={t} detected={pageLang} onChange={(patch) => set(patch)} />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] whitespace-nowrap text-[var(--muted)]">
          <span>
            {!state.translated ? p.idle : state.busy ? p.busy(state.done, state.pending) : p.done(state.done)}
            {!!state.failed && (
              <>
                {" · "}
                <span className="text-[var(--red)]">{p.failed(state.failed)}</span>
              </>
            )}
          </span>
          {why && <span className="truncate text-[var(--faint)]">{why}</span>}
        </div>
        {state.busy && total > 0 && <span className="absolute bottom-0 left-0 h-0.5 bg-[var(--accent)] transition-[width]" style={{ width: `${Math.max(4, (state.done / total) * 100)}%` }} />}
      </Card>

      {!!state.failed && state.errorCode && (
        <div className="flex flex-col gap-0.5 rounded-lg bg-[color-mix(in_srgb,var(--red)_8%,transparent)] px-[9px] py-[7px]">
          <span className="text-[12px] font-medium text-[var(--red)]">{t.errorTitle(state.errorCode, engineName(s, t, state.errorEngine ?? engine))}</span>
          <span className="text-[11px] text-[var(--muted)]">{p.failedBody(state.failed)}</span>
          <span className="mt-[3px] flex gap-3.5 text-[11.5px]">
            <button type="button" onClick={() => send(tab?.id, { type: "retry" })} className="hover:underline">
              {p.retry}
            </button>
            <button type="button" onClick={() => openOptions("services")} className="text-[var(--muted)] hover:text-[var(--foreground)]">
              {state.errorCode === "key" || state.errorCode === "setup" ? p.fixKey : p.fixService}
            </button>
            <button type="button" onClick={diagnose} title={p.diagnoseNote} className="ml-auto text-[var(--muted)] hover:text-[var(--foreground)]">
              {copied ? p.diagnosed : p.diagnose}
            </button>
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={async () => {
          await send(tab?.id, { type: "toggle" });
          window.close();
        }}
        className={state.translated ? ghost : dark}
      >
        {state.translated ? p.original : p.translate}
        <span className="font-mono text-[10.5px] font-normal opacity-55">Alt+A</span>
      </button>

      <div className="flex flex-col">
        <Row label={p.show}>
          <Seg<Mode>
            label={p.show}
            value={state.translated ? state.mode : (s.modeSites[site] ?? s.mode)}
            options={[
              ["bilingual", t.modes.bilingual],
              ["translation", t.modes.translation],
            ]}
            onChange={(mode) => send(tab?.id, { type: "setMode", mode })}
          />
        </Row>
        <Row label={<span title={t.mainOnlyNote}>{t.mainOnly}</span>}>
          <Seg
            label={t.mainOnly}
            value={s.mainOnly ? "on" : "off"}
            options={[
              ["off", p.manual],
              ["on", p.auto],
            ]}
            onChange={(v) => set({ mainOnly: v === "on" })}
          />
        </Row>
        <ServiceRow s={s} t={t} engine={engine} head={!s.serviceSites[site] && s.engines.page === FOLLOW ? t.o.defaultService : p.pageUses} onPick={pickService} />
        {isAi(engine) && <ExpertRow s={s} t={t} url={url} save={save} />}
      </div>

      {site && (
        <div className="flex flex-col border-t border-[var(--line)] pt-2">
          <div className="px-1.5 pb-[3px] text-[11px] text-[var(--faint)]">{p.autoHead}</div>
          {/* The general rule first: the site's own choice is an exception to it. */}
          <Row label={<span className="text-[var(--foreground)]">{p.foreignPages(languageName(s.target, t.lang))}</span>}>
            <Seg
              label={p.foreignPages(languageName(s.target, t.lang))}
              value={s.autoForeign ? "auto" : "manual"}
              options={[
                ["manual", p.manual],
                ["auto", p.auto],
              ]}
              onChange={(v) => set({ autoForeign: v === "auto" })}
            />
          </Row>
          <Row label={<span className="font-mono text-[12px] text-[var(--foreground)]">{site}</span>}>
            <Seg
              label={p.autoHead}
              value={always ? "always" : never ? "never" : "default"}
              options={[
                ["default", p.siteAsAbove],
                ["always", p.siteAlways],
                ["never", p.siteNever],
              ]}
              onChange={toggleSite}
            />
          </Row>
          <div className="px-1.5 pt-1 text-[11px] text-[var(--faint)]">{autoTranslate(s, url, pageLang) ? p.thisPageAuto : p.thisPageManual}</div>
        </div>
      )}

      <Foot>
        <FootLink icon="whole" onClick={() => send(tab?.id, { type: "translatePage", whole: true }).then(() => window.close())}>
          {p.whole}
        </FootLink>
        {!!state.images && (
          <FootLink icon="image" onClick={() => send(tab?.id, { type: "images" }).then(() => window.close())}>
            {p.images}
            <span className="ml-[3px] text-[10.5px] text-[var(--faint)]">{state.images}</span>
          </FootLink>
        )}
        <span className="flex-1" />
        <FootLink icon="docs" muted onClick={() => chrome.runtime.sendMessage({ type: "openDocs" })}>
          {p.docs}
        </FootLink>
        <button type="button" onClick={diagnose} title={`${p.diagnose}\n${p.diagnoseNote}`} aria-label={p.diagnose} className="-mr-0.5 inline-flex items-center gap-1 text-[11.5px] text-[var(--muted)] hover:text-[var(--foreground)]">
          {copied ? p.diagnosed : <Icon name="report" size={14} />}
        </button>
      </Foot>
    </Shell>
  );
}

const dark = "flex h-8 items-center justify-center gap-2 rounded-full bg-[var(--button)] text-[13px] font-semibold text-[var(--button-fg)] hover:opacity-90";
const ghost = "flex h-8 items-center justify-center gap-2 rounded-full text-[13px] font-medium shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1px_var(--muted)]";

const Shell = ({ children }: { children: ReactNode }) => <div className="flex w-[320px] flex-col gap-2.5 p-2.5 text-[12.5px]">{children}</div>;

const Card = ({ children }: { children: ReactNode }) => (
  <div className="relative flex flex-col gap-[3px] overflow-hidden rounded-[10px] bg-[var(--card)] px-[11px] pt-[9px] pb-2 shadow-[0_0_0_1px_var(--line)]">{children}</div>
);

const Row = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <div className="flex min-h-7 items-center gap-[9px] rounded-[7px] px-1.5 hover:bg-[var(--hover)]">
    <span className="text-[var(--muted)]">{label}</span>
    <span className="ml-auto inline-flex min-w-0 items-center gap-1.5">{children}</span>
  </div>
);

const Foot = ({ children }: { children: ReactNode }) => <div className="flex items-center gap-3.5 border-t border-[var(--line)] px-1.5 pt-2">{children}</div>;

const FootLink = ({ icon, onClick, children, muted }: { icon: "whole" | "image" | "docs"; onClick: () => void; children: ReactNode; muted?: boolean }) => (
  <button type="button" onClick={onClick} className={`inline-flex items-center gap-[5px] text-[11.5px] whitespace-nowrap hover:underline ${muted ? "text-[var(--muted)]" : ""}`}>
    <Icon name={icon} size={13} className="text-[var(--muted)]" />
    {children}
  </button>
);

/** "English → Chinese ▾": the source (the detected language when it's "Detect") and the target, as quiet drop-downs. */
function Languages({ s, t, detected, onChange }: { s: Settings; t: Strings; detected?: string; onChange: (patch: Partial<Settings>) => void }) {
  const autoLabel = detected ? languageName(detected, t.lang) : languageName(AUTO, t.lang);
  return (
    <span className="inline-flex shrink-0 items-center gap-[3px] rounded-md bg-[var(--well)] py-0.5 pr-1 pl-2 text-[12px] font-medium whitespace-nowrap">
      <select aria-label={t.from} value={s.source} onChange={(e) => onChange({ source: e.target.value })} className={quiet}>
        {languageOptions(t, autoLabel)}
      </select>
      <button type="button" title={t.pop.swap} aria-label={t.pop.swap} disabled={s.source === AUTO} onClick={() => onChange({ source: s.target, target: s.source })} className="font-normal text-[var(--faint)] enabled:hover:text-[var(--foreground)]">
        →
      </button>
      <select aria-label={t.to} value={s.target} onChange={(e) => onChange({ target: e.target.value })} className={quiet}>
        {languageOptions(t)}
      </select>
      <Chevron />
    </span>
  );
}
const quiet = "max-w-[96px] cursor-pointer appearance-none truncate [field-sizing:content] bg-transparent outline-none [&>option]:bg-[var(--card)] [&>option]:text-[var(--foreground)]";

function ServiceRow({ s, t, engine, head, onPick }: { s: Settings; t: Strings; engine: EngineId; head: string; onPick: (e: EngineId) => void }) {
  const p = t.pop;
  const items: MenuItem[] = [
    { head },
    ...allEngines(s.config).map((e) => {
      const ok = serviceReady(s, e);
      const local = onDevice(s, e);
      return {
        id: e,
        label: engineName(s, t, e),
        icon: <ServiceIcon s={s} engine={e} off={!ok} />,
        side: !ok ? p.noKey : isAi(e) ? (local ? `${p.onDevice} · AI` : "AI") : local ? p.onDevice : undefined,
        checked: e === engine,
        dim: !ok,
      };
    }),
    { sep: true },
  ];
  return (
    <Row label={t.pop.service}>
      <Menu
        label={t.pop.service}
        items={items}
        onPick={(id) => onPick(id as EngineId)}
        footer={() => (
          <button type="button" onClick={() => openOptions("services")} className="flex h-[26px] w-full items-center rounded-md px-2 text-left text-[var(--muted)] hover:bg-[var(--hover)]">
            {p.manage}
          </button>
        )}
        button={
          <>
            <ServiceIcon s={s} engine={engine} off={!serviceReady(s, engine)} />
            <span className="truncate text-[var(--foreground)]">{engineName(s, t, engine)}</span>
            <Chevron />
          </>
        }
      />
    </Row>
  );
}

function ExpertRow({ s, t, url, save }: { s: Settings; t: Strings; url: string; save: (s: Settings) => void }) {
  const p = t.pop;
  const site = siteKey(url);
  const chosen = chosenExpert(s, url);
  const auto = autoExpert(url);
  const forSite = !!site && site in s.expertSites;
  const pick = (id: string) => (forSite ? save({ ...s, expertSites: { ...s.expertSites, [site]: id } }) : save({ ...s, ai: { ...s.ai, expert: id } }));
  const items: MenuItem[] = [
    { id: "auto", label: t.experts.auto, icon: <ExpertIcon s={s} id="auto" small />, side: t.experts[auto], checked: chosen === "auto" },
    { sep: true },
    ...allExperts(s).map((e) => ({
      id: e.id,
      label: expertName(s, t, e.id),
      icon: <ExpertIcon s={s} id={e.id} small />,
      side: t.experts[e.id] ? undefined : t.customExpert,
      checked: chosen === e.id,
    })),
    { sep: true },
  ];
  return (
    <Row label={p.expert}>
      <Menu
        label={p.expert}
        width={228}
        items={items}
        onPick={pick}
        footer={(close) => (
          <>
            <button type="button" onClick={() => openOptions("ai")} className="flex h-[26px] w-full items-center rounded-md px-2 text-left text-[var(--muted)] hover:bg-[var(--hover)]">
              {p.manageExperts}
            </button>
            {site && (
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={forSite}
                onClick={() => {
                  const next = { ...s.expertSites };
                  if (forSite) delete next[site];
                  else next[site] = chosen;
                  save({ ...s, expertSites: next });
                  close();
                }}
                className="flex h-[26px] w-full items-center gap-2 rounded-md px-2 text-left hover:bg-[var(--hover)]"
              >
                <Tick on={forSite} />
                {p.forSite}
              </button>
            )}
          </>
        )}
        button={
          <>
            <ExpertIcon s={s} id={chosen} small />
            <span className="truncate text-[var(--foreground)]">{expertName(s, t, chosen)}</span>
            {chosen === "auto" && <span className="text-[var(--faint)]">· {t.experts[auto]}</span>}
            <Chevron />
          </>
        }
      />
    </Row>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
