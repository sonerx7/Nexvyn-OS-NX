<p align="center"><img src=".github/assets/desktop-dock.webp" width="100%" alt="The Nexvyn OS desktop in the Dock layout with clock, calendar and world clock widgets"></p>

<h1 align="center">Nexvyn OS</h1>

<h1 align="center">
Official Discord Community: https://discord.gg/gHfSaBJfFt</h1>
<p align="center"><b>A full desktop, native 3D, a real App Market and a browser, on a Switch.</b><br>
<i>Native 3D from 10 to 60 fps. A GBA game at full speed. Desktop websites, WebGL and video in the browser. Measured on a console.</i></p>

<p align="center"><a href="https://github.com/sonerx7/Nexvyn-OS-NX/blob/main/.github/assets/video/hero_30s.mp4"><img src=".github/assets/video/hero_30s.gif" width="70%" alt="30-second Nexvyn OS tour: click to play the video"></a><br><a href="https://github.com/sonerx7/Nexvyn-OS-NX/blob/main/.github/assets/video/whatsnew_1.4.mp4">What's new in 1.4 (30 s tour)</a> · <a href="https://github.com/sonerx7/Nexvyn-OS-NX/blob/main/.github/assets/video/hero_30s.mp4">Watch the 30-second tour</a> · <a href="https://github.com/sonerx7/Nexvyn-OS-NX/blob/main/.github/assets/video/overview.mp4">2-minute overview</a> · <a href="https://github.com/sonerx7/Nexvyn-OS-NX/blob/main/.github/assets/video/blockcraft_trailer.mp4">BlockCraft trailer</a></p>
<p align="center"><b>On YouTube:</b> <a href="https://www.youtube.com/@NexvynOSNX">channel</a> · <a href="https://www.youtube.com/watch?v=_DQouwS2TYQ">full showcase</a> · <a href="https://www.youtube.com/watch?v=3aze4gmaLnI">themes and the Doom port</a> · <a href="https://www.youtube.com/watch?v=5R1F_wDSVAM">BlockCraft</a> · <a href="https://www.youtube.com/watch?v=Wvk8iQVjDMw">WebGL in the browser</a></p>
<p align="center"><b>Latest release:</b> <a href="https://github.com/sonerx7/Nexvyn-OS-NX/releases/tag/v1.5.4">Nexvyn OS 1.5.4 (v1.5.4)</a> · <a href="#building-heavy-native-apps-and-emulator-ports">Native SDK for ports</a></p>

- One `.nro`, opened from the Homebrew Menu. No reboot, no partitioning.
- A windowed desktop (Dock or taskbar layout), 70+ built-in apps and an App Market where every item is reviewed.
- **Nexvyn OS SDK (SDK 1.16 & Native SDK 1.5):** 4 official primary language tracks (**Lua 5.4.7** with Generational GC, **JavaScript ES2023** on QuickJS-ng 0.17.0, **Python 3.12** on CPython 3.12.16, and **Native C/C++** with Frozen ABI v1), the **NXUI Retained & Semantic UI Engine (`nxui.*` & `nxn_nxui_*`)**, the **NexGFX PBR 3D renderer**, and an AI-ready SDK (`SDK/AI/llms.txt`).

### What's new in 1.5.4

- **Smoother GL games and emulators:** an app that needs a little more than one display frame per picture no longer falls to 30 or 20 fps while it waits for the desktop; it runs one frame ahead on its own (`native.framePacingAuto`).
- **Safer Vulkan:** the fast zero-copy picture path is checked against a read-back copy before it is used; a picture that would come out wrong stays on the safe path instead of going black. An app can open a GL view after its Vulkan device is gone.
- **For emulator and port makers (Native SDK 1.5, add-only on ABI v1):** thread placement (`nxn_thread_set_affinity`, also `pthread_setaffinity_np`), thread priority classes, an official CPU-heavy clock profile, `nxn_window_get_mode`, a correct `sysconf` core count, crash reports with library and JIT ranges and the exception class, and a strict JIT test mode for the test emulator. See the [SDK changelog](SDK/CHANGELOG.md).
- **Controller and desktop:** hold ZL + ZR in a full screen app to open the menu bar with the controller; opening an app that is still installing waits for the install; the system widget shows the busiest CPU core.
- Emulator-tested; console measurements are open.

### What's new in 1.5.3

- **Vulkan for emulators and 3D games:**
  - A present no longer stops the app until the GPU is done: one submission per frame, and the app goes on to the next frame.
  - Zero-copy present: the desktop shows the frame straight from GPU memory, without a CPU read-back.
  - Fullscreen direct present: when nothing is drawn over a fullscreen Vulkan app, its frames go straight to the screen, in handheld and docked mode.
  - Compiled shaders stay per app between runs, so the second start skips most shader compiling.
  - The driver moves to NVK from Mesa 26.3.1. See the [graphics guide](SDK/Guides/NATIVE_GRAPHICS.md) for the settings.
- **Automatic performance:** games and emulators get the full stock clocks when docked or on power, and the official handheld game profile on battery. A speed icon in the menu bar shows it; Settings can turn it off.
- **Network:** the browser speaks TLS 1.3 and HTTP/2, so many Cloudflare-protected sites now open; archive.org downloads work; FTPS and secure WebSockets work again.
- **AI Chat** is redesigned with Local AI and Online AI modes. On-device AI no longer freezes the system, and secure connections no longer fail on a wrong clock.
- **Faster installs and file I/O:** App Market installs are about 2-3x faster in the emulator measurement; Files copies and downloads write in large blocks and check files while they download.
- Native SDK 1.5, script SDK 1.16 and ABI v1 are unchanged. Emulator-tested; console measurements are open.

### What's new in 1.5.2

- AI Chat comes installed, starts with a free AI, and can run small models on the console offline.
- App Market opens on Discover, with Top 10 lists and new shelves.

### What's new in 1.5.1

