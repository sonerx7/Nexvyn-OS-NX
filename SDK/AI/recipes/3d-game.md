# Build a 3D game

Two paths. Pick one before you create anything.

| Path | Use it when | Runtime | Needs |
|---|---|---|---|
| A. Lua `g3d` (default) | Meshes and `.glb` / `.fbx` models, lights, shadows, bloom, a game loop in script. | Lua, game profile 128 MB | Only the script SDK |
| B. Native C/C++ | Your own GL or Vulkan renderer, native dependencies, or baked NexGFX scenes. | Native `.nxvmod` | devkitPro and the native kit |

Start with Path A. It already gives a PBR renderer (NexGFX) and falls back to a basic renderer by itself. Choose
Path B only when you need something Path A cannot do.

Conventions: run script commands from `<repo>` (the folder that contains `SDK/`). Run native commands from `<kit>`,
which means `SDK/Languages/c/native-kit`. `<project>` is an absolute project path and `<name>` its project name.
Create into an absent destination. Signatures: `SDK/Reference/SDK.md` (section 8b, *3D*, *3D models*, *Modern
rendering*) for scripts; the headers in `<kit>/sdk/native/include/nexvyn/` for native.

---

## Path A: Lua g3d with the PBR renderer

### A1. Create the bundle

```text
python SDK/Tools/nxv/nxv.py create "Orb Run" --id com.example.orbrun --profile game --runtime lua --dir work/orb-run
```

Keep the generated icon and the eight locale files. In `app.json` set `"type": "game"`, `"category": "games"`,
`"runtime": "lua"`, `"main": "main.lua"`, `"gamepad": true`, `"minSdk": "1.12"`, `"targetSdk": "1.16"` and remove the
generated `targetNative` field. The PBR renderer needs `minSdk` 1.9 or newer, so 1.12 is enough. Use a resizable
window that can open full screen:

```json
"window": {"width": 1280, "height": 720, "minWidth": 640, "minHeight": 360, "resizable": true}
```

No permissions are needed.

### A2. Write main.lua

A small playable scene: steer a glowing ball, collect orbs before the timer ends. It shows the PBR setup with the
required fallback, one light that follows the player, shadows, post effects, keyboard, controller and touch input,
a tone, a saved best score, and pause on focus loss and suspend. Paste it as `main.lua`.

