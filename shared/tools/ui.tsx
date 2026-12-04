"use client";

/** Class names and small helpers shared by the text tools (JSON, timestamp, encoding, QR code). */
import { useCallback, useRef, useState } from "react";

export const card = "rounded-3xl border border-[var(--line)] bg-[var(--card)]";
export const textInput =
  "w-full rounded-xl border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-[14px] outline-none focus:border-[var(--muted)]";
export const mono = "font-mono text-[13px] leading-relaxed";
export const pillBtn =
  "rounded-full border border-[var(--line)] px-3 py-1.5 text-[13px] whitespace-nowrap hover:border-[var(--muted)] disabled:opacity-50 disabled:hover:border-[var(--line)]";
export const mainBtn =
  "rounded-full bg-[var(--button)] px-5 py-2.5 text-[14px] font-semibold whitespace-nowrap text-[var(--button-fg)] transition hover:opacity-90 disabled:opacity-50";
export const well = "rounded-2xl bg-[color-mix(in_srgb,var(--foreground)_4%,transparent)]";
export const errorText = "text-red-600 dark:text-red-400";
export const warnText = "text-amber-700 dark:text-amber-400";
export const okText = "text-[#2f9c5c]";

/** Copies text and reports which button was used for two seconds, so its label can change to "Copied". */
export function useCopy(): [string | null, (text: string, id?: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = useCallback((text: string, id = "copy") => {
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(id);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(null), 2000);
      },
      () => setCopied(null),
    );
  }, []);
  return [copied, copy];
}

export function download(data: BlobPart | Blob, name: string, type = "text/plain") {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A labelled checkbox in the style of the other small controls. */
export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[13px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--button)]" />
      {label}
    </label>
  );
}
