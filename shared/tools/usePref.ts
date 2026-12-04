"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

/**
 * useState that is remembered in this browser, so a tool opens with the settings used last time.
 * Only for settings (sizes, colours, layout, chosen platforms), never for files or their contents.
 * Stored in localStorage under `toolbelt.prefs.<tool>` as one object per tool. The first render uses
 * `initial`, as the static HTML does; the saved value is applied right after.
 *
 * A saved value is used only if it has the same type as `initial`, and, when `allowed` is given, is one
 * of those values (or, for arrays, contains only those values). Anything else is ignored.
 */
export function usePref<T>(tool: string, key: string, initial: T, allowed?: readonly unknown[]): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial);
  // State, not a ref: the save effect must not run until the saved value has been applied.
  const [ready, setReady] = useState(false);
  const store = `toolbelt.prefs.${tool}`;

  useEffect(() => {
    const saved = read(store)[key];
    if (saved !== undefined && fits(saved, initial, allowed)) setValue(saved as T);
    setReady(true);
    // Read once on mount; `initial` and `allowed` are constants at each call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, key]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(store, JSON.stringify({ ...read(store), [key]: value }));
    } catch {
      // Private windows and blocked storage: the tool still works, it just won't remember.
    }
  }, [store, key, value, ready]);

  return [value, setValue];
}

function read(store: string): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(store) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function fits(v: unknown, initial: unknown, allowed?: readonly unknown[]): boolean {
  if (Array.isArray(initial)) {
    if (!Array.isArray(v)) return false;
    return allowed ? v.every((x) => allowed.includes(x)) : v.every((x) => typeof x === typeof initial[0]);
  }
  if (typeof v !== typeof initial || Array.isArray(v)) return false;
  if (typeof v === "number" && !Number.isFinite(v)) return false;
  return allowed ? allowed.includes(v) : true;
}
