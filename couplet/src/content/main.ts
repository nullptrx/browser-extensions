/**
 * The content script, in every page and frame: page translation, hover, selection and input translation,
 * the floating button, images and video subtitles. Commands come from the popup, the context menu and the
 * keyboard shortcuts through the service worker.
 */
import { sameLanguage } from "../core/languages";
import { autoTranslate, matchesAny, modeFor, siteKey, type Mode, type Settings } from "../core/settings";
import type { Diagnosis, TabState, ToTab } from "../messages";
import { loadSettings, onSettings, saveSettings, uiLang } from "../store";
import { engineName, strings } from "../strings";
import { detectLanguage } from "../translator";
import { Ball } from "./ball";
import { unitAt } from "./dom";
import { blockAt, exclude } from "./exclude";
import { Images } from "./images";
import { InputTranslation } from "./input";
import { PageTranslator, type Progress } from "./page";
import { Selection } from "./selection";
import { Subtitles } from "./subtitles";
import { toast } from "./ui";

declare global {
  interface Window {
    __couplet?: boolean;
  }
}

async function main() {
  if (window.__couplet || !document.documentElement || (document.contentType !== "text/html" && !document.contentType.includes("xml"))) return;
  window.__couplet = true;

  let s: Settings = await loadSettings();
  const settings = () => s;
  const t = () => strings[uiLang(s)];
  let progress: Progress = { done: 0, pending: 0, failed: 0 };

  const page = new PageTranslator(
    settings,
    (p) => {
      progress = p;
      refresh();
    },
    t,
  );
  const images = new Images(settings, t);
  const subtitles = new Subtitles(settings, t, () => refresh());
  new Selection(settings, t);
  const input = new InputTranslation(settings, t);

  const top = window === window.top;
  const ball = new Ball(settings, t, {
    toggle: () => toggle(),
    whole: () => page.start(page.mode, true),
    toggleMode: () => setMode(page.mode === "bilingual" ? "translation" : "bilingual"),
    images: () => void images.all(),
    subtitles: () => (subtitles.available ? () => subtitles.download() : null),
    docs: () => chrome.runtime.sendMessage({ type: "openDocs" }),
    options: () => chrome.runtime.sendMessage({ type: "openOptions" }),
    hideHere: () => saveSettings({ ...s, ball: { ...s.ball, hiddenSites: [...s.ball.hiddenSites, siteKey(location.href)] } }),
  });
  ball.onMoved = (top) => saveSettings({ ...s, ball: { ...s.ball, top } });

  let icon = "";
  function refresh() {
    if (top) {
      const state = !page.active ? "idle" : page.busy ? "busy" : progress.failed ? "error" : "done";
      const dark = matchMedia("(prefers-color-scheme: dark)").matches;
      if (state + dark !== icon) {
        icon = state + dark;
        chrome.runtime.sendMessage({ type: "icon", state, dark }).catch(() => {});
      }
    }
    ball.update({
      on: page.active,
      busy: page.busy,
      translationOnly: page.mode === "translation",
      done: progress.done,
      pending: progress.pending,
      subtitles: subtitles.available,
      error: progress.failed
        ? progress.errorCode && progress.errorEngine
          ? `${t().pop.failed(progress.failed)} · ${t().errorTitle(progress.errorCode, engineName(s, t(), progress.errorEngine))}`
          : progress.error
        : undefined,
    });
  }

  function toggle(whole = false) {
    if (page.active) page.stop();
    else page.start(modeFor(s, location.href), whole);
    refresh();
  }

  function setMode(mode: Mode) {
    page.setMode(mode);
    // The choice becomes the default everywhere, and this site follows it again if it had its own (sites keep their
    // own only when set in the options). Only the top page saves: every frame gets the same message, and each would
    // write its own copy of the settings over the others.
    if (window.top === window) {
      const key = siteKey(location.href);
      const modeSites = { ...s.modeSites };
      if (key) delete modeSites[key];
      if (mode !== s.mode || Object.keys(modeSites).length !== Object.keys(s.modeSites).length) void saveSettings({ ...s, mode, modeSites });
    }
    refresh();
  }

  onSettings((next) => {
    const restyle = next.style !== s.style || next.color !== s.color || next.css !== s.css || JSON.stringify(next.rules) !== JSON.stringify(s.rules);
    const retarget = next.target !== s.target || next.engines.page !== s.engines.page || next.mainOnly !== s.mainOnly;
    const rules = JSON.stringify(next.rules) !== JSON.stringify(s.rules);
    s = next;
    ball.sync();
    if (restyle) page.restyle();
    if (rules && !retarget) page.applyRules();
    subtitles.restyle();
    if (retarget && page.active) {
      page.stop();
      page.start(modeFor(s, location.href));
    }
    refresh();
  });

  // Hover translation: hold the key over a paragraph.
  let mouse = { x: -1, y: -1 };
  document.addEventListener("mousemove", (e) => (mouse = { x: e.clientX, y: e.clientY }), { passive: true });
  document.addEventListener("keydown", (e) => {
    if (s.hoverKey === "off" || e.key !== s.hoverKey || e.repeat || mouse.x < 0) return;
    if ((e.target as HTMLElement)?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) return;
    const u = unitAt(mouse.x, mouse.y, { mainOnly: false, exclude: "" });
    if (u) page.translateOne(u);
  });

  // The element last right-clicked, for the context menu's "Don't translate this".
  let clicked: Element | null = null;
  document.addEventListener("contextmenu", (e) => (clicked = (e.composedPath()[0] as Element) ?? null), true);

  chrome.runtime.onMessage.addListener((m: ToTab, _sender, reply) => {
    switch (m.type) {
      case "toggle":
        // Frames follow the top page; each answers for itself.
        toggle(m.whole);
        break;
      case "translatePage":
        page.start(page.active ? page.mode : modeFor(s, location.href), !!m.whole);
        break;
      case "restore":
        page.stop();
        break;
      case "setMode":
        if (!page.active) page.start(m.mode);
        setMode(m.mode);
        break;
      case "toggleMode":
        if (!page.active) page.start("translation");
        else setMode(page.mode === "bilingual" ? "translation" : "bilingual");
        break;
      case "selection":
        if (m.text && (top || document.hasFocus())) new Selection(settings, t).open(m.text, getSelection()?.rangeCount ? getSelection()!.getRangeAt(0).getBoundingClientRect() : undefined);
        break;
      case "image":
        images.translateSrc(m.src);
        break;
      case "images":
        if (top) void images.all();
        break;
      case "retry":
        page.retry();
        break;
      case "exclude": {
        // Sent only to the frame that was right-clicked.
        const block = blockAt(clicked);
        if (block) void exclude(block, settings, t);
        else toast(t().excludeNothing);
        return;
      }
      case "diagnose": {
        if (!top) return;
        const d: Diagnosis = {
          url: location.origin + location.pathname,
          declaredLanguage: document.documentElement.lang || undefined,
          pageLanguage: page.pageLanguage,
          frames: window.frames.length,
          page: page.diagnose(),
        };
        reply(d);
        return;
      }
      case "state": {
        if (!top) return;
        const state: TabState = {
          translated: page.active,
          busy: page.busy,
          mode: page.mode,
          pageLanguage: page.pageLanguage,
          done: progress.done,
          pending: progress.pending,
          failed: progress.failed,
          error: progress.error,
          errorCode: progress.errorCode,
          errorEngine: progress.errorEngine,
          video: subtitles.available,
          images: Array.from(document.images).filter((i) => i.width >= s.images.minSize && i.height >= s.images.minSize).length,
        };
        reply(state);
        return;
      }
    }
    refresh();
  });

  // Alt+I (no browser shortcut needed): translate the focused text field.
  document.addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyI" && input.translateFocused()) e.preventDefault();
  }, true);

  ball.sync();
  refresh();

  // The page's language, then whether to translate it straight away.
  const declared = document.documentElement.lang || undefined;
  const sample = (document.body?.innerText ?? "").slice(0, 3000);
  page.pageLanguage = (sample.trim() ? await detectLanguage(sample) : undefined) ?? declared;
  if (autoTranslate(s, location.href, page.pageLanguage)) {
    // A page already in the target language isn't translated, unless the site is on the "always" list.
    if (!page.pageLanguage || !sameLanguage(page.pageLanguage, s.target) || matchesAny(location.href, s.alwaysSites)) {
      page.start(modeFor(s, location.href));
      refresh();
    }
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => void main(), { once: true });
else void main();
