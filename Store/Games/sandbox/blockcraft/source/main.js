// BlockCraft for Nexvyn OS: a voxel sandbox game. The world (chunks, generation, light, meshes, saving) runs natively
// through g3d.voxels (SDK 1.7); the game itself - player, blocks, crafting, mobs, weather, menus - is JavaScript.
import "./src/i18n.js";   // must stay first: TR fallback for keys the OS has not loaded yet
import { Input } from "./src/input.js";
import { Sound } from "./src/sound.js";
import { Hud } from "./src/hud.js";
import { InvUI } from "./src/invui.js";
import * as screensMod from "./src/screens.js";
import { Game } from "./src/game.js";
import { clamp } from "./src/util.js";

import * as settingsMod from "./src/settings.js";

const DEFAULTS = {
  // new installs start on the "fancy" profile: HDR lighting, bloom, eye adaptation, god rays (settings.js PROFILES[2])
  ...settingsMod.VIDEO_DEFAULTS,
  renderDistance: 4, graphics: 1, fov: 75, sensitivity: 1, volume: 0.8, music: true, viewBobbing: true, waving: true, clouds: false,
  invertY: false, rumble: true, showFps: false, uiScale: 0, autoSprint: false,
  // touch: crosshair aiming with break / place buttons (off: aim at the finger), look speed, button size and opacity
  touchCrosshair: false, touchSens: 1, touchSize: 1, touchOpacity: 0.7,
  mouseLook: true,   // a USB mouse looks around with relative mouse motion while playing
};
// new installs start on the Switch-optimized profile (settings.js PROFILES[1])
Object.assign(DEFAULTS, settingsMod.PROFILES[1], { graphics: 1 });
// Touch settings: their ranges for normalizeSettings and their rows in the settings screen's Touch tab
// (both through the hooks settings.js / screens.js offer; entries already listed there are not added twice).
const TOUCH_LIMITS = { touchSens: [0.2, 3], touchSize: [0.6, 1.6], touchOpacity: [0.2, 1] };
const TOUCH_ROWS = [
  { key: "touchCrosshair", label: "touch.set_crosshair", values: [false, true], names: ["ui.off", "ui.on"] },
  { key: "touchSens", label: "touch.set_sensitivity", min: 0.2, max: 3, step: 0.1, fmt: v => v.toFixed(1) },
  { key: "touchSize", label: "touch.set_size", min: 0.6, max: 1.6, step: 0.1 },
  { key: "touchOpacity", label: "touch.set_opacity", min: 0.2, max: 1, step: 0.05 },
  { key: "mouseLook", label: "touch.set_mouse_look", values: [false, true], names: ["ui.off", "ui.on"] },
];
if (typeof settingsMod.addLimits === "function") settingsMod.addLimits(TOUCH_LIMITS);
if (Array.isArray(screensMod.TOUCH_SETTINGS)) {
  for (const r of TOUCH_ROWS) if (!screensMod.TOUCH_SETTINGS.some(t => t.key === r.key)) screensMod.TOUCH_SETTINGS.push(r);
}

const A = globalThis.__blockcraft = {
  settings: { ...DEFAULTS },
  game: null,
  state: "menu",   // menu | game
  w: 1280, h: 720,
};

A.uiScale = (w, h) => {
  const base = Math.min(w / 1280, h / 720);
  return clamp(base * (A.settings.uiScale || 1), 0.5, 3);
};
A.saveSettings = () => store.set("settings", A.settings);

// share of the script heap in use (0..1); 0 when the system does not say
A.memUse = () => {
  try { const m = sys.memory(); return m && m[1] > 0 ? m[0] / m[1] : 0; } catch (e) { return 0; }
};
A.startGame = (meta) => {
  if (!A.gpuChecked && !A.noGpu) { A.noGpu=!g3d.gpu();A.gpuChecked=true; }
  if (A.noGpu || A.noVoxels) {
    ui.alert(TR("title"), TR(A.noGpu ? "ui.no_gpu" : "ui.no_voxels"), [TR("ui.ok")], () => {});
    return;
  }
  if (A.game) { A.game.dispose(); A.game = null; }
  if (A.memUse() > 0.85) { ui.alert(TR("title"), TR("msg.low_memory"), [TR("ui.ok")], () => {}); return; }
  try {
    A.game = new Game(A, meta);
  } catch (e) {
    console.log("world load failed: " + (e && e.stack || e));
    if (A.game) { try { A.game.dispose(); } catch (e2) { /* already gone */ } }
    A.game = null;
    A.state = "menu";
    A.screens.screen = "title";
    A.screens.stack = [];
    ui.alert(TR("title"), TR("msg.load_failed"), [TR("ui.ok")], () => {});
    return;
  }
  A.state = "game";
  A.screens.screen = "loading";
};
A.resume = () => { A.screens.screen = null; A.screens.stack = []; };
A.pause = () => {
  const g = A.game;
  if (!g || g.state === "loading") return;
  g.stopRumble();
  if (g.state === "screen") g.closeScreen();
  g.interaction.reset();
  A.screens.screen = "pause";
  A.screens.stack = [];
  A.screens.t = 0;
  A.screens.menu.focus = 0;
  A.screens.menu.usePad = true;
  g.save();
};
A.quitToTitle = () => {
  if (A.input) A.input.releaseMouse();
  if (A.game) A.game.stopRumble();
  if (A.game) { A.game.save(); A.game.dispose(); A.game = null; }
  A.state = "menu";
  A.screens.screen = "title";
  A.screens.stack = [];
};

