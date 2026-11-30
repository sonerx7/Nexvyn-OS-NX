// Crafting recipes, grid matching, smelting and fuels (no vehicle or saddle recipes: vehicles and horses are not
// part of this version). Every recipe and every creative item has a Bedrock category (Construction, Equipment,
// Items, Nature): the recipe book and the creative inventory are sorted into those tabs.
import { B, I, TOOL_TIERS, ARMOR_TIERS, itemDef } from "./registry.js";

const LOGS = [B.oak_log, B.birch_log, B.spruce_log];
const RECIPES = [];

// ---------- Bedrock categories ----------
export const CAT_CONSTRUCTION = 0, CAT_EQUIPMENT = 1, CAT_ITEMS = 2, CAT_NATURE = 3;
export const CATEGORY_KEYS = ["craft.cat_construction", "craft.cat_equipment", "craft.cat_items", "craft.cat_nature"];
// explicit placements where the default rule below would be wrong (Bedrock's own creative tabs)
const CAT_BY_KEY = {
  // Items: workstations, light, explosives, materials, buckets, beds, spawn eggs
  crafting_table: CAT_ITEMS, furnace: CAT_ITEMS, chest: CAT_ITEMS, torch: CAT_ITEMS, tnt: CAT_ITEMS, mega_tnt: CAT_ITEMS, plasma_tnt: CAT_ITEMS, lamp: CAT_ITEMS,
  bookshelf: CAT_CONSTRUCTION, ladder: CAT_ITEMS, oak_door: CAT_CONSTRUCTION, bed: CAT_ITEMS,
  // Nature: everything that grows or lies around in the world
  grass: CAT_NATURE, dirt: CAT_NATURE, sand: CAT_NATURE, gravel: CAT_NATURE, bedrock: CAT_NATURE, snow: CAT_NATURE,
  snowy_grass: CAT_NATURE, ice: CAT_NATURE, cactus: CAT_NATURE, obsidian: CAT_NATURE, farmland: CAT_NATURE,
  grass_path: CAT_NATURE, hay_bale: CAT_NATURE, wheat_seeds: CAT_NATURE, apple: CAT_EQUIPMENT,
  // Equipment: tools, weapons and food (Bedrock keeps food in Equipment)
  flint_and_steel: CAT_EQUIPMENT, flamethrower: CAT_EQUIPMENT, bow: CAT_EQUIPMENT, arrow: CAT_EQUIPMENT, milk_bucket: CAT_ITEMS,
  // world content: rails, carts and circuit parts are Items (as Bedrock's redstone), Fire Realm blocks are Nature
  rail: CAT_ITEMS, minecart: CAT_ITEMS, lever: CAT_ITEMS, button: CAT_ITEMS, pressure_plate: CAT_ITEMS, circuit_lamp: CAT_ITEMS,
  piston: CAT_ITEMS, cobweb: CAT_NATURE, embersstone: CAT_NATURE, ash_soil: CAT_NATURE, soul_sand: CAT_NATURE, emberglow: CAT_NATURE,
};
const CAT_CACHE = new Map();
export function categoryOf(id) {
  let c = CAT_CACHE.get(id);
  if (c !== undefined) return c;
  const d = itemDef(id);
  if (!d) c = CAT_ITEMS;
  else {
    const b = d.block, key = b ? b.nk : d.key;
    if (CAT_BY_KEY[key] !== undefined) c = CAT_BY_KEY[key];
    else if (b) c = b.log || b.leaves || b.plant || b.sapling || /_ore$/.test(key) ? CAT_NATURE : CAT_CONSTRUCTION;
    else if (d.tool || d.armor || d.shield || d.food && !d.bucket) c = CAT_EQUIPMENT;
    else c = CAT_ITEMS;
  }
  CAT_CACHE.set(id, c);
  return c;
}

function shaped(pattern, key, id, count = 1) {
  const k = {};
  for (const ch in key) k[ch] = Array.isArray(key[ch]) ? key[ch] : [key[ch]];
  RECIPES.push({ pattern, key: k, result: { id, count }, w: pattern[0].length, h: pattern.length });
}
function shapeless(ingredients, id, count = 1) {
  RECIPES.push({ shapeless: ingredients.map(x => (Array.isArray(x) ? x : [x])), result: { id, count } });
}

