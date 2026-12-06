/**
 * Translating text in pictures (comics, manga, screenshots): the image goes to the AI service chosen for
 * images, which returns where each piece of text is and its translation; Couplet covers each spot with its
 * translation. A small button on large images does it in one click; clicking the cover shows the original.
 */
import { EngineError, type ImageBlock } from "../core/engines";
import type { Settings } from "../core/settings";
import { isFailure, type ImageReply } from "../messages";
import type { Strings } from "../strings";
import { ask } from "../translator";
import { failText, h, ICON, mount, svg, toast, type Mounted } from "./ui";

const BTN_CSS = `.b{position:absolute;z-index:2147483646;height:28px;padding:0 9px;border-radius:14px;display:flex;align-items:center;gap:5px;font-size:12.5px;color:var(--fg)}`;

const LAYER_CSS = `
.layer{position:absolute;z-index:2147483645;pointer-events:none}
.blk{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden;pointer-events:auto;cursor:pointer;
  background:rgba(255,255,255,.94);color:#111;border-radius:6px;line-height:1.15;font-weight:600;padding:1px;word-break:break-word;
  font-family:"PingFang SC","Microsoft YaHei","Hiragino Sans","Noto Sans CJK SC",sans-serif;box-shadow:0 0 0 1px rgba(0,0,0,.06)}
.layer.off .blk{opacity:0}
.busy{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.busy .card{padding:8px 12px;display:flex;gap:8px;align-items:center;font-size:12.5px}
`;

interface Done {
  layer: Mounted;
  box: HTMLElement;
  place: () => void;
}

export class Images {
  private done = new Map<HTMLImageElement, Done>();
  private busy = new Set<HTMLImageElement>();
  private btn: Mounted | null = null;
  private over: HTMLImageElement | null = null;
  private hideTimer = 0;

  constructor(
    private settings: () => Settings,
    private t: () => Strings,
  ) {
    document.addEventListener("mouseover", (e) => this.onOver(e), true);
    const reposition = () => {
      for (const d of this.done.values()) d.place();
    };
    addEventListener("resize", reposition);
    addEventListener("scroll", reposition, true);
    new ResizeObserver(reposition).observe(document.documentElement);
  }

  private onOver(e: MouseEvent) {
    const s = this.settings();
    if (!s.images.hoverButton) return;
    const path = e.composedPath();
    if (this.btn && path.includes(this.btn.host)) {
      clearTimeout(this.hideTimer);
      return;
    }
    const img = path.find((n): n is HTMLImageElement => n instanceof HTMLImageElement);
    if (!img) {
      clearTimeout(this.hideTimer);
      this.hideTimer = window.setTimeout(() => this.hideButton(), 400);
      return;
    }
    const r = img.getBoundingClientRect();
    if (r.width < s.images.minSize || r.height < s.images.minSize || this.busy.has(img)) return;
    clearTimeout(this.hideTimer);
    if (this.over === img && this.btn) return;
    this.showButton(img, r);
  }

