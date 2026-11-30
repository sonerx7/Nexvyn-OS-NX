// Recipe book model (Bedrock style): five tabs (all / search, Construction, Equipment, Items, Nature), a search text,
// a "craftable only" filter and the availability of every recipe for the current grid and stock (inventory + grid).
// invui.js draws it; this file only decides what is listed and what can be crafted.
import { recipeBookList, prepareRecipe } from "./crafting.js";
import { itemName } from "./hud.js";

export const BOOK_TABS = 5;                       // 0 = all, 1..4 = category + 1
export const ST_TABLE = 0, ST_MISSING = 1, ST_OK = 2; // needs a crafting table / missing items / craftable
const MAX_COUNT = 64;

export class RecipeBook {
  constructor() {
    this.tab = 0;
    this.search = "";
    this.onlyCraftable = false;
    this.scroll = 0;          // first visible row
    this.visible = true;      // the player can hide the book to get a smaller screen
    this.status = new Map();  // recipe index -> ST_*
    this.counts = new Map();  // recipe index -> how many times it can be crafted (filled on demand)
    this.key = -1;
    this.cache = null;
    this.stock = [];
  }

  invalidate() { this.key = -1; this.cache = null; }

  // the recipe as laid out for this grid width (null: needs a crafting table)
  layout(r, gridW) { return gridW === 3 ? r : r.small2; }

  refresh(invui) {
    const inv = invui.game.inventory, key = inv.version * 4 + invui.gridW;
    if (key === this.key) return;
    this.key = key;
    const stock = this.stock;
    stock.length = 0;
    for (const s of inv.slots) if (s) stock.push(s);
    for (const s of invui.grid) if (s) stock.push(s);
    this.status.clear();
    this.counts.clear();
    for (const r of recipeBookList()) {
      const lay = this.layout(r, invui.gridW);
      this.status.set(r.index, !lay ? ST_TABLE : prepareRecipe(lay, stock) ? ST_OK : ST_MISSING);
    }
    this.cache = null;
  }

  stateOf(r) { const s = this.status.get(r.index); return s === undefined ? ST_MISSING : s; }

  // how many times the recipe can be crafted from the stock (capped at 64)
  craftCount(invui, r) {
    this.refresh(invui);
    let n = this.counts.get(r.index);
    if (n !== undefined) return n;
    n = 0;
    const lay = this.layout(r, invui.gridW);
    if (lay && this.stateOf(r) === ST_OK) {
      let slots = this.stock;
      while (n < MAX_COUNT) {
        const plan = prepareRecipe(lay, slots);
        if (!plan) break;
        slots = plan.slots;
        n++;
      }
    }
    this.counts.set(r.index, n);
    return n;
  }

  // the filtered list for the current tab, search and filter: craftable first, then missing, then table-only
  list(invui) {
    this.refresh(invui);
    const q = this.search.trim().toLocaleLowerCase();
    const c = this.cache;
    if (c && c.tab === this.tab && c.q === q && c.only === this.onlyCraftable) return c.list;
    const list = [];
    for (const r of recipeBookList()) {
      if (this.tab > 0 && r.cat !== this.tab - 1) continue;
      const st = this.stateOf(r);
      if (this.onlyCraftable && st !== ST_OK) continue;
      if (q && !itemName(r.id).toLocaleLowerCase().includes(q)) continue;
      list.push(r);
    }
    list.sort((a, b) => this.stateOf(b) - this.stateOf(a) || a.index - b.index);
    this.cache = { tab: this.tab, q, only: this.onlyCraftable, list };
    return list;
  }

  setTab(t) {
    t = ((t % BOOK_TABS) + BOOK_TABS) % BOOK_TABS;
    if (t !== this.tab) { this.tab = t; this.scroll = 0; }
  }
}
