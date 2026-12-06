import { Fragment, useEffect, useState, type ReactNode } from "react";
import {
  aiEngines,
  allEngines,
  CLAUDE_COMPATIBLE,
  DEFAULT_TUNING,
  featureEngine,
  FEATURES,
  FOLLOW,
  withoutEngine,
  isAi,
  isLocalUrl,
  isOpenAi,
  LOCAL_TUNING,
  OPENAI_PRESETS,
  openAiService,
  tuningOf,
  type AiTuning,
  type EngineConfig,
  type EngineId,
  type Feature,
  type OpenAiService,
  type Settings,
} from "../core/settings";
import { autoBody, bodyOf, type ErrorCode } from "../core/engines";
import { Icon, type IconName } from "../icons";
import { engineName } from "../strings";
import { hasOnDevice, translateTexts } from "../translator";
import { Chevron, Menu, onDevice, serviceReady, ServiceIcon, type MenuItem } from "../ui";
import { BlurText } from "./Ai";
import { field, link, Note, PageHead, panel, PanelTitle, smallBtn, type PageProps } from "./parts";

const FEATURE_ICON: Record<Feature, IconName> = { page: "page", selection: "selection", input: "input", subtitles: "media", documents: "docs", images: "image" };

type Test = { ok: boolean; text: string } | "busy";

