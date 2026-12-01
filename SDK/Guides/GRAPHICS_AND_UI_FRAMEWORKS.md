# Graphics and UI frameworks for native apps

One page to choose a graphics API and a UI framework for a native C/C++ app (`.nxvmod`) and to find the header and the
example for each. Details live in `NATIVE_GRAPHICS.md` (surfaces, presentation, limits), `NATIVE_KIT.md` (every header) and
`NATIVE_GUIDE.md` (first steps, frame layer). Header names are under `sdk/native/include/nexvyn/`; examples under
`sdk/native/examples/`.

Evidence labels used here: "console verified" is stated only where the kit docs state it. Everything else is host-tested
or emulator-tested and **not verified on a console**. Emulator timing is not console timing; no performance numbers are
claimed on this page.

## 1. Pick one

| You have | Use | Header | Example |
|---|---|---|---|
| A tool, editor, settings panel, dashboard in C/C++ | Dear ImGui through the OS UI kit (OpenGL) | `nxn_os_ui.h`, `nxn_imgui_input.h` | `examples/showcase` |
| A game or renderer of your own on OpenGL | `nxn_display_*` and a GL loader | `nxn_display.h` | `examples/hello_gl` |
| An SDL2 program | The kit's SDL2 (one window, GL or Vulkan) | SDL2 headers of the sysroot | `examples/sdl2_check` |
| A baked 3D scene with PBR lighting | NexGFX native (`ngfx_*`) | `nexgfx_native.h` | `examples/graphics`, `examples/scenes` |
| A Vulkan renderer or a port that needs Vulkan | `nxn_vk.h` plus your own Vulkan code, GL fallback | `nxn_vk.h` | `examples/vk_canary`, `examples/vk_model` |
| An SDL3 GPU API program | SDL3 GPU over Vulkan (SPIR-V only) | SDL3 headers of the sysroot | `examples/sdl3_gpu_demo` |
| Mostly UI, little computation | Lua, JavaScript or Python with `nxui.*` instead of native | see `NATIVE_GUIDE.md`, "Choose the language first" | - |

Rules of thumb:

- Ordinary apps share the OS look (`nxn_os_ui.h`). Games keep their own art direction and do not copy the OS menu.
- Decide between OpenGL and Vulkan **before** you open any window or display (section 3).
- OpenGL is the default path. Vulkan is on by default only when the driver check at start passes, so keep a GL fallback.
- deko3d is not a path for existing GL ports; the kit does not translate GL to it.
- Check what the running system advertises (section 2), then check each call's result; an advertised capability is not a
  hardware probe.

## 2. Ask the system what it offers

`<nexvyn/nxn_caps.h>` (header-only, no `minNative` bump):

```c
#include <nexvyn/nxn_caps.h>

uint16_t maj = 0, min = 0;
if (nxn_gfx_api_query(NXN_GFX_API_VULKAN, &maj, &min) == NXN_OK) { /* advertised up to maj.min */ }
if (nxn_capability_query(NXN_QUERY_GL_CORE) == NXN_OK) { /* desktop GL core advertised */ }
```

| Name | Meaning |
|---|---|
| `nxn_capability_query(NXN_QUERY_GL_CORE / _GLES / _NEXGFX / _VULKAN ...)` | `NXN_OK` advertised, `NXN_ERR_UNSUPPORTED` absent, `NXN_ERR_INVALID` unknown selector, `NXN_ERR_NOT_READY`, `NXN_ERR_SYSTEM` |
| `nxn_caps_has_gfx_api(&caps, NXN_GFX_API_*)` | one API bit in a filled `nxn_caps` snapshot |
| `nxn_caps_gfx_version(&caps, bit, &maj, &min)` | advertised maximum version of one API |
| `nxn_gfx_api_query(bit, &maj, &min)` | the two above in one call |
| `NXN_CAP_GL_CORE`, `NXN_CAP_GLES`, `NXN_CAP_NEXGFX`, `NXN_CAP_VULKAN` | feature bits in `nxn_caps.features` (`nxn_app.h`) |
| `NXN_CAP_UI_TOKENS`, `NXN_CAP_TEXT`, `NXN_CAP_UI_FONT_CJK`, `NXN_CAP_TEXT_REQUEST` | UI tokens and fonts, app texts, CJK font, on-screen keyboard request |
| `NXN_CAP_MENU`, `NXN_CAP_DIALOG`, `NXN_CAP_WINDOW_CTL` | window menu, OS dialogs, title and mode control |

