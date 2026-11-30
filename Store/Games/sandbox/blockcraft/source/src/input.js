// Controller-first input with keyboard, mouse and touch on top.
//   Controller: left stick move (click: sprint), right stick look (click: sneak), ZR break / attack, ZL use / place,
//   B jump (double tap in creative: fly), X inventory, Y drop, L / R hotbar, D-pad up camera, D-pad down drop,
//   D-pad left / right hotbar, + pause, - map of controls. Flying (Creative): hold B to rise, hold the right stick
//   click to descend (it does not toggle sneaking while flying), double tap B to stop flying.
//   Keyboard: WASD move, arrows look, Space jump, Shift sneak, Ctrl sprint, E inventory, Q drop, 1-9 hotbar,
//   F5 / V camera, Esc pause, F3 debug, F1 hide HUD, T time of day (Creative). Flying: Space up, Shift down.
//   Mouse: left break, right click place, right drag look; with relative mouse (SDK 1.14) plain mouse motion looks.
//   Touch (multitouch, SDK 1.16 input.touches(); single pointer events as fallback): every finger owns one role until
//   it lifts - the floating stick (lower left; push past the top of the ring to sprint), look (drag anywhere else;
//   tap = use / place, hold = break / attack, aimed at the finger unless crosshair mode is on), an on-screen button
//   (held while the finger stays down) or a hotbar slot (tap selects, hold drops).
import { clamp } from "./util.js";
import { hotbarLayout } from "./hud.js";

export const HOLD_TIME = 0.3;        // seconds a still finger needs to start breaking
export const DROP_TIME = 0.55;       // seconds on a hotbar slot before the item drops
const DROP_REPEAT = 0.3;
const SLOP = 12;                     // px (at 720p) a finger may wander and still tap / hold
const LOOK_RATE = 3.2;               // radians per screen height of finger travel at touch sensitivity 1
const LOOK_SMOOTH = 30;              // 1/s: how fast smoothed finger look catches up
const MOUSE_REL = 0.003;             // radians per relative mouse count at sensitivity 1

export class Input {
  constructor() {
    this.keys = new Set();
    this.keysPressed = new Set();
    this.mouse = { x: 0, y: 0, l: false, r: false, lPressed: false, rPressed: false, rDrag: 0, lookDx: 0, lookDy: 0, relDx: 0, relDy: 0 };
    this.wheel = 0;
    this.touchMode = false;
    this.fingers = new Map();  // id -> { id, role: none|stick|look|btn|slot, x, y, x0, y0, t0, moved, drag, hold, ... }
    this.evFingers = new Map(); // fallback fingers rebuilt from pointer events (negative ids)
    this.evSeq = 0;
    this.polled = typeof input !== "undefined" && typeof input.touches === "function";
    this.polledSeen = false;   // input.touches() has reported a finger at least once
    this.active = false;       // touch gameplay roles are live (playing, no menu)
    this.crosshair = false;    // touch crosshair mode: aim with the screen centre
    this.stickVec = [0, 0];    // virtual stick
    this.stickR = 64;
    this.stickHome = [130, 560];
    this.touchSprint = false;  // the stick finger is pushed past the top of the ring
    this.lookPending = [0, 0]; // finger look not yet applied (smoothed out over a few frames)
    this.lookUsed = false;
    this.touchTap = false;     // short tap on the look area this frame
    this.touchHold = false;    // a look finger is held still long enough: break / attack (or eat, draw the bow)
    this.touchHoldStart = false;
    this.touchAim = null;      // { x, y } screen point the touch aims at, or null for the crosshair
    this.touchSlot = -1;       // hotbar slot tapped this frame
    this.touchDrop = false;    // a held hotbar slot drops one item this frame
    this.fx = [];              // short-lived touch feedback for the HUD: { x, y, t }
    this.buttons = [];         // on-screen touch buttons [{ id, icon, x, y, w, h, cx, cy, r, kind }]
    this.hotbar = null;        // touch hotbar rectangle { x, y, w, h, S, pad }
    this.buttonPressed = new Set();
    this.buttonHeld = new Set();
    this.lastJump = -1;
    this.doubleJump = false;
    this.lastFwd = -1;
    this.doubleFwd = false;
    this.sneakToggle = false;
    this.sprintToggle = false;
    this.w = 1280; this.h = 720; this.k = 1;
    this.padStamp = {};
    this.relMouse = false;     // relative mouse look is on
    this.wantMouse = false;    // a real mouse clicked: ask for relative mode on the next gameplay frame
    this.flying = false;       // the player flies (from updateTouch): the right stick click descends instead of sneaking
    this.lastDevice = "pad";   // pad | keys | touch: the input the player used last (which hints to show)
    this.photo = false;        // photo mode (set by the HUD): - and the corner touch button bring the HUD back
    this.photoExit = false;    // sticky: the player asked to leave photo mode (the HUD takes it)
  }
  echo(key) {
    const pad = key === "escape" ? "b" : key;
    const t = this.padStamp[pad];
    return t !== undefined && sys.time() - t < 0.15;
  }

