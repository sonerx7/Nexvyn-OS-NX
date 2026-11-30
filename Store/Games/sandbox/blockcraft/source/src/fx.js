// Screen and light effects on top of the voxel world:
//  - God rays: real 3D light shafts. Columns near the player where sunlight falls through a gap (a hole in a forest
//    canopy, a cave mouth, a window in a cave ceiling) get a soft beam along the sun direction, from the gap down to
//    the floor it lights. The beams are additive ("glow") meshes: solid blocks in front hide them, fog fades them,
//    and on the HDR renderer their overlap feeds the bloom. Built from a scan spread over several frames.
//  - Lava heat glow: a soft, pulsing orange haze over open lava near the player.
//  - Sun: lens flare and glare whose strength follows how much of the sun is really visible (ray casts through
//    leaves and terrain), plus a vignette.
import { B, isLava } from "./registry.js";
import { clamp, lerp } from "./util.js";

const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

export class Fx {
  constructor(r) {
    this.r = r;
    this.rays = null;        // merged beam mesh
    this.lavaMesh = null;    // merged lava haze mesh
    this.scan = null;        // scan in progress
    this.scanT = 0;
    this.beams = 0;
    this.sunVis = 0;         // 0..1 visible part of the sun (smoothed)
    this.sunVisT = 0;
    this.vignette = null;
    this.rnd = 0;
  }

  dispose() {
    for (const m of [this.rays, this.lavaMesh]) if (m && typeof m.free === "function") { try { m.free(); } catch (e) { /* gc owned */ } }
    this.rays = this.lavaMesh = null;
    this.scan = null;
  }

  // ---------------------------------------------------------------- scan (a few hundred columns per frame)
  update(dt, cam, env, settings) {
    const q = settings.godRays | 0, lavaOn = !!settings.lavaGlow;
    if (!q && !lavaOn) { if (this.rays || this.lavaMesh) this.dispose(); return; }
    const w = this.r.game.world;
    if (!this.scan) {
      this.scanT -= dt;
      if (this.scanT > 0) return;
      const R = q >= 2 ? 18 : 12;
      const N = R * 2 + 1;
      const S = sunVector(env);
      this.scan = {
        x0: Math.floor(cam.x) - R, z0: Math.floor(cam.z) - R, N, R, cy: Math.floor(cam.y),
        tops: new Int16Array(N * N), i: 0, phase: 0, S,
        maxBeams: q >= 2 ? 64 : q === 1 ? 32 : 0, beams: [], lava: [], maxLava: q >= 2 ? 180 : 110,
        rays: false, lavaOn,   // 3D light shafts are off: they looked wrong on the console
      };
    }
    const s = this.scan, N = s.N, v = w.v;
    const budget = s.phase === 0 ? 260 : 130;
    let n = 0;
    if (s.phase === 0) {
      while (s.i < N * N && n++ < budget) {
        const i = s.i++;
        s.tops[i] = v.top(s.x0 + (i % N), s.z0 + ((i / N) | 0));
      }
      if (s.i >= N * N) { s.phase = 1; s.i = 0; }
      return;
    }
    if (s.phase === 1) {
      while (s.i < N * N && n++ < budget) this.scanColumn(s, s.i++);
      if (s.i >= N * N) { s.phase = 2; s.i = 0; }
      return;
    }
    if (s.phase === 2 && s.lavaOn) {
      // lava under ceilings (caves): a coarse 3D box around the player, every other cell
      const box = 13, H = 9, side = box * 2 + 1, total = side * side * (H * 2 + 1);
      while (s.i < total && n++ < budget * 3) {
        const i = s.i++;
        const lx = i % side, lz = ((i / side) | 0) % side, ly = ((i / (side * side)) | 0);
        const x = Math.floor(cam.x) - box + lx, z = Math.floor(cam.z) - box + lz, y = s.cy - H + ly;
        const id = v.get(x, y, z);
        if (id > 0 && isLava(id) && v.get(x, y + 1, z) === 0 && s.lava.length < s.maxLava * 4) s.lava.push(x, y, z, id === B.lava ? 1 : 0);
      }
      if (s.i < total) return;
    }
    this.build(s);
    this.scan = null;
    this.scanT = q >= 2 ? 0.35 : 0.8;
  }

