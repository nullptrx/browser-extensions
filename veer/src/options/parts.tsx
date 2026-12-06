/**
 * The pieces the options page is built from: page headings, blocks, setting rows, switches, choice rows and
 * buttons. Sizes: 14px text, 13px notes, 24px page titles. The popup keeps its own, smaller look.
 */
import type { ReactNode } from "react";
import type { State } from "../core/model";
import type { Strings } from "../strings";
import { Chevron, colorOf, Dot, Menu, nameOf, targetItems } from "../ui";

export const card = "rounded-xl bg-[var(--card)] shadow-[0_0_0_1px_var(--line)]";
export const btn =
  "inline-flex h-[34px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--field-line)] bg-[var(--card)] px-4 text-[14px] hover:bg-[var(--hover)] disabled:opacity-50";
export const smallBtn =
  "inline-flex h-[30px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--field-line)] bg-[var(--card)] px-3 text-[13px] hover:bg-[var(--hover)] disabled:opacity-50";
export const primaryBtn =
  "inline-flex h-[34px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-[var(--button)] px-4 text-[14px] font-medium text-[var(--button-fg)] hover:opacity-90 disabled:opacity-50";
export const textLink = "whitespace-nowrap text-[13px] text-[var(--blue)] hover:underline disabled:opacity-50";
export const note = "text-[13px] text-[var(--muted)]";
export const code = "rounded bg-[var(--well)] px-1 font-mono text-[12.5px]";

/** A page's heading: an optional colour dot, the title, a small tag, and actions at the right. */
export function PageHead({ lead, title, tag, actions, children }: { lead?: ReactNode; title?: ReactNode; tag?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <div className="flex min-h-[38px] flex-wrap items-center gap-x-3 gap-y-2">
        {lead}
        {title && <h1 className="shrink-0 text-[24px] font-semibold tracking-[-0.01em]">{title}</h1>}
        {tag && <span className="shrink-0 whitespace-nowrap rounded-md bg-[var(--well)] px-2 py-px text-[13px] text-[var(--muted)]">{tag}</span>}
        <span className="flex-1" />
        {actions}
      </div>
      {children && <p className="mt-1.5 text-[14px] text-[var(--muted)]">{children}</p>}
    </header>
  );
}

/** A titled part of a page. */
export function Block({ title, sub, children, aside }: { title?: ReactNode; sub?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="mb-8">
      {(title || aside) && (
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {aside}
        </div>
      )}
      {sub && <p className={`mb-3 ${note}`}>{sub}</p>}
      {!sub && title && <div className="mb-2" />}
      {children}
    </section>
  );
}

/**
 * A setting in a card: its name and a line about it on the left, its control at the right. A switch stays beside
 * the text on narrow screens; wider controls (`wide`) move below it.
 */
export function Row({ title, desc, children, wide }: { title: ReactNode; desc?: ReactNode; children?: ReactNode; wide?: boolean }) {
  return (
    <div className={`flex min-h-[60px] items-center gap-x-4 gap-y-2.5 px-5 py-3.5 [&+&]:border-t [&+&]:border-[var(--line)] ${wide ? "flex-wrap max-[620px]:px-4" : ""}`}>
      <div className={`min-w-0 flex-1 ${wide ? "max-[620px]:basis-full" : ""}`}>
        <div className="text-[14px]">{title}</div>
        {desc && <div className={`mt-0.5 ${note}`}>{desc}</div>}
      </div>
      {children}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)} />;
}

/** A row of choices, one of which is on. */
export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="seg">
      {options.map((o) => (
        <button key={String(o.id)} type="button" role="radio" aria-checked={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A profile picked from a menu, shown as a small box with its dot: where a rule sends traffic, say. */
export function ProfilePick({ state, t, value, onChange, except, label, extra }: { state: State; t: Strings; value: string; onChange: (id: string) => void; except?: string; label: string; extra?: { id: string; label: string }[] }) {
  const items = [...(extra ?? []).map((x) => ({ ...x, checked: x.id === value })), ...targetItems(state, t, except ?? "", value)];
  const known = items.find((x) => x.id === value);
  return (
    <Menu
      label={label}
      size="large"
      button={
        <span className="pick">
          {!extra?.some((x) => x.id === value) && <Dot color={colorOf(state, value)} size={8} />}
          <span className="min-w-0 truncate">{known ? known.label : nameOf(state, value, t)}</span>
          <Chevron />
        </span>
      }
      items={items}
      onPick={onChange}
      width={220}
    />
  );
}

/** Any small choice from a menu, in the same box. */
export function PickMenu<T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; label: string; color?: string }[]; onChange: (v: T) => void; label: string }) {
  const cur = options.find((o) => o.id === value);
  return (
    <Menu
      label={label}
      size="large"
      button={
        <span className="pick">
          {cur?.color && <Dot color={cur.color} size={8} />}
          <span className="min-w-0 truncate">{cur?.label ?? String(value)}</span>
          <Chevron />
        </span>
      }
      items={options.map((o) => ({ id: String(o.id), label: o.label, color: o.color, checked: o.id === value }))}
      onPick={(id) => onChange(options.find((o) => String(o.id) === id)!.id)}
      width={220}
    />
  );
}
