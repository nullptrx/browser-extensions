import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { card } from "../../../shared/tools/ui";
import "../style.css";
import { LanguageSelect, Logo, useSettings } from "../ui";
import { Ai } from "./Ai";
import { Backup } from "./Backup";
import { General } from "./General";
import { Interaction } from "./Interaction";
import { Media } from "./Media";
import { smallBtn, type PageProps } from "./parts";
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
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.welcomeTitle}</h1>
      <section className={`${card} flex flex-col gap-4 p-5`}>
        <label className="flex flex-wrap items-center gap-3 text-[14px]">
          {t.pickLanguage}
          <LanguageSelect t={t} label={t.pickLanguage} value={s.target} onChange={(target) => save({ ...s, target })} />
        </label>
        <ol className="flex list-decimal flex-col gap-2.5 pl-5 text-[13.5px] leading-relaxed">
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
      </section>
    </div>
  );
}

function Options() {
  const { s, save, t } = useSettings();
  const view = useView();
  useEffect(() => {
    document.title = `${t.options} · ${t.brand}`;
  }, [t]);
  if (!s) return <p className="p-6 text-[14px] text-[var(--muted)]">{t.loading}</p>;
  const props = { s, save, t };
  const nav = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] ${active ? "bg-[var(--card)] font-medium shadow-[0_0_0_1px_var(--line)]" : "hover:bg-[var(--card)]"}`;
  return (
    <div className="mx-auto flex min-h-screen max-w-[1100px] flex-col gap-6 p-4 md:flex-row md:p-8">
      <aside className="flex shrink-0 flex-col gap-5 md:sticky md:top-8 md:h-fit md:w-[230px]">
        <div className="flex items-center gap-2.5 px-2">
          <Logo size={30} />
          <span className="text-[16px] font-semibold">{t.brand}</span>
        </div>
        <nav className="flex flex-col gap-0.5">
          {PAGES.map((p) => (
            <a key={p} href={`#${p}`} className={nav(view === p)}>
              {t.nav[p]}
            </a>
          ))}
        </nav>
        <button type="button" onClick={() => chrome.runtime.sendMessage({ type: "openDocs" })} className={`${nav(false)} text-[var(--muted)]`}>
          {t.documents} ↗
        </button>
      </aside>
      <main className="min-w-0 flex-1">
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
