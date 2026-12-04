/**
 * QR codes for /tools/qr-code/: building the module grid, the shapes to draw (one description used by
 * both the canvas and the SVG file), Wi-Fi text, and reading a code out of pixels.
 * The two libraries are loaded only when first used.
 */

export type Level = "L" | "M" | "Q" | "H";
export const LEVELS: Level[] = ["L", "M", "Q", "H"];
export type Style = "square" | "dots";

export type Matrix = { size: number; version: number; dark: boolean[] };

const ALPHANUMERIC = /^[0-9A-Z $%*+\-./:]+$/;

/** The module grid for `text`, or null when it doesn't fit in the largest QR code at this level. */
export async function encode(text: string, level: Level): Promise<Matrix | null> {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, level);
  if (/^\d+$/.test(text)) qr.addData(text, "Numeric");
  else if (ALPHANUMERIC.test(text)) qr.addData(text, "Alphanumeric");
  else {
    // The library takes one byte per character, so hand it the UTF-8 bytes as characters.
    let bytes = "";
    for (const b of new TextEncoder().encode(text)) bytes += String.fromCharCode(b);
    qr.addData(bytes, "Byte");
  }
  try {
    qr.make();
  } catch {
    return null; // "code length overflow"
  }
  const size = qr.getModuleCount();
  const dark = new Array<boolean>(size * size);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark[r * size + c] = qr.isDark(r, c);
  return { size, version: (size - 17) / 4, dark };
}

/* ---------- Wi-Fi ---------- */

export type Wifi = { ssid: string; password: string; security: "WPA" | "WEP" | "nopass"; hidden: boolean };

const wifiEscape = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");

/** The text phones understand as "join this network": WIFI:T:WPA;S:name;P:password;; */
export function wifiText({ ssid, password, security, hidden }: Wifi): string {
  return `WIFI:T:${security};S:${wifiEscape(ssid)};${security === "nopass" ? "" : `P:${wifiEscape(password)};`}${hidden ? "H:true;" : ""};`;
}

export function parseWifi(text: string): Wifi | null {
  if (!/^WIFI:/i.test(text)) return null;
  const fields: Record<string, string> = {};
  // Split on unescaped semicolons, then take the letter before the first colon as the field name.
  for (const part of text.slice(5).match(/(?:\\.|[^;\\])+/g) ?? []) {
    const m = /^([A-Za-z]+):([\s\S]*)$/.exec(part);
    if (m) fields[m[1].toUpperCase()] = m[2].replace(/\\(.)/g, "$1");
  }
  if (fields.S === undefined) return null;
  const type = (fields.T ?? "").toUpperCase();
  return {
    ssid: fields.S,
    password: fields.P ?? "",
    security: type === "WEP" ? "WEP" : type === "" || type === "NOPASS" ? "nopass" : "WPA",
    hidden: /^true$/i.test(fields.H ?? ""),
  };
}

/* ---------- Shapes ---------- */

const n2 = (v: number) => String(Math.round(v * 1000) / 1000);

/** A rounded rectangle as SVG path data, drawn clockwise, or anticlockwise to cut a hole with the nonzero rule. */
function roundRect(x: number, y: number, w: number, h: number, r: number, hole = false): string {
  if (r <= 0) return hole ? `M${n2(x)} ${n2(y)}v${n2(h)}h${n2(w)}v${n2(-h)}z` : `M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}z`;
  const a = `a${n2(r)} ${n2(r)} 0 0 ${hole ? 0 : 1} `;
  const [W, H] = [w - 2 * r, h - 2 * r];
  return hole
    ? `M${n2(x + r)} ${n2(y)}${a}${n2(-r)} ${n2(r)}v${n2(H)}${a}${n2(r)} ${n2(r)}h${n2(W)}${a}${n2(r)} ${n2(-r)}v${n2(-H)}${a}${n2(-r)} ${n2(-r)}z`
    : `M${n2(x + r)} ${n2(y)}h${n2(W)}${a}${n2(r)} ${n2(r)}v${n2(H)}${a}${n2(-r)} ${n2(r)}h${n2(-W)}${a}${n2(-r)} ${n2(-r)}v${n2(-H)}${a}${n2(r)} ${n2(-r)}z`;
}

