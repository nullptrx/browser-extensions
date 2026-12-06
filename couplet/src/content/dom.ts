/**
 * Finding paragraphs in a page and turning them into text for a service and back.
 *
 * A "unit" is one run of inline content inside a block element: a whole <p>, a list item, a heading, or the
 * text of a <div> between two of its block children. Its translation goes right after the run.
 */

/** Never looked inside. */
const SKIP = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "PRE", "TEXTAREA", "INPUT", "SELECT", "OPTION", "SVG", "MATH", "CANVAS", "VIDEO", "AUDIO",
  "IFRAME", "OBJECT", "EMBED", "HEAD", "TITLE", "META", "LINK", "COUPLET-T", "COUPLET-UI", "CODE", "KBD", "SAMP", "XMP", "PLAINTEXT",
]);
/** Skipped when translating the main content only. */
const CHROME = new Set(["HEADER", "NAV", "FOOTER", "ASIDE"]);
const CHROME_ROLES = new Set(["navigation", "banner", "contentinfo", "complementary", "menubar", "menu", "toolbar", "search"]);

/** Inline elements whose tags are kept around their translated words (links keep working in the translation). */
const KEEP = new Set(["A", "B", "STRONG", "EM", "I", "U", "MARK", "S", "DEL", "INS", "SUB", "SUP", "SMALL", "Q", "CITE", "ABBR", "DFN", "FONT"]);
/** Inline elements copied as they are, untranslated. */
const ATOM = new Set(["CODE", "KBD", "SAMP", "VAR", "IMG", "BR", "SVG", "MATH", "RUBY", "INPUT", "SELECT", "TEXTAREA", "VIDEO", "AUDIO", "CANVAS", "WBR", "TIME", "DATA"]);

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
  // An inline or display:contents element that holds blocks (a whole page layout in a <section
  // style="display:contents">, a link around divs) is a container, not part of a sentence.
  if (d === "inline" || d === "contents") return !holdsBlocks(el);
  // A flex or grid container lays out every child as a block, whatever it was declared as: a link in a flex row
  // reports "block", an inline-flex badge "flex". When the container also holds loose text ("Data center <svg>
  // <a>network</a>"), a "block" tag that is inline by nature (a link, a span, an icon) is part of that sentence.
  // Without loose text the children are the row's cells (a label and a value) and each stays its own block;
  // a "flex" or "grid" child (a badge, a chip) always stays apart.
  if (d === "block" && (KEEP.has(tag) || ATOM.has(tag) || tag === "SPAN" || tag === "LABEL") && el.parentElement && laysOutAsBlocks(el.parentElement) && hasLooseText(el.parentElement)) return true;
  // Inline-blocks count as inline only for tags that are inline by nature (a badge, a styled link).
  return d.startsWith("inline") && (KEEP.has(tag) || ATOM.has(tag) || tag === "SPAN" || tag === "LABEL");
}

/**
 * Whether an element shows its own shadow DOM instead of its children (GitHub's <relative-time> shows "3 weeks
 * ago" while its text is the full date). Its text isn't on screen, so it's copied as it is, never translated.
 */
function drawsItself(el: Element): boolean {
  const root = el.shadowRoot;
  return !!root && !root.querySelector("slot");
}

/** The parts of a path, decoded. */
function segments(path: string): string[] {
  return path.split("/").filter(Boolean).map((seg) => {
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  });
}

/** The part of an address before a tag's name. */
const TAG_PATH = /^(topics?|tags?|tagged|labels?|hashtags?|categor(y|ies))$/i;

const CRUMBS = '[aria-label*="breadcrumb" i], [class*="breadcrumb" i], [id*="breadcrumb" i], [data-testid*="breadcrumb" i], [itemtype*="BreadcrumbList"]';

