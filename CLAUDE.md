# browser-extensions

三个开源 Chrome 浏览器扩展（Manifest V3，GPL-3.0）：**Toolbelt**（开发小工具，FeHelper 类）、**Veer**（代理切换，SwitchyOmega 类）和 **Couplet**（双语网页翻译，沉浸式翻译类）。从 2140 Studio 的网站仓库（`../2140s`，私有）里独立出来；隐私政策页仍放在网站上：`https://www.2140s.com/extensions/privacy/`。

## 规矩

- **不要发布。** 仓库已经公开在 GitHub（`origin` 是 `git@github.com:nullptrx/browser-extensions.git`）。不推送、不提交到 Chrome 应用商店，除非用户当次明确允许。上一次的允许不延续。只在用户要求时提交（commit）。
- **不加权限、不加联网。** Toolbelt 只有 `storage` 权限，不发任何网络请求。Veer 只请求用户添加的规则列表和 PAC 地址。Couplet 只把要翻的文字（和要翻的图片）发给用户给该功能选的翻译服务，另外只取用户要翻译的图片和文档。加权限、加远程请求或统计之前先问用户。
- **中英文都要写。** 新文案同时写进 `en` 和 `zh`，中文单独撰写，不直接机翻。
- **沿用现有视觉。** 颜色和控件在 `shared/style.css`、`shared/tools/ui.tsx`、`shared/tools/controls.tsx`；图标是柔和 3D 风格的位图，不换成线条图标。例外：Veer 的图标是用户定的简约“硬币”（蓝色圆片镂空 V），工具栏上按当前标签页的去向变色（`veer/src/icon.ts` 实时画），静态图标由 `veer/scripts/icons.py` 画（要 Pillow），两边几何一致，改一边要改另一边。Toolbelt 的图标也是例外：用户定的二维单色样式，蓝色圆角方块上一把白色锤子立成 T（只有两个圆角形状：锤头和穿过锤头、顶上冒出一点的锤柄，不要折线），由 `toolbelt/scripts/icons.py` 画（要 Pillow）。
- 改了隐私相关的行为（存什么、发什么），要同步改网站仓库里的隐私政策（`../2140s/site/content.ts` 的 `extensionPrivacy`），并告诉用户网站需要重新发布。

## 结构

- `shared/` — 两个扩展共用：`i18n.ts`（语言）、`style.css`（Tailwind 和颜色变量）、`tools/`（JSON、编解码、时间戳、二维码这四个工具，以及 `ui.tsx`、`controls.tsx`、`usePref.ts`）。这四个工具是从网站复制过来的，**两边各自维护**：在这里改不会影响网站，网站改了也不会自动同步过来。
- `toolbelt/` — Vite 构建，`npm run toolbelt:build` → `toolbelt/dist`。页面：`popup.html`、`app.html?tool=<id>`、`viewer.html`（JSON 页面查看器）。内容脚本单独打包（`vite.content.config.mts`，必须是一个文件）。加一个工具：在 `toolbelt/src/tools.ts` 登记，图标放 `toolbelt/src/icons/<id>.webp`。
- `veer/` — `npm run veer:build` → `veer/dist`。`src/core/` 是纯逻辑（`model.ts` 数据结构、`engine.ts` 规则编译和 PAC 生成、`lists.ts` 列表解析、`backup.ts` 备份和 SwitchyOmega 导入），不依赖浏览器，Node 里有检查。`src/store.ts` 是存储和联网更新，service worker 和页面共用，**不要在里面引入 React**。`veer/store/` 是上架材料（文案、权限理由、截图脚本）。
- `couplet/` — `npm run couplet:build` → `couplet/dist`。`src/core/` 是纯逻辑（语言表、设置和 `normalise`、各翻译引擎、字幕解析和写出、隐私占位和术语表），Node 里有检查。`src/background.ts` 是 service worker（翻译请求、IndexedDB 缓存、右键菜单、快捷键、取图片）。`src/content/` 是内容脚本（必须打成一个文件，`vite.content.config.mts`）：`page.ts` 网页翻译、`dom.ts` 分段和保留标签、`selection.ts` 划词、`input.ts` 输入框、`images.ts` 图片、`subtitles.ts` 字幕、`ball.ts` 悬浮按钮。`public/youtube-hook.js` 在页面主世界里截取 YouTube 字幕请求。`src/docs/` 是文档翻译页（pdf.js 的 worker、cmaps、字体由 Vite 插件复制到 `couplet/public/pdfjs`，不提交）。界面文案都在 `src/strings.ts`。`couplet/store/` 是上架材料（文案、权限理由、数据使用、截图脚本）。
- `scripts/zip.mjs` 打包上架用的 zip；`scripts/checks/` 是检查，说明见那里的 README。

## 命令

```bash
npm run build          # 三个扩展
npm run toolbelt:dev   # :5180
npm run veer:dev       # :5181
npm run couplet:dev      # :5182
npm run typecheck
npm test               # Node 里的逻辑检查
npm run veer:zip       # veer/release/veer-<版本>.zip
```

改完要 `npm run typecheck`、`npm test` 通过，改到界面或浏览器行为的再跑 `scripts/checks/browser/` 里对应的脚本（先 build）。

## 注意

- 存储键：Toolbelt 用 `chrome.storage.sync`（三项设置）和 localStorage 的 `toolbelt.*`；Veer 用 `chrome.storage.local` 的 `state` 和 `list:<id>`，开发服务器下是 localStorage 的 `veer.*`；Couplet 用 `chrome.storage.local` 的 `settings`（开发服务器下是 localStorage 的 `couplet.settings`），译文缓存在 IndexedDB 的 `couplet-cache`。改结构要考虑已安装用户的旧数据（`veer/src/core/model.ts`、`couplet/src/core/settings.ts` 的 `normalise`）。
- Couplet 的谷歌免费接口（`translate.googleapis.com/translate_a/t`）不是正式 API，随时可能变；微软的免费接口已经停了，所以微软要用户自己的 Azure 密钥。
- Veer 的规则逻辑同时存在两份：`engine.ts` 里的 `route()` 和生成到 PAC 脚本里的 ES5 运行时。改一边必须改另一边，`proxy-engine.test.mts` 会在随机地址上对照两者。
- 正式版 Chrome（137 起）不接受 `--load-extension`，浏览器检查用 Chrome for Testing（`/Applications/Google Chrome for Testing.app`，谷歌给自动化测试出的 Chromium 版本，不自动更新）。不再用 Edge。
- 用户自己手动测试用 `/Applications/Chrome 扩展测试.app`：它用 `--load-extension` 带上三个 `dist/` 打开 Chrome for Testing（日常配置文件，扩展的设置会保留）。改完代码 `npm run build` 后在 chrome://extensions 点重新加载即可，不要卸载或删掉这几个扩展。
- 本机 shell 是 zsh，`for x in $var` 不会按空格拆分。
