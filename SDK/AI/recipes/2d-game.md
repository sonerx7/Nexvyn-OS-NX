# Build a 2D game with Lua

Build a 20-second target game. Click or tap the moving square, or press A / Enter while it is near the center. The title, pause and results screens all expose an action for controller, keyboard and pointer. Keep the best score across sessions.

## Create the bundle

Run these commands from the folder containing `SDK/`. Use a new project directory and replace the example ID with one you own.

```text
python SDK/Tools/nxv/nxv.py create "Amber Chase" --id com.example.amberchase --profile game --runtime lua --dir work/amber-chase
```

Keep the generated manifest, icon and eight locale files. In `app.json`, use `"type": "game"`, `"category": "games"`, `"runtime": "lua"`, `"main": "main.lua"`, `"gamepad": true`, `"minSdk": "1.12"` and `"targetSdk": "1.16"`. Remove the generated `targetNative` field. Set a minimum content size of 480 × 320. This game needs no permissions and uses a generated tone.

## Implement the playable round

Replace `main.lua` with the following. The normalized target position and timer depend on elapsed seconds. Buttons and targets share their bounds with hit testing. A pointer action requires press and release inside the same control. The OS sends cancelled releases with `e.cancel`; focus loss and suspension also clear pending actions and captures.

```lua
local app = {}
local state, x, remaining, score, best = "title", 0, 20, 0, 0
local focused, suspended, armed = true, false, false
local capture, pointer_action

local function save()
    store.set("best", best)
end

local function pause()
    if state == "play" then state = "paused" end
    capture, pointer_action, armed = nil, nil, false
    audio.stopAll()
    save()
end

local function start()
    state, x, remaining, score = "play", 0, 20, 0
end

local function bounds(w, h)
    local size = math.min(56, w / 8, h / 5)
    return {16, h - 62, 176, 46},
           {16 + x * math.max(0, w - 32 - size), h * 0.47, size, size}
end

local function contains(rect, x0, y0)
    return x0 >= rect[1] and x0 < rect[1] + rect[3]
       and y0 >= rect[2] and y0 < rect[2] + rect[4]
end

function app.load()
    best = tonumber(store.get("best", 0)) or 0
end

function app.update(dt)
    if not focused or suspended then return end
    local confirm = input.pressed("a") or input.key("enter")
    local toggle = input.pressed("plus") or input.key("escape")
    if not armed then
        armed = not (confirm or toggle or input.down("a") or input.down("plus"))
        return
    end
    local action = pointer_action
    pointer_action = nil

    if state == "title" or state == "results" then
        if confirm or action == "button" then start() end
        return
    end
    if state == "paused" then
        if confirm or toggle or action == "button" then state = "play" end
        return
    end
    if toggle or action == "button" then pause(); return end

    if action == "target" or (confirm and math.abs(x - 0.5) < 0.13) then
        score = score + 1
        best = math.max(best, score)
        audio.tone(660, 0.07, 0.3, "triangle")
    end
    local step = math.min(math.max(dt, 0), 0.05)
    remaining = math.max(0, remaining - step)
    x = (x + step * 0.25) % 1
    if remaining == 0 then
        state = "results"
        capture = nil
        save()
    end
end

function app.draw(w, h)
    local button, target = bounds(w, h)
    local label = ({title = "start", play = "pause", paused = "resume", results = "retry"})[state]
    gfx.clear("#101D35")
    gfx.color("#F8EDD4")
    gfx.text(TR("title"), 16, 16, 24, "bold", "left", w - 32)
    gfx.text(TR("score", tostring(score), tostring(best)), 16, 52, 16, "sans", "left", w - 32)
    gfx.text(TR("time", tostring(math.ceil(remaining))), 16, 80, 16, "sans", "left", w - 32)
    if state == "play" then
        gfx.text(TR("hint"), 16, 108, 16, "sans", "left", w - 32)
        gfx.color("#F4B85D")
        gfx.rect(table.unpack(target))
    elseif state == "paused" or state == "results" then
        gfx.text(TR(state), 16, 108, 20, "bold", "left", w - 32)
    end
    gfx.color("#334C72")
    gfx.rect(table.unpack(button))
    gfx.color("#F8EDD4")
    gfx.text(TR(label), button[1], button[2] + 10, 16, "bold", "center", button[3])
end

function app.event(e)
    if not focused or suspended or not armed or e.button ~= "left" then return end
    local w, h = gfx.size()
    local button, target = bounds(w, h)
    if e.type == "mousedown" then
        capture = nil
        if contains(button, e.x, e.y) then capture = "button"
        elseif state == "play" and contains(target, e.x, e.y) then capture = "target" end
    elseif e.type == "mouseup" then
        if not e.cancel then
            if capture == "button" and contains(button, e.x, e.y) then pointer_action = "button"
            elseif capture == "target" and state == "play" and contains(target, e.x, e.y) then
                pointer_action = "target"
            end
        end
        capture = nil
    end
end

function app.focus(active)
    focused = active
    if not active then pause() end
end
function app.suspend() suspended = true; pause() end
function app.resume() suspended, armed = false, false end
function app.close() audio.stopAll(); save() end

return app
```

The clock above advances only during play and caps each update at 50 ms, so a long stall cannot consume the round. If you add a music file, start it with `audio.music("data/loop.ogg")`, call `audio.musicPause(true)` on pause and `audio.musicPause(false)` after a deliberate resume, and call `audio.musicStop()` on close. Short effects and music have separate controls.

## Localize, check and package

Put these keys in each of `lang/en.json`, `tr.json`, `de.json`, `es.json`, `fr.json`, `ja.json`, `ko.json` and `zh.json`. Translate the values while keeping identical placeholder identities and counts.

```json
{
  "title": "Amber Chase",
  "score": "Score {0} · Best {1}",
  "time": "Time {0} s",
  "hint": "Tap the square or press A / Enter near the center.",
  "start": "Start",
  "pause": "Pause",
  "paused": "Paused",
  "resume": "Resume",
  "results": "Round complete",
  "retry": "Play again"
}
```

Replace the placeholder icon. Then run from the folder containing `SDK/`. Create the output directory first and keep the archive outside the source bundle.

```text
python SDK/Tools/nxv/nxv.py check work/amber-chase
python SDK/Tools/nxv/nxv_i18n.py --check work/amber-chase
python SDK/Tools/nxv/nxv.py pack work/amber-chase -o work/amber-chase.nxvapp
```

Run the bundle in Studio or install the archive on a compatible Nexvyn OS device. The standalone checker covers bundle structure and locale data. A checker message saying Lua validation was skipped means the host tool did not execute the callbacks.

- Verify A, Enter, mouse and touch during the title, play, pause and results screens. Release a capture outside the control and lose focus during a press. Neither action should score.
- Suspend during play. Check that the timer and audio stop and that resume waits for a fresh action. Reopen after beating the high score.
- Resize to the minimum supported window and inspect long translations and CJK text. Check that the square and pause button can still be hit at their drawn positions.
- Measure frame time on the target device if you are aiming for 60 fps. Use 16.7 ms per frame as the budget.

The [minimal game sample](../golden/game-2d/main.lua) shows the original moving-target mechanic. The [recorded sample checks](../golden/RESULTS.md) apply to that sample. Use the [SDK reference](../../Reference/SDK.md) for the lifecycle, drawing, input and audio signatures.