## 3. OpenGL (`nxn_display.h`)

Header: `nxn_display.h`. Example: `examples/hello_gl` (smallest app), `examples/graphics` (GL plus ImGui overlay plus NexGFX).

```c
nxn_display_params dp = NXN_STRUCT_INIT(nxn_display_params);   /* size must be set; NULL params = GL 4.3 core */
dp.api = NXN_GFX_GL_CORE;                                      /* or NXN_GFX_GLES */
nxn_display* d;
if (nxn_display_open(&dp, &d) != NXN_OK) { /* fall back or exit */ }
gladLoadGLLoader((GLADloadproc)nxn_display_proc);
/* every frame: draw, then */ nxn_display_swap(d);
```

Facts (from `nxn_display.h` and `NATIVE_GRAPHICS.md`):

- **Versions.** `NXN_GFX_GL_CORE` defaults to 4.3 core, `NXN_GFX_GLES` to ES 3.2. Both come from `nxn_display_params`
  (`major`, `minor`, `width`, `height`, `depth_bits`, `stencil_bits`, `flags`; 0 = default). The emulator probe refused 4.4 to
  4.6 contexts and accepted GLSL up to 4.30. Console verification of that probe is pending.
- **GLSL.** Write `#version 430 core` shaders (GLSL 4.30) for the core profile or `#version 320 es` for ES. Do not use
  GLSL 4.40 or later features. Validate offline: `python tools/nxv_native shader file.frag --target gl`.
- **`GL_ARB_gl_spirv` is not available** in the probed driver (no `ARB_gl_spirv`). Use the Vulkan path for SPIR-V.
- **Program binary.** The host logs the GL extension string once per app, including `GL_ARB_get_program_binary=yes|no`.
  Check that line or the extension string before you rely on `glGetProgramBinary`. A shader disk cache belongs to the
  port and goes into the app's data folder.
- **Loader.** Resolve every GL function through `nxn_display_proc` on the display thread. Only `gl*` names resolve.
- **Threads.** The thread that called `nxn_display_open` owns the display; every GL call, `nxn_display_swap`,
  `nxn_display_size`, `nxn_display_resize`, `nxn_display_set_interval`, `nxn_display_last_present_ns` and
  `nxn_display_close` run there. One display and one GL context per app; no shared contexts.
- **Flags.** `NXN_DISPLAY_NO_VSYNC` (do not wait for the vertical blank), `NXN_DISPLAY_DEBUG` (debug context).
- **Resize.** The OS never changes your surface size by itself. On `NXN_EVENT_RESIZE` call `nxn_display_resize(d, w, h)`
  between frames, read `nxn_display_size`, reset `glViewport`. `NXN_ERR_BUSY` means zero-copy frames are still in flight:
  keep the old size and retry on a later frame.

### Frame pacing

- `nxn_display_set_interval(d, 1)` presents on every vsync (default); `2` on every second vsync (up to 30 fps at 60 Hz).
  Other values return `NXN_ERR_INVALID`. A stand-alone EGL surface may return `NXN_ERR_UNSUPPORTED`. The interval applies
  from the next swap and survives `nxn_display_resize` and dock changes. A display opened with `NXN_DISPLAY_NO_VSYNC` stays unpaced.
- `nxn_display_last_present_ns(d, &ns)` returns the monotonic `nxn_time_ns()` stamp of the last frame the compositor took
  (0 before the first present; dropped frames leave it unchanged). It measures CPU-side handoff cadence only: it is not
  panel scanout and not GPU time.
- Example: `examples/pacing_demo` logs p50 and p95 of consecutive handoffs at intervals 1 and 2 (`PACE key=value`, then `PACE END`).

### Zero-copy notes