  event(e) {
    switch (e.type) {
      case "keydown":
        if ((e.key === "escape" || e.key === "up" || e.key === "down" || e.key === "left" || e.key === "right") && this.echo(e.key)) break;
        if (!this.keys.has(e.key)) this.keysPressed.add(e.key);
        this.keys.add(e.key);
        this.touchMode = false;
        this.lastDevice = "keys";
        break;
      case "keyup": this.keys.delete(e.key); break;
      case "mousedown":
        if (e.touch) { this.touchEvent(e); break; }
        this.touchMode = false;
        if (!this.echo("a") && !this.echo("x")) this.lastDevice = "keys";
        if (e.button === "right") { this.mouse.r = true; this.mouse.rDrag = 0; if (this.relMouse) this.mouse.rPressed = true; }
        else { this.mouse.l = true; this.mouse.lPressed = true; }
        // a click made by the controller cursor is no reason to grab the mouse
        if (!this.echo("a") && !this.echo("x") && !this.echo("zr") && !this.echo("zl")) this.wantMouse = true;
        this.mouse.x = e.x; this.mouse.y = e.y;
        break;
      case "mouseup":
        if (e.touch || (!this.polledSeen && this.evOpen())) { this.touchEvent(e); break; }
        if (e.button === "right") { if (this.mouse.r && !this.relMouse && this.mouse.rDrag < 6) this.mouse.rPressed = true; this.mouse.r = false; }
        else this.mouse.l = false;
        break;
      case "mousemove":
        if (e.touch || (!this.polledSeen && this.evOpen())) { this.touchEvent(e); break; }
        if (this.mouse.r && !this.relMouse) {
          const dx = e.x - this.mouse.x, dy = e.y - this.mouse.y;
          this.mouse.lookDx += dx; this.mouse.lookDy += dy;
          this.mouse.rDrag += Math.abs(dx) + Math.abs(dy);
        }
        this.mouse.x = e.x; this.mouse.y = e.y;
        break;
      case "scroll": if (!e.touch) this.wheel += e.dy > 0 ? 1 : e.dy < 0 ? -1 : 0; break;
      case "paddown": this.padStamp[e.pad] = sys.time(); this.touchMode = false; this.lastDevice = "pad"; break;
    }
  }

  // ---------- relative mouse (SDK 1.14) ----------
  setRelative(on) {
    if (typeof input === "undefined" || typeof input.relativeMouse !== "function") return;
    if (!on && !this.relMouse) return;
    let ok = false;
    try { ok = !!input.relativeMouse(on); } catch (e) { ok = false; }
    this.relMouse = on && ok;
    this.mouse.relDx = this.mouse.relDy = 0;
  }
  releaseMouse() { this.wantMouse = false; this.setRelative(false); }

  // ---------- touch: pointer event fallback ----------
  evOpen() { for (const f of this.evFingers.values()) if (!f.ended) return true; return false; }
  touchEvent(e) {
    this.touchMode = true;
    this.lastDevice = "touch";
    if (this.polledSeen) return;   // input.touches() drives the fingers
    const m = this.evFingers;
    if (e.type === "mousedown") {
      for (const f of m.values()) f.ended = true;
      m.set(-(++this.evSeq), { x: e.x, y: e.y, ended: false, cancel: false });
      return;
    }
    let last = null;
    for (const f of m.values()) if (!f.ended) last = f;
    if (!last) return;
    last.x = e.x; last.y = e.y;
    if (e.type === "mouseup") { last.ended = true; last.cancel = !!e.cancel; }
  }

