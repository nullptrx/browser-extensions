import { useEffect, useState } from "react";
import { languageName } from "../core/languages";
import type { Modifier, SelectionMode, Settings } from "../core/settings";
import { bestVoice } from "../core/voices";
import { languageOptions } from "../ui";
import {
  link,
  ListPanel,
  ListRow,
  PageHead,
  range,
  TickRow,
  type PageProps,
} from "./parts";

const shortcutsPage = () =>
  navigator.userAgent.includes("Edg/")
    ? "edge://extensions/shortcuts"
    : "chrome://extensions/shortcuts";

const platform = /Mac/.test(navigator.platform) ? "mac" : /Win/.test(navigator.platform) ? "windows" : "other";

/** The browser's voices, kept current (it lists them a moment after the page opens). */
function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (typeof speechSynthesis === "undefined") return;
    const update = () => setVoices(speechSynthesis.getVoices());
    update();
    speechSynthesis.addEventListener("voiceschanged", update);
    return () => speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);
  return voices;
}

export function Interaction({ s, save, t }: PageProps) {
  const set = (patch: Partial<Settings>) => save({ ...s, ...patch });
  const voices = useVoices();
  const voice = bestVoice(voices, s.target, navigator.languages);
  const [commands, setCommands] = useState<chrome.commands.Command[]>([]);
  useEffect(() => {
    if (typeof chrome !== "undefined" && chrome.commands)
      chrome.commands.getAll().then(setCommands);
  }, []);
  return (
    <>
      <PageHead title={t.nav.interaction} />
      <ListPanel title={t.selection}>
        <ListRow label={t.selectionMode}>
          <select
            aria-label={t.selectionMode}
            className="ghost-select"
            value={s.selection}
            onChange={(e) =>
              set({ selection: e.target.value as SelectionMode })
            }
          >
            {(["icon", "instant", "off"] as const).map((k) => (
              <option key={k} value={k}>
                {t.selectionModes[k]}
              </option>
            ))}
          </select>
        </ListRow>
        <TickRow
          label={t.dictionary}
          on={s.dictionary}
          onChange={(dictionary) => set({ dictionary })}
        />
        <ListRow label={t.speechRate}>
          <span className="tabular w-8 text-right text-[12.5px] text-[var(--muted)]">
            {s.speechRate.toFixed(1)}×
          </span>
          <input
            type="range"
            className={range}
            min={0.5}
            max={2}
            step={0.1}
            value={s.speechRate}
            onChange={(e) => set({ speechRate: Number(e.target.value) })}
            aria-label={t.speechRate}
          />
        </ListRow>
        {voices.length > 0 && (
          <p className="border-t border-[var(--line)] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[var(--muted)]">
            {t.speechVoice(languageName(s.target, t.lang), voice?.name)} {t.speechTip[platform]}
          </p>
        )}
        <ListRow label={t.hoverKey}>
          <select
            aria-label={t.hoverKey}
            className="ghost-select"
            value={s.hoverKey}
            onChange={(e) => set({ hoverKey: e.target.value as Modifier })}
          >
            {(["Shift", "Alt", "Control", "Meta", "off"] as const).map((k) => (
              <option key={k} value={k}>
                {t.keys[k]}
              </option>
            ))}
          </select>
        </ListRow>
      </ListPanel>

      <ListPanel title={t.inputTitle}>
        <TickRow
          label={t.inputEnabled}
          on={s.input.enabled}
          onChange={(enabled) => set({ input: { ...s.input, enabled } })}
        />
        {s.input.enabled && (
          <>
            <ListRow label={t.inputTarget}>
              <select
                aria-label={t.inputTarget}
                className="ghost-select"
                value={s.input.target}
                onChange={(e) =>
                  set({ input: { ...s.input, target: e.target.value } })
                }
              >
                {languageOptions(t)}
              </select>
            </ListRow>
            <ListRow label={t.spaces}>
              <select
                aria-label={t.spaces}
                className="ghost-select tabular"
                value={s.input.spaces}
                onChange={(e) =>
                  set({ input: { ...s.input, spaces: Number(e.target.value) } })
                }
              >
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </ListRow>
            <p className="border-t border-[var(--line)] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[var(--muted)]">
              {t.inputNote}
            </p>
          </>
        )}
      </ListPanel>

      <ListPanel title={t.ball}>
        <TickRow
          label={t.ballEnabled}
          on={s.ball.enabled}
          onChange={(enabled) => set({ ball: { ...s.ball, enabled } })}
        />
        {s.ball.enabled && (
          <ListRow label={t.side}>
            <span className="seg">
              {(["left", "right"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={s.ball.side === k}
                  onClick={() => set({ ball: { ...s.ball, side: k } })}
                >
                  {t.sides[k]}
                </button>
              ))}
            </span>
          </ListRow>
        )}
        {s.ball.hiddenSites.map((site) => (
          <ListRow
            key={site}
            label={<span className="font-mono text-[13px]">{site}</span>}
            note={t.hiddenSites}
          >
            <button
              type="button"
              className={link}
              onClick={() =>
                set({
                  ball: {
                    ...s.ball,
                    hiddenSites: s.ball.hiddenSites.filter((x) => x !== site),
                  },
                })
              }
            >
              {t.remove}
            </button>
          </ListRow>
        ))}
      </ListPanel>

      <ListPanel title={t.shortcuts}>
        {commands.map((c) => (
          <ListRow
            key={c.name}
            label={t.shortcutNames[c.name ?? ""] ?? c.description}
          >
            <span className="kbd">{c.shortcut || t.unset}</span>
          </ListRow>
        ))}
        <ListRow label={t.inputTitle}>
          <span className="kbd">Alt+I</span>
        </ListRow>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--line)] px-3.5 py-2.5 text-[12.5px] text-[var(--muted)]">
          {t.shortcutsNote}
          <button
            type="button"
            className={`${link} font-mono underline decoration-[var(--line)] underline-offset-2`}
            onClick={() => chrome.tabs.create({ url: shortcutsPage() })}
          >
            {shortcutsPage()}
          </button>
        </div>
      </ListPanel>
    </>
  );
}
