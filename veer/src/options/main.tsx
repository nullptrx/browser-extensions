import { StrictMode, useEffect, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { initialState, newFixed, newId, newPac, newSwitch, COLORS, DIRECT, SYSTEM, type Kind, type Profile } from "../core/model";
import { saveState } from "../store";
import "../style.css";
import { Dot, useStore, useStrings, useTheme } from "../ui";
import { BackupPage } from "./BackupPage";
import { ListsPage } from "./ListsPage";
import { NewPage } from "./NewPage";
import { ProfileEditor } from "./ProfileEditor";
import { SettingsPage } from "./SettingsPage";

/** The page shown, from the address: #profile/<id>, #new, #lists, #backup, #settings. */
function useView(): [string, (v: string) => void] {
  const read = () => decodeURIComponent(location.hash.slice(1));
  const [view, setView] = useState(read);
  useEffect(() => {
    const on = () => {
      setView(read());
      window.scrollTo(0, 0);
    };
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

  useEffect(() => {
    document.title = `${t.options} · ${t.brand}`;
  }, [t]);

  // Keeps the chosen tab in sight when the navigation is a scrolling row (narrow windows).
  useEffect(() => {
    document.querySelector('nav [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [view, state === null]);

  if (!state) return <p className="p-6 text-[14px] text-[var(--muted)]">{t.loading}</p>;

  const profileId = view.startsWith("profile/") ? view.slice(8) : "";
  const profile = state.profiles.find((p) => p.id === profileId) ?? (view ? undefined : state.profiles.find((p) => p.id === state.active) ?? state.profiles[0]);
  const page = profile ? "profile" : view === "new" || view === "lists" || view === "backup" || view === "settings" ? view : "settings";

  function create(kind: Kind, name: string, color: string) {
    const p: Profile = kind === "fixed" ? newFixed(name, color) : kind === "pac" ? newPac(name, color) : newSwitch(name, DIRECT, color);
    save({ ...state!, profiles: [...state!.profiles, p] });
    go(`profile/${p.id}`);
  }

  const item = (on: boolean) =>
    `pick-row nav-item flex h-9 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-[14px] min-[880px]:w-full ${on ? "" : "hover:bg-[var(--hover)]"}`;

  return (
    <div className="mx-auto grid min-h-screen max-w-[1120px] grid-cols-1 gap-5 px-5 pt-0 pb-16 min-[880px]:grid-cols-[232px_minmax(0,1fr)] min-[880px]:gap-10 min-[880px]:px-8 min-[880px]:pt-7">
      <nav
        aria-label={t.options}
        className="sticky top-0 z-20 -mx-5 flex items-center gap-1 overflow-x-auto border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--background)_92%,transparent)] px-5 py-2 backdrop-blur [scrollbar-width:none] min-[880px]:top-7 min-[880px]:mx-0 min-[880px]:h-fit min-[880px]:flex-col min-[880px]:items-stretch min-[880px]:gap-0.5 min-[880px]:overflow-visible min-[880px]:border-0 min-[880px]:bg-transparent min-[880px]:p-0 min-[880px]:backdrop-blur-none"
      >
        <div className="flex shrink-0 items-center gap-2.5 pr-2 min-[880px]:px-2.5 min-[880px]:pb-5">
          <img src={new URL("../icon.webp", import.meta.url).href} alt="" width={24} height={24} />
          <span className="text-[17px] font-semibold">{t.brand}</span>
        </div>
        <p className="hidden px-2.5 pt-1 pb-1 text-[12px] text-[var(--faint)] min-[880px]:block">{t.profiles}</p>
        {state.profiles.map((p) => {
          const on = profile?.id === p.id;
          return (
            <a key={p.id} href={`#profile/${p.id}`} className={item(on)} data-on={on} style={{ "--c": p.color } as CSSProperties} aria-current={on ? "page" : undefined}>
              <Dot color={p.color} size={9} />
              <span className="min-w-0 truncate min-[880px]:flex-1">{p.name}</span>
              {state.active === p.id ? (
                <span className="text-[11.5px] font-medium text-[var(--green)]">{t.active}</span>
              ) : (
                <span className="hidden text-[12px] font-normal text-[var(--faint)] min-[880px]:inline">{t.kindTag[p.kind]}</span>
              )}
            </a>
          );
        })}
        <a href="#new" className={`${item(page === "new")} text-[var(--muted)]`} data-on={page === "new"} aria-current={page === "new" ? "page" : undefined}>
          <span aria-hidden className="w-[9px] text-center text-[16px] leading-none text-[var(--faint)]">
            +
          </span>
          {t.newProfile}
        </a>
        <span aria-hidden className="mx-1.5 h-[18px] w-px shrink-0 bg-[var(--line)] min-[880px]:mx-2.5 min-[880px]:my-3 min-[880px]:h-px min-[880px]:w-auto" />
        {(["lists", "backup", "settings"] as const).map((v) => (
          <a key={v} href={`#${v}`} className={item(page === v)} data-on={page === v} aria-current={page === v ? "page" : undefined}>
            {t[v]}
          </a>
        ))}
      </nav>
      <main className="min-w-0 max-w-[780px] text-[14px]">
        {page === "profile" && profile && <ProfileEditor key={profile.id} state={state} profile={profile} save={save} go={go} />}
        {page === "new" && <NewPage state={state} create={create} />}
        {page === "lists" && <ListsPage state={state} save={save} />}
        {page === "backup" && <BackupPage state={state} />}
        {page === "settings" && <SettingsPage state={state} save={save} />}
      </main>
    </div>
  );
}

// Exposed for the dev server only: a quick way back to a fresh setup.
if (import.meta.env.DEV) Object.assign(window, { resetProxyState: () => saveState(initialState()), newId, SYSTEM, COLORS });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
