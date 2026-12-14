# Capabilities and limits

Use this matrix before you promise a feature. "Supported" means proven on the host and in emulation; a physical
device column is not measured yet. Treat every performance number below as a target, not a measured device result.
Facts below are for Nexvyn OS 1.5.0 (script SDK 1.16, Native SDK 1.5, native ABI v1, unchanged).

## Platform capabilities (native C/C++ apps)

| Capability | Status | Limits and rules |
|---|---|---|
| Threads: start/stop/join, TLS, mutex, condition variables | Supported | Normal app use. Join workers before exit. |
| GL core 4.3 / GLES 3.2 context, FBO, depth, fences | Supported | One context, owned by the render thread; resolve GL functions through the display API (`nxn_display.h`). |
| Shared GL context, GL on a worker thread | Unsupported | A second display is refused. Upload on the render thread; prepare data on workers. |
| Vulkan (`NXN_CAP_VULKAN`, `NXN_GFX_API_VULKAN`) | On by default since Nexvyn OS 1.4.0, when the driver check passes | The OS has a Vulkan path (`<nexvyn/nxn_vk.h>`), included in release builds since 1.4.0 and verified on the console with the canary and the GPU load test. A successful driver check at start publishes bit 41, the Vulkan API flag and the driver's version; a failed check leaves them unset (`0.0`). The hidden setting `native.vulkanOff=1` turns it off for troubleshooting. Always check the capability and keep a GL fallback. |
| Other GPU producers | Unsupported | Apart from GL and the Vulkan path above, no other GPU producer is available. |
| Generated machine code (JIT) via RW/RX views (`nxn_jit_*`) | Limited | Requires the OS setting `native.windowedJit` (on by default since OS 1.4.4; an explicit `false` turns it off). A manifest with `"grants"` also needs `"jit"` in it. Default path: up to 64 buffers and 512 MiB per app (OS 1.5.0, OS setting `native.jitMaxMB` 64..1024; 256 MiB before), subject to system capacity and free heap. Since OS 1.5.0 small buffers share one code-memory object (the shared arena, `native.jitArena`, on by default; `{"native":{"jitArena":false}}` in the OS settings file opts out, which is an OS setting and not an `app.json` key). The system allows 10 code-memory objects, so allocate few large buffers or rely on the arena. Near JIT (`nxn_jit_create_near`) keeps independent mappings. Keep an interpreter fallback. |
| Running published JIT code from several threads | Limited | Only after the app is quiescent: join workers before rewriting code. |
| Native worker scheduling hints | Advisory | `nxn_thread_hint_request` in `nxn_sys.h` requests up to two cores for future windowed app workers and reports normal or lower-priority throughput. Older hosts and standalone apps return zero cores and normal priority. It places `nxn_thread_start` threads only; `pthread` / `std::thread` threads are not placed by it (see `recipes/emulator-port.md`, section 3). |
| Native thread placement and class (OS 1.5.4) | Bits 46 / 47 | `nxn_cpu_worker_mask`, `nxn_thread_set_affinity(NULL or thread, mask)` (cores 1 and 2 only, else `NXN_ERR_DENIED`), `nxn_thread_set_priority` (`NXN_THREAD_CLASS_WORKER` 0x3B, `_APP` 0x2E, `_AUDIO` 0x2D); compat maps `pthread_setaffinity_np` / `sched_setaffinity`. Check `NXN_CAP_THREAD_AFFINITY` / `NXN_CAP_THREAD_CLASS`: older systems lack the imports. |
| Native CPU-heavy profile (OS 1.5.4) | Console only | `nxn_power_perf_hint(NXN_PERF_CPU_HEAVY)`: official CPU 1224 MHz configuration while focused (`NXN_CAP_PERF_CPU_HEAVY`; emulator `NXN_ERR_UNSUPPORTED`). |
| Native window mode read (OS 1.5.4) | Bit 49 | `nxn_window_get_mode`: mode and content size (`NXN_CAP_WINDOW_MODE_GET`). |
| User-visible folders (OS 1.5.4) | Bit 67 (`NXN_CAP2_DOCUMENTS`, `NXN_QUERY_DOCUMENTS`) | `NXN_DIR_DOCUMENTS` (`nxn_fs.h`): `Documents/<app name>` for user files; `nxn_save_path` gives `Saved Games/<app name>` to new apps. Older system: `NXN_ERR_INVALID`, use `NXN_DIR_DATA`. |
| Native open, launch, receive files (OS 1.5.4) | Bit 65 | `app.json` `"fileTypes"` for windowed apps; launch argument as `argv[1]` and `nxn_launch_arg_get`, `NXN_EVENT_OPEN` while running; `nxn_app_launch(id, arg)`, `nxn_os_open(path_or_url)` (http(s) to the Browser; private paths `NXN_ERR_DENIED`). Check `NXN_QUERY_APP_OPEN`; older OS `NXN_ERR_UNSUPPORTED`. |
| Native trace markers and counters (OS 1.5.4) | Bit 66 (`NXN_CAP2_TRACE`, `NXN_QUERY_TRACE`) | `nxn_trace_begin` / `nxn_trace_end` / `nxn_counter_set`: named spans and counters in the overlay and the `native.threadStats` log. |
| Sparse guest memory (`nxn_vm_*`, `nxn_vm.h`) | Supported, optional | `nxn_vm_reserve` gives a stable address range; commit/decommit/protect work on granules. With `NXN_VM_AUTO_COMMIT` (Native SDK 1.4, `NXN_CAP_VM_AUTO_COMMIT`, needs the fault handler setting) granules are backed on first access. Charged against the manifest `memory` value. Page-fault behavior and physical RAM accounting are not verified on a console. Check capabilities and fall back to plain allocation. |
| Memory of a closed app | OS 1.5.0 | When an app is closed while its threads are paused, the OS now returns its heap and VM guest memory (setting `native.reclaimPausedHeap`, on by default). From OS 1.5.1 this also holds for apps on the system heap (`"allocator": "system"` or `minNative` before 1.1) and for apps that made more than 64 threads in their life. Still join your own workers on a normal exit. |
| File reads into guest memory | OS 1.5.0 | Reads into uncommitted guest memory use a 1 MiB buffer and files opened for reading get a 64 KiB stream buffer. Installed ports benefit without a rebuild; the compat `pread` gain needs a rebuild. Console throughput is not measured. |
| Guard pages (`nxn_mem_guard`) | Limited | On by default since OS 1.4.4 (`native.windowedGuardPages`; needs the app arena); whole pages inside the app's own malloc blocks; 32 ranges. |
| Data-abort fault handler | Limited | Data aborts only; no SIMD/FPCR/x17 edits; not a sandbox. |
| Other fault classes, recursive faults, safe kill | Unsupported | A crash ends the app. |
| Memory isolation between apps | None | Window and fullscreen native apps run in-process. A bug can affect the OS session: test carefully. |
| RAM guarantee per app | None | Stay inside the profile budget and handle allocation failure. |
| x86 translation, PE/DLL loading, Wine-like layers, DirectX, Android apps | Excluded | Port the source instead. |

