// Mob navigation helpers: block classes for walking, a bounded A* path finder over standable cells, random walk
// targets on safe ground and the "is there a step I can jump onto" test. Everything works on the voxel world
// directly (world.v.get: -1 = chunk not loaded, treated as a wall) and reuses preallocated buffers, so a search
// allocates only the small path array it returns.
// The spawner resets the per-frame budget (resetPathBudget); a mob asks canSearch(nodes) before it searches.
import { B, blocks } from "./registry.js";

const HEIGHT = 128;

// ---------------------------------------------------------------- block classes
export const PASS = new Uint8Array(256);    // a body may be in this cell (air, plants, torches, water)
export const GROUND = new Uint8Array(256);  // a mob can stand on top of this block
export const DOOR = new Uint8Array(256);    // door halves (only villagers open them)
export const WATER = new Uint8Array(256);
export const HAZARD = new Uint8Array(256);  // lava, fire, cactus and other hurting blocks
for (const d of blocks) {
  const id = d.id;
  const hazard = d.liquid === "lava" || id === B.fire || id === B.cactus || !!d.hurts || !!d.hurtsFire;
  HAZARD[id] = hazard ? 1 : 0;
  WATER[id] = d.liquid === "water" ? 1 : 0;
  DOOR[id] = d.door ? 1 : 0;
  PASS[id] = !d.collide && !hazard ? 1 : 0;
  // fences are 1.5 high (nothing jumps on them), doors are walls unless opened
  GROUND[id] = d.collide && !hazard && !d.door && id !== B.fence ? 1 : 0;
}

// Movement profiles. tall = body height in cells, drop = highest safe fall, water = extra path cost of a swimming
// cell (-1 = never swim), doors = may walk through doors (opens them), range = search radius in blocks (< 60).
export const NAV = {
  animal:   { tall: 2, drop: 3, water: 6,  doors: false, range: 20 },
  small:    { tall: 1, drop: 3, water: 6,  doors: false, range: 20 },
  chicken:  { tall: 1, drop: 8, water: 6,  doors: false, range: 20 },
  villager: { tall: 2, drop: 3, water: 10, doors: true,  range: 40 },
  hostile:  { tall: 2, drop: 3, water: 2,  doors: false, range: 40 },
  hopper:   { tall: 2, drop: 3, water: 4,  doors: false, range: 32 },
};

// ---------------------------------------------------------------- budget
// Node expansions per frame shared by all mobs, and at most MAX_SEARCHES searches per frame.
// (QuickJS on the Switch: roughly 15-25 us per expansion, so a worst-case frame costs a few milliseconds and a typical
// one far less; unreachable goals are what use a search's whole allowance.)
const NODE_BUDGET = 140, MAX_SEARCHES = 2;   // kept small: the console's script engine is slow
let budget = NODE_BUDGET, searches = MAX_SEARCHES;
export function resetPathBudget() { budget = NODE_BUDGET; searches = MAX_SEARCHES; }
export function canSearch(nodes) { return searches > 0 && budget >= Math.min(nodes, NODE_BUDGET); }

// ---------------------------------------------------------------- cell tests
function passAt(v, x, y, z, doors) {
  const id = v.get(x, y, z);
  return id >= 0 && (PASS[id] === 1 || (doors && DOOR[id] === 1));
}
function clear(v, x, y, z, n, doors) {
  for (let k = 0; k < n; k++) if (!passAt(v, x, y + k, z, doors)) return false;
  return true;
}
// Can a body of profile o stand (on land, not swimming) with its feet in cell (x, y, z)?
export function standAt(v, x, y, z, o) {
  if (y < 1 || y >= HEIGHT - 2) return false;
  const a = v.get(x, y, z);
  if (a < 0 || PASS[a] !== 1 || WATER[a] === 1) return false;
  if (o.tall > 1 && !clear(v, x, y + 1, z, o.tall - 1, false)) return false;
  const b = v.get(x, y - 1, z);
  return b >= 0 && GROUND[b] === 1;
}
// Standable feet cell in the column x, z nearest to level y (y, y+1, y-1, y+2, ...) within y + up .. y - down, or -1.
export function groundNear(v, x, y, z, o, up = 3, down = 4) {
  const m = up > down ? up : down;
  for (let k = 0; k <= m; k++) {
    if (k <= up && standAt(v, x, y + k, z, o)) return y + k;
    if (k > 0 && k <= down && standAt(v, x, y - k, z, o)) return y - k;
  }
  return -1;
}

