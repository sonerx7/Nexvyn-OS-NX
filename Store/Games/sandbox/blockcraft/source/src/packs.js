// Texture packs (BlockCraft 1.2): textures/packs/packs.json lists the packs; each gives a block atlas (16 x 16 cells,
// 16 or 32 px each) and optionally its own item sprites. The world takes the atlas when it is created, so a new pack
// applies the next time a world loads.
const DEFAULT = {
  id: "default", name: "pack.default", desc: "pack.default_desc", tiles: 16,
  atlas: "bundle:/textures/atlas.png", items: "bundle:/textures/items.png",
  icon: "bundle:/textures/packs/default/icon.png", preview: "bundle:/textures/packs/default/preview.png",
};
let LIST = null;

export function packList() {
  if (LIST) return LIST;
  LIST = [DEFAULT];
  try {
    const t = fs.read("bundle:/textures/packs/packs.json");
    const d = t ? json.decode(t) : null;
    if (d && Array.isArray(d.packs)) {
      const ok = d.packs.filter(p => p && typeof p.id === "string" && typeof p.atlas === "string");
      if (ok.length) LIST = ok.some(p => p.id === "default") ? ok : [DEFAULT, ...ok];
    }
  } catch (e) { console.log("packs.json: " + e); }
  return LIST;
}

// the pack for a settings value; unknown ids fall back to the default pack
export function packOf(id) {
  for (const p of packList()) if (p.id === id) return p;
  return packList()[0] || DEFAULT;
}
export const atlasOf = id => packOf(id).atlas || DEFAULT.atlas;
export const itemsOf = id => packOf(id).items || DEFAULT.items;
