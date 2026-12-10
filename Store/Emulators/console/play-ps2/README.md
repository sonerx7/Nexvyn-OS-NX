# Play! PS2 (PS2 Emulator · Beta)

PlayStation 2 emulator for Nexvyn OS on Switch, ported from [jpd002/Play-](https://github.com/jpd002/Play-) by **sonerx7**.

- **Status:** Beta (`0.3.8`) — PS2 drawing starts every batch from a clean graphics state and keeps the current screen offset (aimed at the flickering surfaces reported on a console, not yet confirmed there), queued drawing gets up to 30 ms per interface frame, and the app log shows a 5 s profile of where the time goes
- **Category:** Emulators / Console
- **Core:** Play! HLE (AArch64 JIT + OpenGL GS)
- **Formats:** `.iso`, `.cue/.bin`, `.chd`, `.cso`, `.isz`, `.elf`
- **BIOS:** No Sony BIOS needed — bundles the open-source OpenPS2BIOS rom0 image; you can import your own 4 MB PS2 BIOS
- **Extras:** Includes two open-source homebrew demos (cubes and console)
- **License:** BSD-2-Clause

> No commercial games or Sony BIOS files are included. Bring your own legally dumped PS2 titles.
