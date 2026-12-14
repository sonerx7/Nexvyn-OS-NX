# QEMU (PC Emulator)

QEMU 11.1.4 for Nexvyn OS 1.5.1 and later (11.3.0): a PC system emulator built from the stable
QEMU source with the Nexvyn platform patches. The app uses the x86_64 softmmu
target, SeaBIOS and the TCG JIT (`grants: ["jit"]`). Its own window shows the
guest; there is no SDL2 frontend.

Release 11.3.0: real systems, direct Linux boot, guest network, settings.
Linux in 11.2.0 waited at the CD's own boot menu (ISOLINUX timeouts, Alpine's
prompt) while its quiet kernel showed nothing. Linux machines now boot the
kernel and initrd straight out of the CD (`-kernel/-initrd/-append`, files
read from the ISO 9660 image), with a short command line for an emulated CPU.
The vCPU runs as a worker-class thread on a worker core (OS 1.5.4). Guests get
user-mode networking (libslirp 4.9.8, `deps/libslirp`): DHCP, DNS, TCP and UDP.
Market systems send DNS to 1.1.1.1 (Edit > Network; empty = the console's
resolver). In the test environment a Linux guest got its address, resolved
example.com and loaded http://example.com/; the console-resolver path got no
answer there. Not yet proven on a console. The OS Market lists real systems in five tabs with a
screenshot, size, memory and speed badge per card, an Info sheet with the
licence, and a progress line (percent, speed, stage, Cancel). Edit shows every
machine setting on one screen; Reset to defaults restores the market or wizard
profile. Machines live in the app's Documents folder (OS 1.5.4) and images
opened from Files start the New machine wizard. The text-only boot toys
(MikeOS, bootOS, bootBASIC, TetrOS) left the market.

Release 11.2.1: stick fixes found by the 11.2.0 test gaps. Desktop mode: a radial
dead zone (0.15) and full deflection from 0.92, speed from 4 % (small tilt, a
pixel at a time) to 100 % of the pointer speed on a squared curve, only a full
tilt accelerates (to 2x), and a stalled frame moves no further than 50 ms.
Game mode: the round stick gate is stretched to the square gameport range
(diagonals reach both ends, release centres). An 11.1 settings file keeps its
click buttons, About shows the packaged version, an older demo machine whose
path points into another package folder uses this package's demo disk, and
the wizard never overwrites an old disk.img. Tests can tilt sticks through `test_input.txt` in
the app data folder (see `src/main.cpp`, test input).

Release 11.2.0: OS Market, New machine wizard and two controller modes.
The OS Market (`data/market.json`) lists free systems and games that boot in
the test environment: KolibriOS, MikeOS, bootOS, bootBASIC, Floppy Bird and
TetrOS. Get downloads over HTTPS (libcurl + Mbed TLS, `data/cacert.pem`),
checks the SHA-256, unpacks zip/gz and creates a ready machine; the small images
are packed in `data/market-cache/` and install offline. Machines and downloads
go to `Documents/QEMU` in the user's folder. New machine is a step-by-step
wizard with ready profiles. Each machine has a desktop controller mode
(keyboard and mouse) and a game mode (a PC gameport joystick for DOS games);
ZL + Minus switches. The header is smaller and the main buttons larger.

Release 11.1.12: fixes "Could not open ... I/O error" when a machine starts on
the console. QEMU opened the disk image twice (read-only, then read/write); the
console's SD card file system refuses a second open of a file that is open for
writing. Disks are now opened once, read/write (`auto-read-only=off`,
`file.locking=off`, commas in paths doubled), the demo copy is checked by size
and CRC-32, a disk that cannot be written starts read-only with `snapshot=on`,
and every image open is logged with its flags and errno.

Release 11.1.11: rebuilt for Nexvyn OS 1.5.3 with faster reads of big files
(disk and CD images); texts no longer mention other brands.

## What is included

- `qemu.nxvmod`: QEMU 11.1.4 (x86_64, TCG JIT) with the VM library UI
- `data/bios/`: SeaBIOS, SeaVGABIOS and the x86 option ROMs
- `data/disk.img`: the KolibriOS 0.7.7 floppy demo (GPL-2.0)
- `data/market.json`: the OS Market catalog; `data/market-cache/`: the small catalog images and their
  licences; `data/cacert.pem`: CA certificates for the downloads (MPL-2.0)
- `NOTICE.md`: third-party licenses and the KolibriOS checksum

## Using your own OS

- **Try it: KolibriOS** starts the bundled demo. Its disk is copied to the
  app's data folder on first start, because the package folder is read-only.
- **OS Market** installs a free system or game with one button; it is ready to start.
- **New machine** is a wizard: system (OS Market or your own disk / CD image), profile, memory and
  processors, controller mode, an empty disk for CD systems, name.
- Starting a machine shows a loading screen with its steps; machines open in a
  window (View > Full screen, the in-game button or Alt+Enter switch). The app
  remembers full screen or window for the next launch.
- If a machine cannot start (for example a broken or read-only disk), the app
  shows the reason and stays open. A disk that cannot be opened for writing
  starts read-only; the guest's changes are then not saved.
- While a machine runs, the menu bar changes or ejects the CD and changes the
  floppy.

No external BIOS is required. Guest networking is user-mode and experimental
(on per machine, Edit > Network); audio is off in this release. A
large PC OS boots slower than on a desktop.

## Controls

- **Keyboard / mouse**: USB keyboard and mouse, or the Nexvyn pointer
- **Controller**, desktop mode: left stick / d-pad = arrow keys (or W A S D), right stick = pointer,
  R3 + right stick = wheel, ZR / ZL = left / right click, A Enter, B Esc, X Space, Y Tab,
  Minus = on-screen keyboard. Game mode: sticks and A/B/X/Y = PC joystick (gameport), d-pad = arrow
  keys, Minus = Esc. ZL + Minus or Settings > Controller in game mode switches; both tables are
  remappable in Settings > Controls
- **Touch**: acts as a mouse pointer
- **Touch controls** (Settings > Controls, off by default): an on-screen controller with d-pad, A/B/X/Y,
  L/R/ZL/ZR, Minus and a pointer stick; its buttons follow the controller mapping
- **Menu bar**: Machine, Media (CD, floppy, snapshots), View, Hardware (RAM, number of CPUs), Settings and Help;
  CPU model, video card and the code cache are in Edit machine and Settings
- The machine pauses while the window is in the background (Settings)
- Settings > Reset all settings (or Settings > Reset to defaults in the menu bar)
  puts every setting back to its default; machines and language stay

## Building

See `Emulators/qemu/PORT.md` in the source repository.

## Credits

QEMU by Fabrice Bellard and the QEMU contributors (GPL-2.0-or-later). Port and
Nexvyn integration by sonerx7. KolibriOS by the KolibriOS Team (GPL-2.0).
