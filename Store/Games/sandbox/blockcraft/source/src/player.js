// The player: input -> movement, survival stats, burning, spores, sleeping and experience (riding is not part of this
// version). Experience follows Minecraft: points fill the bar, levels cost 2L+7 / 5L-38 / 9L-158 points, all of it is
// lost on death. The items the player has ever held (recipe unlocks) and the advancements are saved with the player.
// Armor (inventory slots 36-39) softens hits with Minecraft's formula and wears down; a raised shield (sneaking, or
// holding use with a shield in either hand) blocks hits from the front.
import { blocks, B, itemDef } from "./registry.js";
import { OFFHAND } from "./inventory.js";
import { moveBoxStep, hasGround, liquidContact, touchesHurtful, touchingIds, boxBlocked } from "./physics.js";

export const GRAVITY = 32, JUMP_VELOCITY = 9, WALK_SPEED = 4.3, SPRINT_SPEED = 5.6, SNEAK_SPEED = 1.3, FLY_SPEED = 11;
export const TERMINAL_VELOCITY = 60, PLAYER_WIDTH = 0.6, PLAYER_HEIGHT = 1.8, EYE_HEIGHT = 1.62, SNEAK_EYE_HEIGHT = 1.32;
export const MAX_HEALTH = 20, MAX_FOOD = 20, MAX_AIR = 10;
const STEP_HEIGHT = 0.6;
const LADDER_UP = 2.4, LADDER_DOWN = 3;
const MAX_LEVEL = 9999;
// damage armor does not soften (Minecraft: starvation, drowning, the void, burning, falling, magic)
const ARMOR_BYPASS = new Set(["starve", "drown", "void", "fire", "fall", "spores"]);
// world difficulty (meta.difficulty): damage dealt by hostile mobs; Peaceful has no hostile mobs at all
const HOSTILE_CAUSE = new Set(["zombie", "skeleton"]);
const DIFF_DAMAGE = { peaceful: 0.5, easy: 0.6, normal: 1, hard: 1.5 };
const SHIELD_DELAY = 0.25;   // a shield blocks once it has been up this long (Minecraft: 5 ticks)
const ARMOR_TMP = { points: 0, toughness: 0 };

// points needed to go from `level` to the next one (Minecraft's curve)
export function xpForLevel(level) {
  return level >= 31 ? 9 * level - 158 : level >= 16 ? 5 * level - 38 : 2 * level + 7;
}
let levelSound = null;   // a dedicated level-up sound when the bundle has one, else the pickup pop

