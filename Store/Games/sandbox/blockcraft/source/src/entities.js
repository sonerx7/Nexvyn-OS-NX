// Entities: dropped items, arrows, primed TNT, explosions, spore clouds + the manager; drawing goes through
// render.js (each entity has draw(r)).
import { blocks, B, I, isLiquid, maxStack } from "./registry.js";
import { moveBox, liquidContact, rayBox, raycastBlocks } from "./physics.js";
import { stack, canStack } from "./inventory.js";

let nextId = 1;
const MAX_EXPLOSIONS_PER_FRAME = 1, MAX_PRIMED_TNT = 24, MAX_ENTITIES = 500;

// Blast resistance (Minecraft's explosion model): every block a ray passes takes (resistance + 0.3) * 0.3 from it.
// Liquids absorb blasts, obsidian and bedrock stop them.
const RESIST = new Float32Array(256);
for (const d of blocks) {
  RESIST[d.id] = d.resistance !== undefined ? d.resistance : d.hardness === Infinity ? 3600000 : d.hardness >= 50 ? 1200 : d.hardness * 2.5;
  if (d.liquid) RESIST[d.id] = 100;
}
// unit directions to the surface cells of a 10 x 10 x 10 cube (488 rays, as Minecraft's 16^3 grid but cheaper)
const RAYS = [];
for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) for (let k = 0; k < 10; k++) {
  if (i !== 0 && i !== 9 && j !== 0 && j !== 9 && k !== 0 && k !== 9) continue;
  const x = i / 9 * 2 - 1, y = j / 9 * 2 - 1, z = k / 9 * 2 - 1, l = Math.hypot(x, y, z);
  RAYS.push(x / l, y / l, z / l);
}
// a denser set (16^3 surface, 1352 rays) for the big charges, whose craters would show gaps between 488 rays
const RAYS_BIG = [];
for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let k = 0; k < 16; k++) {
  if (i !== 0 && i !== 15 && j !== 0 && j !== 15 && k !== 0 && k !== 15) continue;
  const x = i / 15 * 2 - 1, y = j / 15 * 2 - 1, z = k / 15 * 2 - 1, l = Math.hypot(x, y, z);
  RAYS_BIG.push(x / l, y / l, z / l);
}
// blocks one blast breaks in its own frame; the rest of a big crater is cleared over the next frames
const BLAST_BLOCKS_PER_FRAME = 450;
const TNT_DEFAULT = { power: 4, fuse: 4, kind: 0 };
const tntSpec = id => (blocks[id] && typeof blocks[id].tnt === "object" ? blocks[id].tnt : TNT_DEFAULT);
// flash colour of a lit charge per kind (0 TNT, 1 Mega, 2 Plasma)
const TNT_FLASH = ["#FFFFFF", "#FFD27A", "#A8E4FF"];

