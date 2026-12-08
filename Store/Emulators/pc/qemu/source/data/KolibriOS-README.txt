KolibriOS demo image (data/disk.img)
====================================

What it is
  The official KolibriOS English floppy image, build 0.7.7.0-9272-g275c7e28
  (en_US), unmodified. QEMU for Nexvyn OS boots it from the launcher button
  "Try it: KolibriOS". It is a 1.44 MB floppy image.

Where it comes from
  Downloaded from the KolibriOS project's official build server:
    https://builds.kolibrios.org/ci/0.7.7.0-9272-g275c7e28/en_US/kolibrios-0.7.7.0-9272-g275c7e28-en_US.img
  Checked against the project's published checksum list
    https://builds.kolibrios.org/ci/0.7.7.0-9272-g275c7e28/en_US/sha256sums.txt
  SHA-256: fbc2241819e4e0535ee5c6a8fea7153eaa6f007c9997d4335c35260710c52df1

License
  KolibriOS is Copyright (C) 2004-2026 the KolibriOS Team and contributors.
  The kernel and most programs are free software under the GNU General Public
  License version 2 (GPL-2.0); some programs carry their own free licenses,
  stated in their sources. The full GPL-2.0 text is the file LICENSE in this
  app's folder.

Source code (written offer)
  The complete corresponding source code of this build is the KolibriOS
  repository at commit 275c7e28 (build number 9272):
    https://git.kolibrios.org/KolibriOS/kolibrios
  Project site: https://kolibrios.org
  If that source ever becomes unavailable there, the Nexvyn OS port maintainer
  (sonerx7) will provide it on request for at least three years from the
  release of this package (QEMU for Nexvyn OS 11.1.6), at no more than the
  cost of the copy.

Removing it
  The demo is optional. Delete data/disk.img (and this file) to remove it;
  the launcher then hides the "Try it" button.
