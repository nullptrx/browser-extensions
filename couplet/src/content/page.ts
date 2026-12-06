/**
 * Translating a page: find the paragraphs, translate the ones near the screen as they come into view, put
 * each translation after its paragraph, and keep up with paragraphs the page adds or changes later.
 */
import { EngineError, type ErrorCode } from "../core/engines";
import { isAi, rulesFor, tuningOf, type EngineId, type Mode, type Settings } from "../core/settings";
import { batches, detectedIsTarget, inTarget, worthTranslating } from "../core/text";
import { engineName, type Strings } from "../strings";
import { detectLanguage, engineFor, keepsTags, translateTexts } from "../translator";
import { collect, hasField, isCodeToolbar, isOurs, isShort, isPlainName, laysOutAsBlocks, onlyKept, rebuild, serialise, textOf, type Scan, type Unit } from "./dom";
import { ensureStyle, pageCss, removeStyle } from "./styles";

interface Item {
  unit: Unit;
  /** The text when it was translated, to notice later edits. */
  text: string;
  el: HTMLElement;
  state: "waiting" | "queued" | "busy" | "done" | "error" | "skip";
  wrapper?: HTMLElement;
  /** In bilingual mode, the box that puts the translation under the original instead of beside it. */
  stack?: HTMLElement;
  /** A short label whose translation didn't fit beside it, so it goes underneath. */
  below?: boolean;
  /** A short label, shown on the same line as its translation. */
  short?: boolean;
}

export interface PageReport {
  active: boolean;
  whole: boolean;
  mode: Mode;
  mainOnly: boolean;
  /** Paragraphs found, by where they are: not yet on screen, sent, translated, failed, already in the target language. */
  states: Record<"waiting" | "queued" | "busy" | "done" | "error" | "skip", number>;
  /** Found but never sent: names, code toolbars, too short or no letters. */
  left: { names: number; code: number; short: number };
  /** The site rules' selectors and how many elements each finds here (-1: not a valid selector). */
  include: { selector: string; matches: number }[];
  exclude: { selector: string; matches: number }[];
  lastError?: string;
}

export interface Progress {
  done: number;
  pending: number;
  /** Paragraphs that failed, and the last failure: what went wrong and with which service. */
  failed: number;
  error?: string;
  errorCode?: ErrorCode;
  errorEngine?: EngineId;
}

export class PageTranslator {
  active = false;
  /** Goes up each time the page is put back, so requests still out when it was don't fill it in again. */
  private run = 0;
  mode: Mode = "bilingual";
  private items = new Map<Node, Item>();
  /** Every unit's first node → its item; hosts → their items. */
  private byHost = new WeakMap<Element, Item[]>();
  private queue: Item[] = [];
  private timer = 0;
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private rescan = new Set<Element>();
  private rescanTimer = 0;
  private whole = false;
  private running = 0;
  private lastError = "";
  private lastFail: { code: ErrorCode; engine: EngineId } | null = null;
  /** Units found but not sent, by why (for the diagnostics). */
  private left = { names: new Set<Node>(), code: new Set<Node>(), short: new Set<Node>() };
  pageLanguage: string | undefined;

  constructor(
    private settings: () => Settings,
    private onProgress: (p: Progress) => void,
    private t: () => Strings,
  ) {}

  private scan(): Scan {
    const s = this.settings();
    const rules = rulesFor(s, location.href);
    const exclude = rules
      .flatMap((r) => r.exclude.split("\n"))
      .map((x) => x.trim())
      .filter(Boolean)
      .join(",");
    return { mainOnly: s.mainOnly && !this.whole, exclude };
  }

  private roots(): Element[] {
    const s = this.settings();
    const include = rulesFor(s, location.href)
      .flatMap((r) => r.include.split("\n"))
      .map((x) => x.trim())
      .filter(Boolean);
    if (include.length && !this.whole) {
      try {
        const found = Array.from(document.querySelectorAll(include.join(",")));
        if (found.length) return found;
      } catch {
        /* bad selector: fall back to the body */
      }
    }
    return [document.body];
  }

  private css() {
    const s = this.settings();
    const extra = [s.css, ...rulesFor(s, location.href).map((r) => r.css)].filter(Boolean).join("\n");
    ensureStyle("couplet-page", pageCss(s.style, s.color, extra));
  }

