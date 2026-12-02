# Xenia (Xbox 360 Emulator)

**Port by sonerx7** — Xbox 360 emulator (`A64 JIT + Vulkan / OpenGL`) ported for **Nexvyn OS** on **Switch**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.xenia` |
| **Version** | `0.2.1` |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Author** | `sonerx7` (upstream: Xenia Canary) |
| **License** | `BSD-3-Clause` |

## What it does

Xenia runs Xbox 360 `.xex` and `.iso` titles inside Nexvyn OS on Switch using the Xenia Canary core with an AArch64 JIT recompiler (`libxenia-cpu-backend-a64`) and Vulkan / OpenGL presentation.

- **Library & Launcher:** Scans `sdmc:/xenia/roms` (and lets you open any `.xex` or `.iso` directly) with cover art support, per-title launch, and live status badges (`A64 JIT`, `VM`, `GL 4.3` / `Vulkan`, `Docked`).
- **Configurable Pipeline:** Performance presets, resolution scaling, GPU backend selection (`Auto`, `Vulkan`, `NullGPU`), FPS cap (`Uncapped`, `30`, `60`), VSync, async shaders, anisotropic filtering, and auto-fullscreen on launch.
- **Native 1.5 Integration:** Uses `grants: ["jit", "fault"]`, `nxn_app_busy`, and `nxn_power_perf_hint` for shader compilation and loading boosts.

## Setup and supported data

- Place your own legally dumped `.xex` or `.iso` files in `sdmc:/xenia/roms/` (or pick a file via **Open ROM**).
- No commercial games, BIOS, or copyrighted system files are included.

## Controls and display modes

- **Navigation & Gameplay:** Full Joy-Con, Pro Controller, and touch support.
- **Fullscreen / Menu:** Launches into fullscreen game view automatically (configurable in **Settings**). Press **`L + R + Minus`** (or tap **Menu**) to return to the launcher window.

## Version, requirements and known issues

- Requires **Nexvyn OS 1.4.3+** (`Native SDK 1.5`) with JIT and fault-handler support enabled.
- **Known limits (0.1.0):** Retail Xbox 360 titles are demanding on Tegra X1; physical Switch profiling and direct Vulkan swapchain validation remain in progress. Under emulator environments without full physical-memory VM backend, large contiguous guest allocations may be capped.

## Licenses and credits

- **Upstream:** [Xenia Canary](https://github.com/xenia-canary/xenia-canary) (BSD-3-Clause). See `source/LICENSE` and `source/NOTICE.md`.
- **Nexvyn OS Switch Port:** Ported and packaged by **sonerx7**.
