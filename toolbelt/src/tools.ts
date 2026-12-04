import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { Locale } from "../../shared/i18n";

export type ToolGroup = "data" | "code" | "generate";
export type ToolComponent = ComponentType<{ locale: Locale; initialText?: string }>;

export type ToolEntry = {
  id: string;
  group: ToolGroup;
  /** File name of the icon, without the extension. */
  icon: string;
  color: string;
  name: Record<Locale, string>;
  summary: Record<Locale, string>;
  /** Extra words the search box matches. */
  keywords: string;
  component: LazyExoticComponent<ToolComponent>;
};

export const groups: { id: ToolGroup; name: Record<Locale, string> }[] = [
  { id: "data", name: { en: "Data and text", zh: "数据和文本" } },
  { id: "code", name: { en: "Code", zh: "代码" } },
  { id: "generate", name: { en: "Generate and convert", zh: "生成和转换" } },
];

export const tools: ToolEntry[] = [
  {
    id: "json",
    group: "data",
    icon: "json-formatter",
    color: "#d6497f",
    name: { en: "JSON", zh: "JSON" },
    summary: { en: "Format, repair, browse and edit as a tree, convert and compare.", zh: "格式化、修复、树形浏览和编辑节点、转换、比对。" },
    keywords: "json format formatter tree edit yaml csv typescript go diff 格式化 校验 树 编辑 节点 比对 转换",
    component: lazy(() => import("../../shared/tools/json/JsonTool")),
  },
  {
    id: "encode",
    group: "data",
    icon: "encode-decode",
    color: "#2a9fc4",
    name: { en: "Encode and decode", zh: "编码解码" },
    summary: { en: "Base64, URL, JWT, Unicode, HTML entities, hashes, gzip and more.", zh: "Base64、URL、JWT、Unicode、HTML 实体、摘要、gzip 等。" },
    keywords: "base64 url jwt unicode html entity md5 sha hash hex gzip escape 编码 解码 转义 摘要 哈希",
    component: lazy(() => import("../../shared/tools/encode/EncodeTool")),
  },
  {
    id: "timestamp",
    group: "data",
    icon: "timestamp",
    color: "#5b5fc7",
    name: { en: "Timestamp", zh: "时间戳" },
    summary: { en: "Unix time to dates and back, in batches, with date maths and time zones.", zh: "Unix 时间戳和日期互转，批量转换、日期计算、时区。" },
    keywords: "unix time epoch date timezone utc 时间 日期 时区 毫秒",
    component: lazy(() => import("../../shared/tools/time/TimestampTool")),
  },
  {
    id: "code",
    group: "code",
    icon: "code-format",
    color: "#e0763a",
    name: { en: "Beautify, minify, obfuscate", zh: "代码美化、压缩、混淆" },
    summary: { en: "Tidy or shrink JavaScript, CSS and HTML, and obfuscate JavaScript.", zh: "整理或压缩 JavaScript、CSS、HTML，混淆 JavaScript。" },
    keywords: "beautify format prettify minify uglify compress obfuscate javascript js css html terser 美化 格式化 压缩 混淆 加密",
    component: lazy(() => import("./tools/code")),
  },
  {
    id: "radix",
    group: "generate",
    icon: "radix",
    color: "#4c7ef3",
    name: { en: "Number bases", zh: "进制转换" },
    summary: { en: "Binary, octal, decimal, hex and any base to 36, with a bit view.", zh: "二、八、十、十六进制和任意 2–36 进制互转，带位视图。" },
    keywords: "radix base binary octal decimal hex hexadecimal bits two's complement 二进制 八进制 十进制 十六进制 补码",
    component: lazy(() => import("./tools/radix")),
  },
  {
    id: "qr",
    group: "generate",
    icon: "qr-code",
    color: "#3b4252",
    name: { en: "QR code", zh: "二维码" },
    summary: { en: "Make QR codes one by one or in batches, and read them from images.", zh: "生成二维码（单个或批量），从图片识别二维码。" },
    keywords: "qr qrcode scan wifi vcard 二维码 扫码 识别 生成",
    component: lazy(() => import("../../shared/tools/qr/QrTool")),
  },
  {
    id: "image-base64",
    group: "generate",
    icon: "image-base64",
    color: "#c256a8",
    name: { en: "Image to Base64", zh: "图片转 Base64" },
    summary: { en: "Turn an image into a data URI, CSS or HTML snippet, and back.", zh: "图片转成 data URI、CSS 或 HTML 片段，也能转回图片。" },
    keywords: "image base64 data uri dataurl css background img svg png 图片 内嵌",
    component: lazy(() => import("./tools/imageb64")),
  },
  {
    id: "password",
    group: "generate",
    icon: "password",
    color: "#2f9c8f",
    name: { en: "Passwords and UUIDs", zh: "密码和 UUID" },
    summary: { en: "Random passwords, UUID v4 and v7, and secret keys.", zh: "随机密码、UUID v4 / v7、随机密钥。" },
    keywords: "password random uuid guid secret key token 密码 随机 密钥 口令",
    component: lazy(() => import("./tools/password")),
  },
  {
    id: "totp",
    group: "generate",
    icon: "totp",
    color: "#6a5be0",
    name: { en: "Two-factor codes (TOTP)", zh: "两步验证码（TOTP）" },
    summary: { en: "Make a secret and QR code for an authenticator app, and check its codes.", zh: "生成密钥和二维码给验证器应用扫描，并核对它的验证码。" },
    keywords: "totp otp 2fa mfa two factor authenticator google microsoft authy one-time password otpauth hotp 两步验证 双重验证 二次验证 动态口令 动态密码 一次性密码 验证码 谷歌验证器 身份验证器",
    component: lazy(() => import("./tools/totp")),
  },
];

const icons = {
  ...import.meta.glob<string>("./icons/*.webp", { eager: true, query: "?url", import: "default" }),
};
/** The icon's URL, or undefined while the picture hasn't been made. */
export const iconUrl = (name: string) => Object.entries(icons).find(([path]) => path.endsWith(`/${name}.webp`))?.[1];

/** Tools whose name, summary or keywords contain every word of the query, in either language. */
export function searchTools(query: string): ToolEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return tools;
  return tools.filter((t) => {
    const hay = `${t.name.en} ${t.name.zh} ${t.summary.en} ${t.summary.zh} ${t.keywords}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
