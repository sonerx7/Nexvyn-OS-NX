# Port

Use when source already exists (an SDL2 game, a C/C++ program, a CMake project) and needs a thin native platform
adapter. You build the upstream source as a native `.nxvmod` window app next to the other Nexvyn OS apps, with a few
small patches and the kit's SDL2 and POSIX compatibility layer.

Conventions: run script commands from `<repo>`. Run native commands from `<kit>`, which means
`SDK/Languages/c/native-kit`. `<project>` is an absolute project path and `<name>` its project name (CMake project name,
module name and package `main` are the same name). Create into an absent destination. Guides:
`SDK/Guides/PORTING_CHECKLIST.md` (the long list), `SDK/Guides/NATIVE_COMPAT.md` (POSIX layer),
`SDK/Guides/NATIVE_KIT.md` (every header, SDL2 table), `SDK/Guides/PORT_LAUNCHER_STANDARD.md` and
`SDK/Guides/PORT_UI_KIT.md` (screens), `SDK/Guides/SYSTEM_CAPABILITIES.md`.

## 1. Qualify the source

Decide before you write anything.

- The licence lets you distribute a build. Keep the licence file and credits untouched. Plan to ship `data/LICENSE` and
  `data/SOURCE.txt` (repository URL, tag, full commit hash) in the package.
- No game data, BIOS, firmware, keys or copyrighted system files in the package. The user supplies data (a file picker
  or a folder on the SD card).
- Pin one release tag and its commit. Never track a branch.
- Cannot work inside a window: `fork`, `vfork`, `exec*`, `system`, `popen`, a second SDL window, Linux `.so` files,
  `mmap` / `mprotect` with `PROT_EXEC` (use `nxn_jit_*`), `thread_local` data unless `"minNative": "1.1"` or newer,
  `romfs:/` (ship files in the package). Calls that cannot work fail with `ENOSYS` and one log line.
  If the program needs one of these in its core design, say so and stop; do not fake it.
- Pick the graphics path: SDL2 (best for most ports), plain GL through the display ABI, or Vulkan with a GL fallback
  (see [3d-game.md](3d-game.md) path B). deko3d is not a path for existing GL ports.

## 2. Prepare the toolchain

From `<kit>`:

```text
python tools/nxv_native doctor
python sdk/native/sysroot/build.py sdl2-nexvyn
```

`doctor` must show no `MISSING` line. The second command builds the kit's SDL2 for windows (SDL 2.28 with the Nexvyn OS
drivers) into `<kit>/build/native-sysroot/windowed`. A windowed build of a project that includes SDL refuses to start
without it. Other libraries come from the sysroot recipes (`python sdk/native/sysroot/build.py --list` shows them: zstd,
lz4, SQLite, libarchive, OpenAL Soft, libiconv, pixman, GLib ...) or from devkitPro (SDL2_mixer, SDL2_image, SDL2_ttf,
freetype, zlib, libpng, mpg123, opus, ...). Pass a different sysroot with `--sysroot <dir>` or `NEXVYN_SYSROOT`.

## 3. Create the project

```text
python tools/nxv_native new <name> --template port --dir <work>
```

The template holds only glue; the upstream source never lives in your project tree under version control.

| File | Purpose |
|---|---|
| `fetch.py` | clones the pinned tag into `./upstream`, checks the commit, applies `patches/*.patch` in name order |
| `CMakeLists.txt` | toolchain, kit libraries, upstream as a subdirectory, the Nexvyn target |
| `patches/` | small patches, one reason each (`0001-short-reason.patch`) |
| `src/` | optional files you add next to the upstream source (a launcher, a glue file) |
| `example-upstream/` | a few lines of SDL2 code that stand in until you fetch; delete it when the real source builds |
| `app.json`, `icon.png`, `lang/*.json` | the package |

Fill in the three values at the top of `fetch.py`, then fetch:

```text
git ls-remote https://github.com/<owner>/<project>.git <tag>      # the commit the tag points to
python fetch.py                                                    # from <project>
```

`fetch.py` stops when the commit differs from the pinned one (a moved tag) and never runs anything from the downloaded
tree. `upstream/` is git-ignored: never commit it.

## 4. Integrate the build

Edit `CMakeLists.txt` in this order (the template already contains each block):

