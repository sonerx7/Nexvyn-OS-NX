# Third-party notices

## QEMU

QEMU 11.1.4, Copyright (c) 2003-2026 Fabrice Bellard and the QEMU contributors.
Licensed under the GNU General Public License, version 2 or later. The full
license text is in `LICENSE`. Source: <https://github.com/qemu/qemu>, tag
`v11.1.4`.

This port applies the Nexvyn OS platform patches in
`Emulators/qemu/patches/qemu-11.1.4-nexvyn.patch` and builds only the
`x86_64-softmmu` target with the TCG interpreter and the SDL2 frontend.

## SeaBIOS

The x86 firmware in `data/bios` (`bios-256k.bin`, `bios.bin`, `vgabios*.bin`,
`*-rom`) comes from QEMU's `pc-bios` directory. SeaBIOS is Copyright (c)
2008-2026 Kevin O'Connor and contributors, licensed under GPL-2.0-or-later.
The VGA option ROMs are built from the SeaVGABIOS project under the same
license.

## GLib, pixman, libffi, PCRE2, libiconv, zlib

* GLib 2.78.6 - LGPL-2.1-or-later, Copyright (c) 1995-2026 the GLib authors.
* pixman 0.43.4 - MIT, Copyright (c) 1987-2026 the pixman authors.
* libffi 3.4.6 - MIT, Copyright (c) 1996-2026 Anthony Green, Red Hat and others.
* PCRE2 10.44 - BSD-3-Clause, Copyright (c) 1997-2026 University of Cambridge.
* libiconv 1.17 - LGPL-2.1-or-later, Copyright (c) 1999-2026 Bruno Haible.
* zlib 1.3 - zlib license, Copyright (c) 1995-2026 Jean-loup Gailly and Mark Adler.

These libraries are linked statically into `qemu.nxvmod` through the Nexvyn
native SDK sysroot. Their licenses are compatible with GPL-2.0-or-later.

## SDL2

SDL 2.28.5 (devkitPro fork with the Nexvyn OS drivers), zlib license,
Copyright (c) 1997-2026 Sam Lantinga. The Nexvyn SDL2 video, audio and input
drivers are part of the Nexvyn native SDK.

## KolibriOS demo image

`data/disk.img` is the official KolibriOS English floppy image, build
0.7.7.0-9272-g275c7e28 (en_US), unmodified. Copyright (c) 2004-2026 the
KolibriOS Team, licensed under GPL-2.0 (some programs inside carry their own
free licenses). Downloaded from
<https://builds.kolibrios.org/ci/0.7.7.0-9272-g275c7e28/en_US/kolibrios-0.7.7.0-9272-g275c7e28-en_US.img>
and checked against the project's `sha256sums.txt`:
SHA-256 `fbc2241819e4e0535ee5c6a8fea7153eaa6f007c9997d4335c35260710c52df1`.
Source: <https://git.kolibrios.org/KolibriOS/kolibrios>, commit `275c7e28`.
`data/KolibriOS-README.txt` beside the image repeats the license and the
written source offer. The image is a removable sample: delete `data/disk.img`
or place your own bootable raw image at the app's data folder as `disk.img`.

## OS Market (11.2.0)

`data/market.json` is the OS Market catalog. Each entry names the system, its
licence, the official download address and the SHA-256 the app checks after a
download. The small images of the entries below are also packed unmodified in
`data/market-cache/`, so they install without a network; their full licence
texts are in `data/market-cache/LICENSES.txt`.

* KolibriOS 0.7.7.0-9272 - GPL-2.0, <https://kolibrios.org>
* MikeOS 4.7.0 - BSD-3-Clause (MikeOS License), <https://mikeos.sourceforge.net>, offline copy `data/market-cache/mikeos-4.7.0.zip`
* bootOS e54fffe - BSD-2-Clause, <https://github.com/nanochess/bootOS>, offline copy `data/market-cache/osall.img`
* bootBASIC b2eba2b - BSD-2-Clause, <https://github.com/nanochess/bootBASIC>, offline copy `data/market-cache/basic.img`
* Floppy Bird 511ffa5 - MIT, <https://github.com/icebreaker/floppybird>, offline copy `data/market-cache/floppybird.img`
* TetrOS 924f0d7 - MIT, <https://github.com/daniel-e/tetros>, offline copy `data/market-cache/tetros.img`

## libcurl, mbedTLS, CA certificates

* libcurl 7.69.1 - curl license (MIT-style), Copyright (c) 1996-2026 Daniel
  Stenberg and contributors. Used for the OS Market downloads.
* Mbed TLS (devkitPro portlib) - Apache-2.0, Copyright The Mbed TLS
  Contributors. TLS for the downloads. Apache-2.0 code combined with
  GPL-2.0-or-later QEMU is distributed under GPL-3.0 terms for the combined work.
* `data/cacert.pem` - the Mozilla CA certificate bundle as extracted by the curl
  project (<https://curl.se/docs/caextract.html>), MPL-2.0. Used to verify the
  download servers.

## QEMU logo

`icon.png` is QEMU's 256x256 application icon from `ui/icons/qemu_256x256.png`,
used to identify the QEMU port. QEMU is a trademark of the QEMU project.

## Port

Nexvyn OS port and integration: sonerx7. This is an unofficial port; the QEMU
project does not endorse it.
