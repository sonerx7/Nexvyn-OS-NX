// Caves on top of the native terrain generator. The native generator already carves Minecraft 1.18 style spaghetti
// tunnels and cheese caverns (lava below y 10). Version 1 worlds (made before BlockCraft 1.2) add winding "worm"
// tunnels with chambers everywhere; version 2 worlds only add what the native caves lack: cave mouths that open at
// the surface, deep ravines and pools. Every chunk then gets a settle pass (settleChunk) that removes what carving
// leaves behind: floating stone specks, sand and gravel over a void, plants over holes, water and lava walls. Carved into each freshly generated chunk (one chunk() copy,
// edited as bytes, one setChunk(), so the chunk stays "unmodified" and is generated again identically when it
// reloads). Every worm comes from a seed of its origin chunk, so neighbouring chunks carve matching halves.
import { B } from "./registry.js";
import { mulberry32 } from "./util.js";

const CS = 16, LAYER = CS * CS;
const REACH = 3;                 // chunks: worms of origin chunks this far away can reach into a chunk
const MAX_DIST = REACH * CS - 8; // a worm never wanders further than this from its origin chunk's centre
const LAVA_Y = 10;

let CARVE = null;
function carvable() {
  if (CARVE) return CARVE;
  CARVE = new Uint8Array(256);
  for (const k of ["stone", "dirt", "grass", "gravel", "sand", "sandstone", "coal_ore", "iron_ore", "gold_ore", "diamond_ore", "snowy_grass", "snow", "sulfur_ore"])
    if (B[k] !== undefined) CARVE[B[k]] = 1;
  return CARVE;
}

// The worms that start in origin chunk (ox, oz). `spawn` (block x/z) forces a surface cave mouth near the spawn.
function wormsOf(ox, oz, seed, column, spawn, avoid, version) {
  const rnd = mulberry32((Math.imul(ox, 0x2C1B3C6D) ^ Math.imul(oz, 0x297A2D39) ^ Math.imul(seed | 0, 0x1B873593) ^ 0x5CA7E) | 0);
  const list = [];
  // version 3 ("Caves+" worlds): more worms, more of them open at the surface, three times the ravines
  const plus = version >= 3;
  let n = rnd() < 0.55 ? 1 : 0;
  if (rnd() < 0.25) n++;
  if (plus && rnd() < 0.6) n++;
  for (let k = 0; k < n; k++) {
    const x = ox * CS + rnd() * CS, z = oz * CS + rnd() * CS;
    const surface = rnd() < (plus ? 0.55 : 0.3);
    const h = column(Math.floor(x), Math.floor(z)).h;
    let y = surface ? h + 1 : 8 + rnd() * Math.max(10, Math.min(52, h - 12));
    let ok = true;
    if (surface && (h < 63 || avoid(x, z))) ok = false;  // no mouths in the sea or in villages
    const wseed = (rnd() * 4294967296) | 0;
    // version 2: underground worms are left to the native spaghetti caves; only the mouths stay
    if (ok && (version < 2 || surface)) list.push({ x, y, z, surface, wseed });
  }
  // version 2: ravines, deep narrow canyons (about one in 28 chunks), some of them open at the surface
  if (version >= 2) {
    const r2 = mulberry32((Math.imul(ox, 0x51ED27) ^ Math.imul(oz, 0x2F6B91) ^ Math.imul(seed | 0, 0x3C6EF3) ^ 0x7A11E) | 0);
    if (r2() < (version >= 3 ? 0.11 : 0.036)) {
      const x = ox * CS + r2() * CS, z = oz * CS + r2() * CS;
      const h = column(Math.floor(x), Math.floor(z)).h;
      const open = r2() < 0.5 && h >= 64 && !avoid(x, z);
      const y = open ? h - 12 - r2() * 6 : 22 + r2() * Math.max(4, Math.min(26, h - 40));
      if (h >= 60) list.push({ x, y, z, ravine: true, wseed: (r2() * 4294967296) | 0 });
    }
  }
  if (spawn && Math.floor(spawn.x / CS) === ox && Math.floor(spawn.z / CS) === oz) {
    // a cave mouth 10 to 30 blocks from the spawn point, away from villages
    for (let t = 0; t < 8; t++) {
      const a = rnd() * Math.PI * 2, d = 10 + rnd() * 20 + t * 2;
      const x = spawn.x + Math.cos(a) * d, z = spawn.z + Math.sin(a) * d;
      const h = column(Math.floor(x), Math.floor(z)).h;
      const wseed = (rnd() * 4294967296) | 0;
      if (h < 63 || avoid(x, z)) continue;
      list.push({ x, y: h + 1, z, surface: true, wseed, big: true, ox, oz });
      break;
    }
  }
  return list;
}

