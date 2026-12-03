# DOSBox-X (Beta)

DOSBox-X 2026.12.01 ported to Nexvyn OS. This beta publishes the launcher, the
DOSBox-X core, and two small free starter games so the library and packaging
can be tested on real hardware.

## Included

- Native windowed launcher with 8 languages (`en`, `tr`, `de`, `es`, `fr`,
  `ja`, `ko`, `zh`) and Library, Settings, and Help pages.
- Game library that scans `sdmc:/dosbox-x/games` and the app data `games`
  folder. Folders and `.exe`, `.com`, `.bat`, `.cmd`, `.conf`, `.iso`, `.cue`,
  `.img`, `.bin`, `.ima`, `.vhd`, `.zip`, `.7z`, `.dosz` are listed.
- Two freely distributable freeware starter games:
  - **Digger** (1983, Windmill Software) in `source/data/games/DIGGER`;
    the launcher auto-runs `PLAY.BAT` -> `DIGGER83/digger.com`.
  - **SkyRoads** (1993, Bluemoon Interactive) in
    `source/data/games/SKYROADS`; the launcher auto-runs `SKYROADS.EXE`.
- `HELLO.BAT` starter and the DOSBox-X core with Sound Blaster 16,
  AdLib/OPL, GUS, VGA/SVGA profiles, save states, and the mapper.

## Screenshots

1. On-device launcher showing `DIGGER`, `SKYROADS`, and `HELLO.BAT`.
2. Digger title screen.
3. SkyRoads gameplay.

Screenshots 2 and 3 were captured with DOSBox-X on a desktop because the
on-device session is blocked on Nexvyn OS 1.4.5 (see below); screenshot 1 is
the actual Nexvyn OS launcher. The games themselves are included and the
launcher lists them.

## Beta limitation

The launcher is usable on Nexvyn OS 1.4.5. Starting a DOS session reaches
DOSBox-X `COMMAND.COM` initialization and then stops in the OS module-thread
runtime (`__thread_entry`, invalid access at `0x0`). The crash is in the host
thread path, not the DOSBox-X interpreter: the module has no
`pthread_create`/`threadCreate` call of its own, and audio, timer, joystick,
CD-ROM, the launcher display, SDL2 `2.28.5-nexvyn.2`, GLES, and the shared
native display were all tested. The session needs Nexvyn OS 1.5 module-thread
support or a native `nxn_display`/`nxn_audio`/`nxn_input` frontend instead of
SDL2.

This entry is in `Store/Beta/` and must not be promoted to stable until a DOS
session is verified end to end.

## Game files and licenses

Put your own games in `sdmc:/dosbox-x/games`; folders are mounted as `C:`,
programs run from their parent folder, image files are mounted as `D:`, and
`.conf` files are passed to DOSBox-X directly.

Digger and SkyRoads are freeware and freely distributable; their original
license/readme files are included. No commercial games, BIOS, or proprietary
software are included. DOSBox-X is GPL-2.0-or-later; see `source/LICENSE` and
`source/data/licenses/THIRD_PARTY_NOTICES.md`.
