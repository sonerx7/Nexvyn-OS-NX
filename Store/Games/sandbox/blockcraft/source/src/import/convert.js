// Minecraft Java chunk NBT -> BlockCraft chunk bytes (16x16x128, index x + z*16 + y*256).
// Formats: 1.18+ ("sections" / block_states), 1.13-1.17 (Level.Sections / Palette + BlockStates, packed longs that
// straddle before DataVersion 2527 (1.16) and do not after), pre-1.13 numeric ids (Blocks / Data, common blocks only).
// Heights: our y = Minecraft y - Y_SHIFT, so Minecraft sea level 63 lands on ours 62; Minecraft y 1..128 is kept,
// anything below or above is cut, and our y 0 is bedrock. Biomes, entities and block entities are not imported.
import { B, waterId, lavaId } from "../registry.js";

export const Y_SHIFT = 1;
const H = 128, SIZE = 16 * 16 * H;
const FACE = { south: 0, west: 1, north: 2, east: 3 };   // our facing: 0:+z 1:-x 2:-z 3:+x
const face = (p) => FACE[p && p.facing] ?? 0;
const k = (key) => B[key] ?? B.stone;

const WOOL = { white: "wool", black: "wool_black", red: "wool_red", blue: "wool_blue", yellow: "wool_yellow", green: "wool_green",
  orange: "wool_orange", gray: "wool_gray", light_blue: "wool_light_blue", purple: "wool_purple", light_gray: "wool_gray",
  pink: "wool_red", magenta: "wool_purple", lime: "wool_green", cyan: "wool_light_blue", brown: "wool_orange" };
const COLORS = Object.keys(WOOL).sort((a, b) => b.length - a.length);   // "light_blue" before "blue"

const EXACT = {
  air: "air", cave_air: "air", void_air: "air", stone: "stone", granite: "stone", diorite: "stone", andesite: "stone",
  polished_granite: "stone", polished_diorite: "stone", polished_andesite: "stone", deepslate: "stone", tuff: "stone",
  calcite: "stone", smooth_stone: "stone", dripstone_block: "stone", infested_stone: "stone", basalt: "stone",
  blackstone: "stone", netherrack: "stone", end_stone: "sandstone", cobblestone: "cobblestone",
  mossy_cobblestone: "cobblestone", cobbled_deepslate: "cobblestone", infested_cobblestone: "cobblestone",
  grass_block: "grass", dirt: "dirt", coarse_dirt: "dirt", rooted_dirt: "dirt", podzol: "dirt", mycelium: "dirt",
  mud: "dirt", packed_mud: "dirt", moss_block: "grass", dirt_path: "grass_path", grass_path: "grass_path",
  farmland: "farmland", sand: "sand", red_sand: "sand", suspicious_sand: "sand", gravel: "gravel",
  suspicious_gravel: "gravel", clay: "gravel", bedrock: "bedrock", glass: "glass", tinted_glass: "glass",
  crafting_table: "crafting_table", bookshelf: "bookshelf", chiseled_bookshelf: "bookshelf", tnt: "tnt",
  obsidian: "obsidian", crying_obsidian: "obsidian", iron_block: "iron_block", gold_block: "gold_block",
  diamond_block: "diamond_block", coal_block: "coal_block", hay_block: "hay_bale", bricks: "bricks", mud_bricks: "bricks",
  terracotta: "bricks", ice: "ice", packed_ice: "ice", blue_ice: "ice", frosted_ice: "ice", snow_block: "snow",
  powder_snow: "snow", cactus: "cactus", glowstone: "lamp", sea_lantern: "lamp", shroomlight: "lamp",
  redstone_lamp: "lamp", froglight: "lamp", jack_o_lantern: "lamp", pumpkin: "wool_orange", carved_pumpkin: "wool_orange",
  melon: "wool_green", dead_bush: "dead_bush", dandelion: "dandelion", sunflower: "dandelion", poppy: "poppy",
  short_grass: "tall_grass", grass: "tall_grass", fern: "tall_grass", tall_grass: "tall_grass", large_fern: "tall_grass",
  oak_sapling: "sapling_oak", birch_sapling: "sapling_birch", spruce_sapling: "sapling_spruce",
  crimson_stem: "oak_log", warped_stem: "oak_log", nether_wart_block: "wool_red", warped_wart_block: "wool_light_blue",
  quartz_block: "concrete", smooth_quartz: "concrete", barrier: "barrier", fire: "fire", soul_fire: "fire",
  seagrass: "water", tall_seagrass: "water", kelp: "water", kelp_plant: "water", bubble_column: "water",
  sugar_cane: "air", snow: "air", vine: "air", lily_pad: "air", cobweb: "air", iron_bars: "air", chain: "air",
  ender_chest: "chest", trapped_chest: "chest", barrel: "chest",
};