// Walks one worm and calls sphere(cx, cy, cz, r, ry) for each step; spheres far from the target chunk are skipped
// by the caller. Returns the end point for pools.
function walk(w, ox, oz, sphere) {
  const rnd = mulberry32(w.wseed);
  let x = w.x, y = w.y, z = w.z;
  if (w.ravine) {
    // a ravine: a long, almost level path of tall thin ellipsoids, deepest in the middle
    let yaw = rnd() * Math.PI * 2, dyaw = 0;
    const len = 70 + ((rnd() * 50) | 0), depth = 9 + rnd() * 7, width = 1.6 + rnd() * 1.2;
    const cxm = ox * CS + 8, czm = oz * CS + 8;
    for (let i = 0; i < len; i++) {
      const k = Math.sin((i / len) * Math.PI);
      const r = width * (0.45 + 0.75 * k) * (0.85 + rnd() * 0.3);
      sphere(x, y, z, r, depth * (0.35 + 0.65 * k));
      x += Math.sin(yaw); z += Math.cos(yaw);
      y += (rnd() - 0.5) * 0.3;
      yaw += dyaw * 0.05; dyaw = dyaw * 0.9 + (rnd() - 0.5) * 1.4;
      if (Math.hypot(x - cxm, z - czm) > MAX_DIST) break;
    }
    return { x, y, z, deep: false, pool: 1 };
  }
  let yaw = rnd() * Math.PI * 2, pitch = w.surface ? -0.55 - rnd() * 0.25 : (rnd() - 0.5) * 0.4;
  let dyaw = 0, dpitch = 0;
  const len = (w.big ? 110 : 70) + ((rnd() * 70) | 0);
  const base = 1.4 + rnd() * 1.2;
  const chamberAt = rnd() < (w.big ? 1 : 0.45) ? Math.floor(len * (0.35 + rnd() * 0.4)) : -1;
  const chamberR = 4 + rnd() * 2.5;
  const cxm = ox * CS + 8, czm = oz * CS + 8;
  for (let i = 0; i < len; i++) {
    let r = base * (0.8 + 0.4 * Math.sin((i / len) * Math.PI));
    if (w.surface && i < 6) r = Math.min(r, 1.6 + i * 0.15);
    if (chamberAt >= 0 && Math.abs(i - chamberAt) < 6) r = Math.max(r, chamberR * Math.cos(((i - chamberAt) / 6) * Math.PI * 0.5));
    sphere(x, y, z, r, r * 0.75);
    const cp = Math.cos(pitch);
    x += Math.sin(yaw) * cp; z += Math.cos(yaw) * cp; y += Math.sin(pitch);
    yaw += dyaw * 0.12; pitch = pitch * 0.92 + dpitch * 0.08;
    dyaw = dyaw * 0.85 + (rnd() - 0.5) * 2.2;
    dpitch = dpitch * 0.7 + (rnd() - 0.5) * 1.2;
    if (w.surface && i < 14) pitch = Math.min(pitch, -0.35);   // mouths lead down into the ground
    if (y < 6) { y = 6; pitch = Math.abs(pitch) * 0.5; }
    if (y > 110) break;
    if (Math.hypot(x - cxm, z - czm) > MAX_DIST) break;
  }
  return { x, y, z, deep: y < 34, pool: rnd() };
}

// The worms of one origin chunk walked once: [x, y, z, r, ry, ...] spheres plus pools [x, y, z, fill, ...].
function origin(cache, ox, oz, seed, column, spawn, avoid, version) {
  const key = (ox * 100003 + oz) * 4 + (version | 0);
  let o = cache.get(key);
  if (o) return o;
  const sph = [], pools = [];
  for (const w of wormsOf(ox, oz, seed, column, spawn, avoid, version)) {
    const end = walk(w, ox, oz, (x, y, z, r, ry) => sph.push(x, y, z, r, ry));
    if (end.deep && end.pool < 0.45) pools.push(end.x, end.y, end.z, end.pool < 0.15 ? B.lava : B.water);
  }
  // bounding box of everything this origin carves: chunks it does not touch skip it at once
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
  for (let i = 0; i < sph.length; i += 5) {
    const r = sph[i + 3];
    if (sph[i] - r < bx0) bx0 = sph[i] - r; if (sph[i] + r > bx1) bx1 = sph[i] + r;
    if (sph[i + 2] - r < bz0) bz0 = sph[i + 2] - r; if (sph[i + 2] + r > bz1) bz1 = sph[i + 2] + r;
  }
  for (let i = 0; i < pools.length; i += 4) {
    if (pools[i] - 4 < bx0) bx0 = pools[i] - 4; if (pools[i] + 4 > bx1) bx1 = pools[i] + 4;
    if (pools[i + 2] - 4 < bz0) bz0 = pools[i + 2] - 4; if (pools[i + 2] + 4 > bz1) bz1 = pools[i + 2] + 4;
  }
  o = { sph: new Float32Array(sph), pools, bx0, bx1, bz0, bz1 };
  if (cache.size > 700) cache.clear();
  cache.set(key, o);
  return o;
}