  start(mode: Mode, whole = false) {
    this.mode = mode;
    if (this.active && whole === this.whole) return this.applyMode();
    if (this.active) this.stop();
    this.active = true;
    this.whole = whole;
    this.lastError = "";
    this.lastFail = null;
    this.left = { names: new Set(), code: new Set(), short: new Set() };
    this.css();
    this.io = new IntersectionObserver((entries) => this.onVisible(entries), { rootMargin: "120% 0px 120% 0px" });
    this.mo = new MutationObserver((records) => this.onMutations(records));
    this.mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    for (const root of this.roots()) this.add(collect(root, this.scan()));
    // The page title (shown in the tab) is translated too, after the page itself.
    this.report();
  }

  /** Puts the page back as it was. */
  stop() {
    this.active = false;
    this.run++;
    this.io?.disconnect();
    this.mo?.disconnect();
    this.io = this.mo = null;
    clearTimeout(this.timer);
    clearTimeout(this.rescanTimer);
    for (const it of this.items.values()) this.remove(it);
    this.items.clear();
    this.byHost = new WeakMap();
    this.queue = [];
    removeStyle("couplet-page");
    this.report();
  }

  restyle() {
    if (this.active) this.css();
  }

  /**
   * The site's rules changed (a right-click "Don't translate this", its undo, or the options): drop translations
   * now left out, and find what is no longer left out.
   */
  applyRules() {
    if (!this.active) return;
    const scan = this.scan();
    for (const [key, it] of this.items) {
      let out = false;
      try {
        out = !!scan.exclude && !!(it.unit.host as Element).closest(scan.exclude);
      } catch {
        /* a bad selector in the user's rules is ignored */
      }
      if (!out) continue;
      this.remove(it);
      it.state = "skip";
      this.items.delete(key);
      this.queue = this.queue.filter((q) => q !== it);
    }
    for (const root of this.roots()) this.add(collect(root, scan));
    for (const it of this.items.values()) if (it.state === "waiting") this.io?.observe(it.unit.host);
    this.report();
  }

  /** What the popup's "Copy diagnostics" says about this page. */
  diagnose(): PageReport {
    const s = this.settings();
    const rules = rulesFor(s, location.href);
    const states: Record<Item["state"], number> = { waiting: 0, queued: 0, busy: 0, done: 0, error: 0, skip: 0 };
    for (const it of this.items.values()) states[it.state]++;
    const selectors = (k: "include" | "exclude") =>
      rules
        .flatMap((r) => r[k].split("\n"))
        .map((x) => x.trim())
        .filter(Boolean)
        .map((selector) => {
          try {
            return { selector, matches: document.querySelectorAll(selector).length };
          } catch {
            return { selector, matches: -1 };
          }
        });
    return {
      active: this.active,
      whole: this.whole,
      mode: this.mode,
      mainOnly: s.mainOnly && !this.whole,
      states,
      // Counted once each however often the page is scanned again; nodes since removed aren't counted.
      left: { names: live(this.left.names), code: live(this.left.code), short: live(this.left.short) },
      include: selectors("include"),
      exclude: selectors("exclude"),
      lastError: this.lastError || undefined,
    };
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.applyMode();
  }

  private applyMode() {
    for (const it of this.items.values()) if (it.state === "done") this.show(it);
    this.report();
  }

  private add(units: Unit[]) {
    for (const u of units) {
      const key = u.nodes[0];
      if (this.items.has(key)) continue;
      const text = textOf(u);
      if (!worthTranslating(text)) {
        this.left.short.add(key);
        continue;
      }
      if (isPlainName(u, text) || onlyKept(u.nodes)) {
        this.left.names.add(key);
        continue;
      }
      if (isCodeToolbar(u, text)) {
        this.left.code.add(key);
        continue;
      }
      const el = document.createElement("couplet-t");
      el.setAttribute("translate", "no");
      const it: Item = { unit: u, text, el, state: "waiting" };
      this.items.set(key, it);
      const list = this.byHost.get(u.host) ?? [];
      list.push(it);
      this.byHost.set(u.host, list);
      this.io?.observe(u.host);
    }
  }

