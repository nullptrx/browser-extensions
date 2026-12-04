import { useState, type ReactNode } from "react";
import { OPENAI_PRESETS, type EngineConfig, type EngineId, type Settings } from "../core/settings";
import { hasOnDevice, translateTexts } from "../translator";
import { input, select } from "../ui";
import { Note, Row, Section, smallBtn, type PageProps } from "./parts";

export function Services({ s, save, t }: PageProps) {
  const setC = <K extends keyof EngineConfig>(k: K, patch: Partial<EngineConfig[K]>) => save({ ...s, config: { ...s.config, [k]: { ...s.config[k], ...patch } } });
  const preset = OPENAI_PRESETS.find((p) => p.id === s.config.openai.preset);
  const key = (k: "microsoft" | "deepl" | "openai" | "claude" | "gemini") => (
    <Row label={t.apiKey}>
      <input
        className={`${input} max-w-[340px] font-mono`}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={s.config[k].key}
        onChange={(e) => setC(k, { key: e.target.value.trim() })}
        aria-label={t.apiKey}
      />
    </Row>
  );
  const text = (label: string, value: string, on: (v: string) => void, placeholder = "") => (
    <Row label={label}>
      <input className={`${input} max-w-[340px] font-mono`} spellCheck={false} value={value} placeholder={placeholder} onChange={(e) => on(e.target.value)} aria-label={label} />
    </Row>
  );
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.services}</h1>
      <Note>{t.keysStayHere}</Note>

      <Engine id="google" s={s} t={t} badge={t.free} note={t.googleNote} />
      <Engine id="browser" s={s} t={t} badge={t.free} note={t.browserNote}>
        <Note>{hasOnDevice() ? t.browserAvailable : t.browserMissing}</Note>
      </Engine>
      <Engine id="openai" s={s} t={t} badge={t.needsKey} note={t.openaiNote}>
        <Row label={t.provider}>
          <select
            className={select}
            value={s.config.openai.preset}
            onChange={(e) => {
              const p = OPENAI_PRESETS.find((x) => x.id === e.target.value)!;
              setC("openai", { preset: p.id, baseUrl: p.id === "custom" ? s.config.openai.baseUrl : p.baseUrl, model: p.model || s.config.openai.model });
            }}
          >
            {OPENAI_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Row>
        {text(t.baseUrl, s.config.openai.baseUrl, (baseUrl) => setC("openai", { baseUrl: baseUrl.trim() }), "https://…/v1")}
        {key("openai")}
        {text(t.model, s.config.openai.model, (model) => setC("openai", { model: model.trim() }))}
        {preset?.keyUrl && <KeyLink href={preset.keyUrl} t={t} />}
        {(preset?.id === "ollama" || /localhost:11434/.test(s.config.openai.baseUrl)) && <Note>{t.ollamaNote}</Note>}
      </Engine>
      <Engine id="claude" s={s} t={t} badge={t.needsKey} note={t.claudeNote}>
        {key("claude")}
        {text(t.model, s.config.claude.model, (model) => setC("claude", { model: model.trim() }), "claude-haiku-5-5")}
        <KeyLink href="https://console.anthropic.com/settings/keys" t={t} />
      </Engine>
      <Engine id="gemini" s={s} t={t} badge={t.needsKey} note={t.geminiNote}>
        {key("gemini")}
        {text(t.model, s.config.gemini.model, (model) => setC("gemini", { model: model.trim() }), "gemini-2.5-flash")}
        <KeyLink href="https://aistudio.google.com/apikey" t={t} />
      </Engine>
      <Engine id="deepl" s={s} t={t} badge={t.needsKey} note={t.deeplNote}>
        {key("deepl")}
        <Row label={t.formality}>
          <select className={select} value={s.config.deepl.formality} onChange={(e) => setC("deepl", { formality: e.target.value as EngineConfig["deepl"]["formality"] })}>
            {(["default", "more", "less"] as const).map((f) => (
              <option key={f} value={f}>
                {t.formalities[f]}
              </option>
            ))}
          </select>
        </Row>
        <KeyLink href="https://www.deepl.com/your-account/keys" t={t} />
      </Engine>
      <Engine id="microsoft" s={s} t={t} badge={t.needsKey} note={t.microsoftNote}>
        {key("microsoft")}
        {text(t.region, s.config.microsoft.region, (region) => setC("microsoft", { region: region.trim() }), "eastasia")}
        <KeyLink href="https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation" t={t} />
      </Engine>
    </div>
  );
}

const KeyLink = ({ href, t }: { href: string; t: PageProps["t"] }) => (
  <a href={href} target="_blank" rel="noreferrer" className="self-start text-[12.5px] text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]">
    {t.getKey} ↗
  </a>
);

function Engine({ id, s, t, badge, note, children }: { id: EngineId; s: Settings; t: PageProps["t"]; badge: string; note: string; children?: ReactNode }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function test() {
    setBusy(true);
    setResult(null);
    try {
      const [out] = await translateTexts(s, { feature: "page", engine: id, texts: ["Hello, world. Translation is working."], from: "en", to: s.target === "en" ? "zh-CN" : s.target, html: false, kind: "page" });
      setResult({ ok: true, text: t.testOk(out) });
    } catch (e) {
      setResult({ ok: false, text: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  }
  const used = Object.entries(s.engines)
    .filter(([, e]) => e === id)
    .map(([f]) => t.features[f as keyof typeof t.features]);
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-3.5 rounded-3xl border border-[var(--line)] bg-[var(--card)] p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold">{t.engines[id]}</h2>
        <span className="rounded-full bg-[color-mix(in_srgb,var(--foreground)_6%,transparent)] px-2 py-0.5 text-[11.5px] text-[var(--muted)]">{badge}</span>
        {used.length > 0 && <span className="text-[11.5px] text-[var(--muted)]">{t.lang === "zh" ? `用于：${used.join("、")}` : `Used for: ${used.join(", ")}`}</span>}
        <button type="button" onClick={test} disabled={busy} className={`${smallBtn} ml-auto`}>
          {busy ? t.testing : t.test}
        </button>
      </div>
      <Note>{note}</Note>
      {children}
      {result && <p className={`text-[12.5px] ${result.ok ? "text-[#2f9c5c]" : "text-red-600 dark:text-red-400"}`}>{result.text}</p>}
    </section>
  );
}