- Ports that detach threads keep running, up to 256 threads at the same time, and memory comes back after an app closes or crashes.
- New `app.json` field `"threadStackKiB"` and the `nxn_power_thermal_get` call.

### What's new in 1.5.0

- **The shared JIT arena is on by default.** Small `nxn_jit_*` buffers of one app share a code-memory object, so ports stay under the 10-object system quota; `{"native":{"jitArena":false}}` turns it off. It falls back to an individually mapped buffer under memory or placement pressure, keeps guarded near mappings and releases an empty arena.
- **More of the console for emulators and ports:**
  - Worker threads run on the free app core.
  - The per-app JIT budget is 512 MiB.
  - File reads into guest memory are no longer split into 4 KiB requests.
  - Hidden native apps pause while a window is fullscreen, unless they play sound.
- **Memory comes back** when an app closes, including its guest RAM regions. A new desktop memory widget shows free RAM and cleans caches without closing apps.
- **Faster downloads** (1 MiB write buffer, larger TCP windows), and **video** picks the HLS variant the console can play smoothly.
- **Browser:**
  - Developer console with saved logs.
  - File picker uploads, with `input.files`, FileReader and FormData.
  - System clipboard.
  - `popover` and CSS `@container`.
  - Captcha frames, hover events, login cookie fixes, and stricter CORS on redirects.
- **Crash reports** carry merged error codes and exit reasons. Log lines are sent only with the user's permission.
- **SDK 1.5.0 documentation:**
  - Every script function and native symbol is listed with an example.
  - New port UI kit and system capabilities guides.
  - Rewritten recipes, and compile-checked examples.
- Settings > About no longer freezes. The developer sample apps moved from the desktop to the SDK `Samples/` folder.
- **Numbering:** the updater compares parts numerically, so the release after 1.4.74 is 1.5.0, not 1.4.8. Native SDK 1.5, script SDK 1.16 and ABI v1 are unchanged.
- The release includes the complete SDK ZIP and the test-environment packages. Physical-console validation of the arena and of Vulkan output remains open.

### What's new in 1.4.74

- The shared JIT arena (opt-in in this release) preserves the ordinary allocation path under memory or placement pressure, retains independent guarded near mappings and releases an empty arena.
- The release includes the complete SDK ZIP. The [native kit guide](SDK/Guides/NATIVE_KIT.md) covers the JIT setting and interpreter fallback. Device validation of the arena remains open.

### What's new in 1.4.73

- Fixes the shared JIT code arena: a buffer carved from the arena now takes its `rw`/`rx` views, cache maintenance and fault membership from the arena that owns the code-memory object instead of its own empty handle.

### What's new in 1.4.72

- Introduces the shared JIT arena (opt-in then, on by default since 1.5.0).
- Test-environment assets are versioned with this release.

### What's new in 1.4.71

Nexvyn OS **1.4.71** is the patch after 1.4.7 and reaches existing installations through **Settings > Software Update**; settings, installed apps and data are preserved.

- **Patch updates are delivered:** the updater now also compares four-part version numbers, so a later patch may carry a fourth number.
- **`nxn_run` in a module that Nexvyn OS started** no longer closes the app early: the loader keeps ownership of init and teardown and the native kit documents the entry contract (Native SDK change; rebuild the module to pick it up).
- **`app.json` `"allocator": "system"`** selects the system heap for a port that needs one large contiguous block, and `"arena"` asks for the per-app arena; the launch log names the allocator actually used.
- **Package signing:** the public SDK ships `nxvapp_keygen.py` next to `nxvapp_pack.py`, so a developer key can be created without private tooling.
- **Test environment:** the portable emulator builds ship as `NexvynTestEnv-emulator*.zip` with every release, and the public SDK test-environment manifest names the current release.

### What's new in 1.4.6 and 1.4.7

- **1.4.7** restores the native Vulkan runtime (NVK, built from the pinned Mesa revision used by the earlier Vulkan-enabled releases) while keeping the OpenGL fallback, and fixes the App Market Home overlap between Top Charts and the next shelf. Vulkan device rendering still awaits a physical console check.
- **1.4.6** adds forwarder profile selection by default, heap-arena bounds checks, a per-app heap-arena setting, System Monitor draw/CPU/timing data, whole-pixel window edges, an off-by-default native crash-report preference and `nxv-native archive-symbols`.

### What's new in 1.4.5

Telemetry and Store statistics use a new Switch-compatible HTTPS endpoint. Existing telemetry preferences stay in place. The emulator passed clean installation, update from 1.4.4, and live reporting.

### What's new in 1.4.4 (Native SDK 1.5)

Nexvyn OS **1.4.4** turns on, by default, the native features that emulator and heavy ports need (additive; Native SDK 1.5, frozen ABI v1 and script SDK 1.16 unchanged):

- **JIT, fault handler and guard pages on by default:** native apps get JIT code memory (`nxn_jit_*`, `NXN_CAP_JIT`), the app fault handler (`nxn_fault_handler_set`, `NXN_CAP_FAULT_HANDLER`, also `NXN_VM_AUTO_COMMIT` and write-watch) and guard pages (`nxn_mem_guard`, `NXN_CAP_GUARD_PAGES`) without turning on a setting first. `native.windowedJit`, `native.windowedFaultHandler` and `native.windowedGuardPages` now default to on; setting one to `false` still turns that path off. Vulkan stays on by default. Apps keep checking the capability bits and keep a fallback path.
- **Manifest grants unchanged:** when `app.json` declares `"grants"`, the matching entry (`"jit"`, `"fault"`) is still required.
- **SDK test environment:** all emulator tests of the SDK now run in one folder (`_test_env/`, see the [test workflow](SDK/Guides/TEST_WORKFLOW.md)): the emulators, SD cards, the NRO under test and the evidence. Runs take their own slots and can run side by side, emulators start minimized, a test must use the latest release `NexvynOS.nro`, and the key screenshots are reviewed after every run. Setup downloads the emulator builds (sha256 checked) only after you agree; your own keys and firmware are never part of a download.
- **Verification status:** host tests and the OS build passed; in the emulator the update from 1.4.3 and a fresh install passed, and the N7 example app saw JIT, fault handler and guard pages enabled with the default settings. **Nothing ran on a console yet.**

