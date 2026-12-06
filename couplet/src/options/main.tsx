import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Icon, type IconName } from "../icons";
import "../style.css";
import { LanguageSelect, Logo, useSettings } from "../ui";
import { Ai } from "./Ai";
import { Backup } from "./Backup";
import { General } from "./General";
import { Interaction } from "./Interaction";
import { Media } from "./Media";
import { PageHead, Section, smallBtn, type PageProps } from "./parts";
import { Services } from "./Services";
import { Sites } from "./Sites";

const PAGES = ["welcome", "general", "services", "ai", "sites", "interaction", "media", "backup"] as const;
type PageId = (typeof PAGES)[number];

function useView(): PageId {
  const read = () => {
    const h = location.hash.slice(1).split("/")[0];
    return (PAGES as readonly string[]).includes(h) ? (h as PageId) : "general";
  };
  const [view, setView] = useState<PageId>(read);
  useEffect(() => {
    const on = () => {
      setView(read());
      scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return view;
}

function Welcome({ s, save, t }: PageProps) {
  return (
    <>
      <PageHead title={t.welcomeTitle} />
      <Section>
        <label className="flex flex-wrap items-center gap-3">
          {t.pickLanguage}
          <LanguageSelect t={t} label={t.pickLanguage} value={s.target} onChange={(target) => save({ ...s, target })} />
        </label>
        <ol className="flex list-decimal flex-col gap-2 pl-5 leading-relaxed">
          {t.welcomeSteps.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <a href="#services" className={smallBtn}>
            {t.nav.services}
          </a>
          <button type="button" className={smallBtn} onClick={() => chrome.runtime.sendMessage({ type: "openDocs" })}>
            {t.openDocs}
          </button>
        </div>
      </Section>
    </>
  );
}

const NAV: { group?: "onPage"; items: [PageId, IconName][] }[] = [
  { items: [["general", "general"], ["services", "services"], ["ai", "ai"], ["sites", "sites"]] },
  { group: "onPage", items: [["interaction", "selection"], ["media", "media"]] },
];

function NavLink({ id, icon, on, children }: { id: string; icon: IconName; on: boolean; children: ReactNode }) {
  return (
    <a
      href={`#${id}`}
      data-on={on}
      style={{ "--c": "var(--accent)" } as React.CSSProperties}
      className="pick-row flex h-7 items-center gap-2 rounded-[7px] px-[9px] text-[13.5px] whitespace-nowrap hover:bg-[var(--hover)]"
    >
      <Icon name={icon} className={on ? "text-[var(--accent)]" : "text-[var(--muted)]"} />
      {children}
    </a>
  );
}

function Options() {
  const { s, save, t } = useSettings();
  const view = useView();
  useEffect(() => {
    document.title = `${t.options} · ${t.brand}`;
  }, [t]);
  if (!s) return <p className="p-6 text-[13.5px] text-[var(--muted)]">{t.loading}</p>;
  const props = { s, save, t };
  return (
    <div className="opts mx-auto flex min-h-screen max-w-[1140px] flex-col gap-[26px] px-[26px] py-6 text-[13.5px] md:flex-row">
      <aside className="flex shrink-0 flex-col gap-4 md:sticky md:top-6 md:h-fit md:w-[204px]">
        <div className="flex items-center gap-[7px] px-2 py-1 text-[15px] font-semibold">
          <Logo size={22} />
          {t.brand}
        </div>
        {NAV.map((g, i) => (
          <nav key={i} className="flex flex-col gap-px">
            {g.group && <p className="mb-[3px] px-[9px] text-[12px] text-[var(--faint)]">{t.o.onPage}</p>}
            {g.items.map(([id, icon]) => (
              <NavLink key={id} id={id} icon={icon} on={view === id}>
                {t.nav[id]}
              </NavLink>
            ))}
          </nav>
        ))}
        <nav className="flex flex-col gap-px border-t border-[var(--line)] pt-3">
          <NavLink id="backup" icon="backup" on={view === "backup"}>
            {t.nav.backup}
          </NavLink>
          <button type="button" onClick={() => chrome.runtime.sendMessage({ type: "openDocs" })} className="flex h-7 items-center gap-2 rounded-[7px] px-[9px] text-left whitespace-nowrap text-[var(--muted)] hover:bg-[var(--hover)]">
            <Icon name="docs" />
            {t.o.docsNav}
            <span className="ml-auto text-[11.5px] text-[var(--faint)]">↗</span>
          </button>
        </nav>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-3">
        {view === "welcome" && <Welcome {...props} />}
        {view === "general" && <General {...props} />}
        {view === "services" && <Services {...props} />}
        {view === "ai" && <Ai {...props} />}
        {view === "sites" && <Sites {...props} />}
        {view === "interaction" && <Interaction {...props} />}
        {view === "media" && <Media {...props} />}
        {view === "backup" && <Backup {...props} />}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
