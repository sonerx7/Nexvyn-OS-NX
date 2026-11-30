// Minecraft Java Edition world import. The user picks the world folder (ui.chooseFolder); the chunks within
// IMPORT_RADIUS of the player (or the world spawn) are converted a few per frame, under a progress screen, into
// worlds/<id>/import/c.<cx>.<cz>.bin (our chunk bytes), one region file in memory at a time. The new world has type
// "imported" (native "terrain" generator outside the imported area); Game.decorateStep swaps a fresh chunk for its
// imported bytes (importedChunk). Chunk coordinates are shifted so the import centre is chunk 0,0.
import { Region, unpackAny } from "./mca.js";
import { readNBT } from "./nbt.js";
import { convertChunk, topY, Y_SHIFT } from "./convert.js";
import { newWorldId, saveWorld, deleteWorld, importDir } from "../storage.js";

export const IMPORT_RADIUS = 6;   // chunks around the centre: 13 x 13
const BUDGET = 0.012;             // seconds of conversion per frame

// Game.decorateStep hook: the imported bytes of a fresh chunk replace the generated ones (no caves or decoration).
export function importedChunk(game, cx, cz) {
  try {
    const b = fs.readBytes(`${importDir(game.meta.id)}/c.${cx}.${cz}.bin`);
    if (b && b.length === 32768) game.world.v.setChunk(cx, cz, b);
  } catch (e) { console.log("import chunk " + cx + "," + cz + ": " + e); }
  return true;
}

class ImportError extends Error { constructor(key) { super(key); this.key = key; } }

function readLevel(dir) {
  const b = fs.readBytes(dir + "/level.dat");
  if (!b) return null;
  try { const r = readNBT(unpackAny(b)); return r.Data || r; } catch (e) { console.log("level.dat: " + e); return null; }
}