// Where does a step from cell (cx, cy, cz) into column (nx, nz) end? Walk on the same level, step up one block, drop
// up to o.drop blocks or swim. Returns the new feet y, or -1 when the step is not allowed. Side results (no extra
// block reads for the caller): stepA = the block at (nx, cy, nz), stepWater = 1 when the new cell is water.
let stepA = 0, stepWater = 0;
function stepY(v, cx, cy, cz, nx, nz, o) {
  const a = v.get(nx, cy, nz);
  stepA = a; stepWater = 0;
  if (a < 0) return -1;
  const doors = o.doors;
  if (PASS[a] === 1 || (doors && DOOR[a] === 1)) {
    if (o.tall > 1 && !clear(v, nx, cy + 1, nz, o.tall - 1, doors)) return -1;
    if (WATER[a] === 1) { stepWater = 1; return o.water >= 0 ? cy : -1; }
    let y = cy;
    for (let k = 0; k <= o.drop; k++, y--) {
      if (y < 1) return -1;
      const b = v.get(nx, y - 1, nz);
      if (b < 0) return -1;
      if (GROUND[b] === 1) return y;
      if (WATER[b] === 1) { stepWater = 1; return o.water >= 0 ? y - 1 : -1; }
      if (PASS[b] !== 1) return -1; // fence, door, lava, fire, cactus below
    }
    return -1;
  }
  if (GROUND[a] === 1 && cy + o.tall < HEIGHT - 1) {
    if (!clear(v, nx, cy + 1, nz, o.tall, doors)) return -1;
    if (!passAt(v, cx, cy + o.tall, cz, doors)) return -1; // head room for the jump
    return cy + 1;
  }
  return -1;
}
// A diagonal step: same level only, on dry ground.
function flatOk(v, x, y, z, o) {
  const a = v.get(x, y, z);
  if (a < 0 || PASS[a] !== 1 || WATER[a] === 1) return false;
  if (o.tall > 1 && !clear(v, x, y + 1, z, o.tall - 1, false)) return false;
  const b = v.get(x, y - 1, z);
  return b >= 0 && GROUND[b] === 1;
}

// ---------------------------------------------------------------- A*
const CAP = 2048;
const NX = new Int32Array(CAP), NY = new Int32Array(CAP), NZ = new Int32Array(CAP);
const NG = new Float32Array(CAP), NH = new Float32Array(CAP), NP = new Int16Array(CAP), NC = new Uint8Array(CAP);
const NW = new Uint8Array(CAP); // node is a swimming (water) cell
const HEAP = new Int16Array(CAP * 2), HEAPF = new Float32Array(CAP * 2);
const INDEX = new Map();
const ODX = [1, -1, 0, 0], ODZ = [0, 0, 1, -1], ONY = [0, 0, 0, 0], ONA = [0, 0, 0, 0];
const DDX = [1, 1, -1, -1], DDZ = [1, -1, 1, -1], DOX = [0, 0, 1, 1], DOZ = [2, 3, 2, 3]; // orth indices of a diagonal
let heapN = 0, nodeN = 0;
// info about the last search: reached = the goal was found (else the path leads to the closest cell)
export const pathInfo = { reached: false, expanded: 0 };

function heapPush(i, f) {
  if (heapN >= HEAP.length) return;
  let k = heapN++;
  while (k > 0) {
    const q = (k - 1) >> 1;
    if (HEAPF[q] <= f) break;
    HEAP[k] = HEAP[q]; HEAPF[k] = HEAPF[q]; k = q;
  }
  HEAP[k] = i; HEAPF[k] = f;
}
function heapPop() {
  const top = HEAP[0];
  const n = --heapN;
  if (n > 0) {
    const li = HEAP[n], lf = HEAPF[n];
    let k = 0;
    for (;;) {
      const l = k * 2 + 1, r = l + 1;
      let m = -1, mf = lf;
      if (l < n && HEAPF[l] < mf) { m = l; mf = HEAPF[l]; }
      if (r < n && HEAPF[r] < mf) m = r;
      if (m < 0) break;
      HEAP[k] = HEAP[m]; HEAPF[k] = HEAPF[m]; k = m;
    }
    HEAP[k] = li; HEAPF[k] = lf;
  }
  return top;
}

