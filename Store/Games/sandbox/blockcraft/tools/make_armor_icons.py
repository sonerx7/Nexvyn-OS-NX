#!/usr/bin/env python3
"""BlockCraft armor + shield sprites (original pixel art, drawn procedurally).

Writes, idempotently:
  source/textures/items.png   16x16 item sprites at cell = item id - 256 (16 cells per row)
  source/textures/masks.json  "items": 16x16 alpha masks (one hex word of 16 bits per row, bit x = column x)
  source/textures/icons.png   48x48 UI icon atlas (3x nearest copies of the item sprites) plus HUD armor
                              points (full / half / empty) and the faint silhouettes of empty armor / off-hand slots
  source/textures/icons.json  item id -> icon cell, plus the named HUD / slot cells

The item ids follow src/registry.js (append only): leather, iron, gold, diamond x helmet, chestplate, leggings,
boots, then the shield. textures/packs/ are not touched (tools/make_packs.py derives them from items.png).

Run from anywhere: python tools/make_armor_icons.py [--preview out.png]
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "..", "source", "textures")

FIRST_ID = 323                      # first armor id in src/registry.js (items start at 256)
TIERS = ["leather", "iron", "gold", "diamond"]
PIECES = ["helmet", "chestplate", "leggings", "boots"]
SHIELD_ID = FIRST_ID + len(TIERS) * len(PIECES)

# material palettes: 1 outline, 2 dark, 3 mid, 4 light, 5 highlight, 6 sparkle / accent
PAL = {
    "leather": {1: "4b1d09", 2: "8e3f1f", 3: "b4552f", 4: "cf7149", 5: "e3946a", 6: "6e2a10"},
    "iron":    {1: "353535", 2: "8c8c8c", 3: "c4c4c4", 4: "e2e2e2", 5: "ffffff", 6: "6e6e6e"},
    "gold":    {1: "6b3e05", 2: "c1800f", 3: "f2c431", 4: "fceb5f", 5: "fffdb5", 6: "a86a0e"},
    "diamond": {1: "0b3a36", 2: "178f84", 3: "20c5b5", 4: "4aedd9", 5: "a1fbe8", 6: "e6fffb"},
}

# 16x16 shapes; digits are palette levels, "." is transparent
SHAPES = {
    "helmet": [
        "................",
        "................",
        "................",
        "....11111111....",
        "...1455544431...",
        "..145544444331..",
        "..144444443321..",
        "..143333333321..",
        "..143111111321..",
        "..1431....1321..",
        "..1431....1221..",
        "..1321....1221..",
        "..1111....1111..",
        "................",
        "................",
        "................",
    ],
    "chestplate": [
        "................",
        "..1111....1111..",
        ".145531..144321.",
        ".14455111144331.",
        ".14444554443321.",
        ".11144444443111.",
        "...1444434431...",
        "...1444434431...",
        "...1444434321...",
        "...1444434321...",
        "...1444334321...",
        "...1433333221...",
        "...1333323221...",
        "...1111111111...",
        "................",
        "................",
    ],
    "leggings": [
        "................",
        "................",
        "..111111111111..",
        "..145555544431..",
        "..122222222221..",
        "..144444444331..",
        "..144441144331..",
        "..14441..14331..",
        "..14431..14331..",
        "..14431..14321..",
        "..14431..14321..",
        "..14331..13321..",
        "..13321..13221..",
        "..11111..11111..",
        "................",
        "................",
    ],
    "boots": [
        "................",
        "................",
        "................",
        "................",
        "................",
        "...1111..1111...",
        "...1541..1451...",
        "...1441..1441...",
        "...1431..1431...",
        "...1431..1331...",
        "..11431..13311..",
        ".154431..134431.",
        ".144331..133441.",
        ".122221..122221.",
        ".111111..111111.",
        "................",
    ],
}
# a few accent pixels per tier (x, y, level) so the materials read differently, not only by colour
ACCENTS = {
    "leather": {"helmet": [(4, 8, 6), (11, 8, 6)], "chestplate": [(7, 6, 6), (7, 9, 6), (7, 12, 6)],
                "leggings": [(5, 4, 6), (10, 4, 6)], "boots": [(4, 7, 6), (11, 7, 6)]},
    "iron": {"helmet": [(7, 5, 6), (8, 5, 6)], "chestplate": [(5, 7, 6), (10, 7, 6)], "leggings": [], "boots": []},
    "gold": {"helmet": [(7, 4, 5)], "chestplate": [(8, 4, 5)], "leggings": [], "boots": []},
    "diamond": {"helmet": [(5, 5, 6)], "chestplate": [(4, 6, 6), (5, 3, 6)], "leggings": [(4, 5, 6)], "boots": [(4, 6, 6)]},
}


def rgba(h, a=255):
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def armor_sprite(tier, piece):
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    pal = PAL[tier]
    for y, row in enumerate(SHAPES[piece]):
        for x, ch in enumerate(row[:16]):
            if ch.isdigit():
                im.putpixel((x, y), rgba(pal[int(ch)]))
    for x, y, lv in ACCENTS[tier][piece]:
        if im.getpixel((x, y))[3]:
            im.putpixel((x, y), rgba(pal[lv]))
    return im


def shield_sprite():
    """A heater shield: wooden planks, an iron rim and an iron boss."""
    rows = {1: (3, 12), 2: (3, 12), 3: (3, 12), 4: (3, 12), 5: (3, 12), 6: (3, 12), 7: (3, 12), 8: (3, 12),
            9: (3, 12), 10: (3, 12), 11: (4, 11), 12: (4, 11), 13: (5, 10), 14: (6, 9), 15: (7, 8)}
    mask = [[False] * 16 for _ in range(16)]
    for y, (a, b) in rows.items():
        for x in range(a, b + 1):
            mask[y][x] = True
    inside = lambda x, y: 0 <= x < 16 and 0 <= y < 16 and mask[y][x]
    outline = [[inside(x, y) and not all(inside(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                for x in range(16)] for y in range(16)]
    rim = [[inside(x, y) and not outline[y][x] and any(
        0 <= x + dx < 16 and 0 <= y + dy < 16 and outline[y + dy][x + dx]
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))) for x in range(16)] for y in range(16)]
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    planks = {0: "5a3e1c", 1: "b08350", 2: "8a6235"}
    for y in range(16):
        for x in range(16):
            if not mask[y][x]:
                continue
            if outline[y][x]:
                c = "2a2a2e"
            elif rim[y][x]:
                c = "e2e2e2" if y <= 2 or (x <= 4 and y < 10) else "8c8c8c" if (x >= 11 or y >= 11) else "c4c4c4"
            else:
                c = planks[(x - 2) % 3]
                if y >= 10 and c == "b08350":
                    c = "9a7040"
            im.putpixel((x, y), rgba(c))
    # iron boss in the middle with a light top-left and a dark bottom-right
    boss = {(7, 5): "e2e2e2", (8, 5): "c4c4c4", (6, 6): "e2e2e2", (7, 6): "ffffff", (8, 6): "c4c4c4", (9, 6): "8c8c8c",
            (6, 7): "c4c4c4", (7, 7): "c4c4c4", (8, 7): "8c8c8c", (9, 7): "6e6e6e", (7, 8): "8c8c8c", (8, 8): "6e6e6e",
            (6, 5): "353535", (9, 5): "353535", (5, 6): "353535", (10, 6): "353535", (5, 7): "353535", (10, 7): "353535",
            (6, 8): "353535", (9, 8): "353535", (7, 9): "353535", (8, 9): "353535", (7, 4): "353535", (8, 4): "353535"}
    for (x, y), c in boss.items():
        im.putpixel((x, y), rgba(c))
    return im


# ---------- HUD and slot art (drawn into 16x16 cells, upscaled 3x into icons.png) ----------
HUD_CHEST = [            # 7x7 at (3, 3), like the hearts of hud.png
    "11...11",
    "1511151",
    "1544431",
    ".14431.",
    ".14331.",
    ".13321.",
    ".11111.",
]
HUD_PAL = {1: "1c1c20", 2: "8a8a90", 3: "b9b9c0", 4: "dcdce2", 5: "ffffff"}
HUD_EMPTY = {1: "1c1c20", 2: "34343a", 3: "34343a", 4: "3c3c44", 5: "46464e"}


def hud_armor(kind):
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(HUD_CHEST):
        for x, ch in enumerate(row):
            if not ch.isdigit():
                continue
            lv = int(ch)
            full = kind == "full" or (kind == "half" and x <= 3 and not (x == 3 and lv != 1))
            pal = HUD_PAL if full else HUD_EMPTY
            if kind == "half" and x == 3 and lv != 1:
                pal = HUD_EMPTY
            im.putpixel((3 + x, 3 + y), rgba(pal[lv]))
    return im


def silhouette(src):
    """A faint, flat version of a sprite for an empty equipment slot."""
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y in range(16):
        for x in range(16):
            if src.getpixel((x, y))[3]:
                edge = any(not (0 <= x + dx < 16 and 0 <= y + dy < 16 and src.getpixel((x + dx, y + dy))[3])
                           for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                im.putpixel((x, y), (255, 255, 255, 120 if edge else 46))
    return im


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
    preview = None
    if "--preview" in sys.argv:
        preview = sys.argv[sys.argv.index("--preview") + 1]

    sprites = {}
    for t, tier in enumerate(TIERS):
        for p, piece in enumerate(PIECES):
            sprites[FIRST_ID + t * 4 + p] = armor_sprite(tier, piece)
    sprites[SHIELD_ID] = shield_sprite()

    # items.png: cell = id - 256; grow the sheet (16 columns) when a cell is past its end
    ip = os.path.join(TEX, "items.png")
    items = Image.open(ip).convert("RGBA")
    need_rows = (max(sprites) - 256) // 16 + 1
    if items.height < need_rows * 16:
        grown = Image.new("RGBA", (256, need_rows * 16), (0, 0, 0, 0))
        grown.paste(items, (0, 0))
        items = grown
    for iid, spr in sprites.items():
        c = iid - 256
        box = ((c % 16) * 16, (c // 16) * 16)
        items.paste(Image.new("RGBA", (16, 16), (0, 0, 0, 0)), box)
        items.paste(spr, box)
    items.save(ip, optimize=True)

    # masks.json
    mp = os.path.join(TEX, "masks.json")
    with open(mp, "r", encoding="utf-8") as f:
        masks = json.load(f)
    for iid, spr in sprites.items():
        masks["items"][str(iid - 256)] = mask_hex(spr)
    with open(mp, "w", encoding="utf-8") as f:
        json.dump(masks, f, separators=(",", ":"))

    # icons.png / icons.json: existing cells are reused, new ones go to the next free cell
    jp = os.path.join(TEX, "icons.json")
    with open(jp, "r", encoding="utf-8") as f:
        icons = json.load(f)
    cells = {}
    for iid, spr in sprites.items():
        cells[str(iid)] = spr
    cells["hud_armor_full"] = hud_armor("full")
    cells["hud_armor_half"] = hud_armor("half")
    cells["hud_armor_empty"] = hud_armor("empty")
    cells["slot_head"] = silhouette(sprites[FIRST_ID + 4])        # iron pieces give the cleanest outlines
    cells["slot_chest"] = silhouette(sprites[FIRST_ID + 5])
    cells["slot_legs"] = silhouette(sprites[FIRST_ID + 6])
    cells["slot_feet"] = silhouette(sprites[FIRST_ID + 7])
    cells["slot_offhand"] = silhouette(sprites[SHIELD_ID])
    nxt = max(icons.values()) + 1
    for key in cells:
        if key not in icons:
            icons[key] = nxt
            nxt += 1
    ap = os.path.join(TEX, "icons.png")
    atlas = Image.open(ap).convert("RGBA")
    rows = max(icons.values()) // 16 + 1
    if atlas.height < rows * 48:
        grown = Image.new("RGBA", (768, rows * 48), (0, 0, 0, 0))
        grown.paste(atlas, (0, 0))
        atlas = grown
    for key, spr in cells.items():
        c = icons[key]
        box = ((c % 16) * 48, (c // 16) * 48)
        atlas.paste(Image.new("RGBA", (48, 48), (0, 0, 0, 0)), box)
        atlas.paste(spr.resize((48, 48), Image.NEAREST), box)
    atlas.save(ap, optimize=True)
    with open(jp, "w", encoding="utf-8") as f:
        json.dump(icons, f, separators=(",", ":"))

    if preview:
        keys = list(cells)
        sheet = Image.new("RGBA", (len(keys) * 52 + 4, 56), (139, 139, 139, 255))
        for i, key in enumerate(keys):
            sheet.alpha_composite(cells[key].resize((48, 48), Image.NEAREST), (4 + i * 52, 4))
        sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save(preview)
    print("armor icons: %d items (ids %d-%d), %d icon cells, icons.png %dx%d" % (
        len(sprites), FIRST_ID, SHIELD_ID, len(cells), atlas.width, atlas.height))


if __name__ == "__main__":
    main()