export function Services({ s, save, t }: PageProps) {
  const [open, setOpen] = useState<EngineId | null>(() => (location.hash.split("/")[1] as EngineId) || null);
  const [tests, setTests] = useState<Record<string, Test>>({});
  const [tuneOpen, setTuneOpen] = useState<EngineId | null>(null);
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
    const tuning = isLocalUrl(preset.baseUrl) ? LOCAL_TUNING : DEFAULT_TUNING;
    save({ ...s, config: { ...s.config, openai: [...s.config.openai, { id, name, api: "openai", preset: preset.id, baseUrl: preset.baseUrl, key: "", model: preset.model, tuning }] } });
    setOpen(`openai:${id}`);
  }

  /** A service that takes the Claude (Anthropic) API format at an address the user enters: "Claude 1", "Claude 2"… */
  function addClaude() {
    let n = 1;
    while (s.config.openai.some((x) => x.id === `claude${n}` || x.name === `Claude ${n}`)) n++;
    const x: OpenAiService = { id: `claude${n}`, name: `Claude ${n}`, api: "anthropic", preset: "custom", baseUrl: CLAUDE_COMPATIBLE.baseUrl, key: "", model: CLAUDE_COMPATIBLE.model, tuning: DEFAULT_TUNING };
    save({ ...s, config: { ...s.config, openai: [...s.config.openai, x] } });
    setOpen(`openai:${x.id}`);
  }

  /** Changes a service's speed, batch and request-body settings. */
  function setTune(id: EngineId, patch: Partial<AiTuning>) {
    const tuning = { ...tuningOf(s.config, id), ...patch };
    const oa = openAiService(s.config, id);
    if (oa) setOa(oa.id, { tuning });
    else if (id === "claude" || id === "gemini") setC(id, { tuning });
  }
  const tuningDefault = (id: EngineId) => (isLocalUrl(openAiService(s.config, id)?.baseUrl ?? "") ? LOCAL_TUNING : DEFAULT_TUNING);

  function removeOpenAi(id: string) {
    const next = withoutEngine(s, `openai:${id}`);
    save({ ...next, config: { ...next.config, openai: s.config.openai.filter((x) => x.id !== id) } });
    setOpen(null);
  }

  const used = (id: EngineId) => [...(s.engine === id ? [o.dflt] : []), ...FEATURES.filter((f) => featureEngine(s, f) === id).map((f) => o.f[f])];

  const row = (id: EngineId, sub: ReactNode, form: ReactNode, tag?: string) => {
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
              {tag && <span className="ml-1.5 rounded border border-[var(--line)] px-1 align-[1px] text-[11px] leading-[15px] font-normal text-[var(--faint)]">{tag}</span>}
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
            {isAi(id) && tuning(id)}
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

  /** The model field, with "Fetch models" beside it to pick from what the service offers. */
  const model = (id: EngineId, value: string, on: (v: string) => void, placeholder?: string) =>
    k(
      t.model,
      <span className="flex w-full max-w-[360px] min-w-0 items-center gap-2">
        <input className={`${field} min-w-0 flex-1`} type="text" autoComplete="off" spellCheck={false} value={value} placeholder={placeholder} onChange={(e) => on(e.target.value.trim())} aria-label={t.model} />
        <ModelPicker s={s} t={t} engine={id} value={value} onPick={on} />
      </span>,
    );

  /** A drop-down drawn like the text fields beside it, so their text lines up. */
  const choice = (label: string, value: string, on: (v: string) => void, options: [string, string][]) =>
    k(
      label,
      <span className="relative w-full max-w-[360px]">
        <select className={`${field} max-w-none cursor-pointer appearance-none pr-6 font-sans [&>option]:bg-[var(--card)]`} value={value} onChange={(e) => on(e.target.value)} aria-label={label}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[var(--faint)]">
          <Chevron />
        </span>
      </span>,
    );

  const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

  /** "Advanced": how fast and in what batches requests go to an AI service, and JSON added to each request. */
  function tuning(id: EngineId) {
    const tu = tuningOf(s.config, id);
    const dflt = tuningDefault(id);
    const changed = JSON.stringify(tu) !== JSON.stringify(dflt);
    const auto = autoBody(id, s.config);
    const num = (key: keyof Omit<AiTuning, "body">, min: number, max: number, step = 1) => (
      <NumField value={tu[key]} min={min} max={max} step={step} label={o.tune[key]} on={(v) => setTune(id, { [key]: v })} />
    );
    if (tuneOpen !== id)
      return (
        <span className="col-start-2 pt-1">
          <button type="button" className={`${link} inline-flex items-center gap-1`} onClick={() => setTuneOpen(id)} aria-expanded={false}>
            {o.tuneOpen} <span className="text-[var(--faint)]">{o.tuneNote(tu)}</span>
          </button>
        </span>
      );
    return (
      <>
        <span className="col-start-2 pt-1">
          <button type="button" className={link} onClick={() => setTuneOpen(null)} aria-expanded>
            {o.tuneClose}
          </button>
        </span>
        {k(o.tune.speed, <span className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-[var(--muted)]">{o.speedRow(num("rps", 0.1, 100, 0.5), num("concurrency", 1, 200)).map((x, i) => <Fragment key={i}>{x}</Fragment>)}</span>)}
        {k(o.tune.batch, <span className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-[var(--muted)]">{o.batchRow(num("items", 1, 100), num("chars", 100, 20000, 100)).map((x, i) => <Fragment key={i}>{x}</Fragment>)}</span>)}
        {k(t.temperature, num("temperature", 0, 2, 0.1))}
        <span className="self-start pt-1.5 text-[12.5px] text-[var(--muted)]">{o.tune.body}</span>
        <span className="flex max-w-[360px] flex-col gap-1 py-1">
          <BlurText
            className={`${field} h-auto min-h-[60px] max-w-none py-1 leading-[18px]`}
            value={tu.body}
            placeholder={Object.keys(auto).length ? JSON.stringify(auto, null, 2) : "{ }"}
            onSave={(body) => setTune(id, { body })}
            label={o.tune.body}
          />
          {tu.body.trim() && !bodyOf(tu) ? <span className="text-[12px] text-[var(--red)]">{o.bodyInvalid}</span> : <Note>{o.bodyNote}</Note>}
        </span>
        {changed && (
          <span className="col-start-2">
            <button type="button" className={link} onClick={() => setTune(id, dflt)}>
              {t.reset}
            </button>
          </span>
        )}
      </>
    );
  }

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
          s.config.claude.baseUrl ? <span className="font-mono">{host(s.config.claude.baseUrl)}</span> : o.about.claude,
          <>
            {text(t.apiKey, s.config.claude.key, (key) => setC("claude", { key: key.trim() }), { secret: true })}
            {model("claude", s.config.claude.model, (m) => setC("claude", { model: m }), "claude-haiku-5-5")}
            {text(t.baseUrl, s.config.claude.baseUrl, (baseUrl) => setC("claude", { baseUrl: baseUrl.trim() }), { placeholder: "https://api.anthropic.com" })}
            <span />
            <span className="pb-1.5">
              <Note>{o.claudeCompatible}</Note>
            </span>
          </>,
        )}
        {row(
          "gemini",
          o.about.gemini,
          <>
            {text(t.apiKey, s.config.gemini.key, (key) => setC("gemini", { key: key.trim() }), { secret: true })}
            {model("gemini", s.config.gemini.model, (m) => setC("gemini", { model: m }), "gemini-2.5-flash")}
          </>,
        )}
        {row(
          "deepl",
          o.about.deepl,
          <>
            {text(t.apiKey, s.config.deepl.key, (key) => setC("deepl", { key: key.trim() }), { secret: true })}
            {choice(t.formality, s.config.deepl.formality, (v) => setC("deepl", { formality: v as EngineConfig["deepl"]["formality"] }), (["default", "more", "less"] as const).map((f) => [f, t.formalities[f]]))}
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
          if (x.api === "anthropic")
            return row(
              id,
              <span className="font-mono">{[x.model, host(x.baseUrl)].filter(Boolean).join(" · ")}</span>,
              <>
                {text(o.name, x.name, (name) => setOa(x.id, { name }), { sans: true })}
                {text(t.baseUrl, x.baseUrl, (baseUrl) => setOa(x.id, { baseUrl: baseUrl.trim() }), { placeholder: CLAUDE_COMPATIBLE.baseUrl })}
                {text(t.apiKey, x.key, (key) => setOa(x.id, { key: key.trim() }), { secret: true })}
                {model(id, x.model, (m) => setOa(x.id, { model: m }), CLAUDE_COMPATIBLE.model)}
              </>,
              o.claudeTag,
            );
          return row(
            id,
            <span className="font-mono">{[x.model, host(x.baseUrl)].filter(Boolean).join(" · ")}</span>,
            <>
              {text(o.name, x.name, (name) => setOa(x.id, { name }), { sans: true })}
              {choice(
                t.provider,
                x.preset,
                (v) => {
                  const p = OPENAI_PRESETS.find((y) => y.id === v)!;
                  const was = OPENAI_PRESETS.find((y) => y.id === x.preset);
                  setOa(x.id, {
                    preset: p.id,
                    name: !x.name || x.name === was?.name.replace(/ \(.*\)$/, "") ? p.name.replace(/ \((local|DashScope|Moonshot)\)$/, "") : x.name,
                    baseUrl: p.id === "custom" ? x.baseUrl : p.baseUrl,
                    model: p.model || x.model,
                  });
                },
                OPENAI_PRESETS.map((p) => [p.id, p.id === "custom" ? t.o.custom : p.name]),
              )}
              {text(t.baseUrl, x.baseUrl, (baseUrl) => setOa(x.id, { baseUrl: baseUrl.trim() }), { placeholder: "https://…/v1" })}
              {text(t.apiKey, x.key, (key) => setOa(x.id, { key: key.trim() }), { secret: true })}
              {model(id, x.model, (m) => setOa(x.id, { model: m }))}
              {onDevice(s, id) && /11434/.test(x.baseUrl) && (
                <span className="col-start-2 pt-1">
                  <Note>{t.ollamaNote}</Note>
                </span>
              )}
            </>,
            o.openaiTag,
          );
        })}
        <button type="button" onClick={addOpenAi} className="flex h-12 w-full items-center gap-3 border-t border-[var(--line)] px-3.5 text-left first:border-t-0 hover:bg-[var(--hover)]">
          <i aria-hidden className="svc lg text-[16px] font-normal text-[var(--faint)] not-italic" style={{ background: "none", boxShadow: "inset 0 0 0 1px var(--line)" }}>
            +
          </i>
          <span className="text-[13.5px] font-medium">{o.addOpenai}</span>
          <span className="truncate text-[12px] text-[var(--faint)]">{o.addOpenaiNote}</span>
        </button>
        <button type="button" onClick={addClaude} className="flex h-12 w-full items-center gap-3 border-t border-[var(--line)] px-3.5 text-left first:border-t-0 hover:bg-[var(--hover)]">
          <i aria-hidden className="svc lg text-[16px] font-normal text-[var(--faint)] not-italic" style={{ background: "none", boxShadow: "inset 0 0 0 1px var(--line)" }}>
            +
          </i>
          <span className="text-[13.5px] font-medium">{o.addClaude}</span>
          <span className="truncate text-[12px] text-[var(--faint)]">{o.addClaudeNote}</span>
        </button>
      </section>
    </>
  );
}

