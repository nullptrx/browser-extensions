/**
 * The floating button at the edge of the window: click to translate the page or show the original; its
 * menu switches the display mode, translates the whole page or the images, downloads video subtitles,
 * hides the button on this site, and opens the documents page and the options.
 */
import { siteKey, type Settings } from "../core/settings";
import type { Strings } from "../strings";
import { h, LOGO, mount, svg, type Mounted } from "./ui";

const CSS = `
.wrap{position:fixed;z-index:2147483646}
.wrap.right{right:0}
.wrap.left{left:0}
.ball{width:32px;height:36px;display:flex;align-items:center;justify-content:center;color:var(--faint);cursor:grab;position:relative;border-radius:0;transition:color .15s}
/* The logo sits at the centre of the rounded end. */
.right .ball{border-radius:18px 0 0 18px;padding-left:4px}
.left .ball{border-radius:0 18px 18px 0;padding-right:4px}
.ball svg{width:22px;height:22px}
.wrap:hover .ball{color:var(--muted)}
.ball.on,.wrap:hover .ball.on{color:var(--accent)}
.ball .alert{position:absolute;top:5px;width:7px;height:7px;border-radius:50%;background:var(--red);box-shadow:0 0 0 2px var(--bg);display:none}
.right .ball .alert{right:2px}.left .ball .alert{right:6px}
.ball.err .alert{display:block}
/* While translating, a light sweeps along the logo's two lines. */
.ball.busy svg g{stroke:url(#couplet-shine)}
/* The menu floats beside the button, centred on it, so showing it doesn't move the button. */
.menu{display:none;position:absolute;top:50%;transform:translateY(-50%);flex-direction:column;width:216px;padding:4px;border-radius:9px;font-size:12px}
.right .menu{right:calc(100% + 8px)}
.left .menu{left:calc(100% + 8px)}
/* A strip over the gap, so the pointer can cross from the button to the menu without it closing. */
.menu::after{content:"";position:absolute;top:0;bottom:0;width:12px}
.right .menu::after{right:-12px}
.left .menu::after{left:-12px}
.wrap:hover .menu,.wrap:focus-within .menu{display:flex}
.head{padding:4px 8px 3px;font-size:10.5px;color:var(--faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.head.err{color:var(--red)}
.item{display:flex;align-items:center;gap:8px;height:26px;padding:0 8px;border-radius:6px;text-align:left;white-space:nowrap;color:var(--fg)}
.item:hover{background:var(--soft)}
.item.quiet{color:var(--muted)}
.sep{height:1px;background:var(--line);margin:4px 6px}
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
    this.ball.append(svg(LOGO), h("span", { class: "alert" }));
    const item = (label: string, on: () => void, cls = "item") => {
      const b = h("button", { class: cls }, label);
      b.addEventListener("click", on);
      return b;
    };
    this.status = h("div", { class: "head" });
    this.modeItem = item(t.showTranslationOnly, () => this.act.toggleMode());
    this.subItem = item(t.downloadSubtitles, () => this.act.subtitles()?.());
    const menu = h(
      "div",
      { class: "menu card", role: "menu" },
      this.status,
      this.modeItem,
      item(t.translateWhole, () => this.act.whole()),
      item(t.translateImages, () => this.act.images()),
      this.subItem,
      h("div", { class: "sep" }),
      item(t.documents, () => this.act.docs()),
      item(t.options, () => this.act.options()),
      item(t.hideHere, () => this.act.hideHere(), "item quiet"),
    );
    this.wrap = h("div", { class: "wrap" }, this.ball, menu);
    this.ui.root.append(this.wrap);
    // Near the top or bottom of the window, nudge the menu back inside it.
    const fit = () =>
      requestAnimationFrame(() => {
        menu.style.marginTop = "0px";
        const r = menu.getBoundingClientRect();
        if (!r.height) return;
        const shift = r.top < 8 ? 8 - r.top : r.bottom > innerHeight - 8 ? innerHeight - 8 - r.bottom : 0;
        menu.style.marginTop = `${shift}px`;
      });
    this.wrap.addEventListener("mouseenter", fit);
    this.wrap.addEventListener("focusin", fit);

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

  /** While busy, the logo's lines fill with a light that sweeps across them (held still if the user asks for less motion). */
  private shine(busy: boolean) {
    this.ball.classList.toggle("busy", busy);
    const logo = this.ball.querySelector("svg")!;
    const defs = logo.querySelector("defs");
    if (!busy) return defs?.remove();
    if (defs) return; // Progress updates leave a running sweep alone, so it doesn't jump back to the start.
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    logo.prepend(
      svg(`<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="couplet-shine" gradientUnits="userSpaceOnUse" spreadMethod="repeat" x1="0" y1="0" x2="12" y2="0" gradientTransform="translate(3 0)">
        <stop offset="0" style="stop-color:var(--bg);stop-opacity:.4"/><stop offset=".5" style="stop-color:var(--bg);stop-opacity:1"/><stop offset="1" style="stop-color:var(--bg);stop-opacity:.4"/>
        ${still ? "" : `<animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="12 0" dur="1.2s" repeatCount="indefinite"/>`}
      </linearGradient></defs></svg>`).firstElementChild!,
    );
  }

  update(p: { on: boolean; busy: boolean; translationOnly: boolean; done: number; pending: number; subtitles: boolean; error?: string }) {
    if (!this.ui) return;
    const t = this.t();
    this.ball.classList.toggle("on", p.on);
    this.ball.classList.toggle("err", p.on && !!p.error && !p.busy);
    this.shine(p.busy);
    this.status.className = p.error ? "head err" : "head";
    this.status.textContent = p.error ? p.error : p.on ? (p.pending ? t.pop.busy(p.done, p.pending) : t.pop.done(p.done)) : t.ballHint;
    this.status.title = this.status.textContent;
    this.modeItem.textContent = p.translationOnly ? t.showBilingual : t.showTranslationOnly;
    this.subItem.hidden = !p.subtitles;
  }
}
