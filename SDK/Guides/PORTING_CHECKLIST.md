# Native porting checklist

Use this page to port an SDL2, GL or Vulkan game or an emulator to a native Nexvyn OS app, or to write a native app from
scratch. Details for every item are in `NATIVE_GUIDE.md` (first steps) and `NATIVE_KIT.md` (every header and command).
Do the items in order. Report only what you really tested. Build every screen of the port with the [Port UI kit](PORT_UI_KIT.md); the list of system calls a port can use is in [System capabilities](SYSTEM_CAPABILITIES.md).

## 1. Before you start

- [ ] The source is allowed: a licence that lets you distribute it, no game data or firmware in the package, sources pinned
      to a tag and commit (`nxv_native new <name> --template port`).
- [ ] Choose the path: SDL2 (best for most ports; the kit ships an SDL2 for windows), GL through `nxn_display`, NexGFX native,
      or Vulkan (on by default when available, section 6). deko3d is not a path for existing GL ports.
- [ ] Not possible in a window: `fork`, `exec`, `system`, `popen`, a second SDL window, Linux `.so` files, POSIX `PROT_EXEC`
      (use `nxn_jit_*` for code memory, see section 5).

## 2. Build

- [ ] `python tools/nxv_native doctor` shows no `MISSING` line.
- [ ] `python tools/nxv_native build <project> --sysroot <sysroot>`; build the SDL2 once with
      `python sdk/native/sysroot/build.py sdl2-nexvyn`. Libraries go through the sysroot recipes.
- [ ] `build` runs the load check (`check-win`): every import must be offered by the host. Remove or replace what it lists.
- [ ] Keep split debug files for every release. Use `python tools/nxv_native archive-symbols build/<name>.nxvmod.debug
      --symbol-dir <private-root>`, then verify that `nxv_native symbolize <report>` resolves a known frame using the matching build ID.
- [ ] `app.json`: id, name, author, category, `"runtime": "native"`, `"mode"` (`window` or `fullscreen`), `"permissions"`
      (only what the port needs), `"minNative"` and `"minSdk"` (the packer sets sensible values).
- [ ] Texts in all eight required `lang/*.json` dictionaries (en, tr, de, es, fr, ja, ko, zh) for a Store submission.

## 3. Input

- [ ] Every action reachable with the pad alone (the console is mostly used handheld or docked). Use
      `nxn_input_poll` and `NXN_BTN_*`, or the SDL2 controller.
- [ ] Mouse- and keyboard-driven engines (strategy, RPG, shooters): use `<nexvyn/nxn_port_input.h>` with a profile
      (`NXN_PI_PROFILE_RTS`, `_CRPG`, `_FPS`, `_GAMEPAD`) and read one stream with `nxn_pi_poll_event`.
- [ ] Touch: map pinch (zoom), two-finger pan (scroll), two-finger rotate (`NXN_PI_EV_ROTATE`), two-finger tap (right click),
      double tap (`NXN_PI_EV_DOUBLE_TAP`) and long press to engine actions; or read raw fingers with `nxn_input_touch`.
- [ ] Text entry works: `NXN_PI_EV_TEXT` or `SDL_TEXTINPUT` after `SDL_StartTextInput`; the on-screen keyboard opens from the
      helper's `NXN_PI_BIND_TOGGLE_OSK` binding.
- [ ] The user can leave a fullscreen app by holding the minus button for one second; do not bind that.
- [ ] Rumble, if used, goes through `nxn_rumble`.

## 4. Memory and threads

- [ ] Read `nxn_memory_budget_get` at start (check `NXN_CAP_MEMORY_BUDGET`) and pick texture and cache sizes from
      `available_bytes`; `nxn_memory_budget_request` only checks, it never reserves. Handle `malloc` failure.
- [ ] The app shares memory with Nexvyn OS (no isolation). Open and close the app ten times: memory stays flat.
- [ ] Workers: call `nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &got)` before starting them. Treat 0 cores as
      "one worker". Core 0 and 3 are never granted.
- [ ] Measure active workers with interval deltas from `nxn_thread_cpu_ns()` on each worker, where the kernel reports
      the counter. A loading hint via
      `nxn_power_perf_hint(NXN_PERF_LOADING)` requests the existing short loading boost, subject to the user's settings.
- [ ] For sparse guest RAM, request `NXN_VM_NEED_SPARSE` and check `nxn_vm_get` for the actual size, backend and
      `commit_granule`. Commit only RAM. Keep a software page lookup for MMIO, mirrors and unmapped space, and support guest
      access when a reservation fails. Quiesce users of a region before changing its backing. Join guest workers at shutdown.
