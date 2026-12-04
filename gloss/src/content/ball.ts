/**
 * The floating button at the edge of the window: click to translate the page or show the original; its
 * menu switches the display mode, translates the whole page or the images, downloads video subtitles,
 * hides the button on this site, and opens the documents page and the options.
 */
import { siteKey, type Settings } from "../core/settings";
import type { Strings } from "../strings";
import { h, ICON, LOGO, mount, svg, type Mounted } from "./ui";

const CSS = `
.wrap{position:fixed;z-index:2147483646;display:flex;align-items:center;gap:8px;transition:opacity .2s}
.wrap.right{right:0;flex-direction:row-reverse}
.wrap.left{left:0}
.ball{width:38px;height:38px;display:flex;align-items:center;justify-content:center;color:var(--fg);cursor:grab;position:relative;opacity:.82;transition:opacity .15s,transform .15s}
.right .ball{border-radius:19px 0 0 19px;width:42px;padding-left:4px}
.left .ball{border-radius:0 19px 19px 0;width:42px;padding-right:4px}
.wrap:hover .ball,.ball.on{opacity:1}
.ball.on{color:var(--accent)}
.ball .badge{position:absolute;top:3px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--accent);display:none}
.ball.on .badge{display:block}
.ball .spin{position:absolute;inset:4px;width:auto;height:auto;border-width:2px}
.menu{display:none;flex-direction:column;padding:6px;min-width:212px}
.wrap:hover .menu,.wrap:focus-within .menu{display:flex}
.item{display:flex;align-items:center;gap:9px;padding:7px 10px;border-radius:8px;font-size:13px;text-align:left;color:var(--fg)}
.item:hover{background:var(--soft)}
.item svg{color:var(--muted);flex:none}
.sep{height:1px;background:var(--line);margin:4px 6px}
.status{font-size:12px;color:var(--muted);padding:4px 10px 2px}
`;

export interface BallActions {
  toggle(): void;
  whole(): void;
  toggleMode(): void;
  images(): void;
  subtitles(): (() => void) | null;
  docs(): void;
  options(): void;
  hideHere(): void;
}

export class Ball {
  private ui: Mounted | null = null;
  private ball!: HTMLButtonElement;
  private status!: HTMLElement;
  private modeItem!: HTMLElement;
  private subItem!: HTMLElement;
  private wrap!: HTMLElement;

  constructor(
    private settings: () => Settings,
    private t: () => Strings,
    private act: BallActions,
  ) {}

  /** Shows or hides the button to match the settings. */
  sync() {
    const s = this.settings();
    const want = s.ball.enabled && !s.ball.hiddenSites.includes(siteKey(location.href)) && window === window.top;
    if (!want) {
      this.ui?.remove();
      this.ui = null;
      return;
    }
    if (!this.ui) this.build();
    this.wrap.className = `wrap ${s.ball.side}`;
    this.wrap.style.top = `${s.ball.top}%`;
  }

  private build() {
    const t = this.t();
    this.ui = mount(CSS);
    this.ball = h("button", { class: "ball card", title: t.ballTitle, "aria-label": t.ballTitle }) as HTMLButtonElement;
    this.ball.append(svg(LOGO), h("span", { class: "badge" }));
    const item = (icon: string, label: string, on: () => void) => {
      const b = h("button", { class: "item" });
      b.append(svg(icon), h("span", {}, label));
      b.addEventListener("click", on);
      return b;
    };
    this.status = h("div", { class: "status" });
    this.modeItem = item(ICON.swap, t.showTranslationOnly, () => this.act.toggleMode());
    this.subItem = item(ICON.sub, t.downloadSubtitles, () => this.act.subtitles()?.());
    const menu = h(
      "div",
      { class: "menu card" },
      this.status,
      this.modeItem,
      item(ICON.whole, t.translateWhole, () => this.act.whole()),
      item(ICON.image, t.translateImages, () => this.act.images()),
      this.subItem,
      h("div", { class: "sep" }),
      item(ICON.doc, t.documents, () => this.act.docs()),
      item(ICON.gear, t.options, () => this.act.options()),
      item(ICON.hide, t.hideHere, () => this.act.hideHere()),
    );
    this.wrap = h("div", { class: "wrap" }, this.ball, menu);
    this.ui.root.append(this.wrap);

    // Click toggles; dragging moves it up or down the edge.
    let drag: { y: number; top: number; moved: boolean } | null = null;
    this.ball.addEventListener("pointerdown", (e) => {
      drag = { y: e.clientY, top: this.wrap.getBoundingClientRect().top, moved: false };
      this.ball.setPointerCapture(e.pointerId);
    });
    this.ball.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
      if (drag.moved) this.wrap.style.top = `${Math.max(8, Math.min(innerHeight - 46, drag.top + e.clientY - drag.y))}px`;
    });
    this.ball.addEventListener("pointerup", () => {
      const d = drag;
      drag = null;
      if (!d) return;
      if (!d.moved) return this.act.toggle();
      const pct = Math.round((this.wrap.getBoundingClientRect().top / innerHeight) * 100);
      this.onMoved?.(pct);
    });
  }

  onMoved?: (topPercent: number) => void;

  update(p: { on: boolean; busy: boolean; translationOnly: boolean; done: number; pending: number; subtitles: boolean; error?: string }) {
    if (!this.ui) return;
    const t = this.t();
    this.ball.classList.toggle("on", p.on);
    this.ball.querySelector(".spin")?.remove();
    if (p.busy) this.ball.append(h("span", { class: "spin" }));
    this.status.textContent = p.error ? `⚠ ${p.error.slice(0, 80)}` : p.on ? t.progress(p.done, p.pending) : t.ballHint;
    (this.modeItem.lastChild as HTMLElement).textContent = p.translationOnly ? t.showBilingual : t.showTranslationOnly;
    this.subItem.hidden = !p.subtitles;
  }
}
