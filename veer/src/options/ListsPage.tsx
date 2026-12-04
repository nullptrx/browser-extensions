import { useState } from "react";
import { card, errorText, mainBtn, mono, pillBtn } from "../../../shared/tools/ui";
import { parseList, type Parsed } from "../core/lists";
import { DIRECT, LIST_FORMATS, newId, type ListFormat, type RuleList, type State, type SwitchProfile } from "../core/model";
import { loadState, loadText, mutate, removeTexts, updateList } from "../store";
import type { Strings } from "../strings";
import { input, select, TargetOptions, useStrings, type Save } from "../ui";

/** A name from the address: https://x.com/rules/proxy.yaml → proxy. */
const nameFromUrl = (url: string) => {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    return decodeURIComponent(last.replace(/\.[a-z]+$/i, "")) || new URL(url).hostname;
  } catch {
    return "";
  }
};

export function ListsPage({ state, save }: { state: State; save: Save }) {
  const t = useStrings(state);
  const [busyAll, setBusyAll] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold">{t.lists}</h1>
        {state.lists.some((l) => l.url) && (
          <button
            type="button"
            className={pillBtn}
            disabled={busyAll}
            onClick={async () => {
              setBusyAll(true);
              for (const l of (await loadState()).lists) if (l.url) await updateList(l.id);
              setBusyAll(false);
            }}
          >
            {busyAll ? t.updating : t.updateAll}
          </button>
        )}
      </header>
      <p className="-mt-2 text-[13px] text-[var(--muted)]">{t.listsIntro}</p>
      {state.lists.map((l) => (
        <ListCard key={l.id} state={state} list={l} save={save} t={t} />
      ))}
      <NewList state={state} t={t} />
    </div>
  );
}