/** A small number field that saves on blur or Enter, kept within its range. */
function NumField({ value, min, max, step, label, on }: { value: number; min: number; max: number; step: number; label: string; on: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    const v = text.trim() === "" || !Number.isFinite(n) ? value : Math.min(max, Math.max(min, step >= 1 ? Math.round(n) : n));
    setText(String(v));
    if (v !== value) on(v);
  };
  return (
    <span className="inline-block w-[64px]">
      <input
        type="number"
        className={`${field} px-1.5`}
        value={text}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
    </span>
  );
}

const KEY_URLS: Partial<Record<EngineId, string>> = {
  claude: "https://console.anthropic.com/settings/keys",
  gemini: "https://aistudio.google.com/apikey",
  deepl: "https://www.deepl.com/your-account/keys",
  microsoft: "https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation",
};
const keyUrl = (s: Settings, id: EngineId) => KEY_URLS[id] ?? OPENAI_PRESETS.find((p) => p.id === openAiService(s.config, id)?.preset)?.keyUrl;

/** "Fetch models": asks the service for its models (with the settings on screen) and lists them, with a filter. */
function ModelPicker({ s, t, engine, value, onPick }: { s: Settings; t: PageProps["t"]; engine: EngineId; value: string; onPick: (m: string) => void }) {
  const [got, setGot] = useState<string[] | "busy" | { error: string } | null>(null);
  const [q, setQ] = useState("");
  // The address and key the list came from: opening the menu again after they change (or after an error) asks again.
  const from = JSON.stringify(openAiService(s.config, engine) ?? (engine in s.config ? s.config[engine as keyof EngineConfig] : null));
  const [asked, setAsked] = useState("");
  const o = t.o;
  async function load() {
    setAsked(from);
    if (!hasChrome) return setGot({ error: o.modelsNeedExtension });
    setGot("busy");
    const r = (await chrome.runtime.sendMessage({ type: "models", engine, config: s.config }).catch((e: Error) => ({ error: { code: "network", message: e.message } }))) as
      | { models: string[] }
      | { error: { code: ErrorCode; message: string } }
      | undefined;
    if (!r) return setGot({ error: o.modelsOldWorker }); // A service worker from before "Fetch models" ignores the message.
    if ("models" in r) return setGot(r.models);
    const name = engineName(s, t, engine);
    const { code, message } = r.error;
    setGot({ error: code === "setup" ? t.errorTitle("setup", name) : /^40[45]\b/.test(message) ? o.noModelList : `${t.errorTitle(code, name)} · ${message}` });
  }
  const shown = Array.isArray(got) ? got.filter((m) => m.toLowerCase().includes(q.trim().toLowerCase())) : [];
  const items: MenuItem[] =
    got === null || got === "busy"
      ? [{ head: o.fetchingModels }]
      : !Array.isArray(got)
        ? [{ head: <span className="text-[12px] text-[var(--red)]">{got.error}</span> }]
        : !got.length
          ? [{ head: o.noModels }]
          : [
              {
                head: (
                  <input
                    autoFocus
                    className={`${field} max-w-none font-sans`}
                    placeholder={o.filterModels(got.length)}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && shown[0] && (onPick(shown[0]), (e.target as HTMLElement).blur())}
                    aria-label={o.filterModels(got.length)}
                  />
                ),
              },
              ...shown.slice(0, 300).map((m) => ({ id: m, label: <span className="font-mono text-[12px]">{m}</span>, checked: m === value })),
            ];
  return (
    <Menu
      label={o.fetchModels}
      width={320}
      items={items}
      onPick={(m) => m && onPick(m)}
      footer={() => (
        <button type="button" onClick={() => void load()} className="flex h-[26px] w-full items-center rounded-md px-2 text-left text-[var(--muted)] hover:bg-[var(--hover)]">
          {o.refetchModels}
        </button>
      )}
      button={
        <span onClick={() => (got === null || (!Array.isArray(got) && got !== "busy") || asked !== from) && void load()} className={`${smallBtn} inline-flex items-center gap-1`}>
          {o.fetchModels}
          <Chevron />
        </span>
      }
    />
  );
}

const hasChrome = typeof chrome !== "undefined" && !!chrome.runtime?.id;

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
