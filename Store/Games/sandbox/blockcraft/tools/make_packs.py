#!/usr/bin/env python3
"""BlockCraft texture-pack generator (not shipped; lives outside source/).

Regenerates every pack under source/textures/packs/ from BlockCraft's own default
atlas (source/textures/atlas.png) and item sheet (source/textures/items.png):

    python tools/make_packs.py            # all packs + packs.json
    python tools/make_packs.py --sheets D  # also write contact sheets into folder D

Packs (id, cell px, style) - each has its own palette, drawing style, preview sky and build:
  default 16 shipped atlas | vibrant 16 saturated | smooth 32 natural HD | modern 32 concrete/glass
  elite 32 marble+gold | retro 16 8-bit palette | wild 16 moss/vines | medieval 16 warm relief
  toon 16 cel+outlines | neon 16 dark+glow circuits | pastel 16 candy | autumn 16 red/orange
  winter 16 snow/frost | noir 16 B/W | desert 16 sandstone/gold | sketch 32 pencil
  nether 16 crimson/lava | ocean 16 aqua/coral

Options: --sheets DIR (contact sheets + previews_all.png), --only id1,id2 (regenerate some packs).

Engine rules kept: square atlas, 16x16 cells, power-of-two cell size, alpha is binary
and the cutout layout of every tile equals the default atlas at 16-px resolution
(32-px packs use a 2x nearest copy of the default alpha), so textures/masks.json
(held-sprite extrusion) stays valid for every pack. Item sheets keep 16-px cells
and the default alpha (vibrant/medieval/retro/pastel/sketch/noir ship graded items;
the other packs reuse the default items.png).
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "source"))
TEX = os.path.join(SRC, "textures")
OUT = os.path.join(TEX, "packs")

TILES = [
    "stone", "grass_top", "grass_side", "dirt", "cobblestone", "planks", "bedrock", "sand",
    "gravel", "oak_log", "log_top", "oak_leaves", "glass", "coal_ore", "iron_ore", "gold_ore",
    "diamond_ore", "crafting_top", "crafting_side", "crafting_front", "furnace_front", "furnace_front_on", "furnace_side", "furnace_top",
    "chest_front", "chest_side", "chest_top", "torch", "water", "lava", "sandstone_side", "sandstone_top",
    "snow", "snowy_grass_side", "ice", "cactus_side", "cactus_top", "birch_log", "birch_leaves", "spruce_log",
    "spruce_leaves", "tall_grass", "dandelion", "poppy", "dead_bush", "bricks", "wool", "tnt_side",
    "tnt_top", "tnt_bottom", "stone_bricks", "spruce_log_top", "birch_log_top", "sandstone_bottom",
    "fire", "asphalt", "road_line_x", "road_line_z", "sidewalk", "concrete", "concrete_gray", "window",
    "window_lit", "lamp", "checker", "curb_red", "curb_white", "barrier", "boost_pad", "iron_block",
    "gold_block", "diamond_block", "coal_block", "hay_top", "hay_side", "bookshelf", "farmland", "path_top",
    "path_side", "wheat_0", "wheat_1", "wheat_2", "wheat_3", "door_top", "door_bottom", "ladder",
    "bed_top_foot", "bed_top_head", "bed_side_foot", "bed_side_head", "bed_end_foot", "bed_end_head", "sapling_oak", "sapling_birch",
    "sapling_spruce", "wool_black", "wool_red", "wool_blue", "wool_yellow", "wool_green", "wool_orange", "wool_gray",
    "wool_light_blue", "wool_purple", "obsidian",
    "sulfur_ore",
    "mega_tnt_side", "mega_tnt_top", "mega_tnt_bottom", "plasma_tnt_side", "plasma_tnt_top", "plasma_tnt_bottom",
    "rail", "mossy_cobblestone", "cobweb", "minecart_side", "minecart_top", "embersstone", "ash_soil", "soul_sand",
    "emberglow", "portal", "lever_off", "lever_on", "lamp_off", "piston_side", "piston_front", "piston_back",
]
T = {n: i for i, n in enumerate(TILES)}
NT = len(TILES)

EMISSIVE = {"torch", "lava", "fire", "lamp", "window_lit", "furnace_front_on", "boost_pad",
            "plasma_tnt_side", "plasma_tnt_top", "emberglow", "portal"}
NATURAL = {"grass_top", "dirt", "sand", "gravel", "water", "lava", "snow", "ice", "farmland",
           "path_top", "oak_leaves", "birch_leaves", "spruce_leaves", "grass_side", "snowy_grass_side",
           "path_side", "stone", "bedrock", "hay_top", "obsidian", "asphalt"}
GREENS = {"grass_top", "grass_side", "oak_leaves", "birch_leaves", "spruce_leaves", "tall_grass",
          "cactus_side", "cactus_top", "sapling_oak", "sapling_birch", "sapling_spruce", "snowy_grass_side",
          "dandelion", "poppy", "wheat_0", "wheat_1", "wheat_2", "path_side"}

RNG = np.random.default_rng(20261130)


# ------------------------------------------------------------------ basics
def load(path):
    return np.asarray(Image.open(path).convert("RGBA")).astype(np.float32) / 255.0


def split(img, cell):
    n = img.shape[0] // cell
    return [img[(i // n) * cell:(i // n + 1) * cell, (i % n) * cell:(i % n + 1) * cell].copy() for i in range(n * n)]


def join(tiles, cell, n=16):
    out = np.zeros((n * cell, n * cell, 4), np.float32)
    for i, t in enumerate(tiles):
        out[(i // n) * cell:(i // n + 1) * cell, (i % n) * cell:(i % n + 1) * cell] = t
    return out


def to_img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def save_png(a, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im = a if isinstance(a, Image.Image) else to_img(a)
    im.save(path, optimize=True)
    return os.path.getsize(path)


def lum(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def rgb2hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = np.where(m, (mx - r) / np.where(m, d, 1), 0)
    gc = np.where(m, (mx - g) / np.where(m, d, 1), 0)
    bc = np.where(m, (mx - b) / np.where(m, d, 1), 0)
    h = np.where(r == mx, bc - gc, np.where(g == mx, 2.0 + rc - bc, 4.0 + gc - rc))
    h = np.where(m, (h / 6.0) % 1.0, 0)
    s = np.where(mx > 1e-6, d / np.where(mx > 1e-6, mx, 1), 0)
    return np.stack([h, s, mx], -1)


def hsv2rgb(hsv):
    h, s, v = hsv[..., 0], np.clip(hsv[..., 1], 0, 1), np.clip(hsv[..., 2], 0, 1)
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p = v * (1 - s); q = v * (1 - s * f); t = v * (1 - s * (1 - f))
    r = np.choose(i, [v, q, p, p, t, v]); g = np.choose(i, [t, v, v, q, p, p]); b = np.choose(i, [p, p, t, v, v, q])
    return np.stack([r, g, b], -1)


def saturate(rgb, k):
    l = lum(rgb)[..., None]
    return np.clip(l + (rgb - l) * k, 0, 1)


def blur(a, sigma, wrap=True):
    """Separable gaussian; wrap=True tiles seamlessly, else edge-clamped."""
    if sigma <= 0:
        return a
    r = max(1, int(math.ceil(sigma * 2.5)))
    k = np.exp(-(np.arange(-r, r + 1) ** 2) / (2 * sigma * sigma)); k /= k.sum()
    mode = "wrap" if wrap else "edge"
    pad = [(r, r), (r, r)] + [(0, 0)] * (a.ndim - 2)
    p = np.pad(a, pad, mode=mode)
    out = sum(k[j] * p[j:j + a.shape[0]] for j in range(2 * r + 1))
    out = sum(k[j] * out[:, j:j + a.shape[1]] for j in range(2 * r + 1))
    return out


def resize(rgb, size, wrap=True, method=Image.BICUBIC):
    """Resize an HxWx3 float image, padding (wrap or edge) so borders stay seamless."""
    h = rgb.shape[0]; pad = 4
    p = np.pad(rgb, [(pad, pad), (pad, pad), (0, 0)], mode="wrap" if wrap else "edge")
    im = Image.fromarray((np.clip(p, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")
    sc = size / h
    big = np.asarray(im.resize((int(p.shape[1] * sc), int(p.shape[0] * sc)), method)).astype(np.float32) / 255
    o = int(pad * sc)
    return big[o:o + size, o:o + size]


def noise(size, cells, wrap=True):
    """Smooth value noise in [-1,1], seamless when wrap."""
    if cells >= size:
        return RNG.uniform(-1, 1, (size, size)).astype(np.float32)
    n = RNG.uniform(-1, 1, (cells, cells, 3)).astype(np.float32)
    return resize((n + 1) / 2, size, wrap)[..., 0] * 2 - 1


def stretched_noise(size, rows, cols):
    n = RNG.uniform(0, 1, (rows, cols)).astype(np.float32)
    p = np.pad(n, 4, mode="wrap")
    im = Image.fromarray(p)  # mode F
    sy, sx = size / rows, size / cols
    big = np.asarray(im.resize((int(p.shape[1] * sx), int(p.shape[0] * sy)), Image.BICUBIC))
    return big[int(4 * sy):int(4 * sy) + size, int(4 * sx):int(4 * sx) + size] * 2 - 1


def dilate(t):
    """Fill RGB of transparent pixels from opaque neighbours (avoids dark mip halos)."""
    t = t.copy(); a = t[..., 3] >= 0.5
    if a.all() or not a.any():
        return t
    rgb = t[..., :3] * a[..., None]; known = a.astype(np.float32)
    for _ in range(32):
        if known.min() > 0:
            break
        s = np.zeros_like(rgb); c = np.zeros_like(known)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                s += np.roll(np.roll(rgb * known[..., None], dy, 0), dx, 1)
                c += np.roll(np.roll(known, dy, 0), dx, 1)
        new = (known == 0) & (c > 0)
        rgb[new] = s[new] / c[new][:, None]; known[new] = 1
    t[..., :3] = rgb
    return t


def is_cut(t16):
    return (t16[..., 3] < 0.5).any()


def alpha_up(t16, cell):
    k = cell // t16.shape[0]
    return np.where(np.kron(t16[..., 3] >= 0.5, np.ones((k, k))) > 0, 1.0, 0.0).astype(np.float32)


def edge_dist(cell):
    i = np.arange(cell) + 0.5
    d1 = np.minimum(i, cell - i)
    return np.minimum(d1[:, None], d1[None, :])


def epx2x(rgb, wrap=True, tol=0.07):
    """Scale2x/EPX with a colour tolerance (pixel-art edge-aware doubling)."""
    mode = "wrap" if wrap else "edge"
    p = np.pad(rgb, [(1, 1), (1, 1), (0, 0)], mode=mode)
    P = p[1:-1, 1:-1]; A = p[:-2, 1:-1]; B = p[1:-1, 2:]; C = p[1:-1, :-2]; D = p[2:, 1:-1]
    eq = lambda x, y: (np.abs(x - y).sum(-1) < tol)
    o1 = np.where((eq(C, A) & ~eq(C, D) & ~eq(A, B))[..., None], A, P)
    o2 = np.where((eq(A, B) & ~eq(A, C) & ~eq(B, D))[..., None], B, P)
    o3 = np.where((eq(D, C) & ~eq(D, B) & ~eq(C, A))[..., None], C, P)
    o4 = np.where((eq(B, D) & ~eq(B, A) & ~eq(D, C))[..., None], D, P)
    h, w = rgb.shape[:2]
    out = np.zeros((h * 2, w * 2, 3), np.float32)
    out[0::2, 0::2] = o1; out[0::2, 1::2] = o2; out[1::2, 0::2] = o3; out[1::2, 1::2] = o4
    return out


def finish(rgb, t16, cell):
    """Attach the default alpha layout and bleed colours into the cut-out area."""
    a = alpha_up(t16, cell) if cell != t16.shape[0] else (t16[..., 3] >= 0.5).astype(np.float32)
    t = np.concatenate([np.clip(rgb, 0, 1), a[..., None]], -1)
    return dilate(t)


def hexc(s):
    s = s.lstrip("#")
    return np.array([int(s[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


# ------------------------------------------------------------------ pack 1: vibrant (16)
def vibrant_rgb(rgb, name=""):
    hsv = rgb2hsv(rgb)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    green = (h > 0.16) & (h < 0.47) & (s > 0.15)
    s = s * 1.6 + 0.05 * (s > 0.08)
    h = np.where(green, h - 0.03, h)               # lime-leaning greens
    s = np.where(green, s * 1.1, s)
    v = np.where(green, v * 1.22 + 0.04, v)
    blue = (h > 0.5) & (h < 0.7) & (s > 0.2)
    h = np.where(blue, h - 0.04, h)               # azure water
    m = v.mean()
    v = m + (v - m) * 1.22
    v = np.clip(v, 0, 1) ** 0.88
    out = hsv2rgb(np.stack([h % 1, s, v], -1))
    return out


def make_vibrant(D):
    tiles = []
    for i, t in enumerate(D):
        if i >= NT:
            tiles.append(t); continue
        n = TILES[i]
        rgb = vibrant_rgb(dilate(t)[..., :3], n)
        if n in EMISSIVE:
            rgb = np.clip(rgb * 1.05, 0, 1)
        tiles.append(finish(rgb, t, 16))
    return tiles


# ------------------------------------------------------------------ pack 2: smooth (32)
def smooth_grade(rgb, name=""):
    rgb = saturate(rgb, 0.90)
    hsv = rgb2hsv(rgb)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    green = (h > 0.16) & (h < 0.47) & (s > 0.15)
    h = np.where(green, h - 0.035, h)            # olive, natural grass
    s = np.where(green, s * 0.85, s)
    v = np.where(green, v * 0.82, v)
    v = np.clip((v - 0.5) * 1.12 + 0.47, 0, 1)
    rgb = hsv2rgb(np.stack([h % 1, s, v], -1))
    rgb = rgb * np.array([1.02, 1.0, 0.965], np.float32)   # warm daylight
    x = np.clip(rgb, 0, 1)
    return x + 0.35 * (x * x * (3 - 2 * x) - x)            # gentle S-curve


def make_smooth(D):
    tiles = []
    ed = edge_dist(32)
    for i, t in enumerate(D):
        if i >= NT:
            tiles.append(np.zeros((32, 32, 4), np.float32)); continue
        n = TILES[i]
        cut = is_cut(t)
        src = dilate(t)[..., :3]
        wrap = not cut
        e = epx2x(src, wrap)
        c = resize(src, 32, wrap)
        m = 0.5 * e + 0.5 * c
        m = 0.65 * m + 0.35 * blur(m, 0.9, wrap)
        # detail: mottling + fine grain (seamless)
        organic = n in NATURAL or n in GREENS or "log" in n or "planks" in n or "wool" in n
        metal = n.endswith("_block") or n in {"glass", "window", "window_lit", "lamp", "checker", "barrier", "boost_pad"}
        amp_lo, amp_hi = (0.05, 0.035) if organic else ((0.015, 0.01) if metal else (0.035, 0.025))
        det = 1 + amp_lo * noise(32, 6, wrap) + amp_hi * noise(32, 32)
        m = m * det[..., None]
        if n not in NATURAL and not cut and n not in EMISSIVE:
            ao = 1 - 0.10 * np.exp(-ed / 1.6)
            m = m * ao[..., None]
        m = smooth_grade(m, n)
        if n in EMISSIVE:
            m = np.maximum(m, c * 0.95)
        tiles.append(finish(m, t, 32))
    return tiles


# ------------------------------------------------------------------ pack 3: modern (32)
S = 32


def tex_flat(base, lo=0.02, hi=0.012, cells=5):
    n = 1 + lo * noise(S, cells) + hi * noise(S, S)
    return base[None, None, :] * n[..., None]


def border(rgb, k=0.92, w=1):
    rgb = rgb.copy()
    rgb[:w] *= k; rgb[-w:] *= k; rgb[:, :w] *= k; rgb[:, -w:] *= k
    return rgb


def panel_shade(rgb, k=0.05):
    """Symmetric soft panel shading (edges equal on all sides -> seamless rows)."""
    ed = edge_dist(S) / (S / 2)
    return rgb * (1 - k + k * np.clip(ed * 1.6, 0, 1))[..., None]


def running_bond(row_h, brick_w, colours, mortar, jitter=0.06, offset=None, rounded=False):
    rgb = np.zeros((S, S, 3), np.float32)
    rows = S // row_h
    for r in range(rows):
        off = (brick_w // 2) * (r % 2) if offset is None else offset[r % len(offset)]
        for b in range(S // brick_w + 1):
            x0 = b * brick_w + off
            col = colours[RNG.integers(len(colours))] * (1 + RNG.uniform(-jitter, jitter))
            for y in range(r * row_h, r * row_h + row_h):
                for xx in range(x0, x0 + brick_w):
                    rgb[y, xx % S] = col
    rgb = rgb * (1 + 0.025 * noise(S, 8) + 0.02 * noise(S, S))[..., None]
    yy, xx = np.mgrid[0:S, 0:S]
    jm = np.zeros((S, S), bool)
    jm |= (yy % row_h) == row_h - 1
    for r in range(rows):
        off = (brick_w // 2) * (r % 2) if offset is None else offset[r % len(offset)]
        band = (yy // row_h) == r
        jm |= band & (((xx - off) % brick_w) == brick_w - 1)
    rgb[jm] = mortar * (1 + 0.03 * noise(S, S))[jm][:, None]
    if rounded:  # slight darkening next to joints
        near = blur(jm.astype(np.float32), 0.8)
        rgb = rgb * (1 - 0.18 * near)[..., None]
        rgb[jm] = mortar
    return rgb


def grid_tiles(n, colours, joint, jitter=0.04, jw=1):
    rgb = np.zeros((S, S, 3), np.float32)
    s = S // n
    for gy in range(n):
        for gx in range(n):
            c = colours[RNG.integers(len(colours))] * (1 + RNG.uniform(-jitter, jitter))
            rgb[gy * s:(gy + 1) * s, gx * s:(gx + 1) * s] = c
    rgb = rgb * (1 + 0.02 * noise(S, 6) + 0.012 * noise(S, S))[..., None]
    yy, xx = np.mgrid[0:S, 0:S]
    jm = ((yy % s) >= s - jw) | ((xx % s) >= s - jw)
    rgb[jm] = joint
    # bevel: light on top/left of each slab, shade bottom/right
    rgb[((yy % s) == 0) & ~jm] *= 1.04
    rgb[((xx % s) == 0) & ~jm] *= 1.03
    rgb[((yy % s) == s - jw - 1) & ~jm] *= 0.95
    return rgb


def planks_modern(base, dark):
    rgb = np.zeros((S, S, 3), np.float32)
    grain = stretched_noise(S, 32, 3)
    joints = [3, 19, 11, 27]
    for b in range(4):
        tone = base * (1 + RNG.uniform(-0.06, 0.06))
        rgb[b * 8:(b + 1) * 8] = tone
    rgb = rgb * (1 + 0.05 * grain + 0.015 * noise(S, S))[..., None]
    yy, xx = np.mgrid[0:S, 0:S]
    gap = (yy % 8) == 7
    for b in range(4):
        gap |= ((yy // 8) == b) & (xx == joints[b])
    rgb[gap] = dark
    rgb[(yy % 8) == 0] *= 1.04
    return rgb


def log_side_modern(bark, dark):
    st = stretched_noise(S, 4, 16)
    rgb = bark[None, None, :] * (1 + 0.08 * st + 0.03 * noise(S, S))[..., None]
    yy, xx = np.mgrid[0:S, 0:S]
    for x0 in (2, 9, 15, 22, 28):  # vertical bark grooves with gentle wobble, broken in places
        wob = np.round(0.8 * np.sin(yy[:, 0] * 0.35 + x0)).astype(int)
        gap = stretched_noise(S, 3, 1)[:, 0] > 0.5
        for y in range(S):
            if not gap[y]:
                rgb[y, (x0 + wob[y]) % S] = dark
                rgb[y, (x0 + wob[y] + 1) % S] *= 0.9
    return rgb


def ore_modern(stone_rgb, t_ore, t_stone):
    """Put the default ore's spots (where it differs from default stone) onto smooth stone."""
    diff = np.abs(t_ore[..., :3] - t_stone[..., :3]).sum(-1)
    m16 = (diff > 0.22).astype(np.float32)
    m32 = resize(np.repeat(m16[..., None], 3, -1), S)[..., 0]
    m32 = blur(m32, 0.6) > 0.42
    col = resize(t_ore[..., :3], S)
    col = saturate(col, 1.15) * 1.05
    rgb = stone_rgb.copy()
    rim = blur(m32.astype(np.float32), 0.9) > 0.08
    rgb[rim & ~m32] *= 0.86
    rgb[m32] = col[m32]
    return rgb


