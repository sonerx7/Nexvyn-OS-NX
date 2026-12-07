# Networked app

Use for an app whose content comes from HTTP APIs or a live socket: feeds, dashboards, price or status viewers, chat-like clients. The build is JavaScript with NXUI and the `net` module. The app below loads a paged list over REST, keeps a cached snapshot for offline use, streams live prices over a WebSocket, shows web images, downloads a file and explains its privacy.

## Runtime choice

JavaScript (QuickJS, 32 MB at 60 fps): Promises and `async`/`await` wrap every `net` call, and JSON is native. Lua has the same `net` functions with callbacks (see [script-app](script-app.md) and [productivity-app](productivity-app.md) for the UI structure). There is no `fetch`, `XMLHttpRequest`, `localStorage` or `WebSocket` global: use the SDK modules only.

## Create

Run from `<repo>`, the folder that contains `SDK/`. `<project>` is an absolute path that does not exist yet.

```text
python SDK/Tools/nxv/nxv.py create marketwatch --profile network --runtime js --dir <project>
```

`create` writes a stock template. Replace `app.json`, `main.js` and the eight `lang/*.json` files with the ones below; keep `icon.png` only as a placeholder. The golden `SDK/AI/golden/script-network/` is a single connection probe, not an API client.

## Manifest

`app.json`:

```json
{
  "id": "com.example.marketwatch",
  "name": "Market Watch",
  "version": "1.0.0",
  "build": 1,
  "type": "app",
  "runtime": "js",
  "minSdk": "2.0",
  "targetSdk": "2.0",
  "targetNative": "2.0",
  "dataSchema": 1,
  "uiApi": 2,
  "uiTheme": 2,
  "perfBudget": {
    "maxRamMb": 32,
    "targetFps": 60,
    "profile": "media/network"
  },
  "author": "Your Name",
  "description": "Crypto prices from public APIs with live updates.",
  "window": {
    "width": 920,
    "height": 580,
    "minWidth": 480,
    "minHeight": 320,
    "resizable": true
  },
  "gamepad": false,
  "permissions": [
    "network"
  ],
  "main": "main.js",
  "category": "internet",
  "icon": "icon.png"
}
```

- `"permissions": ["network"]` is the only permission, and it gates every `net.*` call: without it callbacks report `permission denied: network`. Declare nothing the code does not use. Files in the app's own data folder (`cache/`, `logos/`) need no `files` permission.
- `perfBudget.profile` `media/network` and 32 MB are the network profile. `minSdk` must cover `net.request`, `net.ws` and `gfx.imageUrl` (SDK 1.9) and idle frames (1.16); keep the value `create` wrote.
- No key, token or secret goes into `app.json`, the code, `lang/*.json` or any packaged file. Anything in a `.nxvapp` is readable by every user.

## main.js

Complete app: Market, Favorites and Info tabs, search, paged lazy list, offline snapshot, backoff and rate limit, live WebSocket price with a sparkline, thumbnails with `gfx.imageUrl`, details with `await net.json`, a logo download with progress, a service check with `net.get`, cancel on suspend and close, idle frames.

