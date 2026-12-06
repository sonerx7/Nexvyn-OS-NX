# Xenia (Xbox 360 Emulator)

**Port by sonerx7** — Xbox 360 emulator (`A64 JIT + Vulkan / OpenGL`) ported for **Nexvyn OS** on **Switch**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.xenia` |
| **Version** | `0.5.7` |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Author** | `sonerx7` (upstream: Xenia Canary) |
| **License** | `BSD-3-Clause` |

## What it does

Xenia runs Xbox 360 `.xex` and `.iso` titles inside Nexvyn OS on Switch using the Xenia Canary core with an AArch64 JIT recompiler (`libxenia-cpu-backend-a64`) and Vulkan / OpenGL presentation.

- **Library & Launcher:** Scans `sdmc:/xenia/roms` (and lets you open any `.xex` or `.iso` directly) with cover art support, per-title launch, and live status badges (`A64 JIT`, `VM`, `GL 4.3` / `Vulkan`, `Docked`).
- **Configurable Pipeline:** Performance presets, resolution scaling, GPU backend selection (`Auto`, `Vulkan`, `NullGPU`), FPS cap (`Uncapped`, `30`, `60`), VSync, async shaders, anisotropic filtering, and auto-fullscreen on launch.
- **Native 1.5 Integration:** Uses `grants: ["jit", "fault"]`, `nxn_app_busy`, and `nxn_power_perf_hint` for shader compilation and loading boosts.

## Nexvyn OS 1.4.7 and performance keepalive (0.5.4)

- **SDK alignment:** the manifest targets SDK 1.16 / Native 1.5, matching Nexvyn OS 1.4.7.
- **Best-effort boost:** while a title runs, the app calls `nxn_app_busy` and re-requests `NXN_PERF_LOADING` every 10 seconds. The OS remains authoritative (`perf.loadBoost` / `perf.official`); when it grants the boost, the CPU can stay above the idle clock.
- **Polish:** the Xenia NX version label is v0.5.6, and the double-encoded launcher/store metadata in all eight languages is repaired.
- **Test note:** the public test emulator is still v1.4.4; the 1.4.7 NRO needs the matching emulator build before the Vulkan path can be re-tested. Console validation is still required.

**0.5.5 update:** adds the missing keyboard-map strings in all eight languages and syncs the Xenia NX version label.

## Nexvyn OS 1.4.74 and system allocator (0.5.7)

- **System allocator:** `app.json` now sets `"allocator": "system"` (OS 1.4.71), so the port can request one large contiguous block instead of the per-app heap arena. Older systems ignore the field.
- **1.4.74 verified:** the 1.4.74 standard test emulator booted Nexvyn OS 1.4.74 and launched Yu-Gi-Oh! 5D's; the new `nxn_jit_end_write` offset/len semantics are respected. Real Vulkan presentation remains physical-Switch pending; the 1.4.74 Vulkan test emulator still aborts in its host buffer manager.
- **Verified on 1.4.73:** the 1.4.73 standard test emulator booted Nexvyn OS 1.4.73, Yu-Gi-Oh! 5D's launched, and the shared code arena (`native.jitArena`) was enabled in the test profile.
- **Vulkan test blocker:** the 1.4.73 Vulkan test emulator aborts inside its own host buffer manager with `ErrorOutOfDeviceMemory`; the standard emulator has no guest Vulkan. Direct Vulkan swapchain validation therefore remains hardware-pending.
- **Test emulator exit:** the 1.4.73 standard emulator throws `InvalidMemoryRegionException` while shutting down after the run; the app itself had already returned cleanly.

## Keyboard and formats (0.5.4)

- **Keyboard map (Controls):** WASD moves the left stick, Space/Backspace/J/K map to A/B/X/Y, Q/E to LB/RB, 1/2 to LT/RT, arrow keys to the D-Pad, Enter/Esc to Start/Back. A USB or Bluetooth keyboard works alongside the controller.
- **Formats:** the library accepts `.xex`, `.exe` (XEX), `.iso`, `.zar`, `.xcp`, and extensionless STFS XBLA/XBLIG packages; title and cover are read from STFS.
- **Compatibility:** host-guest stack synchronization is on by default; execution falls back cleanly when a title cannot allocate Vulkan resources.

## Loading and compatibility (0.5.2)

- **Visible loading screen:** launching a title now shows an animated progress bar with "Preparing Xbox 360 title..." and "Compiling A64 JIT and initializing Vulkan..." instead of a frozen launcher.
- **STFS library:** extensionless XBLA/XBLIG packages are detected from their STFS header, with title and cover art read from the package. Yu-Gi-Oh! 5D's Decade Duels (XBLA) and Avatar Trivia Party (XBLIG) were verified to launch.
- **Compatibility:** host-guest stack synchronization is enabled by default for titles that rely on longjmp/stack-heavy code (ioquake360 and similar).
- **Compact-VM Vulkan:** the shared-memory buffer is sized to the mapped guest window and can use host-visible memory when the device-local heap is small, avoiding the black-screen out-of-memory path.

## Performance notes (0.5.4)

- **True -O3 core:** the emulator core is now compiled with `-O3 -mcpu=cortex-a57+crc+crypto` (a trailing `-O2` used to override it silently); frame pointers are omitted in the hot core and worker threads request `THROUGHPUT` scheduling.
- **Max FPS preset:** 270p output, audio off, and a 96/192 MB texture cache for the highest possible frame rate. Balanced/Quality presets keep higher resolution and audio.
- **Measured (Vulkan emulator test):** Anarch360 cold start 77.4 s to 71.1 s (~8%), steady-state 27 to 28 FPS. Retail Xbox 360 titles remain CPU-bound on Tegra X1; the bundled 2D/3D demos run at ~27-34 FPS.

## Setup and supported data

- **Embedded HLE BIOS:** Xbox 360 kernel/flash HLE modules (`xboxkrnl.exe`, `xam.xex`) are built in (`data/bios/xbox360_hle_bios.json`); no external BIOS dump is required.
- **Included Starter Games (Deletable):** Two verified open-source Xbox 360 titles (`anarch360.xex` 3D FPS and `neonbreak2d.xex` 2D arcade) are seeded to `sdmc:/xenia/roms/` on first launch. Press and hold any Library card (`0.75s`) or press **Delete ROM** in the details pane to permanently remove any game from disk, or restore them from **Settings -> Maintenance**.
- Place your own `.xex`, `.iso`, `.zar`, or XBLA/XBLIG files in `sdmc:/xenia/roms/` (or pick any file via **Open ROM**).

## Controls and display modes

- **Navigation & Gameplay:** Full Joy-Con, Pro Controller, and touch support.
- **Fullscreen / Menu:** Launches into fullscreen game view automatically (configurable in **Settings**). Press **`L + R + Minus`** (or tap **Menu**) to return to the launcher window.

## Version, requirements and known issues

- Requires **Nexvyn OS 1.4.4+** (`Native SDK 1.5`); **1.4.73+ recommended** for the system allocator and shared JIT arena.
- **Known limits (0.5.7):** Retail Xbox 360 titles are demanding on Tegra X1; physical Switch profiling and direct Vulkan swapchain validation remain in progress. Under emulator environments without full physical-memory VM backend, large contiguous guest allocations may be capped.

## Licenses and credits

- **Upstream:** [Xenia Canary](https://github.com/xenia-canary/xenia-canary) (BSD-3-Clause). See `source/LICENSE` and `source/NOTICE.md`.
- **Nexvyn OS Switch Port:** Ported and packaged by **sonerx7**.
