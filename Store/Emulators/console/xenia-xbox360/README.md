# Xenia (Xbox 360 Emulator)

**Port by sonerx7** — Xbox 360 emulator (`A64 JIT`, experimental Vulkan output by default, CPU preview fallback) ported for **Nexvyn OS** on **Switch**.

| Property | Value |
| :--- | :--- |
| **ID** | `com.nexvyn.xenia` |
| **Version** | `0.7.0` |
| **Category** | `Emulators / console` |
| **Runtime** | `native` (`minOs`: `1.5.1`, `minNative` / `targetNative`: `1.5`, `minSdk`: `1.16`) |
| **Author** | `sonerx7` (upstream: Xenia Canary) |
| **License** | `BSD-3-Clause` |

## What it does

Xenia runs Xbox 360 `.xex` and `.iso` titles inside Nexvyn OS on Switch. It uses the Xenia Canary core with an AArch64 JIT recompiler (`libxenia-cpu-backend-a64`) and a built-in HLE kernel (`xboxkrnl` + `xam`).

- **Library and launcher:** scans `sdmc:/xenia/roms` with cover art, per-title details, favorites and play time. Status badges show `A64 JIT`, the guest memory mode (`VM`), `CPU preview` and `Docked`.
- **Graphics:** two GPU choices in **Settings > Video > GPU Backend**: the CPU preview (default) and Vulkan, which draws with the real GPU through the Nexvyn OS Vulkan driver. Each game can override the choice in its details. Vulkan is offered only when the OS Vulkan probe passes, and it is experimental (see below).
- **Native 1.5 integration:** uses `grants: ["jit", "fault"]`, `nxn_app_busy` and `nxn_power_perf_hint` while a title loads and runs.

## What changed in 0.7.0

- Vulkan starts faster: the GPU setup creates its compute pipelines on first use, so it took about 1 s instead of 15-34 s in the test environment. The game starts after the setup, and the title bar shows "Preparing the GPU" and "Compiling shaders: N".
- With Nexvyn OS 1.5.4, a Vulkan failure restarts the game with the CPU preview at once; Xenia stays open.
- If a Vulkan game closes Xenia before its first frame, the next game start uses the CPU preview; after two such starts the CPU preview becomes the default and Xenia says so once.
- Files > Open With starts `.xex`, `.iso`, `.zar` and `.xcp` games in Xenia.
- Guest threads and the GPU thread run on the worker cores (OS worker class); the log has GPU counters (`VKGPU`) for Vulkan reports.

## What changed in 0.6.8

- Vulkan is now the default GPU backend. It is experimental: if games stay black or Xenia closes, choose CPU preview in Settings > Video.
- Settings saved with the CPU preview move to Vulkan once; a CPU preview picked after that is kept, and per-game choices stay.
- The 0.6.7 safety net stays: without Vulkan the game runs with the CPU preview; if Vulkan fails after it started, Xenia closes cleanly and the next game start uses the CPU preview. If Vulkan fails in two sessions in a row, the saved backend goes back to the CPU preview and Xenia says so once.

## What changed in 0.6.7

- Vulkan is updated for the Nexvyn OS 1.5.3 Vulkan path (surface and swapchain now connect, zero-copy present, one present per frame, pipeline cache), but it stays a choice: the CPU preview remains the default in Settings > Video. No Vulkan game picture is confirmed yet.
- Safe fallback: without Vulkan the game runs with the CPU preview and a short notice. If Vulkan fails after it started, Xenia closes cleanly and the next game start uses the CPU preview.
- Fixed crashes on the fallback path: the GPU worker was freed while it still built pipelines, and the launcher's ImGui state was rebuilt in a way that ended the app.

## What changed in 0.6.6

- **Vulkan is a choice again** (user request): Settings > Video > GPU Backend offers CPU preview and Vulkan, the choice is saved in `xenia_settings.ini`, and the game details can override it per game. The 0.6.3 start crash (ImGui context closed while input still went to it, address `0x12b0`) stays fixed by the 0.6.5 guard.
- **Default stays CPU preview:** in the test environment the Vulkan emulator flavor does not finish the OS Vulkan probe (it fails at readback or stops after submit) and exits before Xenia starts, so a Vulkan game start could not be checked. Vulkan on the console is not yet confirmed.
- **Menus and toolbar:** menus stay short (Game at most 10 items, View 7, Settings 10, Help 3). The in-game toolbar keeps one row; in a narrow window or with the touch pad it shows Menu, Full screen and Stop.
- **Logs for the OS limits:** the log shows the load hints (`nxn_app_busy` and the LOADING boost per load, NORMAL at the end), the code-memory objects in use (module 2 + JIT 2 of the system's 10) and, at every Stop, the number of threads started since the app started (Nexvyn OS allows 64 per app lifetime).

## What changed in 0.6.5

- **Old Vulkan setting:** starting a game with GPU set to Vulkan crashed at once on the console in 0.6.3 ("data abort in thread main, address 0x12b0": the Vulkan path closed the launcher's ImGui context while input still went to it). Every GPU setting, also an old per-game one, now runs the CPU preview.
- **Faults during Stop:** a guest thread that faults while the game is being stopped is parked, and no error dialog follows the Stop.
- **Console timers:** FFmpeg's random-seed timer read `pmccntr_el0`, which the console traps; it now reads `cntpct_el0`. The module has no `cntvct_el0` or `pmccntr_el0` read.
- **Touch controls:** an on-screen Xbox 360 pad (d-pad, A/B/X/Y, both sticks with LS/RS, LB/RB, LT/RT, Start, Back) in **Settings > Controls > Touch controls**, off by default, with opacity and size. The in-game toolbar moves to the bottom centre and keeps Menu, Full screen and Stop while it is shown.
- **Performance group:** resolution scale, frame target and VSync sit together in **Settings > Video > Performance**. Their effect on console speed is not measured yet.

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
- **Speed:** Xenia gets 2 worker cores and no physical 4.5 GiB guest map on the console, so it uses the compact memory mode. Small homebrew titles run; retail Xbox 360 games are not expected to reach full speed, also not with Vulkan (estimate, not measured).
- **Known limits (0.7.0):** Vulkan is the default but experimental: in the test environment the game reaches its first frames on Vulkan, then the test emulator ends, so no Vulkan game picture is confirmed; if games stay black, choose CPU preview in Settings > Video. On Nexvyn OS older than 1.5.4, restart Xenia after a Vulkan game before playing with the CPU preview. Many retail titles show no picture in the CPU preview. Xenia starts new threads for every game, and the OS allows 64 per app lifetime: after many game starts in one session, restart Xenia. The compact memory mode and the guest-fault dialog are not yet confirmed on a physical console.

## Licenses and credits

- **Upstream:** [Xenia Canary](https://github.com/xenia-canary/xenia-canary) (BSD-3-Clause). See `source/LICENSE` and `source/NOTICE.md`.
- **Nexvyn OS Switch Port:** ported and packaged by **sonerx7**.
