# rpcs3 (Playstation 3 Emulator)

**Ported for Nintendo Switch by [sonerx7](https://github.com/sonerx7)** — Experimental PlayStation 3 emulator (**Beta**, `PPU + SPU LLVM JIT + dual-mapped OS JIT`) for **Nintendo Switch** running **Nexvyn OS**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.rpcs3` |
| **Version** | `0.4.0` (Beta) |
| **Platform** | Nintendo Switch (Nexvyn OS 1.4.3+) |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Ported by** | [sonerx7](https://github.com/sonerx7) (`https://github.com/sonerx7`) · upstream: RPCS3-Libretro |
| **License** | `GPL-2.0-only` |

## What it does

RPCS3 (Beta) runs the RPCS3-Libretro core inside Nexvyn OS on Switch using dual-mapped RW/RX JIT memory (`nxn_jit_create`) and a cross-compiled AArch64 LLVM backend for both Cell PPU and SPU recompilation.

- **Native Launcher:** Manage your PS3 game library (`Library`, `Settings`, `Controls`, `System`, `Help` tabs) in 8 live languages, inspect CPU/battery/firmware diagnostics, and launch discs/packages with controller or touch input.
- **Native 1.5 Integration:** Built for Nexvyn OS 1.4.3+ with `grants: ["jit", "fault"]`, `mainStackKiB: 4096`, `nxn_power_perf_hint` CPU boost during loads/compilation, `NXN_DISPLAY_NO_VSYNC` unpaced RSX swap, `nxn_cpu_info_get` & `nxn_power_get` diagnostics, and `nxn_app_busy` heartbeat support.
- **PPU + SPU LLVM Active:** AArch64 LLVM is statically linked for both PPU and SPU code generation (with persistent `.obj.gz` module caching and an optional PPU Interpreter toggle in Settings).

## Beta status and known limits

- This is a **Beta / experimental** release.
- **First-boot LLVM compilation:** First launch of a PS3 title compiles PPU and SPU modules into persistent `.obj.gz` caches on storage; subsequent boots reuse the compiled cache.
- Commercial PS3 titles remain demanding on Switch hardware — performance and compatibility vary per title.
- Requires **Nexvyn OS 1.4.3+** (`Native SDK 1.5`).

## Setup and supported data

- Install official PlayStation 3 firmware (`PS3UPDAT.PUP`) and provide your own legally dumped PS3 titles or homebrew.
- No commercial games, firmware, or copyrighted system files are included.

## Licenses and credits

- **Upstream:** [WizzardSK/rpcs3-libretro](https://github.com/WizzardSK/rpcs3-libretro) (GNU GPL-2.0). See `LICENSE` and `NOTICE.md` inside the package.
- **Nexvyn OS Switch Port:** Ported and packaged by **sonerx7**.
