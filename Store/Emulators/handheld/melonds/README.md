# melonDS for Nexvyn OS

A native DS emulator for Nexvyn OS, built on the melonDS 1.1 core and shipped as a windowed `.nxvapp`.

**Version:** `0.2.8` — rebuilt for Nexvyn OS 1.5.3 (large files such as ROMs now read faster; texts are brand-free). From 0.2.7: the ARM JIT works and is on by default (NDS-03 fixed: an LDM that loads pc wrote its base register back after the mode switch; test env, BoxTest: ARM9 about 1.7 ms a frame against 5.0-5.4 ms with the interpreter; console speed not measured yet), the app falls back to the interpreter with a one-time notice when the system has no code memory left, and the touch pad's Start/Select sit under L/R, off the DS screens. Still included from 0.2.6: threaded software 3D, the Performance settings group, the 5 s perf log line, short menus with a State menu and slot pickers.


## Included

- **melonDS 1.1 core** (GPL-3.0-or-later), statically linked into the windowed module.
- **Launcher** with gamepad navigation, two game cards, Play, Exit and **Open ROM** (Nexvyn OS file picker).
- **Powder 118** (2D homebrew by Jeff Lait), redistributed with its original licence; see `source/data/powder-LICENSE.txt`.
- **BoxTest** (3D homebrew demo from the devkitPro examples), used as a 3D rendering check.
- **Audio** through `nxn_audio` (48 kHz stereo push stream).
- **Save states:** hold Start for 1.5 s to save, hold Select for 1.5 s to load.
- **Touch and gamepad input**, dual-screen compositing and a single GL context on the main thread.

## Bring your own games

No commercial DS ROM, BIOS or firmware is included. Play only games you legally own. The two bundled homebrew titles are redistributable; Powder's licence permits copying the complete package without charge.

## Build

The port lives in `Emulators/melonds`:

```text
Emulators/melonds/CMakeLists.txt
Emulators/melonds/nx-toolchain.cmake
Emulators/melonds/src/main.cpp
Emulators/melonds/src/platform.cpp
Emulators/melonds/external/melonDS   (upstream 1.1 tag)
```

The core is built with the Nexvyn native-kit toolchain; the windowed module is built with `nxv_native build` and packaged with `nxv_native package`.

## Licence

- **melonDS 1.1:** GPL-3.0-or-later, https://github.com/melonDS-emu/melonDS
- **Powder 118:** Copyright Jeff Lait; redistribution terms are in `source/data/powder-LICENSE.txt`.
- **BoxTest:** devkitPro DS example.
- **Dear ImGui:** MIT, https://github.com/ocornut/imgui
- **Frontend and port:** sonerx7.

No console BIOS, firmware or commercial ROM is included or required for the bundled homebrew.