// Carves the caves of chunk (cx, cz) into `data` (chunk bytes). Returns true when something changed.
// height range the last carveChunk call cut through (the settle pass only looks for floating specks there)
export const carved = { y0: 999, y1: -1 };

export function carveChunk(data, cx, cz, height, seed, column, spawn, avoid, villageRects, cache, version = 1) {
  const C = carvable();
  const x0 = cx * CS, z0 = cz * CS;
  const water = B.water, lava = B.lava;
  // surface height of each column: no carving right under the sea floor or inside villages near the surface
  const T0 = sys.time();
  const colH = new Int16Array(LAYER), keep = new Int16Array(LAYER);
  for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
    const h = column(x0 + lx, z0 + lz).h;
    colH[lx + lz * CS] = h;
    let k = h < 63 ? h - 4 : height;   // under water: keep a 4 block floor
    for (const r of villageRects) if (x0 + lx >= r[0] && x0 + lx <= r[2] && z0 + lz >= r[1] && z0 + lz <= r[3]) k = Math.min(k, h - 6);
    keep[lx + lz * CS] = k;
  }
  let changed = false;
  carved.y0 = 999; carved.y1 = -1;
  const sphere = (sx, sy, sz, r, ry, fill) => {
    if (sx + r < x0 || sx - r >= x0 + CS || sz + r < z0 || sz - r >= z0 + CS) return;
    const xa = Math.max(x0, Math.floor(sx - r)), xb = Math.min(x0 + CS - 1, Math.floor(sx + r));
    const za = Math.max(z0, Math.floor(sz - r)), zb = Math.min(z0 + CS - 1, Math.floor(sz + r));
    const ya = Math.max(1, Math.floor(sy - ry)), yb = Math.min(height - 2, Math.floor(sy + ry));
    const ir2 = 1 / (r * r), iry2 = 1 / (ry * ry);
    for (let y = ya; y <= yb; y++) {
      const dy = (y + 0.5 - sy) * (y + 0.5 - sy) * iry2;
      if (dy >= 1) continue;
      for (let z = za; z <= zb; z++) {
        const dz = (z + 0.5 - sz) * (z + 0.5 - sz) * ir2;
        if (dy + dz >= 1) continue;
        for (let x = xa; x <= xb; x++) {
          const dx = (x + 0.5 - sx) * (x + 0.5 - sx) * ir2;
          if (dy + dz + dx >= 1) continue;
          const l = (x - x0) + (z - z0) * CS;
          const i = l + y * LAYER;
          if (fill) {
            if (data[i] === 0 && y <= sy - ry * 0.25) { data[i] = y <= LAVA_Y + 2 ? lava : fill; changed = true; }
            continue;
          }
          if (!C[data[i]] || y > keep[l] || y <= 2) continue;
          const up = data[i + LAYER];
          if (up === water || up === lava && y > LAVA_Y) continue;
          data[i] = y <= LAVA_Y ? lava : 0;
          changed = true;
          if (y < carved.y0) carved.y0 = y;
          if (y > carved.y1) carved.y1 = y;
        }
      }
    }
  };
  const T1 = sys.time();
  const origins = [];
  for (let oz = cz - REACH; oz <= cz + REACH; oz++) for (let ox = cx - REACH; ox <= cx + REACH; ox++) origins.push(origin(cache, ox, oz, seed, column, spawn, avoid, version));
  const T2 = sys.time();
  const xe = x0 + CS, ze = z0 + CS;
  for (const o of origins) {
    if (o.bx1 < x0 || o.bx0 >= xe || o.bz1 < z0 || o.bz0 >= ze) continue;
    const a = o.sph;
    for (let i = 0; i < a.length; i += 5) {
      const sx = a[i], sz = a[i + 2], r = a[i + 3];
      if (sx + r < x0 || sx - r >= xe || sz + r < z0 || sz - r >= ze) continue;
      sphere(sx, a[i + 1], sz, r, a[i + 4], 0);
    }
  }
  // deep ends: a water pool (or lava near the bottom), after all tunnels so none cuts through it
  for (const o of origins) { if (o.bx1 < x0 || o.bx0 >= xe || o.bz1 < z0 || o.bz0 >= ze) continue; const q = o.pools; for (let i = 0; i < q.length; i += 4) sphere(q[i], q[i + 1], q[i + 2], 3.2, 2.4, q[i + 3]); }
  const T3 = sys.time();
  if (T3 - T0 > 0.03) console.log(`carve parts cols ${Math.round((T1 - T0) * 1000)} origins ${Math.round((T2 - T1) * 1000)} spheres ${Math.round((T3 - T2) * 1000)} ms`);
  return changed;
}