1. Set `PORT_SRC` only if the source is elsewhere. Without `upstream/CMakeLists.txt` the stand-in builds.
2. Switch off what the target cannot do, with the upstream project's own option names (examples: networking, JIT,
   optional audio or video libraries that are not in the kit, tests, installers):

   ```cmake
   set(ENABLE_SDL2_NET OFF CACHE BOOL "" FORCE)
   set(CMAKE_DISABLE_FIND_PACKAGE_FluidSynth ON)
   ```
3. SDL2 comes from `<sysroot>/windowed`, static only. The template makes `SDL2::SDL2` an alias of `SDL2::SDL2-static`
   for upstreams that link `SDL2::SDL2`.
4. `add_subdirectory(${PORT_SRC} upstream EXCLUDE_FROM_ALL)` builds only the target you name.
5. Set `PORT_TARGET` to the upstream executable target (the name in its `add_executable`). The package `main` is
   `<project name>.nxvmod`, so `PORT_TARGET` and `project(<name>)` must be the same name; otherwise rename with
   `set_target_properties(<target> PROPERTIES OUTPUT_NAME <name>)`.
6. Add your own files with `target_sources(<target> PRIVATE src/glue.c)` before `nexvyn_add_nro(...)`.

```cmake
set(PORT_TARGET "<name>")
if(TARGET ${PORT_TARGET})
  nexvyn_add_nro(${PORT_TARGET} TITLE "<Title>" AUTHOR "Upstream authors (port: you)" VERSION "1.0.0")
else()
  message(FATAL_ERROR "target ${PORT_TARGET} does not exist in the upstream project")
endif()
```

`nexvyn_add_nro` builds the windowed module `build/<name>.nxvmod` when the CLI passes `-DNEXVYN_WINDOWED=ON` (it does).
Library sources must compile `-fPIC`; non-PIC or unsupported binary dependencies fail at link or load.

### POSIX gaps: the compatibility layer (optional)

Use it when the source calls `pipe`, `poll`, `mmap`, `ucontext`, `eventfd`, `dlfcn`, signals, or PC-style paths. It is
linked into your module and touches nothing else.

```text
make -C sdk/native/compat           # once, inside the devkitPro shell
```

In `CMakeLists.txt`, uncomment the include and add the link call:

```cmake
include(${NEXVYN_KIT}/compat/cmake/nexvyn-compat.cmake)     # before add_subdirectory
# after the target exists, before nexvyn_add_nro():
nexvyn_use_compat(${PORT_TARGET} STRICT)                    # STRICT: warnings name the replacement for fork, exec, ...
nexvyn_compat_fsmap(${PORT_TARGET})                         # optional: case-insensitive and PC-style path mapping
```

Use `STRICT` while porting to find every process call, then fix them (a thread, an in-process call, `pipe()`).
`dlopen` loads the package's `.nxvlib` files only (setting `native.windowedLibs`); `mmap` is a heap copy, so a huge
sparse reservation fails with `ENOMEM`. The full list is in `NATIVE_COMPAT.md` ("What cannot work", "Limits").

## 5. Patch the platform boundary

Keep patches small, one reason each, and make them from a clean checkout:

```text
# in <project>/upstream, after editing:
git -C upstream diff > patches/0001-data-folder.patch
git -C upstream checkout .
python fetch.py            # reset upstream/ first (delete it), then re-run to test the whole set
```

Do not patch the licence, copyright notices or credits. Prefer the compat layer to a patch; patch only what remains.
Typical reasons:

- **Data folder.** Read and write settings and saves through `SDL_GetPrefPath` (the app's data folder). `SDL_GetBasePath`
  is the package folder and is read-only. Paths cannot escape the app directory; `chdir` is refused (the compat layer
  keeps its own working directory).

  ```c
  char* pref = SDL_GetPrefPath("example", "<name>");          /* NULL on failure: handle it */
  if (pref) { /* build save paths from pref */ SDL_free(pref); }
  ```
- **Leaving.** The close button and the system's quit arrive as `SDL_QUIT`: return from `main` within about five
  seconds, after saving and joining your threads. There is no applet loop to run.
- **Suspend and sleep.** `SDL_APP_WILLENTERBACKGROUND` and `SDL_APP_DIDENTERFOREGROUND` arrive on sleep and the HOME
  menu: pause audio and heavy work, save, and resume only on a deliberate action.
- **Game data.** Search the package folder and the data folder first. For user-supplied data add a launcher screen with
  the OS file picker (`nxn_pick`, `NXN_CAP_PICKER`) or a documented SD folder; see `PORT_LAUNCHER_STANDARD.md`.
- **Threads.** `thread_local` needs `"minNative": "1.1"` or newer (setting `native.windowedTls`, capability
  `NXN_CAP_TLS`). For a single-threaded core a plain static is simpler. `SDL_SetThreadPriority` does nothing. Join
  every thread at exit. Ask for worker cores first with `nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &got)`
  (0 granted: plan for one worker). The hint places `nxn_thread_start` threads only, not `pthread` / `std::thread`.
- **Missing call.** A symbol the host does not offer fails the build's load check (section 8). Replace it, wrap it in
  the compat layer, or `#ifdef __SWITCH__`-style guard it in a patch.

## 6. Video, audio, input

**Video.** One SDL window per app. It uses the content area of the Nexvyn OS window. Resizable and fullscreen windows
follow the content size; a fixed-size window keeps its size and the host scales it.

- `SDL_Renderer` (OpenGL ES 2) works. `SDL_GL_CreateContext` makes the app's context: OpenGL ES (default 2.0, asks for
  3.0, 3.1 or 3.2 work) or core 4.3. No compatibility profile, one context. The window is paced by the OS frame;
  `SDL_GL_SetSwapInterval` succeeds but `SDL_GL_GetSwapInterval()` answers 1.
- Vulkan: create the window with `SDL_WINDOW_VULKAN` and use `SDL_Vulkan_CreateSurface`. If Vulkan is missing, library
  load fails with `Vulkan is not available on this system` (read `SDL_GetError()`). Decide Vulkan or GL before you create
  the window and keep the GL path as the fallback. Destroy the swapchain and surface before the window. Vulkan is on a
  console only through the canary and a load test; a port that uses it is not confirmed.
- Handle resize, fullscreen change and minimum size. Do not busy-wait for frames; the swap paces.

**Audio.** SDL converts any format and rate. The stream is a push stream with at most two SDL buffers queued
(`SDL_AudioSpec.samples`); there is no capture. OpenAL Soft takes its device from SDL2: call `SDL_Init(SDL_INIT_AUDIO)`
first.

**Input.** An SDL port makes SDL its input owner:

- Do not call `nxn_input_poll`, `nxn_input_touch` or `nxn_input_key_held` anywhere in the program; mixing both layers is
  not supported (each keeps its own pressed state).
- Call `SDL_Init(SDL_INIT_JOYSTICK | SDL_INIT_GAMECONTROLLER)` and read the pad through SDL: one pad, 16 buttons (the
  `NXN_BTN_*` order), 4 axes, the game controller mapping is built in, empty while the window has no focus. Touch gives
  `SDL_FINGER*` events (SDL also makes mouse events from them); mouse, keyboard and `SDL_TEXTINPUT` after
  `SDL_StartTextInput` work.
