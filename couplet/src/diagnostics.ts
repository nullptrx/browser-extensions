/**
 * The popup's "Copy diagnostics": what Couplet found on the page and the settings that decide it, as Markdown to
 * paste into a bug report. In English whatever the interface language, for whoever reads the report. Nothing
 * secret: no keys (any that turn up in an error message are blanked), no page text, no query string.
 */
import { chosenExpert, autoExpert } from "./core/experts";
import {
  featureEngine,
  isAi,
  isOpenAi,
  openAiService,
  rulesFor,
  rulesJson,
  siteKey,
  tuningOf,
  type AiTuning,
  type EngineId,
  type Settings,
} from "./core/settings";
import type { Diagnosis } from "./messages";
import { engineName, expertName, strings } from "./strings";

/** A service's own speed and batch settings, and whether it has its own request body. */
const tuneText = (t: AiTuning) =>
  `${t.items} paragraphs / ${t.chars} characters a request, ${t.concurrency} at once, ${t.rps} a second, temperature ${t.temperature}${t.body.trim() ? ", own request body" : ""}`;

function service(s: Settings, e: EngineId): string {
  const t = strings.en;
  const o = openAiService(s.config, e);
  if (o)
    return `${engineName(s, t, e)} (${o.api === "anthropic" ? "Claude" : "OpenAI"}-compatible, ${o.model || "no model"} at ${hostOf(o.baseUrl)}, key ${o.key ? "set" : "missing"})`;
  if (isOpenAi(e)) return `${e} (removed)`;
  if (e === "google" || e === "browser") return engineName(s, t, e);
  const c = s.config[e];
  const model = "model" in c ? `, ${c.model}` : "";
  if (e === "claude" && s.config.claude.baseUrl)
    return `${engineName(s, t, e)} (Claude-compatible, ${s.config.claude.model} at ${hostOf(s.config.claude.baseUrl)}, key ${c.key ? "set" : "missing"})`;
  return `${engineName(s, t, e)} (key ${c.key ? "set" : "missing"}${model})`;
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url || "no address";
  }
};

const yes = (b: boolean) => (b ? "yes" : "no");

/** Every key the user has entered, to blank out of error messages. */
const keys = (s: Settings) =>
  [
    s.config.microsoft.key,
    s.config.deepl.key,
    s.config.claude.key,
    s.config.gemini.key,
    ...s.config.openai.map((o) => o.key),
  ].filter((k) => k.length >= 6);

export function diagnosticsText(
  s: Settings,
  pageUrl: string,
  d: Diagnosis | null,
  env: { version: string; userAgent: string },
): string {
  const t = strings.en;
  const url = d?.url ?? pageUrl.replace(/[?#].*$/, "");
  const site = siteKey(pageUrl);
  const engine = featureEngine(s, "page", pageUrl);
  const out: string[] = [
    "### Couplet diagnostics",
    "",
    `- Couplet ${env.version} · ${env.userAgent}`,
    `- Page: ${url}`,
  ];

  if (!d) {
    out.push(
      "- Couplet isn't running on this page (a browser page, or it hasn't loaded yet).",
    );
  } else {
    const p = d.page;
    out.push(
      `- Page language: declared ${d.declaredLanguage ?? "none"}, detected ${d.pageLanguage ?? "unknown"} · frames: ${d.frames}`,
    );
    if (!p.active) out.push("- Not translated now.");
    else {
      const st = p.states;
      out.push(
        `- Translated: ${p.mode}${p.whole ? ", whole page" : p.mainOnly ? ", main content only" : ""} · ${st.done} done, ${st.queued + st.busy} in progress, ${st.waiting} not yet on screen, ${st.error} failed, ${st.skip} already in the target language`,
      );
      out.push(
        `- Found but not sent: ${p.left.names} names, ${p.left.code} code toolbars, ${p.left.short} too short or without letters`,
      );
    }
    if (p.lastError) {
      let e = p.lastError;
      for (const k of keys(s)) e = e.split(k).join("[key]");
      out.push(`- Last error: ${e.slice(0, 500)}`);
    }
  }

  out.push(
    "",
    `- Languages: ${s.source} → ${s.target}`,
    `- Page service: ${service(s, engine)}${site && s.serviceSites[site] ? " (this site's own)" : s.engines.page === "default" ? " (the default service)" : " (pages' own)"}`,
    `- Other uses: ${(["selection", "input", "subtitles", "documents", "images"] as const).map((f) => `${f} ${s.engines[f] === "default" ? "default" : "own"} → ${engineName(s, t, featureEngine(s, f))}`).join(", ")}`,
  );
  if (isAi(engine)) {
    const ex = chosenExpert(s, pageUrl);
    out.push(
      `- Expert: ${expertName(s, t, ex)}${ex === "auto" ? ` (${autoExpert(pageUrl)})` : ""}${site && site in s.expertSites ? " (this site's own)" : ""} · own prompt: ${yes(!!s.ai.systemPrompt.trim())} · ${tuneText(tuningOf(s.config, engine))}`,
    );
  }
  out.push(
    `- Display: ${s.modeSites[site] ?? s.mode}${site in s.modeSites ? " (this site's own)" : ""}, style ${s.style}`,
    `- Main content only: ${yes(s.mainOnly)} · translate pages not in the target language on open: ${yes(s.autoForeign)}`,
    `- Glossary: ${s.glossary.length} terms (also for machine services: ${yes(s.glossaryForMachine)}) · privacy placeholders: ${yes(s.privacy)} · cache: ${s.cacheDays ? `${s.cacheDays} days` : "off"}`,
    `- Own CSS for every page: ${yes(!!s.css.trim())}`,
  );

  const rules = rulesFor(s, pageUrl);
  if (rules.length) {
    out.push(
      "",
      `Site rules for this page (${rules.length}):`,
      "",
      "```json",
      rulesJson(rules),
      "```",
    );
    const sel = d
      ? [
          ...d.page.include.map((x) => ({ ...x, k: "translate only" })),
          ...d.page.exclude.map((x) => ({ ...x, k: "never translate" })),
        ]
      : [];
    if (sel.length) {
      out.push("");
      for (const x of sel)
        out.push(
          `- ${x.k} \`${x.selector}\`: ${x.matches < 0 ? "not a valid selector" : `${x.matches} on this page`}`,
        );
    }
  } else out.push("", "No site rules for this page.");
  return out.join("\n") + "\n";
}
