/** Messages between the pages, the content script and the service worker. */
import type { Dict, ErrorCode, ImageBlock, Kind } from "./core/engines";
import type { EngineId, Feature } from "./core/settings";

export interface TranslateRequest {
  type: "translate";
  feature: Feature;
  /** Overrides the feature's service (the popup's "try another service"). */
  engine?: EngineId;
  texts: string[];
  from: string;
  to: string;
  html: boolean;
  kind: Kind;
  title?: string;
}

export type ToWorker =
  | TranslateRequest
  | { type: "dictionary"; word: string; to: string }
  | { type: "image"; src: string; data?: string; mime?: string; to: string }
  | { type: "fetchBytes"; url: string }
  | { type: "openDocs"; url?: string }
  | { type: "openOptions"; hash?: string }
  | { type: "clearCache" }
  | { type: "cacheSize" };

export interface Failure {
  error: { code: ErrorCode; message: string; engine: EngineId };
}

export type TranslateReply = { results: string[]; cached: number } | Failure;
export type DictReply = { dict: Dict } | Failure;
export type ImageReply = { blocks: ImageBlock[] } | Failure;

/** Commands from the service worker (shortcuts, menus) and the popup to the content script. */
export type ToTab =
  | { type: "toggle"; whole?: boolean }
  | { type: "translatePage"; whole?: boolean }
  | { type: "restore" }
  | { type: "setMode"; mode: "bilingual" | "translation" }
  | { type: "toggleMode" }
  | { type: "selection"; text: string }
  | { type: "image"; src: string }
  | { type: "images" }
  | { type: "state" };

export interface TabState {
  translated: boolean;
  busy: boolean;
  mode: "bilingual" | "translation";
  pageLanguage?: string;
  /** Paragraphs translated and waiting. */
  done: number;
  pending: number;
  error?: string;
  /** The page has a video with subtitles Couplet can translate. */
  video: boolean;
  images: number;
}

export const isFailure = (r: unknown): r is Failure => !!r && typeof r === "object" && "error" in r;
