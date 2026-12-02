-- Tetro Knight (part 1): state, utils, tetromino forge
local app = {}
local min, max, abs, floor, sin, cos, pi, random =
  math.min, math.max, math.abs, math.floor, math.sin, math.cos, math.pi, math.random
local TAU = pi * 2
local COLS, ROWS, CELL = 10, 20, 32
local WORLD_W, WORLD_H = COLS * CELL, ROWS * CELL
local HERO_W, HERO_H = 18, 26
local GRAV, JUMP_V, RUN, MAX_FALL = 0.62, 11.4, 3.0, 15
local JUMP_CELLS = 3
local DOOR_W, DOOR_H = 30, 46

local VOID, PANEL, EDGE = "#05070F", "#0A1326", "#14324A"
local INK, DIM, HAZE = "#EAF6FF", "#6C86A8", "#9DB9D8"
local CYAN, MAGENTA, LIME, GOLD, RED = "#39E8FF", "#FF4D9D", "#B6FF5C", "#FFD25C", "#FF5C6A"
local COLORS = { I = "#2EE6FF", J = "#4D7CFF", L = "#FFA94D", O = "#FFD84D",
                 S = "#5CFF8F", T = "#C46BFF", Z = "#FF5C7A" }
local SHAPES = {
  I = {{0,0,0,0},{1,1,1,1},{0,0,0,0},{0,0,0,0}},
  J = {{1,0,0},{1,1,1},{0,0,0}},
  L = {{0,0,1},{1,1,1},{0,0,0}},
  O = {{1,1},{1,1}},
  S = {{0,1,1},{1,1,0},{0,0,0}},
  T = {{0,1,0},{1,1,1},{0,0,0}},
  Z = {{1,1,0},{0,1,1},{0,0,0}}
}
local KICKS_S = {
  ["0>1"] = {{0,0},{-1,0},{-1,1},{0,-2},{-1,-2}}, ["1>0"] = {{0,0},{1,0},{1,-1},{0,2},{1,2}},
  ["1>2"] = {{0,0},{1,0},{1,-1},{0,2},{1,2}}, ["2>1"] = {{0,0},{-1,0},{-1,1},{0,-2},{-1,-2}},
  ["2>3"] = {{0,0},{1,0},{1,1},{0,-2},{1,-2}}, ["3>2"] = {{0,0},{-1,0},{-1,-1},{0,2},{-1,2}},
  ["3>0"] = {{0,0},{-1,0},{-1,-1},{0,2},{-1,2}}, ["0>3"] = {{0,0},{1,0},{1,1},{0,-2},{1,-2}}
}
local KICKS_I = {
  ["0>1"] = {{0,0},{-2,0},{1,0},{-2,-1},{1,2}}, ["1>0"] = {{0,0},{2,0},{-1,0},{2,1},{-1,-2}},
  ["1>2"] = {{0,0},{-1,0},{2,0},{-1,2},{2,-1}}, ["2>1"] = {{0,0},{1,0},{-2,0},{1,-2},{-2,1}},
  ["2>3"] = {{0,0},{2,0},{-1,0},{2,1},{-1,-2}}, ["3>2"] = {{0,0},{-2,0},{1,0},{-2,-1},{1,2}},
  ["3>0"] = {{0,0},{1,0},{-2,0},{1,-2},{-2,1}}, ["0>3"] = {{0,0},{-1,0},{2,0},{-1,2},{2,-1}}
}

local state, scene = "title", "forge"
local sel = 1
local W, H = 1280, 720
local tGlobal = 0
local rects, buttons = {}, {}
local pauseRect = nil
local touchMode = false
local cfg = { music = true, sfx = true, rumble = true }
local bestFloor, bestScore, newBest = 0, 0, false

local board, piece, queue = {}, nil, {}
local holdType, canHold = nil, true
local score, lines, level, combo = 0, 0, 1, -1
local dropT, softT, lockT, lockResets, grounded = 0, 0, 0, 0, false
local forgeCount, forgeTarget, hDir, hT = 0, 8, 0, 0

local floorNum, hp, maxHp, shield = 1, 3, 3, false
local mods, owned, pendingUpgrades = {}, {}, {}
local reason = ""

local hero, door = nil, nil
local coins, enemies = {}, {}
local coinsGot, coinsNeeded = 0, 0
local lavaY, climbTime, invuln = WORLD_H + 64, 0, 0
local jumpBuffer, coyote, airJumps, climbAcc = 0, 0, 0, 0
local keysDown, btnHeld = {}, {}

local particles, popups = {}, {}
local shake, flash = 0, 0
local banner = { text = "", sub = "", t = 0, max = 1 }

local startClimb, startFloor, startGame, gameOver, floorClear, applyUpgrade, pauseGame, goTitle, spawnForgePiece

local function clamp(v, a, b) if v < a then return a elseif v > b then return b end return v end
local function withAlpha(hex, a) return string.format("%s%02X", hex, floor(clamp(a, 0, 1) * 255 + 0.5)) end
local function shade(hex, amt)
  local n = tonumber(hex:sub(2), 16)
  local r, g, b = floor(n / 65536) % 256, floor(n / 256) % 256, n % 256
  if amt >= 0 then
    r = floor(r + (255 - r) * amt + 0.5); g = floor(g + (255 - g) * amt + 0.5); b = floor(b + (255 - b) * amt + 0.5)
  else
    local k = 1 + amt
    r = floor(r * k + 0.5); g = floor(g * k + 0.5); b = floor(b * k + 0.5)
  end
  return string.format("#%02X%02X%02X", clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255))
end
local function fmt(n) return string.format("%06d", floor(n + 0.5)) end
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
local function chamfer(x, y, w, h, cut, color)
  gfx.color(color)
  gfx.poly({ x + cut, y, x + w, y, x + w, y + h - cut, x + w - cut, y + h, x, y + h }, color)
end
local function diamond(cx, cy, r, color)
  gfx.poly({ cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy }, color)
end
local function defaultMods()
  return { speed = 1, jump = 1, doubleJump = false, magnet = 0, coinMult = 1,
           fallFactor = 1, lineBonus = 1, startInvuln = 0 }
end
local function layout(w, h)
  local u = clamp(h / 720, 0.62, 1.45)
  local top = floor(52 * u)
  local bot = floor((touchMode and 104 or 40) * u)
  local availH = h - top - bot
  local cell = max(7, floor(min(availH / ROWS, (w - 232 * u) / COLS, 40 * u)))
  local bw, bh = cell * COLS, cell * ROWS
  local bx = floor((w - bw) / 2)
  local by = top + floor((availH - bh) / 2)
  local panelW = max(66, min(floor(184 * u), floor((w - bw) / 2) - floor(12 * u)))
  return { u = u, cell = cell, bx = bx, by = by, bw = bw, bh = bh,
           panelW = panelW, gap = floor(12 * u), w = w, h = h }
end

local function drawBlock(x, y, s, color, opts)
  opts = opts or {}
  local pad = s * 0.055
  local px, py, pw, ph = x + pad, y + pad, s - pad * 2, s - pad * 2
  if opts.ghost then
    gfx.color(withAlpha(color, 0.10)); gfx.rect(px, py, pw, ph, max(2, s * 0.14))
    gfx.color(withAlpha(color, 0.55))
    gfx.rectLine(px + 1, py + 1, pw - 2, ph - 2, max(2, s * 0.14), max(1.5, s * 0.07))
    return
  end
  if opts.glow then
    gfx.color(withAlpha(color, 0.10)); gfx.rect(x - s * 0.10, y - s * 0.10, s * 1.20, s * 1.20, max(3, s * 0.24))
  end
  gfx.gradient(px, py, pw, ph, shade(color, 0.38), shade(color, -0.42), false, max(2, s * 0.14))
  gfx.color(withAlpha("#FFFFFF", 0.22)); gfx.rect(px + pw * 0.12, py + ph * 0.10, pw * 0.58, max(2, ph * 0.10), 2)
  gfx.color(withAlpha("#FFFFFF", 0.08)); gfx.rect(px + pw * 0.10, py + ph * 0.10, max(2, pw * 0.10), ph * 0.42, 1)
  gfx.color(withAlpha(color, 0.70)); gfx.rectLine(px + 0.5, py + 0.5, pw - 1, ph - 1, max(2, s * 0.14), 1)
end

local function drawMini(type, x, y, w, h, alpha, maxCell)
  local m = SHAPES[type]
  if not m then return end
  local minX, maxX, minY, maxY = 99, -1, 99, -1
  for yy = 1, #m do
    for xx = 1, #m[yy] do
      if m[yy][xx] ~= 0 then
        if xx < minX then minX = xx end
        if xx > maxX then maxX = xx end
        if yy < minY then minY = yy end
        if yy > maxY then maxY = yy end
      end
    end
  end
  if maxX < 0 then return end
  local pw, ph = maxX - minX + 1, maxY - minY + 1
  local cell = min((w - 6) / pw, (h - 6) / ph, maxCell or 28)
  local ox = x + (w - pw * cell) / 2 - (minX - 1) * cell
  local oy = y + (h - ph * cell) / 2 - (minY - 1) * cell
  gfx.alpha(alpha or 1)
  for yy = 1, #m do
    for xx = 1, #m[yy] do
      if m[yy][xx] ~= 0 then drawBlock(ox + (xx - 1) * cell, oy + (yy - 1) * cell, cell, COLORS[type]) end
    end
  end
  gfx.unalpha()
end

