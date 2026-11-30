// Simple circuits: levers, buttons and pressure plates power the blocks right next to them (no wires). Powered lamps
// light up, TNT is lit, doors open (and close again when the power goes away) and pistons push one block.
// Changes are queued and evaluated on the next game tick (never recursively inside setBlock), a few dozen per tick.
import { blocks, B, DIR4, COLLIDE, isLiquid } from "./registry.js";
import { doorId } from "./updater.js";

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const HEIGHT = 128;
const PER_TICK = 48;
export const POWER = new Uint8Array(256);   // power sources that are on
const REL = new Uint8Array(256);            // 1 source (on or off), 2 consumer
for (const d of blocks) {
  if (d.power) POWER[d.id] = 1;
  if (d.circuit === "src") REL[d.id] = 1;
  else if (d.circuit || d.tnt) REL[d.id] = 2;
}
const pistonId = (f, ext) => (ext ? B.piston_on : B.piston) + f;
const isHead = id => id >= B.piston_head_0 && id <= B.piston_head_3;

export class Circuits {
  constructor(game) {
    this.game = game;
    this.queue = new Map();   // "x,y,z" -> [x, y, z, edge]; edge: a power source next to it changed
  }

  // world.setBlock -> updater.onChanged -> here
  changed(x, y, z, old, id) {
    const ro = REL[old] || 0, rn = REL[id] || 0;
    if (!ro && !rn) return;
    // doors follow only real power changes (placing an unpowered lever next to an open door leaves it open)
    const edge = (POWER[old] | 0) !== (POWER[id] | 0);
    this.push(x, y, z, false);
    for (const [dx, dy, dz] of N6) this.push(x + dx, y + dy, z + dz, edge);
  }
  push(x, y, z, edge) {
    if (y < 0 || y >= HEIGHT) return;
    const k = `${x},${y},${z}`, q = this.queue.get(k);
    if (q) { if (edge) q[3] = true; return; }
    if (this.queue.size > 4096) return;
    this.queue.set(k, [x, y, z, edge]);
  }

  powered(x, y, z) {
    const w = this.game.world;
    for (const [dx, dy, dz] of N6) if (POWER[w.getBlock(x + dx, y + dy, z + dz)]) return true;
    return false;
  }

  // Player Use on a lever / button
  use(t) {
    const g = this.game, w = g.world, d = blocks[t.id];
    const at = { x: t.x + 0.5, y: t.y + 0.3, z: t.z + 0.5, volume: 0.6 };
    if (d.lever) {
      w.setBlock(t.x, t.y, t.z, t.id === B.lever ? B.lever_on : B.lever);
      g.sound.play("click", at);
    } else if (d.button && t.id === B.button) {
      w.setBlock(t.x, t.y, t.z, B.button_on);   // the scheduled update (pulse) releases it
      g.sound.play("click", at);
    }
    g.renderer.hand.swing();
  }

  // scheduled update of a pressed button / plate (updater.update)
  pulse(x, y, z, id) {
    const w = this.game.world;
    if (id === B.button_on) w.setBlock(x, y, z, B.button);
    else if (id === B.pressure_plate_on) {
      if (this.occupied(x, y, z)) w.updater.schedule(x, y, z, blocks[id].pulse);
      else w.setBlock(x, y, z, B.pressure_plate);
    }
  }
  occupied(x, y, z) {
    const g = this.game, p = g.player;
    const on = e => Math.floor(e.pos.x) === x && Math.floor(e.pos.z) === z && Math.floor(e.pos.y + 0.01) === y;
    if (!p.dead && !p.flying && on(p)) return true;
    for (const e of g.entities.list) if (!e.dead && e.def && e.hw && on(e)) return true;
    return false;
  }
  press(e) {
    const w = this.game.world;
    const x = Math.floor(e.pos.x), y = Math.floor(e.pos.y + 0.01), z = Math.floor(e.pos.z);
    if (w.getBlock(x, y, z) === B.pressure_plate) {
      w.setBlock(x, y, z, B.pressure_plate_on);
      this.game.sound.play("click", { x: x + 0.5, y: y + 0.1, z: z + 0.5, volume: 0.5 });
    }
  }

