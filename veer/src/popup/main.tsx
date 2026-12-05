import { StrictMode, useEffect, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { parseIp, route, type Plan } from "../core/engine";
import { DIRECT, findProfile, newId, SYSTEM, type PatternRule, type State, type SwitchProfile } from "../core/model";
import { domainChoices } from "../core/sites";
import { freshLog, groupLog, hostOfUrl, noteFailure, noteRequest, putDomainRule, tabKey, type HostRow, type SiteGroup, type TabLog, type TempRules } from "../core/traffic";
import { clearErrors, inExtension, loadErrors, mutate, mutateTemp, planFor, sessionGet, sessionSet, type ProxyError } from "../store";
import type { Strings } from "../strings";
import "../style.css";
import { Chevron, colorOf, Dot, errorText, finalOf, ghostSelect, link, Menu, nameOf, summaryOf, targetItems, useSession, useStore, useStrings, useTheme, whyOf } from "../ui";

/** The tab the popup was opened over: its address and id. */
function useTab(): { url: string; id: number | null } {
  const [tab, setTab] = useState<{ url: string; id: number | null }>({ url: "", id: null });
  useEffect(() => {
    // ?url= (and ?tab=) stand in for the tab: the dev server, and the popup opened as a page for checks and screenshots.
    const q = new URLSearchParams(location.search);
    const given = q.get("url");
    if (given || !inExtension) {
      const id = q.get("tab");
      setTab({ url: given ?? "https://github.com/anthropics", id: id ? Number(id) : inExtension ? null : 0 });
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => setTab({ url: t?.url ?? "", id: t?.id ?? null }));
  }, []);
  return tab;
}

/** Whether this extension can set the proxy, or another extension or a policy holds it. */
function useControl() {
  const [level, setLevel] = useState("");
  useEffect(() => {
    if (!inExtension) return;
    chrome.proxy.settings.get({}, (d) => setLevel(d.levelOfControl));
  }, []);
  return level;
}

/** On the dev server there is no service worker to record requests: a made-up page stands in. */
async function seedDevLog() {
  if (inExtension || (await sessionGet(tabKey(0)))) return;
  const log = freshLog("https://github.com/anthropics");
  const hit = (url: string, n: number) => {
    for (let i = 0; i < n; i++) noteRequest(log, url);
  };
  hit("https://github.com/", 30);
  hit("https://api.github.com/", 9);
  hit("https://collector.github.com/", 3);
  hit("https://avatars.githubusercontent.com/u/1", 8);
  hit("https://objects.githubusercontent.com/o", 6);
  hit("https://raw.githubusercontent.com/r", 4);
  hit("https://github.githubassets.com/a.js", 12);
  hit("https://fonts.gstatic.com/f", 4);
  hit("https://www.google-analytics.com/g", 2);
  hit("https://cdn.jsdelivr.net/x", 1);
  noteFailure(log, "https://avatars.githubusercontent.com/u/1", "net::ERR_TIMED_OUT");
  noteFailure(log, "https://objects.githubusercontent.com/o", "net::ERR_TIMED_OUT");
  noteFailure(log, "https://github.githubassets.com/a.js", "net::ERR_CONNECTION_RESET");
  await sessionSet({ [tabKey(0)]: log });
}

const NO_TEMP: TempRules = {};

function Popup() {
  const { state } = useStore();
  const t = useStrings(state);
  useTheme(state);
  const tab = useTab();
  const level = useControl();
  const temp = useSession<TempRules>("temp", NO_TEMP);
  const log = useSession<TabLog | null>(tab.id === null ? null : tabKey(tab.id), null);
  const [errors, setErrors] = useState<ProxyError[]>([]);
  const [view, setView] = useState<"home" | "hosts">("home");
  const [temporary, setTemporary] = useState(false);
  const [notice, setNotice] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);

  useEffect(() => {
    loadErrors().then(setErrors);
    seedDevLog();
  }, []);

  const active = state ? findProfile(state, state.active) : undefined;
  const into = active?.kind === "switch" ? active : undefined;

  useEffect(() => {
    let alive = true;
    if (!state || !into) {
      setPlan(null);
      return;
    }
    planFor(state, into.id, temp).then((p) => alive && setPlan(p));
    return () => {
      alive = false;
    };
  }, [state, into?.id, temp]);

  if (!state) return <p className="w-[320px] p-4 text-[12.5px] text-[var(--muted)]">{t.loading}</p>;

  /** Where a request to this address goes: a profile id, DIRECT, or SYSTEM. */
  const to = (url: string, host: string) => {
    if (plan) return finalOf(state, route(plan, url, host));
    return state.active === DIRECT ? DIRECT : active ? active.id : SYSTEM;
  };

  /** Sends a domain (or IP) and everything below it to `target`, by a rule in the auto switch profile in use. */
  async function setRoute(domain: string, target: string) {
    if (!into) return;
    const isIp = !!parseIp(domain);
    const rule: PatternRule = { id: newId(), on: true, type: isIp ? "ip" : "domain", pattern: isIp ? `${domain}/${domain.includes(":") ? 128 : 32}` : domain, target, note: "" };
    const same = (r: { type: string; pattern?: string }) => r.type === rule.type && r.pattern === rule.pattern;
    if (temporary) {
      await mutateTemp((m) => ({ ...m, [into.id]: putDomainRule(m[into.id] ?? [], rule) }));
    } else {
      await mutate((s) => ({ ...s, profiles: s.profiles.map((p) => (p.id === into.id && p.kind === "switch" ? { ...p, rules: putDomainRule(p.rules, rule) } : p)) }));
      // A lasting rule replaces a temporary one for the same name.
      if (temp[into.id]?.some(same)) await mutateTemp((m) => ({ ...m, [into.id]: (m[into.id] ?? []).filter((r) => !same(r)) }));
    }
    setNotice(true);
  }

  const blocked = level === "controlled_by_other_extensions" ? t.otherExtension : level === "not_controllable" ? t.notAllowed : "";
  const use = (id: string) => mutate((s) => ({ ...s, active: id }));
  const openOptions = () => (inExtension ? chrome.runtime.openOptionsPage() : window.open("./options.html", "_blank"));
  const groups = log ? groupLog(log, to) : [];
  const reload = () => (inExtension && tab.id !== null ? chrome.tabs.reload(tab.id).then(() => window.close()) : location.reload());

  const tempSwitch = into ? <TempSwitch on={temporary} set={setTemporary} t={t} /> : null;
  const picker = (current: string, onPick: (id: string) => void, title: string, small = true) =>
    into ? (
      <Menu label={t.goTo} title={title} items={targetItems(state, t, into.id, current)} onPick={onPick} footer={tempSwitch} button={<TargetText state={state} id={current} t={t} small={small} />} />
    ) : (
      <TargetText state={state} id={current} t={t} small={small} still />
    );

  if (view === "hosts")
    return (
      <HostsView
        state={state}
        t={t}
        groups={groups}
        into={into}
        picker={picker}
        setRoute={setRoute}
        tempSwitch={tempSwitch}
        notice={notice}
        reload={reload}
        back={() => setView("home")}
        clear={() => (tab.id === null ? undefined : inExtension ? chrome.runtime.sendMessage({ type: "clearTab", tabId: tab.id }) : sessionSet({ [tabKey(tab.id)]: freshLog("") }))}
      />
    );

  const failed = groups.filter((g) => g.failed.length);
  const hostCount = groups.reduce((n, g) => n + g.hosts.length, 0);

  return (
    <div className="flex w-[320px] flex-col gap-2.5 p-2.5 text-[12.5px]">
      <header className="flex items-center justify-between px-1 pt-0.5">
        <span className="flex items-center gap-[7px] text-[13px] font-semibold">
          <img src={new URL("../icon.webp", import.meta.url).href} alt="" width={18} height={18} />
          {t.brand}
        </span>
        <button type="button" onClick={openOptions} aria-label={t.options} title={t.options} className="rounded-md p-0.5 text-[var(--muted)] hover:text-[var(--foreground)]">
          <Gear />
        </button>
      </header>

      {blocked && <p className="rounded-[10px] bg-amber-500/10 px-3 py-2 text-[12px] text-[var(--amber)]">{blocked}</p>}

      <SiteCard state={state} t={t} url={tab.url} plan={plan} into={into} temp={temp} picker={picker} setRoute={setRoute} notice={notice} reload={reload} />

      <section className="flex flex-col">
        <p className="px-1.5 pb-[3px] text-[11px] text-[var(--faint)]">{t.profiles}</p>
        <div role="radiogroup" aria-label={t.profiles} className="flex flex-col gap-px">
          <ModeRow state={state} id={DIRECT} name={t.direct} use={use} />
          <ModeRow state={state} id={SYSTEM} name={t.system} use={use} />
          {state.profiles.length > 0 && <div className="mx-1.5 my-[3px] h-px bg-[var(--line)]" />}
          {state.profiles.map((p) => (
            <ModeRow key={p.id} state={state} id={p.id} name={p.name} note={summaryOf(p, t)} mono={p.kind !== "switch"} use={use} />
          ))}
        </div>
      </section>

      {hostCount > 0 && (
        <section className="flex flex-col border-t border-[var(--line)] pt-2">
          <button type="button" onClick={() => setView("hosts")} className="flex items-center justify-between rounded-md px-1.5 pb-[3px] text-[11px] text-[var(--faint)] hover:text-[var(--muted)]">
            <span>{t.onPage}</span>
            <span>
              {failed.length > 0 && <span className={errorText}>{t.failedN(failed.reduce((n, g) => n + g.failed.length, 0))} · </span>}
              {t.totalN(hostCount)}
              {failed.length === 0 && <span> · {t.seeAll} ›</span>}
            </span>
          </button>
          {failed.slice(0, 3).map((g) => (
            <div key={g.site} className="flex h-6 items-center gap-2 px-1.5 text-[11.5px]">
              <span className={`min-w-0 flex-1 truncate font-mono ${errorText}`}>{g.site}</span>
              <FailText t={t} rows={g.failed} />
              {picker(g.to === "mixed" ? "" : g.to, (target) => setRoute(g.site, target), g.site)}
            </div>
          ))}
          {failed.length > 0 && (
            <div className="flex justify-end px-1.5 pt-1">
              <button type="button" className={link} onClick={() => setView("hosts")}>
                {t.seeAll} ›
              </button>
            </div>
          )}
        </section>
      )}

      {errors.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-1.5 pt-2 text-[11px] text-[var(--faint)]">
          <span className="min-w-0 truncate" title={errors[0].details}>
            {t.errors(errors.length)} · <span className="font-mono">{errors[0].error}</span>
          </span>
          <button type="button" className={link} onClick={() => clearErrors().then(() => setErrors([]))}>
            {t.clear}
          </button>
        </div>
      )}
    </div>
  );
}