export class Player {
  constructor(game) {
    this.game = game;
    this.pos = { x: 0, y: 80, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.hw = PLAYER_WIDTH / 2;
    this.h = PLAYER_HEIGHT;
    this.yaw = 0; this.pitch = 0;
    this.onGround = false; this.collidedH = false; this.hitCeiling = false;
    this.flying = false; this.sneaking = false; this.sprinting = false;
    this.health = MAX_HEALTH; this.food = MAX_FOOD; this.saturation = 5; this.exhaustion = 0;
    this.air = MAX_AIR;
    this.timers = { air: 0, drown: 0, regen: 0, starve: 0, lava: 0.5, cactus: 0.5, burn: 0, inFire: 0.5, spore: 0 };
    this.spores = 0;     // seconds of spore sickness left: slower, no sprinting, a slow drain down to one heart
    this.fallDistance = 0;
    this.invuln = 0; this.hurtTime = 0; this.hurtTilt = 0;
    this.dead = false; this.deathCause = "";
    this.inWater = false; this.eyeInWater = false; this.inLava = false; this.onLadder = false;
    this.fireTime = 0;
    this.eye = EYE_HEIGHT;
    this.walkDist = 0; this.stepDist = 0; this.bobAmount = 0;
    this.fov = 1;
    this.spawn = { x: 0, y: 80, z: 0 };
    this.bed = null;
    this.sleeping = null;
    this.xp = 0;           // points into the current level
    this.level = 0;
    this.xpTotal = 0;      // all points since the last death (the death screen's score)
    this.score = 0;        // xpTotal at the last death
    this.xpGainT = 0;      // seconds since points were last gained (HUD shimmer)
    this.levelUpT = 9;     // seconds since the last level up (HUD pop)
    this.seen = new Set(); // item ids the player has held (recipe unlocks)
    this.seenReady = true; // false: an old save without the list; the HUD fills it quietly once
    this.adv = new Set();  // advancement keys
    this.blocking = false; // shield raised
    this.blockT = 0;       // seconds the shield has been up
    this.blockFlash = 0;   // a hit was just blocked (HUD / hand feedback)
  }

  // armor points (0..20) and toughness of what is worn
  get armorPoints() { return this.game.inventory.armorStats(ARMOR_TMP).points; }
  armorStats() { return this.game.inventory.armorStats(ARMOR_TMP); }

  // the inventory slot of a shield in the main hand or the off-hand, else -1
  shieldSlot() {
    const inv = this.game.inventory, h = inv.held;
    if (h && itemDef(h.id)?.shield) return inv.selected;
    const o = inv.slots[OFFHAND];
    return o && itemDef(o.id)?.shield ? OFFHAND : -1;
  }

  // Equipment controls, once per frame: use with armor in hand puts it on (like Minecraft), X swaps the hands, and
  // the shield goes up while sneaking or while use is held (with an empty hand, a tool or the shield in the main hand).
  updateEquipment(dt, input) {
    const g = this.game, inv = g.inventory, it = g.interaction;
    const held = inv.held, hdef = held ? itemDef(held.id) : null;
    if (typeof input.swapPressed === "function" && input.swapPressed()) {
      inv.swapOffhand();
      g.sound.play("click", { volume: 0.4 });
    }
    if (hdef && hdef.armor) {
      const t = it ? it.target : null;
      const tap = !!input.touchTap && !(t && t.kind === "entity");
      // using a workbench, chest, door or bed still works with armor in hand
      const blockUse = t && t.kind === "block" && !this.sneaking && (blocks[t.id].use || blocks[t.id].door || blocks[t.id].bed);
      if ((input.usePressed() || tap) && !blockUse && inv.equipHeld()) {
        g.sound.play(hdef.armor.tier === 0 ? "step:wool" : "step:stone", { volume: 0.9 });
        if (g.renderer && g.renderer.hand) g.renderer.hand.swing();
      }
    }
    const ss = this.shieldSlot();
    let up = false;
    if (ss >= 0 && !this.flying && !this.sleeping) {
      const busy = it && (it.eating || it.drawing);
      const freeHand = !hdef || !!hdef.tool || !!hdef.shield;
      up = this.sneaking || (input.useHeld() && freeHand && !busy);
    }
    this.blocking = up;
    this.blockT = up ? this.blockT + dt : 0;
    if (this.blockFlash > 0) this.blockFlash -= dt;
  }

  // true when the shield is up and the hit comes from in front of the player
  shieldBlocks(source, cause) {
    if (!this.blocking || this.blockT < SHIELD_DELAY || !source || ARMOR_BYPASS.has(cause)) return false;
    let dx, dz;
    if (source.vel && (cause === "arrow" || cause === "skeleton") && (source.vel.x || source.vel.z)) { dx = -source.vel.x; dz = -source.vel.z; }
    else if (source.pos) { dx = source.pos.x - this.pos.x; dz = source.pos.z - this.pos.z; }
    else return false;
    // facing: (-sin yaw, -cos yaw); the front half blocks
    return -Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz > 0;
  }

  // 0..1 fill of the experience bar
  get xpProgress() { return Math.max(0, Math.min(1, this.xp / xpForLevel(this.level))); }

  // Experience points (mob kills, ores, smelting...). Several levels at once are fine.
  addXp(n) {
    n = Math.floor(n);
    if (!(n > 0) || this.dead) return;
    this.xp += n; this.xpTotal += n;
    this.xpGainT = 0;
    let up = 0;
    while (this.xp >= xpForLevel(this.level) && this.level < MAX_LEVEL) { this.xp -= xpForLevel(this.level); this.level++; up++; }
    const snd = this.game.sound;
    if (up) {
      if (levelSound === null) {
        try { levelSound = fs.exists("bundle:/sounds/levelup.ogg") ? "levelup" : "pop"; } catch (e) { levelSound = "pop"; }
      }
      this.levelUpT = 0;
      snd.play(levelSound, { volume: this.level % 5 === 0 ? 1 : 0.75 });
      const hud = this.game.hud;
      if (hud && typeof hud.onLevelUp === "function") hud.onLevelUp(this);
    } else snd.play("click", { volume: 0.22 });
  }

  // all experience is gone (death)
  clearXp() { this.xp = 0; this.level = 0; this.xpTotal = 0; }

  get creative() { return this.game.mode === "creative"; }
  get eyeY() { return this.pos.y + this.eye; }

  lookDir() {
    const cp = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp };
  }

