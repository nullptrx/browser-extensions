/**
 * Finding paragraphs in a page and turning them into text for a service and back.
 *
 * A "unit" is one run of inline content inside a block element: a whole <p>, a list item, a heading, or the
 * text of a <div> between two of its block children. Its translation goes right after the run.
 */

/** Never looked inside. */
const SKIP = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "PRE", "TEXTAREA", "INPUT", "SELECT", "OPTION", "BUTTON", "SVG", "MATH", "CANVAS", "VIDEO", "AUDIO",
  "IFRAME", "OBJECT", "EMBED", "HEAD", "TITLE", "META", "LINK", "COUPLET-T", "COUPLET-UI", "CODE", "KBD", "SAMP", "XMP", "PLAINTEXT",
]);
/** Skipped when translating the main content only. */
const CHROME = new Set(["HEADER", "NAV", "FOOTER", "ASIDE"]);
const CHROME_ROLES = new Set(["navigation", "banner", "contentinfo", "complementary", "menubar", "menu", "toolbar", "search"]);

/** Inline elements whose tags are kept around their translated words (links keep working in the translation). */
const KEEP = new Set(["A", "B", "STRONG", "EM", "I", "U", "MARK", "S", "DEL", "INS", "SUB", "SUP", "SMALL", "Q", "CITE", "ABBR", "DFN", "FONT"]);
/** Inline elements copied as they are, untranslated. */
const ATOM = new Set(["CODE", "KBD", "SAMP", "VAR", "IMG", "BR", "SVG", "MATH", "RUBY", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "VIDEO", "AUDIO", "CANVAS", "WBR", "TIME", "DATA"]);

export interface Unit {
  /** The block element the run is in. */
  host: Element;
  /** The run's nodes, in order. */
  nodes: Node[];
  /** Whether the run is all of the host's content. */
  whole: boolean;
}

export interface Scan {
  mainOnly: boolean;
  exclude: string;
}

const isText = (n: Node): n is Text => n.nodeType === 3;
/** Upper-case tag name (SVG and MathML elements report theirs in lower case). */
const tagOf = (e: Element) => e.tagName.toUpperCase();
const isEl = (n: Node): n is Element => n.nodeType === 1;
const hasLetters = (s: string | null) => !!s && /\p{L}/u.test(s);

export function isOurs(el: Element): boolean {
  return el.tagName === "COUPLET-T" || el.tagName === "COUPLET-UI" || el.tagName === "COUPLET-O" || el.hasAttribute("data-couplet-ui");
}

/** Whether an element is laid out inline (so it belongs to its parent's paragraph). */
export function isInline(el: Element): boolean {
  const tag = tagOf(el);
  if (tag === "BR" || tag === "WBR") return true;
  if (tag === "SVG" || tag === "MATH" || tag === "IMG") return true;
  if (el.tagName === "LI" || el.tagName === "P" || el.tagName === "DIV" || /^H[1-6]$/.test(el.tagName)) {
    // Usually blocks; check the rare inline ones.
    const d = getComputedStyle(el).display;
    return d === "inline";
  }
  const d = getComputedStyle(el).display;
  if (d === "inline" || d === "contents") return true;
  // A flex or grid container lays out every child as a block, whatever it was declared as: a link in a flex row
  // reports "block", an inline-flex badge "flex". When the container also holds loose text ("Data center <svg>
  // <a>network</a>"), a "block" tag that is inline by nature (a link, a span, an icon) is part of that sentence.
  // Without loose text the children are the row's cells (a label and a value) and each stays its own block;
  // a "flex" or "grid" child (a badge, a chip) always stays apart.
  if (d === "block" && (KEEP.has(tag) || ATOM.has(tag) || tag === "SPAN" || tag === "LABEL") && el.parentElement && laysOutAsBlocks(el.parentElement) && hasLooseText(el.parentElement)) return true;
  // Inline-blocks count as inline only for tags that are inline by nature (a badge, a styled link).
  return d.startsWith("inline") && (KEEP.has(tag) || ATOM.has(tag) || tag === "SPAN" || tag === "LABEL");
}

