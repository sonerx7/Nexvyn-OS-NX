// Mobs: definitions, AI, burning, breeding, villagers, spawning and despawning; the box models are drawn by
// render.js. Horses and donkeys are not part of this version (their ids stay reserved).
// The Puffcap is the night's spore creature: a hopping mushroom that swells up next to the player and puffs a cloud
// of spores (entities.js SporeCloud) that slows and weakens whoever stands in it. It never breaks blocks.
//
// AI layout: every mob "decides" (scans for partners, threats, picks walk targets) only every THINK_MIN..+THINK_RAND
// seconds, staggered per mob; between decisions it only follows its current path (ai.js A*, shared per-frame node
// budget). Animals idle, look around, wander to safe cells, keep near their herd, follow food and panic when hurt.
// Villagers follow a day schedule (work at a job site, meet at the well, stroll, go home and close the door at
// dusk), flee from zombies and stay inside their village.
import { B, I, SOLID, COLLIDE, blocks, isLiquid } from "./registry.js";
import { Entity } from "./entities.js";
import { moveBox, moveBoxStep, liquidContact, raycastBlocks } from "./physics.js";
import { stack } from "./inventory.js";
import { doorId } from "./updater.js";
import { NAV, findPath as aiFindPath, pathInfo, canSearch, resetPathBudget, findWalkTarget, TARGET, canStepUp, dangerAt, standAt } from "./ai.js";
export { findPath } from "./ai.js";
const HEIGHT = 128;
export const MOBS = {
  pig:      { name: "Domuz",   health: 10, speed: 2.5, hw: 0.45, h: 0.9,  breed: [I.wheat, I.apple], xp: [1, 3], drops: [[I.porkchop, 1, 3]] },
  cow:      { name: "İnek",    health: 10, speed: 2.0, hw: 0.45, h: 1.4,  breed: [I.wheat], milk: true, xp: [1, 3], drops: [[I.leather, 0, 2], [I.beef, 1, 3]] },
  sheep:    { name: "Koyun",   health: 8,  speed: 2.3, hw: 0.45, h: 1.3,  breed: [I.wheat], xp: [1, 3], drops: [[B.wool, 1, 1], [I.mutton, 1, 2]] },
  chicken:  { name: "Tavuk",   health: 4,  speed: 2.5, hw: 0.2,  h: 0.7,  breed: [I.wheat_seeds], xp: [1, 3], drops: [[I.feather, 0, 2], [I.chicken, 1, 1]] },
  villager: { name: "Köylü",   health: 20, speed: 1.9, hw: 0.3,  h: 1.95, villager: true, persistent: true, drops: [] },
  // sense: how far (blocks) a hostile mob notices a player it can see
  zombie:   { name: "Zombi",   health: 20, speed: 2.3, hw: 0.3,  h: 1.95, hostile: true, burns: true, sense: 32, damage: 3, xp: [5, 5], drops: [[I.rotten_flesh, 0, 2]] },
  skeleton: { name: "İskelet", health: 20, speed: 2.5, hw: 0.3,  h: 1.99, hostile: true, burns: true, sense: 24, ranged: true, xp: [5, 5], drops: [[I.bone, 0, 2], [I.arrow, 0, 2]] },
  puffcap:  { name: "Pufmantar", health: 16, speed: 2.2, hw: 0.4, h: 1.25, hostile: true, burns: true, sense: 28, spores: true, hops: true, xp: [5, 5], drops: [[I.gunpowder, 0, 2]] },
};
const COOKED = { [I.porkchop]: I.cooked_porkchop, [I.beef]: I.steak, [I.chicken]: I.cooked_chicken, [I.mutton]: I.cooked_mutton };
const PASSIVE = ["pig", "cow", "sheep", "chicken"];
const HOSTILE = [["zombie", 0.4], ["skeleton", 0.3], ["puffcap", 0.3]];
const BABY_SECONDS = 300;
// Hostile mobs hear a player this close (no line of sight needed) and then hunt him with a path around walls.
const HEAR = 16, FORGET = 32;
// AI: seconds between decisions, A* expansions per kind of trip, step height (slabs, beds: no jump needed)
const THINK_MIN = 0.25, THINK_RAND = 0.25;
const CHASE_NODES = 180, WANDER_NODES = 72, VILLAGE_NODES = 180, SHORT_NODES = 48;
const STEP_H = 0.6, JUMP_V = 8.6;
// a kill counts for the player's XP when he hit the mob within this many seconds before it died (fall, fire...)
const XP_WINDOW = 5;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angleDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ---------------------------------------------------------------- villages
// Villager day schedule, t = time of day (0 sunrise, 0.25 noon, 0.5 sunset), after Minecraft's: wake up and stroll,
// work, meet at the well, stroll, then home before dark until the next sunrise.
function villagerActivity(t) {
  if (t >= 0.47 && t < 0.97) return "home";
  if (t >= 0.97 || t < 0.06) return "wake";
  if (t < 0.33) return "work";
  if (t < 0.42) return "meet";
  return "wander";
}
const FDIR = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const HOUSE_TYPES = { small: 1, medium: 1, big: 1, tower: 1 };
// Village layout facts for the AI, derived once per plan from structures.js villagePlan pieces: houses with their
// door cells (the same rule as buildPiece), farms, smithies, libraries (big houses) and the well.
function villageInfo(plan) {
  if (plan._ai) return plan._ai;
  const info = { houses: [], farms: [], smiths: [], bigs: [], well: null, count: 0 };
  for (const p of plan.pieces) {
    if (p.type === "well") info.well = p;
    else if (p.type === "farm") info.farms.push(p);
    else if (p.type === "smith") info.smiths.push(p);
    if (p.type === "big") info.bigs.push(p);
    if (!HOUSE_TYPES[p.type]) continue;
    const W = p.x1 - p.x0 + 1, D = p.z1 - p.z0 + 1, [fdx, fdz] = FDIR[p.facing];
    let dx, dz;
    if (fdz === 1) { dx = p.x0 + (W >> 1); dz = p.z1; } else if (fdz === -1) { dx = p.x0 + (W >> 1); dz = p.z0; }
    else if (fdx === 1) { dx = p.x1; dz = p.z0 + (D >> 1); } else { dx = p.x0; dz = p.z0 + (D >> 1); }
    info.houses.push({ piece: p, x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, fy: p.y + 1, dx, dz, ix: dx - fdx, iz: dz - fdz, ox: dx + fdx, oz: dz + fdz });
  }
  plan._ai = info;
  return info;
}
const JOB_ORDER = ["farmer", "smith", "librarian", "farmer", "worker"];
const isFurnace = id => blocks[id].use === "furnace";
const isWorkBlock = id => { const u = blocks[id].use; return u === "crafting" || u === "chest"; };
const isBookshelf = id => id === B.bookshelf;

export class Mob extends Entity {
  constructor(game, type, x, y, z, opts = {}) {
    super(game, x, y, z);
    this.type = type;
    this.def = MOBS[type];
    this.baby = opts.baby ? BABY_SECONDS : 0;
    this.variant = opts.variant ?? (this.def.variants ? (Math.random() * this.def.variants) | 0 : 0);
    this.health = opts.health ?? this.def.health;
    this.solidBody = true;
    this.anim = { walk: 0, amount: 0, headYaw: 0, headPitch: 0, death: -1, swell: 0, attack: 0, aim: false, flap: false, glow: 1 };
    this.scale = 1;
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.headYaw = 0; this.headPitch = 0;
    this.walk = 0; this.walkAmount = 0;
    this.hurtTime = 0; this.hurtCooldown = 0;
    this.death = -1;
    this.panic = 0;
    this.attackCooldown = 0; this.attackAnim = 0;
    this.shootCooldown = rand(1.5, 3);
    this.charge = 0; this.puffCooldown = rand(1, 2.5); this.retreat = 0; this.hopT = 0; // puffcap
    this.fireTime = 0; this.burnTick = 0; this.fireHurt = 0;
    this.ambient = rand(4, 16);
    this.aggro = false; this.target = null; this.chasing = false;
    this.inWater = false;
    this.inLove = 0; this.loveCooldown = 0;
    this.persistent = !!this.def.persistent || !!opts.persistent;
    this.shake = 0;
    this.home = opts.home || null;
    // AI state (not saved)
    this.thinkT = Math.random() * (THINK_MIN + THINK_RAND);
    this.nav = { active: false, want: false, partialOk: false, path: null, i: 0, x: 0, y: 0, z: 0, speed: 0, nodes: 0, near: 0, reached: false, checkT: 1, lastD: 1e9, stuck: 0, fails: 0, waitT: 0 };
    this.wantMove = false; this.moveX = 0; this.moveZ = 1;
    this.idleT = rand(0.5, 4);
    this.lookAt = null; this.lookT = 0; this.lookYaw = 0; this.lookPitch = 0;
    this.fleeT = 0; this.fleeX = 0; this.fleeZ = 0; this.hasFlee = false;
    this.lastPlayerHit = -100;
    this.mate = null; this.tempted = false;
    // villagers
    this.village = null; this.vinfo = null; this.house = null; this.farm = null; this.noVillage = false;
    this.activity = ""; this.talkTo = null; this.talkT = 0; this.workT = 0; this.jobPos = null; this.jobTried = false;
    this.farmCell = null; this.cell = { x: 0, y: 0, z: 0 }; this.meetCell = { x: 0, y: 0, z: 0 }; this.bedDone = false; this.sleeping = false;
    this.door = { x: 0, y: 0, z: 0, set: false }; this.doorPos = { x: 0, y: 0, z: 0 };
    this.homeBox = null; this.fleeBox = null; this.lastTrip = 0; this.nightHouse = null;
    // mounts
    this.rider = null;
    this.tamed = !!opts.tamed; this.saddled = !!opts.saddled;
    this.hasChest = !!opts.hasChest;
    this.chestSlots = opts.chestSlots || (this.hasChest ? new Array(15).fill(null) : null);
    this.temper = opts.temper ?? 0;
    this.stats = opts.stats || (this.def.mount ? {
      speed: type === "donkey" ? 7.5 : 8 + Math.random() * 5,
      jump: type === "donkey" ? 0.5 : 0.55 + Math.random() * 0.45,
      maxHealth: type === "donkey" ? 20 : 18 + ((Math.random() * 12) | 0),
    } : null);
    if (this.stats && opts.health === undefined) this.health = this.stats.maxHealth;
    this.drive = { fwd: 0, strafe: 0 };
    this.jumpCharge = 0; this.tameTimer = 0; this.tameAt = 2; this.stepDist = 0;
    if (this.tamed || this.saddled) this.persistent = true;
    this.applySize();
  }

