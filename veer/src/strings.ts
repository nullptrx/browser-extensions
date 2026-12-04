/** Text of the popup and the options page. The Chinese is written for Chinese readers, not translated line by line. */
import type { Note, ReadProblem } from "./core/backup";
import type { Skip } from "./core/lists";
import type { ConditionType, Kind, ListFormat, Scheme } from "./core/model";

export type Lang = "en" | "zh";

const en = {
  brand: "Veer",
  direct: "Direct",
  system: "System proxy",
  directNote: "No proxy",
  systemNote: "Use the computer's settings",
  kinds: { fixed: "Proxy server", pac: "PAC script", switch: "Auto switch" } satisfies Record<Kind, string>,
  kindNotes: {
    fixed: "Send everything through one proxy server.",
    pac: "Let a PAC script decide, from an address or written here.",
    switch: "Pick a profile for each site by rules and rule lists.",
  } satisfies Record<Kind, string>,
  rulesCount: (n: number) => `${n} ${n === 1 ? "rule" : "rules"}`,
  pacFrom: { url: "From an address", script: "Written here" },
  options: "Options",
  loading: "Loading…",

  // Popup
  otherExtension: "Another extension controls the browser's proxy settings, so this one can't change them. Turn the other one off in the extensions page.",
  notAllowed: "The browser's proxy settings are locked by a policy on this computer.",
  thisSite: "This site",
  noSite: "This page doesn't go through a proxy (it isn't a website address).",
  goesTo: "Goes to",
  via: "matched",
  byFallback: "no rule matched, so the default",
  needsDns: "An IP range rule might apply after a DNS lookup; turn on “Look up IPs for IP rules” to use it.",
  addRule: "Add a rule",
  addTo: (name: string) => `Adds to ${name}`,
  send: "Send",
  to: "to",
  add: "Add",
  added: "Added. Reload the page to use it.",
  noSwitch: "Make an auto switch profile in the options to add sites to it.",
  errors: (n: number) => `${n} proxy ${n === 1 ? "error" : "errors"} since the browser started`,
  clear: "Clear",

  // Options: navigation
  profiles: "Profiles",
  newProfile: "New profile",
  lists: "Rule lists",
  backup: "Import and export",
  settings: "Settings",
  active: "In use",
  use: "Use this profile",

  // Profile common
  name: "Name",
  color: "Colour",
  remove: "Delete",
  removeConfirm: (name: string) => `Delete “${name}”?`,
  usedBy: (names: string) => `Used by ${names}. Change those rules first.`,
  duplicate: "Duplicate",
  copyName: (n: string) => `${n} copy`,

  // Fixed
  scheme: "Protocol",
  schemes: { http: "HTTP", https: "HTTPS", socks5: "SOCKS5", socks4: "SOCKS4" } satisfies Record<Scheme, string>,
  host: "Server",
  port: "Port",
  login: "Login (if the proxy asks for one)",
  username: "User name",
  password: "Password",
  loginNote: "Kept only in this browser. Chrome can't send a login to SOCKS proxies.",
  bypass: "Don't use the proxy for",
  bypassNote: "One per line. <local> is names without a dot, *.example.com is everything below example.com, and 10.0.0.0/8 is an address range.",
  badHost: "Enter the server's address.",
  badPort: "The port is a number from 1 to 65535.",

  // PAC
  pacUrl: "PAC address",
  pacScript: "Script",
  fetchNow: "Fetch now",
  fetched: (when: string) => `Fetched ${when}. A copy is kept so this profile also works inside an auto switch.`,
  notFetched: "Not fetched yet. Fetch it to use this profile inside an auto switch.",
  pacNote: "Chrome only gives a PAC script the scheme, host and port of https addresses, not the path.",

  // Switch
  rules: "Rules",
  rulesNote: "Checked from the top; the first rule that matches decides.",
  condition: "Condition",
  pattern: "Pattern",
  target: "Profile",
  note: "Note",
  types: {
    domain: "Domain",
    host: "Host wildcard",
    keyword: "Host keyword",
    hostRegex: "Host regex",
    url: "URL wildcard",
    urlRegex: "URL regex",
    ip: "IP range",
    list: "Rule list",
  } satisfies Record<ConditionType | "list", string>,
  placeholders: {
    domain: "google.com",
    host: "*.example.com",
    keyword: "google",
    hostRegex: "^(www\\.)?example\\.(com|net)$",
    url: "http://example.com/files/*",
    urlRegex: "^https?://example\\.com/",
    ip: "192.168.0.0/16",
  } satisfies Record<ConditionType, string>,
  typeNotes: {
    domain: "The domain and everything below it, like DOMAIN-SUFFIX in Clash.",
    host: "*.x matches x and everything below it; **.x only what is below it.",
    keyword: "The host contains this text.",
    hostRegex: "A regular expression tested against the host.",
    url: "A wildcard for the whole address. https paths are hidden from proxies.",
    urlRegex: "A regular expression for the whole address. https paths are hidden from proxies.",
    ip: "Only addresses typed as IPs, unless IP lookups are on.",
    list: "Every entry of a subscribed list.",
  } satisfies Record<ConditionType | "list", string>,
  badPattern: "This pattern can't be used.",
  addRuleRow: "Add a rule",
  addListRule: "Use a rule list",
  moveUp: "Move up",
  moveDown: "Move down",
  enabled: "On",
  fallback: "Everything else",
  policies: "Policies in this list",
  policiesNote: "The list names a policy for each line. Choose where each one goes; DIRECT goes direct and the rest go to the rule's profile unless you choose.",
  exceptions: "Exceptions (@@ lines) go to",
  noLists: "No rule lists yet. Add one under Rule lists.",
  test: "Test an address",
  testPlaceholder: "https://www.example.com/",
  answer: "PAC answer",
  path: "How it got there",
  warnings: "Problems",
  warningText: (w: string) =>
    w.startsWith("loop") ? "Two auto switch profiles send traffic to each other; the loop is cut off." : w.startsWith("missing list") ? "A rule uses a list that no longer exists." : w.startsWith("missing profile") ? "A rule sends traffic to a profile that no longer exists; it goes direct." : w.startsWith("empty PAC") ? "A PAC profile used here hasn't been fetched; it goes direct." : w,

  // Lists
  listsIntro: "Subscribe to rule lists by address, or paste one in. Domain rules are looked up in a table, so long lists don't slow browsing.",
  newList: "Add a rule list",
  listName: "Name",
  listUrl: "Address",
  listText: "Or paste the list",
  format: "Format",
  formats: { auto: "Detect", clash: "Clash rules", autoproxy: "AutoProxy / GFWList", switchy: "SwitchyOmega", domains: "Domain list" } satisfies Record<ListFormat, string>,
  useIn: "Use it in",
  sendMatches: "sending matches to",
  dontUse: "Don't add a rule yet",
  addList: "Add the list",
  adding: "Fetching…",
  update: "Update now",
  updating: "Updating…",
  updateAll: "Update all",
  entries: (n: number) => `${n.toLocaleString()} ${n === 1 ? "entry" : "entries"}`,
  skippedCount: (n: number) => `${n.toLocaleString()} skipped`,
  updatedAt: (when: string) => `updated ${when}`,
  pasted: "pasted in",
  showSkipped: "Show skipped lines",
  hideSkipped: "Hide skipped lines",
  skipWhy: {
    unsupported: "A browser can't see this",
    ruleSet: "Refers to another list; add that list's address",
    invalid: "Not a valid pattern",
    condition: "Depends on time or label count",
    reject: "Blocking (REJECT) can't be done with proxy settings",
  } satisfies Record<Skip, string>,
  skippedNote: "GEOIP, GEOSITE, PROCESS-NAME, ports and logic rules need information a browser's proxy settings don't have. The first 200 are shown.",
  listError: (e: string) => `Last update failed: ${e}. The previous copy is still in use.`,
  listEmpty: "Nothing usable was found in this list.",
  replaceText: "Replace with pasted text",
  save: "Save",
  cancel: "Cancel",

  // Backup
  exportTitle: "Export",
  exportNote: "Everything in one file: profiles, rules, settings and the text of every list.",
  includeLogins: "Include proxy passwords",
  exportBtn: "Download backup",
  importTitle: "Import",
  importNote: "A backup from this extension, or a SwitchyOmega / ZeroOmega backup (.bak or .json).",
  chooseFile: "Choose a file",
  pasteBackup: "Or paste it here",
  read: "Read",
  problems: { notJson: "This isn't a backup file (not JSON).", unknown: "This file isn't a backup this extension knows.", schema: "This SwitchyOmega backup is from an old version; open it in SwitchyOmega and export it again." } satisfies Record<ReadProblem, string>,
  found: (from: string, profiles: number, lists: number) => `${from}: ${profiles} ${profiles === 1 ? "profile" : "profiles"}, ${lists} ${lists === 1 ? "list" : "lists"}.`,
  fromNames: { veer: "Veer backup", switchyomega: "SwitchyOmega backup" },
  notesTitle: "Not carried over exactly",
  noteText: (n: Note) =>
    n.kind === "condition"
      ? `${n.profile}: ${n.count} ${n.type} ${n.count === 1 ? "rule" : "rules"} left out (${n.count === 1 ? "it depends" : "they depend"} on the time or the number of labels in the host).`
      : n.kind === "perScheme"
        ? `${n.profile}: separate proxies per protocol become one proxy (the default or HTTP one).`
        : n.kind === "keyword"
          ? `${n.profile}: ${n.count} keyword ${n.count === 1 ? "rule" : "rules"} kept as SwitchyOmega meant ${n.count === 1 ? "it" : "them"}: http addresses only.`
          : n.kind === "virtual"
            ? `${n.profile}: a virtual profile became a reference to the profile it pointed at.`
            : n.kind === "pacFile"
              ? `${n.profile}: a local PAC file can't be read; paste its script into the profile.`
              : `${n.profile}: sends traffic to “${n.target}”, which isn't in the backup; it goes direct.`,
  addAll: "Add to what I have",
  replace: "Replace everything",
  replaceConfirm: "Replace all profiles, lists and settings with this backup?",
  imported: "Imported. Lists with an address are being fetched.",

  // Settings
  refresh: "Update lists and PAC addresses",
  refreshOptions: { 0: "Never", 6: "Every 6 hours", 12: "Every 12 hours", 24: "Every day", 72: "Every 3 days", 168: "Every week" } as Record<number, string>,
  resolveIp: "Look up IPs for IP rules",
  resolveIpNote: "Rules with an IP range then also match names that resolve into the range. Every request waits for a DNS lookup, so leave it off unless you need it.",
  badge: "Show the profile's letter on the toolbar icon",
  quickSwitch: "The popup's “add a rule” goes into",
  language: "Language",
  languages: { auto: "Browser", en: "English", zh: "中文" },
  privacy: "The extension makes no requests of its own apart from the list and PAC addresses you add. Everything stays in this browser.",
  website: "More tools on 2140s.com",
  ago: (ms: number) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h} h ago`;
    return `${Math.round(h / 24)} days ago`;
  },
};

export type Strings = typeof en;

const zh: Strings = {
  brand: "Veer",
  direct: "直接连接",
  system: "系统代理",
  directNote: "不用代理",
  systemNote: "跟随电脑的代理设置",
  kinds: { fixed: "代理服务器", pac: "PAC 脚本", switch: "自动切换" },
  kindNotes: {
    fixed: "所有网站都走同一个代理服务器。",
    pac: "交给 PAC 脚本决定，可以填地址，也可以直接写脚本。",
    switch: "按规则和规则列表，给每个网站选一个情景模式。",
  },
  rulesCount: (n) => `${n} 条规则`,
  pacFrom: { url: "从地址获取", script: "在这里写" },
  options: "设置",
  loading: "加载中…",

  otherExtension: "浏览器的代理设置被另一个扩展占用了，这个扩展改不了。请到扩展管理页关掉那个扩展。",
  notAllowed: "这台电脑的策略锁定了浏览器的代理设置。",
  thisSite: "当前网站",
  noSite: "这个页面不是网址，不经过代理。",
  goesTo: "走",
  via: "命中",
  byFallback: "没有规则命中，走默认",
  needsDns: "如果查一下 DNS，可能会命中 IP 段规则；要用的话请打开“IP 规则先解析域名”。",
  addRule: "添加规则",
  addTo: (name) => `加到 ${name}`,
  send: "让",
  to: "走",
  add: "添加",
  added: "已添加，刷新页面后生效。",
  noSwitch: "先在设置里建一个“自动切换”情景模式，才能把网站加进去。",
  errors: (n) => `浏览器启动以来有 ${n} 次代理错误`,
  clear: "清除",

  profiles: "情景模式",
  newProfile: "新建情景模式",
  lists: "规则列表",
  backup: "导入和导出",
  settings: "通用设置",
  active: "使用中",
  use: "使用这个模式",

  name: "名称",
  color: "颜色",
  remove: "删除",
  removeConfirm: (name) => `删除“${name}”？`,
  usedBy: (names) => `${names} 还在用它，请先改掉那些规则。`,
  duplicate: "复制一份",
  copyName: (n) => `${n} 副本`,

  scheme: "协议",
  schemes: { http: "HTTP", https: "HTTPS", socks5: "SOCKS5", socks4: "SOCKS4" },
  host: "服务器",
  port: "端口",
  login: "登录信息（代理要求验证时用）",
  username: "用户名",
  password: "密码",
  loginNote: "只保存在这个浏览器里。Chrome 不支持给 SOCKS 代理发送用户名密码。",
  bypass: "这些地址不走代理",
  bypassNote: "每行一个。<local> 表示不带点的主机名，*.example.com 表示 example.com 下面的所有子域名，10.0.0.0/8 表示一个 IP 段。",
  badHost: "请填写服务器地址。",
  badPort: "端口是 1 到 65535 之间的数字。",

  pacUrl: "PAC 地址",
  pacScript: "脚本",
  fetchNow: "立即获取",
  fetched: (when) => `${when}获取。会留一份副本，所以这个模式也能放进自动切换里用。`,
  notFetched: "还没获取过。要放进自动切换里用，先获取一次。",
  pacNote: "对于 https 网址，Chrome 只把协议、主机和端口交给 PAC 脚本，路径看不到。",

  rules: "规则",
  rulesNote: "从上往下检查，第一条命中的规则说了算。",
  condition: "条件",
  pattern: "内容",
  target: "情景模式",
  note: "备注",
  types: {
    domain: "域名",
    host: "主机通配符",
    keyword: "主机关键字",
    hostRegex: "主机正则",
    url: "网址通配符",
    urlRegex: "网址正则",
    ip: "IP 段",
    list: "规则列表",
  },
  placeholders: {
    domain: "google.com",
    host: "*.example.com",
    keyword: "google",
    hostRegex: "^(www\\.)?example\\.(com|net)$",
    url: "http://example.com/files/*",
    urlRegex: "^https?://example\\.com/",
    ip: "192.168.0.0/16",
  },
  typeNotes: {
    domain: "这个域名和它下面的所有子域名，和 Clash 的 DOMAIN-SUFFIX 一样。",
    host: "*.x 匹配 x 本身和所有子域名；**.x 只匹配子域名。",
    keyword: "主机名里包含这段文字。",
    hostRegex: "用正则表达式匹配主机名。",
    url: "用通配符匹配整个网址。https 网址的路径对代理不可见。",
    urlRegex: "用正则表达式匹配整个网址。https 网址的路径对代理不可见。",
    ip: "只对直接用 IP 访问的地址生效，除非打开了 IP 解析。",
    list: "订阅列表里的每一条。",
  },
  badPattern: "这条规则的内容无效。",
  addRuleRow: "加一条规则",
  addListRule: "使用规则列表",
  moveUp: "上移",
  moveDown: "下移",
  enabled: "启用",
  fallback: "其余所有网站",
  policies: "列表里的策略",
  policiesNote: "这个列表每行都指定了一个策略。可以给每个策略单独选情景模式；不选的话，DIRECT 直接连接，其余走这条规则的情景模式。",
  exceptions: "例外（@@ 开头的行）走",
  noLists: "还没有规则列表，先到“规则列表”里添加。",
  test: "测试网址",
  testPlaceholder: "https://www.example.com/",
  answer: "PAC 结果",
  path: "经过",
  warnings: "问题",
  warningText: (w) =>
    w.startsWith("loop") ? "两个自动切换模式互相指向对方，循环已被截断。" : w.startsWith("missing list") ? "有规则用了一个已经不存在的列表。" : w.startsWith("missing profile") ? "有规则指向一个已经不存在的情景模式，这部分改为直接连接。" : w.startsWith("empty PAC") ? "用到的 PAC 模式还没获取脚本，这部分改为直接连接。" : w,

  listsIntro: "填地址订阅规则列表，或者直接粘贴。域名规则是查表匹配的，列表再长也不会拖慢上网。",
  newList: "添加规则列表",
  listName: "名称",
  listUrl: "地址",
  listText: "或者粘贴列表内容",
  format: "格式",
  formats: { auto: "自动识别", clash: "Clash 规则", autoproxy: "AutoProxy / GFWList", switchy: "SwitchyOmega", domains: "域名列表" },
  useIn: "加到",
  sendMatches: "命中的走",
  dontUse: "先不加规则",
  addList: "添加列表",
  adding: "正在获取…",
  update: "立即更新",
  updating: "正在更新…",
  updateAll: "全部更新",
  entries: (n) => `${n.toLocaleString()} 条`,
  skippedCount: (n) => `跳过 ${n.toLocaleString()} 条`,
  updatedAt: (when) => `${when}更新`,
  pasted: "手动粘贴",
  showSkipped: "查看跳过的行",
  hideSkipped: "收起跳过的行",
  skipWhy: {
    unsupported: "浏览器拿不到这类信息",
    ruleSet: "引用了别的列表，请把那个列表的地址加进来",
    invalid: "格式不对",
    condition: "依赖时间或域名层级",
    reject: "代理设置只能转发，做不到拦截（REJECT）",
  },
  skippedNote: "GEOIP、GEOSITE、PROCESS-NAME、端口和逻辑规则需要的信息，浏览器的代理设置拿不到。下面只列出前 200 条。",
  listError: (e) => `上次更新失败：${e}。仍在使用之前的版本。`,
  listEmpty: "这个列表里没有能用的规则。",
  replaceText: "用粘贴的内容替换",
  save: "保存",
  cancel: "取消",

  exportTitle: "导出",
  exportNote: "所有内容打包成一个文件：情景模式、规则、设置和每个列表的内容。",
  includeLogins: "包含代理密码",
  exportBtn: "下载备份",
  importTitle: "导入",
  importNote: "可以是本扩展的备份，也可以是 SwitchyOmega / ZeroOmega 的备份（.bak 或 .json）。",
  chooseFile: "选择文件",
  pasteBackup: "或者粘贴到这里",
  read: "读取",
  problems: { notJson: "这不是备份文件（不是 JSON）。", unknown: "认不出这是什么备份。", schema: "这是旧版 SwitchyOmega 的备份，请在 SwitchyOmega 里打开后重新导出。" },
  found: (from, profiles, lists) => `${from}：${profiles} 个情景模式，${lists} 个列表。`,
  fromNames: { veer: "Veer 备份", switchyomega: "SwitchyOmega 备份" },
  notesTitle: "有些内容没能原样导入",
  noteText: (n) =>
    n.kind === "condition"
      ? `${n.profile}：${n.count} 条 ${n.type} 规则没有导入（依赖时间或域名层级）。`
      : n.kind === "perScheme"
        ? `${n.profile}：按协议分别设置的代理合并成了一个（取默认或 HTTP 的那个）。`
        : n.kind === "keyword"
          ? `${n.profile}：${n.count} 条关键字规则按 SwitchyOmega 原来的意思导入，只对 http 网址生效。`
          : n.kind === "virtual"
            ? `${n.profile}：虚拟情景模式改成了直接引用它指向的模式。`
            : n.kind === "pacFile"
              ? `${n.profile}：读不到本地 PAC 文件，请把脚本内容粘贴到这个模式里。`
              : `${n.profile}：指向的“${n.target}”不在备份里，改为直接连接。`,
  addAll: "加到现有设置里",
  replace: "全部替换",
  replaceConfirm: "用这份备份替换现在所有的情景模式、列表和设置？",
  imported: "已导入。有地址的列表正在获取。",

  refresh: "自动更新列表和 PAC 地址",
  refreshOptions: { 0: "不自动更新", 6: "每 6 小时", 12: "每 12 小时", 24: "每天", 72: "每 3 天", 168: "每周" },
  resolveIp: "IP 规则先解析域名",
  resolveIpNote: "打开后，IP 段规则也会匹配解析到这个段里的域名。代价是每个请求都要先等 DNS 查询，不需要就别开。",
  badge: "在工具栏图标上显示情景模式的首字母",
  quickSwitch: "弹窗里“添加规则”加到",
  language: "语言",
  languages: { auto: "跟随浏览器", en: "English", zh: "中文" },
  privacy: "除了你添加的列表和 PAC 地址，扩展不会自己发任何请求。所有设置都只保存在这个浏览器里。",
  website: "2140s.com 上的更多工具",
  ago: (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return "刚刚";
    if (m < 60) return `${m} 分钟前`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h} 小时前`;
    return `${Math.round(h / 24)} 天前`;
  },
};

export const strings: Record<Lang, Strings> = { en, zh };

export function langOf(setting: "auto" | Lang): Lang {
  if (setting !== "auto") return setting;
  const ui = (typeof chrome !== "undefined" && chrome.i18n?.getUILanguage ? chrome.i18n.getUILanguage() : navigator.language).toLowerCase();
  return ui.startsWith("zh") ? "zh" : "en";
}
