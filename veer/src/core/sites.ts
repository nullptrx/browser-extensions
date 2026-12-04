/**
 * Host names grouped the way people think of sites: avatars.githubusercontent.com belongs to
 * githubusercontent.com. Used by the popup's list of the hosts a page requested and by its "this site" rule.
 *
 * There is no public suffix list here (it is large and changes); a short heuristic covers the common
 * two-level country suffixes (example.co.uk, example.com.cn). A wrong guess only makes a group too wide or
 * too narrow, and the rule's scope can still be chosen by hand.
 */
import { parseIp } from "./engine";

const SECOND_LEVEL = /^(com|net|org|edu|gov|co|ac|or|ne|go|gen|ltd|plc|mil|nom|sch)$/;

/** How many labels the registered name has: 3 for example.co.uk, otherwise 2. */
function registeredLabels(labels: string[]): number {
  const n = labels.length;
  return n >= 3 && labels[n - 1].length === 2 && SECOND_LEVEL.test(labels[n - 2]) ? 3 : 2;
}

/** The site a host belongs to: www.example.co.uk → example.co.uk. IPs and single names are their own site. */
export function siteOf(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (parseIp(h) || !h.includes(".")) return h;
  const labels = h.split(".");
  return labels.slice(-registeredLabels(labels)).join(".");
}

/** Domains a rule could be written for, widest first: www.example.co.uk → example.co.uk, www.example.co.uk. */
export function domainChoices(host: string): string[] {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (parseIp(h) || !h.includes(".")) return [h];
  const labels = h.split(".");
  const out: string[] = [];
  for (let i = labels.length - registeredLabels(labels); i >= 0; i--) out.push(labels.slice(i).join("."));
  return out;
}
