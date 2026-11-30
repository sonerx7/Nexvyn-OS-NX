// Visual language of the inventory screens: soft dark panels with a light top edge, inset slots, rounded buttons,
// tabs and tooltips. Every size is multiplied by u (the screen scale), so the same code works from 640x400 windows
// to 1080p. Nothing here allocates per call except text the caller passes in.
import { drawIcon } from "./hud.js";
import { itemDef } from "./registry.js";
import { shadowText } from "./widgets.js";

export const C = {
  backdropTop: "#05070CA8", backdropBot: "#05070CE0",
  panelTop: "#2C313C", panelBot: "#1C2028", panelEdge: "#FFFFFF1C", panelHi: "#FFFFFF14", panelLine: "#00000055",
  text: "#F3F5F9", text2: "#AEB5C2", text3: "#79808E",
  slotEdge: "#0B0D11", slotTop: "#14171D", slotBot: "#1F242E", slotShade: "#00000050",
  hover: "#FFFFFF1A", focus: "#FFD45C", accent: "#62C24A", accentDark: "#3D8A2C", accentHi: "#8EE070",
  red: "#E5484D", redTint: "#E5484D38", orange: "#FF9A2E", gold: "#F2C14E",
  field: "#0F1217", fieldEdge: "#FFFFFF1A",
  btnTop: "#3A404D", btnBot: "#2A2F39", btnOnTop: "#6CCB52", btnOnBot: "#3E9230", btnOff: "#24282F",
  tipBg: "#0D0F14F4", tipEdge: "#8D7CFF66",
};

// count labels 0..999 as cached strings (stack counts are drawn every frame)
const COUNT = [];
export function countText(n) {
  if (n < 0 || n > 999) return String(n);
  return COUNT[n] || (COUNT[n] = String(n));
}

// durability bar colours from broken (0) to new (10)
const DUR = ["#E5484D", "#E8603F", "#EC7A38", "#F09432", "#F2AE2E", "#EEC52F", "#D4CF34", "#B1D23A", "#8CD441", "#6CD047", "#5BC94A"];

export const easeOut = t => 1 - (1 - t) * (1 - t) * (1 - t);
export const approach = (v, target, dt, speed) => v + (target - v) * Math.min(1, dt * speed);

export function softShadow(x, y, w, h, r, u) {
  if (typeof gfx.shadow === "function") gfx.shadow(x, y, w, h, r, 22 * u, 8 * u);
  else { gfx.color("#00000050"); gfx.rect(x + 2 * u, y + 6 * u, w, h, r); }
}

export function backdrop(w, h) {
  gfx.gradient(0, 0, w, h, C.backdropTop, C.backdropBot);
}

// a raised panel: shadow, vertical gradient, hairline edge and a light top edge
export function panel(x, y, w, h, u) {
  const r = 14 * u;
  softShadow(x, y, w, h, r, u);
  gfx.gradient(x, y, w, h, C.panelTop, C.panelBot, false, r);
  gfx.color(C.panelEdge); gfx.rectLine(x, y, w, h, r, Math.max(1, u));
  gfx.color(C.panelHi); gfx.rect(x + r * 0.6, y + 1.5 * u, w - r * 1.2, 2 * u, u);
}

// an inset area inside a panel (craft area, info card)
export function well(x, y, w, h, u) {
  gfx.color("#00000038"); gfx.rect(x, y, w, h, 10 * u);
  gfx.color("#FFFFFF0A"); gfx.rectLine(x, y, w, h, 10 * u, Math.max(1, u));
}

// inset slot box. hl: 0 none, 1 hover, 2 pressed / painted, 3 special (result, output)
export function slot(x, y, s, u, hl) {
  const r = 7 * u;
  gfx.color(hl === 3 ? "#4A3C16" : C.slotEdge); gfx.rect(x, y, s, s, r);
  gfx.gradient(x + u, y + u, s - 2 * u, s - 2 * u, hl === 3 ? "#1E1A12" : C.slotTop, hl === 3 ? "#2A2416" : C.slotBot, false, r - u);
  gfx.color(C.slotShade); gfx.rect(x + 3 * u, y + 1.5 * u, s - 6 * u, 2 * u, u);
  if (hl === 1) { gfx.color(C.hover); gfx.rect(x + u, y + u, s - 2 * u, s - 2 * u, r - u); }
  else if (hl === 2) { gfx.color("#62C24A40"); gfx.rect(x + u, y + u, s - 2 * u, s - 2 * u, r - u); }
}