  applySize() {
    const k = this.baby > 0 ? 0.5 : 1;
    this.hw = this.def.hw * k; this.h = this.def.h * k;
    this.scale = k;
  }

  // movement profile for the path finder (ai.js NAV)
  navProfile() {
    const d = this.def;
    if (d.villager) return NAV.villager;
    if (d.hops) return NAV.hopper;
    if (d.hostile) return NAV.hostile;
    if (this.type === "chicken") return NAV.chicken;
    return this.h > 1 ? NAV.animal : NAV.small;
  }

  get hittable() { return this.death < 0; }
  get maxHealth() { return this.stats?.maxHealth ?? this.def.health; }
  // riding API (see Player.updateRiding)
  get steersWithMouse() { return false; }
  get handsBusy() { return false; }
  get fovBoost() { return 1 + Math.min(0.15, Math.hypot(this.vel.x, this.vel.z) / 80); }
  get camDist() { return 5; }
  seat() {
    const back = this.type === "donkey" ? 0.05 : 0.15;
    return { x: this.pos.x - Math.sin(this.yaw) * back, y: this.pos.y + this.def.seatY * (this.baby > 0 ? 0.5 : 1), z: this.pos.z - Math.cos(this.yaw) * back };
  }
  dismountSpots() {
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    return [-1, 1].map(s => ({ x: this.pos.x + rx * s * (this.hw + 0.5), y: this.pos.y, z: this.pos.z + rz * s * (this.hw + 0.5) }));
  }

  hurt(amount, from, knock = 1, cause = "player") {
    if (this.death >= 0 || this.hurtCooldown > 0) return false;
    if (cause === "player" && this.rider) return false; // the rider cannot hit his own horse
    this.health -= amount;
    this.hurtTime = 0.4; this.hurtCooldown = 0.5;
    if (cause === "player") this.lastPlayerHit = this.age;
    if (from && knock > 0) {
      const dx = this.pos.x - from.x, dz = this.pos.z - from.z;
      const l = Math.hypot(dx, dz) || 1;
      this.vel.x += (dx / l) * 5 * knock; this.vel.z += (dz / l) * 5 * knock;
      this.vel.y = Math.max(this.vel.y, 4.5);
    }
    const g = this.game;
    g.sound.play(`${this.type}_hurt`, { x: this.pos.x, y: this.pos.y + 1, z: this.pos.z });
    if (this.charge > 0) { this.charge = 0; this.puffCooldown = Math.max(this.puffCooldown, 1.2); } // a hit stops the swelling
    if (!this.def.hostile) {
      // panic: run away from whatever hit it (or anywhere), re-deciding at once
      this.panic = 4; this.talkT = 0;
      this.hasFlee = !!from;
      if (from) { this.fleeX = from.x; this.fleeZ = from.z; }
      this.navStop(); this.thinkT = 0;
    } else if (cause === "player") this.aggro = true;
    if (this.health <= 0) this.die(cause);
    return true;
  }

  die(cause) {
    this.death = 0;
    const g = this.game;
    if (this.rider) this.rider.dismount();
    if (this.door.set) this.closeDoor();
    g.sound.play(`${this.type}_death`, { x: this.pos.x, y: this.pos.y + 1, z: this.pos.z });
    if (cause === "despawn" || this.baby > 0) return;
    // experience for the player (babies give none, as in Minecraft)
    const xp = this.def.xp, p = g.player;
    if (xp && p && (cause === "player" || this.age - this.lastPlayerHit < XP_WINDOW)) {
      const n = xp[0] + Math.floor(Math.random() * (xp[1] - xp[0] + 1));
      if (n > 0 && p.addXp) p.addXp(n);
    }
    // a Puffcap bursts when it dies: a small spore cloud where it stood
    if (this.def.spores) g.entities.spawnSpores(this.pos.x, this.pos.y + 0.5, this.pos.z, 1.7, 3.5);
    for (const [id0, min, max] of this.def.drops) {
      const id = this.fireTime > 0 && COOKED[id0] ? COOKED[id0] : id0; // burning animals drop cooked meat
      const n = min + Math.floor(Math.random() * (max - min + 1));
      if (n > 0) g.entities.spawnItem(this.pos.x, this.pos.y + 0.5, this.pos.z, stack(id, n));
    }
    if (this.saddled) g.entities.spawnItem(this.pos.x, this.pos.y + 0.5, this.pos.z, stack(I.saddle, 1));
    if (this.hasChest) {
      g.entities.spawnItem(this.pos.x, this.pos.y + 0.5, this.pos.z, stack(B.chest, 1));
      for (const s of this.chestSlots || []) if (s) g.entities.spawnItem(this.pos.x, this.pos.y + 0.5, this.pos.z, s);
    }
  }

  // ---------- right-click ----------
  interact(p, held, hdef) {
    const g = this.game;
    if (this.death >= 0) return false;
    const id = held?.id;
    void hdef;
    if (this.def.milk && id === I.bucket && this.baby <= 0) {
      g.interaction.replaceHeld(I.milk_bucket);
      g.sound.play("bucket_fill", { x: this.pos.x, y: this.pos.y + 1, z: this.pos.z });
      return true;
    }
    if (this.def.villager) {
      this.shake = 1;
      this.lookAt = p; this.lookT = 0;
      g.sound.play("villager", { x: this.pos.x, y: this.pos.y + 1.6, z: this.pos.z });
      return true;
    }
    if (this.def.breed && this.def.breed.includes(id)) return this.feed(p);
    return false;
  }

  eatFood(p) {
    const g = this.game;
    g.sound.play("eat", { x: this.pos.x, y: this.pos.y + 1, z: this.pos.z, volume: 0.6 });
    g.renderer.particles.hearts(this.pos.x, this.pos.y + this.h, this.pos.z, 2);
    if (!p.creative) g.inventory.consumeHeld(1);
  }

  feed(p) {
    if (this.baby > 0) { this.baby = Math.max(0, this.baby * 0.9 - 10); this.eatFood(p); return true; }
    if (this.loveCooldown > 0 || this.inLove > 0) return false;
    this.inLove = 30;
    this.persistent = true;
    this.thinkT = 0;
    this.eatFood(p);
    return true;
  }

