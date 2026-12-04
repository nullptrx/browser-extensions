/** Layout pieces for the options page. */
import type { ReactNode } from "react";
import { card } from "../../../shared/tools/ui";
import type { Settings } from "../core/settings";
import type { Strings } from "../strings";

export interface PageProps {
  s: Settings;
  save: (s: Settings) => void;
  t: Strings;
}

export function Section({ title, note, children }: { title?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${card} flex flex-col gap-4 p-5`}>
      {title && (
        <div className="flex flex-col gap-1">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {note && <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">{note}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

/** A setting on one line: its name on the left, the control on the right (wrapping on narrow windows). */
export function Row({ label, note, children }: { label: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13.5px]">
        <span>{label}</span>
        {children}
      </label>
      {note && <p className="text-[12px] leading-relaxed text-[var(--muted)]">{note}</p>}
    </div>
  );
}

export const Note = ({ children }: { children: ReactNode }) => <p className="text-[12.5px] leading-relaxed text-[var(--muted)]">{children}</p>;

export const smallBtn = "rounded-full border border-[var(--line)] px-3 py-1.5 text-[12.5px] whitespace-nowrap hover:border-[var(--muted)] disabled:opacity-50";

/** Lines of a textarea as a list, and back. */
export const lines = (v: string) =>
  v
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
