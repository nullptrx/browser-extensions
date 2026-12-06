/**
 * Couplet's own controls on a page (the floating button, the selection bubble, image buttons). Each lives in a
 * shadow root so the page's CSS can't reach in and Couplet's can't leak out.
 */
import { EngineError } from "../core/engines";
import { AUTO } from "../core/languages";
import { bestVoice, scriptLanguage } from "../core/voices";
import { detectLanguage } from "../translator";
import type { Strings } from "../strings";
import { ensureStyle } from "./styles";

/** What to say when something couldn't be translated: after an update, to refresh the page; else the error. */
export const failText = (t: Strings, e: unknown) =>
  e instanceof EngineError && e.code === "outdated" ? t.errorTitle("outdated", "") : `${t.failed} ${String((e as Error)?.message ?? e)}`;

export const UI_CSS = `
:host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",Roboto,sans-serif;font-size:12.5px;line-height:1.5;color:#1f2023;
  --bg:#ffffff;--fg:#1f2023;--muted:#5f6368;--faint:#9aa0a6;--line:#e3e5e8;--soft:rgba(31,32,35,.045);--accent:#2f7cf6;--red:#d93025;
  --shadow:0 0 0 1px var(--line),0 10px 28px -8px rgba(0,0,0,.28);}
@media (prefers-color-scheme: dark){:host{color:#e3e4e6;--bg:#22252a;--fg:#e3e4e6;--muted:#a8acb3;--faint:#7c818a;--line:#30333a;--soft:rgba(227,228,230,.07);--accent:#5b9ef2;--red:#f28b82;
  --shadow:0 0 0 1px var(--line),0 12px 32px -8px rgba(0,0,0,.6);}}
*{box-sizing:border-box}
[hidden]{display:none!important}
button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}
.card{background:var(--bg);color:var(--fg);border-radius:12px;box-shadow:var(--shadow)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;min-width:26px;padding:0 6px;border-radius:6px;color:var(--muted);font-size:12px}
.btn:hover{background:var(--soft);color:var(--fg)}
.muted{color:var(--muted)}
.row{display:flex;align-items:center;gap:4px}
select{font:inherit;font-size:12px;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:2px 4px}
.spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--line);border-top-color:var(--accent);animation:spin .8s linear infinite;display:inline-block}
@keyframes spin{to{transform:rotate(360deg)}}
`;

export interface Mounted {
  host: HTMLElement;
  root: ShadowRoot;
  remove(): void;
}

/** A fresh element in the page with its own shadow root and Couplet's base styles. */
export function mount(css: string, where: Element = document.documentElement): Mounted {
  const host = document.createElement("couplet-ui");
  host.setAttribute("data-couplet-ui", "");
  host.setAttribute("translate", "no");
  const root = host.attachShadow({ mode: "open" });
  ensureStyle("base", UI_CSS + css, root);
  where.appendChild(host);
  return { host, root, remove: () => host.remove() };
}

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else el.setAttribute(k, v);
  }
  for (const k of kids) if (k !== null && k !== undefined && k !== false) el.append(k);
  return el;
};

/**
 * Couplet's mark in one colour (currentColor): the coin with two lines cut out, the upper one right through,
 * the lower one halfway. The cuts are painted in the colour behind it (--bg), so it sits on a card.
 */
export const LOGO = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><g stroke="var(--bg)" stroke-width="1.9" stroke-linecap="round"><path d="M4.7 6.1h6.6"/><path d="M4.7 9.9h4.4" opacity=".52"/></g></svg>`;

export const ICON = {
  pin: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M8 3h8l-1 6 3 3v2H6v-2l3-3z"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>`,
  speak: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  image: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>`,
  doc: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>`,
  swap: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg>`,
  hide: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.6 6.6C4.4 8.1 3 12 3 12s4 6 9 6a8.6 8.6 0 0 0 4-.9"/></svg>`,
  sub: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 13h4M13 13h4M7 16h7"/></svg>`,
  whole: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4zM4 9h16M9 9v11"/></svg>`,
};

export function svg(markup: string): Element {
  const t = document.createElement("template");
  t.innerHTML = markup;
  return t.content.firstElementChild!;
}

/** A short message near the bottom of the window. */
export function toast(text: string, ms = 2600) {
  const m = mount(`.t{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;padding:9px 14px;font-size:13px;max-width:min(520px,90vw)}`);
  m.root.append(h("div", { class: "t card" }, text));
  setTimeout(() => m.remove(), ms);
  return m;
}

/** The browser's voices; it lists them only after a moment the first time, so wait for that (not for ever). */
function voices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      speechSynthesis.removeEventListener("voiceschanged", done);
      resolve(speechSynthesis.getVoices());
    };
    speechSynthesis.addEventListener("voiceschanged", done);
    setTimeout(done, 1000);
  });
}

/** Reads text aloud in the best voice the computer has for `lang` (see core/voices). */
export async function speak(text: string, lang: string, rate: number) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = rate;
  const voice = bestVoice(await voices(), lang, navigator.languages);
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

/** The language of text to read out: its script, else the source language set, else a detector, else the page's. */
export async function speechLanguage(text: string, source: string): Promise<string> {
  return (
    scriptLanguage(text) ??
    (source && source !== AUTO ? source : undefined) ??
    (await detectLanguage(text).then((l) => (l === "und" ? undefined : l))) ??
    document.documentElement.lang
  );
}
