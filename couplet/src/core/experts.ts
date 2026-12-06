/**
 * "Experts": a few lines added to the AI prompt for a kind of text (tech docs, papers, news…). Thirteen are built in
 * ("auto", three styles and nine kinds of text); the user can add their own. "auto" picks one from the page's address, without asking
 * the AI anything. Only AI services use them.
 */
import { AUTO_EXPERT, siteKey, type Expert, type Settings } from "./settings";

export const BUILT_IN_EXPERTS: Expert[] = [
  { id: "general", prompt: "" },
  {
    id: "idiomatic",
    prompt:
      "Translate for meaning, not word by word: understand what each sentence says, then write it as a native {{to}} writer would put it, with natural word order and idioms. Keep every fact, qualifier and the tone; add nothing.",
  },
  {
    id: "plain",
    prompt:
      "Write plain {{to}} that anyone can follow: common words and short, clear sentences; where a technical word has an everyday one that means the same, use it. Keep the meaning, every qualifier and the paragraph structure; leave nothing out.",
  },
  {
    id: "spoken",
    prompt:
      "The text is spoken: chat, dialogue or subtitles. Write {{to}} the way people actually talk, with everyday spoken expressions, and keep the speaker's tone (casual, polite, joking, angry). Keep lines about as short as the original.",
  },
  {
    id: "tech",
    prompt:
      "The text is technical documentation or a developer discussion. Use the terms developers who write in {{to}} actually use, and leave code, commands, file names, API and product names untouched.",
  },
  {
    id: "academic",
    prompt:
      "The text is from an academic paper. Use formal written {{to}} and the standard terms of the field, keep them consistent, and leave citations, formulas and variable names unchanged.",
  },
  {
    id: "news",
    prompt: "The text is news. Write plain, neutral {{to}} as a news agency would, and use the usual {{to}} spellings of people's and places' names.",
  },
  {
    id: "fiction",
    prompt: "The text is fiction. Keep the author's voice and rhythm, and let each character speak the way they do in the original; dialogue should sound natural in {{to}}.",
  },
  {
    id: "social",
    prompt:
      "The text is from a forum or social network. Write casual, everyday {{to}}; render slang, jokes and memes by what they mean, not word by word; keep usernames, hashtags and emoji as they are.",
  },
  {
    id: "legal",
    prompt: "The text is legal. Translate exactly, adding and leaving out nothing; use the standard legal terms in {{to}}, and keep clause numbers, defined terms and references as they are.",
  },
  {
    id: "medical",
    prompt: "The text is medical. Use the standard medical terms in {{to}}, and never change doses, units, drug names or numbers.",
  },
  {
    id: "finance",
    prompt: "The text is about finance. Use the standard financial terms in {{to}}, and keep figures, currencies, percentages and tickers exact.",
  },
];

/** Hosts for "auto": a page's host or any parent domain on a list picks that expert. Anything else gets "general". */
const AUTO_SITES: [string, string[]][] = [
  [
    "tech",
    [
      "github.com", "gitlab.com", "stackoverflow.com", "stackexchange.com", "superuser.com", "serverfault.com", "developer.mozilla.org",
      "learn.microsoft.com", "docs.python.org", "npmjs.com", "pypi.org", "readthedocs.io", "dev.to", "medium.com", "hashnode.dev",
      "news.ycombinator.com", "rust-lang.org", "go.dev", "kubernetes.io", "docker.com", "developer.apple.com", "developer.android.com",
      "developers.google.com", "cloud.google.com", "aws.amazon.com", "huggingface.co",
    ],
  ],
  ["academic", ["arxiv.org", "biorxiv.org", "medrxiv.org", "semanticscholar.org", "researchgate.net", "jstor.org", "springer.com", "sciencedirect.com", "nature.com", "science.org", "acm.org", "ieee.org", "plos.org", "pubmed.ncbi.nlm.nih.gov", "ncbi.nlm.nih.gov", "openreview.net", "ssrn.com"]],
  [
    "news",
    [
      "nytimes.com", "washingtonpost.com", "wsj.com", "ft.com", "bbc.com", "bbc.co.uk", "theguardian.com", "reuters.com", "apnews.com", "bloomberg.com",
      "economist.com", "cnn.com", "npr.org", "aljazeera.com", "theatlantic.com", "newyorker.com", "lemonde.fr", "spiegel.de", "nikkei.com", "asahi.com",
      "yomiuri.co.jp", "nhk.or.jp", "lefigaro.fr", "elpais.com", "time.com", "axios.com", "politico.com", "theverge.com", "arstechnica.com", "wired.com",
    ],
  ],
  ["social", ["reddit.com", "x.com", "twitter.com", "facebook.com", "instagram.com", "threads.net", "bsky.app", "mastodon.social", "quora.com", "tumblr.com", "discord.com", "tiktok.com", "youtube.com"]],
  ["fiction", ["archiveofourown.org", "fanfiction.net", "royalroad.com", "wattpad.com", "gutenberg.org", "syosetu.com", "kakuyomu.jp"]],
  ["medical", ["nejm.org", "thelancet.com", "bmj.com", "jamanetwork.com", "mayoclinic.org", "who.int", "cdc.gov", "webmd.com", "drugs.com", "medlineplus.gov"]],
  ["legal", ["law.cornell.edu", "eur-lex.europa.eu", "legislation.gov.uk", "supremecourt.gov", "justia.com", "findlaw.com", "courtlistener.com"]],
  ["finance", ["sec.gov", "investing.com", "morningstar.com", "finance.yahoo.com", "marketwatch.com", "seekingalpha.com", "fool.com", "barrons.com", "cnbc.com"]],
];

const onList = (host: string, list: string[]) => list.some((d) => host === d || host.endsWith("." + d));

/** The expert "auto" picks for a page, from its address only. */
export function autoExpert(url: string): string {
  const host = siteKey(url);
  if (!host) return "general";
  for (const [id, list] of AUTO_SITES) if (onList(host, list)) return id;
  if (/\.edu$|\.ac\.[a-z]{2}$|\.edu\.[a-z]{2}$/.test(host)) return "academic";
  if (/^(docs|developer|developers|dev|api)\./.test(host)) return "tech";
  return "general";
}

/** All experts the user can pick: the built-in ones (without "auto"), then their own. */
export const allExperts = (s: Settings): Expert[] => [...BUILT_IN_EXPERTS, ...s.experts];

/** The expert chosen for a page (the site's own, else the default), before "auto" is resolved. */
export const chosenExpert = (s: Settings, url = ""): string => s.expertSites[siteKey(url)] ?? s.ai.expert;

/** The expert that actually writes the prompt for a page: "auto" picks by address; a deleted one falls back to general. */
export function expertFor(s: Settings, url = ""): Expert {
  const id = chosenExpert(s, url);
  const real = id === AUTO_EXPERT ? autoExpert(url) : id;
  return allExperts(s).find((e) => e.id === real) ?? BUILT_IN_EXPERTS[0];
}