shapeless([LOGS], B.planks, 4);
shaped(["P", "P"], { P: B.planks }, I.stick, 4);
shaped(["PP", "PP"], { P: B.planks }, B.crafting_table);
shaped(["CCC", "C C", "CCC"], { C: B.cobblestone }, B.furnace);
shaped(["PPP", "P P", "PPP"], { P: B.planks }, B.chest);
shaped(["C", "S"], { C: I.coal, S: I.stick }, B.torch, 4);
shaped(["SS", "SS"], { S: B.sand }, B.sandstone);
shaped(["SS", "SS"], { S: B.stone }, B.stone_bricks, 4);
shaped(["GSG", "SGS", "GSG"], { G: I.gunpowder, S: B.sand }, B.tnt);
shapeless([I.iron_ingot, I.flint], I.flint_and_steel);

// ---- 1.2: farming, storage, furniture, transport
const WOOL = [B.wool, B.wool_black, B.wool_red, B.wool_blue, B.wool_yellow, B.wool_green, B.wool_orange, B.wool_gray, B.wool_light_blue, B.wool_purple];
shaped(["WWW"], { W: I.wheat }, I.bread);
shaped(["WWW", "WWW", "WWW"], { W: I.wheat }, B.hay_bale);
shapeless([B.hay_bale], I.wheat, 9);
shapeless([I.bone], I.bone_meal, 3);
shaped(["I I", " I "], { I: I.iron_ingot }, I.bucket);
shaped([" SW", "S W", " SW"], { S: I.stick, W: WOOL }, I.bow);
shaped(["F", "S", "E"], { F: I.flint, S: I.stick, E: I.feather }, I.arrow, 4);
for (const [ingot, block] of [[I.iron_ingot, B.iron_block], [I.gold_ingot, B.gold_block], [I.diamond, B.diamond_block], [I.coal, B.coal_block]]) {
  shaped(["XXX", "XXX", "XXX"], { X: ingot }, block);
  shapeless([block], ingot, 9);
}
shaped(["PP", "PP", "PP"], { P: B.planks }, I.oak_door, 3);
shaped(["S S", "SSS", "S S"], { S: I.stick }, B.ladder_0, 3);
shaped(["PSP", "PSP"], { P: B.planks, S: I.stick }, B.fence, 3);
shaped(["WWW", "PPP"], { W: WOOL, P: B.planks }, I.bed);
shaped(["SSS"], { S: B.stone }, B.slab_stone, 6);
shaped(["PPP"], { P: B.planks }, B.slab_planks, 6);
shaped(["CCC"], { C: B.cobblestone }, B.slab_cobble, 6);
shaped(["BB", "BB"], { B: B.bricks }, B.bricks, 4);
shaped(["GGG", "GTG", "GGG"], { G: B.glass, T: B.torch }, B.lamp, 2);
// dyed wool: flowers and plants as dyes, mixed like paint
shapeless([B.wool, I.coal], B.wool_black);
shapeless([B.wool, B.poppy], B.wool_red);
shapeless([B.wool, B.dandelion], B.wool_yellow);
shapeless([B.wool, B.cactus], B.wool_green);
shapeless([B.wool, B.ice], B.wool_blue);
shapeless([B.wool_red, B.wool_yellow], B.wool_orange, 2);
shapeless([B.wool_red, B.wool_blue], B.wool_purple, 2);
shapeless([B.wool_blue, B.wool], B.wool_light_blue, 2);
shapeless([B.wool_black, B.wool], B.wool_gray, 2);

// ---- city blocks (BlockCraft additions for existing blocks; bone meal is the white dye, as in Bedrock)
shapeless([B.sand, B.sand, B.sand, B.sand, B.gravel, B.gravel, B.gravel, B.gravel], B.concrete, 8);
shaped(["CCC", "CDC", "CCC"], { C: B.concrete, D: I.coal }, B.concrete_gray, 8);
shaped(["GGG", "GDG", "GGG"], { G: B.gravel, D: I.coal }, B.asphalt, 8);
shapeless([B.asphalt, I.bone_meal], B.road_line_x);
shapeless([B.road_line_x], B.road_line_z);
shapeless([B.road_line_z], B.road_line_x);
shaped(["CC", "CC"], { C: B.concrete_gray }, B.sidewalk, 4);
shaped(["WG", "GW"], { W: B.concrete, G: B.concrete_gray }, B.checker, 4);
shapeless([B.concrete, B.poppy], B.curb_red);
shapeless([B.concrete, I.bone_meal], B.curb_white);
shaped(["GG", "GG"], { G: B.glass }, B.window, 4);
shapeless([B.window, B.torch], B.window_lit);