/** A link whose text is, letter for letter, part of its address, when that makes it a name rather than words
 *  to translate: a file, folder or branch deep in a site (".../tree/main/packages", ".../tree/ann/fix-login"),
 *  a tag or topic ("/topics/electron"),
 *  an account in the query ("?author=dhruv-techdev", or "Ann Lee (ann-lee)" with the account after the
 *  person's name), or a repository in a breadcrumb or leading up to this page ("react / react" on GitHub).
 *  Left as it is. */
function isNameLink(el: Element): boolean {
  if (tagOf(el) !== "A") return false;
  const text = el.textContent?.trim().replace(/\s+/g, " ") ?? "";
  if (!text) return false;
  let url: URL;
  try {
    url = new URL((el as HTMLAnchorElement).href);
  } catch {
    return false;
  }
  if (url.origin !== location.origin) return false;
  // A person's name followed by their account: "Dmitriy Vasyura (dmitrivMS)" for "?author=dmitrivMS".
  if ([...url.searchParams.values()].some((v) => v.length > 1 && !/\s/.test(v) && (text.endsWith(`(${v})`) || text.endsWith(`@${v}`))) && text.split(" ").length <= 5) return true;
  if (/\s/.test(text)) return false;
  const segs = segments(url.pathname);
  if (segs.length >= 3 && segs[segs.length - 1] === text) return true;
  // A tag or topic: GitHub's "/topics/electron", a forum's "/tags/rust", Stack Overflow's "/questions/tagged/c++".
  if (segs.length >= 2 && TAG_PATH.test(segs[segs.length - 2]) && segs[segs.length - 1].toLowerCase() === text.toLowerCase()) return true;
  // A name with slashes in it, the end of the address: a branch "ann/fix-login" at ".../tree/ann/fix-login".
  if (text.includes("/") && segs.length >= 3 && segs.join("/").endsWith(`/${text}`)) return true;
  if ([...url.searchParams.values()].includes(text)) return true;
  if (!segs.includes(text)) return false;
  if (el.closest(CRUMBS)) return true;
  const path = url.pathname.replace(/\/+$/, "");
  const here = location.pathname.replace(/\/+$/, "");
  return here === path || here.startsWith(path + "/");
}

/** Code drawn without <pre> or <code> (GitHub's file view draws each line as a div): spacing kept exactly, in
 *  a monospace font. */
function isCode(el: Element): boolean {
  const cs = getComputedStyle(el);
  return /^(pre|pre-wrap|break-spaces)$/.test(cs.whiteSpace) && /mono|courier|consolas|menlo|monaco/i.test(cs.fontFamily);
}

/** The first line of each code view seen, by the element holding its lines (a code view's lines share a
 *  grandparent, whether each sits in its own wrapper or not). */
const codeViews = new Map<Element, Element>();

function noteCodeView(line: Element) {
  if (tagOf(line) === "PRE") return;
  const key = line.parentElement?.parentElement ?? line.parentElement;
  if (key && !codeViews.has(key)) codeViews.set(key, line);
}

/** Whether a unit is a short label in a code view's toolbar (GitHub's "Code · Blame · 14 lines (14 loc) · Raw"):
 *  Git terms a reader of code knows, which a translation only garbles. Found by place: just above the code,
 *  over the same columns. */
export function isCodeToolbar(u: Unit, text: string): boolean {
  if (!codeViews.size || text.trim().length > 40) return false;
  const r = u.host.getBoundingClientRect();
  for (const [key, line] of codeViews) {
    if (!line.isConnected) {
      codeViews.delete(key);
      continue;
    }
    const c = line.getBoundingClientRect();
    if (r.bottom <= c.top + 1 && r.bottom >= c.top - 48 && r.right > c.left - 160 && r.left < c.right + 400) return true;
  }
  return false;
}

/** Inline elements copied whole into a translation, never translated themselves. */
function keptWhole(el: Element): boolean {
  return drawsItself(el) || el.getAttribute("translate") === "no" || el.classList.contains("notranslate") || isNameLink(el);
}