Inside Nexvyn OS the display surface is framebuffer 0. The OS composes published frames through a triple-buffered ring,
using zero-copy GPU images when that path is active and a CPU readback otherwise. You do not choose the path.
Consequences for the app: treat the frame as opaque (alpha 0 does not show the desktop); `nxn_display_swap` returns
`NXN_ERR_SYSTEM` when the OS could not track the frame on the GPU, and that frame is dropped; `nxn_display_resize` can
answer `NXN_ERR_BUSY` while zero-copy frames drain (about 250 ms).

## 4. Vulkan (`nxn_vk.h`)

Header: `nxn_vk.h` (includes `nxn_caps.h`). Examples: `examples/hello_vk` (instance probe), `examples/vk_canary`
(swapchain test, windowed and full screen), `examples/vk_model` (instanced model, depth buffer, ImGui overlay).
Create a starter with `python tools/nxv_native new my_app --template vulkan`; build with `NEXVYN_VK_SHIMS=1`.

- **Probe.** `nxn_vk_available()` is true only when `NXN_CAP_VULKAN` is set, `NXN_GFX_API_VULKAN` is advertised and the weak
  import `nxn_vk_proc` exists. Read the ceiling with `nxn_caps_gfx_version(&caps, NXN_GFX_API_VULKAN, &maj, &min)`.
  `nxn_vk_proc("vkGetInstanceProcAddr")` is the entry; check that every function you need resolves.
- **Availability.** On by default when the driver check at start passes. `"vulkan": true` in `app.json` only declares that
  the module is Vulkan aware; it does not switch Vulkan on. Console verification covers the `vk_canary` example and a GPU
  load test; a full game port on Vulkan is not confirmed on a console.
- **WSI surface.** Window surfaces are strict. Format `VK_FORMAT_R8G8B8A8_UNORM` with `VK_COLOR_SPACE_SRGB_NONLINEAR_KHR`;
  present mode `VK_PRESENT_MODE_FIFO_KHR` only; 2 or 3 images; one array layer; identity pre-transform; opaque composite
  alpha; no `pNext`, no flags; image usage only from `COLOR_ATTACHMENT`, `TRANSFER_SRC`, `TRANSFER_DST`. Take the extent
  from the surface capabilities. On `VK_ERROR_OUT_OF_DATE_KHR` wait for idle, read the capabilities again and create a new
  swapchain with `oldSwapchain`. Destroy swapchain and surface before the window.
- **Pipeline cache.** Create one `VkPipelineCache` early with `initialDataSize` 0, use it for every pipeline, destroy it on
  exit. The OS then seeds it from a disk copy in the app's data folder (limit 8 MiB; a blob with a different driver header
  is ignored). If you pass your own blob, yours is used and nothing is seeded. Never rely on it for correctness.
- **SPIR-V workflow.** Compile GLSL offline and ship the `.spv` bytes:
  `python tools/nxv_native shader shaders/triangle.vert --target vulkan -o build/triangle.vert.spv` (glslang plus
  SPIRV-Tools; create the output directory first; the output is replaced only after validation). See the `shaders/`
  folders of `vk_canary` and `sdl3_gpu_demo`.
- **No GL and Vulkan in one window.** Choose before you open anything. The host refuses Vulkan entry points while a GL
  display is open, so a port that needs Vulkan opens a pure Vulkan window (for example with `SDL_WINDOW_VULKAN`) and never a
  GL display first. One SDL window per app.
- **Fallback.** Without Vulkan `nxn_vk_available()` returns 0 and `nxn_vk_proc` is `NULL`; an SDL window with
  `SDL_WINDOW_VULKAN` fails and `SDL_GetError()` says `Vulkan is not available on this system`.

## 5. Dear ImGui

Dear ImGui 1.91.5 is in the sysroot. Include `imgui.h` and `<nexvyn/nexvyn_native.h>` before the kit headers.