  // ---------- touch: layout ----------
  // Buttons are laid out here (not in the HUD) so hits are tested against the same frame's layout the HUD draws.
  layoutTouch(c) {
    const w = c.w, h = c.h, k = c.k, s = c.settings || {};
    const z = k * clamp(s.touchSize || 1, 0.6, 1.6);
    const B = [];
    const add = (id, icon, cx, cy, d, kind) => B.push({ id, icon, cx, cy, r: d / 2, x: cx - d / 2, y: cy - d / 2, w: d, h: d, kind: kind || "hold" });
    if (this.photo) {
      // photo mode: no buttons or hotbar, only a small corner button that brings the HUD back (stick and look stay)
      const pd = 52 * z;
      add("photo", "visibility", w - 16 * k - pd / 2, 16 * k + pd / 2, pd, "tap");
      this.buttons = B;
      this.hotbar = null;
      this.stickR = 64 * z;
      this.stickHome = [28 * k + this.stickR * 1.5, h - 46 * k - this.stickR * 1.5];
      return;
    }
    const hb = this.hotbar = hotbarLayout(w, h, k, true);
    const jd = 86 * z, jx = w - 22 * k - jd / 2 - 6 * z, jy = h - 34 * k - jd / 2;
    if (c.flying) {
      add("flyDown", "keyboard_double_arrow_down", jx, jy, 76 * z);
      add("flyUp", "keyboard_double_arrow_up", jx, jy - 88 * z, 76 * z);
    } else {
      add("jump", "keyboard_double_arrow_up", jx, jy, jd);
      add("sneak", "expand_more", jx - 92 * z, jy + 12 * z, 64 * z, "toggle");
    }
    if (this.crosshair) {
      add("attack", "construction", jx, jy - 194 * z, 80 * z);
      add("use", "pan_tool", jx - 102 * z, jy - 132 * z, 72 * z);
    }
    const td = 52 * z, ty = 16 * k + td / 2;
    add("pause", "pause", w - 16 * k - td / 2, ty, td, "tap");
    add("camera", "videocam", w - 16 * k - td * 1.5 - 12 * k, ty, td, "tap");
    const id = hb.h;
    B.push({ id: "inv", icon: "backpack", x: hb.x + hb.w + 8 * k, y: hb.y, w: id, h: id, cx: hb.x + hb.w + 8 * k + id / 2, cy: hb.y + id / 2, r: id / 2, kind: "tap", square: true });
    this.buttons = B;
    this.stickR = 64 * z;
    this.stickHome = [28 * k + this.stickR * 1.5, h - 46 * k - this.stickR * 1.5];
  }
  buttonAt(x, y) {
    for (const b of this.buttons) {
      if (b.square) { if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return b; }
      else if (Math.hypot(x - b.cx, y - b.cy) <= b.r * 1.15 + 4 * this.k) return b;   // a little forgiving for thumbs
    }
    return null;
  }
  onHotbar(x, y) { const hb = this.hotbar; return !!hb && x >= hb.x && x < hb.x + hb.w && y >= hb.y && y < hb.y + hb.h; }
  slotAt(x) { const hb = this.hotbar; return clamp(Math.floor((x - hb.x - hb.pad) / hb.S), 0, 8); }
  stickFinger() { for (const f of this.fingers.values()) if (f.role === "stick") return f; return null; }

