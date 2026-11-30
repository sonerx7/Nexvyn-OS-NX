#!/usr/bin/env python3
"""BlockCraft sound set: close-mic "ASMR" foley with the Minecraft character (short, crisp, satisfying).

Everything is synthesized procedurally (numpy + scipy), written as 44.1 kHz mono and encoded to Ogg Vorbis with ffmpeg
into ../source/sounds. The game has no pitch / pan / live volume control, so every frequently heard sound comes in
several pre-rendered variants (name_1.ogg ... name_N.ogg, each with a slightly different "pitch", timing and grain
pattern); src/sound.js picks one at random. The plain name (step_grass.ogg) is kept as a copy of variant 1.

Techniques:
  * granular crunch (grass, gravel, sand, snow, dirt): hundreds of tiny windowed noise grains, each drawn from one of
    several band-limited noise streams (randomized spectra), placed by an inhomogeneous Poisson process that follows a
    heel / toe density envelope;
  * modal synthesis (wood, stone, glass, metal): a short excitation burst driving a bank of damped two-pole resonators;
  * Minnaert bubbles (water, lava, drips): sine chirps with a rising pitch and exponential decay;
  * synthetic room impulse responses (small room for foley "body", forest for birds, long cave for drips) applied by
    FFT convolution;
  * de-clicked fades, DC / rumble high-pass, loudness normalization on the loudest 50 ms window, soft limiting.

Usage:  python tools/make_sounds.py            (all sounds)
        python tools/make_sounds.py step dig    (only names that start with one of the given prefixes)
        python tools/make_sounds.py --stats     (print the analysis table of the generated files)
"""
import os
import shutil
import subprocess
import sys
import tempfile
import wave
import zlib

import numpy as np
from scipy import signal

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "source", "sounds"))
TMP = tempfile.mkdtemp(prefix="bc_snd_")

# --------------------------------------------------------------------------------------------------------------------
# DSP helpers
# --------------------------------------------------------------------------------------------------------------------

def seed(s):
    return zlib.crc32(s.encode())  # stable across runs (str hash() is salted)


def ns(sec):
    return max(1, int(round(sec * SR)))


def tax(n):
    return np.arange(n) / SR


def _clampf(f):
    return float(min(max(f, 20.0), SR * 0.49))


def bpf(x, lo, hi, order=2):
    lo, hi = _clampf(lo), _clampf(hi)
    if hi <= lo * 1.05:
        hi = min(lo * 1.1, SR * 0.49)
    return signal.sosfilt(signal.butter(order, [lo, hi], "bandpass", fs=SR, output="sos"), x)


def lpf(x, f, order=2):
    return signal.sosfilt(signal.butter(order, _clampf(f), "lowpass", fs=SR, output="sos"), x)


def hpf(x, f, order=2):
    return signal.sosfilt(signal.butter(order, _clampf(f), "highpass", fs=SR, output="sos"), x)


def reson(x, f, q):
    """RBJ constant-0dB-peak band-pass: a resonance at f with quality q."""
    w = 2 * np.pi * _clampf(f) / SR
    alpha = np.sin(w) / (2 * q)
    b = np.array([alpha, 0, -alpha])
    a = np.array([1 + alpha, -2 * np.cos(w), 1 - alpha])
    return signal.lfilter(b / a[0], a / a[0], x)


def modal(exc, freqs, decays, gains):
    """Bank of damped two-pole resonators (modal synthesis). decays = time to fall 1/e (s)."""
    y = np.zeros_like(exc)
    for f, d, g in zip(freqs, decays, gains):
        if f >= SR * 0.48:
            continue
        r = np.exp(-1.0 / (d * SR))
        w = 2 * np.pi * f / SR
        a = [1, -2 * r * np.cos(w), r * r]
        b = [(1 - r * r) * np.sin(w)]  # roughly gain-normalized
        y += g * signal.lfilter(b, a, exc)
    return y


def white(rng, n):
    return rng.standard_normal(n)


def colored(rng, n, slope):
    """Noise with power ~ 1/f^slope (0 white, 1 pink, 2 brown)."""
    m = 1 << int(np.ceil(np.log2(max(n, 2))))
    spec = np.fft.rfft(rng.standard_normal(m))
    f = np.fft.rfftfreq(m, 1 / SR)
    f[0] = f[1]
    spec *= f ** (-slope / 2)
    x = np.fft.irfft(spec, m)[:n]
    return x / (np.std(x) + 1e-12)


def env_ad(n, attack, tau, t0=0.0):
    t = tax(n) - t0
    e = np.where(t < 0, 0.0, 1.0)
    tt = np.maximum(t, 0)
    if attack > 0:
        a = np.clip(tt / attack, 0, 1)
        a = np.sin(a * np.pi / 2) ** 2
    else:
        a = 1.0
    return e * a * np.exp(-np.maximum(tt - attack, 0) / tau)


def swell(n, peak, rise_pow=2.0, fall_pow=2.0):
    """0 -> 1 at peak (fraction of length) -> 0, smooth."""
    t = np.linspace(0, 1, n)
    up = np.clip(t / max(peak, 1e-6), 0, 1)
    dn = np.clip((1 - t) / max(1 - peak, 1e-6), 0, 1)
    return np.where(t < peak, np.sin(up * np.pi / 2) ** rise_pow, np.sin(dn * np.pi / 2) ** fall_pow)


def smooth_lfo(rng, n, rate, lo=0.0, hi=1.0):
    """Smooth random control signal (filtered noise), mapped to lo..hi."""
    k = max(4, int(n / SR * rate * 4) + 4)
    pts = rng.uniform(0, 1, k)
    xp = np.linspace(0, n, k)
    y = np.interp(np.arange(n), xp, pts)
    y = lpf(np.concatenate([y[::-1], y, y[::-1]]), max(rate, 0.05), 2)[n:2 * n]
    y = (y - y.min()) / (np.ptp(y) + 1e-12)
    return lo + (hi - lo) * y


def mix_at(dst, src, t0, gain=1.0):
    i = ns(t0) if t0 > 0 else 0
    if i >= len(dst):
        return
    m = min(len(src), len(dst) - i)
    dst[i:i + m] += gain * src[:m]


def pad(x, sec):
    return np.concatenate([x, np.zeros(ns(sec))])


# ---- grains ---------------------------------------------------------------------------------------------------------

class GrainBank:
    """Band-limited noise streams to cut grains from (cheap 'randomized spectrum' grains)."""

    def __init__(self, rng, lo, hi, bands=10, q=2.0, sec=0.6):
        self.rng = rng
        self.centers = np.geomspace(lo, hi, bands)
        n = ns(sec)
        self.streams = []
        for fc in self.centers:
            bw = fc / q
            s = bpf(white(rng, n), fc - bw / 2, fc + bw / 2, 2)
            self.streams.append(s / (np.std(s) + 1e-12))
        self.n = n


def grain_cloud(rng, bank, dur, density, glen=(0.0008, 0.004), amp_sigma=0.7, decay_shape=3.0, band_bias=None):
    """density(t) -> grains per second (vectorized callable). Returns a signal of length dur."""
    n = ns(dur)
    out = np.zeros(n + ns(0.02))
    t = np.linspace(0, dur, 512)
    d = density(t)
    dmax = max(d.max(), 1e-9)
    total = int(rng.poisson(dmax * dur * 1.0))
    times = rng.uniform(0, dur, total)
    keep = rng.uniform(0, 1, total) < np.interp(times, t, d) / dmax
    for tt in times[keep]:
        L = ns(rng.uniform(*glen))
        if band_bias is None:
            k = rng.integers(len(bank.streams))
        else:
            k = min(len(bank.streams) - 1, int(rng.beta(*band_bias) * len(bank.streams)))
        s = bank.streams[k]
        off = rng.integers(0, bank.n - L - 1)
        seg = s[off:off + L]
        tl = np.linspace(0, 1, L)
        win = np.minimum(1, tl / 0.08) * np.exp(-tl * decay_shape)
        a = np.exp(rng.normal(0, amp_sigma))
        i = int(tt * SR)
        out[i:i + L] += a * seg * win
    return out[:n]


def clicks(rng, dur, times, fc_range, q_range, decay_range, amp_sigma=0.5):
    """Resonant clicks (small hard pieces: pebbles, shards, crackle)."""
    n = ns(dur)
    out = np.zeros(n)
    for tt in times:
        fc = np.exp(rng.uniform(np.log(fc_range[0]), np.log(fc_range[1])))
        L = ns(min(0.06, rng.uniform(*decay_range) * 6))
        imp = np.zeros(L)
        imp[0] = 1
        imp[1:4] = rng.normal(0, 0.5, 3)
        y = modal(imp, [fc, fc * rng.uniform(1.4, 2.7)], [rng.uniform(*decay_range)] * 2, [1, 0.4])
        y *= 1.0 / (np.max(np.abs(y)) + 1e-12)
        mix_at(out, y * np.exp(rng.normal(0, amp_sigma)), tt)
    return out


def burst_density(segs):
    """segs: list of (t0, peak, attack, decay). Returns density(t)."""
    def f(t):
        d = np.zeros_like(t)
        for t0, pk, at, dc in segs:
            tt = t - t0
            a = np.where(tt < 0, 0, np.minimum(1, np.maximum(tt, 0) / max(at, 1e-4)))
            d += pk * a * np.exp(-np.maximum(tt - at, 0) / dc)
        return d
    return f


