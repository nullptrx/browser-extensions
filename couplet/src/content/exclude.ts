/**
 * Right-click "Don't translate this": the block under the click becomes a CSS selector in the site's own rule.
 * A short message says what was left out, outlines it, and offers a larger area and undo.
 */
import { addExclusion, removeExclusion, type Settings } from "../core/settings";
import type { Strings } from "../strings";
import { saveSettings } from "../store";
import { isInline, isOurs } from "./dom";
import { h, mount, type Mounted } from "./ui";

/** Class and id names that change between visits or say a passing state: never part of a selector. */
const STATE =
  /^(is-|has-)?(active|selected|open|opened|closed|hover|focus|focused|visible|hidden|show|shown|current|expanded|collapsed|loaded|loading|ready|disabled)$/i;
function steady(name: string): boolean {
  if (
    !name ||
    name.length > 40 ||
    STATE.test(name) ||
    name.startsWith("couplet")
  )
    return false;
  // CSS-in-JS and module hashes: css-1x2y3z, sc-bdVaJa, Header_title__a8Xk2, jsx-123456.
  if (
    /^(css|sc|jsx|emotion|svelte|styled|tw)-/.test(name) ||
    /\d{3,}/.test(name)
  )
    return false;
  return !name
    .split(/[-_]+/)
    .some((part) => part.length >= 4 && /\d/.test(part) && /[a-z]/i.test(part));
}

/** One element as a selector: its id if steady and unique, else its tag and up to three steady classes. */
function part(el: Element): string {
  if (
    el.id &&
    steady(el.id) &&
    document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1
  )
    return `#${CSS.escape(el.id)}`;
  const classes = Array.from(el.classList).filter(steady).slice(0, 3);
  return el.localName + classes.map((c) => `.${CSS.escape(c)}`).join("");
}

/** Whether a selector finds the element and at most `limit` elements in all. */
function fits(sel: string, el: Element, limit: number): boolean {
  try {
    const found = document.querySelectorAll(sel);
    return found.length <= limit && Array.from(found).includes(el);
  } catch {
    return false;
  }
}

/**
 * A selector for an element that should still find it on the site's other pages: classes and ids rather than
 * positions, with as few ancestors as it takes. An element with a class of its own may find others of its kind
 * (every comment's byline); one without finds only itself, so "a paragraph" never becomes "every paragraph".
 */
export function selectorFor(el: Element): string {
  const own = part(el);
  if (own.startsWith("#")) return own;
  const limit = own === el.localName ? 1 : 20;
  let sel = own;
  for (
    let a = el.parentElement, depth = 0;
    a && a !== document.body && a !== document.documentElement && depth < 6;
    a = a.parentElement, depth++
  ) {
    if (sel !== el.localName && fits(sel, el, limit)) return sel;
    const p = part(a);
    if (p === a.localName) continue; // nothing to tell it apart by
    sel = `${p} ${sel}`;
    if (p.startsWith("#")) break;
  }
  if (sel !== el.localName && fits(sel, el, limit)) return sel;
  // Its place under the nearest ancestor that has a name, or in the page.
  const path: string[] = [];
  for (
    let a: Element | null = el;
    a && a !== document.body && a !== document.documentElement;
    a = a.parentElement
  ) {
    const p = part(a);
    if (a !== el && p !== a.localName && fits([p, ...path].join(" > "), el, 1))
      return [p, ...path].join(" > ");
    const same = a.parentElement
      ? Array.from(a.parentElement.children).filter(
          (c) => c.localName === a!.localName,
        )
      : [];
    path.unshift(
      same.length > 1
        ? `${a.localName}:nth-of-type(${same.indexOf(a) + 1})`
        : a.localName,
    );
  }
  return ["body", ...path].join(" > ");
}

/** The block a right-click landed in: past inline elements and Couplet's own translation, to the original's box. */
export function blockAt(target: Element | null): Element | null {
  let el = target;
  // On a translation: its original's box.
  const t = el?.closest("couplet-t");
  if (t) el = t.parentElement;
  while (el && (el.localName.startsWith("couplet-") || isInline(el)))
    el = el.parentElement;
  if (
    !el ||
    el === document.body ||
    el === document.documentElement ||
    isOurs(el)
  )
    return null;
  return el;
}

/** The next larger block that is worth its own selector (not one with the same text). */
function larger(el: Element): Element | null {
  const text = (el.textContent ?? "").trim();
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement)
    if ((a.textContent ?? "").trim() !== text) return a;
  return null;
}

let open: Mounted | null = null;

/** Leaves the block out of translation on this site and says so, with "Larger area" and "Undo". */
export async function exclude(
  start: Element,
  settings: () => Settings,
  t: () => Strings,
) {
  let el = start;
  let sel = selectorFor(el);
  await saveSettings(addExclusion(settings(), location.href, sel));

  open?.remove();
  const m = mount(`
.t{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;font-size:13px;max-width:min(560px,92vw)}
.t code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px}
.t .btn{color:var(--accent);font-weight:500;white-space:nowrap}
.box{position:absolute;z-index:2147483646;pointer-events:none;border:2px dashed var(--accent);border-radius:4px;background:color-mix(in srgb,var(--accent) 8%,transparent)}`);
  open = m;
  const code = h("code");
  const msg = h("span", {}, t().excluded);
  const bigger = h(
    "button",
    { class: "btn", type: "button" },
    t().excludeLarger,
  );
  const undo = h("button", { class: "btn", type: "button" }, t().undo);
  const boxes = h("div");
  m.root.append(
    boxes,
    h("div", { class: "t card", role: "status" }, msg, code, bigger, undo),
  );

  const draw = () => {
    code.textContent = sel;
    code.title = sel;
    boxes.replaceChildren();
    let found: Element[] = [];
    try {
      found = Array.from(document.querySelectorAll(sel)).slice(0, 50);
    } catch {
      /* the selector is ours and valid */
    }
    for (const f of found) {
      const r = f.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const b = h("div", { class: "box" });
      Object.assign(b.style, {
        left: `${r.left + scrollX - 3}px`,
        top: `${r.top + scrollY - 3}px`,
        width: `${r.width + 6}px`,
        height: `${r.height + 6}px`,
      });
      boxes.append(b);
    }
    bigger.hidden = !larger(el);
  };
  draw();

  let timer = 0;
  const close = (ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      m.remove();
      if (open === m) open = null;
    }, ms);
  };
  close(7000);

  bigger.onclick = async () => {
    const up = larger(el);
    if (!up) return;
    const was = sel;
    el = up;
    sel = selectorFor(el);
    await saveSettings(
      addExclusion(
        removeExclusion(settings(), location.href, was),
        location.href,
        sel,
      ),
    );
    draw();
    close(7000);
  };
  undo.onclick = async () => {
    await saveSettings(removeExclusion(settings(), location.href, sel));
    boxes.replaceChildren();
    msg.textContent = t().excludeUndone;
    code.remove();
    bigger.remove();
    undo.remove();
    close(1600);
  };
}