## Where the samples are

Sample apps ship as `.nxvapp` packages in `SDK/Samples/<lang>/` (`lua`, `javascript`, `python`, `c`, `squirrel`, `java`; in the source checkout `sdk/public/Samples/<lang>/`). Full native golden projects with sources are in `SDK/Samples/c/golden/`.

## Script runtimes

| Runtime | Use for | Notes |
|---|---|---|
| Lua 5.4.7 | Utilities, 2D games (`nexvyn.game`), NXUI apps, simple 3D (`g3d`) | Fastest start, smallest RAM. |
| JavaScript ES2023 | Network apps, feeds, JSON-heavy logic | Promises/async. |
| Python 3.12 | Data and standard-library heavy tools | Highest RAM of the script runtimes. |
| C (script, TinyCC), Squirrel, Java | Small apps and teaching samples | See `SDK/AI/languages/`. |

When a script app needs native speed or direct GL control, use the native runtime.

## Budgets per profile (`nxv create --recommend-only`)

| Profile | Runtime | RAM budget | Target |
|---|---|---|---|
| calculator | lua | 16 MB | 60 fps |
| utility | lua | 24 MB | 60 fps |
| network | js | 32 MB | 60 fps |
| data | python | 48 MB | 60 fps |
| game | native | 128 MB | 60 fps |
| port | native | 192 MB | 60 fps |
| emulator, qemu | native | 256 MB | 60 fps |

