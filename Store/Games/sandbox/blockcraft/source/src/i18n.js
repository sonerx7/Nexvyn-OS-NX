// Translation fallback. Nexvyn OS keeps an app's lang tables cached for the whole OS session (they are read the first
// time the app opens), so right after an update installed while the system was running, keys added by the update
// come back as the bare key ("touch.hint"). When the system TR returns the key unchanged, look it up in the bundle's
// own lang/<code>.json (then English) and format {0}, {1}... the same way. Imported first by main.js.
const sysTR = globalThis.TR;
const tables = new Map();

function table(code) {
  if (tables.has(code)) return tables.get(code);
  let t = null;
  try {
    const s = fs.read(`bundle:/lang/${code}.json`);
    t = s ? json.decode(s) : null;
  } catch (e) { t = null; }
  tables.set(code, t);
  return t;
}

function lang() {
  let c = "en";
  try { c = String(sys.lang() || "en"); } catch (e) { /* older system */ }
  c = c.toLowerCase().split(/[-_]/)[0];
  return c;
}

if (typeof sysTR === "function") {
  globalThis.TR = function (key, ...args) {
    const s = sysTR(key, ...args);
    if (s !== key || typeof key !== "string") return s;
    const t = table(lang()) || null, en = table("en");
    let v = (t && t[key]) || (en && en[key]);
    if (typeof v !== "string") return s;
    for (let i = 0; i < args.length; i++) v = v.split(`{${i}}`).join(String(args[i]));
    return v;
  };
}