export class Entity {
  constructor(game, x, y, z) {
    this.id = nextId++;
    this.game = game;
    this.pos = { x, y, z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.hw = 0.25; this.h = 0.5;
    this.yaw = 0;
    this.onGround = false; this.collidedH = false;
    this.dead = false;
    this.age = 0;
    this.solidBody = false;
  }
  update() {}
  draw() {}
  remove() { this.dead = true; }
  distTo(p) { return Math.hypot(this.pos.x - p.x, this.pos.y - p.y, this.pos.z - p.z); }
}

// ---------------------------------------------------------------- items
export class ItemEntity extends Entity {
  constructor(game, x, y, z, s, vel) {
    super(game, x, y, z);
    this.stack = s;
    this.hw = 0.125; this.h = 0.25;
    this.pickupDelay = 0.5;
    this.phase = Math.random() * Math.PI * 2;
    if (vel) Object.assign(this.vel, vel);
    else { this.vel.x = (Math.random() - 0.5) * 2.5; this.vel.y = 2 + Math.random() * 1.5; this.vel.z = (Math.random() - 0.5) * 2.5; }
  }
  update(dt) {
    const g = this.game;
    this.age += dt;
    if (this.age > 300) { this.remove(); return; }
    this.pickupDelay -= dt;
    const liq = liquidContact(g.world, this);
    const inFire = g.world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.1), Math.floor(this.pos.z)) === B.fire;
    if (liq.lava || inFire) {
      g.sound.play("fizz", { x: this.pos.x, y: this.pos.y, z: this.pos.z, volume: 0.6 });
      g.renderer.particles.smoke(this.pos.x, this.pos.y + 0.2, this.pos.z, 4);
      this.remove();
      return;
    }
    if (liq.water) { this.vel.y += (3 - this.vel.y) * Math.min(1, dt * 3); this.vel.x *= Math.exp(-dt * 2); this.vel.z *= Math.exp(-dt * 2); }
    else this.vel.y -= 16 * dt;
    this.vel.y = Math.max(this.vel.y, -40);
    if (Math.abs(this.vel.x) + Math.abs(this.vel.y) + Math.abs(this.vel.z) > 0.01 || !this.onGround) moveBox(g.world, this, this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);
    const fr = this.onGround ? 8 : 0.4;
    this.vel.x *= Math.exp(-fr * dt); this.vel.z *= Math.exp(-fr * dt);
    if ((this.id + Math.floor(this.age * 4)) % 8 === 0) {
      for (const o of g.entities.list) {
        if (o === this || o.dead || !(o instanceof ItemEntity) || !canStack(o.stack, this.stack)) continue;
        if (Math.abs(o.pos.x - this.pos.x) > 0.7 || Math.abs(o.pos.y - this.pos.y) > 0.7 || Math.abs(o.pos.z - this.pos.z) > 0.7) continue;
        const room = maxStack(this.stack.id) - this.stack.count;
        if (room <= 0) break;
        const n = Math.min(room, o.stack.count);
        this.stack.count += n; o.stack.count -= n;
        this.age = Math.min(this.age, o.age);
        if (o.stack.count <= 0) o.remove();
      }
    }
    const p = g.player;
    if (!p.dead && this.pickupDelay <= 0) {
      const dx = p.pos.x - this.pos.x, dy = (p.pos.y + 0.8) - this.pos.y, dz = p.pos.z - this.pos.z;
      if (dx * dx + dy * dy + dz * dz < 1.5 * 1.5) {
        const left = g.inventory.add(this.stack);
        if (left < this.stack.count) g.sound.play("pop", { volume: 0.5 });
        this.stack.count = left;
        if (left <= 0) { this.remove(); return; }
      }
    }
  }
  draw(r) {
    const y = this.pos.y + 0.12 + Math.sin(this.age * 2.5 + this.phase) * 0.06;
    const n = this.stack.count > 32 ? 3 : this.stack.count > 1 ? 2 : 1;
    for (let k = 0; k < n; k++) r.drawItem(this.stack.id, this.pos.x + k * 0.06, y + k * 0.05, this.pos.z + k * 0.04, this.age * 1.4 + this.phase, 0, 0.25);
  }
}