// substrings of blocks that are thin, see-through or decorative: dropped (air) when not mapped above
const THIN = ["button", "pressure_plate", "rail", "sign", "banner", "carpet", "torch", "redstone_wire", "repeater",
  "comparator", "lever", "tripwire", "vine", "mushroom", "flower", "tulip", "orchid", "allium", "bluet", "daisy",
  "cornflower", "lily", "rose", "peony", "lilac", "pot", "head", "skull", "coral", "roots", "sprouts", "lichen",
  "candle", "lantern", "pane", "rod", "frame", "amethyst_cluster", "bud", "dripleaf", "spore", "azalea", "berry",
  "cocoa", "stem", "pickle", "hanging", "scaffolding", "glow", "web", "trapdoor", "_bars", "hopper", "brewing", "cake",
  "anvil", "bell", "grindstone", "lectern", "campfire", "egg", "sculk_vein", "propagule", "petals", "light", "structure_void",
  "carrots", "beetroots", "potatoes", "wart", "bush", "fern", "grass", "pitcher", "torchflower", "frogspawn", "portal",
  "piston_head", "moving_piston", "kelp", "seagrass", "string", "sapling"];

function woodOf(n) {
  if (n.includes("birch")) return "birch";
  if (n.includes("spruce")) return "spruce";
  return "oak";
}
function colorOf(n) { for (const c of COLORS) if (n.startsWith(c + "_")) return WOOL[c]; return null; }
function slabOf(n) {
  if (/oak|birch|spruce|jungle|acacia|mangrove|cherry|bamboo|crimson|warped|petrified/.test(n)) return "slab_planks";
  if (n.includes("cobble")) return "slab_cobble";
  return "slab_stone";
}
function solidOf(n) {   // full block closest by material
  if (/oak|birch|spruce|jungle|acacia|mangrove|cherry|bamboo|crimson|warped|planks/.test(n)) return "planks";
  if (n.includes("cobble")) return "cobblestone";
  if (n.includes("stone_brick") || n.includes("prismarine") || n.includes("purpur")) return "stone_bricks";
  if (n.includes("brick") || n.includes("terracotta")) return "bricks";
  if (n.includes("sandstone") || n.includes("end_stone")) return "sandstone";
  if (n.includes("quartz") || n.includes("concrete")) return "concrete";
  if (n.includes("copper")) return "iron_block";
  if (n.includes("snow")) return "snow";
  if (n.includes("ice")) return "ice";
  if (n.includes("glass")) return "glass";
  if (n.includes("wool")) return "wool";
  return "stone";
}
function fluid(water, p) {
  const l = +(p && p.level) || 0;
  if (water) return l === 0 ? B.water : waterId(l >= 8 ? 7 : 8 - l);
  return l === 0 ? B.lava : lavaId(Math.max(1, 4 - ((l + 1) >> 1)));
}

// Minecraft block name (without "minecraft:") + properties (strings) -> our block id
export function mapBlock(name, p) {
  const n = name.startsWith("minecraft:") ? name.slice(10) : name;
  const id = mapName(n, p || null);
  // a waterlogged block we drop (or turn into a slab) keeps its water
  if (p && p.waterlogged === "true" && id === B.air) return B.water;
  return id;
}

