// Checks Couplet's logic that needs no browser: script detection, batching, placeholders, glossary terms,
// settings, site patterns, subtitle files, and every translation service against a fake server
// (request shape in, reply parsing out). With LIVE=1 it also asks the real free Google endpoints.
import assert from "node:assert/strict";
import {
  batches, detectedIsTarget, fill, hash, inTarget, maskPrivate, maskTerms, splitLong, termsIn, unmask, worthTranslating,
} from "../../couplet/src/core/text.ts";
import { defaultTarget, findLanguage, languages, sameLanguage } from "../../couplet/src/core/languages.ts";
import { addExclusion, autoTranslate, DEFAULT_TUNING, defaultSettings, featureEngine, LOCAL_TUNING, matchesSite, modeFor, normalise, removeExclusion, rulesFor, rulesJson, withoutEngine, type OpenAiService, type Settings } from "../../couplet/src/core/settings.ts";
import { autoExpert, BUILT_IN_EXPERTS, expertFor } from "../../couplet/src/core/experts.ts";
import { BUILT_IN_EXPERT_IDS } from "../../couplet/src/core/settings.ts";
import { strings } from "../../couplet/src/strings.ts";
import { settingsKey } from "../../couplet/src/core/pipeline.ts";
import { bestVoice, scriptLanguage } from "../../couplet/src/core/voices.ts";
import {
  cleanSingle, dictionary, EngineError, parseArray, parseImageBlocks, ready, systemPrompt, translate, translateImage, type Fetch,
} from "../../couplet/src/core/engines.ts";
import {
  cueAt, detectFormat, formatAssTime, formatTime, fromYouTube, parseAss, parseSrtVtt, parseTime, writeAss, writeSrt, writeVtt,
} from "../../couplet/src/core/subtitles.ts";

const OA = "openai:deepseek" as const;

let n = 0;
const eq = (a: unknown, b: unknown, why?: string) => { assert.deepEqual(a, b, why); n++; };
const ok = (v: unknown, why = "") => { assert.ok(v, why); n++; };

// ---------------------------------------------------------------- scripts
eq(inTarget("这是一个简体中文的句子。", "zh-CN"), true);
eq(inTarget("這是一個繁體中文的句子，請讀。", "zh-CN"), false, "traditional is not simplified");
eq(inTarget("這是一個繁體中文的句子，請讀。", "zh-TW"), true);
eq(inTarget("这是简体，请读这里。", "zh-TW"), false);
eq(inTarget("中文", "zh-TW"), true, "no telling characters: either is fine");
eq(inTarget("これは日本語の文です。", "zh-CN"), false, "kana is Japanese");
eq(inTarget("これは日本語の文です。", "ja"), true);
eq(inTarget("東京都", "ja"), undefined, "kanji only: ask the detector");
eq(inTarget("Hello world", "ja"), false);
eq(inTarget("한국어 문장입니다", "ko"), true);
eq(inTarget("Hello", "ko"), false);
eq(inTarget("Привет мир", "ru"), undefined, "Cyrillic could be Ukrainian");
eq(inTarget("Hello world", "ru"), false);
eq(inTarget("สวัสดีครับ", "th"), true);
eq(inTarget("Hello world", "en"), undefined, "Latin to Latin: ask the detector");
eq(inTarget("你好世界", "en"), false);
eq(inTarget("12345 !!", "en"), true, "nothing to translate");
eq(detectedIsTarget("en", "en"), true);
eq(detectedIsTarget("zh-Hant", "zh-TW"), true);
eq(detectedIsTarget("zh-CN", "zh-TW"), false);
eq(detectedIsTarget("und", "en"), false);
eq(detectedIsTarget(undefined, "en"), false);

for (const s of ["Hello", "中", "東京", "Read more", "x = 1 and y"]) ok(worthTranslating(s), s);
for (const s of ["", "  ", "123", "a", "—", "https://example.com/x", "www.example.com", "me@example.com", "@user", "#tag", "3.14 %"]) eq(worthTranslating(s), false, s);
for (const s of ["sethakh293-spec", "react/react#38626", "v19.3.1", "index.ts", "is:issue", "github.com", "taj54", ".github", ".claude", ".eslintrc.json"]) eq(worthTranslating(s), false, s);
for (const s of ["Bug:", "Sign-in", "Re-run", "e.g. this", "3 weeks ago", "Version 2", ". Next step", "...and more"]) ok(worthTranslating(s), s);

// ---------------------------------------------------------------- batching
eq(batches([1, 2, 3, 4, 5], () => 1, 100, 2), [[1, 2], [3, 4], [5]]);
eq(batches(["aaaa", "bb", "cc", "dddddd", "e"], (s) => s.length, 5, 10), [["aaaa"], ["bb", "cc"], ["dddddd"], ["e"]]);
eq(batches([], () => 1, 10, 10), []);
const long = "One sentence here. Another one! A third? ".repeat(40);
const pieces = splitLong(long, 100);
ok(pieces.every((p) => p.length <= 100), "pieces under the limit");
eq(pieces.join(""), long, "nothing lost");
eq(splitLong("short", 100), ["short"]);
eq(splitLong("x".repeat(250), 100).map((p) => p.length), [100, 100, 50], "no sentence ends: hard cut");

// ---------------------------------------------------------------- placeholders
{
  const m = maskPrivate("Mail ann@example.com or call +1 415-555-0100 from 10.0.0.1; card 4111 1111 1111 1111. In 2024 it cost 120 dollars.");
  eq(m.values, ["ann@example.com", "10.0.0.1", "+1 415-555-0100", "4111 1111 1111 1111"]);
  ok(!/ann@|415|4111|10\.0\.0\.1/.test(m.text), m.text);
  ok(m.text.includes("2024") && m.text.includes("120"), "years and prices stay");
  eq(unmask(m.text, m.values), "Mail ann@example.com or call +1 415-555-0100 from 10.0.0.1; card 4111 1111 1111 1111. In 2024 it cost 120 dollars.");
  eq(unmask("请发邮件到 ⟦ 0 ⟧，或打 ⟦2⟧。", m.values), "请发邮件到 ann@example.com，或打 +1 415-555-0100。", "spaces inside and reordering");
  eq(unmask("keep ⟦9⟧", m.values), "keep ⟦9⟧", "unknown placeholder kept");
  const offset = maskPrivate("x@y.com", 5);
  eq(offset.text, "⟦5⟧");
  eq(unmask(offset.text, offset.values, 5), "x@y.com");
}
{
  const terms = [
    { source: "React", target: "React" },
    { source: "New York", target: "纽约" },
    { source: "New York Times", target: "《纽约时报》" },
    { source: "pod", target: "容器组" },
    { source: "微服务", target: "microservice" },
  ];
  eq(termsIn("The New York Times wrote about React pods", terms).map((t) => t.source), ["React", "New York", "New York Times"], "whole words: 'pods' is not 'pod'");
  eq(termsIn("我们用微服务架构", terms).map((t) => t.source), ["微服务"], "CJK terms match inside words");
  eq(termsIn("react and REACT", terms).map((t) => t.source), ["React"], "case-insensitive");
  const m = maskTerms("The New York Times and New York; a pod.", terms);
  eq(m.text, "The ⟦0⟧ and ⟦1⟧; a ⟦2⟧.");
  eq(m.values, ["《纽约时报》", "纽约", "容器组"]);
}
eq(fill("{{a}}-{{ b }}-{{c}}", { a: "1", b: "2" }), "1-2-");
eq(hash("abc"), hash("abc"));
ok(hash("abc") !== hash("abd"));
ok(hash("x".repeat(10000)).length >= 8);