  private onVisible(entries: IntersectionObserverEntry[]) {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      this.io?.unobserve(e.target);
      for (const it of this.byHost.get(e.target) ?? []) if (it.state === "waiting") this.enqueue(it);
    }
  }

  /** Translates one unit now (hover translation), whether or not the page is being translated. */
  translateOne(u: Unit): boolean {
    const key = u.nodes[0];
    const existing = this.items.get(key);
    if (existing) {
      // Hovering again over a hover translation hides it.
      if (!this.active && existing.state === "done") {
        this.remove(existing);
        this.items.delete(key);
        return false;
      }
      return true;
    }
    this.css();
    this.add([u]);
    const it = this.items.get(key);
    if (it) this.enqueue(it, true);
    return true;
  }

  private enqueue(it: Item, now = false) {
    it.state = "queued";
    this.placeholder(it);
    this.queue.push(it);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), now ? 0 : 60);
    this.report();
  }

  private placeholder(it: Item) {
    it.el.className = "couplet-wait";
    it.el.replaceChildren(Object.assign(document.createElement("span"), { className: "couplet-body" }));
    it.el.firstElementChild!.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
    this.place(it);
  }

  /** Puts the translation element after the unit's last node (inside the host). */
  private place(it: Item) {
    const last = it.unit.nodes[it.unit.nodes.length - 1];
    if (!last.parentNode || it.stack) return;
    if (it.el.previousSibling !== last && it.el.parentNode !== it.wrapper) last.parentNode.insertBefore(it.el, last.nextSibling);
  }

  private async flush() {
    const s = this.settings();
    // What's on screen goes first, then what's nearest to it (the queue also holds what's just off screen).
    const away = new Map(
      this.queue.map((it) => {
        const r = (it.unit.host as Element).getBoundingClientRect();
        return [it, r.bottom < 0 ? -r.bottom : Math.max(0, r.top - innerHeight)];
      }),
    );
    this.queue.sort((a, b) => away.get(a)! - away.get(b)!);
    const batch = this.queue.splice(0, 60);
    if (!batch.length) return;
    if (this.queue.length) this.timer = window.setTimeout(() => this.flush(), 0);

    // Leave out paragraphs already in the target language.
    const run = this.run;
    const keep: Item[] = [];
    for (const it of batch) {
      if (!it.el.isConnected && !it.unit.nodes[0].isConnected) continue;
      let already = inTarget(it.text, s.target);
      if (already === undefined) {
        if (this.pageLanguage && it.text.length < 60) already = detectedIsTarget(this.pageLanguage, s.target);
        else already = detectedIsTarget(await detectLanguage(it.text), s.target);
      }
      if (already) {
        it.state = "skip";
        it.el.remove();
      } else keep.push(it);
    }
    if (run !== this.run) return;
    if (!keep.length) return this.report();

    const rich = keepsTags(s, { feature: "page" });
    const parts = keep.map((it) => serialise(it.unit.nodes));
    keep.forEach((it) => (it.state = "busy"));
    this.report();
    // An AI service answers a request all at once, so each batch (as big as the service's settings allow) goes as
    // its own request and shows as soon as it's back, rather than all of them waiting for the slowest.
    const all = keep.map((_, i) => i);
    let groups = [all];
    const engine = engineFor(s, { feature: "page" });
    if (isAi(engine)) {
      const t = tuningOf(s.config, engine);
      groups = batches(all, (i) => (rich ? parts[i].html : parts[i].text).length, t.chars, t.items);
    }
    await Promise.all(groups.map((g) => this.send(s, rich, g.map((i) => keep[i]), g.map((i) => parts[i]))));
  }

  /** Translates one batch of a page and puts the translations (or what went wrong) in place. */
  private async send(s: Settings, rich: boolean, keep: Item[], parts: ReturnType<typeof serialise>[]) {
    // The first request out tells the button and the toolbar icon that translating has started.
    if (this.running++ === 0) this.report();
    const run = this.run;
    try {
      const out = await translateTexts(s, {
        feature: "page",
        texts: parts.map((p) => (rich ? p.html : p.text)),
        from: s.source,
        to: s.target,
        html: rich,
        kind: "page",
        title: document.title,
      });
      if (run !== this.run) return;
      keep.forEach((it, i) => {
        const t = out[i] ?? "";
        it.el.className = "";
        const body = document.createElement("span");
        body.className = "couplet-body";
        if (rich) body.append(rebuild(t, parts[i].refs));
        else body.textContent = t;
        it.el.replaceChildren(body);
        if (!t.trim() || t.trim() === parts[i].text) {
          it.state = "skip";
          it.el.remove();
          return;
        }
        it.short = isShort(it.unit, parts[i].text);
        it.el.lang = s.target;
        it.state = "done";
        this.show(it);
      });
      this.lastError = "";
      this.lastFail = null;
    } catch (e) {
      if (run !== this.run) return;
      const msg = e instanceof EngineError ? `${e.code}: ${e.message}` : String(e);
      this.lastError = msg;
      const code: ErrorCode = e instanceof EngineError ? e.code : "network";
      const engine = engineFor(s, { feature: "page" });
      this.lastFail = { code, engine };
      // Said where it happened: what went wrong, and the one thing to do about it.
      const t = this.t();
      const fix = code === "setup" || code === "key";
      // After an update the page's copy of Couplet can't reach it: refreshing the page is the way back.
      const refresh = code === "outdated";
      const action = fix ? t.pop.fixKey : refresh ? t.pop.refresh : t.pop.retry;
      for (const it of keep) {
        it.state = "error";
        // A paragraph gets the message written out; a menu item, tab, button or label gets a small mark (the
        // message in its tooltip), so a failed request doesn't push the page around.
        const small = it.text.length < 80 || !!(it.unit.host as Element).closest("button, a, nav, header, [role=tab], [role=menuitem], [role=navigation]");
        it.el.className = small ? "couplet-error couplet-mark" : "couplet-error";
        const body = document.createElement("span");
        body.className = "couplet-body";
        const title = t.notTranslated(t.errorTitle(code, engineName(s, t, engine)));
        body.title = small ? `${title}\n${action}\n\n${msg}` : msg;
        const act = document.createElement("u");
        act.textContent = small ? (fix ? "!" : "↻") : action;
        act.setAttribute("aria-label", `${title} · ${action}`);
        act.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (refresh) location.reload();
          else if (fix) chrome.runtime.sendMessage({ type: "openOptions", hash: "services" });
          else for (const x of keep) if (x.state === "error") this.enqueue(x, true);
        };
        if (small) body.append(act);
        else body.append(title, act);
        it.el.replaceChildren(body);
      }
    } finally {
      this.running--;
      this.report();
    }
  }

  /** Shows a translated unit in the current mode. */
  private show(it: Item) {
    // A form field can't be moved into the translation (a copy would do nothing), so where there is one the
    // original stays on screen, with its translation beside it as in bilingual mode.
    const only = this.mode === "translation" && this.active && !hasField(it.unit.nodes);
    if (only) this.unstack(it);
    this.place(it);
    const u = it.unit;
    const host = u.host as HTMLElement;
    // In a flex or grid container each piece of the original is laid out on its own (with the container's gaps),
    // so the translation's pieces take their places directly instead of sitting in one box.
    const flat = only && laysOutAsBlocks(host);
    it.el.classList.toggle("couplet-inline", !!it.short && !only && !it.below && !it.stack);
    // Elsewhere a translation that replaces part of a block flows in its place, like the words it replaces.
    it.el.classList.toggle("couplet-swap", only && !u.whole && !flat);
    it.el.classList.toggle("couplet-flat", flat);
    if (u.whole && !flat) {
      if (it.wrapper) this.unwrap(it);
      if (only && !host.classList.contains("couplet-hide")) {
        const cs = getComputedStyle(host);
        const kept = FROZEN.map((p): [string, string, string] => [p, host.style.getPropertyValue(p), host.style.getPropertyPriority(p)]);
        hadAttrs.set(host, { cls: host.getAttribute("class"), style: host.getAttribute("style"), css: host.style.cssText, kept });
        host.style.setProperty("--couplet-fs", cs.fontSize);
        host.style.setProperty("--couplet-lh", cs.lineHeight);
        // The original is hidden with font-size 0, which would also shrink anything sized in em (a button's
        // padding, a paragraph's margins, a title capped at 30em); keep those at their size now.
        for (const p of FROZEN) host.style.setProperty(p, cs.getPropertyValue(p), "important");
        host.classList.add("couplet-hide");
      } else if (!only) {
        unhide(host);
        this.fit(it);
      }
      return;
    }
    // Otherwise hide the original by wrapping its nodes.
    if (only && !it.wrapper) {
      unhide(host);
      const w = document.createElement("couplet-o");
      w.className = "couplet-off";
      u.nodes[0].parentNode?.insertBefore(w, u.nodes[0]);
      for (const n of u.nodes) w.appendChild(n);
      it.wrapper = w;
      w.after(it.el);
    } else if (!only) {
      if (it.wrapper) this.unwrap(it);
      this.fit(it);
    }
  }

  /**
   * In bilingual mode a translation beside its original makes a flex or grid row wider, which can push the row's
   * other pieces (a badge after "Data center network") onto a new line or out of the box. When it does, the
   * translation goes under the original instead, in the same place in the row.
   */
  private fit(it: Item) {
    if (it.stack || it.state !== "done") return;
    const host = it.unit.host as HTMLElement;
    const rows = [host, host.parentElement].filter((r): r is HTMLElement => !!r && isRow(r));
    if (!rows.length) return;
    const was = it.el.getAttribute("style");
    it.el.style.display = "none";
    const before = rows.map(fits);
    if (was === null) it.el.removeAttribute("style");
    else it.el.setAttribute("style", was);
    if (rows.every((r, i) => !before[i] || fits(r))) return;
    if (!laysOutAsBlocks(host)) {
      // A cell of the row: its translation goes under it, inside the cell.
      it.below = true;
      it.el.classList.remove("couplet-inline");
      return;
    }
    // The row itself: the original's pieces and the translation's become two lines in one piece of the row, each
    // laid out with the row's own gaps and alignment.
    const cs = getComputedStyle(host);
    const stack = document.createElement("couplet-o");
    stack.className = "couplet-stack";
    stack.style.setProperty("--couplet-gap", cs.columnGap === "normal" ? "0px" : cs.columnGap);
    stack.style.setProperty("--couplet-align", cs.alignItems);
    const line = document.createElement("couplet-o");
    line.className = "couplet-line";
    const nodes = it.unit.nodes;
    nodes[0].parentNode!.insertBefore(stack, nodes[0]);
    for (const n of nodes) line.appendChild(n);
    it.el.classList.remove("couplet-inline");
    it.el.classList.add("couplet-line");
    stack.append(line, it.el);
    it.stack = stack;
  }

  private unstack(it: Item) {
    const s = it.stack;
    if (!s) return;
    it.el.classList.remove("couplet-line");
    it.el.remove();
    s.replaceWith(...Array.from((s.firstElementChild as HTMLElement).childNodes));
    it.stack = undefined;
  }

  private unwrap(it: Item) {
    const w = it.wrapper;
    if (!w) return;
    w.replaceWith(...Array.from(w.childNodes));
    it.wrapper = undefined;
  }

  private remove(it: Item) {
    this.unstack(it);
    this.unwrap(it);
    it.el.remove();
    unhide(it.unit.host as HTMLElement);
  }

  // -------------------------------------------------------------------------------------------------------
  // Pages that change

  private onMutations(records: MutationRecord[]) {
    for (const r of records) {
      const target = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
      if (!target || isOurs(target) || target.closest("couplet-t, couplet-ui, [data-couplet-ui]")) continue;
      if (r.type === "childList") {
        // Our own insertions and removals.
        if ([...Array.from(r.addedNodes), ...Array.from(r.removedNodes)].every((n) => n.nodeType === 1 && isOurs(n as Element))) continue;
        if ([...Array.from(r.addedNodes)].every((n) => n.nodeType === 1 && (n as Element).tagName === "COUPLET-O")) continue;
      }
      this.rescan.add(target);
    }
    if (this.rescan.size) {
      clearTimeout(this.rescanTimer);
      this.rescanTimer = window.setTimeout(() => this.doRescan(), 250);
    }
  }

  private doRescan() {
    if (!this.active) return;
    const roots = Array.from(this.rescan).filter((el) => el.isConnected);
    this.rescan.clear();
    // Drop translations whose paragraph changed or went away; the scan below translates them again.
    for (const [key, it] of this.items) {
      if (!key.isConnected) {
        it.el.remove();
        this.items.delete(key);
        continue;
      }
      if ((it.state === "done" || it.state === "skip") && roots.some((r) => r.contains(key)) && textOf(it.unit) !== it.text) {
        this.remove(it);
        this.items.delete(key);
      }
    }
    // Scan the outermost changed elements, inside the parts of the page that are being translated.
    const top = roots.filter((r) => !roots.some((o) => o !== r && o.contains(r)));
    const inside = this.roots();
    const scan = this.scan();
    for (const r of top) {
      const root = inside.some((i) => i.contains(r)) ? r : inside.find((i) => r.contains(i));
      if (!root) continue;
      // Re-scan from the nearest block so a changed run is found again.
      this.add(collect(root === r ? r.closest("p, li, div, td, section, article, main, body, h1, h2, h3, h4, h5, h6, dd, dt, blockquote") ?? r : root, scan));
    }
    // Items added inside elements already on screen won't get an intersection event of their own.
    for (const it of this.items.values()) if (it.state === "waiting") this.io?.observe(it.unit.host);
    this.report();
  }

  private report() {
    let done = 0;
    let pending = 0;
    let failed = 0;
    for (const it of this.items.values()) {
      if (it.state === "done") done++;
      else if (it.state === "queued" || it.state === "busy") pending++;
      else if (it.state === "error") failed++;
    }
    const f = failed ? this.lastFail : null;
    this.onProgress({ done, pending, failed, error: failed ? this.lastError || undefined : undefined, errorCode: f?.code, errorEngine: f?.engine });
  }

  /** Tries the failed paragraphs again (the popup's "Retry"). */
  retry() {
    for (const it of this.items.values()) if (it.state === "error") this.enqueue(it, true);
  }

  /** Translating the page: requests still out after it's put back don't count (their answers are dropped). */
  get busy() {
    return this.active && (this.running > 0 || this.queue.length > 0);
  }
}

