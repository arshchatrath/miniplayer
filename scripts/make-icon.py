"""Draws the app icon (glass tile + silver CD) and writes assets/icon.png and assets/icon.ico.
Run: python scripts/make-icon.py"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

S = 1024  # draw big, downsample for clean edges
out = Path(__file__).resolve().parent.parent / 'assets'
out.mkdir(exist_ok=True)


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


# Glass tile: deep blue-black gradient with a lighter top-left, rounded square.
tile = Image.new('RGBA', (S, S))
px = tile.load()
for y in range(S):
    for x in range(S):
        t = (x * .35 + y * .65) / S
        c = lerp((46, 58, 84), (10, 12, 22), t)
        glow = max(0, 1 - math.hypot(x - S * .2, y - S * .1) / (S * .75)) ** 2
        px[x, y] = (*lerp(c, (120, 150, 200), glow * .45), 255)
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((40, 40, S - 40, S - 40), radius=230, fill=255)
icon = Image.new('RGBA', (S, S))
icon.paste(tile, (0, 0), mask)

# Glass rim: bright top-left edge fading out.
rim = Image.new('RGBA', (S, S))
ImageDraw.Draw(rim).rounded_rectangle((44, 44, S - 44, S - 44), radius=226, outline=(255, 255, 255, 150), width=10)
grad = Image.linear_gradient('L').rotate(45, expand=False).resize((S, S))
rim.putalpha(Image.composite(rim.getchannel('A'), Image.new('L', (S, S), 0), grad.point(lambda v: 255 - v)))
icon.alpha_composite(rim)

# Silver CD with a rainbow diffraction sheen.
R, cx, cy = 330, S // 2, S // 2 + 10
cd = Image.new('RGBA', (S, S))
cp = cd.load()
rainbow = [(255, 60, 170), (60, 200, 255), (255, 240, 120), (90, 255, 200), (255, 120, 40)]
for y in range(cy - R, cy + R):
    for x in range(cx - R, cx + R):
        d = math.hypot(x - cx, y - cy)
        if d > R or d < 30:
            continue
        a = (math.atan2(y - cy, x - cx) / (2 * math.pi)) % 1
        base = 205 + 40 * math.cos(a * 4 * math.pi + 1.2)
        silver = (base, base + 4, base + 12)
        band = math.sin(a * 2 * math.pi * 2 + .6) ** 8
        col = rainbow[int(a * len(rainbow) * 2) % len(rainbow)]
        c = lerp(silver, col, band * .55)
        if d < 105:                      # clear inner ring
            c = lerp(c, (235, 240, 250), .8)
        if 105 <= d < 112 or R - 6 < d:  # thin ring lines
            c = lerp(c, (255, 255, 255), .6)
        cp[x, y] = (*c, 255)
shadow = Image.new('RGBA', (S, S))
ImageDraw.Draw(shadow).ellipse((cx - R, cy - R + 30, cx + R, cy + R + 30), fill=(0, 0, 0, 150))
icon.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(40)))
icon.alpha_composite(cd)
ImageDraw.Draw(icon).ellipse((cx - 30, cy - 30, cx + 30, cy + 30), fill=(18, 20, 32, 255))  # centre hole

small = icon.resize((256, 256), Image.LANCZOS)
small.save(out / 'icon.png')
small.save(out / 'icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print('wrote', out / 'icon.png', out / 'icon.ico')
