"""Draws Toolbelt's icons: a white hammer standing upright as a T on a flat blue rounded square: one colour, two rounded shapes.

    python3 toolbelt/scripts/icons.py [preview.png]

Writes toolbelt/public/icons/icon-{16,32,48,128}.png (manifest, pages and Chrome Web Store). With a file name it
writes only a large copy there (the store images use it). Needs Pillow. Drawn on a 32-unit grid at a large size and
scaled down for smooth edges.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BLUE = (0x3B, 0x7C, 0xF0)
SS = 16  # supersampling


def tile(px: int) -> Image.Image:
    """The icon filling a px-wide square."""
    S = px * SS
    u = S / 32  # one grid unit

    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=7.5 * u, fill=BLUE + (255,))

    white = (255, 255, 255, 255)
    # Two shapes only: a heavy, well-rounded head and a round-ended handle that goes through it, its tip just
    # showing above the head.
    d.rounded_rectangle((6.5 * u, 6.5 * u, 25.5 * u, 15 * u), radius=3 * u, fill=white)
    d.rounded_rectangle((13.75 * u, 4.6 * u, 18.25 * u, 26.8 * u), radius=2.25 * u, fill=white)
    return out.resize((px, px), Image.LANCZOS)


def store_icon() -> Image.Image:
    """128 px with the icon at 96 px inside 16 px of padding, as the Chrome Web Store asks, and a soft shadow."""
    size = 128
    c = tile(96)
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    blob = Image.new("RGBA", c.size, (16, 40, 90, 255))
    blob.putalpha(c.split()[3].point(lambda a: a * 0.22))
    shadow.alpha_composite(blob, (16, 19))
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.alpha_composite(shadow)
    out.alpha_composite(c, (16, 15))
    return out


if len(sys.argv) > 1:
    tile(512).save(sys.argv[1])
    print("preview written")
else:
    icons = ROOT / "public" / "icons"
    for px in (16, 32, 48):
        tile(px).save(icons / f"icon-{px}.png", optimize=True)
    store_icon().save(icons / "icon-128.png", optimize=True)
    print("icons written")
