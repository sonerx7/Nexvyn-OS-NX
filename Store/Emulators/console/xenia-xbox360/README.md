# Xenia (Xbox 360 Emulator)

**Port by sonerx7** — Xbox 360 emulator (`A64 JIT`, CPU preview output) ported for **Nexvyn OS** on **Switch**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.xenia` |
| **Version** | `0.6.4` |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minOs`: `1.5.1`, `minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Author** | `sonerx7` (upstream: Xenia Canary) |
| **License** | `BSD-3-Clause` |

## What it does

Xenia runs Xbox 360 `.xex` and `.iso` titles inside Nexvyn OS on Switch. It uses the Xenia Canary core with an AArch64 JIT recompiler (`libxenia-cpu-backend-a64`) and a built-in HLE kernel (`xboxkrnl` + `xam`).

- **Library and launcher:** scans `sdmc:/xenia/roms` with cover art, per-title details, favorites and play time. Status badges show `A64 JIT`, the guest memory mode (`VM`), `CPU preview` and `Docked`.
- **Graphics:** the CPU preview is the only GPU choice. The Vulkan GPU path is hidden: it has never shown a game picture on this port, and on the console it crashed when a game was stopped. Saved `Auto` or `Vulkan` settings, also per-game ones, move to the CPU preview once (settings revision 3).
- **Native 1.5 integration:** uses `grants: ["jit", "fault"]`, `nxn_app_busy` and `nxn_power_perf_hint` while a title loads and runs.

## What changed in 0.6.4

- **Stop is safe:** Game > Stop no longer crashes while a title is still starting or shows no picture. The GPU frame limiter used to write into the already freed GPU command processor (console crash "address 0xcc8"). If a guest thread does not stop in time, Xenia keeps it parked and asks for a restart before the next game, instead of crashing.
- **Guest memory faults:** a game that reads or writes memory it does not own (for example Quake III Arena, which read address `0x1C` about 4 s after start on the console) no longer closes Xenia. The game stops and a dialog gives the address.
- **Console timer:** the raw host clock (`clock_source_raw`, off by default) now reads `cntpct_el0`. Horizon traps `cntvct_el0` in user code, so the module no longer contains any `cntvct_el0` read.
- **Memory notice:** shown only when the compact memory mode is the cause. It compares the block the game asked for with the largest block Xenia can give in this mode, and says that the number is the game's working memory while it runs, not the size of the game file.
- **Window:** Xenia remembers full screen or window. If you quit in full screen, it opens in full screen next time. The automatic full screen of a running game is not saved.
- **Open dialog:** Open game lists only `.xex`, `.iso`, `.zar` and `.xcp`. Game > Open any file... opens extensionless XBLA and Games on Demand packages.

## Memory modes

Nexvyn OS may not grant the full 4.5 GiB Xbox 360 memory map. Xenia then runs in a compact mode (384, 320 or 256 MiB guest memory, shown as the `VM` badge). Some titles ask for a single block that is larger than this mode can give. They show no picture, and the memory notice explains the numbers. Stop them with Game > Stop.

## Setup and supported data

- **Embedded HLE BIOS:** the Xbox 360 kernel modules (`xboxkrnl.exe`, `xam.xex`) are built in (`data/bios/xbox360_hle_bios.json`); no BIOS dump is needed.
- **Starter games (deletable):** two open-source Xbox 360 titles (`anarch360.xex` 3D and `neonbreak2d.xex` 2D) are copied to `sdmc:/xenia/roms/` on first launch. Delete one with the delete button in the details pane; **Settings > Restore Demo Games** brings them back.
- **Formats:** `.xex`, `.exe` (XEX), `.iso`, `.zar`, `.xcp`, and extensionless STFS XBLA/XBLIG packages; title and cover are read from STFS.
- Place your own games in `sdmc:/xenia/roms/`, or open any file with Game > Open any file....
- **Storage:** settings, library data, game saves and caches go to the app's data folder; the package folder is only read.

## Version, requirements and known issues

- Requires **Nexvyn OS 1.5.1+** (`Native SDK 1.5`).
- **Known limits (0.6.4):** retail Xbox 360 titles are demanding on Tegra X1 and many show no picture in the CPU preview. The compact memory mode and the guest-fault dialog are not yet confirmed on a physical console.

## Licenses and credits

- **Upstream:** [Xenia Canary](https://github.com/xenia-canary/xenia-canary) (BSD-3-Clause). See `source/LICENSE` and `source/NOTICE.md`.
- **Nexvyn OS Switch Port:** ported and packaged by **sonerx7**.
