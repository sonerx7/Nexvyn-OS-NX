// Sun shadows on the terrain (BlockCraft 1.2). The native voxel shader has no shadow map, so the game finds shadows
// itself with ray casts towards the sun (g3d.voxels raycast):
//  - top faces: each column's top surface (under leaves too) is split into 2 x 2 cells; a cell whose ray towards the
//    sun hits a tree, a house, a tower or a hill is in shadow. Cells are flat, so edges are crisp and blocky.
//  - side faces: walls that face away from the sun are shaded, walls that face it but are blocked get the shadow.
// The area around the player is cut into tiles of 8 x 8 columns, each its own small mesh. Tiles are built nearest
// first within a time budget per frame; a block change rebuilds only its tile (so a broken block never leaves a dark
// ghost), and when the sun has moved a little the tiles are refreshed one by one while the old ones stay visible.
import { MODEL, MODELS, SOLID, blocks } from "./registry.js";
import { clamp } from "./util.js";

const PLANT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const m = MODEL[i];
  if (m === MODELS.cross || m === MODELS.crop || m === MODELS.torch || m === MODELS.fire) PLANT[i] = 1;
}
const SEE = new Uint8Array(256);   // looked through to find the ground under a tree
for (const d of blocks) if (d.leaves || PLANT[d.id]) SEE[d.id] = 1;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const T = 8;                        // tile size in columns
const TOP_A = 255, SIDE_SHADOW_A = 210, SIDE_AWAY_A = 150;

export class GroundShadows {
  constructor(r) {
    this.r = r;
    this.tiles = new Map();         // "tx,tz" -> { mesh, sx, sy, sz, dirty }
    this.work = null;               // tile being built
    this.beams = [];                // no light shafts (kept for fx.js)
  }

  dispose() {
    for (const t of this.tiles.values()) free(t.mesh);
    this.tiles.clear();
    this.work = null;
  }

