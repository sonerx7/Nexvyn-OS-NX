// In-game HUD in Minecraft's layout: crosshair, the pixel hotbar with a white selection frame, hearts on the left and
// hunger on the right above it, air bubbles above hunger, the green experience bar with the level number between
// them, the armor points above the hearts (only while armor is worn) and the off-hand slot left of the hotbar (only
// while it holds something) (Survival only; Creative shows just the hotbar and the off-hand), toasts at the top right (new recipes, advancements, the
// flying controls), messages, the held item name, sleep fade, the debug overlay and the on-screen touch controls
// (laid out by input.js, drawn here).
import icons from "../textures/icons.json";
import { itemDef, nameKey, B, I, ARMOR_TIERS, ARMOR_PIECES } from "./registry.js";
import * as crafting from "./crafting.js";
import { shadowText } from "./widgets.js";
import { clamp } from "./util.js";

let iconImage=null, hudImage=null;
const ICONS = "bundle:/textures/icons.png", HUDTEX = "bundle:/textures/hud.png";
const HOLD_TIME = 0.3, DROP_TIME = 0.55;   // keep in step with input.js
const TAU = Math.PI * 2;
const EMPTY = [];

// ---------- advancements: the first time an item is held (plus the first night and level 5) ----------
const ADV = [
  ["wood", [B.oak_log, B.birch_log, B.spruce_log]],
  ["bench", [B.crafting_table]],
  ["pickaxe", [I.wood_pickaxe]],
  ["stone", [I.stone_pickaxe]],
  ["furnace", [B.furnace]],
  ["iron", [I.iron_ingot]],
  ["bread", [I.bread]],
  ["diamond", [I.diamond]],
  ["armor", [I.iron_chestplate, ...ARMOR_TIERS.flatMap(t => ARMOR_PIECES.map(p => I[`${t.key}_${p}`]))]],
];
const ADV_BY_ITEM = new Map(), ADV_ICON = { night: I.bed, level: -1 };
for (const [key, ids] of ADV) {
  for (const id of ids) if (typeof id === "number") ADV_BY_ITEM.set(id, key);
  ADV_ICON[key] = typeof ids[0] === "number" ? ids[0] : -1;
}
const FLY_HINTS = 3;   // the flying controls toast shows the first three times the player takes off

// every recipe laid out on a 3x3 grid ({ index, id, cells: [ids | null] }); empty while crafting.js has none
function recipeList() {
  try {
    if (typeof crafting.recipeBookList === "function") return crafting.recipeBookList();
    if (typeof crafting.recipesForGrid === "function") return crafting.recipesForGrid(3);
  } catch (e) { /* the recipe module is being rebuilt */ }
  return EMPTY;
}
// true when every ingredient cell has at least one item the player has held
function knowsAll(seen, cells) {
  if (!Array.isArray(cells)) return false;
  let any = false;
  for (const opts of cells) {
    if (!opts) continue;
    any = true;
    let ok = false;
    for (const id of opts) if (seen.has(id)) { ok = true; break; }
    if (!ok) return false;
  }
  return any;
}

export function itemName(id) {
  const d = itemDef(id);
  if (!d) return "?";
  if (d.tool) return TR("tool." + d.tool.type, TR("tier." + ["wood", "stone", "iron", "diamond"][d.tool.tier]));
  return TR("n." + nameKey(id));
}

// draws an inventory icon (48 px cells of icons.png) at x, y with size s
export function drawIcon(id, x, y, s) {
  const cell = icons[id];
  if (cell === undefined) return;
  const img = iconImage || (iconImage=gfx.image(ICONS));
  if (!img) return;
  gfx.drawRegion(img, (cell % 16) * 48, Math.floor(cell / 16) * 48, 48, 48, x, y, s, s);
}

// draws a named cell of icons.png (HUD armor points, empty equipment slot silhouettes)
export function drawIconCell(name, x, y, s) {
  const cell = icons[name];
  if (cell === undefined) return;
  const img = iconImage || (iconImage=gfx.image(ICONS));
  if (!img) return;
  gfx.drawRegion(img, (cell % 16) * 48, Math.floor(cell / 16) * 48, 48, 48, x, y, s, s);
}

const COUNTS = [];
const countStr = n => (n >= 0 && n < 1000 ? COUNTS[n] || (COUNTS[n] = String(n)) : String(n));
const DUR = ["#E5484D", "#E8603F", "#EC7A38", "#F09432", "#F2AE2E", "#EEC52F", "#D4CF34", "#B1D23A", "#8CD441", "#6CD047", "#5BC94A"];

export function drawStack(st, x, y, s, k) {
  if (!st) return;
  drawIcon(st.id, x + s * 0.1, y + s * 0.1, s * 0.8);
  const d = itemDef(st.id);
  if (d && d.durability && st.damage > 0) {
    const f = clamp(1 - st.damage / d.durability, 0, 1), u = s / 20;
    const bx = x + s * 0.15, by = y + s * 0.8, bw = s * 0.7;
    gfx.color("#000000E0"); gfx.rect(bx, by, bw, 2 * u);
    gfx.color(DUR[Math.round(f * 10)]); gfx.rect(bx, by, Math.max(u, bw * f), u);
  }
  if (st.count > 1) shadowText(countStr(st.count), x, y + s - 19 * k, 15 * k, "#FFFFFF", "right", s - 2 * k);
}

// The hotbar rectangle in Minecraft proportions (182 x 22 "pixels" of u = S / 20); touch play gets bigger slots
// (shared with input.js for slot taps).
export function hotbarLayout(w, h, k, touch) {
  const S = (touch ? 52 : 46) * k, pad = S / 20, bw = S * 9 + pad * 2, bh = S + pad * 2;
  return { x: (w - bw) / 2, y: h - bh - 6 * k, w: bw, h: bh, S, pad };
}

