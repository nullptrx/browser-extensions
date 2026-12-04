/**
 * The text inside QR codes that phones act on: contact cards, email, SMS, phone numbers, places.
 * Writing each kind from form fields, and recognising and taking apart whatever a scanned code holds.
 * No DOM here. Wi-Fi lives in qr.ts.
 */
import { parseWifi, type Wifi } from "./qr";

/* ---------- Contact card (vCard 3.0) ---------- */

export type Contact = { name: string; phone: string; email: string; org: string; title: string; url: string; address: string };
export const emptyContact: Contact = { name: "", phone: "", email: "", org: "", title: "", url: "", address: "" };

/** Backslash, comma, semicolon and line breaks are the characters a vCard value has to escape. */
const vEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");
const vUnescape = (s: string) => s.replace(/\\([\\,;:nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
/** Splits on separators that aren't escaped with a backslash; the escapes are left in the pieces. */
function splitUnescaped(s: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length) cur += s[i] + s[++i];
    else if (s[i] === sep) {
      out.push(cur);
      cur = "";
    } else cur += s[i];
  }
  out.push(cur);
  return out;
}

/** A vCard 3.0 with the fields that are filled in. Empty when there is no name, phone or email to identify the contact. */
export function vcardText(c: Contact): string {
  const v = (k: keyof Contact) => c[k].trim();
  if (!v("name") && !v("phone") && !v("email")) return "";
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${vEscape(v("name"))};;;;`, `FN:${vEscape(v("name"))}`];
  if (v("org")) lines.push(`ORG:${vEscape(v("org"))}`);
  if (v("title")) lines.push(`TITLE:${vEscape(v("title"))}`);
  if (v("phone")) lines.push(`TEL;TYPE=CELL:${v("phone")}`);
  if (v("email")) lines.push(`EMAIL:${v("email")}`);
  if (v("url")) lines.push(`URL:${v("url")}`);
  if (v("address")) lines.push(`ADR:;;${vEscape(v("address"))};;;;`);
  lines.push("END:VCARD");
  return lines.join("\n");
}

/** Reads a vCard (2.1, 3.0 or 4.0) or a MECARD. Several phones or emails are joined with a comma and a space. */
export function parseContact(text: string): Contact | null {
  const t = text.trim();
  const out: Contact = { ...emptyContact };
  const add = (k: keyof Contact, value: string) => {
    const v = value.trim();
    if (v) out[k] = out[k] && (k === "phone" || k === "email") ? `${out[k]}, ${v}` : out[k] || v;
  };
  if (/^MECARD:/i.test(t)) {
    for (const part of splitUnescaped(t.slice(7), ";")) {
      const m = /^([A-Za-z-]+):([\s\S]*)$/.exec(part);
      if (!m) continue;
      const value = m[2].replace(/\\([\\;,:"])/g, "$1");
      const key = m[1].toUpperCase();
      if (key === "N") add("name", value.split(",").reverse().join(" ").trim());
      else if (key === "TEL") add("phone", value);
      else if (key === "EMAIL") add("email", value);
      else if (key === "ORG") add("org", value);
      else if (key === "URL") add("url", value);
      else if (key === "ADR") add("address", value.split(",").filter((x) => x.trim()).join(", "));
    }
    return out.name || out.phone || out.email ? out : null;
  }
  if (!/^BEGIN:VCARD/i.test(t)) return null;
  // A line that starts with a space or tab continues the one before it.
  const lines = t.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  let structuredName = "";
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).split(";")[0].replace(/^.*\./, "").toUpperCase(); // drops "item1." group prefixes
    const raw = line.slice(colon + 1);
    if (key === "FN") add("name", vUnescape(raw));
    else if (key === "N") {
      const [family = "", given = "", middle = "", prefix = "", suffix = ""] = splitUnescaped(raw, ";").map(vUnescape);
      structuredName = [prefix, given, middle, family, suffix].filter((x) => x.trim()).join(" ");
    } else if (key === "TEL") add("phone", vUnescape(raw).replace(/^tel:/i, ""));
    else if (key === "EMAIL") add("email", vUnescape(raw));
    else if (key === "ORG") add("org", splitUnescaped(raw, ";").map(vUnescape).filter((x) => x.trim()).join(" "));
    else if (key === "TITLE") add("title", vUnescape(raw));
    else if (key === "URL") add("url", vUnescape(raw));
    else if (key === "ADR") add("address", splitUnescaped(raw, ";").map(vUnescape).filter((x) => x.trim()).join(", "));
  }
  if (!out.name) out.name = structuredName;
  return out.name || out.phone || out.email ? out : null;
}

/* ---------- Email ---------- */

export type Mail = { to: string; subject: string; body: string };

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** mailto:address?subject=…&body=… with the subject and body percent-encoded. Empty without an address. */
export function mailText({ to, subject, body }: Mail): string {
  const address = to.trim();
  if (!address) return "";
  const query = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body.replace(/\r\n?|\n/g, "\r\n"))}`].filter(Boolean).join("&");
  return `mailto:${address.replace(/[\s?&#%]/g, encodeURIComponent)}${query ? `?${query}` : ""}`;
}

