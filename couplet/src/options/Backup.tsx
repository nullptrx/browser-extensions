import { useEffect, useRef, useState } from "react";
import { Check, download } from "../../../shared/tools/ui";
import { defaultSettings, normalise, type Settings } from "../core/settings";
import { input } from "../ui";
import { Note, Row, Section, smallBtn, type PageProps } from "./parts";

const hasChrome = typeof chrome !== "undefined" && !!chrome.runtime?.id;

export function Backup({ s, save, t }: PageProps) {
  const [keys, setKeys] = useState(false);
  const [msg, setMsg] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const refreshCount = () => hasChrome && chrome.runtime.sendMessage({ type: "cacheSize" }).then((r: { count: number }) => setCount(r?.count ?? 0));
  useEffect(() => {
    refreshCount();
  }, []);

  function exportIt() {
    const out: Settings = JSON.parse(JSON.stringify(s));
    if (!keys) {
      for (const k of ["microsoft", "deepl", "claude", "gemini"] as const) out.config[k].key = "";
      for (const o of out.config.openai) o.key = "";
    }
    download(JSON.stringify({ format: "couplet-settings", version: 1, settings: out }, null, 2), `couplet-settings-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
  }

  async function importIt(f: File) {
    try {
      const j = JSON.parse(await f.text());
      if (j?.format !== "couplet-settings" || !j.settings) throw new Error();
      const next = normalise(j.settings, navigator.languages);
      // An export without keys keeps the keys already here.
      for (const k of ["microsoft", "deepl", "claude", "gemini"] as const) if (!next.config[k].key) next.config[k].key = s.config[k].key;
      for (const o of next.config.openai) if (!o.key) o.key = s.config.openai.find((x) => x.id === o.id)?.key ?? "";
      save(next);
      setMsg(t.imported);
    } catch {
      setMsg(t.importFailed);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.backup}</h1>
      <Section>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={smallBtn} onClick={exportIt}>
            {t.exportSettings}
          </button>
          <Check checked={keys} onChange={setKeys} label={t.includeKeys} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={smallBtn} onClick={() => file.current?.click()}>
            {t.importSettings}
          </button>
          {msg && <span className="text-[12.5px] text-[var(--muted)]">{msg}</span>}
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importIt(f);
            }}
          />
        </div>
        <button
          type="button"
          className={`${smallBtn} self-start text-red-600 dark:text-red-400`}
          onClick={() => {
            if (confirm(t.resetConfirm)) save(defaultSettings(navigator.languages));
          }}
        >
          {t.resetAll}
        </button>
      </Section>
      <Section title={t.cache} note={t.cacheNote}>
        <Row label={t.cacheDays}>
          <input type="number" className={`${input} w-[110px]`} min={0} max={365} value={s.cacheDays} onChange={(e) => save({ ...s, cacheDays: Number(e.target.value) })} aria-label={t.cacheDays} />
        </Row>
        <div className="flex flex-wrap items-center gap-3">
          {count !== null && <Note>{t.cacheCount(count)}</Note>}
          <button type="button" className={smallBtn} onClick={() => chrome.runtime.sendMessage({ type: "clearCache" }).then(() => void refreshCount())}>
            {t.clearCache}
          </button>
        </div>
      </Section>
    </div>
  );
}
