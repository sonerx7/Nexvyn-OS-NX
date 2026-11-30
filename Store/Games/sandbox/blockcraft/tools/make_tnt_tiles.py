#!/usr/bin/env python3
"""BlockCraft Mega TNT / Plasma TNT tiles and the flamethrower sprite (original pixel art, drawn procedurally).

Writes, idempotently:
  source/textures/atlas.png   the six explosive tiles at their TILES positions (src/registry.js)
  source/textures/items.png   the flamethrower sprite at cell = item id - 256
  source/textures/masks.json  "tiles" (opaque, full masks) and "items" alpha masks
  source/textures/icons.png   48x48 UI icons: isometric cubes for the two blocks, the 3x sprite for the flamethrower
  source/textures/icons.json  id -> icon cell

Ids and tile positions are read from src/registry.js through node, so the script follows the registry.
Afterwards run tools/make_packs.py (the texture packs derive their atlases from the default one).

Run from anywhere: python tools/make_tnt_tiles.py [--preview out.png]
"""
import json
import os
import random
import subprocess
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "source")
TEX = os.path.join(SRC, "textures")


def registry():
    code = ("import('./src/registry.js').then(m=>console.log(JSON.stringify({"
            "tile:m.TILE,mega:m.B.mega_tnt,plasma:m.B.plasma_tnt,flame:m.I.flamethrower})))")
    out = subprocess.check_output(["node", "--no-warnings", "-e", code], cwd=SRC)
    return json.loads(out.decode("utf-8").strip().splitlines()[-1])


def hx(h, a=255):
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def shade(c, k):
    return (max(0, min(255, int(c[0] * k))), max(0, min(255, int(c[1] * k))), max(0, min(255, int(c[2] * k))), c[3])


def new():
    return Image.new("RGBA", (16, 16), (0, 0, 0, 255))


