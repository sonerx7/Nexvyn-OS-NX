// Inventory screens in the style of Minecraft Bedrock: the survival inventory (2x2 grid) and the crafting table (3x3)
// with the recipe book (tabs All / Construction / Equipment / Items / Nature, search, "craftable only"), the furnace,
// the chest and the creative inventory (the same tabs, search, endless stacks, delete slot).
//
// Controller: D-pad / left stick move the focus between slots, tabs, buttons and panels; A take / place / choose
//   (hold A on the result: craft as many as possible); Y take half / place one; ZR quick move (on a recipe or the
//   result: craft as many as possible); ZL give the grid back; L / R switch tabs; - recipe book (creative: search);
//   right stick scrolls the list; B or X close.
// Mouse / keyboard: left click take / place / swap, right click half / one, shift-click quick move (on the result or
//   a recipe: craft as many as possible), double click collect, drag with a stack to spread it (right drag: one per
//   slot), click outside the panels to drop; wheel scrolls; R recipe book, F search, Tab next tab, Q drop the hovered
//   item (Ctrl+Q the stack), 1-9 swap with the hotbar, E / Esc close.
// Touch: tap take / place, drag a stack to move it (outside the panels: drop it), hold to take half or put one down
//   (keep the finger down and slide to put one into each slot), slide over slots with a carried stack to spread it,
//   double tap collect, hold the result to craft as many as possible, swipe lists to scroll. Only the first finger
//   counts: a second finger never breaks a drag.
// Survival inventory: the four armor slots (only the matching piece fits; quick move on armor or a shield equips it),
// a paper-doll preview of the player and the off-hand slot sit left of the 2x2 grid, as in Minecraft.
import { B, I, creativeList, maxStack, itemDef } from "./registry.js";
import { matchRecipe, SMELT_SECONDS, smeltResult, fuelSeconds, prepareRecipe, categoryOf, CATEGORY_KEYS } from "./crafting.js";
import { stack, clone, canStack, addToSlots, ORDER_ALL, ORDER_MAIN, ORDER_HOTBAR, ORDER_CHEST, ORDER_BACK,
  ARMOR_SLOT, OFFHAND, armorSlotOf, fitsSlot } from "./inventory.js";
import { itemName, drawIcon, drawIconCell } from "./hud.js";
import { shadowText } from "./widgets.js";
import { RecipeBook, ST_OK, ST_MISSING, ST_TABLE } from "./recipebook.js";
import * as T from "./ui_theme.js";
import icons from "../textures/icons.json";

const TITLES = { inventory: "ui.crafting", crafting: "ui.crafting_table", furnace: "ui.furnace", chest: "ui.chest", creative: "ui.creative" };

// target types and slot kinds
const T_SLOT = 1, T_RECIPE = 2, T_TAB = 3, T_SEARCH = 4, T_TOGGLE = 5, T_BUTTON = 6;
const K_NORMAL = 0, K_OUTPUT = 1, K_RESULT = 2, K_PALETTE = 3, K_TRASH = 4, K_ARMOR = 5;
// slot array codes (part of a target's key)
const A_INV = 1, A_GRID = 2, A_BE = 3, A_PAL = 4, A_RES = 5, A_TRASH = 6, A_EQUIP = 7;
// buttons
const B_CLOSE = 1, B_BOOK = 2, B_MAX = 3, B_CLEAR = 4, B_SEARCH_CLEAR = 5;
// panels
const P_MAIN = 1, P_BOOK = 2, P_CREATIVE = 3;
// touch modes
const M_NONE = 1, M_SCROLL = 2, M_DRAG = 3, M_PAINT = 4, M_PAINT_ONE = 5;

// layout at scale 1 (1280x720): slot cell, padding, gap between panels, panel height
const S0 = 50, PAD0 = 14, GAP0 = 12, TITLE0 = 40, H0 = 454, BCOLS = 5, CCOLS = 8;
const HOLD = 0.45, MOVE = 12, DOUBLE = 0.35;
const TAB_ICONS = ["search", B.bricks, I.iron_sword, I.bed, B.grass];
// controls hint under the panels: [controller, mouse / keyboard] per kind of screen
const HELP_CRAFT = ["inv.help_pad", "inv.help_kb"], HELP_BASIC = ["inv.help_pad_basic", "inv.help_kb_basic"];
const HELP_CREATIVE = ["inv.help_pad_creative", "inv.help_kb_creative"];
const TAB_KEYS = ["craft.cat_all", CATEGORY_KEYS[0], CATEGORY_KEYS[1], CATEGORY_KEYS[2], CATEGORY_KEYS[3]];
// equipment slots: empty-slot silhouettes (icons.json) and tooltip names, armor 36..39 then the off-hand
const EQUIP_GHOST = ["slot_head", "slot_chest", "slot_legs", "slot_feet", "slot_offhand"];
const EQUIP_NAME = ["inv.slot_head", "inv.slot_chest", "inv.slot_legs", "inv.slot_feet", "inv.slot_offhand"];
// paper doll colours per armor tier (leather, iron, gold, diamond): dark, mid, light
const DOLL_TIER = [["#8E3F1F", "#B4552F", "#D98058"], ["#7E7E86", "#C4C4CA", "#ECECF0"], ["#B07410", "#F2C431", "#FFF07A"], ["#147F76", "#26C7B8", "#7FF5E8"]];

function newTarget() {
  return { type: 0, kind: 0, x: 0, y: 0, w: 0, h: 0, arr: null, i: 0, id: 0, panel: 0, act: 0, row: -1, rows: 0, entry: null, key: 0 };
}

export class InvUI {
  constructor(app) {
    this.app = app;
    this.book = new RecipeBook();
    this.isOpen = false;
    this.kind = null;
    this.be = null;
    this.grid = [];
    this.gridW = 2;
    this.result = null;
    this.resultVer = -1;
    this.carried = null;
    this.sel = null;              // selected recipe book entry
    // hit / focus targets of the last drawn frame (pooled objects: never keep one across frames)
    this.items = [];
    this.n = 0;
    this.panels = [0, 0, 0, 0, 0, 0, 0, 0];
    this.np = 0;
    this.cursor = -1;             // controller focus (index into items), -1 = hidden
    this.curKey = -1;
    this.startIdx = -1;
    this.ring = { x: 0, y: 0, w: 0, h: 0, on: false };
    this.repeat = 0;
    this.holdA = 0; this.holdFired = false;
    this.hoverKey = -1;
    this.mx = -1; this.my = -1;
    this.mouseActive = false;
    this.lastInput = "pad";       // pad | mouse | touch: which hints and highlights to show
    this.md = null;               // mouse press: { press } for buttons or { paint, right } for spreading
    this.tp = null;               // the finger that works the screen
    this.painted = [];
    this.paintedN = 0;
    this.lastTapKey = -1; this.lastTapT = 0; this.lastTapPicked = false;
    this.touchTipKey = -1; this.touchTipT = 0;
    this.maxScroll = [0, 0, 0, 0];
    this.time = 0;
    this.openT = 0;
    this.flashT = 0;
    this.msg = ""; this.msgT = 0;
    this.u = 1; this.S = 50;
    // creative palette: all items with an icon, then one list per category
    this.ctab = 0; this.cscroll = 0; this.csearch = ""; this.pcache = null;
    this.pal = [[], [], [], [], []];
    for (const id of creativeList()) {
      if (icons[id] === undefined) continue;
      this.pal[0].push(id);
      this.pal[1 + categoryOf(id)].push(id);
    }
    this.footer = ""; this.footerKey = -1;
  }

  get game() { return this.app.game; }
  get crafting() { return this.kind === "inventory" || this.kind === "crafting"; }

  open(kind, be) {
    this.isOpen = true;
    this.kind = kind;
    this.be = be || null;
    this.gridW = kind === "crafting" ? 3 : 2;
    this.grid = new Array(this.gridW * this.gridW).fill(null);
    this.result = null; this.resultVer = -1;
    this.carried = null;
    this.sel = null;
    this.n = 0; this.np = 0;
    this.cursor = -1; this.curKey = -1;
    this.tp = null; this.md = null; this.paintedN = 0;
    this.openT = 0; this.flashT = 0; this.msgT = 0;
    this.holdA = 0; this.holdFired = false;
    this.book.invalidate();
    this.book.scroll = 0;
    this.cscroll = 0;
    this.lastInput = this.app.input && this.app.input.touchMode ? "touch" : this.lastInput;
  }

  close() {
    const g = this.game;
    const back = s => { if (!s) return; const left = g.inventory.add(s); if (left > 0) g.throwStack(stack(s.id, left, s.damage)); };
    for (const s of this.grid) back(s);
    back(this.carried);
    this.grid = []; this.carried = null; this.tp = null; this.md = null; this.sel = null;
    this.isOpen = false;
    this.n = 0;
    if (this.kind === "chest" && g) { const p = g.player; g.sound.play("door_close", { x: p.pos.x, y: p.pos.y, z: p.pos.z, volume: 0.5 }); }
    this.kind = null;
  }

  say(text) { this.msg = text; this.msgT = 2.2; }

  // ---------- grid and recipes ----------
  // gives the grid back to the inventory (what does not fit stays in the grid)
  returnGrid() {
    const inv = this.game.inventory;
    for (let i = 0; i < this.grid.length; i++) {
      const s = this.grid[i];
      if (!s) continue;
      const left = inv.add(s);
      this.grid[i] = left > 0 ? stack(s.id, left, s.damage) : null;
    }
    inv.changed();
  }
  clearGrid() { this.returnGrid(); this.sel = null; }

  // true when everything in the grid belongs to the recipe layout (so another set can be added on top)
  gridFits(lay) {
    for (let c = 0; c < this.grid.length; c++) {
      const s = this.grid[c];
      if (!s) continue;
      const opts = lay.cells[c];
      if (!opts || !opts.includes(s.id)) return false;
    }
    return true;
  }