- [ ] `thread_local` and C++ exceptions need `"minNative": "1.1"` or later (settings `native.windowedTls`,
      `native.windowedEh`); check `NXN_CAP_TLS` and `NXN_CAP_CXX_EXCEPTIONS`.
- [ ] Big saves: use `nxn_fs_*` folders; the system keeps saves safe from truncated copies, but do your own atomic writes
      (write a temp file, then rename).

## 5. Fullscreen and windows

- [ ] Decide `"mode": "fullscreen"` for games. Handle resize, focus loss, suspend and `SDL_QUIT` (or `NXN_EVENT_*`).
- [ ] Set `"fullscreenPause": true` in `app.json` for a fullscreen port that needs free memory: while it is fullscreen and
      focused the shell pauses desktop composition and frees its caches (about 18 MiB measured in the emulator).
- [ ] Recompilers: check `NXN_CAP_JIT` and keep an interpreter for unsupported or exhausted JIT memory. Read both views with
      `nxn_jit_get`. Compute relocations against `rx`, write at the corresponding offset in `rw` between
      `nxn_jit_begin_write` and `nxn_jit_end_write`, and
      publish the entry point after a successful end-write. Synchronize execution with the writer and join all users before
      destroying the buffer.
      For the shared arena (on by default since OS 1.5.0), follow the native kit guide and keep the interpreter path. Validate
      both on the console with the exact same port package.
- [ ] Fastmem fault recovery uses the single handler registered with `nxn_fault_handler_set`. Forward unrelated faults to
      the normal crash path by returning 0. Keep the handler short and use the software memory path when the host denies it.

## 6. Graphics: GL or Vulkan

- [ ] GL (default): the display is OpenGL core 4.x or ES 3.2. Desktop GL ports usually need small changes; the kit links every
      ES 3.2 and OpenGL core 1.0 - 4.3 entry point. Ask `glGetString(GL_VERSION)` and the extensions as on a PC.
- [ ] Vulkan is on by default on an OS build with Vulkan, but only when the driver check at start passes: check `NXN_CAP_VULKAN`. Verified on the
      console with the canary and a GPU load test; ports that use it are not confirmed yet, so do not promise them.
      Check `nxn_vk_available()` and keep GL as the fallback.
- [ ] Record the guest OS capability and the emulator's renderer separately. Compare the port's output in windowed and
      fullscreen modes at the same viewport size. Check text, one-pixel patterns and input after each resize settles.
- [ ] Swapchain rules: `R8G8B8A8_UNORM` + sRGB non-linear, FIFO, 2 or 3 images, usage only color attachment, transfer
      source and transfer destination. Recreate the swapchain on `VK_ERROR_OUT_OF_DATE_KHR` after a resize.
- [ ] Create one `VkPipelineCache` with no initial data; Nexvyn OS saves it between launches, so the second start compiles
      fewer shaders.
- [ ] Validate shaders on the PC: `python tools/nxv_native shader <file> --target gl|vulkan`.
- [ ] Do not busy-wait for frames; keep the frame time under 16.6 ms and let the system pace the swap.

## 7. Test and measure

- [ ] Run the app in the emulator first, then on a console. Test handheld and docked, with a pad, with touch only, and with
      a USB keyboard and mouse.
- [ ] Open the performance panel with Ctrl+Alt+P (or L+R+ZL+ZR): look at frame time and its phases, skipped frames, RAM and
      GPU lock time before and after each change. Note the hardware with every number; emulator fps is not console fps.
- [ ] Recheck audio while the guest is running and while the shell is active. When supported, sample
      `nxn_audio_stats_get` for queue depth and underrun deltas. Treat its `latency_ns` as a queue-plus-mixer estimate.
- [ ] Close the app with the window button and with the app's own exit; the log ends with `ended`. No crash report in
      `System/Logs/Crashes`.
- [ ] Test an update over an installed older version and a fresh install.

## 8. Package and publish

- [ ] `python tools/nxv_native package <project>` gives `build/<name>.nxvapp`; sign it with `--sign key.pem` if you also
      distribute it yourself.
- [ ] For the Store, follow `../Publishing/PUBLISHING.md`: the catalog `sha256` of the exact `.nxvapp` is checked before
      unpacking, so any rebuilt file needs a rebuilt catalog.
- [ ] Screenshots in the English UI, a short honest description, the licence and the source link in the package. Record
      source revision, licence and SHA-256 for each bundled demo and preview. Verify the raw download against the local
      package digest after publishing.
