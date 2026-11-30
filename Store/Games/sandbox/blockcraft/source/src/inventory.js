// Item stacks and the player inventory. A stack is a plain object { id, count, damage }.
// Slots: 0-8 hotbar, 9-35 main, 36-39 armor (head, chest, legs, feet), 40 off-hand. Pickups and quick moves only
// use 0-35; saves from before the armor update (36 slots) load with empty armor and off-hand.
import { itemDef, maxStack } from "./registry.js";

export const stack = (id, count = 1, damage = 0) => ({ id, count, damage });
export const clone = s => (s ? { id: s.id, count: s.count, damage: s.damage || 0 } : null);
export const sameItem = (a, b) => !!a && !!b && a.id === b.id && (a.damage || 0) === (b.damage || 0);
export const canStack = (a, b) => sameItem(a, b) && maxStack(a.id) > 1;

export const serializeStacks = arr => arr.map(s => (s ? [s.id, s.count, s.damage || 0] : 0));
export const deserializeStacks = (arr, size) => {
  const out = new Array(size).fill(null);
  if (Array.isArray(arr)) arr.forEach((v, i) => { if (i < size && Array.isArray(v) && itemDef(v[0])) out[i] = stack(v[0], v[1], v[2] || 0); });
  return out;
};

// Adds as much of `s` as fits into `slots[order...]`. Mutates s.count; returns the leftover count.
export function addToSlots(slots, s, order) {
  const max = maxStack(s.id);
  for (const i of order) {
    if (s.count <= 0) break;
    const t = slots[i];
    if (t && canStack(t, s) && t.count < max) {
      const n = Math.min(max - t.count, s.count);
      t.count += n; s.count -= n;
    }
  }
  for (const i of order) {
    if (s.count <= 0) break;
    if (!slots[i]) {
      const n = Math.min(max, s.count);
      slots[i] = stack(s.id, n, s.damage || 0);
      s.count -= n;
    }
  }
  return s.count;
}

// Slot orders for addToSlots (shared: no per-call arrays)
export const ORDER_ALL = [...Array(36).keys()];          // hotbar first, then the main inventory
export const ORDER_HOTBAR = [...Array(9).keys()];
export const ORDER_MAIN = ORDER_ALL.slice(9);             // 9..35
export const ORDER_CHEST = [...Array(27).keys()];
export const ARMOR_SLOT = 36, OFFHAND = 40, SLOT_COUNT = 41;
export const ORDER_BACK = [...ORDER_MAIN, ...ORDER_HOTBAR];   // out of the armor / off-hand slots: main first

// the armor slot (36..39) an item goes into, or -1
export function armorSlotOf(id) {
  const d = itemDef(id);
  return d && d.armor ? ARMOR_SLOT + d.armor.slot : -1;
}
// true when `s` may lie in slot i (armor slots take only their own piece)
export function fitsSlot(i, s) {
  if (!s || i < ARMOR_SLOT || i >= OFFHAND) return true;
  return armorSlotOf(s.id) === i;
}
const HOTBAR_FIRST = ORDER_ALL;

export class Inventory {
  constructor() {
    this.slots = new Array(SLOT_COUNT).fill(null); // 0-8 hotbar, 9-35 main, 36-39 armor, 40 off-hand
    this.selected = 0;
    this.version = 0; // bumped on every change so the UI knows when to redraw
  }

  get held() { return this.slots[this.selected]; }
  get offhand() { return this.slots[OFFHAND]; }
  armorAt(k) { return this.slots[ARMOR_SLOT + k]; }

  // total armor points and toughness of what is worn
  armorStats(out) {
    let points = 0, tough = 0;
    for (let k = 0; k < 4; k++) {
      const s = this.slots[ARMOR_SLOT + k], a = s ? itemDef(s.id)?.armor : null;
      if (a) { points += a.points; tough += a.toughness; }
    }
    out.points = points; out.toughness = tough;
    return out;
  }