// a square ring of thickness t drawn as four rectangles (crisp at any scale)
function ring(x, y, w, h, t) {
  gfx.rect(x, y, w, t); gfx.rect(x, y + h - t, w, t);
  gfx.rect(x, y + t, t, h - 2 * t); gfx.rect(x + w - t, y + t, t, h - 2 * t);
}
const easeOut = t => 1 - (1 - t) * (1 - t) * (1 - t);

export class Hud {
  constructor(app) {
    this.app = app;
    this.messages = [];
    this.flash = 0;
    this.nameTimer = 0;
    this.debug = false;
    this.hidden = false;
    this.sleep = 0;
    this.selX = -1;          // sliding selection frame (slot units)
    this.selPop = 0;         // the newly selected item bounces
    this.selKey = null;
    this.lastHealth = -1; this.lostHealth = 0; this.lostT = 0;   // hearts just lost blink away
    this.regenT = -1;        // a heal sends a little wave along the hearts
    this.lastAir = -1; this.popT = 1; this.popAt = 0;           // a bubble pops when air runs down
    this.press = {};         // touch button press animation 0..1
    this.clock = 0;
    this.toasts = [];        // top right: { title, desc, icon, mi, accent, t, dur, h, hk, sounded }
    this.game = null;        // the session the per-world state below belongs to
    this.unlocked = new Set();
    this.invVersion = -1;
    this.silentScan = false;
    this.wasFlying = false;
    this.night = false;
    this.lvlN = -1; this.lvlS = "";
    this.photo = false;      // photo mode: the HUD is hidden until F1, - or the corner button brings it back
    this.photoHintT = 0;
  }
  message(text) {
    this.messages.push({ text, t: 4.5 });
    if (this.messages.length > 4) this.messages.shift();
  }
  flashDamage() { this.flash = 0.4; }
  showItemName() { this.nameTimer = 2; }

  sprite(cell, x, y, s) {
    const img = hudImage || (hudImage=gfx.image(HUDTEX));
    if (img) gfx.drawRegion(img, cell * 16, 0, 16, 16, x, y, s, s);
  }

  // ---------- photo mode ----------
  setPhoto(on) {
    on = !!on;
    this.photo = on;
    this.hidden = on;
    this.photoHintT = on ? 4 : 0;
    const inp = this.app.input;
    if (inp) { inp.photo = on; inp.photoExit = false; }
  }
  // keeps photo mode and the input in step; draws the short hint and the touch corner button while it lasts
  updatePhoto(w, h, k, dt) {
    const inp = this.app.input;
    if (!this.photo) { if (inp.photo) inp.photo = false; return; }
    if (!this.hidden || inp.photoExit) { this.setPhoto(false); this.hidden = false; return; }   // F1, - or the corner tap
    if (this.photoHintT > 0) {
      this.photoHintT -= dt;
      const dev = inp.touchMode ? "touch" : inp.lastDevice;
      const msg = TR(dev === "touch" ? "photo.hint_touch" : dev === "keys" ? "photo.hint_kb" : "photo.hint_pad");
      const fs = 15 * k, tw = Math.min(w - 32 * k, gfx.textWidth(msg, fs, "semibold") + 56 * k), th = 36 * k;
      const x = (w - tw) / 2, y = h - th - 24 * k;
      gfx.alpha(clamp(this.photoHintT, 0, 1) * clamp((4 - this.photoHintT) * 4, 0, 1));
      gfx.color("#0C0E13C8"); gfx.rect(x, y, tw, th, th / 2);
      gfx.icon("photo_camera", x + 22 * k, y + th / 2, 18 * k, "#FFFFFF");
      gfx.color("#FFFFFF"); gfx.text(msg, x + 38 * k, y + (th - fs * 1.3) / 2, fs, "semibold", "left", tw - 48 * k);
      gfx.unalpha();
    }
    if (inp.touchMode) {
      for (const b of inp.buttons) {
        if (b.id !== "photo") continue;
        gfx.alpha(0.45);
        gfx.color("#14171DA8"); gfx.circle(b.cx, b.cy, b.r);
        gfx.color("#FFFFFF66"); gfx.circleLine(b.cx, b.cy, b.r, 1.5 * k);
        gfx.icon("visibility", b.cx, b.cy, b.r, "#FFFFFF");
        gfx.unalpha();
      }
    }
  }

  // ---------- toasts ----------
  // o: { title, desc, icon (item id), mi (material icon), accent, dur }
  toast(o) {
    for (const t of this.toasts) if (t.title === o.title && t.desc === o.desc) return;
    this.toasts.push({ title: o.title, desc: o.desc || "", icon: o.icon ?? -1, mi: o.mi || null, accent: o.accent || "#FFE45C",
      t: 0, dur: o.dur || 5, h: 0, hk: 0, sounded: false, recipeFirst: o.recipeFirst ?? -1, recipeN: o.recipeN || 0 });
    if (this.toasts.length > 12) this.toasts.splice(3, 1);   // a burst: drop the oldest waiting one
  }
  recipeToast(first, n) {
    // still waiting in the queue: count the new ones in instead of a second toast
    for (const t of this.toasts) if (t.recipeN > 0 && t.t === 0) { n += t.recipeN; first = t.recipeFirst; t.recipeN = 0; t.title = ""; t.dur = 0; }
    this.toasts = this.toasts.filter(t => t.dur > 0);
    this.toast({ title: TR("toast.recipes"), desc: n > 1 ? TR("toast.recipes_more", itemName(first), n - 1) : itemName(first),
      icon: first, accent: "#8EE070", recipeFirst: first, recipeN: n });
  }
  advance(p, key, silent) {
    if (p.adv.has(key)) return;
    p.adv.add(key);
    if (silent) return;
    const icon = ADV_ICON[key] ?? -1;
    this.toast({ title: TR("toast.adv"), desc: TR("adv." + key), icon, mi: icon >= 0 ? null : key === "level" ? "auto_awesome" : "emoji_events", accent: "#FFD45C" });
  }
  // called by Player.addXp
  onLevelUp(p) {
    if (p.level >= 5 && !p.creative) this.advance(p, "level", false);
  }

