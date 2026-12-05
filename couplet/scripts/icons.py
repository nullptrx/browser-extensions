"""Draws Couplet's static icons: the blue coin with two lines cut out (the same coin src/icon.ts paints on the
toolbar): the upper line cut right through, the shorter lower one cut halfway.

    python3 couplet/scripts/icons.py

Writes couplet/public/icons/icon-{16,32,48,128}.png (manifest and Chrome Web Store) and couplet/src/icon.webp
(page headers). Needs Pillow. Drawn on a 16-unit grid like icon.ts, at 16x and scaled down for smooth edges.
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BLUE = (0x2F, 0x7C, 0xF6)
SS = 16  # supersampling
# The two lines as (x0, x1, y) in grid units and how much of each is cut away: the same as LINES in icon.ts.
LINES = [((4.7, 11.3, 6.1), 1.0), ((4.7, 9.1, 9.9), 0.52)]
LINE_WIDTH = 1.9


def lighten(c, amount):
    return tuple(round(v + (255 - v) * amount) for v in c)


def coin(px: int, color=BLUE) -> Image.Image:
    """The coin filling a px-wide square (radius 7 of 16 units)."""
    S = px * SS
    u = S / 16  # one grid unit
    # Diagonal gradient: lighter at the top left, the colour itself at the bottom right.
    top, bottom = lighten(color, 0.28), color
    grad = Image.new("RGB", (S, S))
    gd = grad.load()
    r0 = 1 * u
    span = 14 * u * 2
    for y in range(0, S, SS):
        for x in range(0, S, SS):
            t = min(max(((x - r0) + (y - r0)) / span, 0), 1)
            v = tuple(round(a + (b - a) * t) for a, b in zip(top, bottom))
            for dy in range(SS):
                for dx in range(SS):
                    gd[x + dx, y + dy] = v
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).ellipse((1 * u, 1 * u, 15 * u, 15 * u), fill=255)
    # Each line, with round caps, takes away its share of the coin.
    w = LINE_WIDTH * u
    for (x0, x1, y), cut in LINES:
        stroke = Image.new("L", (S, S), 0)
        d = ImageDraw.Draw(stroke)
        d.line([(x0 * u, y * u), (x1 * u, y * u)], fill=255, width=round(w))
        for x in (x0, x1):
            d.ellipse((x * u - w / 2, y * u - w / 2, x * u + w / 2, y * u + w / 2), fill=255)
        mask = ImageChops.subtract(mask, stroke.point(lambda a: a * cut))
    out = grad.convert("RGBA")
    out.putalpha(mask)
    return out.resize((px, px), Image.LANCZOS)


def store_icon() -> Image.Image:
    """128 px with the coin at 96 px inside 16 px of padding, as the Chrome Web Store asks, and a soft shadow."""
    size = 128
    c = coin(112)  # the 16-unit grid leaves a unit of margin, so a 112 px grid gives a 98 px coin
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    alpha = c.split()[3].point(lambda a: a * 0.22)
    blob = Image.new("RGBA", c.size, (20, 40, 80, 255))
    blob.putalpha(alpha)
    shadow.alpha_composite(blob, (8, 11))
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.alpha_composite(shadow)
    out.alpha_composite(c, (8, 7))
    return out


icons = ROOT / "public" / "icons"
for px in (16, 32, 48):
    coin(px).save(icons / f"icon-{px}.png", optimize=True)
store_icon().save(icons / "icon-128.png", optimize=True)
coin(128).save(ROOT / "src" / "icon.webp", quality=95, method=6)
print("icons written")
