# PPSSPP (PSP Emulator · OS 1.4.4)

PlayStation Portable emulator for Nexvyn OS on Switch, ported from [hrydgard/ppsspp](https://github.com/hrydgard/ppsspp) by **sonerx7**.

- **Version:** `0.7.0` (built for Nexvyn OS 1.5.4; Open With from Files starts the game at once; emulation threads in the worker class; guest fps in the performance overlay)
- **Category:** Emulators / Handheld
- **Core:** PPSSPP (ARM64 JIT + Vertex JIT + OpenGL/GLES3 + FFmpeg)
- **Built-in System & Games:** Embedded HLE PSP BIOS + `flash0` system fonts + 2 removable open-source PSP homebrew games (**Apotris PSP 4.1.0** 2D & **Phlipple 0.8.5** 3D)
- **Formats:** `.iso`, `.cso`, `.chd`, `.pbp`, `.elf`, `.prx` (no external BIOS required)
- **Open With:** from Files the game opens straight in PPSSPP (`.zip` is not supported: PPSSPP only installs zips)
- **Languages:** Turkish, English, German, Spanish, French, Japanese, Korean, Chinese (8 languages)
- **License:** GPL-2.0-or-later

> No commercial games or copyrighted Sony BIOS dumps are included. Bring your own homebrew or legally dumped PSP titles; built-in open-source 2D/3D homebrew games can be deleted anytime via long-press in the Library.

## 0.5.3

- Fixed the crash when starting a game or quitting: the launcher now tears down ImGui/GL safely and keeps the context for the next launch.
- Fixed built-in game seeding so Apotris and Phlipple are copied completely (POSIX recursive copy, no libstdc++ filesystem gaps).
- Reserved 24 MB of ARM64 JIT code memory before PPSSPP core init (prevents the 6 MB fallback and the "no code memory" path).
- Restored normal power mode after loading for better sustained FPS.
- Added a full USB keyboard map: Z/X/A/S face buttons, Q/W triggers, arrows D-Pad, Space Start, Enter Select, Esc Pause, Tab Fast-forward; toggle in Controls.
- Added Interpreter (Compatibility) CPU mode for titles that do not run with ARM64 JIT.

## 0.5.4

- Fixed garbled language names in the Settings language selector.
- Fixed the game-card metadata separator (title ID / format / size).
- Final UI polish for the store release.

## 0.5.5

- Rebuilt against Nexvyn OS 1.4.6 native allocator and per-app settings.
- Verified APOTRIS at 1280x586 / 35 FPS on 1.4.6 with the 24 MB ARM64 JIT reservation.
- Keeps 0.5.4 language-label and card-metadata fixes, full USB keyboard map, and Interpreter (Compatibility) mode.
- Requires Nexvyn OS 1.4.6+; 1.4.7 recommended.

## 0.5.6

- Built on the Nexvyn OS 1.4.6 native allocator path.
- Verified APOTRIS at 1280x586 / 35 FPS with the 24 MB ARM64 JIT reservation.
- Keeps 0.5.4 language-label and card-metadata fixes, full USB keyboard map, and Interpreter (Compatibility) mode.
- Requires Nexvyn OS 1.4.6+; 1.4.7 recommended.

## 0.5.7

- Uses Nexvyn OS 1.4.71 `"allocator": "system"` for the large UI atlas and `"fullscreenPause"` for fullscreen play.
- On Nexvyn OS 1.4.73 APOTRIS measured **59 FPS** at 1280x586, 4.7 ms frame cost, zero-copy presentation.
- Keeps the 0.5.4 language/card fixes, full USB keyboard map, 24 MB ARM64 JIT reservation and Interpreter (Compatibility) mode.
- Requires Nexvyn OS 1.4.71+; 1.4.73 recommended.

## 0.5.8

- Uses the Nexvyn OS 1.4.74 shared JIT arena: 24 MB carved from one code-memory object (up to 256 buffers).
- Uses `"allocator": "system"` for the large UI atlas and `"fullscreenPause"` in fullscreen.
- APOTRIS measured **60.0 FPS** at 1280x586, 4.1 ms frame cost, zero-copy presentation, 7,260 GL calls/s on 1.4.74.
- Requires Nexvyn OS 1.4.74.

## 0.5.9

- Restored the original PPSSPP icon (four blue PlayStation face buttons) in the app package and store listing.
- Engine unchanged: Nexvyn OS 1.4.74 shared JIT arena, system allocator and the verified 60 FPS build.

