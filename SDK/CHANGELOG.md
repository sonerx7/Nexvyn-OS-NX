# SDK changelog

SDK-facing changes since Nexvyn OS 1.3.0, newest first. Taken from the release notes of each Nexvyn OS version and,
where marked, from the headers and tools in this folder. Browser, App Market and desktop changes that do not touch
the app SDK are left out; see the release notes for them. Current numbers: Nexvyn OS **1.5.1**, SDK **1.16**,
Native SDK **1.5**, native ABI **v1** (`VERSION.json`). Older SDK history: [Guides/SDK_VERSIONS.md](Guides/SDK_VERSIONS.md).

## 1.5.4 (Native SDK 1.5, candidate)

Host tests and OS build passed; nothing ran on a console yet. All additions are add-only on ABI v1 (capability bits 46 to 49, and bits 64 and 65 in the new `features2`); a module that imports a new function directly needs Nexvyn OS 1.5.4, so check the bit and keep `minNative` as before.

- GL frame pacing (`native.framePacingAuto`, on by default): a GL app whose work per frame does not fit in the display slot runs one frame ahead instead of waiting for the desktop each swap, so it no longer falls to 30 or 20 fps. Nothing to change in the app.
- Vulkan: zero-copy present is checked against a read-back copy before it is used (`native.vkZeroCopyVerify`); an app may open a GL display after its Vulkan device is gone (`native.vkGlAfterVulkan`). See `Guides/NATIVE_GRAPHICS.md`.
- Compat `sysconf(_SC_NPROCESSORS_ONLN)` reports the cores app threads may use (3, or 2 with the `app` worker setting) instead of the process mask's 4; rebuild against the 1.5.4 compat layer.
- `nxn_cpu_worker_mask` and `nxn_thread_set_affinity` (`nxn_sys.h`, `NXN_CAP_THREAD_AFFINITY` bit 46): place any app thread on cores 1 and 2; `NULL` is the calling thread, so pthreads and `std::thread` threads can place themselves. A mask with core 0 or 3 returns `NXN_ERR_DENIED`.
- `nxn_thread_set_priority` and `nxn_thread_class` (`NXN_CAP_THREAD_CLASS` bit 47): worker (0x3B, time-sliced), app (0x2E), audio (0x2D); `nxn_thread_params` gets `class_given` / `thread_class` at its end.
- Compat layer (rebuild to get it): `cpu_set_t`, `CPU_*`, `pthread_setaffinity_np`, `pthread_getaffinity_np`, `sched_setaffinity`, `sched_getaffinity` map to the calls above (weak imports: `ENOSYS` on an older system).
- `nxn_power_perf_hint(NXN_PERF_CPU_HEAVY)` (`NXN_CAP_PERF_CPU_HEAVY` bit 48, real hardware only): the official CPU-heavy configuration (CPU 1224 MHz; GPU 691.2 docked / 230.4 handheld) while the app is focused. No overclock, no consent.
- `nxn_window_get_mode` (`nxn_window.h`, `NXN_CAP_WINDOW_MODE_GET` bit 49): the window's mode and content size. The OS already reopens each window in its last mode.
- `NXN_DIR_DOCUMENTS` (`nxn_fs.h`, `NXN_CAP2_DOCUMENTS` bit 67, `NXN_QUERY_DOCUMENTS`): your own visible folder `Documents/<app name>` for files the user makes (exports, screenshots, projects). `nxn_save_path` of an app that is new on 1.5.4 returns `Saved Games/<app name>` instead of the hidden data folder; an app that already had data keeps its old path (decided once, never moved). Settings stay in `NXN_DIR_DATA`. The folder name is the manifest's default name and never follows the language. Clear data and uninstall keep both folders. On an older system `NXN_DIR_DOCUMENTS` answers `NXN_ERR_INVALID`: query the capability, else use `NXN_DIR_DATA`.
- Open, launch and receive files (`NXN_QUERY_APP_OPEN`, capability bit 65, `NXN_CAP2_APP_OPEN`): a windowed app's `app.json` `"fileTypes"` now count (Files and Open With offer the app); the file's path arrives as `argv[1]` and through `nxn_launch_arg_get`, and a file opened while the app runs as `NXN_EVENT_OPEN`. `nxn_app_launch(id, arg)` opens another app, `nxn_os_open(path_or_url)` opens a path, an `nxv://` link or an http(s) URL (the Browser) with the system; private paths return `NXN_ERR_DENIED`, texts are at most `NXN_LAUNCH_ARG_MAX` (1024) bytes. The three are kit functions over weak imports: `NXN_ERR_UNSUPPORTED` on an older OS, so no `minNative` change is needed. Rebuild against the 1.5.4 kit to get them.
- `nxn_trace_begin`, `nxn_trace_end`, `nxn_counter_set` (`nxn_sys.h`, `NXN_CAP2_TRACE` bit 66): named timing spans and counters of your own code, shown as rows in the performance overlay and in the app log with `native.threadStats`. Setting `native.trace` (default on) turns them off.
- Capability space v2: `nxn_caps` gets `features2` at its end (48 bytes; capability bits 64-127, `NXN_CAP2_*`) for the capabilities after bit 63. Test any capability by name with `nxn_capability_query(NXN_QUERY_...)` or the new `nxn_caps_has(&caps, NXN_QUERY_...)`; `NXN_QUERY_CAP_BIT(n)` reaches a raw bit. `NXN_CAP2_CAPS_V2` (bit 64) says the system fills `features2`; an older system leaves it 0, and an app built with the 40-byte struct is unaffected.
- Crash reports: the kind comes from the ESR class (a trapped `cntvct_el0` read says "trapped system register access: CNTVCT_EL0"), and addresses in the app's `.nxvlib` libraries and JIT buffers read `lib:<file>+0x...` / `jit#<n>+0x...`. Read time with `cntpct_el0` / `armGetSystemTick`, never `cntvct_el0`.

