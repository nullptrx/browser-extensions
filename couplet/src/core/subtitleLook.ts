/**
 * How bilingual video subtitles look: the font, weight, the translation's colour and what's behind the text. Used
 * by the subtitles on the page and by the preview on the options page, so the two match.
 */
import type { Settings } from "./settings";

export type SubtitleFont = "default" | "sans" | "serif" | "kai";
export type SubtitleBackground = "box" | "soft" | "none";
export const SUBTITLE_FONTS: SubtitleFont[] = ["default", "sans", "serif", "kai"];
export const SUBTITLE_BACKGROUNDS: SubtitleBackground[] = ["box", "soft", "none"];
/** The translation colours offered as swatches; the first is the default. */
export const SUBTITLE_COLORS = ["#ffffff", "#ffe17a", "#8fd4ff", "#9cf0b0", "#ffb4c8"];

const FONTS: Record<SubtitleFont, string> = {
  default: `"YouTube Noto",Roboto,"PingFang SC","Microsoft YaHei",sans-serif`,
  sans: `system-ui,-apple-system,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif`,
  serif: `Georgia,"Times New Roman","Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC",SimSun,serif`,
  kai: `Georgia,"Kaiti SC","STKaiti","KaiTi","LXGW WenKai",serif`,
};

/** What could be read from a video's own captions; each is a CSS value. */
export interface VideoLook {
  font?: string;
  color?: string;
  background?: string;
  shadow?: string;
  weight?: string;
  size?: string;
}

export function subtitleLook(sub: Settings["subtitles"]) {
  return {
    font: FONTS[sub.font],
    weight: sub.bold ? 600 : 400,
    color: sub.color,
    background: sub.background === "box" ? "rgba(8,8,8,.72)" : sub.background === "soft" ? "rgba(8,8,8,.38)" : "transparent",
    // With no box behind it, an outline keeps the text readable on any picture.
    shadow: sub.background === "none" ? "0 0 2px #000,0 0 3px #000,1px 1px 2px #000" : sub.background === "soft" ? "0 1px 2px rgba(0,0,0,.6)" : "none",
  };
}