function Gear() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  );
}

/** A profile in the list: picking it puts it to use. */
function ModeRow({ state, id, name, note, mono, use }: { state: State; id: string; name: string; note?: string; mono?: boolean; use: (id: string) => void }) {
  const on = state.active === id;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      data-on={on}
      onClick={() => use(id)}
      className="pick-row flex h-7 w-full items-center gap-[9px] rounded-[7px] px-2 text-left text-[12.5px] hover:bg-[var(--hover)]"
      style={{ ["--c" as string]: colorOf(state, id) }}
    >
      <Dot color={colorOf(state, id)} />
      <span className="truncate">{name}</span>
      {note && <span className={`ml-auto max-w-[150px] shrink-0 truncate pl-2 text-[11px] font-normal text-[var(--faint)] ${mono ? "font-mono" : ""}`}>{note}</span>}
    </button>
  );
}

/** A destination as small text: a dot (not for direct) and the name, with an arrow when it opens a menu. */
function TargetText({ state, id, t, small, still }: { state: State; id: string; t: Strings; small?: boolean; still?: boolean }) {
  if (!small)
    return (
      <span className="inline-flex items-center gap-[5px] rounded-md bg-[var(--well)] py-0.5 pr-1 pl-2 text-[12.5px] font-medium hover:bg-[var(--hover)]">
        {id && <Dot color={colorOf(state, id)} />}
        <span className="max-w-[120px] truncate">{id ? nameOf(state, id, t) : t.mixed}</span>
        {!still && <Chevron />}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded px-0.5 text-[11px] whitespace-nowrap text-[var(--muted)] hover:text-[var(--foreground)]">
      {id && id !== DIRECT && <Dot color={colorOf(state, id)} size={6} />}
      <span className="max-w-[90px] truncate">{id ? nameOf(state, id, t) : t.mixed}</span>
      {!still && <Chevron />}
    </span>
  );
}

