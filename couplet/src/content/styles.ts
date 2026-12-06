/** The CSS Couplet adds to a page: the translation element and its styles. */
import type { Style } from "../core/settings";

export const STYLE_CSS: Record<Style, string> = {
  plain: "",
  faded: "opacity:.72;",
  underline: "text-decoration:underline;text-decoration-color:var(--couplet-c);text-decoration-thickness:1.5px;text-underline-offset:.22em;",
  dashed: "text-decoration:underline dashed;text-decoration-color:var(--couplet-c);text-underline-offset:.22em;",
  dotted: "text-decoration:underline dotted;text-decoration-color:var(--couplet-c);text-decoration-thickness:2px;text-underline-offset:.22em;",
  wavy: "text-decoration:underline wavy;text-decoration-color:var(--couplet-c);text-underline-offset:.22em;",
  highlight: "background:color-mix(in srgb,var(--couplet-c) 16%,transparent);border-radius:3px;-webkit-box-decoration-break:clone;box-decoration-break:clone;",
  marker: "background:linear-gradient(transparent 58%,color-mix(in srgb,var(--couplet-c) 32%,transparent) 58%);-webkit-box-decoration-break:clone;box-decoration-break:clone;",
  background: "background:color-mix(in srgb,currentColor 7%,transparent);padding:.15em .4em;border-radius:6px;-webkit-box-decoration-break:clone;box-decoration-break:clone;",
  divider: "border-top:1px dashed color-mix(in srgb,currentColor 30%,transparent);padding-top:.3em;",
  quote: "border-left:3px solid var(--couplet-c);padding-left:.6em;",
  card: "background:color-mix(in srgb,currentColor 5%,transparent);padding:.45em .7em;border-radius:10px;box-shadow:0 0 0 1px color-mix(in srgb,currentColor 10%,transparent);",
  border: "border:1px dashed var(--couplet-c);padding:.3em .5em;border-radius:6px;",
  italic: "font-style:italic;",
  bold: "font-weight:600;",
  blur: "filter:blur(4px);transition:filter .2s;cursor:pointer;",
};

/** Styles that only make sense on a block (a border or a rule above). */
const BLOCK_ONLY = new Set<Style>(["divider", "quote", "card", "border"]);

export function pageCss(style: Style, color: string, extra: string): string {
  const s = STYLE_CSS[style];
  return `
couplet-t{display:block;margin:.3em 0 0;font:inherit;color:inherit;line-height:inherit;letter-spacing:normal;word-break:normal;overflow-wrap:break-word;--couplet-c:${color};}
couplet-t.couplet-inline{display:inline;margin:0 0 0 .45em;}
couplet-t.couplet-inline::before{content:none}
couplet-t > .couplet-body{${s}}
couplet-t:not(.couplet-inline) > .couplet-body{display:${BLOCK_ONLY.has(style) ? "block" : "inline"};}
${style === "blur" ? "couplet-t > .couplet-body:hover,couplet-t.couplet-shown > .couplet-body{filter:none}" : ""}
couplet-t.couplet-wait{display:inline!important;margin:0 0 0 .45em!important}
couplet-t.couplet-wait > .couplet-body{display:inline-flex;gap:3px;vertical-align:middle;filter:none;background:none;border:0;padding:0;box-shadow:none;text-decoration:none}
couplet-t.couplet-wait i{width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.35;animation:couplet-dot 1s infinite ease-in-out}
couplet-t.couplet-wait i:nth-child(2){animation-delay:.15s}couplet-t.couplet-wait i:nth-child(3){animation-delay:.3s}
@keyframes couplet-dot{0%,80%,100%{opacity:.2;transform:none}40%{opacity:.7;transform:translateY(-2px)}}
couplet-t.couplet-error > .couplet-body{display:inline-flex!important;flex-wrap:wrap;gap:0 .8em;align-items:baseline;color:#d6463a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-size:.82em;font-style:normal;font-weight:400;filter:none;background:none;border:0;padding:0;box-shadow:none;text-decoration:none;opacity:1}
couplet-t.couplet-error u{color:inherit;opacity:.75;cursor:pointer;text-decoration:underline;text-decoration-color:currentColor;text-decoration-thickness:1px;text-underline-offset:3px}
couplet-t.couplet-error u:hover{opacity:1}
couplet-t.couplet-mark{display:inline!important;margin:0 0 0 .3em!important}
couplet-t.couplet-mark u{display:inline-block;text-decoration:none;font-weight:600;line-height:1;opacity:.8}
couplet-t.couplet-swap{display:inline;margin:0}
couplet-t.couplet-flat,couplet-t.couplet-flat > .couplet-body{display:contents!important}
couplet-o.couplet-stack{display:flex;flex-direction:column;align-items:flex-start;gap:.15em}
couplet-o.couplet-line{display:flex;align-items:var(--couplet-align);gap:var(--couplet-gap)}
couplet-t.couplet-line{display:block;margin:0}
couplet-t.couplet-line > .couplet-body{display:flex!important;align-items:var(--couplet-align);gap:var(--couplet-gap)}
.couplet-hide{font-size:0!important;line-height:0!important}
.couplet-hide > :not(couplet-t){display:none!important}
.couplet-hide > couplet-t{font-size:var(--couplet-fs);line-height:var(--couplet-lh);margin:0${BLOCK_ONLY.has(style) ? "" : ";display:inline"}}
couplet-o.couplet-off{display:none!important}
couplet-o{display:contents}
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