// Path from the feet cell of (sx, sy, sz) toward (tx, ty, tz) for profile o, with at most maxNodes expansions. The
// goal counts as reached within near blocks (Manhattan, same level +-1). Returns an Int32Array [x, y, z, ...] of the
// cells to walk through (start excluded; empty = already there), or null when no step at all is possible.
export function findPath(w, sx, sy, sz, tx, ty, tz, o, maxNodes = 200, near = 0) {
  const v = w.v;
  sx = Math.floor(sx); sy = Math.floor(sy); sz = Math.floor(sz);
  tx = Math.floor(tx); ty = Math.floor(ty); tz = Math.floor(tz);
  const range = Math.min(o.range || 24, 60);
  maxNodes = Math.min(maxNodes, 512);
  searches--;
  INDEX.clear(); heapN = 0; nodeN = 0;
  const hOf = (x, y, z) => {
    const ax = Math.abs(x - tx), az = Math.abs(z - tz);
    return ((ax > az ? ax + 0.41 * az : az + 0.41 * ax) + Math.abs(y - ty)) * 1.3; // a little greedy: fewer nodes
  };
  const keyOf = (x, y, z) => ((x - sx + 64) & 127) | (((z - sz + 64) & 127) << 7) | (y << 14);
  NX[0] = sx; NY[0] = sy; NZ[0] = sz; NG[0] = 0; NH[0] = hOf(sx, sy, sz); NP[0] = -1; NC[0] = 0;
  NW[0] = WATER[Math.max(0, v.get(sx, sy, sz))];
  INDEX.set(keyOf(sx, sy, sz), 0); nodeN = 1;
  heapPush(0, NH[0]);
  let best = 0, expanded = 0, reached = false;
  const visit = (x, y, z, g, parent, water) => {
    const k = keyOf(x, y, z);
    let i = INDEX.get(k);
    if (i !== undefined) {
      if (NC[i] || NG[i] <= g) return;
    } else {
      if (nodeN >= CAP) return;
      i = nodeN++;
      NX[i] = x; NY[i] = y; NZ[i] = z; NH[i] = hOf(x, y, z); NC[i] = 0; NW[i] = water;
      INDEX.set(k, i);
    }
    NG[i] = g; NP[i] = parent;
    heapPush(i, g + NH[i]);
  };
  while (heapN > 0 && expanded < maxNodes) {
    const c = heapPop();
    if (NC[c]) continue;
    NC[c] = 1; expanded++;
    const cx = NX[c], cy = NY[c], cz = NZ[c];
    if (NH[c] < NH[best]) best = c;
    if (Math.abs(cx - tx) + Math.abs(cz - tz) <= near && Math.abs(cy - ty) <= 1) { best = c; reached = true; break; }
    const cg = NG[c];
    const swimming = NW[c] === 1;
    for (let d = 0; d < 4; d++) {
      const nx = cx + ODX[d], nz = cz + ODZ[d];
      ONY[d] = -1; ONA[d] = 0;
      if (Math.abs(nx - sx) > range || Math.abs(nz - sz) > range) continue;
      let ny = stepY(v, cx, cy, cz, nx, nz, o);
      ONA[d] = stepA;
      // out of the water a swimmer climbs a bank two blocks high too (it floats at the surface)
      if (ny < 0 && swimming && stepY(v, cx, cy + 1, cz, nx, nz, o) === cy + 2) ny = cy + 2;
      if (ny < 0) continue;
      ONY[d] = ny;
      let cost = 1 + (ny !== cy ? 0.6 : 0);
      if (stepWater && o.water > 0) cost += o.water;
      visit(nx, ny, nz, cg + cost, c, stepWater);
    }
    if (swimming) continue;
    for (let d = 0; d < 4; d++) {
      const i = DOX[d], j = DOZ[d];
      if (ONY[i] !== cy || ONY[j] !== cy) continue;
      // both orthogonal neighbours must be dry open same-level cells too, or the body would clip a corner
      const ax = ONA[i], az = ONA[j];
      if (PASS[ax] !== 1 || PASS[az] !== 1 || WATER[ax] === 1 || WATER[az] === 1) continue;
      const nx = cx + DDX[d], nz = cz + DDZ[d];
      if (Math.abs(nx - sx) > range || Math.abs(nz - sz) > range) continue;
      if (!flatOk(v, nx, cy, nz, o)) continue;
      visit(nx, cy, nz, cg + 1.42, c, 0);
    }
  }
  budget -= expanded;
  pathInfo.reached = reached; pathInfo.expanded = expanded;
  if (best === 0) return reached ? new Int32Array(0) : null;
  let n = 0;
  for (let i = best; i > 0; i = NP[i]) n++;
  const out = new Int32Array(n * 3);
  let k = n * 3;
  for (let i = best; i > 0; i = NP[i]) { out[--k] = NZ[i]; out[--k] = NY[i]; out[--k] = NX[i]; }
  return out;
}