  scanColumn(s, i) {
    const N = s.N, lx = i % N, lz = (i / N) | 0;
    const t = s.tops[i];
    if (t < 0) return;
    const x = s.x0 + lx, z = s.z0 + lz;
    const v = this.r.game.world.v;
    if (s.lavaOn && s.lava.length < s.maxLava * 4) {
      const id = v.get(x, t, z);
      if (id > 0 && isLava(id)) { s.lava.push(x, t, z, id === B.lava ? 1 : 0); return; }
    }
    if (!s.rays || s.beams.length >= s.maxBeams * 7 || lx < 1 || lz < 1 || lx >= N - 1 || lz >= N - 1) return;
    // a gap: most neighbours rise well above this column (canopy, cave ceiling)
    let high = 0, sum = 0;
    for (const [dx, dz] of N8) {
      const tn = s.tops[(lx + dx) + (lz + dz) * N];
      if (tn >= t + 3) { high++; sum += tn; }
    }
    if (high < 4) return;
    const top = sum / high;
    if (Math.abs(top - s.cy) > 40) return;
    const S = s.S;
    const ox = x + 0.5, oy = Math.min(top + 0.5, 126), oz = z + 0.5;
    // the gap must see the sun, otherwise no light comes through it
    if (v.raycast(ox, oy, oz, S[0], S[1], S[2], 48)) return;
    const hit = v.raycast(ox, oy, oz, -S[0], -S[1], -S[2], 56);
    const len = hit ? hit.dist : 40;
    if (len < 2.5) return;
    const d = Math.hypot(x - s.x0 - s.R, z - s.z0 - s.R);
    s.beams.push(ox, oy, oz, len, d, high, 0);
  }