function mapName(n, p) {
  if (n === "water") return fluid(true, p);
  if (n === "lava") return fluid(false, p);
  if (n === "grass_block") return p && p.snowy === "true" ? B.snowy_grass : B.grass;
  if (n === "furnace" || n === "blast_furnace" || n === "smoker") return (p && p.lit === "true" ? B.furnace_lit : B.furnace) + face(p);
  if (n === "chest" || n === "trapped_chest" || n === "ender_chest" || n === "barrel") return B.chest + (n === "barrel" ? 0 : face(p));
  if (n === "wheat") return B["wheat_" + Math.min(3, (+(p && p.age) || 0) >> 1)] ?? B.wheat_0;
  if (n === "torch" || n === "soul_torch" || n === "redstone_torch") return B.torch;
  if (n === "wall_torch" || n === "soul_wall_torch" || n === "redstone_wall_torch") return B["wall_torch_" + ((face(p) + 2) & 3)] ?? B.torch;
  if (n === "ladder") return B["ladder_" + ((face(p) + 2) & 3)] ?? B.air;
  const e = EXACT[n];
  if (e) return k(e);
  if (n.endsWith("_door")) {
    if (n.includes("iron")) return B.air;
    return B[`oak_door_${p && p.half === "upper" ? 1 : 0}${face(p)}${p && p.open === "true" ? 1 : 0}`] ?? B.air;
  }
  if (n.endsWith("_bed")) return B[`bed_${p && p.part === "head" ? "head" : "foot"}_${face(p)}`] ?? B.air;
  if (n.endsWith("_ore")) {
    const m = n.replace("deepslate_", "").replace("nether_", "");
    if (m.startsWith("coal")) return B.coal_ore;
    if (m.startsWith("iron") || m.startsWith("copper") || m.startsWith("redstone")) return B.iron_ore;
    if (m.startsWith("gold")) return B.gold_ore;
    if (m.startsWith("diamond") || m.startsWith("emerald") || m.startsWith("lapis")) return B.diamond_ore;
    return B.stone;
  }
  if (n.endsWith("_leaves")) return k(woodOf(n) + "_leaves");
  if (n.endsWith("_log") || n.endsWith("_wood") || n.endsWith("_stem") && !n.includes("melon") && !n.includes("pumpkin")) return k(woodOf(n) + "_log");
  if (n.endsWith("_planks")) return B.planks;
  if (n.endsWith("_slab")) return p && p.type === "double" ? k(solidOf(n)) : k(slabOf(n));
  if (n.endsWith("_stairs")) return k(slabOf(n));
  if (n.endsWith("_fence") || n.endsWith("_fence_gate")) return n.includes("nether_brick") ? B.bricks : B.fence;
  if (n.endsWith("_wall")) return k(solidOf(n));
  if (n.endsWith("_sapling")) return k("sapling_" + woodOf(n));
  if (n.endsWith("_wool")) return k(colorOf(n) || "wool");
  if (n.endsWith("_concrete")) return n.startsWith("gray") || n.startsWith("light_gray") ? B.concrete_gray : B.concrete;
  if (n.endsWith("_glass") || n.endsWith("glass_pane")) return n.endsWith("pane") ? B.air : B.glass;
  if (n.endsWith("_terracotta") || n.endsWith("_concrete_powder")) return k(colorOf(n) || "bricks");
  if (n.includes("bricks") && n.includes("stone")) return B.stone_bricks;
  for (const t of THIN) if (n.includes(t)) return B.air;
  return k(solidOf(n));
}