| Header | Role |
|---|---|
| `nxn_imgui.h` | Fonts and keyboard helpers: `nxn_imgui_add_font`, `nxn_imgui_enable_gamepad`, `nxn_imgui_text_sync`, `nxn_imgui_add_text`, `nxn_imgui_add_lang_text`, `nxn_imgui_ranges`, `nxn_imgui_language`; flags `NXN_IMGUI_ALL_SCRIPTS`, `NXN_IMGUI_NO_CJK`, `NXN_IMGUI_CJK_LARGE`, `NXN_IMGUI_CJK_COMMON` |
| `nxn_imgui_input.h` | One shared input backend: `nxn_imgui_input(state, in, dt)`, `nxn_imgui_input_event(event)`, `nxn_imgui_hid_key`; state type `nxn_imgui_input_state` |
| `nxn_os_ui.h` | The OS look for ImGui apps on the OpenGL 3 backend: frame layer and `nxn_os_*` widgets |
| `nxn_imgui_vk.h` | Vulkan backend start: `nxn_imgui_vulkan_init(ImGui_ImplVulkan_InitInfo*)` |

**OpenGL backend.** Call `ImGui_ImplOpenGL3_Init("#version 330 core")` once after `ImGui::CreateContext()`. For an app that
follows the OS look run the frame layer (`nxn_os_frame_begin(&tok, fb_w, fb_h)` ... `nxn_os_frame_end()`), which replaces
`NewFrame` and `Render`, then draw with `ImGui_ImplOpenGL3_RenderDrawData`. Games and scenes that do not use the frame layer
add their own fonts through `nxn_imgui_add_font` (it adds the glyph ranges of the app's language and the CJK font for ja, ko,
zh when the system has one).

**Input.** After `nxn_input_poll`, call `nxn_imgui_input(state, in, dt)` once per frame before the frame begins, and
forward every polled lifecycle event to `nxn_imgui_input_event(event)`. Keep the `nxn_imgui_input_state` alive as long as the
ImGui context. Do not feed another platform backend or drain the mouse, key or text queues a second time. Call
`nxn_imgui_text_sync()` once per frame so the OS keyboard opens while a text field is edited
(`NXN_CAP_TEXT_REQUEST`; harmless where absent). Touch UI capture follows a stable finger id; ImGui stays a single-pointer UI.

**Vulkan backend.** `nxn_imgui_vulkan_init(&info)` loads the Vulkan functions through the host lookup and then calls
`ImGui_ImplVulkan_Init`. It returns false when `info` is NULL, instance or device is missing, or `nxn_vk_available()` is
false. The caller owns the Vulkan instance, device, rendering and shutdown (`ImGui_ImplVulkan_Shutdown`). The ImGui Vulkan
backend is an opt-in build choice: set `NEXVYN_IMGUI_VULKAN=ON` and point `NEXVYN_IMGUI_VULKAN_BACKENDS` at the `backends`
folder of Dear ImGui 1.91.5, with the Vulkan headers in the sysroot. Example: `examples/vk_model`.

**Do not mix** the OS renderer's `nxn_nxui_*` with an OpenGL ImGui window (section 8).

## 6. SDL2 and SDL3 in a window

- **SDL2.** The kit ships an SDL2 (SDL 2.28 based) with drivers that talk to the window through `nxn_*`. An SDL2 program
  needs no source change. Build it once with `python sdk/native/sysroot/build.py sdl2-nexvyn`; `nxv_native build` picks it
  up for projects that use `sdl2`. One window, one GL context. `SDL_GL_CreateContext` makes the app's display context
  (OpenGL ES, default 2.0, or core 4.3; no compatibility profile). `SDL_GL_GetProcAddress` forwards to `nxn_display_proc`.
  `SDL_GL_SetSwapInterval` succeeds but the window stays paced to the OS frame, so `SDL_GL_GetSwapInterval()` answers 1.
  For Vulkan create the window with `SDL_WINDOW_VULKAN` and use `SDL_Vulkan_CreateSurface`. Not available: power info,
  haptics, sensors, `SDL_LoadObject`, a second window. Example: `examples/sdl2_check` (self-test, writes
  `sdl2_check_report.txt`). Template: `python tools/nxv_native new mygame --template sdl2`.
