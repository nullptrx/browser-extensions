/** Layout pieces for the options page: Veer's compact panels, 12.5 px text and few borders. */
import type { ReactNode } from "react";
import type { Settings } from "../core/settings";
import type { Strings } from "../strings";
import { Tick } from "../ui";

export interface PageProps {
  s: Settings;
  save: (s: Settings) => void;
  t: Strings;
}

/** The page's title, with quiet notes and actions on the same line. */
export function PageHead({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-[30px] items-center gap-[9px]">
      <h1 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
      {children}
    </div>
  );
}

export const panel =
  "overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--card)]";

export const PanelTitle = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center gap-2 px-3.5 pt-2.5 pb-1 text-[11px] text-[var(--faint)]">
    {children}
  </div>
);

/** A panel; `title` is the small grey line at its top. */
export function Section({
  title,
  note,
  children,
  pad = true,
}: {
  title?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
  pad?: boolean;
}) {
  return (
    <section className={panel}>
      {title && (
        <PanelTitle>
          {title}
          {note && <span className="text-[var(--faint)]">· {note}</span>}
        </PanelTitle>
      )}
      <div className={pad ? "flex flex-col gap-3 px-3.5 pt-1.5 pb-3.5" : ""}>
        {children}
      </div>
    </section>
  );
}

/** A setting on one line: its name on the left, the control on the right. */
export function Row({
  label,
  note,
  children,
}: {
  label: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <label className="flex min-h-[30px] flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12.5px]">
        <span>{label}</span>
        {children}
      </label>
      {note && (
        <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
          {note}
        </p>
      )}
    </div>
  );
}

/** A row of a list panel: border on top, 34 px high. */
export const listRow =
  "flex min-h-[34px] items-center gap-3 border-t border-[var(--line)] px-3.5 text-[12.5px] first:border-t-0";

export const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
    {children}
  </p>
);

/** A small outlined button. */
export const smallBtn =
  "whitespace-nowrap rounded-full border border-[var(--line)] px-2.5 py-0.5 text-[11.5px] hover:border-[var(--muted)] disabled:opacity-50";
/** A text button. */
export const link =
  "whitespace-nowrap text-[11.5px] text-[var(--muted)] hover:text-[var(--foreground)] disabled:opacity-50";
/** A form field in an open row. */
export const field =
  "h-6 w-full max-w-[360px] rounded-md bg-[var(--card)] px-2 font-mono text-[11.5px] shadow-[inset_0_0_0_1px_var(--line)] outline-none focus:shadow-[inset_0_0_0_1px_var(--muted)]";

/** Lines of a textarea as a list, and back. */
export const lines = (v: string) =>
  v
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

/** A list panel: the small grey title (and note) on top, then rows. */
export function ListPanel({
  title,
  note,
  children,
}: {
  title?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={panel}>
      {title && (
        <PanelTitle>
          <span>
            {title}
            {note && <span> · {note}</span>}
          </span>
        </PanelTitle>
      )}
      {children}
    </section>
  );
}

/** A row that turns a setting on and off, with the tick on the right. */
export function TickRow({
  label,
  note,
  on,
  onChange,
  indent,
}: {
  label: ReactNode;
  note?: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  indent?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`${listRow} w-full text-left hover:bg-[var(--hover)] ${indent ? "pl-7" : ""}`}
    >
      <span>
        {label}{" "}
        {note && (
          <span className="text-[11px] text-[var(--faint)]">{note}</span>
        )}
      </span>
      <span className="ml-auto">
        <Tick on={on} />
      </span>
    </button>
  );
}

/** A row with its name on the left and a control on the right. */
export function ListRow({
  label,
  note,
  children,
  dim,
}: {
  label: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  dim?: boolean;
}) {
  return (
    <div className={`${listRow} ${dim ? "text-[var(--faint)]" : ""}`}>
      <span>
        {label}{" "}
        {note && (
          <span className="text-[11px] text-[var(--faint)]">{note}</span>
        )}
      </span>
      <span className="ml-auto inline-flex items-center gap-2 [&>select]:max-w-none">
        {children}
      </span>
    </div>
  );
}

/** A slider in the accent colour. */
export const range = "h-1 w-[140px] cursor-pointer accent-[var(--accent)]";