  // moves one set of ingredients from the inventory into the grid; false when something is missing
  fillOnce(lay) {
    const inv = this.game.inventory;
    const plan = prepareRecipe(lay, inv.slots);
    if (!plan) return false;
    for (let c = 0; c < plan.grid.length; c++) {
      const p = plan.grid[c], s = this.grid[c];
      if (p && s && (s.id !== p.id || s.count >= maxStack(s.id))) return false;
    }
    inv.setSlots(plan.slots);
    for (let c = 0; c < plan.grid.length; c++) {
      const p = plan.grid[c];
      if (!p) continue;
      if (this.grid[c]) this.grid[c].count++; else this.grid[c] = p;
    }
    inv.changed();
    return true;
  }

  // recipe book choice: ingredients go into the grid (a second choice of the same recipe adds another set);
  // what is missing shows as ghost items. max: then craft as many as possible.
  selectRecipe(entry, max) {
    const lay = this.book.layout(entry, this.gridW);
    const again = this.sel === entry;
    this.sel = entry;
    if (!lay) { this.say(TR("craft.needs_table")); return; }
    if (!this.gridFits(lay)) this.returnGrid();
    const ok = this.fillOnce(lay);
    if (!ok && !again && !matchRecipe(this.grid, this.gridW)) this.say(TR("craft.missing"));
    this.game.sound.play("click", { volume: 0.35 });
    if (max) this.takeResult(true);
  }

  updateResult() {
    const v = this.game.inventory.version;
    if (v === this.resultVer) return;
    this.resultVer = v;
    this.result = this.crafting ? matchRecipe(this.grid, this.gridW) : null;
  }

  // crafts once (into the hand, or the inventory when the hand holds something else) or as often as possible
  // (into the inventory). A recipe chosen in the book refills the grid from the inventory after each craft.
  takeResult(all) {
    const g = this.game, inv = g.inventory;
    let made = 0;
    for (let n = 0; n < (all ? 64 : 1); n++) {
      const r = matchRecipe(this.grid, this.gridW);
      if (!r) break;
      const out = stack(r.id, r.count);
      const c = this.carried;
      if (!all && (!c || canStack(c, out) && c.count + out.count <= maxStack(c.id))) {
        if (c) c.count += out.count; else this.carried = out;
      } else {
        if (!inv.canFit(out)) { if (!made) this.say(TR("inv.full")); break; }
        inv.add(out);
      }
      for (let i = 0; i < this.grid.length; i++) {
        const s = this.grid[i];
        if (!s) continue;
        if (s.id === I.water_bucket || s.id === I.lava_bucket || s.id === I.milk_bucket) { this.grid[i] = stack(I.bucket, 1); continue; }
        if (--s.count <= 0) this.grid[i] = null;
      }
      made++;
      if (this.sel && !matchRecipe(this.grid, this.gridW)) {
        const lay = this.book.layout(this.sel, this.gridW);
        if (lay && this.gridFits(lay)) this.fillOnce(lay);
      }
    }
    if (made) {
      inv.changed();
      g.sound.play("pop", { volume: 0.45 });
      this.flashT = 1;
    }
  }

  // how many crafts the max button makes
  maxCount() {
    if (this.sel) return this.book.craftCount(this, this.sel);
    if (!this.result) return 0;
    let n = 64;
    for (const s of this.grid) if (s) n = Math.min(n, s.count);
    return n;
  }

  // ---------- slot actions ----------
  slotStack(t) {
    if (t.kind === K_PALETTE) return null;
    if (t.kind === K_RESULT) return this.result ? stack(this.result.id, this.result.count) : null;
    if (t.kind === K_TRASH) return null;
    return t.arr[t.i];
  }
  touchedGrid(t) { if (t.arr === this.grid) this.sel = null; }

  leftClick(t) {
    const inv = this.game.inventory;
    if (t.kind === K_PALETTE) {
      if (this.carried) this.carried = null;
      else this.carried = stack(t.id, maxStack(t.id));
      return;
    }
    if (t.kind === K_TRASH) { this.carried = null; inv.changed(); return; }
    if (t.kind === K_RESULT) { this.takeResult(false); return; }
    const arr = t.arr, i = t.i, s = arr[i], c = this.carried;
    if (t.kind === K_OUTPUT) {
      if (!s) return;
      if (!c) { this.carried = s; arr[i] = null; }
      else if (canStack(c, s) && c.count + s.count <= maxStack(c.id)) { c.count += s.count; arr[i] = null; }
      inv.changed();
      return;
    }
    if (t.kind === K_ARMOR && c && !fitsSlot(i, c)) return;
    this.touchedGrid(t);
    if (t.kind === K_ARMOR && c) this.equipSound(c);
    if (!c) { if (s) { this.carried = s; arr[i] = null; } }
    else if (!s) { arr[i] = c; this.carried = null; }
    else if (canStack(c, s)) {
      const n = Math.min(maxStack(s.id) - s.count, c.count);
      s.count += n; c.count -= n;
      if (c.count <= 0) this.carried = null;
    } else { arr[i] = c; this.carried = s; }
    inv.changed();
  }

  rightClick(t) {
    const inv = this.game.inventory;
    if (t.kind === K_PALETTE) {
      if (!this.carried) this.carried = stack(t.id, 1);
      else if (this.carried.id === t.id && this.carried.count < maxStack(t.id)) this.carried.count++;
      return;
    }
    if (t.kind === K_RESULT || t.kind === K_OUTPUT || t.kind === K_TRASH || t.kind === K_ARMOR) { this.leftClick(t); return; }
    this.touchedGrid(t);
    const arr = t.arr, i = t.i, s = arr[i], c = this.carried;
    if (!c) {
      if (!s) return;
      const half = Math.ceil(s.count / 2);
      this.carried = stack(s.id, half, s.damage);
      s.count -= half;
      if (s.count <= 0) arr[i] = null;
    } else if (!s) {
      arr[i] = stack(c.id, 1, c.damage);
      if (--c.count <= 0) this.carried = null;
    } else if (canStack(c, s) && s.count < maxStack(s.id)) {
      s.count++;
      if (--c.count <= 0) this.carried = null;
    } else { arr[i] = c; this.carried = s; }
    inv.changed();
  }

  quickMove(t) {
    const inv = this.game.inventory;
    if (t.kind === K_PALETTE) { inv.add(stack(t.id, maxStack(t.id))); return; }
    if (t.kind === K_RESULT) { this.takeResult(true); return; }
    if (t.kind === K_TRASH) return;
    const arr = t.arr, s = arr[t.i];
    if (!s) return;
    this.touchedGrid(t);
    const copy = clone(s);
    let left;
    if (arr === inv.slots) {
      // equipment out: main inventory first; armor (and a shield) in the survival inventory: straight onto the body
      const eq = this.kind === "inventory" && t.i < ARMOR_SLOT ? this.equipTarget(s) : -1;
      if (t.i >= ARMOR_SLOT) left = addToSlots(inv.slots, copy, ORDER_BACK);
      else if (eq >= 0) { inv.slots[eq] = s; arr[t.i] = null; this.equipSound(s); inv.changed(); return; }
      else if (this.be && this.kind === "chest") left = addToSlots(this.be.slots, copy, ORDER_CHEST);
      else if (this.be && this.kind === "furnace") {
        const target = smeltResult(s.id) !== null ? 0 : fuelSeconds(s.id) > 0 ? 1 : -1;
        left = target >= 0 ? addToSlots(this.be.slots, copy, [target]) : addToSlots(inv.slots, copy, t.i < 9 ? ORDER_MAIN : ORDER_HOTBAR);
      } else left = addToSlots(inv.slots, copy, t.i < 9 ? ORDER_MAIN : ORDER_HOTBAR);
    } else left = addToSlots(inv.slots, copy, ORDER_ALL);
    if (left <= 0) arr[t.i] = null; else arr[t.i].count = left;
    inv.changed();
  }

  // the empty equipment slot a stack would go into by quick move (armor piece / shield), else -1
  equipTarget(s) {
    const inv = this.game.inventory;
    const k = armorSlotOf(s.id);
    if (k >= 0) return inv.slots[k] ? -1 : k;
    return itemDef(s.id)?.shield && !inv.slots[OFFHAND] ? OFFHAND : -1;
  }
  equipSound(s) {
    const a = itemDef(s.id)?.armor;
    if (a) this.game.sound.play(a.tier === 0 ? "step:wool" : "step:stone", { volume: 0.8 });
  }

  // a slot that can take part of the carried stack (for spreading)
  accepts(t) {
    const c = this.carried;
    if (!c || t.type !== T_SLOT || t.kind !== K_NORMAL) return false;
    const s = t.arr[t.i];
    return !s || canStack(c, s) && s.count < maxStack(s.id);
  }
  isPainted(key) { for (let k = 0; k < this.paintedN; k++) if (this.painted[k] === key) return true; return false; }
  // adds a slot to the spread; even: the stack is split on release, so never more slots than items
  paint(t, even) {
    if (this.isPainted(t.key) || !this.accepts(t)) return false;
    if (even && this.paintedN >= this.carried.count) return false;
    this.painted[this.paintedN++] = t.key;
    return true;
  }
  // spreads the carried stack evenly over the painted slots
  distribute() {
    const c = this.carried, n = this.paintedN;
    this.paintedN = 0;
    if (!c || !n) return;
    const per = Math.max(1, Math.floor(c.count / n)), max = maxStack(c.id);
    for (let k = 0; k < n && c.count > 0; k++) {
      const t = this.findKey(this.painted[k]);
      if (!t || t.type !== T_SLOT) continue;
      const s = t.arr[t.i];
      this.touchedGrid(t);
      if (!s) { const q = Math.min(per, max, c.count); t.arr[t.i] = stack(c.id, q, c.damage); c.count -= q; }
      else if (canStack(c, s)) { const q = Math.min(per, max - s.count, c.count); s.count += q; c.count -= q; }
    }
    if (c.count <= 0) this.carried = null;
    this.game.inventory.changed();
  }