// ---------------------------------------------------------------- arrows
export class Arrow extends Entity {
  constructor(game, x, y, z, vx, vy, vz, shooter) {
    super(game, x, y, z);
    this.vel.x = vx; this.vel.y = vy; this.vel.z = vz;
    this.hw = 0.1; this.h = 0.1;
    this.shooter = shooter;
    this.stuck = false;
    this.crit = false;
    this.pickup = false;
    this.ryaw = Math.atan2(vx, vz); this.rpitch = 0;
  }
  update(dt) {
    const g = this.game, p = g.player;
    this.age += dt;
    if (this.stuck) {
      if (this.age > 60) this.remove();
      if (this.pickup && !p.dead && Math.hypot(p.pos.x - this.pos.x, p.pos.y + 0.9 - this.pos.y, p.pos.z - this.pos.z) < 1.5) {
        if (g.inventory.add(stack(I.arrow, 1)) === 0) { g.sound.play("pop", { volume: 0.5 }); this.remove(); }
      }
      return;
    }
    if (this.age > 20) { this.remove(); return; }
    const sp = Math.hypot(this.vel.x, this.vel.y, this.vel.z);
    const step = sp * dt;
    const dx = this.vel.x / sp, dy = this.vel.y / sp, dz = this.vel.z / sp;
    let best = null, bestT = Infinity;
    const test = (e, grow) => {
      const t = rayBox(this.pos.x, this.pos.y, this.pos.z, dx, dy, dz,
        e.pos.x - e.hw - grow, e.pos.y - grow, e.pos.z - e.hw - grow, e.pos.x + e.hw + grow, e.pos.y + e.h + grow, e.pos.z + e.hw + grow);
      if (t >= 0 && t <= step && t < bestT) { bestT = t; best = e; }
    };
    if (!p.dead && (this.shooter !== p || this.age > 0.4)) test(p, 0.1);
    for (const e of g.entities.list) {
      if (e === this || e.dead || !e.hurt || !e.hittable || e === this.shooter) continue;
      test(e, 0.05);
    }
    if (best) {
      let dmg = Math.max(1, Math.ceil(sp / 10));
      if (this.crit) dmg += (Math.random() * (dmg / 2 + 2)) | 0;
      if (best === p) p.damage(dmg, this.shooter && this.shooter.type === "skeleton" ? "skeleton" : "arrow", this);
      else best.hurt(dmg, { x: this.pos.x - dx, y: this.pos.y, z: this.pos.z - dz }, 0.6, this.shooter === p ? "player" : "arrow");
      g.sound.play("arrow_hit", { x: this.pos.x, y: this.pos.y, z: this.pos.z });
      this.remove();
      return;
    }
    if (this.crit && Math.random() < dt * 40) g.renderer.particles.crit(this.pos.x, this.pos.y, this.pos.z, 1);
    const hit = raycastBlocks(g.world, this.pos.x, this.pos.y, this.pos.z, dx, dy, dz, step);
    if (hit && blocks[hit.id].collide) {
      this.pos.x += dx * hit.dist; this.pos.y += dy * hit.dist; this.pos.z += dz * hit.dist;
      this.stuck = true; this.age = 0;
      g.sound.play("arrow_hit", { x: this.pos.x, y: this.pos.y, z: this.pos.z, volume: 0.7 });
    } else {
      this.pos.x += this.vel.x * dt; this.pos.y += this.vel.y * dt; this.pos.z += this.vel.z * dt;
      this.vel.y -= 20 * dt;
      const drag = Math.exp(-0.2 * dt);
      this.vel.x *= drag; this.vel.y *= drag; this.vel.z *= drag;
      this.ryaw = Math.atan2(this.vel.x, this.vel.z);
      this.rpitch = -Math.atan2(this.vel.y, Math.hypot(this.vel.x, this.vel.z));
    }
  }
  draw(r) { r.drawArrow(this.pos.x, this.pos.y, this.pos.z, this.ryaw, this.rpitch); }
}