// ---------- pre-1.13 numeric ids (Blocks + Data) ----------
const LEGACY = {
  1: "stone", 2: "grass", 3: "dirt", 4: "cobblestone", 5: "planks", 7: "bedrock", 12: "sand", 13: "gravel",
  14: "gold_ore", 15: "iron_ore", 16: "coal_ore", 20: "glass", 21: "diamond_ore", 24: "sandstone", 31: "tall_grass",
  32: "dead_bush", 37: "dandelion", 38: "poppy", 41: "gold_block", 42: "iron_block", 43: "stone", 44: "slab_stone",
  45: "bricks", 46: "tnt", 47: "bookshelf", 48: "cobblestone", 49: "obsidian", 50: "torch", 53: "slab_planks",
  56: "diamond_ore", 57: "diamond_block", 58: "crafting_table", 60: "farmland", 67: "slab_cobble", 73: "iron_ore",
  74: "iron_ore", 79: "ice", 80: "snow", 81: "cactus", 82: "gravel", 85: "fence", 87: "stone", 89: "lamp",
  97: "stone", 98: "stone_bricks", 108: "slab_stone", 109: "slab_stone", 110: "dirt", 121: "sandstone", 125: "planks",
  126: "slab_planks", 129: "diamond_ore", 133: "diamond_block", 134: "slab_planks", 135: "slab_planks",
  136: "slab_planks", 152: "iron_block", 153: "stone", 155: "concrete", 159: "bricks", 163: "slab_planks",
  164: "slab_planks", 168: "stone_bricks", 169: "lamp", 170: "hay_bale", 172: "bricks", 173: "coal_block",
  174: "ice", 179: "sandstone", 201: "stone_bricks", 206: "sandstone", 208: "grass_path", 251: "concrete",
};
const LEGACY_WOOL = ["wool", "wool_orange", "wool_purple", "wool_light_blue", "wool_yellow", "wool_green", "wool_red", "wool_gray",
  "wool_gray", "wool_light_blue", "wool_purple", "wool_blue", "wool_orange", "wool_green", "wool_red", "wool_black"];

function legacyId(id, data) {
  switch (id) {
    case 0: return B.air;
    case 8: case 9: return data === 0 ? B.water : waterId(data >= 8 ? 7 : 8 - data);
    case 10: case 11: return data === 0 ? B.lava : lavaId(Math.max(1, 4 - ((data + 1) >> 1)));
    case 17: return [B.oak_log, B.spruce_log, B.birch_log, B.oak_log][data & 3];
    case 18: return [B.oak_leaves, B.spruce_leaves, B.birch_leaves, B.oak_leaves][data & 3];
    case 161: return B.oak_leaves;
    case 162: return B.oak_log;
    case 6: return [B.sapling_oak, B.sapling_spruce, B.sapling_birch][data & 7] ?? B.sapling_oak;
    case 35: return k(LEGACY_WOOL[data & 15]);
    case 54: case 146: return B.chest + [0, 0, 2, 0, 1, 3][data & 7];
    case 61: case 62: return (id === 62 ? B.furnace_lit : B.furnace) + [0, 0, 2, 0, 1, 3][data & 7];
    case 59: return B["wheat_" + Math.min(3, (data & 7) >> 1)] ?? B.wheat_0;
    case 78: return B.air;
  }
  const key = LEGACY[id];
  return key ? k(key) : B.air;
}

// ---------- packed palette indices ----------
// longs are stored as Uint32Array [hi, lo] pairs; bit g of the stream lives in long g>>6 (little-endian bit order)
function word(a, w) { const i = (w >> 1) * 2 + 1 - (w & 1); return i < a.length ? a[i] : 0; }
function unpack(a, bits, straddle, out) {
  const mask = (1 << bits) - 1, per = Math.floor(64 / bits);
  for (let i = 0; i < 4096; i++) {
    const g = straddle ? i * bits : Math.floor(i / per) * 64 + (i % per) * bits;
    const w = g >>> 5, o = g & 31;
    let v = word(a, w) >>> o;
    if (o + bits > 32) v |= word(a, w + 1) << (32 - o);
    out[i] = v & mask;
  }
  return out;
}
const bitsFor = (n) => { let b = 4; while ((1 << b) < n) b++; return b; };

