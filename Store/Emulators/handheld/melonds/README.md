# melonDS for Nexvyn OS

A native DS emulator for Nexvyn OS, built on the melonDS 1.1 core and shipped as a windowed `.nxvapp`.

**Version:** `0.3.0` — built for Nexvyn OS 1.5.4. DS ROMs (`.nds`, `.dsi`, `.srl`, `.ids`) open straight into the game from Files (Open With; argv / `NXN_EVENT_OPEN`). Save states are written in the background: the emulation thread only takes a memory snapshot (test env: 29-44 ms for the 19 MB state), a worker writes a temp file and renames it, and quitting waits for it. After a dry audio spell the stream refills a 2-4 frame cushion with a short fade-in. The main (emulation) thread, the software 3D thread and the state writer run in the worker thread class on cores 1-2; the guest frame rate goes to the performance overlay (`guest fps`). Software 3D stays the default: in the test env OpenGL drew correctly but was not faster (53-55 fps against 55-56, 3 ms more on the emulation thread); it stays in Settings and falls back to software when it cannot start. From 0.2.8: rebuilt for Nexvyn OS 1.5.3, ARM JIT on by default with interpreter fallback.


## Included

- **melonDS 1.1 core** (GPL-3.0-or-later), statically linked into the windowed module.
- **Launcher** with gamepad navigation, two game cards, Play, Exit and **Open ROM** (Nexvyn OS file picker).
- **Powder 118** (2D homebrew by Jeff Lait), redistributed with its original licence; see `source/data/powder-LICENSE.txt`.
- **BoxTest** (3D homebrew demo from the devkitPro examples), used as a 3D rendering check.
- **Audio** through `nxn_audio` (48 kHz stereo push stream).
- **Save states:** hold Start for 1.5 s to save, hold Select for 1.5 s to load.
- **Open With:** Files offers melonDS for `.nds`, `.dsi`, `.srl` and `.ids`; the game starts at once (a running game stops first, with its auto state).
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