/** The "temporary" switch at the bottom of a destination menu. */
function TempSwitch({ on, set, t }: { on: boolean; set: (v: boolean) => void; t: Strings }) {
  return (
    <label className="flex h-[26px] cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-[var(--hover)]">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-3 w-3 accent-[var(--button)]" />
      <span>{t.temp}</span>
      <span className="ml-auto text-[10.5px] text-[var(--faint)]">{t.tempNote}</span>
    </label>
  );
}

/** Why the hosts of a group failed: "Timed out", or "2 timed out" when several failed the same way. */
function FailText({ t, rows }: { t: Strings; rows: HostRow[] }) {
  const kinds = [...new Set(rows.map((r) => r.failure!))];
  const text = kinds.length === 1 ? t.failCount(t.failures[kinds[0]], rows.length) : t.failedN(rows.length);
  return (
    <span className={`shrink-0 text-[11px] ${errorText}`} title={rows.map((r) => `${r.host}: ${r.error}`).join("\n")}>
      {text}
    </span>
  );
}

type Picker = (current: string, onPick: (id: string) => void, title: string, small?: boolean) => ReactNode;

/** Where the current site goes and why, and a menu to send it elsewhere. */
function SiteCard({
  state,
  t,
  url,
  plan,
  into,
  temp,
  picker,
  setRoute,
  notice,
  reload,
}: {
  state: State;
  t: Strings;
  url: string;
  plan: Plan | null;
  into?: SwitchProfile;
  temp: TempRules;
  picker: Picker;
  setRoute: (domain: string, target: string) => void;
  notice: boolean;
  reload: () => void;
}) {
  const host = hostOfUrl(url);
  const choices = useMemo(() => domainChoices(host), [host]);
  const [scope, setScope] = useState(choices[0] ?? "");
  useEffect(() => setScope(choices[0] ?? ""), [choices]);

  if (!host) return <p className="rounded-[10px] bg-[var(--card)] px-[11px] py-2 text-[11.5px] text-[var(--muted)] shadow-[0_0_0_1px_var(--line)]">{t.noSite}</p>;

  const decision = plan ? route(plan, url, host) : null;
  const goes = decision ? finalOf(state, decision) : state.active === DIRECT ? DIRECT : state.active;
  const why = decision ? whyOf(state, decision, t, temp).join(" → ") : state.active === DIRECT ? t.allDirect : state.active === SYSTEM ? t.allSystem : t.allVia(nameOf(state, state.active, t));

  return (
    <section className="flex flex-col gap-[3px] rounded-[10px] bg-[var(--card)] px-[11px] pt-[9px] pb-2 shadow-[0_0_0_1px_var(--line)]">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-[12.5px] font-medium" title={host}>
          {host}
        </span>
        {into ? picker(goes, (target) => setRoute(scope, target), scope, false) : <TargetText state={state} id={goes} t={t} still />}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
        {notice ? (
          <span className="text-[var(--green)]">
            {t.added} ·{" "}
            <button type="button" className="underline underline-offset-2" onClick={reload}>
              {t.reload}
            </button>
          </span>
        ) : (
          <span className="min-w-0 truncate" title={why}>
            {why}
          </span>
        )}
        {into && choices.length > 1 && (
          <label className="flex shrink-0 items-center gap-1 whitespace-nowrap">
            {t.scope}
            <select className={`${ghostSelect} text-[var(--foreground)]`} value={scope} onChange={(e) => setScope(e.target.value)} aria-label={t.scope}>
              {choices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </section>
  );
}

type Filter = "all" | "failed" | "direct" | "proxied";

/** Every host the page requested, grouped by site, with where each goes. */
function HostsView({
  state,
  t,
  groups,
  into,
  picker,
  setRoute,
  tempSwitch,
  notice,
  reload,
  back,
  clear,
}: {
  state: State;
  t: Strings;
  groups: SiteGroup[];
  into?: SwitchProfile;
  picker: Picker;
  setRoute: (domain: string, target: string) => Promise<void>;
  tempSwitch: ReactNode;
  notice: boolean;
  reload: () => void;
  back: () => void;
  clear: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Set<string>>(() => new Set(groups.filter((g) => g.failed.length && g.hosts.length > 1).map((g) => g.site)));
  const keep = (h: HostRow) => (filter === "all" ? true : filter === "failed" ? !!h.failure : filter === "direct" ? h.to === DIRECT : h.to !== DIRECT);
  const hosts = groups.flatMap((g) => g.hosts);
  const count = (f: Filter) => hosts.filter((h) => (f === "all" ? true : f === "failed" ? !!h.failure : f === "direct" ? h.to === DIRECT : h.to !== DIRECT)).length;
  const shown = groups.map((g) => ({ g, rows: g.hosts.filter(keep) })).filter((x) => x.rows.length);
  const failedSites = groups.filter((g) => g.failed.length);

  return (
    <div className="flex w-[320px] flex-col gap-2.5 p-2.5 text-[12.5px]">
      <header className="flex items-center gap-1.5 px-1 pt-0.5">
        <button type="button" onClick={back} aria-label={t.back} className="flex items-center gap-1.5 text-[12.5px] font-semibold">
          <span className="text-[15px] leading-none font-normal text-[var(--muted)]">‹</span>
          {t.onPage}
        </button>
        <span className="flex-1" />
        {into && failedSites.length > 0 && (
          <Menu
            label={t.routeFailed}
            title={`${t.routeFailed}…`}
            items={targetItems(state, t, into.id)}
            onPick={async (target) => {
              for (const g of failedSites) await setRoute(g.site, target);
            }}
            footer={tempSwitch}
            button={<span className="px-1 text-[14px] tracking-[1px] text-[var(--muted)] hover:text-[var(--foreground)]">···</span>}
          />
        )}
      </header>

      <div role="radiogroup" className="flex w-fit gap-px rounded-[7px] bg-[var(--well)] p-0.5">
        {(["all", "failed", "direct", "proxied"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-[5px] px-2 py-px text-[11.5px] whitespace-nowrap ${filter === f ? "bg-[var(--card)] text-[var(--foreground)] shadow-[0_0_0_0.5px_var(--line),0_1px_2px_rgb(0_0_0/0.06)]" : "text-[var(--muted)]"}`}
          >
            {t.filters[f]} {count(f)}
          </button>
        ))}
      </div>

      <div className="flex flex-col">
        {shown.length === 0 && <p className="px-1.5 py-2 text-[11.5px] text-[var(--faint)]">{groups.length ? t.noMatches : t.noLog}</p>}
        {shown.map(({ g, rows }) => {
          const expandable = g.hosts.length > 1;
          const isOpen = open.has(g.site);
          return (
            <div key={g.site} className="flex flex-col">
              <div className="flex h-6 items-center gap-2 rounded-md px-1.5 text-[11.5px] hover:bg-[var(--hover)]">
                <button
                  type="button"
                  aria-label={g.site}
                  aria-expanded={expandable ? isOpen : undefined}
                  disabled={!expandable}
                  onClick={() => setOpen((s) => (s.has(g.site) ? (s.delete(g.site), new Set(s)) : new Set(s).add(g.site)))}
                  className={`w-2 shrink-0 text-[11px] text-[var(--faint)] transition-transform ${expandable ? "" : "invisible"} ${isOpen ? "rotate-90" : ""}`}
                >
                  ›
                </button>
                <span className={`min-w-0 flex-1 truncate font-mono font-medium ${g.failed.length ? errorText : ""}`} title={g.site}>
                  {g.site}
                </span>
                {g.own && <span className="shrink-0 rounded border border-[var(--line)] px-1 text-[10px] leading-[14px] text-[var(--faint)]">{t.here}</span>}
                {g.failed.length > 0 && !isOpen && <FailText t={t} rows={g.failed} />}
                <span className="tabular min-w-4 shrink-0 text-right text-[10.5px] text-[var(--faint)]">{g.n}</span>
                {picker(g.to === "mixed" ? "" : g.to, (target) => setRoute(g.site, target), g.site)}
              </div>
              {expandable &&
                isOpen &&
                rows.map((h) => (
                  <div key={h.host} className="flex h-6 items-center gap-2 rounded-md pr-1.5 pl-6 text-[11.5px] hover:bg-[var(--hover)]">
                    <span className={`min-w-0 flex-1 truncate font-mono ${h.failure ? errorText : "text-[var(--muted)]"}`} title={h.error || h.host}>
                      {h.host}
                    </span>
                    {h.failure && <span className={`shrink-0 text-[11px] ${errorText}`}>{t.failures[h.failure]}</span>}
                    <span className="tabular min-w-4 shrink-0 text-right text-[10.5px] text-[var(--faint)]">{h.n}</span>
                    {h.to !== g.to && picker(h.to, (target) => setRoute(h.host, target), h.host)}
                  </div>
                ))}
            </div>
          );
        })}
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-1.5 pt-2 text-[11px]">
        {notice ? (
          <span className="text-[var(--green)]">
            {t.added} ·{" "}
            <button type="button" className="underline underline-offset-2" onClick={reload}>
              {t.reload}
            </button>
          </span>
        ) : (
          <span className="truncate text-[var(--faint)]">{into ? t.savesTo(into.name) : ""}</span>
        )}
        <button type="button" className={link} onClick={clear}>
          {t.clear}
        </button>
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
