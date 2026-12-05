# Toolbelt、Veer 和 Couplet

三个 Chrome / Edge 浏览器扩展（Manifest V3）。不用注册，没有统计，不会把任何东西发给我们。Couplet 要翻译的文字只发给你选的翻译服务。

[English](README.md)

## Toolbelt

常用的开发小工具，可以在弹窗、标签页或独立窗口里用：

- **JSON**：格式化、校验、修复；树形浏览、编辑节点、比对两份 JSON；转成 YAML、CSV、TypeScript、Go。打开的网页本身是 JSON（包括 JSONP）时，自动显示成可折叠、可搜索的树。
- **编码解码**：Base64、URL、十六进制、HTML 实体、Unicode 转义、JWT、查询参数和 Cookie、protobuf、gzip、哈希。
- **时间戳**：Unix 时间和日期互转，支持任意时区和批量转换。
- **二维码**：给链接、Wi-Fi、名片等生成二维码，可以换颜色、加 logo；也能从图片或摄像头识别。
- **代码**：JavaScript、CSS、HTML 的美化、压缩和混淆。
- **进制转换**、**图片转 Base64 / data URI**、**密码生成**、**两步验证码（TOTP）**：生成可以用 Google Authenticator、Microsoft Authenticator 扫描的密钥，或者核对验证码。

权限只有 `storage`。内容脚本只在你的设备上判断网页是不是 JSON，不记录、不发送任何内容。

## Veer

一键切换浏览器代理，或者按规则给每个网站选代理，用法和 SwitchyOmega 类似。

- **情景模式**：代理服务器（HTTP、HTTPS、SOCKS5、SOCKS4，可设置不走代理的地址）；PAC 脚本（填地址或直接写）；带规则的自动切换；直接连接；系统代理。
- **规则**：域名、主机通配符、关键字、正则、网址通配符或正则、IP 段，以及订阅的规则列表，从上往下匹配。
- **规则列表**：Clash 规则和 rule-provider、AutoProxy / GFWList（明文或 Base64）、SwitchyOmega 规则列表、纯域名列表，按设定的间隔自动更新。Clash 的每个策略都可以单独指定情景模式。域名规则编译成 PAC 脚本里的哈希表，10 万行的列表和短列表一样快（每个请求约 4 微秒）。
- **看得清**：弹窗里显示当前网站命中了哪条规则、走哪个代理；设置页可以测试任意网址；工具栏图标显示当前标签页所走代理的首字母。
- **代理登录**自动填写，每个请求只填一次。
- 可以导入 **SwitchyOmega / ZeroOmega 备份**，没能原样导入的内容会逐条列出。

浏览器做不到、所以 Veer 也不做的：Clash 的 GEOIP、GEOSITE、PROCESS-NAME、端口和逻辑规则，以及 REJECT。这些行会被跳过，并在列表页说明原因。SOCKS5 一律由代理解析域名（等同 `socks5h`）；Chrome 不支持给 SOCKS 代理发送用户名密码。

权限：`proxy`、`storage`、`unlimitedStorage`、`alarms`、`webRequest` 和 `webRequestAuthProvider`（代理登录），以及所有网站的访问权限（下载你添加的列表、代理登录、显示当前标签页走哪个代理）。Veer 自己只访问你添加的列表和 PAC 地址。

## Couplet

双语读网页：每段原文下面跟着译文，也可以只看译文。名字取自 couplet（对联、成对的两行诗）：原文一行，译文一行。

- **网页**：滚到哪翻到哪，链接、加粗、行内代码都保留；已经是你母语的段落、代码块、导航和页脚默认跳过（用“翻译整个网页”就连这些一起翻）。网页后来加载的内容也会翻。译文有 16 种样式，可以写自己的 CSS，也可以按网站设置：总是翻、从不翻、翻哪部分、用哪种显示方式。
- **悬停**在段落上按一下键（默认 Shift），只翻这一段。**划词**弹出译文，单个词还有词典释义，可以朗读、复制。
- **输入框**：在任何输入框里连按三下空格，把写好的内容换成译文；开头写 `/ja ` 指定语言，`//` 后面的才翻。撤销就能换回原文。
- **视频字幕**：YouTube 和带字幕轨的视频显示双语字幕；YouTube 字幕可以存成 SRT。
- **图片**：用能看图的 AI 识别图里的文字，把译文直接盖在原处。
- **文档**：PDF、EPUB、SRT / VTT / ASS 字幕、Markdown、纯文本和 HTML，可以从电脑选，也可以填链接。翻完下载双语版（EPUB 还是 EPUB，字幕时间轴不变），或者直接打印。
- **翻译服务**：谷歌和浏览器自带的本机翻译不用密钥。填自己的密钥可以用 OpenAI 及所有兼容 OpenAI 接口的服务（DeepSeek、OpenRouter、Groq、Kimi、通义千问、智谱、硅基流动、xAI、Ollama、LM Studio 等）、Claude、Gemini、DeepL 和微软翻译。每项功能可以各用各的。
- **AI 相关**：可以改提示词；术语表（谷歌、DeepL 这些机器翻译也能用）；隐私模式会在发送前把邮箱、电话、卡号之类换成占位符，翻完再换回来。
- 译文缓存在本机；设置可以备份，选择带不带密钥。

