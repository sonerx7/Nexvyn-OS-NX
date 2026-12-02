# rpcs3 (Playstation 3 Emulator)

**Ported for Nintendo Switch by [sonerx7](https://github.com/sonerx7)** — Experimental PlayStation 3 emulator (**Beta**, `SPU LLVM JIT + dual-mapped OS JIT`) for **Nintendo Switch** running **Nexvyn OS**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.rpcs3` |
| **Version** | `0.2.0` (Beta) |
| **Platform** | Nintendo Switch (Nexvyn OS 1.4.3+) |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Ported by** | [sonerx7](https://github.com/sonerx7) (`https://github.com/sonerx7`) · upstream: RPCS3-Libretro |
| **License** | `GPL-2.0-only` |

## What it does

RPCS3 (Beta) runs the RPCS3-Libretro core inside Nexvyn OS on Switch using dual-mapped RW/RX JIT memory (`nxn_jit_create`) and a cross-compiled AArch64 LLVM backend for the SPU recompiler.

- **Native Launcher:** Manage your PS3 game library (`Games`, `Settings`, `System` tabs), inspect firmware status, and launch discs/packages with controller or touch input.
- **Native 1.5 Integration:** Built for Nexvyn OS 1.4.3+ with `grants: ["jit", "fault"]` and `nxn_app_busy` heartbeat support.
- **SPU LLVM Active:** AArch64 LLVM is statically linked for SPU code generation.

## Beta status and known limits

- This is an **early Beta / experimental** release.
- **PPU LLVM JIT is not yet enabled:** PPU currently runs on the interpreter, which is the main bottleneck. Heavy commercial titles may take a very long time to boot or remain on a black screen until PPU LLVM JIT and offline/cached precompilation are completed.
- Requires **Nexvyn OS 1.4.3+** (`Native SDK 1.5`).

## Setup and supported data

- Install official PlayStation 3 firmware (`PS3UPDAT.PUP`) and provide your own legally dumped PS3 titles or homebrew.
- No commercial games, firmware, or copyrighted system files are included.

## Licenses and credits

- **Upstream:** [WizzardSK/rpcs3-libretro](https://github.com/WizzardSK/rpcs3-libretro) (GNU GPL-2.0). See `LICENSE` and `NOTICE.md` inside the package.
- **Nexvyn OS Switch Port:** Ported and packaged by **sonerx7**.