```lua
-- Orb Run: collect glowing orbs before the timer ends (SDK 1.9 pbr renderer, falls back to "basic").
local app = {}
local ARENA, ROUND, ORBS = 9, 45, 5
local active = "basic"                    -- the renderer frames use: "pbr", or "basic" when the GPU has no OpenGL ES 3
local ground, orb, body, lamp
local orbs, held = {}, {}
local p = {x = 0, z = 0, vx = 0, vz = 0}
local state, score, best, remaining, t = "title", 0, 0, ROUND, 0
local focused, suspended, armed, tap, debug = true, false, false, false, false
local touch = {on = false, x = 0, y = 0}
local W, H = 1280, 720

local function setup()
  active = g3d.renderer("pbr")            -- build the shaders here, in app.load (about half a second)
  local caps = g3d.caps()                 -- what this device offers
  g3d.shadows({enabled = caps.shadows, quality = "medium", distance = 24})
  g3d.postfx({exposure = 1.0, tonemap = "aces", bloom = 0.08, msaa = 0, hdr = caps.hdr})
  g3d.environment({sky = "#3A4E66", ground = "#2B241E", intensity = 0.8, sun = 2.0})
  ground = g3d.mesh("plane", ARENA * 2 + 2, ARENA * 2 + 2, 4)
  ground:setColor("#5E574C")
  g3d.material(ground, {metallic = 0, roughness = 0.9})
  orb = g3d.mesh("sphere", 0.3, 16, 10)
  orb:setColor("#FFB24A")
  g3d.material(orb, {emissive = "#FFB24A", emissiveStrength = 6, roughness = 0.3})   -- above 1 glows into the bloom
  body = g3d.mesh("sphere", 0.45, 24, 16)
  body:setColor("#4FD1C5")
  g3d.material(body, {metallic = 0.5, roughness = 0.35})
  lamp = g3d.addLight({type = "point", x = 0, y = 2, z = 0, color = "#FFE2B0", intensity = 8, range = 9})
end

local function place(o)
  o.x, o.z = (math.random() * 2 - 1) * (ARENA - 1), (math.random() * 2 - 1) * (ARENA - 1)
  o.phase = math.random() * 6.28
end

local function start()
  state, score, remaining = "play", 0, ROUND
  p.x, p.z, p.vx, p.vz = 0, 0, 0, 0
  for _, o in ipairs(orbs) do place(o) end
end

local function pause()
  if state == "play" then state = "paused" end
  touch.on, armed, held = false, false, {}
  audio.stopAll()
  store.save()
end

local function axis()                     -- movement relative to the camera: up on screen is -z
  local x, y = input.stick("left")
  y = -y                                  -- the stick reports up as positive
  if held.left or held.a or input.down("left") then x = -1 end
  if held.right or held.d or input.down("right") then x = 1 end
  if held.up or held.w or input.down("up") then y = -1 end
  if held.down or held.s or input.down("down") then y = 1 end
  if touch.on then                        -- touch: walk towards the finger
    local dx, dy = touch.x - W / 2, touch.y - H / 2
    local len = math.sqrt(dx * dx + dy * dy)
    if len > 24 then x, y = dx / len, dy / len end
  end
  local len = math.sqrt(x * x + y * y)
  if len > 1 then x, y = x / len, y / len end
  return x, y
end

function app.load(arg)
  best = tonumber(store.get("best", 0)) or 0
  setup()
  for i = 1, ORBS do orbs[i] = {}; place(orbs[i]) end
end

function app.update(dt)
  dt = math.min(dt, 1 / 20)               -- a long frame must not skip through the game
  t = t + dt
  if not focused or suspended then return end
  local confirm = input.pressed("a") or input.key("enter") or input.key("space")
  local toggle = input.pressed("plus") or input.key("escape")
  if not armed then                       -- wait until the buttons that caused a pause are released
    armed = not (confirm or toggle or input.down("a") or input.down("plus"))
    return
  end
  local clicked = tap
  tap = false
  if state ~= "play" then
    if confirm or clicked or (state == "paused" and toggle) then
      if state == "paused" then state = "play" else start() end
    end
    return
  end
  if toggle then pause(); return end
  remaining = remaining - dt
  if remaining <= 0 then
    state = "over"
    if score > best then best = score; store.set("best", best); store.save() end
    return
  end
  local mx, my = axis()
  local k = math.min(1, dt * 10)          -- ease the velocity
  p.vx = p.vx + (mx * 6 - p.vx) * k
  p.vz = p.vz + (my * 6 - p.vz) * k
  p.x = math.max(-ARENA, math.min(ARENA, p.x + p.vx * dt))
  p.z = math.max(-ARENA, math.min(ARENA, p.z + p.vz * dt))
  g3d.updateLight(lamp, {x = p.x, z = p.z})   -- only the given fields change
  for _, o in ipairs(orbs) do
    if (o.x - p.x) ^ 2 + (o.z - p.z) ^ 2 < 0.6 then
      score = score + 1
      remaining = math.min(ROUND, remaining + 1)
      audio.tone(520 + (score % 5) * 70, 0.12, 0.25, "triangle")
      sys.vibrate(0.2, 30)
      place(o)
    end
  end
end

function app.draw(w, h)
  W, H = w, h
  gfx.clear("#0E151B")
  g3d.begin(0, 0, w, h, 50, 0.1, 60)      -- viewport x, y, w, h, fov, near, far
  if state == "title" then
    local a = t * 0.2
    g3d.camera(math.sin(a) * 14, 7, math.cos(a) * 14, 0, 0, 0)
  else
    g3d.camera(p.x, 10, p.z + 9, p.x, 0, p.z)
  end
  g3d.light(-0.6, 0.8, -0.35, 0.3, "#FFE9CC")   -- the sun: direction to it, ambient, color
  g3d.fog("#0E151B", 20, 50)
  g3d.draw(ground, 0, 0, 0)
  local flags = active == "pbr" and "" or "unlit"   -- on "basic" the glowing parts are drawn unlit
  for _, o in ipairs(orbs) do
    g3d.draw(orb, o.x, 0.6 + math.sin(t * 2 + o.phase) * 0.1, o.z, 0, t, 0, 1, 1, 1, nil, flags)
  end
  g3d.draw(body, p.x, 0.45, p.z)
  local tris = g3d.finish()               -- renders everything; returns the triangle count
  gfx.color("#F8EDD4")
  gfx.text(TR("score", score, best), 16, 16, 20, "bold", "left", w - 32)
  gfx.text(TR("time", math.ceil(remaining)), 16, 44, 16, "sans", "left", w - 32)
  if state ~= "play" then
    gfx.rect(0, 0, w, h, 0, "#0E151BAA")
    gfx.color("#FFFFFF")
    gfx.text(TR(state), 0, h * 0.4, 40, "bold", "center", w)
    gfx.text(TR("hint"), 0, h * 0.4 + 56, 18, "sans", "center", w)
  end
  if debug then
    gfx.color("#FFFFFF99")
    gfx.text(TR("debug", active, tris, math.floor(sys.fps() + 0.5)), 16, h - 28, 12, "mono", "left", w - 32)
  end
end

function app.event(e)
  if e.type == "keydown" and e.key then
    held[e.key] = true
    if e.key == "f3" then debug = not debug end
  elseif e.type == "keyup" and e.key then
    held[e.key] = nil
  elseif e.type == "mousedown" and e.button == "left" then
    if state == "play" then touch.on, touch.x, touch.y = true, e.x, e.y end
  elseif e.type == "mousemove" and touch.on then
    touch.x, touch.y = e.x, e.y
  elseif e.type == "mouseup" then
    touch.on = false
    if not e.cancel and state ~= "play" then tap = true end   -- a cancelled release is never a click
  end
end

function app.focus(f) focused = f; if not f then pause() end end
function app.suspend() suspended = true; pause() end
function app.resume() suspended, armed = false, false end
function app.close() audio.stopAll(); store.save(); return true end

return app
```

