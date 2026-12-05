# Toolbelt, Veer and Couplet

Three browser extensions for Chrome and Edge (Manifest V3). No accounts, no analytics, nothing sent to us. Couplet sends the text it translates to the translation service you pick, and nowhere else.

[中文说明](README.zh-CN.md)

## Toolbelt

Everyday developer tools in a popup, a tab or a window of their own:

- **JSON**: format, validate and repair; browse as a tree; edit nodes; compare two documents; convert to YAML, CSV, TypeScript or Go. Pages that are a JSON document (including JSONP) are shown as a foldable, searchable tree.
- **Encode and decode**: Base64, URL, hex, HTML entities, Unicode escapes, JWT, query strings and cookies, protobuf, gzip, hashes.
- **Timestamps**: read and write Unix times and dates in any time zone, one at a time or in bulk.
- **QR codes**: make codes for links, Wi-Fi, contacts and more, with your colours and logo; read codes from pictures or the camera.
- **Code**: beautify, minify or obfuscate JavaScript, CSS and HTML.
- **Number bases**, **images to Base64 / data URIs**, **password generator**, **two-factor codes (TOTP)** you can scan into Google Authenticator or Microsoft Authenticator, or check.

Permission: `storage` only. The content script looks at each page on your device to tell whether it is JSON; it records and sends nothing.

## Veer

Switches your browser's proxy in one click, or picks a proxy for each site by rules, in the spirit of SwitchyOmega.

- **Profiles**: a proxy server (HTTP, HTTPS, SOCKS5, SOCKS4) with addresses that skip it; a PAC script from an address or written inline; an auto switch profile with rules; direct; system.
- **Rules**: domain, host wildcard, keyword, regular expression, URL wildcard or regex, IP range, and subscribed rule lists, checked from the top.
- **Rule lists**: Clash rules and rule providers, AutoProxy / GFWList (plain or Base64), SwitchyOmega rule lists and plain domain lists, updated on a schedule. Each Clash policy can go to its own profile. Domain rules are compiled into hash tables inside the generated PAC script, so a 100,000-line list costs the same per request as a short one (about 4 µs).
- **Explained**: the popup shows which rule sent the current site where; the options page tests any address; the toolbar icon takes the colour of the proxy the tab goes through (grey when direct).
- **Proxy logins** are answered automatically, once per request.
- **SwitchyOmega / ZeroOmega backups** can be imported; anything that can't carry over exactly is listed.

What a browser can't do, and Veer therefore doesn't: Clash's GEOIP, GEOSITE, PROCESS-NAME, port and logic rules, and REJECT. These lines are skipped and shown with the reason. SOCKS5 always resolves host names on the proxy (like `socks5h`); Chrome can't send a login to SOCKS proxies.