// ---------------------------------------------------------------- languages and settings
eq(defaultTarget(["en-US", "zh-CN"]), "en", "English first: English");
eq(defaultTarget(["zh-TW", "en"]), "zh-TW");
eq(defaultTarget(["zh-Hant-HK"]), "zh-TW");
eq(defaultTarget(["de-AT"]), "de");
eq(defaultTarget(["xx"]), "en");
ok(sameLanguage("en-GB", "en") && sameLanguage("zh-Hans", "zh-CN") && !sameLanguage("zh-CN", "zh-TW") && sameLanguage("iw", "he") && sameLanguage("no", "nb"));
eq(findLanguage("pt-BR")?.code, "pt");
ok(languages.every((l) => l.google && l.en && l.zh && l.self), "every language has names and a Google code");
eq(new Set(languages.map((l) => l.code)).size, languages.length, "codes are unique");

{
  const d = defaultSettings(["zh-CN", "en"]);
  eq(d.target, "zh-CN");
  eq(d.input.target, "en");
  eq(defaultSettings(["en-US"]).target, "en");
  eq(defaultSettings(["en-US"]).input.target, "zh-CN");
  eq(defaultSettings(["en-US", "fr"]).target, "fr", "first non-English language");
  eq(normalise(undefined, ["zh-CN"]), d, "nothing stored: defaults");
  eq(normalise(JSON.parse(JSON.stringify(d)), ["zh-CN"]), d, "round trip");
  eq(d.mainOnly, false, "the whole page is translated by default, menus and sidebars included");
  const bad = normalise({ target: "xx", mode: "weird", style: "rainbow", engines: { page: "babel", images: "google" }, ai: { temperature: 9, batchItems: -1 }, color: "red", glossary: [{ source: " A ", target: "b" }, { source: "", target: "x" }, 5], rules: [{ match: "x.com" }], modeSites: { "a.com": "translation", "b.com": "nope" } });
  eq(bad.target, "en");
  eq([d.subtitles.mode, d.subtitles.size, d.subtitles.matchVideo, d.subtitles.font, d.subtitles.bold, d.subtitles.color, d.subtitles.background], ["translation", 70, false, "default", false, "#ffffff", "none"], "subtitles: the translation alone, white with an outline, at 70%");
  const subs = normalise({ subtitles: { font: "comic", bold: "yes", color: "red", background: "none", matchVideo: false } }).subtitles;
  eq([subs.font, subs.bold, subs.color, subs.background, subs.matchVideo], ["default", false, "#ffffff", "none", false]);
  eq(normalise({ subtitles: { color: "#8FD4FF" } }).subtitles.color, "#8fd4ff");
  eq(bad.mode, "bilingual");
  eq(bad.style, "plain");
  eq([bad.engine, bad.engines.page], ["google", "default"]);
  eq(featureEngine(bad, "images"), "gemini", "images need a vision model");

  // The default service: every use follows it unless it has its own.
  const d0 = defaultSettings();
  eq([d0.engine, Object.values(d0.engines).every((e) => e === "default")], ["google", true]);
  eq(featureEngine(d0, "selection"), "google");
  eq(featureEngine(d0, "images"), "gemini", "images, with no AI set up: Gemini, to be given a key");
  eq(featureEngine({ ...d0, config: { ...d0.config, claude: { key: "c", model: "m" } } }, "images"), "claude", "images: the first AI that is set up");
  eq(featureEngine({ ...d0, engine: "claude" }, "images"), "claude", "images follow a default that reads images");
  eq(featureEngine({ ...d0, engine: "deepl", engines: { ...d0.engines, input: "google" } }, "input"), "google", "a use's own service");
  eq(featureEngine({ ...d0, engine: "deepl", serviceSites: { "a.com": "claude" } }, "page", "https://a.com/x"), "claude", "a site's own service beats the default");
  // Settings from before the default: the page service becomes it, and the uses on it follow it.
  const mig = normalise({ engines: { page: "deepl", selection: "deepl", input: "google", images: "claude" }, config: { deepl: { key: "k" }, claude: { key: "c" } } });
  eq([mig.engine, mig.engines.page, mig.engines.selection, mig.engines.input, mig.engines.subtitles, mig.engines.images], ["deepl", "default", "default", "google", "default", "claude"]);
  eq(normalise({ engines: { images: "gemini" } }).engines.images, "default", "the old images default without a key follows the default");
  eq(normalise({ engines: { images: "gemini" }, config: { gemini: { key: "g" } } }).engines.images, "gemini", "with a key it was a choice, and stays");
  eq(normalise({ engine: "deepl", engines: { page: "deepl", input: "default" } }).engines.page, "deepl", "once there is a default, a use set to the same service keeps its own");
  eq(normalise({ engine: "babel" }).engine, "google");
  const gone = withoutEngine({ ...d0, engine: "openai:x", engines: { ...d0.engines, input: "openai:x", page: "deepl" }, serviceSites: { "a.com": "openai:x", "b.com": "deepl" } }, "openai:x");
  eq([gone.engine, gone.engines.input, gone.engines.page, gone.serviceSites], ["google", "default", "deepl", { "b.com": "deepl" }], "a removed service: its uses follow the default again");
  eq([bad.config.claude.tuning.temperature, bad.config.claude.tuning.items], [2, 1], "old AI numbers carry over, kept in range");
  eq(bad.color, "#2f7cf6");
  eq(bad.glossary, [{ source: " A ", target: "b" }, { source: "", target: "x" }], "kept as typed; blank rows never match");
  eq(termsIn("an A here", bad.glossary).length, 1);
  eq(bad.rules, [{ id: "r0", match: "x.com", include: "", exclude: "", css: "" }]);
  eq(bad.modeSites, { "a.com": "translation" });
  eq(normalise({ target: "zh-Hans" }).target, "zh-CN", "codes are tidied");
}

