/**
 * Selection translation: a small button by selected text (or the bubble straight away), with the
 * translation, a dictionary entry for single words, read-aloud, copy, and a choice of service.
 */
import type { Dict } from "../core/engines";
import { AUTO, languageName } from "../core/languages";
import { allEngines, featureEngine, type EngineId, type Settings } from "../core/settings";
import { isFailure, type DictReply } from "../messages";
import { engineName, type Strings } from "../strings";
import { ask, translateTexts } from "../translator";
import { failText, h, ICON, LOGO, mount, speak, speechLanguage, svg, type Mounted } from "./ui";

const CSS = `
.dot{position:absolute;z-index:2147483647;width:24px;height:24px;border-radius:7px;display:flex;align-items:center;justify-content:center;color:var(--accent)}
.dot svg{width:14px;height:14px}
.bubble{position:absolute;z-index:2147483647;width:min(320px,calc(100vw - 16px));padding:9px 12px 5px;display:flex;flex-direction:column;gap:6px;font-size:12.5px}
.head{display:flex;align-items:center;gap:6px;margin-right:-6px;min-height:22px}
.src{flex:1;min-width:0;color:var(--muted);max-height:4.5em;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.word{font-weight:600;font-size:14px;color:var(--fg)}
.ipa{font-family:ui-monospace,"SF Mono",Menlo,monospace;font-size:11px;color:var(--faint)}
.sp{flex:1}
.head .btn{height:22px;min-width:22px;padding:0 4px}
.head .btn.on{color:var(--accent)}
.out{font-size:14px;line-height:1.55;white-space:pre-wrap;word-break:break-word;max-height:40vh;overflow:auto}
.err{font-size:12.5px;color:var(--red)}
.dict{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;font-size:12px;border-top:1px solid var(--line);padding-top:6px}
.pos{color:var(--faint);font-style:italic;font-size:11.5px}
.ex{grid-column:2;color:var(--muted);font-size:11.5px;font-style:italic}
.bar{display:flex;align-items:center;gap:2px;margin:0 -6px}
.lang{font-size:11.5px;color:var(--faint);white-space:nowrap}
.bar select{appearance:none;border-color:transparent;background:transparent;color:var(--muted);font-size:11.5px;padding:2px 6px;cursor:pointer;max-width:150px}
.bar select:hover,.bar select:focus-visible{border-color:var(--line);color:var(--fg);outline:none}
`;