Notes on the code:

- `g3d.renderer("pbr")` returns `"basic"` when the GPU path is off or has no OpenGL ES 3. The same calls still draw;
  lights, shadows and post effects are simply not shown. Never assume `"pbr"`.
- Renderer settings (`shadows`, `postfx`, `environment`, lights) belong to the app and stay until changed. Set them
  once in `app.load`.
- Meshes upload to the GPU once. Create them in `app.load`. Do not create tables, meshes or images in `update` or
  `draw` loops.
- Right-handed coordinates: x right, y up, z towards the viewer. Angles are radians.

### A3. Use a model instead of the ball (optional)

Put an exported `.glb` (glTF binary, +Y up, meters, textures embedded, a few thousand triangles per character, named
clips) in the bundle as `models/hero.glb`. Load it in the background and keep the primitive until it arrives:

```lua
local hero
-- in app.load:
g3d.loadModel("bundle:/models/hero.glb", 1.7, function(m, err)   -- size 1.7: largest side, standing on y = 0
  if m then hero = m; hero:play("Idle") else print("model failed: " .. tostring(err)) end
end)
-- in app.update(dt):  if hero then hero:update(dt) end
-- in app.draw, instead of drawing body:
--   if hero then g3d.draw(hero, p.x, 0, p.z, 0, math.atan(p.vx, p.vz), 0)   -- a model faces +Z at yaw 0
--   else g3d.draw(body, p.x, 0.45, p.z) end
-- change clips only when the state changes:  hero:play("Run", {loop = true, fade = 0.2})
```

`model:info()` lists the clip names, size and triangle count. Repeated props use `g3d.drawInstanced(mesh, transforms)`
(7 numbers per copy: `x, y, z, rx, ry, rz, scale`). Collision (`phys.*`) and pathfinding (`nav.*`) exist from SDK 1.15:
see `SDK/Reference/SDK.md` sections 8e and 8f. The full lit-courtyard game with a model, instancing and several
lights: `SDK/Guides/PBR_GAME_RECIPE.md`. Export rules and budgets: `SDK/Guides/MAKE_A_GAME.md`.

### A4. Localize, check, package

Put these keys in `lang/en.json` and in the other seven files (`tr`, `de`, `es`, `fr`, `ja`, `ko`, `zh`). Translate the
values; keep identical `{0}` placeholders.

```json
{
  "title": "Orb Run",
  "paused": "Paused",
  "over": "Time is up",
  "score": "Orbs {0} - Best {1}",
  "time": "Time {0} s",
  "hint": "Press A, Enter or tap. Move with the stick, WASD, arrows or by touching.",
  "debug": "{0} renderer, {1} triangles, {2} fps"
}
```

Replace the placeholder icon. Then, from `<repo>`:

```text
python SDK/Tools/nxv/nxv.py check work/orb-run
python SDK/Tools/nxv/nxv_i18n.py --check work/orb-run
python SDK/Tools/nxv/nxv.py pack work/orb-run -o work/orb-run.nxvapp
```

The standalone checker covers bundle structure and locale data. A message saying Lua validation was skipped means the
host tool did not run the callbacks.

---

## Path B: native C/C++

### B1. Pick the graphics API

| API | Template | Header | Notes |
|---|---|---|---|
| OpenGL core 4.3 / ES 3.2 | `game` (window ABI, glad, fixed-step loop, resize, focus, suspend, quad batch, actions) | `nexvyn/nexvyn_native.h`, `<glad/glad.h>` | Default. Load GL with `nxn_display_proc`. |
| OpenGL through SDL2 | `gl` (SDL2 + GLES2 spinning triangle) | SDL2 | Needs the kit SDL2. The golden `SDK/Samples/c/golden/native-game3d/` adapts this template to the display ABI. |
| Vulkan | `vulkan` (instance probe) | `nexvyn/nxn_vk.h` | Only when `nxn_vk_available()`. Always keep GL as the fallback. |
| NexGFX native (PBR scenes) | any GL template | `nexvyn/nexgfx_native.h` | Needs baked `.nxsc` / `.nxtx` files and `NXN_CAP_NEXGFX`. |

NexGFX limit: the baking tool `nxv_asset` belongs to the Nexvyn OS source checkout, not to this kit. With only the
public SDK you cannot produce scene files; use Path A (it loads `.glb` directly) or your own renderer, unless you
already have baked files.

### B2. Create and build

```text
python tools/nxv_native new mygame3d --template game --dir <work>
python tools/nxv_native build <project>
python tools/nxv_native check-win <project>/build/mygame3d.nxvmod
python tools/nxv_native check-design <project>
python tools/nxv_native package <project>
```

Run these from `<kit>`. The `game` template needs devkitPro and its `switch-glad` package (`libglad.a`). `build` runs
the load check (`check-win`): every import must be offered by Nexvyn OS. Require a successful exit and the checked
`.nxvmod` line; never accept an old binary after a failed build. In `app.json` the template sets `"mode":
"fullscreen"`; use `"window"` for a window. The user can switch while the app runs.

### B3. The frame loop (OpenGL)

Copy this as `src/main.cpp`, or keep the template's `main.cpp` and replace `update()` and `render()`. Rules it
follows: all GL calls and `nxn_display_*` on the thread that opened the display; resize is applied between frames
and a `Busy` answer keeps the old surface and retries on a later frame; focus loss and suspend cancel input and
pause; the loop never spins (the swap paces it).