- **SDL3.** SDL2 and SDL3 install side by side in the windowed sysroot; link one major version per module. SDL3's Vulkan
  hooks go through the same weak `nxn_vk_proc`. The SDL3 GPU API (`SDL_CreateGPUDevice`) runs on the Vulkan driver and
  needs `VK_KHR_swapchain`, `VK_KHR_maintenance1` and the Vulkan 1.0 features `independentBlend`, `imageCubeArray`,
  `depthClamp`, `shaderClipDistance`, `drawIndirectFirstInstance` (plus `sampleRateShading` and `samplerAnisotropy`).
  Shaders are SPIR-V only (`SDL_GPU_SHADERFORMAT_SPIRV`): ship precompiled bytecode. Check `nxn_vk_available()` before
  creating the window or device and fall back to GL when it is false. Example: `examples/sdl3_gpu_demo` (logs `SDL3G key=value`). On the emulator Vulkan runs in handheld mode only.
- SDL as input owner: an app that wants SDL's joystick or game controller API reads pads through SDL (see `NATIVE_KIT.md`).

## 7. NexGFX native (`nexgfx_native.h`, `nexgfx_backend.h`)

A C API that draws baked 3D scenes (`.nxsc` plus `.nxtx` from `tools/nxv_asset bake`) with a PBR renderer in **your** OpenGL
4.3 core context. Needs `NXN_CAP_NEXGFX`. Add `nexgfx_native.cpp` of the kit (`sdk/native/nexgfx/`) to the app sources.

Flow: `nxn_display_open` and the GL loader, then `ngfx_device_create(NULL, &dev)`, call `ngfx_device_prepare` once per frame
until it returns 1, `ngfx_scene_load` then `ngfx_scene_step(dev, scene, budget_ns, &status)` every frame while loading,
`ngfx_scene_info_get`, draw with `ngfx_render(dev, scene, &view, &stats)` (`ngfx_view`, flags `NGFX_VIEW_SHADOWS`,
`NGFX_VIEW_FXAA`, `render_scale`, `target_fbo`), then `ngfx_scene_free` and `ngfx_device_destroy`.

- Also: `ngfx_native_version`, `ngfx_native_error`, `ngfx_device_caps_get` (`ngfx_device_caps`), `ngfx_scene_chunk_bounds`.
- Errors are `NGFX_OK` or negative `NGFX_ERR_*`; never compare them with `NXN_ERR_*`.
- Up to 4 scenes per device. Every call comes from the GL thread; the library reads files on its own worker thread.
- `nexgfx_backend.h` (`nxn_ngfx_backend(NXN_NGFX_BACKEND_GEN)`, table `nxn_ngfx_table`) is how the shell reaches a renderer
  the OS provides. Apps do not call it. Leave `ngfx_device_desc.get_proc` NULL so the OS table can be used; a custom loader
  keeps the in-app renderer.
- Examples: `examples/graphics` (keynote app, GL plus NexGFX plus ImGui), `examples/scenes` (scene viewer). Baked scenes are
  your own files; they are not shipped with the kit.

## 8. Native UI widgets, dialogs, menus

| Need | API | Header |
|---|---|---|
| OS look: tokens, fonts, icons | `nxn_ui_tokens_get`, `nxn_ui_font_get` (`NXN_UI_FONT_*`), `nxn_ui_icon_code`; `NXN_EVENT_THEME` after a look change | `nxn_ui.h` |
| App texts from `lang/<code>.json` | `nxn_tr`, `nxn_tr_format` | `nxn_ui.h` |
| ImGui widgets in the OS look | `nxn_os_frame_begin/end`, `nxn_os_text`, `nxn_os_button`, `nxn_os_card_begin/end`, `nxn_os_switch`, `nxn_os_dropdown`, `nxn_os_segmented_tabs`, `nxn_os_slider`, `nxn_os_input`, `nxn_os_list_row`, `nxn_os_row_begin/end`, `nxn_os_fill`, `NXN_S(px)`, `nxn_os_clear_color` | `nxn_os_ui.h` |
| Retained OS UI tree (`nxn_nxui_*`) | `nxn_nxui_begin/end/end_ex`, rows, columns, cards, `nxn_nxui_button`, `nxn_nxui_label`, `nxn_nxui_toggle`, `nxn_nxui_slider`, `nxn_nxui_textfield`, `nxn_nxui_table`, `nxn_nxui_virtuallist`, `nxn_nxui_tokens_get` | `nxn_nxui.h` |
| OS dialogs | `nxn_dialog(&params, &picked)`, `nxn_prompt(...)`; `NXN_CAP_DIALOG` | `nxn_dialog.h` |
| Menu bar of the window | `nxn_menu_set(&spec)`, `nxn_menu_clear()`, `NXN_EVENT_MENU`; `NXN_CAP_MENU` | `nxn_menu.h` |
| Title, full screen, unsaved mark | `nxn_window_set_title`, `nxn_window_set_mode`, `nxn_window_set_modified`; `NXN_CAP_WINDOW_CTL` | `nxn_window.h` |