ok(matchesSite("https://www.example.com/a", "example.com"));
ok(matchesSite("https://example.com/", "example.com"));
ok(!matchesSite("https://notexample.com/", "example.com"));
ok(matchesSite("https://a.example.com/", "*.example.com"));
ok(!matchesSite("https://example.com/", "*.example.com"));
ok(matchesSite("https://example.com/docs/x", "example.com/docs"));
ok(!matchesSite("https://example.com/blog", "example.com/docs"));
ok(matchesSite("https://example.com/docs/x", "https://example.com/docs"));
ok(!matchesSite("http://example.com/docs/x", "https://example.com/docs"));
ok(!matchesSite("not a url", "example.com"));
ok(!matchesSite("https://example.com/", "  "));
{
  const s: Settings = { ...defaultSettings(["zh-CN"]), alwaysSites: ["news.example"], neverSites: ["bank.example"], autoForeign: true, modeSites: { "x.com": "translation" } };
  eq(autoTranslate(s, "https://news.example/a", undefined), true);
  eq(autoTranslate(s, "https://bank.example/", "en"), false, "never beats language");
  eq(autoTranslate(s, "https://a.com/", "en-US"), true);
  eq(autoTranslate(s, "https://a.com/", "ja"), true);
  eq(autoTranslate(s, "https://a.com/", "fr"), true, "any language that isn't the target");
  eq(autoTranslate(s, "https://a.com/", "zh-CN"), false, "not the target language");
  eq(autoTranslate({ ...s, autoForeign: false }, "https://a.com/", "en"), false, "off: only sites set to always");
  eq(normalise({ autoLanguages: ["en"] }).autoForeign, true, "a language turned on before turns the switch on");
  eq(normalise({}).autoForeign, false, "off by default");
  eq(autoTranslate(s, "https://a.com/", undefined), false);
  eq(modeFor(s, "https://www.x.com/home"), "translation");
  eq(modeFor(s, "https://y.com/"), "bilingual");
  s.rules = [{ id: "1", match: "a.com\nb.com/docs", include: "article", exclude: "", css: "" }];
  eq(rulesFor(s, "https://b.com/docs/1").length, 1);
  eq(rulesFor(s, "https://b.com/").length, 0);

  // Right-click "Don't translate this": into the site's own rule, made when missing, and undone.
  let r = addExclusion(s, "https://www.c.com/x", ".ad");
  eq(r.rules.length, 2, "a rule made for the site");
  eq([r.rules[1].match, r.rules[1].exclude], ["c.com", ".ad"]);
  r = addExclusion(r, "https://c.com/y", "#side p");
  eq(r.rules[1].exclude, ".ad\n#side p", "the site's rule gets the next one");
  eq(addExclusion(r, "https://c.com/", ".ad"), r, "the same selector twice is kept once");
  eq(addExclusion(r, "https://a.com/", ".x").rules.length, 3, "a rule for several sites isn't this site's own");
  r = removeExclusion(r, "https://c.com/", ".ad");
  eq(r.rules[1].exclude, "#side p");
  r = removeExclusion(r, "https://c.com/", "#side p");
  eq(r.rules.length, 1, "an emptied rule goes away");
  const kept = addExclusion({ ...s, rules: [...s.rules, { id: "2", match: "d.com", include: "main", exclude: "", css: "" }] }, "https://d.com/", ".nav");
  eq(removeExclusion(kept, "https://d.com/", ".nav").rules[1], { id: "2", match: "d.com", include: "main", exclude: "", css: "" }, "a rule with other things in it stays");
  eq(JSON.parse(rulesJson([{ id: "9", match: "e.com\n f.com ", include: "", exclude: ".a\n\n.b", css: "" }])), [{ match: ["e.com", "f.com"], exclude: [".a", ".b"] }], "copied rules: no ids, no empty fields");
}

// ---------------------------------------------------------------- subtitles
eq(parseTime("01:02:03,456"), 3723456);
eq(parseTime("02:03.4"), 123400);
eq(parseTime("0:00:01.50"), 1500, "ASS centiseconds");
ok(Number.isNaN(parseTime("nope")));
eq(formatTime(3723456, ","), "01:02:03,456");
eq(formatTime(5, "."), "00:00:00.005");
eq(formatAssTime(3723456), "1:02:03.46");
const SRT = "﻿1\r\n00:00:01,000 --> 00:00:02,500\r\nHello <i>there</i>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nTwo\r\nlines\r\n\r\n3\r\n00:00:05,000 --> 00:00:06,000\r\n\r\n";
const cues = parseSrtVtt(SRT);
eq(cues, [{ start: 1000, end: 2500, text: "Hello there" }, { start: 3000, end: 4000, text: "Two\nlines" }], "tags dropped, empty cue skipped");
eq(detectFormat(SRT), "srt");
eq(detectFormat("WEBVTT\n\n"), "vtt");
eq(detectFormat("[Script Info]\n"), "ass");
eq(detectFormat("x", "a.SSA"), "ass");
eq(detectFormat("plain text"), null);
const VTT = "WEBVTT\nKind: captions\n\nNOTE a note\n\nintro\n00:01.000 --> 00:02.000 align:start\n<v Roger>Hi <c.yellow>you</c></v>\n\n00:00:03.000 --> 00:00:04.000\n<00:00:03.500>Karaoke\n";
eq(parseSrtVtt(VTT), [{ start: 1000, end: 2000, text: "Hi you" }, { start: 3000, end: 4000, text: "Karaoke" }]);
eq(writeSrt(cues, ["你好", "两行"], { mode: "bilingual", translationFirst: false }), "1\n00:00:01,000 --> 00:00:02,500\nHello there\n你好\n\n2\n00:00:03,000 --> 00:00:04,000\nTwo\nlines\n两行\n");
eq(writeSrt(cues, ["你好", ""], { mode: "translation", translationFirst: false }).split("\n")[2], "你好");
ok(writeSrt(cues, ["你好", ""], { mode: "translation", translationFirst: false }).includes("Two\nlines"), "missing translation keeps the original");
eq(writeSrt(cues, ["你好", "两行"], { mode: "bilingual", translationFirst: true }).split("\n").slice(2, 4), ["你好", "Hello there"]);
eq(parseSrtVtt(writeVtt(cues, ["你好", "两行"], { mode: "bilingual", translationFirst: false })).map((c) => c.text), ["Hello there\n你好", "Two\nlines\n两行"], "VTT round trip");
eq(parseSrtVtt(writeSrt(cues, ["a", "b"], { mode: "translation", translationFirst: false })).map((c) => [c.start, c.end]), [[1000, 2500], [3000, 4000]], "times kept");

const ASS = `[Script Info]
Title: x

[V4+ Styles]
Format: Name, Fontname
Style: Default,Arial

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,note
Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\an8}Hello, world\\Nsecond
Dialogue: 0,0:00:03.00,0:00:04.00,Default,Bob,0,0,0,,Plain {\\i1}text{\\i0}`;
const ass = parseAss(ASS);
eq(ass.lines.map((l) => l.cue), [{ start: 1000, end: 2500, text: "Hello, world\nsecond" }, { start: 3000, end: 4000, text: "Plain text" }]);
eq(ass.lines[0].tags, "{\\an8}");
const assOut = writeAss(ass, ["你好，世界\n第二", "纯文本"], { mode: "bilingual", translationFirst: false });
ok(assOut.includes("Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\an8}Hello, world\\Nsecond\\N{\\fscx80\\fscy80}你好，世界\\N第二"), assOut);
ok(assOut.includes("Comment: 0,0:00:00.00"), "other lines kept");
ok(assOut.includes("Style: Default,Arial"));
eq(parseAss(assOut).lines.length, 2);
eq(writeAss(ass, ["你好", "纯"], { mode: "translation", translationFirst: false }).split("\n").filter((l) => l.startsWith("Dialogue")).map((l) => l.split(",,").pop()), ["0,0,0,,{\\an8}你好".split(",,").pop(), "纯"]);

const yt = {
  events: [
    { tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "so today we" }] },
    { tStartMs: 1500, dDurationMs: 2000, segs: [{ utf8: "are going to" }] },
    { tStartMs: 2000, aAppend: 1, segs: [{ utf8: "\n" }] },
    { tStartMs: 3000, dDurationMs: 2000, segs: [{ utf8: "talk about it." }] },
    { tStartMs: 9000, dDurationMs: 1000, segs: [{ utf8: "after a pause" }] },
    { tStartMs: 9500, dDurationMs: 100 },
  ],
};
eq(fromYouTube(yt, true).map((c) => c.text), ["so today we are going to talk about it.", "after a pause"]);
eq(fromYouTube(yt, true)[0], { start: 0, end: 5000, text: "so today we are going to talk about it." });
eq(fromYouTube(yt, false).length, 4, "manual captions kept as they are");
eq(fromYouTube({ events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: "a" }] }, { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: "b" }] }] }, false), [{ start: 0, end: 1000, text: "a\nb" }]);
eq(fromYouTube({}, true), []);
const timed = [{ start: 0, end: 1000, text: "a" }, { start: 1000, end: 2000, text: "b" }, { start: 5000, end: 6000, text: "c" }];
eq([cueAt(timed, 0), cueAt(timed, 999), cueAt(timed, 1000), cueAt(timed, 3000), cueAt(timed, 5500), cueAt(timed, 7000), cueAt([], 0)], [0, 0, 1, -1, 2, -1, -1]);