// ---------------------------------------------------------------- falling sand and gravel
// As in Minecraft a block without support turns into an entity that falls and lands as a block again (or drops as an
// item when it lands somewhere it cannot be placed).
export class FallingBlock extends Entity {
  constructor(game, x, y, z, id) {
    super(game, x + 0.5, y, z + 0.5);
    this.block = id;
    this.hw = 0.49; this.h = 0.98;
  }
  update(dt) {
    const g = this.game;
    this.age += dt;
    this.vel.y = Math.max(this.vel.y - 32 * dt, -40);
    moveBox(g.world, this, 0, this.vel.y * dt, 0);
    if (!this.onGround && this.age < 15 && this.pos.y > 0) return;
    const x = Math.floor(this.pos.x), y = Math.floor(this.pos.y + 0.3), z = Math.floor(this.pos.z);
    const w = g.world, cur = w.getBlock(x, y, z), d = blocks[cur];
    this.remove();
    if (cur === 0 || isLiquid(cur) || (d && !d.collide && (d.replaceable || d.needsSupport))) {
      if (cur && !isLiquid(cur)) g.spawnBlockDrops(x, y, z, cur);
      w.setBlock(x, y, z, this.block);
      g.sound.play(`place:${blocks[this.block].sound}`, { x: x + 0.5, y: y + 0.5, z: z + 0.5, volume: 0.8 });
    } else g.entities.spawnItem(this.pos.x, this.pos.y + 0.3, this.pos.z, stack(this.block, 1));
  }
  draw(r) { r.drawBlockCube(this.block, this.pos.x, this.pos.y + 0.49, this.pos.z, 0.98); }
}

// ---------------------------------------------------------------- TNT
export class PrimedTNT extends Entity {
  constructor(game, x, y, z, fuse, block = B.tnt) {
    super(game, x, y, z);
    this.hw = 0.49; this.h = 0.98;
    this.fuse = fuse;
    this.block = block;
    this.spec = tntSpec(block);
    this.vel.y = 3;
    const a = Math.random() * Math.PI * 2;
    this.vel.x = Math.cos(a) * 0.4; this.vel.z = Math.sin(a) * 0.4;
    game.sound.play("fuse", { x, y, z });
  }
  update(dt) {
    const g = this.game;
    this.fuse -= dt;
    this.vel.y -= 25 * dt;
    moveBox(g.world, this, this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);
    if (this.onGround) { this.vel.x *= Math.exp(-6 * dt); this.vel.z *= Math.exp(-6 * dt); }
    if (this.fuse <= 0) {
      // one explosion per frame: a chain of TNT goes off over several frames instead of all at once
      if (g.entities.explosions >= MAX_EXPLOSIONS_PER_FRAME) return;
      g.entities.explosions++;
      this.remove();
      const pw = this.spec.power;
      // damage and reach grow with the power (TNT: 28 damage within 8 blocks)
      explode(g, this.pos.x, this.pos.y + 0.5, this.pos.z, pw, pw * 7, pw * 2, this.spec.kind);
      return;
    }
    const kind = this.spec.kind, P = g.renderer.particles;
    if (Math.random() < dt * 20) P.smoke(this.pos.x, this.pos.y + 1.05, this.pos.z, 1);
    if (kind === 1 && Math.random() < dt * 14) P.fuseSpark(this.pos.x, this.pos.y + 1.05, this.pos.z);
    if (kind === 2 && Math.random() < dt * 18) P.plasmaMote(this.pos.x, this.pos.y + 0.5, this.pos.z);
  }
  draw(r) {
    const s = this.fuse < 0.4 ? 1 + (0.4 - this.fuse) * 0.6 : 1;
    // the plasma charge pulses faster as its fuse runs down
    const rate = this.spec.kind === 2 ? 3 + Math.max(0, 6 - this.fuse) * 1.5 : 5;
    const flash = Math.floor(this.fuse * rate) % 2 === 0;
    r.drawPrimedTNT(this.block, this.pos.x, this.pos.y + 0.49, this.pos.z, 0.98 * s, flash ? TNT_FLASH[this.spec.kind] || "#FFFFFF" : null, this.spec.kind, this.fuse);
  }
}