const isWord = (s: string) => /^[\p{L}'’-]{1,30}$/u.test(s.trim()) && !/[㐀-鿿]/.test(s);

export class Selection {
  private ui: Mounted | null = null;
  private dot: HTMLElement | null = null;
  private engine: EngineId | null = null;
  /** A pinned bubble stays open when you click elsewhere on the page. */
  private pinned = false;

  constructor(
    private settings: () => Settings,
    private t: () => Strings,
  ) {
    document.addEventListener("mouseup", (e) => this.onUp(e), true);
    document.addEventListener("mousedown", (e) => {
      if (this.ui && !this.pinned && !e.composedPath().includes(this.ui.host)) this.close();
    }, true);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
  }

  private onUp(e: MouseEvent) {
    const s = this.settings();
    if (s.selection === "off" || e.button !== 0) return;
    if (this.ui && (this.pinned || e.composedPath().includes(this.ui.host))) return;
    // Let the selection settle (a click inside it clears it after mouseup).
    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? "";
      if (!text || text.length > 5000 || !sel?.rangeCount) return;
      const node = sel.anchorNode?.parentElement;
      if (node?.closest("input, textarea, [contenteditable=''], [contenteditable=true], couplet-ui")) return;
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect.width && !rect.height) return;
      if (s.selection === "instant") this.open(text, rect);
      else this.showDot(text, rect);
    }, 10);
  }

  private showDot(text: string, rect: DOMRect) {
    this.close();
    this.ui = mount(CSS);
    const dot = h("button", { class: "dot card", title: this.t().translateSelection, "aria-label": this.t().translateSelection });
    dot.append(svg(LOGO));
    dot.style.left = `${Math.min(rect.right + scrollX + 4, scrollX + innerWidth - 36)}px`;
    dot.style.top = `${rect.bottom + scrollY + 6}px`;
    dot.addEventListener("mousedown", (e) => e.preventDefault());
    dot.addEventListener("click", () => this.open(text, rect));
    this.ui.root.append(dot);
    this.dot = dot;
  }

  private pinBtn: HTMLElement | null = null;
  private ipa: HTMLElement | null = null;

  private pin(on: boolean) {
    this.pinned = on;
    this.pinBtn?.classList.toggle("on", on);
    this.pinBtn?.setAttribute("aria-pressed", String(on));
  }

  close() {
    this.pinned = false;
    this.ui?.remove();
    this.ui = null;
    this.dot = null;
  }

  /** Opens the bubble for some text, under `rect` (or in the middle of the window). */
  open(text: string, rect?: DOMRect) {
    this.close();
    const s = this.settings();
    const t = this.t();
    this.ui = mount(CSS);
    const engine = this.engine ?? featureEngine(s, "selection");
    const out = h("div", { class: "out" });
    out.append(h("span", { class: "spin" }));
    const dict = h("div", { class: "dict" });
    dict.hidden = true;
    const pick = h("select", { "aria-label": t.service });
    for (const e of allEngines(s.config)) pick.append(h("option", { value: e }, engineName(s, t, e)));
    pick.value = engine;
    pick.addEventListener("change", () => {
      this.engine = pick.value as EngineId;
      const pinned = this.pinned;
      this.open(text, rect);
      this.pin(pinned);
    });
    const btn = (icon: string, label: string, on: () => void) => {
      const b = h("button", { class: "btn", title: label, "aria-label": label });
      b.append(svg(icon));
      b.addEventListener("click", on);
      return b;
    };
    let translation = "";
    const word = s.dictionary && isWord(text);
    const ipa = h("span", { class: "ipa" });
    this.pinBtn = btn(ICON.pin, t.pinBubble, () => this.pin(!this.pinned));
    const bubble = h(
      "div",
      { class: "bubble card", role: "dialog", "aria-label": t.translateSelection },
      // A single word shows as a headword with its pronunciation; longer text as a quiet, clipped quote.
      h(
        "div",
        { class: "head" },
        word ? h("span", { class: "word" }, text.trim()) : h("div", { class: "src" }, text),
        word ? ipa : null,
        btn(ICON.speak, t.speakOriginal, async () => speak(text, await speechLanguage(text, s.source), s.speechRate)),
        word ? h("span", { class: "sp" }) : null,
        this.pinBtn,
      ),
      out,
      dict,
      h(
        "div",
        { class: "bar" },
        btn(ICON.speak, t.speakTranslation, () => speak(translation, s.target, s.speechRate)),
        btn(ICON.copy, t.copy, () => navigator.clipboard.writeText(translation)),
        h("span", { class: "sp" }),
        h("span", { class: "lang" }, `${s.source && s.source !== AUTO ? `${languageName(s.source, t.lang)} ` : ""}→ ${languageName(s.target, t.lang)} ·`),
        pick,
      ),
    );
    this.ipa = ipa;
    this.ui.root.append(bubble);
    // Place it under the selection, or above if there's no room.
    const r = rect ?? new DOMRect(innerWidth / 2 - 190, innerHeight / 3, 380, 0);
    const left = Math.max(8, Math.min(r.left, innerWidth - 396)) + scrollX;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${r.bottom + scrollY + 8}px`;
    requestAnimationFrame(() => {
      const b = bubble.getBoundingClientRect();
      if (b.bottom > innerHeight - 8 && r.top > b.height + 16) bubble.style.top = `${r.top + scrollY - b.height - 8}px`;
    });

    translateTexts(s, { feature: "selection", engine, texts: [text], from: s.source, to: s.target, html: false, kind: "selection", title: document.title }).then(
      ([tr]) => {
        translation = tr;
        out.replaceChildren(tr);
      },
      (e) => out.replaceChildren(h("span", { class: "err" }, failText(t, e))),
    );
    if (word) {
      ask<DictReply>({ type: "dictionary", word: text.trim(), to: s.target }).then((r) => {
        if (!r || isFailure(r) || (!r.dict.entries.length && !r.dict.definitions.length)) return;
        this.renderDict(dict, r.dict);
      }, () => {});
    }
  }

  private renderDict(box: HTMLElement, d: Dict) {
    box.hidden = false;
    if (d.phonetic && this.ipa) this.ipa.textContent = `/${d.phonetic}/`;
    for (const e of d.entries) box.append(h("span", { class: "pos" }, e.pos), h("span", {}, e.terms.join(this.t().lang === "zh" ? "；" : "; ")));
    for (const def of d.definitions) {
      box.append(h("span", { class: "pos" }, def.pos), h("span", {}, def.text));
      if (def.example) box.append(h("span", { class: "ex" }, def.example));
    }
  }
}