```cpp
#include <glad/glad.h>
#include <math.h>
#include <nexvyn/nexvyn_native.h>

static nxn_display* g_disp;
static uint32_t g_w = 1280, g_h = 720, g_pend_w, g_pend_h;
static nxn_input_state g_in = NXN_STRUCT_INIT(nxn_input_state);
static bool g_paused;

static GLuint make_program(const char* vs, const char* fs) {      // returns 0 on failure, leaks nothing
    GLuint v = glCreateShader(GL_VERTEX_SHADER), f = glCreateShader(GL_FRAGMENT_SHADER), prog = 0;
    glShaderSource(v, 1, &vs, nullptr); glCompileShader(v);
    glShaderSource(f, 1, &fs, nullptr); glCompileShader(f);
    GLint okv = 0, okf = 0, okp = 0;
    glGetShaderiv(v, GL_COMPILE_STATUS, &okv); glGetShaderiv(f, GL_COMPILE_STATUS, &okf);
    if (okv && okf) {
        prog = glCreateProgram(); glAttachShader(prog, v); glAttachShader(prog, f); glLinkProgram(prog);
        glGetProgramiv(prog, GL_LINK_STATUS, &okp);
        if (!okp) { glDeleteProgram(prog); prog = 0; }
    }
    glDeleteShader(v); glDeleteShader(f);
    return prog;
}

static void update(float dt) { (void)dt; /* game rules only: no GL, no waiting */ }
static void render() {
    glViewport(0, 0, (GLsizei)g_w, (GLsizei)g_h);
    glEnable(GL_DEPTH_TEST);
    glClearColor(0.05f, 0.06f, 0.09f, 1.f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    /* draw the scene: the golden SDK/Samples/c/golden/native-game3d/src/main.cpp shows a shader, a VAO and a draw call */
}

static int app_main(int, char**) {
    if (nxn_display_open(NULL, &g_disp) != NXN_OK) {              // GL core 4.3 by default
        nxn_request_return(NXN_RETURN_ERROR, 1, nxn_tr("error.opengl"));
        return 1;
    }
    if (!gladLoadGLLoader((GLADloadproc)nxn_display_proc)) { nxn_display_close(g_disp); return 2; }
    nxn_display_size(g_disp, &g_w, &g_h);

    const float step = 1.f / 120.f;                                // fixed update, free render rate
    float acc = 0;
    uint64_t last = nxn_time_ns();
    while (!nxn_should_quit()) {
        nxn_event ev = NXN_STRUCT_INIT(nxn_event);
        while (nxn_event_poll(&ev) > 0) {
            if (ev.type == NXN_EVENT_RESIZE) { g_pend_w = ev.width; g_pend_h = ev.height; }
            else if (ev.type == NXN_EVENT_FOCUS && !ev.focused) g_paused = true;
            else if (ev.type == NXN_EVENT_SUSPEND) { g_paused = true; nxn_sfx_stop_all(); /* save here */ }
            else if (ev.type == NXN_EVENT_RESUME) g_paused = true;   // resume only on a deliberate action
            ev = NXN_STRUCT_INIT(nxn_event);                          // reset .size before EVERY poll
        }
        if (g_pend_w && g_pend_h) {
            nxn_result r = nxn_display_resize(g_disp, g_pend_w, g_pend_h);
            if (r == NXN_OK) { nxn_display_size(g_disp, &g_w, &g_h); g_pend_w = g_pend_h = 0; }
            else if (r != NXN_ERR_BUSY) { nxn_log(NXN_LOG_WARN, "resize failed: %d", (int)r); g_pend_w = g_pend_h = 0; }
            // NXN_ERR_BUSY: keep the old surface and viewport, try again next frame. Never wait in a loop here.
        }
        nxn_input_poll(&g_in);                                        // once per frame
        if (g_in.pressed & NXN_BTN_PLUS) g_paused = !g_paused;
        uint64_t now = nxn_time_ns();
        float dt = (float)((now - last) / 1e9);
        last = now;
        if (dt > 0.1f) dt = 0.1f;                                     // after a stall do not run a burst of steps
        if (!g_paused) for (acc += dt; acc >= step; acc -= step) update(step);
        render();
        nxn_display_swap(g_disp);                                     // paced by the display
    }
    nxn_display_close(g_disp);
    return 0;
}

int main(int argc, char** argv) { return nxn_run(argc, argv, app_main, NULL); }
```

`nxn_run` and the symbols above come from `<nexvyn/nexvyn_native.h>`, which includes `nxn_app.h`, `nxn_display.h`,
`nxn_event.h`, `nxn_input.h`, `nxn_audio.h`, `nxn_sys.h` and `nxn_ui.h` (`nxn_tr`). For GLES request it in the
display params (`nxn_display_params.api = NXN_GFX_GLES`) and use `#version 300 es` shaders. Shared GL contexts and
GL on worker threads are unsupported. Workers can prepare data; only the display thread uploads it.

### B4. Input

- Poll once per frame on the loop thread: `nxn_input_poll(&state)` gives `buttons` (held), `pressed`, `released` (edges
  since the previous poll), `lx ly rx ry` (y up) and `touch_count`. Read fingers with `nxn_input_touch(i, &t)` for
  `i < touch_count` and track them by `t.id`, never by index.
- Keyboard: `nxn_input_key_held(hid_usage)` (HID usage: Enter = 40, Escape = 41, `a` = 4).
- Confirm and cancel follow the user's mapping: test `NXN_ACT_CONFIRM` / `NXN_ACT_CANCEL` in `state.actions_pressed`,
  not a fixed A and B.
- Test held, pressed, released and cancellation separately. Focus loss, suspend and a disconnect cancel the action;
  a cancellation must never become a click. After a resume wait until every button and finger is up before arming
  again (the golden `window.h` shows the pattern).
- Mouse look and several pads (`NXN_CAP_INPUT_ROUTER`): `nxn_input_relative_mouse`, `nxn_input_mouse_delta`,
  `nxn_input_pad_poll`.
- Mouse-and-keyboard style games can read one stream through `nxn_port_input.h` (see the emulator recipe).

### B5. NexGFX native (optional)