  // ---------- touch: fingers ----------
  beginFinger(id, x, y, now) {
    const f = { id, role: "none", x, y, x0: x, y0: y, t0: now, moved: 0, drag: false, hold: false };
    this.fingers.set(id, f);
    this.touchMode = true;
    this.lastDevice = "touch";
    if (!this.active) return f;
    const b = this.buttonAt(x, y);
    if (b) { f.role = "btn"; f.btn = b.id; this.buttonPressed.add(b.id); return f; }
    if (this.onHotbar(x, y)) {
      f.role = "slot"; f.slot = this.slotAt(x); f.dropAt = now + DROP_TIME;
      this.touchSlot = f.slot;
      return f;
    }
    if (!this.stickFinger() && x < this.w * 0.42 && y > this.h * 0.3) {
      // floating stick: the ring appears under the thumb (kept on screen), input is relative to where it landed
      const R = this.stickR, m = 10 * this.k;
      f.role = "stick";
      f.bx = clamp(x, R + m, this.w - R - m); f.by = clamp(y, R + m, this.h - R - m);
      return f;
    }
    f.role = "look";
    return f;
  }
  moveFinger(f, x, y, now) {
    const dx = x - f.x, dy = y - f.y;
    f.x = x; f.y = y;
    if (Math.abs(dx) + Math.abs(dy) > this.h * 0.35) return;   // a jump in the touch data, not a swipe
    f.moved = Math.max(f.moved, Math.hypot(x - f.x0, y - f.y0));
    if (f.role === "look") {
      if (!f.drag && !f.hold && f.moved > SLOP * this.k) f.drag = true;
      if (f.drag || f.hold) { this.lookPending[0] += dx; this.lookPending[1] += dy; }
    } else if (f.role === "slot") {
      if (this.onHotbar(x, y)) {
        const s = this.slotAt(x);
        if (s !== f.slot) { f.slot = s; f.dropAt = now + DROP_TIME; this.touchSlot = s; }
      } else f.dropAt = Infinity;   // slid off the hotbar: no drop
    }
  }
  endFinger(f, normal, now) {
    this.fingers.delete(f.id);
    if (!normal || !this.active) return;
    if (f.role === "look" && !f.drag && !f.hold && now - f.t0 < HOLD_TIME + 0.05) {
      this.touchTap = true;
      this.tapAt = { x: f.x, y: f.y };
      this.fx.push({ x: f.x, y: f.y, t: now });
    }
  }
  cancelFingers() {
    for (const f of this.fingers.values()) f.role = "none";
    this.buttonHeld.clear();
    this.stickVec = [0, 0];
    this.touchSprint = false;
    this.touchHold = false;
    this.touchAim = null;
    this.lookPending[0] = this.lookPending[1] = 0;
  }