/** Whether an element has text directly inside it, not only in its children. */
function hasLooseText(el: Element): boolean {
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) return true;
  return false;
}

/** Whether an element is a flex or grid container, so its children's display says nothing about how they read. */
export function laysOutAsBlocks(el: Element | null): boolean {
  if (!el) return false;
  const d = getComputedStyle(el).display;
  return d.includes("flex") || d.includes("grid");
}

function skipped(el: Element, scan: Scan): boolean {
  if (SKIP.has(tagOf(el))) return true;
  if (isOurs(el)) return true;
  if (el.getAttribute("translate") === "no" || el.classList.contains("notranslate") || el.classList.contains("couplet-skip")) return true;
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.getAttribute("aria-hidden") === "true" && !el.closest("main, article")) return true;
  if (scan.mainOnly && (CHROME.has(el.tagName) || CHROME_ROLES.has(el.getAttribute("role") ?? ""))) {
    // A header or footer inside an article is part of it.
    if (!(el.tagName === "HEADER" || el.tagName === "FOOTER") || !el.parentElement?.closest("article, main")) return true;
  }
  if (scan.exclude) {
    try {
      if (el.matches(scan.exclude)) return true;
    } catch {
      /* a bad selector in the user's rules is ignored */
    }
  }
  return false;
}

/** Whether an inline node has text worth translating, looking inside inline elements. */
function inlineHasText(n: Node): boolean {
  if (isText(n)) return hasLetters(n.data);
  if (!isEl(n) || isOurs(n)) return false;
  if (ATOM.has(tagOf(n)) || SKIP.has(tagOf(n))) return false;
  return hasLetters(n.textContent);
}

/** The runs of inline content directly inside a block element. */
export function runsOf(host: Element): Unit[] {
  const runs: Unit[] = [];
  let cur: Node[] = [];
  let blocks = 0;
  const flush = () => {
    // Trim whitespace-only text and <br> at the ends of a run.
    while (cur.length && ((isText(cur[0]) && !cur[0].data.trim()) || (isEl(cur[0]) && cur[0].tagName === "BR"))) cur.shift();
    while (cur.length && ((isText(cur[cur.length - 1]) && !(cur[cur.length - 1] as Text).data.trim()) || (isEl(cur[cur.length - 1]) && (cur[cur.length - 1] as Element).tagName === "BR"))) cur.pop();
    if (cur.some(inlineHasText)) runs.push({ host, nodes: cur, whole: false });
    cur = [];
  };
  for (const n of Array.from(host.childNodes)) {
    if (isText(n)) cur.push(n);
    else if (isEl(n)) {
      if (isOurs(n)) continue;
      if (isInline(n)) cur.push(n);
      else {
        blocks++;
        flush();
      }
    }
  }
  flush();
  if (runs.length === 1 && blocks === 0) runs[0].whole = true;
  return runs;
}

/** Every unit under `root`, in document order. */
export function collect(root: Element, scan: Scan): Unit[] {
  const out: Unit[] = [];
  const visit = (el: Element) => {
    if (skipped(el, scan)) return;
    if (el !== root && isInline(el)) return; // part of the parent's run
    if (el instanceof HTMLElement && el.hidden) return;
    out.push(...runsOf(el));
    for (const c of Array.from(el.children)) visit(c);
    if (el.shadowRoot && el.shadowRoot.mode === "open") for (const c of Array.from(el.shadowRoot.children)) visit(c);
  };
  visit(root);
  return out;
}

