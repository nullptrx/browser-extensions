/**
 * Bilingual video subtitles.
 *
 * YouTube: the player's own caption data (passed on by youtube-hook.js) is translated in full when it
 * arrives, and Couplet draws both lines over the video in place of YouTube's captions.
 *
 * Other sites: any <video> whose subtitles come as a text track (<track>, or tracks a player adds) gets the
 * same treatment from the track's cues. Players that draw captions as page text (Netflix, meetings) are
 * covered by page translation instead, which follows text that changes.
 */
import { cueAt, fromYouTube, writeSrt, type Cue } from "../core/subtitles";
import type { Settings } from "../core/settings";
import type { Strings } from "../strings";
import { translateTexts } from "../translator";
import { subtitleLook, type VideoLook } from "../core/subtitleLook";
import { ensureStyle } from "./styles";
import { h, toast } from "./ui";

// The --v-* variables hold what was read from the video's own captions (see matchVideo); without them, Couplet's style.
const CSS = (sub: Settings["subtitles"], look = subtitleLook(sub), size = sub.size) => `
.couplet-subs{position:absolute;left:0;right:0;bottom:9%;z-index:60;display:flex;flex-direction:column;align-items:center;gap:2px;pointer-events:none;text-align:center;font-family:var(--v-font,${look.font})}
.couplet-subs span{display:inline-block;max-width:86%;padding:1px 8px;border-radius:4px;background:var(--v-bg,${look.background});text-shadow:var(--v-shadow,${look.shadow});color:var(--v-color,#fff);font-weight:var(--v-weight,${look.weight});line-height:1.35;white-space:pre-wrap;font-size:calc(${size / 100} * var(--v-size,clamp(14px,2.3vw,30px)))}
.couplet-subs .tr{color:${look.color}}
.couplet-subs .wait{opacity:.6;font-weight:400;font-size:calc(${size / 100} * 13px)}
.ytp-autohide .couplet-subs{bottom:4%}
.couplet-subs-on .ytp-caption-window-container{display:none!important}
`;

interface Track {
  cues: Cue[];
  translations: string[];
  lang: string;
  video: HTMLVideoElement;
  box: HTMLElement;
  title: string;
  /** What was read from the video's own captions, if anything. */
  look?: VideoLook;
}

/** The look of a caption element the player draws itself, or nothing if it isn't showing text. */
function lookOf(el: Element | null | undefined): VideoLook | undefined {
  if (!el?.textContent?.trim()) return undefined;
  const cs = getComputedStyle(el);
  return { font: cs.fontFamily, color: cs.color, background: cs.backgroundColor, shadow: cs.textShadow, weight: cs.fontWeight, size: cs.fontSize };
}

const youTubeLook = (player: Element | null) => lookOf(player?.querySelector(".ytp-caption-segment"));

/**
 * Another site's captions: those its player draws (Video.js, JW Player, Plyr, Shaka), else what the site's own
 * style sheets give the browser's captions (::cue). The browser's plain default isn't the site's style, so it
 * gives nothing and Couplet's style is used.
 */
function playerLook(video: HTMLVideoElement): VideoLook | undefined {
  const root = video.closest(".video-js, .jwplayer, .plyr, .shaka-video-container") ?? video.parentElement;
  const drawn = lookOf(root?.querySelector(".vjs-text-track-cue div, .vjs-text-track-cue, .jw-text-track-cue, .plyr__caption, .shaka-text-container span"));
  if (drawn) return drawn;
  const look: VideoLook = {};
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules; // Style sheets from other sites can't be read.
    } catch {
      continue;
    }
    for (const r of Array.from(rules)) {
      if (!(r instanceof CSSStyleRule) || !/::cue(?!-)/.test(r.selectorText)) continue;
      const st = r.style;
      if (st.fontFamily) look.font = st.fontFamily;
      if (st.color) look.color = st.color;
      if (st.backgroundColor) look.background = st.backgroundColor;
      if (st.textShadow) look.shadow = st.textShadow;
      if (st.fontWeight) look.weight = st.fontWeight;
      if (/^[\d.]+px$/.test(st.fontSize)) look.size = st.fontSize;
    }
  }
  return Object.keys(look).length ? look : undefined;
}

export class Subtitles {
  private yt: Track | null = null;
  private others = new Map<HTMLVideoElement, Track>();
  private lastYtUrl = "";
  private raf = 0;
  private autoClicked = new Set<string>();

