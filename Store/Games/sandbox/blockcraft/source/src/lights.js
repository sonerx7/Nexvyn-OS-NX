// Dynamic lights (BlockCraft 1.2, NexGFX pbr renderer): torches, lava, fire, lamps and lit furnaces near the player
// become real point lights (g3d.addLight), so mobs, dropped items and the hand are lit warmly by them at night and in
// caves; a torch, lava bucket or lamp in the hand carries its own light. The voxel world keeps its own block light
// (the pbr lights do not reach the voxel shader). Found by a small scan around the player spread over frames.
import { B, I, isLava } from "./registry.js";

const MAX = 10;                 // lights used (the renderer allows 16; each object takes the 8 strongest near it)
const BOX = 9, BOXY = 5;        // scan half sizes (blocks)

const KIND = new Uint8Array(256);   // 1 torch, 2 lava, 3 fire, 4 lamp, 5 furnace
KIND[B.torch] = 1;
for (let a = 0; a < 4; a++) KIND[B[`wall_torch_${a}`]] = 1;
for (let i = 0; i < 256; i++) if (isLava(i)) KIND[i] = 2;
KIND[B.fire] = 3;
if (B.lamp !== undefined) KIND[B.lamp] = 4;
for (let f = 0; f < 4; f++) { const id = B.furnace_lit + f; if (id) KIND[id] = 5; }
const LOOK = [null,
  { color: "#FFB45A", intensity: 5, range: 9 },
  { color: "#FF6A1C", intensity: 7, range: 11 },
  { color: "#FF8A30", intensity: 6, range: 9 },
  { color: "#FFE6B0", intensity: 6, range: 10 },
  { color: "#FF9A40", intensity: 4, range: 7 },
];

export class DynamicLights {
  constructor(r) {
    this.r = r;
    this.ids = [];          // g3d light ids in use
    this.found = [];        // [x, y, z, kind] from the last finished scan
    this.scan = null;
    this.wait = 0;
    this.on = false;
    this.flick = 0;
  }

  dispose() {
    try { for (const id of this.ids) g3d.removeLight(id); } catch (e) { /* renderer gone */ }
    this.ids.length = 0;
    this.on = false;
  }

  update(dt, cam, settings) {
    const want = !!settings.dynLights && this.r.pbr && typeof g3d.addLight === "function";
    if (!want) { if (this.ids.length) this.dispose(); return; }
    this.on = true;
    const v = this.r.game.world.v;
    if (!this.scan) {
      this.wait -= dt;
      if (this.wait <= 0) this.scan = { x0: Math.floor(cam.x) - BOX, y0: Math.floor(cam.y) - BOXY, z0: Math.floor(cam.z) - BOX, i: 0, list: [] };
    }
    if (this.scan) {
      const s = this.scan, side = BOX * 2 + 1, hy = BOXY * 2 + 1, total = side * side * hy;
      for (let n = 0; n < 900 && s.i < total; n++) {
        const i = s.i++;
        const x = s.x0 + (i % side), z = s.z0 + (((i / side) | 0) % side), y = s.y0 + ((i / (side * side)) | 0);
        const id = v.get(x, y, z);
        if (id > 0 && KIND[id]) {
          // lava lakes: only surface cells, and not every one of them
          if (KIND[id] === 2 && (v.get(x, y + 1, z) !== 0 || ((x + z) & 1))) continue;
          const d = (x + 0.5 - cam.x) ** 2 + (y + 0.5 - cam.y) ** 2 + (z + 0.5 - cam.z) ** 2;
          s.list.push([x + 0.5, y + 0.7, z + 0.5, KIND[id], d]);
        }
      }
      if (s.i >= total) {
        s.list.sort((a, b) => a[4] - b[4]);
        this.found = s.list.slice(0, MAX - 1);
        this.scan = null;
        this.wait = 0.4;
      }
    }
    // the light list: what is in the hand first, then the nearest blocks
    const g = this.r.game, p = g.player, held = g.inventory.held;
    const hid = held ? held.id : -1;
    const want2 = [];
    if (hid === B.torch || hid === I.lava_bucket || (B.lamp !== undefined && hid === B.lamp)) {
      const cp = Math.cos(p.yaw), sp = Math.sin(p.yaw);
      want2.push([p.pos.x - sp * 0.4 + cp * 0.35, p.eyeY - 0.3, p.pos.z - cp * 0.4 - sp * 0.35, hid === I.lava_bucket ? 2 : hid === B.torch ? 1 : 4]);
    }
    for (const f of this.found) { if (want2.length >= MAX) break; want2.push(f); }
    this.flick += dt;
    try {
      while (this.ids.length < want2.length) this.ids.push(g3d.addLight({ type: "point", x: 0, y: -999, z: 0, intensity: 0, range: 1 }));
      while (this.ids.length > want2.length) g3d.removeLight(this.ids.pop());
      for (let k = 0; k < want2.length; k++) {
        const [x, y, z, kind] = want2[k], L = LOOK[kind];
        // torches and fire flicker a little
        const fl = kind === 1 || kind === 3 ? 0.88 + 0.12 * Math.sin(this.flick * 9 + k * 1.7) * Math.sin(this.flick * 4.3 + k) : 1;
        g3d.updateLight(this.ids[k], { x, y, z, color: L.color, intensity: L.intensity * fl, range: L.range });
      }
    } catch (e) { this.dispose(); }
  }
}