### What's new in 1.4.3 (Native SDK 1.5)

Nexvyn OS **1.4.3** delivers **Native SDK 1.5** (additive under frozen ABI v1; script SDK 1.16 unchanged) for emulator and heavy native ports:

- **Manifest grants (`app.json`):** `"grants": ["jit", "fault"]` gates JIT (`NXN_CAP_JIT`) and app fault-handler delivery (`NXN_CAP_FAULT_HANDLER`) together with the global settings (`native.windowedJit`, `native.windowedFaultHandler`). Manifests without a `grants` key retain the setting-only behavior; unknown grant names are logged and ignored.
- **Busy signal (`nxn_app_busy`):** `nxn_app_busy(seconds)` (`NXN_CAP_APP_BUSY`, bit 44) marks a windowed app as working for `seconds` (clamped to 1..600), delaying the not-responding check until the deadline; repeated calls extend it up to 600 s from now. A stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- **Loading CPU boost hint (`nxn_power_perf_hint`):** `nxn_power_perf_hint(hint)` (`NXN_PERF_NORMAL`, `NXN_PERF_LOADING`) requests the existing official loading boost only, capped at 20 s with a 60 s cooldown after a hint-only boost ends. The user's `perf.loadBoost` and `perf.official` settings stay masters (no sustained boost and no new clocks). A stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- **All-thread hang report and private symbol pack:** when a native app stops responding, the OS writes one hang report per episode listing every registered app thread with PC, SP and call stack; a private build helper packs the OS ELF and its GNU build ID privately (never in public releases).
- **GL extension log and WASM JIT accounting:** the OS logs the OpenGL extension list once per app at context creation (including `GL_ARB_get_program_binary` presence) and counts the browser WebAssembly JIT code-memory object in resource reporting.
- **Port guidance:** updated readiness and limit notes covering the 10-object system code-memory budget, 2 granted worker cores, no physical-memory VM backend on the console, no `GL_ARB_gl_spirv` and no shared GL context.
- **Verification status:** host tests and the OS build passed; in the emulator the update from 1.4.2 and a fresh install passed with no crash or hang (same two known test-script items as 1.4.2); **nothing ran on a console**.

### What's new in 1.4.2 (Native SDK 1.4)

Nexvyn OS **1.4.2** delivers **Native SDK 1.4** (additive under frozen ABI v1; script SDK 1.16 unchanged) with general VM and fault-path support for JIT emulators and runtimes:

- **VM auto-commit:** reserve a large address range with `NXN_VM_AUTO_COMMIT` and the OS commits one zero-filled 64 KiB granule on the first touch (apps with `native.windowedFaultHandler`; check `NXN_CAP_VM_AUTO_COMMIT`; not on backend H). A refused commit logs `vm auto-commit refused:` with the reason and takes the normal crash path.
- **Address space query and near JIT buffers:** `nxn_vm_query` lists free and used ranges with permissions; `nxn_jit_create_near` places a JIT buffer within 128 MiB of an anchor so direct branches reach it.
- **Fault record v2 and traps:** the fault record adds the abort kind, `fpcr`, `fpsr` and q0 to q31, restored on resume; `BRK` and `UDF` reach the app's fault handler as `NXN_FAULT_TRAP` for apps with `"targetNative": "1.4"` or later.
- **Sparse POSIX mappings:** with `NEXVYN_VM_MMAP=1`, `MAP_NORESERVE` mappings use auto-commit on backend A, so only touched pages cost memory. Register `x17` is now kept intact across VM faults.
- **App quality standard:** a new guide, [App quality standard](SDK/Guides/APP_QUALITY_STANDARD.md), lists the checkable MUST and SHOULD rules an app, game or port meets before it ships.
- **Verification status:** host tests passed. Emulator PASS only for near JIT buffers and `nxn_vm_query`. VM auto-commit, `BRK`/`UDF` traps, fault record v2 resume, the `mmap` route and the write-watch `x17` guarantee are **not yet tested on a console** (the emulator cannot raise these faults).

### What's new in 1.4.1 (Native SDK 1.3)

Nexvyn OS **1.4.1** delivers **Native SDK 1.3** (additive under frozen ABI v1; script SDK 1.16 unchanged) for heavy native apps, game engines, and emulators (`"minNative": "1.3"`):

- **Sparse virtual memory & write-watch (`nxn_vm_*`):** Reserve large fixed virtual address ranges and commit/decommit 64 KiB granules or protect 4 KiB pages (`NONE`/`R`/`RW`), with 4 KiB write-watch (`nxn_vm_watch`, `nxn_vm_watch_collect`), race-free `nxn_vm_write`, and opt-in `NEXVYN_VM_MMAP=1` for anonymous `MAP_NORESERVE` mappings.
- **POSIX fault signals bridge:** `sigaction` with `SA_SIGINFO` for `SIGSEGV`/`SIGBUS` bridges AArch64 data aborts to `nxn_fault_handler_set` when enabled (`si_addr`, `SEGV_*`/`BUS_*`, editable `ucontext_t` registers/PC/NZCV).
- **Frame pacing, CPU info & main stack:** `nxn_display_set_interval` (1 or 2 vsyncs across resizes and dock switches) and `nxn_display_last_present_ns` (OpenGL stays at 4.3 core / GLSL 4.30 with `GL_TIMESTAMP`), `nxn_cpu_info_get` (Cortex-A57 features, `CTR_EL0` cache lines, core masks), and `"mainStackKiB"` in `app.json` (256–8192 KiB, default 512 KiB).
- **Input, audio, threads & streaming:** Per-pad six-axis motion (`nxn_input_pad_motion`), raw sticks (`nxn_input_pad_sticks`), and dual-band HD rumble (`nxn_rumble_pad`); audio stream underruns and estimated latency (`nxn_audio_stats_get`); thread CPU time (`nxn_thread_cpu_ns`); and queued prefetch cancellation (`nxn_stream_cancel`).
- **POSIX I/O & network fixes:** `utime`/`utimes`/`futimens`/`utimensat`, 64-bit `pread`/`pwrite`/`lseek64` (>2 GiB offsets), `readdir` `d_type`, and minimal IPv4 `getifaddrs`/`freeifaddrs`.
- **SDL3 GPU API, limits & crash symbolization:** Windowed SDL3 with Vulkan WSI (`sdl3-nexvyn`, SPIR-V shaders) in the native kit sysroot, consolidated Native Runtime Limits documentation, and `nxv-native symbolize` for split `.debug` files by build ID.
- **Verification status:** tested on a console (handheld, 2026-11-27): fault delivery to SIGSEGV handlers with register edit and resume, a 256 MiB sparse VM region with 4 writer threads, interval 1/2 pacing (60/30 fps), SDL3 GPU on Vulkan (off-screen draw and present), filesystem and network probes, and crash reports with symbolization. Not yet tested on a console: write-watch (`nxn_vm_watch`) and the 150 MB module case. The largest VM region is bounded by the free stack-region run (about 511 MiB measured); a 4 GiB reservation is not available on this kernel.

