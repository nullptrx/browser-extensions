# Couplet：上架材料

Chrome 应用商店和 Edge 加载项要填的内容都在这里，照着复制粘贴。图片在 `couplet/store/images/`，用 `node --import ./scripts/checks/hooks.mjs couplet/store/shots.mjs` 重新生成（要先 `npm run couplet:build`）。截图里的文章、视频和电子书是自己写的示例，译文是手写的，由脚本里一个本地的假 AI 服务返回，不联网。上传的 zip 用 `npm run couplet:zip` 打包，输出到 `couplet/release/`。

- 注册：Chrome https://chrome.google.com/webstore/devconsole （一次性 5 美元，要两步验证）；Edge https://partner.microsoft.com/dashboard/microsoftedge/overview （免费）。
- 隐私政策地址：`https://www.2140s.com/extensions/privacy/`（中文 `https://www.2140s.com/zh/extensions/privacy/`），Couplet 那一节在这一页上。**网站发布后 Couplet 这一节才在线上，提交前要先发布网站。**
- 支持/主页地址：`https://www.2140s.com/`，支持邮箱 `support@2140s.com`。
- 类别：Chrome 选“工具”（Tools）；Edge 选“生产力”（Productivity）。
- 语言：英语为默认，另加简体中文（扩展里已有 `_locales/zh_CN`）。
- 名称和一句话简介来自扩展本身（`couplet/public/_locales`），商店里不用另填：
  - en：Couplet — Read any page in two languages: translations under each paragraph, hover and selection, typing, YouTube subtitles, PDFs.
  - zh：Couplet — 每段原文下面显示译文，双语对照阅读网页。支持悬停和划词翻译、输入框翻译、YouTube 双语字幕、PDF 和电子书翻译。
- 商店文案里不要提别的翻译扩展的名字。

## 详细说明（English）

```
Couplet shows each paragraph of a web page with its translation right underneath, so you can read in two languages at once. Or switch to the translation alone.

WEB PAGES
• Translates as you scroll, keeping links, bold text and inline code in place.
• Skips text that is already in your language and code blocks; menus and sidebars are translated too, unless you choose the main content only.
• Content the page loads later is translated too.
• 16 styles for the translation, from plain to underlined, highlighted or blurred until you hover, plus your own CSS.
• Per-site rules: always translate, never translate, which part of the page, bilingual or translation only.

HOVER, SELECT, TYPE
• Hold Shift over a paragraph to translate just that one.
• Select text for a bubble with the translation, a dictionary entry for single words, copy, and read-aloud in the best voice on your computer.
• Tap space three times in any text box to replace what you wrote with its translation. Start with /ja (or any language code) to choose the language; undo brings the original back.

VIDEO AND PICTURES
• Bilingual subtitles for YouTube captions and any video with subtitle tracks: translation alone or both lines, in your own font, colour, background and size, or matching the video's own captions. Save YouTube captions as an SRT file.
• Translate the text inside pictures with an AI model that can read images; the translation is drawn over the original.

DOCUMENTS
• PDF, EPUB, SRT, VTT and ASS subtitles, Markdown, text and HTML, from your computer or a link.
• Download in two languages: an EPUB stays an EPUB, subtitles keep their timing. Print a PDF with the translation under each paragraph.

TRANSLATION SERVICES
• No key needed: Google Translate, and the translator built into Chrome (on your device).
• With your own key: OpenAI and any OpenAI-compatible service (DeepSeek, OpenRouter, Groq, Kimi, Qwen, Zhipu, SiliconFlow, xAI, or Ollama and LM Studio on your own computer), Claude and Claude-compatible services, Gemini, DeepL and Microsoft Translator.
• Tune each AI service on its own: requests per second, how many at once, batch size, temperature, and extra fields for the request.
• Pick a different service for pages, selection, typing, subtitles, documents and pictures, and give a site its own.
• For AI: experts for tech docs, papers, news, fiction, law, medicine and more, picked by site or written by you, and styles for idiomatic, plain or spoken translations; a glossary of terms; and a privacy mode that hides e-mail addresses, phone numbers and card numbers before sending.

PRIVACY
Text goes only to the translation service you choose, and only when you ask for a translation (or open a page set to translate automatically). Keys and settings stay in this browser. Translations are cached on your device. No accounts, analytics or ads.

English and Chinese.
```

## 详细说明（中文）