const MATERIALS = [B.planks, B.cobblestone, I.iron_ingot, I.diamond];
TOOL_TIERS.forEach((tier, t) => {
  const M = MATERIALS[t], S = I.stick;
  shaped(["MMM", " S ", " S "], { M, S }, I[`${tier.key}_pickaxe`]);
  shaped(["MM", "MS", " S"], { M, S }, I[`${tier.key}_axe`]);
  shaped(["M", "S", "S"], { M, S }, I[`${tier.key}_shovel`]);
  shaped(["M", "M", "S"], { M, S }, I[`${tier.key}_sword`]);
  shaped(["MM", " S", " S"], { M, S }, I[`${tier.key}_hoe`]);
});

// ---- armor (Minecraft shapes) and the shield: six planks and an iron ingot in a Y
const ARMOR_MATERIALS = { leather: I.leather, iron: I.iron_ingot, gold: I.gold_ingot, diamond: I.diamond };
for (const tier of ARMOR_TIERS) {
  const M = ARMOR_MATERIALS[tier.key];
  shaped(["MMM", "M M"], { M }, I[`${tier.key}_helmet`]);
  shaped(["M M", "MMM", "MMM"], { M }, I[`${tier.key}_chestplate`]);
  shaped(["MMM", "M M", "M M"], { M }, I[`${tier.key}_leggings`]);
  shaped(["M M", "M M"], { M }, I[`${tier.key}_boots`]);
}
shaped(["PIP", "PPP", " P "], { P: B.planks, I: I.iron_ingot }, I.shield);

// ---- explosives and the flamethrower: Mega TNT = four TNT checkered with five gunpowder; Plasma TNT = a
// Mega TNT wrapped in diamonds and gunpowder; the flamethrower = an iron body with a lava tank and a flint and steel
shaped(["GTG", "TGT", "GTG"], { G: I.gunpowder, T: B.tnt }, B.mega_tnt);
shaped(["GDG", "GMG", "GDG"], { G: I.gunpowder, D: I.diamond, M: B.mega_tnt }, B.plasma_tnt);
// ---- world content: rails and a decorative minecart, mossy cobblestone, circuit parts
shaped(["I I", "ISI", "I I"], { I: I.iron_ingot, S: I.stick }, B.rail, 16);
shaped(["I I", "III"], { I: I.iron_ingot }, B.minecart);
shapeless([B.cobblestone, [B.oak_leaves, B.birch_leaves, B.spruce_leaves]], B.mossy_cobblestone);
shaped(["S", "C"], { S: I.stick, C: B.cobblestone }, B.lever);
shapeless([B.stone], B.button);
shaped(["SS"], { S: B.stone }, B.pressure_plate);
shaped([" G ", "GTG", " G "], { G: B.glass, T: B.torch }, B.circuit_lamp);
shaped(["PPP", "CIC", "CLC"], { P: B.planks, C: B.cobblestone, I: I.iron_ingot, L: B.lever }, B.piston);
shaped(["II ", "ILF", " I "], { I: I.iron_ingot, L: I.lava_bucket, F: I.flint_and_steel }, I.flamethrower);

for (const r of RECIPES) {
  r.cat = categoryOf(r.result.id);
  r.small = r.shapeless ? r.shapeless.length <= 4 : r.w <= 2 && r.h <= 2; // fits the 2x2 inventory grid
}

// grid: array of stacks (or null), size w*w. Returns { id, count } or null.
export function matchRecipe(grid, w) {
  let minX = w, minY = w, maxX = -1, maxY = -1;
  const ids = [];
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const s = grid[y * w + x];
    if (!s) continue;
    ids.push(s.id);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (!ids.length) return null;
  const gw = maxX - minX + 1, gh = maxY - minY + 1;
  const at = (x, y) => { const s = grid[(minY + y) * w + minX + x]; return s ? s.id : 0; };

  for (const r of RECIPES) {
    if (r.shapeless) {
      if (r.shapeless.length !== ids.length) continue;
      const left = ids.slice();
      let ok = true;
      for (const opts of r.shapeless) {
        const i = left.findIndex(id => opts.includes(id));
        if (i < 0) { ok = false; break; }
        left.splice(i, 1);
      }
      if (ok) return { ...r.result };
      continue;
    }
    if (r.w !== gw || r.h !== gh) continue;
    for (const mirror of [false, true]) {
      let ok = true;
      for (let y = 0; y < gh && ok; y++) for (let x = 0; x < gw && ok; x++) {
        const ch = r.pattern[y][mirror ? gw - 1 - x : x];
        const id = at(x, y);
        if (ch === " ") { if (id) ok = false; }
        else if (!r.key[ch].includes(id)) ok = false;
      }
      if (ok) return { ...r.result };
    }
  }
  return null;
}