def bubble(f0, tau, rise=0.6, dur=None, amp=1.0):
    dur = dur or tau * 6
    n = ns(dur)
    t = tax(n)
    f = f0 * (1 + rise * t / max(dur, 1e-4))
    ph = 2 * np.pi * np.cumsum(f) / SR
    e = (1 - np.exp(-t / 0.0006)) * np.exp(-t / tau)
    return amp * np.sin(ph) * e


def thump(rng, dur, cutoff, attack, tau, pitch=None):
    n = ns(dur)
    x = lpf(white(rng, n), cutoff, 2) * env_ad(n, attack, tau)
    if pitch:
        t = tax(n)
        f = pitch * (1 + 0.6 * np.exp(-t / 0.01))
        x += 1.5 * np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, attack, tau)
    return x / (np.max(np.abs(x)) + 1e-12)


def burst(rng, dur, lo, hi, tau, attack=0.0002):
    n = ns(dur)
    x = bpf(white(rng, n), lo, hi, 2) * env_ad(n, attack, tau)
    return x / (np.max(np.abs(x)) + 1e-12)


# ---- spaces ---------------------------------------------------------------------------------------------------------

def make_ir(rng, rt60, dur=None, early=6, early_span=(0.003, 0.03), early_gain=0.5, hf_damp=4000, predelay=0.0):
    dur = dur or min(rt60 * 1.2, 4.0)
    n = ns(dur)
    t = tax(n)
    lo = lpf(white(rng, n), hf_damp, 1) * np.exp(-6.9 * t / rt60)
    hi = hpf(white(rng, n), hf_damp, 1) * np.exp(-6.9 * t / (rt60 * 0.45))
    tail = (lo + 0.5 * hi) * np.minimum(1, t / 0.01)
    tail /= np.sqrt(np.sum(tail ** 2)) + 1e-12
    ir = np.zeros(n)
    for _ in range(early):
        i = ns(rng.uniform(*early_span))
        if i < n:
            ir[i] += early_gain * rng.uniform(0.4, 1.0) * rng.choice([-1, 1])
    ir += tail * 0.6
    if predelay > 0:
        ir = np.concatenate([np.zeros(ns(predelay)), ir])
    return ir


def reverb(x, ir, wet, extend=True):
    y = signal.fftconvolve(x, ir)
    if not extend:
        y = y[:len(x)]
    out = np.zeros(len(y))
    out[:len(x)] += x * (1 - 0.3 * wet)
    out += wet * y / (np.sqrt(np.mean(ir ** 2)) * np.sqrt(len(ir)) + 1e-12) * 0.7
    return out


_IRS = {}


def ir_for(kind):
    if kind not in _IRS:
        r = np.random.default_rng(seed(kind))
        if kind == "foley":   # close mic, small room: body, no audible tail
            _IRS[kind] = make_ir(r, 0.18, early=8, early_span=(0.002, 0.018), early_gain=0.6, hf_damp=5000)
        elif kind == "room":
            _IRS[kind] = make_ir(r, 0.45, early=10, early_span=(0.004, 0.035), early_gain=0.5, hf_damp=4000)
        elif kind == "outdoor":
            _IRS[kind] = make_ir(r, 1.3, early=5, early_span=(0.04, 0.25), early_gain=0.35, hf_damp=2500)
        elif kind == "forest":
            _IRS[kind] = make_ir(r, 0.9, early=12, early_span=(0.01, 0.12), early_gain=0.25, hf_damp=3500)
        elif kind == "cave":
            _IRS[kind] = make_ir(r, 2.4, dur=3.0, early=14, early_span=(0.02, 0.16), early_gain=0.45, hf_damp=2200,
                                 predelay=0.012)
    return _IRS[kind]


# ---- finishing ------------------------------------------------------------------------------------------------------

def st_rms(x, win=0.05):
    w = min(len(x), ns(win))
    c = np.convolve(x * x, np.ones(w) / w, mode="valid")
    return np.sqrt(c.max() + 1e-20)