Only with baked scene files and `NXN_CAP_NEXGFX` (OpenGL 4.3 core). Add the renderer source to the build and call the
`ngfx_*` API on the GL thread. In `CMakeLists.txt` (the `scenes` example shows the same lines):

```cmake
set(NEXGFX_SRC ${NEXVYN_KIT}/nexgfx/nexgfx_native.cpp)
nexvyn_add_windowed(mygame3d_win NAME mygame3d SOURCES src/main.cpp ${NEXGFX_SRC} LINK ${GLAD_LIB})
target_include_directories(mygame3d_win_objects PRIVATE ${NEXVYN_KIT}/nexgfx "$ENV{DEVKITPRO}/portlibs/switch/include")
```

```cpp
#include <nexvyn/nexgfx_native.h>

nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
ngfx_device* dev = nullptr;
if (nxn_caps_get(&caps) != NXN_OK || !(caps.features & NXN_CAP_NEXGFX) || ngfx_device_create(NULL, &dev) != NGFX_OK) {
    /* fall back to your own GL renderer; ngfx_native_error() has the reason */
}
uint32_t done = 0, total = 0;
while (ngfx_device_prepare(dev, &done, &total) == 0) { /* one shader program per call: show a progress bar */ }

char sc[512], tx[512];
nxn_fs_path(NXN_DIR_BUNDLE, "data/level.nxsc", sc, sizeof sc);
nxn_fs_path(NXN_DIR_BUNDLE, "data/level.nxtx", tx, sizeof tx);
ngfx_scene_desc sd = {sizeof sd, sc, tx, 0, 0};
ngfx_scene scene = 0;
ngfx_scene_load(dev, &sd, &scene);                           // a worker thread reads the files

/* every frame, on the GL thread */
ngfx_scene_status st = {sizeof st};
ngfx_scene_step(dev, scene, 2000000 /* ns of uploads this frame */, &st);   // st.failed, st.progress, st.ready
if (st.geometry_ready) {
    ngfx_view view = {sizeof view, {0.f, 2.f, 8.f}, 0.f, 0.f, 60.f, g_w, g_h, 1.f, NGFX_VIEW_SHADOWS, 0.f, 0};
    ngfx_frame_stats fs = {sizeof fs};
    ngfx_render(dev, scene, &view, &fs);                     // into the window (target_fbo 0)
}
/* teardown: ngfx_scene_free(dev, scene); ngfx_device_destroy(dev); */
```

`ngfx_view`: `yaw` 0 looks along -Z (radians), `fov_deg` is vertical, `render_scale` 0.25..1 trades quality for speed.
NexGFX draws what you give it: no menu or HUD comes with it. Struct fields and error codes are in the header; never
compare `NGFX_ERR_*` with `NXN_ERR_*`.

### B6. Vulkan with a GL fallback

Decide before you open a window. The host Vulkan resolver (`nxn_vk_proc`) refuses lookups while a GL display is open,
and acquiring it reserves the window's content producer. The recipe documents no way to switch to GL inside the same
run after you took the Vulkan lookup. Choose once at startup:

```cpp
#include <nexvyn/nxn_vk.h>

static bool want_vulkan() {
    if (!nxn_vk_available()) return false;       // NXN_CAP_VULKAN + NXN_GFX_API_VULKAN + the weak nxn_vk_proc present
    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    uint16_t maj = 0, min = 0;
    if (nxn_caps_get(&caps) != NXN_OK || nxn_caps_gfx_version(&caps, NXN_GFX_API_VULKAN, &maj, &min) != NXN_OK) return false;
    nxn_log(NXN_LOG_INFO, "vulkan %u.%u advertised", (unsigned)maj, (unsigned)min);
    return true;                                  // then check that every entry point you need resolves
}
// app_main: if (want_vulkan()) run_vulkan(); else run_gl();   // nxn_display_open only on the GL branch
```

Vulkan setup that is not obvious (full working code: the `vk_canary` example, `sdk/native/examples/vk_canary/src/main.c`):

- Build with the link-time shims: build the headers once, then build with the flag set. The CLI passes the
  sysroot to CMake.

  ```text
  python sdk/native/sysroot/build.py vulkan-headers
  NEXVYN_VK_SHIMS=1 python tools/nxv_native build <project>
  ```

  Put `"vulkan": true` in `app.json` (it only declares Vulkan awareness; it does not switch Vulkan on). The `vulkan`
  template (`python tools/nxv_native new <name> --template vulkan`) has the right `CMakeLists.txt`.
