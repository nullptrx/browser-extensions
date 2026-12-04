"use client";

/** Small form controls shared by the tools' settings panels. */
import { useEffect, useRef, type ReactNode } from "react";

const segBtn = (on: boolean) =>
  `flex-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-medium transition ${
    on ? "bg-[var(--button)] text-[var(--button-fg)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"
  }`;

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full border border-[var(--line)] p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={segBtn(value === v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">{label}</span>
      {children}
      {note && <p className="text-[12px] leading-relaxed text-[var(--muted)]">{note}</p>}
    </div>
  );
}

/**
 * The two columns of a tool page: the preview, then the SettingsPanel. From 1280 pixels the panel takes a
 * little over half the width and lays its groups out in two columns, so it is about half as tall; between
 * 1024 and 1280 it is a 360-pixel column; below that it sits under the preview.
 */
export const toolGrid =
  "grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]";

/**
 * The right-hand settings column of a tool, placed as the second item of a two-column grid.
 *
 * The panel is as tall as its settings and never scrolls inside itself. On wide screens it follows the
 * page the way a sidebar does: a panel shorter than the window stays at the top while a tall preview
 * scrolls past; a panel taller than the window scrolls with the page until its last setting is in view
 * and stays there. That needs the panel's height, which is measured and handed to CSS as `--panel-h`.
 * The column to its left stays in view the same way (`.settings-col` in globals.css).
 *
 * It used to be held to the preview's height and scrolled inside, which squeezed the settings into a
 * small box whenever the preview was short.
 *
 * `footer` (the main button and its status line) sits at the bottom of the panel. On narrow screens,
 * where the panel is a card below the preview, it sticks to the bottom of the window while the panel is
 * on screen; on wide screens it stays in place, so it never covers the settings above it.
 */
export function SettingsPanel({ label, children, footer }: { label: string; children: ReactNode; footer: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => el.style.setProperty("--panel-h", `${el.offsetHeight}px`));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="settings-col min-w-0">
      <section
        ref={ref}
        aria-label={label}
        className="flex flex-col rounded-3xl border border-[var(--line)] bg-[var(--card)] lg:sticky lg:top-[min(1rem,calc(100dvh-var(--panel-h,0px)-1rem))]"
      >
        {/* Each group draws the line above it; the first line in each column is pulled up out of sight. */}
        <div className="overflow-hidden rounded-t-3xl">
          <div className="-mt-px xl:columns-2 xl:gap-0 xl:[column-rule:1px_solid_var(--line)]">{children}</div>
        </div>
        <div className="sticky bottom-0 flex flex-col gap-2 rounded-b-3xl lg:static border-t border-[var(--line)] bg-[var(--card)] p-4">{footer}</div>
      </section>
    </div>
  );
}

/** One group of related settings inside a SettingsPanel, separated from the next by a hairline. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex break-inside-avoid flex-col gap-4 border-t border-[var(--line)] px-5 py-5">
      {title && <h3 className="-mb-1 text-[12px] font-medium text-[var(--muted)]">{title}</h3>}
      {children}
    </div>
  );
}

/** The main action at the bottom of a SettingsPanel, with the status line under it. */
export function PanelAction({
  label,
  onClick,
  busy,
  status,
  error,
}: {
  label: string;
  onClick: () => void;
  busy?: boolean;
  status: string;
  error?: boolean;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="rounded-full bg-[var(--button)] px-5 py-3 text-[15px] font-semibold text-[var(--button-fg)] transition hover:opacity-90 disabled:opacity-60"
      >
        {label}
      </button>
      <PanelStatus text={status} error={error} />
    </>
  );
}

/** The status line under a panel's buttons: progress, results and errors. */
export function PanelStatus({ text, error }: { text: string; error?: boolean }) {
  return (
    <p role="status" aria-live="polite" className={`min-h-[1.25rem] text-[13px] leading-snug ${error ? "text-red-600" : "text-[var(--muted)]"}`}>
      {text}
    </p>
  );
}

export function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex flex-1 items-center gap-2 rounded-full border border-[var(--line)] py-1 pl-1 pr-3 text-[13px]">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-7 w-7 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-[var(--line)] [&::-webkit-color-swatch-wrapper]:p-0"
      />
      <span className="text-[var(--muted)]">{label}</span>
      <span className="ml-auto font-mono text-[12px] uppercase">{value}</span>
    </label>
  );
}
