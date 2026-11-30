#!/usr/bin/env python3
"""BlockCraft world-content tiles (original pixel art, drawn procedurally): structures (rail, mossy cobblestone,
cobweb, minecart), the Fire Realm (embersstone, ash soil, soul sand, emberglow, portal) and circuits (lever, lamp,
piston).

Writes, idempotently:
  source/textures/atlas.png   the tiles at their TILES positions (src/registry.js)
  source/textures/masks.json  "tiles" alpha masks
  source/textures/icons.png   48x48 UI icons of the new creative blocks
  source/textures/icons.json  id -> icon cell

Afterwards run tools/make_packs.py (the texture packs derive their atlases from the default one).
Run from anywhere: python tools/make_world_tiles.py
"""
import json
import os
import random
import subprocess

from PIL import Image

from make_tnt_tiles import iso_icon, mask_hex, hx, shade

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "source")
TEX = os.path.join(SRC, "textures")
CLEAR = (0, 0, 0, 0)


def registry():
    code = "import('./src/registry.js').then(m=>console.log(JSON.stringify({tile:m.TILE,B:m.B})))"
    out = subprocess.check_output(["node", "--no-warnings", "-e", code], cwd=SRC)
    return json.loads(out.decode("utf-8").strip().splitlines()[-1])


def noise_tile(rng, base, var=0.18, spots=None):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            im.putpixel((x, y), shade(hx(base), 1 - var / 2 + rng.random() * var))
    for (col, n, size) in (spots or []):
        for _ in range(n):
            cx, cy = rng.randrange(16), rng.randrange(16)
            for _k in range(size):
                im.putpixel((cx % 16, cy % 16), shade(hx(col), 0.9 + rng.random() * 0.2))
                cx += rng.choice((-1, 0, 1))
                cy += rng.choice((-1, 0, 1))
    return im


