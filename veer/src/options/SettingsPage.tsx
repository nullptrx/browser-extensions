import { THEMES, type Options, type State } from "../core/model";
import { colorOf, useStrings, type Save } from "../ui";
import { Block, card, PageHead, PickMenu, Row, Seg, Switch } from "./parts";

export function SettingsPage({ state, save }: { state: State; save: Save }) {
  const t = useStrings(state);
  const set = (patch: Partial<Options>) => save({ ...state, options: { ...state.options, ...patch } });
  const switches = state.profiles.filter((p) => p.kind === "switch");
  return (
    <div>
      <PageHead title={t.settings} />
      <Block title={t.groupLook}>
        <div className={card}>
          <Row title={t.themeRow} wide>
            <Seg label={t.themeRow} value={state.options.theme} options={THEMES.map((v) => ({ id: v, label: t.themes[v] }))} onChange={(theme) => set({ theme })} />
          </Row>
          <Row title={t.language} wide>
            <Seg label={t.language} value={state.options.language} options={(["auto", "zh", "en"] as const).map((v) => ({ id: v, label: t.languages[v] }))} onChange={(language) => set({ language })} />
          </Row>
          <Row title={t.badge} desc={t.badgeDesc}>
            <Switch on={state.options.badge} onChange={(badge) => set({ badge })} label={t.badge} />
          </Row>
        </div>
      </Block>
      <Block title={t.groupRules}>
        <div className={card}>
          {switches.length > 0 && (
            <Row title={t.quickSwitch} desc={t.quickSwitchDesc} wide>
              <PickMenu
                label={t.quickSwitch}
                value={switches.some((p) => p.id === state.options.quickSwitch) ? state.options.quickSwitch : switches[0].id}
                options={switches.map((p) => ({ id: p.id, label: p.name, color: colorOf(state, p.id) }))}
                onChange={(quickSwitch) => set({ quickSwitch })}
              />
            </Row>
          )}
          <Row title={t.resolveIp} desc={t.resolveIpNote}>
            <Switch on={state.options.resolveIp} onChange={(resolveIp) => set({ resolveIp })} label={t.resolveIp} />
          </Row>
        </div>
      </Block>
      <Block title={t.groupUpdates}>
        <div className={card}>
          <Row title={t.refresh} wide>
            <PickMenu
              label={t.refresh}
              value={state.options.refreshHours}
              options={Object.entries(t.refreshOptions).map(([h, label]) => ({ id: Number(h), label }))}
              onChange={(refreshHours) => set({ refreshHours })}
            />
          </Row>
        </div>
      </Block>
      <p className="rounded-[10px] bg-[var(--well)] px-4 py-3 text-[13px] text-[var(--muted)]">{t.privacy}</p>
      <a href="https://www.2140s.com/tools/" target="_blank" rel="noreferrer" className="mt-3 inline-block px-1 text-[13px] text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]">
        {t.website} ↗
      </a>
    </div>
  );
}
