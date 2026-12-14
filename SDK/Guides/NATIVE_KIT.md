# Nexvyn Native Kit

Graphics overview for app developers: section 10 of `SDK/AI_GUIDE.md` (GL/GLES, NexGFX, Vulkan).

The kit builds C and C++ apps that run inside Nexvyn OS: the app is a `.nxvmod` that Nexvyn OS loads into its own
process, in a window or full screen (`app.json` `"mode": "window"` or `"fullscreen"`; section "Apps in Nexvyn OS"). Use
it for games, emulators, engines and ports. Scripted apps (Lua, JavaScript, Python, C via TinyCC) do not need it.

Status: the toolchain, sysroot scripts, templates and CLI work today. The Nexvyn ABI (`#include <nexvyn/nexvyn_native.h>`,
`-lnexvyn_native`) is linked by default. SDL2 runs inside Nexvyn OS windows (and full screen) through the kit's own
SDL2 driver: section "SDL2 in a window". Without SDL, use the `nxn_*` API directly (`examples/hello_gl`,
`examples/showcase`).

**ABI v1 is frozen (2026-11-09).** The `nxn_*` functions, the `nxn_nxui_*` Retained UI Engine (`#include <nexvyn/nxn_nxui.h>`), the `ngfx_*` API, every struct layout, constant, capability bit,
error code, host import name and the module identity are recorded in `toolchain/nxn_abi_v1.json`. The rule from now on is
add-only: nothing in that file is ever removed or changed; new functions, constants and struct fields (appended at the end,
never into padding) may come. An app built with any earlier kit keeps loading; a module built with the 1.0 kit is part of
every test run. When your app calls a function added in a later Native SDK version, raise `"minNative"` in `app.json` to
that version: an older Nexvyn OS refuses a module that imports an `nxn_*` name it does not have, with a clear message. Use
`NXN_STRUCT_INIT(type)` for every struct you pass, test capability bits (`NXN_CAP_*`, `uint64_t` masks) before optional
calls, and treat any negative result you do not know as a plain failure.

## Capability queries and migration

Existing apps can keep using `nxn_caps_get` and its feature mask. New code can use
`nxn_capability_query` from `<nexvyn/nxn_caps.h>` for JIT, VM guards and fault
handlers, module TLS, and the GL/GLES/NexGFX paths. This header-only helper uses
the existing import, so adopting it requires no `minNative` bump. It returns
`NXN_OK` for an advertised path, `NXN_ERR_UNSUPPORTED` for an absent path,
`NXN_ERR_INVALID` for an unknown selector, `NXN_ERR_NOT_READY` for an unavailable
snapshot, or `NXN_ERR_SYSTEM` for other snapshot failures.

Flags and GL version ceilings describe the current runtime's advertised paths.
Check each operation's result, the actual GL context and required entry points.
Keep an interpreter for JIT failures, checked memory accesses when guards or
fault handlers are unavailable, and a serial path if worker start fails.
TLS availability does not guarantee worker admission or change synchronization
requirements. Use an available GL profile or a non-GL path if context creation
fails. Keep display and GL operations on the display owner thread.

## Native SDK 1.5 for ports

Set `"minNative": "1.5"` when using the Native 1.5 imports (`nxn_app_busy`, `nxn_power_perf_hint`), or `"minNative": "1.4"` for Native 1.4 VM/fault additions (`nxn_jit_create_near`, `NXN_VM_AUTO_COMMIT`, `nxn_vm_query`, `NXN_FAULT_TRAP`). Native 1.5 changes are host-tested and not yet verified on a console or in the emulator:

