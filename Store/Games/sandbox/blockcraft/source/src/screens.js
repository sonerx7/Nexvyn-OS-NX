// Menu screens in Minecraft's logic: a 2D title screen (drifting panorama picture with light and floating motes,
// logo with the yellow splash, stacked buttons and an icon row, tips, version and credit in the corners), world list
// (cards), new world (fields, segmented world type, game mode cards), texture packs, settings (Bedrock-style two
// panes: section list on the left, scrollable rows on the right), the "Game Menu" pause screen, death, loading and
// the controls help. The screens draw their own controls but keep the Menu's focus, so controller, touch and mouse
// all work.
import { Menu, shadowText, toggleSwitch, sliderTrack } from "./widgets.js";
import { C, panel as cardPanel, scrollbar, button as themeButton } from "./ui_theme.js";
import { drawIcon } from "./hud.js";
import { packList } from "./packs.js";
import { B, I } from "./registry.js";
import { listWorlds, newWorldId, deleteWorld, loadWorld, globalAdvancements } from "./storage.js";
import { seedFromString, clamp } from "./util.js";
import { PROFILES, applyProfile } from "./settings.js";

const PROFILE_KEYS = ["set.fast", "set.balanced", "set.fancy", "set.ultra", "set.cinematic"];
function matchesProfile(s, i) {
  const p = PROFILES[i];
  if (!p) return false;
  for (const key of Object.keys(p)) if (key !== "renderDistance" && s[key] !== p[key]) return false;
  return true;
}

const TAGLINES = 8, TIPS = 9, VERSION = "1.3.0";
const easeOut = t => 1 - (1 - t) * (1 - t) * (1 - t);
const approach = (v, target, dt, speed) => v + (target - v) * Math.min(1, dt * speed);

// ---------- settings rows ----------
// A row is { kind, key, label, desc?, values/names (choice), min/max/step/fmt (slider), def? }. Rows whose key is
// missing from the settings are not shown. Rows without kind (the TOUCH_SETTINGS / AUDIO_SETTINGS format
// {key,label,values,names} | {key,label,min,max,step,fmt}) become a toggle when values is [false, true], a choice
// with other values, a slider otherwise. names starting with "#" are shown as they are, others go through TR().
const K_TOGGLE = 1, K_CHOICE = 2, K_SLIDER = 3, K_PROFILE = 4, K_NOTE = 5, K_HDRNOTE = 6;
const fmtPct = v => Math.round(v * 100) + "%";
const fmtPctOff = v => (v <= 0.001 ? TR("ui.off") : Math.round(v * 100) + "%");
const fmtChunks = v => TR("set.chunks", v);
const fmtInt = v => String(Math.round(v));
const fmtOne = v => v.toFixed(1);
const fmtBright = v => (v <= 0.02 ? TR("set.moody") : v >= 0.98 ? TR("set.bright") : Math.round(v * 100) + "%");

const VIDEO_ROWS = [
  { kind: K_PROFILE, key: "graphics", label: "set.graphics", desc: "set.d_graphics" },
  { kind: K_SLIDER, key: "renderDistance", label: "set.render_distance", desc: "set.d_render_distance", min: 3, max: 10, step: 1, fmt: fmtChunks },
  { kind: K_SLIDER, key: "fov", label: "set.fov", min: 50, max: 110, step: 1, fmt: fmtInt },
  { kind: K_SLIDER, key: "brightness", label: "set.brightness", min: 0, max: 1, step: 0.05, fmt: fmtBright, def: 0.5 },
  { kind: K_TOGGLE, key: "skyClouds", label: "set.sky_clouds", desc: "set.d_sky_clouds" },
  { kind: K_TOGGLE, key: "clouds", label: "set.block_clouds", desc: "set.d_block_clouds" },
  { kind: K_TOGGLE, key: "waving", label: "set.waving" },
  { kind: K_TOGGLE, key: "viewBobbing", label: "set.view_bobbing" },
  { kind: K_SLIDER, key: "fogDist", label: "set.fog_dist", desc: "set.d_fog_dist", min: 0.6, max: 1.6, step: 0.05, fmt: fmtPct, def: 1 },
  { kind: K_SLIDER, key: "entityDist", label: "set.entity_dist", desc: "set.d_entity_dist", min: 24, max: 128, step: 8, fmt: v => TR("set.blocks", Math.round(v)), def: 64 },
  { kind: K_TOGGLE, key: "weatherFx", label: "set.weather_fx", desc: "set.d_weather_fx" },
  { kind: K_TOGGLE, key: "showFps", label: "set.show_fps" },
  { kind: K_CHOICE, key: "uiScale", label: "set.ui_scale", values: [0, 0.85, 1, 1.2], names: ["set.auto", "set.small", "set.normal", "set.large"] },
];
const EFFECT_ROWS = [
  { kind: K_TOGGLE, key: "hdr", label: "set.hdr", desc: "set.d_hdr" },
  { kind: K_CHOICE, key: "tonemap", label: "set.tonemap", values: [0, 1, 2], names: ["set.tm_aces", "set.tm_filmic", "set.tm_none"] },
  { kind: K_SLIDER, key: "bloom", label: "set.bloom", desc: "set.d_bloom", min: 0, max: 1, step: 0.05, fmt: fmtPctOff },
  { kind: K_TOGGLE, key: "autoExposure", label: "set.auto_exposure", desc: "set.d_auto_exposure" },
  { kind: K_CHOICE, key: "godRays", label: "set.god_rays", desc: "set.d_god_rays", values: [0, 1, 2], names: ["ui.off", "set.normal", "set.high"] },
  { kind: K_TOGGLE, key: "sunRays", label: "set.sun_rays", desc: "set.d_sun_rays" },
  { kind: K_TOGGLE, key: "shadowTint", label: "set.shadow_tint", desc: "set.d_shadow_tint" },
  { kind: K_TOGGLE, key: "atmosphere", label: "set.atmosphere", desc: "set.d_atmosphere" },
  { kind: K_CHOICE, key: "shadows", label: "set.shadows", desc: "set.d_shadows", values: [0, 1, 2], names: ["ui.off", "set.normal", "set.far"] },
  { kind: K_TOGGLE, key: "dynLights", label: "set.dyn_lights", desc: "set.d_dyn_lights" },
  { kind: K_TOGGLE, key: "lavaGlow", label: "set.lava_glow" },
  { kind: K_TOGGLE, key: "lensFlare", label: "set.lens_flare" },
  { kind: K_TOGGLE, key: "vignette", label: "set.vignette" },
  { kind: K_CHOICE, key: "colorGrade", label: "set.color_grade", desc: "set.d_color_grade", values: [0, 1, 2, 3, 4], names: ["ui.off", "set.cg_warm", "set.cg_cool", "set.cg_cinematic", "set.cg_dreamy"], def: 0 },
  { kind: K_TOGGLE, key: "filmGrain", label: "set.film_grain", desc: "set.d_film_grain" },
  { kind: K_SLIDER, key: "waterClarity", label: "set.water_clarity", desc: "set.d_water_clarity", min: 0, max: 1, step: 0.05, fmt: fmtPct, def: 0.5 },
  { kind: K_CHOICE, key: "particles", label: "set.particles", values: [0, 1, 2], names: ["set.few", "set.normal", "set.many"], def: 1 },
  { kind: K_CHOICE, key: "msaa", label: "set.msaa", desc: "set.d_msaa", values: [0, 2, 4], names: ["ui.off", "#2x", "#4x"] },
  { kind: K_HDRNOTE },
];
// sound rows; other modules may push more rows in the same format (shown only when their key exists)
export const AUDIO_SETTINGS = [
  { kind: K_SLIDER, key: "volume", label: "set.volume", min: 0, max: 1, step: 0.05, fmt: fmtPct },
  { kind: K_TOGGLE, key: "music", label: "set.music" },
  { kind: K_SLIDER, key: "ambience", label: "set.ambience", desc: "set.d_ambience", min: 0, max: 1, step: 0.05, fmt: fmtPct },
  { kind: K_CHOICE, key: "soundQuality", label: "set.sound_quality", desc: "set.d_sound_quality", values: [0, 1, 2], names: ["set.low", "set.normal", "set.high"] },
];
const CONTROL_ROWS = [
  { kind: K_SLIDER, key: "sensitivity", label: "set.sensitivity", min: 0.3, max: 3, step: 0.1, fmt: fmtOne },
  { kind: K_TOGGLE, key: "invertY", label: "set.invert_y" },
  { kind: K_TOGGLE, key: "rumble", label: "set.rumble" },
  { kind: K_TOGGLE, key: "autoSprint", label: "set.auto_sprint" },
  { kind: K_TOGGLE, key: "mouseLook", label: "touch.set_mouse_look", desc: "set.d_mouse_look" },
];
const CONTROL_KEYS = new Set(CONTROL_ROWS.map(r => r.key));   // not repeated in the Touch section
const TOUCH_DESC = { touchCrosshair: "touch.set_crosshair_hint" };
// touch settings shown in the Touch section (only the ones main.js defines)
export const TOUCH_SETTINGS = [];

// sections: [label key, icon, rows]; rows null = the About page
// graphics rows regrouped by what they change
const GFX_ROWS = [...VIDEO_ROWS, ...EFFECT_ROWS];
const rowsOf = keys => keys.map(k => (k === "#hdrnote" ? GFX_ROWS.find(r => r.kind === K_HDRNOTE) : GFX_ROWS.find(r => r.key === k))).filter(Boolean);
const DISPLAY_ROWS = rowsOf(["graphics", "renderDistance", "entityDist", "fov", "brightness", "uiScale", "showFps"]);
const LIGHT_ROWS = rowsOf(["hdr", "tonemap", "autoExposure", "bloom", "shadows", "shadowTint", "dynLights", "lavaGlow", "#hdrnote"]);
const SKY_ROWS = rowsOf(["skyClouds", "atmosphere", "clouds", "sunRays", "lensFlare", "fogDist", "weatherFx", "waterClarity"]);
const CAMERA_ROWS = rowsOf(["particles", "msaa", "waving", "viewBobbing", "vignette", "colorGrade", "filmGrain"]);
const SECTIONS = [
  ["set.tab_display", "tv", DISPLAY_ROWS],
  ["set.tab_light", "light_mode", LIGHT_ROWS],
  ["set.tab_sky", "cloud", SKY_ROWS],
  ["set.tab_camera", "photo_camera", CAMERA_ROWS],
  ["set.tab_audio", "volume_up", AUDIO_SETTINGS],
  ["ui.controls", "sports_esports", CONTROL_ROWS],
  ["set.tab_touch", "touch_app", TOUCH_SETTINGS],
  ["set.tab_about", "info", null],
];
const TAB_IDS = SECTIONS.map((_, i) => "stab" + i);
function rowKind(r) {
  if (r.kind) return r.kind;
  if (!r.values) return K_SLIDER;
  return r.values.length === 2 && r.values[0] === false && r.values[1] === true ? K_TOGGLE : K_CHOICE;
}
function countRows(rows, s, touch) {
  let n = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.key !== undefined && r.key in s && !(touch && CONTROL_KEYS.has(r.key))) n++;
  }
  return n;
}

// create world
// New World form: world types (meta.type), Superflat presets, game modes and difficulties
const WT = ["normal", "flat", "islands", "skyblock", "caves_plus"], WT_ICONS = ["landscape", "grid_on", "waves", "cloud", "terrain"];
const WT_KEYS = ["ui.type_default", "ui.type_flat", "ui.type_islands", "ui.type_skyblock", "ui.type_caves"];
const FLAT_P = ["classic", "desert", "snowy", "water"], FLAT_ICONS = ["grass", "wb_sunny", "ac_unit", "pool"];
const FLAT_KEYS = ["ui.flat_classic", "ui.flat_desert", "ui.flat_snowy", "ui.flat_water"];
const GM = ["survival", "creative", "hardcore"], GM_ICONS = ["favorite", "auto_awesome", "whatshot"];
const GM_KEYS = ["ui.survival_mode", "ui.creative_mode", "ui.hardcore_mode"];
const DIFF = ["peaceful", "easy", "normal", "hard"], DIFF_ICONS = ["spa", "sentiment_satisfied", "shield", "whatshot"];
const DIFF_KEYS = ["ui.diff_peaceful", "ui.diff_easy", "ui.diff_normal", "ui.diff_hard"];
// world card: thumbnail block and type name
const WT_BLOCK = { flat: B.sand, islands: B.sandstone, skyblock: B.dirt, caves_plus: B.stone };
const WT_NAME = { normal: "ui.type_default", flat: "ui.type_flat", islands: "ui.type_islands", skyblock: "ui.type_skyblock", caves_plus: "ui.type_caves", imported: "imp.type" };
// advancements of hud.js (key, icon item or -1) for the Achievements screen
const ADV_LIST = [["wood", B.oak_log], ["bench", B.crafting_table], ["pickaxe", I.wood_pickaxe], ["stone", I.stone_pickaxe], ["furnace", B.furnace],
  ["iron", I.iron_ingot], ["bread", I.bread], ["diamond", I.diamond], ["armor", I.iron_chestplate], ["night", I.bed], ["level", -1]];

// floating motes over the title panorama (positions 0..1, speed, size, phase)
const MOTES = 26;

export class Screens {
  constructor(app) {
    this.app = app;
    this.menu = new Menu();
    this.screen = "title";
    this.stack = [];
    this.worlds = [];
    this.selected = 0;
    this.wFirst = 0;
    this.wIds = [];
    this.wCount = "";
    this.segIds = {};
    this.form = null; this.cl = null;     // New World form, made when the screen opens (newForm)
    this.tagline = (Math.random() * TAGLINES) | 0;
    this.t = 0;
    this.enterT = 0;          // seconds since the current screen opened (fade and slide in)
    this.lastScreen = null;
    this.hov = {};            // button hover / focus animation 0..1 by id
    this.rows = [];           // row number of each menu item this frame (left / right moves inside a row)
    this.navDir = 0; this.navFrom = 0;
    this.splashText = null; this.splashChars = null; this.splashW = null; this.splashTotal = 0;
    this.packScroll = 0;
    this.packImg = new Map();
    // settings: open section, focus zone (0 section list, 1 rows), scroll, touch drag, deferred saving
    this.setTab = 0; this.setZone = 0; this.tabFocus = 0; this.tabY = undefined;
    this.sScroll = 0; this.sTarget = 0; this.sContentH = 0; this.sEnsure = false;
    this.sDirty = false; this.sSaveT = 0;
    this.dragOn = false; this.dragMoved = false; this.dragEnd = false; this.dragY0 = 0; this.dragS0 = 0; this.sliderGrab = false;
    this.ry = 0; this.rowClick = false;
    this.lay = { k: 1, vx: 0, vy: 0, vw: 0, vh: 0, ctlW: 0, mx: 0, my: 0, padSide: 0, a: false, dpadLeft: false, toTabs: false,
      tok: "", focusTop: -1, focusH: 0, focusIdx: -1, lastIdx: -1 };
    this.sdkStr = null; this.aboutPack = null; this.aboutPackName = "";
    // title motes: x, y (0..1), speed, size, phase
    this.motes = new Float32Array(MOTES * 5);
    for (let i = 0; i < MOTES; i++) {
      const o = i * 5;
      this.motes[o] = Math.random(); this.motes[o + 1] = Math.random();
      this.motes[o + 2] = 0.006 + Math.random() * 0.014; this.motes[o + 3] = 1.5 + Math.random() * 3; this.motes[o + 4] = Math.random() * 6.28;
    }
  }

