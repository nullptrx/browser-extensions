import { useState } from "react";
import { COLORS, type Kind, type State } from "../core/model";
import { useStrings } from "../ui";
import { PageHead, primaryBtn } from "./parts";

const KINDS: Kind[] = ["fixed", "switch", "pac"];

/** Making a profile: what kind, then its name and colour. */
export function NewPage({ state, create }: { state: State; create: (kind: Kind, name: string, color: string) => void }) {
  const t = useStrings(state);
  const [kind, setKind] = useState<Kind>("fixed");
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[state.profiles.length % COLORS.length]);
  return (
    <div>
      <PageHead title={t.newTitle}>{t.newLead}</PageHead>
      <div role="radiogroup" aria-label={t.newTitle} className="grid grid-cols-1 gap-3.5 min-[620px]:grid-cols-3">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`flex flex-col gap-1.5 rounded-xl bg-[var(--card)] p-[18px] text-left ${kind === k ? "shadow-[0_0_0_2px_var(--blue)]" : "shadow-[0_0_0_1px_var(--line)] hover:shadow-[0_0_0_1px_var(--field-line),0_4px_14px_rgb(0_0_0/0.06)]"}`}
          >
            <span className="text-[15px] font-semibold">{t.kinds[k]}</span>
            <span className="text-[13px] text-[var(--muted)]">{t.kindCards[k].what}</span>
            <span className="mt-1 text-[12.5px] text-[var(--faint)]">{t.kindCards[k].eg}</span>
          </button>
        ))}
      </div>
      <form
        className="mt-6 flex flex-wrap items-end gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          create(kind, name.trim() || t.kinds[kind], color);
        }}
      >
        <label className="flex min-w-[200px] flex-1 flex-col gap-1.5">
          <span className="text-[13px] text-[var(--muted)]">{t.name}</span>
          <input className="field" value={name} placeholder={t.kinds[kind]} onChange={(e) => setName(e.target.value)} />
        </label>
        <div role="radiogroup" aria-label={t.color} className="flex gap-2 pb-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              onClick={() => setColor(c)}
              className="h-[22px] w-[22px] rounded-full"
              style={{ background: c, boxShadow: color === c ? `0 0 0 2px var(--background), 0 0 0 4px ${c}` : undefined }}
            />
          ))}
        </div>
        <button type="submit" className={primaryBtn}>
          {t.create}
        </button>
      </form>
    </div>
  );
}
