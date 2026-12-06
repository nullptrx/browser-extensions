/**
 * The toolbar icon: a coin in the colour of where the tab's page goes, with a V cut out of it.
 *
 * - direct: a grey coin
 * - system: a grey ring with a grey V
 * - a proxy (or PAC) profile: a coin in that profile's colour
 * - auto switch: a smaller coin in the colour of where this page goes (grey when direct), inside a thin ring in
 *   the auto switch profile's own colour
 * - a red dot at the bottom right when a request from the page couldn't reach the proxy
 *
 * Drawn on a 16-unit grid so the 16 px icon stays crisp, and the coin fills the whole grid like other toolbar icons; veer/scripts/icons.py draws the same coin for the
 * static icons (manifest and store).
 */
export type Look = {
  kind: "direct" | "system" | "proxy" | "auto";
  /** Where the page goes: the coin's colour. Grey when direct. */
  color: string;
  /** Auto switch only: the auto switch profile's colour, for the ring. */
  ring?: string;
  error?: boolean;
};

export const GREY = "#9097a1";
const RED = "#e5484d";

/** Mixes a #rrggbb colour towards white. */
function lighten(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const [r, g, b] = [mix(n >> 16), mix((n >> 8) & 255), mix(n & 255)];
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

type Ctx = OffscreenCanvasRenderingContext2D;

function coin(ctx: Ctx, r: number, color: string) {
  // Lighter at the top left, the colour itself at the bottom right.
  const g = ctx.createLinearGradient(8 - r, 8 - r, 8 + r, 8 + r);
  g.addColorStop(0, lighten(color, 0.28));
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(8, 8, r, 0, Math.PI * 2);
  ctx.fill();
}

function vee(ctx: Ctx, small: boolean) {
  ctx.beginPath();
  if (small) {
    ctx.moveTo(5.6, 6.1);
    ctx.lineTo(8, 10.3);
    ctx.lineTo(10.4, 6.1);
  } else {
    ctx.moveTo(4.5, 5.35);
    ctx.lineTo(8, 11.5);
    ctx.lineTo(11.5, 5.35);
  }
  ctx.lineWidth = small ? 1.7 : 2.3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

/** Cuts the V (or anything drawn by `f`) out of what is already drawn. */
function cut(ctx: Ctx, f: () => void) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.strokeStyle = ctx.fillStyle = "#000";
  f();
  ctx.restore();
}

export function drawIcon(ctx: Ctx, size: number, look: Look) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / 16, size / 16);
  if (look.kind === "system") {
    ctx.strokeStyle = GREY;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(8, 8, 7.2, 0, Math.PI * 2);
    ctx.stroke();
    vee(ctx, false);
  } else if (look.kind === "auto") {
    ctx.strokeStyle = look.ring ?? GREY;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(8, 8, 7.35, 0, Math.PI * 2);
    ctx.stroke();
    coin(ctx, 5.6, look.color);
    cut(ctx, () => vee(ctx, true));
  } else {
    coin(ctx, 8, look.kind === "direct" ? GREY : look.color);
    cut(ctx, () => vee(ctx, false));
  }
  if (look.error) {
    cut(ctx, () => {
      ctx.beginPath();
      ctx.arc(12.9, 12.9, 3.3, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.arc(12.9, 12.9, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The icon at the sizes the toolbar uses (16 px, and 32 px for high-density screens). */
export function iconImages(look: Look): Record<string, ImageData> {
  const out: Record<string, ImageData> = {};
  for (const size of [16, 32]) {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d")!;
    drawIcon(ctx, size, look);
    out[size] = ctx.getImageData(0, 0, size, size);
  }
  return out;
}
