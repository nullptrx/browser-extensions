/**
 * Reading documents into paragraphs and writing them back with translations: PDF (text laid out again in one
 * column), EPUB (a new book with each paragraph followed by its translation), plain text, Markdown, HTML.
 * Everything runs in the page; nothing is uploaded.
 */
import JSZip from "jszip";

export interface Para {
  text: string;
  /** "h" for headings, which are shown larger. */
  kind: "h" | "p";
  /** PDF page, or EPUB chapter, starting at 1. */
  page: number;
}

// ---------------------------------------------------------------------------------------------------------
// PDF

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.min.mjs");
let lib: Promise<PdfJs> | null = null;
const pdfjs = () =>
  (lib ??= import("pdfjs-dist/legacy/build/pdf.min.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("pdfjs/pdf.worker.min.mjs", location.href).href;
    return m;
  }));

interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

/** Page numbers from "1-3, 7" (all pages when empty or unreadable). */
export function pageList(spec: string, count: number): number[] {
  const out = new Set<number>();
  for (const part of spec.split(/[,，\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:[-–~](\d+))?$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let p = Math.max(1, Math.min(a, b)); p <= Math.min(count, Math.max(a, b)); p++) out.add(p);
  }
  return out.size ? [...out].sort((x, y) => x - y) : Array.from({ length: count }, (_, i) => i + 1);
}

export async function openPdf(data: ArrayBuffer) {
  const m = await pdfjs();
  const base = new URL("pdfjs/", location.href).href;
  return m.getDocument({ data: new Uint8Array(data), cMapUrl: `${base}cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}standard_fonts/`}).promise;
}

const CJK = /[぀-ヿ㐀-鿿가-힯＀-￯]/;

/** Joins two pieces of a paragraph: hyphenated words close up, CJK needs no space. */
export function joinText(a: string, b: string): string {
  if (!a) return b;
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;
  if (CJK.test(a.slice(-1)) && CJK.test(b[0] ?? "")) return a + b;
  if (/\s$/.test(a) || /^\s/.test(b)) return a + b;
  return `${a} ${b}`;
}