  // Once per frame before the game reads input. c: { active, w, h, k, settings, flying }
  updateTouch(c) {
    c = c || { active: false, w: this.w, h: this.h, k: 1 };
    this.w = c.w || this.w; this.h = c.h || this.h; this.k = c.k || 1;
    const s = c.settings || {};
    this.crosshair = !!s.touchCrosshair;
    this.flying = !!c.flying;
    const was = this.active;
    this.active = !!c.active;
    if (was && !this.active) this.cancelFingers();
    this.layoutTouch(c);
    // relative mouse only while playing
    if (!this.active) { this.wantMouse = false; if (this.relMouse) this.setRelative(false); }
    else if (this.wantMouse) { this.wantMouse = false; if (s.mouseLook !== false) this.setRelative(true); }
    if (this.relMouse && typeof input.mouseDelta === "function") {
      let d = null;
      try { d = input.mouseDelta(); } catch (e) { d = null; }
      if (d) { this.mouse.relDx += +d[0] || 0; this.mouse.relDy += +d[1] || 0; }
    }

    // the finger list: input.touches() when the system has it, else the fingers rebuilt from pointer events
    let list = null;
    if (this.polled) {
      try { list = input.touches(); } catch (e) { list = null; }
      if (list && list.length) { this.polledSeen = true; this.evFingers.clear(); }
    }
    if (!this.polledSeen) {
      list = [];
      for (const [id, f] of this.evFingers) {
        list.push({ id, x: f.x, y: f.y, phase: f.ended ? (f.cancel ? "cancelled" : "ended") : "moved" });
        if (f.ended) this.evFingers.delete(id);
      }
    }
    const now = sys.time(), seen = new Set();
    for (const t of list || []) {
      if (!t || typeof t.x !== "number") continue;
      const id = t.id;
      seen.add(id);
      let f = this.fingers.get(id);
      if (f && t.phase === "began") { this.endFinger(f, false, now); f = null; }   // the id was reused
      if (!f) f = this.beginFinger(id, t.x, t.y, now);
      else this.moveFinger(f, t.x, t.y, now);
      if (t.phase === "ended") this.endFinger(f, true, now);
      else if (t.phase === "cancelled") this.endFinger(f, false, now);
    }
    for (const f of [...this.fingers.values()]) if (!seen.has(f.id)) this.endFinger(f, false, now);   // gone without "ended"

    if (this.photo && this.buttonPressed.has("photo")) this.photoExit = true;
    // per-frame results
    this.buttonHeld.clear();
    this.stickVec = [0, 0];
    this.touchSprint = false;
    this.touchHold = false;
    this.touchAim = null;
    if (!this.active) { this.lookPending[0] = this.lookPending[1] = 0; this.tapAt = null; return; }
    let holdF = null, aimF = null;
    for (const f of this.fingers.values()) {
      if (f.role === "btn") this.buttonHeld.add(f.btn);
      else if (f.role === "stick") {
        const R = this.stickR;
        let vx = (f.x - f.x0) / R, vy = -(f.y - f.y0) / R;
        const len = Math.hypot(vx, vy), l = Math.min(1, len);
        if (len > 1) { vx /= len; vy /= len; }
        f.kx = vx; f.ky = vy;                              // knob, for drawing
        const m = l < 0.12 ? 0 : (l - 0.12) / 0.88, sc = l > 0 ? m / l : 0;
        this.stickVec = [vx * sc, vy * sc];
        const up = (f.y0 - f.y) / R;
        this.touchSprint = up > 1.25 && Math.abs(f.x - f.x0) < (f.y0 - f.y) * 0.75;
      } else if (f.role === "look") {
        if (!f.hold && !f.drag && now - f.t0 >= HOLD_TIME) { f.hold = true; this.touchHoldStart = true; }
        if (f.hold) { this.touchHold = true; holdF = holdF || f; }
        else if (!f.drag) aimF = aimF || f;
      } else if (f.role === "slot") {
        if (now >= f.dropAt) { this.touchDrop = true; f.dropAt = now + DROP_REPEAT; f.dropped = true; }
      }
    }
    if (!this.crosshair) {
      const a = this.tapAt || holdF || aimF;
      if (a) this.touchAim = { x: a.x, y: a.y };
    }
    this.tapAt = null;
    // finger look that the game did not take (sleeping, a menu) must not pile up into a jump later
    if (!this.lookUsed) this.lookPending[0] = this.lookPending[1] = 0;
    this.lookUsed = false;
    const fxt = now - 0.4;
    if (this.fx.length) this.fx = this.fx.filter(e => e.t > fxt);
  }

  // ---------- queries (call once per frame, then endFrame) ----------
  key(k) { return this.keys.has(k); }
  keyPressed(k) { return this.keysPressed.has(k); }
  pad(b) { return input.down(b); }
  padPressed(b) { return input.pressed(b); }
  btn(id) { return this.buttonHeld.has(id); }
  btnPressed(id) { return this.buttonPressed.has(id); }

