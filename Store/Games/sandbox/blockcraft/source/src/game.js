// Game: one loaded world session and its main loop: loading, villages and ore veins in new chunks, beds, death and
// respawn, furnaces, ambient block effects, the camera and saving.
import { blocks, B, I, maxStack, isLiquid, isWater, isLava, DIR4, itemDef } from "./registry.js";
import { GameWorld, CHUNK, HEIGHT, SEA_LEVEL, FLAT_Y, seaOf } from "./world.js";
import { Player } from "./player.js";
import { Inventory, stack, serializeStacks, deserializeStacks } from "./inventory.js";
import { EntityManager } from "./entities.js";
import { Mob, MobSpawner } from "./mobs.js";
import { Weather } from "./weather.js";
import { Interaction, raycastBlocks } from "./interaction.js";
import { smeltResult, fuelSeconds, SMELT_SECONDS, newFurnace, newChest } from "./crafting.js";
import { villagePlan, stampVillage, VILLAGE_CELL, treeBlocks } from "./structures.js";
import { carveChunk, settleChunk } from "./caves.js";
import { Renderer } from "./render.js";
import { saveWorld, recordAdvancements } from "./storage.js";
import { mulberry32, angleDiff } from "./util.js";
import { stampStructures } from "./dungeons.js";
import { swapDimMeta, updatePortal, arrive, fireDecor } from "./dimension.js";
import { Circuits } from "./circuits.js";

export const DAY_SECONDS = 1200;
// blocks above the generator's ground in a fresh chunk (skipped when reading column heights from chunk bytes)
const GROUND_SKIP = new Uint8Array(256);
for (const d of blocks) if (d.id === 0 || d.liquid || d.leaves || d.log || d.plant || d.key === "ice" || d.key === "cactus") GROUND_SKIP[d.id] = 1;
// slow-section log: any part of a frame over 40 ms is written to the app log with its name (finds stalls on the console)
export function slow(name, t0) { const d = sys.time() - t0; if (d > 0.04) console.log(`slow ${name} ${Math.round(d * 1000)} ms`); }
const TICK = 1 / 20;
const AUTOSAVE_SECONDS = 30;
const RUMBLE_MAX_MS = 90, RUMBLE_GAP = 0.25, RUMBLE_WATCHDOG = 0.5;
const CREATIVE_HOTBAR = [I.flint_and_steel, B.tnt, B.mega_tnt, B.plasma_tnt, I.flamethrower, B.grass, B.stone, B.planks, B.torch];
const LOOT = [
  [I.bread, 1, 4, 0.6], [I.apple, 1, 3, 0.45], [I.wheat, 2, 8, 0.4], [I.wheat_seeds, 2, 6, 0.4], [I.iron_ingot, 1, 4, 0.35],
  [I.coal, 2, 6, 0.4], [B.torch, 2, 8, 0.3], [B.sapling_oak, 1, 3, 0.3], [I.gold_ingot, 1, 2, 0.15],
  [I.diamond, 1, 2, 0.06], [I.bucket, 1, 1, 0.15], [I.leather, 1, 3, 0.2], [I.bone, 1, 3, 0.2],
];
// starter chests: the Skyblock island's and the optional bonus chest near the spawn ([id, count])
const SKY_CHEST = [[I.lava_bucket, 1], [B.ice, 2], [I.wheat_seeds, 3], [I.bone_meal, 4], [B.sapling_oak, 1], [I.bread, 3]];
const BONUS_CHEST = [[I.wood_pickaxe, 1], [B.oak_log, 6], [B.planks, 8], [B.torch, 8], [I.apple, 3], [I.bread, 3], [B.sapling_oak, 2]];
// Superflat presets (meta.flatPreset): blocks of layers 1..2 and the top layer (FLAT_Y)
const FLAT_PRESETS = { desert: [B.sandstone, B.sand], snowy: [B.dirt, B.snowy_grass], water: [B.sand, B.water] };
const SKY_Y = 64;
const SAPLING_OF = { [B.oak_leaves]: B.sapling_oak, [B.birch_leaves]: B.sapling_birch, [B.spruce_leaves]: B.sapling_spruce };

export class Game {
  constructor(app, meta) {
    this.app = app;
    this.meta = meta;
    // a Hardcore world whose only life is spent stays a Creative viewer
    this.mode = meta.hardcoreOver ? "creative" : meta.mode || "survival";
    this.difficulty = meta.difficulty || "normal";
    const wt = meta.type;
    this.caveWorld = wt === "normal" || wt === "caves_plus";          // caves, surface details and structures
    this.villagesOn = this.caveWorld && !meta.noStructures;
    this.settings = app.settings;
    this.input = app.input;
    this.sound = app.sound;
    this.hud = app.hud;
    // died in the Fire Realm and quit before respawning: the respawn happens at home
    if (meta.dim === "fire" && meta.player && (meta.player.dead || !(meta.player.health > 0))) { swapDimMeta(meta, "over"); delete meta.arrive; }
    this.dim = meta.dim === "fire" ? "fire" : "over";
    this.fire = this.dim === "fire";
    this.portalT = 0; this.portalLock = false;
    try {
    this.world = new GameWorld(meta, this.settings);
    this.world.game = this;
    this.circuits = new Circuits(this);
    this.loadBlockEntities(meta.blockEntities);
    this.player = new Player(this);
    this.inventory = new Inventory();
    this.entities = new EntityManager(this);
    this.spawner = new MobSpawner(this);
    this.weather = new Weather(this, meta.weather);
    this.interaction = new Interaction(this);
    this.renderer = new Renderer(this);
    this.time = typeof meta.time === "number" ? meta.time : 0.02;
    this.daylight = 1;
    this.clock = 0;
    this.tickAcc = 0;
    this.saveTimer = 0;
    this.shake = 0;
    this.state = "loading";   // loading | playing | screen | dead
    this.cameraMode = 0;
    this.camDist = 4;
    this.loadTime = 0;
    this.parked = Array.isArray(meta.entities) ? meta.entities.slice() : [];
    this.villages = new Map();  // "cx,cz" -> plan | null
    this.cleared = new Set();
    this.columnCache = new Map();
    this.fps = 60; this.fpsAcc = 0; this.fpsFrames = 0;
    this.prepare();
    } catch (e) { this.dispose(); throw e; }
  }

  // generator height + biome of a column (cached)
  column(x, z, needBiome) {
    const k = x * 2097152 + z;   // numeric key: no string per lookup (caves ask for thousands of columns)
    let c = this.columnCache.get(k);
    if (c && c.fromChunk && needBiome) c = null;
    if (!c) {
      const r = this.world.v.terrain(x, z);
      c = { h: r[0], biome: r[1] };
      if (this.columnCache.size >= 32768) {
        let n=0;for (const old of this.columnCache.keys()) { this.columnCache.delete(old);if (++n>=2048) break; }
      }
      this.columnCache.set(k, c);
    }
    return c;
  }

  village(cx, cz) {
    const k = `${cx},${cz}`;
    if (!this.villages.has(k)) this.villages.set(k, villagePlan(cx, cz, this.world.seed, (x, z) => this.column(x, z, true)));
    return this.villages.get(k);
  }

  villagesNear(x, z, radius) {
    const out = [];
    if (!this.villagesOn || this.fire) return out;
    const c0x = Math.floor((x - radius) / VILLAGE_CELL), c1x = Math.floor((x + radius) / VILLAGE_CELL);
    const c0z = Math.floor((z - radius) / VILLAGE_CELL), c1z = Math.floor((z + radius) / VILLAGE_CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      const p = this.village(cx, cz);
      if (p && Math.hypot(p.x - x, p.z - z) < radius) out.push({ key: `${cx},${cz}`, plan: p });
    }
    return out;
  }