def finish(x, target_db, fade_in=0.0015, fade_out=0.02, trim_db=-62, loop=False, rms_overall=False, hp=28):
    x = np.asarray(x, dtype=np.float64)
    if hp:
        x = hpf(x, hp, 2)
    if not loop:
        # trim trailing silence
        pk = np.max(np.abs(x)) + 1e-12
        thr = pk * 10 ** (trim_db / 20)
        idx = np.nonzero(np.abs(x) > thr)[0]
        end = (idx[-1] + ns(0.01)) if len(idx) else len(x)
        x = x[:min(len(x), end)]
        fi, fo = ns(fade_in), min(ns(fade_out), len(x) // 3)
        x[:fi] *= np.sin(np.linspace(0, np.pi / 2, fi)) ** 2
        x[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    lvl = np.sqrt(np.mean(x ** 2)) if rms_overall else st_rms(x)
    x = x * (10 ** (target_db / 20) / (lvl + 1e-12))
    # soft limiter: transparent below ~-7 dBFS, rounds peaks off towards -2 dBFS (headroom for Vorbis overshoot)
    thr, ceil = 0.45, 0.79
    a = np.abs(x)
    over = a > thr
    x[over] = np.sign(x[over]) * (thr + (ceil - thr) * np.tanh((a[over] - thr) / (ceil - thr)))
    return x


def make_loop(x, xfade):
    X = ns(xfade)
    L = len(x) - X
    y = x[:L].copy()
    fin = np.sin(np.linspace(0, np.pi / 2, X))
    y[:X] = x[:X] * fin + x[L:] * np.cos(np.linspace(0, np.pi / 2, X))
    return y


# ---- output ---------------------------------------------------------------------------------------------------------

WRITTEN = []


def write(name, x, q=4, _retry=False):
    x = np.clip(x, -1, 1)
    pcm = (x * 32767).astype(np.int16)
    wav = os.path.join(TMP, name + ".wav")
    with wave.open(wav, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    ogg = os.path.join(OUT, name + ".ogg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-c:a", "libvorbis", "-q:a", str(q), ogg], check=True)
    pk = np.max(np.abs(load_ogg(ogg)))
    if pk > 0.94 and not _retry:   # lossy coding overshoots on dense noise: back off so the decoder never clips
        return write(name, x * 0.9 / pk, q, True)
    WRITTEN.append(name)


def variants(name, n, fn, target, base_copy=True, **fin):
    for i in range(1, n + 1):
        rng = np.random.default_rng(seed(f"{name}#{i}"))
        write(f"{name}_{i}", finish(fn(rng, i), target, **fin))
    if base_copy:
        shutil.copyfile(os.path.join(OUT, f"{name}_1.ogg"), os.path.join(OUT, f"{name}.ogg"))


def single(name, fn, target, **fin):
    rng = np.random.default_rng(seed(name))
    write(name, finish(fn(rng), target, **fin))


# --------------------------------------------------------------------------------------------------------------------
# Block materials: kind is "step", "dig", "place" or "break"
# --------------------------------------------------------------------------------------------------------------------

DUR = {"step": 0.24, "dig": 0.18, "place": 0.26, "break": 0.55}


def heel_toe(rng, kind, scale=1.0):
    """Density bursts: a step is heel + softer toe, a dig one hit, a place a press, a break one big burst + tail."""
    if kind == "step":
        t2 = rng.uniform(0.055, 0.085)
        return [(0.0, 1.0, 0.004, 0.035 * scale), (t2, rng.uniform(0.45, 0.7), 0.006, 0.04 * scale)]
    if kind == "dig":
        return [(0.0, 1.0, 0.002, 0.04 * scale)]
    if kind == "place":
        return [(0.0, 1.0, 0.003, 0.05 * scale), (0.035, 0.3, 0.01, 0.05 * scale)]
    return [(0.0, 1.0, 0.003, 0.08 * scale), (0.05, 0.6, 0.02, 0.14 * scale)]


def m_grass(rng, kind):
    p = rng.uniform(0.9, 1.12)                      # "pitch" of this variant
    dur = DUR[kind]
    bank = GrainBank(rng, 1300 * p, 8000 * p, bands=12, q=2.2)
    pk = {"step": 1400, "dig": 1600, "place": 1500, "break": 2000}[kind]
    segs = [(a, b * pk, c, d) for a, b, c, d in heel_toe(rng, kind, 1.25)]
    x = grain_cloud(rng, bank, dur, burst_density(segs), glen=(0.0006, 0.0035), amp_sigma=0.8)
    # dry blades snapping: sparse sharper crackle
    nc = {"step": 6, "dig": 5, "place": 5, "break": 14}[kind]
    x += 0.5 * clicks(rng, dur, rng.uniform(0, dur * 0.4, nc), (2500 * p, 7000 * p), None, (0.0008, 0.002))
    # soil underneath: soft low thud
    tg = {"step": 0.35, "dig": 0.25, "place": 0.6, "break": 0.5}[kind]
    x += tg * pad(thump(rng, 0.08, 260 * p, 0.003, 0.02), dur)[:len(x)] * np.max(np.abs(x))
    if kind == "break":   # dirt crumbling off the roots
        b2 = GrainBank(rng, 300 * p, 1800 * p, bands=8, q=2.0)
        x += 0.6 * grain_cloud(rng, b2, dur, burst_density([(0.03, 500, 0.02, 0.12)]), glen=(0.002, 0.008),
                               amp_sigma=0.6)
    return reverb(x, ir_for("foley"), 0.12)


def m_gravel(rng, kind):
    p = rng.uniform(0.9, 1.1)
    dur = DUR[kind] * 1.1
    bank = GrainBank(rng, 500 * p, 4500 * p, bands=10, q=1.8)
    pk = {"step": 900, "dig": 1000, "place": 1000, "break": 1300}[kind]
    segs = [(a, b * pk, c, d) for a, b, c, d in heel_toe(rng, kind, 1.5)]
    dens = burst_density(segs)
    x = grain_cloud(rng, bank, dur, dens, glen=(0.001, 0.005), amp_sigma=0.7)
    # pebbles knocking each other: resonant clicks following the same envelope
    tt = np.linspace(0, dur, 400)
    d = dens(tt)
    nclick = {"step": 40, "dig": 30, "place": 35, "break": 90}[kind]
    times = rng.choice(tt, size=nclick, p=d / d.sum()) + rng.uniform(0, 0.004, nclick)
    c = clicks(rng, dur, times, (1100 * p, 4800 * p), None, (0.0015, 0.005), amp_sigma=0.6)
    x = x / (np.max(np.abs(x)) + 1e-9) + 0.9 * c / (np.max(np.abs(c)) + 1e-9)
    tg = {"step": 0.4, "dig": 0.3, "place": 0.7, "break": 0.6}[kind]
    x += tg * pad(thump(rng, 0.09, 220 * p, 0.003, 0.025), dur)[:len(x)]
    if kind == "break":
        x += 0.5 * clicks(rng, dur, rng.uniform(0.12, dur * 0.85, 18), (900, 3500), None, (0.002, 0.006))
    return reverb(x, ir_for("foley"), 0.14)


def m_sand(rng, kind):
    p = rng.uniform(0.9, 1.1)
    dur = DUR[kind] * 1.1
    bank = GrainBank(rng, 700 * p, 4800 * p, bands=10, q=1.4)
    pk = {"step": 3500, "dig": 3500, "place": 3500, "break": 4500}[kind]
    segs = [(a, b * pk, max(c, 0.012), d * 1.2) for a, b, c, d in heel_toe(rng, kind, 1.4)]
    # long overlapping grains -> smooth "shff" hiss instead of a crackle
    x = grain_cloud(rng, bank, dur, burst_density(segs), glen=(0.003, 0.009), amp_sigma=0.35, decay_shape=1.5)
    x = lpf(x, 4500, 2)
    tg = {"step": 0.25, "dig": 0.2, "place": 0.45, "break": 0.35}[kind]
    x = x / (np.max(np.abs(x)) + 1e-9) + tg * pad(thump(rng, 0.1, 180 * p, 0.006, 0.03), dur)[:len(x)]
    if kind == "break":   # grains pouring down
        n = len(x)
        x += 0.35 * lpf(bpf(white(rng, n), 1200, 5000), 5000) * env_ad(n, 0.05, 0.15, 0.04)
    return reverb(x, ir_for("foley"), 0.1)


def m_snow(rng, kind):
    p = rng.uniform(0.9, 1.1)
    dur = DUR[kind] * 1.1
    bank = GrainBank(rng, 350 * p, 3200 * p, bands=10, q=2.5)
    pk = {"step": 1600, "dig": 1600, "place": 1600, "break": 2200}[kind]
    segs = [(a, b * pk, max(c, 0.008), d * 1.3) for a, b, c, d in heel_toe(rng, kind, 1.3)]
    x = grain_cloud(rng, bank, dur, burst_density(segs), glen=(0.0015, 0.006), amp_sigma=0.55, decay_shape=2.0)
    x = x / (np.max(np.abs(x)) + 1e-9)
    # compacting crystals squeak: a couple of narrow, fast-wobbling tones
    n = len(x)
    t = tax(n)
    for k in range(rng.integers(1, 3)):
        f = rng.uniform(800, 1500) * p
        t0 = rng.uniform(0.005, 0.06)
        fm = f * (1 + 0.08 * np.sin(2 * np.pi * rng.uniform(35, 70) * t))
        sq = np.sin(2 * np.pi * np.cumsum(fm) / SR) * env_ad(n, 0.006, rng.uniform(0.015, 0.03), t0)
        x += rng.uniform(0.08, 0.16) * sq
    tg = {"step": 0.5, "dig": 0.35, "place": 0.7, "break": 0.6}[kind]
    x += tg * pad(thump(rng, 0.1, 200 * p, 0.006, 0.03), dur)[:n]
    return reverb(lpf(x, 6000, 2), ir_for("foley"), 0.1)


def m_stone(rng, kind):
    p = rng.uniform(0.9, 1.1)
    dur = DUR[kind]
    n = ns(dur)
    x = np.zeros(n)
    # hard heel / tool click
    hi = {"step": 7000, "dig": 11000, "place": 8000, "break": 11000}[kind]
    cl = burst(rng, 0.01, 900, hi, {"step": 0.0012, "dig": 0.0009, "place": 0.0014, "break": 0.0012}[kind])
    mix_at(x, cl, 0, 1.0)
    # rock body: dense, heavily damped modes
    exc = np.zeros(ns(0.12))
    exc[:ns(0.0015)] = white(rng, ns(0.0015))
    fr = np.array([520, 910, 1380, 1960, 2700, 3500]) * p * rng.uniform(0.95, 1.05, 6)
    dec = np.array([0.018, 0.014, 0.011, 0.009, 0.007, 0.005])
    body = modal(exc, fr, dec * (1.4 if kind == "dig" else 1.0), [1, 0.8, 0.6, 0.45, 0.3, 0.2])
    body /= np.max(np.abs(body)) + 1e-9
    bg = {"step": 0.55, "dig": 0.8, "place": 0.8, "break": 0.9}[kind]
    mix_at(x, body, 0.0005, bg)
    if kind == "step":   # toe tap
        t2 = rng.uniform(0.06, 0.09)
        mix_at(x, burst(rng, 0.01, 900, 6000, 0.001), t2, 0.45)
        mix_at(x, body, t2 + 0.0005, 0.25)
    if kind == "dig":    # metal tool rings briefly
        ring = modal(exc, np.array([2650, 4100, 5900]) * rng.uniform(0.95, 1.05), [0.035, 0.025, 0.018], [1, 0.6, 0.4])
        mix_at(x, ring / (np.max(np.abs(ring)) + 1e-9), 0, 0.18)
    # grit under the sole / chips
    bank = GrainBank(rng, 2000, 7500, bands=8, q=2)
    gd = {"step": 500, "dig": 800, "place": 400, "break": 900}[kind]
    gr = grain_cloud(rng, bank, dur, burst_density([(0, gd, 0.002, 0.03)]), glen=(0.0005, 0.002))
    x += 0.25 * gr / (np.max(np.abs(gr)) + 1e-9)
    tg = {"step": 0.45, "dig": 0.3, "place": 0.9, "break": 0.8}[kind]
    x += tg * thump(rng, dur, 300 * p, 0.0015, 0.018)
    if kind == "break":  # chunks and chips falling and knocking
        times = np.sort(0.04 + rng.exponential(0.09, 26))
        times = times[times < dur - 0.03]
        x += 0.55 * clicks(rng, dur, times, (700 * p, 3800 * p), None, (0.003, 0.012), amp_sigma=0.6) * \
            np.exp(-tax(n) / 0.25)
        x += 0.2 * bpf(white(rng, n), 1500, 7000) * env_ad(n, 0.01, 0.12)
    return reverb(x, ir_for("foley"), 0.18)


def m_wood(rng, kind):
    p = rng.uniform(0.9, 1.12)
    dur = DUR[kind] * (1.15 if kind != "break" else 1.0)
    n = ns(dur)
    x = np.zeros(n)
    f0 = {"step": 210, "dig": 260, "place": 165, "break": 190}[kind] * p
    ratios = np.array([1, 1.62, 2.43, 3.35, 4.7, 6.3, 8.1])
    dec = np.array([0.075, 0.055, 0.04, 0.03, 0.022, 0.015, 0.01]) * (1.25 if kind == "place" else 1)
    hb = {"step": 2200, "dig": 6500, "place": 3000, "break": 6500}[kind]

    def knock(f, gain, t0, sharp=hb):
        exc = np.zeros(ns(0.3))
        L = ns(0.002)
        exc[:L] = lpf(white(rng, L * 2), sharp, 1)[:L] * np.hanning(L)
        y = modal(exc, f * ratios * rng.uniform(0.97, 1.03, len(ratios)), dec,
                  [1, 0.7, 0.5, 0.42, 0.3, 0.2, 0.12])
        y /= np.max(np.abs(y)) + 1e-9
        mix_at(x, y, t0, gain)
        mix_at(x, burst(rng, 0.006, 600, sharp, 0.0008), t0, gain * 0.35)

    knock(f0, 1.0, 0)
    if kind == "step":
        knock(f0 * 1.05, 0.45, rng.uniform(0.06, 0.085))
    if kind == "dig":     # axe bites the fibres
        x += 0.35 * bpf(white(rng, n), 1200, 5000) * env_ad(n, 0.001, 0.02)
    if kind == "place":
        x += 0.4 * thump(rng, dur, 220, 0.002, 0.03)
    if kind == "break":   # splintering snaps, then the pieces knock down
        snaps = np.sort(rng.uniform(0, 0.08, 9))
        x += 0.6 * clicks(rng, dur, snaps, (1500, 5500), None, (0.0015, 0.004), amp_sigma=0.5)
        x += 0.35 * bpf(white(rng, n), 900, 4500) * env_ad(n, 0.002, 0.04)
        for t0 in np.sort(rng.uniform(0.12, 0.4, 3)):
            knock(f0 * rng.uniform(1.4, 2.2), rng.uniform(0.2, 0.35), t0)
    return reverb(x, ir_for("foley"), 0.2)


def m_wool(rng, kind):
    p = rng.uniform(0.9, 1.1)
    dur = DUR[kind]
    n = ns(dur)
    at = {"step": 0.006, "dig": 0.004, "place": 0.005, "break": 0.008}[kind]
    tau = {"step": 0.035, "dig": 0.03, "place": 0.045, "break": 0.08}[kind]
    x = lpf(white(rng, n), 650 * p, 2) * env_ad(n, at, tau)
    x = x / (np.max(np.abs(x)) + 1e-9)
    # fibres brushing: soft, quiet, high
    bank = GrainBank(rng, 1500, 5000, bands=6, q=1.5)
    br = grain_cloud(rng, bank, dur, burst_density([(0, 900, 0.01, tau * 1.3)]), glen=(0.003, 0.01),
                     amp_sigma=0.4, decay_shape=1.2)
    x += 0.12 * br / (np.max(np.abs(br)) + 1e-9)
    if kind == "step":
        mix_at(x, lpf(white(rng, ns(0.1)), 550 * p, 2) * env_ad(ns(0.1), 0.006, 0.03), rng.uniform(0.06, 0.08), 0.4)
    if kind == "break":
        x += 0.25 * lpf(bpf(white(rng, n), 200, 1500), 1200) * env_ad(n, 0.02, 0.1, 0.04)
    x += 0.6 * thump(rng, dur, 160 * p, at, tau * 0.8)
    return reverb(x, ir_for("foley"), 0.08)


def glass_ring(rng, dur, lo, hi, nmodes, decay=(0.03, 0.09)):
    exc = np.zeros(ns(dur))
    exc[:ns(0.0008)] = white(rng, ns(0.0008))
    fr = np.exp(rng.uniform(np.log(lo), np.log(hi), nmodes))
    y = modal(exc, fr, rng.uniform(*decay, nmodes), rng.uniform(0.3, 1.0, nmodes))
    return y / (np.max(np.abs(y)) + 1e-9)


def m_glass(rng, kind):
    p = rng.uniform(0.92, 1.1)
    dur = DUR[kind] * (1.25 if kind == "break" else 1.0)
    n = ns(dur)
    x = np.zeros(n)
    mix_at(x, burst(rng, 0.008, 1500, 12000, 0.0009), 0, 1.0)
    rg = {"step": 0.35, "dig": 0.6, "place": 0.5, "break": 0.5}[kind]
    lo = {"step": 2400, "dig": 2800, "place": 1500, "break": 2000}[kind] * p
    mix_at(x, glass_ring(rng, 0.15, lo, lo * 3.2, 7), 0.0005, rg)
    mix_at(x, thump(rng, 0.06, 400, 0.001, 0.012), 0, {"step": 0.4, "dig": 0.2, "place": 0.6, "break": 0.5}[kind])
    if kind == "step":
        t2 = rng.uniform(0.06, 0.085)
        mix_at(x, burst(rng, 0.008, 1500, 10000, 0.0008), t2, 0.45)
        mix_at(x, glass_ring(rng, 0.1, lo * 1.1, lo * 3.4, 5), t2, 0.15)
    if kind == "break":   # shatter: a crack, then a cascade of falling shards
        mix_at(x, burst(rng, 0.05, 800, 14000, 0.012), 0, 0.8)
        times = np.sort(rng.exponential(0.12, 40)) + 0.01
        times = times[times < dur - 0.06]
        for t0 in times:
            mix_at(x, glass_ring(rng, 0.08, 2500, 11000, 4, (0.008, 0.04)), t0,
                   rng.uniform(0.15, 0.5) * np.exp(-t0 / 0.3))
        x += 0.12 * hpf(white(rng, n), 4000) * env_ad(n, 0.003, 0.08)
    return reverb(x, ir_for("foley"), 0.22)


def m_water(rng, kind):
    """Wading through shallow water (step only)."""
    p = rng.uniform(0.9, 1.1)
    dur = 0.42
    n = ns(dur)
    x = 0.8 * bpf(white(rng, n), 250 * p, 1800 * p) * env_ad(n, 0.025, 0.09)
    x += 0.25 * bpf(white(rng, n), 1500, 6000) * env_ad(n, 0.015, 0.05, 0.02)
    x /= np.max(np.abs(x)) + 1e-9
    for _ in range(rng.integers(7, 14)):
        t0 = rng.uniform(0.01, 0.2)
        mix_at(x, bubble(rng.uniform(450, 2000) * p, rng.uniform(0.006, 0.02), rng.uniform(0.3, 1.0)), t0,
               rng.uniform(0.15, 0.5))
    for _ in range(rng.integers(2, 5)):   # droplets falling back
        mix_at(x, bubble(rng.uniform(1800, 3600), rng.uniform(0.004, 0.01), 0.8), rng.uniform(0.15, 0.35),
               rng.uniform(0.1, 0.25))
    return reverb(x, ir_for("foley"), 0.12)


MATERIALS = {"grass": m_grass, "gravel": m_gravel, "sand": m_sand, "snow": m_snow, "stone": m_stone,
             "wood": m_wood, "wool": m_wool, "glass": m_glass}
TARGET = {"step": -21, "dig": -19, "place": -15, "break": -13}
NVAR = {"step": 5, "dig": 4, "place": 4, "break": 4}


def gen_blocks(want):
    for kind in ("step", "dig", "place", "break"):
        for mat, fn in MATERIALS.items():
            name = f"{kind}_{mat}"
            if want(name):
                variants(name, NVAR[kind], lambda r, i, fn=fn, kind=kind: fn(r, kind), TARGET[kind])
    if want("step_water"):
        variants("step_water", 4, lambda r, i: m_water(r, "step"), -21)


# --------------------------------------------------------------------------------------------------------------------
# Liquids, fire, items
# --------------------------------------------------------------------------------------------------------------------

def s_splash(rng, i):
    dur = 0.9
    n = ns(dur)
    x = np.zeros(n)
    mix_at(x, burst(rng, 0.06, 250, 7000, 0.012, 0.001), 0, 1.0)
    x += 0.6 * bpf(white(rng, n), 300, 2500) * env_ad(n, 0.01, 0.12)
    for _ in range(70):
        t0 = abs(rng.normal(0.03, 0.06))
        mix_at(x, bubble(rng.uniform(300, 2600), rng.uniform(0.006, 0.03), rng.uniform(0.3, 1.2)), t0,
               rng.uniform(0.1, 0.45) * np.exp(-t0 / 0.15))
    for _ in range(18):
        t0 = rng.uniform(0.2, 0.75)
        mix_at(x, bubble(rng.uniform(1500, 4200), rng.uniform(0.003, 0.009), 0.7), t0, rng.uniform(0.08, 0.3))
    return reverb(x, ir_for("foley"), 0.15)


def s_swim(rng, i):
    dur = 0.6
    n = ns(dur)
    x = bpf(white(rng, n), 250 * rng.uniform(0.9, 1.1), 1600) * env_ad(n, 0.1, 0.12)
    x += 0.3 * bpf(white(rng, n), 1500, 5000) * env_ad(n, 0.08, 0.08, 0.05)
    x /= np.max(np.abs(x)) + 1e-9
    for _ in range(rng.integers(5, 10)):
        mix_at(x, bubble(rng.uniform(400, 1500), rng.uniform(0.008, 0.025), 0.6), rng.uniform(0.08, 0.35),
               rng.uniform(0.1, 0.3))
    return reverb(x, ir_for("foley"), 0.12)


def s_bucket(rng, lava, fill):
    dur = 0.95 if lava else 0.75
    n = ns(dur)
    x = np.zeros(n)
    # the pail itself
    exc = np.zeros(ns(0.6))
    exc[:ns(0.002)] = white(rng, ns(0.002))
    ring = modal(exc, [420, 1060, 1840, 2720, 3900], [0.25, 0.18, 0.12, 0.08, 0.05], [1, 0.6, 0.5, 0.3, 0.2])
    mix_at(x, ring / (np.max(np.abs(ring)) + 1e-9), 0, 0.22)
    if lava:   # thick, slow, low gloops and a sizzle
        sl = lpf(white(rng, n), 600) * env_ad(n, 0.08, 0.3, 0.02)
        x += 0.7 * sl / (np.max(np.abs(sl)) + 1e-9)
        for _ in range(8):
            mix_at(x, bubble(rng.uniform(70, 220), rng.uniform(0.03, 0.07), rng.uniform(0.5, 1.4)),
                   rng.uniform(0.03, 0.5), rng.uniform(0.3, 0.7))
        x += 0.1 * hpf(white(rng, n), 3000) * env_ad(n, 0.05, 0.3, 0.1)
    elif fill:  # dip and gulp
        sl = bpf(white(rng, n), 300, 2000) * env_ad(n, 0.02, 0.12, 0.01)
        x += 0.7 * sl / (np.max(np.abs(sl)) + 1e-9)
        for k in range(4):
            mix_at(x, bubble(rng.uniform(260, 520), rng.uniform(0.02, 0.04), 1.0), 0.04 + k * rng.uniform(0.06, 0.1),
                   0.6)
        for _ in range(20):
            mix_at(x, bubble(rng.uniform(600, 2200), rng.uniform(0.005, 0.015), 0.8), rng.uniform(0.02, 0.4),
                   rng.uniform(0.08, 0.25))
    else:      # pour out and splash
        sl = bpf(white(rng, n), 350, 2500) * swell(n, 0.25)
        x += 0.6 * sl / (np.max(np.abs(sl)) + 1e-9)
        for _ in range(45):
            t0 = rng.uniform(0.05, 0.55)
            mix_at(x, bubble(rng.uniform(400, 2600), rng.uniform(0.005, 0.02), 0.9), t0, rng.uniform(0.1, 0.35))
    return reverb(x, ir_for("foley"), 0.15)


def s_fire(rng, i):
    dur = 0.85
    n = ns(dur)
    roar = bpf(colored(rng, n, 1), 150, 900) * smooth_lfo(rng, n, 12, 0.4, 1.0) * swell(n, 0.3, 1, 1)
    x = 0.35 * roar / (np.max(np.abs(roar)) + 1e-9)
    times = np.sort(rng.uniform(0, dur * 0.85, rng.integers(5, 11)))
    extra = times[rng.uniform(0, 1, len(times)) < 0.35] + rng.uniform(0.004, 0.012)
    c = clicks(rng, dur, np.concatenate([times, extra]), (1200, 4500), None, (0.0007, 0.002), amp_sigma=0.7)
    x += c / (np.max(np.abs(c)) + 1e-9)
    x += 0.035 * bpf(white(rng, n), 3000, 9000) * smooth_lfo(rng, n, 6, 0.2, 1)
    return x


def s_lava_pop(rng, i):
    dur = 0.6
    n = ns(dur)
    x = np.zeros(n)
    mix_at(x, bubble(rng.uniform(90, 160), 0.06, 1.6), 0, 1.0)
    mix_at(x, thump(rng, 0.1, 300, 0.004, 0.03), 0, 0.5)
    sp = clicks(rng, dur, np.sort(rng.uniform(0.03, 0.3, 7)), (2000, 6000), None, (0.0006, 0.0015))
    x += 0.55 * sp / (np.max(np.abs(sp)) + 1e-9)
    x += 0.08 * hpf(white(rng, n), 3000) * env_ad(n, 0.02, 0.12, 0.03)
    return reverb(x, ir_for("foley"), 0.12)


def s_hiss(rng, dur, lo, hi, attack, tau, bubbles=12):
    n = ns(dur)
    x = bpf(white(rng, n), lo, hi) * env_ad(n, attack, tau) * smooth_lfo(rng, n, 20, 0.6, 1)
    x /= np.max(np.abs(x)) + 1e-9
    c = clicks(rng, dur, np.sort(rng.uniform(0, dur * 0.7, bubbles)), (2500, 8000), None, (0.0005, 0.0015))
    return x + 0.35 * c / (np.max(np.abs(c)) + 1e-9)


def s_ignite(rng):
    dur = 0.6
    n = ns(dur)
    x = np.zeros(n)
    bank = GrainBank(rng, 3000, 11000, bands=8, q=6)
    for t0 in (0.0, 0.12):
        sc = grain_cloud(rng, bank, 0.07, burst_density([(0, 4000, 0.005, 0.02)]), glen=(0.0004, 0.0015))
        mix_at(x, sc / (np.max(np.abs(sc)) + 1e-9), t0, 0.8)
        exc = np.zeros(ns(0.25))
        exc[:ns(0.001)] = 1
        ring = modal(exc, [2800, 4400, 6100, 7900], [0.06, 0.045, 0.03, 0.02], [1, 0.7, 0.5, 0.3])
        mix_at(x, ring / (np.max(np.abs(ring)) + 1e-9), t0, 0.25)
    fl = bpf(colored(rng, n, 1), 200, 1200) * env_ad(n, 0.06, 0.15, 0.15)
    x += 0.5 * fl / (np.max(np.abs(fl)) + 1e-9)
    return reverb(x, ir_for("foley"), 0.12)


def s_fuse(rng):
    dur = 1.6
    n = ns(dur)
    x = bpf(white(rng, n), 2000, 8000) * smooth_lfo(rng, n, 25, 0.3, 1) * swell(n, 0.08, 1, 0.6)
    x /= np.max(np.abs(x)) + 1e-9
    c = clicks(rng, dur, np.sort(rng.uniform(0, dur * 0.95, 70)), (2000, 7000), None, (0.0005, 0.0015),
               amp_sigma=0.8)
    x = 0.5 * x + c / (np.max(np.abs(c)) + 1e-9)
    x += 0.4 * bpf(colored(rng, n, 1), 200, 900) * env_ad(n, 0.02, 0.15)
    return x


def s_explode(rng, i):
    dur = 2.6
    n = ns(dur)
    t = tax(n)
    x = np.zeros(n)
    mix_at(x, burst(rng, 0.03, 100, 9000, 0.006), 0, 1.0)
    f = 72 * rng.uniform(0.85, 1.15) * np.exp(-t / 0.4) + 26
    x += 1.6 * np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.003, 0.35)
    x += 1.4 * bpf(white(rng, n), 80, 1500, 2) * env_ad(n, 0.002, 0.25)
    x += 1.0 * lpf(colored(rng, n, 2), 140, 2) * env_ad(n, 0.05, 0.9)
    x += 0.6 * bpf(colored(rng, n, 1), 200, 2500, 2) * env_ad(n, 0.01, 0.6)   # audible on small speakers too
    deb = clicks(rng, dur, np.sort(0.05 + rng.exponential(0.35, 60)), (500, 3500), None, (0.002, 0.01))
    x += 0.35 * deb / (np.max(np.abs(deb)) + 1e-9) * np.exp(-t / 0.8)
    x += 0.25 * bpf(white(rng, n), 800, 6000) * env_ad(n, 0.005, 0.3)
    x = reverb(x, ir_for("outdoor"), 0.35)
    return np.tanh(x / (np.max(np.abs(x)) + 1e-9) * 2.2)


def s_thunder(rng, i):
    dur = 6.0
    n = ns(dur)
    t = tax(n)
    x = np.zeros(n)
    near = i == 1
    if i != 3:   # the crack (not for the distant one)
        cr = hpf(white(rng, ns(0.4)), 300 if near else 150) * smooth_lfo(rng, ns(0.4), 60, 0, 1) ** 3 * \
            env_ad(ns(0.4), 0.002, 0.12)
        mix_at(x, cr / (np.max(np.abs(cr)) + 1e-9), 0, 1.0 if near else 0.5)
    rum = lpf(colored(rng, n, 2), 260 if i != 3 else 160, 2)
    mid = bpf(colored(rng, n, 1), 150, 1200 if i != 3 else 600, 2)
    rum = rum / np.std(rum) + 0.45 * mid / np.std(mid)
    bumps = np.zeros(n)
    for _ in range(rng.integers(5, 9)):
        c = rng.uniform(0.1, 3.8)
        w = rng.uniform(0.15, 0.7)
        bumps += rng.uniform(0.4, 1.0) * np.exp(-0.5 * ((t - c) / w) ** 2)
    rum *= bumps * np.exp(-t / 2.2)
    x += 1.5 * rum / (np.max(np.abs(rum)) + 1e-9)
    x = reverb(x, ir_for("outdoor"), 0.4)
    if i == 3:
        x = lpf(x, 700)
    return x


def s_extinguish(rng):
    return reverb(s_hiss(rng, 0.8, 2200, 9000, 0.01, 0.25, 18), ir_for("foley"), 0.1)


def s_fizz(rng):
    return s_hiss(rng, 0.55, 3000, 11000, 0.004, 0.15, 10)


def s_door(rng, i, open_):
    dur = 0.55
    n = ns(dur)
    x = np.zeros(n)
    p = rng.uniform(0.95, 1.05)
    # latch
    exc = np.zeros(ns(0.08))
    exc[:ns(0.0006)] = 1
    latch = modal(exc, [2400 * p, 3900 * p, 6100 * p], [0.008, 0.006, 0.004], [1, 0.6, 0.4])
    latch /= np.max(np.abs(latch)) + 1e-9
    wood_f = np.array([115, 245, 420, 690, 1040, 1500]) * p
    wood_d = np.array([0.12, 0.08, 0.06, 0.04, 0.03, 0.02])
    if open_:
        mix_at(x, latch, 0, 0.5)
        # hinge creak: stick-slip pulse train with a drifting rate, coloured by the door panel
        m = ns(0.32)
        rate = np.linspace(rng.uniform(55, 80), rng.uniform(120, 170), m) * (1 + 0.15 * smooth_lfo(rng, m, 8, -1, 1))
        ph = np.cumsum(rate) / SR
        pulses = np.zeros(m)
        idx = np.nonzero(np.diff(np.floor(ph)) > 0)[0]
        pulses[idx] = rng.uniform(0.5, 1.0, len(idx))
        cr = modal(pulses, [520 * p, 1150 * p, 2050 * p, 3100 * p], [0.01, 0.008, 0.006, 0.004], [1, 0.8, 0.5, 0.3])
        cr *= swell(m, 0.3, 1, 1.5)
        mix_at(x, cr / (np.max(np.abs(cr)) + 1e-9), 0.04, 0.45)
        exc2 = np.zeros(ns(0.4))
        exc2[:ns(0.003)] = lpf(white(rng, ns(0.003)), 1500, 1)
        mix_at(x, modal(exc2, wood_f, wood_d, [1, .7, .5, .4, .3, .2]), 0.0, 3.0)
    else:
        sw = bpf(white(rng, ns(0.12)), 200, 900) * swell(ns(0.12), 0.8)
        mix_at(x, sw / (np.max(np.abs(sw)) + 1e-9), 0, 0.15)
        exc2 = np.zeros(ns(0.45))
        exc2[:ns(0.002)] = lpf(white(rng, ns(0.002)), 3000, 1)
        kn = modal(exc2, wood_f, wood_d, [1, .7, .5, .4, .3, .2])
        mix_at(x, kn / (np.max(np.abs(kn)) + 1e-9), 0.1, 1.0)
        mix_at(x, thump(rng, 0.1, 200, 0.002, 0.03), 0.1, 0.6)
        mix_at(x, latch, 0.125, 0.45)
    return reverb(x, ir_for("room"), 0.18)


def s_eat(rng, i):
    dur = 0.28
    bank = GrainBank(rng, 500, 4500, bands=10, q=2)
    x = grain_cloud(rng, bank, dur, burst_density([(0, 1600, 0.003, 0.045), (0.07, 700, 0.005, 0.04)]),
                    glen=(0.001, 0.005), amp_sigma=0.7)
    x /= np.max(np.abs(x)) + 1e-9
    n = len(x)
    x += 0.4 * lpf(white(rng, n), 500) * env_ad(n, 0.01, 0.05, 0.02)
    return reverb(x, ir_for("foley"), 0.08)


def s_drink(rng, i):
    dur = 0.4
    n = ns(dur)
    x = np.zeros(n)
    for k in range(rng.integers(1, 3)):
        t0 = 0.02 + k * 0.16
        mix_at(x, thump(rng, 0.12, 160, 0.01, 0.04), t0, 0.6)
        mix_at(x, bubble(rng.uniform(230, 420), rng.uniform(0.03, 0.05), 1.2), t0 + 0.01, 0.9)
        mix_at(x, bpf(white(rng, ns(0.08)), 600, 2500) * env_ad(ns(0.08), 0.01, 0.02), t0, 0.15)
    return reverb(x, ir_for("foley"), 0.06)


def s_bow(rng):
    dur = 0.5
    n = ns(dur)
    t = tax(n)
    f = 185 * (1 + 0.04 * np.exp(-t / 0.02))
    ph = 2 * np.pi * np.cumsum(f) / SR
    tw = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph) + 0.12 * np.sin(5 * ph)) * env_ad(n, 0.001, 0.08)
    x = tw / (np.max(np.abs(tw)) + 1e-9)
    x += 0.5 * bpf(white(rng, n), 900, 5000) * env_ad(n, 0.004, 0.05)
    x += 0.4 * burst(rng, dur, 400, 3000, 0.003)
    return reverb(x, ir_for("foley"), 0.1)