def log_top_modern(wood, bark, ring):
    yy, xx = np.mgrid[0:S, 0:S] + 0.5
    r = np.hypot(yy - S / 2, xx - S / 2) + 0.8 * noise(S, 4)
    rgb = wood[None, None, :] * (1 + 0.03 * noise(S, S))[..., None]
    rings = (np.sin(r * 1.25) > 0.75) & (r < 13)
    rgb[rings] = ring
    ed = edge_dist(S)
    rgb[ed < 2.5] = bark * (1 + 0.06 * noise(S, S))[ed < 2.5][:, None]
    return rgb


def glass_modern(t16, frame, streak, tint):
    a = t16[..., 3] >= 0.5
    rgb = np.zeros((16, 16, 3), np.float32) + tint
    yy, xx = np.mgrid[0:16, 0:16]
    edge = (xx == 0) | (xx == 15) | (yy == 0) | (yy == 15)
    rgb[a & edge] = frame
    rgb[a & ~edge] = streak
    up = np.kron(rgb, np.ones((2, 2, 1))).astype(np.float32)
    Y, X = np.mgrid[0:S, 0:S]
    fr = np.kron((a & edge).astype(np.float32), np.ones((2, 2))) > 0
    up[fr & ((Y == 0) | (X == 0))] *= 1.12   # aluminium highlight on outer lip
    up[fr & ((Y == S - 1) | (X == S - 1))] *= 0.85
    return up


def window_modern(glass_a, glass_b, frame, lit=False):
    yy, xx = np.mgrid[0:S, 0:S] + 0.5
    t = (yy / S)[..., None]
    rgb = glass_a * (1 - t) + glass_b * t
    refl = np.abs((xx + yy) - S * 0.75) < 3
    refl |= np.abs((xx + yy) - S * 1.05) < 1.2
    if not lit:
        rgb[refl] = rgb[refl] * 0.6 + 0.4
    else:
        g = np.exp(-((yy - S / 2) ** 2 + (xx - S / 2) ** 2) / (2 * 9 ** 2))
        rgb = rgb * (0.85 + 0.25 * g[..., None])
    fw = 3
    m = (xx < fw) | (xx > S - fw) | (yy < fw) | (yy > S - fw)
    mull = np.abs(xx - S / 2) < 1
    rgb[m | mull] = frame
    rgb[(yy < 1)] *= 1.08; rgb[(yy > S - 1)] *= 0.85
    return rgb


def lamp_modern():
    yy, xx = np.mgrid[0:S, 0:S] + 0.5
    g = np.exp(-((yy - S / 2) ** 2 + (xx - S / 2) ** 2) / (2 * 11 ** 2))
    warm = hexc("#fff4d6"); hot = hexc("#ffffff")
    rgb = warm * (0.82 + 0.18 * g[..., None]) + (hot - warm) * g[..., None] * 0.6
    ed = edge_dist(S)
    rgb[ed < 2] = hexc("#d9d6cf")
    rgb[(ed >= 2) & (ed < 3)] = hexc("#f2e2b8")
    return rgb


def dirt_modern(base):
    rgb = tex_flat(base, 0.05, 0.035, 6)
    rgb[noise(S, S) > 0.92] *= 0.8
    rgb[noise(S, S) > 0.95] *= 1.15
    return rgb


def grass_side_modern(dirt, grass, snow=False):
    rgb = tex_flat(dirt, 0.05, 0.035, 6)
    peb = noise(S, S) > 0.93
    rgb[peb] *= 0.82
    depth = 6 + 2.5 * stretched_noise(S, 2, 16)[0] + 1.5 * RNG.uniform(-1, 1, S)
    depth = np.clip(np.round(depth), 4, 10)
    yy = np.mgrid[0:S, 0:S][0]
    top = yy < depth[None, :]
    g = tex_flat(grass, 0.04, 0.05, 8)
    rgb[top] = g[top]
    lip = yy == depth[None, :]
    rgb[lip] *= 0.72
    return rgb