  // double click / double tap: gathers the same item from the inventory (and the chest) into the hand
  collect() {
    const c = this.carried;
    if (!c) return;
    const max = maxStack(c.id), inv = this.game.inventory;
    const arrs = this.be && this.kind === "chest" ? [inv.slots, this.be.slots] : [inv.slots];
    for (let pass = 0; pass < 2 && c.count < max; pass++) {
      for (const arr of arrs) for (let i = 0; i < (arr === inv.slots ? ARMOR_SLOT : arr.length) && c.count < max; i++) {
        const s = arr[i];
        if (!s || !canStack(c, s) || pass === 0 && s.count >= max) continue;
        const q = Math.min(max - c.count, s.count);
        c.count += q; s.count -= q;
        if (s.count <= 0) arr[i] = null;
      }
    }
    inv.changed();
  }

  // puts what is still in the hand back where a drag started (merging when it can)
  returnCarried(arr, i) {
    const c = this.carried;
    if (!c || !arr) return;
    const s = arr[i];
    if (!s) { arr[i] = c; this.carried = null; }
    else if (canStack(c, s)) {
      const q = Math.min(maxStack(s.id) - s.count, c.count);
      s.count += q; c.count -= q;
      if (c.count <= 0) this.carried = null;
    }
    this.game.inventory.changed();
  }

  dropCarried(one) {
    const c = this.carried;
    if (!c) return;
    const g = this.game;
    if (one && c.count > 1) {
      if (this.kind !== "creative") g.throwStack(stack(c.id, 1, c.damage));
      c.count--;
    } else {
      if (this.kind !== "creative") g.throwStack(c);
      this.carried = null;
    }
    g.inventory.changed();
  }

  dropFromSlot(t, all) {
    if (!t || t.type !== T_SLOT || (t.kind !== K_NORMAL && t.kind !== K_OUTPUT && t.kind !== K_ARMOR)) return;
    const s = t.arr[t.i];
    if (!s) return;
    const n = all ? s.count : 1;
    if (this.kind !== "creative") this.game.throwStack(stack(s.id, n, s.damage));
    s.count -= n;
    if (s.count <= 0) t.arr[t.i] = null;
    this.touchedGrid(t);
    this.game.inventory.changed();
  }

  swapHotbar(t, k) {
    if (!t || t.type !== T_SLOT || (t.kind !== K_NORMAL && t.kind !== K_ARMOR)) return;
    const inv = this.game.inventory;
    if (t.arr === inv.slots && t.i === k) return;
    if (t.kind === K_ARMOR && !fitsSlot(t.i, inv.slots[k])) return;
    const s = t.arr[t.i];
    t.arr[t.i] = inv.slots[k];
    inv.slots[k] = s;
    this.touchedGrid(t);
    inv.changed();
  }

  // how: 1 primary (A / left click / tap), 2 secondary (Y / right click / hold), 3 quick (ZR / shift-click)
  activate(t, how) {
    if (!t) return;
    switch (t.type) {
      case T_SLOT:
        if (how === 3) this.quickMove(t); else if (how === 2) this.rightClick(t); else this.leftClick(t);
        break;
      case T_RECIPE: this.selectRecipe(t.entry, how === 3); break;
      case T_TAB: this.setTab(t.panel, t.i); this.game.sound.play("click", { volume: 0.3 }); break;
      case T_SEARCH: this.editSearch(t.panel); break;
      case T_TOGGLE:
        this.book.onlyCraftable = !this.book.onlyCraftable; this.book.scroll = 0;
        this.game.sound.play("click", { volume: 0.3 });
        break;
      case T_BUTTON:
        if (t.act === B_CLOSE) { this.tp = null; this.game.closeScreen(); }
        else if (t.act === B_BOOK) this.toggleBook();
        else if (t.act === B_MAX) this.takeResult(true);
        else if (t.act === B_CLEAR) this.clearGrid();
        else if (t.act === B_SEARCH_CLEAR) { if (t.panel === P_BOOK) { this.book.search = ""; this.book.scroll = 0; } else { this.csearch = ""; this.cscroll = 0; } }
        break;
    }
  }

  toggleBook() { this.book.visible = !this.book.visible; this.game.sound.play("click", { volume: 0.3 }); }

  setTab(panel, t) {
    if (panel === P_CREATIVE) { t = (t + 5) % 5; if (t !== this.ctab) { this.ctab = t; this.cscroll = 0; } }
    else this.book.setTab(t);
  }

  editSearch(panel) {
    const creative = panel === P_CREATIVE || this.kind === "creative";
    // Nexvyn OS text dialog and keyboard (not the console's blocking system keyboard)
    ui.prompt(TR("craft.search"), "", creative ? this.csearch : this.book.search, t => {
      if (t === null || t === undefined) return;
      t = String(t).slice(0, 32);
      if (creative) { this.csearch = t; this.cscroll = 0; if (t) this.ctab = 0; }
      else { this.book.search = t; this.book.scroll = 0; if (t) this.book.tab = 0; }
    });
  }

  paletteList() {
    const q = this.csearch.trim().toLocaleLowerCase();
    const c = this.pcache;
    if (c && c.tab === this.ctab && c.q === q) return c.list;
    const src = this.pal[this.ctab];
    const list = q ? src.filter(id => itemName(id).toLocaleLowerCase().includes(q)) : src;
    this.pcache = { tab: this.ctab, q, list };
    return list;
  }

  getScroll(p) { return p === P_BOOK ? this.book.scroll : p === P_CREATIVE ? this.cscroll : 0; }
  setScroll(p, v) {
    v = Math.max(0, Math.min(this.maxScroll[p], v));
    if (p === P_BOOK) this.book.scroll = v; else if (p === P_CREATIVE) this.cscroll = v;
  }
  // the scrolling panel under a point (wheel), or the one of this screen
  scrollPanelAt(x, y) {
    for (let k = 0; k < this.np; k++) {
      const o = k * 4, p = this.panels;
      if (x >= p[o] && x < p[o] + p[o + 2] && y >= p[o + 1] && y < p[o + 1] + p[o + 3]) return k === 0 && this.np > 1 ? (this.kind === "creative" ? P_CREATIVE : P_BOOK) : 0;
    }
    return 0;
  }
  defaultScrollPanel() { return this.kind === "creative" ? P_CREATIVE : this.crafting && this.book.visible ? P_BOOK : 0; }

  // ---------- targets ----------
  add(type, x, y, w, h, panel, sub, i) {
    let t = this.items[this.n];
    if (!t) { t = newTarget(); this.items[this.n] = t; }
    this.n++;
    t.type = type; t.kind = 0; t.x = x; t.y = y; t.w = w; t.h = h; t.arr = null; t.i = i; t.id = 0;
    t.panel = panel; t.act = 0; t.row = -1; t.rows = 0; t.entry = null;
    t.key = ((type * 8 + sub) * 8 + panel) * 10000 + i;
    return t;
  }
  addPanel(x, y, w, h) {
    const o = this.np * 4;
    this.panels[o] = x; this.panels[o + 1] = y; this.panels[o + 2] = w; this.panels[o + 3] = h;
    this.np++;
  }
  targetAt(x, y) {
    for (let k = this.n - 1; k >= 0; k--) {
      const t = this.items[k];
      if (x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) return k;
    }
    return -1;
  }
  findKey(key) {
    if (key < 0) return null;
    for (let k = 0; k < this.n; k++) if (this.items[k].key === key) return this.items[k];
    return null;
  }
  inPanels(x, y) {
    for (let k = 0; k < this.np; k++) {
      const o = k * 4, p = this.panels;
      if (x >= p[o] && x < p[o] + p[o + 2] && y >= p[o + 1] && y < p[o + 1] + p[o + 3]) return true;
    }
    return false;
  }
  hot(t) { return t.key === this.hoverKey || (this.lastInput === "pad" && this.cursor >= 0 && t.key === this.curKey); }

  // ---------- pointer input (main.js routes mouse and touch events here while the screen is open) ----------
  pointer(e) {
    if (!this.isOpen) return false;
    if (e.touch) return this.touchEvent(e);
    this.mouseEvent(e);
    return false;   // mouse events still reach Input as before
  }

  mouseEvent(e) {
    this.mx = e.x; this.my = e.y;
    this.mouseActive = true;
    this.lastInput = "mouse";
    const right = e.button === "right";
    if (e.type === "mousemove") {
      const md = this.md;
      if (md && md.paint) {
        const k = this.targetAt(e.x, e.y);
        if (k >= 0) {
          const t = this.items[k];
          if (md.right) { if (this.paint(t, false)) this.rightClick(t); }
          else this.paint(t, true);
        }
      }
      return;
    }
    const inp = this.app.input;
    const shift = !!e.shift || inp.key("shift") || inp.key("lshift");
    if (e.type === "mousedown") {
      this.cursor = -1;
      const k = this.targetAt(e.x, e.y);
      if (k < 0) {
        if (!this.inPanels(e.x, e.y)) this.dropCarried(right);
        return;
      }
      const t = this.items[k];
      if (t.type !== T_SLOT) { this.md = { press: t.key, right, shift }; return; }
      const now = sys.time();
      if (shift && (t.kind === K_RESULT || !this.carried)) { this.quickMove(t); return; }
      if (!right && this.carried && t.kind === K_NORMAL && t.key === this.lastTapKey && now - this.lastTapT < DOUBLE && this.lastTapPicked) {
        this.collect(); this.lastTapT = 0; return;
      }
      if (this.carried && this.accepts(t)) {
        this.md = { paint: true, right };
        this.paintedN = 0;
        this.paint(t, !right);
        if (right) this.rightClick(t);
        this.lastTapKey = t.key; this.lastTapT = now; this.lastTapPicked = false;
        return;
      }
      const had = !!this.carried;
      if (right) this.rightClick(t); else this.leftClick(t);
      this.lastTapKey = t.key; this.lastTapT = now; this.lastTapPicked = !had && !!this.carried;
      return;
    }
    if (e.type === "mouseup") {
      const md = this.md;
      this.md = null;
      if (!md) return;
      if (md.press !== undefined) {
        const k = this.targetAt(e.x, e.y);
        if (k >= 0 && this.items[k].key === md.press) this.activate(this.items[k], md.shift ? 3 : md.right ? 2 : 1);
        return;
      }
      if (md.paint) {
        if (md.right) { this.paintedN = 0; return; }
        if (this.paintedN > 1) this.distribute();
        else {
          const t = this.findKey(this.painted[0]);
          this.paintedN = 0;
          if (t) this.leftClick(t);
        }
      }
    }
  }