// ---------------------------------------------------------------- spore cloud
// What a Puffcap puffs out: a drifting cloud that lingers for a few seconds. A player inside it is slowed and
// slowly weakened (player.js inSpores); rain washes it away faster. It does nothing to blocks or other mobs.
export class SporeCloud extends Entity {
  constructor(game, x, y, z, radius, life) {
    super(game, x, y, z);
    this.radius = radius;
    this.life = life;
    this.hw = 0; this.h = 0;
  }
  update(dt) {
    const g = this.game;
    this.age += dt;
    const wet = g.weather && g.weather.isRainingAt(this.pos.x, this.pos.y + 1, this.pos.z);
    this.life -= dt * (wet ? 2.5 : 1);
    if (this.life <= 0) { this.remove(); return; }
    const fade = Math.min(1, this.life / 1.5);
    const r = this.radius * (0.55 + 0.45 * Math.min(1, this.age / 0.5));
    this.pos.y += dt * 0.08;
    const n = Math.random() < dt * 40 * fade ? (this.age < 0.3 ? 3 : 1) : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      g.renderer.particles.spore(this.pos.x + Math.cos(a) * d, this.pos.y - 0.3 + Math.random() * r * 0.9, this.pos.z + Math.sin(a) * d, this.age < 0.3);
    }
    const p = g.player;
    if (p.dead || p.creative) return;
    const dx = p.pos.x - this.pos.x, dy = p.pos.y + 0.9 - this.pos.y, dz = p.pos.z - this.pos.z;
    if (dx * dx + dz * dz < r * r && Math.abs(dy) < r * 0.7 + 0.8) p.inSpores();
  }
}

// ---------------------------------------------------------------- explosion
export function explode(game, x, y, z, power, maxDamage, radius, kind = 0) {
  const w = game.world;
  game.sound.play("explode", { x, y, z });
  if (kind) game.sound.play("explode", { x, y, z, volume: 0.6 });   // a second, layered boom for the big ones
  game.renderer.particles.explosion(x, y, z, power, kind);
  const p = game.player;
  const pd = Math.hypot(p.pos.x - x, p.pos.y + 0.9 - y, p.pos.z - z);
  const near = Math.max(0, 1 - pd / (radius * 2));
  game.shake = Math.max(game.shake, near * Math.min(1.6, 0.9 * power / 4));
  if (pd < radius * 3) game.rumble(Math.min(1, Math.max(0.2, near * (0.8 + power * 0.05))), Math.round(90 + (power - 4) * 25));
  // the plasma blast lights up the sky like lightning (weather.flash fades by itself)
  if (kind === 2 && game.weather && pd < radius * 4) game.weather.flash = Math.max(game.weather.flash || 0, 0.35 + near * 0.6);
  const r = power * 1.4;
  const ri = Math.ceil(r);
  let drops = 0;
  const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
  // as in Minecraft: TNT that goes off in water or lava hurts entities but leaves the blocks alone
  const wet = isLiquid(w.getBlock(bx, by, bz)) || isLiquid(w.getBlock(bx, Math.floor(y - 0.5), bz));
  // Minecraft's model: rays go out in every direction with a random strength; each block they pass weakens them by
  // its blast resistance, and a block is destroyed when a ray still has strength left inside it. Craters follow the
  // material: dirt opens wide, stone less, obsidian and water stop the blast.
  const hit = new Map();
  // Cost control: the step grows with the power (TNT keeps Minecraft's 0.3), so every charge takes about the same
  // number of steps per ray; resistance and decay scale with the step so craters keep their size and shape.
  const step = 0.3 * Math.max(1, power / 4), loss = 0.75 * step;
  const rays = power > 5 ? RAYS_BIG : RAYS;
  if (!wet) for (let k = 0; k < rays.length; k += 3) {
    const dx = rays[k] * step, dy = rays[k + 1] * step, dz = rays[k + 2] * step;
    let px = x, py = y, pz = z, strength = power * (0.7 + Math.random() * 0.6);
    while (strength > 0) {
      const X = Math.floor(px), Y = Math.floor(py), Z = Math.floor(pz);
      if (Y < 0 || Y >= 128) break;
      const id = w.getBlock(X, Y, Z);
      if (id) {
        strength -= (RESIST[id] + 0.3) * step;
        if (strength > 0 && !isLiquid(id) && blocks[id].hardness !== Infinity) {
          const key = ((X + 1048576) * 2097152 + (Z + 1048576)) * 128 + Y;
          if (!hit.has(key)) hit.set(key, [X, Y, Z, id]);
        }
      }
      px += dx; py += dy; pz += dz;
      strength -= loss;
    }
  }
  void r; void ri; void bx; void by; void bz;
  const list = Array.from(hit.values());
  // nearest first, so the part cleared now is the heart of the crater and the rest follows outwards
  if (list.length > BLAST_BLOCKS_PER_FRAME) {
    for (const h of list) h.push((h[0] + 0.5 - x) ** 2 + (h[1] + 0.5 - y) ** 2 + (h[2] + 0.5 - z) ** 2);
    list.sort((a, b) => a[4] - b[4]);
  }
  const blast = { list, i: 0, power, drops };
  game.entities.runBlast(blast, BLAST_BLOCKS_PER_FRAME);
  if (blast.i < list.length) game.entities.blasts.push(blast);
  const hurtAt = (ex, ey, ez) => {
    const d = Math.hypot(ex - x, ey - y, ez - z);
    if (d >= radius) return null;
    const impact = 1 - d / radius;
    const l = d || 1;
    return { impact, nx: (ex - x) / l, ny: (ey - y) / l, nz: (ez - z) / l };
  };
  for (const e of game.entities.list) {
    if (e.dead) continue;
    const h = hurtAt(e.pos.x, e.pos.y + e.h / 2, e.pos.z);
    if (!h) continue;
    if (e instanceof ItemEntity) { if (h.impact > 0.4) e.remove(); continue; }
    if (e.hurt) e.hurt(h.impact * maxDamage, { x, y, z }, 0, "explosion");
    e.vel.x += h.nx * h.impact * 12; e.vel.y += Math.max(0, h.ny) * h.impact * 10 + h.impact * 4; e.vel.z += h.nz * h.impact * 12;
  }
  const hp = hurtAt(p.pos.x, p.pos.y + 0.9, p.pos.z);
  if (hp && !p.dead) {
    p.damage(Math.round(hp.impact * maxDamage), "explosion", { pos: { x, y, z }, noKnock: true }, true);
    if (!p.creative) { p.vel.x += hp.nx * hp.impact * 14; p.vel.y += hp.impact * 8; p.vel.z += hp.nz * hp.impact * 14; }
  }
}