```js
// Market Watch: a networked NXUI app (JavaScript, ES module). Needs the "network" permission.
// Data: CoinGecko public REST API (no key) and a Binance public WebSocket (live trades). Replace API and WS_URL
// with your own service. Every SDK call used here is documented in SDK.md (sections 4a, 6, 7, 8, 8d, 11).
const API = "https://api.coingecko.com/api/v3";
const WS_URL = "wss://stream.binance.com:443/ws/";
const PER_PAGE = 50;
const listUrl = (n) => `${API}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${PER_PAGE}&page=${n}&sparkline=false`;
const CACHE_DIR = "cache";
const CACHE_FILE = `${CACHE_DIR}/markets.json`;
const REFRESH_MIN_S = 15, MORE_MIN_S = 3;  // client-side rate limit: minimum seconds between two list requests
const BACKOFF_START_S = 5, BACKOFF_MAX_S = 120;
const TICKS_MAX = 120;                     // live prices kept for the sparkline
const STRIP_H = 168;                       // bottom detail strip drawn with gfx; nxui gets the rest of the window
const LIST_CHROME = 236;                   // window height the list does not own (tune from a screenshot)
const ACTION_H = 52, BANNER_CARD_H = 150, BANNER_LINE_H = 28;   // height estimates, tune from a screenshot
const IDLE_AFTER = 2.0;                    // seconds without input before update() lets the app idle

// state ---------------------------------------------------------------------------------------------------------
let phase = "idle";                        // idle | loading | ready | error | offline
let errorKey = "", errorArg = "";
let coins = [], view = [], rows = [];
let page = 1, hasMore = false, showMore = false;   // lazy loading: one more page per request
let viewDirty = true;
let selId = null;
let query = "", tab = 0;                   // 0 market, 1 favorites, 2 info
let favs = new Set();
let liveOn = true;
let updatedAt = 0, stale = false;
let online = true, onlineCheckAt = 0;
let nextRefreshAt = 0, nextListAt = 0, backoff = BACKOFF_START_S;   // full refresh / any list request
let listReq = null, generation = 0;        // listReq: id for net.cancel; generation: late replies are dropped
let detail = null, detailBusy = false, detailCooldownAt = 0;
let logo = { busy: false, pct: 0, key: "", arg: "" };
let infoNote = null;                       // {key, arg} result line of the info tab
let ws = null, wsRetryAt = 0, wsFails = 0, wsState = "";
let live = { sym: "", price: null, ticks: [] };
let active = true, closed = false, pending = null, lastActive = 0;
let T = nxui.tokens(), tokenDark = null, ROW_H = 48;
let L = {};                                // translated lists, rebuilt on language change

// helpers -------------------------------------------------------------------------------------------------------
const touch = () => { lastActive = sys.time(); };
const wake = () => { if (!closed) { touch(); ui.requestFrame(); } };   // async code ends here: never touch the SDK after close
const pad2 = (n) => String(n).padStart(2, "0");
const safeName = (s) => String(s).replace(/[^a-zA-Z0-9-]/g, "_");
const fmtPrice = (p) => (p >= 1 ? p.toFixed(2) : p.toPrecision(3));
const fmtChg = (c) => (Number.isFinite(c) ? `${c >= 0 ? "+" : ""}${c.toFixed(2)}%` : "-");
const fmtTime = (epoch) => { const d = sys.date(epoch); return `${pad2(d.hour)}:${pad2(d.min)}`; };
const selCoin = () => coins.find((c) => c.id === selId) || null;

function refreshTokens() {                 // re-read the OS look when light/dark changes
  if (tokenDark !== theme.dark) {
    T = nxui.tokens();
    ROW_H = Math.max(44, T.controlRegular + T.space2 * 2);
    tokenDark = theme.dark;
  }
}

function buildLabels() {
  L = {
    tabs: [TR("tab_market"), TR("tab_favs"), TR("tab_info")],
  };
  viewDirty = true;                                // row strings contain translated text
}

// Remote data is untrusted: take only the fields you need, with a type and range check for each.
function normalizeCoin(c) {
  const image = typeof c.image === "string" && c.image.startsWith("https://") ? c.image : "";
  return {
    id: String(c.id || "").slice(0, 64),
    sym: String(c.symbol || "").toUpperCase().slice(0, 12),
    name: String(c.name || "").slice(0, 48),
    price: Number(c.current_price) || 0,
    chg: Number(c.price_change_percentage_24h),
    rank: Number(c.market_cap_rank) | 0,
    image,
  };
}

function rebuildView() {
  const q = query.toLowerCase();
  view = coins.filter((c) => (tab !== 1 || favs.has(c.id)) &&
    (q === "" || c.name.toLowerCase().includes(q) || c.sym.toLowerCase().includes(q)));
  rows = view.map((c) => `${favs.has(c.id) ? "* " : "  "}${String(c.rank).padStart(2)}. ${c.name} (${c.sym})   $${fmtPrice(c.price)}   ${fmtChg(c.chg)}`);
  showMore = tab === 0 && q === "" && hasMore && coins.length > 0;
  if (showMore) rows.push(`  ${TR("load_more")}`);      // the last row is a button in disguise: selecting it loads a page
  if (selId !== null && !view.some((c) => c.id === selId)) selId = null;
  viewDirty = false;
}

// persistence: store for small settings, fs for the cached snapshot -----------------------------------------------
function saveState() {
  store.set("favs", [...favs]);
  store.set("tab", tab);
  store.set("live", liveOn);
  store.save();
}

function saveCache(rawList) {
  if (!fs.isdir(CACHE_DIR)) fs.mkdir(CACHE_DIR);
  fs.write(CACHE_FILE, JSON.stringify({ at: updatedAt, data: rawList }));
}

function loadCache() {
  const text = fs.read(CACHE_FILE);
  const obj = text ? json.decode(text) : null;     // json.decode gives null for invalid text
  if (!obj || !Array.isArray(obj.data)) return false;
  coins = obj.data.map(normalizeCoin).filter((c) => c.id !== "");
  page = 1;
  hasMore = obj.data.length >= PER_PAGE;
  updatedAt = Number(obj.at) || 0;
  viewDirty = true;
  return coins.length > 0;
}

// REST: net.request in callback form gives an id for net.cancel; wrap it in a Promise to use await -----------------
function request(opts) {
  let id = 0;
  const done = new Promise((resolve) => { id = net.request(opts, resolve); });
  return { id, done };
}

function waitSecs(more = false) {                  // seconds until the next list request is allowed
  return Math.max(0, Math.ceil(Math.max(nextListAt, more ? 0 : nextRefreshAt) - sys.time()));
}

function errorFor(res) {
  if (res.status === 429) return ["err_rate", ""];
  if (res.status >= 500) return ["err_server", ""];
  if (res.status > 0) return ["err_http", String(res.status)];
  return ["err_network", ""];
}

async function loadMarkets(more = false) {      // more = append the next page instead of replacing the list
  if (listReq !== null || waitSecs(more) > 0) return;   // one request at a time, and the rate limit
  if (!sys.online()) {                             // never start a request that cannot work
    online = false;
    phase = coins.length ? "ready" : "offline";
    stale = coins.length > 0;
    return;
  }
  const gen = ++generation;
  phase = "loading";
  try {
    const r = request({ url: listUrl(more ? page + 1 : 1), responseType: "json", cache: 120, retry: 2, timeout: 15, headers: { Accept: "application/json" } });
    listReq = r.id;
    const res = await r.done;                      // net.request never rejects: check res.ok
    if (closed || gen !== generation) return;      // cancelled or superseded: ignore the late answer
    listReq = null;
    if (res.ok && Array.isArray(res.data)) {
      const fresh = res.data.map(normalizeCoin).filter((c) => c.id !== "");
      if (more) {
        const known = new Set(coins.map((c) => c.id));
        coins = coins.concat(fresh.filter((c) => !known.has(c.id)));
        page++;
      } else {
        coins = fresh;
        page = 1;
        saveCache(res.data);                       // the snapshot holds the first page only
      }
      hasMore = res.data.length >= PER_PAGE;
      updatedAt = sys.epoch();
      stale = !!res.stale;                         // true when the SDK served its last good answer
      backoff = BACKOFF_START_S;
      errorKey = "";
      nextListAt = sys.time() + MORE_MIN_S;
      if (!more) nextRefreshAt = sys.time() + REFRESH_MIN_S;
      phase = "ready";
      viewDirty = true;
    } else {
      const retryAfter = Number(res.headers && res.headers["retry-after"]);
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, BACKOFF_MAX_S) : backoff;
      nextRefreshAt = nextListAt = sys.time() + wait;   // exponential backoff after the SDK's own retries
      backoff = Math.min(backoff * 2, BACKOFF_MAX_S);
      [errorKey, errorArg] = errorFor(res);
      stale = coins.length > 0;
      phase = coins.length ? "ready" : "error";
    }
  } catch (e) {
    if (gen === generation) { listReq = null; errorKey = "err_network"; errorArg = ""; phase = coins.length ? "ready" : "error"; }
  } finally {
    wake();                                        // wake an idle app
  }
}

// await net.json: one-off GET + JSON decode; it rejects with an Error ("HTTP 429", network error, invalid JSON) -------
async function loadDetail(coin) {
  if (detailBusy || sys.time() < detailCooldownAt) return;
  detail = { id: coin.id, text: "", key: "detail_loading", arg: "" };
  if (!sys.online()) { detail.key = "err_network"; return; }
  detailBusy = true;
  try {
    const d = await net.json(`${API}/coins/${net.encode(coin.id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`);
    const html = d && d.description && typeof d.description.en === "string" ? d.description.en : "";
    const text = html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 600);
    if (!closed && selId === coin.id) detail = { id: coin.id, text, key: "", arg: "" };
  } catch (e) {
    if (closed) return;
    detailCooldownAt = sys.time() + 10;            // do not hammer a failing endpoint
    if (selId === coin.id) detail = { id: coin.id, text: "", key: "detail_fail", arg: String(e.message).slice(0, 60) };
  } finally {
    detailBusy = false;
    wake();
  }
}

// await net.download: the answer is streamed into the app's data folder; progress(now, total) feeds a percentage -------
async function saveLogo(coin) {
  if (!coin.image || logo.busy) return;
  logo = { busy: true, pct: 0, key: "logo_progress", arg: "0" };
  try {
    if (!fs.isdir("logos")) fs.mkdir("logos");
    const path = await net.download(coin.image, `logos/${safeName(coin.id)}.png`, null, (now, total) => {
      logo.pct = total > 0 ? now / total : 0;
      logo.arg = String(Math.round(logo.pct * 100));
      wake();
    });
    logo = { busy: false, pct: 1, key: "logo_saved", arg: path };
  } catch (e) {
    logo = { busy: false, pct: 0, key: "logo_fail", arg: String(e.message).slice(0, 60) };
  } finally {
    wake();
  }
}

// one plain GET to see whether the service itself is up (net.get never rejects) -------------------------------------
async function pingService() {
  if (!sys.online()) { infoNote = { key: "offline_h", arg: "" }; return; }
  infoNote = { key: "ping_wait", arg: "" };
  try {
    const res = await net.get(`${API}/ping`);
    infoNote = res.ok ? { key: "ping_ok", arg: "" } : { key: "ping_fail", arg: String(res.status || res.error || "") };
  } catch (e) {
    infoNote = { key: "ping_fail", arg: "" };
  } finally {
    wake();
  }
}

// WebSocket: poll every frame, reconnect with backoff, close when not needed -----------------------------------------
function streamFor(coin) {
  const s = coin.sym.toLowerCase();
  return /^[a-z0-9]{1,12}$/.test(s) ? `${s}usdt@trade` : "";
}

function wsClose() {
  if (ws !== null) { net.wsClose(ws, 1000, "bye"); ws = null; }
  wsState = "";
}

function wsOpen(coin) {
  wsClose();
  const stream = coin ? streamFor(coin) : "";
  if (!stream || !liveOn || !online || !active) return;
  live = { sym: coin.sym, price: null, ticks: [] };
  ws = net.ws(WS_URL + stream);
}

function wantSocket() { return active && online && liveOn && tab !== 2 && selCoin() !== null; }

function onTick(text) {
  const m = json.decode(text);                     // never trust the shape of a message
  const price = m ? Number(m.p) : NaN;
  if (!Number.isFinite(price)) return;
  live.price = price;
  live.ticks.push(price);
  if (live.ticks.length > TICKS_MAX) live.ticks.shift();
}

function pollSocket() {
  if (ws === null) return;
  for (const ev of net.wsPoll(ws)) {
    if (ev.type === "open") wsFails = 0;
    else if (ev.type === "message") onTick(ev.data);
    else if (ev.type === "close" || ev.type === "error") {
      net.wsClose(ws);
      ws = null;
      wsFails++;
      wsRetryAt = sys.time() + Math.min(30, 2 ** wsFails);
      break;
    }
  }
  if (ws !== null) wsState = net.wsState(ws);
}

function keepSocket(now) {
  if (ws === null && wantSocket() && now >= wsRetryAt) wsOpen(selCoin());
  else if (ws !== null && !wantSocket()) wsClose();
}

// lifecycle of the network work --------------------------------------------------------------------------------------
function stopNetwork() {
  generation++;                                    // late replies of cancelled requests are dropped
  if (listReq !== null) { net.cancel(listReq); listReq = null; }
  if (phase === "loading") phase = coins.length ? "ready" : "idle";
  wsClose();
}

function onConnectivity(isOnline) {
  if (isOnline) {
    if (phase === "offline" || phase === "error" || stale) loadMarkets();
  } else {
    wsClose();
    phase = coins.length ? "ready" : "offline";
    stale = coins.length > 0;
  }
}

// model operations and actions ---------------------------------------------------------------------------------------
function select(coin) {
  if (coin && coin.id === selId) return;
  selId = coin ? coin.id : null;
  detail = null;
  logo = { busy: false, pct: 0, key: "", arg: "" };
  wsFails = 0;
  wsRetryAt = 0;
  live = { sym: coin ? coin.sym : "", price: null, ticks: [] };
  wsClose();
}

const ACTIONS = {
  refresh: () => { loadMarkets(false); },
  more: () => { loadMarkets(true); },
  toggle_fav: (id) => { if (favs.has(id)) favs.delete(id); else favs.add(id); viewDirty = true; saveState(); },
  details: (id) => { const c = coins.find((x) => x.id === id); if (c) loadDetail(c); },
  save_logo: (id) => { const c = coins.find((x) => x.id === id); if (c) saveLogo(c); },
  clear_search: () => { query = ""; viewDirty = true; },
  ping: () => { pingService(); },
  clear_cache: () => {
    fs.remove(CACHE_FILE, true);
    const bytes = Number(net.clearCache()) || 0;   // the SDK's own HTTP and image cache
    infoNote = { key: "cache_cleared", arg: String(Math.round(bytes / 1024)) };
  },
  escape: () => { select(null); },
};

const act = (name, arg) => { pending = [name, arg]; };   // buttons only record a click; it runs after endFrame
function applyPending() {
  const p = pending;
  pending = null;
  if (p) { ACTIONS[p[0]](p[1]); touch(); }
}

// screens ------------------------------------------------------------------------------------------------------------
function statusBadge() {
  if (!online) return TR("offline");
  return ws !== null && wsState === "open" ? TR("live") : TR("online");
}

function drawHeader() {
  nxui.row("head", T.space2);
  nxui.label("title", TR("title"), "title");
  nxui.badge("net", statusBadge());
  nxui.rowEnd();
}

function drawBanner() {                            // returns the height it used (an estimate for the list height)
  if (phase === "error" || phase === "offline") {
    nxui.card("banner");
    nxui.label("bn_h", TR(phase === "offline" ? "offline_h" : "err_h"), "headline");
    nxui.label("bn_b", TR(phase === "offline" ? "offline_b" : errorKey, errorArg), "body");
    if (nxui.button("bn_retry", TR("retry"), "primary")) act("refresh");
    nxui.cardEnd();
    return BANNER_CARD_H;
  }
  let used = 0;
  if (phase === "ready" && errorKey !== "") {      // the last request failed: data stays, the reason is shown
    nxui.label("bn_err", TR(errorKey, errorArg), "caption");
    used += BANNER_LINE_H;
  }
  if (phase === "ready" && stale) {
    nxui.label("bn_stale", TR("stale", fmtTime(updatedAt)), "caption");
    used += BANNER_LINE_H;
  }
  return used;
}

function drawActions(coin) {
  nxui.row("act", T.space2);
  if (nxui.button("act_fav", favs.has(coin.id) ? TR("fav_remove") : TR("fav_add"), "default")) act("toggle_fav", coin.id);
  if (nxui.button("act_det", TR("details"), "default")) act("details", coin.id);
  if (coin.image && nxui.button("act_logo", TR("save_logo"), "default")) act("save_logo", coin.id);
  nxui.rowEnd();
}

function drawMarket(w, h) {
  nxui.row("tool", T.space2);
  const q = nxui.textfield("search", query, TR("search_ph"));
  if (q !== query) { query = q.slice(0, 60); viewDirty = true; }
  const wantRefresh = nxui.button("refresh", TR("refresh"), "primary");
  nxui.rowEnd();
  if (wantRefresh) act("refresh");
  const banner = drawBanner();
  const coin = selCoin();
  if (coin) drawActions(coin);
  if (view.length === 0) {
    if (phase === "loading" && coins.length === 0) {
      nxui.label("loading", TR("loading"), "body");
    } else if (coins.length > 0) {
      nxui.card("empty");
      nxui.label("em_h", TR(query !== "" ? "empty_search_h" : "empty_favs_h"), "headline");
      nxui.label("em_b", query !== "" ? TR("empty_search_b", query) : TR("empty_favs_b"), "body");
      if (query !== "" && nxui.button("em_clear", TR("clear_search"), "default")) act("clear_search");
      nxui.cardEnd();
    }
  } else {
    const selRow = view.findIndex((c) => c.id === selId);
    const viewH = Math.max(ROW_H * 3, h - LIST_CHROME - (coin ? ACTION_H : 0) - banner);
    const row = nxui.virtuallist("list", rows, ROW_H, viewH, selRow);   // lazy: only visible rows are drawn
    if (row !== selRow) {
      if (showMore && row === view.length) act("more");   // the "Load more" row
      else select(view[row] || null);
    }
  }
  if (phase === "loading") nxui.label("busy", TR("loading"), "caption");
  else if (waitSecs() > 0) nxui.label("wait", TR("wait_n", waitSecs()), "caption");
}

function drawInfo(w, h) {
  nxui.card("info");
  nxui.label("in_h", TR("privacy_h"), "headline");
  nxui.label("in_b", TR("privacy_b", "api.coingecko.com, stream.binance.com"), "body");
  nxui.row("in_live_row", T.space2);
  nxui.label("in_live_l", TR("live_toggle"), "body");
  const liveNow = nxui.toggle("in_live", liveOn);
  nxui.rowEnd();
  if (liveNow !== liveOn) { liveOn = liveNow; saveState(); }
  nxui.row("in_row", T.space2);
  if (nxui.button("in_ping", TR("ping"), "default")) act("ping");
  if (nxui.button("in_clear", TR("clear_cache"), "destructive")) act("clear_cache");
  nxui.rowEnd();
  if (infoNote) nxui.label("in_note", TR(infoNote.key, infoNote.arg), "caption");
  nxui.label("in_disc", TR("disclaimer"), "caption");
  nxui.cardEnd();
}

function drawFooter() {
  if (tab !== 2 && updatedAt > 0 && phase === "ready" && !stale) nxui.label("updated", TR("updated", fmtTime(updatedAt)), "caption");
}

// the detail strip is custom drawing with gfx, in the area below the nxui viewport ---------------------------------
function drawStrip(w, h, coin) {
  const x0 = 16, y0 = h - STRIP_H + 8, sw = w - 32, sh = STRIP_H - 24;
  gfx.rect(x0, y0, sw, sh, 10, theme.bg);
  gfx.color(theme.separator);
  gfx.rectLine(x0, y0, sw, sh, 10, 1);
  const img = coin.image ? gfx.imageUrl(coin.image, 96) : null;   // call every frame; null while it loads
  if (img) gfx.draw(img, x0 + 12, y0 + 12, 72, 72, 12);
  else {
    gfx.rect(x0 + 12, y0 + 12, 72, 72, 12, theme.control);
    const st = coin.image ? gfx.imageState(coin.image, 96) : "none";
    if (st.startsWith("error")) { gfx.color(theme.text3); gfx.text("!", x0 + 12, y0 + 36, 19, "bold", "center", 72); }
  }
  const tx = x0 + 100;
  gfx.color(theme.text);
  gfx.text(`${coin.name} (${coin.sym})`, tx, y0 + 10, 15, "bold");
  gfx.color(theme.text2);
  gfx.text(`$${fmtPrice(coin.price)}   ${fmtChg(coin.chg)}`, tx, y0 + 34, 13.8, "medium");
  let liveLine;
  if (!liveOn) liveLine = TR("live_off");
  else if (ws !== null && live.price !== null) liveLine = TR("live_price", `$${fmtPrice(live.price)}`);
  else if (ws !== null) liveLine = TR("live_connecting");
  else liveLine = TR("live_wait", Math.max(0, Math.ceil(wsRetryAt - sys.time())));
  gfx.color(theme.accent);
  gfx.text(liveLine, tx, y0 + 56, 13.8, "medium");
  const sparkW = Math.max(60, Math.min(220, sw - 320));
  if (live.ticks.length > 1 && sparkW > 60) {
    let lo = Infinity, hi = -Infinity;
    for (const v of live.ticks) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const span = hi - lo || 1;
    const pts = [];
    live.ticks.forEach((v, i) => {
      pts.push(x0 + sw - sparkW - 16 + (i / (TICKS_MAX - 1)) * sparkW, y0 + 70 - ((v - lo) / span) * 50);
    });
    gfx.color(theme.accent);
    gfx.lines(pts, 2);
  }
  gfx.color(theme.text2);
  let line = "";
  if (logo.key) line = TR(logo.key, logo.arg);
  else if (detail) line = detail.key ? TR(detail.key, detail.arg) : detail.text;
  if (line) {
    gfx.clip(x0 + 12, y0 + 92, sw - 24, sh - 98);
    gfx.wrap(line, x0 + 12, y0 + 94, sw - 24, 12);
    gfx.unclip();
  }
}

export default {
  load() {
    favs = new Set(store.get("favs", []));
    tab = Math.max(0, Math.min(2, Number(store.get("tab", 0)) | 0));
    liveOn = store.get("live", true) !== false;
    buildLabels();
    sys.title(TR("title"));
    const cached = loadCache();
    online = sys.online();
    phase = cached ? "ready" : "idle";
    stale = cached;
    if (online) loadMarkets();
    else if (!cached) phase = "offline";
    touch();
  },

  update() {
    const now = sys.time();
    pollSocket();
    if (now >= onlineCheckAt) {
      onlineCheckAt = now + 2;
      const on = sys.online();
      if (on !== online) { online = on; onConnectivity(on); }
    }
    keepSocket(now);
    const busy = listReq !== null || detailBusy || logo.busy || ws !== null ||
      (phase === "error" && waitSecs() > 0) || now - lastActive <= IDLE_AFTER;
    if (!busy) return false;                       // idle: no frames until input or ui.requestFrame()
  },

  draw(w, h) {
    gfx.clear(theme.window);
    refreshTokens();
    if (viewDirty) rebuildView();
    const coin = tab === 2 ? null : selCoin();
    nxui.begin(w, coin ? h - STRIP_H : h);
    drawHeader();
    const newTab = nxui.tabs("tabs", L.tabs, tab);
    if (newTab !== tab) { tab = newTab; selId = null; viewDirty = true; saveState(); }
    if (tab === 2) drawInfo(w, h); else drawMarket(w, coin ? h - STRIP_H : h);
    drawFooter();
    nxui.endFrame();
    if (coin) drawStrip(w, h, coin);
    applyPending();
  },

  event(e) {
    touch();
    if (e.type === "keydown") {
      if (e.key === "escape") ACTIONS.escape();
      else if (e.ctrl && e.key === "r") ACTIONS.refresh();
    }
  },

  menu() {
    return [{ title: TR("title"), items: [{ label: TR("refresh"), id: 1, shortcut: "Ctrl+R" }, "-", { label: TR("clear_cache"), id: 2 }] }];
  },
  onmenu(id) { if (id === 1) ACTIONS.refresh(); else if (id === 2) ACTIONS.clear_cache(); touch(); },

  suspend() { stopNetwork(); active = false; saveState(); },
  resume() {                                       // the network may have dropped while the console slept
    active = true;
    online = sys.online();
    wsFails = 0;
    wsRetryAt = 0;
    if (online) loadMarkets(); else onConnectivity(false);
    touch();
  },
  focus(focused) { touch(); if (!focused) saveState(); },
  autosave() { saveState(); },
  language_changed() { buildLabels(); touch(); },
  close() { closed = true; stopNetwork(); saveState(); return true; },
};
```

## Locale tables

All eight files are required for a new app, with identical keys and identical `{0}` placeholders. They are written with `\u` escapes so this page stays ASCII; the files may hold the same text as plain UTF-8. Error texts are written for the user ("The connection failed. Check your network and retry."), never raw status codes or exception text alone. Read each language on screen before shipping.

`lang/en.json`:

```json
{
  "title": "Market Watch",
  "online": "Online",
  "offline": "Offline",
  "live": "Live",
  "tab_market": "Market",
  "tab_favs": "Favorites",
  "tab_info": "Info",
  "search_ph": "Search coins",
  "refresh": "Refresh",
  "load_more": "Load more",
  "retry": "Retry",
  "loading": "Loading...",
  "updated": "Updated {0}",
  "stale": "Showing saved data from {0}",
  "wait_n": "Next refresh in {0} s",
  "fav_add": "Add to favorites",
  "fav_remove": "Remove favorite",
  "details": "Details",
  "save_logo": "Save logo",
  "logo_progress": "Saving logo {0}%",
  "logo_saved": "Logo saved to {0}",
  "logo_fail": "Error: logo failed ({0})",
  "err_h": "Prices could not be loaded",
  "err_rate": "The service is limiting requests. The app waits and tries again.",
  "err_server": "The service is having problems. The app waits and tries again.",
  "err_http": "The service answered with error {0}.",
  "err_network": "The connection failed. Check your network and retry.",
  "offline_h": "You are offline",
  "offline_b": "Connect to the internet to load prices. Saved data is shown when it exists.",
  "empty_favs_h": "No favorites yet",
  "empty_favs_b": "Select a coin and choose Add to favorites.",
  "empty_search_h": "No matches",
  "empty_search_b": "No coin matches \"{0}\".",
  "clear_search": "Clear search",
  "live_toggle": "Live prices",
  "live_off": "Live prices are off",
  "live_price": "Live: {0}",
  "live_connecting": "Connecting to live prices...",
  "live_wait": "Live connection lost. Reconnecting in {0} s",
  "privacy_h": "Privacy",
  "privacy_b": "Prices come from {0}. No account, no analytics, nothing about you is sent. Saved data stays on this console.",
  "ping": "Check service",
  "ping_wait": "Checking...",
  "ping_ok": "The price service is reachable.",
  "ping_fail": "Error: the price service did not answer ({0}).",
  "clear_cache": "Clear cached data",
  "cache_cleared": "Cleared {0} KB",
  "disclaimer": "Prices are for information only and are not financial advice.",
  "detail_loading": "Loading details...",
  "detail_fail": "Error: details unavailable ({0})"
}
```

`lang/tr.json` (Turkish):

```json
{"title":"Piyasa \u0130zleyici","online":"\u00c7evrimi\u00e7i","offline":"\u00c7evrimd\u0131\u015f\u0131","live":"Canl\u0131","tab_market":"Piyasa","tab_favs":"Favoriler","tab_info":"Bilgi","search_ph":"Coin ara","refresh":"Yenile","load_more":"Daha fazla y\u00fckle","retry":"Yeniden dene","loading":"Y\u00fckleniyor...","updated":"G\u00fcncellendi {0}","stale":"{0} tarihli kay\u0131tl\u0131 veri g\u00f6steriliyor","wait_n":"Sonraki yenileme {0} sn i\u00e7inde","fav_add":"Favorilere ekle","fav_remove":"Favoriden \u00e7\u0131kar","details":"Ayr\u0131nt\u0131lar","save_logo":"Logoyu kaydet","logo_progress":"Logo kaydediliyor %{0}","logo_saved":"Logo \u015furaya kaydedildi: {0}","logo_fail":"Hata: logo al\u0131namad\u0131 ({0})","err_h":"Fiyatlar y\u00fcklenemedi","err_rate":"Servis istekleri s\u0131n\u0131rl\u0131yor. Uygulama bekleyip yeniden dener.","err_server":"Serviste sorun var. Uygulama bekleyip yeniden dener.","err_http":"Servis {0} hatas\u0131yla yan\u0131t verdi.","err_network":"Ba\u011flant\u0131 ba\u015far\u0131s\u0131z oldu. A\u011f\u0131n\u0131z\u0131 kontrol edip yeniden deneyin.","offline_h":"\u00c7evrimd\u0131\u015f\u0131s\u0131n\u0131z","offline_b":"Fiyatlar\u0131 y\u00fcklemek i\u00e7in internete ba\u011flan\u0131n. Varsa kay\u0131tl\u0131 veri g\u00f6sterilir.","empty_favs_h":"Hen\u00fcz favori yok","empty_favs_b":"Bir coin se\u00e7ip Favorilere ekle'yi kullan\u0131n.","empty_search_h":"E\u015fle\u015fme yok","empty_search_b":"\"{0}\" ile e\u015fle\u015fen coin yok.","clear_search":"Aramay\u0131 temizle","live_toggle":"Canl\u0131 fiyatlar","live_off":"Canl\u0131 fiyatlar kapal\u0131","live_price":"Canl\u0131: {0}","live_connecting":"Canl\u0131 fiyatlara ba\u011flan\u0131l\u0131yor...","live_wait":"Canl\u0131 ba\u011flant\u0131 koptu. {0} sn sonra yeniden ba\u011flan\u0131lacak","privacy_h":"Gizlilik","privacy_b":"Fiyatlar {0} adreslerinden gelir. Hesap yok, analiz yok, hakk\u0131n\u0131zda hi\u00e7bir \u015fey g\u00f6nderilmez. Kay\u0131tl\u0131 veri bu konsolda kal\u0131r.","ping":"Servisi denetle","ping_wait":"Denetleniyor...","ping_ok":"Fiyat servisine ula\u015f\u0131l\u0131yor.","ping_fail":"Hata: fiyat servisi yan\u0131t vermedi ({0}).","clear_cache":"\u00d6nbelle\u011fi temizle","cache_cleared":"{0} KB temizlendi","disclaimer":"Fiyatlar yaln\u0131zca bilgi ama\u00e7l\u0131d\u0131r, yat\u0131r\u0131m tavsiyesi de\u011fildir.","detail_loading":"Ayr\u0131nt\u0131lar y\u00fckleniyor...","detail_fail":"Hata: ayr\u0131nt\u0131lar al\u0131namad\u0131 ({0})"}
```

`lang/de.json` (German):

```json
{"title":"Marktbeobachter","online":"Online","offline":"Offline","live":"Live","tab_market":"Markt","tab_favs":"Favoriten","tab_info":"Info","search_ph":"Coins suchen","refresh":"Aktualisieren","load_more":"Mehr laden","retry":"Erneut versuchen","loading":"L\u00e4dt...","updated":"Aktualisiert {0}","stale":"Gespeicherte Daten von {0}","wait_n":"N\u00e4chste Aktualisierung in {0} s","fav_add":"Zu Favoriten","fav_remove":"Favorit entfernen","details":"Details","save_logo":"Logo speichern","logo_progress":"Logo wird gespeichert {0} %","logo_saved":"Logo gespeichert in {0}","logo_fail":"Fehler: Logo fehlgeschlagen ({0})","err_h":"Kurse konnten nicht geladen werden","err_rate":"Der Dienst begrenzt Anfragen. Die App wartet und versucht es erneut.","err_server":"Der Dienst hat Probleme. Die App wartet und versucht es erneut.","err_http":"Der Dienst antwortete mit Fehler {0}.","err_network":"Die Verbindung ist fehlgeschlagen. Pr\u00fcfe dein Netzwerk und versuche es erneut.","offline_h":"Du bist offline","offline_b":"Verbinde dich mit dem Internet, um Kurse zu laden. Gespeicherte Daten werden angezeigt, falls vorhanden.","empty_favs_h":"Noch keine Favoriten","empty_favs_b":"W\u00e4hle einen Coin und tippe auf Zu Favoriten.","empty_search_h":"Keine Treffer","empty_search_b":"Kein Coin passt zu \"{0}\".","clear_search":"Suche l\u00f6schen","live_toggle":"Live-Kurse","live_off":"Live-Kurse sind aus","live_price":"Live: {0}","live_connecting":"Verbinde mit Live-Kursen...","live_wait":"Live-Verbindung verloren. Neuer Versuch in {0} s","privacy_h":"Datenschutz","privacy_b":"Kurse kommen von {0}. Kein Konto, keine Analyse, nichts \u00fcber dich wird gesendet. Gespeicherte Daten bleiben auf dieser Konsole.","ping":"Dienst pr\u00fcfen","ping_wait":"Pr\u00fcfe...","ping_ok":"Der Kursdienst ist erreichbar.","ping_fail":"Fehler: Der Kursdienst antwortet nicht ({0}).","clear_cache":"Zwischenspeicher leeren","cache_cleared":"{0} KB gel\u00f6scht","disclaimer":"Kurse dienen nur der Information und sind keine Anlageberatung.","detail_loading":"Details werden geladen...","detail_fail":"Fehler: Details nicht verf\u00fcgbar ({0})"}
```

`lang/es.json` (Spanish):

```json
{"title":"Vigilante de mercado","online":"En l\u00ednea","offline":"Sin conexi\u00f3n","live":"En vivo","tab_market":"Mercado","tab_favs":"Favoritos","tab_info":"Info","search_ph":"Buscar monedas","refresh":"Actualizar","load_more":"Cargar m\u00e1s","retry":"Reintentar","loading":"Cargando...","updated":"Actualizado {0}","stale":"Mostrando datos guardados de {0}","wait_n":"Pr\u00f3xima actualizaci\u00f3n en {0} s","fav_add":"A\u00f1adir a favoritos","fav_remove":"Quitar favorito","details":"Detalles","save_logo":"Guardar logo","logo_progress":"Guardando logo {0} %","logo_saved":"Logo guardado en {0}","logo_fail":"Error: fall\u00f3 el logo ({0})","err_h":"No se pudieron cargar los precios","err_rate":"El servicio limita las solicitudes. La app espera y vuelve a intentarlo.","err_server":"El servicio tiene problemas. La app espera y vuelve a intentarlo.","err_http":"El servicio respondi\u00f3 con el error {0}.","err_network":"Fall\u00f3 la conexi\u00f3n. Revisa tu red y reintenta.","offline_h":"Sin conexi\u00f3n","offline_b":"Con\u00e9ctate a internet para cargar precios. Se muestran los datos guardados si existen.","empty_favs_h":"A\u00fan no hay favoritos","empty_favs_b":"Selecciona una moneda y elige A\u00f1adir a favoritos.","empty_search_h":"Sin resultados","empty_search_b":"Ninguna moneda coincide con \"{0}\".","clear_search":"Borrar b\u00fasqueda","live_toggle":"Precios en vivo","live_off":"Los precios en vivo est\u00e1n desactivados","live_price":"En vivo: {0}","live_connecting":"Conectando con los precios en vivo...","live_wait":"Se perdi\u00f3 la conexi\u00f3n en vivo. Reintento en {0} s","privacy_h":"Privacidad","privacy_b":"Los precios vienen de {0}. Sin cuenta, sin anal\u00edticas, no se env\u00eda nada sobre ti. Los datos guardados se quedan en esta consola.","ping":"Comprobar servicio","ping_wait":"Comprobando...","ping_ok":"El servicio de precios est\u00e1 disponible.","ping_fail":"Error: el servicio de precios no respondi\u00f3 ({0}).","clear_cache":"Borrar datos en cach\u00e9","cache_cleared":"Se borraron {0} KB","disclaimer":"Los precios son solo informativos y no son asesoramiento financiero.","detail_loading":"Cargando detalles...","detail_fail":"Error: detalles no disponibles ({0})"}
```

`lang/fr.json` (French):

```json
{"title":"Suivi du march\u00e9","online":"En ligne","offline":"Hors ligne","live":"En direct","tab_market":"March\u00e9","tab_favs":"Favoris","tab_info":"Infos","search_ph":"Rechercher des cryptos","refresh":"Actualiser","load_more":"Charger plus","retry":"R\u00e9essayer","loading":"Chargement...","updated":"Mis \u00e0 jour {0}","stale":"Donn\u00e9es enregistr\u00e9es de {0}","wait_n":"Prochaine actualisation dans {0} s","fav_add":"Ajouter aux favoris","fav_remove":"Retirer des favoris","details":"D\u00e9tails","save_logo":"Enregistrer le logo","logo_progress":"Enregistrement du logo {0} %","logo_saved":"Logo enregistr\u00e9 dans {0}","logo_fail":"Erreur : \u00e9chec du logo ({0})","err_h":"Impossible de charger les cours","err_rate":"Le service limite les requ\u00eates. L'app patiente puis r\u00e9essaie.","err_server":"Le service rencontre des probl\u00e8mes. L'app patiente puis r\u00e9essaie.","err_http":"Le service a r\u00e9pondu avec l'erreur {0}.","err_network":"La connexion a \u00e9chou\u00e9. V\u00e9rifiez votre r\u00e9seau et r\u00e9essayez.","offline_h":"Vous \u00eates hors ligne","offline_b":"Connectez-vous \u00e0 internet pour charger les cours. Les donn\u00e9es enregistr\u00e9es s'affichent si elles existent.","empty_favs_h":"Aucun favori pour le moment","empty_favs_b":"S\u00e9lectionnez une crypto puis choisissez Ajouter aux favoris.","empty_search_h":"Aucun r\u00e9sultat","empty_search_b":"Aucune crypto ne correspond \u00e0 \"{0}\".","clear_search":"Effacer la recherche","live_toggle":"Cours en direct","live_off":"Les cours en direct sont d\u00e9sactiv\u00e9s","live_price":"En direct : {0}","live_connecting":"Connexion aux cours en direct...","live_wait":"Connexion en direct perdue. Nouvel essai dans {0} s","privacy_h":"Confidentialit\u00e9","privacy_b":"Les cours viennent de {0}. Aucun compte, aucune analyse, rien sur vous n'est envoy\u00e9. Les donn\u00e9es enregistr\u00e9es restent sur cette console.","ping":"V\u00e9rifier le service","ping_wait":"V\u00e9rification...","ping_ok":"Le service de cours est joignable.","ping_fail":"Erreur : le service de cours n'a pas r\u00e9pondu ({0}).","clear_cache":"Vider le cache","cache_cleared":"{0} Ko effac\u00e9s","disclaimer":"Les cours sont fournis \u00e0 titre informatif et ne constituent pas un conseil financier.","detail_loading":"Chargement des d\u00e9tails...","detail_fail":"Erreur : d\u00e9tails indisponibles ({0})"}
```

`lang/ja.json` (Japanese):

```json
{"title":"\u30de\u30fc\u30b1\u30c3\u30c8\u30a6\u30a9\u30c3\u30c1","online":"\u30aa\u30f3\u30e9\u30a4\u30f3","offline":"\u30aa\u30d5\u30e9\u30a4\u30f3","live":"\u30e9\u30a4\u30d6","tab_market":"\u30de\u30fc\u30b1\u30c3\u30c8","tab_favs":"\u304a\u6c17\u306b\u5165\u308a","tab_info":"\u60c5\u5831","search_ph":"\u30b3\u30a4\u30f3\u3092\u691c\u7d22","refresh":"\u66f4\u65b0","load_more":"\u3055\u3089\u306b\u8aad\u307f\u8fbc\u3080","retry":"\u518d\u8a66\u884c","loading":"\u8aad\u307f\u8fbc\u307f\u4e2d...","updated":"{0} \u306b\u66f4\u65b0","stale":"{0} \u306b\u4fdd\u5b58\u3057\u305f\u30c7\u30fc\u30bf\u3092\u8868\u793a\u4e2d","wait_n":"\u6b21\u306e\u66f4\u65b0\u307e\u3067 {0} \u79d2","fav_add":"\u304a\u6c17\u306b\u5165\u308a\u306b\u8ffd\u52a0","fav_remove":"\u304a\u6c17\u306b\u5165\u308a\u304b\u3089\u5916\u3059","details":"\u8a73\u7d30","save_logo":"\u30ed\u30b4\u3092\u4fdd\u5b58","logo_progress":"\u30ed\u30b4\u3092\u4fdd\u5b58\u4e2d {0}%","logo_saved":"\u30ed\u30b4\u3092 {0} \u306b\u4fdd\u5b58\u3057\u307e\u3057\u305f","logo_fail":"\u30a8\u30e9\u30fc: \u30ed\u30b4\u3092\u53d6\u5f97\u3067\u304d\u307e\u305b\u3093\u3067\u3057\u305f ({0})","err_h":"\u4fa1\u683c\u3092\u8aad\u307f\u8fbc\u3081\u307e\u305b\u3093\u3067\u3057\u305f","err_rate":"\u30b5\u30fc\u30d3\u30b9\u304c\u30ea\u30af\u30a8\u30b9\u30c8\u3092\u5236\u9650\u3057\u3066\u3044\u307e\u3059\u3002\u3057\u3070\u3089\u304f\u5f85\u3063\u3066\u518d\u8a66\u884c\u3057\u307e\u3059\u3002","err_server":"\u30b5\u30fc\u30d3\u30b9\u306b\u554f\u984c\u304c\u3042\u308a\u307e\u3059\u3002\u3057\u3070\u3089\u304f\u5f85\u3063\u3066\u518d\u8a66\u884c\u3057\u307e\u3059\u3002","err_http":"\u30b5\u30fc\u30d3\u30b9\u304c\u30a8\u30e9\u30fc {0} \u3092\u8fd4\u3057\u307e\u3057\u305f\u3002","err_network":"\u63a5\u7d9a\u306b\u5931\u6557\u3057\u307e\u3057\u305f\u3002\u30cd\u30c3\u30c8\u30ef\u30fc\u30af\u3092\u78ba\u8a8d\u3057\u3066\u518d\u8a66\u884c\u3057\u3066\u304f\u3060\u3055\u3044\u3002","offline_h":"\u30aa\u30d5\u30e9\u30a4\u30f3\u3067\u3059","offline_b":"\u4fa1\u683c\u3092\u8aad\u307f\u8fbc\u3080\u306b\u306f\u30a4\u30f3\u30bf\u30fc\u30cd\u30c3\u30c8\u306b\u63a5\u7d9a\u3057\u3066\u304f\u3060\u3055\u3044\u3002\u4fdd\u5b58\u6e08\u307f\u306e\u30c7\u30fc\u30bf\u304c\u3042\u308c\u3070\u8868\u793a\u3057\u307e\u3059\u3002","empty_favs_h":"\u304a\u6c17\u306b\u5165\u308a\u306f\u307e\u3060\u3042\u308a\u307e\u305b\u3093","empty_favs_b":"\u30b3\u30a4\u30f3\u3092\u9078\u3093\u3067\u300c\u304a\u6c17\u306b\u5165\u308a\u306b\u8ffd\u52a0\u300d\u3092\u62bc\u3057\u3066\u304f\u3060\u3055\u3044\u3002","empty_search_h":"\u4e00\u81f4\u3059\u308b\u3082\u306e\u304c\u3042\u308a\u307e\u305b\u3093","empty_search_b":"\u300c{0}\u300d\u306b\u4e00\u81f4\u3059\u308b\u30b3\u30a4\u30f3\u306f\u3042\u308a\u307e\u305b\u3093\u3002","clear_search":"\u691c\u7d22\u3092\u30af\u30ea\u30a2","live_toggle":"\u30e9\u30a4\u30d6\u4fa1\u683c","live_off":"\u30e9\u30a4\u30d6\u4fa1\u683c\u306f\u30aa\u30d5\u3067\u3059","live_price":"\u30e9\u30a4\u30d6: {0}","live_connecting":"\u30e9\u30a4\u30d6\u4fa1\u683c\u306b\u63a5\u7d9a\u4e2d...","live_wait":"\u30e9\u30a4\u30d6\u63a5\u7d9a\u304c\u5207\u308c\u307e\u3057\u305f\u3002{0} \u79d2\u5f8c\u306b\u518d\u63a5\u7d9a\u3057\u307e\u3059","privacy_h":"\u30d7\u30e9\u30a4\u30d0\u30b7\u30fc","privacy_b":"\u4fa1\u683c\u306f {0} \u304b\u3089\u53d6\u5f97\u3057\u307e\u3059\u3002\u30a2\u30ab\u30a6\u30f3\u30c8\u3082\u5206\u6790\u3082\u306a\u304f\u3001\u3042\u306a\u305f\u306b\u95a2\u3059\u308b\u60c5\u5831\u306f\u9001\u4fe1\u3055\u308c\u307e\u305b\u3093\u3002\u4fdd\u5b58\u30c7\u30fc\u30bf\u306f\u3053\u306e\u672c\u4f53\u5185\u306b\u6b8b\u308a\u307e\u3059\u3002","ping":"\u30b5\u30fc\u30d3\u30b9\u3092\u78ba\u8a8d","ping_wait":"\u78ba\u8a8d\u4e2d...","ping_ok":"\u4fa1\u683c\u30b5\u30fc\u30d3\u30b9\u306b\u63a5\u7d9a\u3067\u304d\u307e\u3059\u3002","ping_fail":"\u30a8\u30e9\u30fc: \u4fa1\u683c\u30b5\u30fc\u30d3\u30b9\u304c\u5fdc\u7b54\u3057\u307e\u305b\u3093 ({0})\u3002","clear_cache":"\u30ad\u30e3\u30c3\u30b7\u30e5\u3092\u524a\u9664","cache_cleared":"{0} KB \u3092\u524a\u9664\u3057\u307e\u3057\u305f","disclaimer":"\u4fa1\u683c\u306f\u60c5\u5831\u63d0\u4f9b\u306e\u307f\u3092\u76ee\u7684\u3068\u3057\u3066\u304a\u308a\u3001\u6295\u8cc7\u52a9\u8a00\u3067\u306f\u3042\u308a\u307e\u305b\u3093\u3002","detail_loading":"\u8a73\u7d30\u3092\u8aad\u307f\u8fbc\u307f\u4e2d...","detail_fail":"\u30a8\u30e9\u30fc: \u8a73\u7d30\u3092\u53d6\u5f97\u3067\u304d\u307e\u305b\u3093 ({0})"}
```

`lang/ko.json` (Korean):

```json
{"title":"\ub9c8\ucf13 \uc6cc\uce58","online":"\uc628\ub77c\uc778","offline":"\uc624\ud504\ub77c\uc778","live":"\uc2e4\uc2dc\uac04","tab_market":"\uc2dc\uc7a5","tab_favs":"\uc990\uaca8\ucc3e\uae30","tab_info":"\uc815\ubcf4","search_ph":"\ucf54\uc778 \uac80\uc0c9","refresh":"\uc0c8\ub85c\uace0\uce68","load_more":"\ub354 \ubcf4\uae30","retry":"\ub2e4\uc2dc \uc2dc\ub3c4","loading":"\ubd88\ub7ec\uc624\ub294 \uc911...","updated":"{0} \uc5c5\ub370\uc774\ud2b8","stale":"{0}\uc5d0 \uc800\uc7a5\ub41c \ub370\uc774\ud130\ub97c \ud45c\uc2dc \uc911","wait_n":"\ub2e4\uc74c \uc0c8\ub85c\uace0\uce68\uae4c\uc9c0 {0}\ucd08","fav_add":"\uc990\uaca8\ucc3e\uae30\uc5d0 \ucd94\uac00","fav_remove":"\uc990\uaca8\ucc3e\uae30 \ud574\uc81c","details":"\uc0c1\uc138 \uc815\ubcf4","save_logo":"\ub85c\uace0 \uc800\uc7a5","logo_progress":"\ub85c\uace0 \uc800\uc7a5 \uc911 {0}%","logo_saved":"\ub85c\uace0\ub97c {0}\uc5d0 \uc800\uc7a5\ud588\uc2b5\ub2c8\ub2e4","logo_fail":"\uc624\ub958: \ub85c\uace0\ub97c \ubc1b\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4 ({0})","err_h":"\uac00\uaca9\uc744 \ubd88\ub7ec\uc624\uc9c0 \ubabb\ud588\uc2b5\ub2c8\ub2e4","err_rate":"\uc11c\ube44\uc2a4\uac00 \uc694\uccad\uc744 \uc81c\ud55c\ud558\uace0 \uc788\uc2b5\ub2c8\ub2e4. \uc571\uc774 \uae30\ub2e4\ub9b0 \ub4a4 \ub2e4\uc2dc \uc2dc\ub3c4\ud569\ub2c8\ub2e4.","err_server":"\uc11c\ube44\uc2a4\uc5d0 \ubb38\uc81c\uac00 \uc788\uc2b5\ub2c8\ub2e4. \uc571\uc774 \uae30\ub2e4\ub9b0 \ub4a4 \ub2e4\uc2dc \uc2dc\ub3c4\ud569\ub2c8\ub2e4.","err_http":"\uc11c\ube44\uc2a4\uac00 \uc624\ub958 {0}(\uc73c)\ub85c \uc751\ub2f5\ud588\uc2b5\ub2c8\ub2e4.","err_network":"\uc5f0\uacb0\uc5d0 \uc2e4\ud328\ud588\uc2b5\ub2c8\ub2e4. \ub124\ud2b8\uc6cc\ud06c\ub97c \ud655\uc778\ud558\uace0 \ub2e4\uc2dc \uc2dc\ub3c4\ud558\uc138\uc694.","offline_h":"\uc624\ud504\ub77c\uc778 \uc0c1\ud0dc\uc785\ub2c8\ub2e4","offline_b":"\uac00\uaca9\uc744 \ubd88\ub7ec\uc624\ub824\uba74 \uc778\ud130\ub137\uc5d0 \uc5f0\uacb0\ud558\uc138\uc694. \uc800\uc7a5\ub41c \ub370\uc774\ud130\uac00 \uc788\uc73c\uba74 \ud45c\uc2dc\ub429\ub2c8\ub2e4.","empty_favs_h":"\uc990\uaca8\ucc3e\uae30\uac00 \uc5c6\uc2b5\ub2c8\ub2e4","empty_favs_b":"\ucf54\uc778\uc744 \uc120\ud0dd\ud558\uace0 \uc990\uaca8\ucc3e\uae30\uc5d0 \ucd94\uac00\ub97c \ub204\ub974\uc138\uc694.","empty_search_h":"\uac80\uc0c9 \uacb0\uacfc \uc5c6\uc74c","empty_search_b":"\"{0}\"\uc640(\uacfc) \uc77c\uce58\ud558\ub294 \ucf54\uc778\uc774 \uc5c6\uc2b5\ub2c8\ub2e4.","clear_search":"\uac80\uc0c9 \uc9c0\uc6b0\uae30","live_toggle":"\uc2e4\uc2dc\uac04 \uac00\uaca9","live_off":"\uc2e4\uc2dc\uac04 \uac00\uaca9\uc774 \uaebc\uc838 \uc788\uc2b5\ub2c8\ub2e4","live_price":"\uc2e4\uc2dc\uac04: {0}","live_connecting":"\uc2e4\uc2dc\uac04 \uac00\uaca9\uc5d0 \uc5f0\uacb0\ud558\ub294 \uc911...","live_wait":"\uc2e4\uc2dc\uac04 \uc5f0\uacb0\uc774 \ub04a\uacbc\uc2b5\ub2c8\ub2e4. {0}\ucd08 \ud6c4 \ub2e4\uc2dc \uc5f0\uacb0\ud569\ub2c8\ub2e4","privacy_h":"\uac1c\uc778\uc815\ubcf4","privacy_b":"\uac00\uaca9\uc740 {0}\uc5d0\uc11c \uac00\uc838\uc635\ub2c8\ub2e4. \uacc4\uc815\ub3c4 \ubd84\uc11d\ub3c4 \uc5c6\uc73c\uba70 \uc0ac\uc6a9\uc790\uc5d0 \uad00\ud55c \uc815\ubcf4\ub294 \uc804\uc1a1\ub418\uc9c0 \uc54a\uc2b5\ub2c8\ub2e4. \uc800\uc7a5\ub41c \ub370\uc774\ud130\ub294 \uc774 \ucf58\uc194\uc5d0\ub9cc \ub0a8\uc2b5\ub2c8\ub2e4.","ping":"\uc11c\ube44\uc2a4 \ud655\uc778","ping_wait":"\ud655\uc778 \uc911...","ping_ok":"\uac00\uaca9 \uc11c\ube44\uc2a4\uc5d0 \uc5f0\uacb0\ud560 \uc218 \uc788\uc2b5\ub2c8\ub2e4.","ping_fail":"\uc624\ub958: \uac00\uaca9 \uc11c\ube44\uc2a4\uac00 \uc751\ub2f5\ud558\uc9c0 \uc54a\uc2b5\ub2c8\ub2e4 ({0}).","clear_cache":"\uce90\uc2dc \uc0ad\uc81c","cache_cleared":"{0}KB\ub97c \uc0ad\uc81c\ud588\uc2b5\ub2c8\ub2e4","disclaimer":"\uac00\uaca9\uc740 \uc815\ubcf4 \uc81c\uacf5\uc6a9\uc774\uba70 \ud22c\uc790 \uc870\uc5b8\uc774 \uc544\ub2d9\ub2c8\ub2e4.","detail_loading":"\uc0c1\uc138 \uc815\ubcf4\ub97c \ubd88\ub7ec\uc624\ub294 \uc911...","detail_fail":"\uc624\ub958: \uc0c1\uc138 \uc815\ubcf4\ub97c \uc0ac\uc6a9\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4 ({0})"}
```

`lang/zh.json` (Chinese):

```json
{"title":"\u884c\u60c5\u89c2\u5bdf","online":"\u5728\u7ebf","offline":"\u79bb\u7ebf","live":"\u5b9e\u65f6","tab_market":"\u5e02\u573a","tab_favs":"\u6536\u85cf","tab_info":"\u4fe1\u606f","search_ph":"\u641c\u7d22\u5e01\u79cd","refresh":"\u5237\u65b0","load_more":"\u52a0\u8f7d\u66f4\u591a","retry":"\u91cd\u8bd5","loading":"\u52a0\u8f7d\u4e2d...","updated":"\u66f4\u65b0\u4e8e {0}","stale":"\u663e\u793a {0} \u4fdd\u5b58\u7684\u6570\u636e","wait_n":"{0} \u79d2\u540e\u53ef\u518d\u6b21\u5237\u65b0","fav_add":"\u52a0\u5165\u6536\u85cf","fav_remove":"\u53d6\u6d88\u6536\u85cf","details":"\u8be6\u60c5","save_logo":"\u4fdd\u5b58\u6807\u5fd7","logo_progress":"\u6b63\u5728\u4fdd\u5b58\u6807\u5fd7 {0}%","logo_saved":"\u6807\u5fd7\u5df2\u4fdd\u5b58\u5230 {0}","logo_fail":"\u9519\u8bef:\u6807\u5fd7\u83b7\u53d6\u5931\u8d25({0})","err_h":"\u65e0\u6cd5\u52a0\u8f7d\u4ef7\u683c","err_rate":"\u670d\u52a1\u6b63\u5728\u9650\u5236\u8bf7\u6c42\u3002\u5e94\u7528\u4f1a\u7b49\u5f85\u540e\u91cd\u8bd5\u3002","err_server":"\u670d\u52a1\u51fa\u73b0\u95ee\u9898\u3002\u5e94\u7528\u4f1a\u7b49\u5f85\u540e\u91cd\u8bd5\u3002","err_http":"\u670d\u52a1\u8fd4\u56de\u9519\u8bef {0}\u3002","err_network":"\u8fde\u63a5\u5931\u8d25\u3002\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u91cd\u8bd5\u3002","offline_h":"\u60a8\u5df2\u79bb\u7ebf","offline_b":"\u8bf7\u8fde\u63a5\u4e92\u8054\u7f51\u4ee5\u52a0\u8f7d\u4ef7\u683c\u3002\u5982\u6709\u5df2\u4fdd\u5b58\u7684\u6570\u636e,\u5c06\u4f1a\u663e\u793a\u3002","empty_favs_h":"\u8fd8\u6ca1\u6709\u6536\u85cf","empty_favs_b":"\u9009\u62e9\u4e00\u4e2a\u5e01\u79cd,\u7136\u540e\u9009\u62e9\u52a0\u5165\u6536\u85cf\u3002","empty_search_h":"\u6ca1\u6709\u5339\u914d\u9879","empty_search_b":"\u6ca1\u6709\u5e01\u79cd\u5339\u914d\u201c{0}\u201d\u3002","clear_search":"\u6e05\u9664\u641c\u7d22","live_toggle":"\u5b9e\u65f6\u4ef7\u683c","live_off":"\u5b9e\u65f6\u4ef7\u683c\u5df2\u5173\u95ed","live_price":"\u5b9e\u65f6:{0}","live_connecting":"\u6b63\u5728\u8fde\u63a5\u5b9e\u65f6\u4ef7\u683c...","live_wait":"\u5b9e\u65f6\u8fde\u63a5\u5df2\u65ad\u5f00\u3002{0} \u79d2\u540e\u91cd\u8fde","privacy_h":"\u9690\u79c1","privacy_b":"\u4ef7\u683c\u6765\u81ea {0}\u3002\u65e0\u9700\u8d26\u6237,\u65e0\u7edf\u8ba1\u5206\u6790,\u4e0d\u4f1a\u53d1\u9001\u4efb\u4f55\u5173\u4e8e\u60a8\u7684\u4fe1\u606f\u3002\u4fdd\u5b58\u7684\u6570\u636e\u4ec5\u7559\u5728\u672c\u673a\u3002","ping":"\u68c0\u67e5\u670d\u52a1","ping_wait":"\u6b63\u5728\u68c0\u67e5...","ping_ok":"\u4ef7\u683c\u670d\u52a1\u53ef\u4ee5\u8bbf\u95ee\u3002","ping_fail":"\u9519\u8bef:\u4ef7\u683c\u670d\u52a1\u65e0\u54cd\u5e94({0})\u3002","clear_cache":"\u6e05\u9664\u7f13\u5b58\u6570\u636e","cache_cleared":"\u5df2\u6e05\u9664 {0} KB","disclaimer":"\u4ef7\u683c\u4ec5\u4f9b\u53c2\u8003,\u4e0d\u6784\u6210\u6295\u8d44\u5efa\u8bae\u3002","detail_loading":"\u6b63\u5728\u52a0\u8f7d\u8be6\u60c5...","detail_fail":"\u9519\u8bef:\u65e0\u6cd5\u83b7\u53d6\u8be6\u60c5({0})"}
```

## The `net` calls as the app uses them

| Call | Form | Result | Notes |
|---|---|---|---|
| `net.get(url[, headers])` | `await` | `res` | Never rejects: check `res.ok`, `res.status`, `res.error`. Used for the service check. |
| `net.json(url[, headers])` | `await` | parsed data | Rejects with an `Error` (`"HTTP 429"`, a network error, `"invalid JSON: ..."`). Always inside `try`/`catch`. Used for details. |
| `net.request(options, callback)` | callback | request id | Cancellable with `net.cancel(id)`; the callback is not called after a cancel. Without a callback it returns a Promise and cannot be cancelled. The app wraps the callback form in a Promise (`request()`), keeping the id. |
| `net.download(url, path[, null, progress])` | `await` | absolute path | Rejects on failure. `progress(now, total)` reports bytes. A relative `path` is the app's data folder. |
| `net.cancel(id)` | | | Stops one request. |
| `net.clearCache()` | | bytes freed | Empties the SDK's offline HTTP and image cache. |
| `net.ws(url[, {headers, protocols, cookies}])` | | socket id | Poll with `net.wsPoll(id)` every frame; `net.wsSend(id, text)`, `net.wsClose(id[, code[, reason]])`, `net.wsState(id)`. |
| `net.oauth(options)` | `await` | `{code, state, verifier, params, url}` | Sign-in in an OS browser window; rejects when cancelled. |
| `net.encode(text)` | | URL-encoded text | Use it for every user-supplied URL part. |
| `gfx.imageUrl(url[, maxSize])`, `gfx.imageState(url[, maxSize])` | each frame | image or `null`; `"loading"`, `"ready"`, `"error: <reason>"` | Pass the drawn size as `maxSize` for thumbnails. |
| `sys.online()` | | boolean | Check before starting work; poll it to notice a change. |

`net.request` options used: `responseType: "json"` (`res.data`), `cache: seconds`, `retry: n`, `timeout: seconds`, `headers`. The response has `ok`, `status`, `body`, `data`, `error`, `headers` (lowercase names), `fromCache`, `stale`. Other options in the SDK reference: `json`, `form`, `multipart`, `file`, `saveTo`, `maxBytes`, `redirects`, `cookies`, `method`, `body`, `contentType`.

## Patterns the code follows

### Request lifecycle, cancel and late replies

- One list request at a time (`listReq`). The id is kept so `net.cancel(listReq)` can stop it on suspend and close.
- `generation` is bumped whenever the work is cancelled. After every `await`, the code compares its own `gen` and drops a reply from an older request. The golden probe uses the same token.
- After `close`, nothing touches the SDK: async functions end in `wake()`, which does nothing once `closed` is set.
- Never call `net.*` inside `draw`. Buttons record a click (`act`), `applyPending()` runs after `endFrame`; the network call starts there.

### Offline and errors

- `sys.online()` is checked before each request, and every 2 s in `update`. Going offline closes the socket and shows an Offline badge; coming back online refreshes automatically when the data is stale or failed.
- With no network the app shows the saved snapshot (`cache/markets.json`, written by `fs.write`) with the line "Showing saved data from HH:MM", or an offline card with a Retry button when there is none. An empty screen is never an acceptable offline state.
- `net.request` never rejects: a failure is `res.ok === false`. `errorFor(res)` maps 429, 5xx, other statuses and "no answer" to four user texts. Promise calls that can reject (`net.json`, `net.download`) sit in `try`/`catch`; an unhandled rejection opens the error screen.
- Remote data is untrusted: `normalizeCoin` takes only the fields it needs, with a type check and a length limit each; image URLs must be `https://`; message text is parsed with `json.decode` (it returns `null` for invalid text) and ignored when the shape is wrong. Third-party text is shown as plain text only. Never run fetched text as code (store review rejects it).

### Cache, retry, rate limit and backoff

- `cache: 120` lets the SDK answer from its disk cache for 120 s, revalidate with `ETag`/`Last-Modified`, and serve the last good answer (`res.stale`) when the network fails.
- `retry: 2` makes the SDK repeat a safe GET on no answer, 408, 429 and 5xx (0.5, 1, 2 s backoff, `Retry-After` honored up to 60 s). Use `retry` only for requests that are safe to repeat; never for `POST` that creates something.
- The app adds its own limits on top: a refresh is allowed once per 15 s and a "Load more" once per 3 s (`waitSecs`), the button shows the countdown, and the footer says why nothing happened. After the SDK's retries fail, the wait doubles from 5 s up to 120 s (`backoff`), or follows `Retry-After` when the server sent it. The wait is reset by the next success.
- A failing detail request starts a 10 s cooldown instead of being retried on every click. At most 64 requests per app may run at once; this app runs one list request and one detail request.

### WebSocket

- `net.ws(url)` returns an id at once; events arrive through `net.wsPoll(id)` (`open`, `message`, `error`, `close`). Poll every frame (`update`); a socket whose unread messages pass 16 MB is closed. Limits: 4 sockets per app, 4 MB per message, binary data as base64 text. A quiet socket is pinged every 25 s.
- The socket exists only while it is wanted (`wantSocket()`: active, online, live prices on, a coin selected, not the Info tab). Selecting another coin, leaving the tab, going offline, suspend and close all call `net.wsClose`.
- A `close` or `error` event releases the id and schedules a reconnect with backoff (2, 4, 8, ... up to 30 s). The sleep of the console ends sockets with a `close` event, so `resume` resets the backoff and reconnects.
- Messages can arrive many times per second: the app keeps only the last price and a fixed-size history (`TICKS_MAX`), never a log of messages, and it parses defensively.
- Status is shown in words: "Live", "Connecting to live prices...", "Live connection lost. Reconnecting in N s", "Live prices are off".

### Images

- `gfx.imageUrl(url, maxSize)` is immediate mode: call it every frame; the first call starts the download and it returns `null` until the picture is ready. Draw a placeholder meanwhile, and read `gfx.imageState` for `"error: ..."`. Pictures are cached on the SD card (96 MB per app) and decoded off the main thread.
- A `nxui.virtuallist` row is plain text and cannot hold an image. Images therefore live in a detail strip drawn with `gfx` below the nxui viewport: the app calls `nxui.begin(w, h - STRIP_H)` and draws into the remaining area, so the coordinates are known without reading widget positions. For an image grid or feed, draw the visible cells yourself (`ui.beginFeed` in the SDK reference is the built-in alternative) and request only the cells on screen.

### Lists and lazy loading

- `nxui.virtuallist(id, items, rowHeight, viewHeight, selectedRow)` draws only the visible rows, so a long list stays cheap. Rebuild the row strings only when the data, the filter or the language changes (`viewDirty`).
- It reports selection only, not the scroll position. Lazy loading therefore uses a last row, "Load more", that behaves as a button: selecting it asks for the next page (`page + 1`), merges without duplicates (`known` set), and the row disappears when a page comes back short.
- `LIST_CHROME` (window height the list does not own) and the banner and action heights are estimates, not measurements: set them from a 720p screenshot.

### Persistence

- `store.set` / `store.get` keep small settings (favorites, tab, live-prices switch); `store.save()` runs on suspend and focus loss. `fs.write` keeps the cached snapshot in the app's data folder; `fs.isdir`/`fs.mkdir` create `cache/` first; `fs.remove(path, true)` deletes it for good. Do not store tokens or personal data unless the feature needs it, and say so in the privacy text.
- Every file is validated on read (`json.decode` returns `null` for a damaged file); a damaged cache is ignored, never fatal.

### Sign-in with `net.oauth` (only when the service needs an account)

Not part of `main.js`: Market Watch needs no account. Use the code flow with PKCE; the sign-in page opens in an OS browser window and the call returns when it reaches `redirect` (a loopback address or `nxv://app/<id>...`). `state` is added and checked for you.

```js
async function signIn() {
  try {
    const r = await net.oauth({
      url: "https://auth.example.com/authorize?client_id=PUBLIC_CLIENT_ID&response_type=code&scope=read",
      redirect: "http://localhost/callback", pkce: true,
    });
    const res = await net.request({
      url: "https://auth.example.com/token", method: "POST", responseType: "json",
      form: { grant_type: "authorization_code", code: r.code, redirect_uri: "http://localhost/callback",
              client_id: "PUBLIC_CLIENT_ID", code_verifier: r.verifier },
    });
    if (!res.ok || !res.data || !res.data.access_token) throw new Error("token");
    token = res.data.access_token;                 // keep in memory; store.set only if the user asked to stay signed in
  } catch (e) {
    status = String((e && e.message) || e) === "cancelled" ? "signin_cancelled" : "signin_failed";
  }
}
```

- The client id of a public client is not a secret; a client secret is. Never ship one: use a service that supports PKCE without a secret, or keep the secret on your own server.
- A token is a credential: send it only in a `headers: { Authorization: ... }` value to your own service, never in a URL, a log line or a file in `fs`'s shared folders. Provide a sign-out that clears it.
- Some sites block embedded browsers; offer a fallback (a device code shown as text) when sign-in cannot open. This snippet has not been run on a console.

### Secrets

The package is public. Use only public endpoints and keyless APIs, or a user-supplied key typed into a text field and kept in `store` (say so in the privacy text). Do not hard-code keys, passwords or tokens, and never print them with `sys.log`.

## Store privacy declarations

The SDK has no separate privacy form; the declarations live in the files the Store review reads ([Publishing](../../Publishing/PUBLISHING.md), [review checklist](../../Publishing/REVIEW.md)).

- `app.json` `permissions`: `["network"]` and nothing else. In the pull request say why it is needed, which hosts the app contacts, what is sent (here: only the public request URL, nothing about the user) and what is kept on the console (favorites, the cached snapshot, downloaded logos).
- `store.json`: truthful `features` (`"online"`, plus the input modes you tested), `age` (`"everyone"`; `"teen"` for user-generated web content), and a description that names the data source and states "no account, no analytics, no personal data sent". The Store derives `online` from `net.*` use; a value you write wins, so keep it correct.

```json
{
  "kind": "app",
  "features": ["online", "touch", "controller"],
  "tags": ["crypto", "prices", "live"],
  "subtitle": {"en": "Live prices from public APIs"},
  "description": {"en": "Browse market prices, keep favorites and watch a live price.\n\nPrices come from public APIs (api.coingecko.com, stream.binance.com). No account, no analytics, nothing about you is sent. Saved data stays on this console.\n\nPrices are for information only and are not financial advice."},
  "age": "everyone"
}
```

- `README.md`: the id / language / SDK / permissions table, and a list of third-party services with their terms and attribution rules. The two services here are examples that answered while this recipe was written; limits and terms can change, so read them and replace the endpoints if they do not fit your app.
- In the app: a visible privacy text that lists the hosts (the Info tab), a switch for the optional live connection, and a button that clears cached data.
- Never collect or upload personal data, keys or passwords; no tracking or analytics the user did not ask for; no ads that harm the experience; no code downloaded and executed.

## Checks

Run from `<repo>`. All must exit 0.

```text
python SDK/Tools/nxv/nxv.py check <project>
python SDK/Tools/nxv/nxv_i18n.py --check <project>
python SDK/Tools/nxv/nxv.py pack <project> -o SDK/AI/golden/.packages/marketwatch.nxvapp
```

- `check` validates the manifest, permissions (a `net.*` call without `"network"` fails), design rules and the eight locale files. Add `--sdk <Nexvyn OS source checkout>` (or `NEXVYN_SDK`) and `--frames 600` to also run `tools/js_check.mjs` (Node.js 18+), a mock-SDK smoke run. Its network is a mock: it proves syntax and API names, not behavior.
- Test the behavior on the console (or in Studio, Run) against the real services and against failure: airplane mode, a blocked host, a 429 or a slow answer, and a socket that drops. The PC checks do not exercise any of these.
- `pack` must write the package outside the source folder.

## Acceptance list

Tick each line after seeing it in the running app. A line that was not seen is not ticked.

- [ ] First start online: the loading state appears, then the list; the list scrolls smoothly with 50+ rows; "Load more" adds a page and then disappears when the data ends.
- [ ] First start offline, no snapshot: the offline card with Retry; no blank screen, no error screen.
- [ ] Start offline with a snapshot: the saved list and the "Showing saved data" line; going online refreshes by itself.
- [ ] A failing service (block the host or force a 429): data stays, the reason is shown in words, the countdown runs, the app does not spin and does not hammer the service.
- [ ] Refresh twice quickly: the second does nothing and the countdown explains why.
- [ ] Select a coin: the thumbnail loads, the live price updates, the sparkline grows; switching coin closes the old socket and opens one new socket.
- [ ] Pull the network during live prices: "Live connection lost", automatic reconnect with growing delay, no frozen frame.
- [ ] Close the window while a request and a socket are active: nothing runs afterwards, no error in the log (`sdmc:/NexvynOS/System/Logs/Apps/<id>.log`).
- [ ] Suspend and resume: requests are cancelled, the socket is re-opened, a late reply does not change the screen.
- [ ] Details, Save logo (with progress) and Check service each show a result or a clear error; a failing one can be repeated.
- [ ] Clear cached data empties the snapshot and the SDK cache and says how much was freed.
- [ ] Light, dark and high contrast; German, Japanese, Korean and Chinese at the largest text scale show no cut text; minimum window size works.
- [ ] Controller only (docked, no touch) reaches every control; Ctrl+R refreshes; Escape clears the selection.
- [ ] Idle for 3 s without a socket: the performance panel (Ctrl+Alt+P) shows the frame cost drop.

## Performance budget

Network profile: 32 MB, 60 fps.

These are proposed device targets, not measurements: frame work P95 <= 16.667 ms at 60 Hz; late presents <= 1%; resize request-to-present P95 <= 50 ms; launch-to-window <= 50 ms; memory growth <= ~43 KB per open/close cycle after warm-up. There is no guaranteed RAM allocation per app. Host or emulator results are never device measurements.

## Checklist

- [ ] `nxv.py check` and `nxv_i18n.py --check` exit 0; `pack` wrote a package outside the source folder.
- [ ] Every line of the acceptance list is ticked from a real run, or listed as not tested.
- [ ] Declared permissions match the code; no secret in any packaged file; hosts and data are listed in the privacy text, `store.json` and the README.
- [ ] Exercise `app.suspend`, `app.resume`, `app.focus` and `app.close`: cancel requests, close sockets, save state, ignore stale replies.
- [ ] Test held, pressed, released and cancelled input; controller, keyboard and touch; handheld and docked; minimum size and fullscreen.
- [ ] Measure the proposed device budget on hardware; remove generated package files from the source folder.

## Common mistakes

- Calling `net.*` in `draw`, or starting a request per frame; no timeout, no rate limit, no backoff.
- Not checking `sys.online()`; a blank or frozen screen while offline; raw exception text shown to the user.
- Treating `net.get` or `net.request` as if they rejected (they report `res.ok`), or `await net.json` without `try`/`catch`.
- Using the Promise form of `net.request` and then needing to cancel it (only the callback form returns an id).
- Accepting a reply after close, suspend or a newer request; polling a socket less than once per frame; leaving sockets open on a screen that does not need them.
- Retrying a non-idempotent request; hard-coded keys, tokens or client secrets; putting a token in a URL or a log.
- Trusting the shape of remote JSON or WebSocket messages; running fetched text as code.
- Calling `gfx.imageUrl` once instead of every frame, or without a `maxSize` for thumbnails.
- Expecting `nxui.virtuallist` rows to hold images or to report the scroll position.
- Expecting the PC checks to test the network behavior.

Verification evidence and limits: [golden results](../golden/RESULTS.md). The checklists above describe work to perform for a product; they are not claims of completed device or interactive testing.
