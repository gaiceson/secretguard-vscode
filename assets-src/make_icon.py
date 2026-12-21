#!/usr/bin/env python3
"""Generate the 128x128 SecretGuard extension icon (4x supersampled)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
FONTS = Path("/workspace/.fonts")

EXTRA = str(FONTS / "Pretendard-ExtraBold.ttf")
BOLD = str(FONTS / "Pretendard-Bold.ttf")


def font(path, size):
    return ImageFont.truetype(path, size)


def shield_points(cx, cy, w, h):
    """Shield outline points relative to a centre point."""
    pts = [
        (cx, cy - h * 0.50),
        (cx + w * 0.46, cy - h * 0.36),
        (cx + w * 0.46, cy + h * 0.06),
        (cx + w * 0.34, cy + h * 0.32),
        (cx, cy + h * 0.50),
        (cx - w * 0.34, cy + h * 0.32),
        (cx - w * 0.46, cy + h * 0.06),
        (cx - w * 0.46, cy - h * 0.36),
    ]
    return pts


def make_icon(size=128, scale=4):
    S = size * scale
    bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S), (11, 18, 32, 255))
    px = grad.load()
    top = (11, 18, 32)
    bottom = (13, 74, 86)
    for y in range(S):
        t = y / max(1, S - 1)
        r = int(top[0] + (bottom[0] - top[0]) * t)
        g = int(top[1] + (bottom[1] - top[1]) * t)
        b = int(top[2] + (bottom[2] - top[2]) * t)
        for x in range(S):
            px[x, y] = (r, g, b, 255)

    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.22), fill=255)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.paste(grad, (0, 0), mask)

    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((S * 0.50, -S * 0.22, S * 1.32, S * 0.52), fill=(52, 211, 153, 120))
    gd.ellipse((-S * 0.28, S * 0.55, S * 0.5, S * 1.32), fill=(56, 189, 248, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.08))
    canvas.alpha_composite(Image.composite(glow, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))

    draw = ImageDraw.Draw(canvas)
    # Shield body
    outer = shield_points(S * 0.5, S * 0.5, S * 0.66, S * 0.76)
    draw.polygon(outer, fill=(248, 250, 252, 255))
    inner = shield_points(S * 0.5, S * 0.5, S * 0.56, S * 0.66)
    draw.polygon(inner, fill=(15, 23, 42, 255))

    # Keyhole
    draw.ellipse((S * 0.42, S * 0.35, S * 0.58, S * 0.51), fill=(52, 211, 153, 255))
    draw.polygon([(S * 0.47, S * 0.46), (S * 0.53, S * 0.46), (S * 0.56, S * 0.66), (S * 0.44, S * 0.66)], fill=(52, 211, 153, 255))

    # Scan line across the shield
    draw.rectangle((S * 0.24, S * 0.535, S * 0.76, S * 0.575), fill=(56, 189, 248, 230))

    # Small status dot
    draw.ellipse((S * 0.70, S * 0.68, S * 0.84, S * 0.82), fill=(16, 185, 129, 255))

    icon = canvas.resize((size, size), Image.LANCZOS)
    path = ASSETS / "icon.png"
    icon.save(path, "PNG", optimize=True)
    print("wrote", path, path.stat().st_size, "bytes")
    return icon


if __name__ == "__main__":
    make_icon()
