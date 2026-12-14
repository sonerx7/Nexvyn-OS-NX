# Nexvyn OS Native Runtime Limits

Verified limits, defaults, and resource boundaries for windowed native apps (`.nxvmod`).
This guide distinguishes software limits from observations and marks unknown console ceilings **not measured**.

## Memory and heap

| Limit | Value |
|---|---|
| Manifest `memory` bounds & reservation | `app.json` `"memory"` accepts `1`..`16384` MiB (values outside this range are ignored). The start check verifies `available_heap >= requested + reserve`, where `native.memoryReserveMB` defaults to `64` MiB (clamped `16..1024` MiB). With the per-app heap arena enabled, the arena grows on demand and shares the manifest `"memory"` budget with `nxn_vm_*` commits. |
| Free heap | No fixed OS cap (determined by remaining process heap minus the OS reserve; query at runtime via `nxn_memory_budget_get` / `nxn_memory_budget_request`). `~3.2 GB` observed idle (emulator observation, not a console measurement). |
| `nxn_mem_guard` ranges | Max `32` active ranges per app (`4 KiB` page-aligned inside a `malloc` / `memalign` block from the app's own heap; requires `NXN_CAP_GUARD_PAGES`). |

## Threads, stacks, TLS, and CPU

| Limit | Value |
|---|---|
| Threads per app (tracked / untracked) | Tracked at the same time: `256` (OS 1.5.1; it was `64` and counted every thread ever created). A thread whose end is proven (joined, or ended and confirmed by the kernel) leaves the table at the app's next thread creation. Beyond `256` at once, extra threads are untracked (logged once in the app log; no fixed OS software cap; kernel `InfoType_ResourceLimit` ceiling **not measured**), and the app's code and heap stay mapped until OS exit. `pthread_detach` works since OS 1.5.1: the OS joins a detached thread once it ends (handle, stack and libnx record freed); up to `512` detached threads may wait to end at once. |
| Thread stack sizes | Main thread: `512 KiB` default, configurable via `app.json` `"mainStackKiB"` (`256..8192 KiB`, rounded up to a multiple of `4 KiB`; invalid/out-of-range values are ignored). `pthread` / `std::thread` without a stack size: `128 KiB`, or `app.json` `"threadStackKiB"` (`128..8192 KiB`, rounded up to a multiple of `4 KiB`; OS 1.5.1; explicit sizes are never changed). `nxn_thread_start` default: `256 KiB` (`4 KiB` aligned). Audio callback thread: `64 KiB`; compat timer thread: `16 KiB`; compat coroutine default: `64 KiB` (min `8 KiB`). Worker stack requests have no fixed OS upper cap (compat `getrlimit(RLIMIT_STACK)` reports the calling thread's real stack from OS 1.5.1, `8 MiB` before; `_SC_THREAD_STACK_MIN` = `16384`). |
| TLS slots (libnx, compat, `PT_TLS`) | libnx: `12` slots process-wide (the OS uses `1` slot; up to `32` slot indices `0..31` are tracked per app and freed on clean release). Compat TLS: max `8` slots (`2` keys currently used internally by the compat layer). `thread_local` (`PT_TLS`): `16` module slots per app (segment max `64 MiB`). |
| CPU cores & worker placement | `4` cores total (fixed Cortex-A57 feature advertisement in `nxn_cpu_info_get` with `NXN_CPU_FLAG_FIXED_FEATURES`; cache line sizes read from `CTR_EL0`). App main thread: core `1` (`native.appCore`). Hinted workers (`nxn_thread_hint_request`): cores `1` and `2` only (`0x6` masked by `InfoType_CoreMask`), priority never above main (`0x2D`). Without a hint, workers requesting the inherited core use `native.workerCore`: from OS 1.5.0 the default (`-3`, auto) puts them on the worker core the main thread does not use (core `2` with the main thread on `1`), or on the default core `0` when no such core is available; `0` restores the old placement. Core `3` belongs to the system. OS 1.5.4: `nxn_cpu_worker_mask()` (`0x6`) and `nxn_thread_set_affinity(thread or NULL, mask)` place any app thread, pthreads included (the compat layer maps `pthread_setaffinity_np` / `sched_setaffinity`); a mask outside cores `1` and `2` is `NXN_ERR_DENIED`. `nxn_thread_set_priority` gives a class: worker `0x3B`, app `0x2E`, audio `0x2D`. Time: read `cntpct_el0` (`armGetSystemTick`), never `cntvct_el0` (trapped on the console, ESR EC 0x18). |
| Wait-on-address & timed condvar | `svcWaitForAddress`, `svcSignalToAddress`, and `pthread_cond_timedwait` are host imports (`<switch/kernel/svc.h>`, `<pthread.h>`); timer resolution and overshoot on console **not measured** (measured via the `thread_timing` example in `sdk/native/examples/thread_timing`). |

## JIT and dynamic libraries

| Limit | Value |
|---|---|
| JIT buffers, bytes, code-memory objects | Max `64` buffers and `512 MiB` total per app (OS 1.5.0; `256 MiB` before; owner setting `native.jitMaxMB`, clamped `64..1024`; `nxn_jit_create` / `nxn_jit_create_near`, subject to available heap minus reserve). System-wide kernel `KCodeMemory` pool limit: `10` objects across all programs (`0xCE01` when exhausted, regardless of free RAM; emulators do not enforce this 10-object limit). Per-consumer cost: `.nxvmod` = `2` objects, each distinct `.nxvlib` = `2` objects, each JIT buffer = `1` object (`2 + 2L + B` total for a windowed app with `L` libraries and `B` JIT buffers; minimum JIT app = `3` objects). `nxn_fault_handler_set` and compat `mmap` / `mprotect` (`PROT_EXEC` rejected with `ENOTSUP`) use `0` objects. External system usage `E`: **not measured**. |
| `.nxvlib` count & lifetime | No explicit list cap; each distinct `.nxvlib` (`nxn_lib_open` / `dlopen`) consumes `2` `KCodeMemory` objects from the system pool (shared with loaded modules and JIT buffers) and cannot share a single `KCodeMemory` object. Available library count on console under other pool use: **not measured**. Libraries with `PT_TLS` share the `16` TLS slots and remain mapped until app exit. Statically link libraries into `.nxvmod` and sub-allocate from `1`–`2` large JIT buffers when possible. |

## Files, descriptors, IPC, and networking

| Limit | Value |
|---|---|
| Open file descriptors (fd) | `sysconf(_SC_OPEN_MAX)` and `RLIMIT_NOFILE` report `1024`; exit cleanup scans `fd = 3..1023`; compat write-open table has `64` slots. Actual newlib `STD_MAX` table size in toolchain headers **not measured**. |
| `poll` `nfds` & `select` | `poll` max `4096` (`nfds > 4096` returns `EINVAL`); `select` bounded by `FD_SETSIZE`. |
| Pipe buffer | `64 KiB`, atomic write threshold `4096` bytes. |
| Sockets | Compat windowed exit-tracking capacity: `256` sockets; excess sockets are not auto-closed at exit. Requires `"network"` permission in `app.json`; `AF_UNIX` is rejected (`EAFNOSUPPORT`). libnx `socketInitializeDefault()` kernel socket cap **not measured**. |
| Max SD card file size | FAT32: `4 GiB - 1` (`0xFFFFFFFF` bytes); exFAT ceiling **not measured**. |
| Package size & entry count | Max unpacked size `1 GiB` (`1ULL << 30`), max file count `20000`. |
| `NXN_DIR_DATA` quota | No enforced quota or file count limit (bounded by SD card free space). |

## Audio, display, and input

| Limit | Value |
|---|---|
| Audio streams, rate, channels, buffer | Max `8` streams per app; sample rate `8000`..`192000` Hz (default `48000`, mixer output `48000` Hz); `1`..`8` channels (default `2`); buffer `<= 16384` frames (default `1024`); ring buffer `96000` frames (`2 s` at `48 kHz`). Physical `>2`-channel output and end-to-end latency **not measured**. |
| Display dimensions & count | `1` display/context per app (`nxn_display_open`); max `4096 x 4096` px (GL FBO and Vulkan swapchain); `0x0` uses the window content size or `1280 x 720`. |
| Advertised GL / GLES versions | OpenGL Core: `4.3`; OpenGL ES: `3.2` (GL dispatch table `4096` slots; `vk_max_major` / `vk_max_minor` read from driver when Vulkan is active). |
| Controllers (pads) | Max `8` pads (`0..7`). |
| Rumble duration | `1`..`2000` ms (`nxn_rumble`: `0` -> `1` ms; `nxn_rumble_pad`: `0` -> `2000` ms; values `>2000` clamped to `2000` ms). |
