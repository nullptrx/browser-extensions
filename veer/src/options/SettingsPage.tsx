import { Check } from "../../../shared/tools/ui";
import { THEMES, type Options, type State } from "../core/model";
import { panel, select, useStrings, type Save } from "../ui";

export function SettingsPage({ state, save }: { state: State; save: Save }) {
  const t = useStrings(state);
  const set = (patch: Partial<Options>) => save({ ...state, options: { ...state.options, ...patch } });
  const switches = state.profiles.filter((p) => p.kind === "switch");
  const row = "flex flex-wrap items-center justify-between gap-3 text-[13.5px]";
  return (
    <div className="flex flex-col gap-3">
      <h1 className="flex min-h-[30px] items-center text-[17px] font-semibold tracking-[-0.01em]">{t.settings}</h1>
      <section className={`${panel} flex flex-col gap-3 p-4 text-[11.5px]`}>
        <label className={row}>
          <span>{t.refresh}</span>
          <select className={select} value={state.options.refreshHours} onChange={(e) => set({ refreshHours: Number(e.target.value) })}>
            {Object.entries(t.refreshOptions).map(([h, label]) => (
              <option key={h} value={h}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={row}>
          <span>{t.quickSwitch}</span>
          <select className={select} value={state.options.quickSwitch} onChange={(e) => set({ quickSwitch: e.target.value })}>
            {switches.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={row}>
          <span>{t.language}</span>
          <select className={select} value={state.options.language} onChange={(e) => set({ language: e.target.value as Options["language"] })}>
            {(["auto", "en", "zh"] as const).map((v) => (
              <option key={v} value={v}>
                {t.languages[v]}
              </option>
            ))}
          </select>
        </label>
        <label className={row}>
          <span>{t.theme}</span>
          <select className={select} value={state.options.theme} onChange={(e) => set({ theme: e.target.value as Options["theme"] })}>
            {THEMES.map((v) => (
              <option key={v} value={v}>
                {t.themes[v]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <Check checked={state.options.resolveIp} onChange={(resolveIp) => set({ resolveIp })} label={t.resolveIp} />
          <p className="pl-6 text-[11.5px] text-[var(--muted)]">{t.resolveIpNote}</p>
        </div>
        <Check checked={state.options.badge} onChange={(badge) => set({ badge })} label={t.badge} />
      </section>
      <p className="px-1 text-[11.5px] text-[var(--muted)]">{t.privacy}</p>
      <a href="https://www.2140s.com/tools/" target="_blank" rel="noreferrer" className="px-1 text-[11.5px] text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]">
        {t.website} ↗
      </a>
    </div>
  );
}
