import { useState } from "react";
import { download, errorText, okText, Check } from "../../../shared/tools/ui";
import { merge, readBackup, toBackup, type Imported, type ReadProblem } from "../core/backup";
import type { State } from "../core/model";
import { loadState, loadTexts, replaceAll, updateList, updatePac } from "../store";
import { darkBtn, input, panel, smallBtn, useStrings } from "../ui";

/** Fetches what an import left without text: lists with an address, PAC profiles never fetched. Lists with text are parsed for their counts. */
async function fillIn(texts: Record<string, string>) {
  const s = await loadState();
  for (const l of s.lists) {
    if (texts[l.id]) await updateList(l.id, texts[l.id]);
    else if (l.url) await updateList(l.id);
  }
  for (const p of s.profiles) if (p.kind === "pac" && p.source === "url" && p.url && !p.fetched) await updatePac(p.id);
}

export function BackupPage({ state }: { state: State }) {
  const t = useStrings(state);
  const [logins, setLogins] = useState(false);
  const [text, setText] = useState("");
  const [read, setRead] = useState<Imported | ReadProblem | null>(null);
  const [done, setDone] = useState(false);

  async function exportAll() {
    const texts = await loadTexts(state.lists.map((l) => l.id));
    const out: State = logins ? state : { ...state, profiles: state.profiles.map((p) => (p.kind === "fixed" ? { ...p, password: "" } : p)) };
    download(JSON.stringify(toBackup(out, texts), null, 2), `veer-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
  }

  function readText(s: string) {
    setText(s);
    setDone(false);
    const r = readBackup(s);
    setRead("problem" in r ? r.problem : r);
  }

  async function apply(mode: "add" | "replace") {
    if (!read || typeof read === "string") return;
    if (mode === "replace" && !confirm(t.replaceConfirm)) return;
    let next: { state: State; texts: Record<string, string> };
    if (mode === "replace") next = { state: read.state, texts: read.texts };
    else next = merge(state, await loadTexts(state.lists.map((l) => l.id)), read);
    await replaceAll(next.state, next.texts);
    setDone(true);
    setRead(null);
    setText("");
    fillIn(next.texts);
  }

  return (
    <div className="flex flex-col gap-3">
      <h1 className="flex min-h-[30px] items-center text-[17px] font-semibold tracking-[-0.01em]">{t.backup}</h1>
      <section className={`${panel} flex flex-col gap-2.5 p-4`}>
        <h2 className="text-[12px] font-semibold">{t.exportTitle}</h2>
        <p className="-mt-1.5 text-[11.5px] text-[var(--muted)]">{t.exportNote}</p>
        <Check checked={logins} onChange={setLogins} label={t.includeLogins} />
        <div>
          <button type="button" className={darkBtn} onClick={exportAll}>
            {t.exportBtn}
          </button>
        </div>
      </section>
      <section className={`${panel} flex flex-col gap-2.5 p-4`}>
        <h2 className="text-[12px] font-semibold">{t.importTitle}</h2>
        <p className="-mt-1.5 text-[11.5px] text-[var(--muted)]">{t.importNote}</p>
        <label className={`${smallBtn} w-fit cursor-pointer`}>
          {t.chooseFile}
          <input
            type="file"
            accept=".bak,.json,.txt,application/json,text/plain"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) readText(await f.text());
              e.target.value = "";
            }}
          />
        </label>
        <textarea className={`${input} font-mono text-[12px] leading-relaxed min-h-[120px]`} spellCheck={false} placeholder={t.pasteBackup} value={text} onChange={(e) => readText(e.target.value)} />
        {typeof read === "string" && text.trim() && <p className={`text-[12px] ${errorText}`}>{t.problems[read]}</p>}
        {read && typeof read !== "string" && (
          <div className="flex flex-col gap-3">
            <p className="text-[13.5px]">{t.found(t.fromNames[read.from], read.state.profiles.length, read.state.lists.length)}</p>
            {read.notes.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-[11.5px] font-medium">{t.notesTitle}</p>
                <ul className="list-disc pl-5 text-[11.5px] text-[var(--muted)]">
                  {read.notes.map((n, i) => (
                    <li key={i}>{t.noteText(n)}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={darkBtn} onClick={() => apply("add")}>
                {t.addAll}
              </button>
              <button type="button" className={smallBtn} onClick={() => apply("replace")}>
                {t.replace}
              </button>
            </div>
          </div>
        )}
        {done && <p className={`text-[12px] ${okText}`}>{t.imported}</p>}
      </section>
    </div>
  );
}
