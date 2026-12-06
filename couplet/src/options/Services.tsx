import { Fragment, useState, type ReactNode } from "react";
import {
  aiEngines,
  allEngines,
  featureEngine,
  FEATURES,
  FOLLOW,
  withoutEngine,
  isOpenAi,
  OPENAI_PRESETS,
  openAiService,
  type EngineConfig,
  type EngineId,
  type Feature,
  type OpenAiService,
  type Settings,
} from "../core/settings";
import { Icon, type IconName } from "../icons";
import { engineName } from "../strings";
import { hasOnDevice, translateTexts } from "../translator";
import { Chevron, Menu, onDevice, serviceReady, ServiceIcon, type MenuItem } from "../ui";
import { field, link, Note, PageHead, panel, PanelTitle, smallBtn, type PageProps } from "./parts";

const FEATURE_ICON: Record<Feature, IconName> = { page: "page", selection: "selection", input: "input", subtitles: "media", documents: "docs", images: "image" };

type Test = { ok: boolean; text: string } | "busy";

export function Services({ s, save, t }: PageProps) {
  const [open, setOpen] = useState<EngineId | null>(() => (location.hash.split("/")[1] as EngineId) || null);
  const [tests, setTests] = useState<Record<string, Test>>({});
  const o = t.o;

  async function test(id: EngineId) {
    setTests((x) => ({ ...x, [id]: "busy" }));
    try {
      const [out] = await translateTexts(s, { feature: "page", engine: id, texts: ["Hello, world."], from: "en", to: s.target === "en" ? "zh-CN" : s.target, html: false, kind: "page" });
      setTests((x) => ({ ...x, [id]: { ok: true, text: t.testOk(out) } }));
    } catch (e) {
      setTests((x) => ({ ...x, [id]: { ok: false, text: String((e as Error).message ?? e) } }));
    }
  }

  const setC = <K extends Exclude<keyof EngineConfig, "openai">>(k: K, patch: Partial<EngineConfig[K]>) =>
    save({ ...s, config: { ...s.config, [k]: { ...s.config[k], ...patch } } });
  const setOa = (id: string, patch: Partial<OpenAiService>) => save({ ...s, config: { ...s.config, openai: s.config.openai.map((x) => (x.id === id ? { ...x, ...patch } : x)) } });

  function addOpenAi() {
    const preset = OPENAI_PRESETS.find((p) => p.id !== "custom" && !s.config.openai.some((x) => x.id === p.id)) ?? OPENAI_PRESETS.at(-1)!;
    let id = preset.id;
    for (let n = 2; s.config.openai.some((x) => x.id === id); n++) id = `${preset.id}${n}`;
    const name = preset.id === "custom" ? "OpenAI" : preset.name.replace(/ \((local|DashScope|Moonshot)\)$/, "");
    save({ ...s, config: { ...s.config, openai: [...s.config.openai, { id, name, preset: preset.id, baseUrl: preset.baseUrl, key: "", model: preset.model }] } });
    setOpen(`openai:${id}`);
  }

  function removeOpenAi(id: string) {
    const next = withoutEngine(s, `openai:${id}`);
    save({ ...next, config: { ...next.config, openai: s.config.openai.filter((x) => x.id !== id) } });
    setOpen(null);
  }

  const used = (id: EngineId) => [...(s.engine === id ? [o.dflt] : []), ...FEATURES.filter((f) => featureEngine(s, f) === id).map((f) => o.f[f])];

  const row = (id: EngineId, sub: ReactNode, form: ReactNode, tag?: boolean) => {
    const ok = serviceReady(s, id);
    const r = tests[id];
    const isOpen = open === id;
    return (
      <Fragment key={id}>
        <button
          type="button"
          data-on={isOpen}
          data-service={id}
          aria-expanded={isOpen}
          onClick={() => setOpen(isOpen ? null : id)}
          style={{ "--c": "var(--accent)" } as React.CSSProperties}
          className={`pick-row flex h-12 w-full items-center gap-3 border-t border-[var(--line)] px-3.5 text-left text-[12.5px] font-normal text-[var(--muted)] first:border-t-0 ${isOpen ? "" : "hover:bg-[var(--hover)]"}`}
        >
          <ServiceIcon s={s} engine={id} size="lg" off={!ok} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13.5px] font-medium text-[var(--foreground)]">
              {engineName(s, t, id)}
              {tag && <span className="ml-1.5 rounded border border-[var(--line)] px-1 align-[1px] text-[11px] leading-[15px] font-normal text-[var(--faint)]">{o.openaiTag}</span>}
            </span>
            <span className="truncate text-[12px] text-[var(--faint)]">{sub}</span>
          </span>
          <span className="hidden w-[200px] truncate sm:block">{used(id).length ? o.usedFor(used(id)) : "—"}</span>
          <span className="inline-flex w-[70px] items-center gap-[5px] whitespace-nowrap">
            {r && r !== "busy" && !r.ok ? (
              <>
                <span className="h-[7px] w-[7px] rounded-full bg-[var(--red)]" />
                <span className="text-[var(--red)]">{o.failed}</span>
              </>
            ) : ok ? (
              <>
                <span className="h-[7px] w-[7px] rounded-full bg-[var(--green)]" />
                {o.ready}
              </>
            ) : (
              <>
                <span className="h-[7px] w-[7px] rounded-full bg-[var(--line)]" />
                <span className="text-[var(--faint)]">{o.noKey}</span>
              </>
            )}
          </span>
          <span className={`text-[var(--faint)] transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
        </button>
        {isOpen && (
          <div className="grid grid-cols-[92px_1fr] items-center gap-x-3 bg-[color-mix(in_srgb,var(--accent)_6%,transparent)] px-3.5 pt-0.5 pb-3">
            {form}
            <div className="col-start-2 flex flex-wrap items-center gap-3.5 pt-1.5">
              <button type="button" className={smallBtn} disabled={r === "busy"} onClick={() => test(id)}>
                {r === "busy" ? t.testing : t.test}
              </button>
              {r && r !== "busy" && <span data-result className={`min-w-0 truncate text-[12px] ${r.ok ? "text-[var(--green)]" : "text-[var(--red)]"}`}>{r.text}</span>}
              <span className="flex-1" />
              {keyUrl(s, id) && (
                <a href={keyUrl(s, id)} target="_blank" rel="noreferrer" className={link}>
                  {t.getKey} ↗
                </a>
              )}
              {isOpenAi(id) && (
                <button type="button" className={link} onClick={() => removeOpenAi(id.slice(7))}>
                  {t.remove}
                </button>
              )}
            </div>
          </div>
        )}
      </Fragment>
    );
  };

  const k = (label: string, control: ReactNode) => (
    <>
      <span className="flex h-[30px] items-center text-[12.5px] text-[var(--muted)]">{label}</span>
      <span className="flex h-[30px] items-center">{control}</span>
    </>
  );
  const text = (label: string, value: string, on: (v: string) => void, opts: { placeholder?: string; secret?: boolean; sans?: boolean } = {}) =>
    k(
      label,
      <input
        className={`${field} ${opts.sans ? "font-sans" : ""}`}
        type={opts.secret ? "password" : "text"}
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={opts.placeholder}
        onChange={(e) => on(e.target.value)}
        aria-label={label}
      />,
    );

  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

  return (
    <>
      <PageHead title={t.nav.services}>
        <span className="text-[12.5px] text-[var(--faint)]">{o.keysNote}</span>
        <span className="flex-1" />
        <button type="button" className={link} onClick={() => allEngines(s.config).filter((e) => serviceReady(s, e) && e !== "browser").forEach((e) => void test(e))}>
          {o.testAll}
        </button>
      </PageHead>

      <section className={panel}>
        <PanelTitle>{o.usedWhere}</PanelTitle>
        <div className="flex min-h-[40px] items-center gap-3 border-b border-[var(--line)] px-3.5">
          <span className="inline-flex items-center gap-2 font-medium">
            <Icon name="services" className="text-[var(--muted)]" />
            {o.defaultService}
          </span>
          <span className="hidden truncate text-[12px] text-[var(--faint)] sm:inline">{o.defaultServiceNote}</span>
          <span className="ml-auto">
            <EnginePicker s={s} t={t} value={s.engine} list={allEngines(s.config)} onPick={(e) => e && save({ ...s, engine: e })} />
          </span>
        </div>
        <div className="grid sm:grid-cols-2">
          {FEATURES.map((f, i) => (
            <div key={f} className={`flex min-h-[34px] items-center gap-3 border-[var(--line)] px-3.5 ${i > 1 ? "border-t" : i === 1 ? "border-t sm:border-t-0" : ""} ${i % 2 === 0 ? "sm:border-r" : ""}`}>
              <span className="inline-flex items-center gap-2">
                <Icon name={FEATURE_ICON[f]} className="text-[var(--muted)]" />
                {o.f[f]}
                {f === "images" && <span className="text-[12px] text-[var(--faint)]">{o.needsVision}</span>}
              </span>
              <span className="ml-auto">
                <UsePicker s={s} t={t} save={save} f={f} />
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className={panel}>
        {row("google", o.about.google, <Note>{t.googleNote}</Note>)}
        {row("browser", o.about.browser, <span className="col-span-2 py-1.5">
          <Note>{hasOnDevice() ? t.browserAvailable : t.browserMissing}</Note>
        </span>)}
        {row(
          "claude",
          o.about.claude,
          <>
            {text(t.apiKey, s.config.claude.key, (key) => setC("claude", { key: key.trim() }), { secret: true })}
            {text(t.model, s.config.claude.model, (model) => setC("claude", { model: model.trim() }), { placeholder: "claude-haiku-5-5" })}
          </>,
        )}
        {row(
          "gemini",
          o.about.gemini,
          <>
            {text(t.apiKey, s.config.gemini.key, (key) => setC("gemini", { key: key.trim() }), { secret: true })}
            {text(t.model, s.config.gemini.model, (model) => setC("gemini", { model: model.trim() }), { placeholder: "gemini-2.5-flash" })}
          </>,
        )}
        {row(
          "deepl",
          o.about.deepl,
          <>
            {text(t.apiKey, s.config.deepl.key, (key) => setC("deepl", { key: key.trim() }), { secret: true })}
            {k(
              t.formality,
              <select className="ghost-select text-[13px]" value={s.config.deepl.formality} onChange={(e) => setC("deepl", { formality: e.target.value as EngineConfig["deepl"]["formality"] })}>
                {(["default", "more", "less"] as const).map((f) => (
                  <option key={f} value={f}>
                    {t.formalities[f]}
                  </option>
                ))}
              </select>,
            )}
          </>,
        )}
        {row(
          "microsoft",
          o.about.microsoft,
          <>
            {text(t.apiKey, s.config.microsoft.key, (key) => setC("microsoft", { key: key.trim() }), { secret: true })}
            {text(t.region, s.config.microsoft.region, (region) => setC("microsoft", { region: region.trim() }), { placeholder: "eastasia" })}
          </>,
        )}
        {s.config.openai.map((x) => {
          const id = `openai:${x.id}` as const;
          return row(
            id,
            <span className="font-mono">{[x.model, host(x.baseUrl)].filter(Boolean).join(" · ")}</span>,
            <>
              {text(o.name, x.name, (name) => setOa(x.id, { name }), { sans: true })}
              {k(
                t.provider,
                <select
                  className="ghost-select text-[13px]"
                  value={x.preset}
                  onChange={(e) => {
                    const p = OPENAI_PRESETS.find((y) => y.id === e.target.value)!;
                    const was = OPENAI_PRESETS.find((y) => y.id === x.preset);
                    setOa(x.id, {
                      preset: p.id,
                      name: !x.name || x.name === was?.name.replace(/ \(.*\)$/, "") ? p.name.replace(/ \((local|DashScope|Moonshot)\)$/, "") : x.name,
                      baseUrl: p.id === "custom" ? x.baseUrl : p.baseUrl,
                      model: p.model || x.model,
                    });
                  }}
                >
                  {OPENAI_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id === "custom" ? t.o.custom : p.name}
                    </option>
                  ))}
                </select>,
              )}
              {text(t.baseUrl, x.baseUrl, (baseUrl) => setOa(x.id, { baseUrl: baseUrl.trim() }), { placeholder: "https://…/v1" })}
              {text(t.apiKey, x.key, (key) => setOa(x.id, { key: key.trim() }), { secret: true })}
              {text(t.model, x.model, (model) => setOa(x.id, { model: model.trim() }))}
              {onDevice(s, id) && /11434/.test(x.baseUrl) && (
                <span className="col-start-2 pt-1">
                  <Note>{t.ollamaNote}</Note>
                </span>
              )}
            </>,
            true,
          );
        })}
        <button type="button" onClick={addOpenAi} className="flex h-12 w-full items-center gap-3 border-t border-[var(--line)] px-3.5 text-left first:border-t-0 hover:bg-[var(--hover)]">
          <i aria-hidden className="svc lg text-[16px] font-normal text-[var(--faint)] not-italic" style={{ background: "none", boxShadow: "inset 0 0 0 1px var(--line)" }}>
            +
          </i>
          <span className="text-[13.5px] font-medium">{o.addOpenai}</span>
          <span className="truncate text-[12px] text-[var(--faint)]">{o.addOpenaiNote}</span>
        </button>
      </section>
    </>
  );
}

const KEY_URLS: Partial<Record<EngineId, string>> = {
  claude: "https://console.anthropic.com/settings/keys",
  gemini: "https://aistudio.google.com/apikey",
  deepl: "https://www.deepl.com/your-account/keys",
  microsoft: "https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation",
};
const keyUrl = (s: Settings, id: EngineId) => KEY_URLS[id] ?? OPENAI_PRESETS.find((p) => p.id === openAiService(s.config, id)?.preset)?.keyUrl;

/** A use's service: "Default · Google" while it follows the default service, or its own. */
export function UsePicker({ s, t, save, f }: { s: Settings; t: PageProps["t"]; save: (s: Settings) => void; f: Feature }) {
  const own = s.engines[f];
  const followed = featureEngine({ ...s, engines: { ...s.engines, [f]: FOLLOW } }, f);
  return (
    <EnginePicker
      s={s}
      t={t}
      value={own === FOLLOW ? "" : own}
      list={f === "images" ? aiEngines(s.config) : allEngines(s.config)}
      blank={t.o.followDefault}
      follows={followed}
      onPick={(e) => save({ ...s, engines: { ...s.engines, [f]: e || FOLLOW } })}
    />
  );
}

/** A service picker that reads as "[icon] Name ▾". With `blank`, its first choice is none of them (the default); `follows` names the service that choice stands for. */
export function EnginePicker({ s, t, value, list, onPick, blank, follows }: { s: Settings; t: PageProps["t"]; value: EngineId | ""; list: EngineId[]; onPick: (e: EngineId | "") => void; blank?: string; follows?: EngineId }) {
  const items: MenuItem[] = [
    ...(blank
      ? [
          {
            id: "",
            label: follows ? `${blank} · ${engineName(s, t, follows)}` : blank,
            icon: follows ? <ServiceIcon s={s} engine={follows} off={!serviceReady(s, follows)} /> : undefined,
            checked: value === "",
          },
          { sep: true } as const,
        ]
      : []),
    ...list.map((e) => ({
      id: e,
      label: engineName(s, t, e),
      icon: <ServiceIcon s={s} engine={e} off={!serviceReady(s, e)} />,
      side: serviceReady(s, e) ? undefined : t.o.noKey,
      dim: !serviceReady(s, e),
      checked: e === value,
    })),
  ];
  return (
    <Menu
      label={t.service}
      items={items}
      onPick={(id) => onPick(id as EngineId | "")}
      button={
        value ? (
          <>
            <ServiceIcon s={s} engine={value} off={!serviceReady(s, value)} />
            <span className="truncate">{engineName(s, t, value)}</span>
            <Chevron />
          </>
        ) : follows ? (
          <>
            <ServiceIcon s={s} engine={follows} off={!serviceReady(s, follows)} />
            <span className="truncate">{engineName(s, t, follows)}</span>
            <span className="rounded border border-[var(--line)] px-1 text-[11px] leading-[15px] text-[var(--faint)]">{blank}</span>
            <Chevron />
          </>
        ) : (
          <>
            <span className="text-[var(--faint)]">{blank}</span>
            <Chevron />
          </>
        )
      }
    />
  );
}
