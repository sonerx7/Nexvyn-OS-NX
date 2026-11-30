// Settings: graphics profiles and the validation of saved settings.

// Video settings (BlockCraft 1.2). main.js merges them into its DEFAULTS.
export const VIDEO_DEFAULTS = {
  hdr: true,            // pbr renderer: HDR, tone mapping, bloom (falls back to the basic renderer when unavailable)
  bloom: 0.55,          // 0..1
  tonemap: 0,           // 0 ACES (cinematic), 1 filmic, 2 none
  autoExposure: true,   // eye adaptation
  brightness: 0.5,      // 0 moody .. 1 bright
  godRays: 0,           // 0 off, 1 normal, 2 high
  lavaGlow: true,
  lensFlare: true,
  vignette: true,
  particles: 1,         // 0 few, 1 normal, 2 many
  msaa: 0,              // 0, 2, 4
  skyClouds: true,      // soft painted cloud sky (a panorama drawn behind the world)
  shadows: 0,           // sun shadows on the ground (fx.js): 0 off, 1 normal (24 blocks), 2 far (36 blocks)
  texturePack: "default",
  ambience: 0.7,
  shadowTint: true,     // shadows lit by blue sky light instead of black
  atmosphere: true,     // aerial perspective haze near the horizon
  perfV: 3,             // settings migration stamp: 2 = moved once to the Switch-optimized profile (1.2.3)
  sunRays: false,        // screen-space sun rays streaking past trees and hills when looking towards the sun
  fogDist: 1,           // fog distance multiplier (0.6 near .. 1.6 far)
  waterClarity: 0.5,    // 0 murky .. 1 crystal clear
  filmGrain: false,     // subtle animated film grain
  colorGrade: 0,        // 0 none, 1 warm, 2 cool, 3 cinematic (teal and orange), 4 dreamy
  entityDist: 64,       // how far mobs and items are drawn (blocks)
  weatherFx: true,      // rain and snow particles        // ambient soundscape volume (birds, wind, caves), times the master volume
  dynLights: true,      // torches, lava and fire light mobs, items and the hand (pbr point lights)
};

// Graphics profiles: 0 fast, 1 balanced, 2 fancy, 3 ultra, 4 cinematic. Choosing one sets every value below.
export const PROFILES = [
  { renderDistance: 3, sunRays: false, fogDist: 0.9, waterClarity: 0.4, filmGrain: false, colorGrade: 0, entityDist: 40, shadows: 0, dynLights: false, skyClouds: false, clouds: false, waving: false, hdr: false, bloom: 0, godRays: 0, lavaGlow: false, lensFlare: false, autoExposure: false, vignette: false, particles: 0, msaa: 0 },
  { renderDistance: 4, sunRays: false, fogDist: 1, waterClarity: 0.5, filmGrain: false, colorGrade: 0, entityDist: 48, shadows: 0, dynLights: false, skyClouds: true, clouds: false, waving: true, hdr: false, bloom: 0, godRays: 0, lavaGlow: true, lensFlare: true, autoExposure: false, vignette: true, particles: 1, msaa: 0 },   // Switch: 60 fps
  { renderDistance: 4, sunRays: false, fogDist: 1.1, waterClarity: 0.55, filmGrain: false, colorGrade: 0, entityDist: 64, shadows: 0, dynLights: true, skyClouds: true, clouds: false, waving: true, hdr: true, bloom: 0.55, godRays: 0, lavaGlow: true, lensFlare: true, autoExposure: true, vignette: true, particles: 1, msaa: 0 },
  { renderDistance: 6, sunRays: false, fogDist: 1.25, waterClarity: 0.6, filmGrain: false, colorGrade: 3, entityDist: 80, shadows: 2, dynLights: true, skyClouds: true, clouds: false, waving: true, hdr: true, bloom: 0.7, godRays: 0, lavaGlow: true, lensFlare: true, autoExposure: true, vignette: true, particles: 2, msaa: 2 },
  { renderDistance: 8, sunRays: false, fogDist: 1.4, waterClarity: 0.7, filmGrain: true, colorGrade: 3, entityDist: 96, shadows: 2, dynLights: true, skyClouds: true, clouds: false, waving: true, hdr: true, bloom: 0.85, godRays: 0, lavaGlow: true, lensFlare: true, autoExposure: true, vignette: true, particles: 2, msaa: 4 },
];
export function applyProfile(s, preset) {
  s.graphics = preset;
  Object.assign(s, PROFILES[preset] || PROFILES[2]);
}

const LIMITS = {
  renderDistance: [3, 10], graphics: [0, 4], fov: [50, 110], sensitivity: [0.1, 3], volume: [0, 1], uiScale: [0, 3],
  bloom: [0, 1], tonemap: [0, 2], shadows: [0, 2], ambience: [0, 1], perfV: [0, 9], fogDist: [0.6, 1.6], waterClarity: [0, 1], colorGrade: [0, 4], entityDist: [24, 128], brightness: [0, 1], godRays: [0, 2], particles: [0, 2], msaa: [0, 4],
};
const INTEGER = new Set(["renderDistance", "graphics", "tonemap", "godRays", "particles", "msaa", "shadows", "colorGrade", "entityDist", "perfV"]);
// numeric settings other modules add (main.js touch controls): [min, max, integer]
export function addLimits(more) {
  for (const k of Object.keys(more)) { LIMITS[k] = [more[k][0], more[k][1]]; if (more[k][2]) INTEGER.add(k); }
}

// Persisted settings are untrusted input: never forward NaN/Infinity or arbitrary radii to native streaming.
export function normalizeSettings(saved, defaults) {
  const result = { ...defaults };
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return result;
  for (const key of Object.keys(defaults)) {
    const v = saved[key];
    if (LIMITS[key]) {
      if (typeof v === "number" && Number.isFinite(v)) {
        result[key] = Math.max(LIMITS[key][0], Math.min(LIMITS[key][1], v));
        if (INTEGER.has(key)) result[key] = Math.round(result[key]);
      }
    } else if (typeof v === "boolean" || typeof v === "string") result[key] = typeof v === typeof defaults[key] ? v : result[key];
  }
  if (result.msaa !== 0 && result.msaa !== 2 && result.msaa !== 4) result.msaa = 0;
  // Existing installations predate graphics profiles. Migrate once to the
  // balanced budget; a subsequently selected custom profile remains intact.
  if ('graphics' in defaults && typeof saved.graphics !== 'number') {
    result.graphics=1;result.renderDistance=Math.min(result.renderDistance,4);result.clouds=false;
  }
  // Settings saved before 1.2 have no video settings yet: give them the values of their old profile
  // (old profiles 0..2 are fast, balanced, fancy).
  if (typeof saved.godRays !== "number" && 'godRays' in defaults) {
    const keep = { renderDistance: result.renderDistance, clouds: result.clouds, waving: result.waving };
    applyProfile(result, result.graphics);
    Object.assign(result, keep);
  }
  // 1.2.3: everyone starts once on the Switch-optimized profile (60 fps, no stalls); later choices are kept
  if ('perfV' in defaults && saved.perfV !== 3) {
    const keep = { fov: result.fov, brightness: result.brightness, texturePack: result.texturePack };
    applyProfile(result, 1);
    Object.assign(result, keep);
    result.perfV = 3;
  }
  return result;
}