def s_bow_draw(rng):
    dur = 0.7
    n = ns(dur)
    rate = np.linspace(35, 110, n)
    ph = np.cumsum(rate * (1 + 0.2 * smooth_lfo(rng, n, 10, -1, 1))) / SR
    pulses = np.zeros(n)
    idx = np.nonzero(np.diff(np.floor(ph)) > 0)[0]
    pulses[idx] = rng.uniform(0.4, 1, len(idx))
    cr = modal(pulses, [480, 1100, 2400, 3600], [0.008, 0.006, 0.004, 0.003], [1, 0.7, 0.4, 0.2])
    x = cr / (np.max(np.abs(cr)) + 1e-9) * swell(n, 0.85, 1, 4) * 0.6
    bank = GrainBank(rng, 1200, 5000, bands=6, q=1.5)
    x += 0.25 * grain_cloud(rng, bank, dur, lambda t: 600 + 0 * t, glen=(0.003, 0.008), amp_sigma=0.4) * swell(n, 0.7)
    return reverb(x, ir_for("foley"), 0.1)


def s_arrow_hit(rng, i):
    dur = 0.35
    n = ns(dur)
    t = tax(n)
    x = 0.8 * thump(rng, dur, 400, 0.001, 0.025, pitch=rng.uniform(150, 220))
    x += 0.5 * burst(rng, dur, 800, 6000, 0.002)
    q = np.sin(2 * np.pi * rng.uniform(260, 340) * t) * (0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(28, 40) * t)) * \
        env_ad(n, 0.005, 0.08, 0.01)
    x += 0.25 * q
    return reverb(x, ir_for("foley"), 0.12)