Rules:

- **Which UI.** An ImGui app in an OpenGL window uses `nxn_os_ui.h`. `nxn_nxui_*` does **not** paint into a native OpenGL
  window: the tree is built and laid out and input is routed, but `nxn_nxui_end_ex()` returns `NXN_ERR_UNSUPPORTED`.
  `nxn_os_ui.h` is header-only and adds no host imports. `python tools/nxv_native check-design <dir>` fails an ImGui app that
  skips the frame layer, adds fonts, scales fonts or writes pixel literals outside `NXN_S()`.
- **Dialogs wait.** `nxn_dialog` and `nxn_prompt` block the calling thread until the user answers (`NXN_ERR_BUSY` when one is
  already open, `NXN_ERR_NOT_READY` when the window closes, `NXN_ERR_UNSUPPORTED` in a stand-alone `.nro`). Call them from a
  worker thread when the app must keep drawing. Up to `NXN_DIALOG_MAX_BUTTONS` (4) buttons.
- **Menus.** Windowed apps only; a game draws its own pause menu. Limits: `NXN_MENU_MAX_MENUS` 12, `NXN_MENU_MAX_ITEMS` 48,
  `NXN_MENU_MAX_TEXT` 64. Item flags `NXN_MENU_SEPARATOR`, `NXN_MENU_DISABLED`, `NXN_MENU_CHECKED`. Call `nxn_menu_set`
  again after any change; it replaces the whole menu. Needs `"minNative"` 1.1 or later and the setting `native.windowMenu`.
  Drain `nxn_event_poll` every frame.
- **Languages.** Every app ships `lang/*.json` for `en tr de es fr ja ko zh`; labels given to menus and dialogs are `nxn_tr` keys.

### Scroll physics (`nxn_scroll_physics.h`)

Header-only kinetic scrolling math shared with the OS: `nxn_scroll_can_move(position, limit, finger_delta)`,
`nxn_scroll_release(velocity, idle_seconds)` (returns 0 when the finger rested more than 0.08 s or the speed is below
`NXN_SCROLL_CATCH`; clamps to `NXN_SCROLL_MAX`), and `nxn_scroll_step(&position, &velocity, dt)` (integrates the fling
exactly; the result does not depend on the refresh rate and a late frame never reverses or overshoots; the function returns
nonzero while the fling continues; stops below `NXN_SCROLL_REST`). Position stays fractional until you rasterize it. ImGui
apps get touch scrolling from `nxn_imgui_input` and the frame layer; use this header for your own lists and canvases.

## 9. Examples at a glance

| Example | Shows |
|---|---|
| `hello_gl` | smallest GL app: display, input, files |
| `pacing_demo` | `nxn_display_set_interval` and `nxn_display_last_present_ns` |
| `graphics` | GL, ImGui overlay, NexGFX scene, uncapped display |
| `scenes` | NexGFX scene viewer with worker-thread streaming |
| `showcase` | every Native SDK feature, ImGui with the OS UI kit |
| `hello_vk` | Vulkan availability probe |
| `vk_canary` | swapchain test, windowed and full screen, SPIR-V shaders |
| `vk_model` | instanced model, depth buffer, ImGui Vulkan overlay |
| `sdl2_check` | SDL2 self-test (video, GL, audio, input, Vulkan surface probe) |
| `sdl3_gpu_demo` | SDL3 GPU API over Vulkan with precompiled SPIR-V |

## 10. Limits and honesty

- Not verified on a console unless a section above says so: GLSL probe results, NexGFX BC texture path, SDL3 GPU on
  hardware, ImGui Vulkan overlay.
- Vulkan under the emulator is limited; do not use emulator results as proof of Vulkan window content.
- Do not move GL or Vulkan calls to arbitrary background threads; do not claim native code is sandboxed.
