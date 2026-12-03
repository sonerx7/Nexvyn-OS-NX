# DOSBox-X (Beta)

DOSBox-X 2026.12.01 ported to Nexvyn OS. This beta publishes the launcher and
the cross-compiled DOSBox-X core so the configuration UI and packaging can be
tested on real hardware.

## What is included

- Native windowed launcher with 8 languages (`en`, `tr`, `de`, `es`, `fr`,
  `ja`, `ko`, `zh`) and Library, Settings, and Help pages.
- Game library that scans `sdmc:/dosbox-x/games` and the app data `games`
  folder. It accepts folders and `.exe`, `.com`, `.bat`, `.cmd`, `.conf`,
  `.iso`, `.cue`, `.img`, `.bin`, `.ima`, `.vhd`, `.zip`, `.7z`, `.dosz`.
- `HELLO.BAT` starter, seeded into `sdmc:/dosbox-x/games` on first run.
- DOSBox-X core built for AArch64 with Sound Blaster 16, AdLib/OPL, GUS,
  VGA/SVGA machine profiles, save states, and the DOSBox-X mapper.
- Settings are written to the app's `dosbox-x.conf` before a session starts.

## Beta status and known limitation

The launcher is usable on Nexvyn OS 1.4.5. Starting a DOS session reaches
DOSBox-X `COMMAND.COM` initialization and then stops in the OS module-thread
runtime (`__thread_entry`, invalid access at `0x0`). The crash is in the host
thread path, not in the DOSBox-X interpreter: the module has no
`pthread_create`/`threadCreate` call of its own, and audio, timer, joystick,
CD-ROM, the launcher display, SDL2 `2.28.5-nexvyn.2`, GLES, and the shared
native display were all tested. The session needs Nexvyn OS 1.5 module-thread
support or a native `nxn_display`/`nxn_audio`/`nxn_input` frontend instead of
SDL2.

This entry is therefore in `Store/Beta/` and must not be promoted to stable
until a DOS session is verified end to end. The launcher, settings, language
files, game scan, packaging, and the core build are complete.

## Game files

Copy your own DOS games to:

```
sdmc:/dosbox-x/games
```

A folder is mounted as `C:`; a program is mounted from its parent folder and
run directly; ISO/CUE/IMG/IMA/VHD images are mounted as `D:`; `.conf` files are
passed to DOSBox-X directly. No games, BIOS files, or proprietary software are
included.

## Build

The `source/dosbox-x.nxvmod` in this package is the cross-compiled module. The
build workspace is not shipped in the store tree; the module was built with
devkitA64 and the Nexvyn native kit. The launcher source is
`src/launcher.cpp`, the session hand-off is `src/nexvyn_glue.cpp`, and the
immediate-mode UI uses the kit's `nxn_os_ui` widgets.

## License

DOSBox-X is GPL-2.0-or-later. See `source/LICENSE` and
`source/data/licenses/THIRD_PARTY_NOTICES.md`.