  // finger id of a touch mousedown (SDK 1.16 e.touches), null when the system does not say
  fingerOf(e) {
    const ts = e.touches;
    if (!ts || !ts.length) return null;
    if (ts.length === 1) return ts[0].id;
    let best = null, bd = Infinity;
    for (const f of ts) {
      if (f.phase === "began") return f.id;
      const d = Math.abs(f.x - e.x) + Math.abs(f.y - e.y);
      if (d < bd) { bd = d; best = f.id; }
    }
    return best;
  }
  fingerIn(e, id) {
    const ts = e.touches;
    if (!ts) return null;
    for (const f of ts) if (f.id === id) return f;
    return null;
  }

  touchEvent(e) {
    this.lastInput = "touch";
    this.mouseActive = false;
    this.hoverKey = -1;
    let t = this.tp;
    if (e.type === "mousedown") {
      if (t) {
        // a second finger while the first is still down: ignore it. Without finger ids (older systems) a new
        // press means the old one ended without its mouseup.
        const f = t.id !== null ? this.fingerIn(e, t.id) : null;
        if (f && f.phase !== "ended") return true;
        this.finishTouch(t, t.x, t.y, true);
      }
      this.cursor = -1;
      const k = this.targetAt(e.x, e.y), tg = k >= 0 ? this.items[k] : null;
      this.tp = {
        id: this.fingerOf(e), x0: e.x, y0: e.y, x: e.x, y: e.y, t0: sys.time(), target: tg ? tg.key : -1,
        moved: 0, mode: 0, fromArr: null, fromI: 0, panel: tg ? tg.panel : 0, scroll0: tg ? this.getScroll(tg.panel) : 0,
      };
      return true;
    }
    if (!t) return true;
    let x = e.x, y = e.y;
    if (t.id !== null && e.touches && e.touches.length) {
      const f = this.fingerIn(e, t.id);
      if (f) {
        x = f.x; y = f.y;
        if (e.type === "mouseup" && f.phase !== "ended") return true;   // another finger was lifted
      } else if (e.type === "mousemove") return true;                  // another finger moved
    }
    if (e.type === "mousemove") { this.touchMove(t, x, y); return true; }
    if (e.type === "mouseup") { this.tp = null; this.finishTouch(t, x, y, false); return true; }
    return true;
  }

  touchMove(t, x, y) {
    const u = this.u;
    t.moved = Math.max(t.moved, Math.hypot(x - t.x0, y - t.y0));
    t.x = x; t.y = y;
    if (!t.mode && t.moved > MOVE * u) {
      const tg = this.findKey(t.target);
      const vertical = Math.abs(y - t.y0) > Math.abs(x - t.x0);
      if (tg && (tg.type === T_RECIPE || tg.kind === K_PALETTE && tg.type === T_SLOT) && !this.carried && (vertical || tg.type === T_RECIPE)) t.mode = M_SCROLL;
      else if (tg && tg.type === T_SLOT && this.carried && this.accepts(tg)) { t.mode = M_PAINT; this.paintedN = 0; this.paint(tg, true); }
      else if (tg && tg.type === T_SLOT && !this.carried) {
        const had = tg.kind === K_NORMAL || tg.kind === K_OUTPUT || tg.kind === K_ARMOR ? !!tg.arr[tg.i] : false;
        this.leftClick(tg);
        if (this.carried) { t.mode = M_DRAG; if (had) { t.fromArr = tg.arr; t.fromI = tg.i; } }
        else t.mode = M_NONE;
      } else t.mode = this.carried ? M_DRAG : M_NONE;
    }
    if (t.mode === M_SCROLL) this.setScroll(t.panel, t.scroll0 - Math.round((y - t.y0) / this.S));
    else if (t.mode === M_PAINT || t.mode === M_PAINT_ONE) {
      const k = this.targetAt(x, y);
      if (k >= 0) {
        const tg = this.items[k];
        if (t.mode === M_PAINT_ONE) { if (this.paint(tg, false)) this.rightClick(tg); }
        else this.paint(tg, true);
      }
    }
  }

  finishTouch(t, x, y, cancelled) {
    const k = this.targetAt(x, y), tg = k >= 0 ? this.items[k] : null;
    switch (t.mode) {
      case M_SCROLL: case M_NONE: return;
      case M_PAINT_ONE: this.paintedN = 0; return;
      case M_PAINT:
        if (this.paintedN > 1) this.distribute();
        else { const p = this.findKey(this.painted[0]); this.paintedN = 0; if (p && !cancelled) this.leftClick(p); }
        return;
      case M_DRAG:
        if (!cancelled && tg && tg.type === T_SLOT) { if (tg.kind !== K_RESULT) this.leftClick(tg); }
        else if (!cancelled && !this.inPanels(x, y)) this.dropCarried(false);
        if (this.carried && t.fromArr) this.returnCarried(t.fromArr, t.fromI);
        return;
    }
    if (cancelled) return;
    // a tap
    if (!tg) { if (!this.inPanels(x, y)) this.dropCarried(false); return; }
    if (tg.type === T_SLOT) {
      const now = sys.time();
      if (this.carried && tg.kind === K_NORMAL && tg.key === this.lastTapKey && now - this.lastTapT < DOUBLE && this.lastTapPicked) {
        this.collect(); this.lastTapT = 0; return;
      }
      const had = !!this.carried;
      this.leftClick(tg);
      this.lastTapKey = tg.key; this.lastTapT = now; this.lastTapPicked = !had && !!this.carried;
      if (this.carried || this.slotStack(tg)) { this.touchTipKey = tg.key; this.touchTipT = 1.6; }
      return;
    }
    if (tg.type === T_RECIPE) { this.touchTipKey = tg.key; this.touchTipT = 1.6; }
    this.activate(tg, 1);
  }

  // long press: take half / put one down (then slide to put one into each slot); on the result: craft max;
  // on a recipe: show what it needs
  touchFrame() {
    const t = this.tp;
    if (!t || t.mode || t.moved > MOVE * this.u || sys.time() - t.t0 < HOLD) return;
    const tg = this.findKey(t.target);
    t.mode = M_NONE;
    if (!tg) return;
    const snd = () => this.game.sound.play("click", { volume: 0.4 });
    if (tg.type === T_RECIPE) { this.touchTipKey = tg.key; this.touchTipT = 2.5; snd(); return; }
    if (tg.type !== T_SLOT) return;
    if (tg.kind === K_RESULT) { this.takeResult(true); return; }
    if (this.carried && tg.kind === K_NORMAL) {
      this.paintedN = 0; this.paint(tg, false); this.rightClick(tg);
      t.mode = M_PAINT_ONE; snd();
      return;
    }
    if (!this.carried) {
      this.rightClick(tg);
      if (this.carried) { t.mode = M_DRAG; if (tg.kind === K_NORMAL || tg.kind === K_ARMOR) { t.fromArr = tg.arr; t.fromI = tg.i; } snd(); }
    }
  }

  // ---------- frame ----------
  update(dt) {
    const g = this.game, inp = this.app.input;
    if (!this.isOpen || !g) return;
    if (inp.inventoryPressed() || input.pressed("b") || inp.keyPressed("escape")) { g.closeScreen(); return; }
    this.msgT = Math.max(0, this.msgT - dt);
    this.flashT = Math.max(0, this.flashT - dt * 3);
    this.touchTipT = Math.max(0, this.touchTipT - dt);
    this.touchFrame();
    const m = inp.mouse;
    if (m) { m.lookDx = 0; m.lookDy = 0; }   // right drags here must not turn the camera after closing
    if (!this.n) return;   // nothing drawn yet

    // wheel: the list under the mouse
    if (inp.wheel) {
      const p = this.scrollPanelAt(this.mx, this.my) || this.defaultScrollPanel();
      if (p) this.setScroll(p, this.getScroll(p) + inp.wheel);
      inp.wheel = 0;
    }
    // keyboard
    const hov = this.mouseActive ? this.findKey(this.hoverKey) : null;
    if (this.crafting && inp.keyPressed("r")) this.toggleBook();
    if (inp.keyPressed("f")) this.editSearch(this.kind === "creative" ? P_CREATIVE : P_BOOK);
    if (inp.keyPressed("tab")) this.setTab(this.kind === "creative" ? P_CREATIVE : P_BOOK, (this.kind === "creative" ? this.ctab : this.book.tab) + 1);
    if (inp.keyPressed("q")) this.dropFromSlot(hov || (this.cursor >= 0 ? this.items[this.cursor] : null), inp.key("ctrl"));
    for (let d = 1; d <= 9; d++) if (inp.keyPressed(String(d))) this.swapHotbar(hov || (this.cursor >= 0 ? this.items[this.cursor] : null), d - 1);

    // controller
    const moved = this.navigate(dt);
    const anyPad = moved || input.pressed("a") || input.pressed("y") || input.pressed("zr") || input.pressed("zl") || input.pressed("l") || input.pressed("r") || input.pressed("minus");
    if (anyPad) { this.lastInput = "pad"; this.mouseActive = false; this.hoverKey = -1; }
    if (this.cursor < 0 && (input.pressed("a") || input.pressed("y") || input.pressed("zr"))) { this.placeCursor(); return; }
    const cur = this.cursor >= 0 && this.cursor < this.n ? this.items[this.cursor] : null;
    if (cur) {
      if (input.pressed("a")) this.activate(cur, 1);
      else if (input.pressed("y")) this.activate(cur, 2);
      else if (input.pressed("zr")) this.activate(cur, 3);
      if (!this.isOpen) return;
      if (input.down("a") && cur.type === T_SLOT && cur.kind === K_RESULT) {
        this.holdA += dt;
        if (this.holdA > 0.5 && !this.holdFired) { this.holdFired = true; this.takeResult(true); }
      } else { this.holdA = 0; this.holdFired = false; }
    }
    if (input.pressed("zl") && this.crafting) this.clearGrid();
    if (input.pressed("l") || input.pressed("r")) {
      const d = input.pressed("l") ? -1 : 1;
      if (this.kind === "creative") this.setTab(P_CREATIVE, this.ctab + d);
      else if (this.crafting) { if (!this.book.visible) this.book.visible = true; this.book.setTab(this.book.tab + d); }
      this.game.sound.play("click", { volume: 0.3 });
    }
    if (input.pressed("minus")) { if (this.crafting) this.toggleBook(); else if (this.kind === "creative") this.editSearch(P_CREATIVE); }
    // right stick scrolls the list in focus (or the screen's list)
    const [, ry] = input.stick("right");
    if (Math.abs(ry) > 0.3) {
      const p = cur && cur.panel !== P_MAIN ? cur.panel : this.defaultScrollPanel();
      this.scrollAcc = (this.scrollAcc || 0) - ry * dt * 9;
      if (Math.abs(this.scrollAcc) >= 1) { const s = Math.trunc(this.scrollAcc); this.scrollAcc -= s; if (p) this.setScroll(p, this.getScroll(p) + s); }
    } else this.scrollAcc = 0;
  }

