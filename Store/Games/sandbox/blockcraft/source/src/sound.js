// Sound effects, ambience and music. The sounds are close-mic foley synthesized by tools/make_sounds.py (Puffcap and
// mob voices from earlier tools). The audio API has no pitch / pan / live volume, so:
//   * frequently heard sounds come as pre-rendered variants (step_grass_1..5.ogg) picked at random, never the same one
//     twice in a row, with a slight random volume;
//   * loudness by distance is decided when a sound starts (smooth curve: full within 2 blocks, silent at 24);
//   * underground, nearby sounds get a quieter delayed copy (cave echo);
//   * ambience beds are loops restarted at a new volume step when their target level changes; birds, owls, drips,
//     gusts and cave sounds are one-shots scheduled with jitter.
import { blocks, isWater, isLava } from "./registry.js";

const NEAR = 2, FAR = 24;
const RANGE = { explode: 3, thunder: 8, fuse: 1.2, lava: 0.7, fire: 0.7 };
const DIR = "bundle:/sounds/";

// file stem -> number of variants (stem_1.ogg .. stem_N.ogg)
const VARIANTS = {
  step_water: 4, splash: 2, swim: 4, fire: 4, lava: 3, explode: 3, thunder: 3, door_open: 2, door_close: 2,
  eat: 3, drink: 3, arrow_hit: 3, pop: 4, till: 3,
  amb_bird: 8, amb_owl: 2, amb_drip: 5, amb_cave: 6, amb_gust: 3, amb_leaves: 3,
};
for (const m of ["grass", "gravel", "sand", "snow", "stone", "wood", "wool", "glass"]) {
  // few variants: the system decodes every sound file on its first play (a short stall each), so 2 step variants
  // and 1 of the rest, all warmed during loading
  VARIANTS[`step_${m}`] = 2; VARIANTS[`dig_${m}`] = 1; VARIANTS[`place_${m}`] = 1; VARIANTS[`break_${m}`] = 1;
}

// minimum seconds between two plays of the same sound (stacked identical sounds would only get louder)
const COOLDOWN = { fire: 0.15, lava: 0.2, explode: 0.1, thunder: 0.4, splash: 0.15, swim: 0.15, burp: 0.5 };
const cooldownOf = key =>
  COOLDOWN[key] ?? (key.startsWith("step_") ? 0.09 : key.startsWith("dig_") ? 0.06 : key === "click" || key === "pop" ? 0.03 : 0.045);

// sounds that get a cave echo (first echo; the heavy ones a second, later one too)
const ECHO1 = /^(step_|dig_|place_|break_|door_|bucket_|arrow_hit|tool_break|till|splash|hurt|bow$)/;
const ECHO2 = /^(break_|place_|explode|door_close|tool_break)/;

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const after = (sec, fn) => {
  try {
    if (typeof timer !== "undefined" && timer.after) return timer.after(sec, fn);
    if (typeof setTimeout !== "undefined") return setTimeout(fn, sec * 1000);
  } catch (e) { /* no timers: no echo */ }
  return -1;
};

// distance gain: 1 within NEAR, smooth roll-off (between quadratic and smoothstep) to 0 at far
function distanceGain(d, far) {
  if (d <= NEAR) return 1;
  if (d >= far) return 0;
  const s = 1 - (d - NEAR) / (far - NEAR);
  return 0.5 * s * s * (3 - 2 * s) + 0.5 * s * s;
}

// ambience beds: loop file and how many may play at once
const BEDS = ["loop_wind", "loop_wind_high", "loop_forest", "loop_night", "loop_cave", "loop_water", "loop_lava",
  "loop_underwater", "rain", "rain_leaves"];
const MAX_BEDS = 4;

