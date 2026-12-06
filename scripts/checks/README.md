# Checks

## Logic, in Node

`npm test` runs every `*.test.mts` here with Node (22.18 or later runs TypeScript directly; `hooks.mjs` lets it resolve extensionless relative imports). Each file ends with `N checks passed` and throws at the first wrong value. To run one:

```bash
node --import ./scripts/checks/hooks.mjs scripts/checks/proxy-engine.test.mts
```

| File | Covers |
|---|---|
| `json`, `convert`, `json-edit` | `shared/tools/json`: parsing and repair, YAML/CSV/TypeScript/Go output, node editing. `convert` also compiles the TypeScript and runs `go run` on the Go when `CHECK_TMP=<folder>` is set. |
| `codec` | `shared/tools/encode` |
| `time` | `shared/tools/time` |
| `qr`, `qr-payload` | `shared/tools/qr`. `qr` writes SVGs when given a folder; render them to PNG and read them back with `swift scripts/checks/detect.swift a.png` (macOS's own QR reader). |
| `code` | Toolbelt's beautify, minify and obfuscate (the output is run and compared) |
| `radix`, `datauri`, `password` | Toolbelt's number bases, images to Base64, password generator (seeded) |
| `totp` | RFC 4648 / 4226 / 6238 test vectors, and random secrets checked against Python's `hmac` |
| `proxy-engine` | Veer's rule engine: first-match order, nested profiles, bypass lists, IP ranges, and `route()` against the generated PAC script on thousands of random addresses |
| `proxy-traffic` | Veer's grouping of hosts by site, a tab's requested hosts and their failures, rule hit counts, and temporary rules (ahead of the profile's own, in `route()` and the PAC script) |
| `couplet-core` | Couplet's core: languages, settings and old data, splitting and batching, privacy placeholders and glossary, every engine against a fake `fetch` (requests and replies), subtitle formats and YouTube captions. `LIVE=1` also calls Google's free endpoint. |
| `proxy-lists` | Veer's list formats (Clash, AutoProxy/GFWList, SwitchyOmega, domain lists), a 100,000-line list's speed, SwitchyOmega backup import, own backups and merging |

## In a browser

The scripts in `browser/` start a headless [Chrome for Testing](https://developer.chrome.com/blog/chrome-for-testing) (`/Applications/Google Chrome for Testing.app`) with a built extension loaded (`npm run build` first) and drive it over the DevTools protocol. The browser path argument is optional; empty or `""` means Chrome for Testing. Regular Chrome 137 and later refuse `--load-extension`; Chrome for Testing still takes it and doesn't update itself. The browser runs service workers of its own built-in extensions, so the scripts find ours by its ID (`unpackedId` in `lib.mjs`), which comes from the folder path.

To install it or move to a newer version: download `mac-arm64` from https://googlechromelabs.github.io/chrome-for-testing/ (the Stable row), unzip with `ditto -x -k`, and copy the app to `/Applications`. Its Mac build is only signed ad hoc, so `codesign --verify` complains; that's expected.

```bash
node scripts/checks/browser/proxy.mjs  [browser] [screenshot folder]   # Veer: assertions, ends with "all passed"
node scripts/checks/browser/pages.mjs  [browser] [screenshot folder]   # Toolbelt: JSON pages (CSP, sandbox, JSONP, broken JSON), code tool, popup
node scripts/checks/browser/tools.mjs  [browser] [screenshot folder]   # Toolbelt: hand-off to the app, node editing, bases, images, narrow Chinese layout
node scripts/checks/browser/window.mjs [browser]                       # Toolbelt: opening in a tab or a window of its own
node scripts/checks/browser/couplet.mjs  [browser] [screenshot folder]   # Couplet: assertions, ends with "all passed"
node scripts/checks/browser/totp.mjs   [browser] [screenshot folder]   # Toolbelt: folding sidebar, TOTP codes against Python, QR read-back
```

`proxy.mjs` runs two local HTTP proxies (9431, and 9432 which wants a login) and a third whose password never matches (9433). The test host names end in `.test` and don't exist, so a request that went direct fails to load; the page text says which proxy carried the others. `couplet.mjs` serves test pages and a fake OpenAI-compatible service on port 9450 whose "translation" is 【译】 plus the text, and maps `www.youtube.com` to a local HTTPS copy of it (youtube.com is on the browser's HTTPS-only list; the script makes a throwaway certificate with `openssl`). It covers page translation (tags kept, skipping, lazy and changing content, translation-only mode, restoring the page exactly, cache, privacy mode, glossary, right-click "Don't translate this part" and its undo, the page's diagnostics), hover, selection, typing, pictures, video and YouTube subtitles, the documents page with a PDF, an EPUB, SRT, Markdown and HTML, the options pages and the popup. The Toolbelt scripts print what they saw for a person to read; they aren't assertions.

A script that stops halfway leaves its browser running and holding its port: `pkill -f browser-ext-`.