  go(s) {
    this.stack.push(this.screen); this.screen = s; this.menu.focus = 0;
    if (s === "worlds") this.refresh();
    if (s === "achievements") this.advDone = null;
    if (s === "settings") { this.setZone = 0; this.tabFocus = this.setTab; this.sScroll = this.sTarget = 0; this.tabY = undefined; }
  }
  backTo() { this.screen = this.stack.pop() || "title"; this.menu.focus = 0; }
  refresh() {
    this.worlds = listWorlds();
    this.selected = clamp(this.selected, 0, Math.max(0, this.worlds.length - 1));
    this.wCount = String(this.worlds.length);
    // the card texts are made once here, not every frame
    for (const wd of this.worlds) {
      const mode = wd.hardcore ? (wd.hardcoreOver ? "ui.hardcore_over" : "ui.hardcore_mode") : wd.mode === "creative" ? "ui.creative_mode" : "ui.survival_mode";
      const tn = WT_NAME[wd.type] ? TR(WT_NAME[wd.type]) : TR("ui.type_default");
      wd._l2 = `${TR(mode)}  ·  ${tn}${wd.difficulty && wd.mode !== "creative" ? "  ·  " + TR("ui.diff_" + wd.difficulty) : ""}`;
      let date = "";
      if (wd.lastPlayed) {
        const sec = Math.floor(wd.lastPlayed / 1000);
        try { if (typeof sys.relativeTime === "function") date = String(sys.relativeTime(sec) || ""); } catch (e) { date = ""; }
        if (!date) {
          const d = sys.date(sec);
          if (d) date = `${d.day}.${d.month}.${d.year} ${String(d.hour).padStart(2, "0")}:${String(d.min).padStart(2, "0")}`;
        }
      }
      wd._date = date;
      wd._seed = wd.seed !== undefined && wd.seed !== null ? `${TR("ui.seed")}: ${wd.seed}` : "";
    }
  }
  wid(i) { return this.wIds[i] || (this.wIds[i] = "world" + i); }

  // Menus intentionally use only 2D drawing. Opening the application must not
  // allocate native voxel worlds, start generation threads or build GPU meshes.
  // The title picture slowly drifts and breathes like Minecraft's panorama; dim darkens it for the screens with panels.
  drawBackground(w, h, dim = 0.45) {
    if (!this.background) this.background = gfx.image("bundle:/textures/title.png");
    const img = this.background;
    if (img) {
      const t = this.t, sc = 1.16 + 0.025 * Math.sin(t * 0.021), dw = w * sc, dh = h * sc;
      const ox = (dw - w) * (0.5 + 0.5 * Math.sin(t * 0.045)), oy = (dh - h) * (0.5 + 0.35 * Math.sin(t * 0.031 + 1.3));
      gfx.draw(img, -ox, -oy, dw, dh);
    } else {
      gfx.gradient(0, 0, w, h, "#355E94", "#ABCDBF");
      const unit = Math.max(8, Math.ceil(w / 64));
      for (let layer = 0; layer < 3; layer++) {
        const step = unit * (layer + 2), base = h * (.55 + layer * .14);
        for (let i = 0; i * step < w; i++) {
          const rise = (2 + Math.floor((Math.sin(i * .73 + layer * 2) + 1) * 2)) * unit;
          const x = i * step, y = Math.floor(base - rise);
          gfx.color(layer === 0 ? "#608482" : layer === 1 ? "#446D62" : "#314E44"); gfx.rect(x, y, step + 1, h - y);
          gfx.color(layer === 0 ? "#94B7A0" : layer === 1 ? "#77A77B" : "#5D8E62"); gfx.rect(x, y, step + 1, Math.max(3, unit * .4));
        }
      }
    }
    if (dim > 0) { gfx.alpha(dim); gfx.color("#070A12"); gfx.rect(0, 0, w, h); gfx.unalpha(); }
    this.vignette(w, h, 0.85);
  }
  vignette(w, h, a) {
    if (this.vig === undefined) this.vig = gfx.image("bundle:/textures/vignette.png") || null;
    if (this.vig) { gfx.alpha(a); gfx.draw(this.vig, 0, 0, w, h); gfx.unalpha(); }
    else { gfx.gradient(0, h * 0.7, w, h * 0.3, "#00000000", "#00000060"); }
  }