def s_pop(rng, i):
    f0 = [520, 620, 740, 880][i - 1]
    dur = 0.12
    n = ns(dur)
    t = tax(n)
    f = f0 * (1 + 0.9 * (1 - np.exp(-t / 0.02)))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.0015, 0.022)
    x += 0.15 * np.sin(4 * np.pi * np.cumsum(f) / SR) * env_ad(n, 0.0015, 0.012)
    return reverb(x, ir_for("foley"), 0.06)


def s_click(rng):
    n = ns(0.05)
    exc = np.zeros(n)
    exc[:ns(0.0008)] = white(rng, ns(0.0008))
    x = modal(exc, [3200, 5100, 7600], [0.004, 0.003, 0.002], [1, 0.5, 0.3])
    return hpf(x, 800)


def s_till(rng, i):
    dur = 0.4
    n = ns(dur)
    sc = bpf(white(rng, n), 700, 3200) * env_ad(n, 0.02, 0.07) * smooth_lfo(rng, n, 40, 0.4, 1)
    x = 0.6 * sc / (np.max(np.abs(sc)) + 1e-9)
    bank = GrainBank(rng, 300, 2500, bands=8, q=2)
    gr = grain_cloud(rng, bank, dur, burst_density([(0.01, 1200, 0.01, 0.08), (0.08, 600, 0.02, 0.1)]),
                     glen=(0.0015, 0.006), amp_sigma=0.7)
    x += gr / (np.max(np.abs(gr)) + 1e-9)
    x += 0.5 * thump(rng, dur, 250, 0.003, 0.03)
    return reverb(x, ir_for("foley"), 0.12)