  constructor(
    private settings: () => Settings,
    private t: () => Strings,
    private changed: () => void,
  ) {
    const s = settings();
    if (location.hostname.endsWith("youtube.com")) {
      window.addEventListener("message", (e) => {
        if (e.source !== window || e.data?.source !== "couplet-captions") return;
        void this.onYouTube(e.data.url, e.data.text);
      });
      document.addEventListener("yt-navigate-finish", () => this.resetYouTube());
      setInterval(() => this.autoEnable(), 1500);
    }
    void s;
    setInterval(() => this.scanVideos(), 2000);
  }

  get available() {
    return !!this.yt?.translations.length || [...this.others.values()].some((t) => t.translations.length);
  }

  private style() {
    ensureStyle("couplet-subs", CSS(this.settings().subtitles));
  }

  // ------------------------------------------------------------------------------------------- YouTube

  private resetYouTube() {
    this.yt?.box.remove();
    this.yt = null;
    this.lastYtUrl = "";
    document.querySelector(".html5-video-player")?.classList.remove("couplet-subs-on");
    this.changed();
  }

  /** Turns YouTube's captions on once per video so there is something to translate. */
  private autoEnable() {
    const s = this.settings();
    if (!s.subtitles.enabled || !s.subtitles.youtube) return;
    const id = new URLSearchParams(location.search).get("v") ?? location.pathname;
    if (this.autoClicked.has(id)) return;
    const btn = document.querySelector<HTMLButtonElement>(".ytp-subtitles-button");
    if (!btn || btn.offsetParent === null || btn.getAttribute("aria-disabled") === "true") return;
    this.autoClicked.add(id);
    if (btn.getAttribute("aria-pressed") === "false") btn.click();
  }

