// Worlds on disk, in the app's data folder:
//   worlds/index.json        list of { id, name, seed, type, mode, created, lastPlayed }
//   worlds/<id>/world.json    everything but the blocks (player, inventory, time, chests, furnaces, mobs, weather)
//   worlds/<id>/chunks/       modified chunks, written by the voxel world itself (g3d.voxels "save" folder)
const INDEX = "worlds/index.json";

export function listWorlds() {
  const t = fs.read(INDEX);
  const list = t ? json.decode(t) : null;
  if (!Array.isArray(list)) return [];
  return list.filter(w => w && w.id).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
}

function writeIndex(list) {
  fs.mkdir("worlds");
  fs.write(INDEX, json.encode(list));
}

export function newWorldId() {
  return "w" + Date.now().toString(36) + ((Math.random() * 1296) | 0).toString(36);
}

export function chunkDir(id) { return `worlds/${id}/chunks`; }
// chunks converted from a Minecraft world (src/import), applied when the game first generates them
export function importDir(id) { return `worlds/${id}/import`; }

export function loadWorld(id) {
  const t = fs.read(`worlds/${id}/world.json`);
  const m = t ? json.decode(t) : null;
  return m && typeof m === "object" ? m : null;
}

export function saveWorld(meta) {
  fs.mkdir(`worlds/${meta.id}`);
  const ok = fs.write(`worlds/${meta.id}/world.json`, json.encode(meta));
  const list = listWorlds().filter(w => w.id !== meta.id);
  list.push({ id: meta.id, name: meta.name, seed: meta.seed, type: meta.type, mode: meta.mode, created: meta.created, lastPlayed: meta.lastPlayed,
    difficulty: meta.difficulty, hardcore: meta.hardcore, hardcoreOver: meta.hardcoreOver, flatPreset: meta.flatPreset });
  writeIndex(list);
  return ok;
}

// advancements earned in any world (title screen's Achievements): key -> first time (ms)
export function globalAdvancements() {
  try { const a = store.get("advAll", null); return a && typeof a === "object" ? a : {}; } catch (e) { return {}; }
}
export function recordAdvancements(keys) {
  const all = globalAdvancements();
  let changed = false;
  for (const k of keys) if (typeof k === "string" && !all[k]) { all[k] = Date.now(); changed = true; }
  if (changed) try { store.set("advAll", all); } catch (e) { /* no store */ }
}

export function deleteWorld(id) {
  fs.remove(`worlds/${id}`, true);
  writeIndex(listWorlds().filter(w => w.id !== id));
}

export function renameWorld(id, name) {
  const m = loadWorld(id);
  if (m) { m.name = name; saveWorld(m); }
}