- **Manifest `"grants"` (`app.json`):** Native manifests may declare `"grants": ["jit", "fault"]` to gate `NXN_CAP_JIT` (`nxn_jit_*`) and `NXN_CAP_FAULT_HANDLER` (`nxn_fault_handler_set` / `NXN_VM_AUTO_COMMIT`). Global OS settings (`native.windowedJit` and `native.windowedFaultHandler`) remain the master switches. Manifests without a `"grants"` key retain the previous behavior (the global setting alone decides); unknown grant names are logged once and ignored without stopping startup.
- **Busy watchdog extension (`nxn_app.h`):** `nxn_app_busy(uint32_t seconds)` (capability `NXN_CAP_APP_BUSY`, bit 44) marks the app as doing heavy work (such as shader compilation or loading) and suppresses the not-responding dialog until the deadline. `seconds` is clamped to `1..600`; repeated calls extend the deadline, never beyond 600 s from now. Callable from any app thread; a stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- **CPU-heavy official profile (`nxn_power.h`, OS 1.5.4):** `nxn_power_perf_hint(NXN_PERF_CPU_HEAVY)` (`2`) asks, while the app has the focus, for the console maker's official CPU-heavy configuration: CPU 1224 MHz instead of 1020 (20 % more), with the GPU at 691.2 MHz docked / 230.4 MHz handheld instead of 768 / 460.8. No overclock and no user consent; meant for CPU-bound apps with a light GPU load (interpreters, emulators, the progress screen of a long compile). `NXN_PERF_NORMAL` or losing the focus ends it. `perf.official` stays the master switch and the user's overclock (Settings > Performance) still wins upward. Check `NXN_CAP_PERF_CPU_HEAVY` (bit 48, real hardware only): an emulator and a stand-alone `.nro` return `NXN_ERR_UNSUPPORTED`. Measure on a console that the lower GPU clock still holds the frame rate.
- **Loading CPU boost hint (`nxn_power.h`):** `nxn_power_perf_hint(nxn_perf_hint hint)` takes `NXN_PERF_NORMAL` (`0`) or `NXN_PERF_LOADING` (`1`). `NXN_PERF_LOADING` requests only the existing official CPU loading boost for at most the 20-second load window (with a 60-second cooldown after a hint-only boost ends so apps cannot chain 20 s windows). User settings `perf.loadBoost` and `perf.official` remain the master switches (no effect when off, when unfocused, or when overclock is active; returns `NXN_OK`). Invalid values return `NXN_ERR_INVALID`; a stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- **Once-per-app GL extension log:** Opening a windowed GL context (`nxn_display_open`) logs the GL extension string once per app ID, including `GL_ARB_get_program_binary=yes|no`. Any shader disk cache belongs in the port (writing to the app's data folder); `GL_ARB_gl_spirv` depends on the console GL driver (use the Vulkan path for SPIR-V).
- **All-thread hang report:** On a not-responding episode, the watchdog writes one hang report listing every registered app thread (`PC`, `SP`, and up to 24 frame-pointer stack frames, up to 64 threads, plus module build ID), skipped if a crash report is already in progress.
- **Port guidance:** Because kernel `KCodeMemory` is capped at **10** objects system-wide (`2` per `.nxvmod`, `2` per `.nxvlib`, `1` per JIT buffer; libraries cannot share one `KCodeMemory` object), statically link libraries into `.nxvmod` and allocate **1–2 large JIT buffers** (`nxn_jit_create`) to sub-allocate internally. When your port needs Vulkan, open a **pure Vulkan launcher window** (`<nexvyn/nxn_imgui_vk.h>` / `SDL_WINDOW_VULKAN`): the host Vulkan resolver (`nxn_vk_proc`) intentionally refuses Vulkan entry points while a GL display is open.

## Native SDK 1.3 for ports

Set `"minNative": "1.3"` when a package requires the [new imports](SDK_VERSIONS.md#native-sdk-releases).
Use the region abilities returned by `nxn_vm_get` for VM selection. On the display owner thread,
use the [GL pacing API](NATIVE_GRAPHICS.md) to set the interval and sample the compositor handoff.
Use `nxn_cpu_info_get` for CPU dispatch and core masks and `mainStackKiB` for the hosted main thread's stack (and, since OS 1.5.1, `threadStackKiB` for the default stack of pthreads).
The [limits reference](NATIVE_LIMITS.md) covers worker placement, wait APIs, JIT and diagnostics.

Use `nxn_input_pad_motion`, `nxn_input_pad_sticks` and `nxn_rumble_pad` with the same pad index as
`nxn_input_pad_poll`. Use `nxn_audio_stats_get` for per-stream underruns and estimated queued latency,
`nxn_thread_cpu_ns` for CPU time on the calling thread, and `nxn_stream_cancel` to drop queued prefetch blocks.
The [POSIX layer](NATIVE_COMPAT.md) adds the data-abort signal bridge and filesystem wrappers.

For Vulkan query and validation paths, use `vkEnumerate*`, `vkGetPhysicalDeviceFeatures2` and
`vkGetPhysicalDeviceQueueFamilyProperties` through the Vulkan instance dispatch. Check the actual
extensions, feature chains and queue families on the target. Console coverage of the N6 feature-chain
and timeline-semaphore cases is pending.

## Install

### Project creators

Start a native project with `python tools/nxv_native new <name> --template app|game|port|...` (below). The public
`SDK/Tools/nxv/nxv.py create` and `new` commands create script projects; see `SDK/AI_GUIDE.md` section 4.

1. Install devkitPro with the target packages. The tested versions are
   in `tools/toolchain.json`; `python tools/nxv_native doctor` compares them.
2. Python 3 (no other packages). CMake and Ninja come with devkitPro's shell.
3. Windows: the CLI runs the build inside devkitPro's msys2 shell by itself (`DKP_BASH` overrides its path). Linux and
   macOS: run inside an environment where `DEVKITPRO` is set.

## New, build, package, run

```
python tools/nxv_native new mygame --template game      # app | game | port | sdl2 | gl | emu-skeleton | decomp-skeleton | shared-lib
python tools/nxv_native build mygame                    # -> mygame/build/mygame.nxvmod (checked)
python tools/nxv_native lib mylib                       # a library-only project -> mylib/build/<name>.nxvlib
python tools/nxv_native package mygame                  # -> mygame/build/mygame.nxvapp
python tools/nxv_native run mygame --sd <SD card root>  # copies the bundle to <sd>/NexvynOS/Applications
```

- `build` options: `--abi` (kept for older scripts; the ABI is linked anyway), `--debug`, `--clean`, `--sysroot DIR` (extra libraries, below).
- `package` writes an `app.json` with `"runtime": "native"`, `"mode": "window"` (your `"fullscreen"` is kept),
  `"main": "<name>.nxvmod"`, `"minNative": "1.0"` and `"minSdk": "1.10"`, then packs the bundle with
  `tools/nxvapp_pack.py` (add `--sign key.pem` to sign it). Edit the project's `app.json` first: id, name, author,
  category, permissions. `minSdk` 1.10 is the script SDK that brought Native 1.0: older Nexvyn OS builds show the package
  as "needs a newer Nexvyn OS" instead of reading it as a script, so the packer refuses a native package without it.
- `python tools/nxv.py pack --delta old.nxvapp new.nxvapp` (source checkout only) makes a delta package (only the files that changed; the new
  package packed with `--stamp`) for the App Market's optional delta updates (`NXVAPP_FORMAT.md` 5c).
- `run` only copies files. It never starts an emulator or Nexvyn; you do that. Default SD root: the test env SD card
  (`_test_env/<flavor>/portable/sdcard`, set up after user consent with `tools/testenv.py setup --yes` in the OS repo
  or `SDK/Tools/nxvtest/testenv.py setup --yes` in the public SDK). Never use an emulator outside `_test_env/`.
  Each emulator job acquires its own slot (`testenv.py slots`) so parallel jobs run side by side, and starts minimized
  without focus (click its taskbar button to watch). Always test on the latest release `NexvynOS.nro` (`testenv.py nro --check` / `nro --update --yes` in the public SDK, or the current source build in the OS repo; old NRO only for an update-path test). After a run, open the key screenshots (`testenv.py shots`) and state in your final answer what the final screen shows; a run without looking is not a pass.
- Project layout: `CMakeLists.txt`, `src/`, `app.json`, `icon.png`. Optional `data/` and `romfs/` folders are packed
  next to the module.

Without the CLI: `cmake -S . -B build -DCMAKE_TOOLCHAIN_FILE=<kit>/toolchain/nexvyn-switch.cmake -DNEXVYN_KIT=<kit>`
inside the devkitPro shell. Meson users take `toolchain/nexvyn-switch.meson.ini` (it builds the ELF; make the `.nro`
with `elf2nro` and `nacptool`).

## Apps in Nexvyn OS (.nxvmod)

A native app runs inside Nexvyn OS, next to the other apps; Nexvyn OS keeps running. `"mode": "window"` opens a normal
window, `"mode": "fullscreen"` opens it covering the whole screen (Nexvyn OS's own fullscreen: menu bar and Dock hidden; the bar slides over the content only while the pointer rests at the top edge, and it stays hidden after entering full screen with the pointer up there until the pointer has left and come back, so the app needs no safe area).
It is one build: the user switches between the two while the app runs (Ctrl+Alt+F, the window menu, or the exit button
at the top of a full-screen window) and the app gets `NXN_EVENT_RESIZE`. `nxn_caps_get()` sets `NXN_CAP_WINDOWED` in both.
`"windowed"` is the older spelling of `"window"` and keeps working.

```
python tools/nxv_native build mygame                 # -> mygame/build/mygame.nxvmod (checked)
python tools/nxv_native package mygame               # app.json "mode": "window", "main": "mygame.nxvmod"
python tools/nxv_native check-win file.nxvmod        # identity, -fPIC, every import offered by Nexvyn OS
```

CMake: `-DNEXVYN_WINDOWED=ON` (what the CLI passes) builds every `nexvyn_add_nro()` target as a windowed module
from the same sources, or call `nexvyn_add_windowed(mygame SOURCES src/main.c)` yourself. Makefile projects: see
`examples/hello_gl` (`make windowed`, `make package-windowed`): `-fPIC` objects, then
`-shared -nostartfiles -nostdlib -Wl,-Bsymbolic -Wl,-z,now -Wl,-z,text -Wl,--hash-style=sysv
-Wl,--undefined=nxnwin_identity ... -lnexvyn_window -lgcc` (`make -C sdk/native/lib` builds `libnexvyn_window.a`).

```json
{ "id": "com.you.game", "name": "Game", "version": "1.0.0", "runtime": "native", "mode": "window",
  "main": "game.nxvmod", "window": {"width": 960, "height": 540, "resizable": true},
  "minNative": "1.0", "minSdk": "1.10", "targetSdk": "1.10" }
```

What changes for the app:

| Area | In a window |
|---|---|
| Imports | only Nexvyn OS's host import set: `nxn_*`, the C library (newlib libc / libm, POSIX and pthreads of libsysbase) and a small libnx subset (threads, mutexes, sleep). Anything else (SDL, EGL, libnx services) is refused at start with "missing symbol". C++ (libstdc++, exceptions, RTTI) is linked into the module; `thread_local` requires `native.windowedTls` (`NXN_CAP_TLS`, see Shared libraries below). |
| GL | load GL through `nxn_display_proc` (glad: `gladLoadGLLoader((GLADloadproc)nxn_display_proc)`; `eglGetProcAddress` answers the same). Framebuffer 0 is the window's frame. Do not link `libGLESv2` / `libEGL` directly. |
| Display | `nxn_display_open(NULL, ...)` = the window's content size; `NXN_EVENT_RESIZE` when the window changes, follow it with `nxn_display_resize`. `nxn_display_swap` paces to Nexvyn OS's frames (a minimized window slows the app down). |
| Input | only while the window has focus (`NXN_EVENT_FOCUS`); touch in surface pixels. HOME, L + R (hold) and + with - stay with Nexvyn OS. |
| Closing | the close button sends `NXN_EVENT_QUIT` and makes `nxn_should_quit()` true; return from your entry within 5 seconds or the app is stopped. |
| Process calls | `exit` / `abort` / a failed `assert` end only the app; `atexit` handlers run when the app ends; `chdir` is refused. |
| POSIX and sockets | link the compatibility layer (`nexvyn_use_compat()`, `NATIVE_COMPAT.md` "In a window"): pipes, `poll`, `mmap`, signals, an own environment and working directory, all released when the app ends. BSD sockets need `"network"` in `app.json` `"permissions"`; without it every call fails with `EACCES`. |
| Shared libraries | `nxn_lib_open` / `dlopen` load the package's `.nxvlib` files with setting `native.windowedLibs` (`NXN_CAP_SHARED_LIBS`; off: `NXN_ERR_UNSUPPORTED`). `thread_local` (`native.windowedTls`, `NXN_CAP_TLS`) and C++ exceptions (`native.windowedEh`, `NXN_CAP_CXX_EXCEPTIONS`) work in the module and its libraries when those settings are on (default on for apps with `"minNative": "1.1"` or later, off for 1.0 apps; a value set explicitly holds for every app; verified in the emulator only, not yet on a console); the kit builds every object with `-mtls-dialect=trad -ftls-model=global-dynamic` and links `crtend.o` last (Makefile projects do the same). |
| JIT and fastmem | `nxn_jit_*` (code memory, rw + rx views; setting `native.windowedJit`, `NXN_CAP_JIT`), `nxn_fault_handler_set` (app data aborts after VM write-watch; `native.windowedFaultHandler`, `NXN_CAP_FAULT_HANDLER`), `nxn_mem_guard` (guard pages in the app's heap; `native.windowedGuardPages`, `NXN_CAP_GUARD_PAGES`). All are on by default since OS 1.4.4 (an explicit `false` turns a path off and the calls answer `NXN_ERR_UNSUPPORTED`; console verification is `NOT_RUN`); keep an interpreter / slow path. When `app.json` declares `"grants"` (e.g. `"grants": ["jit", "fault"]`), both the global setting and the matching grant entry are required; manifests without `"grants"` keep the setting-only rule. Auto-commit on VM backends A and P uses `native.windowedFaultHandler` (plus `"fault"` when `"grants"` is present) and `NXN_CAP_VM_AUTO_COMMIT`. Keep x17 out of JIT memory instructions that may fault because the resume path clobbers it. |
| 3D collision | `nxn_phys_*` (`nxn_phys.h`, `NXN_CAP_PHYS`, setting `native.phys`, on by default): worlds of meshes and boxes, raycast / sweep / overlap, capsule character controllers, triggers; the core of the script SDK's `phys.*` (SDK 1.15). Inside Nexvyn OS only: a stand-alone `.nro` gets `NXN_ERR_UNSUPPORTED`. |
| 3D navigation | `nxn_nav_*` (`nxn_nav.h`, `NXN_CAP_NAV`, setting `native.nav`, on by default): a walkable grid baked from an `nxn_phys` world on a worker thread, A* paths, blockers and cost areas, walking agents with re-planning; the core of the script SDK `nav.*` (SDK 1.15). Inside Nexvyn OS only: a stand-alone `.nro` gets `NXN_ERR_UNSUPPORTED` |
| Memory | the app's `malloc` / `free` / `realloc` / `memalign` / `strdup` come from the app's own heap, not Nexvyn OS's: when the app ends clean, the whole heap goes back in one step, so a leak never outlives the app. There is no fixed limit: the heap grows while the system has memory, and `malloc` returns `NULL` (`errno` = `ENOMEM`) when only the reserve Nexvyn OS needs to keep running is left (the `nxn_*` calls then answer `NXN_ERR_NO_MEMORY`). Optional `"memory"` in `app.json` (MB, 1 to 16384) is the heap the app wants: if that much is not free at the start, Nexvyn OS says so ("needs X MB, Y MB are free; close some open apps") and does not open the app; if it is, the memory is set aside for the app. Memory the C library allocates itself (`fopen`, `asprintf` ...) is not part of the app's heap. |
| Crashes | a fault in any thread of the app closes its window ("<app> stopped"), writes the crash line to its log and a report to `System/Logs/Crashes`; Nexvyn OS keeps running. The app still shares Nexvyn OS's process: a wild write can damage it, and there is no kernel memory isolation. |

Settings `native.windowed` (default on) turns windowed native apps off; `native.enabled` turns both modes off;
`native.windowedArena` is the global override. When unset, `minNative` 1.1 or later gets an arena and older packages use the OS allocator. In OS 1.4.6, `native.windowedArenaByApp` is a settings object whose keys are exact app IDs and whose values are booleans. For example, `{"native":{"windowedArenaByApp":{"example.port":false}}}` disables the arena for that port on its next launch. From OS 1.4.71 a package can decide for itself: `"allocator": "system"` in `app.json` selects the OS heap for that app (a port that needs one large contiguous block) and `"allocator": "arena"` asks for the arena; the field beats both settings and the launch log names the allocator used. Leave the port's `minNative` as declared to keep its existing TLS behavior. From OS 1.5.1 an app on the OS allocator (either way) has its live blocks recorded, and the ones it leaves are given back when it ends, crashes or is stopped (a block holding a paused thread's state stays, as with the arena); still free your memory on a normal exit. `native.memoryReserveMB` (default 64) is
the memory the apps' heaps leave free for Nexvyn OS.

## Examples

- `examples/hello_gl`: the smallest app (GL, input, tone, files, crash tests).
- `examples/showcase`: every Native SDK feature with live self-tests and a `showcase_report.txt` (windowed, Dear ImGui). `python sdk/native/examples/showcase/package.py`.
- `examples/scenes`: windowed 3D scene viewer (worker-thread streaming, PBR, shadow map, culling) for baked FBX scenes you provide. `python sdk/native/examples/scenes/package.py`.
- `examples/vk_model`: native Vulkan demo: an FBX model baked at package time, drawn 10 times with instancing, an ImGui Vulkan overlay (triangles, draw calls, FPS, frame time) and `VKMODEL:` log lines. `python sdk/native/examples/vk_model/tools/package.py MODEL.fbx`.
- `examples/thread_timing`: measures `nxn_cpu_info_get`, `nxn_time_ns` resolution, `nxn_sleep_ns` / `pthread_cond_timedwait` / `svcWaitForAddress` overshoot, wake-up latency, and `nxn_jit` W^X write cost (`THRT` markers).
- `examples/io_demo`: exercises per-pad motion, sticks and HD rumble, audio stream stats, `nxn_stream_cancel` and `nxn_thread_cpu_ns`, logging `IOD key=value` lines and `IOD END`.
- `examples/sdl3_gpu_demo`: SDL3 GPU API demo on the Nexvyn Vulkan 1.3 driver: creates a Vulkan window and `SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_SPIRV, ...)`, uploads a 64x64 RGBA8 texture, renders it to an off-screen texture using precompiled SPIR-V shaders, blits to the swapchain, presents frames and logs `SDL3G key=value` lines.

## Assets: `nxv-asset`

`python tools/nxv_asset bake IN.fbx|IN.glb|IN.gltf -o OUT --name NAME` turns a 3D file into the two files the runtime loads fast:
`NAME.nxsc` (materials, chunks of 16 m cut by material, vertices with tangents, indices, camera and sun if the file has them)
and `NAME.nxtx` (every texture resized to a power of two, with mips, block-compressed: BC1 base colour, BC3 with alpha, BC5
normals; the target GPU decodes them natively). `python tools/nxv_asset check FILE.nxsc|FILE.nxtx...` verifies baked files.
Needs Python 3 with numpy, Pillow and etcpak; FBX also needs a host C compiler (gcc, clang or MSVC), GLB / glTF do not. The
tool never crashes on a damaged file: it prints one `nxv-asset: error:` line, exits with 1 and leaves no half-written output
(it is tested with truncated, bit-flipped and garbage files; the `nxv_asset` tool belongs to the Nexvyn OS source checkout, not to this kit). The BC texture path itself is verified on a console later (emulator evidence covers loading).

## Shader validation

The Native SDK CLI can validate a GLSL or ESSL shader with glslang. It can also compile
GLSL to Vulkan 1.3 SPIR-V and validate it with SPIRV-Tools. Install the host tools and put
them on PATH or pass `--glslang` and `--spirv-val` with the executable paths.

```sh
python tools/nxv_native shader shaders/triangle.vert --target gl
python tools/nxv_native shader shaders/triangle.vert --target vulkan -o build/triangle.vert.spv
```

Create the output directory first. Use `--stage` when the filename does not identify the
shader stage. The Vulkan command replaces the output only after validation succeeds.

### Experimental Clang profile

The `clang-build` command builds an explicit list of C or C++ sources into a windowed
module with Clang 20.1.8 and devkitA64's PIC libstdc++. It supports C++17, 20 and 23.
Pass the LLVM root containing `bin/`. An optional `--sysroot` adds the assembled native
sysroot's windowed headers. The SDK checks the resulting ELF before replacing
the output. The existing loader rejects the TLSDESC relocations Clang emits for
`thread_local`, so use the default GCC profile for modules that need that feature.

```sh
python tools/nxv_native clang-build hello src/main.cpp --llvm /path/to/llvm --std 20
```

### Memory budget

Check `NXN_CAP_MEMORY_BUDGET` before calling the hosted memory budget API. Initialize an
`nxn_memory_budget` with `NXN_STRUCT_INIT` and call `nxn_memory_budget_get` to read the cached
free heap, shell reserve and estimated bytes available above that reserve.
`nxn_memory_budget_request(bytes)` checks whether a desired working set fits the current
estimate. It creates no reservation. Handle allocation failure independently.
On an older host, use weak imports and check that the functions are present. Standalone
builds return `NXN_ERR_UNSUPPORTED`.

Clocks and temperature (OS 1.5.1, read only): check `NXN_CAP_POWER_THERMAL` (bit 45), initialize an
`nxn_power_thermal` with `NXN_STRUCT_INIT` and call `nxn_power_thermal_get`. It fills the current CPU, GPU and
memory clocks in Hz, the SoC and board temperatures in thousandths of a degree (`INT32_MIN` unknown), the load per
core and of the GPU (`-1` unknown), the clock kind (`NXN_CLOCK_DEFAULT`, `_OFFICIAL`, `_BOOST`, `_OVERCLOCK`), the
thermal step-downs and the dock state: the numbers of the performance overlay, refreshed about once a second. It
changes nothing and needs no permission. An emulator and a stand-alone `.nro` return `NXN_ERR_UNSUPPORTED` (the bit
is off there). Use it to adapt quality (frame skip, resolution) and to put the clocks in a bug report.

Signatures (`<nexvyn/nxn_sys.h>`): `nxn_result nxn_memory_budget_get(nxn_memory_budget* out)` and
`nxn_result nxn_memory_budget_request(uint64_t working_set_bytes)`. The struct has `free_heap_bytes`,
`shell_reserve_bytes` and `available_bytes` (free heap minus the shell reserve, never below zero).
`nxn_memory_budget_get` answers `NXN_ERR_NOT_READY` while no sample exists; `nxn_memory_budget_request`
answers `NXN_ERR_NO_MEMORY` when the request exceeds the estimate. `NXN_OK` is not a guarantee: other apps
can take the memory before you allocate.

```c
#include <nexvyn/nxn_sys.h>

nxn_memory_budget mb = NXN_STRUCT_INIT(nxn_memory_budget);
if (nxn_memory_budget_get(&mb) == NXN_OK)
    nxn_log(NXN_LOG_INFO, "available %llu MiB", (unsigned long long)(mb.available_bytes >> 20));

uint64_t want = 192ull << 20;                  // texture cache + level data
if (nxn_memory_budget_request(want) == NXN_ERR_NO_MEMORY)
    want = 96ull << 20;                        // choose the smaller quality tier
```

## NexGFX in a native app (`nexgfx_native.h`)

Native apps draw baked 3D scenes (`nxv-asset`, above) with Nexvyn's PBR renderer through a small versioned C API, `ngfx_*`:
`ngfx_device_create` (in the app's own GL context), `ngfx_device_prepare` (builds the shader programs, one per call, behind your
progress bar), `ngfx_scene_load` / `ngfx_scene_step` (a worker thread reads and checks the files, `step` uploads a little per frame:
no stall), `ngfx_scene_info_get`, `ngfx_render` (sky, metallic-roughness PBR with normal / emissive maps, one sun with a fitted PCF
shadow map, hemisphere ambient, fog, alpha test and blend, ACES tone mapping, optional FXAA, render scale; into the window or any
FBO), `ngfx_scene_free`, `ngfx_device_destroy`. Handles are opaque, every struct starts with `size`, functions are only added.
- **Where it lives.** Add `sdk/native/nexgfx/nexgfx_native.cpp` to the SOURCES and put `sdk/native/nexgfx` and glad on the
  include path (see `examples/scenes/CMakeLists.txt`). That file is a thin shell plus a copy of the renderer: `ngfx_device_create`
  first asks Nexvyn OS for its renderer (`nxn_ngfx_backend`, a versioned table, `nexgfx_backend.h`) and uses the copy in your app
  when the system has none, has it turned off (`native.ngfxHost`) or answers another generation. You call the same `ngfx_*`
  functions either way; your log says which one draws (`ngfx backend: host gen 1 (gl)` or `ngfx backend: static`). Both draw
  into your own GL context (`nxn_display_open`) through your entry points (`nxn_display_proc`), so the GPU lock that keeps the
  shared command stream safe applies as for any app GL, and Nexvyn OS's own NexGFX (bound to the desktop's context) is never
  touched. When Nexvyn OS gets a faster graphics backend, apps built with this shell get it without being rebuilt; apps that
  call GL directly stay on Mesa GL. If you pass your own GL loader (`ngfx_device_desc.get_proc`), the copy in your app is used.
- **Feature bit.** `NXN_CAP_NEXGFX` (bit 23): the window's GL context offers what the device needs (OpenGL 4.3 core). Without it
  `ngfx_device_create` fails with a plain message.
- **Damaged files.** The loader checks every count, offset and index of a `.nxsc` / `.nxtx` before it copies or uploads anything:
  a damaged file ends as `NGFX_ERR_FORMAT` in `ngfx_scene_step`, never as a crash or a bad GPU read.
- **Games are not templates.** NexGFX draws what you give it; its sky, light and tone are defaults, not an art direction. No menu or
  HUD comes with it: build those from your own fonts, layouts and shaders.
- **Proof.** `examples/scenes` draws its scenes through `ngfx_*` (the only GL it keeps is its Dear ImGui overlay); the showcase row
  "NexGFX native" draws a triangle and checks the pixels. Not in the script SDK yet (`g3d.*` stays the script face): the native C
  API has no Lua / JavaScript / Python twin, tracked as a parity debt.

## OS sound mixer and button mapping (`nxn_audio.h`, `nxn_input.h`)

Two thin calls onto things Nexvyn OS already has, for windowed apps (without the cap they return `NXN_ERR_UNSUPPORTED`):
- **`nxn_sfx_play` / `nxn_tone` / `nxn_sfx_stop_all` (`NXN_CAP_MIXER`).** Short effects and synthesized tones on the OS mixer: no stream
  of your own, the user's volume applies, and the sounds stop when the window closes. `nxn_sfx_play` takes a system sound name
  ("click", "notify") or a file path (wav, ogg, mp3). The calls only queue the sound for the OS main thread, so they never wait for
  the mixer or for a file; a sound that cannot be played is logged, not reported. Music, mixing your own PCM and 3D sound stay with
  `nxn_audio` (your stream) or your own mixer.
- **`nxn_input_action_buttons` (`NXN_CAP_INPUT_ACTIONS`).** The `NXN_BTN_*` mask of the physical buttons the user mapped to a
  function in Settings > Controllers ("select", "back", "context", ...; names in `nxn_input.h`). An app that wants "confirm" and
  "cancel" on the user's own buttons tests the mask against `nxn_input_state`. It is a per-window snapshot the OS main thread
  refreshes when the mapping changes, so it is cheap and safe from any app thread. It is not a rebinding system for your game: a game
  keeps its own action map (and can start from this one).

## Vulkan in the native kit

Native Vulkan is on by default since 1.4.0 and verified on the console with the `vk_canary` example and the GPU load test
(`gpu_stress`). It is available only when the driver check at start passes: never depend on it without a GL fallback. A game port that uses Vulkan
(vkQuake, for example) is not confirmed on the console yet.

**Availability.** Two things must be true: the Nexvyn OS build has Vulkan compiled in (every release build since 1.4.0 does), and the driver
check that runs at every start passes. Vulkan is on by default; the hidden numeric setting `native.vulkanOff` = `1` (read at start) turns it off
for troubleshooting. Only when the check succeeds does the system advertise `NXN_CAP_VULKAN` (and `NXN_GFX_API_VULKAN` in the caps snapshot).
`"vulkan": true` in `app.json` only declares that the module is Vulkan aware (the packer runs its import check); it
does not switch Vulkan on. In the app:

```c
#include <nexvyn/nxn_vk.h>

if (nxn_vk_available()) {           // NXN_CAP_VULKAN + NXN_GFX_API_VULKAN + weak nxn_vk_proc resolver
    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    uint16_t maj = 0, min = 0;
    nxn_caps_get(&caps);
    nxn_caps_gfx_version(&caps, NXN_GFX_API_VULKAN, &maj, &min);   // advertised maximum; check it before use
    start_vulkan_renderer();
} else {
    start_gl_renderer();            // always keep this path
}
```

**Fallback.** When Vulkan is absent, `nxn_vk_available()` returns 0 and the weak `nxn_vk_proc` is `NULL`. An SDL2
window created with `SDL_WINDOW_VULKAN` fails and `SDL_GetError()` says `Vulkan is not available on this system`.
Decide between Vulkan and GL before you create a window (one SDL window per app): the host Vulkan resolver (`nxn_vk_proc`) refuses Vulkan
proc resolution while a GL display is open, so ports that need Vulkan must use a pure Vulkan launcher window
(`<nexvyn/nxn_imgui_vk.h>` / `SDL_WINDOW_VULKAN`).

**Swapchain and usage rules.** Window surfaces are strict; a swapchain that breaks a rule fails at creation:
- Format `VK_FORMAT_R8G8B8A8_UNORM` with `VK_COLOR_SPACE_SRGB_NONLINEAR_KHR`.
- Present mode `VK_PRESENT_MODE_FIFO_KHR` only (vsync paced).
- 2 or 3 images (`minImageCount` 2..3), one array layer, identity pre-transform, opaque composite alpha, no `pNext`, no flags.
- Image usage may combine only `VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT`, `VK_IMAGE_USAGE_TRANSFER_SRC_BIT` and
  `VK_IMAGE_USAGE_TRANSFER_DST_BIT`. Any other flag (storage, sampled, input attachment ...) is refused: render to your own
  image and blit it, or draw into the swapchain image as a color attachment.
- Read the surface capabilities for the extent; they report the window's current content size.

**Window resize.** Vulkan windows follow the content size. After a resize (or when the window is suspended and comes back)
the old swapchain reports `VK_ERROR_OUT_OF_DATE_KHR` (acquire or present). Wait for the device to be idle, read the surface
capabilities again, and create a new swapchain with the old one in `oldSwapchain`. Destroy the swapchain and the surface
before you destroy the SDL window.

**Pipeline cache between launches.** Nexvyn OS keeps a disk copy of each app's `VkPipelineCache` in the app's data
folder and seeds a new cache from it, so shaders compiled in an earlier run are not compiled again. This only happens when
you create the cache with no initial data (`initialDataSize` 0); if you pass your own blob, yours is used and nothing is
seeded. The copy is written when the cache is destroyed or the app exits, only if something new was compiled, and is
limited to 8 MiB; a blob with a different driver header is ignored. Create one cache early, use it for every pipeline and
destroy it on exit. Do not rely on the cache for correctness.

The SDK builds optional link-time `vk*` shims into `libnexvyn_window.a` with
`NEXVYN_VK_SHIMS=1` and the `vulkan-headers` sysroot recipe. Try the `vulkan`
template, the `hello_vk` instance probe, the windowed and fullscreen
`vk_canary` example, or the `vk_model` example (instanced model, depth buffer, ImGui overlay). The `vkquake` port is a separate `.nxvapp` package with a
host build and package result. Its Vulkan gameplay requires an enabled host and is not yet confirmed on the console.

Windowed SDL2 uses the host lookup and accepts a null library path. Create an
`SDL_WINDOW_VULKAN` window, query its required instance extension
(`VK_KHR_surface`), and use `SDL_Vulkan_CreateSurface`. The adapter supports
one SDL window per app. Destroy the swapchain and surface before destroying
the SDL window. When support is missing, library load reports
`Vulkan is not available on this system` through `SDL_GetError()`.

Build the surface probe separately from the default SDL2 checks. It uses
function pointers from SDL and requires only the optional Vulkan headers.

```sh
python sdk/native/sysroot/build.py vulkan-headers sdl2-nexvyn
NEXVYN_SDL2_CHECK_VULKAN=1 NEXVYN_VK_SHIMS=0 python tools/nxv_native build sdk/native/examples/sdl2_check
```

The probe logs `N5SDL:` lines and reports success after creating and destroying
a surface across two consecutive SDL windows, or after checking the expected
unavailable error on a host without Vulkan.

The Dear ImGui Vulkan backend is opt-in for compile checks (a build choice, not a runtime setting). Set
`NEXVYN_IMGUI_VULKAN=ON` and point `NEXVYN_IMGUI_VULKAN_BACKENDS` to
the `backends` directory from Dear ImGui 1.91.5. With the Vulkan headers
in the sysroot, `<nexvyn/nxn_imgui_vk.h>` exposes `nxn_imgui_vulkan_init`,
which loads the renderer functions through host dispatch. The caller
supplies its Vulkan instance and device and owns rendering and teardown.
See the Vulkan section of `SDK/AI_GUIDE.md` (10.4) for the capability check, the instance probe and the
manifest flag.

## SDL2 in a window

Most ports and games are SDL2 programs. Inside Nexvyn OS an SDL2 program needs no changes: the kit ships an SDL2 (the
devkitPro target fork of SDL 2.28 with the Nexvyn OS drivers added, `sdk/native/sdl2/`) that talks to the window through
`nxn_*` instead of libnx, EGL and audren. It links into the app statically, so the module imports nothing outside the host
import set. `nxv-native build` picks it up for every project that includes SDL (`pkg_check_modules(SDL2 ... sdl2)`);
build it once with `python sdk/native/sysroot/build.py sdl2-nexvyn` (it goes to `<sysroot>/windowed`, which only
window builds look at: a `--exclusive` build keeps the portlibs SDL2). The same source builds in both ways; the templates
`sdl2` and `gl` do. `examples/sdl2_check` is the
self-test: it exercises every part below and writes `sdl2_check_report.txt`.

| SDL2 part | What happens in a Nexvyn OS window |
| --- | --- |
| Video | One window uses the Nexvyn OS content area. Vulkan windows follow the content size. For GL, `SDL_WINDOW_FULLSCREEN` / `RESIZABLE` windows follow the content size and fixed-size windows keep their size and are scaled by the host. Driver name `nexvyn`. |
| GL | `SDL_GL_CreateContext` makes the app's `nxn_display` context: OpenGL ES (default 2.0, asks for 3.0 / 3.1 / 3.2 work) or core profile 4.3. No compatibility profile, one context. `SDL_GL_SetSwapInterval(0)` / `(-1)` / `(1)` succeed; a window paces to the OS frame (vsync) and does not wait only when the developer setting `perf.uncapped` is on, so `SDL_GL_GetSwapInterval()` answers 1 (the app cannot switch the wait off by itself). `SDL_GL_GetAttribute(SDL_GL_DEPTH_SIZE / STENCIL_SIZE)` answer the real buffer, 24 and 8. `SDL_GetCPUCount()` is the core count of the process mask (3 on a console). `SDL_Renderer` (OpenGL ES 2) works. `glDrawArrays`-style direct calls link too: `libnexvyn_window.a` carries every ES 3.2 entry point, and every OpenGL core 1.0 - 4.3 entry point ES lacks (`glPolygonMode`, `glClearDepth`, `glDepthRange`, `glGetTexImage` ...; 184 of them, `nxwin_glcore.c`, generated by `tools/gen_gles_shim.py`): a desktop-GL port links with no wrapper. They resolve through `nxn_display_proc` like the rest; a call the driver does not have does nothing (check `glGetString(GL_VERSION)` and extensions as on a PC). |
| Audio | any format and rate (SDL converts); a push stream in Nexvyn OS's mixer with at most two SDL buffers queued (`SDL_AudioSpec.samples`), measured 42.7 ms for 1024 samples at 48 kHz. No capture. |
| Controller | one pad, 16 buttons (the order of `NXN_BTN_*`) and 4 axes; the game controller mapping is built in. Empty while the window has no focus. |
| Touch, mouse, keyboard | touch fingers (`SDL_FINGERDOWN` ...; SDL also makes mouse events from them), the USB mouse / Nexvyn OS pointer (position, buttons, wheel, relative mode), the USB keyboard (HID usage = SDL scancode, modifiers, `SDL_TEXTINPUT` after `SDL_StartTextInput`). |
| Lifecycle | `SDL_QUIT` when the window closes; `SDL_APP_WILLENTERBACKGROUND` ... `SDL_APP_DIDENTERFOREGROUND` on sleep / HOME menu. |
| Files | `SDL_GetBasePath` = the package folder (read-only), `SDL_GetPrefPath` = the app's data folder. |
| Not there | Power info, haptics, sensors, `SDL_LoadObject`, a second window. SDL threads keep the priority Nexvyn OS gave them (`SDL_SetThreadPriority` does nothing). |

### Worker scheduling hints

`nxn_thread_hint_request` in `nxn_sys.h` sets an app-wide hint for future worker threads in a windowed native app.
It returns the granted core count and can also report the granted priority class. A zero request clears the hint
and restores the default policy for subsequent workers. Already running threads keep their placement and priority.

In both docked and handheld modes, the host reserves core 0 for the shell, its input loop and the system audio
mixer. Core 3 is reserved for the system. The host grants up to two cores from 1 and 2, subject to the process
affinity mask. With an active grant, the host honors explicit worker core requests within the grant. It remaps
explicit requests for core 0 and other placements outside the grant across the granted cores. Normal workers run
at priority 0x2D or lower. Throughput workers run at 0x30 or lower for sustained background
work. These priorities are below the shell (0x2C) and the system audio mixer (0x2B when its priority change succeeds).
The app main thread keeps its existing policy. The grant is advisory and shares CPU time with other work. If the
kernel refuses the selected placement, thread creation retries with the default core and the same priority limit.

Without a hint, from OS 1.5.0 workers that ask for the default core (`nxn_thread_start` with the default core, SDL
audio) run on the worker core the main thread does not use (core 2 while the main thread is on core 1), so they no
longer share core 0 with the shell. pthreads and `std::thread` are not placed by this setting or by the hint: libnx
creates them at priority 0x3B and then allows them on the whole process mask, after the OS chose a core. The owner
setting `native.workerAffinity` (OS 1.5.1, read at app start) changes that: `free` (default for now, pending a
console measurement) leaves them on any core of the mask, `app` keeps them on cores 1 and 2 (the kernel balances),
`pinned` gives each one core. Core 0 and core 3 are never given by `app` or `pinned`. When the process mask offers no
such core, workers stay on the default core. The owner setting
`native.workerCore` overrides this: `0` restores the old default core, `1` or `2` picks a core, `-1` follows the
main thread. A hint still takes precedence for the threads created while it is active.

Build with the updated kit and use the same `minNative` required by the app's other imports. The kit's weak host
import lets an older OS run the app with a grant of zero cores and normal priority. Standalone apps return the same
values. Check the grant before sizing parallel work.

### Thread placement and classes (OS 1.5.4)

`nxn_cpu_worker_mask()` returns the cores an app thread may be placed on: cores 1 and 2 of the process (`0x6`) inside
Nexvyn OS. Core 0 (Nexvyn OS's main thread and the audio mixer) and core 3 (the system) are never given; a stand-alone
`.nro` owns cores 0 to 2. `nxn_thread_set_affinity(thread, core_mask)` restricts a thread to those cores (the lowest
core of the mask becomes its preferred core). `thread == NULL` is the calling thread, so a `pthread_create` or
`std::thread` thread can place itself; the compat layer maps `pthread_setaffinity_np` and `sched_setaffinity` (with
`cpu_set_t` and the `CPU_*` macros) to it. A mask that is empty or holds a core outside the worker mask returns
`NXN_ERR_DENIED` (`EINVAL` through the compat layer); a pointer that is not a running thread of the app returns
`NXN_ERR_INVALID`. The placement stays until the next call (`native.workerAffinity` applies only when a thread starts).

`nxn_thread_set_priority(thread, cls)` moves a thread to a class, defined by behaviour: `NXN_THREAD_CLASS_WORKER`
(0x3B, time-sliced with the other workers: any CPU-bound loop, an emulator's CPU thread), `NXN_THREAD_CLASS_APP`
(0x2E, runs before workers and must block every frame or it starves them) and `NXN_THREAD_CLASS_AUDIO` (0x2D, short
bursts that block between two periods). Every class stays below Nexvyn OS's main thread (0x2C) and the mixer (0x2B).
`nxn_thread_start` can start a thread in a class: set `params.class_given = 1` and `params.thread_class`; without it
the thread starts at 0x2D as before (an `APP`-like level that does not time-slice, so a busy loop there holds its core).

Check `NXN_CAP_THREAD_AFFINITY` (bit 46) and `NXN_CAP_THREAD_CLASS` (bit 47) first: these functions are new imports,
so a module that calls them directly does not load on Nexvyn OS 1.5.3 or older. The compat layer's affinity calls use
weak imports and answer `ENOSYS` there instead.

```c
nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
nxn_caps_get(&caps);
if (caps.features & NXN_CAP_THREAD_AFFINITY) {
    uint32_t cores = nxn_cpu_worker_mask();                  // 0x6 inside Nexvyn OS
    nxn_thread_set_affinity(NULL, cores & 0x4);              // this thread on core 2 only
}
if (caps.features & NXN_CAP_THREAD_CLASS) nxn_thread_set_priority(NULL, NXN_THREAD_CLASS_WORKER);
```

Time on the CPU: read the counter with `armGetSystemTick()` (`mrs cntpct_el0`) or `nxn_time_ns`. Never read
`cntvct_el0`: the console traps it (ESR EC 0x18) and the app crashes; the emulator does not trap it, so the bug only
shows on a console. The crash report names it ("trapped system register access: CNTVCT_EL0").

The SDL2 source is zlib licensed; the added drivers are marked as altered source (`sdk/native/sdl2/overlay`).

Signature (`<nexvyn/nxn_sys.h>`): `uint32_t nxn_thread_hint_request(uint32_t worker_cores, nxn_thread_hint_priority priority,
nxn_thread_hint_priority* granted_priority)`; priorities are `NXN_THREAD_HINT_NORMAL` and `NXN_THREAD_HINT_THROUGHPUT`.
Call it before you start the workers.

```c
nxn_thread_hint_priority got = NXN_THREAD_HINT_NORMAL;
uint32_t cores = nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &got);   // 0..2 granted, advisory
int workers = cores ? (int)cores : 1;      // 0 on older hosts or standalone: plan for one worker
start_worker_threads(workers);
// when the load ends: nxn_thread_hint_request(0, NXN_THREAD_HINT_NORMAL, NULL);
```

## SDL3 and GPU API in a window

SDL2 and SDL3 install side by side in the windowed sysroot. Use `include/SDL2` and `libSDL2.a` for SDL2, or `include/SDL3`, `libSDL3.a`, `sdl3.pc` and the SDL3 CMake config for SDL3. Link one SDL major version per module.

- **Build the recipe:** `python sdk/native/sysroot/build.py sdl3-nexvyn` (devkitPro `switch-sdl-3.4` fork, pinned by commit and SHA-256 in `sdk/native/sysroot/recipes.json`, patched with `sdk/native/sysroot/patches/sdl3-nexvyn.patch`). Zlib licensed; the added Nexvyn OS drivers (`video`, `audio`, `joystick`, `filesystem`) call only `nxn_*` and host Vulkan WSI hooks so windowed `.nxvmod` modules stay inside the host import set.
- **Vulkan hooks:** `Vulkan_LoadLibrary`, `Vulkan_UnloadLibrary`, `Vulkan_GetInstanceExtensions`, `Vulkan_CreateSurface`, `Vulkan_DestroySurface` and `Vulkan_GetPresentationSupport` wire through the weak `nxn_vk_proc` boundary (`<nexvyn/nxn_vk.h>`), matching the SDL2 Vulkan adapter. Swapchain creation follows the host surface's `currentExtent` (`VK_FORMAT_R8G8B8A8_UNORM`, `VK_PRESENT_MODE_FIFO_KHR`, 2-3 images, `COLOR_ATTACHMENT | TRANSFER_DST`).
- **SDL3 GPU API requirements:** The Vulkan backend of `SDL_CreateGPUDevice` requires `VK_KHR_swapchain` and `VK_KHR_maintenance1` (both advertised by the host dispatch) and the Vulkan 1.0 features `independentBlend`, `imageCubeArray`, `depthClamp`, `shaderClipDistance`, `drawIndirectFirstInstance` (plus `sampleRateShading` and `samplerAnisotropy`). Shaders are **SPIR-V only** (`SDL_GPU_SHADERFORMAT_SPIRV`): compile GLSL/HLSL offline and ship precompiled SPIR-V bytecode. The example uses `glslang -V --target-env vulkan1.0 --spirv-val` so its shaders match the API version requested by the default SDL3 Vulkan device creation path.
- **Example:** `sdk/native/examples/sdl3_gpu_demo` (`pkg_check_modules(SDL3 REQUIRED IMPORTED_TARGET sdl3)`). Check `nxn_vk_available()` before creating a Vulkan window/GPU device so hosts without Vulkan exit cleanly or fall back to GL. On the emulator, Vulkan runs in handheld mode only (N5); console runs cover both handheld and docked.

```sh
python sdk/native/sysroot/build.py sdl3-nexvyn
python tools/nxv_native build sdk/native/examples/sdl3_gpu_demo --windowed
```

## Windowed JIT, fault handler and guard pages (`nxn_jit.h`)

For recompilers and fastmem. Everything is optional and on by default since OS 1.4.4: each path sits behind a setting
(`native.windowedJit`, `native.windowedFaultHandler`, `native.windowedGuardPages`; capabilities `NXN_CAP_JIT`,
`NXN_CAP_FAULT_HANDLER`, `NXN_CAP_GUARD_PAGES`). With the setting set to `false`, the calls answer `NXN_ERR_UNSUPPORTED`, so keep an
interpreter as the fallback. POSIX `PROT_EXEC` stays unsupported. In Native SDK 1.5, manifests that declare `"grants"`
(e.g. `"grants": ["jit", "fault"]`) require both the global setting and the matching grant entry; manifests without a
`"grants"` key retain the previous setting-only behavior. To stay within the 10-object system `KCodeMemory` ceiling,
allocate 1–2 large JIT buffers and sub-allocate inside the port, or use the shared code arena below.

- **Shared code arena (`native.jitArena`, on by default since OS 1.5.0).** Use OS 1.5.0 or later for port testing. Set
  `{"native":{"jitArena":false}}` in the settings file to disable it. Live small buffers can share a code-memory object
  and keep independent RW/RX offsets. New arenas reserve 4 to 32 MiB in 4 KiB granules. If padding prevents
  admission or mapping, the ordinary buffer path is tried. Near requests retain independent RX mappings
  with guard pages. The app destroys each returned handle with `nxn_jit_destroy`, and the host
  releases the backing object when its last buffer is destroyed. Keep the interpreter fallback.
  The arena is used when the setting is absent. A stored
  `false` keeps individually mapped buffers. Physical-console acceptance remains open.

- **RW/RX model.** `nxn_jit_create(bytes, &j)` returns a buffer with two views at different addresses: write through `rw`
  (never executed) and run from `rx` (never written). `nxn_jit_get` reads both pointers; call `nxn_jit_begin_write(j)` before
  writing; `nxn_jit_end_write(j, offset, len)` after writing and before running (cleans caches for that range. A zero length means from the offset to the end); `nxn_jit_destroy(j)` when done. Code with pc-relative data must be written for the `rx` address. In the emulator, the owner setting `native.jitStrictTest` (OS 1.5.4, never on a console) makes `rw` a separate copy that only `nxn_jit_end_write` ranges reach, and logs a buffer whose code differs from that copy when it is destroyed, so a missing `end_write` or a write through `rx` fails there too.
- **Limits.** Ordinary buffers and arena backing objects share a 64-object budget and a 512 MiB byte budget per app
  (OS 1.5.0; 256 MiB before; owner setting `native.jitMaxMB`, clamped 64..1024).
  The opt-in path can track up to 256 live carved buffers within that budget. Kernel capacity and free
  memory above the system reserve can limit allocations earlier (`NXN_ERR_NO_MEMORY`). Clean teardown
  returns the mappings. An unsafe stop can retain mappings while thread ownership is unresolved.
- **Your job.** The app serializes its own writes and executions: `nxn_jit_begin_write` is not a lock. No thread may run
  code in a buffer while it is rewritten or destroyed.
- **Fault handler.** `nxn_fault_handler_set(fn, user)` receives data aborts of app code on the faulting thread and may resume
  at `f->pc` (return 1) or let the app end (return 0). x17 is not restored on a resume from this handler (VM write-watch
  and auto-commit faults never reach it and keep x17). Apps with `targetNative` 1.4 or later also receive `BRK` / `UDF`
  traps (`NXN_FAULT_TRAP`); a trap that comes back at the same pc without another fault in between ends the app. The
  handler must be short, must not block and must not call `nxn_*` functions.
- **Guard pages.** `nxn_mem_guard(block, offset, len, mode)` with `NXN_GUARD_NOACCESS` or `NXN_GUARD_READONLY` on a
  page-aligned range inside your own `malloc` block (up to 32 ranges).

```c
nxn_jit* j;
if (nxn_capability_query(NXN_QUERY_JIT) == NXN_OK && nxn_jit_create(4 << 20, &j) == NXN_OK) {
    nxn_jit_info in = NXN_STRUCT_INIT(nxn_jit_info);
    nxn_jit_get(j, &in);
    nxn_jit_begin_write(j);
    memcpy(in.rw, code, n);
    nxn_jit_end_write(j, 0, n);
    ((int (*)(void))in.rx)();
} // else: interpreter
```

## Port input helper (`nxn_port_input.h`)

A header-only helper for ports of PC games and emulators. It turns the pad, the touch screen and the USB keyboard and mouse
into one event stream, so an engine that expects a mouse and keyboard needs one translation layer.

```c
#include <nexvyn/nxn_port_input.h>

nxn_pi_ctx pi;
nxn_pi_init(&pi, NXN_PI_PROFILE_RTS, 1280.0f, 720.0f);   // profile, view width, view height
// optional: pi.pinch_mode = NXN_PI_PINCH_EVENT_ONLY;   pi.rotate_deadzone = 0.12f;
// each frame:
nxn_pi_update(&pi, dt_sec);                              // polls input, fills the queue
nxn_pi_event ev;
while (nxn_pi_poll_event(&pi, &ev)) {
    switch (ev.type) {
    case NXN_PI_EV_MOUSE_MOVE:   engine_mouse_move(ev.x, ev.y, ev.dx, ev.dy); break;
    case NXN_PI_EV_MOUSE_DOWN:   engine_mouse_button(ev.button, 1, ev.x, ev.y); break;
    case NXN_PI_EV_MOUSE_UP:     engine_mouse_button(ev.button, 0, ev.x, ev.y); break;
    case NXN_PI_EV_MOUSE_WHEEL:  engine_wheel(ev.wheel_x, ev.wheel_y); break;
    case NXN_PI_EV_KEY_DOWN:     engine_key(ev.hid_usage, 1, ev.mods); break;
    case NXN_PI_EV_KEY_UP:       engine_key(ev.hid_usage, 0, ev.mods); break;
    case NXN_PI_EV_TEXT:         engine_text(ev.text); break;               // UTF-8, up to 63 bytes
    case NXN_PI_EV_PINCH:        engine_zoom(ev.pinch_delta, ev.x, ev.y); break;   // only in EVENT_ONLY mode
    case NXN_PI_EV_TWO_FINGER_TAP: break;           // a right click (down + up) follows in the stream
    case NXN_PI_EV_ROTATE:       engine_rotate(ev.angle_delta, ev.angle_total, ev.x, ev.y); break;
    case NXN_PI_EV_DOUBLE_TAP:   engine_double_tap(ev.x, ev.y); break;
    default: break;
    }
}
```

Profiles: `NXN_PI_PROFILE_GAMEPAD` (no bindings, gestures only), `NXN_PI_PROFILE_RTS` and `NXN_PI_PROFILE_CRPG` (left stick moves
a virtual cursor, triggers click) and `NXN_PI_PROFILE_FPS` (left stick as W/A/S/D, right stick relative mouse look, ZR / ZL
fire / alt). Change bindings with `nxn_pi_clear_bindings`, `nxn_pi_bind(ctx, button_mask, kind, code)` and
`nxn_pi_apply_profile`; at most `NXN_PI_MAX_BINDINGS` (32) bindings and `NXN_PI_MAX_EVENTS` (128) queued events.

Touch gestures (set `pi.two_finger_gestures = 0` to turn the two-finger ones off):

| Gesture | Event | Notes |
| --- | --- | --- |
| Two-finger pinch | `NXN_PI_EV_PINCH`, or mouse wheel, or Ctrl +/- keys | `pi.pinch_mode`: `NXN_PI_PINCH_WHEEL` (default, one wheel notch per step), `NXN_PI_PINCH_CTRL_PM`, `NXN_PI_PINCH_EVENT_ONLY` |
| Two-finger pan | `NXN_PI_EV_MOUSE_WHEEL` with `wheel_x` / `wheel_y` | scrolls while the fingers move together |
| Two-finger rotate | `NXN_PI_EV_ROTATE`: `angle_delta` (radians since the last event, positive clockwise with y down) and `angle_total` (since the gesture began) | starts after the angle changed by `pi.rotate_deadzone` (default 0.08 rad) |
| Two-finger tap | `NXN_PI_EV_TWO_FINGER_TAP`, then right mouse down and up | a quick tap with no pinch, pan or rotate |
| Double tap (one finger) | `NXN_PI_EV_DOUBLE_TAP` at the second tap | `pi.double_tap_ms` (default 300) and `pi.double_tap_dist` (default 20 px) set the window; `pi.double_tap_ms = 0` turns it off. It emits no mouse click: the app decides what it means |
| Long press (one finger) | right mouse down and up after about 550 ms | `pi.long_press_right = 0` turns it off |

The pad also moves the virtual cursor in the RTS and CRPG profiles (`pi.cursor_x`, `pi.cursor_y`, speed `pi.cursor_speed`,
dead zone `pi.deadzone`). `NXN_BTN_Y` toggles the on-screen keyboard (`NXN_PI_BIND_TOGGLE_OSK`) in those profiles. The
struct holds the event queue and is large: keep one per app, not on a small thread stack.

## Virtual memory

Windowed native modules can include `<nexvyn/nxn_vm.h>` and reserve a stable address range with
`nxn_vm_reserve(bytes, flags, &region)`. Initialize `nxn_vm_info.size` to `sizeof(nxn_vm_info)` and call
`nxn_vm_get` for the base, rounded size, backend, abilities, granules and current RAM charge.
`nxn_vm_commit` and `nxn_vm_decommit` take offsets and lengths in multiples of the commit granule.
Newly committed memory is zeroed. Committing an already backed granule preserves its bytes.
`nxn_vm_protect` sets `NONE`, `R` or `RW` on whole protection pages inside committed granules.

Reserve tries physical mapping (P), stack-region mapping (A), then a contiguous heap block (H). P requires a
successful kernel self-test and a heap owned by the host. A provides sparse RAM within the largest free stack run.
H charges the full allocation at reserve, provides page protection and zeroes on decommit. Request
`NXN_VM_NEED_PROTECT` to select P or H, and `NXN_VM_NEED_SPARSE` to select P or A. Both flags require P.
Callers can check `NXN_VM_CAN_PROTECT` and `NXN_VM_SPARSE_RAM` in the returned info. The API exposes one view.

The host charges P and A for committed granules and H for its full allocation. VM charges are limited by
the app's manifest `memory` value when present, and admission accounts for the shell's heap reserve.
Operations on each region are serialized. Coordinate direct reads and writes with other threads before
changing protection or backing. Release with `nxn_vm_release`. The host reclaims forgotten regions after
app threads terminate, including after a crash.

The windowed `vm_demo` example in `sdk/native/examples` logs a large sparse reservation, a cross-granule copy,
zeroed recommit, page protection calls and concurrent writer checks. The final marker is
`VMDEMO END status=...`. Page faults and physical RAM accounting require console validation.

### Auto-commit (Native SDK 1.4)

Pass `NXN_VM_AUTO_COMMIT` (`0x8u`) to `nxn_vm_reserve` to back granules on first access. A and P support
the flag. Backend H and hosts with `native.windowedFaultHandler` disabled return `NXN_ERR_UNSUPPORTED`.
Check `NXN_CAP_VM_AUTO_COMMIT` (bit 43) in `nxn_caps_get` or call
`nxn_capability_query(NXN_QUERY_VM_AUTO_COMMIT)`.

On an eligible translation fault, the host backs and charges one granule, then retries the faulting
instruction without requiring an app callback. The fault is resolved in kernel exception mode on a private
stack and the access runs again with every register intact, x17 included. Concurrent first touches of the same
granule commit it once. A touch after decommit backs a zero-filled granule. A touch within 64 bytes of the end of
an already committed granule also commits the next granule (straddling pair or vector accesses). If budget
admission or kernel mapping fails, the host logs one line, `vm auto-commit refused: budget` or
`vm auto-commit refused: kernel`, then takes the normal crash path. If another thread holds a VM or allocator
lock, the faulting thread sleeps in 100 us steps for up to about 100 ms, then the host logs
`vm auto-commit refused: busy` and the app crashes; other faulting threads wait meanwhile. The same access
faulting twice at the same address on committed memory is a livelock and also crashes the app.

The planned emulator acceptance run checks an 8 GiB reservation, 64 scattered touches from two threads,
exact backing charges, zero-fill after decommit and the budget-refusal path. Physical console
acceptance for auto-commit is `NOT_RUN`. Fault resumption and RAM accounting on the console require
their own run.

### Address space query (Native SDK 1.4)

`nxn_vm_query(lo, hi, out, max, count)` walks the process address space over `[lo, hi)`. Each
`nxn_vm_range` contains `addr`, `bytes`, `state` (`NXN_VM_RANGE_FREE` or `NXN_VM_RANGE_USED`), and
`perm` (a mask of `NXN_VM_RANGE_R`, `NXN_VM_RANGE_W` and `NXN_VM_RANGE_X`). Results are clipped to
the requested interval, returned in ascending address order and merged across adjacent ranges with
the same state and permissions.

`*count` is the number written. If more than `max` ranges are available, the call writes the first
`max` and returns `NXN_ERR_LIMIT`. The call returns `NXN_ERR_INVALID` if `lo >= hi`, `count` is null,
or `out` is null with nonzero `max`. A failed kernel query returns `NXN_ERR_SYSTEM` and reports
any ranges already written.

### POSIX sparse mappings

Set `NEXVYN_VM_MMAP=1` in the windowed app environment before an anonymous private `mmap` with
`MAP_NORESERVE` and without `MAP_FIXED`. The compat layer first requests P with `NXN_VM_NEED_PAGE_COMMIT`.
If that reservation fails, it retries with `NXN_VM_AUTO_COMMIT | NXN_VM_NEED_SPARSE`. On the A route
the reservation uses the stack region's largest free run as its size limit, and the first touch backs
one granule. Permissions on that route are advisory. `PROT_NONE` is unenforced even if `mprotect`
reports success. On P, the compat layer supports unbacked `PROT_NONE` reservations, enforces
`mprotect` and returns backing for unmapped pages. Both VM routes support anonymous private
`MAP_FIXED` replacement inside an existing mapping.

On the A route, `madvise(MADV_DONTNEED)` decommits only whole granules inside the advised range.
Partial edge granules keep their contents. With the opt-in active, `MAP_FIXED_NOREPLACE` returns
`MAP_FAILED` with `errno = EEXIST` if the requested range overlaps a live mapping tracked by the
compat layer. Otherwise the address remains a hint. `MADV_HUGEPAGE` and `MADV_NOHUGEPAGE` return
success as no-ops for aligned addresses. The VM routes return `ENOTSUP` for `mremap`.

### Write-watch

On P or H with `native.windowedFaultHandler` enabled, `nxn_vm_watch` arms committed RW pages at 4 KiB granularity.
A direct store fault marks the page dirty, opens it for writing, and retries the instruction before any app fault
callback. `nxn_vm_watch_collect` reports and clears dirty byte offsets up to the caller's capacity. Rearm pages with
`nxn_vm_watch` to catch another direct store. Collect with writers quiesced for a snapshot of completed writes.

Call `nxn_vm_write` for the app's own copies into watched pages. It locks each page, copies with RW permission, and
marks it dirty after restoring R, covering concurrent direct stores in the RW window. A restore failure returns
`NXN_ERR_SYSTEM` and leaves the copied page RW and dirty. Use `nxn_vm_watch` to rearm it. Call these APIs from app
threads outside the fault handler. Synchronize overlapping byte accesses, and quiesce direct access before changing
protection, decommitting, or releasing. Successful plain protect, decommit, and release discard the affected watches
and marks. A faulting store never waits for a page lock of write-watch indefinitely: when `nxn_vm_write`, watch or protect owns
the page it sleeps in 100 us steps for up to about 100 ms, then the host logs `vm write-watch refused: busy` and the
app crashes.

The store runs again with every register intact (x17 included); Nexvyn OS 1.4.1 and older clobbered x17 on this
resume, so JIT code that must also run there should keep x17 out of stores to watched pages. `examples/watch_demo` logs
`WATCH key=value` and ends with `WATCH END`. the emulator can let a direct store succeed without a fault. The demo logs
`protection not enforced` in that case. Verify real fault delivery and resumption on the console.
With `NXN_VM_CAN_PAGE_COMMIT`, use the reported commit granule and
`NXN_VM_PROT_COMMIT` to back 4 KiB pages as part of protection. Add `NXN_VM_PROT_REPLACE` when a
fixed replacement must discard the existing data. Use these flags only on a backend that reports
the ability.

## Fullscreen memory: `"fullscreenPause"`

`"fullscreenPause": true` in `app.json` is for a native app or port that runs fullscreen and wants the most free memory.
While the app is fullscreen and focused, the shell pauses its own desktop composition and frees its rebuildable caches
(about 18 MiB of heap, measured in the emulator); it restores them when the app leaves fullscreen, loses focus, is suspended or
stops. Use it for memory-hungry ports and emulators that never need the desktop visible. It is pointless for a windowed app.
Since 1.5.0 every fullscreen native app gets a Light pause by default (only GPU targets that come back without CPU work);
the field asks for the Full release, the same as the shell setting `native.compositorPause` set to `true`. Older systems
ignore the field.

## On-screen performance panel

Press Ctrl+Alt+P (or L+R+ZL+ZR on the pad) to show or hide the panel in Nexvyn OS 1.4.0. It shows frame time and its
phases, skipped frames, RAM and GPU lock time. Use it while porting: check that a scene holds its frame time before and
after a change, that RAM stays under your budget (compare with `nxn_memory_budget_get`), and whether long GPU lock times
mean your app blocks the shared command stream. The panel is optional and hidden by default. Record measurements together
with the hardware they came from; emulator numbers are not console numbers.

## Input and docking

Inside Nexvyn OS the host delivers input and size changes (section above). This section describes the `nxn_*` library's
own input owner and docking events; the SDL2 driver for Nexvyn OS windows is built on the same calls, so an SDL app is
its own input owner and never calls `nxn_input_poll` itself.

**Native SDK 1.1 additions** (each is announced by an `nxn_caps.features` bit; a system without it answers
`NXN_ERR_UNSUPPORTED` and nothing else changes for older apps):

- `nxn_audio_clear` (`NXN_CAP_AUDIO_CLEAR`): drops what a push stream has queued, the next `nxn_audio_queue` starts fresh.
- `nxn_input_text_request(wanted)` (`NXN_CAP_TEXT_REQUEST`, bit 36; Native 1.1 add-on, add-only): tells Nexvyn OS that a text field is being edited, so the system's on-screen keyboard opens by itself (not with a USB keyboard) and the typed text arrives through `nxn_input_text`. ImGui apps call `nxn_imgui_text_sync()` (`nxn_imgui.h`) once per frame; SDL apps get it from `SDL_StartTextInput` / `SDL_StopTextInput` (the Nexvyn SDL2 video driver). The stand-alone library answers `NXN_ERR_UNSUPPORTED`.
- `nxn_input_key_poll`, `nxn_input_text`, `nxn_input_mouse` (`NXN_CAP_USB_INPUT`): ordered USB key events (a tap inside one
  frame is not lost), typed text (UTF-8) and the pointer as a mouse. Calling `nxn_input_mouse` once turns the app into a
  mouse user: the pointer then no longer also counts as touch 0 in `nxn_input_touch`. `nxn_input_key_held` knows the
  modifier keys (usage 224..231). On the touch screen `nxn_input_touch` gives every finger (up to 16) with a stable
  `id` (0, 1, 2 ...: the lowest free number when the finger went down, so one finger is always 0); in SDL apps each id is an
  `SDL_FingerID`, so two fingers send two distinct `SDL_FINGERDOWN` / `SDL_FINGERMOTION` / `SDL_FINGERUP` streams.
- `NXN_EVENT_DOCK`, `NXN_EVENT_SUSPEND`, `NXN_EVENT_RESUME` (`NXN_CAP_POWER_EVENTS`): docked / handheld, and sleep or the
  HOME menu. After `SUSPEND` Nexvyn OS plays no sound of the app and `nxn_display_swap` reads nothing back until `RESUME`,
  which drops the sound queued before the suspend.
- System services (`nxn_sys.h`, windowed mode; the stand-alone library answers `NXN_ERR_UNSUPPORTED`): `nxn_notify`
  (`NXN_CAP_NOTIFY`, needs `"notifications"` in app.json), `nxn_clipboard_get` / `nxn_clipboard_set` (`NXN_CAP_CLIPBOARD`, no
  permission), `nxn_rumble` (`NXN_CAP_RUMBLE`: only while the window has focus, stops by itself, at most 2 s per call),
  `nxn_pick` (`NXN_CAP_PICKER`: Nexvyn OS's open / save / folder dialog; `NXN_ERR_CANCELLED` when dismissed) with
  `nxn_grant_get` / `nxn_grant_check` / `nxn_grant_revoke` (a folder picked with `NXN_PICK_REMEMBER` stays granted across runs, the
  user can take it back), `nxn_save_path` / `nxn_save_backup` / `nxn_save_restore` / `nxn_save_backup_get` /
  `nxn_save_backup_delete` (`NXN_CAP_SAVEDATA`: the user's own save folder (OS 1.5.4: `Saved Games/<app>` for a new app, `<data>/save` for an app that had data) and named backups in
  `Library/Backups/<app id>`, restore keeps the current save until the copy is in place) and `nxn_perm_query` /
  `nxn_perm_request` (`NXN_CAP_PERMISSIONS`, for `"network"` and `"notifications"`; a question is asked at most once per
  permission and session). Calls that need Nexvyn OS's interface run on its main thread while the app thread waits (and
  stays "alive" for the not-responding check); put `nxn_pick`, `nxn_perm_request` and the save calls on a worker thread
  when the frame loop must go on. `examples/showcase` has a row and a self-test for each.

**Large read-only assets.** With `NXN_CAP_STREAM`, `nxn_stream_*` uses the windowed host's shared block cache.
Use `NXN_STREAM_NOWAIT` on a render/audio path and retry Busy on a later frame; blocking reads belong on a suitable
worker. Prefetch is an advisory bounded window, not a completion signal: cached or already queued blocks share work,
and `NXN_ERR_BUSY` means the rest could not be admitted yet (some blocks may already be queued). Do not spin on it or
load the whole asset as a fallback. `nxn_stream_cancel` returns the count of unstarted queued blocks it cancels in
`[offset, offset + len)`. Active reads and cached blocks are unaffected. Cancellation is by stream and range because
`nxn_stream_prefetch` returns no request handle and overlapping hints share blocks. Keep the stream until current
calls return, then close it; the host retains any
in-flight ownership until its worker finishes. Stand-alone builds still read files directly and ignore Nowait, as
documented in `nxn_stream.h`; do not infer asynchronous behavior without the windowed capability.

**Per-pad motion, sticks, HD rumble, audio stats and thread CPU time (N6 add-ons).** Windowed hosts export these additive `nxn_*` entries without changing ABI v1 (an older host rejects an unknown import at load unless resolved as a weak symbol, and the stand-alone library returns `NXN_ERR_UNSUPPORTED` for the pad and audio-stats calls, `NXN_OK` with 0 blocks for `nxn_stream_cancel`, and the kernel query for `nxn_thread_cpu_ns`):
- **Six-axis and per-pad sticks (`nxn_input.h`):** `nxn_input_pad_motion(pad, &out)` reads accel (g), gyro (rad/s), 3x3 orientation, sample number and `nxn_time_ns()` read timestamp for pads 0..7. Sensors start lazily on the first focused call for that pad (the first sample can arrive a frame later, `valid = 0` until then) and stop about 3 s after the last call. `nxn_input_pad_sticks(pad, &out)` reads raw `-1..1` stick axes per pad (`nxn_input_pad_poll` stays buttons-only). While unfocused, both return `NXN_OK` with zeros (`valid = 0`).
- **Per-pad HD rumble (`nxn_input.h`):** `nxn_rumble_pad(pad, &p)` drives low/high bands (`low_amp`/`high_amp` 0..1 capped at 0.8 by the OS, `low_freq_hz`/`high_freq_hz` clamped to 40..1250 Hz, `duration_ms` 1..2000) on one controller while leaving `nxn_rumble` skipping active per-pad slots. Background windows never rumble; vibrations end at deadline, focus change or window close.
- **Audio stream stats (`nxn_audio.h`):** `nxn_audio_stats_get(a, &out)` reports `underruns`, `mixer_reads`, `queued_frames` (in the stream's rate) and `latency_ns` (estimated queued time plus one mixer period; downstream hardware buffering is not included or measured on console).
- **Thread CPU time (`nxn_sys.h`):** `nxn_thread_cpu_ns()` returns the calling thread's kernel tick count converted at 19.2 MHz (~52 ns resolution, excluding sleep/wait), or `0` when the kernel/emulator does not report it (unverified on console). See `examples/io_demo`.
- **User-visible folders (`NXN_DIR_DOCUMENTS`, `nxn_save_path`, `NXN_CAP2_DOCUMENTS` = capability bit 67, `NXN_QUERY_DOCUMENTS`, OS 1.5.4):** like Windows, what an app makes for the user lands in folders the user can find in Files: saves in `Saved Games/<app folder>` (`nxn_save_path`), user files (exports, screenshots, projects) in `Documents/<app folder>` (`NXN_DIR_DOCUMENTS` with the usual `nxn_fs_*` calls; `rel` rules unchanged), settings and caches stay in the hidden app data (`NXN_DIR_DATA`, `NXN_DIR_CACHE`; Files shows that area as "App Data"). The `<app folder>` is the app's default (not localized) manifest name with `\ / : * ? " < > |` and control characters replaced, no space or dot at the ends, plain letters on the SD card, at most 64 bytes; when another app (or a folder the user made) has the name, it is `<name> (<app id>)`. It is chosen on first use, listed in `.nexvyn-folders.json` of the parent folder and never changes afterwards, also not when the interface language or the app's name changes. The on-disk names `Documents`, `Saved Games` and `Library/Application Support` are fixed English; Files, the dialogs and the breadcrumbs show them in the interface language, so a folder copied to a user with another language still works. An app that had data before OS 1.5.4 keeps `<data>/save` (nothing is moved); the choice is made when the app first starts on 1.5.4 and kept in `<data>/place.json`. Backups (`nxn_save_backup*`) work with either location and live in `Library/Backups/<app id>`. Clearing the app's data or uninstalling it removes only `Library/Application Support/<id>` and the caches: `Saved Games/<app>` and `Documents/<app>` stay, like on Windows. An older system answers `NXN_ERR_INVALID` for `NXN_DIR_DOCUMENTS` (and a stand-alone .nro too): check `nxn_capability_query(NXN_QUERY_DOCUMENTS)` once and fall back to `NXN_DIR_DATA`. Host-tested (`tests/test_appkeep.cpp`); not run on a console.
- **Trace markers and counters (`nxn_sys.h`, `NXN_CAP2_TRACE` = capability bit 66, `NXN_QUERY_TRACE`, OS 1.5.4):** `nxn_trace_begin(name)` / `nxn_trace_end()` time a named span on the calling thread (nesting per thread, 8 levels timed), `nxn_counter_set(name, value)` keeps the last value of a named counter. Names are your own constants (at most 23 printable ASCII characters; they appear in the app log and the overlay), 32 span names and 16 counter names per app. The performance overlay (`perf.overlay`) shows the focused app's rows of the last second (`t name 120/s avg 0.31 max 1.9 ms`, `c name 7`); with `native.threadStats` the app log gets the same per 5 s with totals. No lock or allocation after a name's first use; a few ns when off and roughly 150 ns per begin/end pair on a busy Windows host build, plus the two clock reads (host measurement; not measured on a console). `native.trace` (default on, read at app start) off: the calls answer `NXN_ERR_UNSUPPORTED` after one branch. An older system or a stand-alone .nro also answers `NXN_ERR_UNSUPPORTED`: check `nxn_capability_query(NXN_QUERY_TRACE)` once, then call freely. Not run on a console.

**Who owns the controller.** By default the input owner is `nxn_input`: `nxn_input_poll` reads the pads through libnx,
maps the buttons to Nexvyn's bit order and adds the user's confirm / cancel buttons (`NXN_ACT_CONFIRM` / `NXN_ACT_CANCEL`,
also `nxn_info_get`). The library touches no HID state until the first `nxn_input_poll` or `nxn_input_key_held` call.

An app that wants SDL's joystick or game controller API (most SDL2 ports) therefore chooses SDL as its input owner:

- do not call `nxn_input_poll`, `nxn_input_touch` or `nxn_input_key_held` anywhere in the program;
- call `SDL_Init(SDL_INIT_JOYSTICK | SDL_INIT_GAMECONTROLLER)` and read the pads through SDL;
- keep using the rest of `nxn_*` (display, audio, files, log, return). Read `nxn_info_get().confirm_buttons` /
  `cancel_buttons` if the app wants the user's mapping (the masks use the `NXN_BTN_*` bits; SDL joystick button
  numbers are a different numbering, so the app converts).

Mixing both layers is possible but not supported: each keeps its own "pressed this frame" state.

**Docking.** `nxn_event_poll` (header `nxn_event.h`, capability `NXN_CAP_EVENTS`) returns `NXN_EVENT_RESIZE` when the
console is docked or undocked: the new output size (1920x1080 docked, 1280x720 handheld) and `docked`. The library
never changes the surface by itself. An app that wants the new size calls `nxn_display_resize` (the EGL surface is
recreated, the context stays) and sets `glViewport`; an app that ignores the event keeps its size and the system
scales it. Events arrive while the app calls `nxn_should_quit()` (or while SDL pumps events), so call it every frame.
`examples/hello_gl` shows the loop. The surface change has to be proven on a console before it is relied on.

**Applet mode.** Nexvyn OS started from the Album (applet mode) has far less memory; an app sees
`NXN_CAP_APPLET_MODE` in `nxn_caps_get`. Start Nexvyn OS in title mode instead (hold R while starting a game).

**Crashes.** An app that crashes three times in a row makes Nexvyn OS ask "Close / Keep enabled"; a normal exit
starts the count again.

## System integration (Native 1.2)

For apps that should feel like part of Nexvyn OS. Each call is announced by an `nxn_caps` bit and answers `NXN_ERR_UNSUPPORTED` without it (a stand-alone `.nro`, an older system); an app that uses them says `"minNative": "1.2"`. Everything is add-only: apps built for 1.0 / 1.1 run unchanged. Sample: `sdk/native/examples/services12`.

- **Window control** (`nxn_window.h`, `NXN_CAP_WINDOW_CTL`): `nxn_window_set_title(title, subtitle)` sets the title bar ("Game - Level 3", 200 bytes each, cut at a character boundary), `nxn_window_set_mode(NXN_WIN_NORMAL / MAXIMIZED / FULLSCREEN)` asks for a window mode (the answer is `NXN_EVENT_RESIZE`; maximize is ignored for a window that is not resizable), `nxn_window_set_modified(1)` shows the OS "edited" mark in the title and lists the app among those with unsaved work before Nexvyn OS quits, restarts or powers off (closing still posts `NXN_EVENT_QUIT`). The calls return at once; the OS main thread applies the newest values within a frame. OS 1.5.4 adds `nxn_window_get_mode(&state)` (`NXN_CAP_WINDOW_MODE_GET`, bit 49): an `nxn_window_state` (`NXN_STRUCT_INIT`) gets the mode (`NXN_WIN_NORMAL`, `_MAXIMIZED`, `_FULLSCREEN`) and the content size in pixels, a snapshot the OS main thread updates every frame. Nexvyn OS already reopens each app's window in its last mode (setting `windowState.<id>`), so a port does not need its own file for that.
- **Power and network state** (`nxn_power.h`, `NXN_CAP_POWER_STATE`): `nxn_power_get(&p)` copies the battery percent (-1 = unknown, e.g. an emulator), charging, docked and online flags that Nexvyn OS already keeps (no file, network or service call: cheap enough for every frame). `NXN_EVENT_POWER` (only apps with `"minNative": "1.2"` or later) arrives when one of them changed (battery by 1 percent or more), at most once a second, unread ones merge: read the state with `nxn_power_get`. A network change is the `online` flag. Use it to lower the load on a low battery or skip an online request while offline.
- **OS dialogs** (`nxn_dialog.h`, `NXN_CAP_DIALOG`): `nxn_dialog(&params, &picked)` shows the OS alert / question with 1 to 4 buttons of your own (the first is the default, `cancel_button` is what Esc / B answers, `danger_button` is drawn as destructive; labels may be keys of the app's `lang/<code>.json`), `nxn_prompt(title, message, initial, out, cap)` a text field (`NXN_ERR_CANCELLED` when dismissed). Same look, theme, gamepad and touch handling as the OS apps. **Both wait for the user on the calling app thread** (like `nxn_pick`): the OS main thread keeps drawing, the window is not "not responding", and the wait ends with `NXN_ERR_NOT_READY` when the window closes. To keep the app running meanwhile (an emulator that keeps emulating), call them from a worker thread; to pause it, from the main thread. One dialog per app at a time (`NXN_ERR_BUSY`).

## Open, launch and receive files (OS 1.5.4, `nxn_sys.h`)

A windowed app can be the app that opens a file type, can open other apps, and can hand a path or a URL to the
system. Check `NXN_QUERY_APP_OPEN` (`nxn_capability_query`, capability bit 65, `NXN_CAP2_APP_OPEN`) first. The three
calls are kit functions over weak host imports: on Nexvyn OS 1.5.3 or older and in a stand-alone `.nro` they return
`NXN_ERR_UNSUPPORTED`, so one build runs on every system.

- **Receive files.** List the extensions in `app.json` `"fileTypes"` (for example `[".nes", ".sfc"]`): Files, Open
  With and the desktop then offer the app for those files. The app opens with the full path (`"sdmc:/..."`) as its
  launch argument. A port that reads `main(argc, argv)` gets it as `argv[1]` (`argc` is 2; 1 without an argument).
  Any app can read it with `nxn_launch_arg_get(buf, cap)`: it returns the length (0 = none), `NXN_ERR_TOO_SMALL` when
  `buf` is too small; a buffer of `NXN_LAUNCH_ARG_MAX + 1` (1025) bytes always fits.
- **A file opened while the app runs.** One window per app: the OS does not start it again. The app gets
  `NXN_EVENT_OPEN` (`minNative` 1.1 or later; unread ones merge, the newest argument wins) and reads the new
  argument with `nxn_launch_arg_get`. An emulator loads the new ROM there.
- **Open another app.** `nxn_app_launch(app_id, arg)` opens the app (or brings its window to the front with the new
  argument). `NXN_ERR_NOT_FOUND` when no app has the id. An app that is not installed opens its App Market page.
- **Open with the system.** `nxn_os_open(path_or_url)`: an `http://` / `https://` URL opens in the Browser, an
  `nxv://` link opens its app, a folder opens in Files, a file in the app registered for its type (the user sees the
  "no app" message when there is none: `NXN_ERR_NOT_FOUND`). A relative path is inside the app's data folder. Paths
  the OS keeps private (the system folder, other apps' data, another user's Library) return `NXN_ERR_DENIED`, like
  `sys.open` for a script app with the `files` permission. Other URL schemes return `NXN_ERR_INVALID`.
- **Limits.** Every argument, path and URL is at most `NXN_LAUNCH_ARG_MAX` (1024) bytes (`NXN_ERR_LIMIT`) and holds no
  control characters (`NXN_ERR_INVALID`). The OS passes it as one value, never through a shell. Both calls hand the
  work to the OS main thread and wait a moment; call them from any app thread.

```c
char rom[NXN_LAUNCH_ARG_MAX + 1];
if (nxn_capability_query(NXN_QUERY_APP_OPEN) == NXN_OK && nxn_launch_arg_get(rom, sizeof rom) > 0) load_rom(rom);
/* frame loop */
nxn_event e = NXN_STRUCT_INIT(nxn_event);
while (nxn_event_poll(&e) > 0) {
    if (e.type == NXN_EVENT_OPEN && nxn_launch_arg_get(rom, sizeof rom) > 0) load_rom(rom);
    e.size = sizeof e;
}
nxn_os_open("https://example.org/help");  /* the Browser */
```

Emulator fixture (`tests/a1open_emulator.py`): a fixture app with `"fileTypes": [".nxt"]` opened with a path gets it as
`argv[1]` and from `nxn_launch_arg_get`, a second open while it runs arrives as `NXN_EVENT_OPEN`, and the refusals return
the codes above. The Files click itself was not driven in the emulator. Not run on a console yet.

## OS look and the app's own texts (Native 1.1, `nxn_ui.h`)

For ordinary apps, tools, editors and game/port launchers, use the OS frame layer and shared controls. Games keep their own art direction and may build custom gameplay HUDs; a companion launcher or settings form can reuse the OS controls. Start from the app, game or port template as appropriate.

- `nxn_ui_tokens_get`: one sized struct with the colours (background, surface, text, secondary text, accent, error, warning, success, border...), sizes (corner radius, spacing steps, row / control height, text sizes, text scale) and `revision`. The values come from the OS's own palette, not from copies, and follow light / dark, accent and high contrast. `ui_scale` (field added at the end, 0 on systems before it) is the window surface's pixels per OS UI point: 1.0 at the default interface size, 1.5 for 150 % or a full-screen TV surface that shows the 1280 x 720 layout; it follows the window (a `NXN_EVENT_RESIZE` comes with a change) and does not raise `revision` or send `NXN_EVENT_THEME`.
- `NXN_EVENT_MENU` (`nxn_menu.h`, `NXN_CAP_MENU`, setting `native.windowMenu`, default on for apps with `"minNative": "1.1"` or later, `false` turns it off; not verified on a console): the user picked an item of the app's window menu (`nxn_menu_set`); `item_id` is its id. Only apps with `"minNative": "1.1"` get it. Not for games.
  Drain events every frame. The windowed host admits up to 16 pending menu commands and temporarily disables app
  commands at that limit; OS close/recovery controls remain available. Stale callbacks at capacity are not admitted.
  Admitted commands arrive once in order, independently of coalesced resize/focus/lifecycle state. No app rebuild is
  required for this host correction; event structs and imports are unchanged.
- **Cancellation edges.** The current host preserves a pending focus loss or suspend before its final restore. Forward every lifecycle event to `nxn_imgui_input_event` before the shared input/frame helpers. Rebuild apps with the updated kit to cancel same-frame loss/regain, discard the cancelled press and wait for held contacts/mouse buttons to lift. Resume preserves prior focus; it does not grant focus. Frozen event layouts and imports are unchanged.
- **Responsive resize.** The current app template explicitly opts in with `"liveResize": true`. The host requires lifecycle support (`"minNative": "1.1"` or later), coalesces unread sizes and does not deliberately delay the responsive path by 120 ms. Existing saved `native.liveResize: false` settings and manifest opt-outs remain authoritative; legacy/opted-out apps retain settled resizing. Current hosts also recognize a responsive default for `targetNative` 2.0 or later, but keep `targetNative` at the SDK version actually tested rather than raising it to select behavior. Process `NXN_EVENT_RESIZE`, call `nxn_display_resize`, query the resulting dimensions and reflow from those dimensions while retaining edits, focus and scroll state. This is an interaction contract, not a hardware frame-rate guarantee. See [responsive interaction quality](NATIVE_GUIDE.md#responsive-interaction-quality).
- `NXN_EVENT_THEME`: the look changed; read the tokens again. Only apps with `"minNative": "1.1"` get it; older apps can compare `revision` once a frame.
- `nxn_ui_font_get` gives the system font bytes (for example ImGui `AddFontFromMemoryTTF`, `FontDataOwnedByAtlas = false`), `nxn_ui_icon_code("folder")` the code point in the `NXN_UI_FONT_ICONS` font.
- **Text and fonts.** ImGui loads Latin-1 only unless it is given glyph ranges, so Turkish (dotless i, g-breve, s-cedilla, capital I with dot), Cyrillic, Greek or Japanese text would show as `?`. `#include <nexvyn/nxn_imgui.h>` (header only, after `imgui.h`) and call `nxn_imgui_add_font(io.Fonts, NXN_UI_FONT_SANS, px, 0, icon_ranges)`: it adds the system font with the ranges the app's language needs (`nxn_info_string(NXN_INFO_LANGUAGE)`): Latin-1 and Latin Extended-A always (en, tr, de, es, fr), Latin Extended-B for `vi`, Greek for `el`, Cyrillic for `ru uk bg sr`; the flag `NXN_IMGUI_ALL_SCRIPTS` adds all of them for text the app did not translate (file names). The atlas stays small because only those ranges are loaded. Icons are merged into the same font when `icon_ranges` is given. The system font is Inter (Latin, Greek, Cyrillic); the Han / Kana / Hangul font comes as `NXN_UI_FONT_CJK` (`NXN_CAP_UI_FONT_CJK`, bit 32; the console's shared font, else a font pack on the SD card, cut to the face of the app's language) and the same helper merges it for `ja`, `ko` and `zh` with no change in the app: a compact set of common characters (about 2400-3000: ImGui's Japanese and Simplified Chinese tables, the 2350 syllables of KS X 1001 for Korean), not the whole font. Each font that gets it grows the atlas by about 1 MB per 20 px, so pass `NXN_IMGUI_NO_CJK` for digit / monospace fonts; fonts above 30 px skip it unless `NXN_IMGUI_CJK_LARGE`. A system without the font (older Nexvyn OS, no font installed) draws Latin only and nothing fails. The `app` template, the Showcase and the Tour use the helper; use it in your own ImGui apps and keep texts in `lang/*.json`.
  - **4-Runtime Typography Scaling Parity (1.21x Factor; the frame layer applies it, this is for games and scenes that build their own fonts):** FreeType scales glyphs relative to its Em-box (`upem = 2048`), while Dear ImGui's `stb_truetype` scales relative to `(ascent - descent)` (`2478` for Inter). The shared OS frame layer owns this calibration for ordinary apps. For a custom font setup using the same Inter face, `1.21f` (`2478 / 2048`) is the current reference calibration; validate baselines, text scale and each supported locale rather than assuming that one factor guarantees parity for every font:
    - Title / Hero: `floorf(19.2f * 1.21f * sc + 0.5f)` (`NXN_UI_FONT_BOLD`)
    - Card Header: `floorf(15.2f * 1.21f * sc + 0.5f)` (`NXN_UI_FONT_BOLD`)
    - Body / Controls: `floorf(13.8f * 1.21f * sc + 0.5f)` (`NXN_UI_FONT_MEDIUM`) -> Assign to `ImGui::GetIO().FontDefault`
    - Badge / Subtitle: `floorf(12.0f * 1.21f * sc + 0.5f)` (`NXN_UI_FONT_MEDIUM`)
    Keep `io.FontGlobalScale = 1.0f` and snap custom drawing coordinates to integer pixels.
- **Controller and touch in ImGui.** ImGui moves its focus with a pad only when the app sets `ImGuiConfigFlags_NavEnableGamepad` and the backend sets `ImGuiBackendFlags_HasGamepad`; the OpenGL3 backend never does, so a controller did nothing. Call `nxn_imgui_enable_gamepad(io)` (`nxn_imgui.h`, also done by `nxn_imgui_add_font`) after `ImGui::CreateContext()` and feed the pad with `io.AddKeyEvent(ImGuiKey_Gamepad...)`. In a window `nxn_input_touch` already gives pixels of the app's surface (the same space as `DisplaySize`): pass them to `io.AddMousePosEvent` unchanged. Only a full-screen build gets a 1280x720 space and scales (`#ifndef NEXVYN_WINDOWED`).
- **Unified OS Widget Kit for ImGui (`<nexvyn/nxn_os_ui.h>`, header-only).** Never ship raw unstyled Dear ImGui checkboxes, thick tables, or hardcoded dark `glClearColor(...)` in utility/tool/HUD apps. Include `<nexvyn/nxn_os_ui.h>` after `imgui.h` (it includes `nexvyn_native.h` and `nxn_imgui.h` itself):
  - **Frame layer (required):** `nxn_os_frame_begin(&tok, fb_w, fb_h)` ... `nxn_os_frame_end()` replace `ImGui_ImplOpenGL3_NewFrame` / `ImGui::NewFrame` / `ImGui::Render`. They read the tokens and `ui_scale`, build the text roles (Title, Header, Body, Caption, Strong, Mono at `floorf(pt * 1.21f + 0.5f)` x text size x scale; rebuilt with a 0.2 s debounce and a new GL texture when the scale or text size changes), apply `nxn_os_apply_style` x scale every frame, open a full-window root with the OS margins and enforce the minimum sizes (text controls 30 px high and 44 px wide, icon buttons / rail items / list rows / menu rows 44 px, all x scale). Sizes the app writes go through `NXN_S(px)`; spacing `nxn_os_sp(NXN_OS_SP_*)`, radii `nxn_os_radius(NXN_OS_R_*)`, widths `nxn_os_fill(frac)`. Text by role: `nxn_os_text(NXN_OS_TEXT_*, s)`. Rows: `nxn_os_row_begin` / `_end` (equal height, vertically centred), `nxn_os_labeled(label, widget)`, `nxn_os_align_right(w)`. New widgets: `nxn_os_select`, `nxn_os_input` / `_multiline`, `nxn_os_toggle_button` (ON / OFF), `nxn_os_icon_button` (44 px, system icons merged into the role fonts), `nxn_os_switch_row`, `nxn_os_slider_int`, `nxn_os_sidebar_begin` / `_end` + `nxn_os_rail_item`, `nxn_os_list_row`. `nxn_os_set_text_zoom()` is an app's own text size option (sharp, rebuilt fonts). Another renderer than imgui_impl_opengl3: `NXN_OS_UI_NO_GL3`, `NXN_OS_FRAME_NO_BACKEND`, `nxn_os_set_font_uploader`. Without the frame layer every `nxn_os_*` widget behaves as before (scale 1, no minimum). Reference: `product/showcase/com.nexvyn.uikit.cpp`; counter-example (must fail the checker): `tests/fixtures/design_bad_native`.
  - `nxn_os_apply_style(tok)` & `nxn_os_clear_color(tok)` — syncs Light/Dark/High-Contrast `ImGuiStyle` and window clear color (the frame layer calls the first one every frame; the app clears with the second).
  - `nxn_os_segmented_tabs(...)`, `nxn_os_card_begin/end(...)`, `nxn_os_kv_row(...)`, `nxn_os_switch(...)`, `nxn_os_dropdown(...)`, `nxn_os_button(..., NXN_OS_BTN_PRIMARY | DEFAULT | DESTRUCTIVE | PLAIN)`, `nxn_os_badge(...)`, `nxn_os_progress_bar(...)`, `nxn_os_separator(...)` — renders the same visual language as OS `ui.*` & `nxui.*` widgets.
  - Note: `nxn_nxui_*` in `<nexvyn/nxn_nxui.h>` runs layout/focus solvers in memory and never paints inside an OpenGL `nxn_display` framebuffer (an app thread must not use the shared OS renderer). `nxn_nxui_end_ex()` returns `NXN_ERR_UNSUPPORTED` in that case; GL-based C++ apps use `<nexvyn/nxn_os_ui.h>` for the UI.
  - **Strict design rules:** `python tools/nxv_native check-design <dir>` (or `python tools/design_check.py`) FAILs an ImGui app that skips the frame layer, lacks `nxn_os_clear_color` (or clears to a constant behind its UI), sets `io.FontGlobalScale` or `SetWindowFontScale`, adds fonts itself (`AddFont*`, `nxn_imgui_add_font`), uses a raw ImGui widget that has an `nxn_os_*` counterpart (`Button`, `Combo`, `Checkbox`, `SliderFloat`, `SliderInt`, `InputText*`, `RadioButton`, `ProgressBar`, `BeginTabBar`) or writes a pixel literal outside `NXN_S()` (`SetNextItemWidth`, `Dummy`, `SameLine`, `BeginChild`, `ImVec2(...)`, `nxn_os_*` size arguments); each finding names the fix. The same rules run in `python tools/nxv_native check-design <dir>` (exit 1; the public `nxv.py check` does not run them) and are listed by `nxv_native package`. Examples are capped at warnings; games and sources marked `nxn-design: scene` are exempt from the widget, font and pixel rules. Reference: the `app` template (`sdk/native/templates/app`).
- `nxn_tr(key)` / `nxn_tr_format(key, out, cap, args, argc)`: texts from the package's `lang/<code>.json` (the package tool copies the `lang` folder). Same rule as `TR()` of the script SDK: nested keys joined with dots, `{0}` placeholders, fallback language -> base language -> `en` -> the key. The language is the one at start; the system's own strings are not available.
- Caps: `NXN_CAP_UI_TOKENS`, `NXN_CAP_TEXT`. In a stand-alone .nro the calls return `NXN_ERR_UNSUPPORTED` and `nxn_tr` returns the key.
- The showcase has a "UI tokens" page and self-test rows for all of it.

## Error codes (`nxn_result`, `nxn_base.h`)

Values never change (add-only). 0 is `NXN_OK`; every error is negative.

| Code | Value | Meaning |
|---|---|---|
| `NXN_ERR_INVALID` | -1 | bad argument |
| `NXN_ERR_UNSUPPORTED` | -2 | feature missing (see `nxn_caps_get`) |
| `NXN_ERR_NOT_READY` | -3 | `nxn_init` not called, or object closed |
| `NXN_ERR_IO` | -4 | file system error |
| `NXN_ERR_DENIED` | -5 | refused (path outside the app's folders, read-only) |
| `NXN_ERR_NO_MEMORY` | -6 | out of memory |
| `NXN_ERR_TOO_SMALL` | -7 | output buffer too small |
| `NXN_ERR_NOT_FOUND` | -8 | not found |
| `NXN_ERR_SYSTEM` | -9 | a system service failed (`nxn_last_error`) |
| `NXN_ERR_CANCELLED` | -10 | the user dismissed a dialog |
| `NXN_ERR_TIMEOUT` | -11 | reserved: a wait ran out of time |
| `NXN_ERR_BUSY` | -12 | resource busy or in use, retry later (returned by `nxn_dialog`, `nxn_prompt`, `nxn_display_resize`, `nxn_stream_read` with `NXN_STREAM_NOWAIT`, `nxn_stream_prefetch`, `nxn_provider_draw_fn`) |
| `NXN_ERR_EXISTS` | -13 | reserved: target already exists |
| `NXN_ERR_LIMIT` | -14 | a limit was reached (returned by `nxn_vm_reserve`, `nxn_vm_query`, `nxn_stream_open`, `nxn_phys_*`, `nxn_nav_*`) |

`NXN_ERR_TIMEOUT` and `NXN_ERR_EXISTS` are reserved for future additions; treat any negative result you do not explicitly handle as a failure and check `nxn_last_error()`. Planned mapping of NexGFX
failures when `ngfx_*` calls surface through `nxn_*` (documentation only, no ngfx ABI change): invalid handle or argument
-> `NXN_ERR_INVALID`; feature not in caps -> `NXN_ERR_UNSUPPORTED`; allocation failure -> `NXN_ERR_NO_MEMORY`; GL or driver
failure -> `NXN_ERR_SYSTEM`; resource or queue limit -> `NXN_ERR_LIMIT`.

## Performance, frame pacing and settings (Nexvyn OS 1.2.2)

What changed for native apps, measured on a console (nothing here needs a code change; older apps run as before):

- **Faster by default.** The GPU lock is held only while drawing, shaders compile without the lock, an unobstructed fullscreen native window bypasses desktop composition and still presents through the shell, and an unchanged frame is not presented again. Measured: a 3D scene demo 10 to 59 fps, an OpenGL showcase 10-16 to 60 fps, a GBA emulator at full speed, the frame handoff from app to system 15-24 ms to 0.1 ms, scene loading about 30 s to 0.6 s. Every one of these can be turned off with its setting (`native.gpuLazyLock`, `native.gpuUnlockedCompile`, `native.fullscreenDirect`, `compose.idleSkip`, `gfx.ngfxOpaqueNoDiscard`: `false`).
- **Settings > Performance.** Official maximum clocks (`perf.official`, on by default) and a CPU boost while an app loads (`perf.loadBoost`) stay inside the console's official limits. While a heavy native app (emulator or game category, or one that keeps a core busy) is in front and the console is docked or on external power, `perf.autoBoost` (on by default) raises the CPU to 1785 MHz and memory to 1600 MHz and the GPU to the power source's cap; never on battery, and it backs off at the temperature limit. An optional overclock (`perf.mode`, off by default) asks once and needs a clear yes (`perf.consent`). Your app does not call any of this; it only sees the result.
- **Frame pacing.** `native.frameAhead` (0 default, 1, 2) lets the swap return at once when the previous frame was already taken; it costs up to one frame of latency, so leave it at 0 for games unless you measured a gain. With 0, `native.framePacingAuto` (default on) runs an app whose own work between swaps is above about 12.5 ms as frame-ahead 1 (back to 0 below about 9 ms): a frame that does not fit the display slot no longer waits for the next take and drops to 30 or 20 fps; its picture is not older than with the wait. The stats line says `frame ahead auto (N of F swaps ...)`; `false` turns it off. `gfx.dynamicRes` (`auto`, `on`, `off`) scales the render size towards `gfx.dynamicResFps` (60) between `gfx.dynamicResMin` (0.6) and the view's own `render_scale`; `auto` is on only for apps that target an SDK newer than 1.12. Keep your frame time under 16.6 ms and let the system pace the frame: do not busy-wait.
- **Sound.** The kit's SDL2 now converts every sample format (U8, S8, S16, S32, F32; 11 025 to 48 000 Hz) and mixes more than two channels down to stereo correctly. If your game crackled, rebuild it with the current kit (`python sdk/native/sysroot/build.py sdl2-nexvyn`, then your build).
- **Errors.** `NXN_ERR_TIMEOUT`, `NXN_ERR_BUSY`, `NXN_ERR_EXISTS` and `NXN_ERR_LIMIT` (-11 to -14) were added before the ABI freeze (`NXN_ERR_BUSY` and `NXN_ERR_LIMIT` are actively returned by later subsystems; see "Error codes" above). Treat any unknown negative result as a plain failure.
- **Store pictures.** For a game, we recommend five Store screenshots from the best camera angles, taken with the system language set to English. This is advice, not a rule.

## Toolchain

C11 and C++17 (GNU dialect), `-O2 -fno-omit-frame-pointer -mno-omit-leaf-frame-pointer` in Release (crash backtraces, `-DNEXVYN_FRAME_POINTER=OFF` drops it; aarch64 already keeps a frame record in every non-leaf function, so the first flag alone changes nothing: the second one gives leaf functions a record too, which keeps the caller of a crashing leaf on the chain; measured on a template app: .text 713332 -> 725500 bytes, +1.7 %), exceptions and RTTI on, `-march=armv8-a+crc+crypto -mtp=soft`, devkitPro
portlibs on the search path. Every module link adds a build-id and moves the debug information to `<name>.nxvmod.debug` (`.nxvlib.debug` for libraries) in the build folder; it is never packaged (`nxv-native symbolize`, guide section 4). `nexvyn_add_nro(target TITLE AUTHOR VERSION ICON ROMFS)` makes the `.nro`.
## Templates

| Template | What it is |
| --- | --- |
| `app` | A small real UI app: file picker, a setting kept between runs, `lang/en.json` + `lang/tr.json`, the Nexvyn OS look from `nxn_ui` tokens (ImGui over GL; windowed). The default. |
| `game` | Building blocks, no menu: fixed-step loop, resize / focus / suspend, a GL quad batch, an action map, OS mixer sound, a save file. Full screen by default. |
| `port` | Glue for an existing CMake project: `fetch.py` (pinned tag and commit, patches), toolchain, SDL2, optional compat layer; `example-upstream/` stands in until you fetch. |
| `sdl2` | SDL2 window, controller input, frame loop with delta time, renderer (window / full screen in Nexvyn OS, `.nro` with `--exclusive`). |
| `gl` | SDL2 + EGL OpenGL ES 2 context, one shader, a spinning triangle. |
| `emu-skeleton` | Emulator shape: `Cpu` with registers, memory and a fetch/decode/execute loop with a per-frame cycle budget, and `JitMemory` (libnx `jitCreate`, with a clearly marked fallback and TODO). |
| `decomp-skeleton` | PC-style `main(argc, argv)`, data folder on the SD card, `fopen_ci()` for case-insensitive file access. |
| `shared-lib` | A tiny shared library (`greet.nxvlib`) and an app that loads it with `nxn_lib_open` (uses the Nexvyn ABI). |
| `vulkan` | Native Vulkan starter window (`nxn_vk.h` check, SDL2 Vulkan surface, GL fallback guidance). |

The guide `docs/NATIVE_GUIDE.md` walks through install, build, package, run and diagnosis. Except `app`, `game`, `port` and `shared-lib`, each builds to a `.nro` without the Nexvyn ABI. Look for `#ifdef NEXVYN_ABI` in `src/`: that is where the ABI calls
go.

## Libraries (sysroot)

`python sdk/native/sysroot/assemble.py` lists what devkitPro already gives and what the overlay adds:

- From devkitPro (portlibs): SDL2 (+ image, mixer, ttf, gfx), mesa (EGL, GLES), glad, zlib, libpng, libjpeg-turbo,
  freetype, curl, mbedtls, ffmpeg, bzip2, harfbuzz, libwebp, opus, ogg, flac, mpg123.
- From the Nexvyn sysroot (static libraries, built by `sysroot/build.py`):

| Library | Version | Licence | What is built |
| --- | --- | --- | --- |
| zstd | 1.5.6 | BSD-3-Clause | library, multithreaded |
| lz4 | 1.10.0 | BSD-2-Clause | library |
| SQLite | 3.47.2 | public domain | amalgamation with FTS5, no WAL, exclusive locking |
| libarchive | 3.7.7 | BSD-2-Clause | zip, tar, gzip, bzip2, zstd, lz4; no ACL, xattr or external program filters |
| OpenAL Soft | 1.23.1 | LGPL-2.0-or-later | SDL2 backend only (audio goes through SDL2) |
| GNU libiconv | 1.17 | LGPL-2.1-or-later | full encoding set; the sysroot `iconv.h` replaces newlib's small one |
| pixman | 0.43.4 | MIT | with AArch64 NEON |
| GLib | 2.78.6 | LGPL-2.1-or-later | glib, gobject, gthread, gmodule; no gio (see below) |
| PCRE2, libffi | 10.44, 3.4.6 | BSD-3-Clause, MIT | GLib's dependencies |

- Dear ImGui 1.91.5 (MIT) is in `sysroot/vendor/imgui` with the SDL2 and OpenGL ES 3 backends:
  `add_subdirectory(${NEXVYN_KIT}/sysroot/vendor/imgui imgui)` and link `imgui`.

### Build it, package it, use it

```
python sdk/native/sysroot/build.py --setup-venv      # once: a local meson (pixman, glib) in the cache folder
python sdk/native/sysroot/build.py                   # every library into build/native-sysroot/
python sdk/native/sysroot/build.py glib              # one library (its dependencies first)
python sdk/native/sysroot/build.py package           # build/nexvyn-native-sysroot-<version>.tar.zst + .manifest.json
python sdk/native/sysroot/build.py test              # builds the sysroot proof .nro
python sdk/native/sysroot/assemble.py --prefix DIR --archive nexvyn-native-sysroot-1.0.0.tar.zst
```

How the builder works: sources are downloaded once into `build/native-sysroot-cache/dl`, checked against the sha256 in
`recipes.json`, unpacked and built in the same cache folder (`src/`, `bld/`, one log per library in `logs/`). A restart
or a second run skips what is finished (a stamp per library in the prefix); change a recipe, a patch or a shim and only
that library rebuilds (`--force` rebuilds one anyway). The prefix has `include/` and `lib/` (with a `pkgconfig` folder; relocatable:
the `.pc` files use `${pcfiledir}`) and the CMake config files the libraries ship. The archive has normalised tar
metadata, `manifest.json` (library, version, licence, source URL and sha256, file sizes) and `licenses/<library>/`.
None of this is committed; the archive (about 4.5 MB, debug sections stripped) is a download, built or fetched on demand.

The builder needs devkitPro with its msys2 (cmake, ninja, make, zstd, pkg-config), Python 3.9 or newer and `patch`
(Windows: it comes with Git for Windows). `--setup-venv` puts meson into the cache folder; nothing else on the machine
is touched. Use the prefix with `NEXVYN_SYSROOT=DIR` (CMake kit) or `-I DIR/include -L DIR/lib` (plain make).

### Proof: the sysroot test program

One `.nro` calls every library once: zstd and lz4 round trips, an in-memory SQLite query, a zip and a tar.zst written
and read back through libarchive, an OpenAL device and context on the SDL2 backend (`ALSOFT_DRIVERS=sdl2`, so a silent
fallback to the null backend fails the test), a UTF-8 to UTF-16LE and a latin1 to UTF-8 iconv conversion, a pixman
rectangle fill, and a GLib hash table, string and main-loop iteration. It writes `sdmc:/sysroot_test_results.txt` (one
line per library, then `RESULT pass=N fail=M`) and returns M. Last run in the emulator: pass=8, fail=0.

### Things to know

- GLib has no gio: sockets, D-Bus, subprocesses and inotify are outside the supported target port, and gio's configure step needs
  headers newlib does not have. The GLib main loop needs `pipe()` and friends, which newlib lacks: link the
  compatibility layer (`nexvyn_use_compat()`), otherwise the link fails with `undefined reference to pipe`. gettext is a
  pass-through stub (header only); translate with your own files.
- libarchive reads and writes archives in memory and through files. It cannot walk a directory tree (`fchdir`) and has
  no external program filters (`fork`, `exec`). Symlink entries must still be skipped when extracting to FAT.
- SQLite: no WAL (no shared memory on FAT), exclusive locking by default, no extension loading.
- OpenAL Soft takes its device from SDL2: call `SDL_Init(SDL_INIT_AUDIO)` first if your app does not do it already.
- The few missing POSIX calls the libraries reference are weak symbols in `sysroot/shims/`: the compatibility layer or
  your app may define real versions and those win.
- LGPL libraries (OpenAL Soft, libiconv, GLib) are static archives: an app that links them has to follow the LGPL, that
  is, give the user a way to relink (ship your object files or a linkable archive of the app) and the library source
  and licence. The kit archive has every licence file in `licenses/`; the manifest lists the source URL and hash.

`assemble.py --prefix DIR` still creates an empty overlay prefix for libraries you build yourself; pass it with
`build --sysroot DIR`.

POSIX / PC compatibility layer (`libnexvyn_compat`, optional, hooks into the runtime): `NATIVE_COMPAT.md`.

## Shared libraries (.nxvlib)

Static linking stays the default, and is recommended for ports (`KCodeMemory` is limited to 10 objects system-wide:
2 per `.nxvmod`, 2 per `.nxvlib`, and 1 per JIT buffer, and independent `.nxvlib` files cannot share one `KCodeMemory` object).
A library many ports use (SDL2, a big runtime, a codec), or a plugin, can instead be built once as a `.nxvlib` and loaded at run time with `nxn_lib_open` (`<nexvyn/nxn_lib.h>`) or `dlopen` (compat layer). Start from the template: `python tools/nxv_native new mytool --template shared-lib`.

```cmake
nexvyn_add_lib(greet NAME greet VERSION 1.2.0 SOURCES lib/greet.c)   # -> build/greet.nxvlib
add_executable(mytool src/main.c)
nexvyn_export_symbols(mytool LIBS greet)                              # the app provides libc / libnx to it
nexvyn_add_nro(mytool ...)                                            # with NEXVYN_ABI on (libnexvyn_native)
```

```c
nxn_lib* lib;
if (nxn_lib_open("greet", "1.2", &lib) != NXN_OK) { nxn_log(NXN_LOG_ERROR, "%s", nxn_lib_error()); return; }
const char* (*hello)(void) = (const char* (*)(void))nxn_lib_sym(lib, "greet_hello");
```

- Building: `nexvyn_add_lib` compiles with `-fPIC` and links an AArch64 shared object with its imports left open
  (`-nostdlib`, `-z text`: text relocations are a link error, SysV hash). `nxv-native build` / `lib` then checks every
  `build/*.nxvlib` (`nxv-native check-lib FILE [--host app.elf]`): no text relocations, `thread_local` only in the kit's TLS model, an identity
  section, and every import exported by the app.
- Installed libraries: a package with `"type": "lib"` goes to `Libraries/`; with the setting `libs.sideBySide` several major
  versions of one library are installed side by side (`Libraries/<id>/<major>/`), an app's `needs` entry (`"id@6.1"`)
  picks the highest installed version of that major, and a version an installed app needs is never removed. Settings >
  Storage > Libraries shows what is installed, who uses it, and removes unused versions (`NXVAPP_FORMAT.md` 5b).
- One C library, one heap: a library takes `malloc`, `printf`, libstdc++ and libnx from the app that loads it.
  `nexvyn_export_symbols` links the app with `--export-dynamic` (its symbol table goes into the `.nro`, which grows
  with the number of global symbols) and pulls in every function the listed libraries import. Plugins unknown at build time can only
  use what the app exports; a missing one is a clean error that names it. Makefile projects:
  `nxv-native exports a.nxvlib -o imports.ld`, then link the app with `imports.ld -Wl,--export-dynamic
  -Wl,--hash-style=sysv`.
- The boundary is C only: `extern "C"` functions and plain data. No C++ classes or `thread_local` across it. Inside a
  library C++ works; in a window an exception may cross into the app when `native.windowedEh` is on (the library takes
  the app's C++ runtime), elsewhere build libraries with `-fno-exceptions`.
- Identity: `NXN_LIB_ABI_GEN` (raised by hand, in `nxn_lib.h`) and the library's semver, written into its `.nxvlib`
  section. `min_version "1.2"` accepts 1.2.0 up to any 1.x; another major, an older version or another ABI generation
  is refused with a message. The OS version and the build never enter it.
- Where it is looked up: an explicit path, or a bare name (`greet`, `libgreet.so`) as `<name>.nxvlib` next to the
  app's `.nro`, then in `<data>/lib/`. `nxv-native package` puts the `build/*.nxvlib` files next to the `.nro`.
- A library stays mapped until the app ends (`nxn_lib_close` only drops a reference), so function pointers into it
  stay valid; its destructors run at exit.
- Loading needs JIT code memory, like the OS's own modules: `NXN_CAP_SHARED_LIBS` in `nxn_caps_get`. In applet mode the
  error says to start Nexvyn OS through Atmosphère's homebrew loader (hold R while launching a game).
- The loader is the one Nexvyn OS uses for its modules (`sdk/native/loader/nxelf.c`), compiled into
  `libnexvyn_native`, so it works while Nexvyn OS is not in memory.
- Packages: `"type": "lib"` Store packages and `"needs"` in `app.json` are available (the App
  Market installs the libraries an app needs first, with one approval; a library in use is never removed). Packing and
  checking: `python tools/nxvapp_pack.py` (one tool for script, native and library packages, also checks the module
  ABI). An update keeps the previous version (System Settings > Apps) and copies the user's data first when `dataSchema`
  goes up (`docs/NXVAPP_FORMAT.md` section 2, 5). Side-by-side majors (`libs.sideBySide`) and *Settings > Storage > Libraries*
  are described above.

## Runtime providers (ABI v1)

A runtime provider is a library package that runs apps of one language. It is installed as a normal library
(`"type": "lib"`, App Market `"kind": "runtime"`) and describes itself in `app.json`:

```json
"provider": { "id": "nexvyn.runtime.lua", "kind": "runtime", "runtime": "lua", "abi": 1, "capabilities": ["script"] }
```

The Runtime Resolver reads only that identity; it never executes provider code to decide.
Rules:

- Runtime ids are canonical and never renamed: `lua`, `js`, `python`, `python3`, `squirrel`, `c`, `java`. Aliases are
  mapped once (`javascript` → `js`, `py` → `python`); an unknown name is `missing`, not guessed.
- One provider per runtime: the highest installed version serves it. An installed `kind: "runtime"` provider owns its
  runtime; the system never silently falls back to a different engine for that runtime. Removing the package brings the
  built-in engine back.
- `abi` must be `1` (this header). Another generation is `incompatible` with a clean, localizable reason
  (`comp.incompatible`); never loaded.
- `kind: "compat"` is a legacy compatibility framework (PocketPy 2 for `python`, TinyCC for `c`, miniJVM for `java`,
  Squirrel 3.2): it is a dependency of a runtime, never an engine, and it never replaces the resolver's choice.
- Built-in engines stay available, so the OS, Settings and Native apps open with no provider installed. The provider
  loader (`<package>/provider.nxvlib`) is behind the setting `runtime.providerLoader`,
  **off by default** until installed providers pass the equivalence tests against the built-in engines. While it is off
  an installed provider resolves as `unavailable` (`comp.unavailable`) with its name and path, exactly as before; it is
  never started by the wrong interpreter.
- C contract: `sdk/native/include/nexvyn/nxn_provider.h` (`NXN_PROVIDER_ABI_GEN 1`). Exported symbols:
  `nxn_provider_query`, `nxn_provider_create`, `nxn_provider_start`, `nxn_provider_stop`, `nxn_provider_destroy`.
  `query` writes `nxn_provider_info` (id, version, kind, runtime, capabilities) and must not allocate or start a thread;
  `create` receives the host table and a NUL-terminated UTF-8 JSON object of the app's manifest subset.
- Packaging/checking: `python tools/nxvapp_pack.py` validates the object (only for `lib`/`runtime`; a `runtime`
  package without it is refused). Layout, entry points and failure rules are documented on the header.

### Provider ABI v1.1: drawing surface (add-only)

`NXN_PROVIDER_ABI_GEN` stays `1`. A provider that shows something in its app window also exports two optional symbols
(`NXN_PROVIDER_ABI_MINOR 1`):

| Symbol | Type | When |
| --- | --- | --- |
| `nxn_provider_surface` | `nxn_provider_surface_fn` (optional) | asks for the surface size inside the available window area |
| `nxn_provider_draw` | `nxn_provider_draw_fn` | one frame into the host-owned `nxn_provider_surface` |

- The host owns the pixels: one RGBA8 CPU surface per instance (`width`, `height`, `stride`, `frame`, `time`), valid only
  during the call. Sizes are clamped to `NXN_PROVIDER_SURFACE_MAX` (2048).
- The provider never calls a graphics API and never waits for the UI thread from these calls: `draw` may run on a host
  worker thread. The host holds no lock during the provider call and publishes the finished frame with a pointer swap
  (`provider_loader::SurfaceBridge`); the UI thread only try-locks, so it never waits for a provider frame. This build
  calls `draw` on the UI thread inside the crash guard (a fault there is isolated; on a worker it would not be).
- `draw` returns `NXN_OK` for a new frame and `NXN_ERR_BUSY` when nothing changed. Any other result, or a crash, stops
  drawing for that instance and shows the clean problem screen.
- A v1 provider (five symbols only) keeps loading and running; its window shows the provider identity.
- Tests: `n2e_provider_v1_and_v11_both_load`, `n2e_provider_surface_bridge_worker_producer_never_blocks_ui`.

### Loading, safe mode and Settings

- At each launch of a script app the OS asks `provider_loader::plan` (loader on: `compmgr::resolveSafe`). A provider
  package fails the health check when its `provider.nxvlib` is missing or empty, or when an earlier start of that exact
  version failed (setting `runtime.providerFailed`, keyed `<id>@<version>`). A failing package is skipped: the next older
  healthy version runs, and when none is left the built-in engine runs the app in safe mode (`comp.safemode`). The user
  is told once per version (setting `runtime.safeModeSeen`). The OS, the desktop and other runtimes are never affected.
- The library file is read and checked on the background worker; the main thread maps and binds it and calls
  `create` / `start` inside the crash guard. Any failure records the version and shows the problem screen.
- Settings > Runtimes & Frameworks lists the built-in engines and every installed runtime / compat package with version,
  ABI compatibility and state (active, standby, safe mode, damaged, incompatible, off). It can switch the loader, remove
  a version, roll back (remove the newest when an older version is installed), retry a version whose start failed, and
  open the App Market's Runtimes & Libraries section, which downloads and installs packages. The list is read on a
  worker; the pane needs no network.

## Crash reports and symbolization

### Where crash logs and reports land

On the SD card (`source/core/paths.cpp`, `source/runtimes/nxwin_host.cpp`, `source/core/crashlog.cpp`):

- **Windowed native crash report (`writeCrash`):**
  `sdmc:/NexvynOS/System/Logs/Crashes/YYYYMMDD-HHMMSS-native.txt`
  (also browsable in the Crash Logs app via `paths::crashReports()`, `source/apps/app_crashlogs.cpp`).
- **App log (`paths::appLog`):**
  `sdmc:/NexvynOS/System/Logs/Apps/<app id>.log` (512 KiB cap, rotates to `.old`).
  - On module load (`loadModule`): logs `module build-id <sha1-hex>`.
  - App `nxn_log(...)` output (e.g. `N6C-ARMED` from `n6_crash_probe`).
  - On fault (`writeCrash`): appends `crash: <kind> in thread <thread>, pc +0x<rel>, lr +0x<rel>, address 0x<far>`, optional `Graphics device lost (VK_ERROR_DEVICE_LOST)`, `build-id: <hex|none>`, and `backtrace: app+0x<rel> ...`.
- **OS-level unhandled fault / isolated non-native fault (`source/main.cpp`, `source/wm/lifecycle.cpp`):**
  Writes `sdmc:/NexvynOS/System/Logs/crash.txt` (`crashlog::notePath()`) first and moves it on next boot to `sdmc:/NexvynOS/System/Logs/Crashes/YYYY-MM-DD HH.MM.SS <kind>.txt` (keeping the newest 10 `.txt` reports in `pruneCrashes()`). Isolated window faults from `lifecycle.cpp:windowFaulted` also write a sibling `.json` via `crash_report::saveReport` (`source/core/crash_report.cpp`); `nxwin_host.cpp:writeCrash` writes only `*-native.txt`.
- **Repeated-crash guard:** After `kMaxCrashes` (`3`) consecutive crashes of the same module binary (`launchStamp` in `nxwin_host.cpp`, or `stampOf(d->module)` in `source/runtimes/nxvmod.cpp:noteCrash`), Nexvyn OS prompts to close/disable the app until a normal exit or new module file arrives.

### Fields in a `*-native.txt` crash report

Written stack-only without heap allocation (`crashlog::write` in `source/core/crashlog.cpp`):

1. `<app id>` (line 1, e.g. `com.nexvyn.test.n6crashprobe`)
2. `Nexvyn OS <version>: fault (windowed native app) - <detail>` (thread, kind, module-relative `pc`/`lr`, `address`, `build-id`, inline `backtrace`)
3. `console uptime: <sec>.<ms> s`
4. `memory: <used> MB in use of <total> MB (reserved at start: <reserved> MB)`
5. `log warnings/errors this session: <count>`
6. `module <name>: base <16-hex>, size 0x<hex>, build-id <sha1-hex|none>` (`nxwin_host.cpp:writeCrash` records `module app` from `a->base..a->end` and `.note.gnu.build-id`)
7. Fault context (omitted for `abort()`/`assert()` where `ctx == nullptr`):
   - `error_desc: 0x<hex>  esr: 0x<hex>  far: <16-hex>`
   - `pc: <16-hex> [(code+0x<off>)]` and `lr: <16-hex> [(code+0x<off>)]`
   - `sp: <16-hex>  fp: <16-hex>`
   - `x0`..`x28` general-purpose registers (four per line)
   - `pc (module-relative): <app+0x... | os+0x... | 0x...>`
   - `lr (module-relative): <app+0x... | os+0x... | 0x...>`
8. `backtrace:` up to 16 frames walked in the faulting thread via `crashlog::walk(fp, sp, ...)` (`  #00 <16-hex> (<app+0x... | os+0x... | 0x...>)`, or `(none: no valid frame pointer chain)`)
9. `--- last log lines ---` followed by recent `system.log` lines (`logx::forEachRecent`).

### Build-id, split debug info, and symbolization command

`sdk/native/toolchain/nexvyn-native.cmake` links every `.nxvmod` and `.nxvlib` with `-g` and `-Wl,--build-id=sha1`, then runs `_nexvyn_split_debug_cmds`:

- `aarch64-none-elf-objcopy --only-keep-debug <module> <module>.debug`
- `aarch64-none-elf-objcopy --strip-debug <module>`

The stripped `<name>.nxvmod` ships in `<name>.nxvapp`; `<name>.nxvmod.debug` stays in the build directory with the matching `.note.gnu.build-id`. Keep `<name>.nxvmod.debug` for every release build.

Exact symbolization command (`tools/nxv_native/__main__.py:cmd_symbolize`):

```sh
python tools/nxv_native symbolize <SD>/NexvynOS/System/Logs/Crashes/<report>-native.txt --elf build/<name>.nxvmod.debug
```

- Omitting `--elf` searches `build/` and `.` (in the current directory and the report's directory) for `.debug`, `.nxvmod`, `.nxvlib`, or `.elf` files whose `.note.gnu.build-id` matches `module <name>: ... build-id <id>`.
- With a recorded build ID, the symbolizer requires a matching ELF even when `--elf` is specified. For legacy reports without an ID, a single explicit ELF can resolve the application frames.
- Archive each release's debug file with `nxv-native archive-symbols build/<name>.nxvmod.debug --symbol-dir <private-root>`. Use a private filesystem with hard-link support. Repeating the command with the same file is safe. Conflicting contents for the same build ID are refused.
- Use `nxv-native symbolize <report> --symbol-dir <private-root>` to resolve reports after a build directory has been removed. Matching archived debug files take precedence over stripped local modules.
- Requires `aarch64-none-elf-addr2line` on `PATH` (or in `DEVKITPRO/devkitA64/bin`, default `C:/devkitPro/devkitA64/bin` on Windows).
- Output format per unique `<name>+0x<offset>` before `--- last log lines ---`:
  `app+0x2fc  n6_crash_here at .../main.c:12`

### Limits

- **Single module table entry (`app`):** `nxwin_host.cpp:writeCrash` currently supplies only `mods[1] = {"app", base, end, buildId}`; frames inside loaded `.nxvlib` plugins do not have separate `module <lib>:` headers and format as `os+0x...` or raw hex.
- **`os+0x...` offsets:** `nxv-native symbolize` skips `os+0x...` unless a matching OS module header is present; resolve OS offsets against `NexvynOS.elf` directly with `aarch64-none-elf-addr2line -f -C -p -e NexvynOS.elf 0x<offset>`.
- **Frame-pointer walk bounds:** `crashlog::walk` requires 16-byte-aligned `fp >= sp`, `fp - sp < 8 MiB`, strictly increasing `fp`, readable stack pages (`svcQueryMemory`), and caps at 16 frames. Release builds keep leaf frame records via `-fno-omit-frame-pointer -mno-omit-leaf-frame-pointer` unless `-DNEXVYN_FRAME_POINTER=OFF` is passed.
- **No registers on `abort()`/`std::terminate`:** `endThisThread` records `crashBt` with `ctx == nullptr`, so `error_desc`/`esr`/`far`, registers, and `pc (module-relative)` lines are absent; `backtrace:` frames still resolve via `app+0x...`.
- **0-byte PNG on crash (N6 plan, item 8/E11):** Reported from Port Studio's screenshot tool (2026-11-26), not written by Nexvyn OS.
- **Host vs console proof:** `tests/run_n6_crash_probe.py` verifies `build-id` parity, split `.debug`, packaging without `.debug`, and `nxv-native symbolize` on a sample `*-native.txt` report (`PASS_HOST`). The recorded emulator run stopped the emulator itself. Live `N6C-ARMED`, `*-native.txt` emission, symbolization and shell recovery remain console `NOT_RUN`.

## Large modules and shared libraries

Run `python tests/run_n6_big_module.py` from the worktree. The runner exports the Native SDK kit,
generates an assembly source in temporary staging and builds a windowed `.nxvmod` with 150 MiB
of file-backed, read-only padding plus one constructor-bearing `.nxvlib`. It checks the ELF load
segment, the package manifest and hashes, and the archive entry count and unpacked bytes against
the installer limits in [nxvpkg_rules.h](../source/core/nxvpkg_rules.h). The repeated
byte pattern compresses well, so the package size applies to this fixture. The installed module
still requires the full read and mapping. The reusable artifact is
`build/n6-big-module/n6_big_module.nxvapp`. The generated source and intermediate binaries
stay under the ignored build directory.

The fast gate at `8f3504c7` with the E12 fixture produced a 158,734-byte package with 12 ZIP
entries and 157,297,081 unpacked bytes. The module was 157,291,648 bytes, including a
157,288,596-byte file-backed read-only load segment. The library was 3,464 bytes.

### Runtime evidence (NOT_RUN)

Install the package and launch `com.nexvyn.test.n6bigmodule` in a hosted window with
`native.windowedLibs` enabled. Record the OS build and module build ID, target, cold or warm
launch, open native apps, and number of repeats. Run the fixture on the isolated emulator
and on the console separately. Use the P7 console row for device timing, heap and kernel
headroom. Record a failed launch as such even when the app never emits a marker.

- In `System/Logs/system.log`, retain the app's `module load … ms` breakdown (read, layout,
  map, link and runtime setup), mapped code/data sizes and process-local code-memory count.
  On mapping failure, retain the error and resource report. In
  `System/Logs/Apps/com.nexvyn.test.n6bigmodule.log`, record the host's `entering main()`
  time and check for
  `N6B-START padding_bytes=157286400 sentinels_ok=1`, `N6B-LIB open_rc=0 load_ns=…`,
  `N6B-LIB-CHECK symbol_ok=1 close_rc=0` and `N6B-END status=COMPLETE`. A successful
  symbol call verifies the library constructor ran.
- `N6B-BUDGET` records cached free heap, shell reserve and available bytes immediately before
  and after the library-open call, or the API error if a sample is unavailable. Both calls
  may read the same sample. The module is already mapped when its entry point runs.
  At link time the loader holds the full file image and the read-only and writable
  backing allocations together. The image plus the mapping sizes reported by the host
  give a lower bound on those allocations, excluding allocator overhead and link scratch.
  For a measured loader peak, a diagnostic OS build needs fresh heap measurements
  before read, after read, after map, during link and after image release. Record the
  minimum free heap and distinguish it from process-wide peak resident memory.
- The loader creates two code-memory objects per successful module or distinct library
  mapping. The SDK has no public count query. For the successful library delta, use
  `nxelf_resource_report` in an integrator diagnostic build immediately before and after
  `loadLib`, with other consumers idle. Expect an increase of two. Closing the library
  handle keeps its mappings until app exit. Verify the process-local count returns to
  the pre-launch baseline after exit. Use the separate P7 exhaustion and reopen check
  for the kernel-wide ceiling, as described in the [N5 budget](current/n5/N5_CODE_MEMORY_BUDGET.md).

## Native C API Reference

Complete reference for every public function, struct, enum, callback, capability bit, and header-only helper in `<nexvyn/*.h>` (Native SDK `1.5`, ABI `v1`). For a flat symbol-to-anchor lookup table, see `SDK/Reference/NATIVE_API_INDEX.md`.

Global rules across all `<nexvyn/*.h>` headers (`nxn_base.h`):
- **C ABI only:** no C++ types, exceptions, or `thread_local` may cross `nxn_*` or `ngfx_*` boundaries.
- **Sized structs:** every non-opaque ABI struct starts with `uint32_t size`; initialize it with `NXN_STRUCT_INIT(type)` before every call (and before every `nxn_event_poll`).
- **Default thread rule:** unless a function specifies a stricter owner thread, it may be called from any app thread (`main` / `nxn_run`, `nxn_thread_start`, `pthread_create`, `std::thread`, or platform threads). Calling from a non-app thread returns `NXN_ERR_NOT_READY`. Handles must not be used concurrently unless documented.
- **Memory ownership:** no `nxn_*` function allocates memory for the caller to free; returned `const char*` pointers belong to the runtime.
- **Umbrella header:** `<nexvyn/nexvyn_native.h>` includes `nxn_base.h`, `nxn_app.h`, `nxn_caps.h`, `nxn_display.h`, `nxn_input.h`, `nxn_event.h`, `nxn_audio.h`, `nxn_fs.h`, `nxn_sys.h`, `nxn_lib.h`, `nxn_ui.h`, `nxn_menu.h`, `nxn_window.h`, `nxn_power.h`, `nxn_dialog.h`, `nxn_jit.h`, `nxn_cpu.h`, `nxn_stream.h`, `nxn_phys.h`, and `nxn_nav.h`. Include `nxn_vm.h`, `nxn_vk.h`, `nxn_nxui.h`, `nxn_os_ui.h`, `nxn_imgui.h`, `nxn_imgui_input.h`, `nxn_imgui_vk.h`, `nxn_port_input.h`, `nxn_scroll_physics.h`, `nxn_provider.h`, `nxn_app_api.h`, `nexgfx_native.h`, and `nexgfx_backend.h` directly when used.

### Native manifest keys (app.json)

| Key | Type | Default / Bounds | Effect and version |
|---|---|---|---|
| `runtime` | string | `"native"` | Selects the native module runtime (`"minSdk": "1.10"` required for native packages). |
| `mode` | string | `"window"` | `"window"` (legacy alias `"windowed"`), `"fullscreen"`, or legacy `"exclusive"` (`.nro`). |
| `minNative` | string | `"1.0"` | Minimum Native SDK version required (`"1.0"`..`"1.5"`). Raises default eligibility for 1.1+ lifecycle/menu/arena/TLS/EH and 1.2+ power events. |
| `targetNative` | string | `minNative` (else `"1.0"`) | Native behavior level tested against; e.g. `"1.4"` opts into `NXN_FAULT_TRAP` delivery (`BRK`/`UDF`), `"2.0"` enables responsive defaults. |
| `minSdk` / `targetSdk` | string | `"1.10"` | Script SDK floor required by the package format and tested SDK behavior target. |
| `mainStackKiB` | number | `512` KiB (`256..8192`) | Hosted main-thread stack size, rounded up to a multiple of `4` KiB; out-of-range/invalid values are ignored (Native 1.3). |
| `threadStackKiB` | number | `128` KiB (`128..8192`) | OS 1.5.1: default stack of the app's `pthread` / `std::thread` threads that ask for no stack size, rounded up to a multiple of `4` KiB; missing/invalid keeps `128` KiB. Explicit stack sizes are never changed. Stack is real memory (60 threads x 1 MiB = 60 MiB). Does not change `getrlimit(RLIMIT_STACK)` (still `8 MiB`). |
| `memory` | number | none (`1..16384` MiB) | Heap budget requested at launch; checked against free heap minus OS reserve and bounds `nxn_vm_*` charges; out-of-range ignored. |
| `grants` | string[] | omitted | Native 1.5 optional permission gates: `"jit"` (`NXN_CAP_JIT`) and `"fault"` (`NXN_CAP_FAULT_HANDLER`, `NXN_VM_AUTO_COMMIT`, `nxn_vm_watch`, `nxn_vm_watch_collect`, `nxn_vm_write`). Global OS settings remain master switches; omitting `"grants"` preserves setting-only behavior; unknown entries are logged once and ignored. |
| `permissions` | string[] | `[]` | Enforced native permissions: `"network"` (BSD sockets/resolver) and `"notifications"` (`nxn_notify`), queryable via `nxn_perm_query` / `nxn_perm_request`. |
| `loadingHint` | boolean | `false` | SDK 1.13: extends the not-responding dialog ceiling from 5 s to 120 s once a frame is shown. Native 1.5 apps can also extend dynamically with `nxn_app_busy`. |
| `liveResize` | boolean | host policy | Windowed apps with `minNative` >= `"1.1"`: opts into or out of live resize delivery (subject to `native.liveResize`). |
| `fullscreenPause` | boolean | `false` | Fullscreen apps: lets the shell pause desktop composition and free rebuildable caches while fullscreen and focused. |
| `vulkan` | boolean | `false` | Declares a Vulkan-aware module for packer checks; does not activate Vulkan on its own (probe `nxn_vk_available()` at runtime). |
| `fileTypes` | string[] | `[]` | OS 1.5.4: extensions (`".nes"`) the app opens from Files / Open With; the path arrives as `argv[1]`, `nxn_launch_arg_get` and `NXN_EVENT_OPEN` (window / fullscreen mode only; an exclusive `.nro` gets none). |
| `window` | object | host default | `width`, `height`, `minWidth`, `minHeight`, `resizable` for windowed mode. |
| `needs` / `provider` | array / object | omitted | Shared library dependencies (`"type": "lib"`) and Runtime Provider identity (`abi: 1`). |

See [the package format](NXVAPP_FORMAT.md) for the complete `app.json` specification.

### Base and umbrella (nxn_base.h, nexvyn_native.h)

- **Macros & typedefs:** `NXN_ABI_VERSION` (`1`, `nexvyn_native.h`, 1.0), `NXN_ABI_GEN` (`1`, `nxn_base.h`, 1.0), `NXN_VERSION_MAJOR` (`1`), `NXN_VERSION_MINOR` (`5`), `NXN_VERSION_STRING` (`"1.5"`), `NXN_API`, `NXN_EXTERN_C_BEGIN`, `NXN_EXTERN_C_END`, `NXN_STRUCT_INIT(type)` (zero-initializes a struct and sets `.size = sizeof(type)`), `nxn_result` (`int32_t`).
- **Result codes (`nxn_result`, 1.0):** `NXN_OK` (`0`), `NXN_ERR_INVALID` (`-1`), `NXN_ERR_UNSUPPORTED` (`-2`), `NXN_ERR_NOT_READY` (`-3`), `NXN_ERR_IO` (`-4`), `NXN_ERR_DENIED` (`-5`), `NXN_ERR_NO_MEMORY` (`-6`), `NXN_ERR_TOO_SMALL` (`-7`), `NXN_ERR_NOT_FOUND` (`-8`), `NXN_ERR_SYSTEM` (`-9`), `NXN_ERR_CANCELLED` (`-10`), `NXN_ERR_TIMEOUT` (`-11`, reserved), `NXN_ERR_BUSY` (`-12`), `NXN_ERR_EXISTS` (`-13`, reserved), `NXN_ERR_LIMIT` (`-14`).

### app (nxn_app.h, nxn_app_api.h)

**Types, callbacks, and constants (`nxn_app.h`):**
- `nxn_init_params` (1.0, sized): `size`, `flags` (`NXN_INIT_NO_CRASH_HANDLER = 1<<0`, `NXN_INIT_NO_RETURN = 1<<1`), `standalone_id`.
- `nxn_caps` (1.0, sized; `gfx_apis`/`vk_max_*` appended in 1.2, `features2` in OS 1.5.4): `size`, `abi_gen`, `version_major`, `version_minor`, `features` (`NXN_CAP_*` bitmask, capability bits 0-63), `gl_max_major`, `gl_max_minor`, `gles_max_major`, `gles_max_minor`, `gfx_apis` (`NXN_GFX_API_GL_CORE = 1<<0`, `NXN_GFX_API_GLES = 1<<1`, `NXN_GFX_API_VULKAN = 1<<2`), `vk_max_major`, `vk_max_minor`, `features2` (`NXN_CAP2_*` bitmask, capability bits 64-127; 48-byte struct). An OS before 1.5.4 never writes `features2`, so it reads 0 there when the struct was set up with `NXN_STRUCT_INIT`; an app built with the 40-byte struct never sees it. `NXN_CAP2_CAPS_V2` (bit 64) says the system fills `features2`; `NXN_CAP2_APP_OPEN` (bit 65, OS 1.5.4) announces `nxn_app_launch`, `nxn_os_open`, `nxn_launch_arg_get` and `NXN_EVENT_OPEN`.
- `nxn_info` (1.0, sized): `size`, `hosted`, `theme_dark`, `accent_rgb` (`0xRRGGBB`), `confirm_buttons`, `cancel_buttons`.
- `nxn_return_reason` (1.0): `NXN_RETURN_NORMAL` (`0`), `NXN_RETURN_USER` (`1`), `NXN_RETURN_ERROR` (`2`), `NXN_RETURN_CRASH` (`3`, set by runtime only).
- `nxn_info_key` (1.0): `NXN_INFO_APP_ID` (`0`), `NXN_INFO_APP_VERSION` (`1`), `NXN_INFO_OS_VERSION` (`2`), `NXN_INFO_SDK_VERSION` (`3`), `NXN_INFO_NATIVE_VERSION` (`4`), `NXN_INFO_LANGUAGE` (`5`), `NXN_INFO_USER_NAME` (`6`), `NXN_INFO_THEME` (`7`).
- `nxn_entry_fn` (1.0): `int (*nxn_entry_fn)(int argc, char** argv)`.
- `NXN_EXIT_CRASHED` (`0x6E786E00`, 1.0): exit status returned by `nxn_run` on a recorded main-thread CPU fault.

| Function (`nxn_app.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_init(params)` | Initializes runtime, opens log, reads hand-off (`params` may be NULL; already done in `.nxvmod`). | Main thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_SYSTEM` | 1.0 | Always |
| `nxn_shutdown()` | Writes exit record, closes open handles, invalidates `nxn_info_string` pointers. | Main thread (after joining workers) | void | 1.0 | Always |
| `nxn_run(argc, argv, entry, params)` | Runs `nxn_init`, `entry` inside crash guard, then `nxn_shutdown`. In a module Nexvyn OS started (`.nxvmod`/`.nxvlib` inside a windowed app) the loader already called `nxn_init` and owns the crash guard and teardown, so `nxn_run` runs the entry but does not shut down (OS 1.4.71; earlier builds closed the app early). | Main thread | Entry return or `NXN_EXIT_CRASHED` | 1.0 (loader-owned teardown: 1.4.71) | Always |
| `nxn_should_quit()` | Returns nonzero when close/return requested or a worker crashed; main-thread calls signal liveness. | Any app thread | `0` or `1` | 1.0 | Always |
| `nxn_app_busy(seconds)` | Extends not-responding watchdog deadline (`seconds` clamped `1..600`, max 600 s from now; host-tested, console `NOT_RUN`). | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_NOT_READY` | 1.5 | `NXN_CAP_APP_BUSY` |
| `nxn_request_return(reason, code, message)` | Records return reason/code/message (<= 200 UTF-8 bytes) and sets `nxn_should_quit()` true. | Any app thread | void | 1.0 | Always |
| `nxn_caps_get(out)` | Copies advertised runtime capability snapshot without starting drivers or probing hardware. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY` | 1.0 | Always |
| `nxn_info_get(out)` | Fills `nxn_info` (hosted state, theme, accent, confirm/cancel button masks). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY` | 1.0 | Always |
| `nxn_info_string(key)` | Returns static UTF-8 string for `nxn_info_key` (`""` if unknown/standalone); valid until `nxn_shutdown`. | Any app thread | `const char*` (never NULL) | 1.0 | Always |
| `nxn_last_error()` | Returns calling thread's last `NXN_ERR_SYSTEM` / `NXN_ERR_IO` description (`""` if none). | Any app thread | `const char*` (never NULL) | 1.0 | Always |

**Capability bits (`NXN_CAP_*` in `nxn_app.h`, `uint64_t` bitmask in `nxn_caps.features`):**

| Capability | Bit | Ver | Meaning and gate |
|---|---|---|---|
| `NXN_CAP_HOSTED` | 0 | 1.0 | Launched by Nexvyn OS (hand-off present). |
| `NXN_CAP_RETURN` | 1 | 1.0 | Exiting the app returns to Nexvyn OS. |
| `NXN_CAP_CRASH_GUARD` | 2 | 1.0 | CPU faults are caught and recorded. |
| `NXN_CAP_GL_CORE` | 3 | 1.0 | OpenGL core profile available up to `gl_max_major.gl_max_minor`. |
| `NXN_CAP_GLES` | 4 | 1.0 | OpenGL ES available up to `gles_max_major.gles_max_minor`. |
| `NXN_CAP_AUDIO` | 5 | 1.0 | PCM audio streams (`nxn_audio.h`). |
| `NXN_CAP_TOUCH` | 6 | 1.0 | Touch input (`nxn_input_touch`). |
| `NXN_CAP_KEYBOARD` | 7 | 1.0 | USB keyboard state (`nxn_input_key_held`). |
| `NXN_CAP_APPLET_MODE` | 8 | 1.0 | Running under applet mode (reduced memory). |
| `NXN_CAP_EVENTS` | 9 | 1.0 | `nxn_event_poll` and `nxn_display_resize`. |
| `NXN_CAP_SHARED_LIBS` | 10 | 1.0 | `nxn_lib_open` (`.nxvlib` loading; `native.windowedLibs` in windowed mode). |
| `NXN_CAP_WINDOWED` | 11 | 1.0 | Running as an in-process `.nxvmod` window or fullscreen inside Nexvyn OS. |
| `NXN_CAP_AUDIO_CLEAR` | 12 | 1.1 | `nxn_audio_clear` supported on push streams. |
| `NXN_CAP_USB_INPUT` | 13 | 1.1 | `nxn_input_key_poll`, `nxn_input_text`, `nxn_input_mouse`. |
| `NXN_CAP_POWER_EVENTS` | 14 | 1.1 | `NXN_EVENT_DOCK`, `NXN_EVENT_SUSPEND`, `NXN_EVENT_RESUME` (`minNative` >= 1.1). |
| `NXN_CAP_NOTIFY` | 15 | 1.1 | `nxn_notify` (windowed; also requires `"notifications"` permission). |
| `NXN_CAP_CLIPBOARD` | 16 | 1.1 | `nxn_clipboard_get` / `nxn_clipboard_set` (windowed). |
| `NXN_CAP_RUMBLE` | 17 | 1.1 | `nxn_rumble` (windowed, focused). |
| `NXN_CAP_PICKER` | 18 | 1.1 | `nxn_pick`, `nxn_grant_get`, `nxn_grant_check`, `nxn_grant_revoke` (windowed). |
| `NXN_CAP_SAVEDATA` | 19 | 1.1 | `nxn_save_path`, `nxn_save_backup*`, `nxn_save_restore` (windowed). |
| `NXN_CAP_PERMISSIONS` | 20 | 1.1 | `nxn_perm_query`, `nxn_perm_request` (windowed). |
| `NXN_CAP_UI_TOKENS` | 21 | 1.1 | `nxn_ui_tokens_get`, `nxn_ui_font_get`, `nxn_ui_icon_code`, `NXN_EVENT_THEME`. |
| `NXN_CAP_TEXT` | 22 | 1.1 | `nxn_tr`, `nxn_tr_format` package localization. |
| `NXN_CAP_NEXGFX` | 23 | 1.1 | GL context satisfies NexGFX (OpenGL 4.3 core). |
| `NXN_CAP_MIXER` | 24 | 1.1 | `nxn_sfx_play`, `nxn_sfx_stop_all`, `nxn_tone` (windowed). |
| `NXN_CAP_INPUT_ACTIONS` | 25 | 1.1 | `nxn_input_action_buttons` (windowed). |
| `NXN_CAP_TLS` | 26 | 1.1 | `thread_local` / `__thread` in windowed modules (`native.windowedTls`; default on for `minNative` >= 1.1; console `NOT_RUN`). |
| `NXN_CAP_CXX_EXCEPTIONS` | 27 | 1.1 | C++ exceptions across module/libraries (`native.windowedEh`; default on for `minNative` >= 1.1; console `NOT_RUN`). |
| `NXN_CAP_JIT` | 28 | 1.1 | `nxn_jit_*` RW/RX executable buffers (`native.windowedJit` + `"jit"` in `"grants"` when present; on by default since OS 1.4.4; console `NOT_RUN`). |
| `NXN_CAP_FAULT_HANDLER` | 29 | 1.1 | `nxn_fault_handler_set` (`native.windowedFaultHandler` + `"fault"` in `"grants"` when present; on by default since OS 1.4.4; console `NOT_RUN`). |
| `NXN_CAP_GUARD_PAGES` | 30 | 1.1 | `nxn_mem_guard` (`native.windowedGuardPages`; on by default since OS 1.4.4; console `NOT_RUN`). |
| `NXN_CAP_MENU` | 31 | 1.1 | `nxn_menu_set` / `nxn_menu_clear` / `NXN_EVENT_MENU` (`native.windowMenu`, `minNative` >= 1.1; console `NOT_RUN`). |
| `NXN_CAP_UI_FONT_CJK` | 32 | 1.1 | System answers `NXN_UI_FONT_CJK` queries (font file itself may still return `NXN_ERR_NOT_FOUND`). |
| `NXN_CAP_WINDOW_CTL` | 33 | 1.2 | `nxn_window_set_title` / `set_mode` / `set_modified` (windowed). |
| `NXN_CAP_POWER_STATE` | 34 | 1.2 | `nxn_power_get`, `NXN_EVENT_POWER` (`minNative` >= 1.2 for events). |
| `NXN_CAP_DIALOG` | 35 | 1.2 | `nxn_dialog`, `nxn_prompt` (windowed). |
| `NXN_CAP_TEXT_REQUEST` | 36 | 1.1 | `nxn_input_text_request` on-screen keyboard trigger (windowed). |
| `NXN_CAP_INPUT_ROUTER` | 37 | 1.2 | `nxn_input_relative_mouse`, `nxn_input_mouse_delta`, `nxn_input_pad_count`, `nxn_input_pad_poll`. |
| `NXN_CAP_STREAM` | 38 | 1.2 | `nxn_stream_*` hosted shared block cache (`native.stream`, default on). |
| `NXN_CAP_PHYS` | 39 | 1.2 | `nxn_phys_*` 3D collision (`native.phys`, default on; windowed only). |
| `NXN_CAP_NAV` | 40 | 1.2 | `nxn_nav_*` 3D navigation (`native.nav`, default on; windowed only). |
| `NXN_CAP_VULKAN` | 41 | 1.2 | Vulkan driver compiled in and startup driver check passed (`native.vulkanOff=1` disables). |
| `NXN_CAP_MEMORY_BUDGET` | 42 | 1.2 | `nxn_memory_budget_get`, `nxn_memory_budget_request` (windowed). |
| `NXN_CAP_VM_AUTO_COMMIT` | 43 | 1.4 | `nxn_vm_reserve` accepts `NXN_VM_AUTO_COMMIT` (`native.windowedFaultHandler` + `"fault"` grant when `"grants"` present; console `NOT_RUN`). |
| `NXN_CAP_APP_BUSY` | 44 | 1.5 | `nxn_app_busy` watchdog extension (windowed; host-tested, console `NOT_RUN`). |

**Generated cross-runtime C helpers (`nxn_app_api.h`, opt-in header, not in `nexvyn_native.h`):**
- `nxn_app_exit()`, `nxn_app_info()`, `nxn_app_language()`, `nxn_app_theme()`, `nxn_ui_measure_text(text, size)`, `nxn_ui_button(id, label)`, `nxn_ui_label(text, style)`, `nxn_input_touch_count()`, `nxn_input_action_down(action)` (non-consuming held semantic action snapshot), `nxn_input_action_pressed(action)` (current shell input frame press snapshot), `nxn_system_ticks_ms()`, `nxn_system_battery_level()`. Any app thread; windowed host imports.
- **Header caution:** `nxn_app_api.h` also declares a legacy `const void* nxn_ui_tokens_get(void)` guarded by `#ifndef NEXVYN_NXN_UI_H`; include `<nexvyn/nxn_ui.h>` (or `<nexvyn/nexvyn_native.h>`) before `nxn_app_api.h` so `nxn_ui.h`'s typed `nxn_ui_tokens_get(nxn_ui_tokens*)` takes precedence.

### audio (nxn_audio.h)

**Types and callbacks:**
- `nxn_audio` (1.0): opaque audio stream handle (up to 8 per app in windowed mode).
- `nxn_audio_format` (1.0): `NXN_AUDIO_S16` (`0`), `NXN_AUDIO_F32` (`1`).
- `nxn_audio_callback` (1.0): `void (*nxn_audio_callback)(void* user, void* buffer, uint32_t bytes)` — runs on a library-owned app audio thread; keep short, no I/O, never call `nxn_audio_close` inside it.
- `nxn_audio_params` (1.0, sized): `size`, `rate` (`0` = 48000 Hz, range `8000..192000`), `channels` (`0` = 2, range `1..8`; >2-channel console output `NOT_RUN`), `format`, `frames` (`0` = 1024, max `16384`), `callback` (NULL = push mode), `user`.
- `nxn_audio_stats` (1.2, sized): `size`, `reserved`, `underruns`, `mixer_reads`, `queued_frames`, `reserved2`, `latency_ns` (queued duration + 1 mixer period; downstream hardware latency excluded / console `NOT_RUN`).

| Function (`nxn_audio.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_audio_open(params, out)` | Opens a paused stream (`params` NULL = 48 kHz stereo S16 push; ring holds 96000 frames). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_SYSTEM`, `NXN_ERR_UNSUPPORTED` | 1.0 | `NXN_CAP_AUDIO` |
| `nxn_audio_close(a)` | Stops and frees stream (NULL ignored). | Any app thread (never from its own callback) | void | 1.0 | `NXN_CAP_AUDIO` |
| `nxn_audio_pause(a, paused)` | Pauses (`1`) or resumes (`0`) playback. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY` | 1.0 | `NXN_CAP_AUDIO` |
| `nxn_audio_queue(a, data, bytes)` | Appends PCM frames in push mode (waits up to 250 ms when ring is full). | Single producer thread per stream | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_NOT_READY` | 1.0 | `NXN_CAP_AUDIO` |
| `nxn_audio_queued_bytes(a)` | Returns unplayed bytes queued in push stream. | Any app thread | `uint32_t` byte count | 1.0 | `NXN_CAP_AUDIO` |
| `nxn_audio_clear(a)` | Drops queued unplayed PCM in push stream. | Stream producer thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_AUDIO_CLEAR` |
| `nxn_sfx_play(name_or_path, volume, loops)` | Queues a system sound name or wav/ogg/mp3 path on the OS mixer (`volume` `0..1`, `loops` `0..99`). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_MIXER` |
| `nxn_tone(freq_hz, seconds, volume, wave)` | Plays synthesized wave (`20..20000` Hz, `0.01..10` s, `0..1`, `wave` `0` sine / `1` square / `2` saw / `3` triangle / `4` noise). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_MIXER` |
| `nxn_sfx_stop_all()` | Stops all active `nxn_sfx_play` / `nxn_tone` sounds of this app. | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_MIXER` |
| `nxn_audio_stats_get(a, out)` | Reads atomic underrun/read/queued counters and estimated `latency_ns`. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_AUDIO` (windowed; 1.3 host export) |

### caps (nxn_caps.h)

Header-only helpers built on `nxn_caps_get` (requires no `minNative` bump).
- **Enum `nxn_capability` (1.2):** `NXN_QUERY_JIT` (`1`), `NXN_QUERY_GUARD_PAGES` (`2`), `NXN_QUERY_FAULT_HANDLER` (`3`), `NXN_QUERY_THREAD_TLS` (`4`), `NXN_QUERY_GL_CORE` (`5`), `NXN_QUERY_GLES` (`6`), `NXN_QUERY_NEXGFX` (`7`), `NXN_QUERY_VULKAN` (`8`), `NXN_QUERY_VM_AUTO_COMMIT` (`9`, 1.4).
- **Capability space v2 (OS 1.5.4):** `NXN_QUERY_BIT_BASE + n` (`0x100 + n`) names bit `n` of the 128-bit capability space (`features` for 0-63, `features2` for 64-127); `NXN_QUERY_CAP_BIT(n)` builds it. Each new capability gets a named constant in that range, first `NXN_QUERY_CAPS_V2` (`0x140`, `NXN_CAP2_CAPS_V2`), then `NXN_QUERY_APP_OPEN` (`0x141`, `NXN_CAP2_APP_OPEN`: open, launch and the launch argument). `NXN_QUERY_BIT_END` (`0x180`) is the first value past the space. Test by name: `nxn_capability_query(NXN_QUERY_CAPS_V2)` or `nxn_caps_has(&caps, NXN_QUERY_CAPS_V2)`, not by reading the words.

| Inline helper (`nxn_caps.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_capability_query(capability)` | Queries whether a capability path is advertised (no hardware probe); since OS 1.5.4 any `NXN_QUERY_*` name or `NXN_QUERY_CAP_BIT(n)`. | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_SYSTEM` | 1.2 | None (uses `nxn_caps_get`) |
| `nxn_caps_has(caps, capability)` | Tests one named capability (any bit 0-127) on a filled `nxn_caps`; never reads past `caps->size`. | Any thread | `1` or `0` (also for NULL or an unknown selector) | 1.5 (OS 1.5.4) | None |
| `nxn_caps_has_gfx_api(caps, api_bit)` | Tests one `NXN_GFX_API_*` bit on a filled `nxn_caps`, falling back to `features` if `gfx_apis` is 0. | Any thread | `1` or `0` | 1.2 | None |
| `nxn_caps_gfx_version(caps, api_bit, max_major, max_minor)` | Returns advertised max version for one `NXN_GFX_API_*` bit (zeroes outputs first). | Any thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID` | 1.2 | None |
| `nxn_gfx_api_query(api_bit, max_major, max_minor)` | Combines `nxn_caps_get` and `nxn_caps_gfx_version`. | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY` | 1.2 | None |

### cpu (nxn_cpu.h)

- **Feature bits (`nxn_cpu_info.features`, 1.2):** `NXN_CPU_FEAT_NEON` (`1<<0`), `NXN_CPU_FEAT_FP` (`1<<1`), `NXN_CPU_FEAT_AES` (`1<<2`), `NXN_CPU_FEAT_PMULL` (`1<<3`), `NXN_CPU_FEAT_SHA1` (`1<<4`), `NXN_CPU_FEAT_SHA2` (`1<<5`), `NXN_CPU_FEAT_CRC32` (`1<<6`), `NXN_CPU_FEAT_FP16` (`1<<7`), `NXN_CPU_FEAT_ATOMICS` (`1<<8`).
- **Flag (`nxn_cpu_info.flags`, 1.2):** `NXN_CPU_FLAG_FIXED_FEATURES` (`1<<0`) — `features`, `implementer` (`0x41`), and `part` (`0xD07`) are fixed Cortex-A57 values (not EL0-probed); cache line sizes come from `CTR_EL0`.
- **Struct `nxn_cpu_info` (1.2, sized >= 8):** `size`, `version` (`1`), `features`, `flags`, `implementer`, `part`, `core_count` (`4`), `process_core_mask`, `worker_core_mask` (cores 1 and 2 intersected with process mask, max `0x6`), `current_core`, `dcache_line`, `icache_line`, `cache_writeback_granule`, `ctr_el0`.

| Function (`nxn_cpu.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_cpu_info_get(out)` | Reads CPU features, core/worker affinity masks, current core, and cache line sizes. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID` (`NULL` or `size < 8`) | 1.2 | Always (1.3 host export) |

### dialog (nxn_dialog.h)

- **Constants (1.2):** `NXN_DIALOG_MAX_BUTTONS` (`4`), `NXN_DIALOG_NONE` (`0xFFFFFFFFu`).
- **Struct `nxn_dialog_params` (1.2, sized):** `size`, `flags` (`0`), `title` (NULL = app name), `message` (cut at 2000 bytes), `buttons` (`1..4` labels, cut at 48 bytes each; may be `nxn_tr` keys), `button_count`, `cancel_button` (`NXN_DIALOG_NONE` = last button), `danger_button` (`NXN_DIALOG_NONE` = none), `reserved` (`0`).

| Function (`nxn_dialog.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_dialog(params, picked)` | Shows a blocking OS alert/confirmation dialog (one per app at a time). | Any app thread (worker thread to keep rendering) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_BUSY`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_DIALOG` |
| `nxn_prompt(title, message, initial, out, cap)` | Shows a blocking OS text prompt (`out` set to `""` on cancel). | Any app thread (worker thread to keep rendering) | `NXN_OK`, `NXN_ERR_CANCELLED`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_BUSY`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_DIALOG` |

### display (nxn_display.h)

**Types and flags:**
- `nxn_display` (1.0): opaque display/EGL context handle (one per app).
- `nxn_gfx_api` (1.0): `NXN_GFX_GL_CORE` (`0`, default 4.3), `NXN_GFX_GLES` (`1`, default 3.2).
- Display flags (1.0): `NXN_DISPLAY_NO_VSYNC` (`1<<0`), `NXN_DISPLAY_DEBUG` (`1<<1`).
- `nxn_display_params` (1.0, sized): `size`, `api`, `major`, `minor`, `width`, `height` (`0,0` = window content size or 1280x720 handheld / 1920x1080 docked; max 4096x4096), `depth_bits` (`0` = 24), `stencil_bits` (`0` = 8), `flags`.

| Function (`nxn_display.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_display_open(params, out)` | Creates EGL surface and GL/GLES context and makes it current (one per app; incompatible with simultaneous Vulkan proc lookup). | Display owner thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_SYSTEM`, `NXN_ERR_NO_MEMORY` | 1.0 | `NXN_CAP_GL_CORE` or `NXN_CAP_GLES` |
| `nxn_display_close(d)` | Destroys display surface and context (NULL ignored). | Display owner thread | void | 1.0 | Same |
| `nxn_display_swap(d)` | Publishes current frame and paces to display; counts as liveness. | Display owner thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_SYSTEM` (lost context; frame dropped) | 1.0 | Same |
| `nxn_display_size(d, width, height)` | Reads current framebuffer dimensions (either pointer may be NULL). | Display owner thread | `NXN_OK`, `NXN_ERR_INVALID` | 1.0 | Same |
| `nxn_display_resize(d, width, height)` | Recreates surface (`0,0` = current mode size) keeping context current; call between frames and update `glViewport`. | Display owner thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_BUSY` (frames in flight ~250 ms), `NXN_ERR_SYSTEM` | 1.0 | `NXN_CAP_EVENTS` for resize events |
| `nxn_display_set_interval(d, interval)` | Sets swap interval (`1` every vsync, `2` every 2nd vsync); survives resize/dock; ignored with `NXN_DISPLAY_NO_VSYNC`. | Display owner thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | Windowed (1.3 host export) |
| `nxn_display_last_present_ns(d, out)` | Monotonic `nxn_time_ns()` of last compositor handoff (`0` before first present). | Display owner thread | `NXN_OK`, `NXN_ERR_INVALID` | 1.2 | Windowed (1.3 host export) |
| `nxn_display_proc(name)` | Loads OpenGL / GLES entry points (returned pointers stay valid for app lifetime). | Display owner thread | Function pointer or `NULL` | 1.0 | `NXN_CAP_GL_CORE` or `NXN_CAP_GLES` |

### event (nxn_event.h)

- **Enum `nxn_event_type`:** `NXN_EVENT_NONE` (`0`), `NXN_EVENT_RESIZE` (`1`, 1.0: `width`, `height`, `docked`), `NXN_EVENT_QUIT` (`2`, 1.0), `NXN_EVENT_FOCUS` (`3`, 1.0: `focused`), `NXN_EVENT_DOCK` (`4`, 1.1: `NXN_CAP_POWER_EVENTS`, `minNative` >= 1.1), `NXN_EVENT_SUSPEND` (`5`, 1.1: `NXN_CAP_POWER_EVENTS`, `minNative` >= 1.1), `NXN_EVENT_RESUME` (`6`, 1.1: `NXN_CAP_POWER_EVENTS`, `minNative` >= 1.1), `NXN_EVENT_THEME` (`7`, 1.1: `NXN_CAP_UI_TOKENS`, `minNative` >= 1.1), `NXN_EVENT_MENU` (`8`, 1.1: `NXN_CAP_MENU`, `minNative` >= 1.1, never merged, `item_id`), `NXN_EVENT_POWER` (`9`, 1.2: `NXN_CAP_POWER_STATE`, `minNative` >= 1.2, <= 1/s, merged), `NXN_EVENT_LANGUAGE` (`10`, 1.2: `minNative` >= 1.1, merged), `NXN_EVENT_OPEN` (`11`, OS 1.5.4: `NXN_QUERY_APP_OPEN`, `minNative` >= 1.1, merged; read the argument with `nxn_launch_arg_get`).
- **Struct `nxn_event` (1.0, reset `.size` before EVERY poll):** `size`, `type`, `time_ns`, `width`, `height`, `docked`, `focused`, `item_id`, `reserved`.

| Function (`nxn_event.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_event_poll(out)` | Pops next queued lifecycle/window/menu/power event (same-kind state events coalesce; `NXN_EVENT_MENU` never merges). | Single consumer thread (main thread) | `1` (event written), `0` (empty), or negative `nxn_result` | 1.0 | `NXN_CAP_EVENTS` |

### fs (nxn_fs.h)

- **Large reads and writes (1.5.3):** newlib gives every `FILE` a 1 KiB buffer on the console, so a large `fread` / `fwrite` becomes one file-system request per KiB. The kit's whole-file helpers (`nxn_fs` read and write of a full file) now call `read()` / `write()` on the descriptor in requests of up to 1 MiB. In your own code, do the same for big blocks, or give the stream a large buffer with `setvbuf` right after `fopen`.

- **Enum `nxn_dir` (1.0):** `NXN_DIR_DATA` (`0`, persistent rw), `NXN_DIR_CACHE` (`1`, clearable rw), `NXN_DIR_BUNDLE` (`2`, read-only package folder), `NXN_DIR_DOCUMENTS` (`3`, OS 1.5.4, `NXN_CAP2_DOCUMENTS`: your own visible folder `Documents/<app name>`, see below). Relative paths must not contain `".."`, leading `"/"`, or `"sdmc:"`.

| Function (`nxn_fs.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_fs_path(dir, rel, out, out_size)` | Builds full `"sdmc:/..."` path (`rel` may be `""`). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_DENIED`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_NOT_READY` | 1.0 | Always |
| `nxn_fs_mkdirs(dir, rel)` | Creates directory and parents inside writable `dir`. | Any app thread (serialized) | `NXN_OK`, `NXN_ERR_DENIED`, `NXN_ERR_INVALID`, `NXN_ERR_IO`, `NXN_ERR_NOT_READY` | 1.0 | Always (`DATA`/`CACHE`) |
| `nxn_fs_write(dir, rel, data, bytes)` | Writes complete file with recoverable rename replacement (reserves `.tmp` and `.nxn-old~` siblings; not power-loss fsync durable). | Any app thread (serialized) | `NXN_OK`, `NXN_ERR_DENIED` (`BUNDLE`), `NXN_ERR_INVALID`, `NXN_ERR_IO`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_NOT_READY` | 1.0 | Always (`DATA`/`CACHE`) |
| `nxn_fs_read(dir, rel, buf, cap, read_bytes)` | Reads entire file into `buf` (nothing read if larger than `cap`). | Any app thread (serialized) | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_DENIED`, `NXN_ERR_IO`, `NXN_ERR_INVALID` | 1.0 | Always |

### imgui (nxn_imgui.h, nxn_imgui_input.h, nxn_imgui_vk.h)

Header-only C++ helpers for Dear ImGui apps (include after `<imgui.h>` and `<nexvyn/nexvyn_native.h>`). Call on the UI/display owner thread.
- **`nxn_imgui.h` flags:** `NXN_IMGUI_ALL_SCRIPTS` (`1<<0`), `NXN_IMGUI_NO_CJK` (`1<<1`), `NXN_IMGUI_CJK_LARGE` (`1<<2`), `NXN_IMGUI_CJK_COMMON` (`1<<3`).
- **`nxn_imgui.h` inline functions:** `nxn_imgui_enable_gamepad(io)`, `nxn_imgui_language(out[3])`, `nxn_imgui_ranges(flags)`, `nxn_imgui_text_builder()`, `nxn_imgui_text_generation()`, `nxn_imgui_add_text(utf8)`, `nxn_imgui_add_lang_text(lang)` (reads `<bundle>/lang/<code>.json`, max 256 KiB), `nxn_imgui_cjk_ranges(atlas, lang, flags)`, `nxn_imgui_add_font(atlas, font, px, flags, icon_ranges)` (uses `NXN_CAP_UI_FONT_CJK` when present), `nxn_imgui_text_sync()` (calls `nxn_input_text_request` when `NXN_CAP_TEXT_REQUEST` is set).
- **`nxn_imgui_input.h` structs:** `nxn_imgui_scroll_position`, `nxn_imgui_input_state`, `nxn_imgui_lifecycle_state`.
- **`nxn_imgui_input.h` inline functions:** `nxn_imgui_lifecycle()`, `nxn_imgui_input_event(event)` (handles focus/suspend/resume/quit cancellation edges), `nxn_imgui_hid_key(usage)`, `nxn_imgui_input(state, in, dt)` (feeds gamepad, keyboard, text, stable-ID touch, mouse, right-stick scroll before `ImGui::NewFrame()`).
- **`nxn_imgui_vk.h` inline function:** `nxn_imgui_vulkan_init(info)` (checks `nxn_vk_available()`, resolves `vkGetInstanceProcAddr` via `nxn_vk_proc`, loads functions, and initializes `ImGui_ImplVulkan`; caller owns Vulkan resources and teardown).

### input (nxn_input.h)

**Constants (1.0):**
- Buttons (`uint64_t`): `NXN_BTN_A` (`1<<0`), `NXN_BTN_B` (`1<<1`), `NXN_BTN_X` (`1<<2`), `NXN_BTN_Y` (`1<<3`), `NXN_BTN_LSTICK` (`1<<4`), `NXN_BTN_RSTICK` (`1<<5`), `NXN_BTN_L` (`1<<6`), `NXN_BTN_R` (`1<<7`), `NXN_BTN_ZL` (`1<<8`), `NXN_BTN_ZR` (`1<<9`), `NXN_BTN_PLUS` (`1<<10`), `NXN_BTN_MINUS` (`1<<11`), `NXN_BTN_LEFT` (`1<<12`), `NXN_BTN_UP` (`1<<13`), `NXN_BTN_RIGHT` (`1<<14`), `NXN_BTN_DOWN` (`1<<15`).
- Actions: `NXN_ACT_CONFIRM` (`1<<0`), `NXN_ACT_CANCEL` (`1<<1`).
- Modifiers: `NXN_MOD_SHIFT` (`1<<0`), `NXN_MOD_CTRL` (`1<<1`), `NXN_MOD_ALT` (`1<<2`), `NXN_MOD_GUI` (`1<<3`).
- Mouse buttons: `NXN_MOUSE_LEFT` (`1<<0`), `NXN_MOUSE_RIGHT` (`1<<1`), `NXN_MOUSE_MIDDLE` (`1<<2`).

**Sized structs:**
- `nxn_input_state` (1.0): `size`, `actions`, `buttons`, `pressed`, `released`, `lx`, `ly`, `rx`, `ry`, `actions_pressed`, `touch_count`.
- `nxn_touch` (1.0): `size`, `id` (stable finger ID for `minNative` >= 1.1), `x`, `y`.
- `nxn_key_event` (1.1): `size`, `usage` (USB HID usage), `down` (`1`/`0`), `mods`.
- `nxn_mouse` (1.1): `size`, `present`, `x`, `y`, `dx`, `dy`, `wheel_x`, `wheel_y`, `buttons`, `pressed`, `released`.
- `nxn_pad_state` (1.2): `size`, `index` (`0..7`), `connected`, `active`, `buttons`, `pressed`, `released`.
- `nxn_pad_motion` (1.2 / 1.3 host): `size`, `index`, `valid`, `reserved`, `sample_number`, `timestamp_ns`, `accel[3]`, `gyro[3]`, `orientation[9]`, `reserved2`.
- `nxn_pad_rumble` (1.2 / 1.3 host): `size`, `duration_ms` (`1..2000`, `0` = 2000), `low_amp` (`0..1`, OS caps 0.8), `low_freq_hz` (`40..1250`, `0` = 160), `high_amp` (`0..1`), `high_freq_hz` (`40..1250`, `0` = 320).
- `nxn_pad_sticks` (1.2 / 1.3 host): `size`, `index`, `lx`, `ly`, `rx`, `ry` (raw `-1..1`, no dead zone).

| Function (`nxn_input.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_input_poll(out)` | Polls primary controller, actions, and touch count once per frame. | Single consumer thread (main thread) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY` | 1.0 | Always |
| `nxn_input_touch(index, out)` | Reads touch point `index` from the last `nxn_input_poll`. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID` (or `NXN_ERR_NOT_FOUND` standalone) | 1.0 | `NXN_CAP_TOUCH` |
| `nxn_input_key_held(hid_usage)` | Tests whether USB HID key (incl. modifiers `224..231`) is currently held. | Any app thread | `1` or `0` | 1.0 | `NXN_CAP_KEYBOARD` |
| `nxn_input_key_poll(out)` | Pops oldest USB key event from 64-deep queue (overflow repairs with releases before downs). | Single consumer thread | `1` (event), `0` (empty/no cap), or negative `nxn_result` | 1.1 | `NXN_CAP_USB_INPUT` |
| `nxn_input_text(out, cap)` | Pops NUL-terminated UTF-8 typed text. | Single consumer thread | Byte count (`>= 0`) or negative `nxn_result` | 1.1 | `NXN_CAP_USB_INPUT` |
| `nxn_input_text_request(wanted)` | Signals text-editing focus so the OS on-screen keyboard opens when no USB keyboard is attached. | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_TEXT_REQUEST` |
| `nxn_input_mouse(out)` | Reads pointer as mouse (first call permanently stops pointer from emulating touch 0). | Single consumer thread (main thread) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_USB_INPUT` |
| `nxn_input_action_buttons(action, mask)` | Reads current `NXN_BTN_*` bitmask mapped to a named OS action (do not cache). | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_INPUT_ACTIONS` |
| `nxn_input_relative_mouse(enabled)` | Enables/disables relative mouse capture while focused. | Any app thread | `NXN_OK`, `NXN_ERR_DENIED` (disabled in Settings), `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_INPUT_ROUTER` |
| `nxn_input_mouse_delta(dx, dy)` | Reads and resets accumulated relative mouse motion. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_INPUT_ROUTER` |
| `nxn_input_pad_count()` | Returns connected pad count (`0` when unfocused or unsupported). | Any app thread | `int` (`0..8`) | 1.2 | `NXN_CAP_INPUT_ROUTER` |
| `nxn_input_pad_poll(pad, out)` | Polls buttons/edges for pad `0..7`. | Single consumer per pad | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_INPUT_ROUTER` |
| `nxn_input_pad_motion(pad, out)` | Reads 6-axis motion for pad `0..7` (lazy sensor start; auto-stops ~3 s after last call). | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | Windowed (1.3 host export) |
| `nxn_rumble_pad(pad, p)` | Drives per-pad HD rumble while focused (0 amps stops). | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | Windowed (1.3 host export) |
| `nxn_input_pad_sticks(pad, out)` | Reads raw `-1..1` stick axes for pad `0..7` (zeros when unfocused). | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | Windowed (1.3 host export) |

### jit (nxn_jit.h)

All `nxn_jit.h` paths are on by default since OS 1.4.4 (console `NOT_RUN`; an explicit `false` turns a path off). Keep interpreter/checked fallbacks.
**Types, enums, and callbacks:**
- `nxn_jit` (1.0): opaque dual-view (`rw`/`rx`) JIT buffer handle (limits: 512 MiB total from OS 1.5.0 (256 MiB before; `native.jitMaxMB`), 64 buffers per app by default, 10 `KCodeMemory` system-wide).
- `nxn_jit_info` (1.0, sized): `size`, `reserved`, `rw`, `rx`, `bytes`.
- `nxn_v128` (1.4): `{ uint64_t lo, hi; }` — 128-bit SIMD register value.
- `nxn_fault` (1.0; extended in 1.4 from `abort_kind` onward): `size`, `kind` (`NXN_FAULT_DATA_ABORT = 1`, `NXN_FAULT_TRAP = 2`), `addr`, `esr`, `pc`, `sp`, `x[31]` (`x17` NOT restored on resume), `pstate` (NZCV bits 31..28 restored), `abort_kind` (`NXN_FAULT_ABORT_OTHER = 0`, `NXN_FAULT_ABORT_TRANSLATION = 1`, `NXN_FAULT_ABORT_PERMISSION = 2`, `NXN_FAULT_ABORT_ALIGNMENT = 3`), `trap` (`NXN_TRAP_NONE = 0`, `NXN_TRAP_BRK = 1`, `NXN_TRAP_UDF = 2`), `trap_imm`, `fpcr`, `fpsr`, `reserved`, `v[32]` (`nxn_v128`).
- `nxn_fault_fn` (1.0): `int (*nxn_fault_fn)(nxn_fault* f, void* user)` — returns `1` to resume at `f->pc`, `0` to end the app. Must not call `nxn_*`, allocate, lock, or block.
- Guard modes (1.0): `NXN_GUARD_OFF` (`0`), `NXN_GUARD_NOACCESS` (`1`), `NXN_GUARD_READONLY` (`2`).

| Function (`nxn_jit.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_jit_create(bytes, out)` | Allocates dual-view RW/RX JIT buffer (`bytes` rounded up to 4 KiB). | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID`, `NXN_ERR_NO_MEMORY` | 1.0 | `NXN_CAP_JIT` (`native.windowedJit` + `"jit"` grant) |
| `nxn_jit_create_near(bytes, anchor, max_distance, out)` | Allocates JIT buffer with `rx` within `max_distance` (<= 128 MiB) of `anchor` with guard pages on both sides. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_UNSUPPORTED` | 1.4 | `NXN_CAP_JIT` (`native.windowedJit` + `"jit"` grant) |
| `nxn_jit_get(j, out)` | Reads `rw`, `rx`, and `bytes` into `nxn_jit_info`. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID` | 1.0 | `NXN_CAP_JIT` |
| `nxn_jit_begin_write(j)` | Pre-write hook (not an execution lock; app synchronizes writes vs execution). | Writing thread | `NXN_OK`, `NXN_ERR_INVALID` | 1.0 | `NXN_CAP_JIT` |
| `nxn_jit_end_write(j, offset, len)` | Cleans dcache (`rw`) and invalidates icache (`rx`) for `[offset, offset+len)` (`len == 0` = from `offset` to the end of the buffer; the whole buffer when `offset` is `0`). | Writing thread | `NXN_OK`, `NXN_ERR_INVALID` | 1.0 | `NXN_CAP_JIT` |
| `nxn_jit_destroy(j)` | Frees JIT handle and both mappings (NULL ignored; no thread may execute in it). | Any app thread | void | 1.0 | `NXN_CAP_JIT` |
| `nxn_fault_handler_set(fn, user)` | Installs/clears (`fn == NULL`) single app fault handler (`NXN_FAULT_TRAP` requires `targetNative` >= `"1.4"`). | Any app thread (callback on faulting thread) | `NXN_OK`, `NXN_ERR_UNSUPPORTED` | 1.0 | `NXN_CAP_FAULT_HANDLER` (`native.windowedFaultHandler` + `"fault"` grant) |
| `nxn_mem_guard(block, offset, len, mode)` | Protects a 4 KiB-aligned subrange of an app `malloc`/`memalign` block (max 32 ranges; never pass guarded range to `nxn_*`/libc). | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID`, `NXN_ERR_NO_MEMORY` | 1.0 | `NXN_CAP_GUARD_PAGES` (`native.windowedGuardPages`) |

### lib (nxn_lib.h)

- **Types & constants (1.0):** `nxn_lib` (opaque handle), `NXN_LIB_ABI_GEN` (`"1"`). C ABI only; loaded libraries stay mapped until app exit even after `nxn_lib_close`. In windowed mode requires `native.windowedLibs` (`NXN_CAP_SHARED_LIBS`; note that the comment in `nxn_lib.h` pre-dates windowed support).

| Function (`nxn_lib.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_lib_open(name, min_version, out)` | Opens a `.nxvlib`/`.so` (refcounted; checks `NXN_LIB_ABI_GEN` and semver major/minimum). | Any app thread (initializers run on first opener) | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_IO`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_SYSTEM` | 1.0 | `NXN_CAP_SHARED_LIBS` (`native.windowedLibs`) |
| `nxn_lib_sym(lib, name)` | Resolves exported symbol (`lib == NULL` searches app exports then open libs). | Any app thread | Symbol pointer or `NULL` | 1.0 | `NXN_CAP_SHARED_LIBS` |
| `nxn_lib_close(lib)` | Decrements refcount (code stays mapped until exit). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID` | 1.0 | `NXN_CAP_SHARED_LIBS` |
| `nxn_lib_error()` | Per-thread last `nxn_lib_*` error string (`""` if none). | Any app thread | `const char*` (never NULL) | 1.0 | Always |
| `nxn_lib_version(lib)` | Returns loaded library version string (`""` for NULL). | Any app thread | `const char*` (never NULL) | 1.0 | `NXN_CAP_SHARED_LIBS` |
| `nxn_lib_name(lib)` | Returns loaded library name string (`""` for NULL). | Any app thread | `const char*` (never NULL) | 1.0 | `NXN_CAP_SHARED_LIBS` |

### menu (nxn_menu.h)

- **Constants & flags (1.0 / enabled for `minNative` >= 1.1):** `NXN_MENU_MAX_MENUS` (`12`), `NXN_MENU_MAX_ITEMS` (`48`), `NXN_MENU_MAX_TEXT` (`64`); flags `NXN_MENU_SEPARATOR` (`1<<0`), `NXN_MENU_DISABLED` (`1<<1`), `NXN_MENU_CHECKED` (`1<<2`).
- **Sized structs (1.0):** `nxn_menu_item` (`size`, `id`, `label`, `shortcut`, `flags`, `reserved`), `nxn_menu_menu` (`size`, `title`, `items`, `item_count`, `item_stride`), `nxn_menu_spec` (`size`, `menus`, `menu_count`, `menu_stride`). Max 16 pending menu events queued by host; console `NOT_RUN`.

| Function (`nxn_menu.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_menu_set(spec)` | Replaces the app's window menu bar (`menu_count == 0` clears). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.0 | `NXN_CAP_MENU` (`native.windowMenu`, `minNative` >= 1.1) |
| `nxn_menu_clear()` | Removes the app's window menus. | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED` | 1.0 | `NXN_CAP_MENU` |

### nav (nxn_nav.h)

Hosted 3D navigation grid baking, A* pathfinding, dynamic blockers/cost areas, and walking agents (SDK 1.15; Native 1.2). Windowed apps only (`NXN_CAP_NAV`, setting `native.nav` default on; standalone `.nro` returns `NXN_ERR_UNSUPPORTED`).
**Types and enums (1.2):**
- `nxn_nav`: opaque navigation grid handle (limit: 8 grids / 64 MiB total).
- States: `NXN_NAV_BAKING` (`0`), `NXN_NAV_READY` (`1`), `NXN_NAV_FAILED` (`2`), `NXN_NAV_CANCELLED` (`3`).
- Path flags: `NXN_NAV_NO_SMOOTH` (`1`), `NXN_NAV_PARTIAL` (`2`).
- Agent states: `NXN_NAV_AGENT_IDLE` (`0`), `NXN_NAV_AGENT_MOVING` (`1`), `NXN_NAV_AGENT_ARRIVED` (`2`), `NXN_NAV_AGENT_FAILED` (`3`).
- Events: `NXN_NAV_EVENT_ARRIVED` (`0`), `NXN_NAV_EVENT_FAILED` (`1`), `NXN_NAV_EVENT_REPLAN` (`2`).
- Sized structs: `nxn_nav_desc` (`size`, `cell`, `radius`, `height`, `slope_deg`, `step`, `min_x..max_z`, `mask`, `budget_mb`), `nxn_nav_info` (`size`, `state`, `progress`, `nodes`, `columns`, `nx`, `nz`, `memory_kb`, `budget_kb`, `bake_ms`, `blockers`, `cost_areas`, `agents`, `version`), `nxn_nav_path_info` (`size`, `count`, `partial`, `length`, `cost`), `nxn_nav_agent_desc` (`size`, `radius`, `speed`, `turn`, `stop`), `nxn_nav_agent_state` (`size`, `x`, `y`, `z`, `yaw`, `state`, `remaining`, `replans`, `gx`, `gy`, `gz`), `nxn_nav_event` (`size`, `agent`, `type`).

| Function (`nxn_nav.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_nav_bake(world, desc, out)` | Snapshots `nxn_phys_world` bodies and bakes walkable grid asynchronously on a worker thread. | Any app thread (exclusive on `world` during snapshot) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_destroy(nav)` | Cancels any running bake, waits for worker, and frees grid (NULL ignored). | Exclusive on `nav` | void | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_state(nav, out)` | Reads bake status, progress, counts, and memory usage. | Concurrent query | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_cancel(nav)` | Cancels an in-progress bake. | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_NOT_READY`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_path(nav, sx..tz, flags, snap, points, capacity, info)` | Computes A* path (optional smoothing/partial). | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_NOT_READY`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_snap(nav, x, y, z, max_dist, out_x, out_y, out_z)` | Projects a world point onto the nearest walkable cell within `max_dist`. | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_NOT_READY`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_block(nav, x, y, z, radius, height, out_id)` | Adds dynamic obstacle cylinder (max 4096 blockers + cost areas). | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_cost(nav, x, y, z, radius, height, mult, out_id)` | Adds traversal cost multiplier area (`mult` `1..32`). | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_unblock(nav, id)` | Removes a blocker or cost area by ID. | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_agent_add(nav, x, y, z, desc, out_id)` | Spawns a walking agent (max 256; must be within 1.5 m of walkable cell). | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_agent_goto(nav, agent, x, y, z)` | Assigns destination and plans path (`NXN_ERR_NOT_FOUND` sets `NXN_NAV_AGENT_FAILED`). | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_agent_stop(nav, agent)` | Halts agent movement (`NXN_NAV_AGENT_IDLE`). | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_agent_remove(nav, agent)` | Removes an agent from the grid. | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_agent_state_get(nav, agent, out)` | Reads agent position, yaw, state, remaining distance, replans, and goal. | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |
| `nxn_nav_update(nav, dt, events, capacity, count)` | Advances all agents (`dt` `0` = 1/60, clamped <= 0.1 s) and drains `nxn_nav_event`s. | Exclusive on `nav` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_NAV` |

### nxui (nxn_nxui.h)

Retained semantic UI tree and focus/layout solver (Native 1.2; include `<nexvyn/nxn_nxui.h>` directly). Note: a Native OpenGL window runs on its own thread and never draws through the shared OS renderer; `nxn_nxui_end_ex()` returns `NXN_ERR_UNSUPPORTED` in that case (use `<nexvyn/nxn_os_ui.h>` with ImGui for OpenGL UI windows).
**Types and enums (1.2):**
- `nxn_nxui_tokens` (sized): `size`, `space1..space8`, `radius_small/medium/large/capsule`, `control_compact/regular/large`, `font_large_title/title/headline/body/caption`, `accent`, `window_bg`, `surface`, `text`, `text_secondary`, `border`, `focus_ring`, `error`, `success`.
- `nxn_nxui_typo`: `NXN_TYPO_LARGE_TITLE` (`0`), `NXN_TYPO_TITLE` (`1`), `NXN_TYPO_HEADLINE` (`2`), `NXN_TYPO_BODY` (`3`), `NXN_TYPO_CAPTION` (`4`).
- `nxn_nxui_btn_variant`: `NXN_BTN_DEFAULT` (`0`), `NXN_BTN_PRIMARY` (`1`), `NXN_BTN_DESTRUCTIVE` (`2`), `NXN_BTN_PLAIN` (`3`).

| Functions (`nxn_nxui.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_nxui_tokens_get(out)` | Reads active NXUI spacing, radius, font, and color tokens. | UI thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | Windowed |
| `nxn_nxui_begin(w, h)`, `nxn_nxui_end()`, `nxn_nxui_end_ex()`, `nxn_nxui_release_window(window_id)` | Starts/finishes an NXUI frame and releases window state (`end_ex` returns `NXN_OK` or `NXN_ERR_UNSUPPORTED` when not drawn). | UI thread | `nxn_nxui_end_ex`: `NXN_OK` / `NXN_ERR_UNSUPPORTED`; others void | 1.2 | Windowed |
| `nxn_nxui_row_begin` / `nxn_nxui_row_end`, `nxn_nxui_column_begin` / `nxn_nxui_column_end`, `nxn_nxui_card_begin` / `nxn_nxui_card_end`, `nxn_nxui_scroll_begin` / `nxn_nxui_scroll_end`, `nxn_nxui_canvas_begin` / `nxn_nxui_canvas_end` | Layout, card, scroll, and custom-canvas container scopes. | UI thread | void | 1.2 | Windowed |
| `nxn_nxui_button`, `nxn_nxui_label`, `nxn_nxui_badge`, `nxn_nxui_toggle`, `nxn_nxui_spacer` | Core interactive/display widgets (`button` and `toggle` return `bool` when activated/changed). | UI thread | `bool` or void | 1.2 | Windowed |
| `nxn_nxui_tabs`, `nxn_nxui_slider`, `nxn_nxui_textfield`, `nxn_nxui_dropdown`, `nxn_nxui_dialog`, `nxn_nxui_table`, `nxn_nxui_virtuallist` | Standard composite controls (each returns `bool` when value/selection/confirmation changed). | UI thread | `bool` | 1.2 | Windowed |
| `nxn_nxui_move_focus(dir)`, `nxn_nxui_activate_focused()`, `nxn_nxui_feed_pointer(x, y, down, pressed, released)` | Spatial focus navigation (`0` Up, `1` Down, `2` Left, `3` Right), activation, and pointer input bridge. | UI thread | `bool` (handled) | 1.2 | Windowed |

### os_ui (nxn_os_ui.h)

Header-only C++ OS widget kit and frame layer for Dear ImGui (Native 1.2; include after `<imgui.h>`; optional `#define NXN_OS_UI_NO_GL3` disables OpenGL3 backend hooks). Call on the UI/display owner thread; requires no extra host imports beyond `nxn_ui.h` / `nxn_imgui.h`. Internal double-underscore helpers (`nxn_os__*`) are private implementation details.
- **Enums & constants:** `nxn_os_btn_variant` (`NXN_OS_BTN_DEFAULT`, `PRIMARY`, `DESTRUCTIVE`, `PLAIN`, `TOOLBAR`), `nxn_os_text_role` (`NXN_OS_TEXT_TITLE`, `HEADER`, `BODY`, `CAPTION`, `STRONG`, `MONO`, `ROLES`), spacing (`NXN_OS_SP_XS`..`XXL`), radii (`NXN_OS_R_CONTROL`, `FIELD`, `ROW`, `CARD`, `PILL`), frame flags (`NXN_OS_FRAME_NO_WINDOW`, `NXN_OS_FRAME_NO_BACKEND`), `NXN_S(x)` scale macro, base metrics (`NXN_OS_CONTROL_H`, `SEGMENT_H`, `SWITCH_W/H`, `BADGE_H/MIN_W`, `PROGRESS_H`, `SLIDER_H`, `TOUCH_MIN`, `MARGIN`, `CARD_RADIUS`).
- **Structs:** `NxnOsTouchScroll`, `NxnOsRowState`, `NxnOsFrameState`, `NxnOsCardState`.
- **Frame, style, color, and metric helpers:** `nxn_os_frame_state()`, `nxn_os_frame_begin`, `nxn_os_frame_begin_ex`, `nxn_os_frame_end`, `nxn_os_set_font_uploader`, `nxn_os_set_text_zoom`, `nxn_os_scale`, `nxn_os_s`, `nxn_os_tok`, `nxn_os_sp`, `nxn_os_radius`, `nxn_os_gap`, `nxn_os_imvec4`, `nxn_os_u32`, `nxn_os_lerp_u32`, `nxn_os_shift_u32`, `nxn_os_clear_color`, `nxn_os_default_tokens`, `nxn_os_apply_style`.
- **Typography, layout, cards, sidebar, and icons:** `nxn_os_font`, `nxn_os_push_role`, `nxn_os_pop_role`, `nxn_os_text`, `nxn_os_text_colored`, `nxn_os_text_wrapped`, `nxn_os_section_label`, `nxn_os_separator`, `nxn_os_row_begin`, `nxn_os_row_end`, `nxn_os_fill`, `nxn_os_align_right`, `nxn_os_card_stack`, `nxn_os_card_depth`, `nxn_os_card_begin`, `nxn_os_card_begin_ex`, `nxn_os_card_end`, `nxn_os_sidebar_begin`, `nxn_os_sidebar_end`, `nxn_os_use_icon`, `nxn_os_use_icons`, `nxn_os_icon`.
- **Widgets:** `nxn_os_segmented_tabs`, `nxn_os_switch`, `nxn_os_button`, `nxn_os_dropdown`, `nxn_os_badge`, `nxn_os_progress_bar`, `nxn_os_slider`, `nxn_os_kv_row`, `nxn_os_icon_button`, `nxn_os_toggle_button`, `nxn_os_select`, `nxn_os_input`, `nxn_os_input_multiline`, `nxn_os_slider_int`, `nxn_os_switch_row`, `nxn_os_labeled_begin`, `nxn_os_labeled`, `nxn_os_rail_item`, `nxn_os_list_row`.

### phys (nxn_phys.h)

Hosted 3D collision world: triangle meshes, boxes, raycasts, sweeps, overlaps, capsule character controllers, and triggers (SDK 1.15; Native 1.2). Windowed apps only (`NXN_CAP_PHYS`, setting `native.phys` default on; standalone `.nro` returns `NXN_ERR_UNSUPPORTED`). Default layers: bodies `1`, controllers `2`, triggers `4`. Rays and sweeps ignore triggers; `nxn_phys_overlap` sees them.
**Types and constants (1.2):**
- `nxn_phys_world`: opaque physics world handle (limit: 16 worlds).
- Trigger shapes: `NXN_PHYS_BOX` (`0`), `NXN_PHYS_SPHERE` (`1`), `NXN_PHYS_CAPSULE` (`2`).
- Sized structs: `nxn_phys_hit` (`size`, `id`, `tri`, `dist`, `x..z`, `nx..nz`), `nxn_phys_controller_desc` (`size`, `radius`, `height`, `slope_deg`, `step`, `gravity`, `jump_speed`, `layer`, `mask`), `nxn_phys_state` (`size`, `x..z`, `vy`, `grounded`, `wall`, `ceiling`, `ground`, `nx..nz`), `nxn_phys_event` (`size`, `trigger`, `other`, `enter`), `nxn_phys_counts` (`size`, `bodies`, `controllers`, `triggers`, `triangles`, `memory_kb`, `budget_kb`).

| Function (`nxn_phys.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_phys_world_create(budget_mb, out)` | Creates a physics world (`budget_mb` `0` = 64 MiB, range `1..512`). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_world_destroy(w)` | Destroys world and frees bodies/controllers (NULL ignored). | Exclusive on `w` | void | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_add_mesh(w, xyz, vcount, indices, icount, x, y, z, layer, out_id)` | Copies triangle mesh into BVH body. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_add_box(w, x, y, z, hx, hy, hz, layer, out_id)` | Adds axis-aligned box collider. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_set_pos(w, id, x, y, z)` | Moves a body, controller, or trigger. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_pos(w, id, x, y, z)` | Reads current position of `id`. | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_set_layer(w, id, layer)` | Updates collision layer bitmask of `id`. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_remove(w, id)` | Removes body, controller, or trigger. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_raycast(w, x..dz, max_dist, mask, hit)` | Closest ray hit against non-trigger bodies. | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_raycast_all(w, x..dz, max_dist, mask, hits, capacity, count)` | All ray hits up to `capacity`. | Concurrent query | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_sweep_sphere(w, x..z, radius, dx..dz, max_dist, mask, hit)` | Closest sphere sweep hit. | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_sweep_capsule(w, x..z, radius, height, dx..dz, max_dist, mask, hit)` | Closest capsule sweep hit. | Concurrent query | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_overlap(w, x, y, z, radius, mask, ids, capacity, count)` | Finds overlapping bodies, controllers, and triggers within sphere. | Concurrent query | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_controller(w, x, y, z, desc, out_id)` | Creates a capsule character controller. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_move(w, id, vx, vz, dt, out)` | Steps character controller (`dt` `0` = 1/60, max `0.1` s) with slope/step/gravity resolution. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_jump(w, id)` | Applies jump impulse if controller is grounded. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_NOT_READY` (not grounded), `NXN_ERR_NOT_FOUND`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_trigger(w, shape, x..z, a, b, c, layer, out_id)` | Adds a trigger volume (`NXN_PHYS_BOX`/`SPHERE`/`CAPSULE`). | Exclusive on `w` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_events(w, events, capacity, count)` | Drains trigger enter/exit events. | Exclusive on `w` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |
| `nxn_phys_stats(w, out)` | Reads counts and memory usage of the world. | Concurrent query | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_PHYS` |

### port_input (nxn_port_input.h)

Header-only C99/C++ translation layer converting gamepad, touch gestures, mouse, and USB keyboard into one PC-style event stream (Native 1.2; single consumer thread, normally main thread).
- **Constants:** `NXN_PI_MAX_EVENTS` (`128`), `NXN_PI_MAX_BINDINGS` (`32`).
- **Enums:** `nxn_pi_profile` (`NXN_PI_PROFILE_GAMEPAD`, `RTS`, `CRPG`, `FPS`), `nxn_pi_pinch_mode` (`NXN_PI_PINCH_WHEEL`, `CTRL_PM`, `EVENT_ONLY`), `nxn_pi_ev_type` (`NXN_PI_EV_NONE`, `MOUSE_MOVE`, `MOUSE_DOWN`, `MOUSE_UP`, `MOUSE_WHEEL`, `KEY_DOWN`, `KEY_UP`, `PINCH`, `TWO_FINGER_TAP`, `TEXT`, `ROTATE`, `DOUBLE_TAP`), `nxn_pi_bind_kind` (`NXN_PI_BIND_NONE`, `KEY`, `MOUSE_BTN`, `WHEEL`, `TOGGLE_OSK`).
- **Structs:** `nxn_pi_binding` (`btn_mask`, `kind`, `code`), `nxn_pi_event`, `nxn_pi_ctx` (large state struct; allocate statically or on the heap, not on a small stack).
- **Inline functions:** `nxn_pi_init(ctx, profile, view_w, view_h)`, `nxn_pi_apply_profile(ctx, profile)`, `nxn_pi_clear_bindings(ctx)`, `nxn_pi_bind(ctx, btn_mask, kind, code)`, `nxn_pi_update(ctx, dt_sec)`, `nxn_pi_poll_event(ctx, out)` (returns `1` or `0`), plus utility helpers `nxn_pi_now_ms()`, `nxn_pi_push(ctx, ev)`, `nxn_pi_wrap_angle(a)`, `nxn_pi_finish_tap(ctx, now_ms)`, `nxn_pi_emit_zoom(ctx, cx, cy, dir)`.

### power (nxn_power.h)

- **Struct `nxn_power` (1.2, sized):** `size`, `percent` (`0..100` or `-1` unknown), `charging`, `docked`, `online`, `reserved` (`0`).
- **Enum `nxn_perf_hint` (1.5):** `NXN_PERF_NORMAL` (`0`), `NXN_PERF_LOADING` (`1`).

| Function (`nxn_power.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_power_get(out)` | Copies cached battery, charging, docked, and online flags (cheap enough for every frame). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_POWER_STATE` |
| `nxn_power_perf_hint(hint)` | Requests/releases official CPU loading boost for <= 20 s load window (`perf.loadBoost` and `perf.official` remain master switches; 60 s cooldown; auto-released on focus loss/suspend/quit; host-tested, console `NOT_RUN`). OS 1.5.4: `NXN_PERF_CPU_HEAVY` selects the official CPU-heavy configuration (CPU 1224 MHz) while focused (`NXN_CAP_PERF_CPU_HEAVY`, real hardware only). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.5 | Windowed (settings `perf.loadBoost` & `perf.official`) |

### provider (nxn_provider.h)

C-only ABI contract for installable Runtime Providers (Provider ABI v1 / v1.1, introduced in Native 1.2; setting `runtime.providerLoader`, off by default). Every struct starts with `uint32_t size`.
- **Constants & export symbol macros:** `NXN_PROVIDER_ABI_GEN` (`1`), `NXN_PROVIDER_ABI_MINOR` (`1`), `NXN_PROVIDER_SURFACE_MAX` (`2048`); `NXN_PROVIDER_QUERY_SYMBOL` (`"nxn_provider_query"`), `NXN_PROVIDER_CREATE_SYMBOL` (`"nxn_provider_create"`), `NXN_PROVIDER_START_SYMBOL` (`"nxn_provider_start"`), `NXN_PROVIDER_STOP_SYMBOL` (`"nxn_provider_stop"`), `NXN_PROVIDER_DESTROY_SYMBOL` (`"nxn_provider_destroy"`), `NXN_PROVIDER_SURFACE_SYMBOL` (`"nxn_provider_surface"`), `NXN_PROVIDER_DRAW_SYMBOL` (`"nxn_provider_draw"`).
- **Enums:** `nxn_provider_kind` (`NXN_PROVIDER_RUNTIME = 1`, `NXN_PROVIDER_COMPAT = 2`), `nxn_provider_surface_format` (`NXN_PROVIDER_SURFACE_RGBA8 = 1`).
- **Structs:** `nxn_provider` (opaque), `nxn_provider_info` (`size`, `abi_gen`, `id`, `version`, `kind`, `runtime`, `capabilities`), `nxn_provider_host` (`size`, `api_gen`, `user`, `log(user, level, message)`, `reserved[4]`), `nxn_provider_surface` (v1.1: `size`, `width`, `height`, `stride`, `format`, `reserved`, `pixels`, `frame`, `time`).

| Callback typedef (`nxn_provider.h`) | Purpose | Thread | Return codes | Ver |
|---|---|---|---|---|
| `nxn_provider_query_fn` | Writes `nxn_provider_info` without allocating, starting threads, or touching storage. | Any thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID` | 1.2 (v1.0) |
| `nxn_provider_create_fn` | Creates provider instance from `nxn_provider_host` and UTF-8 JSON config (do not retain pointer). | App main thread | `NXN_OK` or negative `nxn_result` | 1.2 (v1.0) |
| `nxn_provider_start_fn` | Starts the provider instance. | App main thread | `NXN_OK` or negative `nxn_result` | 1.2 (v1.0) |
| `nxn_provider_stop_fn` | Stops the provider instance (optional export). | App main thread | void | 1.2 (v1.0) |
| `nxn_provider_destroy_fn` | Frees provider instance (required if `create` can succeed). | App main thread | void | 1.2 (v1.0) |
| `nxn_provider_surface_fn` | Optional v1.1 size negotiation within `avail_w`/`avail_h` (clamped to `NXN_PROVIDER_SURFACE_MAX`). | App main thread | `NXN_OK` or negative `nxn_result` | 1.2 (v1.1) |
| `nxn_provider_draw_fn` | Optional v1.1 CPU RGBA8 frame render into host-owned `nxn_provider_surface` (never call GL/EGL or retain `pixels`). | Host UI or worker thread | `NXN_OK` (frame drawn), `NXN_ERR_BUSY` (unchanged), other error stops drawing | 1.2 (v1.1) |

### scroll_physics (nxn_scroll_physics.h)

Header-only pure C/C++ inertial touch-scroll physics (no host imports; safe from any thread; Native 1.2).
- **Constants:** `NXN_SCROLL_REST` (`25.f` px/s stop threshold), `NXN_SCROLL_CATCH` (`90.f` px/s minimum release velocity), `NXN_SCROLL_MAX` (`8000.f` px/s velocity clamp).
- **Inline functions:** `nxn_scroll_can_move(position, limit, finger_delta)` (returns `1` if movable within `[0, limit]`), `nxn_scroll_release(velocity, idle_seconds)` (clamps/zeroes flick velocity; zeroes if `idle_seconds > 0.08` or `< 0` or `|v| < NXN_SCROLL_CATCH`), `nxn_scroll_step(position, velocity, dt)` (integrates `dv/dt = -6*v - 1000*sign(v)` analytically; returns `1` while coasting).

### stream (nxn_stream.h)

Read-only block-cached file streaming (Native 1.2; `NXN_CAP_STREAM`, setting `native.stream` default on; standalone `.nro` reads directly and ignores `NXN_STREAM_NOWAIT`).
- **Types & flags:** `nxn_stream` (opaque, limit 64 open streams), `NXN_STREAM_NOWAIT` (`1` — return only cached bytes; `NXN_ERR_BUSY` triggers background load).

| Function (`nxn_stream.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_stream_open(dir, rel, out, size_out)` | Opens a read-only stream in `nxn_dir` (`size_out` may be NULL). | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_DENIED`, `NXN_ERR_IO`, `NXN_ERR_LIMIT`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_STREAM` |
| `nxn_stream_read(s, offset, buf, len, flags, got)` | Reads `[offset, offset+len)`; pass `NXN_STREAM_NOWAIT` on render/audio threads. | Concurrent reads allowed on same `s` | `NXN_OK`, `NXN_ERR_BUSY` (`NOWAIT`), `NXN_ERR_IO`, `NXN_ERR_INVALID` | 1.2 | `NXN_CAP_STREAM` |
| `nxn_stream_prefetch(s, offset, len)` | Advisory background prefetch into shared block cache (do not spin on `NXN_ERR_BUSY`). | Concurrent allowed | `NXN_OK`, `NXN_ERR_BUSY`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_STREAM` |
| `nxn_stream_cancel(s, offset, len, blocks)` | Cancels queued unstarted prefetch blocks overlapping range (active reads and cache unaffected). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_STREAM` (1.3 host export) |
| `nxn_stream_close(s)` | Closes stream and releases cache references (NULL ignored; call only after all reads return). | Exclusive after reads finish | void | 1.2 | `NXN_CAP_STREAM` |

### sys (nxn_sys.h)

**Types, enums, and callbacks:**
- `nxn_thread` (1.0): opaque crash-guarded thread handle (must be joined before exit).
- `nxn_thread_fn` (1.0): `void (*nxn_thread_fn)(void* arg)`.
- `nxn_log_level` (1.0): `NXN_LOG_DEBUG` (`0`), `NXN_LOG_INFO` (`1`), `NXN_LOG_WARN` (`2`), `NXN_LOG_ERROR` (`3`).
- `nxn_perm_state` (1.1): `NXN_PERM_NOT_DECLARED` (`0`), `NXN_PERM_DENIED` (`1`), `NXN_PERM_GRANTED` (`2`).
- `nxn_pick_kind` (1.1): `NXN_PICK_OPEN_FILE` (`0`), `NXN_PICK_SAVE_FILE` (`1`), `NXN_PICK_FOLDER` (`2`); flag `NXN_PICK_REMEMBER` (`1<<0`).
- `nxn_thread_hint_priority` (1.2): `NXN_THREAD_HINT_NORMAL` (`0`), `NXN_THREAD_HINT_THROUGHPUT` (`1`).
- Sized structs: `nxn_memory_budget` (1.2: `size`, `reserved`, `free_heap_bytes`, `shell_reserve_bytes`, `available_bytes`), `nxn_thread_params` (1.0: `size`, `fn`, `arg`, `stack_size` `0`=256 KiB, `core` `-2`=any/`0..2`, `name`), `nxn_pick_params` (1.1: `size`, `kind`, `flags`, `title`, `extensions`, `default_name`).

| Function (`nxn_sys.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_time_ns()` | Monotonic nanoseconds since boot. | Any app thread | `uint64_t` ns | 1.0 | Always |
| `nxn_time_unix()` | Wall-clock UTC seconds since 1970. | Any app thread | `int64_t` seconds | 1.0 | Always |
| `nxn_sleep_ns(ns)` | Sleeps the calling thread for `ns` nanoseconds. | Any app thread | void | 1.0 | Always |
| `nxn_memory_budget_get(out)` | Reads cached free heap, shell reserve, and available bytes snapshot. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_MEMORY_BUDGET` |
| `nxn_memory_budget_request(bytes)` | Advisory check whether `bytes` fits the cached snapshot (does not reserve). | Any app thread | `NXN_OK`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_MEMORY_BUDGET` |
| `nxn_thread_start(params, out)` | Starts a crash-guarded worker thread (priority clamped, core 3 avoided). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_SYSTEM` | 1.0 | Always |
| `nxn_thread_join(t)` | Joins and frees `t` on `NXN_OK` (`t` stays allocated on `NXN_ERR_SYSTEM` for retry). | Any app thread except `t` | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_SYSTEM` | 1.0 | Always |
| `nxn_cpu_worker_mask()` | Cores an app thread may be placed on (`0x6` inside Nexvyn OS: cores 1 and 2). | Any thread | `uint32_t` mask | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_AFFINITY` |
| `nxn_thread_set_affinity(thread, mask)` | Restricts a thread (`NULL` = caller, pthreads too) to a non-empty subset of the worker mask. | Any app thread | `NXN_OK`, `NXN_ERR_DENIED`, `NXN_ERR_INVALID`, `NXN_ERR_SYSTEM` | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_AFFINITY` |
| `nxn_thread_set_priority(thread, cls)` | Moves a thread (`NULL` = caller) to `NXN_THREAD_CLASS_WORKER` (0x3B), `_APP` (0x2E) or `_AUDIO` (0x2D). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_SYSTEM` | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_CLASS` |
| `nxn_thread_hint_request(cores, priority, granted)` | Public kit shim requesting advisory worker cores (`0..2`, `0` clears) and priority class; calls weak host import `nxn_thread_hint_host_request`. | Any app thread | `uint32_t` granted cores (`0..2`) | 1.2 | Windowed (returns `0` standalone/older host) |
| `nxn_thread_hint_host_request(cores, priority, granted)` | Optional host import invoked by `nxn_thread_hint_request` (apps call `nxn_thread_hint_request`). | Any app thread | `uint32_t` granted cores (`0..2`) | 1.2 | Windowed |
| `nxn_thread_cpu_ns()` | Calling thread CPU time in ns (19.2 MHz ticks; `0` if unsupported/emulator; console `NOT_RUN`). | Any app thread | `uint64_t` ns | 1.2 | Windowed (1.3 host export) |
| `nxn_app_launch(app_id, arg)` | Kit function: opens an app by id with an optional argument (its open window gets `NXN_EVENT_OPEN`); calls weak host import `nxn_app_launch_host`. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_UNSUPPORTED` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` |
| `nxn_os_open(path_or_url)` | Kit function: http(s) URL to the Browser, `nxv://` link, folder to Files, file to its app; private paths refused; calls `nxn_os_open_host`. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_DENIED`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_UNSUPPORTED` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` |
| `nxn_launch_arg_get(buf, cap)` | Kit function: copies the launch argument (start or newest `NXN_EVENT_OPEN`); `cap` 0 returns the length; calls `nxn_launch_arg_get_host`. | Any app thread | length (`0` = none), `NXN_ERR_TOO_SMALL`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` |
| `nxn_app_launch_host` / `nxn_os_open_host` / `nxn_launch_arg_get_host` | Host imports behind the three kit functions (apps call the kit functions). | Any app thread | as the kit function | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` |
| `nxn_log(level, fmt, ...)` | Writes formatted log line (~500 bytes, truncated if longer) to the app log. | Any app thread | void | 1.0 | Always |
| `nxn_log_write(level, message)` | Writes preformatted log message to the app log. | Any app thread | void | 1.0 | Always |
| `nxn_perm_query(name, out)` | Queries state of `"network"` or `"notifications"` permission. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_PERMISSIONS` |
| `nxn_perm_request(name, out)` | Prompts user once per session for a declared permission (blocks calling thread). | Any app thread (worker to keep rendering) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_PERMISSIONS` |
| `nxn_notify(title, body)` | Posts a non-blocking OS notification banner (200-byte limit). | Any app thread | `NXN_OK`, `NXN_ERR_DENIED`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_NOTIFY` + `"notifications"` permission |
| `nxn_clipboard_get(buf, cap, len)` | Reads shared OS clipboard (`NXN_ERR_TOO_SMALL` sets `*len`). | Any app thread | `NXN_OK`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_CLIPBOARD` |
| `nxn_clipboard_set(text)` | Writes UTF-8 text to the shared OS clipboard. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_CLIPBOARD` |
| `nxn_rumble(strength, ms)` | Vibrates all active pads (`strength` `0..1`, `ms` `1..2000`; `0` stops; ignored unfocused). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_RUMBLE` |
| `nxn_pick(params, path, cap)` | Blocking OS open/save/folder picker. | Any app thread (worker to keep rendering) | `NXN_OK`, `NXN_ERR_CANCELLED`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_PICKER` |
| `nxn_grant_get(index, path, cap)` | Enumerates remembered folder grants from `NXN_PICK_REMEMBER`. | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_PICKER` |
| `nxn_grant_check(path, granted)` | Checks whether `path` lies inside a remembered granted folder. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_PICKER` |
| `nxn_grant_revoke(path)` | Revokes an exact remembered granted folder path. | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_PICKER` |
| `nxn_save_path(path, cap)` | Returns (and creates) the per-user save folder: `<home>/Saved Games/<app folder>` for an app that is new on OS 1.5.4 or later, `<data>/save` for an app that had data before (decided once, kept in `<data>/place.json`, never changes). Opaque path: ask, do not build. | Any app thread | `NXN_OK`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_IO`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_SAVEDATA` |
| `nxn_save_backup(slot)` | Copies save directory to `Library/Backups/<app id>/<slot>` (`slot` 1..48 `[A-Za-z0-9._-]`). | Worker thread recommended | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_IO`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_SAVEDATA` |
| `nxn_save_restore(slot)` | Restores save directory from named backup slot safely. | Worker thread recommended | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_IO`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_SAVEDATA` |
| `nxn_save_backup_get(index, slot, cap)` | Lists sorted backup slot names. | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_SAVEDATA` |
| `nxn_save_backup_delete(slot)` | Deletes a named backup slot. | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_IO`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_SAVEDATA` |

### ui (nxn_ui.h)

- **Struct `nxn_ui_tokens` (1.1, sized; `ui_scale` appended later, `0` on older hosts):** `size`, `dark`, `revision`, `high_contrast`, ARGB colors (`accent`, `accent_hover`, `accent_text`, `window_bg`, `content_bg`, `sidebar_bg`, `surface`, `surface_hover`, `surface_pressed`, `text`, `text_secondary`, `text_tertiary`, `separator`, `border`, `field_bg`, `field_border`, `selection`, `selection_text`, `hover`, `error`, `warning`, `success`, `info`), `corner_radius`, `corner_radius_field`, `corner_radius_row`, `spacing[6]`, `control_height`, `row_height`, `font_small`, `font_body`, `font_large`, `font_title`, `text_scale` (`0.85..1.3`), `bold_text`, `ui_scale`.
- **Enum `nxn_ui_font` (1.1):** `NXN_UI_FONT_SANS` (`0`), `NXN_UI_FONT_MEDIUM` (`1`), `NXN_UI_FONT_SEMIBOLD` (`2`), `NXN_UI_FONT_BOLD` (`3`), `NXN_UI_FONT_MONO` (`5`), `NXN_UI_FONT_MONO_BOLD` (`6`), `NXN_UI_FONT_ICONS` (`7`), `NXN_UI_FONT_CJK` (`8`, `NXN_CAP_UI_FONT_CJK`).

| Function (`nxn_ui.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_ui_tokens_get(out)` | Copies active OS design token snapshot. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_UI_TOKENS` |
| `nxn_ui_font_get(font, data, size)` | Returns static read-only TTF/OTF font bytes valid until app exit. | Any app thread | `NXN_OK`, `NXN_ERR_NOT_FOUND`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_UI_TOKENS` (+ `NXN_CAP_UI_FONT_CJK` for `CJK`) |
| `nxn_ui_icon_code(name)` | Returns Material Icons codepoint for `name` in `NXN_UI_FONT_ICONS`, or `0`. | Any app thread | `uint32_t` codepoint or `0` | 1.1 | `NXN_CAP_UI_TOKENS` |
| `nxn_tr(key)` | Looks up localized string in package `lang/<code>.json` (fallback: base -> `en` -> `key`). | Any app thread | `const char*` (never NULL) | 1.1 | `NXN_CAP_TEXT` |
| `nxn_tr_format(key, out, cap, args, argc)` | Formats `{0}`, `{1}`... placeholders from `nxn_tr(key)` without truncation. | Any app thread | `NXN_OK`, `NXN_ERR_TOO_SMALL`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.1 | `NXN_CAP_TEXT` |

### vk (nxn_vk.h)

Opt-in header (not in `nexvyn_native.h`). Always keep a GL fallback; game ports on Vulkan are not yet verified on a console.

| Symbol (`nxn_vk.h`) | Purpose | Thread | Return / Result | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_vk_proc(name)` | Weak host Vulkan loader import (`__attribute__((weak))`); check `nxn_vk_available()` before calling; refuses calls while a GL display is open. | Display/Vulkan owner thread | Function pointer or `NULL` | 1.2 | `NXN_CAP_VULKAN` + `NXN_GFX_API_VULKAN` (`native.vulkanOff != 1`) |
| `nxn_vk_available()` | Header-only inline check verifying `NXN_CAP_VULKAN`, `NXN_GFX_API_VULKAN`, and `nxn_vk_proc != NULL`. | Any app thread | `1` or `0` | 1.2 | Same |

### vm (nxn_vm.h)

Opt-in header for windowed `.nxvmod` sparse virtual memory, write-watch, auto-commit, and address-space queries (not in `nexvyn_native.h`). Page fault delivery and physical RAM accounting require console verification (`NOT_RUN`).
**Constants, enums, and structs:**
- Granules: `NXN_VM_COMMIT_GRANULE` (`0x10000u`, 64 KiB), `NXN_VM_PROTECT_GRANULE` (`0x1000u`, 4 KiB).
- Reserve flags: `NXN_VM_NEED_PROTECT` (`0x1u`), `NXN_VM_NEED_SPARSE` (`0x2u`), `NXN_VM_NEED_PAGE_COMMIT` (`0x4u`), `NXN_VM_AUTO_COMMIT` (`0x8u`, 1.4).
- Abilities (`nxn_vm_info.abilities`): `NXN_VM_CAN_PROTECT` (`0x1u`), `NXN_VM_SPARSE_RAM` (`0x2u`), `NXN_VM_CAN_PAGE_COMMIT` (`0x4u`).
- Backends: `NXN_VM_BACKEND_NONE` (`0`), `NXN_VM_BACKEND_PHYS` (`1`), `NXN_VM_BACKEND_MAP` (`2`), `NXN_VM_BACKEND_HEAP` (`3`).
- Protection & page-commit flags: `NXN_VM_PROT_NONE` (`0`), `NXN_VM_PROT_R` (`1`), `NXN_VM_PROT_RW` (`3`), `NXN_VM_PROT_COMMIT` (`0x100u`), `NXN_VM_PROT_REPLACE` (`0x200u`).
- Query range state & perms (1.4): `NXN_VM_RANGE_FREE` (`0`), `NXN_VM_RANGE_USED` (`1`); `NXN_VM_RANGE_R` (`0x1u`), `NXN_VM_RANGE_W` (`0x2u`), `NXN_VM_RANGE_X` (`0x4u`).
- Structs: `nxn_vm_region` (1.2, opaque, max 64 regions/app), `nxn_vm_info` (1.2, sized: `size`, `backend`, `abilities`, `reserved`, `base`, `bytes`, `commit_granule`, `protect_granule`, `committed`, `charged`), `nxn_vm_range` (1.4: `addr`, `bytes`, `state`, `perm`).

| Function (`nxn_vm.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_vm_reserve(bytes, flags, out)` | Reserves up to 32 GiB (rounded to 64 KiB) across P -> A -> H backends. | Any app thread (serialized per region) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_LIMIT` | 1.2 (1.4 for `AUTO_COMMIT`) | Windowed (`NXN_CAP_VM_AUTO_COMMIT` + `native.windowedFaultHandler` + `"fault"` grant for `AUTO_COMMIT`) |
| `nxn_vm_get(vm, out)` | Reads base address, backend, abilities, granules, committed and charged bytes. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY` | 1.2 | Windowed |
| `nxn_vm_commit(vm, offset, bytes)` | Commits zeroed RW granules (existing granules keep contents). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_SYSTEM` | 1.2 | Windowed |
| `nxn_vm_decommit(vm, offset, bytes)` | Releases backing for whole granules (quiesce accesses first). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_SYSTEM` | 1.2 | Windowed |
| `nxn_vm_protect(vm, offset, bytes, prot)` | Sets 4 KiB page protection (+ `COMMIT`/`REPLACE` on `CAN_PAGE_COMMIT` regions; disarm watches first). | Any app thread (quiesce for `COMMIT`/`REPLACE`) | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_SYSTEM`, `NXN_ERR_IO` | 1.2 | `NXN_VM_CAN_PROTECT` |
| `nxn_vm_release(vm)` | Releases region and all backing (NULL ignored). | Any app thread | void | 1.2 | Windowed |
| `nxn_vm_watch(vm, offset, bytes)` | Arms 4 KiB write-watch on committed RW pages (preserves `x17`). | Any app thread outside fault handler | `NXN_OK`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_INVALID`, `NXN_ERR_NO_MEMORY`, `NXN_ERR_SYSTEM` | 1.3 | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler` |
| `nxn_vm_watch_collect(vm, offsets, max, count)` | Collects and clears up to `max` dirty page offsets (ascending). | Any app thread outside fault handler | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.3 | Same |
| `nxn_vm_write(vm, offset, src, bytes)` | Copies non-overlapping `src` into watched pages, restores R, and marks dirty. | Any app thread outside fault handler | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED`, `NXN_ERR_SYSTEM` | 1.3 | Same |
| `nxn_vm_query(lo, hi, out, max, count)` | Snapshots merged free/used address ranges in `[lo, hi)`. | Any app thread | `NXN_OK`, `NXN_ERR_LIMIT`, `NXN_ERR_INVALID`, `NXN_ERR_SYSTEM` | 1.4 | Windowed |

### window (nxn_window.h)

- **Constant & enum (1.2):** `NXN_WINDOW_TITLE_MAX` (`200` bytes each), `nxn_window_mode` (`NXN_WIN_NORMAL = 0`, `NXN_WIN_MAXIMIZED = 1`, `NXN_WIN_FULLSCREEN = 2`).

| Function (`nxn_window.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `nxn_window_set_title(title, subtitle)` | Sets window title and optional subtitle (applied asynchronously within a frame). | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_WINDOW_CTL` |
| `nxn_window_get_mode(&state)` | Reads the window's mode and content size (a per-frame snapshot). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.5 (OS 1.5.4) | `NXN_CAP_WINDOW_MODE_GET` |
| `nxn_fs_*` with `NXN_DIR_DOCUMENTS` | Same calls on `Documents/<app folder>`; created on first use; kept by clear data and uninstall. | Any app thread | as `nxn_fs_*`; `NXN_ERR_INVALID` on an older system | 1.5 (OS 1.5.4) | `NXN_CAP2_DOCUMENTS` |
| `nxn_trace_begin(name)` / `nxn_trace_end()` | Opens / closes a named timing span on the calling thread (overlay rows, `native.threadStats` log). | Any app thread (end: the thread that began) | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.5 (OS 1.5.4) | `NXN_CAP2_TRACE` |
| `nxn_counter_set(name, value)` | Sets a named counter shown in the overlay and the log. | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_LIMIT`, `NXN_ERR_NOT_READY`, `NXN_ERR_UNSUPPORTED` | 1.5 (OS 1.5.4) | `NXN_CAP2_TRACE` |
| `nxn_window_set_mode(mode)` | Requests normal, maximized (ignored if non-resizable), or fullscreen mode (`NXN_EVENT_RESIZE` follows). | Any app thread | `NXN_OK`, `NXN_ERR_INVALID`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_WINDOW_CTL` |
| `nxn_window_set_modified(modified)` | Toggles OS "unsaved/edited" indicator and quit/shutdown warning. | Any app thread | `NXN_OK`, `NXN_ERR_UNSUPPORTED` | 1.2 | `NXN_CAP_WINDOW_CTL` |

### nexgfx (nexgfx_native.h, nexgfx_backend.h)

Versioned C PBR scene renderer (NexGFX API `1.0`, ABI v1; not in `nexvyn_native.h`). All `ngfx_*` calls must run on the single thread where the OpenGL 4.3 core context is current. Never compare `NGFX_ERR_*` against `NXN_ERR_*`.
**Constants, error codes, and structs:**
- `NGFX_NATIVE_API_MAJOR` (`1`), `NGFX_NATIVE_API_MINOR` (`0`), `NXN_NGFX_BACKEND_GEN` (`1`).
- Errors (`nexgfx_native.h`, 1.0): `NGFX_OK` (`0`), `NGFX_ERR_INVALID` (`-1`), `NGFX_ERR_GL` (`-2`), `NGFX_ERR_FILE` (`-3`), `NGFX_ERR_FORMAT` (`-4`), `NGFX_ERR_NOMEM` (`-5`), `NGFX_ERR_LIMIT` (`-6`).
- Flags: `NGFX_VIEW_SHADOWS` (`1`), `NGFX_VIEW_FXAA` (`2`), `NGFX_SCENE_SMALL_READS` (`1`, documented on `ngfx_scene_desc.flags`); backend surfaces `NGFX_SURFACE_GL_FBO` (`1u`), `NGFX_SURFACE_WINDOW` (`2u`, reserved).
- Types (`nexgfx_native.h`, 1.0): `ngfx_device` (opaque), `ngfx_scene` (`uint32_t` handle, `0` = none), sized structs `ngfx_device_desc`, `ngfx_device_caps`, `ngfx_scene_desc`, `ngfx_scene_status`, `ngfx_scene_info`, `ngfx_view`, `ngfx_frame_stats`.
- Backend dispatch types (`nexgfx_backend.h`, 1.1; used internally by the NexGFX shell, not called directly by apps): `ngfx_surface`, `ngfx_backend_impl` (opaque), `nxn_ngfx_table`.

| Function (`nexgfx_native.h`, `nexgfx_backend.h`) | Purpose | Thread | Return codes | Ver | Capability / Grant |
|---|---|---|---|---|---|
| `ngfx_native_version()` | Returns `(NGFX_NATIVE_API_MAJOR << 16) | NGFX_NATIVE_API_MINOR`. | GL context thread | `uint32_t` version | 1.0 | Always |
| `ngfx_native_error()` | Returns calling thread's last NexGFX error message (`""` if none). | GL context thread | `const char*` | 1.0 | Always |
| `ngfx_device_create(desc, out)` | Creates renderer device on current GL 4.3 core context (`desc` may be NULL). | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID`, `NGFX_ERR_GL`, `NGFX_ERR_NOMEM` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_device_destroy(dev)` | Releases device and GPU resources. | GL context thread | void | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_device_caps_get(dev, out)` | Reads BC/RGTC support, anisotropy, GPU bytes, and GL/device strings. | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_device_prepare(dev, done, total)` | Compiles one shader program per call (`1` when ready, `0` while more remain). | GL context thread | `1`, `0`, or negative `NGFX_ERR_*` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_scene_load(dev, desc, out)` | Starts worker-thread `.nxsc`/`.nxtx` load (up to 4 scenes/device). | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID`, `NGFX_ERR_LIMIT`, `NGFX_ERR_NOMEM` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_scene_step(dev, scene, budget_ns, out)` | Uploads geometry slices and textures within `budget_ns` (corrupt files report `NGFX_ERR_FORMAT`). | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID`, `NGFX_ERR_FILE`, `NGFX_ERR_FORMAT`, `NGFX_ERR_GL` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_scene_info_get(dev, scene, out)` | Reads bounds, camera, sun, and mesh/texture counts once `geometry_ready`. | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_scene_chunk_bounds(dev, scene, index, bmin, bmax)` | Reads AABB bounds of chunk `index`. | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID` | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_scene_free(dev, scene)` | Frees scene resources. | GL context thread | void | 1.0 | `NXN_CAP_NEXGFX` |
| `ngfx_render(dev, scene, view, stats)` | Renders PBR frame into `view->target_fbo` (requires `ngfx_device_prepare == 1`). | GL context thread | `NGFX_OK`, `NGFX_ERR_INVALID`, `NGFX_ERR_GL` | 1.0 | `NXN_CAP_NEXGFX` |
| `nxn_ngfx_backend(gen)` | Weakly imported host backend table lookup (`nexgfx_backend.h`; NULL when `native.ngfxHost` off or gen unsupported). | Any app thread | `const nxn_ngfx_table*` or `NULL` | 1.1 | `NXN_CAP_NEXGFX` (`native.ngfxHost`) |

## Target platform limits

The [native runtime limits](NATIVE_LIMITS.md) reference covers `app.json` `"mainStackKiB"`, memory, threads, handles, I/O, audio, and graphics.

| Not available | Workaround |
| --- | --- |
| `fork`, `exec`, `system`, `popen` | Call the code in-process (turn the helper into a function), or run it in a thread. |
| Several processes | One process, several threads (`pthread` / `std::thread` work). Replace process pools with thread pools. |
| `pty`, `openpty` | Build a console in the app (libnx `consoleInit`, or draw text with SDL2). |
| Real symlinks (FAT) | Copy the file, or keep a path table in the app. Archive extractors must skip symlink entries. |
| `mmap` of files | Read the file into memory. |
| `dlopen` of a Linux `.so` | Rebuild the plugin as a `.nxvlib` ("Shared libraries" above); `dlopen` then loads it. |
| Hardware fault handling outside the supported data-abort path | Keep software bounds checks. Hosted modules can use the [POSIX data-abort bridge](NATIVE_COMPAT.md#hardware-faults-sigsegv--sigbus) when the host enables it. |
| Case-sensitive file names | Use `fopen_ci()` (in the `decomp-skeleton` template) for PC data. |
| Writing next to the program | Write under `sdmc:/` (use the data directory associated with your app). |
| Fixed fullscreen mode switching | The display is 1280x720 handheld, 1920x1080 docked; query it at start-up. |

The checks that are not enforced at build time yet are listed in the native platform plan (stage 3.5).

## Licences

Third-party code in the kit: Dear ImGui (MIT, `sysroot/vendor/imgui/LICENSE.txt`). Libraries from the recipes keep their
own licences; LGPL ones (OpenAL, libiconv, glib) need the usual care when linked statically.
