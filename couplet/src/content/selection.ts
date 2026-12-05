/**
 * Selection translation: a small button by selected text (or the bubble straight away), with the
 * translation, a dictionary entry for single words, read-aloud, copy, and a choice of service.
 */
import type { Dict } from "../core/engines";
import { languageName } from "../core/languages";
import { ENGINES, type EngineId, type Settings } from "../core/settings";
import { isFailure, type DictReply } from "../messages";
import type { Strings } from "../strings";
import { translateTexts } from "../translator";
import { h, ICON, LOGO, mount, speak, svg, type Mounted } from "./ui";

const CSS = `
.dot{position:absolute;z-index:2147483647;width:28px;height:28px;border-radius:9px;display:flex;align-items:center;justify-content:center;color:var(--accent)}
.bubble{position:absolute;z-index:2147483647;width:min(380px,calc(100vw - 16px));padding:12px 14px 8px;display:flex;flex-direction:column;gap:8px}
.head{display:flex;align-items:flex-start;gap:4px;margin-right:-6px}
.src{flex:1;font-size:12.5px;color:var(--muted);max-height:4.5em;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.head .btn{margin-top:-4px}
.out{font-size:15px;white-space:pre-wrap;word-break:break-word;max-height:40vh;overflow:auto}
.err{font-size:13px;color:#d24b3e}
.dict{display:flex;flex-direction:column;gap:3px;font-size:13px;border-top:1px solid var(--line);padding-top:8px}
.pos{color:var(--muted);font-size:12px;margin-right:6px}
.ex{color:var(--muted);font-size:12px;font-style:italic}
.bar{display:flex;align-items:center;gap:2px;margin:0 -6px}
.sp{flex:1}
`;

const isWord = (s: string) => /^[\p{L}'’-]{1,30}$/u.test(s.trim()) && !/[㐀-鿿]/.test(s);

export class Selection {
  private ui: Mounted | null = null;
  private dot: HTMLElement | null = null;
  private engine: EngineId | null = null;

  constructor(
    private settings: () => Settings,
    private t: () => Strings,
  ) {
    document.addEventListener("mouseup", (e) => this.onUp(e), true);
    document.addEventListener("mousedown", (e) => {
      if (this.ui && !e.composedPath().includes(this.ui.host)) this.close();
    }, true);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
  }

  private onUp(e: MouseEvent) {
    const s = this.settings();
    if (s.selection === "off" || e.button !== 0) return;
    if (this.ui && e.composedPath().includes(this.ui.host)) return;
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

  close() {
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
    const engine = this.engine ?? s.engines.selection;
    const out = h("div", { class: "out" });
    out.append(h("span", { class: "spin" }));
    const dict = h("div", { class: "dict" });
    dict.hidden = true;
    const pick = h("select", { "aria-label": t.service });
    for (const e of ENGINES) pick.append(h("option", { value: e }, t.engines[e]));
    pick.value = engine;
    pick.addEventListener("change", () => {
      this.engine = pick.value as EngineId;
      this.open(text, rect);
    });
    const btn = (icon: string, label: string, on: () => void) => {
      const b = h("button", { class: "btn", title: label, "aria-label": label });
      b.append(svg(icon));
      b.addEventListener("click", on);
      return b;
    };
    let translation = "";
    const copy = btn(ICON.copy, t.copy, () => navigator.clipboard.writeText(translation));
    const bubble = h(
      "div",
      { class: "bubble card", role: "dialog", "aria-label": t.translateSelection },
      // Each speaker sits next to the text it reads: the original's at the top, the translation's in the bar.
      h("div", { class: "head" }, h("div", { class: "src" }, text), btn(ICON.speak, t.speakOriginal, () => speak(text, "", s.speechRate))),
      out,
      dict,
      h(
        "div",
        { class: "bar" },
        btn(ICON.speak, t.speakTranslation, () => speak(translation, s.target, s.speechRate)),
        copy,
        h("span", { class: "sp" }),
        h("span", { class: "muted", style: "font-size:12px;margin-right:4px" }, `→ ${languageName(s.target, t.lang)}`),
        pick,
        btn(ICON.close, t.close, () => this.close()),
      ),
    );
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
      (e) => out.replaceChildren(h("span", { class: "err" }, `${t.failed} ${String(e.message ?? e)}`)),
    );
    if (s.dictionary && isWord(text)) {
      chrome.runtime.sendMessage({ type: "dictionary", word: text.trim(), to: s.target }).then((r: DictReply) => {
        if (!r || isFailure(r) || (!r.dict.entries.length && !r.dict.definitions.length)) return;
        this.renderDict(dict, r.dict);
      }, () => {});
    }
  }

  private renderDict(box: HTMLElement, d: Dict) {
    box.hidden = false;
    if (d.phonetic) box.append(h("div", { class: "muted" }, `/${d.phonetic}/`));
    for (const e of d.entries) box.append(h("div", {}, h("span", { class: "pos" }, e.pos), e.terms.join("；")));
    for (const def of d.definitions) {
      box.append(h("div", {}, h("span", { class: "pos" }, def.pos), def.text));
      if (def.example) box.append(h("div", { class: "ex" }, def.example));
    }
  }
}
