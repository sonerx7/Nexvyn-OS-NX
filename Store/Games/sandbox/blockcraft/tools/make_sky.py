"""Generates BlockCraft's painted cloud panoramas (source/textures/sky_day.png, sky_dusk.png).

Each image is a 360 degree band of sky above the horizon: x = heading (wraps seamlessly), y = elevation from about
45 degrees (top row) down to the horizon (bottom row). White cumulus clouds from fractal noise, lit from above, with
soft alpha so the game's sky gradient shows between them. Run: python tools/make_sky.py
"""
import os
import numpy as np
from PIL import Image

W, H = 1536, 288
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "source", "textures")
rng = np.random.default_rng(1234)


def tile_noise(w, h, cells_x, cells_y):
    """Smooth value noise that wraps in x (and y)."""
    g = rng.random((cells_y + 1, cells_x))
    g[-1] = g[0]
    xs = np.linspace(0, cells_x, w, endpoint=False)
    ys = np.linspace(0, cells_y, h, endpoint=False)
    x0 = np.floor(xs).astype(int); fx = xs - x0; x1 = (x0 + 1) % cells_x
    y0 = np.floor(ys).astype(int); fy = ys - y0; y1 = y0 + 1
    sx = fx * fx * (3 - 2 * fx); sy = fy * fy * (3 - 2 * fy)
    a = g[y0][:, x0]; b = g[y0][:, x1]; c = g[y1][:, x0]; d = g[y1][:, x1]
    top = a + (b - a) * sx[None, :]
    bot = c + (d - c) * sx[None, :]
    return top + (bot - top) * sy[:, None]


def fbm(w, h, base, octaves):
    v = np.zeros((h, w)); amp = 1.0; tot = 0
    for o in range(octaves):
        cx = base * (2 ** o)
        v += tile_noise(w, h, cx, max(2, cx * h * 3 // w)) * amp
        tot += amp; amp *= 0.5
    return v / tot


def make():
    n = fbm(W, H, 6, 6)
    detail = fbm(W, H, 24, 3)
    y = np.linspace(0, 1, H)[:, None]          # 0 top (high in the sky) .. 1 horizon
    # clouds thin out high up and flatten into a haze band towards the horizon
    cover = 0.52 - 0.10 * (1 - y) + 0.06 * y
    d = np.clip((n + detail * 0.18 - cover) * 3.2, 0, 1)
    d = d * d * (3 - 2 * d)
    d *= np.clip(y * 3.0, 0, 1) ** 0.6 * 0.55 + 0.45      # fewer clouds straight up
    d *= np.clip((1 - y) * 14, 0, 1)                       # fade into the horizon line
    # lighting: the upper side of a cloud is bright, the underside grey
    shade = np.roll(d, 3, axis=0) - d
    light = np.clip(0.86 + 0.14 * (1 - y) - shade * 1.6, 0.55, 1.0)
    alpha = np.clip(d * 1.05, 0, 0.94)
    # fade out over the top third: no hard edge when looking up
    top = np.clip(y / 0.38, 0, 1)
    alpha *= top * top * (3 - 2 * top)
    return light, alpha, d


def save(name, light, alpha, base, shadow):
    base = np.array(base, float); shadow = np.array(shadow, float)
    col = shadow[None, None, :] + (base - shadow)[None, None, :] * light[..., None]
    rgba = np.dstack([np.clip(col, 0, 255), np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(os.path.join(OUT, name), optimize=True)


if __name__ == "__main__":
    light, alpha, d = make()
    save("sky_day.png", light, alpha, (255, 255, 255), (150, 160, 178))
    save("sky_dusk.png", light, alpha, (255, 196, 150), (120, 86, 110))
    print("written", OUT)