def modernize(t16, name):
    """Fallback: smooth/flatten the default tile at 32 px, cleaner colours."""
    cut = is_cut(t16)
    src = dilate(t16)[..., :3]
    wrap = not cut
    b = blur(src, 1.1, wrap)
    flat = b + 0.5 * (src - b)        # halve the pixel noise, keep the structure
    up = 0.6 * resize(flat, S, wrap) + 0.4 * epx2x(src, wrap, 0.12)
    up = blur(up, 0.5, wrap) * 0.5 + up * 0.5
    up = saturate(up, 0.95)
    up = np.clip(up * 1.04 + 0.01, 0, 1)
    if not cut and name not in NATURAL and name not in EMISSIVE:
        up = panel_shade(up, 0.06)
    return up


def make_modern(D):
    c = hexc
    custom = {
        "stone": lambda: border(tex_flat(c("#b3b6b9"), 0.03, 0.015, 4), 0.9),
        "planks": lambda: planks_modern(c("#c9a47b"), c("#7d5e3e")),
        "grass_top": lambda: tex_flat(c("#69a84a"), 0.05, 0.06, 7),
        "grass_side": lambda: grass_side_modern(c("#8a6446"), c("#69a84a")),
        "snowy_grass_side": lambda: grass_side_modern(c("#8a6446"), c("#eef3f7")),
        "dirt": lambda: dirt_modern(c("#8a6446")),
        "sand": lambda: tex_flat(c("#e3d4a6"), 0.025, 0.03, 6),
        "snow": lambda: tex_flat(c("#f2f6fa"), 0.015, 0.012, 5),
        "sandstone_top": lambda: border(tex_flat(c("#ddc995"), 0.02, 0.015, 5), 0.93),
        "sandstone_bottom": lambda: border(tex_flat(c("#d6c18b"), 0.02, 0.02, 5), 0.93),
        "sandstone_side": lambda: running_bond(8, 32, [c("#ddc995"), c("#d6c18b"), c("#e2cf9d")], c("#bfa874"), jitter=0.02, offset=[0]),
        "oak_log": lambda: log_side_modern(c("#6d5137"), c("#4d3926")),
        "log_top": lambda: log_top_modern(c("#c99f70"), c("#6d5137"), c("#b38b5f")),
        "bricks": lambda: running_bond(4, 16, [c("#b5603f"), c("#a85638"), c("#c06c49"), c("#9c4f35")], c("#d9d4cb"), jitter=0.03),
        "stone_bricks": lambda: grid_tiles(2, [c("#a4a7aa"), c("#adb0b3"), c("#9c9fa2")], c("#7c7f82")),
        "sidewalk": lambda: grid_tiles(2, [c("#c4c4c0"), c("#cbcbc7"), c("#bebeba")], c("#9b9b97"), jitter=0.02),
        "concrete": lambda: border(tex_flat(c("#e7e7e4"), 0.015, 0.01, 4), 0.95),
        "concrete_gray": lambda: border(tex_flat(c("#8f9194"), 0.02, 0.012, 4), 0.93),
        "asphalt": lambda: tex_flat(c("#3b3c3f"), 0.04, 0.07, 6),
        "window": lambda: window_modern(c("#9fc3d8"), c("#5d8199"), c("#3c4148")),
        "window_lit": lambda: window_modern(c("#ffe9a8"), c("#ffcf6a"), c("#3c4148"), lit=True),
        "lamp": lamp_modern,
        "iron_block": lambda: border(panel_shade(tex_flat(c("#d3d6d9"), 0.01, 0.008, 3), 0.08), 0.85),
        "coal_block": lambda: border(tex_flat(c("#2a2b2e"), 0.03, 0.03, 5), 0.8),
        "bookshelf": bookshelf_modern,
        "furnace_front": lambda: furnace_modern(True), "furnace_front_on": lambda: furnace_modern(True, True),
        "furnace_side": lambda: furnace_modern(), "furnace_top": lambda: border(steel("#b8bcc2"), 0.8),
        "chest_front": lambda: chest_modern("front"), "chest_side": lambda: chest_modern("side"),
        "chest_top": lambda: chest_modern("top"),
        "crafting_top": lambda: crafting_modern("top"), "crafting_side": lambda: crafting_modern("side"),
        "crafting_front": lambda: crafting_modern("front"),
        "gold_block": lambda: polished(D[T["gold_block"]], 1.1),
        "diamond_block": lambda: polished(D[T["diamond_block"]], 1.05),
        "obsidian": lambda: border(tex_flat(c("#16121f"), 0.03, 0.02, 5), 0.75),
        "door_top": lambda: two_tone(D[T["door_top"]], c("#5c5f66"), c("#e9e6df")),
        "door_bottom": lambda: two_tone(D[T["door_bottom"]], c("#5c5f66"), c("#e9e6df")),
        "ladder": lambda: two_tone(D[T["ladder"]], c("#6b6f76"), c("#d7dade")),
        "oak_leaves": lambda: leaves_modern(D[T["oak_leaves"]], c("#5aa04a")),
        "birch_leaves": lambda: leaves_modern(D[T["birch_leaves"]], c("#8cc45a")),
        "spruce_leaves": lambda: leaves_modern(D[T["spruce_leaves"]], c("#2f6e4a")),
        "water": lambda: tex_flat(c("#3aa0e0"), 0.06, 0.02, 4),
        "cobblestone": lambda: grid_tiles(4, [c("#9a9d9f"), c("#a9abad"), c("#8e9193")], c("#6e7173"), jitter=0.05),
    }
    for n in TILES:
        if n == "wool" or n.startswith("wool_"):
            custom[n] = (lambda nn: lambda: wool_modern(D[T[nn]]))(n)
    stone = custom["stone"]()
    custom["stone"] = lambda: stone
    for ore in ("coal_ore", "iron_ore", "gold_ore", "diamond_ore", "sulfur_ore"):
        custom[ore] = (lambda o: lambda: ore_modern(stone, D[T[o]], D[T["stone"]]))(ore)
    tiles = []
    for i, t in enumerate(D):
        if i >= NT:
            tiles.append(np.zeros((S, S, 4), np.float32)); continue
        n = TILES[i]
        if n == "glass":
            rgb = glass_modern(t, c("#4a5058"), c("#e4f5ff"), c("#cfe8f5"))
        elif n in custom:
            rgb = custom[n]()
        else:
            rgb = modernize(t, n)
        tiles.append(finish(rgb, t, S))
    return tiles


# ------------------------------------------------------------------ pack 4: medieval (16)
def medieval_rgb(rgb, name="", wrap=True, emissive=False, relief=1.0):
    h = lum(rgb)
    p = np.pad(h, 1, mode="wrap" if wrap else "edge")
    rel = p[:-2, :-2] - p[2:, 2:] + 0.5 * (p[:-2, 1:-1] - p[2:, 1:-1])
    out = rgb * (1 + 0.85 * relief * rel)[..., None]
    out = out * (1 + 0.035 * RNG.uniform(-1, 1, h.shape))[..., None]
    out = saturate(out, 0.88)
    out = out * np.array([1.06, 0.98, 0.84], np.float32)
    m = lum(out).mean()
    out = m + (out - m) * 1.12
    if not emissive:
        out = np.clip(out, 0, 1) ** 1.12 * 0.92
    return np.clip(out, 0, 1)


def make_medieval(D):
    tiles = []
    for i, t in enumerate(D):
        if i >= NT:
            tiles.append(t); continue
        n = TILES[i]
        rgb = medieval_rgb(dilate(t)[..., :3], n, wrap=not is_cut(t), emissive=n in EMISSIVE)
        tiles.append(finish(rgb, t, 16))
    return tiles


# ------------------------------------------------------------------ material categories
WOODS = {"planks", "oak_log", "log_top", "birch_log", "birch_log_top", "spruce_log", "spruce_log_top",
         "crafting_top", "crafting_side", "crafting_front", "chest_front", "chest_side", "chest_top",
         "bookshelf", "door_top", "door_bottom", "ladder", "bed_end_foot", "bed_end_head", "dead_bush"}
LEAVES = {"oak_leaves", "birch_leaves", "spruce_leaves"}
PLANTS = {"tall_grass", "dandelion", "poppy", "dead_bush", "sapling_oak", "sapling_birch", "sapling_spruce",
          "wheat_0", "wheat_1", "wheat_2", "wheat_3", "cactus_side", "cactus_top"}
SANDS = {"sand", "sandstone_side", "sandstone_top", "sandstone_bottom", "soul_sand"}
ORES = {"coal_ore", "iron_ore", "gold_ore", "diamond_ore", "sulfur_ore"}


def category(n):
    if n in EMISSIVE:
        return "emissive"
    if n in LEAVES:
        return "leaves"
    if n in PLANTS:
        return "plant"
    if n in ("grass_top", "grass_side", "snowy_grass_side", "path_top", "path_side", "farmland", "hay_top", "hay_side"):
        return "grass"
    if n in WOODS:
        return "wood"
    if n in SANDS:
        return "sand"
    if n in ("water", "ice"):
        return "water"
    if n in ORES:
        return "ore"
    if n.startswith("wool") or n.startswith("bed_"):
        return "wool"
    if n in ("dirt",):
        return "dirt"
    return "stone"


def ore_mask16(D, n):
    return np.abs(D[T[n]][..., :3] - D[T["stone"]][..., :3]).sum(-1) > 0.22


def opaque_edge(t16):
    """Opaque pixels touching a transparent pixel (4-neighbourhood, edge-padded)."""
    a = t16[..., 3] >= 0.5
    p = np.pad(a, 1, mode="edge")
    nb = p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return a & ~nb


def per_tile(D, fn, cell=16):
    tiles = []
    for i, t in enumerate(D):
        if i >= NT:
            tiles.append(np.zeros((cell, cell, 4), np.float32)); continue
        n = TILES[i]
        tiles.append(finish(fn(i, n, t), t, cell))
    return tiles


# ------------------------------------------------------------------ retro 8-bit (16, chunky 8x8 pixels, fixed palette)
RETRO_PAL = np.array([hexc(c) for c in (
    "#000000", "#1d1d29", "#3c3c4a", "#6b6b78", "#9a9aa5", "#c8c8cf", "#f4f4f4",
    "#3b2412", "#6a3f1c", "#9a6430", "#c99550", "#ecc98d",
    "#12361a", "#1f6b28", "#3aa33a", "#7fd04b", "#c6f06a",
    "#0f1e5a", "#2846b8", "#3f8cf0", "#8ecbff",
    "#5c0f12", "#b0221f", "#f04a2a", "#ff9a3c", "#ffd84a", "#fff4a8",
    "#4a1d6b", "#8a3fc4", "#f08ad0", "#2ad4d4", "#b0fff4")])


def quantize(rgb, pal):
    w = np.array([2.0, 4.0, 3.0], np.float32)
    d = (((rgb[..., None, :] - pal[None, None]) ** 2) * w).sum(-1)
    return pal[d.argmin(-1)]