local function panel(x, y, w, h, glow)
  gfx.shadow(x, y, w, h, 10, 9, 3)
  gfx.color(withAlpha(PANEL, 0.92)); gfx.rect(x, y, w, h, 10)
  gfx.color(withAlpha(glow or CYAN, 0.20)); gfx.rectLine(x + 0.5, y + 0.5, w - 1, h - 1, 10, 1)
  gfx.color(withAlpha("#FFFFFF", 0.05)); gfx.rect(x + 3, y + 3, w - 6, 1, 0)
end
local function label(text, x, y, size, color)
  gfx.color(color or HAZE)
  tracked(text, x, y, size, "monobold", 2)
end

local function spawnBurst(x, y, color, n, power)
  for _ = 1, n do
    if #particles > 160 then break end
    particles[#particles + 1] = {
      x = x, y = y, vx = (random() - 0.5) * power, vy = (random() - 0.8) * power,
      life = 0.35 + random() * 0.55, max = 0.9, size = 2 + random() * 4, color = color
    }
  end
end
local function popup(text, x, y, color)
  popups[#popups + 1] = { text = text, x = x, y = y, t = 0.9, max = 0.9, color = color or GOLD }
end
local function tone(freq, sec, vol, wave) if cfg.sfx then audio.tone(freq, sec, vol, wave) end end
local function uiMove() tone(392, 0.05, 0.04, "sine") end
local function uiSelect()
  tone(660, 0.07, 0.055, "triangle")
  timer.after(0.06, function() tone(988, 0.09, 0.04, "sine") end)
end
local function sfxStart()
  tone(262, 0.09, 0.06, "triangle")
  timer.after(0.08, function() tone(392, 0.1, 0.06, "triangle") end)
  timer.after(0.17, function() tone(659, 0.18, 0.06, "sine") end)
end
local function sfxClear(n)
  if n >= 4 then
    for i, f in ipairs({ 523, 659, 784, 1046 }) do
      timer.after((i - 1) * 0.05, function() tone(f, 0.14, 0.06, "triangle") end)
    end
  else
    tone(520, 0.1, 0.05, "sine")
    timer.after(0.05, function() tone(780, 0.12, 0.04, "sine") end)
  end
end
local function sfxOver()
  tone(220, 0.22, 0.07, "saw")
  timer.after(0.14, function() tone(165, 0.24, 0.06, "saw") end)
  timer.after(0.28, function() tone(110, 0.4, 0.06, "sine") end)
end
local function sfxDoor()
  tone(523, 0.1, 0.05, "triangle")
  timer.after(0.08, function() tone(784, 0.16, 0.05, "sine") end)
end

local musicStep = 0
local function startMusic()
  timer.every(0.30, function()
    if not cfg.music or state == "pause" then return end
    musicStep = musicStep + 1
    local pattern = { 0, 7, 12, 15, 19, 15, 12, 7, 3, 10, 15, 19, 22, 19, 15, 10 }
    local n = pattern[(musicStep - 1) % #pattern + 1]
    local root = 110
    audio.tone(root * 2 ^ ((n + 12) / 12), 0.23, 0.020, "triangle")
    if musicStep % 8 == 1 then
      audio.tone(root / 2, 0.6, 0.030, "sine")
      audio.tone(root / 2 * 2 ^ (7 / 12), 0.5, 0.014, "sine")
    end
  end)
end

local UPGRADES = {
  { id = "heart", icon = "favorite", name = "up_heart", desc = "up_heart_d",
    apply = function() maxHp = maxHp + 1; hp = min(maxHp, hp + 1) end },
  { id = "boots", icon = "directions_run", name = "up_boots", desc = "up_boots_d",
    apply = function() mods.speed = mods.speed * 1.2 end },
  { id = "spring", icon = "arrow_upward", name = "up_spring", desc = "up_spring_d",
    apply = function() mods.jump = mods.jump * 1.12 end },
  { id = "double", icon = "double_arrow", name = "up_double", desc = "up_double_d", unique = true,
    apply = function() mods.doubleJump = true end },
  { id = "magnet", icon = "attractions", name = "up_magnet", desc = "up_magnet_d",
    apply = function() mods.magnet = mods.magnet + CELL * 0.7 end },
  { id = "shield", icon = "shield", name = "up_shield", desc = "up_shield_d",
    apply = function() shield = true end },
  { id = "greed", icon = "savings", name = "up_greed", desc = "up_greed_d",
    apply = function() mods.coinMult = mods.coinMult * 1.5 end },
  { id = "slow", icon = "hourglass_bottom", name = "up_slow", desc = "up_slow_d",
    apply = function() mods.fallFactor = mods.fallFactor * 1.18 end },
  { id = "line", icon = "local_fire_department", name = "up_line", desc = "up_line_d",
    apply = function() mods.lineBonus = mods.lineBonus * 1.5 end },
  { id = "vigor", icon = "star", name = "up_vigor", desc = "up_vigor_d",
    apply = function() mods.startInvuln = mods.startInvuln + 180 end }
}

local function emptyBoard() local b = {}; for r = 1, ROWS do b[r] = {} end; return b end
local function refillQueue()
  while #queue < 6 do
    local bag = { "I", "J", "L", "O", "S", "T", "Z" }
    for i = #bag, 2, -1 do local j = random(i); bag[i], bag[j] = bag[j], bag[i] end
    for _, t in ipairs(bag) do queue[#queue + 1] = t end
  end
end
local function makePiece(type)
  local src = SHAPES[type]
  local m = {}
  for y = 1, #src do m[y] = {}; for x = 1, #src[y] do m[y][x] = src[y][x] end end
  return { type = type, m = m, x = floor((COLS - #m) / 2) + 1, y = 1, rot = 0 }
end
local function rotateMatrix(m, dir)
  local n = #m
  local r = {}
  for y = 1, n do r[y] = {}; for x = 1, n do r[y][x] = 0 end end
  for y = 0, n - 1 do
    for x = 0, n - 1 do
      if dir > 0 then r[y + 1][x + 1] = m[n - x][y + 1]
      else r[y + 1][x + 1] = m[x + 1][n - y] end
    end
  end
  return r
end
local function collide(m, px, py)
  for y = 1, #m do
    for x = 1, #m[y] do
      if m[y][x] ~= 0 then
        local bx, by = px + x - 1, py + y - 1
        if bx < 1 or bx > COLS or by > ROWS then return true end
        if by >= 1 and board[by][bx] then return true end
      end
    end
  end
  return false
end
local function canMove(dx, dy, m)
  if not piece then return false end
  return not collide(m or piece.m, piece.x + dx, piece.y + dy)
end
local function refreshGrounded()
  if not piece then grounded = false; return end
  grounded = not canMove(0, 1)
  if not grounded then lockT = 0 end
end
local function afterForgeMove()
  if grounded and lockResets < 15 then lockT = 0; lockResets = lockResets + 1 end
  refreshGrounded()
end
local function moveForge(dx)
  if state ~= "forge" or not piece then return end
  if canMove(dx, 0) then piece.x = piece.x + dx; afterForgeMove(); tone(220, 0.03, 0.02, "square") end
end
local function getKicks(type, from, to)
  if type == "O" then return {{0, 0}} end
  local t = (type == "I") and KICKS_I or KICKS_S
  return t[from .. ">" .. to] or {{0, 0}}
end
local function rotateForge(dir)
  if state ~= "forge" or not piece then return end
  if piece.type == "O" then tone(360, 0.04, 0.03, "triangle"); return end
  local from, to = piece.rot, (piece.rot + (dir > 0 and 1 or 3)) % 4
  local rotated = rotateMatrix(piece.m, dir)
  for _, k in ipairs(getKicks(piece.type, from, to)) do
    local ox, oy = k[1], k[2]
    if not collide(rotated, piece.x + ox, piece.y - oy) then
      piece.m, piece.x, piece.y, piece.rot = rotated, piece.x + ox, piece.y - oy, to
      afterForgeMove(); tone(360, 0.04, 0.03, "triangle"); return
    end
  end
  tone(110, 0.05, 0.02, "square")
end
local function softDropOnce()
  if state ~= "forge" or not piece then return end
  if canMove(0, 1) then piece.y = piece.y + 1; score = score + 1; refreshGrounded() else refreshGrounded() end
end
local function clearLines()
  local cleared, rows = 0, {}
  local r = ROWS
  while r >= 1 do
    local full = true
    for c = 1, COLS do if not board[r][c] then full = false; break end end
    if full then
      local cells = {}
      for c = 1, COLS do cells[c] = board[r][c] end
      rows[#rows + 1] = { row = r, cells = cells }
      table.remove(board, r); table.insert(board, 1, {})
      cleared = cleared + 1
    else r = r - 1 end
  end
  return cleared, rows
end
local function lockPiece()
  if not piece then return end
  for y = 1, #piece.m do
    for x = 1, #piece.m[y] do
      if piece.m[y][x] ~= 0 then
        local by, bx = piece.y + y - 1, piece.x + x - 1
        if by >= 1 and by <= ROWS and bx >= 1 and bx <= COLS then board[by][bx] = piece.type end
      end
    end
  end
  tone(150, 0.05, 0.03, "triangle")
  piece = nil
  local cleared, rows = clearLines()
  local L = layout(W, H)
  if cleared > 0 then
    combo = combo + 1
    local base = ({ 0, 100, 300, 500, 800 })[cleared] * level
    local bonus = combo > 0 and 50 * combo * level or 0
    score = score + floor((base + bonus) * mods.lineBonus)
    local oldLevel = level
    lines = lines + cleared
    level = floor(lines / 10) + 1
    for _, info in ipairs(rows) do
      for c = 1, COLS do
        if info.cells[c] then
          spawnBurst(L.bx + (c - 0.5) * L.cell, L.by + (info.row - 0.5) * L.cell, COLORS[info.cells[c]], 3, 6)
        end
      end
    end
    flash = max(flash, cleared >= 4 and 0.55 or 0.32)
    shake = max(shake, cleared >= 4 and 0.8 or 0.45)
    sfxClear(cleared)
    if cfg.rumble then sys.vibrate(cleared >= 4 and 0.55 or 0.25, cleared >= 4 and 90 or 35) end
    if level > oldLevel then banner = { text = TR("level_up", level), sub = "", t = 1.4, max = 1.4 } end
  else combo = -1 end
  canHold = true
  forgeCount = forgeCount + 1
  spawnForgePiece()
  if state == "forge" and forgeCount >= forgeTarget then startClimb() end
end
local function hardDrop()
  if state ~= "forge" or not piece then return end
  local dist = 0
  while canMove(0, 1) do piece.y = piece.y + 1; dist = dist + 1 end
  score = score + dist * 2; shake = max(shake, 0.3)
  tone(90, 0.06, 0.05, "square")
  if cfg.rumble then sys.vibrate(0.2, 30) end
  lockPiece()
end
local function holdPiece()
  if state ~= "forge" or not piece or not canHold then return end
  local cur = piece.type
  if holdType == nil then holdType = cur; spawnForgePiece()
  else
    local sw = holdType
    holdType = cur
    piece = makePiece(sw)
    lockT, lockResets, dropT, grounded = 0, 0, 0, false
    if collide(piece.m, piece.x, piece.y) then gameOver("well"); return end
    refreshGrounded()
  end
  canHold = false
  tone(440, 0.05, 0.04, "sine")
end
spawnForgePiece = function()
  refillQueue()
  piece = makePiece(table.remove(queue, 1))
  lockT, lockResets, dropT, softT, grounded = 0, 0, 0, 0, false
  if collide(piece.m, piece.x, piece.y) then piece = nil; gameOver("well"); return end
  refreshGrounded()
end

-- Tetro Knight (part 2): climb, physics, run flow
local function calcHeights()
  local hs = {}
  for c = 1, COLS do
    local h = ROWS + 1
    for r = 1, ROWS do if board[r][c] then h = r; break end end
    hs[c] = h
  end
  return hs
end
local function reachSet(start, hs)
  local seen, q = { [start] = true }, { start }
  while #q > 0 do
    local c = table.remove(q, 1)
    for _, d in ipairs({ -1, 1 }) do
      local n = c + d
      if n >= 1 and n <= COLS and not seen[n] and hs[n] >= hs[c] - JUMP_CELLS then
        seen[n] = true; q[#q + 1] = n
      end
    end
  end
  return seen
end
local function canReachSet(start, hs)
  local seen, q = { [start] = true }, { start }
  while #q > 0 do
    local c = table.remove(q, 1)
    for _, d in ipairs({ -1, 1 }) do
      local n = c + d
      if n >= 1 and n <= COLS and not seen[n] and hs[c] >= hs[n] - JUMP_CELLS then
        seen[n] = true; q[#q + 1] = n
      end
    end
  end
  return seen
end

startClimb = function()
  if state ~= "forge" then return end
  if forgeCount < 3 then
    banner = { text = TR("build_first"), sub = TR("build_first_sub"), t = 1.4, max = 1.4 }
    return
  end
  state, scene = "climb", "climb"
  piece = nil
  jumpBuffer, coyote = 0, 0
  keysDown.left, keysDown.right, btnHeld.left, btnHeld.right = nil, nil, nil, nil

  local hs = calcHeights()
  local spawnCol, safe, spawnFwd, bestVal = 1, nil, nil, -1e9
  for c = 1, COLS do
    if hs[c] >= 2 then
      local fwd, back = reachSet(c, hs), canReachSet(c, hs)
      local inter, size = {}, 0
      for col in pairs(fwd) do if back[col] then inter[col] = true; size = size + 1 end end
      local val = size * 1000 + hs[c]
      if val > bestVal then bestVal, spawnCol, safe, spawnFwd = val, c, inter, fwd end
    end
  end
  if not safe then spawnCol, safe, spawnFwd = 1, { [1] = true }, { [1] = true } end

  local spawnRow = hs[spawnCol]
  hero = {
    x = (spawnCol - 1) * CELL + (CELL - HERO_W) / 2, y = max(0, (spawnRow - 1) * CELL - HERO_H),
    w = HERO_W, h = HERO_H, vx = 0, vy = 0, facing = 1, onGround = true, runPhase = 0,
    hitWall = false, hitGround = false, hitCeil = false
  }

  local doorCol, bestDoor = spawnCol, nil
  for c in pairs(spawnFwd) do
    if hs[c] >= 2 and not (c == spawnCol and #spawnFwd > 1) then
      if bestDoor == nil or hs[c] < hs[bestDoor] then bestDoor = c end
    end
  end
  if bestDoor == nil then bestDoor = spawnCol end
  doorCol = bestDoor
  door = {
    x = (doorCol - 1) * CELL + (CELL - DOOR_W) / 2, y = max(2, (hs[doorCol] - 1) * CELL - DOOR_H),
    w = DOOR_W, h = DOOR_H, open = false
  }

  coins = {}
  local safeSize = 0
  for _ in pairs(safe) do safeSize = safeSize + 1 end
  for c in pairs(safe) do
    if hs[c] >= 2 and not (c == doorCol and safeSize > 3) then
      coins[#coins + 1] = { x = (c - 1) * CELL + CELL / 2, y = (hs[c] - 1) * CELL - 12,
                            r = 8, phase = random() * 6.28, got = false }
    end
  end
  if #coins == 0 then
    coins[1] = { x = (spawnCol - 1) * CELL + CELL / 2, y = (hs[spawnCol] - 1) * CELL - 14,
                 r = 8, phase = 0, got = false }
  end
  local baseCount = #coins
  for i = 1, baseCount do
    if #coins >= 6 then break end
    local src = coins[i]
    if src.y - 22 >= 16 then
      coins[#coins + 1] = { x = src.x, y = src.y - 22, r = 8, phase = random() * 6.28, got = false }
    end
  end
  coinsGot = 0
  coinsNeeded = max(1, math.ceil(#coins / 2))

  enemies = {}
  local cols = {}
  for c in pairs(safe) do
    if c ~= spawnCol and c ~= doorCol and hs[c] >= 2 and abs(c - spawnCol) >= 2 then cols[#cols + 1] = c end
  end
  for i = #cols, 2, -1 do local j = random(i); cols[i], cols[j] = cols[j], cols[i] end
  for i = 1, min(2 + floorNum, 6, #cols) do
    local c = cols[i]
    enemies[#enemies + 1] = {
      x = (c - 1) * CELL + (CELL - 22) / 2, y = (hs[c] - 1) * CELL - 24,
      w = 22, h = 24, vx = random() < 0.5 and -0.7 or 0.7, vy = 0,
      onGround = false, hitWall = false, hitGround = false, hitCeil = false, dead = false
    }
  end

  lavaY, climbTime, invuln = WORLD_H + 64, 0, max(mods.startInvuln, 60)
  airJumps = mods.doubleJump and 1 or 0
  climbAcc = 0
  score = score + 100
  banner = { text = TR("climb"), sub = TR("climb_sub", coinsNeeded), t = 1.8, max = 1.8 }
  tone(392, 0.1, 0.06, "square")
  timer.after(0.1, function() tone(587, 0.14, 0.05, "square") end)
end

local function solid(c, r)
  if c < 1 or c > COLS then return true end
  if r < 1 or r > ROWS then return true end
  return board[r][c] ~= nil
end
local function rectHitsSolid(x, y, w, h)
  local c0, c1 = floor(x / CELL) + 1, floor((x + w - 0.01) / CELL) + 1
  local r0, r1 = floor(y / CELL) + 1, floor((y + h - 0.01) / CELL) + 1
  for r = r0, r1 do for c = c0, c1 do if solid(c, r) then return true end end end
  return false
end
local function moveX(e, dx)
  if dx == 0 then return end
  local n, s = max(1, math.ceil(abs(dx))), dx / max(1, math.ceil(abs(dx)))
  for _ = 1, n do
    if not rectHitsSolid(e.x + s, e.y, e.w, e.h) then e.x = e.x + s
    else e.hitWall = true; return end
  end
end
local function moveY(e, dy)
  if dy == 0 then return end
  local n, s = max(1, math.ceil(abs(dy))), dy / max(1, math.ceil(abs(dy)))
  for _ = 1, n do
    if not rectHitsSolid(e.x, e.y + s, e.w, e.h) then e.y = e.y + s
    else e.hitGround = s > 0; e.hitCeil = s < 0; return end
  end
end
local function rectsOverlap(a, b)
  return a.x < b.x + b.w and a.x + a.w > b.x and a.y < b.y + b.h and a.y + a.h > b.y
end

local function stepHero()
  if not hero then return end
  local onGround = rectHitsSolid(hero.x, hero.y + 1, hero.w, hero.h)
  hero.onGround = onGround
  if onGround then coyote = 7; airJumps = mods.doubleJump and 1 or 0
  elseif coyote > 0 then coyote = coyote - 1 end
  if jumpBuffer > 0 then jumpBuffer = jumpBuffer - 1 end
  if jumpBuffer > 0 and (onGround or coyote > 0) then
    hero.vy = -JUMP_V * mods.jump; coyote, jumpBuffer = 0, 0
    tone(330, 0.08, 0.03, "square")
    spawnBurst(hero.x + hero.w / 2, hero.y + hero.h, "#cbd5e1", 4, 2)
  elseif jumpBuffer > 0 and airJumps > 0 then
    airJumps = airJumps - 1; hero.vy = -JUMP_V * mods.jump * 0.92; jumpBuffer = 0
    tone(440, 0.08, 0.03, "sine")
    spawnBurst(hero.x + hero.w / 2, hero.y + hero.h / 2, "#a5f3fc", 8, 3)
  end
  local stick = input.stick("left") or 0
  local left = keysDown.left or input.down("left") or stick < -0.55 or btnHeld.left
  local right = keysDown.right or input.down("right") or stick > 0.55 or btnHeld.right
  local target = (right and 1 or 0) - (left and 1 or 0)
  local maxRun = RUN * mods.speed
  if target ~= 0 then
    hero.vx = clamp(hero.vx + target * 0.75, -maxRun, maxRun); hero.facing = target
  else
    hero.vx = hero.vx * (onGround and 0.74 or 0.93)
    if abs(hero.vx) < 0.05 then hero.vx = 0 end
  end
  hero.vy = min(hero.vy + GRAV, MAX_FALL)
  hero.hitWall = false; moveX(hero, hero.vx); if hero.hitWall then hero.vx = 0 end
  hero.hitGround, hero.hitCeil = false, false; moveY(hero, hero.vy)
  if hero.hitGround or hero.hitCeil then hero.vy = 0 end
  if hero.x < 0 then hero.x = 0 end
  if hero.x + hero.w > WORLD_W then hero.x = WORLD_W - hero.w end
  if abs(hero.vx) > 0.4 and rectHitsSolid(hero.x, hero.y + 1, hero.w, hero.h) then
    hero.runPhase = hero.runPhase + abs(hero.vx) * 0.18
  end
end

local function stepEnemy(e)
  if e.dead then return end
  if e.y > WORLD_H + 40 then e.dead = true; return end
  e.vy = min(e.vy + GRAV, 12)
  e.hitWall = false; moveX(e, e.vx)
  if e.hitWall then e.vx = e.vx * -1; e.hitWall = false; moveX(e, e.vx) end
  e.hitGround, e.hitCeil = false, false; moveY(e, e.vy)
  if e.hitGround then e.vy = 0 end
  if rectHitsSolid(e.x, e.y + 1, e.w, e.h) then
    local aheadX = e.vx > 0 and e.x + e.w + 2 or e.x - 2
    if not rectHitsSolid(aheadX, e.y + e.h + 1, 2, 2) then
      e.vx = e.vx * -1; e.x = e.x + (e.vx > 0 and 1 or -1)
    end
  end
end

local function checkDoor()
  if not door or door.open then return end
  if coinsGot >= coinsNeeded then
    door.open = true
    sfxDoor()
    banner = { text = TR("door_open"), sub = TR("door_sub"), t = 1.5, max = 1.5 }
    for i = 1, 24 do
      spawnBurst(door.x + door.w / 2, door.y + door.h / 2, i % 2 == 0 and GOLD or CYAN, 2, 5)
    end
  end
end

local function damageHero(sourceX)
  if not hero or invuln > 0 then return end
  if shield then
    shield = false; invuln = 60
    banner = { text = TR("shield_break"), sub = "", t = 1, max = 1 }
    tone(420, 0.18, 0.04, "saw")
    return
  end
  hp = hp - 1
  invuln = 90
  hero.vy = -7
  local dir = (sourceX ~= nil and sourceX < hero.x + hero.w / 2) and 1 or -1
  hero.vx = dir * 4
  shake = 0.8
  tone(160, 0.25, 0.05, "saw")
  spawnBurst(hero.x + hero.w / 2, hero.y + hero.h / 2, RED, 12, 5)
  if hp <= 0 then gameOver("fall") end
end

local function stepClimbFixed()
  if state ~= "climb" or not hero then return end
  climbTime = climbTime + 1 / 60
  stepHero()
  if climbTime > 12 then lavaY = max(lavaY - 0.32 * CELL / 60, -CELL) end
  if invuln > 0 then invuln = invuln - 1 end
  if hero.y + hero.h > lavaY - 2 then
    if invuln <= 0 then damageHero(hero.x + hero.w / 2)
    else hero.vy = -8.5; hero.y = lavaY - hero.h - 4 end
  end
  if state ~= "climb" then return end
  if hero.y > WORLD_H + 60 then hp = 0; gameOver("dark"); return end

  local pad = 10 + mods.magnet
  for _, coin in ipairs(coins) do
    if not coin.got and hero.x < coin.x + coin.r + pad and hero.x + hero.w > coin.x - coin.r - pad
       and hero.y < coin.y + coin.r + pad and hero.y + hero.h > coin.y - coin.r - pad then
      coin.got = true
      coinsGot = coinsGot + 1
      score = score + floor(10 * mods.coinMult)
      tone(880, 0.09, 0.035, "triangle")
      spawnBurst(coin.x, coin.y, GOLD, 7, 4)
      checkDoor()
    end
  end

  for _, e in ipairs(enemies) do
    stepEnemy(e)
    if not e.dead and e.y + 10 > lavaY then e.dead = true end
    if not e.dead and rectsOverlap(hero, e) then
      if hero.vy > 0 and hero.y + hero.h - e.y < e.h * 0.7 then
        e.dead = true; hero.vy = -8.6; score = score + 50; shake = 0.4
        tone(200, 0.12, 0.05, "square")
        spawnBurst(e.x + e.w / 2, e.y + e.h / 2, "#d97706", 10, 4)
      else damageHero(e.x + e.w / 2) end
    end
  end
  if door and door.open and rectsOverlap(hero, door) then floorClear() end
end

local function updateClimb(dt)
  climbAcc = climbAcc + dt
  local guard = 0
  while climbAcc >= 1 / 60 and guard < 5 do
    climbAcc = climbAcc - 1 / 60; guard = guard + 1
    stepClimbFixed()
    if state ~= "climb" then climbAcc = 0; break end
  end
  if guard >= 5 then climbAcc = 0 end
end

local function pickUpgrades(n)
  local pool = {}
  for _, u in ipairs(UPGRADES) do if not (u.unique and owned[u.id]) then pool[#pool + 1] = u end end
  for i = #pool, 2, -1 do local j = random(i); pool[i], pool[j] = pool[j], pool[i] end
  local picked = {}
  for i = 1, min(n, #pool) do picked[i] = pool[i] end
  while #picked < n do picked[#picked + 1] = UPGRADES[1] end
  return picked
end

floorClear = function()
  if state ~= "climb" then return end
  state = "upgrade"
  score = score + 200 * floorNum
  shake = 0.6
  sfxClear(2)
  for i = 1, 26 do
    local a = (i / 26) * TAU
    spawnBurst(door.x + door.w / 2, door.y + door.h / 2, i % 2 == 0 and GOLD or CYAN, 2, 5)
  end
  pendingUpgrades = pickUpgrades(3)
  sel = 1
end

applyUpgrade = function(i)
  if state ~= "upgrade" then return end
  local u = pendingUpgrades[i]
  if not u then return end
  u.apply()
  if u.unique then owned[u.id] = true end
  floorNum = floorNum + 1
  pendingUpgrades = {}
  startFloor()
end

startFloor = function()
  board, queue, piece = emptyBoard(), {}, nil
  holdType, canHold = nil, true
  forgeCount, forgeTarget = 0, 8 + min(floorNum, 6)
  lines, level, combo = 0, 1, -1
  dropT, softT, lockT, lockResets, grounded = 0, 0, 0, 0, false
  hDir, hT = 0, 0
  hero, door, coins, enemies = nil, nil, {}, {}
  coinsGot, coinsNeeded = 0, 0
  lavaY, climbTime, invuln = WORLD_H + 64, 0, 0
  particles, popups = {}, {}
  banner = { text = TR("floor_banner", floorNum), sub = TR("floor_sub"), t = 1.6, max = 1.6 }
  scene, state = "forge", "forge"
  spawnForgePiece()
end

startGame = function()
  floorNum, hp, maxHp, shield = 1, 3, 3, false
  score = 0
  mods, owned, pendingUpgrades = defaultMods(), {}, {}
  newBest = false
  bestFloor = tonumber(store.get("best_floor", 0)) or 0
  bestScore = tonumber(store.get("best_score", 0)) or 0
  startFloor()
  sfxStart()
  print("tetroknight run start")
end

gameOver = function(why)
  if state == "over" then return end
  state = "over"
  reason = why
  if floorNum > bestFloor or score > bestScore then
    newBest = true
    bestFloor = max(bestFloor, floorNum)
    bestScore = max(bestScore, score)
    store.set("best_floor", bestFloor)
    store.set("best_score", bestScore)
  end
  shake = max(shake, 0.7)
  sfxOver()
  print(string.format("tetroknight run over floor=%d score=%d reason=%s", floorNum, score, why))
end

pauseGame = function()
  if state == "forge" or state == "climb" then
    state = "pause"; sel = 1; uiMove()
  elseif state == "pause" then
    state = scene; uiSelect()
  end
end

goTitle = function()
  state = "title"; sel = 1; hero, piece = nil, nil
  particles, popups = {}, {}
  uiSelect()
end

local function items()
  if state == "pause" then return { "resume", "restart", "main_menu" }
  elseif state == "over" then return { "retry", "main_menu" }
  end
  return {}
end
local function activate(id)
  if id == "retry" or id == "restart" or id == "play" then startGame(); uiSelect()
  elseif id == "resume" then pauseGame()
  elseif id == "main_menu" then goTitle() end
end
local function moveSel(dir)
  local n = #items()
  if n < 1 then return end
  sel = (sel - 1 + dir) % n + 1
  uiMove()
end
local function toggleSelected()
  local list = items()
  if list[sel] then activate(list[sel]) end
end
local function backAction()
  if state == "pause" then pauseGame()
  elseif state == "over" then goTitle()
  elseif state == "upgrade" then end
end

local function updateForge(dt)
  if not piece then return end
  local stick = input.stick("left") or 0
  local left = keysDown.left or input.down("left") or stick < -0.55 or btnHeld.left
  local right = keysDown.right or input.down("right") or stick > 0.55 or btnHeld.right
  local dir = (right and 1 or 0) - (left and 1 or 0)
  if dir ~= 0 then
    if dir ~= hDir then hDir, hT = dir, -0.16; moveForge(dir) end
    hT = hT + dt
    local guard = 0
    while hT >= 0.045 and guard < 4 do hT = hT - 0.045; moveForge(dir); guard = guard + 1 end
  else hDir, hT = 0, 0 end
  if keysDown.down or input.down("down") or btnHeld.down then
    softT = softT + dt
    if softT >= 0.045 then softT = 0; softDropOnce() end
  else softT = 0 end
  if not piece then return end
  dropT = dropT + dt
  local g = max(0.07, 0.9 * (0.82 ^ (level - 1))) / mods.fallFactor
  local steps = 0
  while dropT >= g and steps < 4 do
    dropT = dropT - g; steps = steps + 1
    if canMove(0, 1) then piece.y = piece.y + 1; refreshGrounded()
    else refreshGrounded(); break end
  end
  if grounded then
    lockT = lockT + dt
    if lockT >= 0.5 then lockPiece() end
  end
end

-- Tetro Knight (part 3): sprites, scene, screens
local function drawHeroSprite(x, y, w, h, facing, running, runPhase)
  local bob = running and abs(sin(runPhase)) * 2 or 0
  gfx.color("#1d4ed8"); gfx.rect(x + 3, y + 11, w - 6, h - 16, 2)
  gfx.color("#2563eb"); gfx.rect(x + 4, y + 12, w - 8, 4, 1)
  gfx.color("#dc2626"); gfx.rect(x + 2, y + 9 + bob * 0.2, w - 4, 6, 1)
  gfx.color("#f4c79b"); gfx.rect(x + 1, y + 13, 3, 4, 1); gfx.rect(x + w - 4, y + 13, 3, 4, 1)
  gfx.color("#f6cba0"); gfx.rect(x + 3, y + 2, w - 6, 8, 1)
  gfx.color("#1e293b")
  local eyeX = facing > 0 and x + w - 7 or x + 5
  gfx.rect(eyeX, y + 5, 2, 2, 1)
  gfx.color("#ef4444"); gfx.rect(x + 2, y, w - 4, 4, 1)
  gfx.rect(facing > 0 and x + w - 7 or x, y + 3, 7, 2, 1)
  gfx.color("#111827")
  local la = running and floor(sin(runPhase) * 2) or 0
  local lb = running and floor(-sin(runPhase) * 2) or 0
  gfx.rect(x + 2, y + h - 5 + max(0, la), 6, 5, 1)
  gfx.rect(x + w - 8, y + h - 5 + max(0, lb), 6, 5, 1)
end

local function drawGoomba(e, ox, oy, scale)
  local x, y, w, h = ox + e.x * scale, oy + e.y * scale, e.w * scale, e.h * scale
  gfx.color("#78350f"); gfx.circle(x + w / 2, y + h * 0.5, w * 0.52)
  gfx.color("#b45309"); gfx.circle(x + w / 2, y + h * 0.52, w * 0.42)
  gfx.color("#fff7ed"); gfx.rect(x + w * 0.22, y + h * 0.33, w * 0.2, h * 0.24, 1)
  gfx.rect(x + w * 0.58, y + h * 0.33, w * 0.2, h * 0.24, 1)
  gfx.color("#111827")
  local look = e.vx > 0 and 1 or -1
  gfx.rect(x + w * 0.27 + look, y + h * 0.4, max(1, w * 0.08), max(1, h * 0.14), 1)
  gfx.rect(x + w * 0.63 + look, y + h * 0.4, max(1, w * 0.08), max(1, h * 0.14), 1)
  gfx.rect(x + w * 0.06, y + h - 5 * scale, w * 0.36, 5 * scale, 1)
  gfx.rect(x + w * 0.58, y + h - 5 * scale, w * 0.36, 5 * scale, 1)
end

local function drawCoinSprite(c, ox, oy, scale)
  local t = tGlobal * 4 + c.phase
  local squish = abs(cos(t))
  local r = c.r * scale
  local x = ox + c.x * scale
  local y = oy + c.y * scale + sin(t * 1.6) * 1.5 * scale
  gfx.color("#f59e0b"); gfx.circle(x, y, r + 1.5 * scale)
  gfx.color("#fde68a"); gfx.circle(x, y, max(1, (r - 1.5 * scale) * (0.35 + 0.65 * squish)))
  if squish > 0.4 then
    gfx.color(withAlpha("#FFFFFF", 0.85)); gfx.rect(x - scale, y - r * 0.6, max(1, 1.5 * scale), r * 1.2, 1)
  end
end

local function drawDoorSprite(ox, oy, scale)
  if not door then return end
  local x, y, w, h = ox + door.x * scale, oy + door.y * scale, door.w * scale, door.h * scale
  if door.open then
    gfx.color(withAlpha(GOLD, 0.18)); gfx.circle(x + w / 2, y + h / 2, 34 * scale)
    gfx.color(withAlpha(GOLD, 0.28)); gfx.circle(x + w / 2, y + h / 2, 22 * scale)
  end
  gfx.color(door.open and GOLD or "#334155"); gfx.rect(x, y, w, h, 6)
  gfx.color(door.open and "#fde68a" or "#1e293b"); gfx.rect(x + 4 * scale, y + 4 * scale, w - 8 * scale, h - 8 * scale, 4)
  gfx.color(withAlpha("#FFFFFF", door.open and 0.7 or 0.25))
  gfx.rectLine(x + 4 * scale, y + 4 * scale, w - 8 * scale, h - 8 * scale, 4, 1)
  gfx.color(door.open and "#FFF7D6" or "#64748B")
  gfx.circle(x + w / 2, y + h * 0.42, w * 0.16)
  gfx.rect(x + w / 2 - 1.5 * scale, y + h * 0.42, 3 * scale, h * 0.2, 1)
  if not door.open then
    gfx.color(HAZE)
    gfx.text(coinsGot .. "/" .. coinsNeeded, x + w / 2, y - 12 * scale, max(8, 9 * scale), "monobold", "center", 0)
  end
end

local function drawLava(ox, oy, scale)
  local y = oy + lavaY * scale
  if y > oy + WORLD_H * scale then return end
  gfx.clip(ox, oy, WORLD_W * scale, WORLD_H * scale)
  gfx.gradient(ox, y, WORLD_W * scale, (oy + WORLD_H * scale) - y, "#FBBF24", "#7F1D1D")
  local pts = {}
  for px = 0, WORLD_W, 8 do
    local yy = y + (sin(px * 0.07 + tGlobal * 3) * 4 + sin(px * 0.031 - tGlobal * 2) * 3) * scale
    pts[#pts + 1] = ox + px * scale; pts[#pts + 1] = yy
  end
  gfx.poly(pts, "#DC2626")
  gfx.color(withAlpha("#FFF1B8", 0.8)); gfx.lines(pts, 2 * scale)
  for i = 1, 5 do
    local bx = ((i * 71 + tGlobal * 18) % (WORLD_W + 20)) - 10
    local by = y + (14 + sin(tGlobal * 2 + i) * 8 + i * 10) * scale
    if by < oy + WORLD_H * scale then
      gfx.color(withAlpha("#FDE047", 0.55)); gfx.circle(ox + bx * scale, by, 2.2 * scale)
    end
  end
  gfx.unclip()
end

local function drawBoardFrame(L)
  gfx.shadow(L.bx - 4, L.by - 4, L.bw + 8, L.bh + 8, 12, 16, 6)
  gfx.color(withAlpha("#04070D", 0.92)); gfx.rect(L.bx - 4, L.by - 4, L.bw + 8, L.bh + 8, 10)
  gfx.gradient(L.bx, L.by, L.bw, L.bh, "#081226", "#050A14")
  gfx.color(withAlpha(CYAN, 0.22)); gfx.rectLine(L.bx - 2.5, L.by - 2.5, L.bw + 5, L.bh + 5, 9, 2)
  gfx.color(withAlpha("#78A0C8", 0.07))
  for c = 1, COLS - 1 do gfx.line(L.bx + c * L.cell, L.by, L.bx + c * L.cell, L.by + L.bh, 1) end
  for r = 1, ROWS - 1 do gfx.line(L.bx, L.by + r * L.cell, L.bx + L.bw, L.by + r * L.cell, 1) end
end

local function drawLockedBoard(L)
  for r = 1, ROWS do
    for c = 1, COLS do
      local t = board[r][c]
      if t then drawBlock(L.bx + (c - 1) * L.cell, L.by + (r - 1) * L.cell, L.cell, COLORS[t]) end
    end
  end
end

local function drawForgePieces(L)
  if not piece then return end
  local gy = piece.y
  while not collide(piece.m, piece.x, gy + 1) do gy = gy + 1 end
  if gy ~= piece.y then
    for y = 1, #piece.m do
      for x = 1, #piece.m[y] do
        if piece.m[y][x] ~= 0 and gy + y - 1 >= 1 then
          drawBlock(L.bx + (piece.x + x - 2) * L.cell, L.by + (gy + y - 2) * L.cell, L.cell,
                    COLORS[piece.type], { ghost = true })
        end
      end
    end
  end
  for y = 1, #piece.m do
    for x = 1, #piece.m[y] do
      if piece.m[y][x] ~= 0 and piece.y + y - 1 >= 1 then
        drawBlock(L.bx + (piece.x + x - 2) * L.cell, L.by + (piece.y + y - 2) * L.cell, L.cell,
                  COLORS[piece.type], { glow = true })
      end
    end
  end
end

local function drawForgePanels(L)
  local u, x, y = L.u, L.bx - L.gap - L.panelW, L.by
  local holdH = floor(L.panelW * 0.74) + floor(24 * u)
  panel(x, y, L.panelW, holdH)
  label(TR("hold"), x + 12 * u, y + 8 * u, 9 * u, CYAN)
  local hx, hy, hw, hh = x + 10 * u, y + 22 * u, L.panelW - 20 * u, holdH - 30 * u
  gfx.color(withAlpha("#05080F", 0.55)); gfx.rect(hx, hy, hw, hh, 8)
  gfx.color(withAlpha(EDGE, 0.7)); gfx.rectLine(hx + 0.5, hy + 0.5, hw - 1, hh - 1, 8, 1)
  if holdType then drawMini(holdType, hx, hy, hw, hh, canHold and 1 or 0.35, 26 * u)
  else
    gfx.color(withAlpha(DIM, 0.6)); gfx.text(TR("empty"), hx, hy + hh / 2 - 6 * u, 9 * u, "monobold", "center", hw)
  end
  local sy = y + holdH + floor(8 * u)
  local sh = max(80 * u, L.by + L.bh - sy)
  panel(x, sy, L.panelW, sh)
  local pad = 12 * u
  gfx.color(HAZE); gfx.text(TR("score"), x + pad, sy + 12 * u, 9 * u, "monobold")
  gfx.color(INK); gfx.text(fmt(score), x + pad, sy + 26 * u, min(23 * u, (L.panelW - pad * 2) / 4), "bold")
  gfx.color(HAZE); gfx.text(TR("blocks"), x + pad, sy + 64 * u, 9 * u, "monobold")
  gfx.color(CYAN); gfx.text(forgeCount .. "/" .. forgeTarget, 0, sy + 78 * u, 13 * u, "monobold", "right", x + L.panelW - pad)
  gfx.color(HAZE); gfx.text(TR("floor"), x + pad, sy + 108 * u, 9 * u, "monobold")
  gfx.color(INK); gfx.text(tostring(floorNum), 0, sy + 108 * u, 13 * u, "monobold", "right", x + L.panelW - pad)
  gfx.color(HAZE); gfx.text(TR("best"), x + pad, sy + 136 * u, 9 * u, "monobold")
  gfx.color(GOLD); gfx.text(TR("best_value", bestFloor, bestScore), 0, sy + 150 * u, 10 * u, "monobold", "right", x + L.panelW - pad)
  gfx.color(withAlpha(HAZE, 0.8)); gfx.text(TR("climb_hint"), 0, sy + sh - 22 * u, 9 * u, "monobold", "center", L.panelW)

  local rx = L.bx + L.bw + L.gap
  panel(rx, L.by, L.panelW, L.bh)
  label(TR("next"), rx + 12 * u, L.by + 8 * u, 9 * u, CYAN)
  local slotH = (L.bh - 34 * u) / 5
  for i = 1, 5 do
    local ty = L.by + 26 * u + (i - 1) * slotH
    if i > 1 then gfx.color(withAlpha(EDGE, 0.35)); gfx.rect(rx + 12 * u, ty - 2, L.panelW - 24 * u, 1, 0) end
    if queue[i] then drawMini(queue[i], rx + 6 * u, ty, L.panelW - 12 * u, slotH - 2, 0.96, 24 * u) end
  end
end

local function drawClimbPanels(L)
  local u, x, y = L.u, L.bx - L.gap - L.panelW, L.by
  panel(x, y, L.panelW, L.bh)
  local pad = 12 * u
  label(TR("floor"), x + pad, y + 14 * u, 9 * u, HAZE)
  gfx.color(INK); gfx.text(tostring(floorNum), x + pad, y + 28 * u, 22 * u, "bold")
  gfx.color(HAZE); gfx.text(TR("score"), x + pad, y + 66 * u, 9 * u, "monobold")
  gfx.color(INK); gfx.text(fmt(score), x + pad, y + 80 * u, 15 * u, "monobold")
  gfx.color(HAZE); gfx.text(TR("best"), x + pad, y + 108 * u, 9 * u, "monobold")
  gfx.color(GOLD); gfx.text(fmt(bestScore), x + pad, y + 122 * u, 12 * u, "monobold")
  gfx.color(HAZE); gfx.text(TR("hp"), x + pad, y + 164 * u, 9 * u, "monobold")
  for i = 1, maxHp do
    gfx.icon("favorite", x + pad + (i - 1) * 20 * u + 7 * u, y + 188 * u, 14 * u,
             i <= hp and "#FB7185" or withAlpha(DIM, 0.4))
  end
  if shield then gfx.icon("shield", x + pad + 7 * u, y + 216 * u, 16 * u, CYAN) end

  local rx = L.bx + L.bw + L.gap
  panel(rx, L.by, L.panelW, L.bh)
  label(TR("coins"), rx + 12 * u, L.by + 8 * u, 9 * u, GOLD)
  local cy, barW = L.by + 30 * u, L.panelW - 24 * u
  gfx.color(GOLD); gfx.text(coinsGot .. "/" .. coinsNeeded, rx + 12 * u, cy, 20 * u, "bold")
  local frac = coinsNeeded > 0 and clamp(coinsGot / coinsNeeded, 0, 1) or 0
  gfx.color(withAlpha("#0C1830", 0.9)); gfx.rect(rx + 12 * u, cy + 30 * u, barW, 8 * u, 4)
  gfx.color(coinsGot >= coinsNeeded and LIME or CYAN)
  if frac > 0 then gfx.rect(rx + 12 * u, cy + 30 * u, max(2, barW * frac), 8 * u, 4) end
  gfx.color(HAZE); gfx.text(TR("objective"), rx + 12 * u, cy + 52 * u, 9 * u, "monobold")
  gfx.wrap(TR("objective_text"), rx + 12 * u, cy + 68 * u, barW, 10 * u, "sans", "left", 3)
  gfx.color(HAZE); gfx.text(TR("lava"), rx + 12 * u, L.by + L.bh - 92 * u, 9 * u, "monobold", "left", barW)
  local lavaFrac = clamp((WORLD_H - lavaY) / WORLD_H, 0, 1)
  gfx.color(withAlpha("#0C1830", 0.9)); gfx.rect(rx + 12 * u, L.by + L.bh - 76 * u, barW, 8 * u, 4)
  gfx.color(RED); gfx.rect(rx + 12 * u, L.by + L.bh - 76 * u, max(2, barW * lavaFrac), 8 * u, 4)
end

local function drawHud(L)
  local u = L.u
  gfx.color(CYAN); tracked("TETRO", 24 * u, 12 * u, 14 * u, "bold", 3)
  tracked("KNIGHT", 24 * u + trackedWidth("TETRO", 14 * u, "bold", 3) + 8 * u, 12 * u, 14 * u, "bold", 3, INK)
  gfx.color(HAZE); gfx.text(TR("best"), 0, 14 * u, 9 * u, "monobold", "right", W - 64 * u)
  gfx.color(GOLD); gfx.text(TR("best_value", bestFloor, bestScore), 0, 26 * u, 11 * u, "monobold", "right", W - 64 * u)
  local s = floor(34 * u)
  local px, py = W - s - 16 * u, 12 * u
  gfx.color(withAlpha(PANEL, 0.94)); gfx.rect(px, py, s, s, 8)
  gfx.color(withAlpha(CYAN, 0.25)); gfx.rectLine(px + 0.5, py + 0.5, s - 1, s - 1, 8, 1)
  gfx.color(CYAN)
  gfx.rect(px + s * 0.33, py + s * 0.28, max(2, s * 0.10), s * 0.44, 1)
  gfx.rect(px + s * 0.57, py + s * 0.28, max(2, s * 0.10), s * 0.44, 1)
  pauseRect = { x = px, y = py, w = s, h = s }
end

local function drawTouchBar(L)
  buttons = {}
  if not touchMode then return end
  local y, h = L.h - 84 * L.u, 58 * L.u
  local list
  if scene == "forge" then
    list = { { "left", "arrow_back" }, { "right", "arrow_forward" }, { "rotate", "rotate_right" },
             { "drop", "south" }, { "hold", "swap_horiz" }, { "climb", "stairs" } }
  else
    list = { { "left", "arrow_back" }, { "jump", "north" }, { "right", "arrow_forward" } }
  end
  local n, gap = #list, 8 * L.u
  local bw = (L.w - 32 * L.u - gap * (n - 1)) / n
  for i, item in ipairs(list) do
    local x = 16 * L.u + (i - 1) * (bw + gap)
    gfx.color(withAlpha(PANEL, 0.94)); gfx.rect(x, y, bw, h, 10)
    gfx.color(withAlpha(CYAN, 0.22)); gfx.rectLine(x + 0.5, y + 0.5, bw - 1, h - 1, 10, 1)
    gfx.icon(item[2], x + bw / 2, y + h / 2, 22 * L.u, INK)
    buttons[#buttons + 1] = { action = item[1], x = x, y = y, w = bw, h = h }
  end
end

local function drawScene(w, h)
  local L = layout(w, h)
  gfx.gradient(0, 0, w, h, "#070B1A", "#0B0718")
  gfx.color(withAlpha(MAGENTA, 0.05)); gfx.circle(w * 0.78, h * 0.42, h * 0.40)
  gfx.color(withAlpha("#78A0C8", 0.05))
  local step = max(28, floor(h / 22))
  for x = 0, w, step do gfx.line(x, h * 0.55, x, h, 1) end
  for y = h * 0.55, h, step do gfx.line(0, y, w, y, 1) end

  gfx.push(0, 0)
  if shake > 0 then gfx.push((random() - 0.5) * shake * 12, (random() - 0.5) * shake * 12) end
  drawBoardFrame(L)
  drawLockedBoard(L)
  if scene == "forge" then
    drawForgePieces(L)
    drawForgePanels(L)
  else
    local scale = L.bw / WORLD_W
    drawDoorSprite(L.bx, L.by, scale)
    for _, c in ipairs(coins) do if not c.got then drawCoinSprite(c, L.bx, L.by, scale) end end
    for _, e in ipairs(enemies) do if not e.dead then drawGoomba(e, L.bx, L.by, scale) end end
    if hero then
      local blink = invuln > 0 and floor(invuln / 4) % 2 == 0
      if not blink then
        drawHeroSprite(L.bx + hero.x * scale, L.by + hero.y * scale, hero.w * scale, hero.h * scale,
                       hero.facing, hero.onGround, hero.runPhase)
      end
    end
    drawLava(L.bx, L.by, scale)
    drawClimbPanels(L)
  end
  drawHud(L)

  for _, p in ipairs(particles) do
    gfx.color(withAlpha(p.color, clamp(p.life / p.max, 0, 1)))
    gfx.rect(p.x, p.y, p.size, p.size, 1)
  end
  for _, p in ipairs(popups) do
    gfx.color(withAlpha(p.color, clamp(p.t / p.max, 0, 1)))
    gfx.text(p.text, p.x, p.y, 16 * L.u, "bold", "center", 0)
  end
  if banner.t > 0 then
    local a = clamp(banner.t * 4, 0, 1)
    gfx.color(withAlpha(INK, a)); gfx.text(banner.text, 0, L.h * 0.26, 26 * L.u, "bold", "center", L.w)
    if banner.sub ~= "" then
      gfx.color(withAlpha(CYAN, a)); gfx.text(banner.sub, 0, L.h * 0.26 + 30 * L.u, 11 * L.u, "monobold", "center", L.w)
    end
  end
  if flash > 0 then gfx.color(withAlpha("#FFFFFF", flash * 0.18)); gfx.rect(0, 0, w, h, 0) end
  if shake > 0 then gfx.pop() end
  gfx.pop()
  drawTouchBar(L)
end

local function drawTitle(w, h)
  local u = clamp(h / 720, 0.62, 1.4)
  gfx.gradient(0, 0, w, h, "#070B1A", "#0B0718")
  gfx.color(withAlpha(MAGENTA, 0.07)); gfx.circle(w * 0.78, h * 0.42, h * 0.42)
  gfx.color(withAlpha(CYAN, 0.06)); gfx.circle(w * 0.78, h * 0.42, h * 0.24)
  gfx.color(withAlpha("#78A0C8", 0.05))
  local step = max(28, floor(h / 22))
  for x = 0, w, step do gfx.line(x, h * 0.55, x, h, 1) end
  for y = h * 0.55, h, step do gfx.line(0, y, w, y, 1) end
  gfx.gradient(0, 0, w * 0.64, h, "#05070FEE", "#05070F00", true)
  gfx.poly({ 0, 0, w * 0.50, 0, w * 0.40, h, 0, h }, "#05070F88")
  gfx.poly({ 0, 0, w * 0.035, 0, w * 0.012, h, 0, h }, withAlpha(MAGENTA, 0.45))
  gfx.poly({ w * 0.045, 0, w * 0.056, 0, w * 0.028, h, w * 0.020, h }, withAlpha(CYAN, 0.30))

  local size = floor(min(w * 0.083, h * 0.120))
  local x, y, track = 52 * u, h * 0.13, floor(min(w * 0.083, h * 0.120) * 0.12)
  tracked("TETRO", x + 5, y + 4, size, "bold", track, withAlpha(MAGENTA, 0.82))
  tracked("TETRO", x - 4, y - 2, size, "bold", track, withAlpha(CYAN, 0.80))
  tracked("TETRO", x, y, size, "bold", track, INK)
  y = y + size * 0.92
  tracked("KNIGHT", x + size * 0.42 + 5, y + 4, size, "bold", track, withAlpha(MAGENTA, 0.82))
  tracked("KNIGHT", x + size * 0.42 - 4, y - 2, size, "bold", track, withAlpha(CYAN, 0.80))
  tracked("KNIGHT", x + size * 0.42, y, size, "bold", track, INK)
  gfx.color(CYAN); gfx.rect(x, y + size * 1.35, size * 2.1, 2, 1)
  gfx.color(HAZE); gfx.wrap(TR("tagline"), x, y + size * 1.52, w * 0.42, floor(16 * u), "italic", "left", 5)

  gfx.color(withAlpha(CYAN, 0.10)); chamfer(x - 10, h * 0.615, 280 * u, 60 * u, 8, withAlpha(CYAN, 0.10))
  gfx.color(CYAN); diamond(x + 8, h * 0.615 + 30 * u, 5, CYAN)
  gfx.color(INK); tracked(TR("play"), x + 24, h * 0.615 + 12 * u, 24 * u, "bold", 3)
  rects = { { x = x - 10, y = h * 0.615, w = 280 * u, h = 60 * u } }

  gfx.color(GOLD); gfx.text(TR("best_value", bestFloor, bestScore), x, h - 62 * u, floor(12 * u), "monobold")
  gfx.color(withAlpha(DIM, 0.9)); gfx.text(TR("hint_keyboard"), x, h - 42 * u, 8.5 * u, "mono")
  gfx.color(withAlpha(HAZE, 0.8)); gfx.text(TR("hint_pad"), 0, h - 42 * u, 8.5 * u, "mono", "right", w - 28 * u)
  gfx.color(withAlpha(CYAN, 0.65)); gfx.text("NEXVYN OS  //  SDK 1.16", 0, h - 24 * u, 8.5 * u, "mono", "right", w - 28 * u)

  local tx, ty, cell = w * 0.70, h * 0.44, 28 * u
  for _, b in ipairs({
    { -2, 0, "J" }, { -1, 0, "J" }, { 0, 0, "L" }, { 1, 0, "L" },
    { -2, 1, "J" }, { 0, 1, "O" }, { 1, 1, "O" }, { 0, 2, "S" }, { 1, 2, "S" },
    { -1, 2, "T" }, { -1, 3, "T" }, { 0, 3, "T" }
  }) do
    drawBlock(tx + b[1] * cell, ty + b[2] * cell, cell, COLORS[b[3]])
  end
  drawHeroSprite(tx + 0.2 * cell, ty - 26 * u, 18 * u, 26 * u, 1, false, 0)
  local d = { x = tx + 2.2 * cell, y = ty - 34 * u, w = 26 * u, h = 40 * u }
  gfx.color(withAlpha(GOLD, 0.2)); gfx.circle(d.x + d.w / 2, d.y + d.h / 2, 36 * u)
  gfx.color(GOLD); gfx.rect(d.x, d.y, d.w, d.h, 5)
  gfx.color("#FDE68A"); gfx.rect(d.x + 3, d.y + 3, d.w - 6, d.h - 6, 3)
  gfx.color("#FFF7D6"); gfx.circle(d.x + d.w / 2, d.y + d.h * 0.4, 3.5 * u)
end


-- Tetro Knight (part 4): overlays, input, app callbacks
local function drawOverlayPanel(w, h, title, accent)
  gfx.color(withAlpha("#000000", 0.58)); gfx.rect(0, 0, w, h)
  local u = clamp(h / 720, 0.62, 1.4)
  local pw, ph = min(600 * u, w - 60), min(420 * u, h - 60)
  local x, y = (w - pw) / 2, (h - ph) / 2
  gfx.shadow(x, y, pw, ph, 14, 18, 5)
  gfx.color(withAlpha(PANEL, 0.98)); gfx.rect(x, y, pw, ph, 14)
  gfx.color(withAlpha(accent or CYAN, 0.4)); gfx.rectLine(x + 0.5, y + 0.5, pw - 1, ph - 1, 14, 1)
  gfx.color(INK); tracked(title, x + 30 * u, y + 20 * u, 21 * u, "bold", 3)
  gfx.color(withAlpha(accent or CYAN, 0.4)); gfx.rect(x + 30 * u, y + 54 * u, pw - 60 * u, 1, 1)
  return x, y, pw, ph, u
end

local function drawMenu(x, y, step, size, list, u)
  rects = {}
  for i, id in ipairs(list) do
    local yy = y + (i - 1) * step
    local selected = i == sel
    local text = TR(id)
    local tw = trackedWidth(text, size, "bold", 3)
    if selected then
      gfx.color(withAlpha(CYAN, 0.13))
      chamfer(x - 22 * u, yy - 8 * u, tw + 70 * u, size + 18 * u, 6, withAlpha(CYAN, 0.13))
      diamond(x - 8 * u, yy + size * 0.52, 4.5 * u, CYAN)
    end
    gfx.color(selected and INK or DIM)
    local endX = tracked(text, x, yy, size, "bold", 3)
    if selected then gfx.color(CYAN); gfx.rect(x, yy + size + 7 * u, endX - x - 2, 2, 1) end
    rects[i] = { x = x - 26 * u, y = yy - 8 * u, w = max(tw + 80 * u, 180 * u), h = size + 18 * u }
  end
end

local function drawPause(w, h)
  local x, y, pw, ph, u = drawOverlayPanel(w, h, TR("paused"))
  gfx.color(HAZE); gfx.text(TR("score") .. "  " .. fmt(score), x + 32 * u, y + 74 * u, 13 * u, "mono")
  gfx.color(DIM); gfx.text(TR("floor") .. " " .. floorNum .. "   " .. TR("hp") .. " " .. hp .. "/" .. maxHp,
                           x + 32 * u, y + 96 * u, 11 * u, "mono")
  drawMenu(x + 62 * u, y + 150 * u, 46 * u, 21 * u, items(), u)
end

local function drawUpgrade(w, h)
  local x, y, pw, ph, u = drawOverlayPanel(w, h, TR("choose_upgrade"), LIME)
  rects = {}
  local cardH = 76 * u
  for i, u2 in ipairs(pendingUpgrades) do
    local yy = y + 70 * u + (i - 1) * (cardH + 8 * u)
    local selected = i == sel
    gfx.color(selected and withAlpha(CYAN, 0.13) or withAlpha("#0C1830", 0.75))
    gfx.rect(x + 24 * u, yy, pw - 48 * u, cardH, 10)
    if selected then
      gfx.color(CYAN); gfx.rectLine(x + 24 * u + 0.5, yy + 0.5, pw - 48 * u - 1, cardH - 1, 10, 2)
    end
    gfx.color(withAlpha(CYAN, 0.16)); gfx.circle(x + 58 * u, yy + cardH / 2, 22 * u)
    gfx.icon(u2.icon, x + 58 * u, yy + cardH / 2, 22 * u, selected and CYAN or INK)
    gfx.color(selected and INK or HAZE); gfx.text(TR(u2.name), x + 90 * u, yy + 10 * u, 14 * u, "bold")
    gfx.color(HAZE); gfx.wrap(TR(u2.desc), x + 90 * u, yy + 30 * u, pw - 150 * u, 10 * u, "sans", "left", 2)
    gfx.color(withAlpha(DIM, 0.9)); gfx.text(tostring(i), 0, yy + cardH / 2 - 8 * u, 13 * u, "monobold", "right", x + pw - 36 * u)
    rects[i] = { x = x + 24 * u, y = yy, w = pw - 48 * u, h = cardH }
  end
end

local function drawOver(w, h)
  local x, y, pw, ph, u = drawOverlayPanel(w, h, TR("game_over"), RED)
  gfx.color(HAZE); gfx.text(TR("reason_" .. reason), x + 32 * u, y + 66 * u, 11 * u, "sans")
  gfx.color(HAZE); gfx.text(TR("score"), x + 32 * u, y + 96 * u, 11 * u, "monobold")
  gfx.color(INK); gfx.text(fmt(score), x + 30 * u, y + 112 * u, 36 * u, "bold")
  gfx.color(HAZE); gfx.text(TR("floor") .. "  " .. floorNum, x + 32 * u, y + 166 * u, 12 * u, "monobold")
  gfx.text(TR("best_value", bestFloor, bestScore), x + 32 * u, y + 188 * u, 12 * u, "monobold")
  if newBest then
    gfx.color(LIME); chamfer(x + 32 * u, y + 220 * u, 152 * u, 28 * u, 6, withAlpha(LIME, 0.16))
    gfx.text(TR("new_record"), x + 48 * u, y + 227 * u, 11 * u, "monobold")
  end
  drawMenu(x + pw * 0.56, y + 120 * u, 48 * u, 22 * u, items(), u)
end

local function inRect(r, x, y)
  return r and x >= r.x and x <= r.x + r.w and y >= r.y and y <= r.y + r.h
end

local function pressPad(name)
  if state == "title" then
    if name == "a" or name == "plus" then startGame() end
    return
  end
  if state == "upgrade" then
    if name == "left" or name == "up" then sel = max(1, sel - 1); uiMove()
    elseif name == "right" or name == "down" then sel = min(#pendingUpgrades, sel + 1); uiMove()
    elseif name == "a" or name == "plus" then applyUpgrade(sel) end
    return
  end
  if state == "forge" then
    if name == "a" or name == "up" then rotateForge(1)
    elseif name == "b" then rotateForge(-1)
    elseif name == "x" then holdPiece()
    elseif name == "y" then hardDrop()
    elseif name == "plus" then pauseGame() end
    return
  end
  if state == "climb" then
    if name == "a" or name == "up" then jumpBuffer = 8
    elseif name == "plus" then pauseGame() end
    return
  end
  local list = items()
  if #list == 0 then return end
  if name == "up" or name == "left" then moveSel(-1)
  elseif name == "down" or name == "right" then moveSel(1)
  elseif name == "a" then activate(list[sel])
  elseif name == "b" or name == "back" then backAction()
  elseif name == "plus" and state == "pause" then pauseGame() end
end

local function pressKey(key)
  if state == "title" then
    if key == "enter" or key == "space" or key == "a" then startGame() end
    return
  end
  if state == "forge" then
    if key == "up" or key == "x" then rotateForge(1)
    elseif key == "z" then rotateForge(-1)
    elseif key == "space" then hardDrop()
    elseif key == "c" or key == "shift" then holdPiece()
    elseif key == "enter" then startClimb()
    elseif key == "p" or key == "escape" then pauseGame() end
    return
  end
  if state == "climb" then
    if key == "up" or key == "space" or key == "w" then jumpBuffer = 8
    elseif key == "p" or key == "escape" then pauseGame() end
    return
  end
  if state == "upgrade" then
    if key == "1" or key == "2" or key == "3" then applyUpgrade(tonumber(key))
    elseif key == "left" or key == "up" or key == "a" then sel = max(1, sel - 1); uiMove()
    elseif key == "right" or key == "down" or key == "d" then sel = min(#pendingUpgrades, sel + 1); uiMove()
    elseif key == "enter" then applyUpgrade(sel) end
    return
  end
  local list = items()
  if #list == 0 then return end
  if key == "up" or key == "left" or key == "w" then moveSel(-1)
  elseif key == "down" or key == "right" or key == "s" then moveSel(1)
  elseif key == "enter" or key == "space" or key == "a" then activate(list[sel])
  elseif key == "escape" or key == "backspace" or key == "p" then backAction() end
end

local function onDown(x, y)
  if state == "title" then
    if inRect(rects[1], x, y) then startGame() end
    return
  end
  if state == "upgrade" then
    for i, r in ipairs(rects) do
      if inRect(r, x, y) then applyUpgrade(i); return end
    end
    return
  end
  if state == "pause" or state == "over" then
    local list = items()
    for i, r in ipairs(rects) do
      if inRect(r, x, y) then sel = i; activate(list[i]); return end
    end
    return
  end
  if inRect(pauseRect, x, y) then pauseGame(); return end
  for _, b in ipairs(buttons) do
    if inRect(b, x, y) then
      if b.action == "left" then btnHeld.left = true
      elseif b.action == "right" then btnHeld.right = true
      elseif b.action == "jump" then jumpBuffer = 8
      elseif b.action == "rotate" then rotateForge(1)
      elseif b.action == "drop" then hardDrop()
      elseif b.action == "hold" then holdPiece()
      elseif b.action == "climb" then startClimb() end
      return
    end
  end
end

local function onUp() btnHeld.left, btnHeld.right = nil, nil end

function app.load()
  math.randomseed((sys.epoch() % 100000) + 1)
  bestFloor = tonumber(store.get("best_floor", 0)) or 0
  bestScore = tonumber(store.get("best_score", 0)) or 0
  cfg.music = store.get("music", true) ~= false
  cfg.sfx = store.get("sfx", true) ~= false
  cfg.rumble = store.get("rumble", true) ~= false
  mods = defaultMods()
  board = emptyBoard()
  queue = {}
  refillQueue()
  startMusic()
  print("tetroknight ready")
end

function app.update(dt)
  dt = clamp(dt or 0, 0, 0.05)
  tGlobal = tGlobal + dt
  touchMode = input.touch()
  if state == "forge" then updateForge(dt)
  elseif state == "climb" then updateClimb(dt) end
  for i = #particles, 1, -1 do
    local p = particles[i]
    p.life = p.life - dt
    if p.life <= 0 then table.remove(particles, i)
    else p.x = p.x + p.vx * dt; p.y = p.y + p.vy * dt; p.vy = p.vy + 380 * dt end
  end
  for i = #popups, 1, -1 do
    local p = popups[i]
    p.t = p.t - dt; p.y = p.y - 26 * dt
    if p.t <= 0 then table.remove(popups, i) end
  end
  if banner.t > 0 then banner.t = banner.t - dt end
  if shake > 0 then shake = max(0, shake - dt * 3.2) end
  if flash > 0 then flash = max(0, flash - dt * 2.4) end
  return true
end

function app.draw(w, h)
  W, H = w, h
  touchMode = input.touch()
  if state == "title" then
    drawTitle(w, h)
  else
    drawScene(w, h)
    if state == "pause" then drawPause(w, h)
    elseif state == "upgrade" then drawUpgrade(w, h)
    elseif state == "over" then drawOver(w, h) end
  end
end

function app.event(e)
  if e.type == "paddown" and e.pad then
    pressPad(e.pad)
  elseif e.type == "keydown" and e.key then
    local fresh = not keysDown[e.key]
    keysDown[e.key] = true
    if fresh then pressKey(e.key) end
  elseif e.type == "keyup" and e.key then
    keysDown[e.key] = nil
  elseif e.type == "mousedown" then
    onDown(e.x or 0, e.y or 0)
  elseif e.type == "mouseup" then
    onUp()
  end
end

function app.suspend() if state == "forge" or state == "climb" then pauseGame() end end
function app.focus(focused) if not focused and (state == "forge" or state == "climb") then pauseGame() end end

return app