  // Village areas near the player: no trees there (registered before their chunks are generated).
  planVillages(x, z) {
    if (!this.villagesOn || this.fire) return;
    const r = (this.settings.renderDistance + 4) * CHUNK;
    const c0x = Math.floor((x - r) / VILLAGE_CELL), c1x = Math.floor((x + r) / VILLAGE_CELL);
    const c0z = Math.floor((z - r) / VILLAGE_CELL), c1z = Math.floor((z + r) / VILLAGE_CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      const k = `${cx},${cz}`;
      if (this.cleared.has(k)) continue;
      this.cleared.add(k);
      const p = this.village(cx, cz);
      if (p) this.world.v.clearArea(p.minX, p.minZ, p.maxX, p.maxZ);
    }
  }

  // Freshly generated chunks: sulfur veins in the stone, then the villages that reach into them.
  // Decoration of one fresh chunk in four steps (one step per frame while playing, so a new chunk never costs a
  // whole frame on the console): 0 caves, 1 settle, 2 ore veins + surface details, 3 villages. Returns true when done.
  decorateStep(cx, cz, step) {
    if (this.fire) { const tf = sys.time(); fireDecor(this.world.v, cx, cz, this.world.seed, mulberry32); slow("fire decor", tf); return true; }
    const type = this.meta.type;
    if (type === "imported") return this.importMod.importedChunk(this, cx, cz);   // Minecraft import: stored bytes, no decoration
    if (type === "flat") { this.flatPreset(cx, cz); return true; }
    if (type === "islands") { this.sulfurVeins(cx, cz); return true; }
    if (!this.caveWorld) return true;
    const t0 = sys.time();
    if (step === 0) { this.carveCaves(cx, cz, 0); slow("carve", t0); return false; }
    if (step === 1) { this.carveCaves(cx, cz, 1); slow("settle", t0); return false; }
    if (step === 2) {
      this.sulfurVeins(cx, cz);
      if ((this.meta.caveGen || 1) >= 2) this.surfaceDecor(cx, cz);
      slow("veins+surface", t0);
      return false;
    }
    // 3: dungeons, mineshafts, buried stations, desert pyramids and igloos (worlds made with this version only)
    if (step === 3) {
      if ((this.meta.structGen | 0) >= 1 && !this.meta.noStructures) stampStructures(this, cx, cz);
      slow("structures", t0);
      return false;
    }
    if (!this.villagesOn) return true;
    const seed = this.world.seed, v = this.world.v, x0 = cx * CHUNK, z0 = cz * CHUNK;
    for (let vz = Math.floor((z0 - 64) / VILLAGE_CELL); vz <= Math.floor((z0 + 80) / VILLAGE_CELL); vz++)
      for (let vx = Math.floor((x0 - 64) / VILLAGE_CELL); vx <= Math.floor((x0 + 80) / VILLAGE_CELL); vx++) {
        const p = this.village(vx, vz);
        if (p) stampVillage(p, seed, x0, z0, (x, y, z, id) => v.set(x, y, z, id), (x, z) => this.column(x, z));
      }
    slow("villages", t0);
    return true;
  }
  // Superflat presets: the generator's classic layers restamped in a fresh chunk (no edit marks: the same every time)
  flatPreset(cx, cz) {
    const pr = FLAT_PRESETS[this.meta.flatPreset];
    if (!pr) return;
    const v = this.world.v, x0 = cx * CHUNK, z0 = cz * CHUNK;
    for (let z = z0; z < z0 + CHUNK; z++) for (let x = x0; x < x0 + CHUNK; x++) {
      v.set(x, 1, z, pr[0]); v.set(x, 2, z, pr[0]);
      // water world: a small grass island at the spawn
      v.set(x, FLAT_Y, z, pr[1] === B.water && Math.abs(x) <= 3 && Math.abs(z) <= 3 ? B.grass : pr[1]);
    }
  }
  decorate(fresh) { for (const [cx, cz] of fresh) for (let st = 0; st < 5; st++) if (this.decorateStep(cx, cz, st)) break; }

