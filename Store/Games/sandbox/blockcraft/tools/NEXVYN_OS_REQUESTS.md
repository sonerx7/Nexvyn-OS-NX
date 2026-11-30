# BlockCraft → Nexvyn OS: requested engine features

What BlockCraft needs from the OS (SnxOS) that a script app cannot do itself. Each item lists the problem seen on
the console, the proposed API (additive, behind a new SDK version so older apps are unaffected) and where it lives in
the OS source. Proposed target: **Nexvyn OS 1.4.2 / SDK 1.17**. BlockCraft feature-detects every item and keeps its
current fallback on older systems.

## 1. Sun shadow map for voxel worlds (highest value)

**Problem.** `g3d.voxels` draws chunks with its own shader (`kVoxFS` / `kWaterFS` in `source/core/g3d_gl.cpp`, the
LINEAR_OUT builds in `nexgfx/backend_gles3.inl`). The pbr renderer's sun shadow map (`g3d.shadows`) only covers meshes
and models, so terrain never receives or casts real shadows. BlockCraft fakes ground shadows with thousands of JS ray
casts (`src/shadows.js`): costly on the console, only top faces, half-block precision.

**Proposal.**
- Voxel chunks cast into the existing sun shadow map: in the pbr shadow pass, also draw the opaque and cutout voxel
  passes (depth only; cutout uses the atlas alpha test). Reuse the cascade/fit and texel snapping of mesh shadows.
- Voxel fragment shaders (`kVoxFS`, cutout variant, and `kWaterFS` for the surface) sample the shadow map with the
  same PCF filter as pbr meshes and scale only the sky/sun term: `c = max(skyTint * curve(sky) * daylight * mix(shadowDim, 1, lit), blockLight)`.
  Block light (torches) stays unshadowed.
- Optional sun-facing term: multiply the face shade by `0.75 + 0.25 * max(dot(n, sunDir), 0)` so sun-facing walls are
  brighter than the side away from the sun (today the face shade is fixed per axis).
- API: `world.environment({ shadows: true, shadowStrength: 0..1 })` (default off), using the app's `g3d.shadows({quality, distance})`
  settings; `g3d.caps().voxelShadows` reports support. Works on the pbr renderer; on basic it is ignored.
- Budget: one extra depth pass of the visible opaque chunks inside `distance` (default 32 m); medium quality 2048 px.

BlockCraft change after the OS update: when `g3d.caps().voxelShadows` is true, turn off `src/shadows.js` and pass
`shadows: true` to `world.environment`.

## 2. Chunk post-processing on the generator threads

**Problem.** Fresh chunks are decorated on the JS main thread (`game.js decorateStep`): cave carving (`caves.js`),
the settle pass (floating specks, sand over voids, liquid walls), surface details and villages. On the console each
step costs 40-70 ms → short stalls while exploring.

**Proposal (in `source/core/voxel_gen.cpp` / `voxel.cpp`).**
- Generator options for the native terrain generator:
  - `settle: true` — after carving: remove 1-block floating specks in caves, sandstone under sand over voids, remove
    plants without soil, seal liquids next to cave air (the exact rules are in `src/caves.js` `settleChunk`).
  - `caves: { mouths: true, ravines: 0.036 }` — the extra cave mouths and ravines BlockCraft adds today.
  - `decor: { flowerFields, extraTrees, bushes, boulders, ponds }` — the surface details from `game.js surfaceDecor`.
  - All deterministic from `seed` and chunk position (the app regenerates unmodified chunks).
- Or, more general: **`world.decorator(fn)` on a worker**: a JS worker context (no game state, only `get/set` on the
  chunk bytes and the seed) run by the generator thread before meshing. More flexible, more work.

## 3. Smaller items

| Item | Problem | Proposal |
|---|---|---|
| Sound decode | `audio.play` decodes an ogg on the main thread the first time (0.3-0.6 s on long files) | decode in the background (`audio.preload(path)` → Promise/callback) or stream long sounds |
| Sound control | no volume/pitch change on a playing channel | `audio.volume(ch, v)`, `audio.pitch(ch, p)`; positional pan `audio.pan(ch, -1..1)` |
| App lang cache | `i18n::loadBundle` keeps an app's lang tables for the whole OS session, so new keys of an updated app show as raw keys until reboot | reload the bundle's tables when the app's version or the lang file mtime changes |
| Voxel light for entities | `world.light()` reads the last mesh; dynamic lights (g3d.addLight) do not reach the voxel shader | let `world.environment` take up to 8 point lights for the voxel shader (held torch light on terrain) |
| Startup | ~600 KB of JS compiled on first launch (several seconds) | persist the QuickJS bytecode cache per app version (if not already), or allow a precompiled `.qbc` in the bundle |
| GPU shader warm-up | first pbr/LINEAR_OUT frame compiles shaders (long stall in the emulator) | `g3d.warmup()` to compile all programs during a loading screen |

## 4. Order

1 (voxel shadows) → 2 (native settle/decor) → sound preload/volume → lang cache reload → the rest.