  // ---------------------------------------------------------------- low-level movement
  // Walk toward (tx, tz); returns true when there (or, careful, when the next step is dangerous: a cliff, water, lava).
  steer(tx, tz, speed, dt, careful) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) { this.brake(dt); return true; }
    const nx = dx / d, nz = dz / d;
    const want = Math.atan2(nx, nz);
    this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * 8);
    if (careful && this.onGround && !this.inWater && this.dangerAhead(nx, nz)) { this.brake(dt); return true; }
    this.wantMove = true; this.moveX = nx; this.moveZ = nz;
    if (this.def.hops) return this.hop(nx, nz, speed, dt);
    const a = 1 - Math.exp(-(this.onGround ? 12 : 3) * dt);
    this.vel.x += (nx * speed - this.vel.x) * a;
    this.vel.z += (nz * speed - this.vel.z) * a;
    return false;
  }

  brake(dt) {
    const a = Math.exp(-10 * dt);
    this.vel.x *= a; this.vel.z *= a;
    this.wantMove = false;
  }

  faceToward(x, z, dt) { this.yaw += angleDiff(this.yaw, Math.atan2(x - this.pos.x, z - this.pos.z)) * Math.min(1, dt * 5); }

  // Hoppers move in short bounces: still on the ground between hops, gliding toward the goal in the air.
  hop(nx, nz, speed, dt) {
    if (!this.onGround) {
      const a = 1 - Math.exp(-2 * dt);
      this.vel.x += (nx * speed * 1.4 - this.vel.x) * a;
      this.vel.z += (nz * speed * 1.4 - this.vel.z) * a;
      return false;
    }
    this.brake(dt);
    this.wantMove = true;
    if (this.hopT <= 0) {
      this.hopT = rand(0.22, 0.42);
      this.vel.x = nx * speed * 1.4; this.vel.z = nz * speed * 1.4;
      this.vel.y = 6.4;
    }
    return false;
  }

  dangerAhead(nx, nz) {
    const x = Math.floor(this.pos.x + nx * (this.hw + 0.4)), z = Math.floor(this.pos.z + nz * (this.hw + 0.4));
    return dangerAt(this.game.world, x, Math.floor(this.pos.y + 0.2), z, this.navProfile().drop, true);
  }

  // ---------------------------------------------------------------- path following
  // Sets a walk goal (block cell). The path is searched as soon as the shared budget allows; keep = go on following
  // the old path meanwhile (chasing). Strolls call navStroll: getting as close as possible counts as arriving.
  navStroll(x, y, z, speed, nodes) { this.navGo(x, y, z, speed, nodes, 0); this.nav.partialOk = true; }
  navGo(x, y, z, speed, nodes, near = 0, keep = false) {
    const n = this.nav;
    n.partialOk = false;
    n.x = Math.floor(x); n.y = Math.floor(y); n.z = Math.floor(z);
    n.speed = speed; n.nodes = nodes; n.near = near;
    n.active = true; n.want = true; n.waitT = 0;
    n.stuck = 0; n.fails = 0; n.checkT = 1; n.lastD = 1e9;
    if (!keep) n.path = null;
  }
  navStop() { const n = this.nav; n.active = false; n.want = false; n.path = null; }

  // Follows the current goal: 1 = arrived, -1 = gave up (unreachable, stuck), 0 = still on the way.
  navUpdate(dt) {
    const n = this.nav, g = this.game;
    if (!n.active) return -1;
    if (n.waitT > 0) n.waitT -= dt;
    if (n.want && n.waitT <= 0 && canSearch(n.nodes)) {
      n.want = false;
      const path = aiFindPath(g.world, this.pos.x, this.pos.y + 0.3, this.pos.z, n.x, n.y, n.z, this.navProfile(), n.nodes, n.near);
      if (!path) {
        // no first step possible (mid-air, boxed in): try once more a little later, then give up
        n.path = null;
        if (++n.fails >= 2) { n.active = false; return -1; }
        n.want = true; n.waitT = 0.5;
      } else {
        n.path = path; n.i = 0; n.reached = pathInfo.reached; n.checkT = 1; n.lastD = 1e9;
        if (path.length === 0) { n.active = false; n.path = null; return 1; }
      }
    }
    const path = n.path;
    if (!path) {
      // waiting for the search budget: walk carefully straight at the goal meanwhile
      if (this.steer(n.x + 0.5, n.z + 0.5, n.speed, dt, !this.inWater) && Math.hypot(n.x + 0.5 - this.pos.x, n.z + 0.5 - this.pos.z) < 0.6) { n.active = false; return 1; }
      return 0;
    }
    const len = path.length / 3;
    let i = n.i;
    let px = path[i * 3] + 0.5, py = path[i * 3 + 1], pz = path[i * 3 + 2] + 0.5;
    let hd = Math.hypot(px - this.pos.x, pz - this.pos.z);
    // wide bodies (cows, sheep, pigs) must reach a waypoint closer before turning, or they catch on the corner
    if (hd < (i === len - 1 || this.hw > 0.35 ? 0.33 : 0.5) && Math.abs(py - this.pos.y) < 1.3) {
      i = ++n.i;
      n.lastD = 1e9;
      if (i >= len) {
        n.path = null;
        if (n.reached || n.partialOk || Math.hypot(n.x + 0.5 - this.pos.x, n.z + 0.5 - this.pos.z) < 1.5 + n.near) { n.active = false; return 1; }
        // the path only led closer (goal out of reach or range): search again from here, a few times
        if (++n.fails > 3) { n.active = false; return -1; }
        n.want = true;
        return 0;
      }
      px = path[i * 3] + 0.5; py = path[i * 3 + 1]; pz = path[i * 3 + 2] + 0.5;
      hd = Math.hypot(px - this.pos.x, pz - this.pos.z);
    }
    if (!n.want && this.onGround && Math.abs(py - this.pos.y) > 4) n.want = true; // knocked or fell off the path
    // no progress toward the waypoint for a second: re-plan; three times in a row: give up the goal
    n.checkT -= dt;
    if (n.checkT <= 0) {
      n.checkT = 1;
      if (n.lastD - hd < 0.25) {
        if (++n.stuck >= 3) { n.active = false; n.path = null; return -1; }
        n.want = true;
      } else n.stuck = 0;
      n.lastD = hd;
    }
    if (this.def.villager) this.openDoorsAhead(path, i, len);
    if (py > Math.floor(this.pos.y + 0.1) && this.onGround && !this.def.hops && hd < 1.3 && py - this.pos.y > STEP_H) this.vel.y = JUMP_V;
    // against a wall corner: slide along the free axis onto the waypoint's line first instead of pushing
    // diagonally into the block (a wide body needs to be almost centred to pass)
    if (this.collidedH && !this.def.hops) {
      const ex = px - this.pos.x, ez = pz - this.pos.z;
      if (this.vel.x === 0 && Math.abs(ez) > 0.03) { this.slide(0, ez, n.speed, dt); return 0; }
      if (this.vel.z === 0 && Math.abs(ex) > 0.03) { this.slide(ex, 0, n.speed, dt); return 0; }
    }
    this.steer(px, pz, n.speed, dt, false);
    return 0;
  }
  slide(ex, ez, speed, dt) {
    const a = 1 - Math.exp(-12 * dt);
    this.vel.x += (clamp(ex * 6, -speed, speed) - this.vel.x) * a;
    this.vel.z += (clamp(ez * 6, -speed, speed) - this.vel.z) * a;
    this.wantMove = true; this.moveX = Math.sign(ex); this.moveZ = Math.sign(ez);
  }

  // ---------------------------------------------------------------- doors (villagers)
  setDoor(x, y, z, open) {
    const g = this.game, w = g.world;
    const lo = blocks[w.getBlock(x, y, z)].door, up = blocks[w.getBlock(x, y + 1, z)].door;
    if (!lo || !up || lo.half !== 0 || !!lo.open === open) return false;
    w.setBlock(x, y, z, doorId(0, lo.facing, open));
    w.setBlock(x, y + 1, z, doorId(1, lo.facing, open));
    g.sound.play(open ? "door_open" : "door_close", { x: x + 0.5, y: y + 1, z: z + 0.5, volume: 0.8 });
    return true;
  }
  openDoorsAhead(path, i, len) {
    const w = this.game.world;
    for (let j = i; j < len && j < i + 2; j++) {
      const x = path[j * 3], y = path[j * 3 + 1], z = path[j * 3 + 2];
      const dd = blocks[w.getBlock(x, y, z)].door;
      if (!dd || dd.open) continue;
      if (Math.hypot(x + 0.5 - this.pos.x, z + 0.5 - this.pos.z) > 1.9) continue;
      const ly = y - dd.half;
      if (!this.setDoor(x, ly, z, true)) continue;
      const d = this.door;
      if (d.set && (d.x !== x || d.y !== ly || d.z !== z)) this.closeDoor();
      d.x = x; d.y = ly; d.z = z; d.set = true;
    }
  }
  closeDoor() { const d = this.door; d.set = false; this.setDoor(d.x, d.y, d.z, false); }
  // Closes the door this villager opened once it is through (and nobody stands in the doorway).
  closeDoorBehind(decide) {
    const d = this.door;
    if (!d.set || !decide) return;
    const n = this.nav, path = n.path;
    if (path) {
      const len = path.length / 3;
      for (let j = n.i; j < len && j < n.i + 2; j++) if (path[j * 3] === d.x && path[j * 3 + 2] === d.z) return;
    }
    const cx = d.x + 0.5, cz = d.z + 0.5;
    if (Math.abs(this.pos.x - cx) < 1.2 && Math.abs(this.pos.z - cz) < 1.2) return;
    const g = this.game, p = g.player;
    if (Math.abs(p.pos.x - cx) < 0.9 && Math.abs(p.pos.z - cz) < 0.9 && Math.abs(p.pos.y - d.y) < 2) return;
    this.doorPos.x = cx; this.doorPos.y = d.y; this.doorPos.z = cz;
    if (g.entities.nearest(this.doorPos, 1.2, e => e instanceof Mob && e.death < 0)) return; // someone in the doorway
    this.closeDoor();
  }

  canSee(t) {
    const g = this.game;
    const ex = this.pos.x, ey = this.pos.y + this.h * 0.85, ez = this.pos.z;
    const ty0 = t.eyeY ?? t.pos.y + t.h * 0.85;
    const tx = t.pos.x - ex, ty = ty0 - ey, tz = t.pos.z - ez;
    const d = Math.hypot(tx, ty, tz);
    if (d < 0.01) return true;
    const hit = raycastBlocks(g.world, ex, ey, ez, tx / d, ty / d, tz / d, d);
    return !hit || !blocks[hit.id].collide;
  }

  touchesFire() {
    const w = this.game.world, e = 0.001;
    for (let y = Math.floor(this.pos.y + e); y <= Math.floor(this.pos.y + this.h - 0.01); y++)
      for (let z = Math.floor(this.pos.z - this.hw + e); z <= Math.floor(this.pos.z + this.hw - e); z++)
        for (let x = Math.floor(this.pos.x - this.hw + e); x <= Math.floor(this.pos.x + this.hw - e); x++)
          if (w.getBlock(x, y, z) === B.fire) return true;
    return false;
  }

  updateFire(dt, liq) {
    const g = this.game;
    if (this.fireHurt > 0) this.fireHurt -= dt;
    if (this.touchesFire()) {
      this.fireTime = Math.max(this.fireTime, 8);
      if (this.fireHurt <= 0) { this.fireHurt = 0.5; this.hurt(1, null, 0, "fire"); }
    }
    if (liq.lava) this.fireTime = Math.max(this.fireTime, 15);
    if (liq.water || (this.fireTime > 0 && g.weather?.isRainingAt(this.pos.x, this.pos.y + this.h, this.pos.z))) this.fireTime = 0;
    if (this.fireTime > 0) {
      this.fireTime -= dt;
      this.burnTick += dt;
      if (this.burnTick >= 1) { this.burnTick = 0; this.hurt(1, null, 0, "fire"); }
      if (!this.def.hostile && this.death < 0) this.panic = Math.max(this.panic, 1);
    }
  }

  update(dt) {
    const g = this.game;
    this.age += dt;
    if (this.hurtTime > 0) this.hurtTime -= dt;
    if (this.hurtCooldown > 0) this.hurtCooldown -= dt;
    if (this.attackAnim > 0) this.attackAnim -= dt * 3;
    if (this.loveCooldown > 0) this.loveCooldown -= dt;
    if (this.shake > 0) this.shake -= dt * 1.5;
    if (this.baby > 0) { this.baby -= dt; if (this.baby <= 0) { this.baby = 0; this.applySize(); } }
    if (this.hopT > 0 && this.onGround) this.hopT -= dt;
    if (this.death >= 0) {
      this.death += dt;
      if (this.death > 1) {
        this.remove();
        g.renderer.particles.smoke(this.pos.x, this.pos.y + this.h / 2, this.pos.z, 10);
        return;
      }
    } else this.think(dt);

    // physics
    const liq = liquidContact(g.world, this);
    this.inWater = liq.water || liq.lava;
    if (this.inWater) {
      this.vel.y -= 6 * dt;
      this.vel.y *= Math.exp(-2.5 * dt);
      if (this.death < 0) this.vel.y = Math.min(this.vel.y + 22 * dt, 2.2); // float / swim up
    } else {
      this.vel.y -= 32 * dt;
      if (this.type === "chicken" && this.vel.y < -3) this.vel.y = -3; // flapping: chickens fall slowly
    }
    this.vel.y = Math.max(this.vel.y, -50);
    const wasGround = this.onGround;
    const fallStart = this.vel.y;
    moveBoxStep(g.world, this, this.vel.x * dt, this.vel.y * dt, this.vel.z * dt, this.death < 0 ? (this.def.stepH ?? STEP_H) : 0);
    // against a wall: jump only onto a real one-block step (not at two-block walls or fences); swimmers climb out
    if (this.death < 0 && this.collidedH && this.wantMove) {
      if (this.inWater) this.vel.y = Math.max(this.vel.y, 5);
      else if (this.onGround && canStepUp(g.world, this.pos.x, this.pos.y, this.pos.z, this.moveX, this.moveZ, this.hw + 0.35, this.navProfile().tall)) this.vel.y = JUMP_V;
    }
    if (!wasGround && this.onGround && fallStart < -18 && this.type !== "chicken") this.hurt(Math.floor((fallStart * fallStart) / 64 - 3), null, 0, "fall");
    if (liq.lava && this.death < 0) this.hurt(4, null, 0, "lava");
    this.updateFire(dt, liq);
    if (this.pos.y < -20) this.remove();

    // animation
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.walk += hs * dt * (this.def.mount ? 2.6 : 4);
    this.walkAmount += (Math.min(1, hs / 2) - this.walkAmount) * Math.min(1, dt * 6);
    const an = this.anim;
    an.walk = this.walk; an.amount = this.walkAmount;
    an.headYaw = this.headYaw + (this.shake > 0 ? Math.sin(this.shake * 30) * 0.5 * this.shake : 0);
    an.headPitch = this.headPitch; an.death = this.death; an.swell = this.charge * 0.9; an.attack = this.attackAnim;
    an.glow = this.charge > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(this.age * (8 + this.charge * 18))) : 0.82 + 0.18 * Math.sin(this.age * 2.2);
    an.aim = this.type === "skeleton" && this.aggro; an.flap = this.type === "chicken" && !this.onGround;
    if (this.fireTime > 0 && Math.random() < dt * 14) g.renderer.particles.flame(this.pos.x + rand(-this.hw, this.hw), this.pos.y + rand(0.1, this.h), this.pos.z + rand(-this.hw, this.hw));
  }

  draw(r) { r.drawMob(this); }

  // ---------------------------------------------------------------- AI
  think(dt) {
    const g = this.game, p = g.player, def = this.def;
    const dx = p.pos.x - this.pos.x, dy = p.pos.y - this.pos.y, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dy, dz);

    // ambient sounds
    this.ambient -= dt;
    if (this.ambient <= 0) {
      this.ambient = rand(8, 20);
      if (dist < 20 && !this.sleeping) g.sound.play(this.type, { x: this.pos.x, y: this.pos.y + 1, z: this.pos.z, volume: 0.8 });
    }

    // sunlight sets the undead on fire
    if (def.burns && g.daylight > 0.75 && !this.inWater && !g.weather.raining) {
      const hx = Math.floor(this.pos.x), hy = Math.floor(this.pos.y + this.h - 0.1), hz = Math.floor(this.pos.z);
      if (g.world.skyLight(hx, hy, hz) >= 14) this.fireTime = Math.max(this.fireTime, 8);
    }

    // staggered decisions: scans and new goals only every THINK_MIN..+THINK_RAND seconds
    this.thinkT -= dt;
    const decide = this.thinkT <= 0;
    if (decide) this.thinkT = THINK_MIN + Math.random() * THINK_RAND;

    if (def.hostile) this.thinkHostile(dt, decide, dist, p);
    else if (def.villager) this.thinkVillager(dt, decide, dist);
    else this.thinkAnimal(dt, decide, dist);
    this.updateHead(dt);
  }

  // Head turns toward lookAt (an entity), or an idle glance (lookYaw / lookPitch for lookT seconds).
  updateHead(dt) {
    let wy = 0, wp = 0;
    const t = this.lookAt;
    if (t && !t.dead) {
      const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
      const ty = t.eyeY ?? t.pos.y + t.h * 0.85;
      const a = angleDiff(this.yaw, Math.atan2(dx, dz));
      wy = clamp(a, -1.1, 1.1);
      // a standing mob turns its body when the head cannot reach
      if (!this.wantMove && Math.abs(a) > 1.1) this.yaw += (a - wy) * Math.min(1, dt * 3);
      wp = clamp(Math.atan2(ty - (this.pos.y + this.h), Math.hypot(dx, dz)) * 0.6, -0.8, 0.8);
    } else if (this.lookT > 0) {
      this.lookT -= dt;
      wy = this.lookYaw; wp = this.lookPitch;
    } else if (this.sleeping) wp = -0.45;
    this.headYaw += (wy - this.headYaw) * Math.min(1, dt * 6);
    this.headPitch += (wp - this.headPitch) * Math.min(1, dt * 6);
  }

  // Idle head: now and then look at a near player, otherwise glance around.
  idleLook(decide, dist, range) {
    if (!decide) return;
    const p = this.game.player, l = this.lookAt;
    if (l && (l.dead || l.death >= 0)) this.lookAt = null;
    if (l === p) { if (dist > range + 2 || p.dead || Math.random() < 0.06) this.lookAt = null; }
    else if (dist < range && !p.dead && Math.random() < 0.25) { this.lookAt = p; return; }
    else if (l && Math.random() < 0.15) this.lookAt = null;
    if (!this.lookAt && this.lookT <= 0 && Math.random() < 0.12) {
      this.lookT = rand(1, 2.5); this.lookYaw = rand(-1, 1); this.lookPitch = rand(-0.35, 0.2);
    }
  }

  // Random stroll: idle for idleT seconds, then walk to a random safe cell rMin..rMax away (inside bounds).
  wander(dt, decide, speedK = 0.45, bounds = null, ox = this.pos.x, oz = this.pos.z, rMin = 3, rMax = 10) {
    if (this.nav.active) {
      if (this.navUpdate(dt) !== 0) { this.navStop(); this.idleT = rand(2, 7); }
      return;
    }
    this.brake(dt);
    this.idleT -= dt;
    if (decide && this.idleT <= 0) {
      if (findWalkTarget(this.game.world, ox, this.pos.y + 0.3, oz, rMin, rMax, this.navProfile(), 0, 0, bounds)) this.navStroll(TARGET.x, TARGET.y, TARGET.z, this.def.speed * speedK, WANDER_NODES);
      else this.idleT = rand(1, 3);
    }
  }

  // Panic / flight: short sprints to safe cells away from the threat (fleeX, fleeZ) or anywhere.
  panicRun(dt, decide, speedK, bounds = null) {
    if (this.panic > 0) this.panic -= dt;
    const n = this.nav;
    if (n.active) {
      if (this.navUpdate(dt) !== 0) { this.navStop(); this.thinkT = 0; }
      return;
    }
    if (!decide) { this.brake(dt); return; }
    const dirX = this.hasFlee ? this.pos.x - this.fleeX : 0, dirZ = this.hasFlee ? this.pos.z - this.fleeZ : 0;
    if (findWalkTarget(this.game.world, this.pos.x, this.pos.y + 0.3, this.pos.z, 4, 9, this.navProfile(), dirX, dirZ, bounds)) {
      this.navStroll(TARGET.x, TARGET.y, TARGET.z, this.def.speed * speedK, SHORT_NODES);
    } else {
      const a = Math.random() * Math.PI * 2;
      this.steer(this.pos.x + Math.cos(a) * 3, this.pos.z + Math.sin(a) * 3, this.def.speed * speedK, dt, true);
    }
  }

  // ---------------------------------------------------------------- animals
  thinkAnimal(dt, decide, dist) {
    const g = this.game, p = g.player, def = this.def, n = this.nav;
    if (this.panic > 0) {
      this.lookAt = null; this.tempted = false;
      this.panicRun(dt, decide, 1.4);
      if (this.panic <= 0) { this.navStop(); this.idleT = rand(1, 3); }
      return;
    }
    // breeding: walk to a partner of the same kind that is also in love
    if (this.inLove > 0) {
      this.inLove -= dt;
      if (Math.random() < dt * 2.5) g.renderer.particles.hearts(this.pos.x, this.pos.y + this.h, this.pos.z, 1);
      if (decide) this.mate = g.entities.nearest(this.pos, 8, e => e !== this && e instanceof Mob && e.type === this.type && e.inLove > 0 && e.baby <= 0 && e.death < 0);
      const m = this.mate;
      if (m && !m.dead && m.death < 0 && m.inLove > 0) {
        this.lookAt = m;
        if (n.active) this.navStop();
        this.steer(m.pos.x, m.pos.z, def.speed * 0.8, dt, true);
        if (Math.hypot(m.pos.x - this.pos.x, m.pos.z - this.pos.z) < this.hw + m.hw + 0.4) this.breed(m);
        return;
      }
    }
    // tempted: follow a player holding its food (wheat; seeds for chickens)
    if (decide) {
      const held = g.inventory.held, was = this.tempted;
      this.tempted = !!(def.breed && held && def.breed.includes(held.id) && !p.dead && dist < 10);
      if (was !== this.tempted) this.navStop();
    }
    if (this.tempted) {
      this.lookAt = p;
      const hd = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
      if (hd < 2.2) { if (n.active) this.navStop(); this.brake(dt); this.faceToward(p.pos.x, p.pos.z, dt); return; }
      if (decide && (!n.active || Math.abs(n.x - Math.floor(p.pos.x)) + Math.abs(n.z - Math.floor(p.pos.z)) > 1)) this.navGo(p.pos.x, p.pos.y + 0.3, p.pos.z, def.speed * 0.7, WANDER_NODES, 1, true);
      if (n.active) { if (this.navUpdate(dt) !== 0) this.navStop(); } else this.brake(dt);
      return;
    }
    // in water: paddle to the nearest bank (the physics keeps it floating)
    if (this.inWater && !n.active && decide) {
      if (findWalkTarget(g.world, this.pos.x, this.pos.y + 0.3, this.pos.z, 1, 8, this.navProfile(), 0, 0, null, 10)) this.navStroll(TARGET.x, TARGET.y, TARGET.z, def.speed * 0.6, WANDER_NODES);
    }
    if (n.active) {
      this.lookAt = null;
      if (this.navUpdate(dt) !== 0) { this.navStop(); this.idleT = rand(2, 8); }
      return;
    }
    this.brake(dt);
    this.idleT -= dt;
    this.idleLook(decide, dist, 6);
    if (decide && this.idleT <= 0) this.pickAnimalWalk();
  }

  // Next stroll: babies stay near an adult, everyone drifts back toward its herd, otherwise a random safe cell.
  pickAnimalWalk() {
    const g = this.game, o = this.navProfile();
    let dirX = 0, dirZ = 0, rMin = 2, rMax = 8;
    const baby = this.baby > 0;
    const kin = g.entities.nearest(this.pos, 20, e => e !== this && e instanceof Mob && e.type === this.type && e.death < 0 && (!baby || e.baby <= 0));
    if (kin) {
      const kx = kin.pos.x - this.pos.x, kz = kin.pos.z - this.pos.z, kd = Math.hypot(kx, kz);
      if (kd > (baby ? 3 : 7)) { dirX = kx; dirZ = kz; rMin = Math.max(1, kd * 0.5); rMax = Math.min(12, Math.max(rMin + 1, kd - 1.5)); }
    }
    if (findWalkTarget(g.world, this.pos.x, this.pos.y + 0.3, this.pos.z, rMin, rMax, o, dirX, dirZ)) {
      this.navStroll(TARGET.x, TARGET.y, TARGET.z, this.def.speed * (baby && dirX ? 0.7 : 0.45), WANDER_NODES);
      this.lookAt = null;
    } else this.idleT = rand(1, 3);
  }

  breed(mate) {
    const g = this.game;
    this.inLove = 0; mate.inLove = 0;
    this.loveCooldown = 60; mate.loveCooldown = 60;
    const x = (this.pos.x + mate.pos.x) / 2, z = (this.pos.z + mate.pos.z) / 2;
    g.spawner.spawn(this.type, x, Math.max(this.pos.y, mate.pos.y), z, { baby: true, persistent: true });
    g.renderer.particles.hearts(x, this.pos.y + this.h, z, 6);
    g.sound.play("pop", { x, y: this.pos.y + 0.5, z });
  }

  // ---------------------------------------------------------------- villagers
  // Finds this villager's village (home = plan centre) and hands out a house and a job the first time.
  findVillage() {
    const g = this.game;
    let plan = null;
    if (this.home) {
      for (const v of g.villagesNear(this.home.x, this.home.z, 8)) if (v.plan.x === this.home.x && v.plan.z === this.home.z) plan = v.plan;
    } else {
      const near = g.villagesNear(this.pos.x, this.pos.z, 80);
      if (near.length) { plan = near[0].plan; this.home = { x: plan.x, z: plan.z }; }
    }
    if (!plan) { this.noVillage = true; return; }
    const info = villageInfo(plan), h = this.home;
    this.village = plan; this.vinfo = info;
    if (typeof h.job !== "string") {
      const k = info.count++;
      let job = JOB_ORDER[k % JOB_ORDER.length];
      if ((job === "farmer" && !info.farms.length) || (job === "smith" && !info.smiths.length) || (job === "librarian" && !info.bigs.length)) job = "worker";
      h.job = job;
      h.house = info.houses.length ? k % info.houses.length : -1;
      h.site = k;
    }
    this.house = info.houses[h.house] || null;
    this.farm = h.job === "farmer" && info.farms.length ? info.farms[(h.site | 0) % info.farms.length] : null;
  }

  // Village rectangle (plan bounds) or, for a villager without a village, a box around its home.
  bounds() {
    if (this.village) return this.village;
    if (!this.home) return null;
    if (!this.homeBox) this.homeBox = { minX: this.home.x - 24, maxX: this.home.x + 24, minZ: this.home.z - 24, maxZ: this.home.z + 24 };
    return this.homeBox;
  }
  // flight may leave the village a little
  fleeBounds() {
    const b = this.bounds();
    if (!b) return null;
    if (!this.fleeBox || this.fleeBox.src !== b) this.fleeBox = { src: b, minX: b.minX - 8, maxX: b.maxX + 8, minZ: b.minZ - 8, maxZ: b.maxZ + 8 };
    return this.fleeBox;
  }
  outside(b, margin) { return this.pos.x < b.minX - margin || this.pos.x > b.maxX + margin || this.pos.z < b.minZ - margin || this.pos.z > b.maxZ + margin; }
  inHouse(h) { return this.pos.x >= h.x0 + 1 && this.pos.x < h.x1 && this.pos.z >= h.z0 + 1 && this.pos.z < h.z1 && Math.abs(this.pos.y - h.fy) < 2; }

  thinkVillager(dt, decide, dist) {
    const g = this.game, n = this.nav;
    if (decide && !this.village && !this.noVillage) this.findVillage();
    this.closeDoorBehind(decide);
    // zombies within 8 blocks that it can see: run away from them, come back when they are gone. Safe at home
    // (walls and a closed door) it stays put unless the zombie got inside.
    if (decide) {
      const z = g.entities.nearest(this.pos, 8, e => e instanceof Mob && (e.type === "zombie" || e.type === "puffcap") && e.death < 0);
      const h = this.house;
      const safe = z && h && this.inHouse(h) && !(z.pos.x >= h.x0 && z.pos.x <= h.x1 + 1 && z.pos.z >= h.z0 && z.pos.z <= h.z1 + 1);
      if (z && !safe && this.canSee(z)) {
        if (this.fleeT <= 0) { this.navStop(); this.thinkT = 0; }
        this.fleeT = 2.5; this.fleeX = z.pos.x; this.fleeZ = z.pos.z; this.hasFlee = true;
      }
    }
    if (this.panic > 0 || this.fleeT > 0) {
      if (this.fleeT > 0) this.fleeT -= dt;
      this.talkT = 0; this.lookAt = null; this.sleeping = false;
      this.panicRun(dt, decide, 1.25, this.fleeBounds());
      if (this.panic <= 0 && this.fleeT <= 0) { this.navStop(); this.activity = ""; }
      return;
    }
    // chatting with a neighbour: stand still facing each other
    if (this.talkT > 0) {
      this.talkT -= dt;
      const o = this.talkTo;
      if (!o || o.dead || o.death >= 0) { this.talkT = 0; this.talkTo = null; }
      else { if (n.active) this.navStop(); this.brake(dt); this.lookAt = o; this.faceToward(o.pos.x, o.pos.z, dt); }
      return;
    }
    const act = this.village ? villagerActivity(g.time % 1) : "wander";
    if (act !== this.activity) {
      this.activity = act; this.navStop(); this.idleT = rand(0, 1.5);
      this.jobPos = null; this.jobTried = false; this.farmCell = null; this.bedDone = false; this.sleeping = false;
      this.nightHouse = null;
    }
    const b = this.bounds();
    // strayed out of the village: walk back to the well first
    if (act !== "home" && b && !n.active && decide && this.outside(b, 3)) {
      const c = this.meetSpot();
      this.navGo(c.x, c.y, c.z, this.def.speed * 0.6, VILLAGE_NODES, 2);
    }
    if (act === "home") return this.goHome(dt, decide, dist);
    if (act === "work") return this.doWork(dt, decide, dist);
    if (act === "meet") return this.doMeet(dt, decide, dist);
    const h = this.house;
    if (act === "wake" && h) return this.stroll(dt, decide, dist, h.ox + 0.5, h.oz + 0.5, 6);
    return this.stroll(dt, decide, dist, this.pos.x, this.pos.z, 12);
  }

  // Follows the current trip; true while walking. Finishing a trip re-decides at once.
  villagerWalk(dt) {
    const n = this.nav;
    if (!n.active) return false;
    if (this.lookAt === this.game.player && Math.hypot(this.game.player.pos.x - this.pos.x, this.game.player.pos.z - this.pos.z) > 4) this.lookAt = null;
    const s = this.navUpdate(dt);
    if (s !== 0) {
      this.navStop(); this.thinkT = Math.min(this.thinkT, 0.1); this.lastTrip = s;
      if (s < 0) this.idleT = Math.max(this.idleT, rand(2, 4)); // unreachable: do not ask again at once
      return false;
    }
    return true;
  }

  // Strolls around (ox, oz) inside the village, idling and chatting in between.
  stroll(dt, decide, dist, ox, oz, r) {
    if (this.villagerWalk(dt)) return;
    this.brake(dt);
    this.idleT -= dt;
    this.idleLook(decide, dist, 8);
    if (!decide || this.idleT > 0) return;
    this.idleT = rand(2, 6);
    if (Math.random() < 0.3 && this.trySocial()) return;
    if (findWalkTarget(this.game.world, ox, this.pos.y + 0.3, oz, 2, r, NAV.villager, 0, 0, this.bounds())) this.navStroll(TARGET.x, TARGET.y, TARGET.z, this.def.speed * 0.45, WANDER_NODES);
  }

  // A cell next to the well (village meeting point).
  meetSpot() {
    const c = this.meetCell, plan = this.village, w = this.vinfo && this.vinfo.well;
    const cx = plan ? plan.x - 0.5 : this.pos.x, cz = plan ? plan.z - 0.5 : this.pos.z;
    const ry = w ? w.y + 1 : Math.floor(this.pos.y);
    if (findWalkTarget(this.game.world, cx, ry, cz, 3, 5, NAV.villager, 0, 0, null, 8)) { c.x = TARGET.x; c.y = TARGET.y; c.z = TARGET.z; }
    else { c.x = Math.floor(cx); c.y = ry; c.z = Math.floor(cz) + 3; }
    return c;
  }

  doMeet(dt, decide, dist) {
    if (this.villagerWalk(dt)) return;
    this.brake(dt);
    this.idleT -= dt;
    this.idleLook(decide, dist, 8);
    if (!decide || this.idleT > 0) return;
    this.idleT = rand(4, 9);
    const plan = this.village;
    const far = !plan || Math.hypot(plan.x - this.pos.x, plan.z - this.pos.z) > 7;
    if (!far && Math.random() < 0.55 && this.trySocial()) return;
    const c = this.meetSpot();
    this.navGo(c.x, c.y, c.z, this.def.speed * (far ? 0.55 : 0.4), far ? VILLAGE_NODES : WANDER_NODES, 0);
  }

  // Starts a short chat with an idle villager nearby (both stop and face each other).
  trySocial() {
    const g = this.game;
    const o = g.entities.nearest(this.pos, 5, e => e !== this && e instanceof Mob && e.def.villager && e.death < 0 && e.talkT <= 0 && !e.nav.active && e.panic <= 0 && e.fleeT <= 0 && !e.sleeping);
    if (!o) return false;
    const t = rand(3, 6);
    this.talkTo = o; this.talkT = t; o.talkTo = this; o.talkT = t;
    this.navStop(); o.navStop();
    if (Math.random() < 0.5) g.sound.play("villager", { x: this.pos.x, y: this.pos.y + 1.6, z: this.pos.z, volume: 0.5 });
    return true;
  }

  // Tonight's house: its own, unless the cell behind the door is blocked (a bed foot can end up there, or the
  // player built something); then the nearest house that can be entered.
  homeFor() {
    const h = this.house, v = this.game.world.v;
    if (!h || standAt(v, h.ix, h.fy, h.iz, NAV.villager)) return h;
    let best = h, bd = 1e9;
    for (const o of this.vinfo.houses) {
      const d = Math.hypot(o.dx - this.pos.x, o.dz - this.pos.z);
      if (o !== h && d < bd && standAt(v, o.ix, o.fy, o.iz, NAV.villager)) { best = o; bd = d; }
    }
    return best;
  }

  // Dusk and night: walk home through the door (opening and closing it), then stay inside by the bed.
  goHome(dt, decide, dist) {
    if (this.nightHouse === null && this.house) this.nightHouse = this.homeFor();
    const g = this.game, h = this.nightHouse, n = this.nav;
    if (!h) return this.stroll(dt, decide, dist, this.village ? this.village.x : this.pos.x, this.village ? this.village.z : this.pos.z, 4);
    const night = (g.time % 1) > 0.52;
    if (!this.inHouse(h)) {
      this.sleeping = false;
      if (this.villagerWalk(dt)) return;
      this.brake(dt);
      this.idleLook(decide, dist, 6);
      if (decide && (n.waitT -= THINK_MIN) <= 0) {
        // give up for a while when the way home is blocked (house broken or walled in)
        if (this.lastTrip === -1) { this.lastTrip = 0; n.waitT = rand(4, 8); return; }
        this.navGo(h.ix, h.fy, h.iz, this.def.speed * 0.55, VILLAGE_NODES, 0);
      }
      return;
    }
    if (this.villagerWalk(dt)) return;
    this.brake(dt);
    this.idleT -= dt;
    this.sleeping = night && this.bedDone;
    if (this.sleeping) this.lookAt = null; else this.idleLook(decide, dist, 6);
    if (!decide || this.idleT > 0) return;
    // first next to the bed, later (before dark) a few steps around the room
    const c = this.cell;
    if (!this.bedDone) {
      this.bedDone = true;
      if (this.bedSide(h, c)) { this.navGo(c.x, c.y, c.z, this.def.speed * 0.4, SHORT_NODES, 0); this.idleT = rand(8, 15); return; }
    }
    this.idleT = night ? rand(30, 60) : rand(5, 10);
    if (!night && this.roomCell(h, c)) this.navGo(c.x, c.y, c.z, this.def.speed * 0.35, SHORT_NODES, 0);
  }
  // a free cell beside the bed of house h (written to c)
  bedSide(h, c) {
    const w = this.game.world, v = w.v, y = h.fy;
    for (let x = h.x0 + 1; x < h.x1; x++) for (let z = h.z0 + 1; z < h.z1; z++) {
      if (!blocks[w.getBlock(x, y, z)].bed) continue;
      for (const [dx, dz] of FDIR) {
        if (standAt(v, x + dx, y, z + dz, NAV.villager) && x + dx > h.x0 && x + dx < h.x1 && z + dz > h.z0 && z + dz < h.z1) { c.x = x + dx; c.y = y; c.z = z + dz; return true; }
      }
    }
    return false;
  }
  // a random free cell inside house h (written to c)
  roomCell(h, c) {
    const v = this.game.world.v;
    for (let t = 0; t < 5; t++) {
      const x = h.x0 + 1 + ((Math.random() * (h.x1 - h.x0 - 1)) | 0), z = h.z0 + 1 + ((Math.random() * (h.z1 - h.z0 - 1)) | 0);
      if (standAt(v, x, h.fy, z, NAV.villager)) { c.x = x; c.y = h.fy; c.z = z; return true; }
    }
    return false;
  }

  // First block matching pred inside piece p (the floor layer above its floor), as {x, y, z}, or null.
  scanPiece(p, pred) {
    const w = this.game.world;
    for (let y = p.y + 1; y <= p.y + 2; y++)
      for (let x = p.x0; x <= p.x1; x++) for (let z = p.z0; z <= p.z1; z++)
        if (pred(w.getBlock(x, y, z))) return { x, y, z };
    return null;
  }
  // Job site block for today: smith = furnace, librarian = bookshelf, others = crafting table / chest at home.
  findJobSite() {
    const info = this.vinfo, h = this.home, job = h && h.job;
    if (!info) return null;
    const site = (h.site | 0);
    let pos = null;
    if (job === "smith" && info.smiths.length) pos = this.scanPiece(info.smiths[site % info.smiths.length], isFurnace);
    else if (job === "librarian" && info.bigs.length) pos = this.scanPiece(info.bigs[site % info.bigs.length], isBookshelf);
    if (!pos && this.house) pos = this.scanPiece(this.house.piece, isWorkBlock);
    return pos;
  }

  doWork(dt, decide, dist) {
    if (this.farm) return this.doFarm(dt, decide, dist);
    if (decide && !this.jobTried) { this.jobTried = true; this.jobPos = this.findJobSite(); }
    const j = this.jobPos, h = this.house;
    if (!j) return this.stroll(dt, decide, dist, h ? h.ox + 0.5 : this.pos.x, h ? h.oz + 0.5 : this.pos.z, 6);
    if (this.villagerWalk(dt)) return;
    this.brake(dt);
    const jd = Math.hypot(j.x + 0.5 - this.pos.x, j.z + 0.5 - this.pos.z);
    if (jd < 2.2) {
      // at the job site: face it and work now and then; only a player right next to it gets a look
      this.faceToward(j.x + 0.5, j.z + 0.5, dt);
      if (decide && Math.random() < 0.12) this.attackAnim = 1;
      this.idleLook(decide, dist, 3);
    } else this.idleLook(decide, dist, 8);
    this.idleT -= dt;
    if (!decide || this.idleT > 0) return;
    this.idleT = rand(5, 12);
    if (jd < 2.5 && Math.random() < 0.35) {
      if (findWalkTarget(this.game.world, j.x + 0.5, j.y, j.z + 0.5, 2, 5, NAV.villager, 0, 0, this.bounds())) { this.navStroll(TARGET.x, TARGET.y, TARGET.z, this.def.speed * 0.4, WANDER_NODES); this.idleT = rand(1, 3); }
    } else if (jd >= 2.2) this.navGo(j.x, j.y, j.z, this.def.speed * 0.5, VILLAGE_NODES, 1);
  }

  // Farmers harvest ripe wheat (wheat_3) and replant seeds, and sow bare farmland, as in Minecraft.
  doFarm(dt, decide, dist) {
    const f = this.farm;
    if (this.villagerWalk(dt)) return;
    this.brake(dt);
    const c = this.farmCell;
    if (c) {
      const d = Math.hypot(c.x + 0.5 - this.pos.x, c.z + 0.5 - this.pos.z);
      if (d < 1.9 && Math.abs(c.y - this.pos.y) < 1.6) {
        this.faceToward(c.x + 0.5, c.z + 0.5, dt);
        this.lookAt = null; this.lookT = 0.3; this.lookYaw = 0; this.lookPitch = -0.5;
        this.workT -= dt;
        if (this.workT <= 0) { this.tendCrop(c); this.farmCell = null; this.idleT = rand(0.4, 1.2); }
        return;
      }
      this.farmCell = null; // could not get there
    }
    this.idleT -= dt;
    this.idleLook(decide, dist, 4);
    if (!decide || this.idleT > 0) return;
    if (this.findCropWork(f, this.cell)) {
      this.farmCell = this.cell; this.workT = rand(0.5, 1);
      if (Math.hypot(this.cell.x + 0.5 - this.pos.x, this.cell.z + 0.5 - this.pos.z) >= 1.5) this.navGo(this.cell.x, this.cell.y, this.cell.z, this.def.speed * 0.5, VILLAGE_NODES, 1);
      return;
    }
    // nothing to do: stroll beside the farm
    this.idleT = rand(4, 9);
    if (findWalkTarget(this.game.world, (f.x0 + f.x1) / 2, f.y + 1, (f.z0 + f.z1) / 2, 2, 6, NAV.villager, 0, 0, this.bounds())) this.navStroll(TARGET.x, TARGET.y, TARGET.z, this.def.speed * 0.4, WANDER_NODES);
  }
  // Nearest ripe wheat (else bare farmland) on farm f, written to c.
  findCropWork(f, c) {
    const w = this.game.world, y = f.y + 1;
    let best = 1e9, bestPlant = 1e9, found = 0;
    for (let x = f.x0 + 1; x < f.x1; x++) for (let z = f.z0 + 1; z < f.z1; z++) {
      const id = w.getBlock(x, y, z);
      const d = (x + 0.5 - this.pos.x) ** 2 + (z + 0.5 - this.pos.z) ** 2;
      if (id === B.wheat_3) { if (d < best) { best = d; c.x = x; c.y = y; c.z = z; found = 2; } }
      else if (found < 2 && id === B.air && d < bestPlant && w.getBlock(x, y - 1, z) === B.farmland) { bestPlant = d; c.x = x; c.y = y; c.z = z; found = 1; }
    }
    return found > 0;
  }
  tendCrop(c) {
    const g = this.game, w = g.world;
    const id = w.getBlock(c.x, c.y, c.z), soil = w.getBlock(c.x, c.y - 1, c.z) === B.farmland;
    if (id === B.wheat_3) {
      g.breakBlock(c.x, c.y, c.z, { drops: false });
      if (soil) w.setBlock(c.x, c.y, c.z, B.wheat_0);
      this.attackAnim = 1;
    } else if (id === B.air && soil) {
      w.setBlock(c.x, c.y, c.z, B.wheat_0);
      g.sound.play("place:grass", { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5, volume: 0.6 });
      this.attackAnim = 1;
    }
  }

  // ---------------------------------------------------------------- hostile mobs
  setChasing(on) { if (this.chasing !== on) { this.chasing = on; this.navStop(); this.pathT = 0; } }

  thinkHostile(dt, decide, dist, p) {
    const g = this.game, def = this.def;
    this.lookAt = dist < 8 ? p : null;
    // notices a player it can see within its sense range, or hears one within HEAR blocks; hunts until FORGET
    const tp = !p.dead && !p.creative && dist < (this.aggro ? FORGET : Math.max(HEAR, def.sense || HEAR));
    if (!tp) this.aggro = false;
    this.seeTimer = (this.seeTimer || 0) - dt;
    if (tp && this.seeTimer <= 0) { this.seeTimer = 0.3; this.sees = this.canSee(p); }
    if (tp && (this.sees || dist < HEAR)) this.aggro = true;
    if (tp && this.aggro) {
      this.setChasing(true);
      if (def.spores) return this.thinkPuffcap(dt, p);
      if (def.ranged) return this.thinkSkeleton(dt, dist, p);
      return this.thinkZombie(dt, p);
    }
    // zombies also go for villagers
    if (this.type === "zombie") {
      this.villagerTimer = (this.villagerTimer || 0) - dt;
      if (this.villagerTimer <= 0) {
        this.villagerTimer = 1;
        this.target = g.entities.nearest(this.pos, 16, e => e instanceof Mob && e.def.villager && e.death < 0);
      }
      if (this.target && !this.target.dead && this.target.death < 0) {
        this.setChasing(true);
        this.seeTimer2 = (this.seeTimer2 || 0) - dt;
        if (this.seeTimer2 <= 0) { this.seeTimer2 = 0.4; this.sees = this.canSee(this.target); }
        return this.thinkZombie(dt, this.target);
      }
    }
    this.setChasing(false);
    if (this.charge > 0) this.charge = Math.max(0, this.charge - dt * 2);
    if (def.spores) this.puffCooldown -= dt;
    return this.wander(dt, decide, 0.45, null, this.pos.x, this.pos.z, 3, 10);
  }

  // Moves toward target t: straight at it when it is close, seen and level, otherwise along an A* path that is
  // re-planned every second or so (ai.js shares the search budget between all mobs).
  navTo(t, speed, dt) {
    const hd = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z), dy = t.pos.y - this.pos.y;
    const n = this.nav;
    // in sight on level ground: run straight at it
    if (hd < 14 && Math.abs(dy) < 1.2 && this.sees) { if (n.active) this.navStop(); this.steer(t.pos.x, t.pos.z, speed, dt, false); return; }
    this.pathT = (this.pathT || 0) - dt;
    if (this.pathT <= 0 && (!n.active || Math.abs(n.x - Math.floor(t.pos.x)) + Math.abs(n.z - Math.floor(t.pos.z)) > 1)) {
      this.pathT = 0.9 + Math.random() * 0.5;
      this.navGo(t.pos.x, t.pos.y + 0.3, t.pos.z, speed, CHASE_NODES, 1, true);
    }
    if (n.active) { n.speed = speed; if (this.navUpdate(dt) === 0) return; this.navStop(); }
    this.steer(t.pos.x, t.pos.z, speed, dt, false);
  }

  // Chases and hits a target (the player or a villager).
  thinkZombie(dt, t) {
    this.attackCooldown -= dt;
    const hd = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
    const reach = this.hw + (t.hw || 0.3) + 0.9;
    if (hd > reach * 0.6) this.navTo(t, this.def.speed, dt);
    else { this.brake(dt); this.yaw += angleDiff(this.yaw, Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z)) * Math.min(1, dt * 8); }
    if (hd < reach && Math.abs(t.pos.y - this.pos.y) < 1.8 && this.attackCooldown <= 0) {
      this.attackCooldown = 1;
      this.attackAnim = 1;
      if (t === this.game.player) t.damage(this.def.damage, "zombie", this);
      else t.hurt(this.def.damage, this.pos, 1, "zombie");
    }
  }

  thinkSkeleton(dt, dist, p) {
    const hd = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    const want = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    if (hd > 12 || !this.sees) this.navTo(p, this.def.speed, dt);
    else {
      if (this.nav.active) this.navStop();
      if (hd < 6) this.steer(this.pos.x - (p.pos.x - this.pos.x), this.pos.z - (p.pos.z - this.pos.z), this.def.speed, dt, true);
      else {
        // strafe sideways while keeping the bow on the player
        const side = Math.sin(this.age * 0.7) > 0 ? 1 : -1;
        const sx = this.pos.x + Math.cos(want) * side * 3, sz = this.pos.z - Math.sin(want) * side * 3;
        this.steer(sx, sz, this.def.speed * 0.5, dt, true);
      }
    }
    this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * 10);
    this.shootCooldown -= dt;
    if (this.shootCooldown <= 0 && hd < 16 && this.sees && this.canSee(p)) {
      this.shootCooldown = rand(1.8, 2.6);
      const ex = this.pos.x, ey = this.pos.y + 1.5, ez = this.pos.z;
      const tx = p.pos.x - ex, ty = p.pos.y + 1.2 - ey, tz = p.pos.z - ez;
      const d = Math.max(1, Math.hypot(tx, ty, tz));
      const speed = 22, t = d / speed;
      const spread = 0.06;
      const vx = (tx / t) + rand(-1, 1) * spread * speed, vz = (tz / t) + rand(-1, 1) * spread * speed;
      const vy = ty / t + 0.5 * 20 * t;
      this.game.entities.spawnArrow(ex + Math.sin(this.yaw) * 0.5, ey, ez + Math.cos(this.yaw) * 0.5, vx, vy, vz, this);
    }
  }

  // Puffcap: hops up to the player, swells for a moment (its spots flicker), then puffs a spore cloud and backs off.
  thinkPuffcap(dt, p) {
    const g = this.game;
    this.puffCooldown -= dt;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, hd = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    if (this.charge > 0) {
      this.brake(dt);
      this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * 8);
      this.charge += dt / 0.9;
      if (this.charge >= 1) this.puff();
      return;
    }
    if (this.retreat > 0) {
      this.retreat -= dt;
      if (this.nav.active) this.navStop();
      this.steer(this.pos.x - dx, this.pos.z - dz, this.def.speed, dt, true);
      return;
    }
    if (hd < 3 && Math.abs(p.pos.y - this.pos.y) < 2.5 && this.puffCooldown <= 0 && this.onGround) {
      this.charge = 0.001;
      g.sound.play("puffcap_swell", { x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z });
      return;
    }
    if (hd > 1.5) this.navTo(p, this.def.speed, dt);
    else { this.brake(dt); this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * 6); }
  }

  puff() {
    const g = this.game;
    this.charge = 0;
    this.puffCooldown = rand(6, 8);
    this.retreat = 1.4;
    g.entities.spawnSpores(this.pos.x, this.pos.y + 0.5, this.pos.z, 2.6, 6);
    g.sound.play("spore_puff", { x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z });
  }

  // home = { x, z } village centre, plus (villagers, since 1.x) house / job / site assignments
  toJSON() {
    return { kind: "mob", type: this.type, x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, health: this.health, baby: this.baby, home: this.home };
  }
}

