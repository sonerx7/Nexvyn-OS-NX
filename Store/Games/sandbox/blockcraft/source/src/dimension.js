// The Fire Realm: a second voxel world of the same save (worlds/<id>/fire/chunks) reached through obsidian portals.
// Portal: an obsidian frame around a 2..3 wide, 3..4 tall opening, lit with flint and steel. Standing in it for a
// few seconds saves the game and restarts it in the other dimension (one voxel world at a time).
// Meta: meta.dim ("fire" or absent = overworld); the inactive dimension's chests and mobs wait in meta.dims[dim];
// meta.portals[dim] lists known portals ([x, y, z] of an opening cell); meta.arrive = target of a pending trip.
import { blocks, B, COLLIDE, SOLID, isLiquid } from "./registry.js";

export const PORTAL_SECONDS = 3;
const HEIGHT = 128;
const isPortalId = id => id === B.portal_x || id === B.portal_z;
const empty = id => id === B.air || id === B.fire;

// Opening cells of a valid frame around (x, y, z), or null.
export function portalScan(w, x, y, z) {
  for (let axis = 0; axis < 2; axis++) {
    const ux = axis === 0 ? 1 : 0, uz = 1 - ux;
    const at = (i, j) => w.getBlock(x + ux * i, j, z + uz * i);
    if (!empty(at(0, y))) return null;
    let yb = y;
    while (yb > 1 && y - yb < 3 && empty(at(0, yb - 1))) yb--;
    if (at(0, yb - 1) !== B.obsidian) continue;
    let i0 = 0;
    while (i0 > -3 && empty(at(i0 - 1, yb))) i0--;
    if (at(i0 - 1, yb) !== B.obsidian) continue;
    let wd = 0;
    while (wd < 4 && empty(at(i0 + wd, yb))) wd++;
    let ht = 0;
    while (ht < 5 && yb + ht < HEIGHT - 1 && empty(at(i0, yb + ht))) ht++;
    if (wd < 2 || wd > 3 || ht < 3 || ht > 4) continue;
    let ok = true;
    for (let i = 0; i < wd && ok; i++) {
      if (at(i0 + i, yb - 1) !== B.obsidian || at(i0 + i, yb + ht) !== B.obsidian) ok = false;
      for (let j = 0; j < ht && ok; j++) if (!empty(at(i0 + i, yb + j))) ok = false;
    }
    for (let j = 0; j < ht && ok; j++) if (at(i0 - 1, yb + j) !== B.obsidian || at(i0 + wd, yb + j) !== B.obsidian) ok = false;
    if (!ok) continue;
    const cells = [];
    for (let i = 0; i < wd; i++) for (let j = 0; j < ht; j++) cells.push([x + ux * (i0 + i), yb + j, z + uz * (i0 + i)]);
    return { cells, axis };
  }
  return null;
}

// Flint and steel on an obsidian frame: fills it with portal blocks. True when a portal was lit.
export function lightPortal(game, x, y, z) {
  const w = game.world;
  const p = portalScan(w, x, y, z);
  if (!p) return false;
  const id = p.axis === 0 ? B.portal_x : B.portal_z;
  for (const [cx, cy, cz] of p.cells) w.setBlock(cx, cy, cz, id, { update: false });
  rememberPortal(game.meta, game.dim, p.cells[0]);
  return true;
}

export function rememberPortal(meta, dim, cell) {
  meta.portals = meta.portals && typeof meta.portals === "object" ? meta.portals : {};
  const list = Array.isArray(meta.portals[dim]) ? meta.portals[dim] : (meta.portals[dim] = []);
  if (list.some(c => Math.abs(c[0] - cell[0]) <= 3 && Math.abs(c[1] - cell[1]) <= 4 && Math.abs(c[2] - cell[2]) <= 3)) return;
  list.push([cell[0], cell[1], cell[2]]);
  if (list.length > 64) list.shift();
}

