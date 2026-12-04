/// <reference lib="webworker" />
import type { Action, Lang, Options } from "./code";
import { transform } from "./process";

/** Runs one job at a time off the page's thread: obfuscating a large file can take seconds. */
self.onmessage = async (e: MessageEvent<{ id: number; text: string; lang: Lang; action: Action; options: Options }>) => {
  const { id, text, lang, action, options } = e.data;
  const outcome = await transform(text, lang, action, options);
  (self as unknown as Worker).postMessage({ id, outcome });
};