// ---------------------------------------------------------------- AI reply parsing
eq(parseArray('["a","b"]', 2), ["a", "b"]);
eq(parseArray('```json\n["a", "b"]\n```', 2), ["a", "b"]);
eq(parseArray('Here you go:\n["a","b"]\nHope it helps', 2), ["a", "b"]);
eq(parseArray('["a"]', 2), null, "wrong count");
eq(parseArray("not json", 1), null);
eq(parseArray('["a", null, 3]', 3), ["a", "", "3"]);
eq(cleanSingle('"你好"', "Hello"), "你好");
eq(cleanSingle('"你好"', '"Hello"'), '"你好"', "quotes the original had are kept");
eq(cleanSingle("```\n你好\n```", "Hello"), "你好");
eq(parseImageBlocks('{"blocks":[{"box":[10,20,300,40],"text":"Hi","translation":"你好"},{"box":[900,900,500,500],"text":"x","translation":"y"},{"box":[1,1],"translation":"z"},{"box":[0,0,100,100],"text":"","translation":"  "}]}'), [
  { box: [10, 20, 300, 40], text: "Hi", translation: "你好", vertical: false },
  { box: [900, 900, 100, 100], text: "x", translation: "y", vertical: false },
], "boxes clamped, bad and empty blocks dropped");
eq(parseImageBlocks('```json\n{"blocks":[]}\n```'), []);
assert.throws(() => parseImageBlocks("no json"), EngineError);
n++;

// ---------------------------------------------------------------- services against a fake server
interface Seen { url: string; method: string; headers: Record<string, string>; body: string }
function fake(reply: (r: Seen) => { status?: number; json: unknown }): { fetch: Fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  const f: Fetch = async (url, init = {}) => {
    const r: Seen = { url, method: init.method ?? "GET", headers: Object.fromEntries(Object.entries((init.headers as Record<string, string>) ?? {})), body: String(init.body ?? "") };
    seen.push(r);
    const { status = 200, json } = reply(r);
    return new Response(typeof json === "string" ? json : JSON.stringify(json), { status });
  };
  return { fetch: f, seen };
}
// Requests go out quickly here; the pacing itself has its own check.
const fast = { ...DEFAULT_TUNING, rps: 100 };
const base = (): Settings => {
  const s = defaultSettings(["zh-CN"]);
  s.config.claude.tuning = { ...fast };
  s.config.gemini.tuning = { ...fast };
  return s;
};
const svc = (x: Omit<OpenAiService, "api" | "tuning"> & Partial<OpenAiService>): OpenAiService => ({ api: "openai", tuning: { ...fast }, ...x });
const job = (texts: string[], html = false) => ({ texts, from: "auto", to: "zh-CN", html, kind: "page" as const, title: "A page" });