// A frame block or portal block went away: every connected portal block goes out (no updates, no drops).
export function collapsePortal(w, x, y, z) {
  const todo = [[x, y, z]], seen = new Set();
  let n = 0;
  while (todo.length && n < 96) {
    const [cx, cy, cz] = todo.pop();
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const nx = cx + dx, ny = cy + dy, nz = cz + dz, k = `${nx},${ny},${nz}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (!isPortalId(w.getBlock(nx, ny, nz))) continue;
      w.setBlock(nx, ny, nz, B.air, { update: false });
      todo.push([nx, ny, nz]);
      n++;
    }
  }
}

// Moves the per-dimension parts of the save (chests/furnaces, parked mobs) when the active dimension changes.
export function swapDimMeta(m, to) {
  const from = m.dim === "fire" ? "fire" : "over";
  if (from === to) return;
  m.dims = m.dims && typeof m.dims === "object" ? m.dims : {};
  m.dims[from] = { blockEntities: m.blockEntities || {}, entities: Array.isArray(m.entities) ? m.entities : [] };
  const t = m.dims[to] || {};
  m.blockEntities = t.blockEntities && typeof t.blockEntities === "object" ? t.blockEntities : {};
  m.entities = Array.isArray(t.entities) ? t.entities : [];
  delete m.dims[to];
  if (to === "fire") m.dim = "fire"; else delete m.dim;
}

// Per frame while playing: time spent inside a portal (game.portalT, 0..1 for the screen tint) and the trip.
export function updatePortal(game, dt) {
  const p = game.player, w = game.world;
  const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z);
  const inside = !p.dead && (isPortalId(w.getBlock(x, Math.floor(p.pos.y + 0.1), z)) || isPortalId(w.getBlock(x, Math.floor(p.pos.y + 1.2), z)));
  if (!inside) { game.portalLock = false; game.portalT = Math.max(0, (game.portalT || 0) - dt * 2); return; }
  if (game.portalLock) return;
  const need = p.creative ? 1 : PORTAL_SECONDS;
  game.portalT = Math.min(1, (game.portalT || 0) + dt / need);
  if (game.portalT >= 1) { game.portalLock = true; game.switchDimension(); }
}

// Arrival: an existing portal near the target, or a new one built on the ground (with a small platform when the
// ground there is liquid). Returns the position for the player.
export function arrive(game, target) {
  const w = game.world, m = game.meta, dim = game.dim;
  const list = m.portals && Array.isArray(m.portals[dim]) ? m.portals[dim] : [];
  let best = null, bd = 1e9;
  for (const c of list) {
    const d = Math.max(Math.abs(c[0] - target.x), Math.abs(c[2] - target.z));
    if (d < 40 && d < bd && isPortalId(w.getBlock(c[0], c[1], c[2]))) { best = c; bd = d; }
  }
  if (best) { game.portalLock = true; return { x: best[0] + 0.5, y: best[1], z: best[2] + 0.5 }; }
  // a dry, solid spot near the target
  let gx = target.x, gz = target.z, gy = -1;
  search: for (let r = 0; r <= 12; r += 2) for (let dz = -r; dz <= r; dz += 2) for (let dx = -r; dx <= r; dx += 2) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const x = target.x + dx, z = target.z + dz, y = w.topY(x, z);
    if (y < 4 || y > HEIGHT - 10) continue;
    const top = w.getBlock(x, y, z);
    if (isLiquid(top) || !SOLID[top] || blocks[top].leaves) continue;
    gx = x; gz = z; gy = y; break search;
  }
  let platform = false;
  if (gy < 0) { gy = Math.max(game.dim === "fire" ? 42 : 64, Math.min(HEIGHT - 12, w.topY(gx, gz) + 1)); platform = true; }
  const by = gy + 1;
  const floor = game.dim === "fire" ? B.embersstone : B.cobblestone;
  // clear the space in front, inside and behind the frame, floor under it
  for (let dz = -1; dz <= 1; dz++) for (let i = -1; i <= 2; i++) {
    for (let j = 0; j <= 3; j++) w.setBlock(gx + i, by + j, gz + dz, B.air);
    const fl = w.getBlock(gx + i, by - 1, gz + dz);
    if (platform || !COLLIDE[fl] || isLiquid(fl)) w.setBlock(gx + i, by - 1, gz + dz, floor);
  }
  for (let i = -1; i <= 2; i++) for (let j = -1; j <= 3; j++) {
    const frame = i === -1 || i === 2 || j === -1 || j === 3;
    w.setBlock(gx + i, by + j, gz, frame ? B.obsidian : B.portal_x, { update: false });
  }
  rememberPortal(m, dim, [gx, by, gz]);
  return { x: gx + 0.5, y: by, z: gz + 1.5 };
}

// Fire Realm chunk details (everything inside the chunk, from the chunk seed): glowing ember clusters on the ground,
// obsidian spikes and fire on a few ash patches.
export function fireDecor(v, cx, cz, seed, rndOf) {
  const x0 = cx * 16, z0 = cz * 16;
  const rnd = rndOf((Math.imul(cx, 0x2C1B3C6D) ^ Math.imul(cz, 0x297A2D39) ^ (seed * 13 + 0xF12E)) | 0);
  if (rnd() < 0.45) {
    const lx = 3 + Math.floor(rnd() * 10), lz = 3 + Math.floor(rnd() * 10), y = v.top(x0 + lx, z0 + lz);
    if (y > 4 && y < HEIGHT - 6 && SOLID[v.get(x0 + lx, y, z0 + lz)]) {
      for (let dy = 0; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dz * dz + dy * dy * 1.6 > 3.2 - rnd() * 1.2) continue;
        const x = x0 + lx + dx, z = z0 + lz + dz;
        if (x < x0 || z < z0 || x >= x0 + 16 || z >= z0 + 16) continue;
        if (v.get(x, y + dy, z) === B.air || dy === 0) v.set(x, y + dy, z, B.emberglow);
      }
    }
  }
  if (rnd() < 0.12) {
    const x = x0 + 2 + Math.floor(rnd() * 12), z = z0 + 2 + Math.floor(rnd() * 12), y = v.top(x, z);
    if (y > 4 && y < HEIGHT - 10 && SOLID[v.get(x, y, z)]) {
      const hgt = 3 + Math.floor(rnd() * 5);
      for (let k = 1; k <= hgt; k++) v.set(x, y + k, z, B.obsidian);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = x0 + Math.floor(rnd() * 16), z = z0 + Math.floor(rnd() * 16), y = v.top(x, z);
    if (rnd() < 0.5 && y > 4 && y < HEIGHT - 2 && v.get(x, y, z) === B.ash_soil && v.get(x, y + 1, z) === B.air) v.set(x, y + 1, z, B.dead_bush);
  }
}
