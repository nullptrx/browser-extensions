/**
 * Translating what you type: tap the space bar three times (configurable) in a text field and its text is
 * replaced by its translation. "/ja hello" picks the language; "Hi //how are you" translates only the part
 * after "//". The replacement goes through the editor's own undo (Ctrl/⌘+Z brings the original back).
 */
import { findLanguage } from "../core/languages";
import type { Settings } from "../core/settings";
import type { Strings } from "../strings";
import { translateTexts } from "../translator";
import { toast } from "./ui";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

const TEXT_INPUTS = new Set(["text", "search", "url", "email", ""]);

function editable(el: EventTarget | null): Field | null {
  if (!(el instanceof HTMLElement)) return null;
  if (el instanceof HTMLTextAreaElement) return el.readOnly || el.disabled ? null : el;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) && !el.readOnly && !el.disabled ? el : null;
  if (el.isContentEditable) return (el.closest("[contenteditable]:not([contenteditable=false])") as HTMLElement) ?? el;
  return null;
}

const valueOf = (f: Field) => (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement ? f.value : f.innerText);

/** Splits off a "/xx " language prefix and a "//" partial marker. */
export function parseCommand(text: string, fallback: string): { keep: string; text: string; to: string } {
  let to = fallback;
  let body = text;
  const m = body.match(/^\/([a-z]{2,3}(?:-[a-z]{2,4})?)\s+/i);
  if (m) {
    const code = m[1].toLowerCase();
    const l = code === "zh" ? findLanguage("zh-CN") : code === "zht" ? findLanguage("zh-TW") : findLanguage(code);
    if (l) {
      to = l.code;
      body = body.slice(m[0].length);
    }
  }
  const cut = body.lastIndexOf("//");
  // "//" inside a URL (https://) isn't a marker.
  if (cut > 0 && !/[a-z]:$/i.test(body.slice(0, cut))) return { keep: body.slice(0, cut), text: body.slice(cut + 2), to };
  return { keep: "", text: body, to };
}

function replace(f: Field, text: string) {
  f.focus();
  if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) {
    f.select();
    // execCommand keeps the browser's undo history; fall back to setting the value the way React expects.
    if (!document.execCommand("insertText", false, text)) {
      const proto = f instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(f, text);
      f.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(f);
  const sel = getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  if (!document.execCommand("insertText", false, text)) {
    f.textContent = text;
    f.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
  }
}

export class InputTranslation {
  private taps: number[] = [];
  private busy = false;

  constructor(
    private settings: () => Settings,
    private t: () => Strings,
  ) {
    document.addEventListener("keydown", (e) => this.onKey(e), true);
  }

  private onKey(e: KeyboardEvent) {
    const s = this.settings();
    if (!s.input.enabled || e.isComposing) return;
    if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey) {
      this.taps = [];
      return;
    }
    const f = editable(e.target);
    if (!f) return;
    const now = performance.now();
    this.taps = this.taps.filter((x) => now - x < 900);
    this.taps.push(now);
    if (this.taps.length < s.input.spaces) return;
    this.taps = [];
    e.preventDefault();
    void this.run(f, s);
  }

  async run(f: Field, s: Settings) {
    if (this.busy) return;
    // The earlier taps typed spaces; leave them out.
    const raw = valueOf(f).replace(/\s+$/, "");
    if (!raw.trim()) return;
    const { keep, text, to } = parseCommand(raw, s.input.target);
    if (!text.trim()) return;
    this.busy = true;
    const note = toast(this.t().translatingInput, 30000);
    try {
      const [out] = await translateTexts(s, { feature: "input", texts: [text.trim()], from: "auto", to, html: false, kind: "input" });
      if (out) replace(f, `${keep}${keep && !/\s$/.test(keep) ? " " : ""}${out}`);
    } catch (e) {
      toast(`${this.t().failed} ${String((e as Error).message ?? e)}`, 5000);
    } finally {
      note.remove();
      this.busy = false;
    }
  }

  /** The keyboard shortcut path: translate the focused field now. */
  translateFocused(): boolean {
    const f = editable(document.activeElement);
    if (f) void this.run(f, this.settings());
    return !!f;
  }
}
