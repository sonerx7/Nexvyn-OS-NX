// Structures of new worlds (meta.structGen >= 1), stamped into each fresh chunk (game.decorateStep step 3):
//   dungeon          mossy cobblestone room underground, 1-2 chests, cobwebs           ~7% of chunks
//   mineshaft        plank corridors with fence supports, rails, minecarts and chests  40% of 5x5-chunk cells
//   buried station   stone brick hall with a rail line, a minecart, a chest and a lamp with a hidden lever (30% of
//                    6x6-chunk cells)
//   desert pyramid   sandstone pyramid in deserts, hidden room with 4 chests over a TNT trap (one try per 20x20 chunks)
//   igloo            snow dome in snowy biomes, half of them with a ladder down to a secret cellar (one try per
//                    16x16 chunks)
// Every structure is planned from its origin cell's seed and the generator's terrain (world.terrain via
// game.column), never from loaded blocks, and each chunk writes only its own part: the result does not depend on the
// order chunks are generated in, and a chunk generated again is the same. Plans are cached.
import { B, I, SOLID, isLiquid } from "./registry.js";
import { mulberry32 } from "./util.js";
import { newChest } from "./crafting.js";
import { stack } from "./inventory.js";

const HEIGHT = 128, SEA = 62;

// ---------------------------------------------------------------- loot ([id, min, max, chance])
const LOOT = {
  dungeon: [["bread", 1, 3, 0.5], ["wheat", 2, 6, 0.4], ["bone", 2, 6, 0.6], ["rotten_flesh", 1, 5, 0.5], ["gunpowder", 1, 4, 0.5],
    ["iron_ingot", 1, 4, 0.45], ["gold_ingot", 1, 3, 0.25], ["bucket", 1, 1, 0.2], ["diamond", 1, 2, 0.06], ["iron_helmet", 1, 1, 0.08],
    ["arrow", 4, 12, 0.3], ["coal", 2, 6, 0.4]],
  mineshaft: [["rail", 4, 12, 0.6], ["torch", 3, 10, 0.5], ["coal", 3, 8, 0.45], ["iron_ingot", 1, 5, 0.45], ["bread", 1, 3, 0.4],
    ["gold_ingot", 1, 3, 0.2], ["diamond", 1, 2, 0.08], ["iron_pickaxe", 1, 1, 0.1], ["wheat_seeds", 2, 4, 0.2], ["sulfur_ore", 1, 3, 0.15]],
  station: [["rail", 6, 16, 0.7], ["minecart", 1, 1, 0.25], ["lever", 1, 3, 0.4], ["button", 1, 3, 0.35], ["pressure_plate", 1, 2, 0.3],
    ["circuit_lamp", 1, 3, 0.35], ["piston", 1, 2, 0.25], ["iron_ingot", 2, 6, 0.5], ["gold_ingot", 1, 4, 0.3], ["diamond", 1, 3, 0.12],
    ["coal", 4, 10, 0.4], ["bread", 1, 3, 0.3]],
  pyramid: [["gold_ingot", 2, 7, 0.65], ["diamond", 1, 3, 0.25], ["iron_ingot", 1, 5, 0.4], ["bone", 3, 7, 0.6], ["rotten_flesh", 3, 7, 0.6],
    ["gunpowder", 2, 6, 0.4], ["gold_chestplate", 1, 1, 0.1], ["gold_helmet", 1, 1, 0.1], ["tnt", 1, 3, 0.2], ["sandstone", 4, 12, 0.3]],
  igloo: [["apple", 1, 3, 0.6], ["coal", 1, 4, 0.5], ["gold_ingot", 1, 3, 0.35], ["wheat", 2, 6, 0.3], ["stone_axe", 1, 1, 0.3],
    ["leather_boots", 1, 1, 0.2], ["bread", 1, 3, 0.4], ["diamond", 1, 1, 0.08]],
};
const TABLES = {};
for (const k in LOOT) TABLES[k] = LOOT[k].map(([key, a, b, ch]) => [B[key] ?? I[key], a, b, ch]).filter(e => e[0] !== undefined);