  update(dt, input, settings) {
    if (this.dead) return;
    const world = this.game.world;
    if (this.sleeping) { this.sleeping.t += dt; return; }
    const zoom = 1 - this.game.interaction.bowProgress * 0.5;
    const [dyaw, dpitch] = input.look(dt, settings.sensitivity * zoom, (settings.touchSens ?? 1) * zoom);
    this.yaw += dyaw;
    this.pitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, this.pitch + (settings.invertY ? -dpitch : dpitch)));

    const [strafe, fwd] = input.move();
    const jumpPressed = input.jumpPressed();
    const jump = input.jumpHeld();
    let shift = input.sneakHeld();

    if (this.creative) {
      if (jumpPressed && input.doubleJump) {
        this.flying = !this.flying; this.vel.y = 0; input.doubleJump = false;
        if (this.flying) { input.sneakToggle = false; shift = input.key("shift") || input.key("lshift"); }   // a sneak left on would pull the flight down
      }
    } else this.flying = false;
    this.sneaking = shift && !this.flying;
    this.updateEquipment(dt, input);

    const canSprint = fwd > 0.5 && !this.sneaking && !this.blocking && (this.creative || this.food > 6) && this.spores <= 0;
    if (canSprint && input.sprintPressed()) this.sprinting = !this.sprinting;
    if (canSprint && settings.autoSprint && fwd > 0.97) this.sprinting = true;
    if (canSprint && input.touchSprint) this.sprinting = true;   // touch stick pushed past the top of its ring
    if (!canSprint || (this.collidedH && !this.flying)) this.sprinting = false;

    const liq = liquidContact(world, this, this.eyeY);
    const wasInWater = this.inWater;
    this.inWater = liq.water; this.inLava = liq.lava; this.eyeInWater = liq.eyeWater;
    if (this.inWater && !wasInWater && this.vel.y < -4) this.game.sound.play("splash");
    const feet = world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.01), Math.floor(this.pos.z));
    this.onLadder = !!blocks[feet].climbable && !this.flying;

    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let dx = -s * fwd + c * strafe, dz = -c * fwd - s * strafe;
    const len = Math.hypot(dx, dz);
    if (len > 1) { dx /= len; dz /= len; }
    const liquid = this.inWater || this.inLava;
    let speed;
    if (this.flying) speed = FLY_SPEED * (this.sprinting ? 2 : 1);
    else if (liquid) speed = this.inLava ? 1.2 : this.sprinting ? 3 : 2.2;
    else if (this.sneaking || this.blocking) speed = SNEAK_SPEED;
    else if (this.sprinting) speed = SPRINT_SPEED;
    else speed = WALK_SPEED;
    if (this.spores > 0 && !this.flying) speed *= 0.55;
    // cobwebs hold everything that walks into them; soul sand drags at the feet
    if (!this.flying) {
      const web = blocks[feet].web || blocks[world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 1.2), Math.floor(this.pos.z))].web;
      if (web) { speed *= 0.22; this.vel.y = Math.max(this.vel.y * 0.6, -1.2); this.fallDistance = 0; }
      const under = blocks[world.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.2), Math.floor(this.pos.z))];
      if (under && under.slow && this.onGround) speed *= under.slow;
    }
    const control = this.flying ? 9 : this.onGround ? 16 : liquid ? 7 : 3;
    const a = 1 - Math.exp(-control * dt);
    this.vel.x += (dx * speed - this.vel.x) * a;
    this.vel.z += (dz * speed - this.vel.z) * a;

    if (this.flying) {
      const vy = (jump ? 1 : 0) - (shift || input.descendHeld() ? 1 : 0);
      this.vel.y += (vy * FLY_SPEED * 0.75 - this.vel.y) * (1 - Math.exp(-12 * dt));
    } else if (liquid) {
      this.vel.y -= (this.inLava ? 5 : 7) * dt;
      this.vel.y *= Math.exp(-2.2 * dt);
      if (jump) this.vel.y = Math.min(this.vel.y + 26 * dt, this.collidedH ? 4.2 : 2.6);
      this.vel.y = Math.max(this.vel.y, -3.5);
    } else {
      this.vel.y -= GRAVITY * dt;
      if (jump && this.onGround) {
        this.vel.y = JUMP_VELOCITY;
        if (this.sprinting) { this.vel.x += -s * 1.6; this.vel.z += -c * 1.6; }
        this.exhaustion += this.sprinting ? 0.2 : 0.05;
      }
      this.vel.y = Math.max(this.vel.y, -TERMINAL_VELOCITY);
    }
    if (this.onLadder) {
      this.vel.x = Math.max(-3, Math.min(3, this.vel.x));
      this.vel.z = Math.max(-3, Math.min(3, this.vel.z));
      this.vel.y = Math.max(this.vel.y, -LADDER_DOWN);
      if (this.sneaking && this.vel.y < 0) this.vel.y = 0;
      if (this.collidedH || jump) this.vel.y = LADDER_UP;
      this.fallDistance = 0;
    }

    let mdx = this.vel.x * dt, mdz = this.vel.z * dt;
    const mdy = this.vel.y * dt;
    // sneaking never walks off an edge
    if (!(mdx === mdx) || !(mdz === mdz)) { mdx = 0; mdz = 0; this.vel.x = 0; this.vel.z = 0; }
    if (this.sneaking && this.onGround) {
      const st = 0.05, p = this.pos, hw = this.hw;
      while (mdx !== 0 && !hasGround(world, p.x + mdx, p.y, p.z, hw)) mdx = Math.abs(mdx) < st ? 0 : mdx - Math.sign(mdx) * st;
      while (mdz !== 0 && !hasGround(world, p.x, p.y, p.z + mdz, hw)) mdz = Math.abs(mdz) < st ? 0 : mdz - Math.sign(mdz) * st;
      while (mdx !== 0 && mdz !== 0 && !hasGround(world, p.x + mdx, p.y, p.z + mdz, hw)) {
        mdx = Math.abs(mdx) < st ? 0 : mdx - Math.sign(mdx) * st;
        mdz = Math.abs(mdz) < st ? 0 : mdz - Math.sign(mdz) * st;
      }
    }

    const ox = this.pos.x, oy = this.pos.y, oz = this.pos.z;
    moveBoxStep(world, this, mdx, mdy, mdz, this.flying ? 0 : STEP_HEIGHT);
    if (this.flying && this.onGround) this.flying = false;

    if (this.pos.y < oy && !this.onGround) this.fallDistance += oy - this.pos.y;
    if (liquid || this.flying || this.vel.y > 0 || this.onLadder) this.fallDistance = 0;
    if (this.onGround) {
      if (this.fallDistance > 0.5 && !this.creative) {
        const bx = Math.floor(this.pos.x), by = Math.floor(this.pos.y - 0.2), bz = Math.floor(this.pos.z);
        if (world.getBlock(bx, by, bz) === B.farmland && Math.random() < this.fallDistance - 0.5) world.setBlock(bx, by, bz, B.dirt);
      }
      if (this.fallDistance > 3 && !this.creative) this.damage(Math.floor(this.fallDistance - 3), "fall");
      if (this.fallDistance > 1.5) this.footstep(true);
      this.fallDistance = 0;
    }
    if (this.pos.y < -30) this.damage(1000, "void", null, true);

    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    if (this.onGround && !this.flying) {
      this.walkDist += moved;
      if (!this.sneaking) {
        this.stepDist += moved;
        if (this.stepDist > 1.6) { this.stepDist = 0; this.footstep(false); }
      }
      if (this.sprinting) this.exhaustion += 0.1 * moved;
    } else if (this.onLadder && Math.abs(this.pos.y - oy) > 0) {
      this.stepDist += Math.abs(this.pos.y - oy);
      if (this.stepDist > 1.2) { this.stepDist = 0; this.game.sound.play("step:wood", { volume: 0.4 }); }
    } else if (liquid && moved > 0) {
      this.stepDist += moved;
      if (this.stepDist > 2.5) { this.stepDist = 0; this.game.sound.play("swim", { volume: 0.4 }); }
    }
    const walking = this.onGround && moved / Math.max(dt, 1e-4) > 0.5;
    this.bobAmount += ((walking ? 1 : 0) - this.bobAmount) * Math.min(1, dt * 8);
    this.eye += ((this.sneaking ? SNEAK_EYE_HEIGHT : EYE_HEIGHT) - this.eye) * Math.min(1, dt * 14);
    this.updateCommon(dt, world);
  }

  updateCommon(dt, world) {
    if (this.creative) this.spores = 0;
    if (this.xpGainT < 9) this.xpGainT += dt;
    if (this.levelUpT < 9) this.levelUpT += dt;
    const zoom = this.game.interaction.bowProgress;
    const fovTarget = (this.sprinting ? 1.12 : 1) * (1 - zoom * 0.15);
    this.fov += (fovTarget - this.fov) * Math.min(1, dt * 8);
    if (this.invuln > 0) this.invuln -= dt;
    if (this.hurtTime > 0) this.hurtTime -= dt;
    this.updateFire(dt, world);
    if (!this.creative) this.survival(dt, world);
    else this.air = MAX_AIR;
  }

  updateFire(dt, world) {
    if (this.creative) { this.fireTime = 0; return; }
    const t = this.timers;
    const inFire = touchingIds(world, this, -0.001).some(id => id === B.fire);
    if (inFire) {
      this.fireTime = Math.max(this.fireTime, 8);
      t.inFire += dt;
      if (t.inFire >= 0.5) { t.inFire = 0; this.damage(1, "inFire"); }
    } else t.inFire = 0.5;
    if (this.inLava) this.fireTime = Math.max(this.fireTime, 15);
    if (this.inWater || (this.fireTime > 0 && this.game.weather.isRainingAt(this.pos.x, this.pos.y + this.h, this.pos.z))) {
      if (this.fireTime > 0) this.game.sound.play("extinguish", { volume: 0.5 });
      this.fireTime = 0;
    }
    if (this.fireTime > 0) {
      this.fireTime -= dt;
      t.burn += dt;
      if (t.burn >= 1) { t.burn = 0; if (!this.inLava) this.damage(1, "fire", null, true); }
    } else t.burn = 0;
  }

  footstep(landing) {
    const p = this.pos;
    const id = this.game.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.2), Math.floor(p.z));
    if (!id) return;
    this.game.sound.play(`step:${blocks[id].sound || "stone"}`, { volume: landing ? 0.9 : 0.45 });
  }

  survival(dt, world) {
    const t = this.timers;
    if (this.eyeInWater) {
      if (this.air > 0) { t.air += dt; while (t.air >= 1.5 && this.air > 0) { t.air -= 1.5; this.air--; } }
      else { t.drown += dt; if (t.drown >= 1) { t.drown = 0; this.damage(2, "drown", null, true); } }
    } else {
      this.air = Math.min(MAX_AIR, this.air + dt * 5);
      t.air = 0; t.drown = 0;
    }
    if (this.inLava) { t.lava += dt; if (t.lava >= 0.5) { t.lava = 0; this.damage(4, "lava"); } }
    else t.lava = 0.5;
    if (touchesHurtful(world, this)) { t.cactus += dt; if (t.cactus >= 0.5) { t.cactus = 0; this.damage(1, "cactus"); } }
    else t.cactus = 0.5;
    // spores never kill on their own: they stop at one heart
    if (this.spores > 0) {
      this.spores -= dt;
      t.spore += dt;
      if (t.spore >= 1.25) { t.spore = 0; if (this.health > 2) this.damage(1, "spores", null, true); }
    }
    while (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
      else this.food = Math.max(0, this.food - 1);
    }
    if (this.food >= 18 && this.health < MAX_HEALTH) {
      t.regen += dt;
      if (t.regen >= 4) { t.regen = 0; this.heal(1); this.exhaustion += 6; }
    } else t.regen = 0;
    // Peaceful: hunger refills and health comes back on its own (as in Minecraft)
    if (this.game.difficulty === "peaceful") {
      this.food = MAX_FOOD;
      if (this.health < MAX_HEALTH) { t.regen += dt; if (t.regen >= 2) { t.regen = 0; this.heal(1); } }
      return;
    }
    if (this.food <= 0) {
      t.starve += dt;
      if (t.starve >= 4) { t.starve = 0; if (this.health > 1) this.damage(1, "starve", null, true); }
    } else t.starve = 0;
  }

  heal(n) { this.health = Math.min(MAX_HEALTH, this.health + n); }

  // Standing in a Puffcap's spore cloud (entities.js): the sickness lasts a moment after leaving it.
  inSpores() {
    if (this.creative || this.dead) return;
    if (this.spores <= 0) {
      this.timers.spore = 0.4;
      if (!this.game.sporeHint) { this.game.sporeHint = true; this.game.hud.message(TR("msg.spores")); }
    }
    this.spores = Math.max(this.spores, 2.5);
  }

  damage(amount, cause, source = null, bypass = false) {
    if (this.dead || (this.creative && cause !== "void") || amount <= 0) return false;
    if (this.invuln > 0 && !bypass) return false;
    const g = this.game, inv = g.inventory;
    if (HOSTILE_CAUSE.has(cause) || (source && source.def && source.def.hostile)) {
      amount *= DIFF_DAMAGE[g.difficulty] || 1;
      if (amount < 0.5) return false;
    }
    // a raised shield takes the hit instead (and wears: 1 + damage for hits of 3 or more, as in Minecraft)
    if (this.shieldBlocks(source, cause)) {
      const ss = this.shieldSlot();
      if (amount >= 3 && ss >= 0 && inv.damageSlot(ss, 1 + Math.floor(amount))) { g.sound.play("tool_break"); this.blocking = false; this.blockT = 0; }
      g.sound.play("dig:wood", { volume: 1 });
      this.blockFlash = 0.3;
      this.invuln = Math.max(this.invuln, 0.25);
      // a blocked melee attacker is pushed back
      if (source.vel && !source.shooter && source.pos) {
        const kx = source.pos.x - this.pos.x, kz = source.pos.z - this.pos.z, l = Math.hypot(kx, kz) || 1;
        source.vel.x += (kx / l) * 5; source.vel.z += (kz / l) * 5;
      }
      g.rumble(0.25, 50);
      return false;
    }
    // armor: Minecraft's damage formula with points and toughness; every worn piece wears by max(1, damage / 4)
    if (!ARMOR_BYPASS.has(cause)) {
      const a = inv.armorStats(ARMOR_TMP);
      if (a.points > 0) {
        const f = Math.min(20, Math.max(a.points / 5, a.points - 4 * amount / (a.toughness + 8)));
        const wear = Math.max(1, Math.floor(amount / 4));
        amount *= 1 - f / 25;
        if (inv.damageArmor(wear) > 0) g.sound.play("tool_break");
      }
    }
    if (this.sleeping) this.game.wakeUp();
    this.health -= amount;
    this.invuln = 0.5;
    this.hurtTime = 0.35;
    this.hurtTilt = Math.random() < 0.5 ? -1 : 1;
    this.exhaustion += 0.1;
    if (source && source.pos && !source.noKnock) {
      const kx = this.pos.x - source.pos.x, kz = this.pos.z - source.pos.z;
      const l = Math.hypot(kx, kz) || 1;
      this.vel.x += (kx / l) * 6; this.vel.z += (kz / l) * 6;
      this.vel.y = Math.max(this.vel.y, 4.5);
    }
    this.game.sound.play("hurt");
    this.game.hud.flashDamage();
    this.game.rumble(Math.min(1, 0.35 + amount * 0.08), 80);
    if (this.health <= 0) this.die(cause);
    return true;
  }

  die(cause) {
    this.health = 0;
    this.dead = true;
    this.deathCause = cause;
    this.sprinting = false;
    this.fireTime = 0;
    this.spores = 0;
    this.score = this.xpTotal;
    this.clearXp();
    this.game.sound.play("death");
    this.game.onPlayerDeath(cause);
  }

  respawn() {
    let s = this.spawn;
    const b = this.bed, w = this.game.world;
    if (b) {
      const head = blocks[w.getBlock(b.x, b.y, b.z)].bed;
      if (head && head.head) s = { x: b.x + 0.5, y: b.y + 0.6, z: b.z + 0.5 };
      else if (w.isLoaded(b.x, b.z)) { this.bed = null; this.game.hud.message(TR("msg.no_bed")); }
    }
    this.pos.x = s.x; this.pos.y = s.y; this.pos.z = s.z;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.health = MAX_HEALTH; this.food = MAX_FOOD; this.saturation = 5; this.exhaustion = 0; this.air = MAX_AIR;
    this.fallDistance = 0; this.dead = false; this.invuln = 1; this.flying = false; this.fireTime = 0; this.spores = 0;
  }

  eat(food) {
    this.food = Math.min(MAX_FOOD, this.food + food.hunger);
    this.saturation = Math.min(this.food, this.saturation + food.sat);
  }

  boxBlocked(w) { return boxBlocked(w, this.pos.x, this.pos.y, this.pos.z, this.hw, this.h); }

  toJSON() {
    return {
      pos: [this.pos.x, this.pos.y, this.pos.z], yaw: this.yaw, pitch: this.pitch,
      health: this.health, food: this.food, saturation: this.saturation, exhaustion: this.exhaustion,
      air: this.air, flying: this.flying, spawn: [this.spawn.x, this.spawn.y, this.spawn.z], dead: this.dead,
      bed: this.bed ? [this.bed.x, this.bed.y, this.bed.z] : null, fire: this.fireTime,
      xp: this.xp, level: this.level, xpTotal: this.xpTotal, seen: [...this.seen], adv: [...this.adv],
    };
  }

  load(d) {
    if (!d) return;
    if (Array.isArray(d.pos)) { this.pos.x = d.pos[0]; this.pos.y = d.pos[1]; this.pos.z = d.pos[2]; }
    if (Array.isArray(d.spawn)) { this.spawn.x = d.spawn[0]; this.spawn.y = d.spawn[1]; this.spawn.z = d.spawn[2]; }
    if (Array.isArray(d.bed)) this.bed = { x: d.bed[0], y: d.bed[1], z: d.bed[2] };
    this.yaw = d.yaw || 0; this.pitch = d.pitch || 0;
    this.health = d.health ?? MAX_HEALTH; this.food = d.food ?? MAX_FOOD;
    this.saturation = d.saturation ?? 5; this.exhaustion = d.exhaustion || 0;
    this.air = d.air ?? MAX_AIR; this.flying = !!d.flying;
    this.fireTime = d.fire || 0;
    this.level = Math.max(0, Math.min(MAX_LEVEL, Math.floor(+d.level || 0)));
    this.xp = Math.max(0, Math.min(xpForLevel(this.level) - 1, Math.floor(+d.xp || 0)));
    this.xpTotal = Math.max(this.xp, Math.floor(+d.xpTotal || 0));
    this.seen.clear();
    if (Array.isArray(d.seen)) { for (const id of d.seen) if (typeof id === "number") this.seen.add(id); this.seenReady = true; }
    else this.seenReady = false;
    this.adv.clear();
    if (Array.isArray(d.adv)) for (const a of d.adv) if (typeof a === "string") this.adv.add(a);
    if (d.dead || this.health <= 0) { this.clearXp(); this.respawn(); }
  }
}