{
  // Google: the q values go in a form body; the reply shape depends on the source language and count.
  const g = fake((r) => ({ json: new URLSearchParams(r.body).getAll("q").map((q) => [`译:${q}`, "en"]) }));
  eq(await translate("google", base(), job(["one", "two <b i=0>x</b>"], true), g.fetch), ["译:one", "译:two <b i=0>x</b>"]);
  ok(g.seen[0].url.includes("format=html") && g.seen[0].url.includes("tl=zh-CN") && g.seen[0].url.includes("sl=auto"), g.seen[0].url);
  eq(g.seen[0].method, "POST");
  const single = fake(() => ({ json: ["你好", "en"] }));
  eq(await translate("google", base(), job(["hello"]), single.fetch), ["你好"], "one text, auto: [text, lang]");
  const fixed = fake(() => ({ json: ["你好"] }));
  eq(await translate("google", base(), { ...job(["hello"]), from: "en" }, fixed.fetch), ["你好"]);
  const many = fake((r) => ({ json: new URLSearchParams(r.body).getAll("q").map((q) => [q.toUpperCase(), "en"]) }));
  const texts = Array.from({ length: 250 }, (_, i) => `text ${i}`);
  eq(await translate("google", base(), job(texts), many.fetch), texts.map((t) => t.toUpperCase()), "250 texts in order");
  eq(many.seen.length, 3, "100 per request");
  const big = fake((r) => ({ json: new URLSearchParams(r.body).getAll("q").map((q) => [`<${q.length}>`, "en"]) }));
  const huge = "Sentence number one is here. ".repeat(400);
  const [joined] = await translate("google", base(), job([huge]), big.fetch);
  ok(big.seen.length >= 3 && joined.split(" ").length === big.seen.reduce((a, s) => a + new URLSearchParams(s.body).getAll("q").length, 0), "over-long text split and joined");
  const err = fake(() => ({ status: 429, json: "Too many" }));
  await assert.rejects(translate("google", base(), job(["x"]), err.fetch), (e: EngineError) => e.code === "quota");
  const down: Fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(translate("google", base(), job(["x"]), down), (e: EngineError) => e.code === "network");
  eq(err.seen.length, 3, "a busy server is asked three times before giving up");
  let drops = 0;
  const flaky: Fetch = async (url, init) => {
    if (drops++ < 1) throw new TypeError("Failed to fetch");
    return fake((r) => ({ json: new URLSearchParams(r.body).getAll("q").map((q) => [`<${q}>`, "en"]) })).fetch(url, init);
  };
  eq(await translate("google", base(), job(["x"]), flaky), ["<x>"], "a dropped connection is tried again");
  n += 2;
}
{
  const s = base();
  eq(ready("microsoft", s.config)?.code, "setup");
  s.config.microsoft = { key: "K", region: "eastasia" };
  eq(ready("microsoft", s.config), null);
  const m = fake((r) => ({ json: (JSON.parse(r.body) as { Text: string }[]).map((t) => ({ translations: [{ text: `M:${t.Text}`, to: "zh-Hans" }] })) }));
  eq(await translate("microsoft", s, job(["a", "b"], true), m.fetch), ["M:a", "M:b"]);
  ok(m.seen[0].url.includes("to=zh-Hans") && m.seen[0].url.includes("textType=html") && !m.seen[0].url.includes("from="), m.seen[0].url);
  eq([m.seen[0].headers["Ocp-Apim-Subscription-Key"], m.seen[0].headers["Ocp-Apim-Subscription-Region"]], ["K", "eastasia"]);
  const bad = fake(() => ({ status: 401, json: { error: { code: 401000, message: "bad key" } } }));
  await assert.rejects(translate("microsoft", s, job(["a"]), bad.fetch), (e: EngineError) => e.code === "key" && e.message.includes("bad key"));
  n++;
}
{
  const s = base();
  s.config.deepl = { key: "abc:fx", formality: "less" };
  const d = fake((r) => ({ json: { translations: (JSON.parse(r.body).text as string[]).map((t) => ({ text: `D:${t}`, detected_source_language: "EN" })) } }));
  eq(await translate("deepl", s, { ...job(["a"], true), from: "en", to: "pt" }, d.fetch), ["D:a"]);
  ok(d.seen[0].url.startsWith("https://api-free.deepl.com/v2/translate"));
  eq(JSON.parse(d.seen[0].body), { text: ["a"], target_lang: "PT-BR", source_lang: "EN", tag_handling: "html", formality: "prefer_less" });
  eq(d.seen[0].headers.Authorization, "DeepL-Auth-Key abc:fx");
  s.config.deepl.key = "pro";
  await translate("deepl", s, job(["a"]), d.fetch);
  ok(d.seen[1].url.startsWith("https://api.deepl.com/"));
  await assert.rejects(translate("deepl", s, { ...job(["a"]), to: "hi" }, d.fetch), (e: EngineError) => e.code === "language");
  n++;
}
{
  // OpenAI-compatible: a JSON array in, a JSON array out; a bad reply falls back to one at a time.
  const s = base();
  s.config.openai = [svc({ id: "deepseek", name: "DeepSeek", preset: "deepseek", baseUrl: "https://api.deepseek.com/v1/", key: "sk", model: "deepseek-chat" })];
  s.glossary = [{ source: "Couplet", target: "Couplet" }];
  const o = fake((r) => {
    const b = JSON.parse(r.body);
    const user: string = b.messages[1].content;
    const arr = user.includes("JSON array") ? JSON.parse(user.slice(user.indexOf("["))) : null;
    return { json: { choices: [{ message: { content: arr ? "```json\n" + JSON.stringify(arr.map((t: string) => `AI:${t}`)) + "\n```" : `"AI:${user}"` } }] } };
  });
  eq(await translate(OA, s, { ...job(["one", "two"]), terms: [{ source: "one", target: "壹" }] }, o.fetch), ["AI:one", "AI:two"]);
  eq(o.seen[0].url, "https://api.deepseek.com/v1/chat/completions");
  eq(o.seen[0].headers.Authorization, "Bearer sk");
  const body = JSON.parse(o.seen[0].body);
  eq(body.model, "deepseek-chat");
  eq(body.temperature, 0, "temperature 0 by default, as steady as the model gets");
  ok(body.messages[0].content.includes("Chinese (Simplified)") && body.messages[0].content.includes("one → 壹") && body.messages[0].content.includes("“A page”"), body.messages[0].content);
  eq(await translate(OA, s, job(["solo"]), o.fetch), ["AI:solo"], "one text: plain reply, quotes removed");
  const merged = fake((r) => {
    const user: string = JSON.parse(r.body).messages[1].content;
    return { json: { choices: [{ message: { content: user.includes("JSON array") ? '["merged both"]' : `T(${user})` } }] } };
  });
  eq(await translate(OA, s, job(["a", "b"]), merged.fetch), ["T(a)", "T(b)"], "wrong count: one at a time");
  eq(merged.seen.length, 3);
  // A model that only gets small batches right: halves, side by side, until they come back whole.
  s.config.openai[0].tuning.items = 20;
  const small = fake((r) => {
    const user: string = JSON.parse(r.body).messages[1].content;
    const arr: string[] = JSON.parse(user.slice(user.indexOf("[")));
    return { json: { choices: [{ message: { content: JSON.stringify(arr.length > 2 ? [arr.join(" ")] : arr.map((x) => `T(${x})`)) } }] } };
  });
  eq(await translate(OA, s, job(["1", "2", "3", "4", "5", "6", "7", "8"]), small.fetch), ["T(1)", "T(2)", "T(3)", "T(4)", "T(5)", "T(6)", "T(7)", "T(8)"], "halved until it fits");
  eq(small.seen.length, 7, "8 → 4 + 4 → 2 + 2 + 2 + 2");
  s.config.openai[0].tuning.items = 2;
  const counted = fake((r) => {
    const user: string = JSON.parse(r.body).messages[1].content;
    const arr = JSON.parse(user.slice(user.indexOf("[")));
    return { json: { choices: [{ message: { content: JSON.stringify(arr) } }] } };
  });
  eq(await translate(OA, s, job(["1", "2", "3", "4", "5"]), counted.fetch), ["1", "2", "3", "4", "5"]);
  eq(counted.seen.length, 3, "batch size respected");
  s.config.openai[0].model = "gpt-5-mini";
  await translate(OA, s, job(["x"]), o.fetch);
  ok(!("temperature" in JSON.parse(o.seen[o.seen.length - 1].body)), "no temperature for reasoning models");
  eq(JSON.parse(o.seen[o.seen.length - 1].body).reasoning_effort, "none", "reasoning models are asked to think as little as they can");
  // A model that doesn't take "none" is asked with the next level down, and isn't offered "none" again.
  s.config.openai[0].model = "gpt-5-nano";
  const effort = fake((r) => {
    const e = JSON.parse(r.body).reasoning_effort;
    return e === "none"
      ? { status: 400, json: { error: { message: "Unsupported value: 'reasoning_effort' does not support 'none' with this model. Supported values are: 'minimal', 'low', 'medium', and 'high'." } } }
      : { json: { choices: [{ message: { content: `${e}` } }] } };
  });
  eq(await translate(OA, s, job(["x"]), effort.fetch), ["minimal"]);
  eq(await translate(OA, s, job(["y"]), effort.fetch), ["minimal"]);
  eq(effort.seen.map((r) => JSON.parse(r.body).reasoning_effort), ["none", "minimal", "minimal"], "a refused level is remembered");
  for (const m of ["gpt-4.1-mini", "gpt-5-chat-latest", "deepseek-chat"]) {
    s.config.openai[0].model = m;
    await translate(OA, s, job(["x"]), o.fetch);
    ok(!("reasoning_effort" in JSON.parse(o.seen[o.seen.length - 1].body)), `no reasoning level for ${m}`);
  }
  // No more requests to one service at once than the concurrency setting, however many jobs ask.
  s.config.openai[0].model = "some-model";
  s.config.openai[0].tuning.concurrency = 2;
  let now = 0, most = 0;
  const slow: Fetch = async (_url, init) => {
    now++;
    most = Math.max(most, now);
    await new Promise((go) => setTimeout(go, 20));
    now--;
    const user: string = JSON.parse(String(init?.body)).messages[1].content;
    return new Response(JSON.stringify({ choices: [{ message: { content: `T(${user})` } }] }));
  };
  eq(await Promise.all(["a", "b", "c", "d", "e"].map((x) => translate(OA, s, job([x]), slow))), [["T(a)"], ["T(b)"], ["T(c)"], ["T(d)"], ["T(e)"]]);
  eq(most, 2, "concurrency holds across jobs");
  s.config.openai[0].tuning.concurrency = 3;
  s.config.openai[0].model = "some-model";
  let tries = 0;
  const noTemp = fake((r) => {
    tries++;
    return "temperature" in JSON.parse(r.body) ? { status: 400, json: { error: { message: "Unsupported parameter: temperature" } } } : { json: { choices: [{ message: { content: "ok" } }] } };
  });
  eq(await translate(OA, s, job(["x"]), noTemp.fetch), ["ok"]);
  eq(tries, 2, "retried without temperature");
  s.config.openai = [svc({ id: "deepseek", name: "Ollama", preset: "ollama", baseUrl: "http://localhost:11434/v1", key: "", model: "qwen2.5:7b" })];
  eq(ready(OA, s.config), null, "local servers need no key");
  s.config.openai[0].baseUrl = "https://api.openai.com/v1";
  eq(ready(OA, s.config)?.message, "openai.key");
}
{
  const s = base();
  s.config.claude.key = "ck";
  const c = fake((r) => {
    const b = JSON.parse(r.body);
    return { json: { content: [{ type: "text", text: JSON.stringify(JSON.parse(b.messages[0].content.slice(b.messages[0].content.indexOf("["))).map((t: string) => `C:${t}`)) }] } };
  });
  eq(await translate("claude", s, job(["a", "b"]), c.fetch), ["C:a", "C:b"]);
  eq(c.seen[0].url, "https://api.anthropic.com/v1/messages");
  eq([c.seen[0].headers["x-api-key"], c.seen[0].headers["anthropic-version"], c.seen[0].headers["anthropic-dangerous-direct-browser-access"]], ["ck", "2023-06-01", "true"]);
  eq(JSON.parse(c.seen[0].body).model, "claude-haiku-5-5");
  ok(typeof JSON.parse(c.seen[0].body).system === "string");
  eq(c.seen[0].headers.Authorization, undefined, "Anthropic gets only x-api-key");
  // A Claude-compatible service at another address, with or without /v1 and a trailing slash.
  for (const addr of ["https://api.example.cn/anthropic", "https://api.example.cn/anthropic/v1/"]) {
    s.config.claude.baseUrl = addr;
    const n = c.seen.length;
    await translate("claude", s, job(["a", "b"]), c.fetch);
    eq(c.seen[n].url, "https://api.example.cn/anthropic/v1/messages");
    eq([c.seen[n].headers["x-api-key"], c.seen[n].headers.Authorization], ["ck", "Bearer ck"]);
  }
  eq(normalise({ config: { claude: { key: "k", baseUrl: " https://api.example.cn/anthropic " } } }).config.claude.baseUrl, "https://api.example.cn/anthropic");
  eq(normalise({ config: { claude: { key: "k" } } }).config.claude.baseUrl, "", "old settings keep Anthropic");
  // The one AI setting for every service becomes each service's own; the old defaults give way to the new ones.
  const was = (ai: object, config: object = {}) => normalise({ ai, config }).config;
  eq(was({ batchItems: 20, batchChars: 2400, concurrency: 3, temperature: 0.2 }).claude.tuning, DEFAULT_TUNING, "old defaults: the new ones");
  eq(was({ batchItems: 10, batchChars: 1600, concurrency: 6 }).gemini.tuning, DEFAULT_TUNING);
  eq(was({ batchItems: 20, batchChars: 2400, concurrency: 2, temperature: 0.5 }).claude.tuning, { ...DEFAULT_TUNING, items: 20, chars: 2400, concurrency: 2, temperature: 0.5 }, "chosen numbers stay");
  const oa = was({ batchItems: 8, batchChars: 3000, concurrency: 4 }, { openai: [{ id: "a", baseUrl: "https://x.com/v1", key: "k" }, { id: "b", baseUrl: "http://localhost:11434/v1" }] }).openai;
  eq([oa[0].tuning.items, oa[0].tuning.concurrency, oa[0].api, oa[1].tuning], [8, 4, "openai", { ...LOCAL_TUNING, items: 8, chars: 3000, concurrency: 4 }]);
  eq(was({}, { openai: [{ id: "b", baseUrl: "http://localhost:11434/v1" }] }).openai[0].tuning, LOCAL_TUNING, "a local server: fewer at once");
  eq("batchItems" in normalise({ ai: { batchItems: 9 } }).ai, false, "the old setting is gone");
}
{
  // Each AI service's own request body: its fields go over Couplet's, nested ones merged, null ones taken out.
  const s = base();
  s.config.openai = [svc({ id: "m", name: "M", preset: "custom", baseUrl: "https://x.com/v1", key: "k", model: "gpt-5-mini" })];
  const o = fake((r) => ({ json: { choices: [{ message: { content: `T(${JSON.parse(r.body).messages[1].content})` } }] } }));
  s.config.openai[0].tuning.body = '{ "reasoning_effort": null, "temperature": 0.7, "top_p": 0.9, "extra": { "a": 1 } }';
  await translate("openai:m", s, job(["x"]), o.fetch);
  const b = JSON.parse(o.seen[0].body);
  eq([b.reasoning_effort, b.temperature, b.top_p, b.extra, b.model], [undefined, 0.7, 0.9, { a: 1 }, "gpt-5-mini"]);
  s.config.openai[0].tuning.body = "{ not json";
  await translate("openai:m", s, job(["y"]), o.fetch);
  eq(JSON.parse(o.seen[1].body).reasoning_effort, "none", "a body that isn't JSON is left out");
  ok(settingsKey(s, "openai:m", "e") !== settingsKey({ ...s, config: { ...s.config, openai: [{ ...s.config.openai[0], tuning: { ...fast, body: "{}" } }] } }, "openai:m", "e"), "a new body isn't served old translations");
  s.config.gemini = { key: "g", model: "gemini-2.5-flash", tuning: { ...fast, body: '{ "generationConfig": { "topK": 3 } }' } };
  const g = fake(() => ({ json: { candidates: [{ content: { parts: [{ text: "G" }] } }] } }));
  await translate("gemini", s, job(["x"]), g.fetch);
  eq(JSON.parse(g.seen[0].body).generationConfig, { temperature: 0, thinkingConfig: { thinkingBudget: 0 }, topK: 3 }, "nested fields merged");

  // At most so many requests a second to one service.
  s.config.openai[0].tuning = { ...DEFAULT_TUNING, rps: 20 };
  s.config.openai[0].model = "deepseek-chat";
  const at: number[] = [];
  const timed: Fetch = async (_u, init) => {
    at.push(Date.now());
    return new Response(JSON.stringify({ choices: [{ message: { content: `T(${JSON.parse(String(init?.body)).messages[1].content})` } }] }));
  };
  await Promise.all(["a", "b", "c", "d"].map((x) => translate("openai:m", s, job([x]), timed)));
  ok(at[3] - at[0] >= 140, `4 requests at 20 a second take 150 ms: ${at[3] - at[0]}`);

  // A Claude-compatible service of the user's own: the Anthropic format at its address, with its own settings.
  s.config.openai = [svc({ id: "claude1", name: "Claude 1", api: "anthropic", preset: "custom", baseUrl: "https://api.example.cn/anthropic/", key: "ck", model: "kimi-k2" })];
  s.config.openai[0].tuning.items = 2;
  const c = fake((r) => {
    const m: string = JSON.parse(r.body).messages[0].content;
    return { json: { content: [{ type: "text", text: m.includes("JSON array") ? JSON.stringify(JSON.parse(m.slice(m.indexOf("["))).map((t: string) => `C:${t}`)) : `C:${m}` }] } };
  });
  eq(await translate("openai:claude1", s, job(["a", "b", "c"]), c.fetch), ["C:a", "C:b", "C:c"]);
  eq(c.seen.map((r) => r.url), ["https://api.example.cn/anthropic/v1/messages", "https://api.example.cn/anthropic/v1/messages"], "two paragraphs a request");
  eq([c.seen[0].headers["x-api-key"], JSON.parse(c.seen[0].body).model], ["ck", "kimi-k2"]);
  s.config.openai[0].key = "";
  eq(ready("openai:claude1", s.config)?.message, "openai.key", "it needs a key");
  const kept = normalise({ config: { openai: [{ id: "claude1", name: "Claude 1", api: "anthropic", baseUrl: "https://api.example.cn/anthropic", key: "k", model: "m" }] } }).config.openai[0];
  eq([kept.api, kept.preset, kept.baseUrl], ["anthropic", "custom", "https://api.example.cn/anthropic"]);
  eq(normalise({ config: { openai: [{ id: "c", api: "anthropic" }] } }).config.openai[0].baseUrl, "https://api.anthropic.com");
  eq(normalise({ config: { claude: { tuning: { rps: 0, concurrency: 900, items: 2.4, body: 5 } } } }).config.claude.tuning, { ...DEFAULT_TUNING, rps: 0.1, concurrency: 200, items: 2, body: "" }, "kept in range");
}
{
  const s = base();
  s.config.gemini.key = "gk";
  const g = fake((r) => {
    const b = JSON.parse(r.body);
    const text: string = b.contents[0].parts[0].text;
    return { json: { candidates: [{ content: { parts: [{ text: JSON.stringify(JSON.parse(text.slice(text.indexOf("["))).map((t: string) => `G:${t}`)) }] } }] } };
  });
  eq(await translate("gemini", s, job(["a", "b"]), g.fetch), ["G:a", "G:b"]);
  ok(g.seen[0].url.endsWith("/models/gemini-2.5-flash:generateContent"));
  eq(g.seen[0].headers["x-goog-api-key"], "gk");
  eq(JSON.parse(g.seen[0].body).generationConfig.thinkingConfig, { thinkingBudget: 0 }, "Gemini 2.5 Flash doesn't think");
  // Gemini 3: the lowest thinking level the model takes, the refused one remembered.
  s.config.gemini.model = "gemini-3-pro-preview";
  const g3 = fake((r) => {
    const level = JSON.parse(r.body).generationConfig.thinkingConfig?.thinkingLevel;
    if (level === "minimal") return { status: 400, json: { error: { message: "Thinking level MINIMAL is not supported for this model." } } };
    return { json: { candidates: [{ content: { parts: [{ text: `["${level}", "${level}"]` }] } }] } };
  });
  eq(await translate("gemini", s, job(["a", "b"]), g3.fetch), ["low", "low"]);
  await translate("gemini", s, job(["c", "d"]), g3.fetch);
  eq(g3.seen.map((r) => JSON.parse(r.body).generationConfig.thinkingConfig.thinkingLevel), ["minimal", "low", "low"]);
  s.config.gemini.model = "gemini-2.5-flash";
  // Pictures: the image goes with the prompt and blocks come back.
  const img = fake(() => ({ json: { candidates: [{ content: { parts: [{ text: '{"blocks":[{"box":[100,100,200,50],"text":"Hi","translation":"你好"}]}' }] } }] } }));
  eq(await translateImage("gemini", s, { data: "AAAA", mime: "image/png" }, "zh-CN", img.fetch), [{ box: [100, 100, 200, 50], text: "Hi", translation: "你好", vertical: false }]);
  const sent = JSON.parse(img.seen[0].body);
  eq(sent.contents[0].parts[0], { inline_data: { mime_type: "image/png", data: "AAAA" } });
  eq(sent.generationConfig.responseMimeType, "application/json");
  s.config.openai = [svc({ id: "deepseek", name: "DeepSeek", preset: "deepseek", baseUrl: "https://api.deepseek.com/v1", key: "k", model: "deepseek-chat" })];
  const oi = fake(() => ({ json: { choices: [{ message: { content: '{"blocks":[]}' } }] } }));
  eq(await translateImage(OA, s, { data: "BBBB", mime: "image/jpeg" }, "en", oi.fetch), []);
  eq(JSON.parse(oi.seen[0].body).messages[1].content[1], { type: "image_url", image_url: { url: "data:image/jpeg;base64,BBBB" } });
  s.config.claude.key = "k";
  const ci = fake(() => ({ json: { content: [{ type: "text", text: '{"blocks":[]}' }] } }));
  await translateImage("claude", s, { data: "CCCC", mime: "image/webp" }, "en", ci.fetch);
  eq(JSON.parse(ci.seen[0].body).messages[0].content[0], { type: "image", source: { type: "base64", media_type: "image/webp", data: "CCCC" } });
}
{
  const s = base();
  s.ai.systemPrompt = "Translate to {{to}} from {{from}} for {{kind}}.{{terms}}";
  eq(systemPrompt(s, { ...job(["x"]), kind: "subtitles" }), "Translate to Chinese (Simplified) from the source language for subtitles.");
  s.ai.systemPrompt = "";
  s.ai.pageContext = false;
  const p = systemPrompt(s, { ...job(["x"]), expert: "Use a casual tone in {{to}}." });
  ok(p.endsWith("Use a casual tone in Chinese (Simplified).") && !p.includes("A page") && !p.includes("{{"), p);
}
{
  // Before 1.1: one OpenAI-compatible service as an object, engines named it "openai", one "extra" box.
  const old = normalise({ engines: { page: "openai", images: "openai" }, config: { openai: { preset: "deepseek", baseUrl: "https://api.deepseek.com/v1", key: "sk", model: "deepseek-chat" } }, ai: { extra: "Be brief." } }, ["zh-CN"]);
  eq(old.config.openai, [{ id: "deepseek", name: "DeepSeek", preset: "deepseek", baseUrl: "https://api.deepseek.com/v1", key: "sk", model: "deepseek-chat", api: "openai", tuning: DEFAULT_TUNING }]);
  eq([old.engine, old.engines.page, old.engines.images], ["openai:deepseek", "default", "default"]);
  eq(featureEngine(old, "images"), "openai:deepseek");
  eq(old.experts, [{ id: "extra", name: "我的附加说明", prompt: "Be brief." }], "the extra box becomes a custom expert");
  eq(old.ai.expert, "extra", "and stays in use");
  eq(normalise(JSON.parse(JSON.stringify(old)), ["zh-CN"]), old, "round trip");
  const untouched = normalise({ engines: { page: "google" }, config: { openai: { preset: "openai", baseUrl: "https://api.openai.com/v1", key: "", model: "gpt-5-mini" } } });
  eq(untouched.config.openai, [], "an untouched default service isn't kept");
  const odd = normalise({ engines: { page: "openai:gone", selection: "openai:a" }, config: { openai: [{ id: "a", name: "A", baseUrl: "http://localhost:1234/v1" }, { id: "a" }] }, ai: { expert: "nope" }, serviceSites: { "x.com": "openai:a", "y.com": "babel" }, expertSites: { "x.com": "tech", "y.com": "nope" } });
  eq([odd.engine, odd.engines.page], ["google", "default"], "a removed service falls back");
  eq(odd.engines.selection, "openai:a");
  eq(odd.config.openai.length, 1, "ids are unique");
  eq(odd.ai.expert, "auto");
  eq(odd.serviceSites, { "x.com": "openai:a" });
  eq(odd.expertSites, { "x.com": "tech" });
  eq(featureEngine(odd, "page", "https://www.x.com/a"), "openai:a", "a site's own service");
  eq(featureEngine(odd, "selection", "https://x.com/a"), "openai:a", "only page translation follows the site");
  eq(featureEngine(odd, "page", "https://z.com/"), "google");

  eq(autoExpert("https://github.com/a/b"), "tech");
  eq(autoExpert("https://arxiv.org/abs/1"), "academic");
  eq(autoExpert("https://www.cs.stanford.edu/x"), "academic");
  eq(autoExpert("https://www.nytimes.com/2026/x.html"), "news");
  eq(autoExpert("https://old.reddit.com/r/x"), "social");
  eq(autoExpert("https://docs.example.com/"), "tech");
  eq(autoExpert("https://example.com/"), "general");
  eq(expertFor(odd, "https://x.com/").id, "tech", "a site's own expert");
  eq(expertFor(odd, "https://arxiv.org/").id, "academic", "auto by address");
  eq(BUILT_IN_EXPERTS.map((e) => e.id), BUILT_IN_EXPERT_IDS, "every built-in expert has a prompt");
  for (const lang of ["en", "zh"] as const) for (const id of BUILT_IN_EXPERT_IDS) ok((strings[lang].experts as Record<string, string>)[id] && (strings[lang].expertNotes as Record<string, string>)[id], `${lang} names ${id}`);
  for (const id of ["idiomatic", "plain", "spoken"]) {
    const picked = normalise({ ai: { expert: id } });
    eq(picked.ai.expert, id, `${id} is kept as the chosen expert`);
    ok(expertFor(picked, "https://github.com/a/b").prompt.length > 40, `${id} writes the prompt even on a site auto would give to tech`);
  }
  const k = (e: string) => settingsKey(odd, "openai:a", e);
  ok(k("a") !== k("b"), "the expert is part of the cache key");
  eq(settingsKey(odd, "google", "a"), settingsKey(odd, "google", "b"), "machine services ignore it");
  n++;
}
{
  const d = fake(() => ({ json: { sentences: [{ trans: "跑步", orig: "run" }, { src_translit: "rən" }], dict: [{ pos: "verb", terms: ["运行", "跑", "经营"] }], definitions: [{ pos: "verb", entry: [{ gloss: "move at a speed faster than a walk", example: "the dog <b>ran</b> across the road" }] }] } }));
  eq(await dictionary("run", "zh-CN", d.fetch), {
    word: "run",
    translation: "跑步",
    phonetic: "rən",
    entries: [{ pos: "verb", terms: ["运行", "跑", "经营"] }],
    definitions: [{ pos: "verb", text: "move at a speed faster than a walk", example: "the dog ran across the road" }],
  });
}

