import { useState } from "react";
import { parseList, type Parsed } from "../core/lists";
import { DIRECT, LIST_FORMATS, newId, type ListFormat, type RuleList, type State, type SwitchProfile } from "../core/model";
import { loadState, loadText, mutate, removeTexts, updateList } from "../store";
import type { Strings } from "../strings";
import { colorOf, Dot, errorText, faint, useStrings, type Save } from "../ui";
import { card, note, PageHead, PickMenu, primaryBtn, ProfilePick, smallBtn, textLink } from "./parts";

const code = "font-mono text-[13px] leading-relaxed";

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
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={t.lists}
        actions={
          <>
        {state.lists.some((l) => l.url) && (
          <button
            type="button"
            className={`${textLink} mr-2`}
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
        <button type="button" className={primaryBtn} aria-expanded={adding || !state.lists.length} onClick={() => setAdding(!adding)}>
          {t.newList}
        </button>
          </>
        }
      >
        {t.listsIntro}
      </PageHead>
      {(adding || !state.lists.length) && <NewList state={state} t={t} done={() => setAdding(false)} />}
      {state.lists.length > 0 && (
        <div className={`${card} -mt-2 overflow-hidden`}>
          {state.lists.map((l, i) => (
            <ListRow key={l.id} state={state} list={l} save={save} t={t} first={i === 0} open={open === l.id} toggle={() => setOpen(open === l.id ? "" : l.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ListRow({ state, list, save, t, first, open, toggle }: { state: State; list: RuleList; save: Save; t: Strings; first: boolean; open: boolean; toggle: () => void }) {
  const users = state.profiles.filter((p): p is SwitchProfile => p.kind === "switch" && p.rules.some((r) => r.type === "list" && r.list === list.id));
  const format = list.format === "auto" ? list.detected : list.format;
  const cell = "shrink-0 whitespace-nowrap text-right max-[620px]:hidden";
  return (
    <div className={first ? "" : "border-t border-[var(--line)]"}>
      <button type="button" aria-expanded={open} onClick={toggle} className="flex min-h-[64px] w-full items-center gap-4 px-5 py-3 text-left text-[13px] text-[var(--muted)] hover:bg-[var(--hover)] max-[620px]:px-4">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-[var(--foreground)]">{list.name}</span>
          <span className={`block truncate ${list.url ? "font-mono text-[12.5px]" : ""} ${faint}`}>{list.url ? list.url.replace(/^https?:\/\//, "") : t.pastedShort}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px]">
            {users.length ? (
              <>
                {t.usedIn}
                {users.map((u) => (
                  <span key={u.id} className="inline-flex items-center gap-1 text-[var(--foreground)]">
                    <Dot color={colorOf(state, u.id)} size={7} />
                    {u.name}
                  </span>
                ))}
              </>
            ) : (
              <span className={faint}>{t.unused}</span>
            )}
          </span>
        </span>
        <span className={`${cell} tabular w-[84px]`}>{t.countShort(list.entries)}</span>
        <span className={`${cell} w-[110px]`}>{format ? t.formatsShort[format] : "—"}</span>
        <span className={`${cell} w-[84px] !inline ${list.error ? errorText : ""}`} title={list.error ? t.listError(list.error) : undefined}>
          {list.error ? t.failedShort : list.url && list.updatedAt ? t.ago(Date.now() - list.updatedAt) : "—"}
        </span>
        <span aria-hidden className={`${faint} inline-block w-2 text-[16px] transition-transform ${open ? "rotate-90" : ""}`}>
          ›
        </span>
      </button>
      {open && <ListDetails state={state} list={list} save={save} t={t} users={users} />}
    </div>
  );
}

function ListDetails({ state, list, save, t, users }: { state: State; list: RuleList; save: Save; t: Strings; users: SwitchProfile[] }) {
  const [busy, setBusy] = useState(false);
  const [skipped, setSkipped] = useState<Parsed["skipped"] | null>(null);
  const [pasting, setPasting] = useState<string | null>(null);
  const set = (patch: Partial<RuleList>) => save({ ...state, lists: state.lists.map((l) => (l.id === list.id ? { ...l, ...patch } : l)) });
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
    <section className="flex flex-col gap-3 border-t border-[var(--line)] bg-[var(--hover)] px-5 py-4 max-[620px]:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label={t.listName} value={list.name} onChange={(e) => set({ name: e.target.value })} className="ghost-input min-w-[160px] flex-1 text-[14px] font-medium" />
        <PickMenu
          label={t.format}
          value={list.format}
          options={LIST_FORMATS.map((f) => ({ id: f, label: f === "auto" && list.detected ? `${t.formats.auto} (${t.formats[list.detected]})` : t.formats[f] }))}
          onChange={(f) => reparse(f)}
        />
        {list.url && (
          <button
            type="button"
            className={smallBtn}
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
        <button type="button" className={`${smallBtn} ${errorText}`} onClick={remove}>
          {t.remove}
        </button>
      </div>
      {list.url ? (
        <input className="field font-mono !text-[13px]" value={list.url} spellCheck={false} onChange={(e) => set({ url: e.target.value.trim() })} aria-label={t.listUrl} />
      ) : null}
      <p className={note}>
        {t.entries(list.entries)}
        {list.skipped > 0 && ` · ${t.skippedCount(list.skipped)}`}
        {format && ` · ${t.formats[format]}`}
        {" · "}
        {list.url ? (list.updatedAt ? t.updatedAt(t.ago(Date.now() - list.updatedAt)) : "") : t.pasted}
        {users.length > 0 && ` · ${users.map((p) => p.name).join(", ")}`}
      </p>
      {list.error && <p className={`text-[13px] ${errorText}`}>{t.listError(list.error)}</p>}
      {!list.error && list.updatedAt > 0 && list.entries === 0 && <p className={`text-[13px] ${errorText}`}>{t.listEmpty}</p>}
      <div className="flex flex-wrap gap-4 text-[13px] empty:hidden">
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
          <p className={note}>{t.skippedNote}</p>
          <ul className={`${code} max-h-[280px] overflow-auto rounded-lg border border-[var(--line)] bg-[var(--background)] p-2.5 text-[12.5px]`}>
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
          <textarea className={`field ${code} min-h-[200px]`} spellCheck={false} value={pasting} onChange={(e) => setPasting(e.target.value)} />
          <div className="flex gap-2">
            <button
              type="button"
              className={smallBtn}
              onClick={async () => {
                await updateList(list.id, pasting);
                setPasting(null);
              }}
            >
              {t.save}
            </button>
            <button type="button" className={smallBtn} onClick={() => setPasting(null)}>
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function NewList({ state, t, done }: { state: State; t: Strings; done: () => void }) {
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
    done();
  }

  return (
    <section className={`${card} flex flex-col gap-3.5 px-5 py-[18px] max-[620px]:px-4`}>
      <h2 className="text-[15px] font-semibold">{t.newList}</h2>
      <div className="flex flex-wrap items-end gap-3.5">
        <label className="flex min-w-[240px] flex-[2] flex-col gap-1.5">
          <span className={note}>{t.listUrl}</span>
          <input className="field font-mono" value={url} spellCheck={false} placeholder="https://…/rules.yaml" onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="flex min-w-[140px] flex-1 flex-col gap-1.5">
          <span className={note}>{t.listName}</span>
          <input className="field" value={name} placeholder={nameFromUrl(url)} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className={note}>{t.format}</span>
          <span className="flex h-[38px] items-center">
            <PickMenu label={t.format} value={format} options={LIST_FORMATS.map((f) => ({ id: f, label: t.formats[f] }))} onChange={setFormat} />
          </span>
        </div>
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer text-[var(--muted)]">{t.listText}</summary>
        <textarea className={`field ${code} mt-2 min-h-[160px]`} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={"DOMAIN-SUFFIX,google.com\n||example.com\nexample.org"} />
      </details>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[var(--muted)]">{t.useIn}</span>
        <PickMenu label={t.useIn} value={into} options={[{ id: "", label: t.dontUse }, ...switches.map((p) => ({ id: p.id, label: p.name, color: p.color }))]} onChange={setInto} />
        {into && (
          <>
            <span className="text-[var(--muted)]">{t.sendMatches}</span>
            <ProfilePick state={state} t={t} value={target} onChange={setTarget} except={into} label={t.sendMatches} />
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className={primaryBtn} disabled={busy || !(url.trim() || text.trim())} onClick={add}>
          {busy ? t.adding : t.addList}
        </button>
        {error && <span className={`text-[13px] ${errorText}`}>{t.listError(error)}</span>}
      </div>
    </section>
  );
}