  // Puts the held armor piece on (what was worn there goes into the hand, as in Minecraft). Returns true if it did.
  equipHeld() {
    const s = this.held, k = s ? armorSlotOf(s.id) : -1;
    if (k < 0) return false;
    this.slots[this.selected] = this.slots[k];
    this.slots[k] = s;
    this.changed();
    return true;
  }

  // swaps the held item with the off-hand
  swapOffhand() {
    const s = this.slots[this.selected];
    this.slots[this.selected] = this.slots[OFFHAND];
    this.slots[OFFHAND] = s;
    this.changed();
  }

  // Wears every armor piece by `amount`; broken pieces disappear. Returns how many broke.
  damageArmor(amount) {
    let broke = 0;
    for (let i = ARMOR_SLOT; i < OFFHAND; i++) {
      const s = this.slots[i], d = s ? itemDef(s.id) : null;
      if (!d || !d.durability) continue;
      s.damage = (s.damage || 0) + amount;
      if (s.damage >= d.durability) { this.slots[i] = null; broke++; }
    }
    if (amount > 0) this.changed();
    return broke;
  }

  // Wears the item in slot i; returns true if it broke (and is gone).
  damageSlot(i, amount = 1) {
    const s = this.slots[i], d = s ? itemDef(s.id) : null;
    if (!d || !d.durability) return false;
    s.damage = (s.damage || 0) + amount;
    this.changed();
    if (s.damage >= d.durability) { this.slots[i] = null; return true; }
    return false;
  }

  changed() { this.version++; }

  // Returns the count that did NOT fit.
  add(s) {
    const copy = clone(s);
    const left = addToSlots(this.slots, copy, HOTBAR_FIRST);
    if (left !== s.count) this.changed();
    return left;
  }

  canFit(s) {
    const max = maxStack(s.id);
    let room = 0;
    for (const t of this.slots) {
      if (!t) room += max;
      else if (canStack(t, s)) room += max - t.count;
      if (room >= s.count) return true;
    }
    return false;
  }

  count(id) { let n = 0; for (const t of this.slots) if (t && t.id === id) n += t.count; return n; }

  // Copies another slot array (same length) into this inventory without replacing the array object.
  setSlots(arr) {
    for (let i = 0; i < this.slots.length; i++) this.slots[i] = arr[i] || null;
    this.changed();
  }

  // Removes n items from slot i; returns the removed stack.
  take(i, n = 1) {
    const t = this.slots[i];
    if (!t) return null;
    const k = Math.min(n, t.count);
    t.count -= k;
    if (t.count <= 0) this.slots[i] = null;
    this.changed();
    return stack(t.id, k, t.damage);
  }

  consumeHeld(n = 1) { return this.take(this.selected, n); }

  // Wears the held tool. Returns true if it broke.
  damageHeld(amount = 1) {
    const t = this.held;
    if (!t) return false;
    const def = itemDef(t.id);
    if (!def || !def.durability) return false;
    t.damage = (t.damage || 0) + amount;
    this.changed();
    if (t.damage >= def.durability) { this.slots[this.selected] = null; return true; }
    return false;
  }

  // Moves stack in slot i to the other section (hotbar <-> main). Used by shift-click.
  quickMove(i) {
    const s = this.slots[i];
    if (!s) return;
    const order = i < 9 ? ORDER_MAIN : i >= ARMOR_SLOT ? ORDER_BACK : ORDER_HOTBAR;
    const copy = clone(s);
    const left = addToSlots(this.slots, copy, order);
    if (left <= 0) this.slots[i] = null; else this.slots[i].count = left;
    this.changed();
  }

  clear() { this.slots.fill(null); this.changed(); }

  toJSON() { return { slots: serializeStacks(this.slots), selected: this.selected }; }
  load(data) {
    if (!data) return;
    const slots = deserializeStacks(data.slots, SLOT_COUNT);
    for (let i = ARMOR_SLOT; i < OFFHAND; i++) if (!fitsSlot(i, slots[i])) slots[i] = null;
    this.slots = slots;
    this.selected = Math.max(0, Math.min(8, data.selected | 0));
    this.changed();
  }
}