- Every action must be reachable with the pad alone and have a touch alternative. Do not bind HOME, minus hold or L+R
  hold (the OS's).
- Engines that need a mouse and keyboard from a pad (strategy, RPG, shooters) can use `<nexvyn/nxn_port_input.h>`
  (profiles `NXN_PI_PROFILE_RTS`, `_CRPG`, `_FPS`, `_GAMEPAD`, one event stream from `nxn_pi_poll_event`) instead of
  SDL for input. That makes the `nxn_*` layer the input owner: then call no SDL input. This recipe has no verified
  recipe for running both at once; choose one.
- Rumble: `nxn_rumble(strength, ms)` (`NXN_CAP_RUMBLE`), allowed while focused.

## 7. Screens, texts, manifest

- Launcher, settings, overlay and mapping screens: Dear ImGui plus the OS frame layer, see `PORT_UI_KIT.md`. The game's
  picture keeps its own look. Only add screens a user needs: data selection, settings, controls, an overlay to leave.
- Texts: `lang/*.json` in eight languages (en, tr, de, es, fr, ja, ko, zh) with the same keys and placeholders; read them
  with `nxn_tr`. Upstream texts stay upstream.
- `app.json`: id, name, author, category (`games` for a game port), `"runtime": "native"`, `"mode"` (`fullscreen` for a
  game, `window` for a tool), `"minNative"` set to the newest call you use, `"permissions"` only for what you need
  (`"network"` is required before BSD sockets work; without it every call fails with `EACCES`). For a heavy fullscreen
  port add `"memory"` (MB) and `"fullscreenPause": true`. A port that needs one large contiguous block can set
  `"allocator": "system"` (OS 1.4.71 and newer).
- Ship `data/LICENSE` and `data/SOURCE.txt`. Optional `data/` and `romfs/` folders are packed next to the module.

## 8. Build, check, package

From `<kit>`:

```text
python tools/nxv_native build <project> --sysroot <sysroot>
python tools/nxv_native check-win <project>/build/<name>.nxvmod
python tools/nxv_native check-design <project>
python tools/nxv_i18n.py --check <project>
python tools/nxv_native package <project>
```

`build` runs the load check (`check-win`): every import must be offered by Nexvyn OS. It lists the missing ones;
remove, replace, wrap them in the compat layer or patch them out. Require a successful exit and the checked `.nxvmod`
line; never accept an old binary after a failed build. A faulting symbol after a "missing symbol" list means an
unsupported library: check the sysroot recipes. Keep the split `.nxvmod.debug` of every release and test
`python tools/nxv_native symbolize <report>` once on a known frame.

`package` writes `build/<name>.nxvapp`. Check that it contains the module, icon, locales, licence files and the data
the port needs. Signing covers the file manifest; Store packages may be unsigned. Run the checks on the module from the
last successful build, never from an old binary.

## 9. Test

Run in the emulator first, then on a console. Test handheld and docked, with a pad, with touch only, and with a USB
keyboard and mouse. Open the performance panel with Ctrl+Alt+P and note the hardware beside every number. Close with
the window button and with the app's own exit: the log ends with `ended` and there is no crash report in
`System/Logs/Crashes`. Test an update over an installed older version and a fresh install. Report only what you ran.

## Performance budget

Port profile: 192 MB, 60 fps. Bound work and use streaming where useful; prefetch is advisory, never proof that data is
ready. Read `nxn_memory_budget_get` at start where available and size caches from `available_bytes`. Open and close the
app ten times: memory must stay flat.

These are proposed device targets, not measurements: frame work P95 <= 16.667 ms at 60 Hz; late presents <= 1%; resize
request-to-present P95 <= 50 ms; launch-to-window <= 50 ms; memory growth <= ~43 KB per open/close cycle after warm-up;
GPU lock wait P95 <= 5 ms. There is no guaranteed RAM allocation per app. Host or emulator results are never device
measurements.

## Checklist

- [ ] Licence checked; source pinned to a tag and commit in `fetch.py`; `upstream/` is not committed; patches are small
      and each has one reason; licence and credits untouched.
- [ ] `doctor` shows no `MISSING`; the SDL2 sysroot is built; `build` exits 0 with the checked `.nxvmod` line;
      `check-win` passes on that module; `check-design` ran; `package` holds module, icon, locales, licence files.
- [ ] All eight `lang/{en,tr,de,es,fr,ja,ko,zh}.json` files have every used key and identical placeholders.
- [ ] No fork, exec, second window, `PROT_EXEC` or Linux `.so` left in the build.
- [ ] Close, focus loss, suspend and resume: stop heavy work and audio, save, join workers before teardown, reset
      timing, require a deliberate resume.
- [ ] Resize and fullscreen handled; the minimum window size works; no busy loop on swap or on a Busy answer.
- [ ] Held, pressed, released and cancelled input tested separately; one input owner (SDL or `nxn_*`) in the program.
- [ ] Controller, keyboard and touch work in handheld and docked modes; every action reachable with the pad alone.
- [ ] Update over an old version and a fresh install both tested; measure the budget on hardware; remove generated
      build and package files from the source folders.

## Common mistakes

Fetching unpinned sources; checking downloaded upstream code into your project or into a golden; omitting licences or
source references; linking non-PIC or unsupported binary dependencies; expecting paths to escape the app directory;
leaving a process call (`system`, `popen`, `fork`) in the code; mixing SDL input with `nxn_input_*`; calling `nxn_*`
display functions while SDL owns the window; opening a GL context and then asking for Vulkan; shipping game data or
firmware; confusing the stand-in build (`example-upstream/`) with a completed real port.

Evidence and limits of the samples: `SDK/AI/golden/RESULTS.md`. The golden `SDK/Samples/c/golden/native-port/` builds only
the original stand-in; no upstream was fetched or included. This recipe lists work to perform; it is not a claim of
completed device or interactive testing.