// ---------------------------------------------------------------- settle pass
// Cleans up a freshly carved chunk (bytes, index x + z * 16 + y * 256) so it looks like a Minecraft chunk:
//  - stone, dirt and ore specks left floating in a cave (open above and below and on three or four sides) go,
//  - sand over a void becomes sandstone and gravel becomes stone (Minecraft puts sandstone under sand too),
//  - plants whose soil was carved away go,
//  - water and lava that would stand as a wall next to a cave are sealed with stone; the ones at the chunk border
//    (their neighbour is in another chunk) are returned as [x, y, z, ...] so the game can give them a flow update.
// Deterministic: a chunk that is generated again gets exactly the same result.
let SETTLE = null;
function settleTables() {
  if (SETTLE) return SETTLE;
  const carve = carvable(), plant = new Uint8Array(256), liquid = new Uint8Array(256), soil = new Uint8Array(256);
  for (const k of ["tall_grass", "dandelion", "poppy", "dead_bush", "sapling_oak", "sapling_birch", "sapling_spruce"]) if (B[k] !== undefined) plant[B[k]] = 1;
  for (const k of ["grass", "dirt", "snowy_grass", "farmland", "sand"]) if (B[k] !== undefined) soil[B[k]] = 1;
  for (const k of ["water", "lava"]) liquid[B[k]] = 1;
  for (let l = 1; l <= 7; l++) if (B["water_" + l] !== undefined) liquid[B["water_" + l]] = 1;
  for (let l = 1; l <= 3; l++) if (B["lava_" + l] !== undefined) liquid[B["lava_" + l]] = 1;
  SETTLE = { carve, plant, liquid, soil };
  return SETTLE;
}

export function settleChunk(data, cx, cz, height, topY, colH) {
  // Kept cheap for the console: surface checks only in a band around each column's surface, liquid walls only below
  // the surface, floating specks only where this module carved. Returns [wake list, changed].
  const { carve, plant, liquid, soil } = settleTables();
  const x0 = cx * CS, z0 = cz * CS;
  const sand = B.sand, gravel = B.gravel, stone = B.stone, cactus = B.cactus, sandstone = B.sandstone;
  const wake = [];
  let changed = false;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const l = x + z * CS, h = colH[l];
    // 1. the surface band: plants over holes, cactus without sand, sand / gravel over a void
    const ya = Math.max(2, h - 4), yb = Math.min(height - 2, h + 3);
    for (let y = ya; y <= yb; y++) {
      const i = l + y * LAYER, id = data[i];
      if (!id) continue;
      const below = data[i - LAYER];
      if (plant[id]) { if (!soil[below]) { data[i] = 0; changed = true; } }
      else if (id === cactus) { if (below !== sand && below !== cactus) { data[i] = 0; changed = true; } }
      else if ((id === sand || id === gravel) && (below === 0 || liquid[below])) { data[i] = id === sand ? sandstone : stone; changed = true; }
    }
    // 2. liquid walls below the surface (cave pools, lava lakes cut open by tunnels)
    const lt = Math.min(height - 2, h - 1);
    for (let y = 2; y <= lt; y++) {
      const i = l + y * LAYER;
      if (!liquid[data[i]]) continue;
      if (data[i - LAYER] === 0) { data[i - LAYER] = stone; changed = true; }
      let edge = false;
      if (x > 0) { if (data[i - 1] === 0) { data[i - 1] = stone; changed = true; } } else edge = true;
      if (x < CS - 1) { if (data[i + 1] === 0) { data[i + 1] = stone; changed = true; } } else edge = true;
      if (z > 0) { if (data[i - CS] === 0) { data[i - CS] = stone; changed = true; } } else edge = true;
      if (z < CS - 1) { if (data[i + CS] === 0) { data[i + CS] = stone; changed = true; } } else edge = true;
      if (edge && y > LAVA_Y && y < h - 2) wake.push(x0 + x, y, z0 + z);
    }
  }
  // 3. floating specks in the part this module carved
  if (carved.y1 >= 0) {
    const ya = Math.max(2, carved.y0 - 1), yb = Math.min(height - 2, carved.y1 + 1, topY + 2);
    for (let y = ya; y <= yb; y++) {
      const base = y * LAYER;
      for (let z = 1; z < CS - 1; z++) for (let x = 1; x < CS - 1; x++) {
        const i = base + x + z * CS, id = data[i];
        if (!id || !carve[id] || data[i - LAYER] !== 0 || data[i + LAYER] !== 0) continue;
        let open = 0;
        if (data[i - 1] === 0) open++;
        if (data[i + 1] === 0) open++;
        if (data[i - CS] === 0) open++;
        if (data[i + CS] === 0) open++;
        if (open >= 3) { data[i] = 0; changed = true; }
      }
    }
  }
  return [wake, changed];
}