  build(s) {
    this.dispose();
    // light shafts found by the terrain shadow scan (canopy gaps, roof edges) join the ones found here
    const extra = this.r.shadows && this.r.shadows.beams;
    if (s.rays && extra && extra.length) for (let k = 0; k < extra.length; k++) s.beams.push(extra[k]);
    // ---- beams: three soft planes around the axis, faded at both ends and at the edges
    const nb = Math.min(s.maxBeams, s.beams.length / 7);
    if (nb > 0) {
      // nearest first
      const order = [];
      for (let k = 0; k < s.beams.length / 7; k++) order.push(k);
      order.sort((a, b) => s.beams[a * 7 + 4] - s.beams[b * 7 + 4]);
      const L = [-s.S[0], -s.S[1], -s.S[2]];
      // two unit vectors across the beam: u = L x up (horizontal), v = L x u
      let ux = -L[2], uy = 0, uz = L[0];
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-3) { ux = 1; uy = 0; uz = 0; ul = 1; }
      ux /= ul; uy /= ul; uz /= ul;
      const vx = L[1] * uz - L[2] * uy, vy = L[2] * ux - L[0] * uz, vz = L[0] * uy - L[1] * ux;
      const pos = [], idx = [], col = [];
      const A = [0.35, 1, 0.12];      // alpha along the beam: fade in under the gap, fade out at the floor
      const F = [0, 0.28, 1];
      for (let k = 0; k < nb; k++) {
        const j = order[k] * 7;
        const ox = s.beams[j], oy = s.beams[j + 1], oz = s.beams[j + 2], len = s.beams[j + 3];
        const far = clamp(1 - s.beams[j + 4] / (s.R + 1), 0.25, 1);
        const wid = 0.55 + Math.min(0.45, (s.beams[j + 5] - 5) * 0.15);
        for (let p = 0; p < 3; p++) {
          const a = (p * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
          const dx = (ux * ca + vx * sa) * wid, dy = (uy * ca + vy * sa) * wid, dz = (uz * ca + vz * sa) * wid;
          const b = pos.length / 3;
          for (let r = 0; r < 3; r++) {
            const t = F[r] * len;
            const cx = ox + L[0] * t, cy = oy + L[1] * t, cz = oz + L[2] * t;
            const al = Math.round(255 * A[r] * far);
            pos.push(cx - dx, cy - dy, cz - dz, cx, cy, cz, cx + dx, cy + dy, cz + dz);
            col.push([255, 255, 255, 0], [255, 255, 255, al], [255, 255, 255, 0]);
          }
          for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
            const i0 = b + r * 3 + c, i1 = i0 + 1, i2 = i0 + 3, i3 = i0 + 4;
            idx.push(i0, i2, i1, i1, i2, i3);
          }
        }
      }
      try { this.rays = g3d.custom(pos, idx, col, true); } catch (e) { this.rays = null; }
      this.beams = nb;
    } else this.beams = 0;
    // ---- lava haze: one soft square a little above each open lava surface
    const nl = Math.min(s.maxLava, s.lava.length / 4);
    if (nl > 0) {
      const pos = [], idx = [], col = [];
      const seen = new Set();
      for (let k = 0; k < s.lava.length / 4 && seen.size < nl; k++) {
        const x = s.lava[k * 4], y = s.lava[k * 4 + 1], z = s.lava[k * 4 + 2];
        const key = x * 73856093 ^ y * 19349663 ^ z * 83492791;
        if (seen.has(key)) continue;
        seen.add(key);
        const top = y + (s.lava[k * 4 + 3] ? 0.9 : 0.6);
        // a soft cross: centre bright, rim transparent (5 vertices, 4 triangles), two heights
        for (const [hy, al] of [[0.08, 150], [0.55, 70]]) {
          const b = pos.length / 3, cx = x + 0.5, cz = z + 0.5, yy = top + hy, e = 0.95;
          pos.push(cx, yy, cz, cx - e, yy, cz - e, cx + e, yy, cz - e, cx + e, yy, cz + e, cx - e, yy, cz + e);
          col.push([255, 255, 255, al], [255, 255, 255, 0], [255, 255, 255, 0], [255, 255, 255, 0], [255, 255, 255, 0]);
          idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 3, b + 4, b, b + 4, b + 1);
        }
      }
      try { this.lavaMesh = g3d.custom(pos, idx, col, true); } catch (e) { this.lavaMesh = null; }
    }
  }

  // ---------------------------------------------------------------- 3D (inside the world pass)
  draw3d(env, settings, clock) {
    if (this.rays && settings.godRays) {
      const S = sunVector(env);
      const day = env.dayK * (1 - env.wet * 0.85);
      if (S[1] > 0.1 && day > 0.03) {
        const dusk = env.dusk;
        const r = lerp(1, 1, dusk), g = lerp(0.93, 0.62, dusk), b = lerp(0.78, 0.36, dusk);
        const k = clamp(day * (0.22 + 0.12 * dusk) * (settings.godRays >= 2 ? 1.25 : 1), 0, 0.5);
        g3d.draw(this.rays, 0, 0, 0, 0, 0, 0, 1, 1, 1, tint(r * k, g * k, b * k, 1), "unlit nocull glow");
      }
    }
    if (this.lavaMesh && settings.lavaGlow) {
      const p = 0.85 + 0.15 * Math.sin(clock * 2.3) + 0.05 * Math.sin(clock * 7.1);
      g3d.draw(this.lavaMesh, 0, 0, 0, 0, 0, 0, 1, 1, 1, tint(0.55 * p, 0.2 * p, 0.04 * p, 1), "unlit nocull glow");
    }
  }

  // ---------------------------------------------------------------- 2D (after the world pass)
  // sp: sun position on screen (or null), w/h: screen size
  draw2d(w, h, cam, env, settings, dt, sp) {
    const g = this.r.game;
    if (sp && env.sunDir[1] > -0.05 && (settings.lensFlare || (settings.godRays && settings.sunRays !== false))) this.drawSunRays(w, h, cam, env, settings, dt, sp);
    if (settings.vignette) {
      if (this.vignette === null) this.vignette = gfx.image("bundle:/textures/vignette.png") || false;
      if (this.vignette) { gfx.alpha(0.55); gfx.draw(this.vignette, 0, 0, w, h); gfx.unalpha(); }
    }
  }

  // ---------------------------------------------------------------- sun: glare and crepuscular rays (screen space)
  // Rays: around the sun's screen position, K directions x R radii are tested with ray casts into the world (sky
  // visible or blocked by terrain, trees, buildings). Each wedge of the fan is as bright as the share of open sky
  // between the sun and that radius, so every tower, trunk and leaf cluster in front of the sun throws a dark streak
  // outwards and the gaps between them shine - the "god rays" of shader packs. A few hundred native ray casts,
  // spread over frames.
  drawSunRays(w, h, cam, env, settings, dt, sp) {
    const K = 40, R = 6, g = this.r.game, v = g.world.v;
    if (!this.rayVis) { this.rayVis = new Float32Array(K * R).fill(1); this.rayK = 0; this.rayCum = new Float32Array(R); }
    const fade = (1 - env.wet) * smoothstep(-0.05, 0.14, env.sunDir[1]);
    if (fade < 0.02) return;
    const reach = h * 0.75;
    const onScreen = sp[0] > -reach && sp[0] < w + reach && sp[1] > -reach && sp[1] < h + reach;
    if (!onScreen) return;
    // camera basis for screen -> world directions
    const fx = cam.fx, fy = cam.fy, fz = cam.fz;
    let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;   // up = right x forward
    const tanV = Math.tan((cam.fov * Math.PI) / 360), tanH = tanV * (w / h);
    const visAt = (sx, sy) => {
      const nx = (sx - w / 2) / (w / 2) * tanH, ny = (h / 2 - sy) / (h / 2) * tanV;
      const dx = fx + rx * nx + ux * ny, dy = fy + uy * ny, dz = fz + rz * nx + uz * ny;
      return v.raycast(cam.x, cam.y, cam.z, dx, dy, dz, 140) ? 0 : 1;
    };
    // refresh a few directions per frame
    for (let n = 0; n < 6; n++) {
      const i = this.rayK; this.rayK = (this.rayK + 1) % K;
      const a = (i / K) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < R; k++) {
        const r = reach * ((k + 0.5) / R) ** 1.4 + h * 0.012;
        const old = this.rayVis[i * R + k];
        this.rayVis[i * R + k] = old + (visAt(sp[0] + ca * r, sp[1] + sa * r) - old) * 0.6;
      }
    }
    // the sun itself: centre and four close points
    this.sunVisT -= dt;
    if (this.sunVisT <= 0) {
      this.sunVisT = 0.05;
      const o = h * 0.012;
      this.sunTarget = (visAt(sp[0], sp[1]) + visAt(sp[0] + o, sp[1]) + visAt(sp[0] - o, sp[1]) + visAt(sp[0], sp[1] + o) + visAt(sp[0], sp[1] - o)) / 5;
    }
    this.sunVis += ((this.sunTarget || 0) - this.sunVis) * Math.min(1, dt * 10);
    const dusk = env.dusk;
    const warm = dusk > 0.25 ? "#FFC890" : "#FFF3D6";
    // soft glare (one smooth image, no hard discs)
    if (settings.lensFlare) {
      if (this.glare === undefined) this.glare = gfx.image("bundle:/textures/glare.png") || null;
      const k = fade * this.sunVis;   // only the visible part of the sun glares
      if (this.glare && k > 0.02) {
        const s1 = h * (0.55 + 0.25 * this.sunVis);
        gfx.alpha(k * 0.75); gfx.draw(this.glare, sp[0] - s1 / 2, sp[1] - s1 / 2, s1, s1); gfx.unalpha();
        const s2 = h * 1.6;
        gfx.alpha(k * 0.1 * (0.6 + dusk * 0.6)); gfx.draw(this.glare, sp[0] - s2 / 2, sp[1] - s2 / 2, s2, s2); gfx.unalpha();
      }
    }
    // the fan of rays
    if (settings.godRays && settings.sunRays !== false) {
      // rays show where something breaks the light: strongest when about half of the fan is blocked, faint in an
      // open sky (no milky veil over the landscape)
      let m = 0;
      for (let i = 0; i < K * R; i++) m += this.rayVis[i];
      m /= K * R;
      const contrast = 4 * m * (1 - m);
      const strength = fade * (settings.godRays >= 2 ? 0.26 : 0.2) * (0.6 + 0.4 * env.dayK) * (0.12 + 0.88 * contrast);
      gfx.color(warm);
      const half = Math.PI / K;
      for (let i = 0; i < K; i++) {
        const a = (i / K) * Math.PI * 2;
        const c0 = Math.cos(a - half), s0 = Math.sin(a - half), c1 = Math.cos(a + half), s1 = Math.sin(a + half);
        let sum = 0, prev = h * 0.012;
        for (let k = 0; k < R; k++) {
          sum += this.rayVis[i * R + k];
          const lit = sum / (k + 1);
          const r = reach * ((k + 1) / R) ** 1.4 + h * 0.012;
          const al = strength * lit * (1 - k / R) ** 1.3;
          if (al > 0.004) {
            gfx.alpha(al);
            gfx.poly([sp[0] + c0 * prev, sp[1] + s0 * prev, sp[0] + c0 * r, sp[1] + s0 * r, sp[0] + c1 * r, sp[1] + s1 * r, sp[0] + c1 * prev, sp[1] + s1 * prev]);
            gfx.unalpha();
          }
          prev = r;
        }
      }
    }
  }
}

export function sunVector(env) {
  const d = env.sunDir;
  let x = d[0], y = d[1], z = d[2];
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
const H2 = v => { const s = clamp(Math.round(v * 255), 0, 255).toString(16); return s.length < 2 ? "0" + s : s; };
function tint(r, g, b, a) { return "#" + H2(r) + H2(g) + H2(b) + H2(a); }