## 1.5.3 (Native SDK 1.5, published 2026-12-09)

Host tests and OS build passed; nothing ran on a console yet. No ABI change.

- Allocation in a windowed app on the per-app heap no longer takes the OS-wide RAM admission lock unless the heap must grow (`malloc`, `calloc`, `memalign`); no rebuild needed.
- Measurement: app logs get `clocks now:` / `clocks at the end:` lines (CPU / GPU / MEM MHz and clock kind) and, by default, a close summary with thread priority, core and mask; setting `native.closeSummary` (default on) turns them off.
Speed only; no new symbol, no ABI change, ABI v1 stays add-only. Rebuild an app to get the library changes. Not measured on a console.
- `nxn_fs_read` and the `nxn_file_write*` helpers move big blocks with `read()` / `write()` requests of up to 1 MiB instead of 1 KiB stdio refills (the C library gives every `FILE` a 1 KiB buffer on the console, so one file-system request per KiB). Results, names, atomic temp-then-rename and error codes are the same.
- Compat layer: `fopen` of a regular file in a full-screen app now sets a 64 KiB stdio buffer (read, `+`) or 32 KiB (`w`, `a`). A windowed app already got this from Nexvyn OS. `setvbuf` called by the app afterwards still wins.
- Nexvyn OS side (no app change needed): a windowed app opening a file for write or append gets a 32 KiB buffer (was 1 KiB); `.nxvapp` install is faster (see the release notes).

## 1.5.1 (Native SDK 1.5, published 2026-12-08)

Host tests, OS build and emulator runs passed; nothing ran on a console yet. All additions are add-only on ABI v1.