function ListCard({ state, list, save, t }: { state: State; list: RuleList; save: Save; t: Strings }) {
  const [busy, setBusy] = useState(false);
  const [skipped, setSkipped] = useState<Parsed["skipped"] | null>(null);
  const [pasting, setPasting] = useState<string | null>(null);
  const set = (patch: Partial<RuleList>) => save({ ...state, lists: state.lists.map((l) => (l.id === list.id ? { ...l, ...patch } : l)) });
  const users = state.profiles.filter((p): p is SwitchProfile => p.kind === "switch" && p.rules.some((r) => r.type === "list" && r.list === list.id));
  const format = list.format === "auto" ? list.detected : list.format;

  async function reparse(format: ListFormat) {
    // Saved first so updateList reads the new format.
    await mutate((s) => {
      const l = s.lists.find((x) => x.id === list.id);
      if (l) l.format = format;
    });
    await updateList(list.id, await loadText(list.id));
    setSkipped(null);
  }

  async function remove() {
    if (users.length) return alert(t.usedBy(users.map((p) => p.name).join(", ")));
    if (!confirm(t.removeConfirm(list.name))) return;
    await mutate((s) => ({ ...s, lists: s.lists.filter((l) => l.id !== list.id) }));
    await removeTexts([list.id]);
  }

  return (
    <section className={`${card} flex flex-col gap-3 p-5`}>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label={t.listName} value={list.name} onChange={(e) => set({ name: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-[15px] font-semibold outline-none hover:border-[var(--line)] focus:border-[var(--muted)]" />
        <select className={select} aria-label={t.format} value={list.format} onChange={(e) => reparse(e.target.value as ListFormat)}>
          {LIST_FORMATS.map((f) => (
            <option key={f} value={f}>
              {f === "auto" && list.detected ? `${t.formats.auto} (${t.formats[list.detected]})` : t.formats[f]}
            </option>
          ))}
        </select>
        {list.url && (
          <button
            type="button"
            className={pillBtn}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              updateList(list.id).finally(() => {
                setBusy(false);
                setSkipped(null);
              });
            }}
          >
            {busy ? t.updating : t.update}
          </button>
        )}
        <button type="button" className={`${pillBtn} ${errorText}`} onClick={remove}>
          {t.remove}
        </button>
      </div>
      {list.url ? (
        <input className={`${input} font-mono text-[12.5px]`} value={list.url} spellCheck={false} onChange={(e) => set({ url: e.target.value.trim() })} aria-label={t.listUrl} />
      ) : null}
      <p className="text-[12.5px] text-[var(--muted)]">
        {t.entries(list.entries)}
        {list.skipped > 0 && ` · ${t.skippedCount(list.skipped)}`}
        {format && ` · ${t.formats[format]}`}
        {" · "}
        {list.url ? (list.updatedAt ? t.updatedAt(t.ago(Date.now() - list.updatedAt)) : "") : t.pasted}
        {users.length > 0 && ` · ${users.map((p) => p.name).join(", ")}`}
      </p>
      {list.error && <p className={`text-[12.5px] ${errorText}`}>{t.listError(list.error)}</p>}
      {!list.error && list.updatedAt > 0 && list.entries === 0 && <p className={`text-[12.5px] ${errorText}`}>{t.listEmpty}</p>}
      <div className="flex flex-wrap gap-3 text-[12.5px]">
        {list.skipped > 0 && (
          <button
            type="button"
            className="text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]"
            onClick={async () => setSkipped(skipped ? null : parseList(await loadText(list.id), list.format).skipped)}
          >
            {skipped ? t.hideSkipped : t.showSkipped}
          </button>
        )}
        {!list.url && (
          <button type="button" className="text-[var(--muted)] underline decoration-[var(--line)] underline-offset-4 hover:text-[var(--foreground)]" onClick={async () => setPasting(pasting === null ? await loadText(list.id) : null)}>
            {t.replaceText}
          </button>
        )}
      </div>
      {skipped && (
        <div className="flex flex-col gap-2">
          <p className="text-[12px] text-[var(--muted)]">{t.skippedNote}</p>
          <ul className={`${mono} max-h-[280px] overflow-auto rounded-xl border border-[var(--line)] p-2 text-[12px]`}>
            {skipped.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="min-w-0 flex-1 truncate">{s.line}</span>
                <span className="shrink-0 text-[var(--muted)]">{t.skipWhy[s.why]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pasting !== null && (
        <div className="flex flex-col gap-2">
          <textarea className={`${input} ${mono} min-h-[200px]`} spellCheck={false} value={pasting} onChange={(e) => setPasting(e.target.value)} />
          <div className="flex gap-2">
            <button
              type="button"
              className={pillBtn}
              onClick={async () => {
                await updateList(list.id, pasting);
                setPasting(null);
              }}
            >
              {t.save}
            </button>
            <button type="button" className={pillBtn} onClick={() => setPasting(null)}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function NewList({ state, t }: { state: State; t: Strings }) {
  const switches = state.profiles.filter((p): p is SwitchProfile => p.kind === "switch");
  const firstProxy = state.profiles.find((p) => p.kind === "fixed")?.id ?? DIRECT;
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [format, setFormat] = useState<ListFormat>("auto");
  const [into, setInto] = useState(switches.find((p) => p.id === state.active)?.id ?? switches[0]?.id ?? "");
  const [target, setTarget] = useState(firstProxy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add() {
    const id = newId();
    const list: RuleList = { id, name: name.trim() || nameFromUrl(url) || t.lists, url: text.trim() ? "" : url.trim(), format, detected: "", updatedAt: 0, error: "", entries: 0, skipped: 0, policies: [] };
    setBusy(true);
    setError("");
    await mutate((s) => {
      s.lists.push(list);
      // At the top, so the list decides before the profile's own catch-all rules.
      const p = s.profiles.find((x) => x.id === into);
      if (p && p.kind === "switch") p.rules.unshift({ id: newId(), on: true, type: "list", list: id, target, policies: {}, exceptions: DIRECT, note: "" });
    });
    const r = await updateList(id, text.trim() ? text : undefined);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setUrl("");
    setText("");
    setName("");
  }

  return (
    <section className={`${card} flex flex-col gap-3 p-5`}>
      <h2 className="text-[15px] font-semibold">{t.newList}</h2>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-[2] flex-col gap-1">
          <span className="text-[12.5px] text-[var(--muted)]">{t.listUrl}</span>
          <input className={`${input} min-w-[240px] font-mono`} value={url} spellCheck={false} placeholder="https://…/rules.yaml" onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="flex flex-1 flex-col gap-1">
          <span className="text-[12.5px] text-[var(--muted)]">{t.listName}</span>
          <input className={`${input} min-w-[140px]`} value={name} placeholder={nameFromUrl(url)} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12.5px] text-[var(--muted)]">{t.format}</span>
          <select className={select} value={format} onChange={(e) => setFormat(e.target.value as ListFormat)}>
            {LIST_FORMATS.map((f) => (
              <option key={f} value={f}>
                {t.formats[f]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer text-[var(--muted)]">{t.listText}</summary>
        <textarea className={`${input} ${mono} mt-2 min-h-[160px]`} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={"DOMAIN-SUFFIX,google.com\n||example.com\nexample.org"} />
      </details>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-[var(--muted)]">{t.useIn}</span>
        <select className={select} value={into} onChange={(e) => setInto(e.target.value)}>
          <option value="">{t.dontUse}</option>
          {switches.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {into && (
          <>
            <span className="text-[var(--muted)]">{t.sendMatches}</span>
            <select className={select} value={target} onChange={(e) => setTarget(e.target.value)}>
              <TargetOptions state={state} except={into} t={t} />
            </select>
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className={mainBtn} disabled={busy || !(url.trim() || text.trim())} onClick={add}>
          {busy ? t.adding : t.addList}
        </button>
        {error && <span className={`text-[12.5px] ${errorText}`}>{t.listError(error)}</span>}
      </div>
    </section>
  );
}