Permissions: `proxy`, `storage`, `unlimitedStorage`, `alarms`, `webRequest` and `webRequestAuthProvider` (proxy logins), and access to all sites (downloading the lists you add, proxy logins, and showing the current tab's route). Veer only connects to the list and PAC addresses you add.

## Couplet

Reads any page in two languages: the original with its translation under each paragraph, or the translation alone. (A couplet is two lines that belong together: here, a paragraph and its translation.)

- **Web pages**: paragraphs are translated as they scroll into view, keeping links, bold and inline code; text already in your language, code blocks, navigation and footers are skipped (or not, with **translate the whole page**). Content the page adds later is translated too. Sixteen styles for the translation, your own CSS, and per-site rules (always, never, which parts, which mode).
- **Hover** over a paragraph and press a key (Shift by default) to translate just that one. **Select text** for a bubble with the translation, a dictionary entry for single words, read-aloud and copy.
- **Typing**: tap space three times in any text box to replace what you wrote with its translation; `/ja ` picks the language, `//` translates only what follows. Undo brings the original back.
- **Video subtitles**: YouTube captions and any video with subtitle tracks get bilingual lines over the player; YouTube captions can be saved as SRT.
- **Pictures**: an AI model that reads images finds the text and draws the translation over it.
- **Documents**: PDF, EPUB, SRT / VTT / ASS subtitles, Markdown, text and HTML files, from your computer or a link. Download them bilingual (EPUB stays an EPUB, subtitles keep their times) or print.
- **Services**: Google and the browser's own on-device translator need no key. With your own key: OpenAI and any OpenAI-compatible API (DeepSeek, OpenRouter, Groq, Kimi, Qwen, Zhipu, SiliconFlow, xAI, Ollama, LM Studio…), Claude, Gemini, DeepL and Microsoft. Each feature can use a different one.
- **For AI**: your own prompt, a glossary (also used by the machine services), and a privacy mode that replaces e-mail addresses, phone numbers, card numbers and the like before sending and puts them back after.
- Translations are cached on your device; settings can be backed up with or without keys.

Permissions: `storage`, `unlimitedStorage` (the translation cache), `contextMenus`, and access to all sites (to translate the pages you open and fetch pictures and documents you ask for). Text goes only to the service you chose for that feature; keys stay in this browser.

## Privacy

See the [privacy policy](https://www.2140s.com/extensions/privacy/). In short: settings stay in your browser, and none of the extensions has analytics, ads or tracking.

## Install from source

Needs Node.js 22.18 or later.

```bash
npm install
npm run build
```

Then open `chrome://extensions` (or `edge://extensions`), turn on developer mode, choose **Load unpacked** and pick `toolbelt/dist`, `veer/dist` or `couplet/dist`.

## Development

```
shared/     the JSON, encode, timestamp and QR tools, common controls and the shared stylesheet
toolbelt/   Toolbelt: popup, tool app, JSON page viewer, content script, service worker
veer/       Veer: popup, options page, service worker; core/ holds the rule engine and list parsers
couplet/      Couplet: popup, options, documents page, content script, service worker; core/ holds the engines and parsers
scripts/    zip packaging and the checks
```

```bash
npm run toolbelt:dev   # Toolbelt's pages on http://localhost:5180 (no chrome.* APIs; settings in localStorage)
npm run veer:dev       # Veer's popup and options page on http://localhost:5181 (doesn't change any proxy)
npm run couplet:dev      # Couplet's popup, options and documents pages on http://localhost:5182
npm run typecheck
npm test               # the logic checks, in Node
npm run veer:zip       # a zip for the stores in veer/release/ (toolbelt:zip likewise)
```

`npm test` runs about 33,000 checks: the rule engine against its generated PAC script on random addresses, every list format, the TOTP test vectors from the RFCs, the codecs and more. The checks in `scripts/checks/browser/` load the built extensions into a headless Chrome for Testing and drive them; Veer's starts two local proxies and confirms where each request actually went; Couplet's runs a fake AI service and checks what was sent and where each translation landed. See [scripts/checks/README.md](scripts/checks/README.md).

All three are in English and Chinese. New text goes into both `strings.ts` files, with the Chinese written for Chinese readers rather than translated line by line.

## Acknowledgements

Veer's rule semantics (host wildcards, AutoProxy, SwitchyOmega's backup format) follow [SwitchyOmega](https://github.com/FelisCatus/SwitchyOmega)'s documented behaviour and source; no code is copied from it. Clash rule handling follows the [mihomo](https://wiki.metacubex.one/) documentation. Couplet reads PDFs with [pdf.js](https://github.com/mozilla/pdf.js) and EPUBs with [JSZip](https://github.com/Stuk/jszip). Toolbelt uses [javascript-obfuscator](https://github.com/javascript-obfuscator/javascript-obfuscator), [terser](https://github.com/terser/terser), [csso](https://github.com/css/csso), [html-minifier-terser](https://github.com/terser/html-minifier-terser), [js-beautify](https://github.com/beautifier/js-beautify), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) and [jsQR](https://github.com/cozmo/jsQR).

## License

[GPL-3.0](LICENSE). Copyright © 2026 2140 Studio.
