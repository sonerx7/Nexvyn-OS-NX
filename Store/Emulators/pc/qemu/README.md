# QEMU (PC Emulator)

QEMU 11.1.4 for Nexvyn OS: a PC system emulator built from the latest stable
QEMU source with the Nexvyn platform patches. The app uses the x86_64 softmmu
target, SeaBIOS, the TCG interpreter and QEMU's SDL2 frontend through the
Nexvyn SDL2 driver.

## What is included

- `qemu.nxvmod` — QEMU 11.1.4 (x86_64, TCG interpreter, SDL2)
- `data/bios/` — SeaBIOS, SeaVGABIOS and the x86 option ROMs
- `data/disk.img` — a removable KolibriOS 0.7.7 floppy demo (GPL-2.0)
- `NOTICE.md` — third-party licenses and the KolibriOS checksum

## Using your own OS

The app first looks for `disk.img` in its **data** folder (File Manager →
Applications → QEMU). If it is not there, the bundled KolibriOS demo is used.

- Raw hard-disk images: copy the image as `disk.img` into the app's data
  folder. It is attached as an IDE disk.
- Floppy images (exactly 1,474,560 bytes): the same path is attached as a
  floppy and booted with `-boot a`.
- Remove or rename `disk.img` to return to the bundled demo.

No external BIOS is required. Networking and audio are disabled in this
release. The guest runs on the TCG interpreter, so a large PC OS boots slower
than it would on a desktop; the port prioritises compatibility.

## Controls

- **Keyboard / mouse**: USB keyboard and mouse, or the Nexvyn pointer
- **Controller**: mapped to the SDL2 game controller; D-pad and sticks move,
  A/B map to the first two buttons
- **Touch**: acts as a mouse pointer
- **Close the window**: QEMU exits cleanly

## Building

See `Emulators/qemu/PORT.md` in the source repository. QEMU is built with the
Nexvyn native kit, the windowed sysroot (PIC glib/pixman) and the SDL2-Nexvyn
driver, then linked as a `.nxvmod`.

## Credits

QEMU by Fabrice Bellard and the QEMU contributors (GPL-2.0-or-later). Port and
Nexvyn integration by sonerx7. KolibriOS by the KolibriOS Team (GPL-2.0).