  // sun direction snapped to 2 degree steps of the day angle: shadows stay perfectly still and change in small calm
  // steps (every few seconds of game time) instead of shimmering while the sun moves
  sun(env) {
    const step = Math.PI / 90, a = Math.round((env.t * Math.PI * 2) / step) * step;
    const x = Math.cos(a), y = Math.sin(a), z = 0.18, l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  // a block changed: its tile (and the neighbour tile when the block is on a tile border) is rebuilt next
  touch(x, z) {
    const tx = Math.floor(x / T), tz = Math.floor(z / T), lx = x - tx * T, lz = z - tz * T;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx < 0 && lx > 0) || (dx > 0 && lx < T - 1) || (dz < 0 && lz > 0) || (dz > 0 && lz < T - 1)) continue;
      const t = this.tiles.get(`${tx + dx},${tz + dz}`);
      if (t) { t.dirty = 1; free(t.mesh); t.mesh = null; }
    }
    if (this.work && Math.abs(this.work.tx - tx) <= 1 && Math.abs(this.work.tz - tz) <= 1) this.work = null;
  }

  update(dt, cam, env, settings) {
    const q = settings.shadows | 0;
    const S = this.sun(env);
    if (!q || env.dayK < 0.05 || env.wet > 0.9 || S[1] < 0.07) { if (this.tiles.size) this.dispose(); return; }
    const R = q >= 2 ? 4 : 3;       // tiles around the player's tile
    const ctx = Math.floor(cam.x / T), ctz = Math.floor(cam.z / T);
    for (const [k, t] of this.tiles) {
      const c = k.indexOf(","), tx = +k.slice(0, c), tz = +k.slice(c + 1);
      if (Math.abs(tx - ctx) > R + 1 || Math.abs(tz - ctz) > R + 1) { free(t.mesh); this.tiles.delete(k); }
    }
    const t0 = sys.time(), v = this.r.game.world.v;
    for (let guard = 0; guard < 64; guard++) {
      if (!this.work) {
        const next = this.pick(ctx, ctz, R, S);
        if (!next) return;
        this.work = { tx: next[0], tz: next[1], S, phase: 0, i: 0, tops: new Int16Array((T + 2) * (T + 2)), pos: [], idx: [], col: [], max: q >= 2 ? 56 : 44 };
      }
      if (this.step(v, t0)) {
        const w = this.work, k = `${w.tx},${w.tz}`, old = this.tiles.get(k);
        if (old) free(old.mesh);
        let mesh = null;
        if (w.pos.length) { try { mesh = g3d.custom(w.pos, w.idx, w.col, true); } catch (e) { mesh = null; } }
        this.tiles.set(k, { mesh, sx: w.S[0], sy: w.S[1], sz: w.S[2], dirty: 0 });
        this.work = null;
      }
      if (sys.time() - t0 > 0.003) return;   // about 3 ms of script time per frame
    }
  }

  // next tile: touched first, then missing, then ones with an old sun direction; nearest first
  pick(ctx, ctz, R, S) {
    let best = null, bestScore = 1e9;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const tx = ctx + dx, tz = ctz + dz, t = this.tiles.get(`${tx},${tz}`);
      let pri;
      if (!t) pri = 1;
      else if (t.dirty) pri = 0;
      else if ((t.sx - S[0]) ** 2 + (t.sy - S[1]) ** 2 + (t.sz - S[2]) ** 2 > 1e-6) pri = 2;
      else continue;
      const score = pri * 100 + dx * dx + dz * dz;
      if (score < bestScore) { bestScore = score; best = [tx, tz]; }
    }
    return best;
  }

  step(v, t0) {
    const w = this.work, W = T + 2, x0 = w.tx * T - 1, z0 = w.tz * T - 1;
    while (w.phase === 0) {
      const i = w.i++, x = x0 + (i % W), z = z0 + ((i / W) | 0);
      let t = v.top(x, z);
      if (t >= 1) {
        let id = v.get(x, t, z);
        for (let k = 0; k < 24 && t > 1 && (id === 0 || SEE[id]); k++) { t--; id = v.get(x, t, z); }
        w.tops[i] = id > 0 && SOLID[id] ? t : -1;
      } else w.tops[i] = -1;
      if (w.i >= W * W) { w.phase = 1; w.i = 0; }
      if ((w.i & 15) === 0 && sys.time() - t0 > 0.003) return false;
    }
    while (w.i < T * T) {
      const i = w.i++;
      this.column(v, w, (i % T) + 1, ((i / T) | 0) + 1);
      if ((w.i & 3) === 0 && sys.time() - t0 > 0.003) return w.i >= T * T;
    }
    return true;
  }

  blocked(v, S, max, x, y, z) {
    let far = max;
    for (let k = 0; k < 3; k++) {
      const hit = v.raycast(x, y, z, S[0], S[1], S[2], far);
      if (!hit) return false;
      if (!PLANT[hit.id]) return true;
      x = hit.px + S[0] * 0.6; y = hit.py + S[1] * 0.6; z = hit.pz + S[2] * 0.6;
      far -= hit.dist + 0.6;
      if (far <= 0) return false;
    }
    return false;
  }

  quad(w, a, b, c, d, alpha) {
    const p = w.pos, base = p.length / 3;
    p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    const cc = [0, 0, 0, alpha];
    w.col.push(cc, cc, cc, cc);
    w.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  column(v, w, lx, lz) {
    const W = T + 2, t = w.tops[lx + lz * W];
    if (t < 0) return;
    const x = w.tx * T + lx - 1, z = w.tz * T + lz - 1, S = w.S, y = t + 1.012;
    for (let sz = 0; sz < 2; sz++) for (let sx = 0; sx < 2; sx++) {
      const cx = x + sx * 0.5, cz = z + sz * 0.5;
      if (this.blocked(v, S, w.max, cx + 0.25, t + 1.02, cz + 0.25)) this.quad(w, [cx, y, cz], [cx, y, cz + 0.5], [cx + 0.5, y, cz + 0.5], [cx + 0.5, y, cz], TOP_A);
    }
    for (const [dx, dz] of SIDES) {
      const nt = w.tops[(lx + dx) + (lz + dz) * W];
      const lo = Math.max(nt < 0 ? t - 6 : nt + 1, t - 5);
      if (lo > t) continue;
      const facing = dx * S[0] + dz * S[2];
      const fx = dx > 0 ? x + 1 + 0.012 : dx < 0 ? x - 0.012 : 0, fz = dz > 0 ? z + 1 + 0.012 : dz < 0 ? z - 0.012 : 0;
      for (let k = lo; k <= t; k++) {
        if (v.get(x + dx, k, z + dz) !== 0) continue;
        let alpha = 0;
        if (facing <= 0.06) alpha = SIDE_AWAY_A;
        else if (this.blocked(v, S, w.max, x + 0.5 + dx * 0.52, k + 0.5, z + 0.5 + dz * 0.52)) alpha = SIDE_SHADOW_A;
        if (!alpha) continue;
        if (dx) this.quad(w, [fx, k, z], [fx, k + 1, z], [fx, k + 1, z + 1], [fx, k, z + 1], alpha);
        else this.quad(w, [x, k, fz], [x, k + 1, fz], [x + 1, k + 1, fz], [x + 1, k, fz], alpha);
      }
    }
  }

  draw(env) {
    if (!this.tiles.size) return;
    const up = clamp((env.sunH - 0.04) / 0.18, 0, 1);
    const k = clamp(up * (1 - env.wet * 0.8) * (0.5 + 0.08 * (1 - env.dusk)), 0, 0.58);
    if (k < 0.02) return;
    const tint = "#FFFFFF" + Math.round(k * 255).toString(16).padStart(2, "0");
    for (const t of this.tiles.values()) if (t.mesh) g3d.draw(t.mesh, 0, 0, 0, 0, 0, 0, 1, 1, 1, tint, "unlit nocull");
  }

  get mesh() { return this.tiles.size ? 1 : null; }   // for the perf log
}

function free(m) { if (m && typeof m.free === "function") { try { m.free(); } catch (e) { /* gc owned */ } } }