## Performance targets (proposed device targets)

| Metric | Target |
|---|---|
| Frame work P95 | <= 16.7 ms (60 Hz) |
| Late presents | <= 1 % of frames |
| Window resize, request to present, P95 | <= 50 ms |
| Launch to first window | <= 50 ms (shell stage, not your app's loading) |
| Memory growth per open/close cycle after warm-up | <= about 43 KB |
| GPU lock wait P95 | <= 5 ms |

Measure on the console when you can. Emulator and PC numbers are useful as regression guards only.

## Using the system well

- Docked and handheld: the display size changes; lay out from the size the display/window API reports, never from
  constants. Keep text readable at handheld size and UI reachable by controller and touch.
- Performance modes can lower clocks: keep work per frame bounded, scale resolution or effects instead of dropping
  frames, and move heavy decode/IO to worker threads.
- Window mode: apps may run windowed and resizable (`liveResize`, `window` in app.json). A resize can return Busy;
  keep the old surface and retry next frame.
- Suspend: when the app loses focus or is suspended, pause audio, timers and network polling; save state.
- Storage: use the app's data folder; write saves atomically (temp file then rename); stream large assets
  (`nxn_stream.h`); prefetch is advisory, check completion before use.
- Audio: fill buffers from a dedicated callback/thread; never block it on IO or locks held by the render thread.
- Native ABI: `NXN_ABI_VERSION` 1 is frozen and append-only; declare `minNative` for newer functions; query optional
  capabilities (`nxn_caps.h`) and fall back.

## Graphics API capability report (`nxn_caps_get`, `nxn_caps.h`)

`nxn_caps_get(&caps)` returns build-time availability and maximum API version ceilings in one size-prefixed struct
without starting a graphics driver or probing hardware:

| Graphics API | Availability bit (`caps.gfx_apis`) | Feature bit (`caps.features`) | Maximum version fields | Current status |
|---|---|---|---|---|
| OpenGL Core | `NXN_GFX_API_GL_CORE` | `NXN_CAP_GL_CORE` (bit 3) | `gl_max_major.gl_max_minor` | Available (`4.3`) |
| OpenGL ES | `NXN_GFX_API_GLES` | `NXN_CAP_GLES` (bit 4) | `gles_max_major.gles_max_minor` | Available (`3.2`) |
| Vulkan | `NXN_GFX_API_VULKAN` | `NXN_CAP_VULKAN` (bit 41) | `vk_max_major.vk_max_minor` | On by default since 1.4.0 when the driver check at start passes; check the bit and keep a GL fallback. |

Use the header-only inline helpers in `<nexvyn/nxn_caps.h>` (no new host import; safe on older OS builds where
`gfx_apis` stays `0`):

- `nxn_capability_query(NXN_QUERY_GL_CORE | NXN_QUERY_GLES | NXN_QUERY_NEXGFX | NXN_QUERY_VULKAN | ...)`
- `nxn_caps_has(&caps, NXN_QUERY_*)`: any named capability, bits 0-127 (OS 1.5.4; capabilities after bit 63 are
  `NXN_CAP2_*` in `caps.features2`, which an older system leaves `0`)
- `nxn_caps_has_gfx_api(&caps, NXN_GFX_API_*)`
- `nxn_caps_gfx_version(&caps, NXN_GFX_API_*, &major, &minor)`
- `nxn_gfx_api_query(NXN_GFX_API_*, &major, &minor)`

For Vulkan, `nxn_vk_available()` in `<nexvyn/nxn_vk.h>` also checks the optional
`nxn_vk_proc` import. A `vulkan` manifest declaration or `NEXVYN_VK_SHIMS=1`
kit build does not change the host capability. Handle unavailability before
calling any Vulkan entry point.