- `pthread_detach` works (`std::thread::detach()` no longer ends the app); `PTHREAD_CREATE_DETACHED` is honoured. 256 threads per app at the same time instead of 64 over the app's life.
- `app.json` `"threadStackKiB"` (128 to 8192): stack of pthreads that ask for no size.
- `svcSetThreadPriority` from an app is clamped to 0x2D-0x3F (logged once).
- New host imports: `pthread_setname_np`, `posix_memalign`, `getline`, `getdelim` (the last two grow the buffer with the app's allocator).
- `nxn_power_thermal_get` (`nxn_sys.h`, `NXN_CAP_POWER_THERMAL` bit 45, real hardware only): read-only clocks, temperatures, load, clock kind, thermal steps, dock state. An emulator returns `NXN_ERR_UNSUPPORTED`.
- Memory of an app that ends, crashes or is stopped goes back on the system heap too (`"allocator": "system"`, `minNative` before 1.1).
- Compat layer (rebuild to get it): `getrlimit(RLIMIT_STACK)` reports the thread's real stack, `CLOCK_THREAD_CPUTIME_ID` the thread's CPU time, an unenforceable `mprotect` on a heap mapping logs once.
- Measurement: `perf.overlay` over full-screen apps, a `start:` line in every app log, `native.threadStats` per-thread tables, setting `native.workerAffinity` (`free` default, `app`, `pinned`).

## 1.5.0 (Native SDK 1.5)

- Faster file reads for windowed ports without a rebuild (1 MiB bounce buffer for reads into guest memory, 64 KiB stdio buffer); the compat `pread` gain needs a rebuild.
- The shared JIT code arena is on by default (`{"native":{"jitArena":false}}` turns it off); per-app JIT budget 512 MiB (`native.jitMaxMB`).
- Worker threads that ask for the default core run on the free app core (`native.workerCore`, `0` restores core 0).
- The heap of an app closed by pausing its threads comes back (`native.reclaimPausedHeap`, default on), then its VM regions.
- Documentation: every script function and native symbol listed with an example (`SCRIPT_API_COVERAGE.md`, `NATIVE_API_COVERAGE.md`), new guides `PORT_UI_KIT.md` and `SYSTEM_CAPABILITIES.md`, rewritten recipes. Native SDK 1.5, SDK 1.16 and ABI v1 unchanged.

## Tools update after 1.4.4 (2026-12-02)

- **Test environment:** all emulator tests now run in one folder, `_test_env/` (`SDK/Tools/nxvtest/testenv.py`, also reachable as `nxvtest.py env ...`). It holds the standard and the Vulkan-compatible emulator, every SD card, the NRO under test and the evidence; nothing else on the PC is used. Setup downloads the emulator builds (sha256 checked) after the user agrees; keys and firmware are copied once from a data folder you name and are never part of a download.
- **Parallel runs:** every run takes its own emulator slot (own data, SD card and lock), so several runs at once never collide. Emulators start minimized without taking the focus.
- **Latest release only:** `nxvtest.py` refuses an NRO that is not the latest release (`testenv.py nro --update`); `--allow-old` is for a test of the update path.
- **Review the screenshots:** after a run the tool lists the key screenshots; open them and describe the final screen in your report (`testenv.py shots`).
- **Versions and store screenshots:** `SDK/Tools/nxv/app_version_check.py` checks that `store.json`, `app.json` and the package carry the same, higher version. Store screenshots default to handheld mode with a full-screen app window (`"shotMode"` in `store.json` overrides).

## 1.4.4 (Native SDK 1.5)

- JIT (`NXN_CAP_JIT`), the app fault handler (`NXN_CAP_FAULT_HANDLER`, `NXN_VM_AUTO_COMMIT`, write-watch) and guard pages (`NXN_CAP_GUARD_PAGES`) are on by default: the settings `native.windowedJit`, `native.windowedFaultHandler` and `native.windowedGuardPages` default to on, and `false` still turns a path off. `"grants"` in `app.json` still requires the matching entry. Keep checking capability bits and keep a fallback. No API or ABI change.

## 1.4.3 (Native SDK 1.5)

Host tests, OS build, and emulator update (from 1.4.2) and fresh-install tests passed; nothing ran on a console yet (console-pending):

- `nxn_app_busy(uint32_t seconds)` (`nxn_app.h`, capability `NXN_CAP_APP_BUSY` bit 44): marks the app as doing heavy
  work (such as shader compilation or loading) and suppresses the not-responding dialog until the deadline. Clamped to
  `1..600` s; repeated calls extend the deadline, never beyond 600 s from now. A stand-alone `.nro` returns
  `NXN_ERR_UNSUPPORTED`.
- `nxn_power_perf_hint(nxn_perf_hint)` (`nxn_power.h`: `NXN_PERF_NORMAL`, `NXN_PERF_LOADING`): requests only the
  existing official CPU loading boost for at most 20 s (with a 60 s cooldown after a hint-only boost ends). User
  settings `perf.loadBoost` and `perf.official` remain master switches; a stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- `app.json` `"grants": ["jit", "fault"]`: gates `NXN_CAP_JIT` (`native.windowedJit`) and `NXN_CAP_FAULT_HANDLER`
  (`native.windowedFaultHandler`). Global settings remain master switches; manifests without `"grants"` behave as before,
  and unknown grant names are logged and ignored.
- Once-per-app GL extension log line at windowed GL context creation, including `GL_ARB_get_program_binary` presence
  (shader caches belong in the app's data folder).
- All-thread hang reports: not-responding episodes write one hang report listing every registered thread (`PC`, `SP`,
  frame-pointer call stack), skipped if a crash report is already in progress.
- Port guidance: statically link libraries into `.nxvmod` and sub-allocate 1–2 large JIT buffers (`KCodeMemory` is
  capped at 10 system-wide objects); use a pure Vulkan launcher window (`<nexvyn/nxn_imgui_vk.h>`) when Vulkan is needed
  (Vulkan proc resolution is refused while a GL window is open).

## 1.4.2 (Native SDK 1.4)

Verification status per item: **emulator-verified** means it ran in an emulator;
**console-pending** means it has not run on a console. Emulator results are not console results.

- `NXN_VM_AUTO_COMMIT` (`nxn_vm_reserve` flag, capability `NXN_CAP_VM_AUTO_COMMIT`, query `NXN_QUERY_VM_AUTO_COMMIT`):
  the OS commits pages on first touch for apps that set `native.windowedFaultHandler`. Without that manifest key, or on
  backend H, the call returns `NXN_ERR_UNSUPPORTED`. A refused commit logs `vm auto-commit refused:` with `budget`,
  `kernel` or `busy`, then takes the normal crash path. Console-pending.
- `nxn_vm_query(lo, hi, out, max, count)`: lists free and used address ranges with permissions, clipped to `[lo, hi)`.
  More ranges than `max` returns `NXN_ERR_LIMIT` with the first `max` written. Console-pending.
- `nxn_jit_create_near(bytes, anchor, max_distance, out)`: a JIT buffer whose executable view lies within
  `max_distance` (at most 128 MiB) of `anchor`, so direct branches reach. Emulator-verified (near JIT row, A4).
  Console-pending.
- `nxn_fault` v2: `abort_kind`, `trap`, `trap_imm`, `fpcr`, `fpsr` and `v[32]` (q0 to q31), restored on resume. Present
  when the handler's `size` covers the 1.4 struct. Console-pending.
- `BRK` and `UDF` traps reach the app fault handler as `NXN_FAULT_TRAP` for apps with `targetNative` 1.4 or later.
  Older apps keep the crash path. Console-pending.
- POSIX `mmap` route on backend A (`NEXVYN_VM_MMAP=1`): anonymous private `MAP_NORESERVE` mappings use auto-commit
  when the page-commit route is refused. On A, protection is advisory and a read-only request fails with `ENOTSUP`.
  Console-pending.
- Register `x17` is preserved across VM faults, including write-watch faults. Resumes from the app handler still
  clobber `x17`. Console-pending.
- New [App quality standard](Guides/APP_QUALITY_STANDARD.md): MUST/SHOULD rules for the first screen, controls,
  handheld and docked, locales, performance, "never fake", screenshot review, known issues and store listing.
  Documentation only.

## 1.4.1 (Native SDK 1.3)

- Sparse virtual memory (`nxn_vm.h`: `nxn_vm_reserve`, `nxn_vm_get`, `nxn_vm_commit`, `nxn_vm_decommit`,
  `nxn_vm_protect`, `nxn_vm_release`) across backends P, A and H, plus 4 KiB write-watch (`nxn_vm_watch`,
  `nxn_vm_watch_collect`) and race-free `nxn_vm_write`, and opt-in `NEXVYN_VM_MMAP=1`.
- POSIX fault signals bridge: `sigaction` with `SA_SIGINFO` for `SIGSEGV`/`SIGBUS` routes AArch64 data aborts onto
  `nxn_fault_handler_set` when `native.windowedFaultHandler` is enabled.
- Display pacing: `nxn_display_set_interval` (1 or 2 vsyncs) and `nxn_display_last_present_ns` (monotonic CPU handoff timestamp).
- CPU info & main stack: `nxn_cpu_info_get` (`nxn_cpu.h`) and `app.json` `"mainStackKiB"` (`256`–`8192` KiB, default `512`).
- Per-pad motion, sticks & HD rumble: `nxn_input_pad_motion`, `nxn_input_pad_sticks`, `nxn_rumble_pad` (pads `0`–`7`).
- Audio stats, thread CPU & stream cancel: `nxn_audio_stats_get`, `nxn_thread_cpu_ns`, `nxn_stream_cancel`.
- POSIX & kit additions: `utime`/`utimes`/`futimens`/`utimensat`, 64-bit `pread`/`pwrite`/`pread64`/`pwrite64`/`lseek64`,
  `readdir` `d_type`, minimal IPv4 `getifaddrs`/`freeifaddrs`, `sdl3-nexvyn` Vulkan WSI (`SDL_CreateGPUDevice`), and
  crash symbolization (`nxv_native symbolize`). Console-tested (2026-11-27) except `nxn_vm_watch` and 150 MB module.

## 1.4.0 (SDK 1.16)

- Script frame pacing: `update` returning `false` lets a Lua, JavaScript or Python 3 (`"python3"`) app idle; input, a timer or
  `ui.requestFrame()` wakes it. Other return values behave as before.
- Script multitouch: `input.touches()` returns every finger as `{id, x, y, phase}`; touch events carry `e.touches`.
  Scripts that use these carry `"minSdk": "1.16"`.
- Python 3 apps start on a background thread while the window shows "Loading"; the desktop no longer freezes.
- A faulty script app is stopped alone: a broken theme, menu or callback, or a runaway Lua pattern, no longer takes
  the system down.
- On-screen performance panel (Ctrl+Alt+P, or L+R+ZL+ZR): frame time and phases, skipped frames, RAM, GPU lock time.
- `"fullscreenPause": true` in `app.json` (native apps and ports): frees the compositor's memory while fullscreen.

## 1.3.28

- Behavior of the host: an idle focused window is no longer redrawn every frame; it redraws when focus, text input
  or the pointer changes.

## 1.3.26

- System dialogs take gamepad input ahead of a native game's captured controller. Native input pauses while a shell
  modal is open, and held confirmation buttons cannot click through when focus returns.

## 1.3.25

- Graphics: models whose textures sit in a shared folder (`../tex/`) load with their textures; 2x multisampling no
  longer draws only the left half of the picture in the emulator.
- Game Engine content packs: manifest generation 2 records how parts belong together; older packs still load.

## 1.3.24

- The public SDK has a current starting guide, product and design identity standards, a gamepad / touch / multitouch
  contract, and port / launcher and production-quality guides.
- New apps, games, ports and launchers must support English, Turkish, German, Spanish, French, Japanese, Korean and
  Chinese. The authoring checker rejects missing dictionaries, incomplete or empty keys, duplicate keys and changed
  format tokens. Existing installed apps remain compatible.
- Script and native utility starters include eight-language resources. The exported native creator, build and
  package workflow works without private test tooling. SDK Markdown is English.
- Applications open directly: the extra "not sandboxed" launch modal for native modules and compatibility runtimes
  is gone. Package validation, installation review and permissions remain. Native code still shares the host process.
- General SDK remains 1.15, Native SDK 1.2, native ABI v1.

## 1.3.21 (SDK 1.15)

- 3D collision `phys`: static meshes, boxes, raycasts, sphere and capsule sweeps, a walking character controller
  (slopes, stairs, jumping), trigger volumes. Same names in Lua, JavaScript, Python (`"python3"`) and C; native apps
  get `nxn_phys_*` (`nxn_phys.h`, `NXN_CAP_PHYS`).
- Navigation `nav`: bake a walkable grid from the collision world in the background, find paths, move agents that
  re-plan. Same names in the same languages; native `nxn_nav_*` (`nxn_nav.h`, `NXN_CAP_NAV`).
- Scripts that use them carry `"minSdk": "1.15"`.

## 1.3.20

- Graphics: compressed textures (ETC2 and EAC, KTX files) cut texture memory to about a third in the test scenes;
  models and 2D images that use PNG or JPG are unchanged.

## 1.3.19

- Native C/C++ UI kit: `nxn_os_frame_begin` sets scale, fonts and spacing in one place, so native apps look like Lua,
  JavaScript and Python apps at every size. The design checker flags raw widgets, fixed pixel sizes and font scaling.
- Nexvyn Studio: a project wizard picks the language, one-key Check (manifest, languages, design rules, script
  syntax), Install and Run, and Publish builds an App Market submission package.

## 1.3.18 (SDK 1.14)

- SDK 1.14: `fs.readBytes` in Lua and C, `fs.unzip` and `sys.games` in C, `nxui.feedPointer` in JavaScript and
  Python; all four languages expose the same API. No native ABI change. Scripts that use them carry `"minSdk": "1.14"`.
- Native platform: streaming of large files through a shared block cache (`nxn_stream_*`, `NXN_CAP_STREAM`). (The
  release also reworked OS-internal JIT code memory and the event loop; those are not app API.)
- Input: relative mouse for first-person games and up to 8 controllers (`input.relativeMouse`, `mouseDelta`,
  `padCount`, `padDown`; `nxn_input_*`).
- Live language change: running apps get a `language_changed` event (Lua, JavaScript, Python, C and native).
- Runtimes and Frameworks: a Settings pane lists built-in engines and installed runtime packages (safe mode, remove,
  roll back, retry). Runtime providers can draw (Provider ABI 1.1); the provider loader stays off by default.
- One design language: native apps use the same OS components and sizes as script apps (`nxn_os_ui.h`); a design
  checker is part of the release gate.
- Security: HTTPS certificate verification is on for every connection; a failed verification is an error and is never
  retried without verification.

## 1.3.10

- Porting and maximum input support (`sdl2-nexvyn` and `<nexvyn/nxn_port_input.h>`): 16-finger multi-touch, pinch to
  zoom, two-finger tap right-click, two-finger pan scroll, long-press right-click, `nxn_rumble` haptics, and
  RTS / CRPG / FPS input profiles for ported games.
- SDK CLI: the `"native"` runtime and Store category checks in `SDK/Tools/nxv/nxv.py`; `nxn_port_input.h` is excluded
  from the ABI check (header-only); the end-to-end `AI/GEMINI_WORKFLOW.md` guide.
- Store packages moved to `targetSdk` 1.13, explicit `runtime` declarations, and `"minNative": "1.2"` /
  `"targetNative": "1.2"` for native ports and emulators.

## 1.3.9 (unified runtimes and NXUI, final)

- Four primary runtimes: Lua 5.4.7 (generational GC), JavaScript ES2023 (QuickJS-ng 0.17.0, bytecode cache),
  Python 3.12 (CPython 3.12.16; `"runtime": "python3"`), and native C/C++ (`.nxvmod`, frozen ABI v1, Native SDK 1.2:
  `nxn_window_set_*`, `nxn_power_get`, `nxn_dialog`, and `nxn_nxui_*`).
- NXUI Retained and Semantic UI Engine (`nxui.*`, `nxn_nxui_*`): `table`, `virtuallist`, `canvasBegin` / `canvasEnd`,
  `dialog`, controller spatial focus (`moveFocus`, `activateFocused`).
- All SDK and AI documents are English `.md`; `AI/system-prompt.md` and `AI/llms.txt` carry verified starter templates
  and a zero-hallucination checklist.

## 1.3.8 (unified runtimes and NXUI, beta)

- First release of the four primary runtimes and NXUI listed under 1.3.9; NXUI design standards (spatial focus, 44 px
  minimum touch targets, responsive layout across four viewports).

## 1.3.1

- Developer kit: the guide and the AI rules explain how to avoid duplicate widget IDs in Dear ImGui apps.

## 1.3.0 (Native SDK 1.2)

- Window control: `nxn_window_set_title`, `nxn_window_set_mode`, `nxn_window_set_modified` (`nxn_window.h`, `NXN_CAP_WINDOW_CTL`).
- Power & network state: `nxn_power_get`, `NXN_EVENT_POWER` (`nxn_power.h`, `NXN_CAP_POWER_STATE`).
- OS dialogs & keyboard request: `nxn_dialog`, `nxn_prompt` (`nxn_dialog.h`, `NXN_CAP_DIALOG`), `nxn_input_text_request` (`NXN_CAP_TEXT_REQUEST`).
- Trust & loading: native windows no longer prompt on every launch; `loadingHint` also applies to native windows.

## Also in this kit (from headers and tools)

Read from the headers and tools in this folder, not from release notes; check capability bits at run time.

- Native: `nxn_capability_query` (`nxn_caps.h`, header-only, no `minNative` bump), `nxn_memory_budget_get` /
  `nxn_memory_budget_request` (`NXN_CAP_MEMORY_BUDGET`), `nxn_thread_hint_request` (worker core and priority hint).
- Vulkan: `nxn_vk.h` (`nxn_vk_available()`), `NXN_CAP_VULKAN`, `NXN_GFX_API_VULKAN`, the `vulkan` manifest
  flag, the `vulkan` template and the `hello_vk` / `vk_canary` examples. Nexvyn OS 1.4.0 turns Vulkan on by default when the driver check at start passes;
  check `NXN_CAP_VULKAN` at run time and fall back to GL. See `AI_GUIDE.md` section 10.4.
- `nxv_native symbolize` (crash report to function and line), `nxv_native check-design`, `nxv_native shader`.