// ---------------------------------------------------------------- helpers
function rndOf(seed, kind, gx, gz) {
  return mulberry32((Math.imul(gx, 0x6C8E9CF5) ^ Math.imul(gz, 0x5BD1E995) ^ Math.imul(kind, 0x27D4EB2F) ^ (seed * 31 + 0x57AC7)) | 0);
}
// per-block hash 0..1 (wall mixes, broken rails, cobwebs)
function hb(x, y, z, s) {
  let h = (Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ s) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const int = (rnd, n) => Math.floor(rnd() * n);

class Stamp {
  constructor(game, cx, cz) {
    this.game = game; this.w = game.world; this.v = game.world.v; this.seed = game.world.seed | 0;
    this.x0 = cx * 16; this.z0 = cz * 16; this.x1 = this.x0 + 15; this.z1 = this.z0 + 15;
  }
  hits(xa, za, xb, zb) { return xb >= this.x0 && xa <= this.x1 && zb >= this.z0 && za <= this.z1; }
  in(x, z) { return x >= this.x0 && x <= this.x1 && z >= this.z0 && z <= this.z1; }
  set(x, y, z, id) { if (y > 4 && y < HEIGHT && this.in(x, z)) this.v.set(x, y, z, id); }
  get(x, y, z) { return this.v.get(x, y, z); }
  // cells of a box clipped to this chunk
  box(xa, ya, za, xb, yb, zb, fn) {
    const ax = Math.max(xa, this.x0), bx = Math.min(xb, this.x1), az = Math.max(za, this.z0), bz = Math.min(zb, this.z1);
    const ay = Math.max(ya, 5), by = Math.min(yb, HEIGHT - 1);
    for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) fn(x, y, z);
  }
  // origin cells of a grid whose structures reach at most `reach` blocks from the cell
  cells(size, reach, fn) {
    for (let gz = Math.floor((this.z0 - reach) / size); gz <= Math.floor((this.z1 + reach) / size); gz++)
      for (let gx = Math.floor((this.x0 - reach) / size); gx <= Math.floor((this.x1 + reach) / size); gx++) fn(gx, gz);
  }
  col(x, z) { return this.game.column(x, z, true); }
  plan(kind, gx, gz, make) {
    const g = this.game;
    if (!g.structPlans || g.structPlans.size > 4096) g.structPlans = new Map();
    const k = `${kind},${gx},${gz}`;
    if (!g.structPlans.has(k)) g.structPlans.set(k, make());
    return g.structPlans.get(k);
  }
  // a chest with its loot (block entity made now, unless this chest already has one: a chunk generated again
  // keeps what the player left in it)
  chest(x, y, z, facing, table) {
    if (!this.in(x, z) || y < 5 || y >= HEIGHT) return;
    this.v.set(x, y, z, B.chest + (facing & 3));
    if (this.w.getBlockEntity(x, y, z)) return;
    const be = newChest(), rnd = mulberry32((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ this.seed ^ 0x10070) | 0);
    for (const [id, a, b, chance] of TABLES[table]) {
      if (rnd() >= chance) continue;
      const free = [];
      for (let i = 0; i < be.slots.length; i++) if (!be.slots[i]) free.push(i);
      if (!free.length) break;
      be.slots[free[int(rnd, free.length)]] = stack(id, a + int(rnd, b - a + 1));
    }
    this.w.setBlockEntity(x, y, z, be);
  }
  wall(x, y, z, mossy) {
    const r = hb(x, y, z, this.seed);
    this.set(x, y, z, r < mossy ? B.mossy_cobblestone : B.cobblestone);
  }
}

export function stampStructures(game, cx, cz) {
  const s = new Stamp(game, cx, cz);
  dungeons(s); mineshafts(s); stations(s); pyramids(s); igloos(s);
}