// Breaks up to n blocks of a blast's hit list (TNT inside starts a chain reaction of its own kind).
function runBlastBlocks(game, blast, n) {
  const w = game.world, list = blast.list, power = blast.power;
  const end = Math.min(list.length, blast.i + n);
  for (; blast.i < end; blast.i++) {
    const h = list[blast.i];
    const X = h[0], Y = h[1], Z = h[2];
    const id = w.getBlock(X, Y, Z);
    if (!id || id !== h[3] && !blocks[id].tnt) continue;
    if (blocks[id].tnt) {
      // chain reaction, capped: past MAX_PRIMED_TNT live charges the block simply stays
      if (game.entities.primedCount() >= MAX_PRIMED_TNT) continue;
      w.setBlock(X, Y, Z, B.air);
      game.entities.spawnTNT(X + 0.5, Y, Z + 0.5, 0.5 + Math.random(), id);
      continue;
    }
    const withDrops = blast.drops < 40 && Math.random() < 1 / power;
    if (withDrops) blast.drops++;
    game.breakBlock(X, Y, Z, { drops: withDrops, byPlayer: false, quiet: true });
  }
}

// ---------------------------------------------------------------- manager
export class EntityManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.blasts = [];        // big craters still being cleared (explode: BLAST_BLOCKS_PER_FRAME per frame)
  }
  runBlast(blast, n) { runBlastBlocks(this.game, blast, n); }
  add(e) {
    // hard cap: past MAX_ENTITIES the oldest dropped item goes (mobs and TNT have their own caps)
    if (this.list.length >= MAX_ENTITIES) {
      let old = -1;
      for (let i = 0; i < this.list.length; i++) { const o = this.list[i]; if (!o.dead && o instanceof ItemEntity && (old < 0 || o.age > this.list[old].age)) old = i; }
      if (old >= 0) this.list[old].remove(); else if (!(e instanceof PrimedTNT)) return e;
    }
    this.list.push(e);
    return e;
  }
  primedCount() { let n = 0; for (const e of this.list) if (!e.dead && e instanceof PrimedTNT) n++; return n; }
  spawnItem(x, y, z, s, vel) { return this.add(new ItemEntity(this.game, x, y, z, s, vel)); }
  spawnTNT(x, y, z, fuse, block = B.tnt) { return this.add(new PrimedTNT(this.game, x, y, z, fuse, block)); }
  spawnFalling(x, y, z, id) { return this.add(new FallingBlock(this.game, x, y, z, id)); }
  spawnSpores(x, y, z, radius, life) {
    this.game.renderer.particles.sporeBurst(x, y, z, radius);
    return this.add(new SporeCloud(this.game, x, y, z, radius, life));
  }
  spawnArrow(x, y, z, vx, vy, vz, shooter) {
    this.game.sound.play("bow", { x, y, z });
    return this.add(new Arrow(this.game, x, y, z, vx, vy, vz, shooter));
  }
  update(dt) {
    const p = this.game.player;
    this.explosions = 0;
    if (this.blasts.length) {
      const b = this.blasts[0];
      runBlastBlocks(this.game, b, BLAST_BLOCKS_PER_FRAME);
      if (b.i >= b.list.length) this.blasts.shift();
    }
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (e.dead) continue;
      // entities in chunks that are not loaded wait (their ground does not exist yet)
      if (!this.game.world.isLoaded(e.pos.x, e.pos.z)) continue;
      if (Math.abs(e.pos.x - p.pos.x) > 160 || Math.abs(e.pos.z - p.pos.z) > 160) continue;
      e.update(dt);
    }
    let j = 0;
    for (let i = 0; i < this.list.length; i++) if (!this.list[i].dead) this.list[j++] = this.list[i];
    this.list.length = j;
  }
  draw(r) {
    const c = r.cam, maxD = Math.min(this.game.settings.entityDist || 64, this.game.settings.renderDistance * 16) ** 2;
    for (const e of this.list) {
      if (e.dead) continue;
      const dx = e.pos.x - c.x, dy = e.pos.y + e.h * 0.5 - c.y, dz = e.pos.z - c.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxD) continue;
      if (d2 > 4 && dx * c.fx + dy * c.fy + dz * c.fz < -1.5) continue;  // behind the camera
      e.draw(r);
    }
  }
  raycast(ox, oy, oz, dx, dy, dz, maxDist, exclude = null) {
    let best = null;
    for (const e of this.list) {
      if (e.dead || !e.hittable || e === exclude) continue;
      const t = rayBox(ox, oy, oz, dx, dy, dz, e.pos.x - e.hw - 0.05, e.pos.y, e.pos.z - e.hw - 0.05, e.pos.x + e.hw + 0.05, e.pos.y + e.h + 0.05, e.pos.z + e.hw + 0.05);
      if (t >= 0 && t <= maxDist && (!best || t < best.dist)) best = { entity: e, dist: t };
    }
    return best;
  }
  count(pred) { let n = 0; for (const e of this.list) if (!e.dead && pred(e)) n++; return n; }
  nearest(pos, r, pred) {
    let best = null, bd = r * r;
    for (const e of this.list) {
      if (e.dead || !pred(e)) continue;
      const dx = e.pos.x - pos.x, dy = e.pos.y - pos.y, dz = e.pos.z - pos.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  clear() { this.list = []; this.blasts = []; }
}