/** The unit under a point on screen (for hover translation). */
export function unitAt(x: number, y: number, scan: Scan): Unit | null {
  let el = document.elementFromPoint(x, y);
  for (let depth = 0; el && depth < 8; depth++, el = el.parentElement) {
    if (isOurs(el) || el.closest("couplet-t, couplet-ui")) return null;
    if (isInline(el)) continue;
    const runs = runsOf(el);
    if (!runs.length) continue;
    if (runs.length === 1) return runs[0];
    // Several runs: the one whose nodes are under the point.
    for (const r of runs) {
      const range = document.createRange();
      range.setStartBefore(r.nodes[0]);
      range.setEndAfter(r.nodes[r.nodes.length - 1]);
      for (const rect of Array.from(range.getClientRects())) if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return r;
    }
    return runs[0];
  }
  void scan;
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Text out and back in

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface Serialised {
  /** Plain text, whitespace collapsed. */
  text: string;
  /** The same with inline tags as <a i=0>…</a>, for services that keep tags. */
  html: string;
  /** The elements the i= numbers refer to. */
  refs: Element[];
}

export function serialise(nodes: Node[]): Serialised {
  const refs: Element[] = [];
  let text = "";
  let html = "";
  const walk = (n: Node) => {
    if (isText(n)) {
      text += n.data;
      html += esc(n.data);
      return;
    }
    if (!isEl(n) || isOurs(n)) return;
    const tag = tagOf(n);
    if (tag === "BR") {
      text += " ";
      html += " ";
      return;
    }
    // Copied whole: atoms, and elements with no text of their own (a flag, a dot, an icon-font glyph) that a
    // service would otherwise drop.
    if (ATOM.has(tag) || SKIP.has(tag) || !n.textContent?.trim()) {
      const i = refs.push(n) - 1;
      const inner = n.textContent ?? "";
      text += inner;
      html += inner ? `<code i=${i} class=notranslate>${esc(inner)}</code>` : `<img i=${i}>`;
      return;
    }
    if (KEEP.has(tag)) {
      const i = refs.push(n) - 1;
      const name = tag.toLowerCase();
      html += `<${name} i=${i}>`;
      n.childNodes.forEach(walk);
      html += `</${name}>`;
      return;
    }
    n.childNodes.forEach(walk);
  };
  nodes.forEach(walk);
  const squash = (s: string) => s.replace(/\s+/g, " ").trim();
  return { text: squash(text), html: squash(html), refs };
}

/** Builds the translation's nodes from a service's HTML reply, re-using the original inline elements. */
export function rebuild(html: string, refs: Element[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const copy = (src: Node, into: Node) => {
    for (const n of Array.from(src.childNodes)) {
      if (isText(n)) into.appendChild(document.createTextNode(n.data));
      else if (isEl(n)) {
        const ref = n.hasAttribute("i") ? refs[Number(n.getAttribute("i"))] : undefined;
        if (ref && (ATOM.has(tagOf(ref)) || SKIP.has(tagOf(ref)) || !ref.textContent?.trim())) {
          const c = ref.cloneNode(true) as Element;
          c.removeAttribute("id");
          into.appendChild(c);
        } else if (ref) {
          const c = ref.cloneNode(false) as Element;
          c.removeAttribute("id");
          into.appendChild(c);
          copy(n, c);
        } else copy(n, into); // a tag the service invented: keep its text only
      }
    }
  };
  copy(doc.body, frag);
  return frag;
}

/** The text of a unit right now, to notice when the page changes it. */
export const textOf = (u: Unit) => u.nodes.map((n) => n.textContent ?? "").join("").replace(/\s+/g, " ").trim();

/** Whether a unit reads as a short label (shown on the same line as its translation) rather than a paragraph. */
export function isShort(u: Unit, text: string): boolean {
  const tag = u.host.tagName;
  if (/^H[1-6]$/.test(tag) || tag === "P" || tag === "BLOCKQUOTE" || tag === "DD" || tag === "FIGCAPTION") return false;
  const cjk = /[぀-ヿ㐀-鿿가-힯]/.test(text);
  return cjk ? text.length <= 12 : text.length <= 28 && !/[.!?]\s/.test(text);
}
