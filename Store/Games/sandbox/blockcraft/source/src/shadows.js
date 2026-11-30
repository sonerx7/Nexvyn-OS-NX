// Sun shadows on the terrain (BlockCraft 1.2). The native voxel shader has no shadow map, so the game finds shadows
// itself with ray casts towards the sun (g3d.voxels raycast) around the player:
//  - top faces: every column's top surface is split into 2 x 2 cells; a cell whose ray towards the sun hits a tree, a
//    house, a tower or a hill is in shadow. Cells are drawn flat (no blending across a face), so shadows have crisp,
//    blocky edges at half-block resolution, like a Minecraft shader pack.
//  - side faces: walls that face away from the sun are shaded, and walls that face it but are blocked get the full
//    shadow, so every block shows a lit side and a shadow side.
// One dark see-through layer (one mesh, one draw call), rebuilt every fraction of a second from a scan spread over
// frames (about 2.5 ms of script time per frame). Shadows stretch with the sun and fade with rain and at night.
import { MODEL, MODELS, SOLID, blocks } from "./registry.js";
import { clamp } from "./util.js";

const PLANT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const m = MODEL[i];
  if (m === MODELS.cross || m === MODELS.crop || m === MODELS.torch || m === MODELS.fire) PLANT[i] = 1;
}
// leaves and plants are looked through to find the ground under a tree (its shadow and light spots fall there)
const SEE = new Uint8Array(256);
for (const d of blocks) if (d.leaves || PLANT[d.id]) SEE[d.id] = 1;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const TOP_A = 255, SIDE_SHADOW_A = 200, SIDE_AWAY_A = 150;   // relative darkness; the draw tint scales them

export class GroundShadows {
  constructor(r) {
    this.r = r;
    this.mesh = null;
    this.job = null;
    this.wait = 0;
    this.beams = [];        // light shafts found by the last scan (fx.js draws them): ox, oy, oz, len, dist, width, 0
  }

  dispose() {
    if (this.mesh && typeof this.mesh.free === "function") { try { this.mesh.free(); } catch (e) { /* gc owned */ } }
    this.mesh = null;
    this.job = null;
  }

  sun(env) {
    const d = env.sunDir, l = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  }

  update(dt, cam, env, settings) {
    const q = settings.shadows | 0;
    const S = this.sun(env);
    if (!q || env.dayK < 0.05 || env.wet > 0.9 || S[1] < 0.07) { if (this.mesh || this.job) this.dispose(); return; }
    const v = this.r.game.world.v;
    if (!this.job) {
      this.wait -= dt;
      if (this.wait > 0) return;
      const R = q >= 2 ? 30 : 20, N = R * 2 + 1;
      this.job = { x0: Math.floor(cam.x) - R, z0: Math.floor(cam.z) - R, N, S, phase: 0, i: 0,
        tops: new Int16Array(N * N), canopy: new Int16Array(N * N), lit: new Uint8Array(N * N),
        max: q >= 2 ? 56 : 44, pos: [], idx: [], col: [] };
    }
    const j = this.job, N = j.N, total = N * N;
    const t0 = sys.time();
    let n = 0;
    while (j.phase < 2) {
      if (j.phase === 0) this.top(j, j.i, v);
      else this.faces(j, j.i, v);
      if (++j.i >= total) { j.i = 0; j.phase++; }
      if ((++n & 15) === 0 && sys.time() - t0 > 0.0025) return;   // continue next frame
    }
    this.finish(j);
    this.job = null;
    this.wait = q >= 2 ? 0.25 : 0.45;
  }

  // phase 0: the ground height of a column (-1: no solid ground on top)
  top(j, i, v) {
    const N = j.N, x = j.x0 + (i % N), z = j.z0 + ((i / N) | 0);
    let t = v.top(x, z);
    j.canopy[i] = t;
    if (t < 1) { j.tops[i] = -1; return; }
    let id = v.get(x, t, z);
    // down through leaves, plants and the air under a canopy to the ground
    for (let k = 0; k < 24 && t > 1 && (id === 0 || SEE[id]); k++) { t--; id = v.get(x, t, z); }
    j.tops[i] = id > 0 && SOLID[id] ? t : -1;                     // water, glass: no shadow layer
  }