// ---------------------------------------------------------------- walk targets
// A random standable land cell rMin..rMax blocks from (x, y, z), optionally biased toward direction (dirX, dirZ) and
// clamped into bounds {minX, maxX, minZ, maxZ}. Writes TARGET and returns true when one was found.
export const TARGET = { x: 0, y: 0, z: 0 };
export function findWalkTarget(w, x, y, z, rMin, rMax, o, dirX = 0, dirZ = 0, bounds = null, tries = 6) {
  const v = w.v, fy = Math.floor(y);
  const biased = dirX !== 0 || dirZ !== 0;
  const base = biased ? Math.atan2(dirZ, dirX) : 0;
  for (let t = 0; t < tries; t++) {
    const a = biased ? base + (Math.random() - 0.5) * 1.9 : Math.random() * Math.PI * 2;
    const r = rMin + Math.random() * (rMax - rMin);
    let tx = Math.floor(x + Math.cos(a) * r), tz = Math.floor(z + Math.sin(a) * r);
    if (bounds) {
      tx = Math.max(bounds.minX, Math.min(bounds.maxX, tx));
      tz = Math.max(bounds.minZ, Math.min(bounds.maxZ, tz));
    }
    const ty = groundNear(v, tx, fy, tz, o);
    if (ty < 0) continue;
    TARGET.x = tx; TARGET.y = ty; TARGET.z = tz;
    return true;
  }
  return false;
}

// Is there a one-block step (something to stand on with room above) just ahead of a body at (x, y, z) moving in
// direction (dx, dz)? Then a jump gets it up; a two-block wall or a fence is not a step.
export function canStepUp(w, x, y, z, dx, dz, reach, tall) {
  const v = w.v;
  const fx = Math.floor(x + dx * reach), fz = Math.floor(z + dz * reach), fy = Math.floor(y + 0.05);
  const a = v.get(fx, fy, fz);
  if (a < 0 || GROUND[a] !== 1) return false;
  if (!clear(v, fx, fy + 1, fz, tall, false)) return false;
  return passAt(v, Math.floor(x), fy + tall, Math.floor(z), false);
}

// Danger in the cell ahead for a careful walker: hazards, water (when it avoids water) or a drop deeper than drop.
export function dangerAt(w, x, y, z, drop, avoidWater) {
  const v = w.v;
  const here = v.get(x, y, z);
  if (here < 0 || HAZARD[here] === 1) return true;
  if (WATER[here] === 1) return avoidWater;
  if (PASS[here] !== 1) return false; // a wall or step: not a fall
  for (let k = 1; k <= drop + 1; k++) {
    const id = v.get(x, y - k, z);
    if (id < 0 || HAZARD[id] === 1) return true;
    if (WATER[id] === 1) return avoidWater;
    if (GROUND[id] === 1) return false;
    if (PASS[id] !== 1) return true; // a fence or door top
  }
  return true;
}