def s_tool_break(rng):
    dur = 0.55
    n = ns(dur)
    x = np.zeros(n)
    mix_at(x, burst(rng, 0.04, 600, 10000, 0.006), 0, 1.0)
    mix_at(x, thump(rng, 0.1, 400, 0.001, 0.02), 0, 0.5)
    for t0 in np.sort(rng.uniform(0.02, 0.35, 7)):
        mix_at(x, glass_ring(rng, 0.12, 1500, 6000, 4, (0.01, 0.05)), t0, rng.uniform(0.15, 0.4))
    c = clicks(rng, dur, np.sort(rng.uniform(0.03, 0.4, 12)), (1200, 4000), None, (0.002, 0.006))
    x += 0.3 * c / (np.max(np.abs(c)) + 1e-9)
    return reverb(x, ir_for("foley"), 0.15)


def gen_misc(want):
    jobs = [
        ("splash", lambda: variants("splash", 2, s_splash, -14)),
        ("swim", lambda: variants("swim", 4, s_swim, -19)),
        ("bucket_fill_lava", lambda: single("bucket_fill_lava", lambda r: s_bucket(r, True, True), -15)),
        ("bucket_empty_lava", lambda: single("bucket_empty_lava", lambda r: s_bucket(r, True, False), -15)),
        ("bucket_fill", lambda: single("bucket_fill", lambda r: s_bucket(r, False, True), -15)),
        ("bucket_empty", lambda: single("bucket_empty", lambda r: s_bucket(r, False, False), -15)),
        ("fire", lambda: variants("fire", 4, s_fire, -21)),
        ("lava", lambda: variants("lava", 3, s_lava_pop, -18)),
        ("extinguish", lambda: single("extinguish", s_extinguish, -17)),
        ("fizz", lambda: single("fizz", s_fizz, -18)),
        ("ignite", lambda: single("ignite", s_ignite, -17)),
        ("fuse", lambda: single("fuse", s_fuse, -15)),
        ("explode", lambda: variants("explode", 3, s_explode, -8)),
        ("thunder", lambda: variants("thunder", 3, s_thunder, -10)),
        ("door_open", lambda: variants("door_open", 2, lambda r, i: s_door(r, i, True), -15)),
        ("door_close", lambda: variants("door_close", 2, lambda r, i: s_door(r, i, False), -14)),
        ("eat", lambda: variants("eat", 3, s_eat, -18)),
        ("drink", lambda: variants("drink", 3, s_drink, -18)),
        ("bow_draw", lambda: single("bow_draw", s_bow_draw, -19)),
        ("bow", lambda: single("bow", s_bow, -15)),
        ("arrow_hit", lambda: variants("arrow_hit", 3, s_arrow_hit, -16)),
        ("pop", lambda: variants("pop", 4, s_pop, -21)),
        ("click", lambda: single("click", s_click, -24)),
        ("till", lambda: variants("till", 3, s_till, -16)),
        ("tool_break", lambda: single("tool_break", s_tool_break, -15)),
    ]
    for name, job in jobs:
        if want(name):
            job()


# --------------------------------------------------------------------------------------------------------------------
# Ambience: beds (seamless loops) and one-shots
# --------------------------------------------------------------------------------------------------------------------

