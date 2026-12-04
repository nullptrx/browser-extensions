"use client";

import { memo, useState } from "react";
import { pathText, type Step } from "./convert";
import type { JsonNode } from "./json";

const PAGE = 100;

export type TreeText = { keys: (n: number) => string; items: (n: number) => string; showMore: (n: number) => string };

type Shared = {
  t: TreeText;
  /** Paths that must be open so that search matches are visible. */
  forced: Set<string>;
  hits: Set<string>;
  picked: string;
  /** `at` is the row's index path (its position in each parent), which stays exact when a key is repeated. */
  onPick: (steps: Step[], node: JsonNode, at: number[]) => void;
  /** A double click on a value: the caller may open its editor. */
  onEdit?: (at: number[]) => void;
};

const scalarClass = (n: JsonNode) =>
  n.t === "string" ? "text-emerald-700 dark:text-emerald-400" : n.t === "number" ? "text-sky-700 dark:text-sky-400" : "text-violet-700 dark:text-violet-400";

const Row = memo(function Row({ node, label, steps, at, depth, shared }: { node: JsonNode; label: string | null; steps: Step[]; at: number[]; depth: number; shared: Shared }) {
  const path = pathText(steps);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const [shown, setShown] = useState(PAGE);
  const container = node.t === "object" || node.t === "array";
  const count = node.t === "object" ? node.entries.length : node.t === "array" ? node.items.length : 0;
  const open = container && count > 0 && (toggled ?? (depth < 2 || shared.forced.has(path)));
  const hit = shared.hits.has(path);
  const picked = shared.picked === path;

  return (
    <li>
      <div className={`flex items-start gap-1 rounded-md pr-1 ${picked ? "bg-[color-mix(in_srgb,var(--foreground)_9%,transparent)]" : ""}`}>
        {container && count > 0 ? (
          <button type="button" aria-expanded={open} aria-label={path} onClick={() => setToggled(!open)} className="w-5 flex-none text-center text-[var(--muted)] hover:text-[var(--foreground)]">
            {open ? "▾" : "▸"}
          </button>
        ) : (
          <span className="w-5 flex-none" />
        )}
        <button type="button" onClick={() => shared.onPick(steps, node, at)} onDoubleClick={container ? undefined : () => shared.onEdit?.(at)} className="min-w-0 flex-1 break-all text-left">
          {label !== null && <span className={hit ? "rounded bg-amber-400/40 text-[var(--foreground)]" : "text-[var(--foreground)]"}>{label}</span>}
          {label !== null && <span className="text-[var(--muted)]">: </span>}
          {node.t === "object" ? (
            <span className="text-[var(--muted)]">{open ? "{" : count ? `{…} ${shared.t.keys(count)}` : "{}"}</span>
          ) : node.t === "array" ? (
            <span className="text-[var(--muted)]">{open ? "[" : count ? `[…] ${shared.t.items(count)}` : "[]"}</span>
          ) : (
            <span className={`${scalarClass(node)} ${hit && label === null ? "rounded bg-amber-400/40" : ""}`}>
              {node.t === "string" ? JSON.stringify(node.v.length > 400 ? node.v.slice(0, 400) + "…" : node.v) : node.t === "number" ? node.raw : node.v}
            </span>
          )}
        </button>
      </div>
      {open && (
        <ul className="ml-[9px] border-l border-[var(--line)] pl-2">
          {node.t === "object"
            ? node.entries.slice(0, shown).map((e, i) => <Row key={i} node={e.value} label={e.key} steps={[...steps, e.key]} at={[...at, i]} depth={depth + 1} shared={shared} />)
            : node.t === "array"
              ? node.items.slice(0, shown).map((v, i) => <Row key={i} node={v} label={String(i)} steps={[...steps, i]} at={[...at, i]} depth={depth + 1} shared={shared} />)
              : null}
          {count > shown && (
            <li>
              <button type="button" onClick={() => setShown(shown + PAGE)} className="ml-5 rounded-full border border-[var(--line)] px-2.5 py-0.5 font-sans text-[12px] hover:border-[var(--muted)]">
                {shared.t.showMore(count - shown)}
              </button>
            </li>
          )}
        </ul>
      )}
    </li>
  );
});

const ROOT: number[] = [];

/** The document as a tree that opens and closes. Clicking a row reports its path. */
export default function JsonTree({ root, ...shared }: { root: JsonNode } & Shared) {
  return (
    <ul>
      <Row node={root} label={null} steps={[]} at={ROOT} depth={0} shared={shared} />
    </ul>
  );
}