def retro_rgb(rgb, chunky=True):
    if chunky and rgb.shape[0] % 2 == 0:
        h = rgb.shape[0]
        small = rgb.reshape(h // 2, 2, h // 2, 2, 3).mean((1, 3))
        rgb = np.kron(small, np.ones((2, 2, 1)))
    rgb = saturate(rgb, 1.35)
    m = lum(rgb).mean()
    rgb = np.clip(m + (rgb - m) * 1.25, 0, 1)
    return quantize(rgb, RETRO_PAL)


def make_retro(D):
    return per_tile(D, lambda i, n, t: retro_rgb(dilate(t)[..., :3]))


# ------------------------------------------------------------------ toon (16, flat cel colours + dark outlines)
def kmeans(px, k, iters=8):
    l = lum(px)
    qs = np.quantile(l, np.linspace(0.1, 0.9, k))
    cent = np.stack([px[np.argmin(np.abs(l - q))] for q in qs])
    for _ in range(iters):
        lab = ((px[:, None] - cent[None]) ** 2).sum(-1).argmin(1)
        for j in range(k):
            if (lab == j).any():
                cent[j] = px[lab == j].mean(0)
    return lab, cent


def toon_tile(i, n, t):
    cut = is_cut(t)
    a = t[..., 3] >= 0.5
    src = dilate(t)[..., :3]
    sm = blur(src, 0.7, not cut)
    k = 4 if n in ORES or category(n) in ("wood", "emissive") or n in ("tnt_side", "tnt_top", "mega_tnt_side", "mega_tnt_top", "bookshelf", "furnace_front", "furnace_front_on", "crafting_front", "crafting_top") else 3
    lab, cent = kmeans(sm[a] if a.any() else sm.reshape(-1, 3), k)
    full = ((sm.reshape(-1, 3)[:, None] - cent[None]) ** 2).sum(-1).argmin(1).reshape(16, 16)
    cent = np.clip(saturate(cent, 1.45) * 1.10 + 0.02, 0, 1)
    if n in ORES:  # keep ore spots readable
        om = ore_mask16(D_GLOBAL, n)
    rgb = cent[full]
    L = lum(cent)
    # outlines on the darker side of strong cel boundaries
    out = np.zeros((16, 16), bool)
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        nb = np.roll(np.roll(full, -dy, 0), -dx, 1)
        out |= (np.abs(L[full] - L[nb]) > 0.16) & (L[full] < L[nb])
    if n in ORES:
        rgb[om] = np.clip(saturate(src[om], 1.6) * 1.15, 0, 1)
        p = np.pad(om, 1, mode="wrap")
        ring = (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & ~om
        out |= ring
    dark = np.clip(rgb * 0.30, 0, 1)
    if n not in EMISSIVE:
        rgb[out] = dark[out]
    base_dark = np.clip(cent[np.argmin(L)] * 0.28, 0, 1)
    if cut:
        e = opaque_edge(t)
        rgb[e] = base_dark
    elif n not in EMISSIVE and n != "water":
        rgb[0, :] = base_dark; rgb[-1, :] = base_dark; rgb[:, 0] = base_dark; rgb[:, -1] = base_dark
    return rgb


def make_toon(D):
    return per_tile(D, toon_tile)


# ------------------------------------------------------------------ neon / sci-fi (16, dark + glowing lines)
NEON = {"grass": hexc("#39ff88"), "leaves": hexc("#39ff88"), "plant": hexc("#7dff4a"), "wood": hexc("#ff3df0"),
        "sand": hexc("#ffb000"), "water": hexc("#2a8bff"), "stone": hexc("#00e5ff"), "ore": hexc("#00e5ff"),
        "wool": hexc("#b46bff"), "dirt": hexc("#ff7a1a"), "emissive": hexc("#ffffff")}


def neon_tile(i, n, t):
    cat = category(n)
    src = dilate(t)[..., :3]
    if n in EMISSIVE:
        return np.clip(saturate(src, 1.4) * 1.15, 0, 1)
    cut = is_cut(t)
    acc = NEON[cat]
    if n.startswith("wool_") or n in ("concrete", "concrete_gray", "checker", "curb_red", "curb_white"):
        hsv = rgb2hsv(src.mean((0, 1))[None, None])[0, 0]
        if hsv[1] > 0.25:
            acc = hsv2rgb(np.array([[[hsv[0], 0.9, 1.0]]], np.float32))[0, 0]
    L = lum(src)
    base = 0.035 + 0.10 * L[..., None] * (0.35 + 0.65 * acc[None, None] * 0.5) + acc * 0.025
    e = np.abs(L - blur(L, 1.0, not cut))
    thr = max(0.035, np.quantile(e, 0.80))
    line = e > thr
    yy, xx = np.mgrid[0:16, 0:16]
    if cat in ("stone", "wood", "ore", "wool") and not cut:
        frame = ((xx == 2) | (xx == 13) | (yy == 2) | (yy == 13)) & (xx >= 2) & (xx <= 13) & (yy >= 2) & (yy <= 13)
        line = (line & (xx > 3) & (xx < 12) & (yy > 3) & (yy < 12)) | frame
        rnd = np.random.default_rng(i)
        for _ in range(2):  # little circuit traces with end pads
            y0 = int(rnd.integers(5, 11)); x0 = 2; x1 = int(rnd.integers(6, 11))
            line[y0, x0:x1] = True; line[y0 - 1:y0 + 2, x1 - 1:x1 + 1] = True
    if cut:
        line = line | opaque_edge(t)
    if n == "water":
        line = (np.sin(xx * 0.8 + np.sin(yy * 0.9) * 1.5 + yy * 0.35) > 0.85)
    glow = blur(line.astype(np.float32), 0.9, not cut)
    rgb = base + acc * glow[..., None] * 0.55
    rgb[line] = acc * 0.85 + 0.15
    if n in ORES:
        om = ore_mask16(D_GLOBAL, n)
        oc = saturate(src, 2.2)
        oc = oc / np.maximum(oc.max(-1, keepdims=True), 1e-3)
        rgb[om] = oc[om]
    if not cut and n != "water":  # keep block borders dark (no bright seams)
        rgb[0, :] *= 0.5; rgb[-1, :] *= 0.5; rgb[:, 0] *= 0.5; rgb[:, -1] *= 0.5
    return np.clip(rgb, 0, 1)


def make_neon(D):
    return per_tile(D, neon_tile)


# ------------------------------------------------------------------ pastel / candy (16)
def pastel_rgb(rgb, wrap=True, soften=True):
    if soften:
        rgb = 0.55 * rgb + 0.45 * blur(rgb, 0.8, wrap)
    hsv = rgb2hsv(rgb)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    green = (h > 0.16) & (h < 0.47)
    h = np.where(green, h + 0.05, h)                      # mint greens
    h = np.where((h > 0.04) & (h < 0.12) & (s > 0.2), h - 0.02, h)  # peachy woods
    s = 0.42 * s + 0.06
    v = 0.74 + 0.26 * v
    out = hsv2rgb(np.stack([h % 1, s, v], -1))
    grey = (hsv[..., 1] < 0.12)[..., None]
    out = np.where(grey, out + np.array([0.03, -0.01, 0.06], np.float32), out)   # lavender greys
    return np.clip(out, 0, 1)


def make_pastel(D):
    return per_tile(D, lambda i, n, t: pastel_rgb(dilate(t)[..., :3], not is_cut(t)) if n not in EMISSIVE
                    else np.clip(dilate(t)[..., :3] * 0.6 + 0.4, 0, 1))


# ------------------------------------------------------------------ autumn (16)
AUTUMN_HUE = {"grass_top": 0.085, "grass_side": 0.085, "oak_leaves": 0.03, "birch_leaves": 0.13,
              "spruce_leaves": 0.0, "tall_grass": 0.10, "sapling_oak": 0.04, "sapling_birch": 0.12,
              "path_side": 0.085, "wheat_0": 0.11, "wheat_1": 0.11, "wheat_2": 0.11}


def autumn_tile(i, n, t):
    src = dilate(t)[..., :3]
    hsv = rgb2hsv(src)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    green = (h > 0.15) & (h < 0.47) & (s > 0.12)
    if n in AUTUMN_HUE and n != "spruce_leaves":
        tgt = AUTUMN_HUE[n]
        h = np.where(green, tgt + (h - 0.30) * 0.35, h)
        s = np.where(green, np.clip(s * 1.25 + 0.1, 0, 1), s)
        v = np.where(green, v * 1.05, v)
    elif n == "spruce_leaves":
        h = np.where(green, 0.20, h); s = np.where(green, s * 0.8, s); v = np.where(green, v * 0.85, v)
    else:
        s = s * 1.05
    rgb = hsv2rgb(np.stack([h % 1, s, v], -1))
    if n == "grass_top":  # fallen leaves
        rnd = np.random.default_rng(7)
        cols = [hexc("#c0391b"), hexc("#e0731c"), hexc("#7a3b12"), hexc("#f2b233")]
        for _ in range(9):
            y, x = rnd.integers(0, 16, 2)
            c = cols[rnd.integers(len(cols))]
            rgb[y, x] = c; rgb[y, (x + 1) % 16] = c * 0.85
    if n in LEAVES and n != "spruce_leaves":
        rnd = np.random.default_rng(i)
        m = rnd.random((16, 16)) < 0.12
        rgb[m] = rgb[m] * np.array([1.15, 0.7, 0.5], np.float32)
    if n == "water":
        rgb = rgb * np.array([0.75, 0.95, 0.85], np.float32)
    if n not in EMISSIVE:
        rgb = rgb * np.array([1.07, 0.99, 0.84], np.float32)
    return np.clip(rgb, 0, 1)


def make_autumn(D):
    return per_tile(D, autumn_tile)


# ------------------------------------------------------------------ winter (16)
def winter_tile(i, n, t):
    src = dilate(t)[..., :3]
    cat = category(n)
    snow = D_GLOBAL[T["snow"]][..., :3] * np.array([0.96, 0.99, 1.04], np.float32)
    rnd = np.random.default_rng(100 + i)
    if n in EMISSIVE:
        return src
    if n in ("grass_top", "path_top", "farmland", "hay_top"):
        rgb = snow * 0.88 + src * 0.12
    elif n in ("grass_side", "path_side", "snowy_grass_side"):
        rgb = winter_cold(D_GLOBAL[T["snowy_grass_side"]][..., :3])
        # icicle-ish drips below the snow cap
        for x in range(16):
            d = 3 + int(rnd.integers(0, 3))
            rgb[:d, x] = snow[:d, x]
    elif cat in ("leaves", "plant"):
        rgb = winter_cold(src) * 0.45 + hexc("#e6f3ff") * 0.55
        m = rnd.random((16, 16)) < 0.16
        rgb[m] = 1.0
        if n == "spruce_leaves":
            rgb = winter_cold(src) * 0.75 + hexc("#e6f3ff") * 0.25
            rgb[::3][rnd.random((6, 16)) < 0.5] = hexc("#ffffff")
    elif n == "water":
        rgb = hexc("#a9dcf2") * (0.85 + 0.3 * lum(src)[..., None])
    elif cat == "sand":
        rgb = winter_cold(src) * 0.55 + snow * 0.45
    else:
        rgb = winter_cold(src)
        if n.endswith("_top"):
            rgb = rgb * 0.6 + snow * 0.4
    return np.clip(rgb, 0, 1)


def winter_cold(rgb):
    rgb = saturate(rgb, 0.55)
    rgb = rgb * np.array([0.90, 0.98, 1.12], np.float32) * 1.06 + 0.03
    return np.clip(rgb, 0, 1)


def make_winter(D):
    return per_tile(D, winter_tile)


# ------------------------------------------------------------------ sketch / pencil (32)
GRAPHITE = hexc("#3a3c44")
PAPER = hexc("#f4f1e8")


def sketch_tile(i, n, t, cell=32):
    cut = is_cut(t)
    src = dilate(t)[..., :3]
    up = resize(src, cell, not cut)
    if n in EMISSIVE:
        return np.clip(PAPER * 0.25 + saturate(up, 1.3) * 0.8, 0, 1)
    L = blur(lum(up), 0.6, not cut)
    p = np.pad(L, 1, mode="wrap" if not cut else "edge")
    gx = p[1:-1, 2:] - p[1:-1, :-2]; gy = p[2:, 1:-1] - p[:-2, 1:-1]
    g = np.hypot(gx, gy)
    stroke = g > max(0.07, np.quantile(g, 0.82))
    d = np.clip((0.78 - L) / 0.6, 0, 1)
    yy, xx = np.mgrid[0:cell, 0:cell]
    hatch = np.zeros((cell, cell))
    hatch = np.where((d > 0.25) & ((xx + yy) % 4 == 0), 0.45, hatch)
    hatch = np.where((d > 0.55) & ((xx - yy) % 4 == 0), 0.6, hatch)
    hatch = np.where((d > 0.8) & ((xx + yy) % 4 == 2), 0.7, hatch)
    paper = PAPER * (1 + 0.025 * noise(cell, cell))[..., None]
    wash = paper * 0.78 + saturate(up, 1.1) * 0.22
    ink = np.maximum(hatch, stroke * 0.85)
    rgb = wash * (1 - ink[..., None]) + GRAPHITE * ink[..., None]
    if cut:
        e = np.kron(opaque_edge(t), np.ones((cell // 16, cell // 16))) > 0
        rgb[e] = GRAPHITE
    elif n != "water":
        rgb[0, :] = GRAPHITE; rgb[:, 0] = GRAPHITE
        rgb[-1, :] = rgb[-1, :] * 0.4 + GRAPHITE * 0.6; rgb[:, -1] = rgb[:, -1] * 0.4 + GRAPHITE * 0.6
    return np.clip(rgb, 0, 1)


def make_sketch(D):
    return per_tile(D, sketch_tile, 32)


# ------------------------------------------------------------------ extra modern tiles (32)
def two_tone(t16, dark, light, smooth=0.7):
    cut = is_cut(t16)
    src = dilate(t16)[..., :3]
    L = lum(src)
    a = t16[..., 3] >= 0.5
    lo, hi = (np.quantile(L[a], 0.05), np.quantile(L[a], 0.95)) if a.any() else (0, 1)
    k = np.clip((L - lo) / max(hi - lo, 1e-3), 0, 1)
    k = resize(np.repeat(k[..., None], 3, -1), S, not cut)[..., 0]
    k = blur(k, smooth, not cut)
    k = np.clip((k - 0.5) * 1.6 + 0.5, 0, 1)
    return dark[None, None] * (1 - k[..., None]) + light[None, None] * k[..., None]


def bookshelf_modern():
    rgb = tex_flat(hexc("#ecebe7"), 0.01, 0.01, 4)
    rnd = np.random.default_rng(5)
    cols = [hexc(c) for c in ("#2f4858", "#c75d4a", "#e8b04b", "#5b8c6e", "#33658a", "#86644e", "#9aa5b1", "#d9d0c1")]
    for r in range(2):
        y0, y1 = 3 + r * 15, 15 + r * 15
        x = 3
        while x < S - 3:
            w = int(rnd.integers(2, 5)); h = int(rnd.integers(8, 12))
            c = cols[rnd.integers(len(cols))]
            rgb[y1 - h:y1, x:min(x + w, S - 3)] = c * (1 + 0.04 * rnd.uniform(-1, 1))
            rgb[y1 - h:y1, x] *= 0.85
            x += w + (1 if rnd.random() < 0.3 else 0)
        rgb[y1:y1 + 2, 1:S - 1] = hexc("#d2d0ca")
    rgb = border(border(rgb, 0.88, 1), 0.97, 2)
    return rgb


def steel(base="#c4c8cd"):
    return hexc(base)[None, None] * (1 + 0.05 * stretched_noise(S, 32, 2) + 0.01 * noise(S, S))[..., None]


def furnace_modern(front=False, on=False):
    rgb = border(steel(), 0.82)
    if front:
        rgb[5:9, 4:28] = hexc("#2b2e33")
        for x in (8, 14, 20, 26):
            rgb[6:8, x - 1:x + 1] = hexc("#9aa0a8")
        door = np.zeros((S, S), bool); door[12:28, 4:28] = True
        rgb[door] = hexc("#16181c")
        if on:
            yy, xx = np.mgrid[0:S, 0:S]
            g = np.exp(-((yy - 24) ** 2 / 30 + (xx - 16) ** 2 / 90))
            fire = hexc("#ff8a1e") * g[..., None] + hexc("#ffd36b") * (g ** 3)[..., None]
            rgb[door] = np.clip(rgb[door] + fire[door], 0, 1)
        rgb[12, 4:28] = hexc("#5a6068"); rgb[11, 6:26] = hexc("#e2e5e8")   # handle
    return rgb


def chest_modern(kind):
    rgb = planks_modern(hexc("#b98a5e"), hexc("#7a5434"))
    rgb = border(rgb, 0.6, 2)
    if kind == "front":
        rgb[13:21, 13:19] = hexc("#cfd3d8"); rgb[14:20, 14:18] = hexc("#8d939b")
    if kind in ("front", "side"):
        rgb[11, 2:S - 2] = hexc("#5c3e25")
    return rgb


def crafting_modern(kind):
    if kind == "top":
        rgb = tex_flat(hexc("#d8b98d"), 0.02, 0.02, 4)
        for k in (11, 21):
            rgb[k, 3:S - 3] = hexc("#8b6a45"); rgb[3:S - 3, k] = hexc("#8b6a45")
        return border(rgb, 0.6, 2)
    rgb = planks_modern(hexc("#c9a47b"), hexc("#7d5e3e"))
    rgb[:5] = hexc("#d8b98d"); rgb[4] = hexc("#7d5e3e")
    if kind == "front":
        rgb[9:24, 7:9] = hexc("#6b5038"); rgb[9:13, 5:12] = hexc("#9aa0a8")      # hammer
        rgb[10:26, 20:22] = hexc("#6b5038"); rgb[18:26, 22:27] = hexc("#c7ccd2")  # saw
    return border(rgb, 0.7)


def wool_modern(t16):
    c = dilate(t16)[..., :3].mean((0, 1))
    c = saturate(c[None, None], 1.15)[0, 0]
    yy, xx = np.mgrid[0:S, 0:S]
    knit = 1 + 0.035 * (((xx // 2 + yy) % 4) < 2) - 0.0175
    return c[None, None] * (knit * (1 + 0.015 * noise(S, S)))[..., None]


def polished(t16, k=1.1):
    c = saturate(dilate(t16)[..., :3].mean((0, 1))[None, None], 1.2)[0, 0] * k
    yy, xx = np.mgrid[0:S, 0:S]
    sheen = np.exp(-(((xx + yy) - S * 0.7) ** 2) / 40) * 0.12
    rgb = c[None, None] * (1 + 0.008 * noise(S, S))[..., None] + sheen[..., None]
    return border(panel_shade(rgb, 0.08), 0.8)


def leaves_modern(t16, base):
    rgb = two_tone(t16, base * 0.72, np.clip(base * 1.25, 0, 1))
    return rgb


# ------------------------------------------------------------------ gradient-map helpers
def ramp(stops):
    pos = np.array([p for p, _ in stops], np.float32)
    cols = np.stack([hexc(c) for _, c in stops])
    return pos, cols


def gmap(t, rp):
    pos, cols = rp
    t = np.clip(t, 0, 1)
    return np.stack([np.interp(t, pos, cols[:, k]) for k in range(3)], -1).astype(np.float32)


def tone(src, gain=1.5, bias=0.0):
    L = lum(src)
    m = L.mean()
    return np.clip(m + bias + (L - m) * gain, 0, 1)


def gradient_pack(D, ramps, extra=None, gain=1.6):
    """Re-colour every tile through a per-category colour ramp (structure from luminance)."""
    def fn(i, n, t):
        src = dilate(t)[..., :3]
        if n in EMISSIVE:
            return np.clip(saturate(src, 1.2) * 1.08, 0, 1)
        cat = category(n)
        key = n if n in ramps else cat
        if key not in ramps:
            key = "stone"
        rgb = gmap(tone(src, gain), ramps[key])
        if cat == "ore":
            om = ore_mask16(D_GLOBAL, n)
            oc = ramps.get("_ore_fn", lambda c: np.clip(saturate(c, 1.6) * 1.1, 0, 1))(src)
            rgb[om] = oc[om]
        if cat == "wool" or n in ("checker", "curb_red", "curb_white", "tnt_side", "tnt_top", "mega_tnt_side", "mega_tnt_top", "bookshelf"):
            rgb = rgb * 0.5 + ramps.get("_keep", lambda c: c)(src) * 0.5
        if extra:
            rgb = extra(i, n, t, rgb)
        return np.clip(rgb, 0, 1)
    return per_tile(D, fn)


# ------------------------------------------------------------------ noir (16)
def make_noir(D):
    def fn(i, n, t):
        src = dilate(t)[..., :3]
        if n in EMISSIVE or n == "poppy":
            return np.clip(saturate(src, 1.5) * 1.1, 0, 1)   # the only colour left: fire & red
        L = tone(src, 1.9)
        L = 1 / (1 + np.exp(-(L - 0.5) * 7))
        L = np.round(L * 5) / 5
        L = L * (1 + 0.04 * RNG.uniform(-1, 1, L.shape))
        rgb = np.repeat(L[..., None], 3, -1) * np.array([0.98, 0.99, 1.02], np.float32)
        if is_cut(t):
            rgb[opaque_edge(t)] *= 0.25
        return np.clip(rgb, 0, 1)
    return per_tile(D, fn)


# ------------------------------------------------------------------ nether (16)
NETHER = {
    "stone": ramp([(0, "#1a0506"), (0.35, "#4d0d0f"), (0.65, "#7a1c1a"), (1, "#b2463a")]),
    "grass": ramp([(0, "#2a0306"), (0.4, "#7a0a18"), (0.75, "#c41e2f"), (1, "#ff5a4a")]),
    "grass_side": ramp([(0, "#1a0506"), (0.4, "#4d0d0f"), (0.7, "#8e1b20"), (1, "#d4313a")]),
    "leaves": ramp([(0, "#3a0208"), (0.5, "#8a0d1d"), (1, "#e83b3b")]),
    "plant": ramp([(0, "#3a0208"), (0.5, "#b0182a"), (1, "#ff7a3c")]),
    "wood": ramp([(0, "#1e0618"), (0.45, "#4f1035"), (0.8, "#7d2051"), (1, "#a8467a")]),
    "sand": ramp([(0, "#120a08"), (0.5, "#3b2a23"), (1, "#6b5244")]),
    "dirt": ramp([(0, "#120a08"), (0.5, "#3b2a23"), (1, "#5f4636")]),
    "water": ramp([(0, "#5a0a00"), (0.5, "#c23a00"), (1, "#ff9a2a")]),
    "wool": ramp([(0, "#1a0506"), (1, "#c24a3a")]),
    "ore": ramp([(0, "#1a0506"), (0.35, "#4d0d0f"), (0.65, "#7a1c1a"), (1, "#b2463a")]),
    "_ore_fn": lambda c: np.clip(saturate(c, 0.2) * 0.4 + hexc("#ffd36b") * 0.7, 0, 1),
}


def nether_extra(i, n, t, rgb):
    if n == "glass":
        rgb[...] = hexc("#ff7a2a")
    if n in ("grass_side", "snowy_grass_side", "path_side"):
        pass
    return rgb


def make_nether(D):
    r = dict(NETHER)
    r["grass_side"] = NETHER["grass_side"]
    r["snowy_grass_side"] = NETHER["grass_side"]
    return gradient_pack(D, r, nether_extra)


# ------------------------------------------------------------------ ocean (16)
OCEAN = {
    "stone": ramp([(0, "#0c3b45"), (0.45, "#2a7f86"), (0.75, "#5fb8b0"), (1, "#a8e6d8")]),
    "grass": ramp([(0, "#05392f"), (0.5, "#13806b"), (1, "#4fd4a8")]),
    "leaves": ramp([(0, "#043a35"), (0.5, "#0f7d6a"), (1, "#56e0b8")]),
    "plant": ramp([(0, "#7a1f4a"), (0.5, "#ff6f91"), (1, "#ffd0dc")]),   # corals
    "wood": ramp([(0, "#3d4a52"), (0.5, "#8a9aa3"), (1, "#d4dde0")]),     # driftwood
    "sand": ramp([(0, "#b89a86"), (0.5, "#f0d9c8"), (1, "#fff4ea")]),
    "dirt": ramp([(0, "#3e3a36"), (0.5, "#6f675e"), (1, "#a59a8a")]),
    "water": ramp([(0, "#0068b8"), (0.5, "#00a8e8"), (1, "#8ff0ff")]),
    "wool": ramp([(0, "#0c3b45"), (1, "#c8fff4")]),
    "ore": ramp([(0, "#0c3b45"), (0.45, "#2a7f86"), (0.75, "#5fb8b0"), (1, "#a8e6d8")]),
    "_ore_fn": lambda c: np.clip(saturate(c, 1.8) * 1.2 + 0.05, 0, 1),
}


def ocean_extra(i, n, t, rgb):
    if n in ("stone_bricks", "bricks", "cobblestone"):   # prismarine-like glints
        m = RNG.random(rgb.shape[:2]) < 0.06
        rgb[m] = hexc("#c8fff4")
    return rgb


def make_ocean(D):
    return gradient_pack(D, OCEAN, ocean_extra)


# ------------------------------------------------------------------ desert (16)
DESERT = {
    "stone": ramp([(0, "#5a3a22"), (0.4, "#a8703f"), (0.75, "#d9a066"), (1, "#f5d3a0")]),
    "grass": ramp([(0, "#5e5222"), (0.5, "#a89a4a"), (1, "#e0d08a")]),
    "leaves": ramp([(0, "#2f3d14"), (0.5, "#6e7a2a"), (1, "#b8b85a")]),
    "plant": ramp([(0, "#5e4a22"), (0.5, "#b89a4a"), (1, "#f0dc8a")]),
    "wood": ramp([(0, "#6b4a2e"), (0.5, "#c49a6c"), (1, "#f2dcb4")]),
    "sand": ramp([(0, "#c8902e"), (0.5, "#f0c25a"), (1, "#ffe9a8")]),
    "dirt": ramp([(0, "#7a3e1c"), (0.5, "#b8662e"), (1, "#e09a56")]),
    "water": ramp([(0, "#00797a"), (0.5, "#18c4b8"), (1, "#a8fff0")]),
    "wool": ramp([(0, "#6b3a1c"), (1, "#ffe0b0")]),
    "ore": ramp([(0, "#5a3a22"), (0.4, "#a8703f"), (0.75, "#d9a066"), (1, "#f5d3a0")]),
}


def desert_extra(i, n, t, rgb):
    if category(n) in ("stone", "sand", "dirt", "grass") and not is_cut(t):
        m = RNG.random(rgb.shape[:2]) < 0.07
        rgb[m] *= 1.12
    return rgb


def make_desert(D):
    return gradient_pack(D, DESERT, desert_extra, gain=1.4)


# ------------------------------------------------------------------ wild / jungle (16)
def moss_overlay(rgb, t, i, amount=0.45, top_bias=True):
    rnd = np.random.default_rng(1000 + i)
    n1 = blur(rnd.uniform(-1, 1, (16, 16)).astype(np.float32), 1.2) * 3
    yy = np.mgrid[0:16, 0:16][0]
    bias = (1 - yy / 15) * 0.9 if top_bias else 0
    m = (n1 + bias) > (1 - amount * 2)
    moss = hexc("#3f6d1f") * (0.75 + 0.45 * rnd.random((16, 16)))[..., None]
    out = rgb.copy()
    out[m] = moss[m]
    return out


def vines(rgb, i, count=3):
    rnd = np.random.default_rng(2000 + i)
    out = rgb.copy()
    for _ in range(count):
        x = int(rnd.integers(0, 16)); ln = int(rnd.integers(6, 16))
        for y in range(ln):
            out[y, x] = hexc("#1f4d12") if y % 3 else hexc("#4f8f22")
            if rnd.random() < 0.35:
                out[y, (x + (1 if rnd.random() < 0.5 else -1)) % 16] = hexc("#5aa02a")
            if rnd.random() < 0.25:
                x = (x + (1 if rnd.random() < 0.5 else -1)) % 16
    return out


def wild_tile(i, n, t):
    src = dilate(t)[..., :3]
    cat = category(n)
    if n in EMISSIVE:
        return src
    hsv = rgb2hsv(src)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    green = (h > 0.15) & (h < 0.47) & (s > 0.12)
    h = np.where(green, 0.30 + (h - 0.30) * 0.6, h)
    s = np.where(green, np.clip(s * 1.35 + 0.1, 0, 1), s * 0.9)
    v = np.where(green, v * 0.72, v * 0.82)
    rgb = hsv2rgb(np.stack([h % 1, s, v], -1))
    m = lum(rgb).mean()
    rgb = np.clip(m + (rgb - m) * 1.3, 0, 1)
    if n in ("grass_top",):
        rnd = np.random.default_rng(9)
        for _ in range(4):   # tiny jungle flowers
            y, x = rnd.integers(1, 15, 2)
            rgb[y, x] = [hexc("#ff4f7a"), hexc("#ffd23f"), hexc("#b06bff")][rnd.integers(3)]
    if n in ("grass_side", "path_side"):   # long overgrowth hanging down
        g = D_GLOBAL[T["grass_top"]][..., :3] * np.array([0.55, 0.78, 0.4], np.float32)
        rnd = np.random.default_rng(i)
        for x in range(16):
            d = int(rnd.integers(5, 13))
            rgb[:d, x] = g[:d, x] * (0.8 + 0.3 * rnd.random())
    if cat == "stone" and not is_cut(t) and n not in ("glass", "window", "iron_block", "gold_block", "diamond_block", "lamp"):
        rgb = moss_overlay(rgb, t, i, 0.42)
        rgb = vines(rgb, i, 2)
    if cat == "wood" and not is_cut(t):
        rgb = moss_overlay(rgb, t, i, 0.25)
        if n in ("oak_log", "birch_log", "spruce_log"):
            rgb = vines(rgb, i, 3)
    if n == "water":
        rgb = gmap(tone(src, 1.4), ramp([(0, "#0f2e22"), (0.5, "#2c5e3c"), (1, "#6f9a5a")]))
    if n == "sand":
        rgb = rgb * np.array([0.7, 0.68, 0.55], np.float32)
    if cat == "leaves":
        rgb = rgb * 0.85
    return np.clip(rgb, 0, 1)


def make_wild(D):
    return per_tile(D, wild_tile)


# ------------------------------------------------------------------ elite / luxury (32)
def marble(base, vein, strength=0.6, scale=1.0, seed=0):
    rnd = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    turb = noise(S, 4) * 2.2 + noise(S, 8) * 1.0
    k = 2 * np.pi / S
    f = np.abs(np.sin((xx * 1 + yy * 1) * k * scale + turb * 1.6 + rnd.uniform(0, 6)))
    v = np.clip((0.12 - f) / 0.12, 0, 1) ** 1.5 * strength
    v2 = np.clip((0.05 - np.abs(np.sin((xx * 2 - yy) * k + turb * 2.3))) / 0.05, 0, 1) * strength * 0.5
    vv = np.maximum(v, v2)
    rgb = base[None, None] * (1 + 0.025 * noise(S, 6))[..., None]
    return rgb * (1 - vv[..., None]) + vein[None, None] * vv[..., None]


GOLD = hexc("#d9ae4a")


def gold_trim(rgb, w=1, inset=1):
    """Gold inlay frame, inset so the block border itself stays dark (no bright seams)."""
    rgb = border(rgb.copy(), 0.55)
    a, b = inset, S - inset
    rgb[a:a + w, a:b] = GOLD * 1.1; rgb[b - w:b, a:b] = GOLD * 0.8
    rgb[a:b, a:a + w] = GOLD; rgb[a:b, b - w:b] = GOLD * 0.85
    return rgb


def marble_tiles(base, vein):
    rgb = marble(base, vein, 0.5, seed=3)
    yy, xx = np.mgrid[0:S, 0:S]
    rgb[(yy == 15) | (yy == 16) | (xx == 15) | (xx == 16)] = GOLD
    return border(rgb, 0.8)


def walnut(dark=False):
    base = hexc("#4a2c1a") if not dark else hexc("#2f1c12")
    grain = stretched_noise(S, 32, 3)
    rgb = base[None, None] * (1 + 0.14 * grain + 0.03 * noise(S, S))[..., None]
    yy, xx = np.mgrid[0:S, 0:S]
    sheen = np.exp(-((yy - 9) ** 2) / 18) * 0.08
    return rgb + sheen[..., None]


def lawn(base="#2f6b2a"):
    yy, xx = np.mgrid[0:S, 0:S]
    stripe = np.where((xx // 8) % 2 == 0, 1.06, 0.94)
    return hexc(base)[None, None] * (stripe * (1 + 0.05 * noise(S, S) + 0.03 * noise(S, 6)))[..., None]


def elite_fallback(t16, n):
    rgb = modernize(t16, n)
    hsv = rgb2hsv(rgb)
    s = np.clip(hsv[..., 1] * 1.15, 0, 1); v = np.clip((hsv[..., 2] - 0.5) * 1.2 + 0.47, 0, 1)
    rgb = hsv2rgb(np.stack([hsv[..., 0], s, v], -1))
    hi = np.clip((lum(rgb) - 0.7) / 0.3, 0, 1)[..., None]
    return rgb * (1 - hi * 0.3) + GOLD * hi * 0.3


def make_elite(D):
    c = hexc
    W_MARBLE, VEIN = c("#eeebe6"), c("#8e8a86")
    custom = {
        "stone": lambda: border(marble(W_MARBLE, VEIN, seed=1), 0.92),
        "cobblestone": lambda: gold_trim(border(marble(c("#2b2a2e"), c("#8c8a92"), 0.5, seed=2), 0.8), 1),
        "stone_bricks": lambda: marble_tiles(W_MARBLE, VEIN),
        "bricks": lambda: running_bond(8, 16, [c("#1f1e22"), c("#2a292e"), c("#25242a")], GOLD, jitter=0.03),
        "planks": lambda: gold_trim(walnut(), 1),
        "oak_log": lambda: walnut(True) * 0.9,
        "log_top": lambda: gold_trim(log_top_modern(c("#6b4026"), c("#2f1c12"), c("#4a2c1a")), 1),
        "grass_top": lambda: lawn(),
        "grass_side": lambda: grass_side_modern(c("#4a3424"), c("#2f6b2a")),
        "dirt": lambda: tex_flat(c("#4a3424"), 0.04, 0.03, 6),
        "sand": lambda: tex_flat(c("#f2ede2"), 0.015, 0.02, 6),
        "sandstone_side": lambda: running_bond(8, 32, [c("#e6d6bc"), c("#dccaa9")], c("#c2ad88"), jitter=0.02, offset=[0]),
        "sandstone_top": lambda: border(marble(c("#e6d6bc"), c("#b59d78"), 0.4, seed=4), 0.9),
        "sandstone_bottom": lambda: border(marble(c("#dccaa9"), c("#b59d78"), 0.4, seed=5), 0.9),
        "concrete": lambda: border(marble(W_MARBLE, VEIN, 0.4, seed=6), 0.94),
        "concrete_gray": lambda: border(marble(c("#5a5a60"), c("#c8c8cc"), 0.5, seed=7), 0.9),
        "gold_block": lambda: polished(D_GLOBAL[T["gold_block"]], 1.15),
        "iron_block": lambda: polished(D_GLOBAL[T["iron_block"]], 1.05),
        "diamond_block": lambda: polished(D_GLOBAL[T["diamond_block"]], 1.05),
        "obsidian": lambda: border(marble(c("#120d1a"), c("#5a3f7a"), 0.5, seed=8), 0.8),
        "bookshelf": lambda: gold_trim(bookshelf_modern() * np.array([0.55, 0.45, 0.4], np.float32) + 0.05, 1),
        "window": lambda: window_modern(c("#3b4f63"), c("#1d2733"), GOLD),
        "window_lit": lambda: window_modern(c("#ffe9a8"), c("#ffcf6a"), GOLD, lit=True),
        "lamp": lamp_modern,
        "water": lambda: tex_flat(c("#2fc4d8"), 0.06, 0.03, 4),
    }
    stone = custom["stone"]()
    custom["stone"] = lambda: stone
    for ore in ORES:
        custom[ore] = (lambda o: lambda: ore_modern(stone, D[T[o]], D[T["stone"]]))(ore)
    for lv, col in (("oak_leaves", "#1f5a26"), ("birch_leaves", "#3d7a2a"), ("spruce_leaves", "#173d26")):
        custom[lv] = (lambda l, cc: lambda: leaves_modern(D[T[l]], c(cc)))(lv, col)
    tiles = []
    for i, t in enumerate(D):
        if i >= NT:
            tiles.append(np.zeros((S, S, 4), np.float32)); continue
        n = TILES[i]
        if n == "glass":
            rgb = glass_modern(t, GOLD, c("#fff6dc"), c("#e8f2f5"))
        elif n in custom:
            rgb = custom[n]()
        else:
            rgb = elite_fallback(t, n)
        tiles.append(finish(rgb, t, S))
    return tiles


# ------------------------------------------------------------------ items (16-px cells, default alpha)
def grade_items(items, fn):
    cells = split(items, 16)
    out = []
    for t in cells:
        if not (t[..., 3] >= 0.5).any():
            out.append(t); continue
        rgb = fn(dilate(t)[..., :3])
        out.append(finish(rgb, t, 16))
    return join(out, 16, items.shape[0] // 16)


# ------------------------------------------------------------------ previews (isometric)
BLOCKS = {
    "grass": ("grass_top", "grass_side", "grass_side"),
    "dirt": ("dirt",) * 3, "stone": ("stone",) * 3, "planks": ("planks",) * 3,
    "log": ("log_top", "oak_log", "oak_log"), "cobble": ("cobblestone",) * 3,
    "glass": ("glass",) * 3, "bricks": ("bricks",) * 3, "leaves": ("oak_leaves",) * 3,
    "sand": ("sand",) * 3, "water": ("water",) * 3, "concrete": ("concrete",) * 3,
    "window": ("concrete", "window", "window"), "stonebr": ("stone_bricks",) * 3,
    "craft": ("crafting_top", "crafting_front", "crafting_side"),
    "gold_ore": ("stone", "gold_ore", "diamond_ore"),
    "gold": ("gold_block",) * 3, "iron": ("iron_block",) * 3, "lava": ("lava",) * 3,
    "obsidian": ("obsidian",) * 3, "sandstone": ("sandstone_top", "sandstone_side", "sandstone_side"),
    "lamp": ("lamp",) * 3, "window_lit": ("concrete", "window_lit", "window_lit"),
    "concrete_gray": ("concrete_gray",) * 3,
}


def tile_img(atlas, cell, name, size=None):
    i = T[name]
    x, y = (i % 16) * cell, (i // 16) * cell
    t = atlas.crop((x, y, x + cell, y + cell))
    if size and size < cell:
        t = t.resize((size, size), Image.LANCZOS)
    return t


def shade(im, k):
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= k
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def face(canvas, tile, p0, eu, ev):
    """Draw tile so that tile (u,v) -> p0 + u*eu + v*ev (u,v in [0,1])."""
    w, h = tile.size
    M = np.array([[eu[0] / w, ev[0] / h], [eu[1] / w, ev[1] / h]])
    Mi = np.linalg.inv(M)
    off = -Mi @ np.array(p0)
    data = (Mi[0, 0], Mi[0, 1], off[0], Mi[1, 0], Mi[1, 1], off[1])
    layer = tile.transform(canvas.size, Image.AFFINE, data, resample=Image.NEAREST)
    canvas.alpha_composite(layer)


def iso_scene(atlas_img, cell, blocks, size, W, origin, bg=None, sprites=()):
    canvas = Image.new("RGBA", size, (0, 0, 0, 0)) if bg is None else bg.copy()
    ox, oy = origin
    H = W
    fsz = max(8, int(round(W * 1.15)))

    def P(x, y, z):
        return (ox + (x - z) * W, oy + (x + z) * W / 2 - y * H)
    items = sorted(blocks + [(*s[:3], "sprite", s[3]) for s in sprites], key=lambda b: (b[0] + b[2], b[1], b[0]))
    e = 0.02
    for b in items:
        x, y, z, kind = b[:4]
        if kind == "sprite":
            t = tile_img(atlas_img, cell, b[4])
            p = P(x + 0.5, y, z + 0.5)
            s = int(W * 1.3)
            t = t.resize((s, s), Image.NEAREST if cell <= s else Image.LANCZOS)
            canvas.alpha_composite(t, (int(p[0] - s / 2), int(p[1] - s + W * 0.15)))
            continue
        top, left, right = BLOCKS[kind]
        tt = tile_img(atlas_img, cell, top, fsz); tl = tile_img(atlas_img, cell, left, fsz); tr = tile_img(atlas_img, cell, right, fsz)
        hgt = 0.88 if kind == "water" else 1.0
        a = P(x - e, y + hgt + e, z + 1); bp = P(x + 1 + e, y + hgt + e, z + 1); c = P(x - e, y - e, z + 1)
        face(canvas, shade(tl, 0.80), a, (bp[0] - a[0], bp[1] - a[1]), (c[0] - a[0], c[1] - a[1]))
        a = P(x + 1, y + hgt + e, z + 1 + e); bp = P(x + 1, y + hgt + e, z - e); c = P(x + 1, y - e, z + 1 + e)
        face(canvas, shade(tr, 0.64), a, (bp[0] - a[0], bp[1] - a[1]), (c[0] - a[0], c[1] - a[1]))
        a = P(x - e, y + hgt, z - e); bp = P(x + 1 + e, y + hgt, z - e); c = P(x - e, y + hgt, z + 1 + e)
        face(canvas, tt, a, (bp[0] - a[0], bp[1] - a[1]), (c[0] - a[0], c[1] - a[1]))
    return canvas


# Per-pack backdrop: gradient + decoration
SKIES = {
    "default":  dict(top="#76aaeb", bot="#c4e1fa", deco="clouds"),
    "vibrant":  dict(top="#1f8bff", bot="#9fe3ff", deco="clouds", sun="#fff36b"),
    "smooth":   dict(top="#8fb4d9", bot="#e9eef2", deco="soft_clouds"),
    "modern":   dict(top="#d9dde2", bot="#f7f8f9", deco="horizon"),
    "medieval": dict(top="#3d3550", bot="#d9925a", deco="clouds_dark", sun="#ffcf7a"),
    "retro":    dict(top="#0f1e5a", bot="#2846b8", deco="pixel_stars", steps=6),
    "toon":     dict(top="#41c8ff", bot="#41c8ff", deco="toon_clouds", sun="#ffe14a"),
    "neon":     dict(top="#07020f", bot="#2a0a3d", deco="grid"),
    "pastel":   dict(top="#ffc8e4", bot="#d8d0ff", deco="clouds"),
    "autumn":   dict(top="#e06a2c", bot="#ffd27a", deco="leaves_fall", sun="#fff0b0"),
    "winter":   dict(top="#9fb6cc", bot="#eef4fa", deco="snow"),
    "sketch":   dict(top="#f4f1e8", bot="#ebe6d8", deco="pencil"),
    "elite":    dict(top="#14161f", bot="#4a3b24", deco="gold_stars", sun="#f2d27a"),
    "wild":     dict(top="#2f5a3a", bot="#a8c98a", deco="mist"),
    "noir":     dict(top="#0c0c0c", bot="#6a6a6a", deco="rain"),
    "desert":   dict(top="#f2a03d", bot="#ffe6a8", deco="dunes", sun="#fff8d0"),
    "nether":   dict(top="#1a0204", bot="#7a1408", deco="embers"),
    "ocean":    dict(top="#003f7a", bot="#28c4e8", deco="bubbles"),
}


def backdrop(size, pid):
    from PIL import ImageDraw
    cfg = SKIES[pid]
    w, h = size
    top, bot = hexc(cfg["top"]), hexc(cfg["bot"])
    t = np.linspace(0, 1, h)[:, None, None]
    if cfg.get("steps"):
        t = np.floor(t * cfg["steps"]) / (cfg["steps"] - 1)
    a = np.repeat(top[None, None] * (1 - t) + bot[None, None] * t, w, 1)
    im = Image.fromarray(np.concatenate([(a * 255).astype(np.uint8), np.full((h, w, 1), 255, np.uint8)], -1), "RGBA")
    top_layer = Image.new("RGBA", size, (0, 0, 0, 0))   # translucent decorations are blended, not punched in
    d = ImageDraw.Draw(top_layer)
    rnd = np.random.default_rng(3)
    deco = cfg["deco"]
    if cfg.get("sun"):
        sc = tuple(int(v * 255) for v in hexc(cfg["sun"]))
        d.ellipse((w - 52, 8, w - 26, 34), fill=sc + (255,))
    if deco in ("clouds", "clouds_dark", "soft_clouds", "toon_clouds"):
        col = (250, 252, 255, 235) if deco != "clouds_dark" else (120, 100, 130, 200)
        layer = Image.new("RGBA", size, (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
        for cx, cy, cw in ((22, 18, 38), (150, 30, 46), (95, 9, 24)):
            if deco == "toon_clouds":
                ld.ellipse((cx, cy - 6, cx + cw, cy + 10), fill=(255, 255, 255, 255), outline=(30, 40, 70, 255), width=2)
            else:
                ld.rectangle((cx, cy, cx + cw, cy + 6), fill=col)
                ld.rectangle((cx + 6, cy - 4, cx + cw - 8, cy), fill=col)
        if deco == "soft_clouds":
            from PIL import ImageFilter
            layer = layer.filter(ImageFilter.GaussianBlur(3))
        im.alpha_composite(layer)
    elif deco == "pixel_stars":
        for _ in range(40):
            x, y = rnd.integers(0, w, 1)[0] // 2 * 2, rnd.integers(0, h // 2, 1)[0] // 2 * 2
            d.rectangle((x, y, x + 1, y + 1), fill=(255, 244, 168, 255))
    elif deco == "grid":
        for _ in range(50):
            x, y = rnd.integers(0, w), rnd.integers(0, h // 2)
            d.point((int(x), int(y)), fill=(200, 220, 255, 255))
        hy = 70
        for k in range(8):
            yy = hy + int(k * k * 1.6)
            d.line((0, yy, w, yy), fill=(255, 61, 240, 140))
        for k in range(-12, 13):
            d.line((w / 2 + k * 6, hy, w / 2 + k * 40, h), fill=(0, 229, 255, 110))
    elif deco == "gold_stars":
        for _ in range(45):
            x, y = int(rnd.integers(0, w)), int(rnd.integers(0, h // 2))
            d.point((x, y), fill=(242, 210, 122, 255))
    elif deco == "mist":
        from PIL import ImageFilter
        layer = Image.new("RGBA", size, (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
        for k in range(7):  # far jungle canopy silhouettes
            cx = k * 40 + int(rnd.integers(-8, 8))
            ld.ellipse((cx - 26, 46 + int(rnd.integers(0, 14)), cx + 26, 110), fill=(36, 80, 48, 130))
        im.alpha_composite(layer.filter(ImageFilter.GaussianBlur(2)))
    elif deco == "rain":
        for _ in range(120):
            x, y = int(rnd.integers(0, w)), int(rnd.integers(0, h))
            d.line((x, y, x - 2, y + 6), fill=(200, 200, 200, 90))
    elif deco == "dunes":
        for k, col in enumerate(((232, 160, 70), (214, 134, 52))):
            pts = [(x, 92 + k * 10 + 8 * math.sin(x / (26 + k * 9) + k)) for x in range(0, w + 4, 4)]
            d.polygon(pts + [(w, h), (0, h)], fill=col + (255,))
    elif deco == "embers":
        for _ in range(60):
            x, y = int(rnd.integers(0, w)), int(rnd.integers(0, h))
            d.rectangle((x, y, x + 1, y + 1), fill=(255, int(rnd.integers(80, 200)), 40, 220))
    elif deco == "bubbles":
        for _ in range(26):
            x, y, r = int(rnd.integers(0, w)), int(rnd.integers(0, h)), int(rnd.integers(1, 4))
            d.ellipse((x - r, y - r, x + r, y + r), outline=(220, 250, 255, 200))
        for k in range(5):
            d.polygon([(k * 60, 0), (k * 60 + 18, 0), (k * 60 + 70, h), (k * 60 + 40, h)], fill=(255, 255, 255, 18))
    elif deco == "horizon":
        d.line((0, 96, w, 96), fill=(200, 205, 212, 255))
    elif deco == "leaves_fall":
        for _ in range(26):
            x, y = int(rnd.integers(0, w)), int(rnd.integers(0, h))
            c = [(192, 57, 27), (224, 115, 28), (242, 178, 51)][rnd.integers(3)]
            d.rectangle((x, y, x + 2, y + 1), fill=c + (255,))
    elif deco == "snow":
        for _ in range(90):
            x, y = int(rnd.integers(0, w)), int(rnd.integers(0, h))
            d.rectangle((x, y, x + (1 if rnd.random() < 0.6 else 0), y + (1 if rnd.random() < 0.6 else 0)), fill=(255, 255, 255, 230))
    elif deco == "pencil":
        for k in range(0, w, 6):
            d.line((k, 0, k - 40, 60), fill=(200, 196, 186, 120))
        d.line((0, 100, w, 98), fill=(90, 92, 100, 200))
    im.alpha_composite(top_layer)
    return im


def make_icon(atlas_img, cell, pid):
    W = 28
    blocks = [(0, 0, 0, "dirt"), (1, 0, 0, "stone"), (0, 0, 1, "planks"), (1, 0, 1, "grass"), (0, 1, 0, "log")]
    bg = backdrop((128, 128), pid)
    # rounded card look: keep the sky as background so cards differ at a glance
    return iso_scene(atlas_img, cell, blocks, (128, 128), W, (64, 64), bg=bg)


def scene_ground(NX, NZ, kind="grass", pond=None, pond_kind="water", rim="sand"):
    b = []
    for x in range(NX):
        for z in range(NZ):
            k = kind
            if pond and pond[0] <= x and pond[1] <= z:
                k = pond_kind
            elif pond and pond[0] - 1 <= x and pond[1] - 1 <= z and rim:
                k = rim
            b.append((x, -1, z, k))
    return b


def tree(x, z, h=2, crown=1):
    b = [(x, y, z, "log") for y in range(h)]
    for dx in range(-crown, crown + 1):
        for dz in range(-crown, crown + 1):
            b.append((x + dx, h, z + dz, "leaves"))
    b.append((x, h + 1, z, "leaves"))
    return b


def build_house():
    b = scene_ground(6, 5, pond=(4, 3))
    for x in range(2):
        for z in range(2):
            b += [(x, 0, z, "cobble"), (x, 1, z, "glass" if (x, z) == (1, 1) else "planks"), (x, 2, z, "bricks")]
    b += tree(4, 0)
    b += [(3, 0, 1, "craft"), (0, 0, 4, "stonebr"), (1, 0, 4, "gold_ore")]
    sp = [(2, 0, 1, "poppy"), (0, 0, 3, "dandelion"), (5, 0, 1, "tall_grass"), (2, 0, 2, "tall_grass")]
    return b, sp


def build_pavilion():   # modern glass box
    b = scene_ground(6, 5, pond=(4, 3), rim="concrete")
    for x in range(3):
        for z in range(2):
            b.append((x, 0, z, "concrete"))
            b.append((x, 1, z, "window" if z == 1 or x == 2 else "glass"))
            b.append((x, 2, z, "concrete"))
    b += [(3, 0, 0, "concrete"), (3, 0, 1, "concrete"), (0, 0, 3, "glass")]
    b += tree(5, 0, 2, 0)
    return b, [(1, 0, 3, "tall_grass")]


def build_palace():     # elite: marble columns + gold
    b = scene_ground(6, 5, pond=(3, 2), rim="stonebr")
    for (x, z) in ((0, 0), (2, 0), (0, 2), (2, 2)):
        b += [(x, 0, z, "stone"), (x, 1, z, "stone")]
    for x in range(3):
        for z in range(3):
            b.append((x, 2, z, "gold" if (x + z) % 2 == 0 else "stonebr"))
    b += [(1, 3, 1, "gold"), (5, 0, 0, "planks")]
    b += tree(5, 1, 1)
    return b, [(1, 0, 1, "poppy")]


def build_tower():      # medieval / sketch keep
    b = scene_ground(6, 5, pond=(4, 3))
    for y in range(4):
        for (x, z) in ((0, 0), (1, 0), (0, 1), (1, 1)):
            if y == 3 and (x + z) % 2 == 1:
                continue
            b.append((x, y, z, "stonebr" if y < 3 else "cobble"))
    b += tree(4, 0)
    b += [(3, 0, 2, "planks"), (2, 0, 0, "cobble")]
    return b, [(2, 0, 3, "tall_grass"), (0, 0, 3, "poppy")]


def build_ruins():      # wild: broken mossy walls, jungle
    b = scene_ground(6, 5, pond=(4, 3), rim=None)
    for x in range(3):
        b.append((x, 0, 0, "cobble"))
        if x != 1:
            b.append((x, 1, 0, "cobble"))
    b += [(0, 0, 1, "cobble"), (0, 1, 1, "stonebr"), (0, 2, 0, "leaves")]
    b += tree(4, 0, 3, 1)
    b += tree(2, 3, 1, 1)
    sp = [(1, 0, 1, "tall_grass"), (3, 0, 1, "tall_grass"), (5, 0, 2, "tall_grass"), (1, 0, 4, "tall_grass"),
          (3, 0, 0, "poppy")]
    return b, sp


def build_pyramid():    # desert
    b = scene_ground(6, 5, "sand", pond=(4, 3), rim="grass")
    for y, r in enumerate((3, 2, 1)):   # stepped pyramid
        for x in range(r):
            for z in range(r):
                b.append((x + y, y, z + y, "sandstone"))
    b += tree(5, 1, 2, 0)
    return b, [(4, 0, 0, "dead_bush"), (1, 0, 4, "dead_bush")]


def build_island():     # ocean
    b = []
    for x in range(6):
        for z in range(5):
            land = (x <= 2 and z <= 2)
            b.append((x, -1, z, "sand" if land and not (x == 0 and z == 0) else ("grass" if land else "water")))
    b += tree(1, 1, 2, 1)
    b += [(4, -1, 1, "stonebr"), (4, 0, 1, "stonebr"), (4, 1, 1, "glass")]
    return b, [(2, 0, 2, "tall_grass"), (0, 0, 2, "poppy")]


def build_portal():     # nether
    b = scene_ground(6, 5, pond=(3, 2), pond_kind="lava", rim="stone")
    for y in range(4):
        b += [(0, y, 1, "obsidian"), (0, y, 3, "obsidian")]
    b += [(0, 0, 2, "obsidian"), (0, 3, 2, "obsidian")]
    b += [(2, 0, 0, "bricks"), (2, 1, 0, "bricks"), (1, 0, 0, "stone")]
    b += tree(5, 0, 1)
    return b, [(1, 0, 4, "dead_bush"), (2, 0, 1, "poppy")]


def build_city():       # neon / noir
    b = scene_ground(6, 5, "concrete_gray", pond=(4, 3), pond_kind="water", rim="concrete")
    for (x, z, h) in ((0, 0, 4), (2, 0, 3), (0, 2, 2)):
        for y in range(h):
            b.append((x, y, z, "window_lit" if (y + x) % 2 else "window"))
        b.append((x, h, z, "concrete"))
    b += [(4, 0, 0, "lamp"), (3, 0, 2, "iron")]
    return b, []


def build_forest():     # autumn / winter
    b = scene_ground(6, 5, pond=(4, 3))
    b += tree(1, 1, 2, 1) + tree(4, 0, 1, 1)
    b += [(0, 0, 4, "planks"), (1, 0, 4, "planks"), (0, 1, 4, "planks")]
    return b, [(3, 0, 2, "tall_grass"), (2, 0, 4, "poppy"), (5, 0, 2, "tall_grass")]


SCENES = {
    "default": build_house, "vibrant": build_house, "smooth": build_house, "modern": build_pavilion,
    "elite": build_palace, "retro": build_house, "wild": build_ruins, "medieval": build_tower,
    "toon": build_house, "neon": build_city, "pastel": build_house, "autumn": build_forest,
    "winter": build_forest, "noir": build_city, "desert": build_pyramid, "sketch": build_tower,
    "nether": build_portal, "ocean": build_island,
}


def make_preview(atlas_img, cell, pid):
    W = 13
    NX, NZ = 6, 5
    blocks, sprites = SCENES.get(pid, build_house)()
    bg = backdrop((256, 144), pid)
    ox = 128 - (NX - NZ) * W / 2
    oy = 144 - (NX + NZ) * W / 2 + W - 6
    return iso_scene(atlas_img, cell, blocks, (256, 144), W, (ox, oy), bg=bg, sprites=sprites)


# ------------------------------------------------------------------ contact sheets
def contact_sheet(atlas, cell, path, scale):
    n = int(math.ceil(NT / 16))
    h = n * cell
    a = to_img(atlas).crop((0, 0, 16 * cell, h))
    yy, xx = np.mgrid[0:h, 0:16 * cell]
    chk = ((yy // 4 + xx // 4) % 2) * 60 + 150
    bg = Image.fromarray(np.stack([chk, chk * 0 + 80, chk, np.full_like(chk, 255)], -1).astype(np.uint8), "RGBA")
    bg.alpha_composite(a)
    bg.resize((16 * cell * scale, h * scale), Image.NEAREST).save(path)


def previews_sheet(path):
    ids = [p[0] for p in PACKS]
    cols = 3
    rows = int(math.ceil(len(ids) / cols))
    sh = Image.new("RGBA", (cols * (256 + 128 + 12), rows * 150), (30, 30, 34, 255))
    for k, pid in enumerate(ids):
        x, y = (k % cols) * (256 + 128 + 12), (k // cols) * 150
        sh.alpha_composite(Image.open(os.path.join(OUT, pid, "preview.png")).convert("RGBA"), (x, y + 3))
        sh.alpha_composite(Image.open(os.path.join(OUT, pid, "icon.png")).convert("RGBA"), (x + 260, y + 11))
    sh.save(path)


# ------------------------------------------------------------------ main
PACKS = [
    ("default", 16, None),
    ("vibrant", 16, make_vibrant),
    ("smooth", 32, make_smooth),
    ("modern", 32, make_modern),
    ("elite", 32, make_elite),
    ("retro", 16, make_retro),
    ("wild", 16, make_wild),
    ("medieval", 16, make_medieval),
    ("toon", 16, make_toon),
    ("neon", 16, make_neon),
    ("pastel", 16, make_pastel),
    ("autumn", 16, make_autumn),
    ("winter", 16, make_winter),
    ("noir", 16, make_noir),
    ("desert", 16, make_desert),
    ("sketch", 32, make_sketch),
    ("nether", 16, make_nether),
    ("ocean", 16, make_ocean),
]
ITEM_GRADES = {
    "vibrant": vibrant_rgb,
    "medieval": lambda r: medieval_rgb(r, wrap=False, relief=0.6),
    "retro": lambda r: retro_rgb(r, chunky=False),
    "pastel": lambda r: pastel_rgb(r, soften=False),
    "sketch": lambda r: np.clip(saturate(r, 0.35) * 0.85 + 0.12, 0, 1),
    "noir": lambda r: np.repeat(np.clip((lum(r)[..., None] - 0.5) * 1.5 + 0.5, 0, 1), 3, -1),
}
D_GLOBAL = None


def check_alpha(tiles, D, cell):
    for i in range(256):
        ref = alpha_up(D[i], cell) if cell != 16 else (D[i][..., 3] >= 0.5).astype(np.float32)
        got = (tiles[i][..., 3] >= 0.5).astype(np.float32)
        assert (ref == got).all(), f"alpha mismatch tile {i}"


def main():
    global D_GLOBAL
    sheets = None
    if "--sheets" in sys.argv:
        sheets = sys.argv[sys.argv.index("--sheets") + 1]
        os.makedirs(sheets, exist_ok=True)
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    atlas = load(os.path.join(TEX, "atlas.png"))
    items = load(os.path.join(TEX, "items.png"))
    D = split(atlas, 16)
    D_GLOBAL = D
    packs = []
    sizes = {}
    for pid, cell, fn in PACKS:
        d = os.path.join(OUT, pid)
        os.makedirs(d, exist_ok=True)
        entry = {"id": pid, "name": f"pack.{pid}", "desc": f"pack.{pid}_desc", "tiles": 16, "cell": cell,
                 "atlas": f"bundle:/textures/packs/{pid}/atlas.png"}
        ipath = os.path.join(d, "items.png")
        if pid in ITEM_GRADES:
            entry["items"] = f"bundle:/textures/packs/{pid}/items.png"
        else:
            entry["items"] = "bundle:/textures/items.png"
        if fn is None:
            entry["atlas"] = "bundle:/textures/atlas.png"
        entry["icon"] = f"bundle:/textures/packs/{pid}/icon.png"
        entry["preview"] = f"bundle:/textures/packs/{pid}/preview.png"
        packs.append(entry)
        if only and pid not in only:
            continue
        RNG.bit_generator.state = np.random.default_rng(hash(pid) % 2 ** 32 if False else sum(map(ord, pid)) * 7919).bit_generator.state
        if fn is None:
            at = atlas
        else:
            tiles = fn(D)
            check_alpha(tiles, D, cell)
            at = join(tiles, cell)
            sizes[f"{pid}/atlas.png"] = save_png(at, os.path.join(d, "atlas.png"))
        if pid in ITEM_GRADES:
            it = grade_items(items, ITEM_GRADES[pid])
            assert ((it[..., 3] >= 0.5) == (items[..., 3] >= 0.5)).all()
            sizes[f"{pid}/items.png"] = save_png(it, ipath)
        elif os.path.exists(ipath):
            os.remove(ipath)
        aimg = to_img(at)
        sizes[f"{pid}/icon.png"] = save_png(make_icon(aimg, cell, pid), os.path.join(d, "icon.png"))
        sizes[f"{pid}/preview.png"] = save_png(make_preview(aimg, cell, pid), os.path.join(d, "preview.png"))
        if sheets:
            contact_sheet(at, cell, os.path.join(sheets, f"sheet_{pid}.png"), 4 if cell == 16 else 2)
    with open(os.path.join(OUT, "packs.json"), "w", encoding="utf-8") as f:
        json.dump({"packs": packs}, f, indent=2)
        f.write("\n")
    if sheets:
        previews_sheet(os.path.join(sheets, "previews_all.png"))
    total = 0
    for k, v in sizes.items():
        total += v
        print(f"{k:24s} {v / 1024:8.1f} KB")
    print(f"{'TOTAL (written)':24s} {total / 1024:8.1f} KB")


if __name__ == "__main__":
    main()