def loop_bed(name, dur, fn, target=-22, xfade=1.5, q=3):
    rng = np.random.default_rng(seed(name))
    x = fn(rng, ns(dur + xfade))
    x = make_loop(hpf(x, 25, 2), xfade)
    write(name, finish(x, target, loop=True, rms_overall=True, hp=0), q=q)


def bed_wind(rng, n, strong=False):
    low = lpf(colored(rng, n, 2), 260 if not strong else 380, 2) * smooth_lfo(rng, n, 0.15, 0.35, 1.0)
    mid = bpf(colored(rng, n, 1), 250, 1100 if not strong else 1800) * smooth_lfo(rng, n, 0.2, 0.1, 1.0) ** 2
    x = low / np.std(low) + (0.35 if not strong else 0.6) * mid / np.std(mid)
    if strong:   # whistling over ridges: narrowband noise on drifting carriers
        t = tax(n)
        for _ in range(3):
            env = lpf(white(rng, n), 30, 2)
            env /= np.std(env)
            f = rng.uniform(450, 900) * (1 + 0.25 * smooth_lfo(rng, n, 0.1, -1, 1))
            wh = env * np.sin(2 * np.pi * np.cumsum(f) / SR) * smooth_lfo(rng, n, 0.12, 0, 1) ** 3
            x += 0.25 * wh
    return x


def bed_leaves_wind(rng, n):
    x = bed_wind(rng, n) * 0.6
    bank = GrainBank(rng, 1500, 7000, bands=10, q=2)
    lv = grain_cloud(rng, bank, n / SR, lambda t: 300 + 0 * t, glen=(0.002, 0.006), amp_sigma=0.5)
    lv *= smooth_lfo(rng, n, 0.2, 0.05, 1.0) ** 2
    return x + 0.6 * lv / (np.std(lv) + 1e-9)


def bed_night(rng, n):
    """Crickets: several individuals at different distances, plus a faint far chorus."""
    t = tax(n)
    x = np.zeros(n)
    for k in range(6):
        fc = rng.uniform(3900, 5200)
        period = rng.uniform(0.55, 1.2)
        npulse = rng.integers(3, 5)
        dist = rng.uniform(0.25, 1.0)
        tt = rng.uniform(0, period)
        one = np.zeros(ns(0.15))
        for pnum in range(npulse):
            L = ns(rng.uniform(0.012, 0.018))
            seg = np.sin(2 * np.pi * fc * tax(L)) * np.hanning(L)
            mix_at(one, seg, pnum * 0.028)
        while tt < n / SR:
            mix_at(x, one, tt, dist * rng.uniform(0.8, 1.0))
            tt += period * rng.uniform(0.95, 1.05)
    x = reverb(x, ir_for("forest"), 0.3, extend=False)
    ch = bpf(white(rng, n), 4300, 5200) * (0.6 + 0.4 * np.sin(2 * np.pi * 31 * t))
    x = x / (np.std(x) + 1e-9) + 0.25 * ch / np.std(ch)
    w = lpf(colored(rng, n, 2), 200) * smooth_lfo(rng, n, 0.15, 0.2, 1)
    return x + 0.35 * w / np.std(w)


def bed_cave(rng, n):
    t = tax(n)
    r = lpf(colored(rng, n, 2), 170, 2) * smooth_lfo(rng, n, 0.1, 0.5, 1.0)
    air = bpf(colored(rng, n, 1), 130, 600) * smooth_lfo(rng, n, 0.12, 0.15, 1.0) ** 2
    hum = np.sin(2 * np.pi * 38 * t + 0.4 * np.sin(2 * np.pi * 0.07 * t)) * 0.15
    return r / np.std(r) + 0.45 * air / np.std(air) + hum


def bed_water(rng, n):
    """Small waves lapping on a shore: slow swells of wash plus bubbly little splashes near each crest."""
    x = np.zeros(n)
    dur = n / SR
    lowbed = lpf(colored(rng, n, 2), 300)
    x += 0.25 * lowbed / np.std(lowbed)
    tt = 0.0
    while tt < dur:
        wl = rng.uniform(3.0, 4.5)
        m = ns(wl)
        wash = bpf(colored(rng, m, 1), 300, 3500) * swell(m, rng.uniform(0.35, 0.55), 1.5, 2.5)
        mix_at(x, wash / (np.std(wash) + 1e-9), tt, rng.uniform(0.6, 1.0))
        for _ in range(rng.integers(10, 20)):
            t0 = tt + wl * rng.uniform(0.3, 0.6)
            mix_at(x, bubble(rng.uniform(350, 1800), rng.uniform(0.008, 0.03), rng.uniform(0.3, 1.0)), t0,
                   rng.uniform(0.3, 1.0))
        tt += wl * rng.uniform(0.75, 0.95)
    return x


def bed_lava(rng, n):
    dur = n / SR
    r = lpf(colored(rng, n, 2), 180, 2)
    x = 0.5 * r / np.std(r)
    for _ in range(int(dur * 3.5)):
        t0 = rng.uniform(0, dur)
        mix_at(x, bubble(rng.uniform(55, 200), rng.uniform(0.03, 0.08), rng.uniform(0.6, 1.8)), t0,
               rng.uniform(1.0, 3.0))
    c = clicks(rng, dur, np.sort(rng.uniform(0, dur, int(dur * 6))), (1800, 6000), None, (0.0006, 0.0015))
    x += 0.8 * c / (np.max(np.abs(c)) + 1e-9)
    h = hpf(white(rng, n), 3500) * smooth_lfo(rng, n, 0.5, 0.2, 1)
    return x + 0.08 * h / np.std(h)


def bed_underwater(rng, n):
    dur = n / SR
    r = lpf(colored(rng, n, 2), 320, 2) * smooth_lfo(rng, n, 0.2, 0.5, 1)
    x = r / np.std(r)
    for _ in range(int(dur * 1.2)):
        t0 = rng.uniform(0, dur)
        for k in range(rng.integers(3, 9)):
            mix_at(x, lpf(bubble(rng.uniform(250, 900), rng.uniform(0.01, 0.03), 0.8), 900), t0 + k * 0.05, 0.6)
    return x


def bed_rain(rng, n, leaves):
    dur = n / SR
    bed = hpf(lpf(colored(rng, n, 1), 9000 if not leaves else 7000), 400)
    x = (0.8 if not leaves else 0.5) * bed / np.std(bed)
    m = int(dur * (500 if not leaves else 280))
    times = rng.uniform(0, dur, m)
    d = np.zeros(n)
    idx = (times * SR).astype(int)
    np.add.at(d, idx, np.exp(rng.normal(0, 0.7, m)) * rng.choice([-1, 1], m))
    if leaves:   # drops slapping on leaves: short resonant ticks
        drops = sum(reson(d * (np.arange(n) % 3 == k), f, 4) for k, f in enumerate([1800, 2900, 4300]))
        x += 1.2 * drops / (np.std(drops) + 1e-9)
        for _ in range(int(dur * 2.5)):   # big drips from the canopy
            mix_at(x, bubble(rng.uniform(1300, 2800), rng.uniform(0.008, 0.02), 0.9), rng.uniform(0, dur),
                   rng.uniform(1.0, 3.0))
    else:
        drops = bpf(d, 1000, 8000, 1)
        x += 1.0 * drops / (np.std(drops) + 1e-9)
        g = lpf(d, 900, 1)
        x += 0.5 * g / (np.std(g) + 1e-9)
    return x


def a_bird(rng, i):
    """Eight little songbird 'species'."""
    x = np.zeros(ns(3.0))

    def note(t0, f0, f1, dur, amp=1.0, vib=(0, 0), harm=0.12):
        m = ns(dur)
        t = tax(m)
        f = f0 * (f1 / f0) ** (t / dur)
        if vib[1]:
            f = f * (1 + vib[1] * np.sin(2 * np.pi * vib[0] * t))
        ph = 2 * np.pi * np.cumsum(f) / SR
        e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.5
        mix_at(x, amp * (np.sin(ph) + harm * np.sin(2 * ph)) * e, t0)

    p = rng.uniform(0.95, 1.05)
    if i == 1:     # fee-bee
        note(0.0, 4100 * p, 4000 * p, 0.32)
        note(0.42, 3450 * p, 3350 * p, 0.38, 0.9, vib=(18, 0.01))
    elif i == 2:   # rising trill
        for k in range(14):
            f = (3400 + k * 90) * p
            note(k * 0.055, f, f * 1.5, 0.03, 0.6 + 0.03 * k)
    elif i == 3:   # warble
        t0 = 0.0
        for _ in range(7):
            f0 = rng.uniform(2200, 3900) * p
            f1 = f0 * rng.uniform(0.75, 1.35)
            d = rng.uniform(0.07, 0.15)
            note(t0, f0, f1, d, rng.uniform(0.6, 1.0))
            t0 += d + rng.uniform(0.03, 0.08)
    elif i == 4:   # tweets
        for k in range(3):
            note(k * rng.uniform(0.13, 0.18), 5200 * p, 3100 * p, 0.045)
    elif i == 5:   # descending cascade + flourish
        for k in range(9):
            f = (5200 - k * 230) * p
            note(k * 0.07, f, f * 0.8, 0.05, 0.8)
        note(0.7, 3000 * p, 4600 * p, 0.12, 1.0)
    elif i == 6:   # fluty thrush phrase
        t0 = 0.0
        for f in rng.choice([2100, 2500, 2800, 3300, 3700], 4):
            note(t0, f * p, f * p * rng.uniform(0.95, 1.08), 0.2, 0.9, vib=(25, 0.015), harm=0.3)
            t0 += 0.26
    elif i == 7:   # wood pigeon coo (low and soft)
        for k, (f, d) in enumerate([(520, 0.25), (600, 0.45), (540, 0.25), (520, 0.25)]):
            note([0, 0.32, 0.9, 1.2][k], f * p, f * p * 0.92, d, 0.8, harm=0.25)
    else:          # sparrow chips
        for k in range(5):
            note(k * rng.uniform(0.09, 0.12), 6200 * p, 4800 * p, 0.022, 0.8)
    x = lpf(x, rng.uniform(6500, 9000), 2)
    return reverb(x, ir_for("forest"), 0.3)