/** The paragraphs of the chosen pages, from line positions: a gap, a font change or a short line ends one. */
export async function pdfParagraphs(doc: Awaited<ReturnType<typeof openPdf>>, pages: number[], stop: () => boolean): Promise<Para[]> {
  const out: Para[] = [];
  for (const p of pages) {
    if (stop()) break;
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as TextItem[]).filter((i) => "str" in i);
    // Lines: items whose baselines are close.
    interface Line {
      text: string;
      x: number;
      y: number;
      right: number;
      size: number;
    }
    const lines: Line[] = [];
    for (const it of items) {
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
      const x = it.transform[4];
      const y = it.transform[5];
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - y) < size * 0.45 && x >= last.right - size * 2) {
        last.text = last.text + (x - last.right > size * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(it.str) && !(CJK.test(last.text.slice(-1)) && CJK.test(it.str[0] ?? "")) ? " " : "") + it.str;
        last.right = Math.max(last.right, x + it.width);
        last.size = Math.max(last.size, size);
      } else if (it.str.trim()) {
        lines.push({ text: it.str, x, y, right: x + it.width, size });
      }
    }
    const clean = lines.filter((l) => l.text.trim());
    if (!clean.length) continue;
    const sizes = clean.map((l) => l.size).sort((a, b) => a - b);
    const body = sizes[Math.floor(sizes.length / 2)];
    const widest = Math.max(...clean.map((l) => l.right - l.x));
    const gaps = clean.slice(1).map((l, i) => clean[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
    const lineGap = gaps[Math.floor(gaps.length / 2)] || body * 1.3;
    let cur: Para | null = null;
    let prev: Line | null = null;
    for (const l of clean) {
      const heading = l.size > body * 1.18;
      const newPara =
        !cur ||
        !prev ||
        (cur.kind === "h") !== heading ||
        prev.y - l.y > lineGap * 1.45 ||
        prev.y - l.y < -lineGap || // jumped up: a new column
        Math.abs(prev.size - l.size) > body * 0.15 ||
        (/[.!?:。！？：”"]$/.test(prev.text.trim()) && prev.right - prev.x < widest * 0.8) ||
        l.x - prev.x > body * 1.5; // indented first line
      if (newPara) {
        if (cur && cur.text.trim()) out.push(cur);
        cur = { text: l.text.trim(), kind: heading ? "h" : "p", page: p };
      } else cur!.text = joinText(cur!.text, l.text.trim());
      prev = l;
    }
    if (cur && cur.text.trim()) out.push(cur);
    page.cleanup();
  }
  // Running headers, footers and page numbers repeat on every page: drop lines that are just a number.
  return out.filter((x) => !/^\s*(\d+|[ivxlc]+|page \d+( of \d+)?|第\s*\d+\s*页)\s*$/i.test(x.text));
}

// ---------------------------------------------------------------------------------------------------------
// HTML and EPUB: each paragraph-like element gets its translation after it.

const BLOCKS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, dt, dd, td, th, figcaption, caption, summary";

/** The paragraph-like elements with text, outermost only when they don't contain another one. */
export function blocksOf(doc: Document): Element[] {
  return Array.from(doc.querySelectorAll(BLOCKS)).filter((el) => {
    if (!/\p{L}/u.test(el.textContent ?? "")) return false;
    if (el.closest("pre, code, script, style, nav[epub\\:type=toc], .couplet-t")) return false;
    // A list item or cell that holds paragraphs: translate the paragraphs instead.
    return !el.querySelector(BLOCKS);
  });
}

export const textOfEl = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

export interface Layout {
  mode: "bilingual" | "translation";
}

/** Adds translations after (or in place of) each block, in an HTML or XHTML document. */
export function insertTranslations(doc: Document, blocks: Element[], translations: string[], layout: Layout, lang: string) {
  blocks.forEach((el, i) => {
    const tr = translations[i];
    if (!tr?.trim()) return;
    if (layout.mode === "translation") {
      el.textContent = tr;
      el.setAttribute("lang", lang);
      return;
    }
    const copy = doc.createElementNS(el.namespaceURI, el.tagName.toLowerCase());
    copy.setAttribute("class", "couplet-t");
    copy.setAttribute("lang", lang);
    copy.textContent = tr;
    if (el.tagName.toLowerCase() === "td" || el.tagName.toLowerCase() === "th" || el.tagName.toLowerCase() === "li") {
      // Cells and list items keep their place: the translation goes inside, on its own line.
      const span = doc.createElementNS(el.namespaceURI, "span");
      span.setAttribute("class", "couplet-t");
      span.setAttribute("lang", lang);
      span.setAttribute("style", "display:block");
      span.textContent = tr;
      el.appendChild(span);
    } else el.after(copy);
  });
  const head = doc.querySelector("head");
  if (head && layout.mode === "bilingual") {
    const style = doc.createElementNS(head.namespaceURI, "style");
    style.textContent = ".couplet-t{opacity:.78;margin-top:.2em}";
    head.appendChild(style);
  }
}

export interface Epub {
  zip: JSZip;
  opfPath: string;
  chapters: { path: string; doc: Document; blocks: Element[] }[];
  title: string;
}

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");
const resolvePath = (base: string, rel: string) => {
  const parts = (dirOf(base) + decodeURIComponent(rel.split("#")[0])).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== ".") out.push(p);
  }
  return out.join("/");
};

export async function openEpub(data: ArrayBuffer): Promise<Epub> {
  const zip = await JSZip.loadAsync(data);
  const container = await zip.file("META-INF/container.xml")?.async("string");
  if (!container) throw new Error("META-INF/container.xml");
  const opfPath = new DOMParser().parseFromString(container, "application/xml").querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("rootfile");
  const opf = new DOMParser().parseFromString((await zip.file(opfPath)?.async("string")) ?? "", "application/xml");
  const manifest = new Map(Array.from(opf.querySelectorAll("manifest > item")).map((i) => [i.getAttribute("id"), i]));
  const title = opf.getElementsByTagNameNS("*", "title")[0]?.textContent?.trim() ?? "book";
  const chapters: Epub["chapters"] = [];
  for (const ref of Array.from(opf.querySelectorAll("spine > itemref"))) {
    const item = manifest.get(ref.getAttribute("idref"));
    if (!item) continue;
    const type = item.getAttribute("media-type") ?? "";
    if (!/html/.test(type)) continue;
    const path = resolvePath(opfPath, item.getAttribute("href") ?? "");
    const src = await zip.file(path)?.async("string");
    if (!src) continue;
    let doc = new DOMParser().parseFromString(src, "application/xhtml+xml");
    if (doc.querySelector("parsererror")) doc = new DOMParser().parseFromString(src, "text/html");
    chapters.push({ path, doc, blocks: blocksOf(doc) });
  }
  return { zip, opfPath, chapters, title };
}