  // Tunnels, chambers, surface mouths and deep pools (caves.js) carved as bytes into the fresh chunk.
  carveCaves(cx, cz, phase) {
    const v = this.world.v;
    if (phase === 1) {
      // second frame: settle the carved bytes and hand them back to the world
      const c = this.carving;
      this.carving = null;
      if (!c || c.cx !== cx || c.cz !== cz) return;
      const [wake, settled] = settleChunk(c.data, cx, cz, HEIGHT, Math.max(c.top, SEA_LEVEL) + 10, c.colH);
      if (c.changed || settled) v.setChunk(cx, cz, c.data);
      if (wake.length) this.world.updater.wake(wake);
      return;
    }
    let tq = sys.time();
    const data = v.chunk(cx, cz);
    slow("chunk copy", tq);
    if (!data) return;
    if (!this.caveCache) this.caveCache = new Map();
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    // column heights straight from the fresh chunk bytes (the generator's ground: trees, water and plants skipped);
    // asking the native generator for 256 columns per chunk cost tens of milliseconds on the console
    const colH = new Int16Array(CHUNK * CHUNK);
    let top = 0;
    for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
      let y = HEIGHT - 1, i = lx + lz * CHUNK;
      while (y > 0 && GROUND_SKIP[data[i + y * 256]]) y--;
      colH[i] = y;
      if (y > top) top = y;
      const k = (x0 + lx) * 2097152 + (z0 + lz);
      if (!this.columnCache.has(k)) this.columnCache.set(k, { h: y, biome: -1, fromChunk: true });
    }
    const column = (x, z) => (x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK ? { h: colH[(x - x0) + (z - z0) * CHUNK] } : this.column(x, z));
    const rects = this.villagesNear(x0 + 8, z0 + 8, 120).map(({ plan: p }) => [p.minX - 3, p.minZ - 3, p.maxX + 3, p.maxZ + 3]);
    const avoid = (x, z) => this.villagesNear(x, z, 40).length > 0;
    tq = sys.time();
    const changed = carveChunk(data, cx, cz, HEIGHT, this.world.seed, column, this.meta.caveSpawn, avoid, rects, this.caveCache, this.meta.caveGen || 1);
    slow("carveChunk", tq);
    // settle: no floating specks, sand over voids, plants over holes or liquid walls left by any of the carvers
    this.carving = { cx, cz, data, colH, top, changed };
  }

  // Surface details of version 2 worlds (Minecraft-like variety on top of the native generator): flower fields of one
  // kind, denser forests with bushes, boulders in the taiga and on the peaks, small ponds in flat plains and more
  // grass. Everything stays inside the chunk and comes from the chunk's seed, so a chunk generated again is the same.
  surfaceDecor(cx, cz) {
    const v = this.world.v, x0 = cx * CHUNK, z0 = cz * CHUNK;
    if (this.villagesNear(x0 + 8, z0 + 8, 56).length) return;
    const rnd = mulberry32((Math.imul(cx, 0x3C6EF35F) ^ Math.imul(cz, 0x7F4A7C15) ^ (this.world.seed * 31 + 0xDEC0)) | 0);
    const biome = this.column(x0 + 8, z0 + 8, true).biome;
    const top = (x, z) => v.top(x, z);
    // a free spot on grass: [x, y (ground), z] or null
    const onGrass = (lx, lz) => {
      const x = x0 + lx, z = z0 + lz, y = top(x, z);
      if (y < SEA_LEVEL || y > HEIGHT - 12) return null;
      const g = v.get(x, y, z);
      if (g !== B.grass && g !== B.snowy_grass) return null;
      return [x, y, z];
    };
    const plant = (lx, lz, id) => {
      const p = onGrass(lx, lz);
      if (p && v.get(p[0], p[1] + 1, p[2]) === B.air) v.set(p[0], p[1] + 1, p[2], id);
    };
    const plains = biome === 2, forest = biome === 3, taiga = biome === 5, peaks = biome === 6;
    // flower fields: one kind per patch, as in Minecraft
    const patches = plains ? (rnd() < 0.5 ? 2 : 1) : forest ? (rnd() < 0.4 ? 1 : 0) : 0;
    for (let k = 0; k < patches; k++) {
      const fx = 3 + Math.floor(rnd() * 10), fz = 3 + Math.floor(rnd() * 10), kind = rnd() < 0.5 ? B.dandelion : B.poppy;
      for (let i = 0; i < 14; i++) plant(Math.max(0, Math.min(15, fx + Math.floor((rnd() - 0.5) * 7))), Math.max(0, Math.min(15, fz + Math.floor((rnd() - 0.5) * 7))), kind);
    }
    if (plains || forest) for (let i = 0; i < (plains ? 22 : 10); i++) plant(Math.floor(rnd() * 16), Math.floor(rnd() * 16), B.tall_grass);
    // denser forests: a couple more oak / birch trees and low bushes
    if (forest) {
      const n = 1 + Math.floor(rnd() * 2);
      for (let k = 0; k < n; k++) {
        const p = onGrass(3 + Math.floor(rnd() * 10), 3 + Math.floor(rnd() * 10));
        if (!p) continue;
        let free = true;
        for (let dy = 1; dy <= 6 && free; dy++) if (v.get(p[0], p[1] + dy, p[2]) !== B.air) free = false;
        if (!free) continue;
        for (const [tx, ty, tz, tid, trunk] of treeBlocks(rnd() < 0.3 ? "birch" : "oak", p[0], p[1], p[2], (rnd() * 1e9) | 0)) {
          if (tx < x0 || tz < z0 || tx >= x0 + CHUNK || tz >= z0 + CHUNK || ty >= HEIGHT) continue;
          const cur = v.get(tx, ty, tz);
          if (trunk || cur === B.air || cur === B.tall_grass) v.set(tx, ty, tz, tid);
        }
      }
      const bushes = Math.floor(rnd() * 3);
      for (let k = 0; k < bushes; k++) {
        const p = onGrass(2 + Math.floor(rnd() * 12), 2 + Math.floor(rnd() * 12));
        if (!p) continue;
        const [x, y, z] = p;
        if (v.get(x, y + 1, z) !== B.air && v.get(x, y + 1, z) !== B.tall_grass) continue;
        v.set(x, y + 1, z, B.oak_log);
        for (let dy = 1; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dz * dz + (dy - 1) * (dy - 1) * 2 > 4.5 - rnd()) continue;
          const id = v.get(x + dx, y + dy, z + dz);
          if (id === B.air || id === B.tall_grass) v.set(x + dx, y + dy, z + dz, B.oak_leaves);
        }
      }
    }
    // boulders of cobblestone and stone in the taiga and on the peaks
    if ((taiga && rnd() < 0.3) || (peaks && rnd() < 0.2) || (plains && rnd() < 0.04)) {
      const lx = 3 + Math.floor(rnd() * 10), lz = 3 + Math.floor(rnd() * 10);
      const x = x0 + lx, z = z0 + lz, y = top(x, z);
      if (y >= SEA_LEVEL && y < HEIGHT - 6) {
        const r = 1.3 + rnd() * 0.8;
        for (let dy = -1; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dz * dz + dy * dy * 1.4 > r * r + rnd() * 0.8) continue;
          const id = v.get(x + dx, y + dy, z + dz);
          if (id === B.air || id === B.tall_grass || id === B.snow || blocks[id]?.plant || dy <= 0) v.set(x + dx, y + dy, z + dz, rnd() < 0.7 ? B.cobblestone : B.stone);
        }
      }
    }
    // a small pond in flat plains or forest clearings: water sits level with the ground and is held by it on every side
    if ((plains || forest) && rnd() < 0.09) {
      const cxp = 5 + Math.floor(rnd() * 6), czp = 5 + Math.floor(rnd() * 6), rx = 2 + rnd() * 2, rz = 2 + rnd() * 2;
      const y = top(x0 + cxp, z0 + czp);
      let flat = y >= SEA_LEVEL;
      for (let dz = -4; dz <= 4 && flat; dz++) for (let dx = -4; dx <= 4 && flat; dx++) {
        const lx = cxp + dx, lz = czp + dz;
        if (lx < 0 || lz < 0 || lx > 15 || lz > 15) continue;
        const t = top(x0 + lx, z0 + lz), id = v.get(x0 + lx, t, z0 + lz);
        if (t < y || (t > y && !(blocks[id]?.plant || blocks[id]?.leaves || t - y <= 1)) || isLiquid(id)) flat = false;
      }
      if (flat) {
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
          const d = (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz);
          if (d >= 1) continue;
          const x = x0 + cxp + dx, z = z0 + czp + dz;
          for (let up = 1; up <= 2; up++) { const a = v.get(x, y + up, z); if (a && (blocks[a].plant || a === B.snow)) v.set(x, y + up, z, B.air); }
          v.set(x, y, z, B.water);
          if (d < 0.45) { v.set(x, y - 1, z, B.water); v.set(x, y - 2, z, rnd() < 0.5 ? B.sand : B.gravel); }
          else v.set(x, y - 1, z, B.sand);
        }
      }
    }
  }

  // Two to four small veins of sulfur ore per chunk between y 6 and 48, only inside stone. The same seed always
  // gives the same veins (chunks that were never edited are generated again when they load).
  sulfurVeins(cx, cz) {
    const v = this.world.v, x0 = cx * CHUNK, z0 = cz * CHUNK;
    const rnd = mulberry32((Math.imul(cx, 341873128) ^ Math.imul(cz, 132897987) ^ (this.world.seed * 7 + 0x51F)) | 0);
    const veins = 2 + Math.floor(rnd() * 3);
    for (let n = 0; n < veins; n++) {
      let x = Math.floor(rnd() * 16), y = 6 + Math.floor(rnd() * 42), z = Math.floor(rnd() * 16);
      const size = 3 + Math.floor(rnd() * 5);
      for (let k = 0; k < size; k++) {
        if (v.get(x0 + x, y, z0 + z) === B.stone) v.set(x0 + x, y, z0 + z, B.sulfur_ore);
        const d = Math.floor(rnd() * 6);
        if (d === 0) x = Math.min(15, x + 1); else if (d === 1) x = Math.max(0, x - 1);
        else if (d === 2) z = Math.min(15, z + 1); else if (d === 3) z = Math.max(0, z - 1);
        else if (d === 4) y = Math.min(52, y + 1); else y = Math.max(5, y - 1);
      }
    }
  }

  onChunksLoaded() {
    if (!this.parked.length) return;
    for (let i = this.parked.length - 1; i >= 0; i--) {
      const d = this.parked[i];
      if (!this.world.isLoaded(d.x, d.z)) continue;
      this.parked.splice(i, 1);
      if (d.kind === "mob") this.spawner.spawnSaved(d);
    }
  }

  // ---------- loading ----------
  prepare() {
    const p = this.player, m = this.meta;
    this.fresh = !m.player;
    if (this.fresh) {
      const s = this.findSpawn();
      p.pos.x = s.x; p.pos.y = s.y; p.pos.z = s.z;
      p.spawn = { x: s.x, y: s.y, z: s.z };
      p.yaw = Math.PI * 0.75;
      this.spawnInfo = s;
      if (this.mode === "creative") CREATIVE_HOTBAR.forEach((id, i) => { this.inventory.slots[i] = stack(id, 64); });
    } else {
      p.load(m.player);
      this.inventory.load(m.inventory);
    }
    // the world spawn that guarantees a cave mouth nearby (kept so the caves stay the same in this world)
    if (this.fresh && !m.caveGen) m.caveGen = m.type === "caves_plus" ? 3 : 2;
    // structures (dungeons.js) only in worlds created with them: chunks of older worlds that were never edited are
    // generated again when they load and must stay the same
    if (this.fresh && !m.structGen) m.structGen = 1;
    // a trip through a portal (dimension.js): the arrival point is found once the area is loaded
    this.arrival = m.arrive && typeof m.arrive.x === "number" ? m.arrive : null;
    if (!m.caveSpawn) m.caveSpawn = { x: Math.floor(p.spawn ? p.spawn.x : p.pos.x), z: Math.floor(p.spawn ? p.spawn.z : p.pos.z) };
    this.planVillages(p.pos.x, p.pos.z);
    // the Minecraft import code is loaded only for imported worlds (decoration waits for it)
    if (m.type === "imported" && !this.importMod) import("./import/index.js").then(mod => { this.importMod = mod; }, e => { console.log("import module: " + e); });
  }

  findSpawn() {
    const type = this.meta.type;
    if (type === "flat") return { x: 0.5, y: FLAT_Y + 1, z: 0.5 };
    if (type === "skyblock") return { x: 0.5, y: SKY_Y + 1, z: 0.5 };
    const sea = seaOf(this.meta);
    let best = null;
    if (this.villagesOn)
    for (let r = 0; r <= 3 && !best; r++) for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) {
      if (Math.max(Math.abs(cx), Math.abs(cz)) !== r) continue;
      const p = this.village(cx, cz);
      if (p && (!best || Math.hypot(p.x, p.z) < Math.hypot(best.x, best.z))) best = p;
    }
    if (best) {
      const x = best.x + 3, z = best.z + 6;
      return { x: x + 0.5, y: this.column(x, z).h + 2, z: z + 0.5, village: true };
    }
    for (let r = 0; r < 4096; r += 8) {
      const steps = Math.max(1, Math.round(r / 4));
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
        const c = this.column(x, z, true);
        if (c.h > sea + 1 && (c.biome !== 6 || type === "islands")) return { x: x + 0.5, y: c.h + 1, z: z + 0.5 };
      }
    }
    return { x: 0.5, y: HEIGHT - 10, z: 0.5 };
  }

  // Called every frame while loading; true once the area around the player is meshed.
  loadStep(dt) {
    // warm the sounds heard first (the system decodes a sound file the first time it plays, on the main thread)
    if (!this.warm) this.warm = ["step_grass_1", "step_grass_2", "step_stone_1", "step_stone_2", "step_wood_1", "step_wood_2", "step_sand_1", "step_gravel_1", "dig_gravel_1", "break_gravel_1", "dig_sand_1", "dig_grass_1", "dig_stone_1", "dig_wood_1",
      "break_grass_1", "break_stone_1", "break_wood_1", "place_stone_1", "place_wood_1", "place_grass_1", "pop_1", "click", "loop_wind", "loop_forest"];
    if (this.warm.length && this.sound.raw) { const n = this.warm.shift(); try { const ch = this.sound.raw(`bundle:/sounds/${n}.ogg`, 0.001, 0); if (ch >= 0) audio.stop(ch); } catch (e) { /* missing */ } }
    const p = this.player;
    this.loadTime += dt;
    this.updateWorld();
    const pr = this.world.progress(p.pos.x, p.pos.z, 2);
    this.loadProgress = pr.done / Math.max(1, pr.total) * 0.6 + Math.min(1, pr.meshed / 20) * 0.4;
    // a void world (Skyblock) has almost nothing to mesh
    const ready = (pr.done >= pr.total && (pr.meshed >= 9 || this.meta.type === "skyblock")) || this.loadTime > 25;
    if (!ready) return false;
    if (this.arrival) {
      // wait for the decoration of fresh chunks (cave carving writes whole chunks back) before building a portal
      if (this.decorationQueue && this.decorationQueue.length && this.loadTime < 40) return false;
      const at = arrive(this, { x: Math.floor(this.arrival.x), z: Math.floor(this.arrival.z) });
      p.pos.x = at.x; p.pos.y = at.y; p.pos.z = at.z;
      p.vel.x = p.vel.y = p.vel.z = 0; p.fallDistance = 0;
      this.arrival = null;
      delete this.meta.arrive;
      this.hud.message(TR(this.fire ? "msg.enter_fire_realm" : "msg.enter_overworld"));
    } else if (this.fresh) {
      if (this.meta.type === "skyblock") this.buildSkyIsland();
      this.placeAtSpawn();
      if (this.meta.bonusChest && this.meta.type !== "skyblock") this.placeBonusChest();
    }
    else if (this.world.collides(Math.floor(p.pos.x), Math.floor(p.pos.y + 0.5), Math.floor(p.pos.z))) this.placeAtSpawn(true);
    this.state = "playing";
    const t = this.meta.type;
    if (this.spawnInfo && this.spawnInfo.village) this.hud.message(TR("msg.spawn_village"));
    else if (this.fresh) this.hud.message(TR(this.mode === "creative" ? "msg.creative_hint" : "msg.survival_hint"));
    void t;
    return true;
  }

  placeAtSpawn(keepXZ = false) {
    const w = this.world, p = this.player;
    const bx = Math.floor(keepXZ ? p.pos.x : p.spawn.x), bz = Math.floor(keepXZ ? p.pos.z : p.spawn.z);
    for (let r = 0; r <= 10; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = bx + dx, z = bz + dz;
      const y = w.topY(x, z);
      if (y < 0) continue;
      const top = w.getBlock(x, y, z);
      if (isLiquid(top) || blocks[top].leaves || blocks[top].log || top === B.cactus || blocks[top].door || blocks[top].model === "fence") continue;
      p.pos.x = x + 0.5; p.pos.y = y + 1; p.pos.z = z + 0.5;
      if (!keepXZ) p.spawn = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      return;
    }
  }

  // Skyblock: the starter island in the void at the spawn (5x5 dirt with a grass top, an arm with an oak tree, a chest)
  buildSkyIsland() {
    const w = this.world, y = SKY_Y, put = (x, yy, z, id) => w.setBlock(x, yy, z, id, { update: false });
    for (let z = -2; z <= 2; z++) for (let x = -2; x <= 5; x++) {
      if (x > 2 && Math.abs(z) > 1) continue;
      put(x, y - 2, z, B.dirt); put(x, y - 1, z, B.dirt); put(x, y, z, B.grass);
    }
    put(0, y - 3, 0, B.sand);
    for (let ly = y + 3; ly <= y + 5; ly++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const r = ly === y + 5 ? 1 : 2;
      if (Math.abs(dx) > r || Math.abs(dz) > r || (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2)) continue;
      put(4 + dx, ly, dz, B.oak_leaves);
    }
    for (let ly = y + 1; ly <= y + 4; ly++) put(4, ly, 0, B.oak_log);
    this.starterChest(-2, y + 1, 2, SKY_CHEST);
  }
  // the bonus chest: on open ground a few blocks from the spawn, with torches beside it
  placeBonusChest() {
    const w = this.world, p = this.player, bx = Math.floor(p.pos.x), bz = Math.floor(p.pos.z);
    const spots = [[2, 0], [0, 2], [-2, 0], [0, -2], [3, 2], [-3, -2], [2, -3], [-2, 3]];
    for (const [dx, dz] of spots) {
      const x = bx + dx, z = bz + dz, y = w.topY(x, z);
      if (y < 1 || y >= HEIGHT - 3) continue;
      const top = w.getBlock(x, y, z);
      if (!blocks[top].solid || isLiquid(top) || blocks[top].leaves || w.getBlock(x, y + 1, z) !== 0) continue;
      this.starterChest(x, y + 1, z, BONUS_CHEST);
      for (const [tx, tz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ty = w.topY(x + tx, z + tz);
        if (ty === y && w.getBlock(x + tx, y + 1, z + tz) === 0) w.setBlock(x + tx, y + 1, z + tz, B.torch);
      }
      return;
    }
  }
  starterChest(x, y, z, items) {
    this.world.setBlock(x, y, z, B.chest);
    const be = newChest();
    let i = 0;
    for (const [id, n] of items) if (typeof id === "number" && id > 0) be.slots[i++] = stack(id, n);
    this.world.setBlockEntity(x, y, z, be);
  }

  // ---------- screens ----------
  openScreen(kind, be) {
    if (this.state !== "playing") return;
    this.state = "screen";
    this.stopRumble();
    this.interaction.reset();
    this.app.invui.open(kind, be);
  }
  closeScreen() {
    if (this.state !== "screen") return;
    this.app.invui.close();
    this.state = "playing";
  }
  openBlockScreen(kind, x, y, z) {
    if (kind === "crafting") return this.openScreen("crafting");
    let be = this.world.getBlockEntity(x, y, z);
    if (!be) {
      be = kind === "furnace" ? newFurnace() : newChest();
      if (kind === "chest") this.fillLoot(be, x, y, z);
      this.world.setBlockEntity(x, y, z, be);
    }
    if (kind === "chest") this.sound.play("door_open", { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: 0.6 });
    this.openScreen(kind, be);
  }
  fillLoot(be, x, y, z) {
    if (!this.caveWorld && this.meta.type !== "islands") return;
    const rnd = mulberry32((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ this.meta.seed) | 0);
    for (const [id, a, b, chance] of LOOT) {
      if (rnd() >= chance) continue;
      const free = be.slots.map((s, i) => (s ? -1 : i)).filter(i => i >= 0);
      if (!free.length) break;
      be.slots[free[(rnd() * free.length) | 0]] = stack(id, a + Math.floor(rnd() * (b - a + 1)));
    }
  }
  toggleMode() {
    if (this.meta.hardcore) return;   // Hardcore: no switching (and Creative for good once the life is spent)
    this.mode = this.mode === "creative" ? "survival" : "creative";
    this.meta.mode = this.mode;
    if (this.mode === "survival") this.player.flying = false;
    this.hud.message(TR(this.mode === "creative" ? "msg.mode_creative" : "msg.mode_survival"));
  }
  cycleCamera() { this.cameraMode = (this.cameraMode + 1) % 3; }
  // time of day for builders (Creative pause menu): 0 morning, 1 day, 2 evening, 3 night
  dayPhase() { const t = this.time % 1; return t < 0.15 || t >= 0.97 ? 0 : t < 0.42 ? 1 : t < 0.55 ? 2 : 3; }
  nextDayPhase() {
    let t = Math.floor(this.time) + [0.25, 0.47, 0.75, 1.02][this.dayPhase()];
    if (t <= this.time) t += 1;
    this.time = t;
    this.hud.message(`${TR("ui.time")}: ${TR("time." + this.dayPhase())}`);
  }
  // Rumble: short pulses only. Every pulse is at most RUMBLE_MAX_MS long (the system stops pulses up to 200 ms by
  // itself), at most one starts per RUMBLE_GAP seconds, and a watchdog sends an explicit stop shortly after each
  // pulse, so a motor can never be left running (pause, menus, death, quit and close stop it too).
  rumble(strength, ms) {
    if (!this.settings.rumble || this.state === "loading") return;
    const now = this.clock;
    if (now - (this.rumbleAt ?? -1) < RUMBLE_GAP) return;
    this.rumbleAt = now;
    this.rumbleStop = RUMBLE_WATCHDOG;
    const s = Math.max(0, Math.min(1, strength)), d = Math.max(16, Math.min(RUMBLE_MAX_MS, ms | 0));
    try { sys.vibrate(s, d); } catch (e) { /* no rumble */ }
  }
  stopRumble() {
    this.rumbleStop = 0;
    try { sys.vibrate(0, 0); } catch (e) { /* no rumble */ }
  }
  rumbleWatch(dt) {
    if (!(this.rumbleStop > 0)) return;
    this.rumbleStop -= dt;
    if (this.rumbleStop <= 0) this.stopRumble();
  }

  // ---------- beds ----------
  trySleep(x, y, z) {
    const p = this.player, w = this.world;
    if (this.fire) { this.hud.message(TR("msg.fire_no_sleep")); return; }
    const def = blocks[w.getBlock(x, y, z)];
    if (!def.bed) return;
    let hx = x, hz = z;
    if (!def.bed.head) { const [dx, dz] = DIR4[def.bed.facing]; hx += dx; hz += dz; }
    if (!p.bed || p.bed.x !== hx || p.bed.y !== y || p.bed.z !== hz) { p.bed = { x: hx, y, z: hz }; this.hud.message(TR("msg.spawn_set")); }
    const t = this.time % 1;
    if (!(t > 0.53 && t < 0.97) && this.weather.state !== "thunder") { this.hud.message(TR("msg.sleep_night")); return; }
    if (Math.hypot(p.pos.x - x - 0.5, p.pos.z - z - 0.5) > 3.5) { this.hud.message(TR("msg.bed_far")); return; }
    if (this.entities.nearest({ x: x + 0.5, y, z: z + 0.5 }, 8, e => e instanceof Mob && e.def.hostile && e.death < 0)) { this.hud.message(TR("msg.bed_monsters")); return; }
    p.sleeping = { x: hx, y, z: hz, t: 0, facing: def.bed.facing };
    p.vel.x = p.vel.y = p.vel.z = 0;
    this.interaction.reset();
    this.sound.play("sleep");
  }
  updateSleep() {
    const s = this.player.sleeping;
    if (!s) { this.hud.sleep = 0; return; }
    this.hud.sleep = Math.min(1, s.t / 2.5);
    if (s.t >= 2.8) {
      this.time = Math.floor(this.time) + 1.005;
      if (this.weather.state !== "clear") this.weather.set("clear");
      this.wakeUp();
      this.hud.message(TR("msg.good_morning"));
    }
  }
  wakeUp() {
    const p = this.player, s = p.sleeping;
    if (!s) return;
    p.sleeping = null;
    this.hud.sleep = 0;
    const w = this.world;
    for (const [dx, dz] of [[0, 0], ...DIR4, [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = s.x + dx, z = s.z + dz;
      for (const y of [s.y, s.y + 1]) {
        if (!w.collides(x, y, z) && !w.collides(x, y + 1, z)) {
          p.pos.x = x + 0.5; p.pos.z = z + 0.5;
          p.pos.y = y + (blocks[w.getBlock(x, y, z)].bed ? 0.5625 : 0);
          return;
        }
      }
    }
  }

  onPlayerDeath(cause) {
    this.state = "dead";
    // Hardcore: one life; the world becomes a Creative viewer (saved at once so quitting cannot undo it)
    if (this.meta.hardcore && !this.meta.hardcoreOver) { this.meta.hardcoreOver = true; try { this.save(); } catch (e) { /* saved later */ } }
    this.interaction.reset();
    if (this.player.sleeping) this.wakeUp();
    if (this.app.invui.isOpen) this.app.invui.close();
    const p = this.player;
    for (let i = 0; i < this.inventory.slots.length; i++) {
      const s = this.inventory.slots[i];
      if (!s) continue;
      const a = Math.random() * Math.PI * 2, v = Math.random() * 3;
      this.entities.spawnItem(p.pos.x, p.pos.y + 1, p.pos.z, s, { x: Math.cos(a) * v, y: 3 + Math.random() * 2, z: Math.sin(a) * v });
      this.inventory.slots[i] = null;
    }
    this.inventory.changed();
    this.deathMessage = TR("death." + cause);
    this.rumbleAt = -1;
    this.rumble(1, 90);
  }
  respawn() {
    // the spawn point and the bed are in the overworld: go home (player.load respawns there)
    if (this.fire) { this.switchDimension(true); return; }
    this.player.respawn();
    this.state = "playing";
  }

  // Saves this dimension and asks main.js to start the other one (A.startGame after this frame).
  switchDimension(respawn = false) {
    if (this.switchTo) return;
    const m = this.meta, p = this.player;
    const to = this.fire ? "over" : "fire", k = this.fire ? 8 : 1 / 8;
    this.save();
    swapDimMeta(m, to);
    if (!respawn) {
      const x = Math.floor(p.pos.x * k), z = Math.floor(p.pos.z * k);
      m.arrive = { x, z };
      if (m.player) { m.player.pos = [x + 0.5, 120, z + 0.5]; m.player.fire = 0; }
    } else {
      // respawn at home: the bed (or the world spawn), as player.respawn would do there
      delete m.arrive;
      const d = m.player;
      if (d) {
        const b = Array.isArray(d.bed) ? d.bed : null, sp = Array.isArray(d.spawn) ? d.spawn : [0.5, 80, 0.5];
        d.pos = b ? [b[0] + 0.5, b[1] + 0.6, b[2] + 0.5] : sp.slice();
        d.dead = false; d.health = 20; d.food = 20; d.saturation = 5; d.exhaustion = 0; d.fire = 0; d.flying = false;
      }
    }
    try { saveWorld(m); } catch (e) { console.log("dimension save failed: " + e); }
    this.switchTo = m;
  }

  // ---------- world helpers used by entities / interaction ----------
  lightLevels(x, y, z) {
    const l = this.world.getLight(Math.floor(x), Math.floor(y), Math.floor(z));
    return [(l >> 4) / 15, (l & 15) / 15];
  }
  breakBlock(x, y, z, { drops = true, quiet = false, byPlayer = false } = {}) {
    const w = this.world;
    const id = w.getBlock(x, y, z);
    if (!id) return;
    const def = blocks[id];
    let be = w.removeBlockEntity(x, y, z);
    if (!be && def.use === "chest" && drops) { be = newChest(); this.fillLoot(be, x, y, z); }
    if (be) for (const s of be.slots) if (s) this.entities.spawnItem(x + 0.5, y + 0.5, z + 0.5, s);
    const melt = id === B.ice && byPlayer && !this.player.creative && !isLiquid(w.getBlock(x, y - 1, z)) && w.getBlock(x, y - 1, z) !== B.air;
    w.setBlock(x, y, z, melt ? B.water : B.air);
    if (!quiet) {
      this.sound.play(`break:${def.sound}`, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      this.renderer.particles.blockBreak(x, y, z, def);
      if (byPlayer) this.rumble(0.25, 30);
    }
    if (drops) this.spawnBlockDrops(x, y, z, id);
  }
  spawnBlockDrops(x, y, z, id) {
    const def = blocks[id];
    const drop1 = (item, n = 1) => { if (item && n > 0 && itemDef(item)) this.entities.spawnItem(x + 0.5, y + 0.3, z + 0.5, stack(item, n)); };
    if (def.leaves) {
      if (Math.random() < 0.05) drop1(SAPLING_OF[id]);
      else if (id === B.oak_leaves && Math.random() < 0.015) drop1(I.apple);
      return;
    }
    if (def.crop !== undefined) {
      if (def.crop === 3) { drop1(I.wheat); drop1(I.wheat_seeds, Math.floor(Math.random() * 4)); }
      else drop1(I.wheat_seeds);
      return;
    }
    if (id === B.tall_grass) { if (Math.random() < 0.125) drop1(I.wheat_seeds); return; }
    if (id === B.gravel && Math.random() < 0.1) { drop1(I.flint); return; }
    // experience for ores that drop items directly, as in Minecraft (coal 0-2, diamond 3-7, sulfur 1-3)
    const xp = id === B.coal_ore ? Math.floor(Math.random() * 3) : id === B.diamond_ore ? 3 + Math.floor(Math.random() * 5) : id === B.sulfur_ore ? 1 + Math.floor(Math.random() * 3) : 0;
    if (xp && this.player.addXp && !this.player.creative) this.player.addXp(xp);
    const [lo, hi] = def.dropCount || [1, 1];
    drop1(def.drop, lo + Math.floor(Math.random() * (hi - lo + 1)));
  }
  throwStack(s) {
    if (!s || s.count <= 0) return;
    const p = this.player, d = p.lookDir();
    const e = this.entities.spawnItem(p.pos.x + d.x * 0.3, p.eyeY - 0.3, p.pos.z + d.z * 0.3, s, { x: d.x * 5 + p.vel.x, y: d.y * 5 + 2, z: d.z * 5 + p.vel.z });
    e.pickupDelay = 1.5;
  }

  // ---------- ticks ----------
  tick() {
    this.world.updater.tick();
    this.world.updater.ambientTicks(this.player.pos.x, this.player.pos.z);
    this.circuits.tick();
    for (const [key, be] of this.world.blockEntities) if (be.type === "furnace") this.tickFurnace(key, be);
  }
  tickFurnace(key, be) {
    const [x, y, z] = key.split(",").map(Number);
    const w = this.world;
    if (!w.isLoaded(x, z)) return;
    const [inp, fuel, out] = be.slots;
    const res = inp ? smeltResult(inp.id) : null;
    const canSmelt = res !== null && (!out || (out.id === res && out.count < maxStack(res)));
    if (be.burn > 0) be.burn = Math.max(0, be.burn - TICK);
    if (be.burn <= 0 && canSmelt && fuel && fuelSeconds(fuel.id) > 0) {
      be.burn = be.burnMax = fuelSeconds(fuel.id);
      if (fuel.id === I.lava_bucket) be.slots[1] = stack(I.bucket, 1);
      else { fuel.count--; if (fuel.count <= 0) be.slots[1] = null; }
    }
    if (be.burn > 0 && canSmelt) {
      be.cook += TICK;
      if (be.cook >= SMELT_SECONDS) {
        be.cook = 0;
        inp.count--;
        if (inp.count <= 0) be.slots[0] = null;
        if (out) out.count++; else be.slots[2] = stack(res, 1);
      }
    } else if (be.cook > 0) be.cook = Math.max(0, be.cook - TICK * 2);
    const id = w.getBlock(x, y, z);
    const def = blocks[id];
    if (def.use === "furnace") {
      const want = (be.burn > 0 ? B.furnace_lit : B.furnace) + def.facing;
      if (want !== id) w.setBlock(x, y, z, want, { update: false });
    }
  }

  // Ambient block effects near the player: flames on fire and torches, lava pops, fire crackle.
  displayTick(dt) {
    const w = this.world, p = this.player, part = this.renderer.particles;
    this.fireSoundT = (this.fireSoundT || 0) - dt;
    this.lavaSoundT = (this.lavaSoundT || 0) - dt;
    const bx = Math.floor(p.pos.x), by = Math.floor(p.pos.y), bz = Math.floor(p.pos.z);
    for (let i = 0; i < 48; i++) {
      const x = bx + ((Math.random() * 25) | 0) - 12, y = by + ((Math.random() * 17) | 0) - 8, z = bz + ((Math.random() * 25) | 0) - 12;
      const id = w.getBlock(x, y, z);
      if (!id) continue;
      if (id === B.fire) {
        part.flame(x + Math.random(), y + Math.random() * 0.7, z + Math.random());
        if (Math.random() < 0.4) part.smoke(x + 0.5, y + 0.9, z + 0.5, 1);
        if (this.fireSoundT <= 0) { this.fireSoundT = 0.4 + Math.random() * 0.8; this.sound.play("fire", { x: x + 0.5, y: y + 0.5, z: z + 0.5 }); }
      } else if (id === B.torch || (id >= B.wall_torch_0 && id <= B.wall_torch_3)) {
        const a = blocks[id].attach;
        const [ax, az] = a === undefined ? [0, 0] : DIR4[a];
        part.flame(x + 0.5 + ax * 0.06, y + (a === undefined ? 0.7 : 0.87), z + 0.5 + az * 0.06);
      } else if (id === B.lava) {
        if (w.getBlock(x, y + 1, z) === B.air && Math.random() < 0.06) {
          part.lavaPop(x + Math.random(), y + 1, z + Math.random());
          if (this.lavaSoundT <= 0) { this.lavaSoundT = 1 + Math.random() * 3; this.sound.play("lava", { x: x + 0.5, y: y + 1, z: z + 0.5, volume: 0.6 }); }
        }
      } else if (id >= B.furnace_lit && id <= B.furnace_lit_3) {
        const [fx, fz] = DIR4[blocks[id].facing];
        const sx = (Math.random() - 0.5) * 0.5;
        part.flame(x + 0.5 + fx * 0.52 + (fz ? sx : 0), y + 0.15 + Math.random() * 0.35, z + 0.5 + fz * 0.52 + (fx ? sx : 0));
      }
    }
  }

  updateWorld() {
    const p = this.player;
    // Keep native FRESH chunks uncommitted until their JS decoration completes.
    // Do not call v.update again while this queue is nonempty: the next native
    // update marks all previous FRESH chunks ready for meshing/persistence.
    if (!this.decorationQueue || this.decorationQueue.length===0) {
      const cx=Math.floor(p.pos.x/CHUNK),cz=Math.floor(p.pos.z/CHUNK);
      const key=`${cx},${cz},${this.world.renderDistance}`;
      if (this.plannedAt!==key) { this.planVillages(p.pos.x,p.pos.z);this.plannedAt=key; }
      this.decorationQueue=this.world.update(p.pos.x,p.pos.z).slice();
    }
    // decorate as many fresh chunks as fit in ~5 ms (at least one per frame)
    const t0 = sys.time();
    while (this.decorationQueue.length) {
      const [cx, cz] = this.decorationQueue[0];
      if (this.meta.type === "imported" && !this.importMod) break;   // import module still loading
      if (this.decorateStep(cx, cz, this.decorStep | 0)) { this.decorationQueue.shift(); this.decorStep = 0; }
      else this.decorStep = (this.decorStep | 0) + 1;
      if (sys.time() - t0 > (this.state === "loading" ? 0.04 : 0.009)) break;
    }
  }

  // ---------- frame ----------
  frame(dt) {
    const input = this.input, p = this.player;
    this.clock += dt;
    this.rumbleWatch(dt);
    this.fpsAcc += this.app.frameSeconds || dt; this.fpsFrames++;
    if (this.fpsAcc >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsAcc); this.fpsAcc = 0; this.fpsFrames = 0; }
    if (this.state === "playing" && this.clock > 20) {
      this.slowT = this.fps < 28 ? (this.slowT || 0) + dt : 0;
      const s = this.settings;
      if (this.slowT > 6 && (s.msaa > 0 || s.godRays > 1 || s.particles > 1)) {
        // first the costly effects (anti-aliasing, high god rays, many particles), then the view distance
        this.slowT = 0;
        if (s.msaa > 0) s.msaa = 0; else if (s.godRays > 1) s.godRays = 1; else s.particles = 1;
        this.app.saveSettings();
      } else if (this.slowT > 12 && this.settings.renderDistance > 3) {
        this.slowT = 0;
        this.settings.renderDistance--;
        this.world.renderDistance = this.settings.renderDistance;
        this.app.saveSettings();
        this.hud.message(TR("msg.view_lowered", this.settings.renderDistance));
      }
    }
    // memory guard: drop caches when the script heap fills up, then shrink the view before it runs out
    this.memT = (this.memT || 0) + dt;
    if (this.memT >= 2) {
      this.memT = 0;
      const use = this.app.memUse ? this.app.memUse() : 0;
      if (use > 0.8) { this.columnCache.clear(); if (this.caveCache) this.caveCache.clear(); }
      if (use > 0.9 && this.settings.renderDistance > 3) {
        this.settings.renderDistance--;
        this.world.renderDistance = this.settings.renderDistance;
        this.hud.message(TR("msg.low_memory_view", this.settings.renderDistance));
      }
    }
    this.perfT = (this.perfT || 0) + dt;
    if (this.perfT >= 5 && this.state !== "loading" && (this.clock < 90 || this.hud.debug)) {
      this.perfT = 0;
      const s = this.world.v.stats();
      console.log(`perf fps=${this.fps} rd=${this.settings.renderDistance} chunks=${s.chunks} meshed=${s.meshed} visible=${s.visible} quads=${s.quads} draws=${s.drawCalls} gen=${s.genMs.toFixed(1)}ms mesh=${s.meshMs.toFixed(1)}ms entities=${this.entities.list.length} pbr=${this.renderer.pbr} rays=${this.renderer.fx.beams} shadow=${this.renderer.shadows.mesh ? 1 : 0} exp=${this.renderer.exposure.toFixed(2)}`);
    }
    if (this.state === "loading") { this.loadStep(dt); this.updateEnv(dt); this.updateCamera(dt); return; }

    if (this.state === "playing") {
      const k = input.hotbarKey();
      if (k >= 0) { this.inventory.selected = k; this.inventory.changed(); }
      const d = input.hotbarDelta();
      if (d) { this.inventory.selected = (this.inventory.selected + d + 9) % 9; this.inventory.changed(); this.hud.showItemName(); }
      if (input.inventoryPressed()) this.openScreen(this.mode === "creative" ? "creative" : "inventory");
      if (input.keyPressed("f3")) this.hud.debug = !this.hud.debug;
      if (input.keyPressed("f1")) this.hud.hidden = !this.hud.hidden;
      if (input.keyPressed("t") && this.mode === "creative") this.nextDayPhase();
      // photo helper (keyboard): F7 turns the view towards the sun (just below it, so the land stays in the picture)
      if (input.keyPressed("f7") && this.renderer.env) {
        const d = this.renderer.env.sunDir, l = Math.hypot(d[0], d[1], d[2]) || 1;
        p.yaw = Math.atan2(-d[0], -d[2]);
        p.pitch = Math.max(-0.2, Math.asin(d[1] / l) - 0.12);
      }
      if (input.cameraPressed()) this.cycleCamera();
      if (p.sleeping && (input.sneakHeld() || input.jumpPressed())) this.wakeUp();
      if (this.state === "playing") {
        p.update(dt, input, this.settings);
        this.interaction.update(dt, input);
      }
    } else if (this.state === "screen") {
      this.app.invui.update(dt);
    }

    this.time += dt / DAY_SECONDS;
    this.tickAcc = Math.min(this.tickAcc + dt, TICK * 6);
    let t0 = sys.time();
    while (this.tickAcc >= TICK) { this.tick(); this.tickAcc -= TICK; }
    slow("ticks", t0); t0 = sys.time();
    this.entities.update(dt);
    slow("entities", t0); t0 = sys.time();
    this.spawner.update(dt);
    slow("spawner", t0); t0 = sys.time();
    if (!this.fire) this.weather.update(dt);
    else {
      // no weather in the Fire Realm (a plasma blast's flash still fades)
      const w = this.weather;
      w.rain = 0; w.thunder = 0; w.flash = Math.max(0, (w.flash || 0) - dt * 2);
      this.world.updater.raining = false;
      if (!this.rainOff) { this.rainOff = true; try { this.sound.rain(false); } catch (e) { /* no sound */ } }
    }
    if (this.state === "playing") updatePortal(this, dt);
    this.updateSleep();
    this.displayTick(dt);
    slow("display", t0);
    this.renderer.particles.update(dt, this.world);
    if (this.renderer.hand.swingT < 1) this.renderer.hand.swingT = Math.min(1, this.renderer.hand.swingT + dt * 3.3);
    if (this.state !== "dead") {
      this.saveTimer += dt;
      if (this.saveTimer >= AUTOSAVE_SECONDS) { this.saveTimer = 0; this.save(); }
    }
    t0 = sys.time();
    this.updateWorld();
    slow("world", t0); t0 = sys.time();
    this.onChunksLoaded();
    this.updateEnv(dt);
    this.updateCamera(dt);
    this.sound.setListener(p.pos.x, p.eyeY, p.pos.z);
    this.sound.update(dt, this.state === "playing");
    slow("sound", t0);
  }

  updateEnv() {
    const p = this.player, w = this.weather;
    const eyeBlock = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.eyeY), Math.floor(p.pos.z));
    this.renderer.updateEnvironment(this.time % 1, {
      renderDistance: this.settings.renderDistance, fogDist: this.settings.fogDist, underwater: isWater(eyeBlock), inLava: isLava(eyeBlock),
      rain: this.fire ? 0 : w.rain, thunder: this.fire ? 0 : w.thunder, flash: w.flash, fire: this.fire,
    });
    this.daylight = this.renderer.daylight;
  }

  // First person, or a third-person camera that backs off from walls.
  updateCamera(dt) {
    const p = this.player, cam = this.renderer.cam, s = this.settings;
    this.shake = Math.max(0, this.shake - dt * 1.5);
    let yaw = p.yaw, pitch = p.pitch;
    let roll = p.dead ? 0.5 : p.hurtTime > 0 ? p.hurtTilt * Math.sin((p.hurtTime / 0.35) * Math.PI) * 0.07 : 0;
    let x = p.pos.x, y = p.dead ? p.pos.y + 0.3 : p.eyeY, z = p.pos.z;
    if (p.sleeping) { const sl = p.sleeping; x = sl.x + 0.5; y = sl.y + 0.55; z = sl.z + 0.5; pitch = 0.7; }
    const mode = p.dead || p.sleeping ? 0 : this.cameraMode;
    if (mode > 0) {
      const cp = Math.cos(pitch), sgn = mode === 1 ? 1 : -1;
      const dx = Math.sin(yaw) * cp * sgn, dy = -Math.sin(pitch) * sgn, dz = Math.cos(yaw) * cp * sgn;
      const hit = raycastBlocks(this.world, x, y, z, dx, dy, dz, 4.3);
      const want = hit ? Math.max(0.5, hit.dist - 0.3) : 4;
      this.camDist = want < this.camDist ? want : this.camDist + (want - this.camDist) * Math.min(1, dt * 3);
      x += dx * this.camDist; y += dy * this.camDist; z += dz * this.camDist;
      if (mode === 2) { yaw += Math.PI; pitch = -pitch; }
    } else this.camDist = 4;
    if (mode === 0 && s.viewBobbing && p.bobAmount > 0.01) {
      const wb = p.walkDist * Math.PI * 0.62;
      const b = p.bobAmount;
      y += -Math.abs(Math.cos(wb)) * 0.07 * b;
      x += Math.cos(yaw) * Math.sin(wb) * 0.04 * b;
      z += -Math.sin(yaw) * Math.sin(wb) * 0.04 * b;
      roll += Math.sin(wb) * 0.008 * b;
    }
    if (this.shake > 0) { x += (Math.random() - 0.5) * this.shake * 0.3; y += (Math.random() - 0.5) * this.shake * 0.3; }
    cam.x = x; cam.y = y; cam.z = z; cam.yaw = yaw; cam.pitch = pitch; cam.roll = roll;
    cam.fov = s.fov * p.fov * (p.sprinting ? 1.0 : 1) * (this.input && this.state === "playing" ? 1 : 1);
  }

  // ---------- persistence ----------
  loadBlockEntities(obj) {
    if (!obj) return;
    for (const [k, v] of Object.entries(obj)) {
      if (!v || !v.type) continue;
      const size = v.type === "furnace" ? 3 : 27;
      this.world.blockEntities.set(k, { ...v, slots: deserializeStacks(v.slots, size) });
    }
  }
  serializeBlockEntities() {
    const out = {};
    for (const [k, v] of this.world.blockEntities) out[k] = { ...v, slots: serializeStacks(v.slots) };
    return out;
  }
  serializeEntities() {
    const list = this.parked.slice();
    for (const e of this.entities.list) if (e instanceof Mob && !e.dead && e.death < 0 && e.persistent) list.push(e.toJSON());
    return list;
  }
  save() {
    // after switchDimension the meta already belongs to the other dimension (saved there): never overwrite it
    if (this.switchTo) return 0;
    const m = this.meta;
    m.time = this.time;
    m.mode = this.mode;
    m.lastPlayed = Date.now();
    m.player = this.player.toJSON();
    m.inventory = this.inventory.toJSON();
    m.blockEntities = this.serializeBlockEntities();
    m.entities = this.serializeEntities();
    m.weather = this.weather.toJSON();
    const n = this.world.save();
    saveWorld(m);
    if (this.player.adv.size !== this.advSaved) { this.advSaved = this.player.adv.size; recordAdvancements(this.player.adv); }
    return n;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    try { this.stopRumble(); } catch (e) { /* incomplete constructor */ }
    try { this.sound.rain(false); this.sound.stopMusic(); }
    finally { try { if (this.renderer) this.renderer.dispose(); }
      finally { if (this.world) this.world.dispose(); } }
  }
}