  // Per-world bookkeeping, once per frame: recipe unlocks and advancements from the inventory, the first night,
  // the flying hint.
  watch(g) {
    const p = g.player, inv = g.inventory;
    if (g !== this.game) {
      this.game = g;
      this.toasts.length = 0;
      if (this.photo) this.setPhoto(false);
      this.lastHealth = -1; this.lastAir = -1;
      this.invVersion = -1;
      this.silentScan = false;
      this.wasFlying = p.flying;
      this.night = false;
      this.unlocked.clear();
      if (p.seenReady) this.unlockRecipes(p, true);
    }
    if (p.flying && !this.wasFlying && p.creative) this.flyHint();
    this.wasFlying = p.flying;
    if (p.creative) { this.silentScan = true; this.invVersion = -1; this.night = false; return; }
    if (inv.version !== this.invVersion) { this.invVersion = inv.version; this.scan(p, inv); }
    if (p.dead) { this.night = false; return; }
    const ph = typeof g.dayPhase === "function" ? g.dayPhase() : 1;
    if (ph === 3) this.night = true;
    else if (ph === 0 && this.night) { this.night = false; this.advance(p, "night", false); }
  }
  scan(p, inv) {
    let fresh = 0;
    const silent = this.silentScan || !p.seenReady;
    for (const s of inv.slots) {
      if (!s || p.seen.has(s.id)) continue;
      p.seen.add(s.id);
      fresh++;
      const a = ADV_BY_ITEM.get(s.id);
      if (a) this.advance(p, a, silent);
    }
    p.seenReady = true;
    this.silentScan = false;
    if (fresh) this.unlockRecipes(p, silent);
  }
  unlockRecipes(p, silent) {
    let first = -1, n = 0;
    for (const r of recipeList()) {
      const key = r.index ?? r;
      if (this.unlocked.has(key) || !knowsAll(p.seen, r.cells)) continue;
      this.unlocked.add(key);
      if (!n) first = r.id;
      n++;
    }
    if (n && !silent) this.recipeToast(first, n);
  }
  flyHint() {
    let n = 0;
    try { n = store.get("flyHints", 0) | 0; } catch (e) { n = FLY_HINTS; }
    if (n >= FLY_HINTS) return;
    try { store.set("flyHints", n + 1); } catch (e) { /* no store */ }
    const dev = this.app.input.touchMode ? "touch" : this.app.input.lastDevice;
    this.toast({ title: TR("fly.title"), desc: TR(dev === "touch" ? "fly.touch" : dev === "keys" ? "fly.kb" : "fly.pad"),
      mi: "flight", accent: "#7FC8FF", dur: 8 });
  }

