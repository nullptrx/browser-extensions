import { useEffect, useState } from "react";
import { Check } from "../../../shared/tools/ui";
import type { Modifier, SelectionMode, Settings } from "../core/settings";
import { LanguageSelect, select } from "../ui";
import { Note, Row, Section, smallBtn, type PageProps } from "./parts";

export function Interaction({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const [commands, setCommands] = useState<chrome.commands.Command[]>([]);
  useEffect(() => {
    if (typeof chrome !== "undefined" && chrome.commands) chrome.commands.getAll().then(setCommands);
  }, []);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[22px] font-semibold">{t.nav.interaction}</h1>
      <Section title={t.hover}>
        <Row label={t.hoverKey}>
          <select className={select} value={s.hoverKey} onChange={(e) => set({ hoverKey: e.target.value as Modifier })}>
            {(["Shift", "Alt", "Control", "Meta", "off"] as const).map((k) => (
              <option key={k} value={k}>
                {t.keys[k]}
              </option>
            ))}
          </select>
        </Row>
      </Section>
      <Section title={t.selection}>
        <Row label={t.selectionMode}>
          <select className={select} value={s.selection} onChange={(e) => set({ selection: e.target.value as SelectionMode })}>
            {(["icon", "instant", "off"] as const).map((k) => (
              <option key={k} value={k}>
                {t.selectionModes[k]}
              </option>
            ))}
          </select>
        </Row>
        <Check checked={s.dictionary} onChange={(dictionary) => set({ dictionary })} label={t.dictionary} />
        <Row label={t.speechRate}>
          <input type="range" min={0.5} max={2} step={0.1} value={s.speechRate} onChange={(e) => set({ speechRate: Number(e.target.value) })} aria-label={t.speechRate} />
        </Row>
      </Section>
      <Section title={t.inputTitle}>
        <Check checked={s.input.enabled} onChange={(enabled) => set({ input: { ...s.input, enabled } })} label={t.inputEnabled} />
        <Row label={t.inputTarget}>
          <LanguageSelect t={t} label={t.inputTarget} value={s.input.target} onChange={(target) => set({ input: { ...s.input, target } })} />
        </Row>
        <Row label={t.spaces}>
          <select className={select} value={s.input.spaces} onChange={(e) => set({ input: { ...s.input, spaces: Number(e.target.value) } })}>
            {[2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>
        <Note>{t.inputNote}</Note>
      </Section>
      <Section title={t.ball}>
        <Check checked={s.ball.enabled} onChange={(enabled) => set({ ball: { ...s.ball, enabled } })} label={t.ballEnabled} />
        <Row label={t.side}>
          <select className={select} value={s.ball.side} onChange={(e) => set({ ball: { ...s.ball, side: e.target.value as "left" | "right" } })}>
            {(["right", "left"] as const).map((k) => (
              <option key={k} value={k}>
                {t.sides[k]}
              </option>
            ))}
          </select>
        </Row>
        {s.ball.hiddenSites.length > 0 && (
          <div className="flex flex-col gap-1.5 text-[13px]">
            <span className="text-[var(--muted)]">{t.hiddenSites}</span>
            {s.ball.hiddenSites.map((site) => (
              <div key={site} className="flex items-center gap-3">
                <span className="font-mono text-[12.5px]">{site}</span>
                <button type="button" className="text-[12px] text-[var(--muted)] hover:text-[var(--foreground)]" onClick={() => set({ ball: { ...s.ball, hiddenSites: s.ball.hiddenSites.filter((x) => x !== site) } })}>
                  {t.remove}
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title={t.shortcuts}>
        <ul className="flex flex-col gap-1.5 text-[13px]">
          {commands.map((c) => (
            <li key={c.name} className="flex items-center justify-between gap-4">
              <span>{t.shortcutNames[c.name ?? ""] ?? c.description}</span>
              <kbd className="rounded-md border border-[var(--line)] px-2 py-0.5 font-mono text-[12px]">{c.shortcut || t.unset}</kbd>
            </li>
          ))}
          <li className="flex items-center justify-between gap-4">
            <span>{t.inputTitle}</span>
            <kbd className="rounded-md border border-[var(--line)] px-2 py-0.5 font-mono text-[12px]">Alt+I</kbd>
          </li>
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Note>{t.shortcutsNote}</Note>
          <button type="button" className={smallBtn} onClick={() => chrome.tabs.create({ url: navigator.userAgent.includes("Edg/") ? "edge://extensions/shortcuts" : "chrome://extensions/shortcuts" })}>
            {navigator.userAgent.includes("Edg/") ? "edge://extensions/shortcuts" : "chrome://extensions/shortcuts"}
          </button>
        </div>
      </Section>
    </div>
  );
}