  // warm sun glow in the upper corner and slow floating motes (pollen / dust) over the title panorama
  ambient(w, h, k) {
    const t = this.t, gx = w * 0.82, gy = h * 0.1, pulse = 1 + 0.04 * Math.sin(t * 0.6);
    // stacked faint discs make a soft radial glow (no radial gradients in gfx)
    gfx.alpha(0.05); gfx.color("#FFE7A8");
    for (let i = 0; i < 5; i++) gfx.circle(gx, gy, (380 - i * 70) * k * pulse);
    gfx.unalpha();
    const m = this.motes;
    for (let i = 0; i < MOTES; i++) {
      const o = i * 5;
      let y = m[o + 1] - t * m[o + 2];
      y -= Math.floor(y);
      const x = m[o] + Math.sin(t * 0.35 + m[o + 4]) * 0.012, s = m[o + 3] * k;
      const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + m[o + 4])) * Math.min(1, y * 4, (1 - y) * 4);
      gfx.alpha(a); gfx.color("#FFF4D0"); gfx.rect(x * w, y * h, s, s); gfx.unalpha();
    }
  }

  // ---------- frame ----------
  draw(w, h, dt) {
    this.t += dt;
    if (this.screen !== this.lastScreen) {
      if (this.screen === "title" && this.lastScreen) this.tagline = (Math.random() * TAGLINES) | 0;
      this.lastScreen = this.screen; this.enterT = 0;
    }
    this.enterT += dt;
    const k = this.app.uiScale(w, h);
    const m = this.menu;
    m.begin();
    this.rows.length = 0;
    this.navFrom = m.focus;
    this.navDir = m.nav(dt) || 0;
    switch (this.screen) {
      case "title": this.title(w, h, k, dt); break;
      case "worlds": this.drawBackground(w, h); this.worldList(w, h, k, dt); break;
      case "create": this.drawBackground(w, h); this.create(w, h, k, dt); break;
      case "achievements": this.drawBackground(w, h); this.achievements(w, h, k, dt); break;
      case "credits": this.drawBackground(w, h); this.credits(w, h, k, dt); break;
      case "settings": if (!this.app.game) this.drawBackground(w, h); this.settings(w, h, k, dt); break;
      case "help": if (!this.app.game) this.drawBackground(w, h); this.help(w, h, k); break;
      case "packs": if (!this.app.game) this.drawBackground(w, h); this.packs(w, h, k, dt); break;
      case "pause": this.pause(w, h, k, dt); break;
      case "dead": this.dead(w, h, k, dt); break;
      case "loading": this.loading(w, h, k); break;
    }
  }

  // entrance of the i-th element of a screen: 0 -> 1, a little later for each element
  enter(i) { return easeOut(clamp((this.enterT - i * 0.045) / 0.32, 0, 1)); }

  // left / right between the buttons of one row (controller); side: an already read Menu.side() value
  rowNav(side) {
    const m = this.menu;
    if (!m.usePad) return;
    const s = side === undefined ? m.side() : side;
    if (!s) return;
    const r = this.rows[m.focus], j = m.focus + s;
    if (r !== undefined && this.rows[j] === r) { m.focus = j; audio.play("click", 0.3); }
  }

  // pulsing yellow focus ring (controller focus), as in the inventory screens
  ring(x, y, w, h, k, r) {
    gfx.alpha(0.75 + 0.25 * Math.sin(this.t * 6));
    gfx.color(C.focus); gfx.rectLine(x - 2 * k, y - 2 * k, w + 4 * k, h + 4 * k, r + 2 * k, 2.5 * k);
    gfx.unalpha();
  }

  // text shrunk to fit maxW (down to 70 %, then clipped); y is the top of the line
  fitText(str, x, y, fs, maxW, col, font, shadow) {
    const tw = gfx.textWidth(str, fs, font);
    let clip = false;
    if (tw > maxW && tw > 0) { const f = maxW / tw; if (f < 0.7) { fs *= 0.7; clip = true; } else fs *= f; }
    if (clip) gfx.clip(x, y - fs, Math.max(0, maxW), fs * 3);
    if (shadow) shadowText(str, x, y, fs, col, "left", 0, font);
    else { gfx.color(col); gfx.text(str, x, y, fs, font); }
    if (clip) gfx.unclip();
    return fs;
  }

  // a focusable custom control: registers a Menu item and leaves its hit in iHit, hover-or-focus in iOn and
  // controller focus in iPad
  item(id, x, y, w, h) {
    const m = this.menu, i = m.items.length;
    m.items.push(id);
    const hit = ui.hit(id, x, y, w, h);
    if (hit.hovered && m.mouseMoved && !input.touch()) m.focus = i;
    this.iHit = hit;
    this.iOn = m.focus === i && (m.usePad || hit.hovered || !m.mouseMoved);
    this.iPad = m.focus === i && m.usePad;
    return i;
  }

  // A menu button in the title / pause look: pixel bevel like Minecraft's stone buttons, soft shadow; hovered or
  // focused it grows a little, lifts, glows and gets a white frame and yellow text. Focus and controller selection
  // go through the Menu.
  // o: { primary, danger, icon, tile (icon above the label), enabled, row, e (entrance 0..1) }
  btn(id, label, x0, y0, bw0, bh0, k, dt, o) {
    const m = this.menu, i = m.items.length;
    m.items.push(id);
    if (o && o.row !== undefined) this.rows[i] = o.row;
    const enabled = !o || o.enabled !== false, primary = !!(o && o.primary), danger = !!(o && o.danger), e = o && o.e !== undefined ? o.e : 1;
    const hit = ui.hit("mb:" + id, x0, y0, bw0, bh0);
    if (hit.hovered && m.mouseMoved && !input.touch()) m.focus = i;
    const on = enabled && m.focus === i && (m.usePad || hit.hovered || !m.mouseMoved);
    const a = this.hov[id] = approach(this.hov[id] || 0, on ? 1 : 0, dt, 16);
    // grow around the centre while focused
    const gw = Math.min(10 * k, bw0 * 0.03) * a, gh = gw * Math.min(1, bh0 / bw0 * 2);
    const x = x0 - gw / 2, bw = bw0 + gw, bh = bh0 + gh;
    const lift = (a * 2 - (hit.held ? 2 : 0)) * k, yy = y0 - gh / 2 - lift + (1 - e) * 14 * k, r = 4 * k;
    if (e < 1) gfx.alpha(e);
    if (typeof gfx.shadow === "function") gfx.shadow(x, yy, bw, bh, r, (10 + a * 10) * k, (3 + a * 4) * k);
    // outer glow while focused
    if (a > 0.02 && enabled) {
      gfx.alpha(a * 0.22 * e); gfx.color(primary ? "#9CF070" : danger ? "#FF8A80" : "#FFFFFF");
      gfx.rect(x - 5 * k, yy - 5 * k, bw + 10 * k, bh + 10 * k, r + 5 * k); gfx.unalpha();
    }
    gfx.color("#000000B8"); gfx.rect(x - k, yy - k, bw + 2 * k, bh + 2 * k, r + k);
    if (!enabled) gfx.gradient(x, yy, bw, bh, "#34373DE0", "#2A2C31E0", false, r);
    else if (primary) gfx.gradient(x, yy, bw, bh, a > 0.5 ? "#86DA5C" : "#64B641", a > 0.5 ? "#4E9E30" : "#3C8125", false, r);
    else if (danger && a > 0.5) gfx.gradient(x, yy, bw, bh, "#D9584E", "#9C2F28", false, r);
    else gfx.gradient(x, yy, bw, bh, a > 0.5 ? "#7D8799" : "#646974", a > 0.5 ? "#515A6B" : "#3F434B", false, r);
    // bevel: light top edge, dark bottom edge (Minecraft's button look, softened) and a faint sheen on the top half
    gfx.color(enabled ? "#FFFFFF12" : "#FFFFFF06"); gfx.rect(x + 2 * k, yy + 2 * k, bw - 4 * k, bh * 0.45, r);
    gfx.color(enabled ? "#FFFFFF48" : "#FFFFFF14"); gfx.rect(x + 2 * k, yy + 2 * k, bw - 4 * k, 2 * k, k);
    gfx.color("#00000060"); gfx.rect(x + 2 * k, yy + bh - 4 * k, bw - 4 * k, 2 * k, k);
    if (a > 0.02 && enabled) { gfx.alpha(a * e); gfx.color("#FFFFFF"); gfx.rectLine(x - k, yy - k, bw + 2 * k, bh + 2 * k, r + k, 2 * k); gfx.unalpha(); }
    const icon = o && o.icon, col = !enabled ? "#8A8E96" : a > 0.5 ? "#FFFFA0" : "#FFFFFF";
    if (o && o.tile) {
      // icon tile: icon above, label below
      const is = Math.min(bh * 0.36, 28 * k);
      if (icon) gfx.icon(icon, x + bw / 2, yy + bh * 0.38, is, col);
      let fs = Math.min(14 * k, bh * 0.22);
      const tw = gfx.textWidth(label, fs, "bold");
      if (tw > bw - 12 * k) fs *= (bw - 12 * k) / tw;
      shadowText(label, x, yy + bh * 0.68 - fs * 0.62, fs, col, "center", bw, "bold");
    } else {
      // label (long translations shrink to fit), optional icon in front of it
      let fs = Math.min(18 * k, bh * 0.4);
      const iw = icon ? fs * 1.5 : 0, room = bw - 20 * k;
      let tw = gfx.textWidth(label, fs, "bold");
      if (tw + iw > room) { const f = room / (tw + iw); fs *= f; tw *= f; }
      const iw2 = icon ? fs * 1.5 : 0, x1 = x + (bw - tw - iw2) / 2;
      if (icon) gfx.icon(icon, x1 + fs * 0.6, yy + bh / 2, fs * 1.25, col);
      shadowText(label, x1 + iw2, yy + (bh - fs * 1.2) / 2, fs, col, "left", 0, "bold");
    }
    if (e < 1) gfx.unalpha();
    const clicked = enabled && (hit.clicked || (m.focus === i && input.pressed("a")));
    if (clicked && !hit.clicked) m.usePad = true;
    if (clicked) { m.activated = id; audio.play("click", 0.5); }
    return clicked;
  }

  // The logo with a soft drop shadow and a gentle float; returns its bottom.
  logo(w, y, k, maxW) {
    if (!this.wordmark) this.wordmark = gfx.image("bundle:/textures/wordmark.png");
    const width = Math.min(w - 48 * k, maxW || 700 * k), height = width * 144 / 868;
    const x = (w - width) / 2, fy = y + Math.sin(this.t * 1.1) * 2 * k;
    if (this.wordmark) {
      gfx.draw(this.wordmark, x + 3 * k, fy + 6 * k, width, height, 0, "#00000080");
      gfx.draw(this.wordmark, x, fy, width, height);
    } else shadowText(TR("title"), 0, fy, height * 0.8, "#FFFFFF", "center", w);
    this.logoBox = [x, fy, width, height];
    return y + height;
  }

  // Minecraft's yellow splash next to the logo: tilted (each letter on a rising line) and pulsing.
  splash(cx, cy, k, maxW) {
    const line = TR("tagline." + (1 + (this.tagline % TAGLINES)));
    if (line !== this.splashText) {
      this.splashText = line;
      this.splashChars = Array.from(line);
      this.splashW = this.splashChars.map(c => gfx.textWidth(c, 20, "bold"));
      this.splashTotal = this.splashW.reduce((a, b) => a + b, 0);
    }
    const pulse = 1 + 0.08 * Math.abs(Math.sin(this.t * Math.PI * 1.6));
    const fit = Math.min(1, maxW / Math.max(1, this.splashTotal * k));
    const size = 20 * k * pulse * fit, sc = size / 20, ang = -0.32, ca = Math.cos(ang), sa = Math.sin(ang), o = Math.max(1, size * 0.09);
    let pos = -this.splashTotal * sc / 2;
    const ch = this.splashChars, ws = this.splashW;
    for (let i = 0; i < ch.length; i++) {
      const cw = ws[i] * sc, mid = pos + cw / 2, px = cx + mid * ca - cw / 2, py = cy + mid * sa - size * 0.62;
      gfx.color("#3F3F00"); gfx.text(ch[i], px + o, py + o, size, "bold");
      gfx.color("#FFFF3C"); gfx.text(ch[i], px, py, size, "bold");
      pos += cw;
    }
  }

  // a line of tips at the bottom of the title screen, a new one every seven seconds
  tips(w, y, k) {
    const per = 7, tt = this.t / per, f = tt % 1, a = Math.min(1, f * 7, (1 - f) * 7);
    const text = TR("tip." + (1 + (Math.floor(tt) % TIPS)));
    const bw = Math.min(w - 32 * k, 780 * k), bh = 32 * k, x = (w - bw) / 2;
    gfx.color("#0A0F1CB0"); gfx.rect(x, y, bw, bh, bh / 2);
    gfx.color("#FFFFFF1C"); gfx.rectLine(x, y, bw, bh, bh / 2, Math.max(1, k));
    const label = TR("ui.tip"), ls = 13 * k, lw = gfx.textWidth(label, ls, "bold") + 40 * k;
    gfx.color("#FFD45C2A"); gfx.rect(x + 4 * k, y + 4 * k, lw, bh - 8 * k, (bh - 8 * k) / 2);
    gfx.icon("lightbulb", x + 18 * k, y + bh / 2, 15 * k, "#FFD45C");
    gfx.color("#FFD45C"); gfx.text(label, x + 30 * k, y + (bh - ls * 1.3) / 2, ls, "bold");
    const tx = x + lw + 14 * k, room = bw - lw - 30 * k;
    let fs = 14 * k;
    const tw = gfx.textWidth(text, fs, "sans");
    if (tw > room) fs = Math.max(fs * 0.72, fs * room / tw);
    gfx.alpha(a);
    gfx.clip(tx, y, room, bh);
    gfx.color("#E8EEF8"); gfx.text(text, tx + (1 - Math.min(1, f * 7)) * 10 * k, y + (bh - fs * 1.3) / 2, fs, "sans");
    gfx.unclip();
    gfx.unalpha();
  }

  title(w, h, k, dt) {
    this.drawBackground(w, h, 0);
    this.ambient(w, h, k);
    gfx.gradient(0, 0, w, h * 0.5, "#0A1020B0", "#0A102000");
    gfx.gradient(0, h * 0.58, w, h * 0.42, "#0A102000", "#0A1020D0");
    const e0 = this.enter(0);
    gfx.alpha(e0);
    const ly = Math.max(14 * k, h * 0.07) - (1 - e0) * 12 * k;
    const lb = this.logo(w, ly, k, 700 * k);
    const [lx, lyy, lw, lh] = this.logoBox;
    shadowText(TR("subtitle"), 0, lb + 6 * k, 15 * k, "#DDE6F8", "center", w, "semibold");
    const sx = lx + lw * 0.86, sy = lyy + lh * 0.9;
    this.splash(sx, sy, k, Math.max(80 * k, Math.min(320 * k, 2 * (w - sx - 10 * k))));
    gfx.unalpha();
    // the stacked buttons: Play, Texture Packs, then a row of icon tiles (Settings, Controls, Quit)
    const bw = Math.min(w - 48 * k, 440 * k), bhP = Math.max(44, 56 * k), bh = Math.max(40, 48 * k), tileH = Math.max(52, 68 * k);
    const gap = Math.max(6, 11 * k), bx = (w - bw) / 2;
    const tipY = h - 34 * k - 32 * k, total = bhP + bh + tileH + gap * 2;
    let y = Math.max(lb + 30 * k, Math.min(lb + 56 * k, tipY - 14 * k - total));
    if (this.btn("play", TR("ui.play"), bx, y, bw, bhP, k, dt, { primary: true, icon: "play_arrow", row: 0, e: this.enter(1) })) this.go("worlds");
    y += bhP + gap;
    const half = (bw - gap) / 2;
    if (this.btn("packs", TR("pack.title"), bx, y, half, bh, k, dt, { icon: "palette", row: 1, e: this.enter(2) })) this.go("packs");
    if (this.btn("achv", TR("ui.achievements"), bx + half + gap, y, half, bh, k, dt, { icon: "emoji_events", row: 1, e: this.enter(2) })) this.go("achievements");
    y += bh + gap;
    const quarter = (bw - gap * 3) / 4;
    if (this.btn("settings", TR("ui.settings"), bx, y, quarter, tileH, k, dt, { icon: "settings", tile: true, row: 2, e: this.enter(3) })) this.go("settings");
    if (this.btn("help", TR("ui.controls"), bx + quarter + gap, y, quarter, tileH, k, dt, { icon: "sports_esports", tile: true, row: 2, e: this.enter(3) })) this.go("help");
    if (this.btn("credits", TR("ui.credits"), bx + (quarter + gap) * 2, y, quarter, tileH, k, dt, { icon: "info", tile: true, row: 2, e: this.enter(4) })) this.go("credits");
    if (this.btn("quit", TR("ui.quit"), bx + (quarter + gap) * 3, y, quarter, tileH, k, dt, { icon: "logout", tile: true, row: 2, e: this.enter(4) })) { sys.exit(); }
    y += tileH;
    this.rowNav();
    // tips, then the version and credit in the corners
    gfx.alpha(this.enter(5));
    if (tipY > y + 8 * k) this.tips(w, tipY, k);
    const fs = 13 * k, cy = h - 22 * k;
    shadowText("BlockCraft " + VERSION, 10 * k, cy, fs, "#FFFFFFC0", "left", 0, "sans");
    shadowText(TR("credit") + "  ·  SDK " + sys.sdkVersion(), 0, cy, fs, "#FFFFFFC0", "right", w - 10 * k, "sans");
    gfx.unalpha();
  }


  // ---------- texture packs ----------
  packImage(path) {
    if (!path) return null;
    let img = this.packImg.get(path);
    if (img === undefined) {
      // at most one new picture per frame: loading all 18 previews at once froze the screen for a second or more
      const f = gfx.frameIndex ? gfx.frameIndex() : Math.floor(sys.time() * 60);
      if (this.packImgFrame === f) return null;
      this.packImgFrame = f;
      try { img = gfx.image(path) || null; } catch (e) { img = null; }
      this.packImg.set(path, img);
    }
    return img;
  }

  packs(w, h, k, dt) {
    k = Math.min(k, (h - 30) / 600);
    const m = this.menu, s = this.app.settings, list = packList();
    const n = list.length, active = s.texturePack || "default";
    const pw = Math.min(w - 32 * k, 960 * k), ph = Math.min(h - 30 * k, 600 * k), px = (w - pw) / 2, py = (h - ph) / 2;
    const e = this.enter(0);
    gfx.alpha(e);
    cardPanel(px, py + (1 - e) * 12 * k, pw, ph, k);
    gfx.unalpha();
    shadowText(TR("pack.title"), 0, py + 14 * k, 24 * k, "#FFFFFF", "center", w);
    const cols = pw >= 820 * k ? 4 : pw >= 540 * k ? 3 : 2, gx = px + 24 * k, gw = pw - 48 * k, cg = 14 * k;
    const cw = (gw - cg * (cols - 1)) / cols, prevH = cw * 9 / 16, ch = prevH + 66 * k;
    const gy = py + 56 * k, gh = ph - 56 * k - 118 * k;
    const visRows = Math.max(1, Math.floor((gh + cg) / (ch + cg))), rowsN = Math.ceil(n / cols);
    // grid navigation: up / down move a whole row, the row under the last one is the Done button
    if (this.navDir && m.usePad) {
      const f0 = this.navFrom;
      if (f0 < n) { const t = f0 + this.navDir * cols; m.focus = t >= n ? (Math.floor(f0 / cols) < rowsN - 1 ? n - 1 : n) : t < 0 ? f0 : t; }
      else m.focus = this.navDir < 0 ? n - 1 : 0;
    }
    if (m.usePad && m.focus < n) {
      const sd = m.side();
      if (sd) { m.focus = clamp(m.focus + sd, 0, n - 1); audio.play("click", 0.3); }
      const fr = Math.floor(m.focus / cols);
      if (fr < this.packScroll) this.packScroll = fr;
      if (fr >= this.packScroll + visRows) this.packScroll = fr - visRows + 1;
    }
    this.packScroll = clamp(this.packScroll, 0, Math.max(0, rowsN - visRows));
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols) - this.packScroll;
      const idx = m.items.length;
      m.items.push("pack" + i);
      if (r < 0 || r >= visRows) continue;
      const p = list[i], x = gx + (i % cols) * (cw + cg), y0 = gy + r * (ch + cg);
      const hit = ui.hit("pack:" + i, x, y0, cw, ch);
      if (hit.hovered && m.mouseMoved && !input.touch()) m.focus = idx;
      const on = m.focus === idx && (m.usePad || hit.hovered || !m.mouseMoved);
      const a = this.hov["pack" + i] = approach(this.hov["pack" + i] || 0, on ? 1 : 0, dt, 16);
      const isOn = p.id === active, ce = this.enter(1 + i % 8), y = y0 - a * 3 * k + (1 - ce) * 16 * k;
      gfx.alpha(ce);
      if (typeof gfx.shadow === "function") gfx.shadow(x, y, cw, ch, 10 * k, (12 + a * 10) * k, (3 + a * 4) * k);
      gfx.gradient(x, y, cw, ch, a > 0.5 ? "#3A4150" : "#2C313C", "#1C2028", false, 10 * k);
      // preview, with the pack icon over its lower left corner
      const img = this.packImage(p.preview), ix = x + 6 * k, iy = y + 6 * k, iw = cw - 12 * k;
      if (img) gfx.draw(img, ix, iy, iw, prevH, 6 * k);
      else {
        gfx.gradient(ix, iy, iw, prevH, "#3B5B7A", "#22303E", false, 6 * k);
        gfx.icon("texture", ix + iw / 2, iy + prevH / 2, prevH * 0.45, "#FFFFFF60");
      }
      const icon = this.packImage(p.icon);
      if (icon) {
        const is = Math.min(40 * k, prevH * 0.4);
        gfx.color("#000000A0"); gfx.rect(ix + 6 * k - k, iy + prevH - is - 6 * k - k, is + 2 * k, is + 2 * k, 5 * k);
        gfx.draw(icon, ix + 6 * k, iy + prevH - is - 6 * k, is, is, 4 * k);
      }
      if (isOn) {
        const bwid = gfx.textWidth(TR("pack.active"), 12 * k, "bold") + 34 * k, bx2 = ix + iw - bwid - 6 * k;
        gfx.color("#2F8F3AE8"); gfx.rect(bx2, iy + 6 * k, bwid, 24 * k, 12 * k);
        gfx.icon("check_circle", bx2 + 13 * k, iy + 18 * k, 15 * k, "#FFFFFF");
        gfx.color("#FFFFFF"); gfx.text(TR("pack.active"), bx2 + 24 * k, iy + 18 * k - 12 * k * 0.65, 12 * k, "bold");
      }
      const nm = TR(p.name || p.id);
      let fs = 15 * k;
      const nw = gfx.textWidth(nm, fs, "bold");
      if (nw > cw - 20 * k) fs *= (cw - 20 * k) / nw;
      shadowText(nm, x + 10 * k, iy + prevH + 8 * k, fs, isOn ? "#B8F59A" : "#FFFFFF", "left", 0, "bold");
      gfx.clip(x + 10 * k, iy + prevH + 28 * k, cw - 20 * k, 30 * k);
      gfx.color("#AEB5C2"); gfx.wrap(TR(p.desc || ""), x + 10 * k, iy + prevH + 28 * k, cw - 20 * k, 12 * k, "sans");
      gfx.unclip();
      gfx.color(isOn ? "#62C24A" : "#FFFFFF1C"); gfx.rectLine(x, y, cw, ch, 10 * k, isOn ? 2.5 * k : Math.max(1, k));
      if (a > 0.02) { gfx.alpha(a * ce); gfx.color("#FFFFFF"); gfx.rectLine(x - 2 * k, y - 2 * k, cw + 4 * k, ch + 4 * k, 12 * k, 2 * k); gfx.unalpha(); }
      gfx.unalpha();
      const pick = hit.clicked || (m.focus === idx && input.pressed("a"));
      if (pick) {
        if (!hit.clicked) m.usePad = true;
        audio.play("click", 0.5);
        if (s.texturePack !== p.id) { s.texturePack = p.id; this.app.saveSettings(); }
      }
    }
    // more rows than fit: arrows to scroll (touch and mouse)
    if (rowsN > visRows) {
      const ax = px + pw - 22 * k;
      if (this.packScroll > 0) {
        gfx.icon("expand_less", ax, gy + 10 * k, 26 * k, "#FFFFFF");
        if (ui.hit("pack:up", ax - 20 * k, gy - 6 * k, 40 * k, 40 * k).clicked) this.packScroll--;
      }
      if (this.packScroll < rowsN - visRows) {
        gfx.icon("expand_more", ax, gy + gh - 10 * k, 26 * k, "#FFFFFF");
        if (ui.hit("pack:down", ax - 20 * k, gy + gh - 34 * k, 40 * k, 40 * k).clicked) this.packScroll++;
      }
    }
    gfx.color("#C8D4D2");
    gfx.wrap(TR("pack.apply_hint"), px + 30 * k, py + ph - 108 * k, pw - 60 * k, 13 * k, "sans", "center");
    const dw = Math.min(300 * k, pw - 48 * k);
    if (this.btn("done", TR("ui.done"), px + (pw - dw) / 2, py + ph - 62 * k, dw, Math.max(40, 44 * k), k, dt, { primary: true }) || m.back()) this.backTo();
  }

  // panel header: icon and title on the left, a hairline under them
  header(px, py, pw, k, icon, title) {
    gfx.color("#62C24A26"); gfx.circle(px + 36 * k, py + 33 * k, 17 * k);
    gfx.icon(icon, px + 36 * k, py + 33 * k, 22 * k, C.accentHi);
    this.fitText(title, px + 62 * k, py + 19 * k, 23 * k, pw - 180 * k, C.text, "bold", true);
    gfx.color("#FFFFFF12"); gfx.rect(px + 20 * k, py + 62 * k, pw - 40 * k, Math.max(1, k));
  }

  // World list: one card per world (block thumbnail with the mode badge, name, mode and type, last played, seed).
  // Up / down choose the world, left / right the button below; tap a card to select it, tap again (or double tap)
  // to play; X deletes.
  worldList(w, h, k, dt) {
    k = Math.min(k, (h - 20) / 600);
    const m = this.menu, ws = this.worlds, n = ws.length;
    const pw = Math.min(w - 32 * k, 820 * k), ph = Math.min(h - 24 * k, 620 * k), px = (w - pw) / 2;
    const e = this.enter(0), py = (h - ph) / 2 + (1 - e) * 12 * k;
    gfx.alpha(e);
    cardPanel(px, py, pw, ph, k);
    this.header(px, py, pw, k, "public", TR("ui.select_world"));
    if (n) {
      const cs = 13 * k, cw2 = gfx.textWidth(this.wCount, cs, "bold") + 40 * k, cx = px + pw - 24 * k - cw2;
      gfx.color("#FFFFFF14"); gfx.rect(cx, py + 21 * k, cw2, 26 * k, 13 * k);
      gfx.icon("folder", cx + 14 * k, py + 34 * k, 14 * k, C.text2);
      gfx.color(C.text); gfx.text(this.wCount, cx + 26 * k, py + 34 * k - cs * 0.65, cs, "bold");
    }
    gfx.unalpha();
    const bh = 48 * k, by = py + ph - bh - 18 * k;
    const lx = px + 20 * k, ly = py + 76 * k, lh = by - 12 * k - ly;
    const ch = 84 * k, cg = 8 * k, vis = Math.max(1, Math.floor((lh + cg) / (ch + cg)));
    const over = n > vis, lw = pw - 40 * k - (over ? 34 * k : 0);
    // controller: up / down choose the world, left / right the button row; the wheel scrolls the selection
    if (this.btnFocus === undefined) this.btnFocus = 0;
    const inp = this.app.input;
    if (inp && inp.wheel) { this.selected = clamp(this.selected + inp.wheel, 0, Math.max(0, n - 1)); inp.wheel = 0; }
    if (!m.mouseMoved) {
      if (this.navDir && n) { this.selected = clamp(this.selected + this.navDir, 0, n - 1); audio.play("click", 0.25); }
      const s = m.side();
      if (s) this.btnFocus = clamp(this.btnFocus + s, 0, 3);
      if (!n && (this.btnFocus === 0 || this.btnFocus === 2)) this.btnFocus = 1;
      m.focus = this.btnFocus;
    }
    if (this.selected < this.wFirst) this.wFirst = this.selected;
    if (this.selected >= this.wFirst + vis) this.wFirst = this.selected - vis + 1;
    this.wFirst = clamp(this.wFirst, 0, Math.max(0, n - vis));
    if (!n) {
      const cy = ly + lh * 0.38;
      gfx.alpha(e);
      gfx.color("#00000030"); gfx.circle(w / 2, cy - 26 * k, 46 * k);
      drawIcon(B.grass, w / 2 - 30 * k, cy - 56 * k, 60 * k);
      shadowText(TR("ui.no_worlds"), px, cy + 34 * k, 18 * k, C.text2, "center", pw, "semibold");
      gfx.unalpha();
    }
    for (let i = this.wFirst; i < Math.min(n, this.wFirst + vis); i++) {
      const wd = ws[i], j = i - this.wFirst, ce = this.enter(1 + j), y = ly + j * (ch + cg) + (1 - ce) * 14 * k;
      const id = this.wid(i), hit = ui.hit(id, lx, y, lw, ch);
      if (hit.clicked) {
        if (this.selected === i || hit.doubleClicked) { this.play(wd); return; }
        this.selected = i; audio.play("click", 0.4);
      }
      const on = i === this.selected, hv = hit.hovered && !input.touch();
      const a = this.hov[id] = approach(this.hov[id] || 0, on ? 1 : 0, dt, 14);
      gfx.alpha(ce);
      if (on && typeof gfx.shadow === "function") gfx.shadow(lx, y, lw, ch, 11 * k, 16 * k, 5 * k);
      gfx.gradient(lx, y, lw, ch, on ? "#3B4454" : "#282D36", on ? "#2B313C" : "#1E222A", false, 11 * k);
      if (hv && !on) { gfx.color("#FFFFFF0C"); gfx.rect(lx, y, lw, ch, 11 * k); }
      gfx.color("#FFFFFF10"); gfx.rect(lx + 10 * k, y + 1.5 * k, lw - 20 * k, 1.5 * k, k);
      // thumbnail: the world's block on a sky tile, mode badge in its corner
      const ts = ch - 18 * k, tx = lx + 9 * k, ty = y + 9 * k, cre = wd.mode === "creative";
      gfx.gradient(tx, ty, ts, ts, wd.type === "skyblock" ? "#9FD0FF" : wd.type === "flat" ? "#8FC7FF" : "#5E98EE", "#D4E9FF", false, 8 * k);
      gfx.color("#FFFFFF30"); gfx.rect(tx + 8 * k, ty + ts * 0.22, ts * 0.3, 5 * k, 2.5 * k);
      drawIcon(WT_BLOCK[wd.type] || B.grass, tx + ts * 0.17, ty + ts * 0.17 - a * 2 * k, ts * 0.66);
      gfx.color("#000000B0"); gfx.circle(tx + ts - 8 * k, ty + ts - 8 * k, 11 * k);
      gfx.icon(wd.hardcore ? "whatshot" : cre ? "auto_awesome" : "favorite", tx + ts - 8 * k, ty + ts - 8 * k, 13 * k, wd.hardcore ? "#FF7A3C" : cre ? C.gold : "#FF6B6B");
      // name, mode and type, last played and seed
      const x2 = tx + ts + 14 * k, room = lx + lw - x2 - (on ? 64 : 16) * k;
      this.fitText(wd.name || "?", x2, y + 11 * k, 18 * k, room, on ? "#FFFFFF" : C.text, "bold", true);
      gfx.clip(x2, y, Math.max(0, room), ch);
      gfx.color(on ? "#C9F0B8" : C.text2); gfx.text(wd._l2 || "", x2, y + 36 * k, 13 * k, "semibold");
      let ix = x2;
      if (wd._date) {
        gfx.icon("schedule", ix + 6 * k, y + 64 * k, 13 * k, C.text3);
        gfx.color(C.text3); gfx.text(wd._date, ix + 16 * k, y + 57 * k, 12 * k, "sans");
        ix += 30 * k + gfx.textWidth(wd._date, 12 * k, "sans");
      }
      if (wd._seed) {
        gfx.icon("casino", ix + 6 * k, y + 64 * k, 13 * k, C.text3);
        gfx.color(C.text3); gfx.text(wd._seed, ix + 16 * k, y + 57 * k, 12 * k, "sans");
      }
      gfx.unclip();
      if (on) {
        gfx.color(C.accent); gfx.rectLine(lx, y, lw, ch, 11 * k, 2.5 * k);
        const pcx = lx + lw - 36 * k, pcy = y + ch / 2, pr = 20 * k * (1 + 0.04 * Math.sin(this.t * 4));
        gfx.color("#00000066"); gfx.circle(pcx, pcy + 2 * k, pr);
        gfx.color(C.btnOnTop); gfx.circle(pcx, pcy, pr);
        gfx.color("#FFFFFF30"); gfx.circle(pcx, pcy - pr * 0.35, pr * 0.55);
        gfx.icon("play_arrow", pcx + k, pcy, 26 * k, "#FFFFFF");
      } else { gfx.color("#FFFFFF14"); gfx.rectLine(lx, y, lw, ch, 11 * k, Math.max(1, k)); }
      gfx.unalpha();
    }
    // more worlds than fit: a scroll column with arrows on the right (touch and mouse)
    if (over) {
      const ax = px + pw - 20 * k - 14 * k, sh = vis * (ch + cg) - cg;
      scrollbar(ax - 2.5 * k, ly + 30 * k, sh - 60 * k, k, this.wFirst / Math.max(1, n - vis), vis / n);
      if (this.wFirst > 0) {
        gfx.icon("expand_less", ax, ly + 12 * k, 26 * k, "#FFFFFF");
        if (ui.hit("wl:up", ax - 20 * k, ly - 6 * k, 40 * k, 36 * k).clicked) { this.wFirst--; this.selected = Math.min(this.selected, this.wFirst + vis - 1); }
      }
      if (this.wFirst < n - vis) {
        gfx.icon("expand_more", ax, ly + sh - 12 * k, 26 * k, "#FFFFFF");
        if (ui.hit("wl:down", ax - 20 * k, ly + sh - 30 * k, 40 * k, 36 * k).clicked) { this.wFirst++; this.selected = Math.max(this.selected, this.wFirst); }
      }
    }
    const bgap = 10 * k, bw = (pw - 40 * k - bgap * 4) / 5, sel = ws[this.selected];
    if (this.btn("playw", TR("ui.play_world"), lx, by, bw, bh, k, dt, { primary: true, icon: "play_arrow", enabled: !!sel })) { this.play(sel); return; }
    if (this.btn("new", TR("ui.new_world"), lx + (bw + bgap), by, bw, bh, k, dt, { icon: "add" })) {
      this.newForm(TR("ui.default_world_name", ws.length + 1));
      this.go("create");
      return;
    }
    if (this.btn("mcimport", TR("imp.button"), lx + (bw + bgap) * 2, by, bw, bh, k, dt, { icon: "folder" })) {
      // the Minecraft import code loads only when it is used (keeps the app's start fast)
      import("./import/index.js").then(mod => mod.startImport(this.app), err => ui.alert(TR("ui.error"), String(err), [TR("ui.ok")]));
      return;
    }
    if (this.btn("del", TR("ui.delete"), lx + (bw + bgap) * 3, by, bw, bh, k, dt, { icon: "delete", danger: true, enabled: !!sel }) || (sel && input.pressed("x"))) this.confirmDelete(sel);
    if (this.btn("back", TR("ui.back"), lx + (bw + bgap) * 4, by, bw, bh, k, dt, { icon: "arrow_back" }) || m.back()) this.backTo();
  }

  confirmDelete(wd) {
    if (!wd) return;
    ui.alert(TR("ui.delete_title"), TR("ui.delete_msg", wd.name), [TR("ui.delete"), TR("ui.cancel")], (i) => {
      if (i === 0) { deleteWorld(wd.id); this.refresh(); }
    });
  }

  play(wd) {
    if (!wd) return;
    const meta = loadWorld(wd.id);
    if (!meta) { ui.alert(TR("ui.error"), TR("ui.world_broken"), [TR("ui.ok")]); return; }
    this.app.startGame(meta);
  }

  // small caption above a form control
  caption(text, x, y, k) {
    gfx.color(C.text2); gfx.text(text, x + 2 * k, y, 13 * k, "bold");
  }

  // text field look (world name, seed): tap / A opens the OS text dialog
  field(x, y, w, h, k, text, placeholder, icon, on) {
    const r = 10 * k;
    gfx.color(C.field); gfx.rect(x, y, w, h, r);
    gfx.color("#00000040"); gfx.rect(x + 3 * k, y + 1.5 * k, w - 6 * k, 2 * k, k);
    gfx.color(on ? C.focus : C.fieldEdge); gfx.rectLine(x, y, w, h, r, on ? 2 * k : Math.max(1, k));
    const fs = 16 * k;
    gfx.clip(x + 14 * k, y, Math.max(0, w - h - 20 * k), h);
    gfx.color(text ? C.text : C.text3); gfx.text(text || placeholder, x + 14 * k, y + (h - fs * 1.25) / 2, fs, text ? "semibold" : "sans");
    gfx.unclip();
    gfx.color(on ? "#FFD45C26" : "#FFFFFF0C"); gfx.rect(x + w - h + 4 * k, y + 4 * k, h - 8 * k, h - 8 * k, r - 3 * k);
    gfx.icon(icon, x + w - h / 2, y + h / 2, h * 0.46, on ? C.focus : C.text2);
  }

  // Segmented control: n options with an animated green highlight. labels / icons are arrays (icons optional);
  // ids are the hit ids of the options. Returns the option clicked this frame or -1.
  segment(ids, x, y, w, h, k, n, idx, anim, labels, icons, dt) {
    const r = Math.min(10 * k, h / 2), sw = w / n;
    gfx.color(C.field); gfx.rect(x, y, w, h, r);
    gfx.color(C.fieldEdge); gfx.rectLine(x, y, w, h, r, Math.max(1, k));
    const p = this.hov[anim] = this.hov[anim] === undefined ? idx : approach(this.hov[anim], idx, dt, 18);
    const hx = x + p * sw + 3 * k, hw = sw - 6 * k;
    gfx.color("#00000050"); gfx.rect(hx, y + 4.5 * k, hw, h - 6 * k, r - 2 * k);
    gfx.gradient(hx, y + 3 * k, hw, h - 6 * k, C.btnOnTop, C.btnOnBot, false, r - 2 * k);
    gfx.color("#FFFFFF38"); gfx.rect(hx + 5 * k, y + 4.5 * k, hw - 10 * k, 1.5 * k, k);
    let fs = Math.min(14 * k, h * 0.4), mw = 0;
    const iw = icons ? 1.5 : 0;
    for (let i = 0; i < n; i++) mw = Math.max(mw, gfx.textWidth(labels[i], fs, "bold") + fs * iw);
    if (mw > sw - 12 * k && mw > 0) fs *= (sw - 12 * k) / mw;
    let clicked = -1;
    const touch = input.touch();
    for (let i = 0; i < n; i++) {
      const sx = x + i * sw, sel = i === idx, hit = ui.hit(ids[i], sx, y, sw, h);
      if (hit.hovered && !sel && !touch) { gfx.color("#FFFFFF0C"); gfx.rect(sx + 3 * k, y + 3 * k, sw - 6 * k, h - 6 * k, r - 2 * k); }
      if (hit.clicked) clicked = i;
      const col = sel ? "#FFFFFF" : C.text2, tw = gfx.textWidth(labels[i], fs, "bold"), ic = fs * iw, x0 = sx + (sw - tw - ic) / 2;
      if (icons) gfx.icon(icons[i], x0 + fs * 0.6, y + h / 2, fs * 1.3, col);
      if (sel) shadowText(labels[i], x0 + ic, y + (h - fs * 1.25) / 2, fs, col, "left", 0, "bold");
      else { gfx.color(col); gfx.text(labels[i], x0 + ic, y + (h - fs * 1.25) / 2, fs, "bold"); }
    }
    return clicked;
  }

  // a fresh New World form (labels made once here, not every frame)
  newForm(name) {
    this.form = { name, seed: "", type: "normal", mode: "survival", flatPreset: "classic", difficulty: "normal", structures: true, bonus: false };
    this.cScroll = 0; this.cTarget = 0;
    const L = keys => keys.map(s => TR(s));
    this.cl = {
      types: L(WT_KEYS), presets: L(FLAT_KEYS), modes: L(GM_KEYS), diffs: L(DIFF_KEYS),
      typeDesc: WT.map(t => TR("ui.wt_desc_" + t)), modeDesc: L(["ui.survival_desc", "ui.creative_desc", "ui.hardcore_desc"]),
      diffDesc: DIFF.map(d => TR("ui.diff_desc_" + d)),
    };
  }

  // a segmented option row of the New World form: registers the focusable row, left / right or A change it;
  // returns the new index or -1
  optSeg(key, x, y, w, h, k, dt, side, labels, icons, idx, locked) {
    const m = this.menu, i = this.item("cw:" + key, x, y, w, h), n = labels.length;
    const ids = this.segIds[key] || (this.segIds[key] = labels.map((_, j) => `cw:${key}${j}`));
    if (locked) gfx.alpha(0.45);
    let nv = this.segment(ids, x, y, w, h, k, n, idx, "cw:" + key + "A", labels, icons, dt);
    if (locked) gfx.unalpha();
    if (m.focus === i && side) { m.usePad = true; nv = clamp(idx + side, 0, n - 1); }
    if (m.focus === i && input.pressed("a")) nv = (idx + 1) % n;
    if (this.iPad) { this.ring(x, y, w, h, k, 10 * k); this.cFocus = [y, y + h]; }
    if (locked || nv < 0 || nv === idx) return -1;
    audio.play("click", 0.4);
    return nv;
  }

  // an on / off card of the New World form (icon, label, switch); returns the new value
  optToggle(key, x, y, w, h, k, dt, side, label, icon, val) {
    const m = this.menu, i = this.item("cw:" + key, x, y, w, h), r = 10 * k;
    const a = this.hov["cw:" + key] = approach(this.hov["cw:" + key] === undefined ? (val ? 1 : 0) : this.hov["cw:" + key], val ? 1 : 0, dt, 14);
    gfx.color(C.field); gfx.rect(x, y, w, h, r);
    gfx.color(val ? C.accent : C.fieldEdge); gfx.rectLine(x, y, w, h, r, val ? 2 * k : Math.max(1, k));
    gfx.icon(icon, x + 22 * k, y + h / 2, 20 * k, val ? C.accentHi : C.text2);
    const sw = 44 * k, shh = 24 * k;
    this.fitText(label, x + 40 * k, y + (h - 15 * k * 1.25) / 2, 15 * k, w - sw - 60 * k, val ? C.text : C.text2, "bold");
    toggleSwitch(x + w - sw - 12 * k, y + (h - shh) / 2, sw, shh, a, k);
    if (this.iPad) { this.ring(x, y, w, h, k, r); this.cFocus = [y, y + h]; }
    let nv = val;
    if (this.iHit.clicked || (m.focus === i && input.pressed("a"))) nv = !val;
    if (m.focus === i && side) { m.usePad = true; nv = side > 0; }
    if (nv !== val) audio.play("click", 0.4);
    return nv;
  }

  // a short grey description under a control
  note(text, x, y, w, k) {
    gfx.clip(x, y - 2 * k, Math.max(0, w), 18 * k);
    gfx.color(C.text3); gfx.text(text, x + 2 * k, y, 12 * k, "sans");
    gfx.unclip();
  }

  // New world (Minecraft-like): name and seed (OS text dialog), world type (+ Superflat preset), game mode
  // (Survival / Creative / Hardcore), difficulty, structures and bonus chest. Two columns on wide screens, one
  // scrolled column on narrow ones (wheel, controller focus).
  create(w, h, k, dt) {
    if (!this.cl) this.newForm(TR("ui.default_world_name", 1));
    const m = this.menu, f = this.form, cl = this.cl;
    k = Math.min(k, (h - 20) / 560);
    const wide = (w - 32 * k) / k >= 860;
    const pw = Math.min(w - 32 * k, (wide ? 960 : 660) * k), ph = Math.min(h - 20 * k, 560 * k), px = (w - pw) / 2;
    const e = this.enter(0), py = (h - ph) / 2 + (1 - e) * 12 * k;
    gfx.alpha(e);
    cardPanel(px, py, pw, ph, k);
    this.header(px, py, pw, k, "add_circle", TR("ui.new_world"));
    gfx.unalpha();
    const side = m.side(), x0 = px + 26 * k, cwAll = pw - 52 * k, colGap = 24 * k;
    const cw = wide ? (cwAll - colGap) / 2 : cwAll, fh = 44 * k, sh = 42 * k, cap = 20 * k, rg = 12 * k;
    const bh = 48 * k, by = py + ph - bh - 18 * k, vy = py + 70 * k, vh = by - 8 * k - vy;
    this.cFocus = null;
    gfx.clip(px, vy, pw, vh);
    let x = x0, y = vy + 4 * k - this.cScroll, i;
    // name
    this.caption(TR("ui.world_name"), x, y, k); y += cap;
    i = this.item("cw:name", x, y, cw, fh);
    this.field(x, y, cw, fh, k, f.name, "", "edit", this.iOn);
    if (this.iPad) { this.ring(x, y, cw, fh, k, 10 * k); this.cFocus = [y, y + fh]; }
    if (this.iHit.clicked || (m.focus === i && input.pressed("a"))) {
      audio.play("click", 0.5);
      // Nexvyn OS text dialog with the OS keyboard (ui.keyboard would open the console's blocking system keyboard)
      ui.prompt(TR("ui.world_name"), "", f.name, (t) => { if (t) f.name = String(t).slice(0, 32); });
    }
    y += fh + rg;
    // seed
    this.caption(TR("ui.seed"), x, y, k); y += cap;
    i = this.item("cw:seed", x, y, cw, fh);
    this.field(x, y, cw, fh, k, f.seed, TR("ui.random"), "casino", this.iOn);
    if (this.iPad) { this.ring(x, y, cw, fh, k, 10 * k); this.cFocus = [y, y + fh]; }
    if (this.iHit.clicked || (m.focus === i && input.pressed("a"))) {
      audio.play("click", 0.5);
      ui.prompt(TR("ui.seed"), "", f.seed, (t) => { if (t !== null && t !== undefined) f.seed = String(t).slice(0, 32); });
    }
    y += fh + rg;
    // world type
    const ti = Math.max(0, WT.indexOf(f.type));
    this.caption(TR("ui.world_type"), x, y, k); y += cap;
    const nt = this.optSeg("type", x, y, cw, sh, k, dt, side, cl.types, WT_ICONS, ti);
    if (nt >= 0) f.type = WT[nt];
    y += sh + 4 * k;
    this.note(cl.typeDesc[Math.max(0, WT.indexOf(f.type))], x, y, cw, k);
    y += 16 * k + rg;
    // Superflat preset
    if (f.type === "flat") {
      const fi = Math.max(0, FLAT_P.indexOf(f.flatPreset));
      this.caption(TR("ui.flat_preset"), x, y, k); y += cap;
      const nf = this.optSeg("flat", x, y, cw, sh, k, dt, side, cl.presets, FLAT_ICONS, fi);
      if (nf >= 0) f.flatPreset = FLAT_P[nf];
      y += sh + rg;
    }
    const leftEnd = y;
    if (wide) { x = x0 + cw + colGap; y = vy + 4 * k - this.cScroll; }
    // game mode
    const mi = Math.max(0, GM.indexOf(f.mode));
    this.caption(TR("ui.game_mode"), x, y, k); y += cap;
    const nm = this.optSeg("mode", x, y, cw, sh, k, dt, side, cl.modes, GM_ICONS, mi);
    if (nm >= 0) { f.mode = GM[nm]; if (f.mode === "hardcore") f.difficulty = "hard"; }
    y += sh + 4 * k;
    this.note(cl.modeDesc[Math.max(0, GM.indexOf(f.mode))], x, y, cw, k);
    y += 16 * k + rg;
    // difficulty (Hardcore is always Hard)
    const hc = f.mode === "hardcore", di = Math.max(0, DIFF.indexOf(f.difficulty));
    this.caption(TR("ui.difficulty"), x, y, k); y += cap;
    const nd = this.optSeg("diff", x, y, cw, sh, k, dt, side, cl.diffs, DIFF_ICONS, di, hc);
    if (nd >= 0) f.difficulty = DIFF[nd];
    y += sh + 4 * k;
    this.note(cl.diffDesc[Math.max(0, DIFF.indexOf(f.difficulty))], x, y, cw, k);
    y += 16 * k + rg;
    // structures and bonus chest
    this.caption(TR("ui.world_options"), x, y, k); y += cap;
    const tw = (cw - 10 * k) / 2;
    f.structures = this.optToggle("struct", x, y, tw, sh, k, dt, side, TR("ui.gen_structures"), "account_balance", f.structures);
    f.bonus = this.optToggle("bonus", x + tw + 10 * k, y, tw, sh, k, dt, side, TR("ui.bonus_chest"), "card_giftcard", f.bonus);
    y += sh + rg;
    gfx.unclip();
    // scrolling (only when the form is taller than the panel): wheel, and the controller focus kept in view
    const contentH = Math.max(leftEnd, y) + this.cScroll - vy, maxS = Math.max(0, contentH - vh);
    const inp = this.app.input;
    if (inp && inp.wheel) { this.cTarget += inp.wheel * 60 * k; inp.wheel = 0; }
    if (this.cFocus) {
      const [t0, t1] = this.cFocus;
      if (t0 < vy + 4 * k) this.cTarget = this.cScroll - (vy + 4 * k - t0);
      else if (t1 > vy + vh - 4 * k) this.cTarget = this.cScroll + (t1 - (vy + vh - 4 * k));
    }
    this.cTarget = clamp(this.cTarget, 0, maxS);
    this.cScroll = clamp(approach(this.cScroll, this.cTarget, dt, 14), 0, maxS);
    if (maxS > 1) scrollbar(px + pw - 12 * k, vy + 6 * k, vh - 12 * k, k, this.cScroll / maxS, vh / contentH);
    // create / cancel
    const bw = (cwAll - 12 * k) / 2;
    if (this.btn("create", TR("ui.create"), x0, by, bw, bh, k, dt, { primary: true, icon: "check", row: 9 })) {
      const now = Date.now();
      const meta = { id: newWorldId(), name: f.name || TR("ui.default_world_name", 1), seed: seedFromString(f.seed), type: f.type,
        mode: f.mode === "creative" ? "creative" : "survival", difficulty: hc ? "hard" : f.difficulty, created: now, lastPlayed: now };
      if (hc) meta.hardcore = true;
      if (f.type === "flat" && f.flatPreset !== "classic") meta.flatPreset = f.flatPreset;
      if (!f.structures) meta.noStructures = true;
      if (f.bonus) meta.bonusChest = true;
      this.screen = "title"; this.stack = [];
      this.app.startGame(meta);
      return;
    }
    if (this.btn("cancel", TR("ui.cancel"), x0 + bw + 12 * k, by, bw, bh, k, dt, { icon: "close", row: 9 }) || m.back()) { this.backTo(); return; }
    this.rowNav(side);
  }

  // ---------- achievements and credits (title screen) ----------
  // Advancements earned in any world (recorded when a world saves), done or locked.
  achievements(w, h, k, dt) {
    k = Math.min(k, (h - 20) / 560);
    const m = this.menu, done = this.advDone || (this.advDone = globalAdvancements());
    const pw = Math.min(w - 32 * k, 860 * k), ph = Math.min(h - 20 * k, 560 * k), px = (w - pw) / 2;
    const e = this.enter(0), py = (h - ph) / 2 + (1 - e) * 12 * k;
    gfx.alpha(e);
    cardPanel(px, py, pw, ph, k);
    this.header(px, py, pw, k, "emoji_events", TR("ui.achievements"));
    let n = 0;
    for (const [key] of ADV_LIST) if (done[key]) n++;
    const chip = `${n} / ${ADV_LIST.length}`, cs = 13 * k, chw = gfx.textWidth(chip, cs, "bold") + 40 * k, chx = px + pw - 24 * k - chw;
    gfx.color("#FFFFFF14"); gfx.rect(chx, py + 21 * k, chw, 26 * k, 13 * k);
    gfx.icon("emoji_events", chx + 14 * k, py + 34 * k, 14 * k, C.gold);
    gfx.color(C.text); gfx.text(chip, chx + 26 * k, py + 34 * k - cs * 0.65, cs, "bold");
    gfx.unalpha();
    const bh = 48 * k, by = py + ph - bh - 18 * k, x0 = px + 20 * k, y0 = py + 76 * k, aw = pw - 40 * k;
    const cols = aw / k >= 700 ? 3 : 2, gap = 8 * k, cwd = (aw - gap * (cols - 1)) / cols;
    const rows = Math.ceil(ADV_LIST.length / cols), chh = Math.min(58 * k, (by - 30 * k - y0 - gap * (rows - 1)) / rows);
    for (let j = 0; j < ADV_LIST.length; j++) {
      const [key, icon] = ADV_LIST[j], ok = !!done[key];
      const cx = x0 + (j % cols) * (cwd + gap), cy = y0 + Math.floor(j / cols) * (chh + gap);
      gfx.alpha(this.enter(1 + (j >> 1)));
      gfx.gradient(cx, cy, cwd, chh, ok ? "#3A5A31" : "#282D36", ok ? "#253A20" : "#1E222A", false, 10 * k);
      gfx.color(ok ? C.accent : "#FFFFFF14"); gfx.rectLine(cx, cy, cwd, chh, 10 * k, ok ? 2 * k : Math.max(1, k));
      const is = chh * 0.6, ix = cx + 10 * k, iy = cy + (chh - is) / 2;
      if (!ok) gfx.alpha(0.35);
      if (icon >= 0) drawIcon(icon, ix, iy, is); else gfx.icon(icon === -2 ? "bedtime" : "auto_awesome", ix + is / 2, iy + is / 2, is * 0.8, C.gold);
      if (!ok) gfx.unalpha();
      this.fitText(TR("adv." + key), ix + is + 10 * k, cy + chh / 2 - 15 * k * 0.65, 15 * k, cwd - is - 56 * k, ok ? "#FFFFFF" : C.text2, "bold", ok);
      gfx.icon(ok ? "check_circle" : "lock", cx + cwd - 18 * k, cy + chh / 2, 18 * k, ok ? C.accentHi : C.text3);
      gfx.unalpha();
    }
    shadowText(TR("ui.achievements_note"), px, by - 22 * k, 12 * k, C.text3, "center", pw, "sans");
    const bw = Math.min(260 * k, aw);
    if (this.btn("back", TR("ui.back"), px + (pw - bw) / 2, by, bw, bh, k, dt, { icon: "arrow_back" }) || m.back()) this.backTo();
  }

  credits(w, h, k, dt) {
    k = Math.min(k, (h - 20) / 560);
    const m = this.menu;
    const pw = Math.min(w - 32 * k, 640 * k), ph = Math.min(h - 20 * k, 520 * k), px = (w - pw) / 2;
    const e = this.enter(0), py = (h - ph) / 2 + (1 - e) * 12 * k;
    gfx.alpha(e);
    cardPanel(px, py, pw, ph, k);
    this.header(px, py, pw, k, "info", TR("ui.credits"));
    gfx.unalpha();
    const bh = 48 * k, by = py + ph - bh - 18 * k, x0 = px + 28 * k, aw = pw - 56 * k;
    const lines = this.creditLines || (this.creditLines = [
      ["person", TR("ui.cr_game"), "Soner Çakır (sonerx7)"],
      ["memory", TR("ui.cr_platform"), "Nexvyn OS · SDK " + sys.sdkVersion()],
      ["music_note", TR("ui.cr_sounds"), "Kenney (kenney.nl) · CC0"],
      ["palette", TR("ui.cr_textures"), TR("ui.cr_textures_v")],
      ["favorite", TR("ui.cr_thanks"), TR("ui.cr_thanks_v")],
    ]);
    const rh = Math.min(62 * k, (by - 20 * k - (py + 80 * k)) / lines.length);
    let y = py + 80 * k;
    for (let j = 0; j < lines.length; j++) {
      const [icon, label, value] = lines[j];
      gfx.alpha(this.enter(1 + j));
      gfx.color("#62C24A26"); gfx.circle(x0 + 18 * k, y + rh / 2, 17 * k);
      gfx.icon(icon, x0 + 18 * k, y + rh / 2, 20 * k, C.accentHi);
      this.fitText(label, x0 + 48 * k, y + rh / 2 - 19 * k, 13 * k, aw - 50 * k, C.text2, "bold");
      this.fitText(value, x0 + 48 * k, y + rh / 2 + 1 * k, 16 * k, aw - 50 * k, C.text, "semibold", true);
      gfx.unalpha();
      y += rh;
    }
    const bw = Math.min(260 * k, aw);
    if (this.btn("back", TR("ui.back"), px + (pw - bw) / 2, by, bw, bh, k, dt, { icon: "arrow_back" }) || m.back()) this.backTo();
  }


  // ---------- settings ----------
  // Two panes like Bedrock's settings: the section list on the left (icon + label, sliding highlight, Done at the
  // bottom), the open section's rows on the right (label and short description on the left, the control on the
  // right: switch, segmented choice / cycler, slider with its value), scrolled by drag, wheel or right stick.
  // Controller: up / down in the list switches the section, right or A enters the rows; up / down moves through the
  // rows, left / right changes the value (D-pad left at the lowest value goes back to the list), B returns to the
  // list and B there closes. L / R (ZL / ZR) switch sections anywhere. Changes are saved shortly after they happen.
  settings(w, h, k0, dt) {
    const m = this.menu, s = this.app.settings, L = this.lay, nT = SECTIONS.length;
    // a bit larger than the HUD scale so the two panes fill small windows too
    const fit = Math.min(w / 1080, h / 660) * (s.uiScale > 0 && s.uiScale < 1 ? s.uiScale : 1);
    const k = Math.max(0.35, Math.min(Math.max(k0, fit), (h - 20) / 600, (w - 20) / 720));
    if (this.app.game) gfx.gradient(0, 0, w, h, C.backdropTop, C.backdropBot);
    const pw = Math.min(w - 20, 1080 * k), ph = Math.min(h - 20, 640 * k), px = (w - pw) / 2;
    const e = this.enter(0), py = (h - ph) / 2 + (1 - e) * 14 * k;
    if (this.setTab >= nT) this.setTab = 0;

    // ----- input: sections, zones, closing -----
    const padSide = m.side();
    const prevT = input.pressed("l") || input.pressed("zl"), nextT = input.pressed("r") || input.pressed("zr");
    let aUsed = false, close = false;
    if (prevT || nextT) {
      m.usePad = true;
      this.selectTab((this.setTab + (nextT ? 1 : nT - 1)) % nT);
      this.tabFocus = this.setTab;
      audio.play("click", 0.4);
    }
    let rows = SECTIONS[this.setTab][2];
    const touchSec = rows === TOUCH_SETTINGS;
    const canEnter = !!rows && countRows(rows, s, touchSec) > 0;
    if (this.setZone === 1 && !canEnter) this.setZone = 0;
    if (this.setZone === 0) {
      m.focus = this.navFrom;   // Menu.nav moved the row focus; in the list up / down picks the section instead
      if (this.navDir) {
        m.usePad = true;
        this.tabFocus = (this.tabFocus + this.navDir + nT + 1) % (nT + 1);
        if (this.tabFocus < nT && this.tabFocus !== this.setTab) this.selectTab(this.tabFocus);
        audio.play("click", 0.3);
      }
      if (m.usePad && this.tabFocus < nT && canEnter && (padSide > 0 || input.pressed("a"))) {
        this.setZone = 1; m.focus = 0; this.sEnsure = true; aUsed = true; audio.play("click", 0.4);
      } else if (m.usePad && this.tabFocus === nT && input.pressed("a")) close = true;
    } else if (this.navDir) this.sEnsure = true;
    if (input.pressed("b") || input.key("escape")) {
      if (this.setZone === 1 && m.usePad) { this.setZone = 0; this.tabFocus = this.setTab; audio.play("click", 0.3); }
      else close = true;
    }
    rows = SECTIONS[this.setTab][2];

    // ----- frame: panel and section list -----
    gfx.alpha(e);
    cardPanel(px, py, pw, ph, k);
    const sw = clamp(pw * 0.24, 150 * k, 240 * k), sx = px + 12 * k, sy = py + 12 * k, sh = ph - 24 * k;
    gfx.color("#00000040"); gfx.rect(sx, sy, sw, sh, 11 * k);
    gfx.color("#FFFFFF0A"); gfx.rectLine(sx, sy, sw, sh, 11 * k, Math.max(1, k));
    gfx.color("#62C24A26"); gfx.circle(sx + 26 * k, sy + 27 * k, 15 * k);
    gfx.icon("settings", sx + 26 * k, sy + 27 * k, 20 * k, C.accentHi);
    this.fitText(TR("ui.settings"), sx + 50 * k, sy + 15 * k, 19 * k, sw - 60 * k, C.text, "bold", true);
    const th = 48 * k, tih = th - 6 * k, t0 = sy + 56 * k, tx = sx + 6 * k, tw = sw - 12 * k, touch = input.touch();
    // sliding highlight of the open section
    const tgt = t0 + this.setTab * th;
    this.tabY = this.tabY === undefined ? tgt : approach(this.tabY, tgt, dt, 18);
    if (typeof gfx.shadow === "function") gfx.shadow(tx, this.tabY, tw, tih, 9 * k, 10 * k, 3 * k);
    gfx.gradient(tx, this.tabY, tw, tih, "#434C5C", "#313844", false, 9 * k);
    gfx.color("#FFFFFF20"); gfx.rectLine(tx, this.tabY, tw, tih, 9 * k, Math.max(1, k));
    gfx.color(C.accent); gfx.rect(tx + 2 * k, this.tabY + 10 * k, 4 * k, tih - 20 * k, 2 * k);
    for (let i = 0; i < nT; i++) {
      const y = t0 + i * th, hit = ui.hit(TAB_IDS[i], tx, y, tw, tih), act = i === this.setTab;
      if (!act && hit.hovered && !touch) { gfx.color("#FFFFFF0C"); gfx.rect(tx, y, tw, tih, 9 * k); }
      gfx.icon(SECTIONS[i][1], tx + 26 * k, y + tih / 2, 20 * k, act ? C.accentHi : C.text3);
      this.fitText(TR(SECTIONS[i][0]), tx + 46 * k, y + tih / 2 - 15 * k * 0.62, 15 * k, tw - 54 * k, act ? C.text : C.text2, "bold", act);
      if (this.setZone === 0 && m.usePad && this.tabFocus === i) this.ring(tx, y, tw, tih, k, 9 * k);
      if (hit.clicked) {
        if (!act) this.selectTab(i);
        this.tabFocus = i; this.setZone = 0; audio.play("click", 0.5);
      }
    }
    // Done at the bottom of the list
    const dh = Math.max(40, 46 * k), dx = sx + 8 * k, dy = sy + sh - dh - 8 * k, dw = sw - 16 * k;
    const dhit = ui.hit("set:done", dx, dy, dw, dh), dFocus = this.setZone === 0 && m.usePad && this.tabFocus === nT;
    themeButton(dx, dy, dw, dh, k, TR("ui.done"), "check", dFocus || (dhit.hovered && !touch) ? 1 : 0, true);
    if (dFocus) this.ring(dx, dy, dw, dh, k, 9 * k);
    if (dhit.clicked) { audio.play("click", 0.5); close = true; }

    // ----- right pane: header -----
    const cx = sx + sw + 18 * k, cw = px + pw - 14 * k - cx;
    gfx.icon(SECTIONS[this.setTab][1], cx + 14 * k, py + 34 * k, 24 * k, C.accentHi);
    this.fitText(TR(SECTIONS[this.setTab][0]), cx + 36 * k, py + 20 * k, 22 * k, cw - 130 * k, C.text, "bold", true);
    if (!touch) {
      // L / R chips: the shoulder buttons switch sections
      const cy = py + 23 * k, cr = cx + cw - 6 * k;
      this.padChip("R", cr - 30 * k, cy, k);
      this.padChip("L", cr - 64 * k, cy, k);
    }
    gfx.color("#FFFFFF12"); gfx.rect(cx, py + 60 * k, cw, Math.max(1, k));

    // ----- right pane: scrolled rows -----
    const vx = cx, vy = py + 68 * k, vw = cw - 14 * k, vh = py + ph - 14 * k - vy;
    const mouse = ui.mouse();
    L.k = k; L.vx = vx; L.vy = vy; L.vw = vw; L.vh = vh; L.ctlW = clamp(vw * 0.44, 170 * k, 330 * k);
    L.mx = mouse[0]; L.my = mouse[1];
    L.focusTop = -1; L.focusH = 0; L.focusIdx = -1; L.lastIdx = -1; L.toTabs = false;
    L.padSide = this.setZone === 1 ? padSide : 0;
    if (L.padSide) m.usePad = true;
    L.a = this.setZone === 1 && !aUsed && input.pressed("a");
    L.dpadLeft = input.pressed("left");
    L.tok = TR("ui.done");   // changes with the language: cached row texts are rebuilt
    this.scrollInput(vx, vy, vw, vh, k, dt, !!mouse[2], mouse[0], mouse[1]);
    gfx.clip(vx - 6 * k, vy, vw + 12 * k, vh);
    this.ry = 4 * k;
    if (rows) {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (touchSec && CONTROL_KEYS.has(r.key)) continue;
        this.setRow(r, s, dt);
      }
      if (touchSec) this.noteRow(TR("set.touch_hint"));
    } else this.about(s);
    gfx.unclip();
    this.sContentH = this.ry + 4 * k;
    if (m.focus >= m.items.length) m.focus = Math.max(0, m.items.length - 1);
    // keep the controller focus in view (the first row shows the top, the last one the end with its notes)
    const maxS = Math.max(0, this.sContentH - vh);
    if (this.sEnsure && L.focusIdx >= 0) {
      const pad = 8 * k;
      if (L.focusIdx === 0) this.sTarget = 0;
      else if (L.focusIdx === L.lastIdx) this.sTarget = maxS;
      else {
        if (L.focusTop - pad < this.sTarget) this.sTarget = L.focusTop - pad;
        if (L.focusTop + L.focusH + pad > this.sTarget + vh) this.sTarget = L.focusTop + L.focusH + pad - vh;
      }
      this.sTarget = clamp(this.sTarget, 0, maxS);
    }
    this.sEnsure = false;
    // soft edges where more rows continue, and the scroll bar
    if (this.sScroll > 1) gfx.gradient(vx - 6 * k, vy, vw + 12 * k, 16 * k, "#2A2F39", "#2A2F3900");
    if (this.sScroll < maxS - 1) gfx.gradient(vx - 6 * k, vy + vh - 16 * k, vw + 12 * k, 16 * k, "#1E222A00", "#1E222A");
    if (maxS > 0) scrollbar(vx + vw + 6 * k, vy + 4 * k, vh - 8 * k, k, this.sScroll / maxS, vh / this.sContentH);
    gfx.unalpha();
    if (L.toTabs) { this.setZone = 0; this.tabFocus = this.setTab; audio.play("click", 0.3); }

    // ----- saving and closing -----
    this.sSaveT += dt;
    if (this.sDirty && (this.sSaveT > 0.4 || close)) { this.sDirty = false; this.sSaveT = 0; this.app.saveSettings(); }
    if (close) {
      if (this.app.game) this.app.game.world.renderDistance = s.renderDistance;
      this.backTo();
    }
  }

  selectTab(i) {
    this.setTab = i; this.sScroll = this.sTarget = 0; this.menu.focus = 0; this.sEnsure = true;
  }

  changed() { if (!this.sDirty) this.sSaveT = 0; this.sDirty = true; audio.play("click", 0.35); }

  // small rounded label of a controller button
  padChip(label, x, y, k) {
    gfx.color("#FFFFFF1C"); gfx.rect(x, y, 28 * k, 20 * k, 6 * k);
    gfx.color("#FFFFFF2A"); gfx.rectLine(x, y, 28 * k, 20 * k, 6 * k, Math.max(1, k));
    gfx.color(C.text2); gfx.text(label, x, y + 10 * k - 12 * k * 0.65, 12 * k, "bold", "center", 28 * k);
  }

  // drag (touch / mouse), wheel and right stick scrolling of the rows; a drag never also clicks a row
  scrollInput(vx, vy, vw, vh, k, dt, down, mx, my) {
    const maxS = Math.max(0, this.sContentH - vh), inp = this.app.input;
    if (inp && inp.wheel) { this.sTarget += inp.wheel * 60 * k; inp.wheel = 0; }
    const st = input.stick("right");
    if (Math.abs(st[1]) > 0.25) this.sTarget -= st[1] * 900 * k * dt;
    this.dragEnd = false;
    if (down) {
      if (!this.dragOn) {
        if (mx >= vx && mx <= vx + vw + 14 * k && my >= vy && my <= vy + vh) { this.dragOn = true; this.dragMoved = false; this.dragY0 = my; this.dragS0 = this.sScroll; }
      } else if (!this.sliderGrab) {
        if (!this.dragMoved && Math.abs(my - this.dragY0) > 10 * k) { this.dragMoved = true; this.dragY0 = my; this.dragS0 = this.sScroll; }
        if (this.dragMoved) this.sTarget = this.sScroll = clamp(this.dragS0 - (my - this.dragY0), 0, maxS);
      }
    } else {
      if (this.dragOn) { this.dragEnd = this.dragMoved; this.dragOn = false; this.dragMoved = false; }
      this.sliderGrab = false;
    }
    this.sTarget = clamp(this.sTarget, 0, maxS);
    if (!this.dragMoved) {
      this.sScroll = approach(this.sScroll, this.sTarget, dt, 16);
      if (Math.abs(this.sScroll - this.sTarget) < 0.5) this.sScroll = this.sTarget;
    }
  }

  // translated texts and hit ids of a row, made once (and again when the language changes)
  rowCache(r, tok) {
    if (r._tok === tok) return;
    r._tok = tok;
    if (!r._row) {
      const b = "s:" + r.key;
      r._row = b; r._tg = b + ":t"; r._sl = b + ":s"; r._cl = b + ":l"; r._cr = b + ":r"; r._cc = b + ":c"; r._sga = b + ":a";
      if (r.values) r._sg = r.values.map((_, i) => b + ":" + i);
    }
    r._label = TR(r.label);
    const dk = r.desc || TOUCH_DESC[r.key];
    r._desc = dk ? TR(dk) : null;
    if (r.values && r.names) r._names = r.names.map(n => (n.charAt(0) === "#" ? n.slice(1) : TR(n)));
    r._vt = null;
  }

  // one settings row; values change from the controller even when the row is scrolled out of view
  setRow(r, s, dt) {
    const L = this.lay, k = L.k, m = this.menu;
    let kind = r.kind;
    if (kind === K_HDRNOTE) { this.noteRow(this.hdrNote(s)); return; }
    if (kind === K_NOTE) { this.noteRow(TR(r.text)); return; }
    if (!(r.key in s)) return;
    const v = s[r.key];
    kind = rowKind(r);
    if (kind === K_TOGGLE && typeof v === "number") kind = K_SLIDER;   // a switch that became a volume
    this.rowCache(r, L.tok);
    const desc = r._desc, rh = (desc ? 72 : 54) * k, top = L.vy + this.ry - this.sScroll, x = L.vx, w = L.vw;
    const idx = m.items.length;
    m.items.push(r.key);
    L.lastIdx = idx;
    const focused = this.setZone === 1 && m.focus === idx;
    if (focused) { L.focusTop = this.ry; L.focusH = rh; L.focusIdx = idx; }
    this.ry += rh + 6 * k;
    const vis = top + rh > L.vy && top < L.vy + L.vh;
    const pad = focused && m.usePad, side = focused ? L.padSide : 0, a = focused && L.a;
    const ctlW = L.ctlW, ctlX = x + w - ctlW - 14 * k, mid = top + rh / 2;
    let click = false;
    if (vis) {
      const hit = ui.hit(r._row, x, top, w, rh), inV = L.my >= L.vy && L.my <= L.vy + L.vh;
      const hov = hit.hovered && inV && !input.touch();
      if ((hov && m.mouseMoved) || (hit.pressed && inV)) { m.focus = idx; this.setZone = 1; }
      click = hit.clicked && inV && !this.dragEnd;
      gfx.color(pad ? "#FFFFFF17" : hov ? "#FFFFFF10" : "#FFFFFF08");
      gfx.rect(x, top, w, rh, 10 * k);
      if (pad) this.ring(x, top, w, rh, k, 10 * k);
      const lw = ctlX - x - 30 * k;
      if (desc) {
        this.fitText(r._label, x + 16 * k, top + 11 * k, 16 * k, lw, C.text, "bold");
        gfx.clip(x + 16 * k, top + 32 * k, Math.max(0, lw), rh - 35 * k);
        gfx.color(C.text2); gfx.wrap(desc, x + 16 * k, top + 33 * k, lw, 12.5 * k, "sans");
        gfx.unclip();
      } else this.fitText(r._label, x + 16 * k, mid - 16 * k * 0.64, 16 * k, lw, C.text, "bold");
    }
    if (kind === K_TOGGLE) {
      const on = v === true;
      let nv = on;
      if (side > 0) nv = true;
      else if (side < 0) { if (!on && L.dpadLeft) L.toTabs = true; nv = false; }
      if (a || click) nv = !on;
      if (vis) {
        const t = this.hov[r._tg] = this.hov[r._tg] === undefined ? (on ? 1 : 0) : approach(this.hov[r._tg], on ? 1 : 0, dt, 16);
        const tw = 56 * k, thh = 30 * k, tx = ctlX + ctlW - tw;
        toggleSwitch(tx, mid - thh / 2, tw, thh, t, k);
        gfx.color(on ? C.accentHi : C.text3);
        gfx.text(TR(on ? "ui.on" : "ui.off"), ctlX, mid - 14 * k * 0.64, 14 * k, "semibold", "right", tx - 12 * k - ctlX);
      }
      if (nv !== on) { s[r.key] = nv; this.changed(); }
    } else if (kind === K_CHOICE) {
      const vals = r.values, n = vals.length;
      let ci = vals.indexOf(v);
      if (ci < 0) ci = r.def !== undefined ? Math.max(0, vals.indexOf(r.def)) : 0;
      let ni = ci;
      if (side) {
        const t = ci + side;
        if (r._seg === false) ni = (t + n) % n;
        else { if (t < 0 && L.dpadLeft) L.toTabs = true; ni = clamp(t, 0, n - 1); }
      }
      if (a) ni = (ci + 1) % n;
      if (vis) {
        // segmented when every name fits at a readable size, otherwise a cycler with arrows
        const segW = ctlW / n;
        let mw = 0;
        for (let i = 0; i < n; i++) mw = Math.max(mw, gfx.textWidth(r._names[i], 14 * k, "bold"));
        r._seg = n <= 4 && 14 * k * Math.min(1, (segW - 12 * k) / Math.max(1, mw)) >= 11 * k;
        if (r._seg) { const c = this.segment(r._sg, ctlX, mid - 17 * k, ctlW, 34 * k, k, n, ci, r._sga, r._names, null, dt); if (c >= 0 && !this.dragEnd) ni = c; }
        else { const st = this.cycler(r, ctlX, mid - 19 * k, ctlW, 38 * k, k, r._names[ci], n, ci, false); if (st && !this.dragEnd) ni = (ci + st + n) % n; }
      }
      if (ni !== ci) { s[r.key] = vals[ni]; this.changed(); }
    } else if (kind === K_SLIDER) {
      const mn = r.min !== undefined ? r.min : 0, mx = r.max !== undefined ? r.max : 1, step = r.step || 0.05;
      const cv = typeof v === "number" ? v : (r.def !== undefined ? r.def : mn);
      let nv = cv;
      if (side) {
        const t = clamp(Math.round((cv + side * step) / step) * step, mn, mx);
        if (side < 0 && t === cv && L.dpadLeft) L.toTabs = true;
        nv = t;
      }
      if (vis) {
        const valW = 72 * k, tx = ctlX + 12 * k, tw = ctlW - valW - 24 * k;
        const sh = ui.hit(r._sl, ctlX, top, tw + 24 * k, rh);
        if (sh.held && !this.dragMoved) {
          this.sliderGrab = true; m.focus = idx; this.setZone = 1;
          nv = mn + clamp((L.mx - tx) / tw, 0, 1) * (mx - mn);
          nv = Math.round(nv / step) * step;
        }
        sliderTrack(tx, mid, tw, (cv - mn) / (mx - mn || 1), k, pad || sh.held);
        if (r._vv !== cv || r._vt !== L.tok) { r._vv = cv; r._vt = L.tok; r._vs = (r.fmt || fmtPct)(Math.round(cv * 1000) / 1000); }
        gfx.color(C.text); gfx.text(r._vs, ctlX + ctlW - valW, mid - 15 * k * 0.64, 15 * k, "semibold", "right", valW);
      }
      nv = clamp(Math.round(nv * 1000) / 1000, mn, mx);
      if (nv !== cv) { s[r.key] = nv; this.changed(); }
    } else if (kind === K_PROFILE) {
      const np0 = PROFILES.length, cur = clamp(s.graphics !== undefined ? s.graphics : 2, 0, np0 - 1), custom = !matchesProfile(s, cur);
      let np = -1;
      if (side) np = (cur + side + np0) % np0;
      if (a) np = (cur + 1) % np0;
      if (vis) {
        const st = this.cycler(r, ctlX, mid - 19 * k, ctlW, 38 * k, k, TR(custom ? "set.custom" : PROFILE_KEYS[cur]), np0, cur, custom);
        if (st && !this.dragEnd) np = (cur + st + np0) % np0;
      }
      if (np >= 0 && (np !== cur || custom)) { applyProfile(s, np); this.changed(); }
    }
  }

  // Cycler: arrows on both sides, the value in the middle and one pip per option under it; warn shows the value
  // in gold with no pip lit (the graphics profile when values were changed by hand: "Custom").
  // Returns -1 / +1 when an arrow (or the middle: +1) was clicked, else 0.
  cycler(r, x, y, w, h, k, label, n, idx, warn) {
    const rr = Math.min(10 * k, h / 2), bw = h, touch = input.touch();
    gfx.color(C.field); gfx.rect(x, y, w, h, rr);
    gfx.color(C.fieldEdge); gfx.rectLine(x, y, w, h, rr, Math.max(1, k));
    const hl = ui.hit(r._cl, x, y, bw, h), hr = ui.hit(r._cr, x + w - bw, y, bw, h), hc = ui.hit(r._cc, x + bw, y, w - 2 * bw, h);
    if (hl.hovered && !touch) { gfx.color("#FFFFFF12"); gfx.rect(x + 3 * k, y + 3 * k, bw - 6 * k, h - 6 * k, rr - 2 * k); }
    if (hr.hovered && !touch) { gfx.color("#FFFFFF12"); gfx.rect(x + w - bw + 3 * k, y + 3 * k, bw - 6 * k, h - 6 * k, rr - 2 * k); }
    gfx.icon("chevron_left", x + bw / 2, y + h / 2, h * 0.62, C.text2);
    gfx.icon("chevron_right", x + w - bw / 2, y + h / 2, h * 0.62, C.text2);
    const room = w - 2 * bw - 8 * k;
    let fs = 14.5 * k;
    const tw = gfx.textWidth(label, fs, "bold");
    if (tw > room && tw > 0) fs *= room / tw;
    const pips = n <= 8;
    shadowText(label, x + bw, pips ? y + h / 2 - fs * 0.62 - 4 * k : y + (h - fs * 1.25) / 2, fs, warn ? C.gold : "#FFFFFF", "center", w - 2 * bw, "bold");
    if (pips) {
      const sp = 9 * k, x0 = x + w / 2 - (n - 1) * sp / 2;
      for (let i = 0; i < n; i++) {
        const lit = i === idx && !warn;
        gfx.color(lit ? C.accentHi : "#FFFFFF30"); gfx.circle(x0 + i * sp, y + h - 8 * k, lit ? 2.6 * k : 2 * k);
      }
    }
    return hl.clicked ? -1 : hr.clicked || hc.clicked ? 1 : 0;
  }

  // an information paragraph in a light blue card
  noteRow(text) {
    const L = this.lay, k = L.k, fs = 13 * k, tw = L.vw - 56 * k;
    const th = (typeof gfx.measureWrap === "function" ? gfx.measureWrap(text, tw, fs, "sans") : 0) || fs * 2.6;
    const h = th + 22 * k, top = L.vy + this.ry - this.sScroll;
    this.ry += h + 6 * k;
    if (top + h < L.vy || top > L.vy + L.vh) return;
    gfx.color("#7FC8FF12"); gfx.rect(L.vx, top, L.vw, h, 10 * k);
    gfx.color("#7FC8FF30"); gfx.rectLine(L.vx, top, L.vw, h, 10 * k, Math.max(1, k));
    gfx.icon("info", L.vx + 21 * k, top + 11 * k + fs * 0.66, 18 * k, "#7FC8FF");
    gfx.color("#CFE3F2"); gfx.wrap(text, L.vx + 40 * k, top + 11 * k, tw, fs, "sans");
  }

  // what the console actually draws with
  hdrNote(s) {
    const g = this.app.game, pbr = g && g.renderer ? g.renderer.pbr : null;
    return TR(!s.hdr ? "set.hdr_off_hint" : pbr === false ? "set.hdr_unavailable" : "set.hdr_hint");
  }

  // About: the panorama with the logo, a short text, then version, SDK, texture pack and credits
  about(s) {
    const L = this.lay, k = L.k, x = L.vx, w = L.vw;
    let top = L.vy + this.ry - this.sScroll;
    const hh = Math.min(170 * k, w * 0.36);
    if (!this.background) this.background = gfx.image("bundle:/textures/title.png");
    const img = this.background;
    if (img && img.width && img.height) {
      // crop the middle of the picture to the card's shape
      let sw = img.width, sh = sw * hh / w;
      if (sh > img.height) { sh = img.height; sw = sh * w / hh; }
      const drift = 0.5 + 0.5 * Math.sin(this.t * 0.08);
      gfx.drawRegion(img, (img.width - sw) * drift, (img.height - sh) * 0.45, sw, sh, x, top, w, hh);
    } else gfx.gradient(x, top, w, hh, "#355E94", "#ABCDBF");
    gfx.gradient(x, top + hh * 0.35, w, hh * 0.65, "#0A102000", "#0A1020D8");
    gfx.color("#FFFFFF20"); gfx.rectLine(x, top, w, hh, 0, Math.max(1, k));
    if (!this.wordmark) this.wordmark = gfx.image("bundle:/textures/wordmark.png");
    const lw = Math.min(w * 0.7, 420 * k), lh = lw * 144 / 868, ly = top + hh * 0.5 - lh * 0.75 + Math.sin(this.t * 1.1) * 2 * k;
    if (this.wordmark) {
      gfx.draw(this.wordmark, x + (w - lw) / 2 + 3 * k, ly + 5 * k, lw, lh, 0, "#00000080");
      gfx.draw(this.wordmark, x + (w - lw) / 2, ly, lw, lh);
    } else shadowText(TR("title"), x, ly, lh * 0.8, "#FFFFFF", "center", w);
    shadowText(TR("subtitle"), x, top + hh - 30 * k, 14 * k, "#DDE6F8", "center", w, "semibold");
    this.ry += hh + 12 * k;
    top = L.vy + this.ry - this.sScroll;
    const fs = 13.5 * k, dtx = TR("set.about_desc");
    const dh = (typeof gfx.measureWrap === "function" ? gfx.measureWrap(dtx, w - 40 * k, fs, "sans") : 0) || fs * 2.6;
    gfx.color(C.text2); gfx.wrap(dtx, x + 20 * k, top, w - 40 * k, fs, "sans", "center");
    this.ry += dh + 14 * k;
    if (this.sdkStr === null) { try { this.sdkStr = String(sys.sdkVersion()); } catch (e) { this.sdkStr = "?"; } }
    if (this.aboutPack !== s.texturePack) {
      this.aboutPack = s.texturePack;
      const p = packList().find(q => q.id === (s.texturePack || "default"));
      this.aboutPackName = p ? TR(p.name || p.id) : String(s.texturePack || "");
    }
    this.infoRow("new_releases", TR("set.version"), VERSION);
    this.infoRow("code", TR("set.sdk"), this.sdkStr);
    this.infoRow("palette", TR("set.texture_pack"), this.aboutPackName);
    this.infoRow("favorite", TR("set.credits"), TR("credit"));
  }

  infoRow(icon, label, value) {
    const L = this.lay, k = L.k, rh = 46 * k, top = L.vy + this.ry - this.sScroll, x = L.vx, w = L.vw;
    this.ry += rh + 6 * k;
    if (top + rh < L.vy || top > L.vy + L.vh) return;
    gfx.color("#FFFFFF08"); gfx.rect(x, top, w, rh, 10 * k);
    gfx.icon(icon, x + 24 * k, top + rh / 2, 18 * k, C.accentHi);
    gfx.color(C.text); gfx.text(label, x + 44 * k, top + rh / 2 - 15 * k * 0.64, 15 * k, "bold");
    const lw = gfx.textWidth(label, 15 * k, "bold");
    gfx.color(C.text2); gfx.text(value, x + 60 * k + lw, top + rh / 2 - 14 * k * 0.64, 14 * k, "semibold", "right", w - 76 * k - lw);
  }

  // Controls: controller and keyboard side by side, touch below; the flying lines stand out.
  help(w, h, k) {
    k = Math.min(k, (h - 30) / 640);
    const m = this.menu, dt = 1 / 60;
    const pw = Math.min(w - 32 * k, 940 * k), ph = Math.min(h - 30 * k, 640 * k), px = (w - pw) / 2, py = (h - ph) / 2;
    const e = this.enter(0);
    gfx.alpha(e);
    cardPanel(px, py + (1 - e) * 12 * k, pw, ph, k);
    gfx.unalpha();
    shadowText(TR("ui.controls"), 0, py + 14 * k, 24 * k, "#FFFFFF", "center", w);
    const cols = [["help.pad_title", "help.pad", 10, "help.pad_fly", "sports_esports"], ["help.kb_title", "help.kb", 8, "help.kb_fly", "keyboard"]];
    const gap = 16 * k, cw = (pw - 48 * k - gap) / 2, top = py + 54 * k, lh = 25 * k, fs = 14 * k;
    const cardH = 44 * k + 11 * lh + 8 * k;
    cols.forEach(([title, base, n, fly, icon], c) => {
      const x = px + 24 * k + c * (cw + gap), ce = this.enter(1 + c);
      gfx.alpha(ce);
      gfx.color("#00000038"); gfx.rect(x, top, cw, cardH, 10 * k);
      gfx.color("#FFFFFF0C"); gfx.rectLine(x, top, cw, cardH, 10 * k, Math.max(1, k));
      gfx.icon(icon, x + 22 * k, top + 20 * k, 20 * k, "#FFE070");
      shadowText(TR(title), x + 40 * k, top + 10 * k, 17 * k, "#FFE070", "left", 0, "bold");
      gfx.clip(x + 8 * k, top, cw - 16 * k, cardH);
      for (let i = 0; i < n; i++) {
        gfx.color("#E8ECF4");
        gfx.text(TR(base + (i + 1)), x + 16 * k, top + 44 * k + i * lh, fs, "sans");
      }
      const fy = top + 44 * k + n * lh;
      gfx.color("#7FC8FF22"); gfx.rect(x + 8 * k, fy - 4 * k, cw - 16 * k, lh + 2 * k, 6 * k);
      gfx.icon("flight", x + 22 * k, fy + fs * 0.62, fs * 1.2, "#7FC8FF");
      gfx.color("#CFE9FF"); gfx.text(TR(fly), x + 36 * k, fy, fs, "semibold");
      gfx.unclip();
      gfx.unalpha();
    });
    // touch
    const ty = top + cardH + 12 * k, tw = pw - 48 * k, tx = px + 24 * k;
    const doneY = py + ph - 60 * k, th = doneY - 10 * k - ty;
    if (th > 40 * k) {
      gfx.alpha(this.enter(3));
      gfx.color("#00000038"); gfx.rect(tx, ty, tw, th, 10 * k);
      gfx.icon("touch_app", tx + 22 * k, ty + 20 * k, 20 * k, "#FFE070");
      gfx.clip(tx, ty, tw, th);
      gfx.color("#B8C0D0"); const hh = gfx.wrap(TR("touch.help"), tx + 40 * k, ty + 10 * k, tw - 56 * k, 13 * k, "sans");
      gfx.color("#CFE9FF"); gfx.wrap(TR("fly.touch"), tx + 40 * k, ty + 16 * k + (hh || 3 * 17 * k), tw - 56 * k, 13 * k, "semibold");
      gfx.unclip();
      gfx.unalpha();
    }
    const dw = Math.min(300 * k, pw - 48 * k);
    if (this.btn("done", TR("ui.done"), px + (pw - dw) / 2, doneY, dw, Math.max(40, 44 * k), k, dt, { primary: true }) || m.back()) this.backTo();
  }

  // Minecraft's "Game Menu": back to the game, settings and controls, game mode and camera, time of day (Creative),
  // photo mode, save and quit. The world stays visible behind a dark, soft veil; the buttons sit on a frosted card.
  pause(w, h, k, dt) {
    const m = this.menu, g = this.app.game, hud = this.app.hud;
    if (hud && hud.photo) hud.setPhoto(false);
    const creative = g.mode === "creative";
    k = Math.min(k, h / 560);
    const e = this.enter(0);
    // veil: darker towards the bottom, a light haze in the middle and the vignette (reads like a blur)
    gfx.alpha(0.4 + 0.6 * e);
    gfx.gradient(0, 0, w, h, "#05070C90", "#05070CD8");
    gfx.alpha(0.5); gfx.color("#1A2234"); gfx.rect(0, 0, w, h); gfx.unalpha();
    this.vignette(w, h, 0.95);
    gfx.unalpha();
    const bw = Math.min(w - 64 * k, 420 * k), bh = Math.max(40, 44 * k), gap = Math.max(6, 10 * k), half = (bw - gap) / 2;
    const headH = 96 * k, cw = bw + 48 * k, chh = headH + bh * 5 + gap * 4 + 24 * k;
    const cx = (w - cw) / 2, cy = Math.max(8, (h - chh) / 2) + (1 - e) * 16 * k, bx = cx + 24 * k;
    // frosted card
    gfx.alpha(e);
    if (typeof gfx.shadow === "function") gfx.shadow(cx, cy, cw, chh, 18 * k, 30 * k, 10 * k);
    gfx.gradient(cx, cy, cw, chh, "#252C3AE6", "#141820F0", false, 18 * k);
    gfx.color("#FFFFFF1E"); gfx.rectLine(cx, cy, cw, chh, 18 * k, Math.max(1, k));
    gfx.color("#FFFFFF1A"); gfx.rect(cx + 18 * k, cy + 1.5 * k, cw - 36 * k, 2 * k, k);
    shadowText(TR("ui.game_menu"), cx, cy + 18 * k, 26 * k, "#FFFFFF", "center", cw);
    // world name · day · level in a small pill
    const day = TR("ui.day", Math.floor(g.time || 0) + 1);
    const info = (g.meta && g.meta.name ? g.meta.name + "  ·  " : "") + day + (creative ? "" : "  ·  " + TR("ui.level", g.player.level | 0));
    const fs = 13 * k, iw = Math.min(cw - 32 * k, gfx.textWidth(info, fs, "semibold") + 44 * k), ih = 26 * k, iy = cy + 56 * k, ix = (w - iw) / 2;
    gfx.color("#0B1222C0"); gfx.rect(ix, iy, iw, ih, ih / 2);
    gfx.color("#FFFFFF14"); gfx.rectLine(ix, iy, iw, ih, ih / 2, Math.max(1, k));
    gfx.icon(creative ? "auto_awesome" : "favorite", ix + 15 * k, iy + ih / 2, 14 * k, creative ? C.gold : "#FF6B6B");
    gfx.clip(ix + 26 * k, iy, iw - 32 * k, ih);
    gfx.color("#D6DEEA"); gfx.text(info, ix + 26 * k, iy + (ih - fs * 1.3) / 2, fs, "semibold", "center", iw - 38 * k);
    gfx.unclip();
    gfx.unalpha();
    let y = cy + headH;
    // (the key that opened the menu must not close it again in the same frame)
    if (this.btn("resume", TR("ui.back_to_game"), bx, y, bw, bh, k, dt, { primary: true, icon: "play_arrow", row: 0, e: this.enter(1) }) ||
      ((input.pressed("plus") || m.back()) && this.t > 0.3)) { this.app.resume(); return; }
    y += bh + gap;
    if (this.btn("settings", TR("ui.settings"), bx, y, half, bh, k, dt, { icon: "settings", row: 1, e: this.enter(2) })) this.go("settings");
    if (this.btn("help", TR("ui.controls"), bx + half + gap, y, half, bh, k, dt, { icon: "sports_esports", row: 1, e: this.enter(2) })) this.go("help");
    y += bh + gap;
    const modeName = TR(creative ? "ui.creative_mode" : "ui.survival_mode");
    if (this.btn("mode", `${TR("ui.game_mode")}: ${modeName}`, bx, y, half, bh, k, dt, { icon: creative ? "auto_awesome" : "favorite", row: 2, e: this.enter(3) })) g.toggleMode();
    if (this.btn("camera", TR("ui.camera") + ": " + TR("camera." + g.cameraMode), bx + half + gap, y, half, bh, k, dt, { icon: "videocam", row: 2, e: this.enter(3) })) g.cycleCamera();
    y += bh + gap;
    const photo = () => { if (hud) { hud.setPhoto(true); this.app.resume(); } };
    if (creative) {
      if (this.btn("time", `${TR("ui.time")}: ${TR("time." + g.dayPhase())}`, bx, y, half, bh, k, dt, { icon: "schedule", row: 3, e: this.enter(4) })) g.nextDayPhase();
      if (this.btn("photo", TR("pause.photo"), bx + half + gap, y, half, bh, k, dt, { icon: "photo_camera", row: 3, e: this.enter(4) })) { photo(); return; }
    } else if (this.btn("photo", TR("pause.photo"), bx, y, bw, bh, k, dt, { icon: "photo_camera", row: 3, e: this.enter(4) })) { photo(); return; }
    y += bh + gap;
    if (this.btn("quit", TR("ui.save_quit"), bx, y, bw, bh, k, dt, { icon: "save", row: 4, e: this.enter(5) })) { this.app.quitToTitle(); return; }
    this.rowNav();
  }

  dead(w, h, k, dt) {
    const m = this.menu, g = this.app.game;
    const e = this.enter(0);
    gfx.alpha(e);
    gfx.gradient(0, 0, w, h, "#7A0000A0", "#200000D8");
    this.vignette(w, h, 1);
    const hc = !!(g.meta && g.meta.hardcore);
    shadowText(TR(hc ? "ui.game_over" : "ui.you_died"), 0, h * 0.2, 50 * k, "#FFFFFF", "center", w);
    shadowText(g.deathMessage || "", 0, h * 0.2 + 66 * k, 18 * k, "#FFD0D0", "center", w, "semibold");
    if (g.mode !== "creative") {
      const sc = TR("ui.score", (g.player && g.player.score) | 0);
      shadowText(sc, 0, h * 0.2 + 96 * k, 16 * k, "#FFE45C", "center", w, "semibold");
    }
    gfx.unalpha();
    const bw = Math.min(w - 48 * k, 400 * k), bh = Math.max(40, 46 * k), bx = (w - bw) / 2, y = h * 0.48;
    // a short pause before the buttons work, so a held button does not respawn by accident
    const ready = this.enterT > 0.8;
    if (hc) {
      // Hardcore: the life is spent; look around the world in Creative, delete it, or leave
      shadowText(TR("ui.hardcore_dead"), 0, h * 0.2 + 122 * k, 14 * k, "#FFD0D0", "center", w, "sans");
      if (this.btn("spectate", TR("ui.spectate"), bx, y, bw, bh, k, dt, { primary: true, icon: "visibility", enabled: ready, e: this.enter(3) })) {
        g.respawn(); g.mode = "creative"; g.meta.mode = "creative"; g.player.flying = true; this.app.resume(); return;
      }
      if (this.btn("hcdel", TR("ui.delete_world"), bx, y + bh + 12 * k, bw, bh, k, dt, { danger: true, icon: "delete", enabled: ready, e: this.enter(4) })) {
        const id = g.meta.id, name = g.meta.name;
        ui.alert(TR("ui.delete_title"), TR("ui.delete_msg", name), [TR("ui.delete"), TR("ui.cancel")], (i) => {
          if (i === 0 && this.app.game === g) { this.app.quitToTitle(); deleteWorld(id); }
        });
        return;
      }
      if (this.btn("title", TR("ui.title_screen"), bx, y + (bh + 12 * k) * 2, bw, bh, k, dt, { icon: "home", enabled: ready, e: this.enter(5) })) this.app.quitToTitle();
      return;
    }
    if (this.btn("respawn", TR("ui.respawn"), bx, y, bw, bh, k, dt, { primary: true, icon: "refresh", enabled: ready, e: this.enter(3) })) { g.respawn(); this.app.resume(); return; }
    if (this.btn("title", TR("ui.title_screen"), bx, y + bh + 12 * k, bw, bh, k, dt, { icon: "home", enabled: ready, e: this.enter(4) })) this.app.quitToTitle();
  }

  loading(w, h, k) {
    const g = this.app.game, pr = clamp(g ? g.loadProgress || 0 : 0, 0, 1);
    this.drawBackground(w, h, 0.62);
    const lb = this.logo(w, h * 0.16, k, 520 * k);
    shadowText(TR("ui.loading"), 0, Math.max(lb + 40 * k, h * 0.46), 22 * k, "#FFFFFF", "center", w, "semibold");
    const bw = Math.min(w - 64 * k, 440 * k), bx = (w - bw) / 2, by = Math.max(lb + 84 * k, h * 0.46 + 44 * k), bh = 12 * k;
    gfx.color("#000000B0"); gfx.rect(bx - 2 * k, by - 2 * k, bw + 4 * k, bh + 4 * k, 3 * k);
    gfx.gradient(bx, by, bw, bh, "#1C2612", "#2A3818", false, 2 * k);
    gfx.gradient(bx, by, Math.max(bh, bw * pr), bh, "#C8FF70", "#5CB81C", false, 2 * k);
    gfx.color("#FFFFFF50"); gfx.rect(bx, by, Math.max(bh, bw * pr), 2 * k, k);
    shadowText(Math.floor(pr * 100) + "%", 0, by + 20 * k, 15 * k, "#FFFFFF", "center", w);
    gfx.color("#C4CCDA"); gfx.wrap(TR("tip." + (1 + (Math.floor(this.t / 6) % TIPS))), w * 0.18, by + 52 * k, w * 0.64, 15 * k, "sans", "center");
  }
}