const IDX = new Uint16Array(4096);
const stateCache = new Map();
function paletteIds(pal) {
  const ids = new Uint8Array(pal.length);
  for (let i = 0; i < pal.length; i++) {
    const e = pal[i] || {}, name = String(e.Name || "minecraft:air"), p = e.Properties;
    let key = name;
    if (p) for (const n in p) key += "|" + n + "=" + p[n];
    let id = stateCache.get(key);
    if (id === undefined) { id = mapBlock(name, p) | 0; if (stateCache.size < 20000) stateCache.set(key, id); }
    ids[i] = id;
  }
  return ids;
}

// root: chunk NBT compound. Returns { data: Uint8Array(32768), solid } or null when the chunk holds no blocks
// (not generated yet). Throws on an unsupported layout.
export function convertChunk(root) {
  const level = root.Level && typeof root.Level === "object" ? root.Level : root;
  const sections = root.sections || level.Sections || level.sections;
  if (!Array.isArray(sections) || !sections.length) return null;
  const dv = root.DataVersion | 0;
  const out = new Uint8Array(SIZE);
  let any = false;
  for (const s of sections) {
    if (!s) continue;
    const y0 = (s.Y | 0) * 16 - Y_SHIFT;
    if (y0 + 15 < 1 || y0 >= H) continue;
    let ids = null, idx = null;
    if (s.Blocks) {   // pre-1.13
      const bl = s.Blocks, dat = s.Data, add = s.Add;
      if (bl.length < 4096) continue;
      for (let i = 0; i < 4096; i++) {
        const y = y0 + (i >> 8);
        if (y < 1 || y >= H) continue;
        let id = bl[i] & 255;
        if (add) id |= ((add[i >> 1] >> ((i & 1) * 4)) & 15) << 8;
        const d = dat ? (dat[i >> 1] >> ((i & 1) * 4)) & 15 : 0;
        const b = id ? legacyId(id, d) : 0;
        if (b) { out[(i & 255) + y * 256] = b; any = true; }
      }
      continue;
    }
    const bs = s.block_states;
    const pal = bs ? bs.palette : s.Palette, data = bs ? bs.data : s.BlockStates;
    if (!Array.isArray(pal) || !pal.length) continue;
    ids = paletteIds(pal);
    if (pal.length === 1 || !data) {
      const b = ids[0];
      if (!b) continue;
      for (let i = 0; i < 4096; i++) { const y = y0 + (i >> 8); if (y >= 1 && y < H) out[(i & 255) + y * 256] = b; }
      any = true;
      continue;
    }
    // 1.16+ (DataVersion 2527) pads each long; older chunks pack the stream across longs
    let bits = bitsFor(pal.length);
    const nl = data.length >> 1, straddle = dv > 0 ? dv < 2527 : nl * 64 === 4096 * bits;
    if (straddle ? nl * 64 !== 4096 * bits : nl !== Math.ceil(4096 / Math.floor(64 / bits))) {
      // the array size wins over the palette size (some tools write wider indices than needed)
      let fit = 0;
      for (let b = 4; b <= 16 && !fit; b++) if (straddle ? nl * 64 === 4096 * b : nl === Math.ceil(4096 / Math.floor(64 / b))) fit = b;
      if (!fit) throw new Error("chunk: bad block data size");
      bits = fit;
    }
    idx = unpack(data, bits, straddle, IDX);
    for (let i = 0; i < 4096; i++) {
      const y = y0 + (i >> 8);
      if (y < 1 || y >= H) continue;
      const b = ids[idx[i]] || 0;
      if (b) { out[(i & 255) + y * 256] = b; any = true; }
    }
  }
  if (!any) return null;
  for (let i = 0; i < 256; i++) out[i] = B.bedrock;
  return out;
}

// top block that is not air in a converted chunk column (-1 when empty)
export function topY(data, x, z) {
  for (let y = H - 1; y >= 0; y--) if (data[(x & 15) + (z & 15) * 16 + y * 256]) return y;
  return -1;
}
