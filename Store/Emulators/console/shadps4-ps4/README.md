# shadPS4 (Playstation 4 Emulator)

**Port by sonerx7** — Early Beta PlayStation 4 emulator (`x86_64 Blink JIT + Orbis HLE + OpenGL 4.3`) ported for **Nexvyn OS** on **Switch**.

> **Beta Status:** This is an early experimental beta release. It can boot selected PS4 homebrew titles (such as OpenArena / ioquake3 menus and 2D SDL2 homebrew), but gameplay completeness, GPU coverage, and performance are still under active development. Commercial retail PS4 titles are not supported yet.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.shadps4` |
| **Version** | `0.9.0` (Beta) |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Author** | `sonerx7` (upstream: shadPS4 / Blink) |
| **License** | `GPL-2.0-only` |

## What it does

shadPS4-NX runs PlayStation 4 x86_64 homebrew executables (`eboot.bin` / `.pkg`) inside Nexvyn OS on Switch using the Blink x86_64-to-ARM64 JIT engine, an Orbis OS HLE layer, and a GLES-to-OpenGL 4.3 rendering bridge.

- **Library & Launcher:** Scans your PS4 homebrew packages on SD card with Library, Settings, and System tabs.
- **x86_64 -> ARM64 Execution:** Uses Blink JIT with AVX extensions, sparse guest memory, and Orbis HLE (libc, threading, filesystem, pad input, in-app UDP loopback sockets).
- **Native 1.5 Integration:** Uses `grants: ["jit", "fault"]`, `nxn_app_busy`, and `nxn_power_perf_hint` during heavy loading phases.

## Setup and supported data

- Place your own PS4 homebrew `.pkg` or extracted `eboot.bin` files on SD card and tap **Rescan** in the launcher.
- No games, firmware, keys, or copyrighted system files are included.

## Controls and display modes

- **Navigation & Input:** Joy-Con, Pro Controller, and touch UI support.
- **Menu Return:** Press **`L + R + Minus`** (or tap **Menu**) to return to the launcher window.

## Version, requirements and known issues

- Requires **Nexvyn OS 1.5.1+** (`Native SDK 1.5`) with JIT and fault-handler support enabled.
- **0.9.0:** packages unpack 7 to 17 times faster in the test environment (CPU AES instructions, 1 MiB read-ahead, two-thread inflate, a writer thread with 1 MiB writes; 35.2 s -> 2.0-5.1 s for a 445 MiB test package, three runs); game files are read with an adaptive read-ahead; .pkg / eboot.bin / .elf / .self open straight from Files (Open With) and Game > Open Game Folder starts a game folder. Built for Nexvyn OS 1.5.4.
- **0.8.9:** rebuilt for Nexvyn OS 1.5.3 with faster reads of big files (packages); texts no longer mention other brands.
- **Known limits (0.9.0 Beta):**
  - 0.9.0: speed numbers come from the test environment only (not yet measured on a console); games made of many small files load at about the same speed as in 0.8.9.
  - 0.8.8: a PS4 package is unpacked once per game and reused; optional on-screen DualShock 4 controls (off by default). Games that call a missing system function still stop or misbehave; commercial PS4 games are not expected to run.
  - 0.8.7: fixes a console crash when a PS4 game reads the CPU timestamp counter (RDTSC).
  - 0.8.6: the app remembers full screen or window between launches; the file picker shows only .pkg, .elf, .self and .bin files.
  - 0.8.5: games open in a window by default; a loading card shows real boot steps with Cancel; Balanced defaults (75% resolution, 60 FPS) and "Reset all settings"; button remapping with press-to-assign, also in game.
  - Experimental beta focused on PS4 homebrew testing; commercial PS4 games are not expected to boot or run.
  - OS 1.4.73 / Native SDK 1.5: large-block system allocator is enabled for this port; the 32 MiB near Blink JIT sits ~28 MiB from the interpreter, and the 1.4.73 shared JIT code arena is available.
  - Native SDK 1.5 / OS 1.4.7: the Blink JIT code cache uses nxn_jit_create_near and sits ~28 MiB from the interpreter (inside AArch64 BL reach), replacing the previous 27,823 MiB placement.
  - Key-input remap: all 14 PS4 buttons can be assigned to any Switch button in Controls; the map is stored in inputmap.txt.
  - Public fread/fgets/fgetc are HLE-batched and PKG I/O uses an 8 MiB read-ahead with a 1 MiB write buffer; game file loading no longer takes one HLE call per byte.
  - Bundled samples now repair themselves after an update: 0-byte Cyber Prism 3D / Neon Pong 2D files are re-seeded from the package and open again (~30 FPS verified).
  - Full 3D map gameplay and audio/touchpad paths are still being validated and expanded.
  - PKG extraction is now up to 34x faster (2 MiB read-ahead; 15.2 MB/s measured instead of 0.45 MB/s).
  - PRX module_start and runtime module loading fix the early std::bad_alloc. HiQ Ace (CUSA33199) now reaches IL2CPP runtime init, but commercial titles still stop during IL2CPP/libSceFios2 initialization (guest threads and the 2 GiB IL2CPP heap are not complete).
  - No 3x FPS claim yet: the ROM produces no frame, so FPS is still 0. The verified 34x win is package/file I/O.

## Licenses and credits

- **Upstream:** [shadPS4](https://github.com/shadps4-emu/shadPS4) (GPL-2.0), [Blink](https://github.com/jart/blink) (ISC), Dear ImGui (MIT), Mbed TLS, zlib. See `source/LICENSE` and `source/NOTICE.md`.
- **Nexvyn OS Switch Port:** Ported and packaged by **sonerx7**.
