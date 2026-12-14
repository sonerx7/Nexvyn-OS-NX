# rpcs3 (Playstation 3 Emulator)

**Ported for Switch by [sonerx7](https://github.com/sonerx7)** — Experimental PlayStation 3 emulator (**Beta**, `PPU + SPU LLVM JIT + dual-mapped OS JIT`) for **Switch** running **Nexvyn OS**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.rpcs3` |
| **Version** | `0.8.0` (Beta) |
| **Platform** | Switch (Nexvyn OS 1.5.1+) |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Ported by** | [sonerx7](https://github.com/sonerx7) (`https://github.com/sonerx7`) · upstream: RPCS3-Libretro |
| **License** | `GPL-2.0-only` |

## What it does

RPCS3 (Beta) runs the RPCS3-Libretro core inside Nexvyn OS on Switch using dual-mapped RW/RX JIT memory (`nxn_jit_create`) and a cross-compiled AArch64 LLVM backend for both Cell PPU and SPU recompilation.

- **Native Launcher:** Manage your PS3 game library (`Library`, `Settings`, `Controls`, `System`, `Help` tabs) in 8 live languages, inspect CPU/battery/firmware diagnostics, and launch discs/packages with controller or touch input.
- **Native 1.5 Integration:** Built for Nexvyn OS 1.4.4+ with `grants: ["jit", "fault"]`, `mainStackKiB: 4096`, `nxn_power_perf_hint` CPU boost during loads/compilation, `NXN_DISPLAY_NO_VSYNC` unpaced RSX swap, `nxn_cpu_info_get` & `nxn_power_get` diagnostics, and `nxn_app_busy` heartbeat support.
- **PPU + SPU LLVM Active:** AArch64 LLVM is statically linked for both PPU and SPU code generation (with persistent `.obj.gz` module caching, 48 KB / 384-function module chunking and an optional PPU Interpreter toggle in Settings).
- **0.8.0:** faster file reading (a large read cache with read-ahead for game files, disc images and packages; installs write in big blocks without a disk sync per file; firmware unpacks on 2 threads; AES decryption on the CPU's crypto instructions); opens .iso, .pkg, .pup, .self, .elf, .bin, .rap and .edat from Files; built for Nexvyn OS 1.5.4 (worker-class threads, counters for fps, PPU/SPU load and disk speed).
- **0.7.7:** rebuilt for Nexvyn OS 1.5.3 with faster reads of big files (packages, firmware); texts no longer mention other brands.
- **0.7.6:** the PS3 firmware (PUP) installs at once with progress, no restart, and a failure shows its reason with Try again (a PUP left queued by 0.7.5 installs at the next start); a "Firmware needed" card tops the Library, System has a Firmware card (version, Install / Update, Remove) and the menu bar has Game > Install Firmware...; the display thread sleeps instead of spinning while RSX waits; a 5 s perf line and a `ppu cache hit N/M` line in the app log; optional DualShock 3 touch controls (off by default); abseil reads `cntpct_el0` on Switch. Expect boot and menus at best on this hardware; a game's first start compiles for minutes.
- **0.7.5:** fixes the cause of the console crash at every game start (the core read the `cntvct_el0` timer, which Nexvyn OS does not let apps read; it now reads `cntpct_el0`); a core-init error returns to the library with the reason; the app reopens in the window mode you left it in; Add game shows only files the core can start (`.pkg .iso .elf .self .bin .sfo .sfb`), the firmware picker only `.pup`.
- **0.7.4 UI:** games start behind a loading screen with real stages (PPU/SPU compile counts, time left, Cancel); Stop during the compile returns to the library at once; windowed start, stable default profile, Settings > Reset to Defaults, a button mapping screen with press-to-assign and conflict warning (also in the in-game menu, L3+R3), and a tidier details panel.
- **Stability (0.6.1):** Fixed the game-start crash (display-rate init), made PKG auto-start one-shot, forced on-demand PPU compilation on Switch, and added a clear firmware preflight instead of aborting disc images; `PS3UPDAT.PUP` on the SD card is copied automatically.
- **0.6.8 / OS 1.4.74:** 1.4.74 shared-JIT-arena fallback, near-JIT independent RX mappings with guard pages, arena return/concurrency lock; the bundled Hexahedron reached a **guest flip at RSX 16.0 FPS (1280x720)** on the 1.4.74 standard test env. Playable guest and Vulkan RSX remain open.
- **0.6.7 / OS 1.4.73:** uses `allocator: system` for the 1.5 GB RPCS3 heap; `native.jitArena` (opt-in in Nexvyn OS 1.4.72+ settings) shares the JIT code arena and 1.4.73 fixes its carved-buffer views; the fixed 1.4.73 test environment boots without the earlier missing-font crash.
- **OS 1.4.7 / Busy API (0.6.6):** `nxn_app_busy` keeps the OS from showing the not-responding dialog during firmware installation and PPU compilation; the VBlank list/guest frame rate (120 Hz VBlank for listed 30 fps games, 60 fps output), frontend frame pacing, progress overlay, RSX skip counters and an editable `vblank_unlock.txt` are included.
- **3x FPS Target:** A new **FPS Target (VBlank)** setting selects 60/120/180 Hz, and the **3x Turbo (180 FPS target)** profile combines a 180 Hz VBlank with quarter-resolution RSX, an uncapped frame limit, relaxed ZCULL and inaccurate SPU XFloat. The host paces RSX flips at the selected target and the FPS overlay shows live/target FPS.
- **Sparse VM:** The 484 MiB guest address space is reserved in windows through `nxn_vm_reserve` (6 active windows), cutting VM RAM from 484 MB to about 1 MB.
- **Bundled demos:** Three removable open-source PS3 homebrew demos (Hexahedron3D 3D, SpinPong2D, BasicWater3D) are seeded on first launch; hold a Library card (touch/mouse or Y) to delete a game, and restore them from System.

## Beta status and known limits

- This is a **Beta / experimental** release.
- **First-boot LLVM compilation:** First launch of a PS3 title compiles PPU and SPU modules into persistent `.obj.gz` caches on storage; subsequent boots reuse the compiled cache. Modules are compiled in 48 KB / 384-function chunks so the compiler thread no longer starves under load.
- Commercial PS3 titles remain demanding on Switch hardware — performance and compatibility vary per title.
- Requires **Nexvyn OS 1.5.1+** (`Native SDK 1.5`, `minOs` `1.5.1`).

## Setup and supported data

- Install official PlayStation 3 firmware (`PS3UPDAT.PUP`) and provide your own legally dumped PS3 titles or homebrew.
- Three open-source PS3 homebrew demos (Hexahedron3D, SpinPong2D, BasicWater3D) are bundled; no commercial games, firmware, or copyrighted system files are included.

## Licenses and credits

- **Upstream:** [WizzardSK/rpcs3-libretro](https://github.com/WizzardSK/rpcs3-libretro) (GNU GPL-2.0). See `LICENSE` and `NOTICE.md` inside the package.
- **Bundled demos:** Hexahedron3D (MIT), SpinPong2D ([apanloco/SpinPong](https://github.com/apanloco/SpinPong), GPL-3.0) and BasicWater3D ([utkuhalis/ps3-homebrew](https://github.com/utkuhalis/ps3-homebrew), open source).
- **Nexvyn OS Switch Port:** Ported and packaged by **sonerx7**.