  private async onYouTube(url: string, text: string) {
    const s = this.settings();
    if (!s.subtitles.enabled || !s.subtitles.youtube) return;
    // Translations YouTube made itself (tlang=) are skipped; Couplet translates the original.
    const u = new URL(url, location.href);
    if (u.searchParams.get("tlang")) return;
    const key = `${u.searchParams.get("v")}|${u.searchParams.get("lang")}|${u.searchParams.get("kind")}`;
    if (key === this.lastYtUrl) return;
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return; // not the json3 format
    }
    this.lastYtUrl = key;
    const cues = fromYouTube(data as Parameters<typeof fromYouTube>[0], u.searchParams.get("kind") === "asr");
    const player = document.querySelector<HTMLElement>(".html5-video-player");
    const video = player?.querySelector("video");
    if (!player || !video || !cues.length) return;
    this.yt?.box.remove();
    this.style();
    const box = h("div", { class: "couplet-subs", "data-couplet-ui": "" });
    player.append(box);
    player.classList.add("couplet-subs-on");
    const title = document.title.replace(/ - YouTube$/, "");
    const track: Track = { cues, translations: [], lang: u.searchParams.get("lang") ?? "auto", video, box, title };
    this.yt = track;
    this.loop();
    await this.translate(track);
  }

  // ------------------------------------------------------------------------------------- other players

  private scanVideos() {
    const s = this.settings();
    if (!s.subtitles.enabled || !s.subtitles.others || location.hostname.endsWith("youtube.com")) return;
    for (const v of Array.from(document.querySelectorAll("video"))) {
      if (this.others.has(v)) continue;
      const track = Array.from(v.textTracks).find((t) => (t.kind === "subtitles" || t.kind === "captions") && t.mode === "showing");
      if (!track?.cues?.length) continue;
      const cues: Cue[] = Array.from(track.cues)
        .filter((c): c is VTTCue => "text" in c)
        .map((c) => ({ start: c.startTime * 1000, end: c.endTime * 1000, text: c.text.replace(/<[^>]+>/g, "").trim() }))
        .filter((c) => c.text);
      if (!cues.length) continue;
      const look = playerLook(v); // Read while the player still shows its captions.
      track.mode = "hidden";
      this.style();
      const box = h("div", { class: "couplet-subs", "data-couplet-ui": "", style: "position:absolute" });
      document.body.append(box);
      const tr: Track = { cues, translations: [], lang: track.language || "auto", video: v, box, title: document.title, look };
      this.others.set(v, tr);
      this.loop();
      void this.translate(tr);
    }
  }

  // --------------------------------------------------------------------------------------------- shared

  private async translate(track: Track) {
    const s = this.settings();
    const t = this.t();
    track.box.replaceChildren(h("span", { class: "wait" }, t.translatingSubtitles));
    const chunk = 200;
    try {
      for (let i = 0; i < track.cues.length; i += chunk) {
        const part = track.cues.slice(i, i + chunk);
        const out = await translateTexts(s, {
          feature: "subtitles",
          texts: part.map((c) => c.text),
          from: track.lang.startsWith("auto") ? "auto" : track.lang,
          to: s.target,
          html: false,
          kind: "subtitles",
          title: track.title,
        });
        track.translations.push(...out);
        if (this.yt !== track && !this.others.has(track.video)) return;
      }
      this.changed();
    } catch (e) {
      toast(`${t.failed} ${String((e as Error).message ?? e)}`, 5000);
    }
  }

  private loop() {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      const tracks = [this.yt, ...this.others.values()].filter((x): x is Track => !!x);
      for (const tr of tracks) this.render(tr);
      if (tracks.length) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private render(tr: Track) {
    const s = this.settings();
    if (!tr.video.isConnected) {
      tr.box.remove();
      if (tr === this.yt) this.yt = null;
      else this.others.delete(tr.video);
      return;
    }
    if (tr !== this.yt) {
      // Over the video, also in full screen.
      const fs = document.fullscreenElement;
      const parent = fs && fs.contains(tr.video) ? fs : document.body;
      if (tr.box.parentElement !== parent) parent.append(tr.box);
      const r = tr.video.getBoundingClientRect();
      const off = parent === document.body ? { x: scrollX, y: scrollY } : { x: 0, y: 0 };
      Object.assign(tr.box.style, { left: `${r.left + off.x}px`, width: `${r.width}px`, top: `${r.top + off.y}px`, height: `${r.height}px`, bottom: "auto", justifyContent: "flex-end", paddingBottom: `${r.height * 0.08}px`, position: parent === document.body ? "absolute" : "fixed" });
    }
    if (!tr.translations.length && tr.box.querySelector(".wait")) return;
    const i = cueAt(tr.cues, tr.video.currentTime * 1000);
    const key = `${i}|${tr.translations[i] ?? ""}`;
    if (tr.box.dataset.key === key) return;
    tr.box.dataset.key = key;
    this.match(tr);
    if (i < 0) return tr.box.replaceChildren();
    const orig = h("span", { class: "or" }, tr.cues[i].text);
    const trans = tr.translations[i] ? h("span", { class: "tr", lang: s.target }, tr.translations[i]) : null;
    const lines = s.subtitles.mode === "translation" && trans ? [trans] : s.subtitles.translationFirst ? [trans, orig] : [orig, trans];
    tr.box.replaceChildren(...lines.filter((x): x is HTMLElement => !!x));
  }

  /** Saves the current video's subtitles with translations as an .srt file. */
  download() {
    const tr = this.yt ?? [...this.others.values()][0];
    if (!tr) return;
    const s = this.settings();
    const srt = writeSrt(tr.cues, tr.translations, { mode: "bilingual", translationFirst: s.subtitles.translationFirst });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([srt], { type: "text/plain" }));
    a.download = `${tr.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "subtitles"}.${s.target}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  restyle() {
    if (document.getElementById("couplet-subs")) this.style();
    for (const tr of [this.yt, ...this.others.values()]) if (tr) tr.box.dataset.key = "";
  }

  /** With "match the video's style" on, the subtitles take what can be read from the video's own captions. */
  private match(tr: Track) {
    const on = this.settings().subtitles.matchVideo;
    // YouTube draws its captions (hidden under Couplet's) in the user's caption settings; read them as they change.
    if (on && tr === this.yt) tr.look = youTubeLook(tr.box.parentElement) ?? tr.look;
    else if (on && !tr.look) tr.look = playerLook(tr.video);
    const look = on ? tr.look : undefined;
    const vars: Record<string, string | undefined> = { "--v-font": look?.font, "--v-color": look?.color, "--v-bg": look?.background, "--v-shadow": look?.shadow, "--v-weight": look?.weight, "--v-size": look?.size };
    for (const [k, v] of Object.entries(vars)) {
      if (v) tr.box.style.setProperty(k, v);
      else tr.box.style.removeProperty(k);
    }
  }
}
