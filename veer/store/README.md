# Veer：上架材料

Chrome 应用商店和 Edge 加载项要填的内容都在这里，照着复制粘贴。图片在 `veer/store/images/`，用 `node --import ./scripts/checks/hooks.mjs veer/store/shots.mjs` 重新生成（要先 `npm run veer:build`）。上传的 zip 用 `npm run veer:zip` 打包，输出到 `veer/release/`。

- 注册：Chrome https://chrome.google.com/webstore/devconsole （一次性 5 美元，要两步验证）；Edge https://partner.microsoft.com/dashboard/microsoftedge/overview （免费）。
- 隐私政策地址：`https://www.2140s.com/extensions/privacy/`（中文 `https://www.2140s.com/zh/extensions/privacy/`）。**网站发布后这个地址才存在，提交前要先发布网站。**
- 支持/主页地址：`https://www.2140s.com/`，支持邮箱 `support@2140s.com`。
- 类别：Chrome 选“工具”（Tools）；Edge 选“开发人员工具”或“生产力”（Productivity）。
- 语言：英语为默认，另加简体中文（扩展里已有 `_locales/zh_CN`）。
- 名称和一句话简介来自扩展本身（`veer/public/_locales`），商店里不用另填：
  - en：Veer: switch proxies by site — Switch proxies in one click, or route each site by your own rules, Clash or GFWList rule lists, or a PAC script.
  - zh：Veer：按网站自动切换代理 — 一键切换代理服务器，或者按自己写的规则、订阅的规则列表（支持 Clash 和 GFWList）、PAC 脚本让每个网站自动走对应的代理。

## 详细说明（English）

```
Veer switches your browser's proxy in one click, or picks a proxy for each site automatically.

PROFILES
• Proxy server: HTTP, HTTPS, SOCKS5 or SOCKS4, with a list of addresses that skip the proxy. Works with a local Clash, V2Ray or similar client (127.0.0.1:7890 is set up for you).
• Auto switch: rules by domain, host wildcard, keyword, regular expression, URL or IP range, checked from the top. Send each match to a proxy, to direct, or to another profile.
• PAC script: from an address or written in the options page.
• Direct and System proxy are always there.

RULE LISTS
• Subscribe by address or paste a list: Clash rules and rule providers, AutoProxy / GFWList (plain or Base64), and plain domain lists.
• Clash policy names can each go to a different profile; DIRECT goes direct.
• Lists update on a schedule you choose. Lines a browser can't use (GEOIP, PROCESS-NAME, REJECT and so on) are listed with the reason, never dropped silently.
• Domain rules are looked up in a table, so a list of 100,000 lines doesn't slow browsing.

EVERYDAY USE
• The popup shows which profile the current site uses and which rule sent it there. Add a rule for the site in two clicks.
• The popup also lists every domain the page uses and marks the ones that failed. Send a whole site through a proxy just for now, or keep it as a rule.
• The toolbar icon takes the colour of the proxy the current tab goes through, and turns grey when it goes direct.
• Test any address in the options page to see exactly which rule matches, and see how many requests each rule has decided.
• Proxy logins are filled in automatically.

BACKUPS
• Export every profile, rule and list to one file, and import it on another computer.
• Backups from other proxy extensions (.bak or .json) can be imported too. Anything that can't be carried over exactly is listed.

PRIVACY
Your settings and proxy passwords stay in this browser. The extension has no analytics or ads, and connects to the internet only to download the rule lists and PAC addresses you add.

English and Chinese.
```

## 详细说明（中文）

```
Veer：一键切换浏览器代理，或者按网站自动选代理。

情景模式
• 代理服务器：HTTP、HTTPS、SOCKS5、SOCKS4，可以设置不走代理的地址。配合本机的 Clash、V2Ray 等客户端使用（默认已填好 127.0.0.1:7890）。
• 自动切换：按域名、主机通配符、关键字、正则表达式、网址或 IP 段写规则，从上往下匹配，命中的走代理、直连或另一个情景模式。
• PAC 脚本：填地址，或者直接在设置页里写。
• 始终可选“直接连接”和“系统代理”。

规则列表
• 填地址订阅或直接粘贴：Clash 规则和 rule-provider、AutoProxy / GFWList（明文或 Base64）、纯域名列表。
• Clash 的每个策略名都可以单独指定情景模式，DIRECT 直接连接。
• 按你设定的间隔自动更新。浏览器用不了的规则（GEOIP、PROCESS-NAME、REJECT 等）会列出来并说明原因，不会悄悄丢掉。
• 域名规则查表匹配，10 万行的列表也不会拖慢上网。

日常使用
• 弹窗里能看到当前网站走哪个情景模式、命中了哪条规则，两下就能给当前网站加规则。
• 弹窗还列出本页用到的所有域名，打不开的会标出来；整个网站走哪儿，可以临时改，也可以记成规则。
• 工具栏图标随当前标签页变色：走哪个代理就是哪个代理的颜色，直连是灰色。
• 在设置页里输入任意网址，测试它命中哪条规则；每条规则管了多少请求也看得到。
• 代理需要登录时自动填写用户名和密码。

备份
• 情景模式、规则和列表都能导出成一个文件，到另一台电脑上导入就行。
• 也能导入其他代理扩展的备份（.bak 或 .json），没能原样导入的内容会逐条列出。

隐私
设置和代理密码只保存在这个浏览器里。没有统计和广告；扩展自己联网只为下载你添加的规则列表和 PAC 地址。

支持中文和英文。
```