  tick() {
    const g = this.game, p = g.player;
    if (!p.dead && !p.flying) this.press(p);
    for (const e of g.entities.list) if (!e.dead && e.def && e.hw && e.onGround) this.press(e);
    if (!this.queue.size) return;
    let n = 0;
    for (const [k, q] of this.queue) {
      this.queue.delete(k);
      if (this.game.world.isLoaded(q[0], q[2])) this.evaluate(q[0], q[1], q[2], q[3]);
      if (++n >= PER_TICK) break;
    }
  }

  evaluate(x, y, z, edge) {
    const g = this.game, w = g.world, id = w.getBlock(x, y, z), d = blocks[id];
    if (!d) return;
    if (d.circuit === "lamp") {
      const want = this.powered(x, y, z) ? B.circuit_lamp_on : B.circuit_lamp;
      if (want !== id) w.setBlock(x, y, z, want);
    } else if (d.tnt) {
      if (this.powered(x, y, z)) {
        w.setBlock(x, y, z, B.air);
        g.entities.spawnTNT(x + 0.5, y, z + 0.5, d.tnt.fuse || 4, id);
        g.sound.play("ignite", { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      }
    } else if (d.door && edge) {
      const ly = d.door.half ? y - 1 : y;
      const lo = blocks[w.getBlock(x, ly, z)].door, up = blocks[w.getBlock(x, ly + 1, z)].door;
      if (!lo || !up || lo.half !== 0 || up.half !== 1) return;
      const open = this.powered(x, ly, z) || this.powered(x, ly + 1, z);
      if (open === !!lo.open) return;
      w.setBlock(x, ly, z, doorId(0, lo.facing, open));
      w.setBlock(x, ly + 1, z, doorId(1, lo.facing, open));
      g.sound.play(open ? "door_open" : "door_close", { x: x + 0.5, y: ly + 1, z: z + 0.5 });
    } else if (d.piston) {
      this.piston(x, y, z, id, d);
    } else if (isHead(id)) {
      // a head whose extended body is gone disappears (no drop: the body already dropped the piston)
      const f = d.headFacing, [dx, dz] = DIR4[f];
      if (w.getBlock(x - dx, y, z - dz) !== pistonId(f, true)) w.setBlock(x, y, z, B.air);
    }
  }

  piston(x, y, z, id, d) {
    const g = this.game, w = g.world, f = d.facing, [dx, dz] = DIR4[f];
    const fx = x + dx, fz = z + dz;
    const front = w.getBlock(fx, y, fz);
    const want = this.powered(x, y, z);
    const at = { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: 0.7 };
    if (d.piston.ext) {
      const hasHead = front === B.piston_head_0 + f;
      if (!want || !hasHead) {
        if (hasHead) w.setBlock(fx, y, fz, B.air);
        w.setBlock(x, y, z, pistonId(f, false));
        g.sound.play("place:stone", at);
      }
      return;
    }
    if (!want || !w.isLoaded(fx, fz)) return;
    if (front === B.air || (blocks[front].replaceable && !isLiquid(front))) {
      if (front !== B.air) w.updater.breakNaturally(fx, y, fz, front);
    } else if (pushable(front)) {
      const bx = fx + dx, bz = fz + dz;
      if (!w.isLoaded(bx, bz)) return;
      const beyond = w.getBlock(bx, y, bz);
      if (!(beyond === B.air || (blocks[beyond].replaceable && !isLiquid(beyond)) || isLiquid(beyond))) return;
      if (w.blockEntities.has(w.key(fx, y, fz))) return;
      // move first, then put the head into the old cell: the block exists exactly once at any time
      if (!w.setBlock(bx, y, bz, front)) return;
    } else if (!isLiquid(front)) return;
    w.setBlock(fx, y, fz, B.piston_head_0 + f);
    w.setBlock(x, y, z, pistonId(f, true));
    g.sound.play("place:stone", at);
  }
}

// Full, ordinary blocks only: no containers, liquids, unbreakable blocks, portals, pistons or plants.
function pushable(id) {
  const d = blocks[id];
  if (!d || !COLLIDE[id] || d.model !== "cube" || d.use || d.piston || d.portal !== undefined) return false;
  if (!(d.hardness < 20) || id === B.obsidian || id === B.bedrock) return false;
  return true;
}
