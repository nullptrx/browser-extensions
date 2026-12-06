/**
 * The toolbar icon: a blue coin with two lines cut out of it, the upper one (the original) cut right through,
 * the shorter lower one (the translation) cut halfway, so it shows as a paler line.
 *
 * - idle: a grey coin (the page isn't translated)
 * - busy: a pale coin (translating)
 * - done: the blue coin (this page shows a translation)
 * - error: the blue coin with a red dot at the bottom right (some paragraphs failed)
 * - blocked: a grey ring with grey lines (pages Couplet can't run on)
 *
 * On a dark toolbar the grey and the blue are lighter, so the coin doesn't sink into the toolbar.
 *
 * Drawn on a 16-unit grid so the 16 px icon stays crisp, and the coin fills the whole grid like other toolbar icons; couplet/scripts/icons.py draws the same coin for the
 * static icons (manifest and store), with the same geometry. Change one, change the other.
 */
export type IconState = "idle" | "busy" | "done" | "error" | "blocked";

export const BLUE = "#2f7cf6";
export const GREY = "#9097a1";
/** For dark toolbars: about 4.5:1 against Chrome's dark toolbar (#3c3c3c) instead of under 3:1. */
const BLUE_DARK = "#6aa6ff";
const GREY_DARK = "#b8bdc5";
const RED = "#e5484d";

/** Mixes a #rrggbb colour towards white. */
function lighten(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const [r, g, b] = [mix(n >> 16), mix((n >> 8) & 255), mix(n & 255)];
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

type Ctx = OffscreenCanvasRenderingContext2D;

/** The two lines: [x0, x1, y] in grid units, and how much of each is cut away. */
const LINES = [
  { x0: 4.23, x1: 11.77, y: 5.83, cut: 1 },
  { x0: 4.23, x1: 9.26, y: 10.17, cut: 0.52 },
];
const LINE_WIDTH = 2.17;

function line(ctx: Ctx, l: (typeof LINES)[number]) {
  ctx.beginPath();
  ctx.moveTo(l.x0, l.y);
  ctx.lineTo(l.x1, l.y);
  ctx.lineWidth = LINE_WIDTH;
  ctx.lineCap = "round";
  ctx.stroke();
}

function coin(ctx: Ctx, color: string) {
  // Lighter at the top left, the colour itself at the bottom right.
  const g = ctx.createLinearGradient(0, 0, 16, 16);
  g.addColorStop(0, lighten(color, 0.28));
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(8, 8, 8, 0, Math.PI * 2);
  ctx.fill();
}

export function drawIcon(ctx: Ctx, size: number, state: IconState, dark = false) {
  const blue = dark ? BLUE_DARK : BLUE;
  const grey = dark ? GREY_DARK : GREY;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / 16, size / 16);
  if (state === "blocked") {
    ctx.strokeStyle = grey;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(8, 8, 7.2, 0, Math.PI * 2);
    ctx.stroke();
    for (const l of LINES) line(ctx, l);
  } else {
    coin(ctx, state === "idle" ? grey : state === "busy" ? lighten(BLUE, dark ? 0.62 : 0.5) : blue);
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = ctx.fillStyle = "#000";
    for (const l of LINES) {
      ctx.globalAlpha = l.cut;
      line(ctx, l);
    }
    if (state === "error") {
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(12.9, 12.9, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (state === "error") {
      ctx.fillStyle = RED;
      ctx.beginPath();
      ctx.arc(12.9, 12.9, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** The icon at the sizes the toolbar uses (16 px, and 32 px for high-density screens). */
export function iconImages(state: IconState, dark = false): Record<string, ImageData> {
  const out: Record<string, ImageData> = {};
  for (const size of [16, 32]) {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d")!;
    drawIcon(ctx, size, state, dark);
    out[size] = ctx.getImageData(0, 0, size, size);
  }
  return out;
}