### Building heavy native apps and emulator ports

- **Sparse VM & heap protection (`nxn_vm_*`):** `nxn_vm_reserve` / `nxn_vm_commit` / `nxn_vm_decommit` provide 64 KiB sparse backing in the stack region (Backend A), bounded by the largest free stack-region run (**about 511 MiB** measured on the console; a 4 GiB reservation is not available on this kernel, and 1 GiB was refused). Where 4 KiB page protection (`nxn_vm_protect`: `NONE`/`R`/`RW`) is needed, use the contiguous heap backend (**Backend H**), and check `nxn_vm_get` at startup for the active backend's capabilities. Opt-in `NEXVYN_VM_MMAP=1` routes anonymous `MAP_NORESERVE` mappings on protection-capable backends.
- **Write-watch & race-free writes:** `nxn_vm_watch` and `nxn_vm_watch_collect` track 4 KiB dirty pages on protection-capable backends (`H`/`P` with `native.windowedFaultHandler` enabled; write-watch is not yet tested on a console), while `nxn_vm_write` copies app buffers into watched pages without dropping dirty tracking. Keep a software dirty-page path when protection or fault handling is unavailable.
- **POSIX fault bridge (`SIGSEGV` / `SIGBUS`):** `sigaction` with `SA_SIGINFO` bridges AArch64 data aborts to `nxn_fault_handler_set` when enabled, passing `si_addr` (`SEGV_*`/`BUS_*`) and editable `ucontext_t` registers, SP, PC, and NZCV for register-edit and resume (**console-verified** on handheld; `x17` is not restored). Keep checked memory accesses as a fallback.
- **JIT dual mapping & code-memory budget:** `nxn_jit_*` exposes dual-mapped W^X (`RW`/`RX`) code buffers (`native.windowedJit`, up to 64 buffers / 512 MiB per app from OS 1.5.0). All code mappings share a system-wide kernel budget of **10 code-memory objects** (`nxn_jit_create` = 1, `.nxvmod` = 2, each `.nxvlib` = 2), so prefer fewer, larger JIT buffers and libraries and handle exhaustion cleanly.
- **Frame pacing & compositor timestamps:** Call `nxn_display_set_interval` on the display-owning thread to lock swap interval `1` (60 fps) or `2` (**30 fps**, **console-verified** in handheld mode; dock switches not yet tested on a console) instead of sleep loops, and read `nxn_display_last_present_ns` for CPU-side compositor handoff timing.
- **SDL3 GPU on Vulkan & OpenGL 4.3:** Windowed **SDL3 with the GPU API on Vulkan** (`sdl3-nexvyn` in the native kit sysroot, SPIR-V shaders) is **console-verified** for off-screen draw and present. **OpenGL 4.3 core / GLSL 4.30** (with `GL_TIMESTAMP` queries) and **SDL2** remain supported on the display-owning thread; keep an existing fallback until upload, present, and resize are validated for your port.
- **Threads, stacks & hardware queries:** Set `"mainStackKiB"` in `app.json` (256–8192 KiB, default 512 KiB) instead of a trampoline thread, use `nxn_cpu_info_get` (`CTR_EL0` cache lines, core masks), `nxn_thread_cpu_ns`, `nxn_audio_stats_get`, `nxn_input_pad_motion`, `nxn_input_pad_sticks`, `nxn_rumble_pad`, and cancel obsolete 64-bit prefetch blocks with `nxn_stream_cancel`.
- **Crash symbolization & SDK docs:** Crash logs in `System/Logs/Crashes` capture build ID, module base, registers, ESR/FAR, and `app+0x...` backtraces, and resolve against split `.nxvmod.debug` files with `nxv-native symbolize` (**console-verified**). Set `"minNative": "1.3"` when using the 1.3 imports, and see [Native guide](SDK/Guides/NATIVE_GUIDE.md), [Native kit](SDK/Guides/NATIVE_KIT.md), [Native compat](SDK/Guides/NATIVE_COMPAT.md), [SDK versions](SDK/Guides/SDK_VERSIONS.md), and the [native kit README](SDK/Languages/c/native-kit/README.md).

### What's new in 1.4

<p align="center"><img src=".github/assets/anim-boot-intro.gif" width="70%" alt="The new Nexvyn OS start-up: the mark forms over a drifting aurora, then the slogan and the credits appear"><br><i>A new era in your hands.</i></p>

#### Native Vulkan, on by default

Nexvyn OS 1.4 ships a real Vulkan driver stack for native apps and ports: **NVK (Mesa 26.2.4), Vulkan 1.4**, checked at start and
switched on automatically. Measured on the console:

| | Result |
|---|---|
| Vulkan Model demo (10 instanced copies, 36,300 triangles) | **60 fps, 16 ms per frame** |
| Same demo while vkQuake and a second Vulkan app run | 50-58 fps |
| vkQuake | runs on Vulkan in a desktop window |

Vulkan apps run in windows next to everything else, failures are logged with their cause, a slow GPU frame no longer ends an app,
and pipeline caches are kept between launches. The Native SDK includes a Vulkan example (`vk_model`) with an ImGui overlay.

#### PC games, ported and running in a window

Real PC games run as native Nexvyn OS apps: in their own desktop window, next to your other apps, with touch, controller and
keyboard controls and a settings launcher. The game data comes from your own copy; ports never include it.

<p align="center">
<img src=".github/assets/port-aoe2.webp" width="49%" alt="A strategy game port running in a Nexvyn OS window on the desktop">
<img src=".github/assets/port-ra2.webp" width="49%" alt="A real-time strategy port with its own Controls menu in the Nexvyn OS menu bar">
<img src=".github/assets/port-mm3.webp" width="49%" alt="A racing game port running in a Nexvyn OS window">
<img src=".github/assets/port-mm3-launcher.webp" width="49%" alt="A port's launcher with video presets, mods and file verification">
</p>

**Make your own port.** [Nexvyn OS Port Studio](https://github.com/sonerx7/NexvynOS_Port_Studio_N-Switch) is the public
workspace for native ports: **Vulkan**, **OpenGL**, **SDL2** and the Native SDK frameworks are supported, and a port ships as one
`.nxvapp` package through the App Market.

#### Also new

- **New start-up:** a short animated intro that follows the real start-up steps; any button skips it.
- **A smoother desktop:** background services no longer wait for the SD card on the main thread, so heavy web pages and
  downloads do not freeze the desktop; the system status poll moved off the main thread too.
- **Browser:** touch scrolling with a locked axis, pull to refresh, edge-swipe back and forward, faster heavy sites (module
  scanning in the background), and better layout of modern grid pages.
- **App Market:** runtimes and libraries that apps need can be installed from their own page, checked by SHA-256.
- **Control Center, Crash Logs, settings backup:** the Wi-Fi and IP buttons work, Crash Logs shows Nexvyn OS's own crash
  reports, and the settings backup moved to About.
- **Smooth Python 3 startup:** Python 3 apps start without freezing the desktop — the interpreter starts in the background while the window shows "Loading".
- **Idle frame pacing & touchscreen multitouch:** Script apps (Lua, JavaScript, Python 3) can now idle when nothing moves (`update` returns false, `ui.requestFrame()` wakes them) and read every finger on the touchscreen (`touches`, `input.touches()`): SDK 1.16.
- **Fault-isolated scripts:** A faulty or hostile script app can no longer crash or freeze the whole system through its theme, menus, callbacks or a runaway Lua pattern; only that app is stopped.
- **On-screen performance panel:** Optional real-time HUD (Ctrl+Alt+P, or L+R+ZL+ZR) displaying frame time and its phases, skipped frames, RAM and GPU lock time.
- **Safer files & transfers:** Game saves are never replaced by a truncated copy, FTP uploads and downloads keep the old file when a transfer fails, and Writer and Sheets refuse files over 16 MB instead of freezing.
- **Verified downloads:** Store and package downloads are checked against their SHA-256 digest before they are unpacked.
- **Protected web browsing:** The browser limits WebSocket queues, very large images and WebAssembly memory so a hostile page cannot exhaust memory; WebRTC now verifies the peer certificate fingerprint.
- **Responsive window management:** Window drags no longer get stuck when the overview opens or a window closes; a hung window no longer forces a full redraw every frame.
- **Enhanced port inputs & caching:** Two-finger rotate and double tap in the port input helper, `"fullscreenPause": true` in app.json frees the compositor's memory while the app runs fullscreen, and Vulkan pipeline caches are saved between launches.
- **Native Vulkan backend (on by default):** Modern Vulkan graphics backend for native apps and ports, available when the driver check at start passes; verified on the console with the canary and the GPU load test.

### What is new in 1.3.10

- **App Market & SDK Parity (`1.13` / Native `1.2`):** All `112` Store packages (`181` catalog items, `4` beta items) updated to `targetSdk: "1.13"`, explicit `runtime` declarations, and `"minNative": "1.2"` / `"targetNative": "1.2"` for native apps and emulators (`Store/catalog.json` & `Store/beta.json` pass `catalog_check` with `0` errors and `0` warnings).
- **Porting & Maximum Input (`sdl2-nexvyn` & `<nexvyn/nxn_port_input.h>`):** Added 16-finger multi-touch, pinch-to-zoom, two-finger tap right-click, two-finger pan scroll, long-press right-click, `nxn_rumble` haptics, and `<nexvyn/nxn_port_input.h>` for porting strategy/CRPG/FPS/arcade games (`SDK/Porting/`).
- **Terminal & Critical Flow Stability:** Fixed a keyboard focus/swkbd lock issue in `Terminal`, added font-metric and history-load guards, and verified core OS apps (`terminal`, `files`, `browser`, `settings`, `appstore`, `notes`, `calculator`, `textedit`, `games`, `studio`, `sysinfo`, `console`).
- **SDK CLI (`SDK/Tools/nxv/nxv.py`):** Added `"native"` runtime and `"showcase"`/`"emulator"` store category checks (`111/111` `source/` bundles pass `nxv check --frames 5`).

### What is new in 1.3.9 (N2 Architecture Final)

**1. Four Official Primary Runtimes, W^X JIT:**
- **Lua 5.4.7 (`"runtime": "lua"`):** Generational GC (`LUA_GCGEN`, ~0.28 ms frame pause), instant startup, `nexvyn.game` 2D engine, `nxui.*`, and `g3d.*` PBR.
- **JavaScript ES2023 (`"runtime": "js"`):** QuickJS-ng 0.17.0 with persistent SD bytecode caching, native Promises, `g3d.voxels` streaming voxel worlds, `nxui.*`, and `g3d.*` PBR.
- **Python 3.12 (`"runtime": "python3"` or `"targetSdk": "2.0"`):** CPython 3.12.16 with full Python 3.12 syntax and standard library (`statistics`, `itertools`, `collections`, `datetime`, `zlib`, `hashlib`, `re`, `urllib.parse`, `uuid`, etc.), `nxui.*`, and `g3d.*` PBR.
- **Native C/C++ (`"runtime": "native"`, `.nxvmod`):** Ahead-of-Time (AOT) ARM64 compilation with devkitA64 GCC against **Frozen ABI v1** (`nxn_*`), Native SDK 1.3 system integration, hardware W^X dual-mapping JIT (`nxn_vm`), `nxn_nxui_*` Retained UI, SDL2 window driver, and OpenGL / NexGFX.
- Earlier runtimes (**PocketPy** for `targetSdk < 2.0`, **TinyCC C**, **Squirrel 3.2**, **Java miniJVM**) remain supported as built-in compatibility runtimes.

**2. NXUI — Retained & Semantic UI Engine (`nxui.*` & `nxn_nxui_*`):**
- Shared identically across Lua, JavaScript, Python and Native C/C++ (`#include <nexvyn/nxn_nxui.h>`).
- Automatic Flexbox-like layout containers (`row`, `column`, `card`, `scrollBegin`, `canvasBegin`), semantic controls (`label`, `badge`, `button`, `toggle`, `slider`, `textfield`, `dropdown`, `tabs`, `table`, `virtuallist` for 10,000+ rows at 60 fps, `dialog`, `spacer`), design tokens (`nxui.tokens()`), and controller spatial focus navigation (`moveFocus`, `activateFocused`).

**3. Desktop Shell Refinements — Click-to-Restore Session & Live Telemetry Widgets:**
- **Click-to-Restore Session Notification:** Previous session windows no longer reopen automatically at boot; a top-right notification banner (`Continue where you left off`) reopens them on demand when clicked.
- **Theme-Adaptive Widgets & CPU/RAM/FPS/GPU System Widget:** All desktop widgets adapt to the active theme palette (including Classic 3D), and the System widget displays live **CPU, RAM, FPS, and GPU** metrics.

**4. Smart Creator, Port Kit & AI-Ready SDK (`SDK/AI/`):**
- `python SDK/Tools/nxv/nxv.py create "My App" --profile <utility|network|data|game|emulator|port>` recommends the best runtime and scaffolds a complete, ready-to-pack N2 project.
- `SDK/AI/llms.txt` and `SDK/AI/system-prompt.md` give AI coding assistants and LLMs a zero-hallucination specification of the entire SDK 2.0 / 1.13 surface along with copy-pasteable Golden Templates.

---

### What is in 1.3.0 to 1.3.9

**Browser: desktop websites by default.** The Browser asks for desktop sites, so most pages load their desktop layout. Settings has "Request mobile sites" (off by default), and each site can be switched from the address-bar menu.

**Browser: more of the web works.**

- Canvas 2D: linear and radial gradients, patterns, `clip()` with `save()` / `restore()`, composite operations, affine `drawImage`, `OffscreenCanvas` and `createImageBitmap`, `setLineDash`, approximate shadows.
- WebGL 1 for 3D libraries, and early WebGL 2 (instancing, uniform buffers, 3D and array textures, multiple render targets, transform feedback). Known WebGL 2 gaps: rendering to one layer of a 2D-array texture, sampling 3D textures, and `drawArraysInstanced` after the vertex array object or instance count changes. A failing call returns wrong pixels; the page does not crash.
- ES modules, Web Workers (same-origin, module workers included), IndexedDB, Gamepad API, WebAssembly (on by default), and link navigation with the gamepad.
- Video in the page: MP4, WebM and HLS play with the system media player (software decoding). MediaSource works for H.264 + AAC fragmented MP4 and WebM. Clear-key encrypted video (EME ClearKey) plays.
- Cookies, sign-in forms and third-party cookie blocking (on by default). Tested on a local sign-in suite; signing in to live sites is experimental.

**Browser: what does not work yet.**

- **Netflix and other DRM streaming do not play.** There is no Widevine, FairPlay or PlayReady support, so protected video is refused.
- **YouTube is experimental.** The page loads and the player starts, but playback is not yet reliable on every video.
- Service Workers are not supported yet.

**Browser: speed and memory.** Background tabs are freed from memory when many are open or when the console reports low memory, and they reload when shown. Large scripts are kept as compiled code on the SD card, so a revisit starts faster. A stuck script is cut after one second, so the Browser no longer shows a "not responding" window for it.

**Five emulators in the App Market.** NES, Game Boy and Game Boy Color, Mega Drive, SNES and Game Boy Advance. Each one is a separate app that installs from the App Market. They share one library:

- A home page with covers, search, sort, favourites, recently played, and a detail pane for each game.
- In-game screenshots (a hotkey or the pause menu), used as covers when you choose.
- Per-game and per-system settings, state slots (1 to 9), and an option to save the state on leaving and load it on start.
- Optional online artwork (box art, screenshots, title screens) from a community library. It is off until you agree on the first run, and you can change it in Library settings. Only game names and the console's address are sent.

**Native SDK 1.2: system integration for windows.** Apps built with `"minNative": "1.2"` can:

- Set the window title and subtitle, switch to full screen or maximized, and show the OS "unsaved work" mark. Nexvyn OS asks before it closes an app with unsaved work.
- Read battery, charger, dock and network state, and get an event when one changes. Power state is cheap to read every frame.
- Show the OS alert, question and text prompt boxes, so a native app looks like the rest of the system.
- Trust model (all native apps, not tied to `minNative`): a native app is checked when it is installed and trusted once, by a record of its id and hash. It is not asked again on every launch.

The native kit also includes the request for the OS on-screen keyboard when a text field is focused (`nxn_input_text_request`) and the app's own menus in the OS menu bar (`nxn_menu_set`).

Older native apps (1.0 and 1.1) run unchanged. See [SDK/Reference](SDK/Reference/README.md) and [SDK/Guides](SDK/Guides/README.md).

**App Market: Runtimes & Libraries.** A new category for runtimes and shared libraries that other apps use.

**Performance and security.** Stall logging names the slow step in the system log, so a slow page can be found. Browser security fixes: cross-site redirects no longer carry sign-in headers, workers stay same-origin, WebGL range overflows are checked, and the bytecode cache is keyed by a digest of the source.

<p align="center"><img src=".github/assets/screenshots/browser_hero.jpg" width="80%" alt="The Browser showing a desktop website with its tabs and address bar"></p>

<table>
<tr>
<td><img src=".github/assets/screenshots/browser_wikipedia.jpg" alt="A styled Wikipedia article in the Browser"><br><sub>A desktop Wikipedia article</sub></td>
<td><img src=".github/assets/screenshots/browser_webgl.jpg" alt="A WebGL scene in the Browser"><br><sub>WebGL in the page</sub></td>
<td><img src=".github/assets/screenshots/browser_github.jpg" alt="A GitHub repository page in the Browser"><br><sub>A desktop GitHub page</sub></td>
</tr>
<tr>
<td colspan="3" align="center"><img src=".github/assets/screenshots/emulators_home.jpg" width="48%" alt="The emulator library home page with cover art"> <img src=".github/assets/screenshots/emulators_detail.jpg" width="48%" alt="A game's detail pane with screenshots"></td>
</tr>
<tr>
<td colspan="3" align="center"><img src=".github/assets/screenshots/emulators_play.jpg" width="48%" alt="A game running in the emulator frontend"> <img src=".github/assets/screenshots/emulators_settings.jpg" width="48%" alt="The emulator settings page"></td>
</tr>
</table>

---

### 10 things that make it different

1. **Native apps at full speed.** C and C++ apps run in their own windows on the desktop. Measured on a console: 3D scenes went from 10 to 59 fps, the OpenGL showcase from 10-16 to 60 fps, frame handoff from 15-24 ms to 0.1 ms, scene loading from about 30 s to 0.6 s. Classic game ports (a Doom engine, a GBA emulator) run in windows or full screen.

   <img src=".github/assets/hero-doom.webp" width="31%" alt="Doom engine with Freedoom"> <img src=".github/assets/hero-showcase.webp" width="31%" alt="Native SDK Showcase">

2. **Desktop websites and WebGL in the browser.** The built-in browser asks for desktop sites and runs WebGL 1, so popular open-source 3D web libraries work: a spinning 3D scene runs at about 48 fps on the console. Early WebGL 2 is in testing. It is on by default.

   <img src=".github/assets/hero-webgl.webp" width="31%" alt="WebGL cube in the browser">

3. **One SDK, four languages.** Lua, JavaScript, Python and C use the same API with the same names: windows, UI, files, network, sound, input, 2D and 3D. Each new feature reaches all four. The kit has guides, samples, checkers and AI prompts for makers.

   <img src=".github/assets/python3-start.gif" width="31%" alt="Python 3 app starting without freezing">
4. **A modern 3D renderer.** NexGFX has a physically based renderer: metal and roughness materials, normal and emissive maps, real-time lights, sun and spot shadows, HDR, tone mapping, bloom, MSAA and instancing. Apps opt in, and old apps look the same.

   <img src=".github/assets/nexgfx-materials.webp" width="31%" alt="PBR materials">

5. **Real 3D models.** `.glb`, `.gltf`, `.fbx`, `.obj` and `.stl` files load with node trees, materials, textures and skeletal animation with crossfades, skinned on the GPU.
6. **A voxel engine.** Endless block worlds stream in around the player on background threads, with sunlight and torch light, smooth lighting, ambient occlusion, water, saving, ray picks and physics, so a block-building game is a few hundred lines.
7. **Full theme packs.** A theme changes everything: colours, window frames, a dock or a taskbar, every icon (apps, folders, file types, disks), sounds and wallpapers. Pick one at first start: Glass, Classic, Terminal and more, with more themes in the App Market. Missing icons fall back to the default pack, and a theme kit lets anyone make their own.

   <img src=".github/assets/hero-theme-glass.webp" width="31%" alt="Glass style"> <img src=".github/assets/anim-theme-switch.gif" width="31%" alt="Switching styles">

8. **Performance mode.** Official maximum clocks are on by default, with faster loading and an optional overclock that warns first. Installs run in the background, and a stuck app never freezes the desktop: there is an exit watchdog, and the system asks before it closes anything.

   <img src=".github/assets/settings-performance.webp" width="31%" alt="Performance settings"> <img src=".github/assets/perf-overlay.webp" width="31%" alt="On-screen performance panel">

9. **App Market.** About 170 apps, games, themes and fonts, with tabs, categories, a Showcase of tech demos, full-page details with screenshots, live install progress (MB, speed, time left) and one-tap updates. Some built-in apps update from it too.

   <img src=".github/assets/hero-market-discover.webp" width="31%" alt="App Market"> <img src=".github/assets/anim-market-browse.gif" width="31%" alt="App Market">

10. **A real desktop for the Switch.** Movable windows, multi-touch gestures, Joy-Con, touch, handheld and docked play, 8 languages, a first-start wizard that works offline, safe mode, deep reset, and an AI Chat app that works with several providers.

   <img src=".github/assets/anim-window-snap.gif" width="31%" alt="Window snapping"> <img src=".github/assets/anim-window-overview.gif" width="31%" alt="Window drag and overview">



<p align="center"><img src=".github/assets/anim-window-snap.gif" width="80%" alt="Dragging a window to the screen edge snaps it to half of the screen"></p>

### Two desktops, your choice

Pick a Dock or a taskbar layout in the first-run setup and switch any time. Windows, snapping, virtual desktops, Quick Search, Control Center and widgets work the same in both.

| Dock | Taskbar |
|---|---|
| <img src=".github/assets/desktop-dock.webp" alt="Dock layout with widgets"> | <img src=".github/assets/desktop-taskbar.webp" alt="Taskbar layout with an aurora wallpaper and widgets"> |

### Pick your style

The first-run setup asks for a look. Colors, bars, icons and sounds change together, and more styles wait in the App Market under Themes.

<p align="center"><img src=".github/assets/hero-pick-your-style.webp" width="80%" alt="The Pick your style step of the first-run setup with four style cards"></p>

| Classic 95 | Glass | Terminal Blue |
|---|---|---|
| <img src=".github/assets/hero-theme-classic95.webp" alt="Classic 95 style: a beige desktop with bevelled buttons"> | <img src=".github/assets/hero-theme-glass.webp" alt="Glass style: a dark desktop with translucent windows"> | <img src=".github/assets/hero-theme-terminalblue.webp" alt="Terminal Blue style: a deep blue desktop with a taskbar"> |

<p align="center"><img src=".github/assets/anim-theme-switch.gif" width="80%" alt="Switching between styles: the colors, the window frames and the wallpaper change at once"></p>

### Redesigned App Market

Discover, Apps, Games, Showcase, Themes and Updates. Full-page app details with a screenshot gallery, and live download speed and MB while an app installs. Installs run in the background, so a slow SD card no longer freezes the desktop.

| Discover | App details | Themes |
|---|---|---|
| <img src=".github/assets/hero-market-discover.webp" alt="App Market, Discover tab with a featured game"> | <img src=".github/assets/hero-market-detail.webp" alt="App Market, details page of the Native SDK Showcase"> | <img src=".github/assets/hero-market-themes.webp" alt="App Market, Themes section with large preview cards"> |

<p align="center"><img src=".github/assets/anim-market-browse.gif" width="80%" alt="Browsing the App Market: Discover, then the Themes section"></p>

### Wow

| | |
|---|---|
| **Native SDK Showcase**<br>A C++ app in a window with its own 3D view, tests and live status. <img src=".github/assets/hero-showcase.webp" alt="The Native SDK Showcase app in a window"> | **Doom engine with Freedoom**<br>Free game data, clean sound, touch and Joy-Con. <img src=".github/assets/hero-doom.webp" alt="Doom engine running with the free Freedoom data"> |
| **GBA at full speed**<br>A free homebrew GBA game (MIT license) at 59.2 fps in the first console test; the first build gave 4-5. <img src=".github/assets/hero-gba.webp" alt="A free homebrew GBA game running in a window"> | **WebGL in the browser**<br>A three.js cube at about 48 fps on the console (on by default; early WebGL 2). <img src=".github/assets/hero-webgl.webp" alt="A spinning WebGL cube in the browser"> |
| **What is new in 1.4**<br>A short tour of the release the first time you open it, and any time from Settings. <img src=".github/assets/whatsnew-1.4.webp" alt="The What's new screen: What's new in 1.4"> | **Official max clocks**<br>On by default, plus an optional overclock behind a warning. <img src=".github/assets/settings-performance.webp" alt="Settings, Performance pane with the official maximum clocks"> |

<p align="center"><img src=".github/assets/anim-doom-play.gif" width="80%" alt="Playing the Doom engine with the free Freedoom data"></p>

### Numbers

Measured on a Switch OLED, first test against the final round (default settings).

| Test | Before | Now |
|---|---|---|
| Native 3D scene | 10 / 15 fps | 59.5 / 59.6 fps |
| OpenGL showcase | 10-16 fps | 51.4 fps default, 59.9 fps tuned |
| GBA emulation (a real game) | 4-5 fps | 59.2 fps, full speed |
| App frame to screen | 15-24 ms | 0.10-0.22 ms |
| Scene loading | ~30 s | 0.58 s |
| Handheld GPU clock, official max | 307 MHz | 460 MHz (benchmark 69.0 to 84.5 fps) |

60 fps is the screen limit, so some tests are "locked at 60".

### For developers & AI assistants

**For developers (source tree — SDK 1.16 & Native SDK 1.4):** SDK 1.16 introduces frame pacing for script apps (`update` returns false when idle, `ui.requestFrame()` wakes them) and full multitouch gesture handling (`touches`, `input.touches()`) across Lua, JavaScript, and Python 3. For native C/C++ apps and ports, Native SDK 1.3 adds sparse VM (`nxn_vm_*`), POSIX fault signal bridging, display interval pacing, SDL3 GPU on Vulkan alongside OpenGL 4.3 (with persistent Vulkan pipeline disk caching), windowed JIT (`native.windowedJit` with dual-mapped W^X memory), and `nxv-native symbolize`. See [SDK](SDK/README.md) and [Building heavy native apps and emulator ports](#building-heavy-native-apps-and-emulator-ports).

Native C and C++ with a frozen ABI v1 (add-only from now on): a module built with the 1.0 kit still loads on the current system. Every new API — including the **NXUI Retained & Semantic UI Engine (`nxui.*` / `nxn_nxui_*`)** and **NexGFX PBR renderer (`g3d.*`)** — arrives across the 4 official primary tracks (**Lua 5.4.7**, **JavaScript ES2023**, **CPython 3.12**, and **Native C/C++**). Smart Creator (`nxv.py create`) and the Port Kit scaffold apps and ports in one command, and `SDK/AI/llms.txt` + `SDK/AI/system-prompt.md` let AI coding assistants build full Nexvyn OS apps with zero hallucination. See [SDK](SDK/README.md).

The SDK guides cover the complete platform: [SDK Reference](SDK/Reference/SDK.md), [Native guide](SDK/Guides/NATIVE_GUIDE.md), [Native kit](SDK/Guides/NATIVE_KIT.md), [Native compat](SDK/Guides/NATIVE_COMPAT.md), [Native kit README](SDK/Languages/c/native-kit/README.md), [SDK versions](SDK/Guides/SDK_VERSIONS.md), and [Browser](SDK/Guides/BROWSER.md).