const live = (nodes: Set<Node>) => Array.from(nodes).filter((n) => n.isConnected).length;

/** The class and style attributes a block had before translation-only mode hid it. */
/** A flex row or a grid: a container whose pieces sit side by side and can be pushed around. */
function isRow(el: HTMLElement): boolean {
  if (!laysOutAsBlocks(el)) return false;
  const cs = getComputedStyle(el);
  return cs.display.includes("grid") || !cs.flexDirection.startsWith("column");
}

/** Whether a row's pieces are all on one line and inside the row. */
function fits(row: HTMLElement): boolean {
  if (row.scrollWidth > row.clientWidth + 1) return false;
  if (getComputedStyle(row).display.includes("grid")) return true;
  const rects = Array.from(row.children)
    .map((c) => c.getBoundingClientRect())
    .filter((r) => r.width || r.height);
  return !rects.length || rects.every((r) => r.top < rects[0].bottom - 1);
}

/** A hidden host's class and style attributes as the page wrote them, and its style as the browser reads it. */
const hadAttrs = new WeakMap<HTMLElement, { cls: string | null; style: string | null; css: string; kept: [string, string, string][] }>();

/** Box properties often sized in em, held at their size while a host's text is hidden with font-size 0. */
const FROZEN = ["padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top", "margin-bottom", "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "column-gap", "row-gap", "min-height", "min-width", "max-height", "max-width"];

/** Undoes translation-only hiding, leaving the attributes exactly as they were. */
function unhide(host: HTMLElement) {
  const was = hadAttrs.get(host);
  if (!was || !host.classList?.contains("couplet-hide")) return;
  host.classList.remove("couplet-hide");
  host.style.removeProperty("--couplet-fs");
  host.style.removeProperty("--couplet-lh");
  for (const [p, v, prio] of was.kept) {
    if (v) host.style.setProperty(p, v, prio);
    else host.style.removeProperty(p);
  }
  // Drop attributes that only exist because we added to them.
  if (was.cls === null && !host.getAttribute("class")) host.removeAttribute("class");
  if (was.style === null && !host.getAttribute("style")) host.removeAttribute("style");
  // Touching the style rewrites the attribute in the browser's own spelling; put the page's back if nothing else changed.
  else if (was.style !== null && host.style.cssText === was.css) host.setAttribute("style", was.style);
  hadAttrs.delete(host);
}