def atlas_tile(atlas, tile, name):
    i = tile[name]
    return atlas.crop(((i % 16) * 16, (i // 16) * 16, (i % 16) * 16 + 16, (i // 16) * 16 + 16)).convert("RGBA")


def rail(rng):
    im = Image.new("RGBA", (16, 16), CLEAR)
    for y in range(1, 16, 4):                     # wooden ties across
        for yy in (y, y + 1):
            for x in range(1, 15):
                im.putpixel((x, yy), shade(hx("7a5a34"), 0.85 + rng.random() * 0.25))
    for y in range(16):                           # two steel rails running along the tile (z)
        for x, c in ((3, "c8c8cc"), (4, "8a8a90"), (11, "c8c8cc"), (12, "8a8a90")):
            im.putpixel((x, y), shade(hx(c), 0.92 + rng.random() * 0.12))
    return im


def mossy(rng, cobble):
    im = cobble.copy()
    for y in range(16):
        for x in range(16):
            if rng.random() < 0.38 or (y > 10 and rng.random() < 0.3):
                im.putpixel((x, y), shade(hx(rng.choice(("4f7a2a", "5f8c34", "3e6420"))), 0.9 + rng.random() * 0.2))
    return im


def cobweb():
    im = Image.new("RGBA", (16, 16), CLEAR)
    c = hx("e8e8ee")
    for i in range(16):
        im.putpixel((i, i), c)
        im.putpixel((15 - i, i), c)
        im.putpixel((7, i), c)
        im.putpixel((i, 8), c)
    for r in (3, 6):
        for k in range(-r, r + 1):
            for (x, y) in ((7 + k, 8 - r + abs(k)), (7 + k, 8 + r - abs(k))):
                if 0 <= x < 16 and 0 <= y < 16:
                    im.putpixel((x, y), shade(c, 0.9))
    return im


def minecart_side(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            c = "6a6e76" if 2 <= y <= 12 else "3a3c42"
            if x in (0, 15) or y in (2, 12):
                c = "4a4e56"
            im.putpixel((x, y), shade(hx(c), 0.9 + rng.random() * 0.15))
    for x in (3, 4, 11, 12):                      # wheels
        for y in (13, 14, 15):
            im.putpixel((x, y), hx("1e1e22"))
    for x in range(2, 14, 4):                     # rivets
        im.putpixel((x, 4), hx("a8acb4"))
        im.putpixel((x, 10), hx("a8acb4"))
    return im


def minecart_top(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            rim = x < 2 or x > 13 or y < 2 or y > 13
            im.putpixel((x, y), shade(hx("6a6e76" if rim else "2a2c30"), 0.9 + rng.random() * 0.15))
    return im


def emberglow(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            im.putpixel((x, y), shade(hx("8a3a10"), 0.9 + rng.random() * 0.2))
    for _ in range(14):
        cx, cy = rng.randrange(1, 15), rng.randrange(1, 15)
        for dx, dy, c in ((0, 0, "fff2b0"), (1, 0, "ffc040"), (-1, 0, "ffc040"), (0, 1, "ff9020"), (0, -1, "ffb030")):
            im.putpixel(((cx + dx) % 16, (cy + dy) % 16), hx(c))
    return im


def portal(rng):
    im = Image.new("RGBA", (16, 16), CLEAR)
    for y in range(16):
        for x in range(16):
            v = ((x * 3 + y * 5) % 7 + (x * y) % 5) / 10.0
            if (x + y * 3) % 5 == 0 and rng.random() < 0.5:
                continue                          # see-through specks
            c = shade(hx("c0306a"), 0.75 + v * 0.5)
            if (x * 7 + y * 11) % 13 == 0:
                c = hx("ffb0d8")
            im.putpixel((x, y), c)
    return im


def lever(on):
    im = Image.new("RGBA", (16, 16), CLEAR)
    for y in range(12, 16):                       # cobblestone base
        for x in range(4, 12):
            im.putpixel((x, y), shade(hx("8a8a8a"), 0.8 + ((x * 5 + y * 3) % 4) * 0.08))
    for k in range(9):                            # wooden handle, leaning one way or the other
        x = (5 + k // 2) if on else (10 - k // 2)
        y = 12 - k
        im.putpixel((x, y), hx("7a5a34"))
        im.putpixel((x + (1 if on else -1) if 0 <= x + 1 < 16 else x, y), hx("5a4024"))
    tip = (9, 3) if on else (6, 3)
    for dx in (0, 1):
        for dy in (0, 1):
            im.putpixel((tip[0] + dx, tip[1] + dy), hx("e04030" if on else "6a2a20"))
    return im


def lamp_off(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            frame = x in (0, 15) or y in (0, 15)
            c = "5a3a22" if frame else ("6a4a30" if (x // 4 + y // 4) % 2 else "7a5a3a")
            im.putpixel((x, y), shade(hx(c), 0.9 + rng.random() * 0.15))
    return im


def piston_side(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            c = "a07a48" if y < 4 else "7a7a7e"   # wooden top band (the head side), stone body
            im.putpixel((x, y), shade(hx(c), 0.88 + rng.random() * 0.18))
    for x in range(16):
        im.putpixel((x, 4), hx("4a4a4e"))
    return im


def piston_front(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            edge = x in (0, 15) or y in (0, 15)
            im.putpixel((x, y), shade(hx("6a5030" if edge else "b08a54"), 0.88 + rng.random() * 0.18))
    for y in range(6, 10):
        for x in range(6, 10):
            im.putpixel((x, y), hx("8a8a90"))
    return im


def piston_back(rng):
    im = Image.new("RGBA", (16, 16))
    for y in range(16):
        for x in range(16):
            im.putpixel((x, y), shade(hx("6a6a6e"), 0.88 + rng.random() * 0.18))
    for y in range(5, 11):                         # the rod showing through
        for x in range(6, 10):
            im.putpixel((x, y), hx("b08a54"))
    return im


def flat_icon(tile):
    out = Image.new("RGBA", (48, 48), CLEAR)
    out.alpha_composite(tile.resize((40, 40), Image.NEAREST), (4, 4))
    return out


def small_box_icon(tile, w, h):
    out = Image.new("RGBA", (48, 48), CLEAR)
    t = tile.resize((w, h), Image.NEAREST)
    out.alpha_composite(t, ((48 - w) // 2, 48 - h - 8))
    return out


def main():
    reg = registry()
    tile, B = reg["tile"], reg["B"]
    rng = random.Random(20261201)
    ap = os.path.join(TEX, "atlas.png")
    atlas = Image.open(ap).convert("RGBA")
    need = (max(tile.values()) // 16 + 1) * 16
    if atlas.height < need:
        grown = Image.new("RGBA", (atlas.width, max(need, atlas.width)), CLEAR)
        grown.paste(atlas, (0, 0))
        atlas = grown
    cobble = atlas_tile(atlas, tile, "cobblestone")
    stone = atlas_tile(atlas, tile, "stone")
    tiles = {
        "rail": rail(rng), "mossy_cobblestone": mossy(rng, cobble), "cobweb": cobweb(),
        "minecart_side": minecart_side(rng), "minecart_top": minecart_top(rng),
        "embersstone": noise_tile(rng, "7a2a22", 0.3, [("a03a2a", 10, 4), ("4a1612", 8, 3)]),
        "ash_soil": noise_tile(rng, "5a5450", 0.25, [("3a3432", 10, 3), ("7a726c", 8, 2)]),
        "soul_sand": noise_tile(rng, "5a4232", 0.25, [("3a2a20", 9, 4), ("2a1e18", 4, 2)]),
        "emberglow": emberglow(rng), "portal": portal(rng),
        "lever_off": lever(False), "lever_on": lever(True), "lamp_off": lamp_off(rng),
        "piston_side": piston_side(rng), "piston_front": piston_front(rng), "piston_back": piston_back(rng),
    }
    # soul sand: a few dark "faces"
    ss = tiles["soul_sand"]
    for (fx, fy) in ((3, 4), (10, 9)):
        for (dx, dy) in ((0, 0), (2, 0), (0, 2), (1, 2), (2, 2)):
            ss.putpixel((fx + dx, fy + dy), hx("1a120c"))
    for name, t in tiles.items():
        i = tile[name]
        box = ((i % 16) * 16, (i // 16) * 16)
        atlas.paste(Image.new("RGBA", (16, 16), CLEAR), box)
        atlas.paste(t, box)
    atlas.save(ap, optimize=True)

    mp = os.path.join(TEX, "masks.json")
    with open(mp, "r", encoding="utf-8") as f:
        masks = json.load(f)
    for name, t in tiles.items():
        masks["tiles"][str(tile[name])] = mask_hex(t)
    with open(mp, "w", encoding="utf-8") as f:
        json.dump(masks, f, separators=(",", ":"))

    T = tiles
    cells = {
        B["mossy_cobblestone"]: iso_icon(T["mossy_cobblestone"], T["mossy_cobblestone"], T["mossy_cobblestone"]),
        B["cobweb"]: flat_icon(T["cobweb"]),
        B["rail"]: flat_icon(T["rail"]),
        B["minecart"]: iso_icon(T["minecart_top"], T["minecart_side"], T["minecart_side"]),
        B["embersstone"]: iso_icon(T["embersstone"], T["embersstone"], T["embersstone"]),
        B["ash_soil"]: iso_icon(T["ash_soil"], T["ash_soil"], T["ash_soil"]),
        B["soul_sand"]: iso_icon(T["soul_sand"], T["soul_sand"], T["soul_sand"]),
        B["emberglow"]: iso_icon(T["emberglow"], T["emberglow"], T["emberglow"]),
        B["lever"]: flat_icon(T["lever_off"]),
        B["button"]: small_box_icon(stone, 18, 10),
        B["pressure_plate"]: small_box_icon(stone, 36, 6),
        B["circuit_lamp"]: iso_icon(T["lamp_off"], T["lamp_off"], T["lamp_off"]),
        B["piston"]: iso_icon(T["piston_side"], T["piston_front"], T["piston_side"]),
    }
    jp = os.path.join(TEX, "icons.json")
    with open(jp, "r", encoding="utf-8") as f:
        icons = json.load(f)
    nxt = max(v for v in icons.values() if isinstance(v, int)) + 1
    for bid in cells:
        if str(bid) not in icons:
            icons[str(bid)] = nxt
            nxt += 1
    ipath = os.path.join(TEX, "icons.png")
    ia = Image.open(ipath).convert("RGBA")
    rows = max(v for v in icons.values() if isinstance(v, int)) // 16 + 1
    if ia.height < rows * 48:
        grown = Image.new("RGBA", (768, rows * 48), CLEAR)
        grown.paste(ia, (0, 0))
        ia = grown
    for bid, im in cells.items():
        cc = icons[str(bid)]
        b = ((cc % 16) * 48, (cc // 16) * 48)
        ia.paste(Image.new("RGBA", (48, 48), CLEAR), b)
        ia.paste(im, b)
    ia.save(ipath, optimize=True)
    with open(jp, "w", encoding="utf-8") as f:
        json.dump(icons, f, separators=(",", ":"))
    print("world tiles: %d tiles, %d icons, atlas %dx%d, icons.png %dx%d" % (len(tiles), len(cells), atlas.width, atlas.height, ia.width, ia.height))


if __name__ == "__main__":
    main()
