import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { pillBtn } from "../../../shared/tools/ui";
import { hostOf, parseIp, route, type Decision } from "../core/engine";
import { DIRECT, findProfile, newId, SYSTEM, type FixedProfile, type State, type SwitchProfile } from "../core/model";
import { clearErrors, inExtension, loadErrors, planFor, saveState, type ProxyError } from "../store";
import "../style.css";
import { colorOf, Dot, Explain, select, summaryOf, TargetOptions, useStore, useStrings } from "../ui";

/** The address of the tab the popup was opened over. */
function useTabUrl() {
  const [url, setUrl] = useState("");
  useEffect(() => {
    // ?url= stands in for the tab: the dev server, and the popup opened as a page for store screenshots.
    const given = new URLSearchParams(location.search).get("url");
    if (given || !inExtension) {
      setUrl(given ?? "https://www.google.com/search?q=x");
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => setUrl(tab?.url ?? ""));
  }, []);
  return url;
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

/** Domains a rule could be written for: www.example.co.uk → example.co.uk, www.example.co.uk. */
function domainChoices(host: string): { choices: string[]; pick: string } {
  if (parseIp(host) || !host.includes(".")) return { choices: [host], pick: host };
  const labels = host.split(".");
  const choices: string[] = [];
  for (let i = labels.length - 2; i >= 0; i--) choices.push(labels.slice(i).join("."));
  // example.com.cn and example.co.uk: the registered name has three labels.
  const sld = labels.length >= 3 && labels[labels.length - 1].length === 2 && /^(com|net|org|edu|gov|co|ac|or|ne|go)$/.test(labels[labels.length - 2]);
  const pick = choices[Math.min(sld ? 1 : 0, choices.length - 1)];
  return { choices: sld ? choices.slice(1) : choices, pick };
}

function Popup() {
  const { state, save } = useStore();
  const t = useStrings(state);
  const url = useTabUrl();
  const level = useControl();
  const [errors, setErrors] = useState<ProxyError[]>([]);
  useEffect(() => {
    loadErrors().then(setErrors);
  }, []);

  if (!state) return <p className="w-[340px] p-4 text-[13px] text-[var(--muted)]">{t.loading}</p>;

  const blocked = level === "controlled_by_other_extensions" ? t.otherExtension : level === "not_controllable" ? t.notAllowed : "";
  const use = (id: string) => save({ ...state, active: id });
  const openOptions = () => (inExtension ? chrome.runtime.openOptionsPage() : window.open("./options.html", "_blank"));

  return (
    <div className="flex w-[340px] flex-col gap-3 p-3">
      <header className="flex items-center justify-between px-1">
        <span className="flex items-center gap-2 text-[14px] font-semibold">
          <img src={new URL("../icon.webp", import.meta.url).href} alt="" width={22} height={22} />
          {t.brand}
        </span>
        <button type="button" onClick={openOptions} className="text-[12.5px] text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]">
          {t.options}
        </button>
      </header>

      {blocked && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-700 dark:text-amber-400">{blocked}</p>}

      <ul role="radiogroup" aria-label={t.profiles} className="flex flex-col gap-0.5">
        {[
          { id: DIRECT, name: t.direct, note: t.directNote },
          { id: SYSTEM, name: t.system, note: t.systemNote },
          ...state.profiles.map((p) => ({ id: p.id, name: p.name, note: summaryOf(p, t) })),
        ].map((x) => {
          const on = state.active === x.id;
          return (
            <li key={x.id}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => use(x.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left ${on ? "bg-[var(--card)] shadow-[0_0_0_1px_var(--line)]" : "hover:bg-[var(--card)]"}`}
              >
                <Dot color={colorOf(state, x.id)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[13.5px] font-medium">{x.name}</span>
                  <span className="truncate text-[12px] text-[var(--muted)]">{x.note}</span>
                </span>
                {on && <span className="text-[13px]">✓</span>}
              </button>
            </li>
          );
        })}
      </ul>

      <SiteBox state={state} url={url} />

      {errors.length > 0 && (
        <div className="flex items-start justify-between gap-2 border-t border-[var(--line)] px-1 pt-3 text-[12px] text-[var(--muted)]">
          <span className="min-w-0">
            {t.errors(errors.length)}
            <span className="block truncate font-mono text-[11.5px]" title={errors[0].details}>
              {errors[0].error}
            </span>
          </span>
          <button type="button" className="shrink-0 underline underline-offset-4" onClick={() => clearErrors().then(() => setErrors([]))}>
            {t.clear}
          </button>
        </div>
      )}
    </div>
  );
}

/** Where the current site goes, and a quick way to add a rule for it. */
function SiteBox({ state, url }: { state: State; url: string }) {
  const t = useStrings(state);
  const host = /^(https?|wss?|ftp):/.test(url) ? hostOf(url) : "";
  const [decision, setDecision] = useState<Decision | null>(null);
  const active = findProfile(state, state.active);

  useEffect(() => {
    let alive = true;
    if (!host || active?.kind !== "switch") {
      setDecision(null);
      return;
    }
    planFor(state).then((plan) => {
      if (alive && plan) setDecision(route(plan, url, host));
    });
    return () => {
      alive = false;
    };
  }, [state, url, host, active?.kind]);

  // The auto switch profile a rule goes into: the one in use, else the one chosen in the settings.
  const switches = state.profiles.filter((p): p is SwitchProfile => p.kind === "switch");
  const into = active?.kind === "switch" ? active : switches.find((p) => p.id === state.options.quickSwitch) ?? switches[0];
  const { choices, pick } = useMemo(() => domainChoices(host), [host]);
  const [domain, setDomain] = useState(pick);
  useEffect(() => setDomain(pick), [pick]);
  const firstProxy = state.profiles.find((p): p is FixedProfile => p.kind === "fixed");
  const goingDirect = decision ? decision.answer === "DIRECT" : true;
  const [target, setTarget] = useState("");
  const chosen = target || (goingDirect && firstProxy ? firstProxy.id : DIRECT);
  const [done, setDone] = useState(false);

  if (!host) return <p className="border-t border-[var(--line)] px-1 pt-3 text-[12.5px] text-[var(--muted)]">{t.noSite}</p>;

  function add() {
    if (!into) return;
    const isIp = !!parseIp(domain);
    const rule = { id: newId(), on: true, type: isIp ? ("ip" as const) : ("domain" as const), pattern: isIp ? `${domain}/${domain.includes(":") ? 128 : 32}` : domain, target: chosen, note: "" };
    const profiles = state.profiles.map((p) =>
      p.id === into.id && p.kind === "switch" ? { ...p, rules: [rule, ...p.rules.filter((r) => !(r.type === rule.type && r.pattern === rule.pattern))] } : p,
    );
    saveState({ ...state, profiles });
    setDone(true);
  }

  return (
    <section className="flex flex-col gap-2.5 border-t border-[var(--line)] px-1 pt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] text-[var(--muted)]">{t.thisSite}</span>
        <span className="truncate font-mono text-[12.5px]" title={host}>
          {host}
        </span>
      </div>
      {decision && <Explain state={state} decision={decision} />}
      {into ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {choices.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setDomain(c);
                  setDone(false);
                }}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[12px] ${c === domain ? "border-[var(--foreground)]" : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--muted)]"}`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[12.5px]">
            <span className="text-[var(--muted)]">{t.to}</span>
            <select
              aria-label={t.target}
              className={`${select} min-w-0 flex-1`}
              value={chosen}
              onChange={(e) => {
                setTarget(e.target.value);
                setDone(false);
              }}
            >
              <TargetOptions state={state} except={into.id} t={t} />
            </select>
            <button type="button" className={pillBtn} onClick={add}>
              {t.add}
            </button>
          </div>
          <p className="text-[11.5px] text-[var(--muted)]">{done ? t.added : t.addTo(into.name)}</p>
        </div>
      ) : (
        <p className="text-[12px] text-[var(--muted)]">{t.noSwitch}</p>
      )}
    </section>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
