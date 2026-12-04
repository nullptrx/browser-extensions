import type { Action, Indent, Lang, Strength } from "./code";

export type LangChoice = "auto" | Lang;

export const sample = `// Paste code here, or open a file.
function greet(name, options = {}) {
  const { loud = false, times = 1 } = options;
  let message = "Hello, " + name + "!";
  if (loud) { message = message.toUpperCase(); }
  return Array.from({ length: times }, () => message).join(" ");
}

document.querySelector("#go").addEventListener("click", () => {
  console.log(greet("world", { loud: true, times: 2 }));
});
`;

export const ui = {
  en: {
    input: "Code",
    output: "Result",
    openFile: "Open file",
    sample: "Example",
    clear: "Clear",
    placeholder: "Paste JavaScript, CSS or HTML",
    language: "Language",
    langs: { auto: "Auto", js: "JavaScript", css: "CSS", html: "HTML" } satisfies Record<LangChoice, string>,
    detected: (name: string) => `Detected: ${name}`,
    action: "What to do",
    actions: { beautify: "Beautify", minify: "Minify", obfuscate: "Obfuscate" } satisfies Record<Action, string>,
    indent: "Indent",
    indents: { "2": "2 spaces", "4": "4 spaces", tab: "Tabs" } satisfies Record<Indent, string>,
    mangle: "Shorten local names",
    dropConsole: "Remove console calls",
    keepLicense: "Keep licence comments",
    strength: "Strength",
    strengths: { low: "Light", medium: "Medium", high: "Heavy" } satisfies Record<Strength, string>,
    strengthNotes: {
      low: "Renames variables and moves strings into a table. Fast, and the result runs at nearly the original speed.",
      medium: "Also encodes the strings, restructures the control flow and adds dead code. The result is several times larger and slower.",
      high: "Everything turned up, with stronger string encryption and split strings. Much larger and noticeably slower; keep it for small, sensitive pieces.",
    } satisfies Record<Strength, string>,
    renameGlobals: "Rename top-level names",
    renameGlobalsNote: "Breaks the code if other scripts or HTML attributes call these names.",
    unicode: "Write strings as escapes",
    selfDefending: "Break when reformatted",
    debugProtection: "Obstruct the debugger",
    obfuscateOnlyJs: "Only JavaScript can be obfuscated. For CSS and HTML, use Minify.",
    obfuscateNote: "Obfuscation makes code harder to read, not impossible. Don't rely on it to hide secrets such as API keys.",
    working: "Working…",
    empty: "The result appears here.",
    error: "This code couldn't be processed",
    at: (line: number, col?: number) => (col ? `Line ${line}, column ${col}` : `Line ${line}`),
    size: (before: string, after: string) => `${before} → ${after}`,
    smaller: (pct: number) => `${pct}% smaller`,
    larger: (times: string) => `${times}× the size`,
    copy: "Copy",
    copied: "Copied",
    download: "Download",
    useResult: "Use as input",
    tooBig: "This file is over 10 MB, which is more than this tool handles.",
    cut: "Only the first 500,000 characters are shown. Copy or download for all of it.",
    local: "Code is processed in this page and never sent anywhere.",
    failed: "The tool couldn't start in this browser.",
  },
  zh: {
    input: "代码",
    output: "结果",
    openFile: "打开文件",
    sample: "示例",
    clear: "清空",
    placeholder: "粘贴 JavaScript、CSS 或 HTML",
    language: "语言",
    langs: { auto: "自动", js: "JavaScript", css: "CSS", html: "HTML" } satisfies Record<LangChoice, string>,
    detected: (name: string) => `识别为 ${name}`,
    action: "要做什么",
    actions: { beautify: "美化", minify: "压缩", obfuscate: "混淆" } satisfies Record<Action, string>,
    indent: "缩进",
    indents: { "2": "2 个空格", "4": "4 个空格", tab: "制表符" } satisfies Record<Indent, string>,
    mangle: "缩短局部变量名",
    dropConsole: "去掉 console 调用",
    keepLicense: "保留许可证注释",
    strength: "强度",
    strengths: { low: "轻度", medium: "中度", high: "重度" } satisfies Record<Strength, string>,
    strengthNotes: {
      low: "重命名变量，把字符串收进一张表。速度快，运行效率接近原代码。",
      medium: "另外对字符串编码、打乱控制流、插入无用代码。结果会大几倍，运行也更慢。",
      high: "各项都开到最强，字符串加密更重并拆散。体积大很多、明显变慢，只适合小段的敏感代码。",
    } satisfies Record<Strength, string>,
    renameGlobals: "重命名顶层名称",
    renameGlobalsNote: "别的脚本或 HTML 属性按名字调用它们时，代码会坏。",
    unicode: "字符串写成转义序列",
    selfDefending: "被格式化后失效",
    debugProtection: "干扰调试器",
    obfuscateOnlyJs: "只有 JavaScript 能混淆。CSS 和 HTML 请用“压缩”。",
    obfuscateNote: "混淆只是让代码难读，并不能让人读不了。不要靠它隐藏 API 密钥这类秘密。",
    working: "处理中…",
    empty: "结果会显示在这里。",
    error: "这段代码处理不了",
    at: (line: number, col?: number) => (col ? `第 ${line} 行第 ${col} 列` : `第 ${line} 行`),
    size: (before: string, after: string) => `${before} → ${after}`,
    smaller: (pct: number) => `小了 ${pct}%`,
    larger: (times: string) => `是原来的 ${times} 倍`,
    copy: "复制",
    copied: "已复制",
    download: "下载",
    useResult: "用结果替换输入",
    tooBig: "这个文件超过 10 MB，超出了这个工具能处理的范围。",
    cut: "这里只显示前 50 万个字符。完整内容请复制或下载。",
    local: "代码在这个页面里处理，不会发送到任何地方。",
    failed: "这个工具在当前浏览器里启动不了。",
  },
};
