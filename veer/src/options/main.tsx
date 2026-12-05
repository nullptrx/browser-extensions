import { StrictMode, useEffect, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { initialState, newFixed, newId, newPac, newSwitch, COLORS, DIRECT, SYSTEM, type Kind, type Profile } from "../core/model";
import { saveState } from "../store";
import "../style.css";
import { Dot, useStore, useStrings, useTheme } from "../ui";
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
  useTheme(state);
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

  const nav = (active: boolean) => `pick-row flex h-7 w-full items-center gap-2 rounded-[7px] px-[9px] text-left text-[12.5px] ${active ? "" : "hover:bg-[var(--hover)]"}`;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1120px] flex-col gap-6 p-4 md:flex-row md:px-7 md:py-6">
      <aside className="flex shrink-0 flex-col gap-4 md:sticky md:top-6 md:h-fit md:w-[184px]">
        <div className="flex items-center gap-2 px-2 py-1">
          <img src={new URL("../icon.webp", import.meta.url).href} alt="" width={22} height={22} />
          <span className="text-[14px] font-semibold">{t.brand}</span>
        </div>
        <nav className="flex flex-col gap-px" aria-label={t.profiles}>
          <p className="mb-0.5 px-[9px] text-[11px] text-[var(--faint)]">{t.profiles}</p>
          {state.profiles.map((p) => (
            <a key={p.id} href={`#profile/${p.id}`} className={nav(profile?.id === p.id)} data-on={profile?.id === p.id} style={{ "--c": p.color } as CSSProperties} aria-current={profile?.id === p.id ? "page" : undefined}>
              <Dot color={p.color} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {state.active === p.id && <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--green)]" title={t.active} aria-label={t.active} />}
            </a>
          ))}
          {choosing ? (
            <div className="mt-1 flex flex-col gap-0.5 rounded-[9px] border border-[var(--line)] p-1">
              {(["fixed", "switch", "pac"] as const).map((k) => (
                <button key={k} type="button" onClick={() => create(k)} className="rounded-md px-2 py-1 text-left hover:bg-[var(--hover)]">
                  <span className="block text-[12.5px] font-medium">{t.kinds[k]}</span>
                  <span className="block text-[11px] text-[var(--muted)]">{t.kindNotes[k]}</span>
                </button>
              ))}
              <button type="button" onClick={() => setChoosing(false)} className="px-2 py-1 text-left text-[11.5px] text-[var(--muted)]">
                {t.cancel}
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setChoosing(true)} className={`${nav(false)} text-[var(--muted)]`}>
              <span className="w-[7px] text-center">+</span>
              {t.newProfile}
            </button>
          )}
        </nav>
        <nav className="flex flex-col gap-px border-t border-[var(--line)] pt-3">
          {(["lists", "backup", "settings"] as const).map((v) => (
            <a key={v} href={`#${v}`} className={nav(page === v)} data-on={page === v} aria-current={page === v ? "page" : undefined}>
              {t[v]}
            </a>
          ))}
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
