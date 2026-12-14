# Nexvyn OS Graphics Guide

One developer reference for choosing a graphics API, loading OpenGL entry points, handling surfaces and presentation, checking capabilities, and staying within frame and I/O budgets on Nexvyn OS.

## Choosing a graphics API

| API | Language / target | Use when | Notes |
|---|---|---|---|
| Script 2D (`gfx.*`, `ui.*`, `nxui.*`) | Lua, JavaScript, Python, compat scripts (`sdk/SDK.md`) | Ordinary apps, tools, and 2D games that do not need native C/C++ | Drawn by the OS compositor; no GL context setup required |
| Script 3D (`g3d.*`) | Scripted apps (`sdk/SDK.md`, `docs/NEXGFX.md`) | Scripted 3D apps and games using `.glb`/`.gltf`/`.fbx`/`.obj`/`.stl` | Defaults to legacy GLES2 (`"basic"`) with CPU fallback (`g3d.gpu()`); opt into PBR with `g3d.renderer("pbr")` (NexGFX GLES3, KTX ETC2/EAC/ASTC textures) |
| Native scene API (`ngfx_*`) | C/C++ `.nxvmod` (`sdk/native/include/nexvyn/nexgfx_native.h`) | Baked 3D PBR scenes (`.nxsc` + `.nxtx` from `tools/nxv_asset`) | Runs in your OpenGL 4.3 core context; uses the OS host table (`nxn_ngfx_backend`) when available, else the identical in-app copy (`sdk/native/nexgfx/nexgfx_native.cpp`). Uses its own `NGFX_ERR_*` error codes |
| Native OpenGL / GLES (`nxn_display_*` or SDL2) | C/C++ `.nxvmod` (`sdk/native/include/nexvyn/nxn_display.h`, `docs/NATIVE_KIT.md`) | Custom renderers, engines, emulators, ports, and ImGui tools | Use `nxn_display_*` directly or `SDL_GL_CreateContext` through the kit's windowed SDL2 (`sdk/native/sdl2/`). Ordinary ImGui tools must use `<nexvyn/nxn_os_ui.h>`; `nxn_nxui_*` does not paint into a GL framebuffer (`NXN_ERR_UNSUPPORTED`) |
| Vulkan | C/C++ `.nxvmod`, including windowed SDL2 | Native renderers and ports using the host Vulkan subset | Requires successful activation on a Vulkan-enabled OS build. |

## Limits

- **One display and one GL context per app.** A second `nxn_display_open` fails with `NXN_ERR_UNSUPPORTED`. Windowed SDL2 also supports only one window and one GL context.
- **Supported GL versions.** The driver ceiling is desktop OpenGL **4.3 core** (`NXN_GFX_GL_CORE`, default 4.3) or OpenGL ES **3.2** (`NXN_GFX_GLES`, default 3.2). SDL2 defaults to ES 2.0 unless ES 3.x or core 4.3 is requested. The emulator probe refused EGL contexts 4.4?4.6 and accepted GLSL through 4.30. It also verified `glQueryCounter(id, GL_TIMESTAMP)` and `GL_TIME_ELAPSED` for GPU timing. See [N6 probe row d](current/n6/N6_PROBES.md) for driver and extension details. Console verification is pending.
- **No shared contexts.** Context share groups are not supported by the current Mesa 20.1 driver; every GL object belongs to the app's single context.
- **Single owning thread.** The thread that calls `nxn_display_open` owns the display and context. Every GL call, `nxn_display_proc`, `nxn_display_swap`, `nxn_display_size`, `nxn_display_resize`, `nxn_display_set_interval`, `nxn_display_last_present_ns`, and `nxn_display_close` must run on that thread.
- **Surface bounds and attachments.** Maximum surface size is `4096x4096` (`NXN_ERR_INVALID` above that). Framebuffer 0 provides an `RGBA8` colour target plus 24-bit depth and 8-bit stencil (`SDL_GL_DEPTH_SIZE` = 24, `SDL_GL_STENCIL_SIZE` = 8).
- **Host import boundary.** Windowed `.nxvmod` modules must not link `libEGL` or `libGLESv2` directly; verify imports with `python tools/nxv_native check-win`.

