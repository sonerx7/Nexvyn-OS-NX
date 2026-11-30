"""Build BlockCraft block / door / click sounds from Kenney CC0 audio packs.

Sources (all CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/, by Kenney - www.kenney.nl):
  * Impact Sounds    https://kenney.nl/assets/impact-sounds
  * RPG Audio        https://kenney.nl/assets/rpg-audio (OpenGameArt mirror: RPGsounds_Kenney.zip)
  * Interface Sounds https://kenney.nl/assets/interface-sounds

Usage:
  python make_cc0_sounds.py <folder containing the extracted packs> [out_dir]

The folder is searched recursively for the source .ogg files by name, so the pack layout does not matter.
out_dir defaults to ../source/sounds. Needs ffmpeg on PATH.

Every output is mono 44.1 kHz Vorbis q4: leading silence trimmed, cut to a max length, short fades,
small pitch (asetrate) / level variation per variant, then levelled to a per-category RMS target
(digging quieter than breaking, footsteps quiet) with a peak ceiling.
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

# per-variant pitch factors and gain offsets (dB)
PITCH = [1.0, 0.93, 1.07, 0.96, 1.04]
GAIN = [0.0, -1.0, 0.5, -0.5, -1.5]

# category -> (target mean volume dB, number of variants, max length s)
CAT = {
    "step": (-27.0, 5, 0.30),
    "dig": (-25.0, 4, 0.20),
    "place": (-20.5, 4, 0.30),
    "break": (-19.5, 4, 0.50),
}


def seq(prefix, n=5):
    return [f"{prefix}_{i:03d}.ogg" for i in range(n)]


CONCRETE = seq("footstep_concrete")
GRASS = seq("footstep_grass")
SNOW = seq("footstep_snow")
WOODSTEP = seq("footstep_wood")
CARPET = seq("footstep_carpet")
MINING = seq("impactMining")

# Recipes: stem -> dict(src=[files], mix=[files] or None, mixw=weight, pitch=extra factor, filt=extra ffmpeg filters)
R = {}


def mat(m, step, dig, place, brk):
    R[f"step_{m}"] = step
    R[f"dig_{m}"] = dig
    R[f"place_{m}"] = place
    R[f"break_{m}"] = brk


mat("stone",
    dict(src=CONCRETE),
    dict(src=MINING, filt="highpass=f=250"),
    dict(src=CONCRETE, mix=seq("impactPunch_medium"), mixw=0.35, pitch=0.85),
    dict(src=MINING, mix=CONCRETE, mixw=0.8, pitch=0.92))
mat("wood",
    dict(src=WOODSTEP),
    dict(src=seq("impactWood_light")),
    dict(src=seq("impactWood_heavy")),
    dict(src=seq("impactPlank_medium"), mix=seq("impactWood_medium"), mixw=0.6))
mat("grass",
    dict(src=GRASS),
    dict(src=GRASS, pitch=1.1),
    dict(src=seq("impactSoft_medium"), mix=GRASS, mixw=0.8),
    dict(src=GRASS, mix=seq("impactSoft_heavy"), mixw=0.5, pitch=0.9))
mat("gravel",
    dict(src=SNOW, mix=CONCRETE, mixw=0.7, pitch=1.15, filt="highpass=f=300"),
    dict(src=SNOW, mix=CONCRETE, mixw=0.8, pitch=1.2, filt="highpass=f=300"),
    dict(src=SNOW, mix=CONCRETE, mixw=0.9, pitch=1.0),
    dict(src=SNOW, mix=CONCRETE, mixw=0.9, pitch=0.9))
mat("sand",
    dict(src=SNOW, mix=CARPET, mixw=0.6, pitch=1.25, filt="highpass=f=500,lowpass=f=7000"),
    dict(src=SNOW, mix=CARPET, mixw=0.6, pitch=1.3, filt="highpass=f=500,lowpass=f=7000"),
    dict(src=SNOW, mix=seq("impactSoft_medium"), mixw=0.7, pitch=1.15, filt="highpass=f=300"),
    dict(src=SNOW, mix=CARPET, mixw=0.8, pitch=1.05, filt="highpass=f=300"))
mat("snow",
    dict(src=SNOW),
    dict(src=SNOW, pitch=1.08),
    dict(src=SNOW, mix=seq("impactSoft_medium"), mixw=0.6),
    dict(src=SNOW, pitch=0.88))
mat("wool",
    dict(src=CARPET),
    dict(src=seq("impactSoft_medium"), pitch=1.05),
    dict(src=seq("impactSoft_heavy"), pitch=1.1),
    dict(src=seq("impactSoft_heavy"), mix=CARPET, mixw=0.7))
mat("glass",
    dict(src=CONCRETE, pitch=1.1),  # Minecraft: walking on glass sounds like stone
    dict(src=seq("impactGlass_light"), pitch=1.05),
    dict(src=seq("impactGlass_light"), mix=CONCRETE, mixw=0.4),
    dict(src=seq("impactGlass_heavy"), mix=seq("impactGlass_medium"), mixw=0.7))

# other sounds: stem -> (recipe, target mean dB, variants, max length)
EXTRA = {
    "door_open": (dict(src=["doorOpen_1.ogg", "doorOpen_2.ogg"]), -20.5, 2, 0.75),
    "door_close": (dict(src=["doorClose_1.ogg", "doorClose_3.ogg", "doorClose_2.ogg"]), -20.0, 2, 0.65),
    "click": (dict(src=["click_001.ogg"]), -24.0, 0, 0.12),
}


def find_sources(root):
    idx = {}
    for d, _, files in os.walk(root):
        for f in files:
            if f.lower().endswith(".ogg"):
                idx.setdefault(f, os.path.join(d, f))
    return idx


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def render(idx, rec, i, dur, tmp):
    p = PITCH[i % len(PITCH)] * rec.get("pitch", 1.0)
    src = idx[rec["src"][i % len(rec["src"])]]
    inputs = ["-i", src]
    chain = f"aformat=channel_layouts=mono,asetrate={int(44100 * p)},aresample=44100," \
            "silenceremove=start_periods=1:start_threshold=-45dB"
    if rec.get("mix"):
        m = idx[rec["mix"][(i + 2) % len(rec["mix"])]]
        inputs += ["-i", m]
        fg = f"[0:a]{chain}[a];[1:a]{chain},volume={rec.get('mixw', 0.5)}[b];" \
             "[a][b]amix=inputs=2:normalize=0:duration=longest"
    else:
        fg = f"[0:a]{chain}"
    fade = min(0.08, dur * 0.35)
    fg += f",atrim=0:{dur},afade=t=in:d=0.003,afade=t=out:st={dur - fade:.3f}:d={fade:.3f}"
    if rec.get("filt"):
        fg += "," + rec["filt"]
    fg += "[o]"
    r = run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", fg, "-map", "[o]",
             "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", tmp])
    if r.returncode:
        raise RuntimeError(r.stderr)


def level(tmp, target, gain_off, out):
    r = run(["ffmpeg", "-v", "info", "-i", tmp, "-af", "volumedetect", "-f", "null", "-"])
    mean = float(re.search(r"mean_volume: (-?[\d.]+)", r.stderr).group(1))
    peak = float(re.search(r"max_volume: (-?[\d.]+)", r.stderr).group(1))
    g = min(target + gain_off - mean, -1.0 - peak)
    r = run(["ffmpeg", "-y", "-v", "error", "-i", tmp, "-af", f"volume={g:.2f}dB,areverse,silenceremove="
             "start_periods=1:start_threshold=-60dB,areverse", "-ac", "1", "-ar", "44100",
             "-c:a", "libvorbis", "-q:a", "4", out])
    if r.returncode:
        raise RuntimeError(r.stderr)


def build(idx, stem, rec, target, n, dur, out_dir, tmp):
    for i in range(max(n, 1)):
        render(idx, rec, i, dur, tmp)
        name = f"{stem}_{i + 1}.ogg" if n else f"{stem}.ogg"
        level(tmp, target, GAIN[i % len(GAIN)], os.path.join(out_dir, name))
        if n and i == 0:  # single-name copy (fallback / non-variant players)
            level(tmp, target, 0.0, os.path.join(out_dir, f"{stem}.ogg"))


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    idx = find_sources(sys.argv[1])
    out_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "source", "sounds")
    tmp = os.path.join(out_dir, "_tmp_cc0.wav")
    try:
        for stem, rec in R.items():
            target, n, dur = CAT[stem.split("_")[0]]
            build(idx, stem, rec, target, n, dur, out_dir, tmp)
            print("ok", stem)
        for stem, (rec, target, n, dur) in EXTRA.items():
            build(idx, stem, rec, target, n, dur, out_dir, tmp)
            print("ok", stem)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


if __name__ == "__main__":
    main()