/** True for the three 7 × 7 position marks in the corners. */
const inFinder = (r: number, c: number, size: number) => (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

/**
 * Everything dark, as one SVG path in module units (the top-left module is at 0,0), filled with the
 * nonzero rule. `skip` leaves out the modules under a logo. With "dots" the data modules are circles
 * and the corner marks are rounded; the marks stay solid because that is what scanners look for first.
 */
export function darkPath(m: Matrix, style: Style, skip?: (r: number, c: number) => boolean): string {
  const { size, dark } = m;
  const out: string[] = [];
  const on = (r: number, c: number) => dark[r * size + c] && !skip?.(r, c);
  if (style === "square") {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!on(r, c)) continue;
        let end = c;
        while (end + 1 < size && on(r, end + 1)) end++;
        out.push(`M${c} ${r}h${end - c + 1}v1h${-(end - c + 1)}z`);
        c = end;
      }
    }
    return out.join("");
  }
  for (const [r, c] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ]) {
    out.push(roundRect(c, r, 7, 7, 2), roundRect(c + 1, r + 1, 5, 5, 1.2, true), roundRect(c + 2, r + 2, 3, 3, 0.9));
  }
  // Full-width circles, so neighbours touch. With gaps between the dots, weaker decoders lose the
  // timing and alignment patterns: jsQR read 19 of 32 test codes at radius 0.46 and 44 of 48 at 0.5
  // (the misses were all at 4 to 5 pixels per module).
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!on(r, c) || inFinder(r, c, size)) continue;
      out.push(`M${c} ${r + 0.5}a.5 .5 0 1 1 1 0a.5 .5 0 1 1 -1 0z`);
    }
  }
  return out.join("");
}

/** The square in the middle kept clear for a logo, in modules: about a fifth of the code's width, odd-aligned. */
export function logoBox(size: number): { at: number; side: number } {
  let side = Math.round(size * 0.22);
  if ((size - side) % 2) side++;
  return { at: (size - side) / 2, side };
}

export type Look = { style: Style; fg: string; bg: string; margin: number; logo?: { href: string } };

/** A standalone SVG file. `px` is its nominal width and height. */
export function toSvg(m: Matrix, look: Look, px: number): string {
  const total = m.size + look.margin * 2;
  const box = look.logo ? logoBox(m.size) : null;
  const skip = box ? (r: number, c: number) => r >= box.at && r < box.at + box.side && c >= box.at && c < box.at + box.side : undefined;
  const pad = 0.6;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${-look.margin} ${-look.margin} ${total} ${total}"${look.style === "square" ? ' shape-rendering="crispEdges"' : ""}>` +
    `<rect x="${-look.margin}" y="${-look.margin}" width="${total}" height="${total}" fill="${look.bg}"/>` +
    `<path fill="${look.fg}" d="${darkPath(m, look.style, skip)}"/>` +
    (box && look.logo
      ? `<image href="${look.logo.href}" x="${box.at + pad}" y="${box.at + pad}" width="${box.side - 2 * pad}" height="${box.side - 2 * pad}" preserveAspectRatio="xMidYMid meet"/>`
      : "") +
    `</svg>`
  );
}

/**
 * Draws the code on a canvas `px` wide. Each module is a whole number of pixels, so squares have no
 * blurred seams; what is left over goes into the margin evenly.
 */
export function draw(ctx: CanvasRenderingContext2D, m: Matrix, look: Omit<Look, "logo"> & { logo?: CanvasImageSource & { width: number; height: number } }, px: number) {
  const total = m.size + look.margin * 2;
  const cell = Math.max(1, Math.floor(px / total));
  const origin = Math.floor((px - cell * m.size) / 2);
  const box = look.logo ? logoBox(m.size) : null;
  const skip = box ? (r: number, c: number) => r >= box.at && r < box.at + box.side && c >= box.at && c < box.at + box.side : undefined;
  ctx.save();
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, px, px);
  ctx.translate(origin, origin);
  ctx.scale(cell, cell);
  ctx.fillStyle = look.fg;
  ctx.fill(new Path2D(darkPath(m, look.style, skip)), "nonzero");
  if (box && look.logo) {
    const pad = 0.6;
    const room = box.side - 2 * pad;
    const scale = Math.min(room / look.logo.width, room / look.logo.height);
    const [w, h] = [look.logo.width * scale, look.logo.height * scale];
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(look.logo, box.at + pad + (room - w) / 2, box.at + pad + (room - h) / 2, w, h);
  }
  ctx.restore();
}

/** WCAG contrast ratio between two #rrggbb colours, and whether the first is the darker one. */
export function contrast(fg: string, bg: string): { ratio: number; fgDarker: boolean } {
  const lum = (hex: string) => {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [a, b] = [lum(fg), lum(bg)];
  return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fgDarker: a < b };
}

/* ---------- Reading ---------- */

/** The text of the first QR code found in RGBA pixels, or null. */
export async function decode(data: Uint8ClampedArray, width: number, height: number): Promise<string | null> {
  const mod = await import("jsqr");
  // The package is CommonJS with a `default` property; bundlers and Node unwrap it differently.
  const jsQR = ((mod.default as unknown as { default?: typeof mod.default }).default ?? mod.default) as typeof mod.default;
  return jsQR(data, width, height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

/** Plain black-and-white RGBA pixels of a grid, `scale` pixels per module with a 4-module margin. For tests. */
export function rasterise(m: Matrix, scale: number): { data: Uint8ClampedArray; width: number } {
  const width = (m.size + 8) * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++)
      if (m.dark[r * m.size + c])
        for (let y = 0; y < scale; y++)
          for (let x = 0; x < scale; x++) {
            const i = (((r + 4) * scale + y) * width + (c + 4) * scale + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = 0;
          }
  return { data, width };
}