## 单一用途（Single purpose）

```
Sets the browser's proxy: switches between proxy servers the user enters, and picks a proxy for each site by the user's own rules, subscribed rule lists or a PAC script.
```

## 权限理由（Permission justification）

每个权限一栏，Chrome 后台“隐私权”标签页里逐条填。

| 权限 | 填写内容 |
|---|---|
| `proxy` | The extension's only purpose is to set the browser's proxy configuration (direct, fixed proxy server, or a PAC script generated from the user's rules). |
| `storage` | Saves the user's profiles, rules, rule lists and settings in the browser. |
| `unlimitedStorage` | Subscribed rule lists (for example Clash rule providers or GFWList) can be several megabytes; they are stored locally so routing works offline and without re-downloading. |
| `alarms` | Updates subscribed rule lists and PAC addresses on the schedule the user chooses (daily by default, can be turned off). |
| `webRequest` | Needed together with webRequestAuthProvider to receive proxy authentication challenges (onAuthRequired). Also used, without blocking, to note which hosts the page in each tab requested and which of those requests failed, so the popup can show them and the user can choose a proxy for a failing site. These notes are kept in memory only (chrome.storage.session), cleared when the tab closes and when the browser closes, and never sent anywhere. No request is changed. |
| `webRequestAuthProvider` | When a proxy server the user configured asks for a login, the extension answers with the user name and password the user saved for that server. Only proxy challenges (isProxy) from that exact host and port are answered, once per request. |
| Host permission `<all_urls>` | (1) Download rule lists and PAC scripts from addresses the user adds, which can be on any host. (2) Receive authentication challenges from the user's proxy for requests to any site. (3) Read the current tab's address to show on the toolbar icon which proxy that site goes through. (4) See which hosts a tab's page loads from and which requests failed, for the popup's list of the page's domains (kept in memory only). Nothing is sent anywhere. |
| 远程代码（Remote code） | 选 **No, I am not using remote code**。PAC 脚本由浏览器的代理引擎运行，不在扩展里执行；规则列表只当作数据解析。 |

## 数据使用（Data usage）

Chrome 后台的勾选项：

- 收集的数据类型：**全部不勾**。扩展会在本地看当前网址（为了选代理和显示图标），并在内存里记下每个标签页请求过的主机和失败的请求（标签页关闭、浏览器关闭即清除），这些都不写入磁盘、不发送，按商店的定义不算收集。若审核要求勾选，勾“网络历史记录”（Web history）并说明只在本地使用、不传输。
- 三条声明全部勾选：
  - I do not sell or transfer user data to third parties, outside of the approved use cases
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - I do not use or transfer user data to determine creditworthiness or for lending purposes

## 图片

| 用途 | 尺寸 | 文件 |
|---|---|---|
| 商店图标 | 128×128 | `veer/public/icons/icon-128.png` |
| 截图（至少 1 张，最多 5 张） | 1280×800 | `images/{en,zh}-1-popup.png` … `{en,zh}-5-backup.png` |
| 小宣传图（Chrome 必填） | 440×280 | `images/{en,zh}-promo-small.png` |
| 大宣传图（Edge 可选） | 1400×560 | `images/{en,zh}-promo-large.png` |

中文商店页上传 `zh-*`，英文的上传 `en-*`。

## 审核备注（Notes for reviewers / Edge 的“认证说明”）

```
No account or server is needed to test. After installing:
1. Click the toolbar icon and choose "Proxy" to use a proxy at 127.0.0.1:7890, or open Options to enter any HTTP/SOCKS proxy.
2. Choose "Auto" and add a rule for the current site from the popup, or open Options > Rule lists and add a list, e.g. https://raw.githubusercontent.com/gfwlist/gfwlist/master/gfwlist.txt
3. Options > Import and export reads backups from this and other proxy extensions.
The extension makes no network requests except downloading lists and PAC files the user adds.
```

## 提交前检查

1. 网站已发布，隐私政策地址能打开（中英文）。
2. `manifest.json` 的 `version` 每次上传都要比上次大。
3. `npm run veer:zip` 重新打包；zip 里根目录直接是 `manifest.json`。
4. 在正式版 Chrome 里装上 `veer/dist` 试一遍（浏览器检查跑在 Chrome for Testing 上，正式版 Chrome 不接受 `--load-extension`，要在 chrome://extensions 里“加载已解压的扩展程序”）。