class ImportJob {
  constructor(folder) {
    let dir = String(folder).replace(/[\\/]+$/, "");
    if (/[\\/]region$/.test(dir) && !fs.isdir(dir + "/region")) dir = dir.replace(/[\\/]region$/, "");
    this.region = dir + "/region";
    if (!fs.isdir(this.region)) throw new ImportError("imp.err_no_region");
    const files = (fs.list(this.region) || []).filter(e => /^r\.-?\d+\.-?\d+\.mca$/.test(e.name) && e.size >= 8192);
    if (!files.length) throw new ImportError("imp.err_no_region");
    const L = readLevel(dir) || {};
    this.version = (L.Version && L.Version.Name) || "";
    this.mcName = String(L.LevelName || dir.split(/[\\/]/).pop() || "Minecraft");
    this.mode = L.GameType === 1 ? "creative" : "survival";
    const wgs = L.WorldGenSettings;
    this.seed = Number((wgs && wgs.seed) ?? L.RandomSeed ?? 0) | 0;
    // centre: the single-player position when it is in the overworld, else the world spawn
    let x = L.SpawnX, z = L.SpawnZ;
    if (L.spawn && L.spawn.pos && L.spawn.pos.length >= 3) { x = L.spawn.pos[0]; z = L.spawn.pos[2]; }
    const P = L.Player, dim = P && P.Dimension;
    if (P && Array.isArray(P.Pos) && (dim === undefined || dim === 0 || dim === "minecraft:overworld")) { x = P.Pos[0]; z = P.Pos[2]; }
    if (typeof x !== "number" || typeof z !== "number") {
      // no level.dat: the middle of the first region file
      const m = /^r\.(-?\d+)\.(-?\d+)/.exec(files[0].name);
      x = (+m[1] * 32 + 16) * 16; z = (+m[2] * 32 + 16) * 16;
    }
    this.mx = Math.floor(x); this.mz = Math.floor(z);
    this.ccx = this.mx >> 4; this.ccz = this.mz >> 4;
    // chunks grouped by region, nearest region first
    const groups = new Map();
    for (let dz = -IMPORT_RADIUS; dz <= IMPORT_RADIUS; dz++) for (let dx = -IMPORT_RADIUS; dx <= IMPORT_RADIUS; dx++) {
      const cx = this.ccx + dx, cz = this.ccz + dz, key = `${cx >> 5}.${cz >> 5}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push([cx, cz]);
    }
    this.queue = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    this.total = (2 * IMPORT_RADIUS + 1) ** 2;
    this.done = 0; this.written = 0; this.failed = 0;
    this.id = newWorldId();
    this.out = importDir(this.id);
    fs.mkdir("worlds"); fs.mkdir(`worlds/${this.id}`); fs.mkdir(this.out);
    this.cur = null; this.chunks = null; this.spawnY = -1;
    this.state = "run";   // run | done | cancel | error
  }

  step(budget) {
    const t0 = sys.time();
    while (this.state === "run" && sys.time() - t0 < budget) {
      if (!this.chunks || !this.chunks.length) {
        this.cur = null;
        const next = this.queue.shift();
        if (!next) { this.finish(); return; }
        this.chunks = next[1];
        try { const b = fs.readBytes(`${this.region}/r.${next[0]}.mca`); this.cur = b ? new Region(b) : null; }
        catch (e) { console.log(`import region ${next[0]}: ${e}`); this.cur = null; }
        if (!this.cur) { this.done += this.chunks.length; this.chunks = null; }
        continue;
      }
      const [cx, cz] = this.chunks.shift();
      this.done++;
      try {
        if (!this.cur.has(cx & 31, cz & 31)) continue;
        const data = convertChunk(readNBT(this.cur.chunk(cx & 31, cz & 31)));
        if (!data) continue;
        const ox = cx - this.ccx, oz = cz - this.ccz;
        if (!fs.write(`${this.out}/c.${ox}.${oz}.bin`, data)) throw new Error("write failed");
        this.written++;
        if (!ox && !oz) this.spawnY = topY(data, this.mx & 15, this.mz & 15);
      } catch (e) {
        this.failed++;
        console.log(`import chunk ${cx},${cz}: ${e && e.message || e}`);
        if (String(e && e.message).startsWith("write")) throw new ImportError("imp.err_write");
      }
    }
  }

  finish() {
    this.cur = null; this.chunks = null;
    if (!this.written) throw new ImportError(this.failed ? "imp.err_corrupt" : "imp.err_empty");
    const now = Date.now();
    const meta = {
      id: this.id, name: this.mcName, seed: this.seed || ((Math.random() * 2147483647) | 0), type: "imported",
      mode: this.mode, created: now, lastPlayed: now,
      imported: { version: this.version, centre: [this.ccx, this.ccz], radius: IMPORT_RADIUS, chunks: this.written, yShift: Y_SHIFT },
    };
    if (this.spawnY >= 0) {
      const p = [(this.mx & 15) + 0.5, this.spawnY + 1.05, (this.mz & 15) + 0.5];
      meta.player = { pos: p, spawn: p.slice(), yaw: 0, pitch: 0 };
    }
    saveWorld(meta);
    this.meta = meta;
    this.state = "done";
  }

  cancel() { this.state = "cancel"; this.cur = null; this.chunks = null; try { deleteWorld(this.id); } catch (e) { /* gone */ } }
}

function drawProgress(job, w, h, k) {
  gfx.clear("#101418");
  gfx.color("#FFFFFF");
  gfx.wrap(TR("imp.title"), 40, h * 0.32, w - 80, 30 * k, "bold", "center");
  gfx.color("#B8C4CC");
  gfx.wrap(job.mcName + (job.version ? "  (" + job.version + ")" : ""), 40, h * 0.32 + 46 * k, w - 80, 18 * k, "semibold", "center");
  const bw = Math.min(w - 80, 560 * k), bh = 18 * k, bx = (w - bw) / 2, by = h * 0.52;
  gfx.color("#2A3238"); gfx.rect(bx, by, bw, bh);
  gfx.color("#6BBF59"); gfx.rect(bx, by, bw * Math.min(1, job.done / job.total), bh);
  gfx.color("#FFFFFF");
  gfx.wrap(TR("imp.progress", job.done, job.total) + (job.failed ? "  ·  " + TR("imp.skipped", job.failed) : ""), 40, by + 32 * k, w - 80, 18 * k, "semibold", "center");
  gfx.color("#8A969E");
  gfx.wrap(TR("imp.cancel_hint"), 40, h - 60 * k, w - 80, 16 * k, "semibold", "center");
}

// Opens the folder picker and runs the import; `A` is the game's app object (globalThis.__blockcraft).
// Takes over app.update / app.draw while converting and hands back to them when done, then starts the world.
export function startImport(A) {
  if (A.importing) return;
  const alert = (key) => ui.alert(TR("title"), TR(key), [TR("ui.ok")], () => {});
  ui.chooseFolder({ title: TR("imp.pick") }, (path, err) => {
    if (!path) { if (err) alert("imp.err_folder"); return; }
    let job;
    try { job = new ImportJob(path); }
    catch (e) { console.log("import: " + (e && e.stack || e)); alert(e instanceof ImportError ? e.key : "imp.err_folder"); return; }
    const prevU = app.update, prevD = app.draw;
    A.importing = job;
    const restore = () => { app.update = prevU; app.draw = prevD; A.importing = null; };
    app.update = () => {
      if (job.state === "run") {
        try { job.step(BUDGET); }
        catch (e) { console.log("import: " + (e && e.stack || e)); job.cancel(); restore(); alert(e instanceof ImportError ? e.key : "imp.err_corrupt"); return; }
        if (job.state === "run" && (input.pressed("b"))) job.cancel();
      }
      if (job.state === "done") { restore(); A.startGame(job.meta); }
      else if (job.state === "cancel") restore();
    };
    app.draw = (w, h) => { A.w = w; A.h = h; drawProgress(job, w, h, A.uiScale ? A.uiScale(w, h) : 1); };
  });
}
