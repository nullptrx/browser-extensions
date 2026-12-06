# 给 Codex 的上架指令

把下面整段复制给 Codex。

```
请帮我把浏览器扩展 Couplet 1.0.0 上架到 Chrome 应用商店和 Edge 加载项。仓库在 /Users/su/repo/workspace/pages/browser-extensions。

材料都准备好了，不要改代码，也不要重新打包：
- 上传的包：couplet/release/couplet-1.0.0.zip（根目录直接是 manifest.json，带 pdfjs/ 文件夹）
- 所有要填的文字：couplet/store/README.md，照着复制粘贴，不要自己改写。名称和一句话简介来自扩展本身，商店里不用另填。
  - 详细说明：英文页用“详细说明（English）”，简体中文页用“详细说明（中文）”
  - 单一用途、每个权限的理由、远程代码（选 No）、数据使用的勾选和三条声明、审核备注：各有一节
  - 类别：Chrome 选 Tools，Edge 选 Productivity；默认语言英语，另加简体中文
  - 隐私政策地址 https://www.2140s.com/extensions/privacy/ ，主页 https://www.2140s.com/ ，支持邮箱 support@2140s.com
- 图片在 couplet/store/images/：英文页传 en-*，中文页传 zh-*
  - 截图 1280×800：1-page、2-popup、3-video、4-documents、5-services，按顺序传
  - 小宣传图 440×280：*-promo-small.png（Chrome 必填）
  - 大宣传图 1400×560：*-promo-large.png（Edge 可选）
  - 商店图标 128×128：couplet/public/icons/icon-128.png

配图：现有截图是用示例网页做的。如果你觉得哪张需要真实场景，可以自己在装了 Couplet 的 Chrome 里截新的：
- 尺寸 1280×800 PNG，存到 couplet/store/images/real/，文件名和原来的对应（例如 zh-1-page.png），原来的不要删
- 网页用可以公开使用的内容（比如维基百科文章，法语页译成英文给英文商店，英文页译成中文给中文商店）。视频截图只用你确定可以用的视频，拿不准就继续用原来的 3-video。
- 画面里不能有 API 密钥、我的账号头像、书签、其他扩展的名字或图标，也不能有个人信息
- 每种语言最多 5 张，新截的拿给我看过再上传

注意：
1. 登录、两步验证、付款（Chrome 开发者注册费）都由我自己来做，需要的时候叫我，不要输入任何密码或验证码。
2. 提交前先打开 https://www.2140s.com/extensions/privacy/ ，确认 Couplet 那一节写着 “Claude-compatible services”（中文页 https://www.2140s.com/zh/extensions/privacy/ 写着“各个 Claude 兼容服务”）。没有就停下来告诉我：网站要先重新发布。
3. 如果商店说这个版本号已经用过，停下来告诉我，不要自己改版本号。
4. 全部填完后，先把每个商店填了什么列给我看，我说可以了再点“提交审核”。
5. 不要推送代码到 GitHub，不要改 couplet/ 下的代码。
```