  // true when a ray from (x, y, z) towards the sun hits something solid (plants are stepped over)
  blocked(v, j, x, y, z) {
    const S = j.S;
    let far = j.max;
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

  quad(j, a, b, c, d, alpha) {
    const p = j.pos, base = p.length / 3;
    p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    const cc = [0, 0, 0, alpha];
    j.col.push(cc, cc, cc, cc);
    j.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // phase 1: shadow cells on the top face and on the exposed side faces of one column
  faces(j, i, v) {
    const N = j.N, lx = i % N, lz = (i / N) | 0, t = j.tops[i];
    if (t < 0) return;
    const x = j.x0 + lx, z = j.z0 + lz, S = j.S;
    // top face, 2 x 2 cells
    const y = t + 1.012;
    let lit = 0;
    for (let sz = 0; sz < 2; sz++) for (let sx = 0; sx < 2; sx++) {
      const cx = x + sx * 0.5, cz = z + sz * 0.5;
      if (!this.blocked(v, j, cx + 0.25, t + 1.02, cz + 0.25)) { lit++; continue; }
      this.quad(j, [cx, y, cz], [cx, y, cz + 0.5], [cx + 0.5, y, cz + 0.5], [cx + 0.5, y, cz], TOP_A);
    }
    j.lit[i] = lit;
    // side faces where the neighbour column is lower (at most 6 blocks of wall per side)
    if (lx < 1 || lz < 1 || lx >= N - 1 || lz >= N - 1) return;
    for (const [dx, dz] of SIDES) {
      const nt = j.tops[(lx + dx) + (lz + dz) * N];
      const lo = Math.max(nt < 0 ? t - 6 : nt + 1, t - 5);
      if (lo > t) continue;
      const facing = dx * S[0] + dz * S[2];                    // > 0: the wall faces the sun
      const fx = dx > 0 ? x + 1 + 0.012 : dx < 0 ? x - 0.012 : 0, fz = dz > 0 ? z + 1 + 0.012 : dz < 0 ? z - 0.012 : 0;
      for (let k = lo; k <= t; k++) {
        if (v.get(x + dx, k, z + dz) !== 0) continue;           // only walls that are open to the air
        let alpha = 0;
        if (facing <= 0.06) alpha = SIDE_AWAY_A;
        else if (this.blocked(v, j, x + 0.5 + dx * 0.52, k + 0.5, z + 0.5 + dz * 0.52)) alpha = SIDE_SHADOW_A;
        if (!alpha) continue;
        if (dx) this.quad(j, [fx, k, z], [fx, k + 1, z], [fx, k + 1, z + 1], [fx, k, z + 1], alpha);
        else this.quad(j, [x, k, fz], [x, k + 1, fz], [x + 1, k + 1, fz], [x + 1, k, fz], alpha);
      }
    }
  }

  finish(j) {
    // light shafts: a sunlit spot surrounded by shadow (a gap in a canopy, light past a roof edge or a cave mouth)
    // gets a beam from the ground back towards the sun, up to a little above the cover around it
    const N = j.N, S = j.S, R = (N - 1) / 2, beams = [];
    for (let lz = 1; lz < N - 1; lz++) for (let lx = 1; lx < N - 1; lx++) {
      const i = lx + lz * N, t = j.tops[i];
      if (t < 0 || j.lit[i] < 3) continue;
      let dark = 0, cover = t + 1;
      for (const [dx, dz] of N8) {
        const k = (lx + dx) + (lz + dz) * N;
        if (j.tops[k] >= 0 && j.lit[k] <= 1) dark++;
        if (j.canopy[k] > cover) cover = j.canopy[k];
      }
      if (dark < 4 || cover < t + 3) continue;
      const len = clamp((cover + 1.5 - (t + 1)) / Math.max(0.12, S[1]), 3, 30);
      const gx = j.x0 + lx + 0.5, gy = t + 1, gz = j.z0 + lz + 0.5;
      beams.push(gx + S[0] * len, gy + S[1] * len, gz + S[2] * len, len, Math.hypot(lx - R, lz - R), 4 + dark * 0.25, 0);
    }
    this.beams = beams;
    if (this.mesh && typeof this.mesh.free === "function") { try { this.mesh.free(); } catch (e) { /* gc owned */ } }
    this.mesh = null;
    if (!j.pos.length) return;
    try { this.mesh = g3d.custom(j.pos, j.idx, j.col, true); } catch (e) { this.mesh = null; }
  }

  draw(env) {
    if (!this.mesh) return;
    // strongest at noon, softer at dusk and in light rain
    const up = clamp((env.sunH - 0.04) / 0.18, 0, 1);   // full strength soon after sunrise
    const k = clamp(up * (1 - env.wet * 0.8) * (0.5 + 0.08 * (1 - env.dusk)), 0, 0.58);
    if (k < 0.02) return;
    const a = Math.round(k * 255).toString(16).padStart(2, "0");
    g3d.draw(this.mesh, 0, 0, 0, 0, 0, 0, 1, 1, 1, "#FFFFFF" + a, "unlit nocull");
  }
}
