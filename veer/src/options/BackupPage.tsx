import { useState } from "react";
import { download, errorText, okText } from "../../../shared/tools/ui";
import { merge, readBackup, toBackup, type Imported, type ReadProblem } from "../core/backup";
import type { State } from "../core/model";
import { loadState, loadTexts, replaceAll, updateList, updatePac } from "../store";
import { faint, useStrings } from "../ui";
import { btn, card, PageHead, primaryBtn, Row, Switch } from "./parts";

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
  const [dropping, setDropping] = useState(false);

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
    <div
      className="relative"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setDropping(false);
        const f = e.dataTransfer.files[0];
        if (f) readText(await f.text());
      }}
    >
      {dropping && <div className="pointer-events-none absolute -inset-3 z-10 rounded-2xl border-2 border-dashed border-[var(--blue)] bg-[color-mix(in_srgb,var(--blue)_6%,transparent)]" />}
      <PageHead title={t.backup}>{t.backupLead}</PageHead>
      <div className={`${card} mb-4`}>
        <Row title={t.exportTitle} desc={t.exportNote}>
          <button type="button" className={btn} onClick={exportAll}>
            {t.exportBtn}
          </button>
        </Row>
        <Row title={t.includeLogins} desc={t.includeLoginsDesc}>
          <Switch on={logins} onChange={setLogins} label={t.includeLogins} />
        </Row>
      </div>
      <div className={card}>
        <Row title={t.importTitle} desc={t.importNote}>
          <label className={`${btn} cursor-pointer`}>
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
        </Row>
        <div className="flex flex-col gap-3 border-t border-[var(--line)] px-5 py-4 max-[620px]:px-4">
          <textarea className="field min-h-[110px] font-mono !text-[13px] leading-relaxed" spellCheck={false} placeholder={t.pasteBackup} value={text} onChange={(e) => readText(e.target.value)} />
          {typeof read === "string" && text.trim() && <p className={`text-[13px] ${errorText}`}>{t.problems[read]}</p>}
          {read && typeof read !== "string" && (
            <div className="flex flex-col gap-3">
              <p className="text-[14px]">{t.found(t.fromNames[read.from], read.state.profiles.length, read.state.lists.length)}</p>
              {read.notes.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-[13px] font-medium">{t.notesTitle}</p>
                  <ul className="list-disc pl-5 text-[13px] text-[var(--muted)]">
                    {read.notes.map((n, i) => (
                      <li key={i}>{t.noteText(n)}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primaryBtn} onClick={() => apply("add")}>
                  {t.addAll}
                </button>
                <button type="button" className={btn} onClick={() => apply("replace")}>
                  {t.replace}
                </button>
              </div>
            </div>
          )}
          {done && <p className={`text-[13px] ${okText}`}>{t.imported}</p>}
        </div>
      </div>
      <p className={`mt-2.5 px-0.5 text-[13px] ${faint}`}>{t.dropHint}</p>
    </div>
  );
}