- Surface: `nxn_vk_proc("nxn_vk_wsi_instance_extensions")` lists the instance extensions and
  `nxn_vk_proc("nxn_vk_wsi_create_surface")` makes the `VkSurfaceKHR` of the window.
- Swapchain: format `VK_FORMAT_R8G8B8A8_UNORM` with `VK_COLOR_SPACE_SRGB_NONLINEAR_KHR`, present mode FIFO only, 2 or 3
  images, one layer, identity transform, opaque alpha, usage only color attachment, transfer source and transfer
  destination.
- Resize: acquire or present returns `VK_ERROR_OUT_OF_DATE_KHR`. Wait for the device, read the surface capabilities
  again, create a new swapchain with the old one as `oldSwapchain`. Drain `nxn_event_poll` events every frame.
- Create one `VkPipelineCache` with no initial data (Nexvyn OS keeps it between launches). Validate shaders on the PC:
  `python tools/nxv_native shader <file> --target vulkan -o <out.spv>` (create the output folder first).
- Vulkan is verified on the console only with the canary and a load test; a game that uses it is not confirmed.
  Never promise it, never depend on it without the GL path.

### B7. Strings, saves, files

Every visible text goes through `nxn_tr("key")` (`nxn_tr_format` for `{0}` arguments) from `lang/<code>.json`. Save
with `nxn_fs_write(NXN_DIR_DATA, "save.txt", data, size)` and read with `nxn_fs_read` (see the `game` template's
`save_game` / `load_game`). Bundle files are read-only (`NXN_DIR_BUNDLE`).

---

## Performance budget

Game profile: 128 MB, 60 fps. Start with minimal geometry and few draw calls. Path A: start with `msaa = 0`, shadows
`"medium"`, textures of 1024 px or less, 30-60k triangles per frame, about 150 draw calls, static props merged or
instanced. The PBR float target, bloom chain and shadow maps take about 35 MB at 720p. Path B: one draw call per
material batch, no allocation or shader compile in the frame loop.

These are proposed device targets, not measurements: frame work P95 <= 16.667 ms at 60 Hz; late presents <= 1%;
resize request-to-present P95 <= 50 ms; launch-to-window <= 50 ms; memory growth <= ~43 KB per open/close cycle after
warm-up; GPU lock wait P95 <= 5 ms. There is no guaranteed RAM allocation per app. Host or emulator results are never
device measurements.

## Checklist

- [ ] Path A: `nxv.py check`, `nxv_i18n.py --check` and `nxv.py pack` pass. Path B: `build` exits 0 with the checked
      `.nxvmod` line, `check-win` passes on that module, `check-design` ran (a zero-finding result on a custom GL
      frontend does not validate its visual design), `package` contains the module, icon, locales and data.
- [ ] All eight `lang/{en,tr,de,es,fr,ja,ko,zh}.json` files have every used key and identical placeholders. Try long
      translations and CJK glyphs.
- [ ] The game is correct when `g3d.renderer("pbr")` returns `"basic"` (Path A) or when Vulkan / NexGFX is absent (Path B).
- [ ] Close, focus loss, suspend and resume: stop heavy work and audio, save meaningful state, join workers before
      teardown, require a deliberate resume.
- [ ] Resize Busy (Path B): retain the old surface, retry on a later frame, update dimensions and viewport only after
      success. Never spin on Busy in render or audio loops.
- [ ] Action held, pressed, released and cancelled tested separately. Controller, keyboard and touch tested in handheld
      and docked modes at the minimum window size and after a fullscreen change.
- [ ] Measure the budget on hardware. Remove generated build and package files from source folders after checking.

## Common mistakes

Worker-thread or shared GL contexts (unsupported); opening a GL display and then asking for Vulkan; a viewport that
matches a failed resize; assuming a capability advertisement proves device performance; forgetting shader and link
failure cleanup; creating meshes or tables every frame; trusting `"pbr"` without reading the return value; hardcoded
texts; leaving a struct's `size` field unset (use `NXN_STRUCT_INIT`); calling `ngfx_*` scene loaders without baked
`.nxsc` / `.nxtx` files (the kit has no baking tool).

Evidence and limits of the samples: `SDK/AI/golden/RESULTS.md`. This recipe lists work to perform; it is not a claim of
completed device or interactive testing, and no snippet here was run on a console.