  // [strafe, forward] in -1..1
  move() {
    const [lx, ly] = input.stick("left");
    let s = Math.abs(lx) > 0.15 ? lx : 0, f = Math.abs(ly) > 0.15 ? ly : 0;
    if (this.key("w")) f += 1;
    if (this.key("s")) f -= 1;
    if (this.key("d")) s += 1;
    if (this.key("a")) s -= 1;
    s += this.stickVec[0]; f += this.stickVec[1];
    return [clamp(s, -1, 1), clamp(f, -1, 1)];
  }
  // [dyaw, dpitch] radians for this frame; tsens is the separate touch look sensitivity
  look(dt, sens, tsens = 1) {
    const [rx, ry] = input.stick("right");
    const k = 2.6 * sens * dt;
    const curve = v => (Math.abs(v) < 0.12 ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - 0.12) / 0.88, 1.6));
    let dyaw = -curve(rx) * k * 1.15, dpitch = curve(ry) * k;
    const kb = 2.2 * sens * dt;
    if (this.key("left")) dyaw += kb;
    if (this.key("right")) dyaw -= kb;
    if (this.key("up")) dpitch += kb;
    if (this.key("down")) dpitch -= kb;
    const m = 0.0042 * sens;
    dyaw -= this.mouse.lookDx * m; dpitch -= this.mouse.lookDy * m;
    const mr = MOUSE_REL * sens;
    dyaw -= this.mouse.relDx * mr; dpitch -= this.mouse.relDy * mr;
    this.mouse.lookDx = this.mouse.lookDy = this.mouse.relDx = this.mouse.relDy = 0;
    // fingers: smoothed so a jerky frame does not show, and nothing is lost (the remainder drains next frames)
    const p = this.lookPending, a = 1 - Math.exp(-LOOK_SMOOTH * Math.max(dt, 0.001));
    let ex = p[0] * a, ey = p[1] * a;
    if (Math.abs(p[0] - ex) < 0.05 && Math.abs(p[1] - ey) < 0.05) { ex = p[0]; ey = p[1]; }
    p[0] -= ex; p[1] -= ey;
    const kt = LOOK_RATE * tsens / Math.max(1, this.h);
    dyaw -= ex * kt * 1.1; dpitch -= ey * kt;
    this.lookUsed = true;
    return [dyaw, dpitch];
  }
  jumpHeld() { return this.pad("b") || this.key("space") || this.btn("jump") || this.btn("flyUp"); }
  jumpPressed() {
    const p = this.padPressed("b") || this.keyPressed("space") || this.btnPressed("jump") || this.btnPressed("flyUp");
    if (p) {
      const now = sys.time();
      this.doubleJump = now - this.lastJump < 0.3;
      this.lastJump = now;
    }
    return p;
  }
  // flying down: Shift (through sneakHeld), the touch button, or the right stick click held
  descendHeld() { return this.btn("flyDown") || this.pad("rstick") || this.key("shift") || this.key("lshift"); }
  sneakHeld() {
    if ((this.padPressed("rstick") && !this.flying) || this.btnPressed("sneak")) this.sneakToggle = !this.sneakToggle;
    return this.key("shift") || this.key("lshift") || this.sneakToggle;
  }
  sprintPressed() { return this.padPressed("lstick") || this.keyPressed("ctrl") || this.keyPressed("r") || this.btnPressed("sprint"); }
  breakHeld() { return this.pad("zr") || this.mouse.l || this.key("f") || this.btn("attack"); }
  breakPressed() { return this.padPressed("zr") || this.mouse.lPressed || this.keyPressed("f") || this.btnPressed("attack"); }
  useHeld() { return this.pad("zl") || this.pad("a") || this.key("g") || this.btn("use") || (this.relMouse && this.mouse.r); }
  usePressed() { return this.padPressed("zl") || this.padPressed("a") || this.mouse.rPressed || this.keyPressed("g") || this.btnPressed("use"); }
  // swap the held item with the off-hand (Minecraft's F; F breaks here, so X)
  swapPressed() { return this.keyPressed("x") || this.btnPressed("swap"); }
  inventoryPressed() { return this.padPressed("x") || this.keyPressed("e") || this.btnPressed("inv"); }
  dropPressed() { return this.padPressed("y") || this.padPressed("down") || this.keyPressed("q") || this.touchDrop; }
  pausePressed() { return this.padPressed("plus") || this.keyPressed("escape") || this.btnPressed("pause"); }
  cameraPressed() { return this.padPressed("up") || this.keyPressed("f5") || this.keyPressed("v") || this.btnPressed("camera"); }
  helpPressed() {
    const p = this.padPressed("minus") || this.keyPressed("h");
    if (this.photo) { if (p) this.photoExit = true; return false; }   // in photo mode - brings the HUD back
    return p;
  }
  hotbarDelta() {
    let d = this.wheel;
    if (this.padPressed("r") || this.padPressed("right")) d += 1;
    if (this.padPressed("l") || this.padPressed("left")) d -= 1;
    this.wheel = 0;
    return d;
  }
  hotbarKey() {
    if (this.touchSlot >= 0) return this.touchSlot;
    for (let i = 1; i <= 9; i++) if (this.keyPressed(String(i))) return i - 1;
    return -1;
  }

  endFrame() {
    this.keysPressed.clear();
    this.buttonPressed.clear();
    this.mouse.lPressed = this.mouse.rPressed = false;
    this.touchTap = false;
    this.touchHoldStart = false;
    this.touchSlot = -1;
    this.touchDrop = false;
  }
}
