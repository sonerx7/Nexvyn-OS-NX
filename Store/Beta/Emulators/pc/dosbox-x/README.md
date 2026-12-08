# DOSBox-X 1.1.4 (Beta, Nexvyn OS 1.5.1)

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
- Not yet tested on a Switch console.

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
- The package is unsigned; the entry stays in `Store/Beta/` until it is signed.

No commercial games, BIOS or proprietary files are included.
