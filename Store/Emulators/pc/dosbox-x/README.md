# DOSBox-X 1.2.0 (Nexvyn OS 1.5.4)

DOSBox-X 2026.12.01 for Nexvyn OS. Native SDK 1.5, `minOs: 1.5.1`,
`grants: ["jit","fault"]`, `allocator: "system"`, `threadStackKiB: 1024`.

## Test result (test environment, not a console)

- Launcher, game library, settings and the DOS prompt open in a window.
- Digger runs with the dynamic CPU core: the JIT buffer comes from
  `nxn_jit_create_near` (rw/rx views), and the picture is correct.
- SDL2 audio plays without underruns in the 5 s log.
- 1.1.3: starting a game shows a loading screen with the real start-up
  steps until the game's first frame (Digger: 3.7 s, 14 steps), then the
  game in a window. Settings > Reset all and the key capture work.
- 1.1.4: the window mode (full screen or window) is remembered across starts; file pickers list only the
  extensions DOSBox-X can load.
- 1.1.5: new launcher in the same layout as the other Nexvyn emulators (library with a detail card, search,
  sort, grid or list and favorites; Settings with tabs and Reset all; Help; a page per game); sharp text in full
  screen (the surface uses the screen's real pixels); on-screen touch controls (Settings > Controls, off by
  default); shorter menus with a save-state slot picker.
- 1.1.6: rebuilt for Nexvyn OS 1.5.3; large files (disk images, game files) read in bigger blocks.
- 1.2.0: built for Nexvyn OS 1.5.4; Files / Open With opens .exe, .com, .bat, .img, .ima, .vhd, .iso, .cue and .zip straight into DOSBox-X (no launcher); the SDL audio thread runs in the audio class; the "guest fps" counter shows in the OS performance overlay. The emulated CPU, video and UI share the main (app-class) thread because it owns the display.
- The test environment ignores page permissions, so these results are not console proof.

## Included

- 8-language launcher, game library, settings and help.
- Loading screen while a game starts; games open in a window; Reset all
  settings; controller-to-DOS-key screen with key capture.
- **Digger** (1983) and **SkyRoads** (1993), freeware, in
  `source/data/games`; seeded into `sdmc:/dosbox-x/games`.
- The DOSBox-X core, SB16/OPL/GUS and the mapper.

## Open

- Console proof: real-mode and protected-mode games with sound, keyboard,
  relative mouse and controller.

No commercial games, BIOS or proprietary files are included.
