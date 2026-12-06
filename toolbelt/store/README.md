# Toolbelt：上架材料

Chrome 应用商店要填的内容都在这里（只上 Chrome），照着复制粘贴。图片在 `toolbelt/store/images/`，用 `node toolbelt/store/shots.mjs` 重新生成（要先 `npm run toolbelt:build`，要 python3 和 Pillow 画图标）。截图里的订单、用户列表和 JWT 都是编的示例。上传的 zip 用 `npm run toolbelt:zip` 打包，输出到 `toolbelt/release/`。

- 隐私政策地址：`https://www.2140s.com/extensions/privacy/`（中文 `https://www.2140s.com/zh/extensions/privacy/`），Toolbelt 那一节在这一页上。**网站发布后 Toolbelt 这一节才在线上，提交前要先发布网站。**
- 支持/主页地址：`https://www.2140s.com/`，支持邮箱 `support@2140s.com`。
- 类别：选“开发者工具”（Developer Tools）。
- 语言：英语为默认，另加简体中文（扩展里已有 `_locales/zh_CN`）。
- 名称和一句话简介来自扩展本身（`toolbelt/public/_locales`），商店里不用另填。名称只用“Toolbelt”，不加副标题。简介最多 132 个字符，现在英文 123、中文 62：
  - en：Toolbelt — Developer tools on your device: JSON viewer and editor, encoders, timestamps, QR codes, code formatter, passwords and more.
  - zh：Toolbelt — 常用开发工具放在一起：JSON 查看和编辑、编码解码、时间戳、二维码、代码美化压缩混淆、进制转换、密码生成。全部在本地运行。
- 商店文案里不要提别的扩展的名字。

## 详细说明（English）

```
Toolbelt puts the small tools developers reach for every day one click from the toolbar. Everything runs inside the extension: nothing you paste or open is sent anywhere.

JSON PAGES
• Open an API response or a .json file and it's shown as a tree you can fold, search and copy from, with formatted and raw views.
• Click a row for its path and value. Loose JSON (comments, single quotes, trailing commas) and JSONP are read too.
• "Edit in Toolbelt" opens the document in the JSON tool. Turn page formatting off any time.

THE TOOLS
• JSON: format, minify and repair; browse and edit as a tree; compare two documents; convert to YAML, CSV, TypeScript or Go.
• Encode and decode: Base64, URL, hex, Unicode escapes, HTML entities, string literals, MD5 and SHA hashes, gzip; take apart JWTs, URL parameters, cookies and Protobuf.
• Timestamp: Unix time to dates and back, in batches, with date maths and time zones.
• Beautify, minify, obfuscate: JavaScript, CSS and HTML.
• Number bases: binary, octal, decimal, hex and any base up to 36, with a bit view.
• QR code: make QR codes one by one or in batches, and read them from images.
• Image to Base64: data URIs, CSS and HTML snippets, and back to an image.
• Passwords and UUIDs: random passwords, UUID v4 and v7, secret keys.
• Two-factor codes (TOTP): make a secret and QR code for an authenticator app, and check its codes.

EVERYDAY USE
• Search the tools from the toolbar popup and open one in a tab or a window of its own.
• Light and dark themes follow your system.

PRIVACY
No network requests, no accounts, no analytics, no ads. The only permission is storage, for its settings. Two-factor secrets and generated passwords are not saved.

English and Chinese.
```

## 详细说明（中文）