// item icon with durability bar and stack count. s is the slot box size.
export function item(st, x, y, s, u, alpha) {
  if (!st) return;
  const pad = s * 0.13;
  if (alpha !== undefined && alpha < 1) gfx.alpha(alpha);
  drawIcon(st.id, x + pad, y + pad, s - pad * 2);
  const d = itemDef(st.id);
  if (d && d.durability && st.damage > 0) {
    const f = Math.max(0, Math.min(1, 1 - st.damage / d.durability));
    const bx = x + s * 0.16, by = y + s * 0.8, bw = s * 0.68, bh = Math.max(2, 3.5 * u);
    gfx.color("#000000CC"); gfx.rect(bx - u, by - u, bw + 2 * u, bh + 2 * u, bh);
    gfx.color(DUR[Math.round(f * 10)]); gfx.rect(bx, by, Math.max(bh, bw * f), bh, bh);
  }
  if (st.count > 1) {
    const fs = Math.max(9, s * 0.32);
    shadowText(countText(st.count), x, y + s - fs - 2 * u, fs, "#FFFFFF", "right", s - 4 * u);
  }
  if (alpha !== undefined && alpha < 1) gfx.unalpha();
}

// focus ring (controller) drawn around a rectangle
export function focusRing(x, y, w, h, u, t) {
  const pulse = 0.75 + 0.25 * Math.sin(t * 6);
  gfx.alpha(pulse);
  gfx.color(C.focus); gfx.rectLine(x - 2 * u, y - 2 * u, w + 4 * u, h + 4 * u, 9 * u, 3 * u);
  gfx.unalpha();
}

// rounded button. state: 0 normal, 1 hover / focus, 2 disabled. primary: green.
export function button(x, y, w, h, u, label, icon, state, primary) {
  const r = 9 * u;
  if (state !== 2) { gfx.color("#00000060"); gfx.rect(x, y + 2.5 * u, w, h, r); }
  if (state === 2) gfx.gradient(x, y, w, h, C.btnOff, C.btnOff, false, r);
  else if (primary) gfx.gradient(x, y, w, h, state === 1 ? C.accentHi : C.btnOnTop, C.btnOnBot, false, r);
  else gfx.gradient(x, y, w, h, state === 1 ? "#4A5161" : C.btnTop, C.btnBot, false, r);
  gfx.color(state === 2 ? "#FFFFFF0C" : "#FFFFFF26"); gfx.rect(x + r * 0.5, y + 1.5 * u, w - r, 1.5 * u, u);
  const col = state === 2 ? "#6E7480" : "#FFFFFF";
  let fs = Math.min(15 * u, h * 0.42);
  if (label) {
    let tw = gfx.textWidth(label, fs, "bold"), iw = icon ? fs * 1.35 : 0;
    const room = w - 14 * u;
    if (tw + iw > room) { const f = room / (tw + iw); fs *= f; tw *= f; iw *= f; }   // long translations shrink
    const total = tw + iw, x0 = x + (w - total) / 2;
    if (icon) gfx.icon(icon, x0 + fs * 0.55, y + h / 2, fs * 1.25, col);
    if (state === 2) { gfx.color(col); gfx.text(label, x0 + iw, y + (h - fs) / 2 - u, fs, "bold"); }
    else shadowText(label, x0 + iw, y + (h - fs) / 2 - u, fs, col, "left", 0, "bold");
  } else if (icon) gfx.icon(icon, x + w / 2, y + h / 2, Math.min(w, h) * 0.56, col);
}

// a small round icon button (close, toggles)
export function roundButton(cx, cy, r, u, icon, bg, state) {
  gfx.color("#00000066"); gfx.circle(cx, cy + 2 * u, r);
  gfx.color(state === 1 ? "#FFFFFF" : bg); gfx.circle(cx, cy, r);
  gfx.icon(icon, cx, cy, r * 1.2, state === 1 ? bg : "#FFFFFF");
}

// one tab of a tab strip; icon is an item id (number) or a material icon name (string)
export function tab(x, y, w, h, u, icon, active, hover) {
  const r = 9 * u;
  if (active) {
    gfx.gradient(x, y, w, h, "#3A4150", "#2C313C", false, r);
    gfx.color(C.accent); gfx.rect(x + w * 0.2, y + h - 4 * u, w * 0.6, 3 * u, 1.5 * u);
  } else {
    gfx.color(hover ? "#2A2F3A" : "#1A1E25"); gfx.rect(x, y, w, h, r);
  }
  gfx.color(active ? "#FFFFFF2A" : "#FFFFFF10"); gfx.rectLine(x, y, w, h, r, Math.max(1, u));
  const s = Math.min(w, h) * 0.56;
  if (!active) gfx.alpha(0.6);
  if (typeof icon === "number") drawIcon(icon, x + (w - s) / 2, y + (h - s) / 2 - u, s);
  else gfx.icon(icon, x + w / 2, y + h / 2 - u, s, "#FFFFFF");
  if (!active) gfx.unalpha();
}

