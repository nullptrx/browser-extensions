/**
 * Runs on every page, so it is small and imports nothing. When the page is a JSON document it covers it
 * with the extension's viewer (viewer.html in a frame) and hands the text over; the page itself is left as
 * it was underneath, and comes back when the viewer is closed.
 */

/** Above this the browser's own plain view is the better choice. */
const MAX_CHARS = 30 * 1024 * 1024;
/** How long the viewer has to answer. A page whose policy blocks frames or scripts never answers. */
const READY_MS = 2500;

type Found = { text: string; kind: "json" | "jsonp" };

const JSON_TYPE = /^(application|text)\/([\w.-]+\+)?json$/i;
const MAYBE_TYPE = /^(text\/plain|(application|text)\/(x-)?javascript)$/i;
const JSONP = /^\s*(?:\/\*[\s\S]*?\*\/\s*)?[A-Za-z_$][\w$.]*\s*\(([\s\S]*)\)\s*;?\s*$/;

function strict(text: string): boolean {
  if (!/^\s*[[{]/.test(text)) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function find(): Found | null {
  const body = document.body;
  if (!body) return null;
  const type = document.contentType;
  const sure = JSON_TYPE.test(type);
  if (!sure && !MAYBE_TYPE.test(type)) return null;
  // A raw text document is a single <pre> (Chrome adds a box for its own "pretty-print" switch beside it).
  const pre = body.querySelector(":scope > pre");
  if (!pre) return null;
  for (const el of Array.from(body.children)) if (el !== pre && !el.classList.contains("json-formatter-container")) return null;
  const text = pre.textContent ?? "";
  if (!text.trim() || text.length > MAX_CHARS) return null;
  // A document that says it is JSON is shown even when it is broken: the viewer says where.
  if (sure) return { text, kind: "json" };
  if (strict(text)) return { text, kind: "json" };
  const call = JSONP.exec(text);
  if (call && strict(call[1])) return { text: call[1], kind: "jsonp" };
  return null;
}

function start(found: Found, backLabel: string) {
  const origin = new URL(chrome.runtime.getURL("")).origin;
  let frame: HTMLIFrameElement | null = null;
  let button: HTMLButtonElement | null = null;
  let timer = 0;
  const root = document.documentElement;
  const overflow = root.style.overflow;

  function close(offerBack: boolean) {
    clearTimeout(timer);
    frame?.remove();
    frame = null;
    root.style.overflow = overflow;
    if (offerBack) showButton();
  }

  function showButton() {
    if (button) return;
    button = document.createElement("button");
    button.type = "button";
    button.textContent = backLabel;
    button.style.cssText =
      "position:fixed;top:12px;right:12px;z-index:2147483647;font:13px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;" +
      "padding:9px 14px;border-radius:999px;border:1px solid rgba(128,128,128,.4);background:#111;color:#fff;cursor:pointer";
    button.addEventListener("click", () => {
      button?.remove();
      button = null;
      open();
    });
    document.body.appendChild(button);
  }

  function open() {
    frame = document.createElement("iframe");
    frame.src = chrome.runtime.getURL("viewer.html");
    frame.title = "JSON";
    frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;z-index:2147483647;background:Canvas;color-scheme:light dark";
    root.style.overflow = "hidden";
    root.appendChild(frame);
    // No answer: the page's policy stopped the frame. Leave the page as the browser shows it.
    timer = window.setTimeout(() => close(false), READY_MS);
  }

  window.addEventListener("message", (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== origin) return;
    const type = (e.data as { type?: string } | null)?.type;
    if (type === "toolbelt-viewer-ready") {
      clearTimeout(timer);
      frame.contentWindow?.postMessage({ type: "toolbelt-json", text: found.text, kind: found.kind, url: location.href }, origin);
    } else if (type === "toolbelt-viewer-close") {
      close((e.data as { back?: boolean }).back !== false);
    }
  });

  open();
}

(async () => {
  if (window.top !== window) return;
  const found = find();
  if (!found) return;
  let settings: { autoJson?: boolean; language?: string };
  try {
    settings = await chrome.storage.sync.get({ autoJson: true, language: "auto" });
  } catch {
    return;
  }
  if (settings.autoJson === false) return;
  const lang = settings.language === "auto" || !settings.language ? chrome.i18n.getUILanguage() : settings.language;
  start(found, lang.toLowerCase().startsWith("zh") ? "美化这个页面" : "Format this page");
})();