  placeCursor() {
    this.cursor = this.startIdx >= 0 && this.startIdx < this.n ? this.startIdx : 0;
    this.curKey = this.items[this.cursor].key;
    this.lastInput = "pad";
  }

  // controller focus: spatial movement between all targets; at the edge of a list it scrolls first
  navigate(dt) {
    const [sx, sy] = input.stick("left");
    let dx = 0, dy = 0;
    if (input.pressed("left")) dx = -1; else if (input.pressed("right")) dx = 1;
    if (input.pressed("up")) dy = -1; else if (input.pressed("down")) dy = 1;
    if (!dx && !dy && Math.hypot(sx, sy) > 0.6) {
      this.repeat -= dt;
      if (!this.stickHeld || this.repeat <= 0) {
        this.repeat = this.stickHeld ? 0.11 : 0.32;
        this.stickHeld = true;
        if (Math.abs(sx) > Math.abs(sy)) dx = Math.sign(sx); else dy = -Math.sign(sy);
      }
    } else if (Math.hypot(sx, sy) <= 0.6) { this.repeat = 0; this.stickHeld = false; }
    if (!dx && !dy) return false;
    if (this.cursor < 0 || this.cursor >= this.n) { this.placeCursor(); return true; }
    const cur = this.items[this.cursor];
    if (dy && cur.row >= 0) {
      const p = cur.panel, sc = this.getScroll(p);
      if (dy > 0 && cur.row === cur.rows - 1 && sc < this.maxScroll[p]) { this.setScroll(p, sc + 1); return true; }
      if (dy < 0 && cur.row === 0 && sc > 0) { this.setScroll(p, sc - 1); return true; }
    }
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
    let best = -1, bd = Infinity;
    for (let k = 0; k < this.n; k++) {
      if (k === this.cursor) continue;
      const s = this.items[k];
      const vx = s.x + s.w / 2 - cx, vy = s.y + s.h / 2 - cy;
      const along = vx * dx + vy * dy;
      if (along <= 1) continue;
      const across = Math.abs(dx ? vy : vx);
      const d = along + across * 2.5;
      if (d < bd) { bd = d; best = k; }
    }
    if (best >= 0) { this.cursor = best; this.curKey = this.items[best].key; }
    return true;
  }

  // keeps the focus on the same target after the layout was rebuilt (tabs, scrolling, resizing)
  restoreCursor() {
    if (this.cursor < 0) return;
    if (!this.n) { this.cursor = -1; return; }
    for (let k = 0; k < this.n; k++) if (this.items[k].key === this.curKey) { this.cursor = k; return; }
    // the target is gone (shorter list): nearest target of the same type and panel, else clamp
    const type = Math.floor(this.curKey / 640000), panel = Math.floor(this.curKey / 10000) % 8;
    let best = -1;
    for (let k = 0; k < this.n; k++) { const t = this.items[k]; if (t.type === type && t.panel === panel) best = k; }
    this.cursor = best >= 0 ? best : Math.min(this.cursor, this.n - 1);
    this.curKey = this.items[this.cursor].key;
  }

  // ---------- drawing ----------
  draw(w, h, dt) {
    const g = this.game;
    if (!g || !this.kind) return;
    this.time += dt;
    this.openT = Math.min(1, this.openT + dt / 0.22);
    const e = T.easeOut(this.openT);
    this.updateResult();
    // hover from the last frame's targets (the layout barely moves between frames)
    if (this.tp) { const k = this.targetAt(this.tp.x, this.tp.y); this.hoverKey = k >= 0 ? this.items[k].key : -1; }
    else if (this.mouseActive) { const k = this.targetAt(this.mx, this.my); this.hoverKey = k >= 0 ? this.items[k].key : -1; }
    else this.hoverKey = -1;

    const kind = this.kind, creative = kind === "creative";
    const side = creative ? 2 : this.crafting && this.book.visible ? 1 : 0;
    const sideW0 = side === 2 ? PAD0 * 2 + CCOLS * S0 + 12 : side === 1 ? PAD0 * 2 + BCOLS * S0 + 12 : 0;
    const mainW0 = PAD0 * 2 + 9 * S0;
    const totW0 = mainW0 + (side ? sideW0 + GAP0 : 0);
    const k = this.app.uiScale(w, h);
    // the survival inventory is one slot row taller (four armor slots beside the doll)
    const H0k = kind === "inventory" ? H0 + S0 : H0;
    // at least 44 px slots at 720p while the window has room; smaller windows shrink everything
    const u = Math.max(0.3, Math.min(Math.max(k, 0.88), (w - 16) / totW0, (h - 44) / H0k));
    this.u = u;
    const S = S0 * u, pad = PAD0 * u, H = H0k * u;
    this.S = S;
    const mainW = mainW0 * u, sideW = sideW0 * u, totW = mainW + (side ? sideW + GAP0 * u : 0);
    const x0 = Math.round((w - totW) / 2);
    const y0 = Math.round(Math.max(4 * u, (h - H - 22 * u) / 2) + (1 - e) * 26 * u);

    this.n = 0; this.np = 0; this.startIdx = -1;
    if (e < 1) gfx.alpha(e);
    T.backdrop(w, h);
    let mx = x0;
    if (side === 1) { this.drawBook(x0, y0, sideW, H, u, S, pad); mx = x0 + sideW + GAP0 * u; }
    else if (side === 2) { this.drawCreative(x0, y0, sideW, H, u, S, pad); mx = x0 + sideW + GAP0 * u; }
    this.drawMain(mx, y0, mainW, H, u, S, pad);
    this.restoreCursor();
    this.drawOverlays(w, h, dt, u, S, y0 + H);
    if (e < 1) gfx.unalpha();
  }

  // the slot box of a target and its stack
  drawSlot(t, st, u, special) {
    const b = 2 * u, s = t.w - b * 2;
    const hl = this.isPainted(t.key) ? 2 : special && st ? 3 : this.hot(t) ? 1 : 0;
    T.slot(t.x + b, t.y + b, s, u, hl);
    if (hl === 3 && this.hot(t)) { gfx.color(T.C.hover); gfx.rect(t.x + b, t.y + b, s, s, 7 * u); }
    T.item(st, t.x + b, t.y + b, s, u);
  }

  drawTabs(x, y, w, th, u, panel, active) {
    const tw = w / 5;
    for (let i = 0; i < 5; i++) {
      const t = this.add(T_TAB, x + i * tw, y, tw, th, panel, 0, i);
      T.tab(t.x + 2 * u, t.y, t.w - 4 * u, t.h, u, TAB_ICONS[i], active === i, this.hot(t));
    }
  }

  drawSearch(x, y, w, sh, u, panel, text) {
    const t = this.add(T_SEARCH, x, y - 4 * u, w, sh + 8 * u, panel, 0, 0);
    T.field(x, y, w, sh, u, text, TR("craft.search"), this.hot(t));
    if (text) this.add(T_BUTTON, x + w - sh - 8 * u, y - 4 * u, sh + 8 * u, sh + 8 * u, panel, B_SEARCH_CLEAR, 0).act = B_SEARCH_CLEAR;
  }

  drawFooter(x, y, w, u, tab, count) {
    const key = tab * 100000 + count;
    if (key !== this.footerKey) { this.footerKey = key; this.footer = TR(TAB_KEYS[tab]) + "  ·  " + count; }
    gfx.color(T.C.text3); gfx.text(this.footer, x, y, 12 * u, "semibold");
  }