  // Draws up to three toasts stacked at the top right; each slides in, waits and slides out.
  drawToasts(w, h, k, dt) {
    const list = this.toasts;
    if (!list.length) return;
    const touch = !!this.app.input.touchMode;
    const tw = Math.min(330 * k, w * 0.46), pad = 10 * k, ib = 40 * k, tx = pad * 2 + ib, room = tw - tx - pad;
    const fs1 = 15 * k, fs2 = 13 * k;
    let y = (touch ? 84 : 12) * k, shown = 0;
    for (let i = 0; i < list.length && shown < 3; i++) {
      const t = list[i];
      shown++;
      t.t += dt;
      if (!t.sounded) { t.sounded = true; this.app.sound.play("click", { volume: 0.3 }); }
      if (t.hk !== k) { t.hk = k; t.h = Math.max(ib + pad * 2, pad * 2 + fs1 * 1.3 + 3 * k + gfx.measureWrap(t.desc, room, fs2, "sans")); }
      const e = easeOut(clamp(Math.min(t.t, t.dur - t.t) / 0.35, 0, 1));
      const x = w - tw - 12 * k + (1 - e) * (tw + 24 * k), th = t.h;
      gfx.alpha(clamp(e * 1.4, 0, 1));
      if (typeof gfx.shadow === "function") gfx.shadow(x, y, tw, th, 10 * k, 16 * k, 5 * k);
      gfx.gradient(x, y, tw, th, "#2E333FF4", "#1B1F27F4", false, 10 * k);
      gfx.color("#FFFFFF1E"); gfx.rectLine(x, y, tw, th, 10 * k, Math.max(1, k));
      gfx.color("#FFFFFF14"); gfx.rect(x + 8 * k, y + 1.5 * k, tw - 16 * k, 1.5 * k, k);
      gfx.color(t.accent); gfx.rect(x + 4 * k, y + 10 * k, 3 * k, th - 20 * k, 1.5 * k);
      // icon well
      const ix = x + pad + 4 * k, iy = y + (th - ib) / 2;
      gfx.color("#00000055"); gfx.rect(ix, iy, ib, ib, 8 * k);
      gfx.color("#FFFFFF10"); gfx.rectLine(ix, iy, ib, ib, 8 * k, Math.max(1, k));
      if (t.icon >= 0) {
        const pop = 1 + 0.18 * Math.max(0, Math.sin(clamp(t.t / 0.5, 0, 1) * Math.PI));
        const s = ib * 0.72 * pop;
        drawIcon(t.icon, ix + (ib - s) / 2, iy + (ib - s) / 2, s);
      } else if (t.mi) gfx.icon(t.mi, ix + ib / 2, iy + ib / 2, ib * 0.6, t.accent);
      gfx.color(t.accent); gfx.text(t.title, x + tx, y + pad - k, fs1, "bold");
      gfx.color("#E6E9EF"); gfx.wrap(t.desc, x + tx, y + pad + fs1 * 1.3 + 2 * k, room, fs2, "sans");
      // remaining time: a hairline under the toast
      gfx.color(t.accent); gfx.alpha(0.5); gfx.rect(x + 10 * k, y + th - 3 * k, (tw - 20 * k) * clamp(1 - t.t / t.dur, 0, 1), 1.5 * k, k); gfx.unalpha();
      gfx.unalpha();
      y += (th + 8 * k) * e;
    }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].t >= list[i].dur) list.splice(i, 1);
  }

  // Toasts (and their bookkeeping) over the inventory screen; main.js calls it after InvUI.draw when it wants to.
  drawOverlay(g, w, h, dt) {
    if (!g || !g.player) return;
    this.watch(g);
    this.drawToasts(w, h, this.app.uiScale(w, h), dt);
  }

  draw(g, w, h, dt) {
    const k = this.app.uiScale(w, h), inp = this.app.input;
    this.clock += dt;
    for (const m of this.messages) m.t -= dt;
    if (this.messages.length && this.messages[0].t <= 0) this.messages = this.messages.filter(m => m.t > 0);
    this.flash = Math.max(0, this.flash - dt);
    this.nameTimer = Math.max(0, this.nameTimer - dt);
    const p = g.player, inv = g.inventory;
    this.watch(g);
    if (this.sleep > 0) { gfx.alpha(this.sleep); gfx.color("#05060C"); gfx.rect(0, 0, w, h); gfx.unalpha(); }
    this.updatePhoto(w, h, k, dt);
    if (this.hidden || p.dead) { if (!this.photo) this.drawMessages(w, h, k); if (!this.hidden) this.drawToasts(w, h, k, dt); return; }
    const touch = !!inp.touchMode;

    this.drawCrosshair(g, w, h, k, touch);

    // ----- hotbar -----
    const hb = hotbarLayout(w, h, k, touch);
    const key = inv.selected * 4096 + (inv.held ? inv.held.id : 0);
    if (key !== this.selKey) {
      if (this.selKey !== null) { this.selPop = 1; if (inv.held) this.nameTimer = 2; }
      this.selKey = key;
    }
    this.selPop = Math.max(0, this.selPop - dt * 5);
    if (this.selX < 0 || Math.abs(this.selX - inv.selected) > 4) this.selX = inv.selected;   // wrap-around: no long slide
    else this.selX += (inv.selected - this.selX) * Math.min(1, dt * 22);
    this.drawHotbar(inv, hb, k);
    if (inv.slots[40]) this.drawOffhand(inv.slots[40], hb, k, p);

    // ----- survival: experience bar, hearts, hunger, air -----
    let top = hb.y - 4 * k;
    if (!p.creative) top = this.drawBars(g, hb, k, dt);
    // held item name: rises in, fades out
    if (this.nameTimer > 0 && inv.held) {
      const a = clamp(this.nameTimer, 0, 1), rise = clamp((2 - this.nameTimer) * 6, 0, 1);
      gfx.alpha(a);
      shadowText(itemName(inv.held.id), 0, top - 26 * k + (1 - rise) * 6 * k, 17 * k, "#FFFFFF", "center", w);
      gfx.unalpha();
    }
    if (this.flash > 0) { gfx.alpha(this.flash); gfx.color("#FF000040"); gfx.rect(0, 0, w, h); gfx.unalpha(); }
    this.drawMessages(w, h, k);
    if (this.debug || this.app.settings.showFps) this.drawDebug(g, w, h, k);
    if (touch) this.drawTouch(g, w, h, k, dt);
    this.drawToasts(w, h, k, dt);
  }

  drawCrosshair(g, w, h, k, touch) {
    const cx = w / 2, cy = h / 2;
    // touch aiming at the finger: only a small, quiet centre mark
    const quiet = touch && !this.app.input.crosshair;
    const c = (quiet ? 5 : 9) * k, t = 2 * k;
    gfx.alpha(quiet ? 0.6 : 1);
    gfx.color("#00000070"); gfx.rect(cx - c - 1, cy - t / 2 - 1, c * 2 + 2, t + 2, 1); gfx.rect(cx - t / 2 - 1, cy - c - 1, t + 2, c * 2 + 2, 1);
    gfx.color("#FFFFFFE8"); gfx.rect(cx - c, cy - t / 2, c * 2, t); gfx.rect(cx - t / 2, cy - c, t, c * 2);
    gfx.unalpha();
    // eating and drawing the bow show their progress around the crosshair
    const it = g.interaction, pr = it.eating ? clamp(it.eatProgress, 0, 1) : it.drawing ? it.bowProgress : 0;
    if (pr > 0) {
      const r = 16 * k;
      gfx.color("#00000060"); gfx.arc(cx, cy, r, 0, TAU, 4 * k);
      gfx.color(pr >= 1 ? "#FFE070" : "#FFFFFFD0"); gfx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + pr * TAU, 3 * k);
    }
  }

  // Minecraft's hotbar: a dark grey strip of nine bevelled stone cells, the white selection frame one pixel bigger
  // than the strip, sliding between slots.
  drawHotbar(inv, hb, k) {
    const S = hb.S, u = hb.pad, x0 = Math.round(hb.x), y0 = Math.round(hb.y), W = Math.round(hb.w), H = Math.round(hb.h);
    if (typeof gfx.shadow === "function") gfx.shadow(x0, y0, W, H, 3 * u, 14 * k, 4 * k);
    gfx.color("#000000B4"); gfx.rect(x0, y0, W, H);
    gfx.color("#FFFFFF1A"); gfx.rect(x0 + u, y0 + u, W - 2 * u, u);           // top light of the strip
    for (let i = 0; i < 9; i++) {
      const x = x0 + u + i * S, y = y0 + u;
      gfx.gradient(x + u, y + u, S - 2 * u, S - 2 * u, "#5A5A5AA8", "#3A3A3AA8");
      gfx.color("#1A1A1AC8"); gfx.rect(x + u, y + u, S - 2 * u, u); gfx.rect(x + u, y + 2 * u, u, S - 3 * u);   // inset: dark top / left
      gfx.color("#9A9A9A70"); gfx.rect(x + 2 * u, y + S - 2 * u, S - 3 * u, u); gfx.rect(x + S - 2 * u, y + 2 * u, u, S - 4 * u);   // light bottom / right
    }
    // selection: soft glow, black outline, white 2 px frame, grey inner line
    const fx = Math.round(x0 + u + this.selX * S - 2 * u), fy = y0 - u, fs = Math.round(S + 4 * u);
    gfx.color("#FFFFFF16"); gfx.rect(fx + 3 * u, fy + 3 * u, fs - 6 * u, fs - 6 * u);
    for (let i = 0; i < 9; i++) {
      const st = inv.slots[i];
      if (!st) continue;
      const x = x0 + u + i * S, y = y0 + u;
      if (i === inv.selected && this.selPop > 0) {
        const b = Math.sin(this.selPop * Math.PI) * 0.14 * S;
        drawStack(st, x - b / 2, y - b / 2 - b * 0.4, S + b, k);
      } else drawStack(st, x, y, S, k);
    }
    gfx.color("#000000D0"); ring(fx, fy, fs, fs, u);
    gfx.color("#F4F4F4"); ring(fx + u, fy + u, fs - 2 * u, fs - 2 * u, 2 * u);
    gfx.color("#A8A8A8A0"); ring(fx + 3 * u, fy + 3 * u, fs - 6 * u, fs - 6 * u, u);
  }

  // Minecraft's off-hand slot: one bevelled cell left of the hotbar with a small gap, drawn only while it holds
  // something; a raised shield lifts and glows a little.
  drawOffhand(st, hb, k, p) {
    const S = hb.S, u = hb.pad, H = Math.round(hb.h), y0 = Math.round(hb.y);
    const x0 = Math.round(hb.x - H - 7 * u);
    if (typeof gfx.shadow === "function") gfx.shadow(x0, y0, H, H, 3 * u, 14 * k, 4 * k);
    gfx.color("#000000B4"); gfx.rect(x0, y0, H, H);
    gfx.color("#FFFFFF1A"); gfx.rect(x0 + u, y0 + u, H - 2 * u, u);
    const x = x0 + u, y = y0 + u;
    gfx.gradient(x + u, y + u, S - 2 * u, S - 2 * u, "#5A5A5AA8", "#3A3A3AA8");
    gfx.color("#1A1A1AC8"); gfx.rect(x + u, y + u, S - 2 * u, u); gfx.rect(x + u, y + 2 * u, u, S - 3 * u);
    gfx.color("#9A9A9A70"); gfx.rect(x + 2 * u, y + S - 2 * u, S - 3 * u, u); gfx.rect(x + S - 2 * u, y + 2 * u, u, S - 4 * u);
    const up = p && p.blocking && itemDef(st.id)?.shield;
    if (up) {
      const a = p.blockT >= 0.25 ? 1 : 0.5;
      gfx.alpha(a * (p.blockFlash > 0 ? 0.9 : 0.45));
      gfx.color("#FFE9A0"); ring(x0 - u, y0 - u, H + 2 * u, H + 2 * u, u);
      gfx.unalpha();
    }
    drawStack(st, x, y - (up ? 2 * u : 0), S, k);
  }

  // Armor points (0..20) as ten chestplates above the hearts: full, half, empty; nothing without armor.
  drawArmor(points, x0, rowY, step, cs, u) {
    if (points <= 0) return false;
    for (let i = 0; i < 10; i++) {
      const v = points - i * 2;
      drawIconCell(v >= 2 ? "hud_armor_full" : v === 1 ? "hud_armor_half" : "hud_armor_empty", x0 + i * step - 3 * u, rowY, cs);
    }
    return true;
  }

  // Experience bar and level, hearts on the left, hunger on the right, bubbles above hunger, all in the hotbar's
  // pixel scale; returns the top of what was drawn.
  drawBars(g, hb, k, dt) {
    const p = g.player, u = hb.pad, x0 = Math.round(hb.x), W = Math.round(hb.w), y0 = Math.round(hb.y), t = this.clock;
    // ----- experience: a 5 px bar right above the hotbar, the level number over its middle -----
    const by = y0 - 7 * u, bh = 5 * u, f = p.xpProgress || 0;
    const lvT = p.levelUpT ?? 9, gainT = p.xpGainT ?? 9;
    if (lvT < 1.2) { gfx.alpha((1 - lvT / 1.2) * 0.8); gfx.color("#B8FF60"); gfx.rect(x0 - u, by - u, W + 2 * u, bh + 2 * u, 2 * u); gfx.unalpha(); }
    gfx.color("#000000C8"); gfx.rect(x0, by, W, bh);
    gfx.gradient(x0 + u, by + u, W - 2 * u, bh - 2 * u, "#1C2612", "#2A3818");
    if (f > 0) {
      const fw = Math.max(u, (W - 2 * u) * f);
      gfx.gradient(x0 + u, by + u, fw, bh - 2 * u, "#C8FF70", "#5CB81C");
      gfx.color("#FFFFFF55"); gfx.rect(x0 + u, by + u, fw, u);
      if (gainT < 0.6) { gfx.alpha((1 - gainT / 0.6) * 0.55); gfx.color("#FFFFFF"); gfx.rect(x0 + u, by + u, fw, bh - 2 * u); gfx.unalpha(); }
    }
    gfx.color("#00000050");
    for (let i = 1; i < 18; i++) gfx.rect(Math.round(x0 + u + (W - 2 * u) * i / 18), by + u, Math.max(1, u * 0.5), bh - 2 * u);
    if (p.level > 0) {
      if (p.level !== this.lvlN) { this.lvlN = p.level; this.lvlS = String(p.level); }
      const pop = lvT < 0.5 ? 1 + 0.45 * Math.sin(lvT / 0.5 * Math.PI) : 1;
      const fs = 9.5 * u * pop, ty = by - fs * 0.78, o = Math.max(1, u * 0.6);
      gfx.color("#000000");
      gfx.text(this.lvlS, x0 + o, ty, fs, "bold", "center", W); gfx.text(this.lvlS, x0 - o, ty, fs, "bold", "center", W);
      gfx.text(this.lvlS, x0, ty + o, fs, "bold", "center", W); gfx.text(this.lvlS, x0, ty - o, fs, "bold", "center", W);
      gfx.color(lvT < 1 ? "#E4FFB0" : "#80FF20"); gfx.text(this.lvlS, x0, ty, fs, "bold", "center", W);
    }

    // ----- hearts: 10 icons of 9 px at 8 px steps, 10 px above the bar -----
    const cs = 16 * u, step = 8 * u, rowY = by - 10 * u - 3 * u;   // the sprite cell's art starts 3 px in
    const hp = Math.max(0, Math.ceil(p.health));
    if (this.lastHealth < 0) this.lastHealth = hp;
    if (hp < this.lastHealth) { this.lostHealth = Math.max(this.lostHealth, this.lastHealth); this.lostT = 0.9; }
    else if (hp > this.lastHealth) this.regenT = 0;
    this.lastHealth = hp;
    this.lostT = Math.max(0, this.lostT - dt);
    if (this.lostT <= 0) this.lostHealth = 0;
    if (this.regenT >= 0) { this.regenT += dt * 18; if (this.regenT > 12) this.regenT = -1; }
    const low = hp <= 4;
    for (let i = 0; i < 10; i++) {
      const v = hp - i * 2;
      let oy = 0;
      if (low) oy += (Math.sin(t * 31 + i * 2.7) + Math.sin(t * 17 + i * 5.1)) * 0.45 * u;
      if (this.regenT >= 0) oy -= Math.max(0, 1 - Math.abs(this.regenT - i)) * 1.5 * u;
      const x = x0 + i * step - 3 * u, y = rowY + oy;
      this.sprite(2, x, y, cs);
      if (v >= 2) this.sprite(0, x, y, cs);
      else if (v === 1) this.sprite(1, x, y, cs);
      // the hearts just lost blink before they go
      if (this.lostT > 0 && v < 2 && this.lostHealth - i * 2 > Math.max(0, v)) {
        const blink = Math.sin(this.lostT * 28) > 0 ? 1 : 0.35;
        gfx.alpha(clamp(this.lostT * 1.6, 0, 1) * blink * 0.75);
        this.sprite(this.lostHealth - i * 2 >= 2 ? 0 : 1, x, y, cs);
        gfx.unalpha();
      }
    }
    // ----- hunger: right aligned, filled from the right -----
    const food = Math.max(0, Math.ceil(p.food)), hungry = food <= 6 || p.saturation <= 0 && food < 20;
    for (let i = 0; i < 10; i++) {
      const v = food - i * 2;
      const oy = hungry && (p.saturation <= 0 || food <= 6) ? Math.sin(t * 23 + i * 3.3) * 0.5 * u * (food <= 6 ? 1 : 0.5) : 0;
      const x = x0 + W - i * step - 12 * u, y = rowY + oy;
      this.sprite(5, x, y, cs);
      if (v >= 2) this.sprite(3, x, y, cs);
      else if (v === 1) this.sprite(4, x, y, cs);
    }
    let top = rowY + 3 * u;
    // ----- armor: above the hearts while any is worn -----
    const armorY = rowY - 10 * u;
    if (this.drawArmor(p.armorPoints || 0, x0, armorY, step, cs, u)) top = armorY + 3 * u;
    // ----- air: above hunger while under water -----
    const air = Math.max(0, Math.ceil(p.air));
    if (this.lastAir >= 0 && air < this.lastAir) { this.popT = 0; this.popAt = air; }
    this.lastAir = air;
    this.popT = Math.min(1, this.popT + dt * 3);
    if (p.eyeInWater || p.air < 10) {
      const ay = rowY - 10 * u;
      for (let i = 0; i < 10; i++) {
        const x = x0 + W - i * step - 12 * u;
        if (i < air) this.sprite(6, x, ay, cs);
        else if (i === this.popAt && this.popT < 1) {
          const s = cs * (1 + this.popT * 0.5);
          gfx.alpha(1 - this.popT); this.sprite(7, x - (s - cs) / 2, ay - (s - cs) / 2, s); gfx.unalpha();
        }
      }
      top = Math.min(top, ay + 3 * u);
    }
    // very low health: a soft red pulse at the screen edges
    if (hp <= 6 && hp > 0) {
      const Wd = this.app.w, Hd = this.app.h, e = Math.min(Wd, Hd) * 0.16;
      gfx.alpha((1 - hp / 7) * (0.55 + 0.45 * Math.sin(t * 4)) * 0.6);
      gfx.gradient(0, 0, Wd, e, "#A0000070", "#A0000000");
      gfx.gradient(0, Hd - e, Wd, e, "#A0000000", "#A0000070");
      gfx.gradient(0, 0, e, Hd, "#A0000070", "#A0000000", true);
      gfx.gradient(Wd - e, 0, e, Hd, "#A0000000", "#A0000070", true);
      gfx.unalpha();
    }
    return top;
  }

  drawMessages(w, h, k) {
    let y = h * 0.2;
    for (const m of this.messages) {
      const a = clamp(m.t, 0, 1), rise = clamp((4.5 - m.t) * 6, 0, 1);
      gfx.alpha(a * rise);
      const tw = gfx.textWidth(m.text, 18 * k, "bold") + 28 * k, yy = y + (1 - rise) * 8 * k;
      gfx.shadow((w - tw) / 2, yy - 4 * k, tw, 30 * k, 8 * k, 10 * k, 2 * k);
      gfx.color("#0C0E13B8"); gfx.rect((w - tw) / 2, yy - 4 * k, tw, 30 * k, 8 * k);
      shadowText(m.text, 0, yy, 18 * k, "#FFFFFF", "center", w);
      gfx.unalpha();
      y += 36 * k;
    }
  }

  drawDebug(g, w, h, k) {
    const p = g.player, s = g.world.v.stats();
    const lines = [`BlockCraft  ${g.fps} fps  ${(sys.fps && sys.fps()) || ""}`];
    if (this.debug) {
      const l = g.world.getLight(Math.floor(p.pos.x), Math.floor(p.eyeY), Math.floor(p.pos.z));
      lines.push(`XYZ ${p.pos.x.toFixed(1)} ${p.pos.y.toFixed(1)} ${p.pos.z.toFixed(1)}   ${TR("biome." + Math.max(0, g.world.biome(Math.floor(p.pos.x), Math.floor(p.pos.z))))}`);
      lines.push(`chunks ${s.visible}/${s.meshed}/${s.chunks}  quads ${s.quads}  draws ${s.drawCalls}  jobs ${s.pending}`);
      lines.push(`gen ${s.genMs.toFixed(1)} ms  mesh ${s.meshMs.toFixed(1)} ms  light ${l >> 4}/${l & 15}  entities ${g.entities.list.length}`);
      lines.push(`time ${((g.time % 1) * 24).toFixed(1)}h  ${g.weather.state}`);
    }
    gfx.color("#00000080");
    gfx.rect(6 * k, 6 * k, 520 * k, lines.length * 20 * k + 8 * k, 4 * k);
    lines.forEach((t, i) => { gfx.color("#FFFFFF"); gfx.text(t, 12 * k, 9 * k + i * 20 * k, 15 * k, "mono"); });
  }

  // ---------- touch controls ----------
  drawTouch(g, w, h, k, dt) {
    const inp = this.app.input, s = this.app.settings, now = sys.time();
    const op = clamp(s.touchOpacity ?? 0.7, 0.2, 1);
    gfx.alpha(op);
    // buttons
    for (const b of inp.buttons) {
      const held = inp.btn(b.id);
      const pa = this.press[b.id] = (this.press[b.id] || 0) + ((held ? 1 : 0) - (this.press[b.id] || 0)) * Math.min(1, dt * 20);
      const on = b.kind === "toggle" && inp.sneakToggle;
      const sc = 1 - pa * 0.08;
      if (b.square) {
        const bw = b.w * sc, x = b.cx - bw / 2, y = b.cy - bw / 2;
        gfx.shadow(x, y, bw, bw, 8 * k, 10 * k, 2 * k);
        gfx.color("#0C0E13B8"); gfx.rect(x, y, bw, bw, 8 * k);
        if (pa > 0.01) { gfx.color("#FFFFFF"); gfx.alpha(pa * 0.3); gfx.rect(x, y, bw, bw, 8 * k); gfx.unalpha(); }
        gfx.color("#FFFFFF30"); gfx.rectLine(x, y, bw, bw, 8 * k, 1.5 * k);
        gfx.icon(b.icon, b.cx, b.cy, bw * 0.5, "#FFFFFF");
        continue;
      }
      const r = b.r * sc;
      gfx.color("#00000045"); gfx.circle(b.cx, b.cy + 3 * k, r + 1 * k);
      gfx.color(on ? "#3E8E4ED0" : "#14171DA8"); gfx.circle(b.cx, b.cy, r);
      if (pa > 0.01) { gfx.color("#FFFFFF"); gfx.alpha(pa * 0.32); gfx.circle(b.cx, b.cy, r); gfx.unalpha(); }
      gfx.color("#FFFFFF14"); gfx.circle(b.cx, b.cy - r * 0.08, r * 0.86);   // soft top light
      gfx.color(on ? "#9CF0A8" : held ? "#FFFFFFE0" : "#FFFFFF66"); gfx.circleLine(b.cx, b.cy, r, (held || on ? 2.5 : 1.8) * k);
      gfx.icon(b.icon, b.cx, b.cy, r * 1.05, "#FFFFFF");
    }
    // stick: the floating ring under the thumb, or a faint hint where it usually is
    let st = null;
    for (const f of inp.fingers.values()) if (f.role === "stick") st = f;
    const R = inp.stickR;
    if (st) {
      const kx = st.bx + (st.kx || 0) * R, ky = st.by - (st.ky || 0) * R;
      gfx.color("#00000040"); gfx.circle(st.bx, st.by + 3 * k, R + 2 * k);
      gfx.color("#14171D80"); gfx.circle(st.bx, st.by, R);
      gfx.color("#FFFFFF55"); gfx.circleLine(st.bx, st.by, R, 2 * k);
      gfx.color("#FFFFFF22"); gfx.circleLine(st.bx, st.by, R * 0.55, 1.5 * k);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2, ax = st.bx + Math.cos(a) * R * 0.8, ay = st.by - Math.sin(a) * R * 0.8;
        gfx.icon(["chevron_right", "expand_less", "chevron_left", "expand_more"][i], ax, ay, R * 0.3, "#FFFFFF50");
      }
      // sprint: push past the top of the ring
      const sprint = inp.touchSprint || g.player.sprinting, sy = st.by - R - 22 * k;
      gfx.color(sprint ? "#FFFFFFD0" : "#14171D80"); gfx.circle(st.bx, sy, 15 * k);
      gfx.icon("keyboard_double_arrow_up", st.bx, sy, 20 * k, sprint ? "#14171D" : "#FFFFFF90");
      gfx.color("#00000050"); gfx.circle(kx, ky + 3 * k, R * 0.42);
      gfx.color("#F4F6FAE8"); gfx.circle(kx, ky, R * 0.42);
      gfx.color("#C9CED8"); gfx.circleLine(kx, ky, R * 0.42, 2 * k);
      gfx.color("#FFFFFF"); gfx.circle(kx - R * 0.08, ky - R * 0.1, R * 0.16);
    } else {
      const [x, y] = inp.stickHome;
      gfx.alpha(0.55);
      gfx.color("#14171D50"); gfx.circle(x, y, R);
      gfx.color("#FFFFFF40"); gfx.circleLine(x, y, R, 1.5 * k);
      gfx.color("#FFFFFF50"); gfx.circle(x, y, R * 0.36);
      gfx.unalpha();
    }
    // look fingers: the hold ring fills, then shows the break progress
    const it = g.interaction;
    for (const f of inp.fingers.values()) {
      if (f.role === "look" && !f.drag) {
        const r = 30 * k;
        if (!f.hold) {
          const c = (now - f.t0) / HOLD_TIME;
          if (c > 0.25) {
            gfx.color("#00000050"); gfx.arc(f.x, f.y, r, 0, TAU, 5 * k);
            gfx.color("#FFFFFFB0"); gfx.arc(f.x, f.y, r, -Math.PI / 2, -Math.PI / 2 + clamp(c, 0, 1) * TAU, 3 * k);
          }
        } else {
          const pr = it.breaking ? clamp(it.breaking.progress, 0, 1) : it.eating ? clamp(it.eatProgress, 0, 1) : it.drawing ? it.bowProgress : -1;
          gfx.color("#00000060"); gfx.arc(f.x, f.y, r, 0, TAU, 6 * k);
          if (pr >= 0) { gfx.color("#FFFFFF"); gfx.arc(f.x, f.y, r, -Math.PI / 2, -Math.PI / 2 + pr * TAU, 4 * k); }
          else { gfx.color("#FFFFFF"); gfx.alpha(0.5 + 0.4 * Math.sin(now * 10)); gfx.arc(f.x, f.y, r, 0, TAU, 3 * k); gfx.unalpha(); }
        }
      } else if (f.role === "look" && f.hold) {
        const pr = it.breaking ? clamp(it.breaking.progress, 0, 1) : -1;
        if (pr >= 0) {
          gfx.color("#00000060"); gfx.arc(f.x, f.y, 30 * k, 0, TAU, 6 * k);
          gfx.color("#FFFFFF"); gfx.arc(f.x, f.y, 30 * k, -Math.PI / 2, -Math.PI / 2 + pr * TAU, 4 * k);
        }
      } else if (f.role === "slot" && f.dropAt < Infinity && this.app.game && this.app.game.inventory.slots[f.slot]) {
        // long press on a hotbar slot drops the item
        const hb = inp.hotbar, c = 1 - (f.dropAt - now) / DROP_TIME;
        if (hb && (c > 0.2 || f.dropped)) {
          const cx = hb.x + hb.pad + (f.slot + 0.5) * hb.S, cy = hb.y + hb.h / 2;
          gfx.color("#00000060"); gfx.arc(cx, cy, hb.S * 0.46, 0, TAU, 5 * k);
          gfx.color("#FFD27A"); gfx.arc(cx, cy, hb.S * 0.46, -Math.PI / 2, -Math.PI / 2 + clamp(c, 0, 1) * TAU, 3 * k);
        }
      }
    }
    // taps: a quick ripple where the finger lifted
    for (const e of inp.fx) {
      const a = clamp((now - e.t) / 0.35, 0, 1);
      gfx.color("#FFFFFF"); gfx.alpha(1 - a);
      gfx.circleLine(e.x, e.y, (12 + a * 22) * k, 2.5 * k);
      gfx.unalpha();
    }
    gfx.unalpha();
  }
}