```
Toolbelt 把开发时天天要用的小工具放在工具栏上，点一下就到。全部在扩展里运行，你粘贴或打开的内容不会发到任何地方。

JSON 网页
• 打开接口返回的 JSON 或 .json 文件，直接显示成可折叠、可搜索、可复制的树，也能切到格式化文本和原始内容。
• 点一行就能拿到它的路径和值。不严格的 JSON（带注释、单引号、末尾逗号）和 JSONP 也能读。
• “到 Toolbelt 里编辑”把整份文档带进 JSON 工具。不想自动美化，随时可以关掉。

工具
• JSON：格式化、压缩、修复；树形浏览和编辑节点；比对两份 JSON；转成 YAML、CSV、TypeScript、Go。
• 编码解码：Base64、URL、十六进制、Unicode 转义、HTML 实体、字符串字面量、MD5 和 SHA 摘要、gzip；拆开 JWT、URL 参数、Cookie 和 Protobuf。
• 时间戳：Unix 时间戳和日期互转，批量转换、日期计算、时区。
• 代码美化、压缩、混淆：JavaScript、CSS、HTML。
• 进制转换：二、八、十、十六进制和任意 2–36 进制互转，带位视图。
• 二维码：单个或批量生成二维码，从图片识别二维码。
• 图片转 Base64：转成 data URI、CSS 或 HTML 片段，也能转回图片。
• 密码和 UUID：随机密码、UUID v4 / v7、随机密钥。
• 两步验证码（TOTP）：生成密钥和二维码给验证器应用扫描，并核对它的验证码。

日常使用
• 在工具栏弹窗里搜索工具，在标签页或独立窗口里打开。
• 浅色和深色主题跟随系统。

隐私
不联网，不用注册，没有统计和广告。唯一的权限是存储，用来保存设置。两步验证的密钥和生成的密码不会保存。

支持中文和英文。
```

## 单一用途（Single purpose）

```
A set of small developer tools that run locally in the browser: viewing and editing JSON (including JSON pages the user opens), encoding and decoding, timestamps, code formatting, number bases, QR codes, images to Base64, passwords and two-factor codes.
```

## 权限理由（Permission justification）

每个权限一栏，Chrome 后台“隐私权”标签页里逐条填。

| 权限 | 填写内容 |
|---|---|
| `storage` | Saves three settings (whether to format JSON pages, the interface language, and whether tools open in a tab or a window) in chrome.storage.sync. |
| 内容脚本 / 主机权限（http、https、file 网页） | To format JSON pages, a small content script checks on the user's device whether the page just opened is a JSON document. If it is, the page is shown in the extension's own viewer; otherwise the script does nothing. It never changes other pages, records nothing and sends nothing. The user can turn this off in the settings. |
| 远程代码（Remote code） | 选 **No, I am not using remote code**。所有代码都打包在扩展里（包括代码美化、压缩、混淆用的库）；用户粘贴的代码只当作文本处理，不会执行。 |

## 数据使用（Data usage）

Chrome 后台的勾选项：

- 收集的数据类型：**全部不勾**。扩展不联网；JSON 页面的检查和各个工具的处理都在本机完成，不记录、不发送。
- 三条声明全部勾选：
  - I do not sell or transfer user data to third parties, outside of the approved use cases
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - I do not use or transfer user data to determine creditworthiness or for lending purposes

## 图片

| 用途 | 尺寸 | 文件 |
|---|---|---|
| 商店图标 | 128×128 | `toolbelt/public/icons/icon-128.png` |
| 截图（至少 1 张，最多 5 张） | 1280×800 | `images/{en,zh}-1-viewer.png` … `{en,zh}-5-code.png` |
| 小宣传图（Chrome 必填） | 440×280 | `images/{en,zh}-promo-small.png` |
| 顶部宣传图（Marquee，选填） | 1400×560 | `images/{en,zh}-promo-large.png` |

中文商店页上传 `zh-*`，英文的上传 `en-*`。截图顺序：1 JSON 网页、2 弹窗、3 JSON 工具、4 编码解码、5 代码美化。

## 审核备注（Notes for reviewers）

Chrome 的“测试说明”最多 500 个字符。

```
No account, key or server needed. After installing:
1. Open any JSON URL, e.g. https://api.github.com/repos/chromium/chromium - it is shown as a foldable tree.
2. Click the toolbar icon, search for a tool (e.g. "jwt" or "time") and open it. Most tools have a "Sample" or "Example" button.
To view local .json files, turn on "Allow access to file URLs" for the extension.
The extension makes no network requests.
```

## 提交前检查

1. 网站已发布，隐私政策页能打开，而且有 Toolbelt 一节（中英文）。
2. `manifest.json` 的 `version` 每次上传都要比上次大。
3. `npm run toolbelt:zip` 重新打包；zip 里根目录直接是 `manifest.json`。
4. 在正式版 Chrome 里“加载已解压的扩展程序”装上 `toolbelt/dist` 试一遍：打开一个 JSON 网址，弹窗里打开几个工具。
