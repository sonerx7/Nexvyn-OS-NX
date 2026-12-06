# DOSBox-X (Beta, Nexvyn OS 1.4.74)

Signed 1.4.74 build of DOSBox-X 2026.12.01. The app starts, the launcher
renders, and the DOSBox-X frontend initializes SDL2 audio, the Switch
controller, fullscreen and the bundled games.

## 1.4.74 result

- Built against Native SDK 1.5 / ABI v1 with `grants: ["jit","fault"]`,
  `allocator: "system"`, `minOs: 1.4.74`.
- Test package and store package are signed with developer key
  `077C:F86A:30D3:656A`.
- The DOS session still stops after `COMMAND.COM`; the standard 1.4.74 test
  emulator exits `0xE0434352` before a session screenshot. The launcher
  screenshot is the only on-device evidence in this package.

## Why the FPS is not there yet

DOSBox-X's `core_dynrec` still allocates executable memory with
`mmap(PROT_EXEC)`, which the OS answers with `ENOTSUP`. The port has not yet
been moved to the 1.4.74 shared JIT arena / RW-RX path. PPSSPP 0.5.8 proves
the path: 24 MB carved from one code-memory object and **60 FPS** on 1.4.74.
The same `nxn_jit_create` / `nxn_jit_get` / `nxn_jit_begin_write` /
`nxn_jit_end_write` / `nxn_jit_destroy` sequence (see PPSSPP's
`Common/CodeBlock.h`) must be applied to the DOSBox-X cache layer before a
real guest frame and a performance number can be claimed.

## Included

- 8-language launcher, game library, settings and help.
- **Digger** (1983) and **SkyRoads** (1993), freeware, in
  `source/data/games`; seeded into `sdmc:/dosbox-x/games`.
- `HELLO.BAT`, the DOSBox-X core, SB16/OPL/GUS and the mapper.

## Beta limitation / Nexvyn OS asks

- `COMMAND.COM` + `0xC0000005`/emulator exit on 1.4.74 standard and Vulkan.
- The DOSBox-X dynrec must use the 1.4.74 JIT arena; do not rely on
  `PROT_EXEC`.
- Direct scanout / GPU-lock-free present, 8-bit palette path.
- Test emulator stability (`vkprobe` / standard slot .NET exit).
- App Market stable signer/`build_store.py` chain and physical Switch proof.

No commercial games, BIOS or proprietary files are included. This entry
stays in `Store/Beta/` until a real guest frame, input, audio and clean
shutdown are demonstrated on 1.4.74.