// text field look (search)
export function field(x, y, w, h, u, text, placeholder, focused) {
  const r = h / 2;
  gfx.color(C.field); gfx.rect(x, y, w, h, r);
  gfx.color(focused ? C.focus : C.fieldEdge); gfx.rectLine(x, y, w, h, r, focused ? 2 * u : Math.max(1, u));
  gfx.icon("search", x + h * 0.55, y + h / 2, h * 0.5, C.text3);
  const fs = h * 0.42, tx = x + h * 1.0, tw = w - h * (text ? 1.9 : 1.2);
  gfx.clip(tx, y, Math.max(0, tw), h);
  gfx.color(text ? C.text : C.text3);
  gfx.text(text || placeholder, tx, y + (h - fs) / 2 - u, fs, text ? "semibold" : "sans");
  gfx.unclip();
  if (text) gfx.icon("close", x + w - h * 0.5, y + h / 2, h * 0.45, C.text2);
}

// directional arrow (crafting / smelting); f fills it from the left (0..1, or -1 for an idle arrow)
export function arrow(x, y, w, h, u, f, col) {
  const body = h * 0.34, head = h, bx = x, bw = w - head * 0.62;
  gfx.color("#00000055"); gfx.rect(bx, y - body / 2 + 2 * u, bw, body, body / 2);
  gfx.poly([x + bw - u, y - head / 2 + 2 * u, x + w, y + 2 * u, x + bw - u, y + head / 2 + 2 * u]);
  gfx.color("#3B414D"); gfx.rect(bx, y - body / 2, bw, body, body / 2);
  gfx.poly([x + bw - u, y - head / 2, x + w, y, x + bw - u, y + head / 2]);
  if (f > 0) {
    const fw = w * f;
    gfx.clip(x, y - head / 2 - u, fw, head + 2 * u);
    gfx.color(col || C.accent); gfx.rect(bx, y - body / 2, bw, body, body / 2);
    gfx.poly([x + bw - u, y - head / 2, x + w, y, x + bw - u, y + head / 2]);
    gfx.unclip();
  }
}

// animated flame for the furnace; f = remaining fuel (0..1), t = time for the flicker
export function flame(cx, by, s, f, t) {
  const h = s * 0.95;
  gfx.color("#00000040"); gfx.circle(cx, by - h * 0.32, s * 0.36);
  gfx.color("#3B414D");
  gfx.poly([cx - s * 0.32, by - h * 0.3, cx, by - h, cx + s * 0.32, by - h * 0.3, cx + s * 0.22, by - h * 0.06, cx - s * 0.22, by - h * 0.06]);
  if (f <= 0) return;
  const top = by - h * f;
  gfx.clip(cx - s, top, s * 2, by - top + 1);
  const fl = Math.sin(t * 13) * 0.06 + Math.sin(t * 21 + 1) * 0.04;
  gfx.color(C.orange);
  gfx.poly([cx - s * 0.32, by - h * 0.3, cx + s * fl * 0.6, by - h * (1 + fl * 0.4), cx + s * 0.32, by - h * 0.3, cx + s * 0.22, by - h * 0.06, cx - s * 0.22, by - h * 0.06]);
  gfx.color("#FFD45C");
  gfx.poly([cx - s * 0.17, by - h * 0.22, cx - s * fl * 0.5, by - h * (0.68 - fl * 0.3), cx + s * 0.17, by - h * 0.22, cx + s * 0.11, by - h * 0.08, cx - s * 0.11, by - h * 0.08]);
  gfx.unclip();
}

// tooltip box near (ax, ay) kept inside the screen; line2 is optional, line2col its colour
export function tooltip(ax, ay, w, h, u, line1, line2, line2col) {
  const f1 = 15 * u, f2 = 13 * u, pad = 9 * u;
  const tw = Math.max(gfx.textWidth(line1, f1, "bold"), line2 ? gfx.textWidth(line2, f2, "sans") : 0) + pad * 2;
  const th = pad * 2 + f1 + (line2 ? f2 + 5 * u : 0);
  const x = Math.max(4, Math.min(w - tw - 4, ax)), y = Math.max(4, Math.min(h - th - 4, ay - th));
  gfx.color("#00000070"); gfx.rect(x + 2 * u, y + 3 * u, tw, th, 8 * u);
  gfx.color(C.tipBg); gfx.rect(x, y, tw, th, 8 * u);
  gfx.color(C.tipEdge); gfx.rectLine(x, y, tw, th, 8 * u, 1.5 * u);
  gfx.color(C.text); gfx.text(line1, x + pad, y + pad - u, f1, "bold");
  if (line2) { gfx.color(line2col || C.text2); gfx.text(line2, x + pad, y + pad + f1 + 4 * u, f2, "sans"); }
}

// thin vertical scroll bar; f = position 0..1, vis = visible share 0..1
export function scrollbar(x, y, h, u, f, vis) {
  const w = 5 * u, th = Math.max(24 * u, h * vis);
  gfx.color("#00000055"); gfx.rect(x, y, w, h, w / 2);
  gfx.color("#FFFFFF55"); gfx.rect(x, y + (h - th) * f, w, th, w / 2);
}
