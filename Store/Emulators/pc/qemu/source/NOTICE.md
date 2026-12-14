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

## OS Market (11.3.0)

`data/market.json` is the OS Market catalog. Each entry names the system, its
licence, the official download address and the SHA-256 the app checks after a
download. The systems are downloaded by the user from their vendors; none of
them is packed in this app except KolibriOS (the demo disk above) and Floppy
Bird, packed unmodified in `data/market-cache/` with its licence text in
`data/market-cache/LICENSES.txt`. The card pictures in `data/market-shots/`
are screenshots of each system running in QEMU.

* ReactOS 0.4.16 - GPL-2.0-or-later, <https://reactos.org>, download <https://sourceforge.net/projects/reactos/files/ReactOS/0.4.16/ReactOS-0.4.16-i386.zip/download>
* NanoLinux 1.3 - GPL (per package), <https://sourceforge.net/projects/nanolinux/>, download <https://sourceforge.net/projects/nanolinux/files/nanolinux-1.3.iso/download>
* Tiny Core Linux 16.2 - GPL-2.0, <https://www.tinycorelinux.net>, download <https://distro.ibiblio.org/tinycorelinux/16.x/x86/release/TinyCore-16.2.iso>
* Tiny Core Plus 16.2 - GPL-2.0, <https://www.tinycorelinux.net>, download <https://distro.ibiblio.org/tinycorelinux/16.x/x86/release/CorePlus-16.2.iso>
* Slax 15.0.1 (32-bit) - GPL (Slackware), <https://www.slax.org>, download <https://ftp.sh.cvut.cz/slax/Slax-15.x/slax-32bit-15.0.1.iso>
* BionicPup32 19.03 - GPL (Puppy Linux), <https://puppylinux-woof-ce.github.io>, download <https://distro.ibiblio.org/puppylinux/puppy-upups/puppy-bionic/bionicpup32/BionicPup32-19.03-250402.iso>
* Vanilla Dpup 10.0.106 retro - GPL (Puppy Linux, Debian), <https://vanilla-dpup.github.io>, download <https://github.com/vanilla-dpup/releases/releases/download/vanilladpup-x86-10.0.106/vanilladpup-10.0.106-retro.iso>
* FossaPup64 9.5 - GPL (Puppy Linux), <https://puppylinux-woof-ce.github.io>, download <https://distro.ibiblio.org/puppylinux/puppy-fossa/fossapup64-9.5.iso>
* Tiny Core Pure64 16.2 - GPL-2.0, <https://www.tinycorelinux.net>, download <https://distro.ibiblio.org/tinycorelinux/16.x/x86_64/release/TinyCorePure64-16.2.iso>
* Slacko Puppy 6.3.2 - GPL (Puppy Linux), <https://puppylinux-woof-ce.github.io>, download <https://distro.ibiblio.org/puppylinux/puppy-slacko/puppy-slacko-6.3.2/32/slacko-6.3.2-uefi.iso>
* Lucid Puppy 5.2.8.005 - GPL (Puppy Linux), <https://puppylinux-woof-ce.github.io>, download <https://distro.ibiblio.org/puppylinux/puppy-5/puppy-5.2.8/lupu-528.005.iso>
* Tahrpup 6.0.5 noPAE - GPL (Puppy Linux), <https://puppylinux-woof-ce.github.io>, download <https://distro.ibiblio.org/puppylinux/puppy-upups/puppy-tahr/iso/tahrpup%20-6.0-CE/tahr-6.0.5_noPAE.iso>
* Xenialpup 7.5 - GPL (Puppy Linux), <https://puppylinux-woof-ce.github.io>, download <https://distro.ibiblio.org/puppylinux/puppy-upups/puppy-xenial/32/xenialpup-7.5-uefi.iso>
* SliTaz 4.0 - GPL-3.0, <https://www.slitaz.org>, download <https://mirror.slitaz.org/i486/4.0/iso/slitaz-4.0.iso>
* Damn Small Linux 4.4.10 - GPL-2.0, <https://www.damnsmalllinux.org>, download <https://distro.ibiblio.org/damnsmall/current/dsl-4.4.10.iso>
* SliTaz Firefox 5.1-rc1 - GPL-3.0, MPL-2.0 (Firefox), <https://www.slitaz.org>, download <https://mirror.slitaz.org/i486/cooking/iso/slitaz-5.1-rc1-firefox-i486.iso>
* Austrumi 1.8.5 - GPL-2.0 (per package), <https://sourceforge.net/projects/austrumi/>, download <https://sourceforge.net/projects/austrumi/files/austrumi/austrumi-1.8.5/austrumi-1.8.5.iso/download>
* SliTaz Rolling 5.0 core (2026-05-25) - GPL (per package), <https://www.slitaz.org>, download <https://mirror.slitaz.org/archives/rolling/slitaz-rolling-core.iso>
* MenuetOS 0.86B (32-bit) - GPL-2.0, <https://menuetos.net>, download <https://sourceforge.net/projects/menuet/files/086/B/M32-086B.ZIP/download>
* Floppy Bird 511ffa5 - MIT, <https://github.com/icebreaker/floppybird>
* FreeDOS 1.4 Live - GPL-2.0 (mixed free licences), <https://www.freedos.org>, download <https://download.freedos.org/1.4/FD14-LiveCD.zip>
* Shrine 5.05.1 - Unlicense (public domain), <https://github.com/minexew/Shrine>, download <https://github.com/minexew/Shrine/releases/download/v5.05.1/Shrine-v5051.iso>
* TempleOS 5.03 - Public domain, <https://templeos.org>, download <https://templeos.org/Downloads/TempleOS.ISO>
* HelenOS 0.14.1 - BSD-3-Clause (some GPL parts), <https://www.helenos.org>, download <https://www.helenos.org/releases/HelenOS-0.14.1-ia32.iso>
* KolibriOS 0.7.7.0-9272 - GPL-2.0, <https://kolibrios.org>
* ToaruOS 2.3.2 - NCSA, <https://toaruos.org>, download <https://github.com/klange/toaruos/releases/download/v2.3.2/image.iso>
* A2 (Bluebottle) Rev-6498 - BSD-style (ETH A2 licence), <https://github.com/btreut/a2>, download <https://sourceforge.net/projects/a2oberon/files/A2_Rev-6498_serial-trace.iso/download>