// ---------------------------------------------------------------- dungeon (origin: any chunk, reach < 16)
function dungeons(s) {
  s.cells(16, 8, (gx, gz) => {
    const p = s.plan("d", gx, gz, () => {
      const rnd = rndOf(s.seed, 1, gx, gz);
      if (rnd() >= 0.07) return null;
      const x = gx * 16 + 3 + int(rnd, 10), z = gz * 16 + 3 + int(rnd, 10), rx = 2 + int(rnd, 2), rz = 2 + int(rnd, 2);
      const two = rnd() < 0.5, o1 = int(rnd, 2 * rz + 1) - rz, o2 = int(rnd, 2 * rz + 1) - rz;
      const top = Math.min(s.col(x, z).h - 10, 54);
      if (top < 12) return null;
      return { x, z, rx, rz, y: 8 + int(rnd, top - 8), two, o1, o2 };
    });
    if (!p || !s.hits(p.x - p.rx - 1, p.z - p.rz - 1, p.x + p.rx + 1, p.z + p.rz + 1)) return;
    s.box(p.x - p.rx - 1, p.y, p.z - p.rz - 1, p.x + p.rx + 1, p.y + 4, p.z + p.rz + 1, (x, y, z) => {
      const dx = Math.abs(x - p.x), dz = Math.abs(z - p.z), dy = y - p.y;
      if (dx === p.rx + 1 || dz === p.rz + 1 || dy === 0 || dy === 4) { s.wall(x, y, z, dy === 0 ? 0.6 : 0.4); return; }
      const web = dy === 3 && ((dx === p.rx && dz === p.rz && hb(x, y, z, s.seed + 7) < 0.7) || hb(x, y, z, s.seed + 9) < 0.06);
      s.set(x, y, z, web ? B.cobweb : B.air);
    });
    s.chest(p.x - p.rx, p.y + 1, p.z + p.o1, 3, "dungeon");
    if (p.two) s.chest(p.x + p.rx, p.y + 1, p.z + p.o2, 1, "dungeon");
  });
}