## Loading GL functions (one canonical rule)

For the hosted default GL path, resolve OpenGL and OpenGL ES functions through **`nxn_display_proc(const char* name)`** on the display-owning thread. Returned pointers stay valid for the lifetime of the app and are never freed.

The default SDK lookup routes use `nxn_display_proc`.

- **glad:** `gladLoadGLLoader((GLADloadproc)nxn_display_proc)`.
- **Legacy EGL lookup:** `eglGetProcAddress` is bound by the host to the same resolver (`nxw_display_proc`).
- **SDL2:** `SDL_GL_GetProcAddress` forwards to `nxn_display_proc`.
- **Static GL shims:** `libnexvyn_window.a` provides generated ES 3.2 and 184 desktop GL core 1.0-4.3 shims that resolve through `nxn_display_proc`.
- **`ngfx_*`:** leave `ngfx_device_desc.get_proc` as `NULL` (or pass `nxn_display_proc`) so the OS host backend table can be used; a custom loader forces the in-app static renderer copy.

Rules:
- Only `"gl*"` names resolve; EGL functions remain private to the OS (`nxn_display_proc` returns `NULL` for non-GL names).
- Do not bypass `nxn_display_proc`. The host intercepts `glBindFramebuffer` (mapping framebuffer `0` to the window's host FBO), `glDrawBuffer` / `glReadBuffer` (mapping `GL_BACK`/`GL_FRONT` to `GL_COLOR_ATTACHMENT0`), `glCompileShader` / `glLinkProgram`, and guards all other GL calls with GPU-lock trampolines.

## Surface and present rules

- **Present order.** On swap, the host tries the shared-image path when active. The CPU path uses asynchronous PBO readback when enabled and usable, or synchronous strip readback. `FrameRing` publishes a slot for shell composition under the transport's synchronization rules. The fullscreen shortcut still goes through shell-owned `SDL_RenderPresent`.
- **Default framebuffer.** Framebuffer `0` is your window or fullscreen content surface. Never assume raw display ownership; Nexvyn OS composes your published frames through its triple-buffered `FrameRing` (zero-copy GPU images when active, or CPU readback fallback) and treats the frame as opaque so alpha `0` does not show the desktop through.
- **Swap and pacing.** Call `nxn_display_swap(d)` (or `SDL_GL_SwapWindow`) once per frame on the owning thread. Swap publishes the frame, paces to the OS compositor frame rate, and counts as an alive heartbeat for the not-responding check. For direct `nxn_display_*` use, `NXN_DISPLAY_NO_VSYNC` skips the app-side wait. For SDL2, `SDL_GL_SetSwapInterval(0)` succeeds but `SDL_GL_GetSwapInterval()` remains `1`. The developer setting `perf.uncapped` can disable app-side waiting. The shell owns display submission. Treat `NXN_ERR_SYSTEM` from swap as a dropped frame (lost GPU fence tracking).
- **Swap interval.** `nxn_display_set_interval(d, n)` accepts `1` (default, every vsync) or `2` (every second vsync, up to 30 fps at 60 Hz). Other values return `NXN_ERR_INVALID`. Inside Nexvyn OS, interval 2 keeps the previous frame until at least two compositor frames have elapsed since the last handoff. The app uses the existing bounded compositor wait without holding the GPU lock. Displays opened with `NXN_DISPLAY_NO_VSYNC` and apps running under `perf.uncapped` remain unpaced. A stand-alone NRO applies the interval through EGL and can return `NXN_ERR_UNSUPPORTED` if the surface configuration cannot provide it. The change applies from the next swap.
- **Present timestamp.** `nxn_display_last_present_ns(d, &ns)` records when the compositor takes a new frame, or when EGL completes a successful swap in a stand-alone NRO. The value uses the monotonic `nxn_time_ns()` clock and starts at zero. Dropped frames do not advance it. It measures CPU-side frame handoff, separate from panel scanout and GPU timing queries. [pacing_demo](../Reference/native/examples/pacing_demo/) logs p50 and p95 of consecutive handoffs as `PACE key=value` markers at intervals 1 and 2, followed by `PACE END`.
- **Docked and handheld.** The display keeps its configured interval across `NXN_EVENT_DOCK`, `NXN_EVENT_RESIZE` and surface replacement by `nxn_display_resize`. In both modes, the interval follows compositor frames. A resize can delay a handoff while the new surface becomes ready. The OS scales the old surface until the app applies the new size.
- **Resize.** The OS never resizes your surface behind your back. Call `nxn_should_quit()` and drain `nxn_event_poll` (or SDL events) every frame. When `NXN_EVENT_RESIZE` arrives (window resize, fullscreen toggle, or dock/handheld change), call `nxn_display_resize(d, e.width, e.height)` between frames, query actual dimensions with `nxn_display_size`, and update `glViewport`.
  - If `nxn_display_resize` returns `NXN_ERR_BUSY` (zero-copy GPU fences still draining after ~250 ms), keep drawing at the old size and retry on a later resize event or frame.
  - On `NXN_ERR_SYSTEM`, the host restores the previous size when possible (`nxn_last_error()` gives the reason).
  - Apps that ignore `NXN_EVENT_RESIZE` keep their surface size and the OS scales and letterboxes it.
  - Opt into live resize during drags with `"liveResize": true` and `"minNative": "1.1"` or later in `app.json`; retain edits, focus, and scroll state across resize.
- **Suspend and resume.** With `"minNative": "1.1"` or later, handle `NXN_EVENT_SUSPEND` and `NXN_EVENT_RESUME` (`NXN_CAP_POWER_EVENTS`). While suspended, stop heavy work and audio; `nxn_display_swap` performs no GPU work or readback and sleeps ~33 ms per call until resume.
- **Close and input coordinates.** On `NXN_EVENT_QUIT` (or `nxn_should_quit()`), close your display (`nxn_display_close`) and return from your entry point within ~5 seconds. Windowed touch coordinates (`nxn_input_touch`) are already mapped into your surface's pixel space.

## Capability bits to query

Initialize `nxn_caps` with `NXN_STRUCT_INIT(nxn_caps)` and call `nxn_caps_get(&caps)` (`sdk/native/include/nexvyn/nxn_app.h`), or use the header-only helper `nxn_capability_query()` (`sdk/native/include/nexvyn/nxn_caps.h`, requires no `minNative` bump).

Capability bits and version ceilings (`gl_max_major/minor`, `gles_max_major/minor`) are **runtime advertisements**, not hardware probes. Always check context creation results, `glGetString(GL_VERSION)`, extensions, and required function pointers.

| Capability bit | Header / selector | Meaning |
|---|---|---|
| `NXN_CAP_GL_CORE` (bit 3) | `nxn_app.h` / `NXN_QUERY_GL_CORE` | Desktop GL core profile advertised (currently up to 4.3) |
| `NXN_CAP_GLES` (bit 4) | `nxn_app.h` / `NXN_QUERY_GLES` | OpenGL ES advertised (currently up to 3.2) |
| `NXN_CAP_APPLET_MODE` (bit 8) | `nxn_app.h` | Reduced-memory applet launch (prefer title mode) |
| `NXN_CAP_EVENTS` (bit 9) | `nxn_app.h` | `nxn_event_poll` (`NXN_EVENT_RESIZE`) and `nxn_display_resize` |
| `NXN_CAP_WINDOWED` (bit 11) | `nxn_app.h` | Hosted `.nxvmod` running inside Nexvyn OS (window or fullscreen) |
| `NXN_CAP_POWER_EVENTS` (bit 14) | `nxn_app.h` | `NXN_EVENT_DOCK`, `NXN_EVENT_SUSPEND`, `NXN_EVENT_RESUME` |
| `NXN_CAP_NEXGFX` (bit 23) | `nxn_app.h` / `NXN_QUERY_NEXGFX` | GL context meets `ngfx_*` requirements (OpenGL 4.3 core) |
| `NXN_CAP_STREAM` (bit 38) | `nxn_app.h` | Windowed host shared block cache (`nxn_stream_*`) |
| `NXN_CAP_VULKAN` (bit 41) | `nxn_app.h` / `NXN_QUERY_VULKAN` | A Vulkan-enabled host advertises this bit, `NXN_GFX_API_VULKAN` and the version ceiling after successful driver activation. |
| `NXN_CAP_MEMORY_BUDGET` (bit 42) | `nxn_app.h` | Advisory heap snapshot (`nxn_memory_budget_get`, `nxn_memory_budget_request`) |

For `ngfx_*`, also query `ngfx_device_caps_get` to inspect native BC1/BC3/BC5 texture support, max anisotropy, and current GPU byte usage.

## Vulkan starter

Release builds include the Vulkan driver and Vulkan is on by default (since 1.4.0). It is available to apps when the driver check at start passes; a failed check leaves the capability clear. Apps must still check `NXN_CAP_VULKAN` / `nxn_vk_available()` and fall back to GL. The hidden setting `native.vulkanOff` = `1` turns it off for troubleshooting. A plain `./build.sh` (without `NEXVYN_VULKAN=1`) has no Vulkan driver.

`python tools/nxv_native new my_app --template vulkan` creates a native
module with the `vulkan` manifest flag and eight locales. The
[`hello_vk`](../Reference/native/examples/hello_vk/) example uses the same instance
probe. [`vk_canary`](../Reference/native/examples/vk_canary/) adds a windowed and
fullscreen swapchain test. Its clean refusal with exit code `0` has emulator
evidence in both app modes, docked and handheld. The separate [`vkquake`](../Reference/native/ports/vkquake/)
port was built and packaged on the host and requires Vulkan and its window
system to run.
Run `python tools/nxv_native doctor` to check for the optional Vulkan
headers and shim source.

Build with `NEXVYN_VK_SHIMS=1 python tools/nxv_native build my_app` and
package with `python tools/nxv_native package my_app`. The Vulkan build
uses the `vulkan-headers` sysroot recipe and the link-time `vk*` shims in
`libnexvyn_window.a`. The starter also builds with shims disabled and prints
the unavailable message. At runtime, call `nxn_vk_available()` from
`<nexvyn/nxn_vk.h>` to check `NXN_CAP_VULKAN`, `NXN_GFX_API_VULKAN` and the
weak `nxn_vk_proc` resolver. Use `nxn_caps_gfx_version` to read the advertised
ceiling and check that each required entry point resolves before calling it.

The windowed SDL2 adapter loads `vkGetInstanceProcAddr` through the weak
host resolver. With `SDL_WINDOW_VULKAN`, SDL lists `VK_KHR_surface` as the
required instance extension and creates a host-managed surface for the app's
content area. Use `vkDestroySurfaceKHR` before destroying the SDL window.
The host updates the swapchain extent before SDL receives the resize event.
SDL reports the resulting window size through `SDL_Vulkan_GetDrawableSize`.
Host close invalidates the surface and reaches SDL as `SDL_QUIT`. Recreating
the SDL window within an open app can bind a new surface after the old surface
is destroyed. Relaunching the app creates a fresh host window.

If the capability or lookup is absent, library load fails with
`Vulkan is not available on this system`. An app must select its graphics
path before acquiring the host Vulkan lookup, which reserves its content
producer. Since 1.5.4 a GL display may still open later once no Vulkan surface
is bound (`native.vkGlAfterVulkan`); while it is open, no Vulkan surface can be
created. See the [SDL2 probe build](NATIVE_KIT.md#vulkan-in-the-native-kit).

## Vulkan present path and caches (since 1.5.3)

The OS does this for every Vulkan app; the app needs no code change. Each item has a setting in the OS settings file
(`settings.json`, `native` section, for example `{"native":{"vkAsyncPresent":false}}`) for troubleshooting; all are on by default.

| Setting | Default | What it does |
|---|---|---|
| `native.vkAsyncPresent` | `true` | A present is one GPU submission. The app goes on to the next frame without waiting for the GPU; up to two frames wait beyond the shown one, frames stay in order and none are dropped. `false` restores the blocking present. |
| `native.vkZeroCopyPresent` | `true` | The compositor samples the presented frame in GPU memory, without a CPU read-back and texture upload. When the frame cannot be shared this way, the read-back path below runs. |
| `native.vkZeroCopyVerify` | `true` | Since 1.5.4. The GPU image is shown only after the compositor has read it back once through GL and found it equal to the read-back copy of the same frame (two frames with content; an empty read-back beside an image with content also passes). Until then each present copies into both and the read-back copy is shown; a mismatch turns zero-copy off for that swapchain and the system log says where. Fullscreen direct present also waits for this check. `false` trusts the image from the first frame (1.5.3). |
| `native.vkGlAfterVulkan` | `true` | Since 1.5.4. An app that made a Vulkan device may open a GL display afterwards (for example a launcher that falls back to GL) once no Vulkan surface is bound; the window shows the GL display until it closes. `false` refuses the GL display as in 1.5.3. |
| `native.vkCachedReadback` | `true` | The read-back path uses cached CPU memory with an explicit invalidate. `false` restores the coherent (uncached) memory type. |
| `native.vkShaderCacheMB` | `128` | The driver's compiled shaders persist per app in `<app data>/.vk-shaders`, so the second launch does not compile them again. Values are clamped to 16..1024 MiB; over the cap, the folder is emptied at the next launch; `0` turns the cache off. |

What this means for an app:

- Present once per frame and do not call `vkDeviceWaitIdle` or `vkQueueWaitIdle` in the frame loop; the present no longer blocks, so a wait in the app becomes the bottleneck.
- Create pipelines at load time and pass a `VkPipelineCache`; with the per-app shader cache the second launch takes pipeline creation down from hundreds of milliseconds to a few.
- Read the `vulkan:` line of the close summary in the app log: present copy average/p95/max, the wait for rendering, pipeline creates (total and worst ms), pipeline cache hits/misses and the shader cache size. The same numbers appear once after 1800 frames.

The system log names the path of an app's first three Vulkan frames (`vulkan frame N shown (zero-copy | read-back ...)` with the read-back center pixel) and the result of the zero-copy check, so a black picture can be traced to the app or to the present path.

The driver is NVK (Mesa 26.3.1 in 1.5.3). Emulator measurements are relative; frame rates on the console can differ.

## Performance rules

- **Frame budget and pacing.** Keep frame work under 16.6 ms for 60 Hz output and let `nxn_display_swap` pace your loop; do not busy-wait. Minimize redundant GL calls because non-compile GL calls contend on the host GPU lock (`native.gpuLazyLock` and `native.gpuUnlockedCompile` help, but chatty call streams still add wait time).
- **No blocking I/O on the render thread.** Never read large assets, decode images, or wait on network or blocking dialogs on the display thread:
  - Move file reads and decoding to worker threads (`nxn_thread_start`, `std::thread`, `pthread`), keeping all GL calls on the display-owning thread.
  - For large read-only files with `NXN_CAP_STREAM`, use `nxn_stream_read` with `NXN_STREAM_NOWAIT` on render or audio threads (retry `NXN_ERR_BUSY` on a later frame; never spin) and call `nxn_stream_prefetch` as a bounded background hint.
  - With `ngfx_*`, call `ngfx_device_prepare()` once per frame behind a progress bar (shader links can exceed 200 ms) and drive scene uploads with `ngfx_scene_step()` using a tight per-frame `budget_ns`.
  - Blocking OS dialogs (`nxn_pick`, `nxn_dialog`, `nxn_prompt`, `nxn_perm_request`) wait on the calling thread; run them on a worker thread if rendering must continue.
- **Compressed textures and shader checks.** Use `tools/nxv_asset bake` for `ngfx_*` scenes (power-of-two mipmapped BC1/BC3/BC5 textures) and KTX ETC2/EAC for `g3d`. Validate GLSL/ESSL shaders offline on the host with `python tools/nxv_native shader <file> --target gl` (`--target vulkan` builds and validates SPIR-V for future Vulkan pipelines).
- **Memory discipline.** Check `nxn_memory_budget_get` when `NXN_CAP_MEMORY_BUDGET` is present (advisory only; does not reserve memory) and always handle `NULL` / `NXN_ERR_NO_MEMORY` cleanly. Apps share system RAM above `native.memoryReserveMB` (default 64 MB).
- **Emulator vs. console caveat.** Emulator frame times and MSAA/BC behavior are not physical-console measurements (for example, `g3d` PBR maps 2-sample MSAA to 4 on emulated hardware in `source/nexgfx/msaa_rule.h`). Validate real performance on hardware.