export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.lx = 0; this.ly = 0; this.lz = 0;
    this.recent = new Map();      // key -> [time of last play, plays in the current burst]
    this.lastVariant = new Map(); // key -> variant index
    this.musicTimer = 25;
    this.music = 0;
    this.rainOn = false;
    // ambience state
    this.loops = new Map();       // bed -> { ch, vol, changedAt }
    this.level = {};              // bed -> smoothed target level 0..1
    this.env = { cave: 0, outdoor: 1, water: 0, lava: 0, leaves: 0, canopy: 0, night: 0, high: 0, depth: 0,
      underwater: false, wading: false, biome: 2, rain: 0, morning: 0 };
    this.envT = 0;
    this.fresh = true;            // first sample after a (re)start: no fade-in from the defaults
    this.shots = { bird: rnd(2, 6), owl: rnd(20, 40), drip: rnd(1, 4), cave: rnd(40, 90), gust: rnd(6, 15), leaves: rnd(5, 12) };
  }

  setListener(x, y, z) { this.lx = x; this.ly = y; this.lz = z; }

  // name: "click", "step:grass", "break:stone"... opts: { x, y, z, volume }
  play(name, opts) {
    const master = this.settings.volume;
    if (!(master > 0)) return;
    let key = name.replace(":", "_");
    if (this.env.wading && key.startsWith("step_") && key !== "step_wool") key = "step_water";  // wading in shallows
    let v = opts && opts.volume !== undefined ? opts.volume : 1;
    let d = 0;
    if (opts && opts.x !== undefined) {
      d = Math.hypot(opts.x - this.lx, opts.y - this.ly, opts.z - this.lz);
      v *= distanceGain(d, FAR * (RANGE[name] || 1));
      if (v <= 0) return;
    }
    if (key === "thunder" || key === "rain") v *= 1 - 0.75 * this.env.cave;   // muffled deep inside the rock
    if (this.env.underwater && !key.startsWith("amb_")) v *= 0.6;
    if (key !== "click") v *= rnd(0.88, 1.04);
    v *= master;
    // cooldown and stacking: the same sound again right away is dropped, a burst of them gets quieter
    const now = sys.time();
    const r = this.recent.get(key);
    let burst = 0;
    if (r) {
      const dt = now - r[0];
      if (dt < cooldownOf(key)) return;
      burst = dt < 0.3 ? r[1] + 1 : 0;
      if (burst > 1) v *= Math.pow(0.75, burst - 1);
    }
    if (v < 0.015) return;
    this.recent.set(key, [now, burst]);
    const file = this.file(key);
    this.raw(file, v);
    // cave echo: a quieter, delayed copy of nearby sounds while the listener is underground
    if (this.env.cave > 0.6 && d < 14 && ECHO1.test(key)) {
      const big = 0.8 + 0.4 * clamp01(this.env.depth / 30);
      const e1 = v * 0.3 * this.env.cave, e2 = v * 0.13 * this.env.cave;
      if (e1 >= 0.015) after(rnd(0.085, 0.13) * big, () => this.raw(file, e1));
      if (e2 >= 0.015 && ECHO2.test(key)) after(rnd(0.22, 0.3) * big, () => this.raw(file, e2));
    }
  }

  file(key) {
    const n = VARIANTS[key];
    if (!n) return `${DIR}${key}.ogg`;
    let i = 1 + ((Math.random() * n) | 0);
    if (n > 1 && i === this.lastVariant.get(key)) i = 1 + (i % n);   // never the same take twice in a row
    this.lastVariant.set(key, i);
    return `${DIR}${key}_${i}.ogg`;
  }

  raw(path, v, loops) {
    const t0 = sys.time();
    let ch = -1;
    try { ch = audio.play(path, Math.min(1, v), loops || 0); } catch (e) { ch = -1; }   // missing file
    const d = sys.time() - t0;
    if (d > 0.03) console.log(`slow sound ${path.slice(15)} ${Math.round(d * 1000)} ms`);
    return ch;
  }

  // background music (a phrase of generative piano every 1-3 minutes) and the ambience
  update(dt, playing) {
    if (this.settings.music && playing) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        this.musicTimer = 60 + Math.random() * 120;
        try { audio.music(`${DIR}music_${this.music % 3}.ogg`); } catch (e) { /* ignore */ }
        this.music++;
      }
    }
    this.updateAmbience(Math.min(dt, 0.25), playing);
  }

  stopMusic() {
    try { audio.musicStop(); } catch (e) { /* ignore */ }
    this.musicTimer = 25;
    this.stopAmbience();
  }

  // called every frame by the weather: is it raining where the player is (the bed follows the rain strength)
  rain(on) {
    this.rainOn = on;
    if (!on && !this.gameOf()) { this.stopBed("rain"); this.stopBed("rain_leaves"); }
  }

  // ---- ambience ------------------------------------------------------------------------------------------------

  gameOf() {
    const app = globalThis.__blockcraft;
    const g = app && app.game;
    return g && !g.disposed && g.world && g.player && g.state !== "loading" ? g : null;
  }

  stopAmbience() {
    for (const name of [...this.loops.keys()]) this.stopBed(name);
    this.level = {};
    this.fresh = true;
  }

  stopBed(name) {
    const l = this.loops.get(name);
    if (!l) return;
    if (l.ch >= 0) { try { audio.stop(l.ch); } catch (e) { /* ignore */ } }
    this.loops.delete(name);
  }

  // what is around the listener (twice a second)
  sampleEnv(g) {
    const w = g.world, p = g.player, e = this.env;
    const x = Math.floor(p.pos.x), y = Math.floor(p.eyeY), z = Math.floor(p.pos.z);
    const sky = w.skyLight(x, y, z);
    const top = w.topY(x, z);
    let biome = w.biome(x, z);
    let surface = top;
    if (g.column) { const c = g.column(x, z, true); surface = c.h; if (biome < 0) biome = c.biome; }
    e.biome = biome < 0 ? 2 : biome;
    e.depth = Math.max(0, Math.min(surface, top) - y);
    // underground: little sky light and well below the ground
    const caveT = sky <= 7 && e.depth > 4 ? clamp01((8 - sky) / 5) * clamp01((e.depth - 4) / 6) : 0;
    e.outdoorT = clamp01((sky - 4) / 10);
    e.caveT = caveT;
    // shallow water at the feet, the head under water
    e.underwater = !!p.eyeInWater;
    e.wading = !!p.inWater && !p.eyeInWater && !p.flying;
    // look around: open water surfaces, lava, leaves
    let water = 0, leaves = 0, lavaD = 99;
    const N = 48;
    for (let i = 0; i < N; i++) {
      const bx = x + ((Math.random() * 21) | 0) - 10, by = y + ((Math.random() * 15) | 0) - 6, bz = z + ((Math.random() * 21) | 0) - 10;
      const id = w.getBlock(bx, by, bz);
      if (!id) continue;
      if (isWater(id)) { if (!w.getBlock(bx, by + 1, bz)) water++; }
      else if (isLava(id)) lavaD = Math.min(lavaD, Math.hypot(bx - x, by - y, bz - z));
      else if (blocks[id] && blocks[id].leaves) leaves++;
    }
    // lava close by: check the eight neighbours of the player too (a lava lake is often below eye level)
    for (let dy = -3; dy <= 1; dy++) {
      for (let dx = -2; dx <= 2; dx += 2) for (let dz = -2; dz <= 2; dz += 2) {
        if (isLava(w.getBlock(x + dx, y + dy, z + dz))) lavaD = Math.min(lavaD, Math.hypot(dx, dy, dz));
      }
    }
    let canopy = 0;
    for (let yy = y + 1; yy <= Math.min(top, y + 14); yy++) {
      const id = w.getBlock(x, yy, z);
      if (id && blocks[id] && blocks[id].leaves) { canopy = 1; break; }
    }
    e.waterT = clamp01(water / N * 5);
    e.leavesT = clamp01(leaves / N * 6);
    e.lavaT = lavaD > 12 ? 0 : Math.pow(1 - lavaD / 12, 1.5);
    e.canopyT = canopy;
    e.highT = clamp01((y - 88) / 22);
    const t = g.time % 1;
    e.night = t >= 0.5 ? clamp01((t - 0.52) / 0.08) * clamp01((0.99 - t) / 0.06) : 0;
    e.morning = t >= 0.96 || t < 0.12 ? 1 : 0;
    const wt = g.weather;
    // follows the rain strength (fades in and out with the weather), only where it rains rather than snows
    e.rainT = wt && wt.precipitationAt && wt.precipitationAt(p.pos.x, p.pos.z) === "rain" ? wt.rain || 0 : 0;
    e.storm = wt ? wt.thunder || 0 : 0;
  }

  updateAmbience(dt, playing) {
    const g = this.gameOf();
    const amb = (this.settings.volume || 0) * (this.settings.ambience ?? 0.7);
    if (!g || !(this.settings.volume > 0)) { if (this.loops.size) this.stopAmbience(); return; }
    const e = this.env;
    this.envT -= dt;
    if (this.envT <= 0) { this.envT = 0.5; try { this.sampleEnv(g); } catch (err) { /* world not ready */ } }
    // smooth the environment (seconds-scale: walking into a cave fades, it does not switch)
    const k = this.fresh && e.caveT !== undefined ? 1 : Math.min(1, dt * 0.8);
    if (k === 1) this.fresh = false;
    for (const [a, b] of [["cave", "caveT"], ["outdoor", "outdoorT"], ["water", "waterT"], ["leaves", "leavesT"],
      ["lava", "lavaT"], ["canopy", "canopyT"], ["high", "highT"], ["rain", "rainT"]]) {
      if (e[b] !== undefined) e[a] += (e[b] - e[a]) * k;
    }
    const out = e.outdoor * (1 - e.cave);
    const wet = e.rain;
    const peaks = e.biome === 6 ? 1 : 0;
    const highK = Math.max(peaks, e.high);
    const muffle = e.underwater ? 0.2 : 1;
    const want = {};
    want.loop_wind = out * 0.32 * (1 - highK) * (1 - 0.6 * e.leaves) * (1 - 0.5 * wet) * (e.night > 0.5 ? 0.8 : 1);
    want.loop_wind_high = out * (0.25 + 0.3 * highK + 0.2 * e.storm) * Math.max(highK, 0.6 * e.storm);
    want.loop_forest = out * 0.42 * e.leaves * (1 - 0.6 * wet);
    want.loop_night = out * 0.5 * e.night * (1 - wet) * (peaks || e.biome === 0 ? 0.2 : 1) * (1 - highK * 0.8);
    want.loop_cave = e.cave * (0.45 + 0.25 * clamp01(e.depth / 40));
    want.loop_water = e.water * (0.25 + 0.4 * out) * 0.75 + (e.biome <= 1 ? 0.25 * out : 0);
    want.loop_lava = e.lava * 0.7;
    for (const b in want) want[b] *= muffle * amb;
    want.loop_underwater = e.underwater ? 0.65 * amb : 0;
    // rain is weather: it follows the master volume (as before) but not the ambience slider
    const vol = this.settings.volume;
    const rainCover = Math.max(e.canopy, e.leaves * 0.8);
    const rainHere = wet * (0.2 + 0.8 * e.outdoor) * (1 - 0.85 * e.cave) * muffle * vol;
    want.rain = rainHere * 0.6 * (1 - 0.7 * rainCover);
    want.rain_leaves = rainHere * 0.55 * rainCover;
    this.manageBeds(dt, want);
    if (playing) this.shoot(dt, g, out, amb * muffle, highK);
  }

  // keep each bed near its target level: start, stop, or restart one volume step louder / quieter
  manageBeds(dt, want) {
    const now = sys.time();
    const order = BEDS.filter(b => (want[b] || 0) > 0.012).sort((a, b) => want[b] - want[a]).slice(0, MAX_BEDS);
    for (const name of BEDS) {
      const target = order.includes(name) ? want[name] : 0;
      const lv = (this.level[name] ?? 0) + (target - (this.level[name] ?? 0)) * Math.min(1, dt * 0.7);
      this.level[name] = lv;
      const l = this.loops.get(name);
      // stop only after the bed has been unwanted for a while (no stutter at the edge of a forest or a cave)
      if (target === 0) { if (l) { l.off = l.off || now; if (now - l.off > 6) this.stopBed(name); } continue; }
      if (l) l.off = 0;
      if (lv < 0.02 && !l) continue;
      if (!l) {
        if (lv >= 0.02 && now - (this.bedStartAt || 0) > 1.0) {   // one new loop per second: each start decodes a file
          this.bedStartAt = now;
          const ch = this.raw(`${DIR}${name}.ogg`, lv, -1);
          this.loops.set(name, { ch, vol: lv, changedAt: now });
        }
      } else if (l.ch < 0) {
        if (now - l.changedAt > 3) this.loops.delete(name);   // no free channel earlier: try again later
      } else if ((lv > l.vol * 2.2 || lv < l.vol * 0.4) && now - l.changedAt > 25) {
        // a loop is never restarted for small level changes: a restart is audible and decodes the file again
        const ch = this.raw(`${DIR}${name}.ogg`, lv, -1);   // new level first, then drop the old one
        if (ch >= 0) {
          try { audio.stop(l.ch); } catch (e) { /* ignore */ }
          l.ch = ch; l.vol = lv; l.changedAt = now;
        }
      }
    }
  }

  // one-shots with jitter: birds by day, owls at night, gusts on the peaks, leaves in the forest, drips and the odd
  // eerie sound in caves
  shoot(dt, g, out, amb, highK) {
    if (!(amb > 0)) return;
    const e = this.env, s = this.shots;
    for (const key in s) s[key] -= dt;
    const fine = e.rain < 0.3;
    if (s.bird <= 0) {
      const biomeOk = e.biome >= 1 && e.biome <= 5 && e.biome !== 4;
      if (out > 0.5 && e.night < 0.3 && fine && biomeOk && highK < 0.5) {
        const forest = 0.45 + 0.55 * e.leaves;
        this.ambient("amb_bird", amb * rnd(0.2, 0.65) * (0.55 + 0.45 * forest) * out);
        s.bird = rnd(2.5, 8) / (forest * (e.morning ? 1.6 : 1)) * (e.biome === 2 ? 1.4 : 1);
      } else s.bird = rnd(3, 6);
    }
    if (s.owl <= 0) {
      if (out > 0.5 && e.night > 0.7 && fine && (e.leaves > 0.15 || e.biome === 3 || e.biome === 5)) {
        this.ambient("amb_owl", amb * rnd(0.25, 0.5));
        s.owl = rnd(25, 75);
      } else s.owl = rnd(10, 20);
    }
    if (s.leaves <= 0) {
      if (out > 0.4 && e.leaves > 0.3) this.ambient("amb_leaves", amb * rnd(0.2, 0.45) * e.leaves * (1 + e.storm));
      s.leaves = rnd(7, 18);
    }
    if (s.gust <= 0) {
      if (out > 0.4 && highK > 0.3) this.ambient("amb_gust", amb * rnd(0.3, 0.55) * highK);
      s.gust = rnd(9, 24);
    }
    if (s.drip <= 0) {
      if (e.cave > 0.6) this.ambient("amb_drip", amb * rnd(0.18, 0.55) * e.cave);
      s.drip = rnd(1.5, 6);
    }
    if (s.cave <= 0) {
      if (e.cave > 0.7) { this.ambient("amb_cave", amb * rnd(0.35, 0.6)); s.cave = rnd(70, 200); }
      else s.cave = rnd(20, 40);
    }
  }

  ambient(key, v) {
    if (v < 0.015) return;
    this.raw(this.file(key), v);
  }
}
