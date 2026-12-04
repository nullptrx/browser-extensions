/** The CSS Gloss adds to a page: the translation element and its styles. */
import type { Style } from "../core/settings";

export const STYLE_CSS: Record<Style, string> = {
  plain: "",
  faded: "opacity:.72;",
  underline: "text-decoration:underline;text-decoration-color:var(--gloss-c);text-decoration-thickness:1.5px;text-underline-offset:.22em;",
  dashed: "text-decoration:underline dashed;text-decoration-color:var(--gloss-c);text-underline-offset:.22em;",
  dotted: "text-decoration:underline dotted;text-decoration-color:var(--gloss-c);text-decoration-thickness:2px;text-underline-offset:.22em;",
  wavy: "text-decoration:underline wavy;text-decoration-color:var(--gloss-c);text-underline-offset:.22em;",
  highlight: "background:color-mix(in srgb,var(--gloss-c) 16%,transparent);border-radius:3px;-webkit-box-decoration-break:clone;box-decoration-break:clone;",
  marker: "background:linear-gradient(transparent 58%,color-mix(in srgb,var(--gloss-c) 32%,transparent) 58%);-webkit-box-decoration-break:clone;box-decoration-break:clone;",
  background: "background:color-mix(in srgb,currentColor 7%,transparent);padding:.15em .4em;border-radius:6px;-webkit-box-decoration-break:clone;box-decoration-break:clone;",
  divider: "border-top:1px dashed color-mix(in srgb,currentColor 30%,transparent);padding-top:.3em;",
  quote: "border-left:3px solid var(--gloss-c);padding-left:.6em;",
  card: "background:color-mix(in srgb,currentColor 5%,transparent);padding:.45em .7em;border-radius:10px;box-shadow:0 0 0 1px color-mix(in srgb,currentColor 10%,transparent);",
  border: "border:1px dashed var(--gloss-c);padding:.3em .5em;border-radius:6px;",
  italic: "font-style:italic;",
  bold: "font-weight:600;",
  blur: "filter:blur(4px);transition:filter .2s;cursor:pointer;",
};

/** Styles that only make sense on a block (a border or a rule above). */
const BLOCK_ONLY = new Set<Style>(["divider", "quote", "card", "border"]);

export function pageCss(style: Style, color: string, extra: string): string {
  const s = STYLE_CSS[style];
  return `
gloss-t{display:block;margin:.3em 0 0;font:inherit;color:inherit;line-height:inherit;letter-spacing:normal;word-break:normal;overflow-wrap:break-word;--gloss-c:${color};}
gloss-t.gloss-inline{display:inline;margin:0 0 0 .45em;}
gloss-t.gloss-inline::before{content:none}
gloss-t > .gloss-body{${s}}
gloss-t:not(.gloss-inline) > .gloss-body{display:${BLOCK_ONLY.has(style) ? "block" : "inline"};}
${style === "blur" ? "gloss-t > .gloss-body:hover,gloss-t.gloss-shown > .gloss-body{filter:none}" : ""}
gloss-t.gloss-wait > .gloss-body{display:inline-flex;gap:3px;vertical-align:middle;filter:none;background:none;border:0;padding:0;box-shadow:none;text-decoration:none}
gloss-t.gloss-wait i{width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.35;animation:gloss-dot 1s infinite ease-in-out}
gloss-t.gloss-wait i:nth-child(2){animation-delay:.15s}gloss-t.gloss-wait i:nth-child(3){animation-delay:.3s}
@keyframes gloss-dot{0%,80%,100%{opacity:.2;transform:none}40%{opacity:.7;transform:translateY(-2px)}}
gloss-t.gloss-error > .gloss-body{color:#d24b3e;font-size:.85em;cursor:pointer;filter:none;background:none;text-decoration:underline dotted}
.gloss-hide{font-size:0!important;line-height:0!important}
.gloss-hide > :not(gloss-t){display:none!important}
.gloss-hide > gloss-t{font-size:var(--gloss-fs);line-height:var(--gloss-lh);margin:0}
gloss-o.gloss-off{display:none!important}
gloss-o{display:contents}
${extra}`;
}

export function ensureStyle(id: string, css: string, root: Document | ShadowRoot = document) {
  const host = root instanceof Document ? root.head ?? root.documentElement : root;
  let el = (root instanceof Document ? root.getElementById(id) : root.querySelector(`#${id}`)) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = id;
    host.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
}

export function removeStyle(id: string) {
  document.getElementById(id)?.remove();
}