/** Whether an element has a block among its children (looking through inline ones). */
function holdsBlocks(el: Element): boolean {
  for (const c of Array.from(el.children)) {
    if (isOurs(c) || SKIP.has(tagOf(c)) || (c as HTMLElement).hidden) continue;
    if (!isInline(c) && getComputedStyle(c).display !== "none") return true;
  }
  return false;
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
  if (isNameLink(el)) return true;
  if (isCode(el)) {
    noteCodeView(el);
    return true;
  }
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.getAttribute("aria-hidden") === "true" && !el.closest("main, article")) return true;
  // Text drawn over an input (a search box that colours its query) belongs to the input: never translated.
  if (el.getAttribute("aria-hidden") === "true" && el.parentElement?.querySelector("input, textarea")) return true;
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
  if (ATOM.has(tagOf(n)) || SKIP.has(tagOf(n)) || keptWhole(n)) return false;
  return hasLetters(n.textContent);
}

/** The runs of inline content directly inside a block element. */
export function runsOf(host: Element, boxes?: Element[]): Unit[] {
  const runs: Unit[] = [];
  let cur: Node[] = [];
  let blocks = 0;
  let nested = false;
  const flush = () => {
    // Trim whitespace-only text and <br> at the ends of a run.
    while (cur.length && ((isText(cur[0]) && !cur[0].data.trim()) || (isEl(cur[0]) && cur[0].tagName === "BR"))) cur.shift();
    while (cur.length && ((isText(cur[cur.length - 1]) && !(cur[cur.length - 1] as Text).data.trim()) || (isEl(cur[cur.length - 1]) && (cur[cur.length - 1] as Element).tagName === "BR"))) cur.pop();
    // A run that is only a boxed inline element (a button, a pill: inline-block or inline-flex) is translated
    // inside it, so the translation joins its text instead of becoming a second button.
    // `collect` then looks inside it like any block.
    const only = cur.filter((n) => !isText(n) || n.data.trim());
    if (boxes && only.length === 1 && isEl(only[0]) && boxed(only[0])) {
      boxes.push(only[0]);
      nested = true;
      cur = [];
      return;
    }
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
  if (runs.length === 1 && blocks === 0 && !nested) runs[0].whole = true;
  return runs;
}

/** An inline element laid out as its own box (inline-block, inline-flex, inline-grid), that isn't copied whole. */
function boxed(el: Element): boolean {
  const tag = tagOf(el);
  if (ATOM.has(tag) || SKIP.has(tag) || isOurs(el) || keptWhole(el)) return false;
  const d = getComputedStyle(el).display;
  return d === "inline-block" || d === "inline-flex" || d === "inline-grid";
}

/** Whether a unit is a name rather than words: one token, not a capitalised word like a docs tree's "Overview",
 *  that is a file or folder in a tree view (a code browser's sidebar) or part of this page's path. */
export function isPlainName(u: Unit, text: string): boolean {
  const s = text.trim();
  if (/\s/.test(s) || /^\p{Lu}\p{Ll}+$/u.test(s)) return false;
  if (u.host.closest('[role="treeitem"]')) return true;
  if (isRefName(u.host, s)) return true;
  // Part of this page's own path: the folder or branch a code browser shows (".../tree/main/compiler").
  const here = segments(location.pathname);
  return here.length >= 3 && here.includes(s);
}

/** Words that say what a list or a control holds is Git branches or tags: "main branch", "Select a branch", a
 *  menu with the id "branches". */
const REF_WORDS = /\b(branch|branches|tag|tags|ref|refs)\b/i;

/**
 * Whether one token names a branch or tag: the label of the control it is in says so (GitHub's branch button,
 * labelled "main branch"), or it is the name at the start of an item in a branch or tag picker. The picker's own
 * tabs ("Branches", "Tags"), a "default" badge and other words in it are still translated.
 */
function isRefName(host: Element, s: string): boolean {
  const t = s.toLowerCase();
  const label = host.closest("[aria-label]")?.getAttribute("aria-label")?.trim().toLowerCase() ?? "";
  const words = label.split(/[\s:]+/).filter(Boolean);
  if (words.length === 2 && words.includes(t) && /^(branch|tag|ref)$/.test(words[0] === t ? words[1] : words[0])) return true;
  const item = host.closest('li, [role="option"], [role^="menuitem"]');
  if (!item || host.closest('[role="tablist"]')) return false;
  // The row's name comes first; a badge after it ("default") is a word like any other.
  const first = document.createTreeWalker(item, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent!.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) }).nextNode();
  if (!first || !host.contains(first)) return false;
  let depth = 0;
  for (let a: Element | null = host; a && depth < 14; a = a.parentElement, depth++) {
    const role = a.getAttribute("role") ?? "";
    if (!/^(menu|listbox|dialog|tabpanel|grid)$/.test(role)) continue;
    if (REF_WORDS.test(`${a.id.replace(/[-_]/g, " ")} ${a.getAttribute("aria-label") ?? ""}`)) return true;
  }
  return false;
}