权限：`storage`、`unlimitedStorage`（译文缓存）、`contextMenus`，以及所有网站的访问权限（翻译你打开的网页，下载你要翻译的图片和文档）。文字只发给你给这项功能选的服务，密钥只存在这个浏览器里。

## 隐私

见[隐私政策](https://www.2140s.com/zh/extensions/privacy/)。简单说：设置只保存在你的浏览器里，三个扩展都没有统计、广告和追踪。

## 从源码安装

需要 Node.js 22.18 或更高版本。

```bash
npm install
npm run build
```

然后打开 `chrome://extensions`（或 `edge://extensions`），打开“开发者模式”，点“加载已解压的扩展程序”，选择 `toolbelt/dist`、`veer/dist` 或 `couplet/dist`。

## 开发

```
shared/     JSON、编解码、时间戳、二维码工具，通用控件和共用样式
toolbelt/   Toolbelt：弹窗、工具页、JSON 页面查看器、内容脚本、service worker
veer/       Veer：弹窗、设置页、service worker；core/ 是规则引擎和列表解析
couplet/      Couplet：弹窗、设置页、文档页、内容脚本、service worker；core/ 是翻译引擎和各种解析
scripts/    打包 zip 和各项检查
```

```bash
npm run toolbelt:dev   # 在 http://localhost:5180 调试 Toolbelt 的页面（没有 chrome.* 接口，设置存在 localStorage）
npm run veer:dev       # 在 http://localhost:5181 调试 Veer 的弹窗和设置页（不会真的改代理）
npm run couplet:dev      # 在 http://localhost:5182 调试 Couplet 的弹窗、设置页和文档页
npm run typecheck
npm test               # 用 Node 跑逻辑检查
npm run veer:zip       # 打包上架用的 zip 到 veer/release/（toolbelt:zip 同理）
```

`npm test` 一共约 3.3 万项检查：规则引擎和它生成的 PAC 脚本在随机地址上逐个对照、每种列表格式、RFC 里的 TOTP 测试向量、各种编解码等。`scripts/checks/browser/` 里的检查会把构建好的扩展装进无界面的 Chrome for Testing 实际操作；Veer 的检查会启动两个本地代理，核对每个请求真正走了哪里；Couplet 的检查用一个假的 AI 服务，核对发出去的内容和每段译文放的位置。详见 [scripts/checks/README.md](scripts/checks/README.md)。

三个扩展都有中英文界面。新增文案要同时写进中英文两份 `strings.ts`，中文按中文读者的习惯单独写，不逐句翻译。

## 致谢

Veer 的规则语义（主机通配符、AutoProxy、SwitchyOmega 备份格式）参照 [SwitchyOmega](https://github.com/FelisCatus/SwitchyOmega) 的文档和源码实现，没有复制它的代码。Clash 规则的处理参照 [mihomo](https://wiki.metacubex.one/) 的文档。Couplet 用 [pdf.js](https://github.com/mozilla/pdf.js) 读 PDF，用 [JSZip](https://github.com/Stuk/jszip) 读写 EPUB。Toolbelt 用到了 [javascript-obfuscator](https://github.com/javascript-obfuscator/javascript-obfuscator)、[terser](https://github.com/terser/terser)、[csso](https://github.com/css/csso)、[html-minifier-terser](https://github.com/terser/html-minifier-terser)、[js-beautify](https://github.com/beautifier/js-beautify)、[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 和 [jsQR](https://github.com/cozmo/jsQR)。

## 许可证

[GPL-3.0](LICENSE)。Copyright © 2026 2140 Studio。