const T_START = sys.time();
app.load = () => {
  console.log(`startup modules ${Math.round((sys.time() - T_START) * 1000)} ms`);
  const saved = store.get("settings", null);
  A.settings = settingsMod.normalizeSettings(saved, DEFAULTS);
  A.input = new Input();
  A.sound = new Sound(A.settings);
  A.hud = new Hud(A);
  A.invui = new InvUI(A);
  A.screens = new screensMod.Screens(A);
  // Capability checks must not call the native world constructor during startup.
  A.noGpu = typeof g3d === "undefined" || typeof g3d.gpu !== "function";
  A.gpuChecked=false;
  A.noVoxels = typeof g3d === "undefined" || typeof g3d.voxels !== "function";
  // build the pbr shaders now (about half a second, SDK: "call it in app.load") instead of in the frame that starts a world
  // (deferred a moment so the app starts at once; the title screen is up while they build)
  if (A.settings.hdr && !A.noGpu && typeof g3d.renderer === "function") timer.after(1.5, () => { if (!A.game) { try { g3d.renderer("pbr"); } catch (e) { /* basic renderer */ } } });
};

app.update = (dt) => {
  let idle = false;
  A.frameSeconds = dt;
  dt = Math.min(dt, 0.05);
  const g = A.game;
  // touch roles (stick, look, buttons) and relative mouse are only live in play, never under a menu
  const playing = !!g && g.state === "playing" && !A.screens.screen;
  A.input.updateTouch({ active: playing, w: A.w, h: A.h, k: A.uiScale(A.w, A.h), settings: A.settings, flying: playing && g.player.flying });
  if (playing && A.input.touchMode && !A.touchHinted) {
    A.touchHinted = true;
    if (!store.get("touchHint", false)) { store.set("touchHint", true); A.hud.message(TR("touch.hint")); A.hud.message(TR("touch.hint_drop")); }
  }
  if (g) {
    const sc = A.screens.screen;
    if (g.state === "loading") {
      g.frame(dt);
      if (g.state !== "loading") A.resume();
    } else if (g.state === "dead") {
      if (sc !== "dead") { A.screens.screen = "dead"; A.screens.menu.focus = 0; }
      g.frame(dt);
    } else if (sc === "pause" || sc === "settings" || sc === "help") {
      // paused: the world does not move
      g.rumbleWatch(dt);
      g.updateEnv(0);
      g.updateCamera(0);
      // SDK 1.16 frame pacing: a paused game that nobody touches stops redrawing (input or a stick wakes it)
      const [lx, ly] = input.stick("left"), [rx, ry] = input.stick("right");
      const busy = Math.abs(lx) + Math.abs(ly) + Math.abs(rx) + Math.abs(ry) > 0.25 || g.rumbleStop > 0;
      idle = !busy && sys.time() - (A.lastInput || 0) > 1.0;
    } else {
      // an open inventory closes itself on Esc / B / +; only the game view pauses (as in Minecraft)
      if (A.input.pausePressed()) { if (g.state === "screen") g.closeScreen(); else A.pause(); }
      else if (A.input.helpPressed() && g.state === "playing") { A.pause(); A.screens.go("help"); }
      else g.frame(dt);
    }
  }
  // a portal trip (game.switchDimension): the save is written, now the other dimension's world starts
  if (A.game && A.game.switchTo) {
    const m = A.game.switchTo;
    A.startGame(m);
    if (!A.game) A.quitToTitle();
  }
  A.input.endFrame();
  if (idle) return false;
};

app.draw = (w, h) => {
  A.w = w; A.h = h;
  const dt = 1 / 60;
  if (A.noGpu || A.noVoxels) {
    gfx.clear("#101418");
    gfx.color("#FFFFFF");
    gfx.wrap(TR(A.noGpu ? "ui.no_gpu" : "ui.no_voxels"), 40, h / 2 - 40, w - 80, 20, "semibold", "center");
    return;
  }
  const g = A.game;
  if (g && g.state !== "loading") {
    gfx.clear("#000000");
    g.renderer.draw(w, h);
    if (g.state === "screen") { A.invui.draw(w, h, dt); if (A.hud.drawOverlay) A.hud.drawOverlay(g, w, h, dt); }
    else A.hud.draw(g, w, h, dt);
  } else if (!A.screens.screen) {
    gfx.clear("#000000");
  }
  if (A.screens.screen && !(g && g.state === "screen")) A.screens.draw(w, h, dt);
};

app.event = (e) => {
  A.lastInput = sys.time();
  // the inventory screen takes finger input itself (tap, drag, hold, swipe)
  if (A.invui && A.invui.isOpen && (e.type === "mousedown" || e.type === "mousemove" || e.type === "mouseup") && A.invui.pointer(e)) {
    if (A.input) A.input.touchMode = true;
    return;
  }
  if (A.input) A.input.event(e);
};

app.suspend = () => {
  if (A.input) A.input.releaseMouse();
  if (A.game) A.game.stopRumble();
  if (A.game && A.game.state !== "loading") A.pause();
};
app.autosave = () => { if (A.game && A.game.state !== "loading") A.game.save(); };
app.unsaved = () => false;
app.close = () => {
  if (A.input) A.input.releaseMouse();
  try { sys.vibrate(0, 0); } catch (e) { /* no rumble */ }
  if (A.game) { A.game.save(); A.game.dispose(); A.game = null; }
  return true;
};