// ---------------------------------------------------------------- mineshaft (80-block cells, reach < 40)
function mineshafts(s) {
  s.cells(80, 40, (gx, gz) => {
    const p = s.plan("m", gx, gz, () => {
      const rnd = rndOf(s.seed, 2, gx, gz);
      if (rnd() >= 0.4) return null;
      const ox = gx * 80 + 20 + int(rnd, 40), oz = gz * 80 + 20 + int(rnd, 40);
      const top = Math.min(s.col(ox, oz).h - 12, 48);
      if (top < 16) return null;
      const y = 12 + int(rnd, top - 12);
      // how far a corridor may run from (fx, fz) in direction (ux, uz) before the ground above gets thin
      const reach = (fx, fz, ux, uz, len) => {
        let ok = 0;
        for (let d = 8; d <= len; d += 8) { if (s.col(fx + ux * d, fz + uz * d).h < y + 9) return ok; ok = d; }
        return len;
      };
      const cor = [];
      const ma = reach(ox, oz, -1, 0, 12 + int(rnd, 24)), mb = reach(ox, oz, 1, 0, 12 + int(rnd, 24));
      cor.push({ ax: 0, a0: ox - ma, a1: ox + mb, c: oz });
      const nb = 2 + int(rnd, 2);
      for (let i = 0; i < nb; i++) {
        const bx = ox - ma + int(rnd, ma + mb + 1), la = 8 + int(rnd, 20), lb = 8 + int(rnd, 20);
        const ra = reach(bx, oz, 0, -1, la), rb = reach(bx, oz, 0, 1, lb);
        if (ra + rb >= 6) cor.push({ ax: 1, a0: oz - ra, a1: oz + rb, c: bx });
      }
      // minecarts and chests: at corridor positions between the supports
      const spots = [];
      const ns = 2 + int(rnd, 3);
      for (let i = 0; i < ns; i++) {
        const k = cor[int(rnd, cor.length)], len = k.a1 - k.a0;
        if (len < 6) continue;
        const a = k.a0 + 2 + int(rnd, len - 3);
        const along = a + ((((a - (k.ax ? oz : ox)) % 4) + 4) % 4 === 0 ? 1 : 0);
        spots.push({ k, a: Math.min(k.a1, along), cart: rnd() < 0.55, side: rnd() < 0.5 ? -1 : 1 });
      }
      return { ox, oz, y, cor, spots };
    });
    if (!p) return;
    for (const k of p.cor) corridor(s, p, k);
    for (const sp of p.spots) {
      const k = sp.k, y = p.y;
      const at = (a, off) => (k.ax ? [k.c + off, a] : [a, k.c + off]);
      if (sp.cart) { const [x, z] = at(sp.a, 0); s.set(x, y, z, B.minecart); }
      else {
        const [x, z] = at(sp.a, sp.side);
        // the chest looks into the corridor
        const f = k.ax ? (sp.side < 0 ? 3 : 1) : (sp.side < 0 ? 0 : 2);
        s.chest(x, y, z, f, "mineshaft");
      }
    }
  });
}
function corridor(s, p, k) {
  const y = p.y, origin = k.ax ? p.oz : p.ox;
  const xa = k.ax ? k.c - 1 : k.a0, xb = k.ax ? k.c + 1 : k.a1, za = k.ax ? k.a0 : k.c - 1, zb = k.ax ? k.a1 : k.c + 1;
  if (!s.hits(xa, za, xb, zb)) return;
  s.box(xa, y - 1, za, xb, y + 2, zb, (x, yy, z) => {
    const a = k.ax ? z : x, off = k.ax ? x - k.c : z - k.c, dy = yy - y;
    if (dy < 0) {   // floor: planks bridge over holes and liquids
      const id = s.get(x, yy, z);
      if (!SOLID[id] || isLiquid(id)) s.set(x, yy, z, B.planks);
      return;
    }
    const support = ((a - origin) % 4 + 4) % 4 === 0;
    let id = B.air;
    if (support) { if (dy === 2) id = B.planks; else if (off !== 0) id = B.fence; }
    else if (dy === 0 && off === 0) id = hb(x, yy, z, s.seed + 3) < 0.88 ? (k.ax ? B.rail : B.rail_x) : B.air;
    else if (dy === 2 && off !== 0 && hb(x, yy, z, s.seed + 5) < 0.05) id = B.cobweb;
    if (support && dy === 0 && off === 0) id = k.ax ? B.rail : B.rail_x;
    s.set(x, yy, z, id);
  });
}

// ---------------------------------------------------------------- buried station (96-block cells, reach 13)
function stations(s) {
  s.cells(96, 14, (gx, gz) => {
    const p = s.plan("s", gx, gz, () => {
      const rnd = rndOf(s.seed, 3, gx, gz);
      if (rnd() >= 0.3) return null;
      const ox = gx * 96 + 16 + int(rnd, 64), oz = gz * 96 + 16 + int(rnd, 64);
      const h = Math.min(s.col(ox, oz).h, s.col(ox - 12, oz).h, s.col(ox + 12, oz).h);
      const top = Math.min(h - 13, 44);
      if (top < 14) return null;
      return { ox, oz, y: 10 + int(rnd, top - 10), cart: int(rnd, 7) - 3 };
    });
    if (!p || !s.hits(p.ox - 12, p.oz - 3, p.ox + 12, p.oz + 3)) return;
    const { ox, oz, y } = p, sd = s.seed + 11;
    s.box(ox - 6, y, oz - 3, ox + 6, y + 5, oz + 3, (x, yy, z) => {
      const dx = Math.abs(x - ox), dz = z - oz, dy = yy - y;
      if (dx === 6 || Math.abs(dz) === 3 || dy === 0 || dy === 5) {
        const r = hb(x, yy, z, sd);
        s.set(x, yy, z, r < 0.72 ? B.stone_bricks : r < 0.88 ? B.mossy_cobblestone : B.cobblestone);
        return;
      }
      let id = B.air;
      if (dy === 1 && dz <= -1) id = B.stone_bricks;                       // platform
      else if (dy === 1 && dz === 1) id = B.rail_x;                         // track
      else if (dy === 4 && ((dx === 5 && Math.abs(dz) === 2 && hb(x, yy, z, sd + 1) < 0.6) || hb(x, yy, z, sd + 2) < 0.07)) id = B.cobweb;
      s.set(x, yy, z, id);
    });
    // the line runs on into short tunnels at both ends
    s.box(ox - 12, y, oz + 1, ox + 12, y + 2, oz + 1, (x, yy, z) => {
      if (Math.abs(x - ox) < 6) return;
      const dy = yy - y;
      if (dy === 0) { if (!SOLID[s.get(x, yy, z)]) s.set(x, yy, z, B.stone_bricks); }
      else s.set(x, yy, z, dy === 1 ? B.rail_x : B.air);
    });
    s.set(ox + p.cart, y + 1, oz + 1, B.minecart);
    s.chest(ox + 4, y + 2, oz - 2, 0, "station");
    // a dark lamp in the back wall and the forgotten lever that lights it
    s.set(ox, y + 2, oz - 3, B.circuit_lamp);
    s.set(ox, y + 2, oz - 2, B.lever);
  });
}