def a_owl(rng, i):
    x = np.zeros(ns(3.5))
    pat = [(0, 0.45), (0.75, 0.22), (1.05, 0.55)] if i == 1 else [(0, 0.6), (0.9, 0.6)]
    f0 = rng.uniform(340, 400)
    for t0, d in pat:
        m = ns(d)
        t = tax(m)
        f = f0 * (1 + 0.06 * np.sin(np.pi * t / d)) * (1 - 0.04 * t / d)
        tone = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.08 * np.sin(4 * np.pi * np.cumsum(f) / SR)
        e = swell(m, 0.3, 1.5, 1.5)
        br = bpf(white(rng, m), f0 * 1.5, f0 * 3) * 0.05
        mix_at(x, (tone + br) * e, t0)
    return reverb(lpf(x, 2500), ir_for("forest"), 0.45)


def a_drip(rng, i):
    x = np.zeros(ns(0.2))
    mix_at(x, bubble(rng.uniform(1100, 3000), rng.uniform(0.008, 0.025), rng.uniform(0.4, 1.2)), 0.002)
    mix_at(x, burst(rng, 0.004, 2000, 9000, 0.0005), 0, 0.3)
    x = lpf(x, 9000 if i < 4 else 4000)   # 4, 5: further away
    y = reverb(pad(x, 2.6), ir_for("cave"), 0.75 if i < 4 else 0.9, extend=False)
    return y


def a_cave(rng, i):
    """Eerie, distant, reverberant 'cave sounds'."""
    dur = 5.0
    n = ns(dur)
    t = tax(n)
    x = np.zeros(n)
    if i == 1:     # low drone swell
        for f in (82, 87.3, 165, 247):
            x += np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * (0.5 if f > 200 else 1.0)
        x += 0.8 * bpf(colored(rng, n, 1), 120, 600)
        x *= swell(n, 0.4, 2, 2)
    elif i == 2:   # distant moan
        f = 78 * (1 - 0.22 * t / dur) * (1 + 0.012 * np.sin(2 * np.pi * 4.5 * t))
        saw = signal.sawtooth(2 * np.pi * np.cumsum(f) / SR)
        x = reson(saw, 420, 4) + 0.6 * reson(saw, 950, 6)
        x = lpf(x, 1100) * swell(n, 0.35, 2, 2)
    elif i == 3:   # tunnel howl
        env = lpf(white(rng, n), 25, 2)
        env /= np.std(env)
        f = 300 + 360 * np.sin(np.pi * np.clip(t / (dur * 0.8), 0, 1)) ** 2
        x = env * np.sin(2 * np.pi * np.cumsum(f) / SR) * swell(n, 0.45, 2, 2)
        x += 0.3 * bpf(colored(rng, n, 1), 200, 700) * swell(n, 0.5)
    elif i == 4:   # rocks tumbling somewhere far off
        times = np.sort(0.2 + np.cumsum(rng.exponential(0.12, 16)))
        times = times[times < 2.5]
        x = clicks(rng, dur, times, (300, 2000), None, (0.004, 0.015), amp_sigma=0.6)
        x = lpf(x, 2500) * np.exp(-t / 1.5)
    elif i == 5:   # reverse shimmer swelling into a thud
        m = ns(2.2)
        sh = glass_ring(rng, 2.2, 500, 3000, 9, (0.5, 1.2))
        sh = reverb(sh, ir_for("cave"), 0.8, extend=False)[::-1]
        mix_at(x, sh * swell(m, 0.95, 3, 0.2), 0)
        mix_at(x, thump(rng, 0.6, 320, 0.002, 0.15, pitch=80), 2.2, 2.0)
    else:          # deep heartbeat booms
        for t0 in (0.1, 0.55):
            mix_at(x, thump(rng, 0.8, 260, 0.004, 0.18, pitch=70), t0, 1.0)
        x += 0.3 * lpf(colored(rng, n, 2), 120) * swell(n, 0.2)
    x = reverb(x, ir_for("cave"), 0.85, extend=False)
    return x


def a_gust(rng, i):
    dur = rng.uniform(3.0, 4.5)
    n = ns(dur)
    x = bed_wind(rng, n, strong=True) * swell(n, rng.uniform(0.35, 0.55), 1.5, 2)
    return x


def a_leaves(rng, i):
    dur = rng.uniform(1.8, 2.8)
    n = ns(dur)
    bank = GrainBank(rng, 1400, 7500, bands=10, q=2)
    pk = rng.uniform(0.35, 0.55)
    env = swell(512, pk, 1.5, 2)
    tt = np.linspace(0, dur, 512)
    x = grain_cloud(rng, bank, dur, lambda t: 2500 * np.interp(t, tt, env) + 20, glen=(0.0015, 0.005),
                    amp_sigma=0.6)
    x /= np.max(np.abs(x)) + 1e-9
    w = lpf(colored(rng, n, 2), 300) * swell(n, pk)
    return x + 0.35 * w / (np.max(np.abs(w)) + 1e-9)


def gen_ambience(want):
    beds = [
        ("loop_wind", 12, lambda r, n: bed_wind(r, n)),
        ("loop_wind_high", 12, lambda r, n: bed_wind(r, n, True)),
        ("loop_forest", 12, bed_leaves_wind),
        ("loop_night", 10, bed_night),
        ("loop_cave", 12, bed_cave),
        ("loop_water", 12, bed_water),
        ("loop_lava", 8, bed_lava),
        ("loop_underwater", 8, bed_underwater),
        ("rain", 8, lambda r, n: bed_rain(r, n, False)),
        ("rain_leaves", 8, lambda r, n: bed_rain(r, n, True)),
    ]
    for name, dur, fn in beds:
        if want(name):
            loop_bed(name, dur, fn)
    shots = [
        ("amb_bird", 8, a_bird, -19),
        ("amb_owl", 2, a_owl, -19),
        ("amb_drip", 5, a_drip, -18),
        ("amb_cave", 6, a_cave, -16),
        ("amb_gust", 3, a_gust, -18),
        ("amb_leaves", 3, a_leaves, -19),
    ]
    for name, cnt, fn, tgt in shots:
        if want(name + "_"):
            variants(name, cnt, fn, tgt, base_copy=False, fade_out=0.25, trim_db=-55)


# --------------------------------------------------------------------------------------------------------------------
# Analysis
# --------------------------------------------------------------------------------------------------------------------

def load_ogg(p):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def analyse(x):
    pk = 20 * np.log10(np.max(np.abs(x)) + 1e-12)
    st = 20 * np.log10(st_rms(x) + 1e-12)
    X = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2   # power-weighted: the codec noise floor does not skew it
    f = np.fft.rfftfreq(len(x), 1 / SR)
    cen = float((X * f).sum() / (X.sum() + 1e-12))
    return len(x) / SR, pk, st, cen


SINGLES = {"click", "bow", "bow_draw", "fuse", "ignite", "fizz", "extinguish", "tool_break", "bucket_fill",
           "bucket_empty", "bucket_fill_lava", "bucket_empty_lava"}


def stats():
    import glob
    total = 0
    groups = {}
    for p in sorted(glob.glob(os.path.join(OUT, "*.ogg"))):
        total += os.path.getsize(p)
        base = os.path.basename(p)[:-4]
        stem = base.rsplit("_", 1)[0] if base.rsplit("_", 1)[-1].isdigit() else None
        if not stem and (base.startswith("loop_") or base.startswith("rain") or base in SINGLES):
            stem = base
        if stem and not stem.startswith("music"):
            groups.setdefault(stem, []).append(analyse(load_ogg(p)) + (os.path.getsize(p),))
    print(f"{'group':20s} {'n':>2s} {'len s':>6s} {'peak':>6s} {'st50':>6s} {'pcentroid':>9s} {'KB':>5s}")
    for g, rows in groups.items():
        a = np.array(rows)
        print(f"{g:20s} {len(a):2d} {a[:, 0].mean():6.2f} {a[:, 1].max():6.1f} {a[:, 2].mean():6.1f} "
              f"{a[:, 3].mean():9.0f} {a[:, 4].sum() / 1024:5.0f}")
    print(f"total sounds/: {total / 1048576:.2f} MB")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if "--stats" in sys.argv:
        stats()
        return
    want = (lambda n: any(n.startswith(a) for a in args)) if args else (lambda n: True)
    os.makedirs(OUT, exist_ok=True)
    gen_blocks(want)
    gen_misc(want)
    gen_ambience(want)
    shutil.rmtree(TMP, ignore_errors=True)
    print(f"wrote {len(WRITTEN)} files")


if __name__ == "__main__":
    main()