  drawBook(x, y, w, h, u, S, pad) {
    T.panel(x, y, w, h, u);
    this.addPanel(x, y, w, h);
    const bk = this.book, list = bk.list(this);
    const th = 46 * u, ty = y + pad;
    this.drawTabs(x + pad, ty, w - pad * 2, th, u, P_BOOK, bk.tab);
    const sy = ty + th + 8 * u, sh = 36 * u, tgw = 44 * u;
    this.drawSearch(x + pad, sy, w - pad * 2 - tgw - 6 * u, sh, u, P_BOOK, bk.search);
    const tg = this.add(T_TOGGLE, x + w - pad - tgw, sy - 4 * u, tgw, sh + 8 * u, P_BOOK, 0, 0);
    T.button(tg.x, sy, tg.w, sh, u, null, "filter_alt", this.hot(tg) ? 1 : 0, bk.onlyCraftable);
    // recipe grid
    const gx = x + pad, gy = sy + sh + 8 * u, footer = 20 * u;
    const rows = Math.max(1, Math.floor((y + h - pad - footer - gy) / S));
    const total = Math.ceil(list.length / BCOLS);
    this.maxScroll[P_BOOK] = Math.max(0, total - rows);
    bk.scroll = Math.max(0, Math.min(bk.scroll, this.maxScroll[P_BOOK]));
    const b = 2 * u, s = S - b * 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < BCOLS; c++) {
      const idx = (bk.scroll + r) * BCOLS + c;
      if (idx >= list.length) break;
      const en = list[idx];
      const t = this.add(T_RECIPE, gx + c * S, gy + r * S, S, S, P_BOOK, 0, r * BCOLS + c);
      t.entry = en; t.row = r; t.rows = rows;
      if (this.startIdx < 0) this.startIdx = this.n - 1;
      const st = bk.stateOf(en), on = this.sel === en;
      T.slot(t.x + b, t.y + b, s, u, this.hot(t) ? 1 : 0);
      if (st === ST_MISSING) { gfx.color(T.C.redTint); gfx.rect(t.x + b, t.y + b, s, s, 7 * u); }
      const pd = s * 0.14;
      if (st !== ST_OK) gfx.alpha(st === ST_TABLE ? 0.3 : 0.5);
      drawIcon(en.id, t.x + b + pd, t.y + b + pd, s - pd * 2);
      if (st !== ST_OK) gfx.unalpha();
      if (st === ST_TABLE) drawIcon(B.crafting_table, t.x + b + s * 0.56, t.y + b + s * 0.56, s * 0.4);
      else if (en.count > 1) shadowText(T.countText(en.count), t.x + b, t.y + b + s - 13 * u, 11 * u, st === ST_OK ? "#FFFFFF" : "#C9CED8", "right", s - 3 * u);
      if (on) { gfx.color(T.C.accent); gfx.rectLine(t.x + b - u, t.y + b - u, s + 2 * u, s + 2 * u, 8 * u, 2.5 * u); }
    }
    if (!list.length) {
      gfx.color(T.C.text3);
      gfx.wrap(TR(bk.onlyCraftable ? "craft.none_craftable" : "craft.no_results"), gx + 8 * u, gy + S * 0.6, BCOLS * S - 16 * u, 13 * u, "sans", "center");
    }
    if (this.maxScroll[P_BOOK] > 0) T.scrollbar(x + w - pad + 2 * u, gy, rows * S, u, bk.scroll / this.maxScroll[P_BOOK], rows / total);
    this.drawFooter(gx + 2 * u, y + h - pad - 14 * u, w, u, bk.tab, list.length);
  }

  drawCreative(x, y, w, h, u, S, pad) {
    T.panel(x, y, w, h, u);
    this.addPanel(x, y, w, h);
    const list = this.paletteList();
    const th = 46 * u, ty = y + pad;
    this.drawTabs(x + pad, ty, w - pad * 2, th, u, P_CREATIVE, this.ctab);
    const sy = ty + th + 8 * u, sh = 36 * u;
    this.drawSearch(x + pad, sy, w - pad * 2, sh, u, P_CREATIVE, this.csearch);
    const gx = x + pad, gy = sy + sh + 8 * u, footer = 20 * u;
    const rows = Math.max(1, Math.floor((y + h - pad - footer - gy) / S));
    const total = Math.ceil(list.length / CCOLS);
    this.maxScroll[P_CREATIVE] = Math.max(0, total - rows);
    this.cscroll = Math.max(0, Math.min(this.cscroll, this.maxScroll[P_CREATIVE]));
    const b = 2 * u, s = S - b * 2, pd = s * 0.13;
    for (let r = 0; r < rows; r++) for (let c = 0; c < CCOLS; c++) {
      const idx = (this.cscroll + r) * CCOLS + c;
      if (idx >= list.length) break;
      const t = this.add(T_SLOT, gx + c * S, gy + r * S, S, S, P_CREATIVE, A_PAL, r * CCOLS + c);
      t.kind = K_PALETTE; t.id = list[idx]; t.row = r; t.rows = rows;
      if (this.startIdx < 0) this.startIdx = this.n - 1;
      T.slot(t.x + b, t.y + b, s, u, this.hot(t) ? 1 : 0);
      drawIcon(t.id, t.x + b + pd, t.y + b + pd, s - pd * 2);
    }
    if (!list.length) { gfx.color(T.C.text3); gfx.wrap(TR("craft.no_results"), gx + 8 * u, gy + S * 0.6, CCOLS * S - 16 * u, 13 * u, "sans", "center"); }
    if (this.maxScroll[P_CREATIVE] > 0) T.scrollbar(x + w - pad + 2 * u, gy, rows * S, u, this.cscroll / this.maxScroll[P_CREATIVE], rows / total);
    this.drawFooter(gx + 2 * u, y + h - pad - 14 * u, w, u, this.ctab, list.length);
  }

  drawMain(x, y, w, h, u, S, pad) {
    const g = this.game, inv = g.inventory, kind = this.kind;
    T.panel(x, y, w, h, u);
    this.addPanel(x, y, w, h);
    // title row: title, recipe book toggle, close
    const ty = y + pad;
    gfx.color(T.C.text); gfx.text(TR(TITLES[kind] || "ui.crafting"), x + pad + 4 * u, ty + 9 * u, 19 * u, "bold");
    const cb = this.add(T_BUTTON, x + w - pad - 44 * u + 6 * u, ty - 6 * u, 44 * u, 44 * u, P_MAIN, B_CLOSE, 0);
    cb.act = B_CLOSE;
    T.roundButton(cb.x + 22 * u, cb.y + 22 * u, 16 * u, u, "close", "#C8414A", this.hot(cb) ? 1 : 0);
    if (this.crafting) {
      const bb = this.add(T_BUTTON, cb.x - 52 * u, ty - 6 * u, 46 * u, 44 * u, P_MAIN, B_BOOK, 0);
      bb.act = B_BOOK;
      T.button(bb.x, bb.y + 4 * u, bb.w, 36 * u, u, null, "menu_book", this.hot(bb) ? 1 : 0, this.book.visible);
    }
    const ay = y + pad + TITLE0 * u, ax = x + pad;
    const rows = kind === "inventory" ? 4 : 3;
    if (kind === "inventory") this.drawEquip(ax, ay, u, S);
    else if (this.crafting) this.drawCraft(ax, ay, u, S, false);
    else if (kind === "furnace") this.drawFurnace(ax, ay, u, S);
    else if (kind === "chest") {
      for (let i = 0; i < 27; i++) {
        const t = this.add(T_SLOT, ax + (i % 9) * S, ay + Math.floor(i / 9) * S, S, S, P_MAIN, A_BE, i);
        t.arr = this.be.slots;
        if (i === 0 && this.startIdx < 0) this.startIdx = this.n - 1;
        this.drawSlot(t, t.arr[i], u, false);
      }
    }
    // player inventory: 27 storage slots and the hotbar
    const ly = ay + S * rows + 10 * u;
    gfx.color(T.C.text2); gfx.text(TR("inv.inventory"), ax + 4 * u, ly + 2 * u, 13 * u, "semibold");
    const iy = ly + 20 * u;
    for (let i = 9; i < 36; i++) {
      const t = this.add(T_SLOT, ax + ((i - 9) % 9) * S, iy + Math.floor((i - 9) / 9) * S, S, S, P_MAIN, A_INV, i);
      t.arr = inv.slots;
      this.drawSlot(t, inv.slots[i], u, false);
    }
    const hy = iy + S * 3 + 6 * u;
    gfx.color("#00000030"); gfx.rect(ax - 3 * u, hy - 3 * u, S * 9 + 6 * u, S + 6 * u, 10 * u);
    for (let i = 0; i < 9; i++) {
      const t = this.add(T_SLOT, ax + i * S, hy, S, S, P_MAIN, A_INV, i);
      t.arr = inv.slots;
      if (i === 0 && this.startIdx < 0) this.startIdx = this.n - 1;
      this.drawSlot(t, inv.slots[i], u, false);
      if (i === inv.selected) { gfx.color(T.C.accent); gfx.rect(t.x + S * 0.32, t.y + S - 3.5 * u, S * 0.36, 2.5 * u, 1.2 * u); }
    }
    if (kind === "creative") this.drawCreativeInfo(ax, ay, u, S);
  }

  // compact: the survival inventory's narrower layout (grid, arrow and result from x, the buttons under them)
  drawCraft(x, y, u, S, compact) {
    const gw = this.gridW, R = Math.round(S * 1.3), aw = compact ? S * 0.8 : S * 1.1, bw = S * 2.4, gap = compact ? S * 0.2 : S * 0.3;
    const W = gw * S + gap + aw + gap + R + S * 0.4 + bw;
    const cx = compact ? x : x + (S * 9 - W) / 2, mid = compact ? y + S * 1.2 : y + S * 1.5;
    if (!compact) T.well(x - 4 * u, y - 6 * u, S * 9 + 8 * u, S * 3 + 8 * u, u);
    const lay = this.sel ? this.book.layout(this.sel, gw) : null;
    const selOk = this.sel && this.book.stateOf(this.sel) === ST_OK;
    const gy = mid - gw * S / 2, b = 2 * u, s = S - b * 2;
    for (let i = 0; i < gw * gw; i++) {
      const t = this.add(T_SLOT, cx + (i % gw) * S, gy + Math.floor(i / gw) * S, S, S, P_MAIN, A_GRID, i);
      t.arr = this.grid;
      const st = this.grid[i];
      this.drawSlot(t, st, u, false);
      if (!st && lay && lay.cells[i]) {
        const opts = lay.cells[i], id = opts[Math.floor(this.time) % opts.length], pd = s * 0.14;
        if (!selOk) { gfx.color(T.C.redTint); gfx.rect(t.x + b, t.y + b, s, s, 7 * u); }
        gfx.alpha(0.32); drawIcon(id, t.x + b + pd, t.y + b + pd, s - pd * 2); gfx.unalpha();
      }
    }
    const arx = cx + gw * S + gap;
    T.arrow(arx, mid, aw, S * 0.62, u, this.result ? 1 : -1, T.C.accent);
    const rx = arx + aw + gap, ry = mid - R / 2;
    const rt = this.add(T_SLOT, rx, ry, R, R, P_MAIN, A_RES, 0);
    rt.kind = K_RESULT;
    const rst = this.result ? stack(this.result.id, this.result.count) : null;
    this.drawSlot(rt, rst, u, true);
    if (!rst && this.sel && lay) T.item(stack(this.sel.id, this.sel.count), rx + b, ry + b, R - b * 2, u, 0.3);
    if (this.flashT > 0) { gfx.alpha(this.flashT * 0.6); gfx.color("#FFFFFF"); gfx.rect(rx + b, ry + b, R - b * 2, R - b * 2, 7 * u); gfx.unalpha(); }
    const nameId = rst ? rst.id : this.sel ? this.sel.id : -1;
    if (nameId >= 0) {
      const nw = compact ? R + S * 0.4 : R + S * 0.5, nx = compact ? rx - S * 0.4 : rx - S * 0.25;
      gfx.clip(nx, ry + R + 2 * u, nw, 18 * u);
      gfx.color(rst ? T.C.text : T.C.text3); gfx.text(itemName(nameId), nx, ry + R + 3 * u, 12 * u, "semibold", "center", nw);
      gfx.unclip();
    }
    // craft max / give the grid back
    const bh = compact ? S * 0.85 : S * 0.9, bwid = compact ? (rx + R - cx - S * 0.15) / 2 : bw;
    const bx = compact ? cx : rx + R + S * 0.4, mby = compact ? y + S * 2.75 : mid - bh - 4 * u;
    const n = this.maxCount();
    const mb = this.add(T_BUTTON, bx, mby, bwid, bh, P_MAIN, B_MAX, 0);
    mb.act = B_MAX;
    T.button(mb.x, mb.y, mb.w, mb.h, u, TR("craft.max", n), "done_all", n > 0 && this.result ? (this.hot(mb) ? 1 : 0) : 2, n > 0 && !!this.result);
    let any = false;
    for (const st of this.grid) if (st) { any = true; break; }
    const cbn = this.add(T_BUTTON, compact ? bx + bwid + S * 0.15 : bx, compact ? mby : mid + 4 * u, bwid, bh, P_MAIN, B_CLEAR, 0);
    cbn.act = B_CLEAR;
    T.button(cbn.x, cbn.y, cbn.w, cbn.h, u, TR("craft.clear"), "backspace", any ? (this.hot(cbn) ? 1 : 0) : 2, false);
  }

  // Survival inventory top: armor column, paper doll, off-hand slot, then the compact 2x2 crafting on the right.
  drawEquip(x, y, u, S) {
    const inv = this.game.inventory, b = 2 * u;
    T.well(x - 4 * u, y - 6 * u, S * 9 + 8 * u, S * 4 + 8 * u, u);
    for (let e = 0; e < 5; e++) {
      const i = ARMOR_SLOT + e, ex = e < 4 ? x : x + S * 3.15, ey = e < 4 ? y + e * S : y + S * 3;
      const t = this.add(T_SLOT, ex, ey, S, S, P_MAIN, A_EQUIP, i);
      t.arr = inv.slots;
      if (e < 4) t.kind = K_ARMOR;
      const st = inv.slots[i];
      this.drawSlot(t, st, u, false);
      if (!st) { const s = t.w - b * 2, pd = s * 0.16; drawIconCell(EQUIP_GHOST[e], t.x + b + pd, t.y + b + pd, s - pd * 2); }
    }
    this.drawDoll(x + S * 1.15, y, S * 1.9, S * 4, u, inv);
    this.drawCraft(x + S * 4.5, y, u, S, true);
  }

  // a flat pixel figure of the player wearing what is equipped, holding the main-hand and off-hand items
  drawDoll(x, y, w, h, u, inv) {
    gfx.gradient(x, y, w, h, "#0000004A", "#00000018", false, 10 * u);
    gfx.color("#FFFFFF0C"); gfx.rectLine(x, y, w, h, 10 * u, Math.max(1, u));
    const q = Math.floor(Math.min(w * 0.82 / 16, h * 0.78 / 32) * 2) / 2;
    const bob = Math.round(Math.sin(this.time * 1.7) * q * 0.25);
    const fx = Math.round(x + (w - 16 * q) / 2), fy = Math.round(y + h * 0.07) + bob;
    gfx.color("#00000045"); gfx.rect(fx + 2 * q, y + h * 0.07 + 32 * q - q * 0.6, 12 * q, q * 1.4, q * 0.7);   // ground shadow
    const R = (cx, cy, cw, ch, col) => { gfx.color(col); gfx.rect(fx + cx * q, fy + cy * q, cw * q, ch * q); };
    // body
    R(4, 0, 8, 8, "#C68E6B"); R(4, 0, 8, 2, "#4A2F1C"); R(4, 2, 1, 2, "#4A2F1C"); R(11, 2, 1, 2, "#4A2F1C");
    R(5, 4, 2, 1, "#F4F4F4"); R(9, 4, 2, 1, "#F4F4F4"); R(6, 4, 1, 1, "#3C3CA0"); R(9, 4, 1, 1, "#3C3CA0"); R(7, 6, 2, 1, "#8A5440");
    R(4, 8, 8, 12, "#2E9EA6"); R(4, 8, 8, 1, "#3FB8C0");
    R(0, 8, 4, 4, "#2E9EA6"); R(12, 8, 4, 4, "#278A91"); R(0, 12, 4, 8, "#C68E6B"); R(12, 12, 4, 8, "#B07C5C");
    R(4, 20, 4, 10, "#3B40A0"); R(8, 20, 4, 10, "#33388C"); R(4, 30, 4, 2, "#5A5A62"); R(8, 30, 4, 2, "#4C4C54");
    // armor, outside in: leggings, boots, chestplate, helmet
    const tier = i => { const s = inv.slots[i], a = s ? itemDef(s.id)?.armor : null; return a ? DOLL_TIER[a.tier] : null; };
    let c = tier(ARMOR_SLOT + 2);
    if (c) { R(3.5, 19.5, 9, 3, c[1]); R(3.5, 22.5, 4.25, 6.5, c[1]); R(8.25, 22.5, 4.25, 6.5, c[0]); R(3.5, 19.5, 9, 1, c[2]); R(7.75, 22.5, 0.5, 6.5, c[0]); }
    c = tier(ARMOR_SLOT + 3);
    if (c) { R(3.5, 28.5, 4.25, 4, c[1]); R(8.25, 28.5, 4.25, 4, c[0]); R(3.5, 28.5, 4.25, 1, c[2]); R(8.25, 28.5, 4.25, 1, c[1]); }
    c = tier(ARMOR_SLOT + 1);
    if (c) {
      R(3.5, 7.5, 9, 12.5, c[1]); R(-0.5, 7.5, 4.5, 5, c[1]); R(12, 7.5, 4.5, 5, c[0]);
      R(3.5, 7.5, 9, 1, c[2]); R(-0.5, 7.5, 4.5, 1, c[2]); R(7.75, 9, 0.5, 11, c[0]); R(11, 8.5, 1.5, 11.5, c[0]);
    }
    c = tier(ARMOR_SLOT);
    if (c) { R(3.5, -0.5, 9, 3.5, c[1]); R(3.5, 3, 1.5, 4.5, c[1]); R(11, 3, 1.5, 4.5, c[0]); R(3.5, -0.5, 9, 1, c[2]); R(10.5, 0.5, 2, 2.5, c[0]); }
    // held items: main hand on the figure's right (screen left), off-hand on its left
    const held = inv.held, off = inv.slots[OFFHAND];
    if (held) drawIcon(held.id, fx - 3 * q, fy + 15 * q, 7 * q);
    if (off) drawIcon(off.id, fx + 11 * q, fy + 14 * q, 8 * q);
    // armor points under the figure
    const pts = this.game.player.armorPoints || 0;
    if (pts > 0) {
      const fs = 12 * u, label = T.countText(pts), lw = gfx.textWidth(label, fs, "bold") + 18 * u;
      const lx = x + (w - lw) / 2, ly = y + h - fs - 7 * u;
      drawIconCell("hud_armor_full", lx - 6 * u, ly - 6.5 * u, 32 * u);   // the 7 px art sits 3 px into its cell
      shadowText(label, lx + 18 * u, ly, fs, "#FFFFFF", "left", 0, "bold");
    }
  }

  drawFurnace(x, y, u, S) {
    const be = this.be, mid = y + S * 1.5, R = Math.round(S * 1.3);
    T.well(x - 4 * u, y - 6 * u, S * 9 + 8 * u, S * 3 + 8 * u, u);
    const ix = x + S * 2;
    const it = this.add(T_SLOT, ix, y, S, S, P_MAIN, A_BE, 0); it.arr = be.slots;
    if (this.startIdx < 0) this.startIdx = this.n - 1;
    this.drawSlot(it, be.slots[0], u, false);
    const burn = be.burnMax > 0 ? Math.max(0, Math.min(1, be.burn / be.burnMax)) : 0;
    T.flame(ix + S / 2, y + S * 2 - 3 * u, S * 0.78, burn, this.time);
    const ft = this.add(T_SLOT, ix, y + S * 2, S, S, P_MAIN, A_BE, 1); ft.arr = be.slots;
    this.drawSlot(ft, be.slots[1], u, false);
    const arx = ix + S * 1.6, aw = S * 1.9;
    const cook = Math.max(0, Math.min(1, be.cook / SMELT_SECONDS));
    T.arrow(arx, mid, aw, S * 0.62, u, cook > 0 ? cook : -1, T.C.orange);
    const ot = this.add(T_SLOT, arx + aw + S * 0.5, mid - R / 2, R, R, P_MAIN, A_BE, 2);
    ot.arr = be.slots; ot.kind = K_OUTPUT;
    this.drawSlot(ot, be.slots[2], u, true);
    // what the input turns into, as a faint preview
    const inp = be.slots[0];
    if (inp && !be.slots[2]) {
      const r = smeltResult(inp.id);
      if (r !== null) T.item(stack(r, 1), ot.x + 2 * u, ot.y + 2 * u, R - 4 * u, u, 0.25);
    }
  }

  drawCreativeInfo(x, y, u, S) {
    const R = Math.round(S * 1.3), cardW = S * 9 - R - S * 0.5;
    T.well(x - 4 * u, y - 6 * u, cardW, S * 3 + 8 * u, u);
    // the item under the pointer / focus
    const t = this.findKey(this.hoverKey) || (this.lastInput === "pad" && this.cursor >= 0 ? this.findKey(this.curKey) : null);
    const id = t && t.type === T_SLOT ? (t.kind === K_PALETTE ? t.id : t.arr && t.kind === K_NORMAL && t.arr[t.i] ? t.arr[t.i].id : -1) : -1;
    if (id >= 0) {
      const is = S * 1.6;
      gfx.color("#00000040"); gfx.circle(x + S * 0.4 + is / 2, y + S * 1.5 + is * 0.42, is * 0.42);
      drawIcon(id, x + S * 0.4, y + S * 1.5 - is / 2, is);
      const tx = x + S * 0.4 + is + S * 0.4, tw = cardW - (tx - x) - S * 0.3;
      gfx.clip(tx, y, tw, S * 3);
      gfx.color(T.C.text); gfx.text(itemName(id), tx, y + S * 1.5 - 22 * u, 18 * u, "bold");
      gfx.color(T.C.text3); gfx.text(TR(CATEGORY_KEYS[categoryOf(id)]), tx, y + S * 1.5 + 4 * u, 13 * u, "semibold");
      gfx.unclip();
    } else {
      gfx.color(T.C.text3);
      gfx.wrap(TR("inv.creative_hint"), x + S * 0.4, y + S * 1.1, cardW - S * 0.8, 13 * u, "sans", "center");
    }
    // delete slot
    const tx = x + S * 9 - R - 4 * u, tyy = y + S * 1.5 - R / 2 - 8 * u;
    const tt = this.add(T_SLOT, tx, tyy, R, R, P_MAIN, A_TRASH, 0);
    tt.kind = K_TRASH;
    const hotTrash = this.hot(tt);
    T.slot(tx + 2 * u, tyy + 2 * u, R - 4 * u, u, hotTrash ? 1 : 0);
    gfx.color(hotTrash && this.carried ? "#E5484D50" : "#E5484D22"); gfx.rect(tx + 3 * u, tyy + 3 * u, R - 6 * u, R - 6 * u, 6 * u);
    gfx.icon("delete", tx + R / 2, tyy + R / 2, R * 0.5, hotTrash ? "#FF8A8E" : "#E5484D");
    gfx.color(T.C.text3); gfx.text(TR("inv.delete"), tx - S * 0.3, tyy + R + 4 * u, 12 * u, "semibold", "center", R + S * 0.6);
  }

  drawOverlays(w, h, dt, u, S, bottom) {
    const cur = this.cursor >= 0 && this.cursor < this.n ? this.items[this.cursor] : null;
    // controller focus ring glides to the focused target
    const r = this.ring;
    if (cur && this.lastInput === "pad") {
      if (!r.on) { r.x = cur.x; r.y = cur.y; r.w = cur.w; r.h = cur.h; r.on = true; }
      r.x = T.approach(r.x, cur.x, dt, 24); r.y = T.approach(r.y, cur.y, dt, 24);
      r.w = T.approach(r.w, cur.w, dt, 24); r.h = T.approach(r.h, cur.h, dt, 24);
      T.focusRing(r.x + u, r.y + u, r.w - 2 * u, r.h - 2 * u, u, this.time);
    } else r.on = false;

    // tooltip: mouse hover, controller focus or a touch tip
    let tip = null;
    if (!this.carried && !this.md) {
      if (this.mouseActive && this.hoverKey >= 0) tip = this.findKey(this.hoverKey);
      else if (this.lastInput === "pad" && cur) tip = cur;
      else if (this.lastInput === "touch" && this.touchTipT > 0 && !this.tp) tip = this.findKey(this.touchTipKey);
    }
    if (tip) this.drawTooltip(tip, w, h, u);

    // the carried stack follows the finger, the mouse or the focus
    const c = this.carried;
    if (c) {
      const big = S * 1.08;
      let cx, cy;
      if (this.tp) { cx = this.tp.x - big / 2; cy = this.tp.y - big * 1.15; }
      else if (this.lastInput === "pad" && cur) { cx = cur.x + cur.w * 0.4; cy = cur.y + cur.h * 0.35; }
      else { cx = this.mx - big / 2; cy = this.my - big / 2; }
      gfx.color("#00000050"); gfx.circle(cx + big / 2, cy + big * 0.62, big * 0.34);
      T.item(c, cx, cy, big, u);
      if (this.tp && this.tp.mode === M_DRAG) {
        const name = itemName(c.id), fs = 13 * u, tw = gfx.textWidth(name, fs, "bold") + 14 * u;
        const nx = Math.max(4, Math.min(w - tw - 4, cx + big / 2 - tw / 2)), ny = Math.max(4, cy - fs - 12 * u);
        gfx.color(T.C.tipBg); gfx.rect(nx, ny, tw, fs + 8 * u, 6 * u);
        gfx.color(T.C.text); gfx.text(name, nx + 7 * u, ny + 3 * u, fs, "bold");
      }
    }

    // a short message (missing ingredients, inventory full)
    if (this.msgT > 0) {
      gfx.alpha(Math.min(1, this.msgT * 2));
      const fs = 15 * u, tw = gfx.textWidth(this.msg, fs, "bold") + 32 * u, mh = fs + 16 * u;
      const mx = (w - tw) / 2, my = Math.max(4 * u, this.panels[1] - mh - 8 * u);
      gfx.color("#000000B0"); gfx.rect(mx, my, tw, mh, mh / 2);
      gfx.color("#FFFFFF22"); gfx.rectLine(mx, my, tw, mh, mh / 2, Math.max(1, u));
      gfx.color(T.C.text); gfx.text(this.msg, mx, my + 7 * u, fs, "bold", "center", tw);
      gfx.unalpha();
    }

    // controls hint under the panels
    const touch = this.lastInput === "touch" || this.app.input.touchMode && this.lastInput !== "mouse";
    const set = this.crafting ? HELP_CRAFT : this.kind === "creative" ? HELP_CREATIVE : HELP_BASIC;
    const key = touch ? "inv.help_touch" : this.lastInput === "mouse" ? set[1] : set[0];
    const hy = Math.min(h - 18 * u, bottom + 7 * u);
    shadowText(TR(key), 0, hy, 12.5 * u, "#D7DCE5", "center", w, "sans");
  }

  drawTooltip(t, w, h, u) {
    let l1 = null, l2 = null, col = null;
    if (t.type === T_SLOT) {
      if (t.kind === K_PALETTE) { l1 = itemName(t.id); l2 = TR(CATEGORY_KEYS[categoryOf(t.id)]); }
      else if (t.kind === K_TRASH) l1 = TR("inv.delete");
      else {
        const st = this.slotStack(t);
        if (!st) {
          if (t.arr === this.game.inventory.slots && t.i >= ARMOR_SLOT) { l1 = TR(EQUIP_NAME[t.i - ARMOR_SLOT]); col = T.C.text3; }
          if (!l1) return;
        } else {
          l1 = itemName(st.id);
          if (st.count > 1 && t.kind === K_RESULT) l1 += " ×" + st.count;
          const d = itemDef(st.id);
          if (d && d.durability) l2 = TR("inv.durability", d.durability - (st.damage || 0), d.durability);
          if (d && d.armor) {
            l2 = (d.armor.toughness ? TR("inv.armor_tough", d.armor.points, d.armor.toughness) : TR("inv.armor_points", d.armor.points)) + "  ·  " + l2;
            col = "#9CC8FF";
          } else if (d && d.shield) { l2 = TR("inv.shield_tip") + "  ·  " + l2; col = "#9CC8FF"; }
        }
      }
    } else if (t.type === T_RECIPE) {
      const en = t.entry, st = this.book.stateOf(en);
      l1 = itemName(en.id) + (en.count > 1 ? " ×" + en.count : "");
      if (st === ST_OK) { l2 = TR("craft.can_craft", this.book.craftCount(this, en)); col = T.C.accentHi; }
      else if (st === ST_TABLE) { l2 = TR("craft.needs_table"); col = T.C.gold; }
      else { l2 = TR("craft.missing"); col = "#FF8A8E"; }
    } else if (t.type === T_TAB) l1 = TR(TAB_KEYS[t.i]);
    else if (t.type === T_TOGGLE) l1 = TR(this.book.onlyCraftable ? "craft.show_all" : "craft.only_craftable");
    else if (t.type === T_BUTTON && t.act === B_BOOK) l1 = TR("craft.recipe_book");
    else return;
    if (!l1) return;
    T.tooltip(t.x + t.w * 0.6, t.y - 4 * u, w, h, u, l1, l2, col);
  }
}