// ---------------------------------------------------------------- the real free endpoint (optional)
{
  // A page opened before Couplet was updated can't reach it any more: that's said as "outdated" (refresh the page).
  const { ask } = await import("../../couplet/src/translator.ts");
  const g = globalThis as { chrome?: unknown };
  const was = g.chrome;
  const outdated = (e: EngineError) => e.code === "outdated";
  g.chrome = { runtime: {} };
  await assert.rejects(ask({ type: "x" }), outdated, "no extension id: the extension was reloaded");
  g.chrome = { runtime: { id: "x", sendMessage: async () => { throw new Error("Extension context invalidated."); } } };
  await assert.rejects(ask({ type: "x" }), outdated);
  g.chrome = { runtime: { id: "x", sendMessage: async () => { throw new Error("Could not establish connection"); } } };
  await assert.rejects(ask({ type: "x" }), /Could not establish connection/, "other errors as they are");
  g.chrome = { runtime: { id: "x", sendMessage: async (m: unknown) => ({ echo: m }) } };
  eq(await ask({ type: "x" }), { echo: { type: "x" } });
  eq(strings.zh.errorTitle("outdated", ""), "Couplet 已经更新，刷新这个网页就能接着用。");
  g.chrome = was;
  n += 3;
}

// Read-aloud picks the best voice for the language: on the computer before online, Premium/Enhanced before plain,
// plain before Apple's Eloquence and novelty voices; the right Chinese variant before a better voice in another.
{
  const v = (name: string, lang: string, localService = true, def = false) => ({ name, lang, localService, default: def });
  const mac = [
    v("Samantha", "en-US", true, true), v("Albert", "en-US"), v("Eddy (English (United States))", "en-US"), v("Daniel", "en-GB"),
    v("Eddy (Chinese (China mainland))", "zh-CN"), v("Flo (Chinese (China mainland))", "zh-CN"), v("Tingting", "zh-CN"),
    v("Meijia", "zh-TW"), v("Sinji", "zh-HK"), v("Google 普通话（中国大陆）", "zh-CN", false), v("Google US English", "en-US", false),
    v("Kyoko", "ja-JP"), v("Grandma (Japanese (Japan))", "ja-JP"),
  ];
  const pick = (lang: string, list = mac, prefer: string[] = []) => bestVoice(list, lang, prefer)?.name;
  eq(pick("zh-CN"), "Tingting");
  eq(pick("zh-TW"), "Meijia");
  eq(pick("en"), "Samantha");
  eq(pick("en", mac, ["en-GB"]), "Samantha"); // the system's own default voice outranks a region tie-break
  eq(pick("ja"), "Kyoko");
  eq(pick("ko"), undefined);
  eq(pick(""), undefined);
  eq(pick("en", [...mac, v("Ava (Premium)", "en-US"), v("Evan (Enhanced)", "en-US")]), "Ava (Premium)");
  eq(pick("en", [v("Albert", "en-US"), v("Google US English", "en-US", false)]), "Google US English");
  eq(pick("zh-CN", [v("Google 普通话（中国大陆）", "zh-CN", false), v("Eddy (Chinese (China mainland))", "zh-CN")]), "Google 普通话（中国大陆）"); // Eloquence is too poor to prefer
  eq(pick("zh-TW", [v("Tingting", "zh-CN"), v("Sinji", "zh-HK")]), "Tingting"); // Mandarin before Cantonese
  eq(pick("zh-CN", [v("Sinji", "zh-HK")]), "Sinji"); // still better than nothing
  eq(pick("zh-CN", [v("Ting-Ting", "zh_CN")]), "Ting-Ting"); // Android writes zh_CN
  eq(pick("en", [v("Daniel", "en-GB"), v("Alex", "en-US")], ["en-GB"]), "Daniel");
  eq(scriptLanguage("翻译这个网页"), "zh-CN");
  eq(scriptLanguage("翻譯這個網頁"), "zh-TW");
  eq(scriptLanguage("ありがとう"), "ja");
  eq(scriptLanguage("안녕하세요"), "ko");
  eq(scriptLanguage("hello"), undefined);
  eq(scriptLanguage("123 !"), undefined);
}

if (process.env.LIVE) {
  const s = base();
  const out = await translate("google", s, job(["Read the <a i=0>docs</a> and run <code i=1 class=notranslate>npm test</code>.", "Good morning"], true), fetch as Fetch);
  ok(/<a i=0>.+<\/a>/.test(out[0]) && out[0].includes("npm test") && /[一-鿿]/.test(out[1]), out.join(" | "));
  const m = maskPrivate("Write to ann@example.com today.");
  const [t] = await translate("google", s, job([m.text]), fetch as Fetch);
  ok(unmask(t, m.values).includes("ann@example.com"), t);
  const d = await dictionary("run", "zh-CN", fetch as Fetch);
  ok(d.translation && d.entries.length > 0, JSON.stringify(d).slice(0, 200));
  console.log("live:", out.join(" | "), "|", d.translation, d.phonetic, d.entries[0]?.terms.slice(0, 3).join("、"));
}

console.log(`${n} checks passed`);