// ---------------------------------------------------------------- desert pyramid (320-block cells, reach 10)
function pyramids(s) {
  s.cells(320, 11, (gx, gz) => {
    const p = s.plan("p", gx, gz, () => {
      const rnd = rndOf(s.seed, 4, gx, gz);
      const ox = gx * 320 + 40 + int(rnd, 240), oz = gz * 320 + 40 + int(rnd, 240);
      const c = s.col(ox, oz);
      if (c.biome !== 4 || c.h <= SEA) return null;
      for (const [dx, dz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
        const k = s.col(ox + dx, oz + dz);
        if (Math.abs(k.h - c.h) > 3 || k.h <= SEA) return null;
      }
      if (c.h + 18 >= HEIGHT || c.h - 14 < 8) return null;
      if (s.game.villagesNear(ox, oz, 64).length) return null;
      return { ox, oz, y0: c.h };
    });
    if (!p || !s.hits(p.ox - 10, p.oz - 10, p.ox + 10, p.oz + 10)) return;
    const { ox, oz, y0 } = p, yr = y0 - 12;
    s.box(ox - 10, y0 - 3, oz - 10, ox + 10, y0 + 16, oz + 10, (x, y, z) => {
      const dx = x - ox, dz = z - oz, k = y - y0, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (k < 0) { const id = s.get(x, y, z); if (!SOLID[id] || isLiquid(id)) s.set(x, y, z, B.sandstone); return; }
      const inside = k <= 10 && m <= 10 - k;
      if (!inside) { if (s.get(x, y, z) !== B.air) s.set(x, y, z, B.air); return; }
      let id = B.sandstone;
      if (k === 0 && ((dx === 0 && Math.abs(dz) <= 1) || (dz === 0 && Math.abs(dx) <= 1))) id = B.wool_orange;   // the marker
      else if (k >= 1 && k <= 4 && m <= 4) id = k === 1 && Math.abs(dx) === 3 && Math.abs(dz) === 3 ? B.torch : B.air;
      else if (dx === 0 && k >= 1 && k <= 2 && dz >= 4) id = B.air;           // entrance
      else if (m === 10 - k && k % 3 === 2) id = B.wool_orange;               // a coloured band
      s.set(x, y, z, id);
    });
    // the hidden room under the marker: four chests around a pressure plate on TNT
    s.box(ox - 3, yr - 1, oz - 3, ox + 3, y0 - 1, oz + 3, (x, y, z) => {
      const dx = Math.abs(x - ox), dz = Math.abs(z - oz), dy = y - yr;
      if (dy > 4) {   // shaft up to the marker, lined with sandstone
        if (dx === 0 && dz === 0) s.set(x, y, z, B.air);
        else if (dx <= 1 && dz <= 1) s.set(x, y, z, B.sandstone);
        return;
      }
      if (dy === -1) { s.set(x, y, z, dx <= 1 && dz <= 1 ? B.tnt : B.sandstone); return; }
      const shell = dx === 3 || dz === 3 || dy === 0 || dy === 4;
      if (dy === 0 && dx <= 1 && dz <= 1) s.set(x, y, z, B.tnt);
      else if (dy === 4 && dx === 0 && dz === 0) s.set(x, y, z, B.air);
      else s.set(x, y, z, shell ? B.sandstone : B.air);
    });
    s.set(ox, yr + 1, oz, B.pressure_plate);
    s.chest(ox + 2, yr + 1, oz, 1, "pyramid");
    s.chest(ox - 2, yr + 1, oz, 3, "pyramid");
    s.chest(ox, yr + 1, oz + 2, 2, "pyramid");
    s.chest(ox, yr + 1, oz - 2, 0, "pyramid");
  });
}

// ---------------------------------------------------------------- igloo (256-block cells, reach 4)
function igloos(s) {
  s.cells(256, 5, (gx, gz) => {
    const p = s.plan("i", gx, gz, () => {
      const rnd = rndOf(s.seed, 5, gx, gz);
      const ox = gx * 256 + 32 + int(rnd, 192), oz = gz * 256 + 32 + int(rnd, 192), cellar = rnd() < 0.5;
      if (rnd() >= 0.75) return null;
      const c = s.col(ox, oz);
      if ((c.biome !== 5 && c.biome !== 6) || c.h <= SEA || c.h + 8 >= HEIGHT || c.h - 11 < 8) return null;
      for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) if (Math.abs(s.col(ox + dx, oz + dz).h - c.h) > 1) return null;
      if (s.game.villagesNear(ox, oz, 48).length) return null;
      return { ox, oz, y0: c.h, cellar };
    });
    if (!p || !s.hits(p.ox - 4, p.oz - 4, p.ox + 4, p.oz + 4)) return;
    const { ox, oz, y0 } = p;
    s.box(ox - 4, y0, oz - 4, ox + 4, y0 + 6, oz + 4, (x, y, z) => {
      const dx = x - ox, dz = z - oz, dy = y - y0, hr = Math.sqrt(dx * dx + dz * dz);
      if (dy === 0) { if (hr < 3.7) s.set(x, y, z, hr < 2.53 ? B.wool : B.snow); return; }
      const r = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.9025);
      let id = r < 2.7 ? B.air : r < 3.7 ? B.snow : B.air;
      if (dx === 0 && dz >= 2 && dy <= 2) id = B.air;                       // doorway
      if (id === B.air && s.get(x, y, z) === B.air) return;
      s.set(x, y, z, id);
    });
    s.set(ox - 2, y0 + 1, oz, B.crafting_table);
    s.set(ox + 2, y0 + 1, oz, B.furnace + 1);
    s.set(ox, y0 + 1, oz - 2, B.torch);
    if (!p.cellar) return;
    // under the carpet in the middle: a ladder shaft to a stone brick cellar
    const yb = y0 - 10;
    s.box(ox - 3, yb, oz - 3, ox + 3, yb + 4, oz + 3, (x, y, z) => {
      const dx = Math.abs(x - ox), dz = Math.abs(z - oz), dy = y - yb;
      const shell = dx === 3 || dz === 3 || dy === 0 || dy === 4;
      s.set(x, y, z, shell ? B.stone_bricks : B.air);
    });
    for (let y = yb + 4; y < y0; y++) {
      s.set(ox, y, oz + 1, B.stone_bricks);
      if (y > yb + 4) { s.set(ox - 1, y, oz, B.stone_bricks); s.set(ox + 1, y, oz, B.stone_bricks); s.set(ox, y, oz - 1, B.stone_bricks); }
      s.set(ox, y, oz, B.ladder_0);
    }
    s.chest(ox - 2, yb + 1, oz - 2, 0, "igloo");
    s.set(ox + 2, yb + 3, oz - 2, B.cobweb);
    s.set(ox - 2, yb + 3, oz + 2, B.cobweb);
    s.set(ox + 2, yb + 1, oz + 2, B.torch);
  });
}