## libcurl, mbedTLS, CA certificates

* libcurl 7.69.1 - curl license (MIT-style), Copyright (c) 1996-2026 Daniel
  Stenberg and contributors. Used for the OS Market downloads.
* Mbed TLS (devkitPro portlib) - Apache-2.0, Copyright The Mbed TLS
  Contributors. TLS for the downloads. Apache-2.0 code combined with
  GPL-2.0-or-later QEMU is distributed under GPL-3.0 terms for the combined work.
* `data/cacert.pem` - the Mozilla CA certificate bundle as extracted by the curl
  project (<https://curl.se/docs/caextract.html>), MPL-2.0. Used to verify the
  download servers.

## libslirp (11.3.0)

* libslirp 4.9.8 - BSD-3-Clause style licence (with MIT-licensed parts),
  Copyright (c) 1995,1996 Danny Gasparovski and the libslirp contributors,
  <https://gitlab.freedesktop.org/slirp/libslirp>. User-mode networking for
  the guest (Edit > Network). Built unmodified except for the DNS forwarder
  address on Nexvyn OS (`patches/libslirp-nexvyn.patch`).

## QEMU logo

`icon.png` is QEMU's 256x256 application icon from `ui/icons/qemu_256x256.png`,
used to identify the QEMU port. QEMU is a trademark of the QEMU project.

## Port

Nexvyn OS port and integration: sonerx7. This is an unofficial port; the QEMU
project does not endorse it.