// ---------------------------------------------------------------- spawning
const HOSTILE_CAP = { peaceful: 0, easy: 14, normal: 25, hard: 34 };
export class MobSpawner {
  constructor(game) {
    this.game = game;
    this.hostileTimer = 2;
    this.passiveTimer = 0.5;
    this.villageTimer = 1;
    this.boost = 12; // fast initial passive spawning so the first view has animals
    this.list = [];  // live mobs, refilled every frame (no new array per frame)
  }

  get mobs() { return this.game.entities.list.filter(e => e instanceof Mob && !e.dead); }

  update(dt) {
    const g = this.game;
    resetPathBudget();
    if (this.boost > 0) this.boost -= dt;
    this.hostileTimer -= dt;
    this.passiveTimer -= dt;
    this.villageTimer -= dt;
    const mobs = this.list;
    mobs.length = 0;
    let hostiles = 0, wild = 0;
    for (const e of g.entities.list) {
      if (e.dead || !(e instanceof Mob)) continue;
      mobs.push(e);
      if (e.def.hostile) hostiles++; else if (!e.persistent) wild++;
    }
    const p = g.player;
    // mobs push each other apart instead of overlapping
    for (let i = 0; i < mobs.length; i++) for (let j = i + 1; j < mobs.length; j++) {
      const a = mobs[i], b = mobs[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const min = a.hw + b.hw;
      if (Math.abs(dx) > min || Math.abs(dz) > min || Math.abs(b.pos.y - a.pos.y) > 1) continue;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d >= min) continue;
      const k = ((min - d) * 0.5 * Math.min(1, dt * 10)) / d;
      const ag = a.onGround, bg = b.onGround;
      moveBox(g.world, a, -dx * k, 0, -dz * k);
      moveBox(g.world, b, dx * k, 0, dz * k);
      a.onGround = ag; b.onGround = bg;
    }
    // despawn (persistent mobs - villagers, tamed, bred or fed animals - never despawn)
    for (const m of mobs) {
      if (m.def.hostile && g.difficulty === "peaceful") { m.remove(); continue; }
      if (m.persistent) continue;
      const d = Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z);
      if (m.def.hostile) {
        if (d > 64 || (d > 32 && Math.random() < dt / 30)) m.remove();
      } else if (d > (g.settings.renderDistance + 1) * 16) m.remove();
    }
    if (this.hostileTimer <= 0) {
      this.hostileTimer = 1;
      // difficulty (meta.difficulty): no hostile mobs in Peaceful, fewer in Easy, more in Hard
      const cap = HOSTILE_CAP[g.difficulty] ?? 25;
      if (hostiles < cap) this.trySpawnHostile();
    }
    if (this.passiveTimer <= 0) {
      this.passiveTimer = this.boost > 0 ? 0.3 : 4;
      if (wild < 16) this.trySpawnPassive();
    }
    if (this.villageTimer <= 0) { this.villageTimer = 2; this.populateVillages(); }
  }

  spawn(type, x, y, z, opts = {}) {
    const g = this.game;
    if (opts.egg) opts.persistent = true;
    return g.entities.add(new Mob(g, type, x, y, z, opts));
  }

  spawnSaved(d) {
    if (!MOBS[d.type]) return null;
    const opts = { ...d, persistent: true };
    const m = this.spawn(d.type, d.x, d.y, d.z, opts);
    m.baby = d.baby || 0;
    m.applySize();
    return m;
  }

  ring(minR, maxR) {
    const p = this.game.player;
    const a = Math.random() * Math.PI * 2, r = rand(minR, maxR);
    return { x: Math.floor(p.pos.x + Math.cos(a) * r), z: Math.floor(p.pos.z + Math.sin(a) * r) };
  }

  freeAt(x, y, z) {
    const w = this.game.world;
    const a = w.getBlock(x, y, z), b = w.getBlock(x, y + 1, z);
    return !COLLIDE[a] && !COLLIDE[b] && !isLiquid(a) && !isLiquid(b);
  }

  trySpawnHostile() {
    const g = this.game, w = g.world, p = g.player;
    const { x, z } = this.ring(18, 44);
    if (!w.isLoaded(x, z) || !w.v.light(x, 64, z)) return;
    const skySub = Math.round((1 - (g.daylight - 0.25) / 0.75) * 11);
    const y0 = Math.max(1, Math.floor(p.pos.y) - 24), y1 = Math.min(HEIGHT - 3, Math.floor(p.pos.y) + 24);
    for (let y = y1; y >= y0; y--) {
      const below = w.getBlock(x, y - 1, z);
      if (!SOLID[below] || below === B.barrier || !this.freeAt(x, y, z)) continue;
      const l = w.getLight(x, y, z);
      const eff = Math.max((l >> 4) - skySub, l & 15);
      if (eff > 7) continue;
      let r = Math.random(), type = HOSTILE[0][0];
      for (const [t, wgt] of HOSTILE) { if ((r -= wgt) <= 0) { type = t; break; } }
      this.spawn(type, x + 0.5, y, z + 0.5);
      return;
    }
  }

  trySpawnPassive() {
    const g = this.game, w = g.world;
    const { x, z } = this.boost > 0 ? this.ring(10, 40) : this.ring(24, 64);
    if (!w.isLoaded(x, z) || !w.v.light(x, 64, z)) return;
    const y = w.topY(x, z) + 1;
    if (y <= 0 || w.getBlock(x, y - 1, z) !== B.grass || !this.freeAt(x, y, z)) return;
    if (w.skyLight(x, y, z) < 9) return;
    const type = PASSIVE[(Math.random() * PASSIVE.length) | 0];
    const n = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const sx = x + ((Math.random() * 5) | 0) - 2, sz = z + ((Math.random() * 5) | 0) - 2;
      const sy = w.topY(sx, sz) + 1;
      if (sy > 0 && w.getBlock(sx, sy - 1, sz) === B.grass && this.freeAt(sx, sy, sz)) this.spawn(type, sx + 0.5, sy, sz + 0.5);
    }
  }

  // Each village gets its villagers once, when the player first comes near it.
  populateVillages() {
    const g = this.game, w = g.world, p = g.player;
    if (g.meta.type !== "normal") return;
    const meta = g.meta;
    meta.villages = meta.villages || {};
    for (const { key, plan } of g.villagesNear(p.pos.x, p.pos.z, 96)) {
      if (meta.villages[key]) continue;
      if (!w.isLoaded(plan.x, plan.z) || !w.v.light(plan.x, 64, plan.z)) continue;
      let placed = 0;
      for (let tries = 0; tries < 60 && placed < plan.villagers; tries++) {
        const x = plan.x + ((Math.random() * 24) | 0) - 12, z = plan.z + ((Math.random() * 24) | 0) - 12;
        if (!w.isLoaded(x, z)) continue;
        const h = g.column(x, z).h;
        for (let y = Math.max(1, h - 2); y <= h + 4; y++) {
          if (!SOLID[w.getBlock(x, y - 1, z)] || !this.freeAt(x, y, z) || w.skyLight(x, y, z) < 4) continue;
          this.spawn("villager", x + 0.5, y, z + 0.5, { home: { x: plan.x, z: plan.z } });
          placed++;
          break;
        }
      }
      if (placed) meta.villages[key] = true;
    }
  }
}