/** The new book: chapters with translations, the title marked, everything else as it was. */
export async function writeEpub(book: Epub, translations: string[][], layout: Layout, lang: string, suffix: string): Promise<Blob> {
  const ser = new XMLSerializer();
  book.chapters.forEach((c, i) => {
    insertTranslations(c.doc, c.blocks, translations[i] ?? [], layout, lang);
    const isXml = c.doc.contentType.includes("xml");
    book.zip.file(c.path, isXml ? ser.serializeToString(c.doc) : `<!DOCTYPE html>\n${c.doc.documentElement.outerHTML}`);
  });
  const opfSrc = (await book.zip.file(book.opfPath)?.async("string")) ?? "";
  const opf = new DOMParser().parseFromString(opfSrc, "application/xml");
  const t = opf.getElementsByTagNameNS("*", "title")[0];
  if (t) t.textContent = `${t.textContent} (${suffix})`;
  book.zip.file(book.opfPath, ser.serializeToString(opf));
  // The mimetype entry must come first and be stored uncompressed.
  book.zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  return book.zip.generateAsync({ type: "blob", mimeType: "application/epub+zip", compression: "DEFLATE" });
}

// ---------------------------------------------------------------------------------------------------------
// Plain text and Markdown

export interface TextBlock {
  /** The text to translate ("" for blocks kept as they are: code, tables, rules, blank). */
  text: string;
  /** The block as it was in the file. */
  raw: string;
  /** For Markdown: what goes before the translated text (#, -, 1., >). */
  prefix: string;
}

export function textBlocks(src: string, markdown: boolean): TextBlock[] {
  const s = src.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!markdown) {
    // Paragraphs are separated by blank lines; a file without blank lines has one paragraph per line.
    const parts = /\n\s*\n/.test(s) ? s.split(/\n\s*\n/) : s.split("\n");
    return parts.map((raw) => ({ raw, text: raw.replace(/\s*\n\s*/g, " ").trim(), prefix: "" }));
  }
  const out: TextBlock[] = [];
  const lines = s.split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ raw: para.join("\n"), text: para.map((x) => x.trim()).join(" "), prefix: "" });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      flush();
      const fence = line.trim().slice(0, 3);
      const code = [line];
      while (++i < lines.length) {
        code.push(lines[i]);
        if (lines[i].trim().startsWith(fence)) break;
      }
      out.push({ raw: code.join("\n"), text: "", prefix: "" });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const m = line.match(/^(\s{0,3}#{1,6}\s+|\s*[-*+]\s+(?:\[[ xX]\]\s+)?|\s*\d+[.)]\s+|\s*>\s?)(.*)$/);
    if (m || /^\s*\|/.test(line) || /^\s*([-*_]\s*){3,}$/.test(line)) {
      flush();
      if (!m) out.push({ raw: line, text: "", prefix: "" });
      else out.push({ raw: line, text: m[2].trim(), prefix: m[1] });
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

export function writeText(blocks: TextBlock[], translations: string[], layout: Layout, markdown: boolean): string {
  return blocks
    .map((b, i) => {
      const tr = translations[i];
      if (!b.text || !tr?.trim()) return b.raw;
      if (layout.mode === "translation") return markdown ? `${b.prefix}${tr}` : tr;
      if (!markdown) return `${b.raw}\n${tr}`;
      // Markdown: a heading gets a translated heading; list items and quotes get the translation on the next line.
      if (/#/.test(b.prefix)) return `${b.raw}\n\n${b.prefix}${tr}`;
      // Two spaces end the line, so the translation stays inside the item on a line of its own.
      if (b.prefix) return `${b.raw}  \n${" ".repeat(b.prefix.length)}${tr}`;
      return `${b.raw}\n\n${tr}`;
    })
    .join(markdown ? "\n\n" : "\n\n");
}
