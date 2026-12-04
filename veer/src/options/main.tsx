import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { initialState, newFixed, newId, newPac, newSwitch, COLORS, DIRECT, SYSTEM, type Kind, type Profile } from "../core/model";
import { saveState } from "../store";
import "../style.css";
import { Dot, useStore, useStrings } from "../ui";
import { BackupPage } from "./BackupPage";
import { ListsPage } from "./ListsPage";
import { ProfileEditor } from "./ProfileEditor";
import { SettingsPage } from "./SettingsPage";

/** The page shown, from the address: #profile/<id>, #lists, #backup, #settings. */
function useView(): [string, (v: string) => void] {
  const read = () => decodeURIComponent(location.hash.slice(1));
  const [view, setView] = useState(read);
  useEffect(() => {
    const on = () => setView(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [view, (v) => (location.hash = v)];
}

function Options() {
  const { state, save } = useStore();
  const t = useStrings(state);
  const [view, go] = useView();
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    document.title = `${t.options} · ${t.brand}`;
  }, [t]);

  if (!state) return <p className="p-6 text-[14px] text-[var(--muted)]">{t.loading}</p>;

  const profileId = view.startsWith("profile/") ? view.slice(8) : "";
  const profile = state.profiles.find((p) => p.id === profileId) ?? (view ? undefined : state.profiles.find((p) => p.id === state.active) ?? state.profiles[0]);
  const page = profile ? "profile" : view === "lists" || view === "backup" || view === "settings" ? view : "settings";

  function create(kind: Kind) {
    const color = COLORS[state!.profiles.length % COLORS.length];
    const name = t.kinds[kind];
    const p: Profile = kind === "fixed" ? newFixed(name, color) : kind === "pac" ? newPac(name, color) : newSwitch(name, DIRECT, color);
    save({ ...state!, profiles: [...state!.profiles, p] });
    setChoosing(false);
    go(`profile/${p.id}`);
  }

  const nav = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] ${active ? "bg-[var(--card)] font-medium shadow-[0_0_0_1px_var(--line)]" : "text-[var(--foreground)] hover:bg-[var(--card)]"}`;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1180px] flex-col gap-6 p-4 md:flex-row md:p-8">
      <aside className="flex shrink-0 flex-col gap-5 md:sticky md:top-8 md:h-fit md:w-[230px]">
        <div className="flex items-center gap-2.5 px-2">
          <img src={new URL("../icon.webp", import.meta.url).href} alt="" width={30} height={30} />
          <span className="text-[16px] font-semibold">{t.brand}</span>
        </div>
        <nav className="flex flex-col gap-0.5" aria-label={t.profiles}>
          <p className="px-3 pb-1 text-[12px] text-[var(--muted)]">{t.profiles}</p>
          {state.profiles.map((p) => (
            <a key={p.id} href={`#profile/${p.id}`} className={nav(profile?.id === p.id)}>
              <Dot color={p.color} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {state.active === p.id && <span className="text-[11.5px] text-[var(--muted)]">{t.active}</span>}
            </a>
          ))}
          {choosing ? (
            <div className="mt-1 flex flex-col gap-1 rounded-xl border border-[var(--line)] p-1.5">
              {(["fixed", "switch", "pac"] as const).map((k) => (
                <button key={k} type="button" onClick={() => create(k)} className="rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--card)]">
                  <span className="block text-[13px] font-medium">{t.kinds[k]}</span>
                  <span className="block text-[11.5px] text-[var(--muted)]">{t.kindNotes[k]}</span>
                </button>
              ))}
              <button type="button" onClick={() => setChoosing(false)} className="px-2.5 py-1 text-left text-[12px] text-[var(--muted)]">
                {t.cancel}
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setChoosing(true)} className={`${nav(false)} text-[var(--muted)]`}>
              <span className="w-[10px] text-center">+</span>
              {t.newProfile}
            </button>
          )}
        </nav>
        <nav className="flex flex-col gap-0.5 border-t border-[var(--line)] pt-4">
          <a href="#lists" className={nav(page === "lists")}>
            {t.lists}
          </a>
          <a href="#backup" className={nav(page === "backup")}>
            {t.backup}
          </a>
          <a href="#settings" className={nav(page === "settings")}>
            {t.settings}
          </a>
        </nav>
      </aside>
      <main className="min-w-0 flex-1">
        {page === "profile" && profile && <ProfileEditor key={profile.id} state={state} profile={profile} save={save} go={go} />}
        {page === "lists" && <ListsPage state={state} save={save} />}
        {page === "backup" && <BackupPage state={state} />}
        {page === "settings" && <SettingsPage state={state} save={save} />}
      </main>
    </div>
  );
}

// Exposed for the dev server only: a quick way back to a fresh setup.
if (import.meta.env.DEV) Object.assign(window, { resetProxyState: () => saveState(initialState()), newId, SYSTEM });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