  private showButton(img: HTMLImageElement, r: DOMRect) {
    this.hideButton();
    this.over = img;
    const t = this.t();
    this.btn = mount(BTN_CSS);
    const has = this.done.has(img);
    const b = h("button", { class: "b card", title: has ? t.imageOriginal : t.translateImage });
    b.append(svg(ICON.image), h("span", {}, has ? t.imageOriginal : t.translateImage));
    b.style.left = `${r.right + scrollX - 8 - 120}px`;
    b.style.top = `${r.top + scrollY + 8}px`;
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.hideButton();
      if (this.done.has(img)) this.toggleOriginal(img);
      else void this.translate(img);
    });
    this.btn.root.append(b);
    requestAnimationFrame(() => {
      const w = b.getBoundingClientRect().width;
      b.style.left = `${r.right + scrollX - 8 - w}px`;
    });
  }

  private hideButton() {
    this.btn?.remove();
    this.btn = null;
    this.over = null;
  }

  private toggleOriginal(img: HTMLImageElement) {
    this.done.get(img)?.box.classList.toggle("off");
  }

  /** The image's pixels: drawn on a canvas when the page allows it, otherwise downloaded by the service worker. */
  private pixels(img: HTMLImageElement): { data: string; mime: string } | null {
    try {
      if (!img.complete || !img.naturalWidth) return null;
      const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", 0.9); // throws for cross-origin images
      return { data: url.split(",")[1], mime: "image/jpeg" };
    } catch {
      return null;
    }
  }

  async translate(img: HTMLImageElement): Promise<boolean> {
    const s = this.settings();
    const t = this.t();
    if (this.busy.has(img)) return false;
    if (this.done.has(img)) {
      this.toggleOriginal(img);
      return true;
    }
    this.busy.add(img);
    const spinner = this.layerFor(img);
    spinner.box.append(h("div", { class: "busy" }, h("div", { class: "card" }, h("span", { class: "spin" }), t.readingImage)));
    try {
      const px = this.pixels(img);
      const src = img.currentSrc || img.src;
      const reply = await ask<ImageReply>({ type: "image", src, to: s.target, ...(px ?? {}) });
      if (!reply) throw new EngineError("network", "no reply");
      if (isFailure(reply)) throw new EngineError(reply.error.code, reply.error.message);
      spinner.box.replaceChildren();
      if (!reply.blocks.length) {
        spinner.layer.remove();
        toast(t.noTextInImage);
        return false;
      }
      this.draw(spinner, reply.blocks);
      this.done.set(img, spinner);
      return true;
    } catch (e) {
      spinner.layer.remove();
      const err = e as EngineError;
      toast(err.code === "setup" ? t.imageNeedsAi : failText(t, e), 6000);
      return false;
    } finally {
      this.busy.delete(img);
    }
  }

  private layerFor(img: HTMLImageElement): Done {
    const layer = mount(LAYER_CSS);
    const box = h("div", { class: "layer" });
    layer.root.append(box);
    const place = () => {
      if (!img.isConnected) return layer.remove();
      const r = img.getBoundingClientRect();
      // object-fit: contain leaves bars around the picture; cover the picture only.
      const fit = getComputedStyle(img).objectFit;
      let { left, top, width, height } = r;
      if ((fit === "contain" || fit === "scale-down") && img.naturalWidth) {
        const k = Math.min(width / img.naturalWidth, height / img.naturalHeight);
        const w = img.naturalWidth * k;
        const hh = img.naturalHeight * k;
        left += (width - w) / 2;
        top += (height - hh) / 2;
        width = w;
        height = hh;
      }
      Object.assign(box.style, { left: `${left + scrollX}px`, top: `${top + scrollY}px`, width: `${width}px`, height: `${height}px` });
      for (const el of Array.from(box.querySelectorAll<HTMLElement>(".blk"))) fit2(el);
    };
    place();
    return { layer, box, place };
  }

  private draw(d: Done, blocks: ImageBlock[]) {
    for (const b of blocks) {
      const [x, y, w, hgt] = b.box;
      const el = h("div", { class: "blk", title: b.text, lang: this.settings().target }, b.translation);
      Object.assign(el.style, { left: `${x / 10}%`, top: `${y / 10}%`, width: `${w / 10}%`, height: `${hgt / 10}%` });
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        d.box.classList.toggle("off");
      });
      d.box.append(el);
    }
    d.place();
  }

  /** Translates every large picture on screen, one after another. */
  async all() {
    const s = this.settings();
    const imgs = Array.from(document.images).filter((i) => {
      const r = i.getBoundingClientRect();
      return r.width >= s.images.minSize && r.height >= s.images.minSize && r.bottom > -innerHeight && r.top < innerHeight * 3 && !this.done.has(i);
    });
    if (!imgs.length) return toast(this.t().noImages);
    for (const i of imgs) if (!(await this.translate(i)) && !this.done.size) break;
  }

  translateSrc(src: string) {
    const img = Array.from(document.images).find((i) => i.currentSrc === src || i.src === src);
    if (img) void this.translate(img);
  }
}

/** Shrinks the font until the text fits its box. */
function fit2(el: HTMLElement) {
  const box = el.getBoundingClientRect();
  if (!box.height || !box.width) return;
  let size = Math.max(9, Math.min(28, box.height * 0.6, box.width * 0.3));
  el.style.fontSize = `${size}px`;
  for (let i = 0; i < 14 && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) && size > 8; i++) {
    size -= 1.5;
    el.style.fontSize = `${size}px`;
  }
}