// ---------- Furnace ----------
export const SMELT_SECONDS = 10;
const SMELTING = new Map([
  [B.iron_ore, I.iron_ingot], [B.gold_ore, I.gold_ingot], [B.sand, B.glass], [B.cobblestone, B.stone],
  [B.oak_log, I.coal], [B.birch_log, I.coal], [B.spruce_log, I.coal],
  [I.porkchop, I.cooked_porkchop], [I.beef, I.steak], [I.chicken, I.cooked_chicken], [I.mutton, I.cooked_mutton],
]);
export const smeltResult = id => SMELTING.get(id) ?? null;
export const fuelSeconds = id => itemDef(id)?.fuel || 0;

export function newFurnace() {
  return { type: "furnace", slots: [null, null, null], burn: 0, burnMax: 0, cook: 0 }; // input, fuel, output
}
export const RECIPE_COUNT = () => RECIPES.length;

const BOOK_CACHE=new Map();
export function recipesForGrid(width) {
  if (BOOK_CACHE.has(width)) return BOOK_CACHE.get(width);
  const list=[];
  RECIPES.forEach((r,index)=>{
    if (r.w>width || r.h>width || r.shapeless && r.shapeless.length>width*width) return;
    const cells=new Array(width*width).fill(null);
    if (r.shapeless) r.shapeless.forEach((opts,i)=>cells[i]=opts.slice());
    else r.pattern.forEach((row,y)=>[...row].forEach((ch,x)=>{if(ch!==' ')cells[y*width+x]=r.key[ch].slice();}));
    list.push({index,id:r.result.id,count:r.result.count,cells});
  });
  BOOK_CACHE.set(width,list);return list;
}

// The recipe book's list: every recipe laid out on a 3x3 grid, with its category and whether it fits 2x2.
// small2 is the same recipe laid out for the 2x2 grid (null when it needs a crafting table).
let BOOK_ALL = null;
export function recipeBookList() {
  if (BOOK_ALL) return BOOK_ALL;
  const two = new Map();
  for (const r of recipesForGrid(2)) two.set(r.index, r);
  BOOK_ALL = recipesForGrid(3).map(r => ({ ...r, cat: RECIPES[r.index].cat, small: RECIPES[r.index].small, small2: two.get(r.index) || null }));
  return BOOK_ALL;
}

// Transactional ingredient allocation. Alternatives use backtracking, so a
// flexible ingredient cannot consume the only item needed by a specific slot.
// Never mutate the player's inventory until every recipe cell has a source.
export function prepareRecipe(recipe,slots) {
  const counts=new Map();for(const s of slots)if(s)counts.set(s.id,(counts.get(s.id)||0)+s.count);
  const needed=recipe.cells.map((opts,cell)=>({opts,cell})).filter(x=>x.opts);
  const assigned=new Array(needed.length);
  function choose(i){
    if(i===needed.length)return true;
    for(const id of needed[i].opts){const n=counts.get(id)||0;if(n<1)continue;
      counts.set(id,n-1);assigned[i]=id;if(choose(i+1))return true;counts.set(id,n);
    }return false;
  }
  if(!choose(0))return null;
  const result=slots.map(s=>s?{...s}:null),grid=new Array(recipe.cells.length).fill(null);
  assigned.forEach((id,i)=>{
    const slot=result.findIndex(s=>s&&s.id===id&&s.count>0);
    grid[needed[i].cell]={id,count:1,damage:result[slot].damage||0};
    if(--result[slot].count===0)result[slot]=null;
  });
  return {slots:result,grid};
}

export function newChest() {
  return { type: "chest", slots: new Array(27).fill(null) };
}