/** Every unit under `root`, in document order. */
export function collect(root: Element, scan: Scan): Unit[] {
  const out: Unit[] = [];
  /** Boxed inline elements that were a run on their own, to look inside. */
  const boxes = new Set<Element>();
  const visit = (el: Element) => {
    if (skipped(el, scan)) return;
    if (el !== root && isInline(el) && !boxes.has(el)) return; // part of the parent's run
    if (el instanceof HTMLElement && el.hidden) return;
    const inside: Element[] = [];
    if (!drawsItself(el)) out.push(...runsOf(el, inside));
    for (const b of inside) boxes.add(b);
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
    if (ATOM.has(tag) || SKIP.has(tag) || keptWhole(n) || !n.textContent?.trim()) {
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

/**
 * Whether every word of a unit is inside something copied whole (names, code, atoms): a row of tag links has
 * nothing to translate. Such a unit is left alone rather than replaced by a copy of itself, which would hide the
 * page's own elements and the hover cards and menus the page hangs on them.
 */
export function onlyKept(nodes: Node[]): boolean {
  let words = false;
  const walk = (n: Node) => {
    if (words) return;
    if (isText(n)) {
      if (/\p{L}/u.test(n.data)) words = true;
      return;
    }
    if (!isEl(n) || isOurs(n)) return;
    const tag = tagOf(n);
    if (ATOM.has(tag) || SKIP.has(tag) || keptWhole(n)) return;
    n.childNodes.forEach(walk);
  };
  nodes.forEach(walk);
  return !words;
}

/** Form fields: a copy of one in a translation would look like it but do nothing, so they stay in the original. */
const FIELD = new Set(["INPUT", "SELECT", "TEXTAREA"]);
const FIELDS = 'input:not([type=hidden]), select, textarea, [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';

/** Whether a unit holds a form field the reader may fill in: its original then stays on screen. */
export const hasField = (nodes: Node[]) => nodes.some((n) => isEl(n) && (n.matches(FIELDS) || !!n.querySelector(FIELDS)));

/** Builds the translation's nodes from a service's HTML reply, re-using the original inline elements. */
export function rebuild(html: string, refs: Element[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const copy = (src: Node, into: Node) => {
    for (const n of Array.from(src.childNodes)) {
      if (isText(n)) into.appendChild(document.createTextNode(n.data));
      else if (isEl(n)) {
        const ref = n.hasAttribute("i") ? refs[Number(n.getAttribute("i"))] : undefined;
        if (ref && FIELD.has(tagOf(ref))) continue;
        if (ref && (ATOM.has(tagOf(ref)) || SKIP.has(tagOf(ref)) || keptWhole(ref) || !ref.textContent?.trim())) {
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
