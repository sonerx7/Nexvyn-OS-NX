-- Prismbreak
-- A neon 3D hover-runner for Nexvyn OS (Lua 5.4 / SDK 1.16).
--
-- Art direction (this game's own):
--   feeling     : a high-speed night run through a shattered prism storm
--   palette     : void navy, electric cyan, acid lime, hot magenta, amber sun
--   typography  : wide-tracked uppercase, thin mono labels, chromatic offset on the wordmark
--   camera      : low chase camera that leans with the craft, FOV kick on boost, hard shake on impact
--   motion      : parallax starfield, recycled pylons and gate arches, additive shard glow
--   sound       : glass arpeggio loop, filtered impacts, rising boost sweep
--   UI shape    : chamfered panels, hairline rules, diagonal accents, no default OS widgets
--
-- Controls: left stick / D-pad / A-D steer, A / Space boost, Esc / + pause, touch drag + tap.

local app = {}

local VOID, DEEP, NEBULA = "#050716", "#0A0F2A", "#24163E"
local CYAN, LIME, MAGENTA, AMBER = "#39F5FF", "#B6FF5C", "#FF4D9D", "#FFB35C"
local ICE, DIM, HAZE = "#EAF7FF", "#64749A", "#9AB6D8"

local sqrt, sin, cos, atan, min, max, abs, floor, random, pi =
  math.sqrt, math.sin, math.cos, math.atan, math.min, math.max, math.abs, math.floor, math.random, math.pi
local TAU = pi * 2

local function clamp(v, a, b) if v < a then return a elseif v > b then return b end return v end
local function lerp(a, b, k) return a + (b - a) * k end
local function expo(dt, k) return 1 - math.exp(-dt * k) end

local W, H = 1280, 720
local state = "title"local sel = 1
local rects = {}
local tGlobal = 0
local flash, shake = 0, 0
local touchSteer = 0

local cfg = { music = true, sfx = true, rumble = true, shake = true }
local best = 0
local newBest = false

-- ------------------------------------------------------------------ meshes and world
local track, laneLine, edgeRail, dashMesh
local pylonMesh, pylonCap, archPostMesh, archBeamMesh, archStripMesh
local starMesh, shardMesh, shardHalo, spireMesh, spireTip, blockMesh, blockStripe, debrisMesh
local shadowMesh
local craft = {}
local craftLight, rimLight

local pylons, arches, starsA, starsB, dashes = {}, {}, {}, {}, {}
local pylonXf, pylonCapXf, postXf, beamXf, stripXf, dashXf, starXfA, starXfB = {}, {}, {}, {}, {}, {}, {}, {}
local titleShards = {}

local player, run, obstacles, shards, particles
local camX, camY, camZ = 0, 4.4, 9.6

local touch = { on = false, x0 = 0, y0 = 0, x = 0, y = 0, t0 = 0, moved = 0 }
local held = {}

-- ------------------------------------------------------------------ math for composed parts
local function m4mul(a, b)
  local r = {}
  for c = 0, 3 do
    for row = 0, 3 do
      local s = 0
      for k = 0, 3 do s = s + a[k * 4 + row + 1] * b[c * 4 + k + 1] end
      r[c * 4 + row + 1] = s
    end
  end
  return r
end

local function m4trans(x, y, z)
  return { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1 }
end

local function m4rotx(a)
  local c, s = cos(a), sin(a)
  return { 1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1 }
end

local function m4roty(a)
  local c, s = cos(a), sin(a)
  return { c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1 }
end

local function m4rotz(a)
  local c, s = cos(a), sin(a)
  return { c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 }
end

local function m4scale(x, y, z)
  return { x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1 }
end

local function setXf(arr, i, x, y, z, rx, ry, rz, s)
  local o = (i - 1) * 7
  arr[o + 1], arr[o + 2], arr[o + 3] = x, y, z
  arr[o + 4], arr[o + 5], arr[o + 6], arr[o + 7] = rx or 0, ry or 0, rz or 0, s or 1
end

local function withAlpha(hex, a)
  return hex .. string.format("%02X", floor(clamp(a, 0, 1) * 255 + 0.5))
end

-- ------------------------------------------------------------------ mesh builders
local function makeShard()
  local V = {
    0, 0.55, 0, 0, -0.55, 0,
    0.38, 0, 0, 0, 0, 0.38, -0.38, 0, 0, 0, 0, -0.38,
  }
  local I = {
    1, 4, 3, 1, 5, 4, 1, 6, 5, 1, 3, 6,
    2, 3, 4, 2, 4, 5, 2, 5, 6, 2, 6, 3,
  }
  local C = {
    57, 245, 255, 182, 255, 92,
    87, 250, 255, 234, 247, 255, 87, 250, 255, 255, 77, 157,
  }
  return g3d.custom(V, I, C, true)
end

local function buildWorld()
  track = g3d.mesh("plane", 17, 220, 1)
  track:setColor("#071026")
  g3d.material(track, { metallic = 0.06, roughness = 0.55 })

  laneLine = g3d.mesh("box", 0.05, 0.012, 220)
  laneLine:setColor("#0B4155")
  g3d.material(laneLine, { metallic = 0.0, roughness = 0.35, emissive = "#0E7D99", emissiveStrength = 0.55 })

  edgeRail = g3d.mesh("box", 0.13, 0.11, 220)
  edgeRail:setColor("#06222E")
  g3d.material(edgeRail, { metallic = 0.2, roughness = 0.25, emissive = CYAN, emissiveStrength = 1.6 })

  dashMesh = g3d.mesh("box", 0.09, 0.018, 1.55)
  dashMesh:setColor("#0A3342")
  g3d.material(dashMesh, { metallic = 0.1, roughness = 0.3, emissive = "#2BC9E8", emissiveStrength = 0.95 })

  pylonMesh = g3d.mesh("box", 0.24, 2.8, 0.24)
  pylonMesh:setColor("#101E48")
  g3d.material(pylonMesh, { metallic = 0.7, roughness = 0.28 })

  pylonCap = g3d.mesh("box", 0.34, 0.09, 0.34)
  pylonCap:setColor("#2A0E2A")
  g3d.material(pylonCap, { emissive = MAGENTA, emissiveStrength = 2.3, roughness = 0.3 })

  archPostMesh = g3d.mesh("box", 0.5, 5.6, 0.5)
  archPostMesh:setColor("#0D1A3E")
  g3d.material(archPostMesh, { metallic = 0.55, roughness = 0.35 })

  archBeamMesh = g3d.mesh("box", 17, 0.45, 0.5)
  archBeamMesh:setColor("#101F4A")
  g3d.material(archBeamMesh, { metallic = 0.6, roughness = 0.3 })

  archStripMesh = g3d.mesh("box", 16.1, 0.07, 0.1)
  archStripMesh:setColor("#0A2E3A")
  g3d.material(archStripMesh, { emissive = CYAN, emissiveStrength = 1.8, roughness = 0.2 })

  starMesh = g3d.mesh("sphere", 0.07, 6, 4)
  starMesh:setColor("#FFFFFF")
  g3d.material(starMesh, { emissive = "#FFFFFF", emissiveStrength = 1.5, roughness = 0.5 })

  shardMesh = makeShard()
  g3d.material(shardMesh, { metallic = 0.35, roughness = 0.12, emissive = "#39F5FF", emissiveStrength = 1.9 })

  shardHalo = g3d.mesh("sphere", 0.42, 12, 8)
  shardHalo:setColor("#1A8C99")
  g3d.material(shardHalo, { emissive = "#1A8C99", emissiveStrength = 1.3, roughness = 0.4 })

  spireMesh = g3d.mesh("cone", 0.86, 3.0, 5)
  spireMesh:setColor("#3A1050")
  g3d.material(spireMesh, { metallic = 0.45, roughness = 0.22 })

  spireTip = g3d.mesh("cone", 0.34, 0.9, 5)
  spireTip:setColor("#3A0A2A")
  g3d.material(spireTip, { emissive = MAGENTA, emissiveStrength = 2.6, roughness = 0.2 })

  blockMesh = g3d.mesh("box", 1.72, 2.25, 1.12)
  blockMesh:setColor("#2A0F3E")
  g3d.material(blockMesh, { metallic = 0.55, roughness = 0.32 })

  blockStripe = g3d.mesh("box", 1.5, 0.09, 0.06)
  blockStripe:setColor("#3A1E08")
  g3d.material(blockStripe, { emissive = AMBER, emissiveStrength = 2.2, roughness = 0.3 })

  debrisMesh = g3d.mesh("box", 0.11, 0.11, 0.11)
  debrisMesh:setColor("#FFFFFF")

  shadowMesh = g3d.mesh("cylinder", 1.0, 0.012, 20)
  shadowMesh:setColor("#000000")

  -- the craft: a wedge-shaped hover skiff. Local +x is right, -z is forward.
  craft.hull = g3d.mesh("box", 1.02, 0.32, 2.0)
  craft.hull:setColor("#1C5468")
  g3d.material(craft.hull, { metallic = 0.8, roughness = 0.2 })

  craft.belly = g3d.mesh("box", 0.72, 0.22, 1.5)
  craft.belly:setColor("#0E2C38")
  g3d.material(craft.belly, { metallic = 0.7, roughness = 0.3 })

  craft.nose = g3d.mesh("cone", 0.41, 1.05, 5)
  craft.nose:setColor("#2A7488")
  g3d.material(craft.nose, { metallic = 0.8, roughness = 0.2 })

  craft.canopy = g3d.mesh("sphere", 0.32, 16, 10)
  craft.canopy:setColor("#9FE8FF")
  g3d.material(craft.canopy, { metallic = 0.0, roughness = 0.04, transmission = 0.82, ior = 1.45 })

  craft.wing = g3d.mesh("box", 2.18, 0.07, 0.82)
  craft.wing:setColor("#17475A")
  g3d.material(craft.wing, { metallic = 0.75, roughness = 0.26 })

  craft.tip = g3d.mesh("box", 0.42, 0.06, 0.72)
  craft.tip:setColor("#1C5468")
  g3d.material(craft.tip, { metallic = 0.8, roughness = 0.24 })

  craft.fin = g3d.mesh("box", 0.07, 0.44, 0.58)
  craft.fin:setColor("#12394A")
  g3d.material(craft.fin, { metallic = 0.7, roughness = 0.3 })

  craft.thruster = g3d.mesh("cylinder", 0.2, 0.5, 10)
  craft.thruster:setColor("#1B1B2E")
  g3d.material(craft.thruster, { metallic = 0.9, roughness = 0.2 })

  craft.engine = g3d.mesh("sphere", 0.18, 12, 8)
  craft.engine:setColor("#113A44")
  g3d.material(craft.engine, { emissive = CYAN, emissiveStrength = 5.5, roughness = 0.2 })

  craft.lamp = g3d.mesh("sphere", 0.085, 10, 6)
  craft.lamp:setColor("#2A3A10")
  g3d.material(craft.lamp, { emissive = LIME, emissiveStrength = 3.5, roughness = 0.2 })

  craft.strip = g3d.mesh("box", 0.035, 0.035, 1.5)
  craft.strip:setColor("#0A2E3A")
  g3d.material(craft.strip, { emissive = "#6FEAFF", emissiveStrength = 2.4, roughness = 0.2 })

  craft.noseLamp = g3d.mesh("sphere", 0.07, 10, 6)
  craft.noseLamp:setColor("#2A3A10")
  g3d.material(craft.noseLamp, { emissive = LIME, emissiveStrength = 4.0, roughness = 0.2 })
end

-- ------------------------------------------------------------------ world layout
local function makeLayout()
  pylons, pylonXf, pylonCapXf = {}, {}, {}
  local n = 0
  for i = 0, 23 do
    for _, side in ipairs({ -1, 1 }) do
      n = n + 1
      local z = -200 + i * 9.2
      pylons[n] = { x = side * 8.15, z = z }
      setXf(pylonXf, n, side * 8.15, 1.4, z, 0, 0, 0, 1)
      setXf(pylonCapXf, n, side * 8.15, 2.86, z, 0, 0, 0, 1)
    end
  end

  arches, postXf, beamXf, stripXf = {}, {}, {}, {}
  for i = 0, 6 do
    local z = -196 + i * 31
    arches[i + 1] = { z = z }
    setXf(postXf, i * 2 + 1, -8.1, 2.8, z, 0, 0, 0, 1)
    setXf(postXf, i * 2 + 2, 8.1, 2.8, z, 0, 0, 0, 1)
    setXf(beamXf, i + 1, 0, 5.4, z, 0, 0, 0, 1)
    setXf(stripXf, i + 1, 0, 5.16, z, 0, 0, 0, 1)
  end

  dashes, dashXf = {}, {}
  local d = 0
  for lane = 0, 4 do
    for row = 0, 9 do
      d = d + 1
      local z = -200 + row * 20
      dashes[d] = { x = (lane - 2) * 2.7, z = z }
      setXf(dashXf, d, (lane - 2) * 2.7, 0.03, z, 0, 0, 0, 1)
    end
  end

  starsA, starsB, starXfA, starXfB = {}, {}, {}, {}
  for i = 1, 58 do
    local side = random() < 0.5 and -1 or 1
    local s = { x = side * (13 + random() * 52), y = 3 + random() * 24, z = -150 + random() * 170,
      s = 0.55 + random() * 1.35 }
    starsA[i] = s
    setXf(starXfA, i, s.x, s.y, s.z, 0, 0, 0, s.s)
  end
  for i = 1, 30 do
    local side = random() < 0.5 and -1 or 1
    local s = { x = side * (15 + random() * 55), y = 2 + random() * 22, z = -150 + random() * 170,
      s = 0.5 + random() * 1.1 }
    starsB[i] = s
    setXf(starXfB, i, s.x, s.y, s.z, 0, 0, 0, s.s)
  end

  titleShards = {}
  for i = 1, 7 do
    titleShards[i] = { a = i / 7 * TAU, r = 4.6 + (i % 3) * 0.9, y = 2.6 + (i % 4) * 0.6,
      s = 0.55 + (i % 3) * 0.18, p = random() * TAU }
  end
end

local function refreshInstances()
  for i, p in ipairs(pylons) do
    setXf(pylonXf, i, p.x, 1.4, p.z, 0, 0, 0, 1)
    setXf(pylonCapXf, i, p.x, 2.86, p.z, 0, 0, 0, 1)
  end
  for i, a in ipairs(arches) do
    setXf(postXf, i * 2 - 1, -8.1, 2.8, a.z, 0, 0, 0, 1)
    setXf(postXf, i * 2, 8.1, 2.8, a.z, 0, 0, 0, 1)
    setXf(beamXf, i, 0, 5.4, a.z, 0, 0, 0, 1)
    setXf(stripXf, i, 0, 5.16, a.z, 0, 0, 0, 1)
  end
  for i, d in ipairs(dashes) do setXf(dashXf, i, d.x, 0.03, d.z, 0, 0, 0, 1) end
  for i, s in ipairs(starsA) do setXf(starXfA, i, s.x, s.y, s.z, 0, 0, 0, s.s) end
  for i, s in ipairs(starsB) do setXf(starXfB, i, s.x, s.y, s.z, 0, 0, 0, s.s) end
end

local function moveWorld(dz)
  for _, p in ipairs(pylons) do
    p.z = p.z + dz
    if p.z > 22 then p.z = p.z - 220 end
  end
  for _, a in ipairs(arches) do
    a.z = a.z + dz
    if a.z > 24 then a.z = a.z - 238 end
  end
  for _, d in ipairs(dashes) do
    d.z = d.z + dz
    if d.z > 22 then d.z = d.z - 200 end
  end
  for _, s in ipairs(starsA) do
    s.z = s.z + dz * 1.35
    if s.z > 26 then s.z = s.z - 176 end
  end
  for _, s in ipairs(starsB) do
    s.z = s.z + dz * 1.18
    if s.z > 26 then s.z = s.z - 176 end
  end
  refreshInstances()
end

-- ------------------------------------------------------------------ audio
local function tone(freq, sec, vol, wave)
  if cfg.sfx then audio.tone(freq, sec, vol, wave) end
end

local function uiMove()
  tone(392, 0.05, 0.055, "sine")
end

local function uiSelect()
  tone(660, 0.07, 0.07, "triangle")
  timer.after(0.06, function() tone(988, 0.1, 0.055, "sine") end)
end

local function sfxShard(combo)
  local f = 880 + combo * 65 + random() * 40
  tone(f, 0.07, 0.10, "triangle")
  timer.after(0.045, function() tone(f * 1.5, 0.1, 0.045, "sine") end)
  timer.after(0.09, function() tone(f * 2, 0.07, 0.022, "sine") end)
  if cfg.rumble then sys.vibrate(0.12, 22) end
end

local function sfxBoost()
  local steps = { 330, 415, 523, 659, 784 }
  for i, f in ipairs(steps) do
    timer.after((i - 1) * 0.045, function() tone(f, 0.12, 0.07, "saw") end)
  end
  if cfg.rumble then sys.vibrate(0.45, 120) end
end

local function sfxHit()
  tone(88, 0.3, 0.16, "saw")
  tone(55, 0.34, 0.14, "sine")
  tone(140, 0.16, 0.09, "noise")
  if cfg.rumble then sys.vibrate(0.95, 220) end
end

local function sfxOver()
  local steps = { 392, 330, 262, 196 }
  for i, f in ipairs(steps) do
    timer.after((i - 1) * 0.14, function() tone(f, 0.4, 0.08, "triangle") end)
  end
  if cfg.rumble then sys.vibrate(1.0, 420) end
end

local function sfxStart()
  tone(262, 0.09, 0.07, "triangle")
  timer.after(0.08, function() tone(392, 0.1, 0.07, "triangle") end)
  timer.after(0.17, function() tone(659, 0.2, 0.08, "sine") end)
end

local musicStep = 0
local function startMusic()
  timer.every(0.29, function()
    if not cfg.music then return end
    if state == "pause" then return end
    musicStep = musicStep + 1
    local pattern = { 0, 7, 12, 15, 19, 15, 12, 7, 3, 10, 15, 19, 22, 19, 15, 10 }
    local n = pattern[(musicStep - 1) % #pattern + 1]
    local root = 110
    audio.tone(root * 2 ^ ((n + 12) / 12), 0.24, 0.030, "triangle")
    if musicStep % 8 == 1 then
      audio.tone(root / 2, 0.62, 0.048, "sine")
      audio.tone(root / 2 * 2 ^ (7 / 12), 0.5, 0.020, "sine")
    end
  end)
end

-- ------------------------------------------------------------------ settings and state
local function saveCfg()
  store.set("music", cfg.music)
  store.set("sfx", cfg.sfx)
  store.set("rumble", cfg.rumble)
  store.set("shake", cfg.shake)
end

local function items()
  if state == "title" then return { "play", "settings", "quit" }
  elseif state == "pause" then return { "resume", "restart", "title" }
  elseif state == "over" then return { "retry", "title" }
  elseif state == "settings" then return { "music", "sfx", "rumble", "shake", "back" }
  end
  return {}
end

local function scoreNow() return floor(run.scoreF + 0.5) end

local function resetRun()
  player = {
    x = 0, vx = 0, yaw = 0, roll = 0, shield = 3, inv = 1.0,
    boost = 0.5, boostT = 0, hurt = 0,
  }
  run = {
    time = 0, dist = 0, scoreF = 0, shards = 0, chain = 0, combo = 1, comboT = 0,
    speed = 21, spawnAcc = 0, nextGap = 26,
  }
  obstacles, shards, particles = {}, {}, {}
  camX, camY, camZ = 0, 4.4, 9.6
  flash, shake = 0, 0
  touch.on, touchSteer = false, 0
  newBest = false
end

local function go(s)
  state, sel = s, 1
  rects = {}
  if s == "play" then
    resetRun()
    sfxStart()
    print("prismbreak run start")
  elseif s == "title" then
    obstacles, shards, particles = {}, {}, {}
    player, run = nil, nil
    camX, camY, camZ = 0, 4.4, 9.6
  end
end

local function pause()
  if state == "play" then
    state, sel = "pause", 1
    touch.on, touchSteer = false, 0
    uiMove()
  end
end

local function endRun()
  local sc = scoreNow()
  newBest = sc > best
  if newBest then
    best = sc
    store.set("best", best)
  end
  state, sel = "over", 1
  flash, shake = 0.8, 1.0
  sfxOver()
  print(string.format("prismbreak run over score=%d shards=%d distance=%d best=%d", sc, run.shards, floor(run.dist), best))
end

local function activate(id)
  if id == "play" or id == "retry" or id == "restart" then
    go("play")
    uiSelect()
  elseif id == "settings" then
    state, sel = "settings", 1
    rects = {}
    uiSelect()
  elseif id == "quit" then
    sys.exit()
  elseif id == "resume" then
    state, sel = "play", 1
    rects = {}
    uiSelect()
  elseif id == "title" or id == "back" then
    go("title")
    uiSelect()
  elseif id == "music" or id == "sfx" or id == "rumble" or id == "shake" then
    cfg[id] = not cfg[id]
    saveCfg()
    uiSelect()
  end
end

local function toggleSelected()
  local list = items()
  local id = list[sel]
  if id then activate(id) end
end

local function moveSel(dir)
  local n = #items()
  if n < 1 then return end
  sel = (sel - 1 + dir) % n + 1
  uiMove()
end

-- ------------------------------------------------------------------ spawn and particles
local function spawnBurst(x, y, z, count, color, speed, glow, grav)
  for _ = 1, count do
    if #particles >= 70 then break end
    local a = random() * TAU
    local up = (random() - 0.2) * speed
    particles[#particles + 1] = {
      x = x, y = y, z = z,
      vx = cos(a) * speed * (0.4 + random() * 0.8),
      vy = up,
      vz = sin(a) * speed * (0.4 + random() * 0.8),
      rx = random() * TAU, ry = random() * TAU, rz = random() * TAU,
      s = 0.35 + random() * 0.9,
      life = 0.45 + random() * 0.55, max = 1.0,
      color = color, glow = glow, grav = grav or 0, trail = false,
    }
  end
end

local function spawnTrail()
  if #particles >= 70 then return end
  for _, side in ipairs({ -0.42, 0.42 }) do
    particles[#particles + 1] = {
      x = player.x + side + (random() - 0.5) * 0.12,
      y = 0.58 + (random() - 0.5) * 0.12,
      z = 1.35 + random() * 0.2,
      vx = (random() - 0.5) * 0.5, vy = (random() - 0.5) * 0.3, vz = 1.0 + random() * 1.5,
      rx = random() * TAU, ry = random() * TAU, rz = random() * TAU,
      s = 0.26 + random() * 0.42,
      life = 0.28 + random() * 0.22, max = 0.5,
      color = random() < 0.7 and CYAN or LIME, glow = true, grav = 0, trail = true,
    }
  end
end

local function spawnRow()
  local blocked = {}
  local count = 1
  if run.time > 12 and random() < min(0.55, 0.2 + run.time / 140) then count = 2 end
  for _ = 1, count do
    local lane
    local guard = 0
    repeat lane = random(1, 5); guard = guard + 1 until not blocked[lane] or guard > 12
    blocked[lane] = true
    local x = (lane - 3) * 2.7
    local isBlock = random() < 0.42
    obstacles[#obstacles + 1] = {
      x = x, z = -118 + random() * 5, phase = random() * TAU,
      kind = isBlock and "block" or "spire",
      r = isBlock and 1.12 or 1.02,
    }
  end

  local free = {}
  for lane = 1, 5 do if not blocked[lane] then free[#free + 1] = lane end end
  if #free > 0 and random() < 0.86 then
    local lane = free[random(1, #free)]
    local x = (lane - 3) * 2.7
    local n = 3 + random(0, 3)
    for i = 1, n do
      shards[#shards + 1] = {
        x = x + (random() - 0.5) * 0.28,
        z = -121 - (i - 1) * 3.3,
        phase = random() * TAU,
      }
    end
  end
  if random() < 0.35 then
    local lane = random(1, 5)
    shards[#shards + 1] = { x = (lane - 3) * 2.7, z = -126 - random() * 8, phase = random() * TAU }
  end
end

-- ------------------------------------------------------------------ gameplay update
local updateParticles

local function damage(o, idx)
  player.shield = player.shield - 1
  player.inv = 1.65
  player.hurt = 1.0
  run.speed = run.speed * 0.72
  run.chain, run.combo, run.comboT = 0, 1, 0
  flash, shake = 0.85, 1.1
  spawnBurst(o.x, 1.2, o.z, 20, MAGENTA, 8, true, 6)
  spawnBurst(o.x, 1.2, o.z, 8, AMBER, 5, false, 9)
  table.remove(obstacles, idx)
  sfxHit()
  if player.shield <= 0 then endRun() end
end

local function smash(o, idx)
  run.scoreF = run.scoreF + 55
  spawnBurst(o.x, 1.25, o.z, 16, CYAN, 7, true, 4)
  spawnBurst(o.x, 1.25, o.z, 7, LIME, 4, false, 8)
  table.remove(obstacles, idx)
  if cfg.rumble then sys.vibrate(0.28, 40) end
  tone(220, 0.09, 0.08, "square")
end

local function tryBoost()
  if state ~= "play" then return end
  if player.boostT <= 0 and player.boost >= 0.35 then
    player.boostT = 2.25
    player.boost = max(0, player.boost - 0.35)
    shake = max(shake, 0.4)
    sfxBoost()
    print("prismbreak boost")
  end
end

local function updatePlay(dt)
  run.time = run.time + dt
  player.inv = max(0, player.inv - dt)
  player.hurt = max(0, player.hurt - dt)
  if player.boostT > 0 then
    player.boostT = max(0, player.boostT - dt)
    player.inv = max(player.inv, 0.12)
  end

  local steer = input.stick("left") or 0
  if input.down("left") or held.left or held.a then steer = steer - 1 end
  if input.down("right") or held.right or held.d then steer = steer + 1 end
  if touch.on then steer = touchSteer end
  steer = clamp(steer, -1, 1)

  local speedK = 1 - math.exp(-dt * 9)
  player.vx = lerp(player.vx, steer * (7.0 + run.speed * 0.10), speedK)
  player.x = clamp(player.x + player.vx * dt, -6.05, 6.05)
  player.yaw = lerp(player.yaw, -steer * 0.34, expo(dt, 8))
  player.roll = lerp(player.roll, -steer * 0.30, expo(dt, 7))

  local boostOn = player.boostT > 0
  local target = 21 + min(21, run.time * 0.38) + (boostOn and 14 or 0)
  run.speed = lerp(run.speed, target, expo(dt, 2.2))
  local dz = run.speed * dt
  run.dist = run.dist + dz
  run.scoreF = run.scoreF + dz * 1.55

  run.spawnAcc = run.spawnAcc + dz
  if run.spawnAcc >= run.nextGap then
    run.spawnAcc = 0
    run.nextGap = max(11, 18 + random() * 8 - min(6, run.time * 0.06))
    spawnRow()
  end

  moveWorld(dz)

  for i = #obstacles, 1, -1 do
    local o = obstacles[i]
    o.z = o.z + dz
    if o.z > 12 then
      table.remove(obstacles, i)
    else
      local aligned = abs(o.x - player.x) < o.r
      if abs(o.z) < 1.55 and aligned then
        if player.boostT > 0 then
          smash(o, i)
        elseif player.inv <= 0 then
          damage(o, i)
          if state ~= "play" then return end
        end
      end
    end
  end

  for i = #shards, 1, -1 do
    local s = shards[i]
    s.z = s.z + dz
    if s.z > 12 then
      table.remove(shards, i)
    elseif abs(s.z) < 1.55 and abs(s.x - player.x) < 1.12 then
      run.shards = run.shards + 1
      if run.comboT > 0 then run.chain = run.chain + 1 else run.chain = 1 end
      run.comboT = 2.2
      run.combo = min(8, 1 + floor(run.chain / 3))
      run.scoreF = run.scoreF + 18 * run.combo
      player.boost = min(1, player.boost + 0.115)
      spawnBurst(s.x, 1.12, s.z, 9, random() < 0.5 and CYAN or LIME, 4.2, true, 0)
      table.remove(shards, i)
      sfxShard(run.combo)
    end
  end

  if run.comboT > 0 then
    run.comboT = run.comboT - dt
    if run.comboT <= 0 then run.chain, run.combo = 0, 1 end
  end

  if boostOn then spawnTrail() end
  updateParticles(dt, dz)

  local k = expo(dt, 5.0)
  camX = lerp(camX, player.x * 0.55, k)
  camY = lerp(camY, 4.38 + sin(tGlobal * 1.7) * 0.05, k)
  camZ = lerp(camZ, 9.4 - (boostOn and 1.0 or 0), k)

  if shake > 0 then shake = max(0, shake - dt * 3.0) end
  if flash > 0 then flash = max(0, flash - dt * 2.6) end
end

updateParticles = function(dt, dz)
  for i = #particles, 1, -1 do
    local p = particles[i]
    p.life = p.life - dt
    if p.life <= 0 then
      table.remove(particles, i)
    else
      p.x = p.x + p.vx * dt
      p.y = p.y + p.vy * dt
      p.z = p.z + p.vz * dt + (p.trail and dz or 0)
      p.vy = p.vy - p.grav * dt
      p.rx = p.rx + dt * 3
      p.ry = p.ry + dt * 4
    end
  end
end

-- ------------------------------------------------------------------ drawing helpers
local function tracked(s, x, y, size, font, track, color)
  if color then gfx.color(color) end
  for _, c in utf8.codes(s) do
    local ch = utf8.char(c)
    gfx.text(ch, x, y, size, font)
    x = x + gfx.textWidth(ch, size, font) + track
  end
  return x
end

local function trackedWidth(s, size, font, track)
  local w = 0
  for _, c in utf8.codes(s) do w = w + gfx.textWidth(utf8.char(c), size, font) + track end
  return max(0, w - track)
end

local function diamond(cx, cy, r, color)
  gfx.poly({ cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy }, color)
end

local function diamondLine(cx, cy, r, thickness)
  gfx.lines({ cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy }, thickness, true)
end

local function chamfer(x, y, w, h, color, cut)
  cut = cut or 10
  gfx.poly({ x + cut, y, x + w, y, x + w, y + h - cut, x + w - cut, y + h, x, y + h }, color)
end

local skyDots = {}
local streaks = {}
local function make2DLayout()
  skyDots = {}
  for i = 1, 72 do
    skyDots[i] = { x = random(), y = random() * 0.54, r = 0.6 + random() * 1.7, p = random() * TAU }
  end
  streaks = {}
  for i = 1, 26 do
    streaks[i] = { x = random(), y = random(), len = 40 + random() * 150, p = random() * TAU,
      v = 0.7 + random() * 1.6 }
  end
end

local function drawSky(w, h)
  gfx.clear(VOID)
  gfx.gradient(0, 0, w, h * 0.66, "#070A22", "#2B1848")
  gfx.gradient(0, h * 0.54, w, h * 0.46, "#2B1848", VOID)

  local sx, sy, r = w * 0.73, h * 0.43, h * 0.155
  gfx.color(withAlpha(MAGENTA, 0.10))
  gfx.circle(sx, sy, r * 2.35)
  gfx.color(withAlpha(MAGENTA, 0.17))
  gfx.circle(sx, sy, r * 1.55)
  gfx.color(withAlpha(AMBER, 0.28))
  gfx.circle(sx, sy, r * 1.12)
  gfx.color(AMBER)
  gfx.circle(sx, sy, r * 0.78)
  gfx.color("#FFE2B8")
  gfx.circle(sx - r * 0.08, sy - r * 0.08, r * 0.5)

  for _, s in ipairs(skyDots) do
    local a = 0.22 + 0.55 * (0.5 + 0.5 * sin(tGlobal * 1.7 + s.p))
    gfx.color(withAlpha("#D9F2FF", a))
    gfx.circle(s.x * w, s.y * h, s.r)
  end

  gfx.color("#FF9BC34A")
  for i = 1, 3 do
    local rr = r * (1.35 + i * 0.22)
    gfx.circleLine(sx, sy, rr, 1)
  end
end

local function drawCraftPart(base, mesh, ox, oy, oz, rx, ry, rz, sx, sy, sz, tint, flags)
  local m = m4mul(base, m4trans(ox, oy, oz))
  m = m4mul(m, m4rotx(rx or 0))
  m = m4mul(m, m4roty(ry or 0))
  m = m4mul(m, m4rotz(rz or 0))
  m = m4mul(m, m4scale(sx or 1, sy or 1, sz or 1))
  g3d.drawMatrix(mesh, m, tint, flags)
end

local function drawCraft(px, py, pz, yaw, roll, pitch, boostK)
  local base = m4mul(m4trans(px, py, pz), m4roty(yaw))
  base = m4mul(base, m4rotz(roll))
  base = m4mul(base, m4rotx(pitch))

  drawCraftPart(base, craft.belly, 0, -0.19, 0.08, 0, 0, 0, 1, 1, 1)
  drawCraftPart(base, craft.hull, 0, 0, 0, 0, 0, 0, 1, 1, 1)
  drawCraftPart(base, craft.nose, 0, 0.0, -1.24, -pi / 2, 0, 0, 1, 1, 1)
  drawCraftPart(base, craft.canopy, 0, 0.25, -0.34, 0, 0, 0, 0.9, 0.66, 1.5)
  drawCraftPart(base, craft.wing, 0, -0.02, 0.32, 0, 0, 0, 1, 1, 1)
  drawCraftPart(base, craft.tip, -1.18, 0.0, 0.36, 0, 0.22, 0, 1, 1, 1)
  drawCraftPart(base, craft.tip, 1.18, 0.0, 0.36, 0, -0.22, 0, 1, 1, 1)
  drawCraftPart(base, craft.fin, -0.72, 0.19, 0.92, 0, 0, 0.18, 1, 1, 1)
  drawCraftPart(base, craft.fin, 0.72, 0.19, 0.92, 0, 0, -0.18, 1, 1, 1)
  drawCraftPart(base, craft.thruster, -0.42, 0, 1.12, pi / 2, 0, 0, 1, 1, 1)
  drawCraftPart(base, craft.thruster, 0.42, 0, 1.12, pi / 2, 0, 0, 1, 1, 1)
  drawCraftPart(base, craft.strip, -0.53, 0.08, 0.16, 0, 0, 0, 1, 1, 1, nil, "glow unlit")
  drawCraftPart(base, craft.strip, 0.53, 0.08, 0.16, 0, 0, 0, 1, 1, 1, nil, "glow unlit")
  drawCraftPart(base, craft.noseLamp, 0, 0.02, -1.71, 0, 0, 0, 1, 1, 1, LIME, "glow unlit nocull")

  local pulse = 1.0 + boostK * 0.65 + sin(tGlobal * 14) * 0.08
  drawCraftPart(base, craft.engine, -0.42, 0, 1.40, 0, 0, 0, pulse, pulse, pulse,
    boostK > 0 and "#B8FFFF" or "#7FF6FF", "glow unlit nocull")
  drawCraftPart(base, craft.engine, 0.42, 0, 1.40, 0, 0, 0, pulse, pulse, pulse,
    boostK > 0 and "#B8FFFF" or "#7FF6FF", "glow unlit nocull")
  drawCraftPart(base, craft.lamp, -1.32, 0.0, 0.30, 0, 0, 0, 1, 1, 1, LIME, "glow unlit nocull")
  drawCraftPart(base, craft.lamp, 1.32, 0.0, 0.30, 0, 0, 0, 1, 1, 1, LIME, "glow unlit nocull")
end

local function drawParticles()
  for _, p in ipairs(particles) do
    local a = clamp(p.life / p.max, 0, 1)
    local tint = withAlpha(p.color, a * 0.92)
    local s = p.s * (0.6 + a * 0.8)
    local mesh = p.glow and shardMesh or debrisMesh
    g3d.draw(mesh, p.x, p.y, p.z, p.rx, p.ry, p.rz, s, s, s, tint,
      p.glow and "glow unlit nocull" or "")
  end
end

local function drawWorld(w, h, titleMode)
  drawSky(w, h)

  local px, py, pz, yaw, roll, pitch = 0, 1.35, 0, 0, 0, 0
  local fov = 58

  if titleMode then
    local a = tGlobal * 0.18
    px, py, pz = 3.2, 1.35 + sin(tGlobal * 1.1) * 0.12, -0.6
    yaw = sin(tGlobal * 0.42) * 0.9
    roll = sin(tGlobal * 0.63) * 0.07
    g3d.begin(0, 0, w, h, 46, 0.1, 150)
    g3d.camera(0.6 + cos(a) * 12.0, 4.8 + sin(tGlobal * 0.3) * 0.4, -3.2 + sin(a) * 12.0,
      0.6, 1.4, -3.2)
  else
    local boostOn = player and player.boostT > 0
    local shakeK = cfg.shake and shake or 0
    local shx = (random() - 0.5) * shakeK * 0.5
    local shy = (random() - 0.5) * shakeK * 0.3
    fov = 58 + (boostOn and 7.5 or 0) + min(5, (run and run.speed or 21) * 0.08)
    px = player.x
    py = 0.62 + sin(tGlobal * 3.4) * 0.035 + (boostOn and -0.03 or 0)
    pz = 0
    yaw = player.yaw
    roll = player.roll
    g3d.begin(0, 0, w, h, fov, 0.1, 165)
    g3d.camera(camX + shx, camY + shy, camZ,
      camX * 0.66, 1.05, -15.0)
  end

  g3d.light(0.43, 0.82, -0.52, 0.34, "#FFD2B8")
  g3d.fog("#0B0A24", 50, 138)
  if craftLight then
    g3d.updateLight(craftLight, { x = px + 0.7, y = py + 2.4, z = pz + 2.6 })
  end
  if rimLight then
    g3d.updateLight(rimLight, { x = px - 1.6, y = py + 1.0, z = pz - 1.8 })
  end

  g3d.draw(track, 0, 0, -90)
  for _, x in ipairs({ -6.75, -4.05, -1.35, 1.35, 4.05, 6.75 }) do
    g3d.draw(laneLine, x, 0.018, -90)
  end
  g3d.draw(edgeRail, -8.28, 0.07, -90)
  g3d.draw(edgeRail, 8.28, 0.07, -90)

  g3d.drawInstanced(dashMesh, dashXf)
  if not titleMode then
    g3d.drawInstanced(pylonMesh, pylonXf)
    g3d.drawInstanced(pylonCap, pylonCapXf, nil, "glow unlit nocull")
    g3d.drawInstanced(archPostMesh, postXf)
    g3d.drawInstanced(archBeamMesh, beamXf)
    g3d.drawInstanced(archStripMesh, stripXf, nil, "glow unlit nocull")
  end

  g3d.drawInstanced(starMesh, starXfA, "#8FEBFF", "glow unlit nocull")
  g3d.drawInstanced(starMesh, starXfB, "#FF9BD8", "glow unlit nocull")

  if titleMode then
    for _, s in ipairs(titleShards) do
      local a = s.a + tGlobal * 0.35
      local x, z = cos(a) * s.r, sin(a) * s.r
      local y = s.y + sin(tGlobal * 2.1 + s.p) * 0.25
      g3d.draw(shardMesh, x, y, z, tGlobal * 1.4, a * 1.6, 0, s.s, s.s, s.s)
      g3d.draw(shardHalo, x, y, z, 0, 0, 0, s.s * 1.1, s.s * 1.1, s.s * 1.1,
        withAlpha(CYAN, 0.14), "glow unlit nocull")
    end
  else
    for _, s in ipairs(shards) do
      local bob = sin(tGlobal * 3.0 + s.phase) * 0.15
      local y = 1.12 + bob
      g3d.draw(shardMesh, s.x, y, s.z, tGlobal * 1.6, tGlobal * 2.4 + s.phase, 0, 1, 1, 1)
      g3d.draw(shardHalo, s.x, y, s.z, 0, 0, 0, 1.9, 1.9, 1.9,
        withAlpha(CYAN, 0.26), "glow unlit nocull")
    end

    for _, o in ipairs(obstacles) do
      if o.kind == "block" then
        g3d.draw(blockMesh, o.x, 1.1, o.z, 0, 0, 0)
        g3d.draw(blockStripe, o.x, 1.5, o.z + 0.58, 0, 0, 0, 1, 1, 1, nil, "glow unlit")
      else
        local tilt = sin(tGlobal * 1.3 + o.phase) * 0.04
        g3d.draw(spireMesh, o.x, 1.5, o.z, 0, o.phase, tilt)
        g3d.draw(spireTip, o.x, 3.18, o.z, 0, o.phase, tilt, 1, 1, 1, nil, "glow unlit")
      end
    end

    g3d.draw(shadowMesh, px, 0.035, 0, 0, 0, 0, 1, 1, 1.75, withAlpha("#000000", 0.36))

    local blink = player.hurt > 0 and floor(tGlobal * 16) % 2 == 0
    if not blink then
      drawCraft(px, py, pz, yaw, roll, 0, player.boostT > 0 and 1 or 0)
    end
    drawParticles()
  end

  if titleMode then drawCraft(px, py, pz, yaw, roll, 0, 0) end
  g3d.finish()
end

-- ------------------------------------------------------------------ HUD and screens
local function drawSpeedFX(w, h)
  if not player then return end
  local boostK = player.boostT > 0 and 1 or clamp((run.speed - 30) / 30, 0, 0.45)
  if boostK <= 0.01 then return end
  gfx.color(withAlpha(CYAN, 0.10 * boostK))
  for i, s in ipairs(streaks) do
    local y = (s.y * h + tGlobal * 540 * s.v) % h
    local x = s.x * w
    local dx = (x - w * 0.5) * 0.06
    gfx.line(x, y, x + dx, y + s.len, 2)
    if i % 3 == 0 then
      gfx.color(withAlpha(LIME, 0.08 * boostK))
      gfx.line(x, y + 8, x + dx * 1.2, y + s.len * 0.8, 1)
      gfx.color(withAlpha(CYAN, 0.10 * boostK))
    end
  end
end

local function drawHud(w, h)
  local u = clamp(h / 720, 0.65, 1.35)
  gfx.gradient(0, 0, w, 112 * u, "#050716CC", "#05071600")
  gfx.gradient(0, h - 110 * u, w, 110 * u, "#05071600", "#050716D8")

  local score = scoreNow()
  gfx.color(withAlpha(MAGENTA, 0.85))
  gfx.text(tostring(score), 31 * u + 3, 33 * u + 4, 40 * u, "bold")
  gfx.color(withAlpha(CYAN, 0.85))
  gfx.text(tostring(score), 31 * u - 3, 33 * u - 2, 40 * u, "bold")
  gfx.color(ICE)
  gfx.text(tostring(score), 31 * u, 33 * u, 40 * u, "bold")
  tracked(TR("score"), 32 * u, 18 * u, 10 * u, "monobold", 3, HAZE)
  gfx.color(DIM)
  gfx.text(TR("distance") .. " " .. floor(run.dist) .. " M", 33 * u, 82 * u, 11 * u, "mono")

  gfx.color(HAZE)
  local shardLabel = TR("shards")
  local sw = trackedWidth(shardLabel, 10 * u, "monobold", 2)
  tracked(shardLabel, w - 28 * u - sw, 20 * u, 10 * u, "monobold", 2)
  diamond(w - 28 * u - sw - 16 * u, 25 * u, 5 * u, CYAN)
  gfx.color(ICE)
  gfx.text(tostring(run.shards), 0, 34 * u, 24 * u, "bold", "right", w - 28 * u)

  for i = 1, 3 do
    local cx = w - 28 * u - (3 - i) * 27 * u
    if i <= player.shield then
      gfx.color(withAlpha(CYAN, 0.22))
      diamond(cx, 76 * u, 8 * u, withAlpha(CYAN, 0.22))
      diamond(cx, 76 * u, 5 * u, CYAN)
    else
      gfx.color(withAlpha(DIM, 0.7))
      diamondLine(cx, 76 * u, 6 * u, 1.4)
    end
  end

  local bx, by, bw, bh = 30 * u, h - 54 * u, 250 * u, 12 * u
  gfx.color("#070D22CC")
  chamfer(bx - 3 * u, by - 3 * u, bw + 6 * u, bh + 6 * u, "#070D22CC", 6 * u)
  gfx.color("#0C2440")
  chamfer(bx, by, bw, bh, "#0C2440", 5 * u)
  local ready = player.boost >= 0.35
  local fillW = max(0, (bw - 4 * u) * player.boost)
  if fillW > 1 then
    gfx.gradient(bx + 2 * u, by + 2 * u, fillW, bh - 4 * u,
      ready and CYAN or "#2C6480", ready and LIME or "#2C6480", true, 3 * u)
  end
  gfx.color(ready and ICE or DIM)
  tracked(TR("boost"), bx, by - 18 * u, 10 * u, "monobold", 3)
  if ready and player.boostT <= 0 then
    local blink = 0.55 + 0.45 * sin(tGlobal * 7)
    gfx.color(withAlpha(LIME, blink))
    gfx.text(TR("ready"), 0, by - 18 * u, 10 * u, "monobold", "right", bx + bw)
  elseif player.boostT > 0 then
    gfx.color(AMBER)
    gfx.text(TR("boosting"), 0, by - 18 * u, 10 * u, "monobold", "right", bx + bw)
  end

  gfx.color(HAZE)
  gfx.text(string.format("%d", floor(run.speed * 3.6)), 0, h - 62 * u, 32 * u, "monobold", "right", w - 28 * u)
  tracked(TR("speed"), w - 28 * u - trackedWidth(TR("speed"), 9 * u, "monobold", 2), h - 26 * u,
    9 * u, "monobold", 2, DIM)

  if run.combo > 1 and run.comboT > 0 then
    gfx.color(withAlpha(MAGENTA, 0.8))
    gfx.text("x" .. run.combo, 0, 118 * u, 30 * u, "bold", "right", w - 30 * u)
    gfx.color(ICE)
    gfx.text("x" .. run.combo, 0, 116 * u, 30 * u, "bold", "right", w - 32 * u)
  end

  gfx.gradient(0, 0, 120 * u, h, "#05071666", "#05071600", true)
  gfx.gradient(w - 120 * u, 0, 120 * u, h, "#05071600", "#05071666", true)

  if flash > 0 then
    gfx.color(withAlpha(MAGENTA, flash * 0.28))
    gfx.rect(0, 0, w, h)
    gfx.color(withAlpha("#FFFFFF", flash * 0.10))
    gfx.rect(0, 0, w, h)
  end
end

local function drawMenu(w, h, list, x, y, step, size)
  rects = {}
  for i, id in ipairs(list) do
    local selected = i == sel
    local label = TR(id)
    local yy = y + (i - 1) * step
    if selected then
      gfx.color(CYAN)
      diamond(x - 18, yy + size * 0.6, 5, CYAN)
      gfx.color(withAlpha(CYAN, 0.16))
      chamfer(x - 10, yy - 5, trackedWidth(label, size, "bold", 2) + 24, size + 12, withAlpha(CYAN, 0.12), 6)
    end
    gfx.color(selected and ICE or DIM)
    local endX = tracked(label, x, yy, size, "bold", 2)
    if selected then
      gfx.color(CYAN)
      gfx.rect(x, yy + size + 7, endX - x - 2, 2, 1)
    end
    rects[i] = { x = x - 20, y = yy - 8, w = max(220, endX - x + 40), h = size + 20 }
  end
end

local function drawTitle(w, h)
  drawWorld(w, h, true)
  local u = clamp(h / 720, 0.6, 1.4)

  gfx.gradient(0, 0, w * 0.72, h, "#050716F2", "#05071600", true)
  gfx.poly({ 0, 0, w * 0.47, 0, w * 0.37, h, 0, h }, "#05071699")
  gfx.poly({ 0, 0, w * 0.04, 0, w * 0.015, h, 0, h }, withAlpha(MAGENTA, 0.5))
  gfx.poly({ w * 0.045, 0, w * 0.056, 0, w * 0.028, h, w * 0.02, h }, withAlpha(CYAN, 0.35))

  local size = floor(min(w * 0.083, h * 0.12))
  local x, y = 46 * u, h * 0.13
  tracked("PRISM", x + 5, y + 4, size, "bold", floor(size * 0.13), withAlpha(MAGENTA, 0.85))
  tracked("PRISM", x - 4, y - 2, size, "bold", floor(size * 0.13), withAlpha(CYAN, 0.8))
  tracked("PRISM", x, y, size, "bold", floor(size * 0.13), ICE)
  y = y + size * 0.94
  tracked("BREAK", x + size * 0.34 + 5, y + 4, size, "bold", floor(size * 0.13), withAlpha(MAGENTA, 0.85))
  tracked("BREAK", x + size * 0.34 - 4, y - 2, size, "bold", floor(size * 0.13), withAlpha(CYAN, 0.8))
  tracked("BREAK", x + size * 0.34, y, size, "bold", floor(size * 0.13), ICE)

  gfx.color(CYAN)
  gfx.rect(x, y + size * 1.42, size * 2.2, 2, 1)
  gfx.color(HAZE)
  gfx.wrap(TR("tagline"), x, y + size * 1.62, w * 0.39, floor(15 * u), "italic", "left", 5)

  gfx.color("#7FA6C2")
  tracked(TR("hint_move"), x, h * 0.555, floor(11 * u), "monobold", 2)
  tracked(TR("hint_boost"), x, h * 0.555 + 20 * u, floor(11 * u), "monobold", 2)

  drawMenu(w, h, items(), 66 * u, h * 0.64, 43 * u, floor(23 * u))

  gfx.color(HAZE)
  gfx.text(TR("best") .. " " .. string.format("%06d", best), 46 * u, h - 46 * u, floor(14 * u), "monobold")
  gfx.color(DIM)
  gfx.text("A / ENTER", 0, h - 44 * u, floor(11 * u), "monobold", "right", w - 34 * u)
  gfx.color(withAlpha(CYAN, 0.7))
  gfx.text("NEXVYN OS  //  LUA 5.4", 0, h - 26 * u, floor(9 * u), "mono", "right", w - 34 * u)
end

local function drawPanel(w, h, pw, ph, titleText)
  local x, y = (w - pw) / 2, (h - ph) / 2
  gfx.color(withAlpha("#000000", 0.45))
  gfx.rect(0, 0, w, h)
  gfx.color(withAlpha(CYAN, 0.13))
  chamfer(x - 8, y - 8, pw + 16, ph + 16, withAlpha(CYAN, 0.12), 18)
  gfx.color("#070B1E")
  chamfer(x, y, pw, ph, "#070B1E", 16)
  gfx.color(withAlpha(CYAN, 0.55))
  chamfer(x + 1, y + 1, pw - 2, 3, withAlpha(CYAN, 0.55), 2)
  gfx.color(withAlpha(CYAN, 0.18))
  chamfer(x + 1, y + ph - 2, pw - 2, 2, withAlpha(CYAN, 0.18), 2)
  gfx.color(ICE)
  tracked(titleText, x + 30, y + 22, 22, "bold", 3)
  gfx.color(withAlpha(CYAN, 0.5))
  gfx.rect(x + 30, y + 58, pw - 60, 1, 1)
  return x, y
end

local function drawPause(w, h)
  drawWorld(w, h, false)
  drawSpeedFX(w, h)
  local pw, ph = min(520, w - 80), min(360, h - 80)
  local x, y = drawPanel(w, h, pw, ph, TR("paused"))
  gfx.color(DIM)
  gfx.text(TR("score") .. "  " .. scoreNow(), x + 32, y + 78, 14, "mono")
  drawMenu(w, h, items(), (w - pw) / 2 + 60, y + 130, 48, 22)
end

local function drawOver(w, h)
  drawWorld(w, h, false)
  drawSpeedFX(w, h)
  local pw, ph = min(600, w - 70), min(450, h - 70)
  local x, y = drawPanel(w, h, pw, ph, TR("gameover"))
  local u = clamp(h / 720, 0.65, 1.3)
  gfx.color(withAlpha(MAGENTA, 0.8))
  gfx.text(TR("score"), x + 34, y + 78, 12 * u, "monobold")
  gfx.color(ICE)
  gfx.text(string.format("%06d", scoreNow()), x + 32, y + 96, 38 * u, "bold")
  gfx.color(HAZE)
  gfx.text(TR("best") .. "  " .. string.format("%06d", best), x + 32, y + 152, 13 * u, "monobold")
  gfx.text(TR("shards") .. "  " .. run.shards, x + 32, y + 176, 13 * u, "monobold")
  gfx.text(TR("distance") .. "  " .. floor(run.dist) .. " M", x + 32, y + 200, 13 * u, "monobold")
  if newBest then
    gfx.color(LIME)
    chamfer(x + 32, y + 226, 140, 30, withAlpha(LIME, 0.18), 6)
    gfx.color(LIME)
    gfx.text(TR("newbest"), x + 50, y + 234, 11 * u, "monobold")
  end
  drawMenu(w, h, items(), x + pw * 0.56, y + 108, min(48, ph * 0.11), 22)
end

local function drawSettings(w, h)
  drawWorld(w, h, true)
  local pw, ph = min(560, w - 70), min(430, h - 80)
  local x, y = drawPanel(w, h, pw, ph, TR("settings"))
  rects = {}
  local list = items()
  local size = clamp(floor(16 * clamp(h / 720, 0.65, 1.3)), 11, 17)
  local step = min(52, (ph - 150) / max(1, #list))
  for i, id in ipairs(list) do
    local yy = y + 78 + (i - 1) * step
    local selected = i == sel
    if selected then
      gfx.color(withAlpha(CYAN, 0.14))
      chamfer(x + 22, yy - 8, pw - 44, 40, withAlpha(CYAN, 0.14), 6)
      gfx.color(CYAN)
      diamond(x + 38, yy + 12, 4, CYAN)
    end
    gfx.color(selected and ICE or HAZE)
    gfx.text(TR(id), x + 56, yy, size, "medium")
    if id ~= "back" then
      local on = cfg[id]
      gfx.color(on and LIME or DIM)
      gfx.text(on and TR("on") or TR("off"), 0, yy, size, "monobold", "right", x + pw - 46)
    else
      gfx.color(DIM)
      gfx.text("B", 0, yy, size, "monobold", "right", x + pw - 46)
    end
    rects[i] = { x = x + 22, y = yy - 8, w = pw - 44, h = 40 }
  end
  gfx.color(DIM)
  gfx.text(TR("hint_settings"), x + 30, y + ph - 34, 10, "mono")
end

-- ------------------------------------------------------------------ app callbacks
function app.load()
  math.randomseed(sys.epoch() % 100000)

  best = store.get("best", 0) or 0
  cfg.music = store.get("music", true)
  cfg.sfx = store.get("sfx", true)
  cfg.rumble = store.get("rumble", true)
  cfg.shake = store.get("shake", true)

  g3d.renderer("pbr")
  g3d.shadows({ quality = "medium", distance = 38 })
  g3d.postfx({ exposure = 1.0, tonemap = "aces", bloom = 0.075, threshold = 1.0, msaa = 0 })
  g3d.environment({ sky = "#2D5A9E", ground = "#160A26", intensity = 0.9, sun = 2.2 })
  craftLight = g3d.addLight({ type = "point", color = "#6FEAFF", intensity = 4.0, range = 10 })
  rimLight = g3d.addLight({ type = "point", color = "#FFB36A", intensity = 2.2, range = 8 })

  buildWorld()
  makeLayout()
  make2DLayout()
  refreshInstances()
  obstacles, shards, particles = {}, {}, {}
  startMusic()

  print("prismbreak ready")
end

function app.update(dt)
  dt = clamp(dt, 0, 0.05)
  tGlobal = tGlobal + dt
  if flash > 0 then flash = max(0, flash - dt * 2.6) end
  if shake > 0 then shake = max(0, shake - dt * 3.0) end
  if state == "play" then
    updatePlay(dt)
  elseif state == "title" or state == "settings" then
    moveWorld(8.5 * dt)
    updateParticles(dt, 0)
  elseif state == "pause" or state == "over" then
    updateParticles(dt, 0)
  end
end

local function drawFrame(w, h)
  W, H = w, h
  if state == "title" then
    drawTitle(w, h)
  elseif state == "settings" then
    drawSettings(w, h)
  else
    drawWorld(w, h, false)
    drawSpeedFX(w, h)
    if state == "play" then
      drawHud(w, h)
    elseif state == "pause" then
      drawPause(w, h)
    else
      drawOver(w, h)
    end
  end
end

function app.draw(w, h)
  drawFrame(w, h)
end

local function inRect(r, x, y)
  return r and x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h
end

local KEYS = {
  enter = "a", space = "a", escape = "back", backspace = "back", p = "plus",
  left = "left", right = "right", up = "up", down = "down",
}

local function press(name)
  if state == "play" then
    if name == "plus" or name == "back" then
      pause()
    elseif name == "a" then
      tryBoost()
    end
    return
  end

  if state == "settings" then
    if name == "up" then moveSel(-1)
    elseif name == "down" then moveSel(1)
    elseif name == "left" or name == "right" then toggleSelected()
    elseif name == "a" then toggleSelected()
    elseif name == "back" then activate("back") end
    return
  end

  local list = items()
  if #list == 0 then return end
  if name == "left" or name == "up" then moveSel(-1)
  elseif name == "right" or name == "down" then moveSel(1)
  elseif name == "a" then activate(list[sel])
  elseif name == "back" then
    if state == "pause" then activate("resume")
    elseif state == "over" then activate("title") end
  end
end

function app.event(e)
  if e.type == "paddown" and e.pad then
    press(e.pad)
  elseif e.type == "keydown" and e.key then
    held[e.key] = true
    if KEYS[e.key] then press(KEYS[e.key]) end
  elseif e.type == "keyup" and e.key then
    held[e.key] = nil
  elseif e.type == "mousedown" then
    if e.button == "right" then
      if state == "play" then pause() end
      return
    end
    local x, y = e.x or 0, e.y or 0
    if state == "play" then
      if x > W - 64 and y < 64 then
        pause()
      else
        touch.on, touch.x0, touch.y0, touch.x, touch.y = true, x, y, x, y
        touch.t0, touch.moved = tGlobal, 0
        touchSteer = 0
      end
    else
      for i, r in ipairs(rects) do
        if inRect(r, x, y) then
          sel = i
          activate(items()[i])
          break
        end
      end
    end
  elseif e.type == "mousemove" then
    if touch.on then
      touch.x = e.x or touch.x
      touch.moved = max(touch.moved, abs(touch.x - touch.x0))
      touchSteer = clamp((touch.x - touch.x0) / 90, -1, 1)
    end
  elseif e.type == "mouseup" then
    if touch.on then
      if touch.moved < 14 and tGlobal - touch.t0 < 0.24 then tryBoost() end
      touch.on, touchSteer = false, 0
    end
  end
end

function app.suspend()
  if state == "play" then pause() end
end

function app.focus(focused)
  if not focused and state == "play" then pause() end
end

return app