```
Couplet 把网页每一段的译文放在原文正下方，一边读原文一边看译文；也可以只看译文。

网页翻译
• 滚到哪翻到哪，链接、加粗和行内代码都留在原位。
• 已经是你母语的段落和代码块不翻；菜单、侧栏也一起翻，也可以设成只翻正文。
• 网页后来加载的内容也会接着翻。
• 译文有 16 种样式：普通、下划线、高亮、模糊（鼠标移上去才显示）等，也可以写自己的 CSS。
• 按网站设置：总是翻译、从不翻译、只翻网页的哪一部分、双语对照还是只看译文。

悬停、划词、输入框
• 鼠标停在段落上按一下 Shift，只翻这一段。
• 选中文字弹出译文，单个词还有词典释义，可以复制，也可以朗读（自动挑这台电脑上最好听的声音）。
• 在任何输入框里连按三下空格，把写好的内容换成译文。开头写 /ja（或其他语言代码）指定语言，撤销就能换回原文。

视频和图片
• YouTube 字幕和带字幕轨的视频显示双语字幕：可以只看译文，也可以上下两行对照；字体、颜色、背景、大小自己挑，或者跟视频原来的字幕保持一样。YouTube 字幕还能存成 SRT 文件。
• 用能看图的 AI 识别图片里的文字，译文直接盖在原文位置上。

文档翻译
• 支持 PDF、EPUB、SRT / VTT / ASS 字幕、Markdown、纯文本和 HTML，可以从电脑选，也可以填链接。
• 下载双语版：EPUB 还是 EPUB，字幕时间轴不变；PDF 可以每段原文下面带译文打印出来。

翻译服务
• 不用密钥：谷歌翻译，以及 Chrome 自带的本机翻译。
• 填自己的密钥：OpenAI 及所有兼容 OpenAI 接口的服务（DeepSeek、OpenRouter、Groq、Kimi、通义千问、智谱、硅基流动、xAI，或者自己电脑上的 Ollama、LM Studio）、Claude 及兼容 Claude 接口的服务、Gemini、DeepL、微软翻译。
• 每个 AI 服务可以单独调：每秒几次请求、同时发几个、一次翻多少段、温度，以及请求里额外带的字段。
• 网页、划词、输入框、字幕、文档、图片可以各用各的服务，某个网站也可以单独指定。
• 用 AI 时有技术文档、论文、新闻、小说、法律、医学等专家，按网站自动挑，也可以自己写；想要意译、通俗或口语的译文，也各有一位；还能设术语表；隐私模式会在发送前隐去邮箱、电话、卡号。

隐私
文字只发给你选的翻译服务，而且只在你要求翻译（或打开设成自动翻译的网页）时才发。密钥和设置只存在这个浏览器里，译文缓存在本机。不用注册，没有统计和广告。

支持中文和英文。
```

## 单一用途（Single purpose）

```
Translates what the user is reading into their language and shows it next to the original: web pages, selected text, text being typed, video subtitles, text in pictures, and documents the user opens.
```

## 权限理由（Permission justification）

每个权限一栏，Chrome 后台“隐私权”标签页里逐条填。

| 权限 | 填写内容 |
|---|---|
| `storage` | Saves the user's settings (languages, translation services and their API keys, site rules, glossary) in the browser. |
| `unlimitedStorage` | Translations are cached on the device (IndexedDB) so the same text isn't sent to the translation service again; a few long pages or a book can exceed the default quota. The user can limit how long entries are kept or clear the cache. |
| `contextMenus` | Adds right-click items: translate this page, translate the selection, translate this picture, translate this PDF, and open the documents page. |
| Host permission `<all_urls>` | (1) The content script translates the page the user is reading, on whatever site that is: it reads the page's text and inserts the translations next to the original. (2) Sends text to the translation service the user chose, which can be any address (for example a self-hosted OpenAI-compatible server). (3) Downloads a picture or document the user asked to translate from its own address. Nothing is sent anywhere else. |
| 远程代码（Remote code） | 选 **No, I am not using remote code**。所有代码都打包在扩展里（包括 pdf.js 和它的 worker）；翻译服务返回的只是文字，当作数据处理。 |

## 数据使用（Data usage）

Chrome 后台的勾选项：

- 收集的数据类型：勾 **网站内容（Website content）**。说明：用户要求翻译时，把要翻的文字（以及要翻的图片）发给用户自己选的翻译服务，用来得到译文；不发给我们，不用于其他目的。如果用户在输入框里翻译自己写的内容，审核可能还会要求勾“个人通信”（Personal communications），照实勾上，说明相同。
- 其他类型（个人身份信息、健康、财务、身份验证信息、位置、网络历史记录、用户活动）都不勾。API 密钥只发给它所属的服务，用来调用该服务。
- 三条声明全部勾选：
  - I do not sell or transfer user data to third parties, outside of the approved use cases
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - I do not use or transfer user data to determine creditworthiness or for lending purposes

## 图片

| 用途 | 尺寸 | 文件 |
|---|---|---|
| 商店图标 | 128×128 | `couplet/public/icons/icon-128.png` |
| 截图（至少 1 张，最多 5 张） | 1280×800 | `images/{en,zh}-1-page.png` … `{en,zh}-5-services.png` |
| 小宣传图（Chrome 必填） | 440×280 | `images/{en,zh}-promo-small.png` |
| 大宣传图（Edge 可选） | 1400×560 | `images/{en,zh}-promo-large.png` |

中文商店页上传 `zh-*`，英文的上传 `en-*`。英文截图是法语网页译成英文，中文截图是英文网页译成中文。

## 审核备注（Notes for reviewers / Edge 的“认证说明”）

```
No account or API key is needed to test. After installing:
1. Open any article in a language other than your browser's (for example https://fr.wikipedia.org/wiki/Pain) and press Alt+A, or click the toolbar icon and "Translate this page". Google Translate is the default service and needs no key.
2. Select some text to see the translation bubble; hold Shift over a paragraph to translate just that one.
3. Open a YouTube video with captions turned on to see bilingual subtitles.
4. Click "Translate a document" in the popup and open a PDF or EPUB.
Translating pictures needs the reviewer's own key for an AI service that reads images (OpenAI, Claude or Gemini). The extension sends text only to the translation service selected in its settings.
```

## 提交前检查

1. 网站已发布，隐私政策页能打开，而且有 Couplet 一节（中英文）。
2. `manifest.json` 的 `version` 每次上传都要比上次大。
3. `npm run couplet:zip` 重新打包；zip 里根目录直接是 `manifest.json`，并且有 `pdfjs/` 文件夹（构建时复制进去的，没有它 PDF 打不开）。
4. 在正式版 Chrome 里手动加载 `couplet/dist` 试一遍：真实的谷歌翻译、真实的 YouTube 字幕、浏览器自带翻译（目前只在 Chrome for Testing 里用假服务测过，谷歌接口在 Node 里实测过）。
