# QEMU (PC Emulator)

QEMU 11.1.4 for Nexvyn OS 1.5.1: a PC system emulator built from the stable
QEMU source with the Nexvyn platform patches. The app uses the x86_64 softmmu
target, SeaBIOS and the TCG JIT (`grants: ["jit"]`). Its own window shows the
guest; there is no SDL2 frontend.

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
- `NOTICE.md`: third-party licenses and the KolibriOS checksum

## Using your own OS

- **Try it: KolibriOS** starts the bundled demo. Its disk is copied to the
  app's data folder on first start, because the package folder is read-only.
- **New machine** creates a machine from a disk image and/or a CD image.
- Starting a machine shows a loading screen with its steps; machines open in a
  window (View > Full screen, the in-game button or Alt+Enter switch). The app
  remembers full screen or window for the next launch.
- If a machine cannot start (for example a broken or read-only disk), the app
  shows the reason and stays open. A disk that cannot be opened for writing
  starts read-only; the guest's changes are then not saved.
- While a machine runs, the menu bar changes or ejects the CD and changes the
  floppy.

No external BIOS is required. Networking and audio are off in this release. A
large PC OS boots slower than on a desktop.

## Controls

- **Keyboard / mouse**: USB keyboard and mouse, or the Nexvyn pointer
- **Controller**: moves the pointer and sends keys; change the buttons on the
  controller mapping screen (Settings > Controls, or the machine menu)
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
