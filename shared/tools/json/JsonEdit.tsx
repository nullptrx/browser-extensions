"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, errorText, mainBtn, mono, pillBtn, textInput, well } from "../ui";
import { brief } from "./convert";
import { duplicateAt, getAt, insertInto, moveAt, removeAt, renameAt, replaceAt, siblingsOf, valueFromText } from "./edit";
import { write, type JsonNode } from "./json";
import type { ui } from "./strings";

type EditText = (typeof ui)["en"]["edit"];

/** Above this many characters a value isn't offered in the editor: a textarea that large is no way to edit. */
const MAX_EDIT = 200_000;

const asText = (node: JsonNode) => (node.t === "string" ? node.v : write(node, { indent: 2 }));

/**
 * The controls under the tree for the selected node: change its value, rename its key, add a child,
 * duplicate, move and delete. Every action calls `onApply` with the new document and where the
 * selection should be afterwards.
 */
export default function JsonEdit({
  root,
  at,
  node,
  t,
  focus,
  onApply,
}: {
  root: JsonNode;
  at: number[];
  node: JsonNode;
  t: EditText;
  /** Changes when the value editor should take the focus (a double click in the tree). */
  focus: number;
  onApply: (next: JsonNode, select: number[]) => void;
}) {
  const valueRef = useRef<HTMLTextAreaElement>(null);
  const container = node.t === "object" || node.t === "array";
  const parent = at.length ? getAt(root, at.slice(0, -1)) : null;
  const index = at[at.length - 1] ?? 0;
  const key = parent?.t === "object" ? parent.entries[index].key : null;
  const count = siblingsOf(root, at);
  const original = useMemo(() => asText(node), [node]);
  const tooBig = original.length > MAX_EDIT;

  const [draft, setDraft] = useState(tooBig ? "" : original);
  const [text, setText] = useState(node.t === "string");
  const [name, setName] = useState(key ?? "");
  const [childKey, setChildKey] = useState("");
  const [childValue, setChildValue] = useState("");

  // A different node, or the same place after an edit: start again from what the document says.
  useEffect(() => {
    setDraft(tooBig ? "" : original);
    setText(node.t === "string");
    setName(key ?? "");
    setChildKey("");
    setChildValue("");
  }, [node, original, key, tooBig]);

  useEffect(() => {
    if (!focus) return;
    const el = valueRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [focus]);

  const value = tooBig ? null : valueFromText(draft, text);
  const changed = value !== null && (value.t !== node.t || brief(value) !== brief(node));
  const save = () => {
    if (value && changed) onApply(replaceAt(root, at, value), at);
  };

  // A new child: empty is null, valid JSON is that value, anything else is kept as text.
  const child: JsonNode = !childValue.trim() ? { t: "literal", v: "null" } : (valueFromText(childValue, false) ?? { t: "string", v: childValue });
  const childCount = node.t === "object" ? node.entries.length : node.t === "array" ? node.items.length : 0;
  const canAdd = node.t === "array" || (node.t === "object" && childKey !== "");
  const add = () => {
    if (canAdd) onApply(insertInto(root, at, node.t === "object" ? childKey : null, child), [...at, childCount]);
  };

  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);

  const label = "w-[4.5em] flex-none pt-2 text-[12px] text-[var(--muted)]";
  const small = `${textInput} ${mono} min-w-0 flex-1 basis-[120px]`;

  return (
    <div className={`${well} flex flex-col gap-3 p-3`}>
      <div className="flex items-start gap-2">
        <span className={label}>{t.value}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {tooBig ? (
            <p className="pt-1.5 text-[13px] leading-relaxed text-[var(--muted)]">{t.tooBig}</p>
          ) : (
            <>
              <textarea
                ref={valueRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    save();
                  }
                }}
                aria-label={t.value}
                rows={Math.min(8, Math.max(2, draft.split("\n").length))}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className={`${textInput} ${mono} resize-y ${container ? "whitespace-pre" : ""}`}
              />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <button type="button" onClick={save} disabled={!changed} className={mainBtn}>
                  {t.save}
                </button>
                <Check checked={text} onChange={setText} label={t.asText} />
                {value ? (
                  <span className="text-[12px] text-[var(--muted)]">
                    {t.savedAs}: {t.types[value.t]}
                    <span className="hidden sm:inline"> · {t.shortcut(mac)}</span>
                  </span>
                ) : (
                  <span className={`text-[12px] leading-relaxed ${errorText}`}>{t.notJson}</span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {key !== null && (
        <form
          className="flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name !== key) onApply(renameAt(root, at, name), at);
          }}
        >
          <span className={label}>{t.key}</span>
          <div className="flex min-w-0 flex-1 flex-wrap gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} aria-label={t.key} spellCheck={false} autoCapitalize="off" className={small} />
            <button type="submit" disabled={name === key} className={pillBtn}>
              {t.rename}
            </button>
          </div>
        </form>
      )}

      {container && (
        <form
          className="flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <span className={label}>{t.add}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap gap-2">
              {node.t === "object" && (
                <input value={childKey} onChange={(e) => setChildKey(e.target.value)} placeholder={t.addKey} aria-label={t.addKey} spellCheck={false} autoCapitalize="off" className={`${textInput} ${mono} w-[9em] min-w-0 flex-none`} />
              )}
              <input value={childValue} onChange={(e) => setChildValue(e.target.value)} placeholder={t.addValue} aria-label={t.addValue} spellCheck={false} autoCapitalize="off" className={small} />
              <button type="submit" disabled={!canAdd} className={pillBtn}>
                {t.addButton}
              </button>
            </div>
            {childValue.trim() !== "" && (
              <span className="text-[12px] text-[var(--muted)]">
                {t.savedAs}: {t.types[child.t]}
              </span>
            )}
          </div>
        </form>
      )}

      {at.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
          <button type="button" onClick={() => onApply(duplicateAt(root, at), [...at.slice(0, -1), index + 1])} className={pillBtn}>
            {t.duplicate}
          </button>
          <button type="button" disabled={index === 0} onClick={() => onApply(moveAt(root, at, -1), [...at.slice(0, -1), index - 1])} className={pillBtn}>
            ↑ {t.up}
          </button>
          <button type="button" disabled={index >= count - 1} onClick={() => onApply(moveAt(root, at, 1), [...at.slice(0, -1), index + 1])} className={pillBtn}>
            ↓ {t.down}
          </button>
          <button type="button" onClick={() => onApply(removeAt(root, at), at.slice(0, -1))} className={`${pillBtn} ml-auto ${errorText}`}>
            {t.remove}
          </button>
        </div>
      )}
    </div>
  );
}