/** Reads mailto: links and the MATMSG form some generators write. */
export function parseMail(text: string): Mail | null {
  const t = text.trim();
  if (/^MATMSG:/i.test(t)) {
    const f: Record<string, string> = {};
    for (const part of splitUnescaped(t.slice(7), ";")) {
      const m = /^([A-Za-z]+):([\s\S]*)$/.exec(part);
      if (m) f[m[1].toUpperCase()] = m[2].replace(/\\([\\;,:])/g, "$1");
    }
    return f.TO ? { to: f.TO, subject: f.SUB ?? "", body: f.BODY ?? "" } : null;
  }
  const m = /^mailto:([^?]*)(?:\?([\s\S]*))?$/i.exec(t);
  if (!m) return null;
  const out: Mail = { to: safeDecode(m[1]), subject: "", body: "" };
  for (const pair of (m[2] ?? "").split("&")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    const key = pair.slice(0, eq).toLowerCase();
    const value = safeDecode(pair.slice(eq + 1)).replace(/\r\n/g, "\n");
    if (key === "subject") out.subject = value;
    else if (key === "body") out.body = value;
    else if (key === "to") out.to = out.to ? `${out.to},${value}` : value;
  }
  return out.to || out.subject || out.body ? out : null;
}

/* ---------- SMS and phone ---------- */

export type Sms = { number: string; message: string };

/** Digits with an optional leading +, and * or #. Spaces, dashes, dots and brackets are dropped. */
export const cleanNumber = (s: string) => s.trim().replace(/[\s\-().]/g, "");

/** SMSTO:number:message, the form phone cameras recognise. Empty without a number. */
export function smsText({ number, message }: Sms): string {
  const n = cleanNumber(number);
  return n ? `SMSTO:${n}:${message}` : "";
}

/** Reads SMSTO:number:message, sms:number:message and sms:number?body=message. */
export function parseSms(text: string): Sms | null {
  const m = /^(?:smsto|sms|mmsto|mms):([^:?]*)(?:([:?])([\s\S]*))?$/i.exec(text.trim());
  if (!m || !m[1].trim()) return null;
  let message = m[3] ?? "";
  if (m[2] === "?") {
    const body = /(?:^|&)body=([^&]*)/i.exec(message);
    message = body ? safeDecode(body[1]) : "";
  }
  return { number: m[1].trim(), message };
}

export function telText(number: string): string {
  const n = cleanNumber(number);
  return n ? `tel:${n}` : "";
}

export function parseTel(text: string): string | null {
  const m = /^tel:([+\d*#][\d\s\-().*#]*)$/i.exec(text.trim());
  return m ? m[1].trim() : null;
}

/* ---------- Place ---------- */

export type Place = { lat: number; lng: number };

/** A latitude and longitude typed as text, or null when either is missing or out of range. */
export function readPlace(lat: string, lng: string): Place | null {
  const number = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
  if (!number.test(lat.trim()) || !number.test(lng.trim())) return null;
  const [a, b] = [Number(lat), Number(lng)];
  return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lng: b } : null;
}

/** One field holding both, as copied from a map: "31.2304, 121.4737". */
export function splitPlace(text: string): [string, string] | null {
  const m = /^\s*\(?\s*([+-]?\d+(?:\.\d+)?)\s*[,，\s]\s*([+-]?\d+(?:\.\d+)?)\s*\)?\s*$/.exec(text);
  return m ? [m[1], m[2]] : null;
}

/** geo:latitude,longitude, at most six decimal places (about ten centimetres). */
export function geoText({ lat, lng }: Place): string {
  const n = (v: number) => String(Math.round(v * 1e6) / 1e6);
  return `geo:${n(lat)},${n(lng)}`;
}

export function parseGeo(text: string): Place | null {
  const m = /^geo:([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)(?:[,;?][\s\S]*)?$/i.exec(text.trim());
  if (!m) return null;
  return readPlace(m[1], m[2]);
}

/* ---------- Recognising what a code holds ---------- */

export type Payload =
  | { kind: "wifi"; wifi: Wifi }
  | { kind: "contact"; contact: Contact }
  | { kind: "mail"; mail: Mail }
  | { kind: "sms"; sms: Sms }
  | { kind: "tel"; number: string }
  | { kind: "geo"; place: Place }
  | { kind: "link"; url: string; host: string }
  | { kind: "text" };

/** What kind of content a scanned code holds, with its fields. Anything unrecognised is plain text. */
export function classify(text: string): Payload {
  const t = text.trim();
  const wifi = parseWifi(t);
  if (wifi) return { kind: "wifi", wifi };
  const contact = parseContact(t);
  if (contact) return { kind: "contact", contact };
  const mail = parseMail(t);
  if (mail) return { kind: "mail", mail };
  const sms = parseSms(t);
  if (sms) return { kind: "sms", sms };
  const number = parseTel(t);
  if (number) return { kind: "tel", number };
  const place = parseGeo(t);
  if (place) return { kind: "geo", place };
  if (/^https?:\/\/\S+$/i.test(t)) {
    try {
      return { kind: "link", url: t, host: new URL(t).hostname };
    } catch {
      // Not a URL after all.
    }
  }
  return { kind: "text" };
}