# ------------------------------------------------------------------ Mega TNT: red/orange sticks, black bands,
# a yellow-black hazard stripe across the middle
def mega_side(rng):
    im = new()
    stick = [hx("8a1408"), hx("c42a12"), hx("e8481c"), hx("f2702a"), hx("c42a12"), hx("a01e0c")]
    for y in range(16):
        for x in range(16):
            c = stick[x % 4 if x % 4 < 3 else 5]
            if x % 4 == 3:
                c = hx("6a0e06")
            c = shade(c, 0.92 + rng.random() * 0.14)
            im.putpixel((x, y), c)
    for y in (2, 3, 12, 13):                       # black bands with a dull rivet line
        for x in range(16):
            im.putpixel((x, y), shade(hx("1c1414"), 0.9 + rng.random() * 0.2))
        if y in (2, 12):
            for x in range(1, 16, 4):
                im.putpixel((x, y), hx("4a3a36"))
    for y in range(5, 11):                          # hazard stripe
        for x in range(16):
            on = ((x + y) // 2) % 2 == 0
            c = hx("f5c518") if on else hx("201810")
            if y in (5, 10):
                c = shade(c, 0.75)
            im.putpixel((x, y), shade(c, 0.95 + rng.random() * 0.1))
    for x in range(16):
        im.putpixel((x, 0), hx("5a0a04"))
        im.putpixel((x, 15), hx("5a0a04"))
    return im


def mega_top(rng, bottom=False):
    im = new()
    for y in range(16):
        for x in range(16):
            im.putpixel((x, y), shade(hx("6a0e06"), 0.9 + rng.random() * 0.2))
    # nine stick ends in a 3x3 grid (5 px pitch)
    for cy in (2, 7, 12):
        for cx in (2, 7, 12):
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    d = dx * dx + dy * dy
                    if d > 5:
                        continue
                    c = hx("e8481c") if d <= 1 else hx("b8260f")
                    if not bottom and dx == -1 and dy == -1:
                        c = hx("ff8a3a")
                    im.putpixel((cx + dx + 1 if cx + dx + 1 < 16 else 15, cy + dy + 1 if cy + dy + 1 < 16 else 15),
                                shade(c, 0.92 + rng.random() * 0.12))
    for i in range(16):                              # black cross bands
        for k in (7, 8):
            im.putpixel((i, k), shade(hx("1c1414"), 0.9 + rng.random() * 0.2))
            im.putpixel((k, i), shade(hx("1c1414"), 0.9 + rng.random() * 0.2))
    if bottom:
        for i in range(16):
            for k in (0, 15):
                im.putpixel((i, k), hx("3a0804"))
                im.putpixel((k, i), hx("3a0804"))
    else:
        # a thick fuse in the middle with a hot tip
        for (x, y, c) in ((7, 7, "3a2a20"), (8, 7, "3a2a20"), (7, 8, "3a2a20"), (8, 8, "5a4030"),
                          (8, 6, "6a5040"), (9, 5, "ffd040"), (9, 4, "fff4b0"), (10, 5, "ff8a20")):
            im.putpixel((x, y), hx(c))
    return im


# ------------------------------------------------------------------ Plasma TNT: dark violet casing, glowing
# cyan core tubes, an energy band; reads as "glowing" next to every other block
def plasma_side(rng):
    im = new()
    for y in range(16):
        for x in range(16):
            im.putpixel((x, y), shade(hx("241038"), 0.9 + rng.random() * 0.2))
    for x in (2, 7, 12):                             # glowing core tubes
        for y in range(1, 15):
            glow = 0.85 + 0.15 * ((y * 7 + x) % 5) / 4
            im.putpixel((x, y), shade(hx("7fe8ff"), glow))
            im.putpixel((x + 1, y), shade(hx("3aa8f0"), glow))
            if x - 1 >= 0:
                im.putpixel((x - 1, y), shade(hx("5a2a9a"), 0.95 + rng.random() * 0.1))
    for y in (6, 7, 8, 9):                           # energy band
        for x in range(16):
            c = hx("b48cff") if y in (7, 8) else hx("6a3ad0")
            if y in (7, 8) and (x * 3 + y) % 7 == 0:
                c = hx("f0e8ff")
            im.putpixel((x, y), shade(c, 0.92 + rng.random() * 0.12))
    for x in range(16):                              # metal rims
        for y, c in ((0, "4a4a62"), (15, "2a2a3a"), (1, "34344a"), (14, "34344a")):
            im.putpixel((x, y), shade(hx(c), 0.9 + rng.random() * 0.2))
    return im


def plasma_top(rng, bottom=False):
    im = new()
    for y in range(16):
        for x in range(16):
            d = ((x - 7.5) ** 2 + (y - 7.5) ** 2) ** 0.5
            if d < 2.2 and not bottom:
                c = hx("f4fcff")
            elif d < 3.4 and not bottom:
                c = hx("7fe8ff")
            elif 4.6 < d < 6.0:
                c = hx("b48cff") if not bottom else hx("6a3ad0")
            elif d < 4.6:
                c = hx("3a1a60") if not bottom else hx("241038")
            else:
                c = hx("241038")
            im.putpixel((x, y), shade(c, 0.92 + rng.random() * 0.12))
    for i in range(16):
        for k, c in ((0, "4a4a62"), (15, "2a2a3a")):
            im.putpixel((i, k), hx(c))
            im.putpixel((k, i), hx(c))
    if not bottom:
        for (x, y) in ((2, 2), (13, 2), (2, 13), (13, 13)):
            im.putpixel((x, y), hx("7fe8ff"))
    return im


# ------------------------------------------------------------------ flamethrower sprite (16x16, "." transparent)
FLAME_SHAPE = [
    "................",
    "............5...",
    "..........56.6..",
    "..........6765..",
    "........11177...",
    ".......1442111..",
    "......14433331..",
    ".....14333221...",
    "....1433221.....",
    "...14322121.....",
    "..1432211a1.....",
    ".1432211.aa1....",
    ".13221...1a1....",
    ".1111.....11....",
    "................",
    "................",
]
FLAME_PAL = {"1": "26262c", "2": "5a5a64", "3": "8c8c98", "4": "c8c8d2", "5": "ff8a20", "6": "ffc840",
             "7": "fff4b0", "a": "b03a1a"}


def flamethrower():
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(FLAME_SHAPE):
        for x, ch in enumerate(row):
            if ch != ".":
                im.putpixel((x, y), hx(FLAME_PAL[ch]))
    return im


# ------------------------------------------------------------------ isometric block icon (matches icons.png cubes)
def iso_icon(top, left, right):
    out = Image.new("RGBA", (48, 48), (0, 0, 0, 0))
    # faces as parallelograms: origin + u * tile x + v * tile y (in 48 px icon space)
    faces = (
        (top, (24.0, 2.0), (21.0, 10.5), (-21.0, 10.5), 1.0),
        (left, (3.0, 12.5), (21.0, 10.5), (0.0, 22.5), 0.78),
        (right, (24.0, 23.0), (21.0, -10.5), (0.0, 22.5), 0.6),
    )
    for img, (ox, oy), (ux, uy), (vx, vy), k in faces:
        det = ux * vy - uy * vx
        for py in range(48):
            for px in range(48):
                dx, dy = px + 0.5 - ox, py + 0.5 - oy
                u = (dx * vy - dy * vx) / det
                v = (ux * dy - uy * dx) / det
                if 0 <= u < 1 and 0 <= v < 1:
                    c = img.getpixel((min(15, int(u * 16)), min(15, int(v * 16))))
                    out.putpixel((px, py), shade(c, k))
    return out


def mask_hex(sprite):
    out = ""
    for y in range(16):
        bits = 0
        for x in range(16):
            if sprite.getpixel((x, y))[3] > 0:
                bits |= 1 << x
        out += "%04x" % bits
    return out


def main():
    preview = sys.argv[sys.argv.index("--preview") + 1] if "--preview" in sys.argv else None
    reg = registry()
    rng = random.Random(20261130)
    tiles = {
        "mega_tnt_side": mega_side(rng), "mega_tnt_top": mega_top(rng), "mega_tnt_bottom": mega_top(rng, True),
        "plasma_tnt_side": plasma_side(rng), "plasma_tnt_top": plasma_top(rng), "plasma_tnt_bottom": plasma_top(rng, True),
    }

    ap = os.path.join(TEX, "atlas.png")
    atlas = Image.open(ap).convert("RGBA")
    for name, t in tiles.items():
        i = reg["tile"][name]
        atlas.paste(t, ((i % 16) * 16, (i // 16) * 16))
    atlas.save(ap, optimize=True)

    spr = flamethrower()
    ip = os.path.join(TEX, "items.png")
    items = Image.open(ip).convert("RGBA")
    c = reg["flame"] - 256
    need = (c // 16 + 1) * 16
    if items.height < need:
        grown = Image.new("RGBA", (256, need), (0, 0, 0, 0))
        grown.paste(items, (0, 0))
        items = grown
    box = ((c % 16) * 16, (c // 16) * 16)
    items.paste(Image.new("RGBA", (16, 16), (0, 0, 0, 0)), box)
    items.paste(spr, box)
    items.save(ip, optimize=True)

    mp = os.path.join(TEX, "masks.json")
    with open(mp, "r", encoding="utf-8") as f:
        masks = json.load(f)
    for name in tiles:
        masks["tiles"][str(reg["tile"][name])] = "f" * 64
    masks["items"][str(c)] = mask_hex(spr)
    with open(mp, "w", encoding="utf-8") as f:
        json.dump(masks, f, separators=(",", ":"))

    cells = {
        str(reg["mega"]): iso_icon(tiles["mega_tnt_top"], tiles["mega_tnt_side"], tiles["mega_tnt_side"]),
        str(reg["plasma"]): iso_icon(tiles["plasma_tnt_top"], tiles["plasma_tnt_side"], tiles["plasma_tnt_side"]),
        str(reg["flame"]): spr.resize((48, 48), Image.NEAREST),
    }
    jp = os.path.join(TEX, "icons.json")
    with open(jp, "r", encoding="utf-8") as f:
        icons = json.load(f)
    nxt = max(icons.values()) + 1
    for key in cells:
        if key not in icons:
            icons[key] = nxt
            nxt += 1
    ipath = os.path.join(TEX, "icons.png")
    ia = Image.open(ipath).convert("RGBA")
    rows = max(icons.values()) // 16 + 1
    if ia.height < rows * 48:
        grown = Image.new("RGBA", (768, rows * 48), (0, 0, 0, 0))
        grown.paste(ia, (0, 0))
        ia = grown
    for key, im in cells.items():
        cc = icons[key]
        b = ((cc % 16) * 48, (cc // 16) * 48)
        ia.paste(Image.new("RGBA", (48, 48), (0, 0, 0, 0)), b)
        ia.paste(im, b)
    ia.save(ipath, optimize=True)
    with open(jp, "w", encoding="utf-8") as f:
        json.dump(icons, f, separators=(",", ":"))

    if preview:
        sheet = Image.new("RGBA", (6 * 52 + 3 * 52 + 4, 56), (139, 139, 139, 255))
        for i, t in enumerate(tiles.values()):
            sheet.alpha_composite(t.resize((48, 48), Image.NEAREST), (4 + i * 52, 4))
        for i, im in enumerate(cells.values()):
            sheet.alpha_composite(im, (4 + (6 + i) * 52, 4))
        sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save(preview)
    print("tnt tiles: %d tiles, flamethrower id %d, icons.png %dx%d" % (len(tiles), reg["flame"], ia.width, ia.height))


if __name__ == "__main__":
    main()
