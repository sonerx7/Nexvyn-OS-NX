# Emulator port

Use for a guest CPU or machine frontend with strict frame-time slices: a core (interpreter, later a recompiler), guest
memory, video, audio, input, save states and the port screens, as a native `.nxvmod` window app.

Build in this order. Each step must run before the next one starts: interpreter, then video and audio, then input
and screens, then save states, then (only if the interpreter is too slow) JIT and fast memory. Every optional OS
feature has a capability check and a software fallback.

Conventions: run script commands from `<repo>`. Run native commands from `<kit>`, which means
`SDK/Languages/c/native-kit`. `<project>` is an absolute project path and `<name>` its project name. Create into an
absent destination. Headers: `<kit>/sdk/native/include/nexvyn/`. Guides: `SDK/Guides/NATIVE_KIT.md` (every header),
`SDK/Guides/NATIVE_VM_AND_FAULTS.md`, `SDK/Guides/PORT_UI_KIT.md`, `SDK/Guides/PORTING_CHECKLIST.md`,
`SDK/Guides/SYSTEM_CAPABILITIES.md`.

## 1. Scope and legal limits

- Ship the emulator only. No BIOS, firmware, keys or game data in the package. The user picks their files with
  `nxn_pick` (see the file section below). Include the licence and the source link in the package (`data/LICENSE`,
  `data/SOURCE.txt` with the repository URL, the tag and the commit).
- Never promise a speed. Emulator and host results are never device measurements.

## 2. Create

```text
python tools/nxv_native new <name> --template emu-skeleton --dir <work>
```

The `emu-skeleton` template gives `src/cpu.h` and `src/cpu.cpp` (a toy ISA with a per-frame cycle budget) and a
`src/jit_memory.*` placeholder. Its stock `main.cpp` is a console program that imports libnx; a window module cannot.
Replace `main.cpp` and delete `jit_memory.*` (the JIT wrapper below replaces them). The UI helpers come from the `app`
template (`src/imgui_gl_glue.cpp`, Dear ImGui under `<kit>/sdk/native/sysroot/vendor/imgui`): create it once and copy
that file.

```text
python tools/nxv_native new scratch-ui --template app --dir <work>
```

`CMakeLists.txt` (the same pieces as the golden `SDK/Samples/c/golden/native-emu/` and the `app` template):

```cmake
cmake_minimum_required(VERSION 3.13)
project(myemu VERSION 1.0.0 LANGUAGES C CXX)
set(NEXVYN_ABI ON CACHE BOOL "" FORCE)
include(${NEXVYN_KIT}/toolchain/nexvyn-native.cmake)

set(IMGUI_DIR ${NEXVYN_KIT}/sysroot/vendor/imgui)
set(IMGUI_SRC ${IMGUI_DIR}/imgui.cpp ${IMGUI_DIR}/imgui_draw.cpp ${IMGUI_DIR}/imgui_tables.cpp ${IMGUI_DIR}/imgui_widgets.cpp
              src/imgui_gl_glue.cpp)
set_source_files_properties(${IMGUI_SRC} PROPERTIES COMPILE_OPTIONS "-w")
set(GLAD_LIB "$ENV{DEVKITPRO}/portlibs/switch/lib/libglad.a")

nexvyn_add_windowed(myemu_win NAME myemu SOURCES src/main.cpp src/cpu.cpp ${IMGUI_SRC} LINK ${GLAD_LIB})
target_include_directories(myemu_win_objects PRIVATE src ${IMGUI_DIR} ${IMGUI_DIR}/backends "$ENV{DEVKITPRO}/portlibs/switch/include")
target_compile_definitions(myemu_win_objects PRIVATE IMGUI_DISABLE_DEFAULT_SHELL_FUNCTIONS)
```

Manifest (`app.json`). Set `minNative` to the newest feature you use (`grants`, `nxn_app_busy` and the loading hint are
Native 1.5). `grants` lists the optional gates the port uses: `"jit"` and `"fault"`. Without a `grants` key the
settings alone decide. A trap (`BRK` / `UDF`) reaches the fault handler only with `targetNative` 1.4 or newer.

```json
{
  "id": "com.example.myemu", "name": "My Emulator Port", "version": "1.0.0", "author": "You",
  "category": "emulator", "type": "app", "runtime": "native", "mode": "window", "main": "myemu.nxvmod",
  "minNative": "1.5", "targetNative": "1.5", "minSdk": "1.10", "targetSdk": "1.16",
  "grants": ["jit", "fault"],
  "memory": 256,
  "vulkan": true,
  "gamepad": true,
  "permissions": [],
  "window": {"width": 960, "height": 600, "minWidth": 480, "minHeight": 320, "resizable": true},
  "perfBudget": {"maxRamMb": 256, "targetFps": 60}
}
```

`memory` (MB, 1 to 16384) is the heap the port wants; it is checked at launch and bounds the memory `nxn_vm_*`
charges. Size it for guest RAM plus caches. `"allocator": "system"` selects the OS heap for a port that needs one very
large contiguous block (OS 1.4.71 and newer). Declare only the permissions you use (`network`, `notifications`).

## 3. Structure and threads

| Thread | Does | Never does |
|---|---|---|
| Main (display owner) | `nxn_event_poll`, `nxn_input_poll` (through `nxn_pi_update`), all GL or Vulkan, `nxn_display_swap`, UI | run guest code in an unbounded loop |
| Emulation | `core.run_frame()` slices, publishes one finished video frame, queues audio | touch GL, wait on the UI |
| Workers (optional) | file scan, ROM load, save writes, `nxn_pick` | block the frame loop |

Start workers with `nxn_thread_start`. Request cores first (advisory, 0 on older hosts: plan for one worker):

```cpp
nxn_thread_hint_priority got = NXN_THREAD_HINT_NORMAL;
uint32_t cores = nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &got);   // before the threads start

nxn_thread_params tp = NXN_STRUCT_INIT(nxn_thread_params);
tp.fn = emu_main; tp.arg = &g_emu; tp.stack_size = 1u << 20; tp.core = -2; tp.name = "emu";
nxn_thread* emu_thread = nullptr;
if (nxn_thread_start(&tp, &emu_thread) != NXN_OK) { /* run slices on the main thread instead */ }
```

Join every thread before you return (`nxn_thread_join`). Join the emulation thread before you destroy a JIT buffer or
release guest memory.

### 3.1 Thread types and priority (OS 1.5.1 facts, not measured on a console)

| Thread | Priority | Core | Placed by the worker hint |
|---|---|---|---|
| App main thread | `0x2D` | `native.appCore` (default core 1), pinned | no |
| `nxn_thread_start` | `0x2D` or lower (throughput hint: `0x30` or lower) | the requested core, pinned | yes |
| `pthread` / `std::thread` | `0x3B` | libnx sets the whole process mask with no preferred core, after the OS chose a core | no (see `native.workerAffinity`) |

- `0x3B` is the only time-sliced priority level. A CPU-bound thread stays at `0x3B`. `0x2D` and higher-priority values
  are only for threads that block every frame.
- `svcSetThreadPriority` called by the app is clamped to `0x2D..0x3F` (`0x2C` is the OS main thread, `0x2B` the audio
  mixer). The first clamp is logged once per app as a warning. The clamp at creation (never above `0x2D`) is unchanged.
- The worker hint and `native.workerCore` reach only `nxn_thread_start` threads (and threads made with the default
  core). They do not place pthreads. The owner setting `native.workerAffinity` does: `free` (default for now: any core of
  the process mask; console logs show the mask `0xf`, so core 0 with the desktop and core 3 with the system are
  included), `app` (cores 1 and 2 only, the kernel balances), `pinned` (one core each, 1 or 2). `app` and `pinned`
  never give core 0 or core 3. The OS default will be chosen after a console measurement.
- `sysconf(_SC_NPROCESSORS_ONLN)` follows that rule (OS 1.5.4, rebuild against the 1.5.4 compat layer): 3 for `free`,
  2 for `app` and `pinned`. Size worker pools from it, not from a fixed 4. `sigaltstack` returns success without
  installing an alternate stack: handlers run on the faulting thread's own stack.
- OS 1.5.4 (check `NXN_CAP_THREAD_AFFINITY` / `NXN_CAP_THREAD_CLASS`): a thread places itself with
  `nxn_thread_set_affinity(NULL, mask)` (mask inside `nxn_cpu_worker_mask()`, `0x6`; core 0 or 3 is `NXN_ERR_DENIED`)
  and picks a class with `nxn_thread_set_priority(NULL, NXN_THREAD_CLASS_WORKER)`; pthreads too. Upstream
  `pthread_setaffinity_np` / `sched_setaffinity` calls work through the compat layer (rebuild it). Start an emulation
  thread with `nxn_thread_start` and `tp.class_given = 1; tp.thread_class = NXN_THREAD_CLASS_WORKER;` so it time-slices
  instead of holding its core at `0x2D`.
- CPU-bound with a light GPU load: `nxn_power_perf_hint(NXN_PERF_CPU_HEAVY)` (`NXN_CAP_PERF_CPU_HEAVY`, console only)
  asks for the official 1224 MHz CPU configuration while focused (GPU 691.2 docked / 230.4 handheld). Measure the frame
  rate on a console before you keep it.
- Window mode: `nxn_window_get_mode` (`NXN_CAP_WINDOW_MODE_GET`) reads the mode the OS restored; no own file needed.
- ROM from Files: `"fileTypes"` in `app.json`, then `argv[1]` / `nxn_launch_arg_get` and `NXN_EVENT_OPEN` (section 11).
- Time: `armGetSystemTick()` / `mrs cntpct_el0` only. `mrs cntvct_el0` traps on the console (ESR EC 0x18, the crash
  report says "trapped system register access: CNTVCT_EL0") and the emulator does not show it.

### 3.2 Detached threads and stacks

- `pthread_detach` works since OS 1.5.1 (`0`, or `EINVAL` for a null or invalid handle). Before, it returned `ENOSYS`
  and `std::thread::detach()` threw `std::system_error`. The OS joins a detached thread once it ends (handle closed,
  stack and libnx record freed). Up to 512 detached threads may wait to end at once; above that they run and end
  normally, but their handle and stack stay allocated.
- `pthread_create` with `PTHREAD_CREATE_DETACHED` starts the thread detached (libnx ignored the attribute before).
- Default stack of a pthread / `std::thread` that asks for no size: `128 KiB`. Set `"threadStackKiB"` in `app.json`
  (`128` to `8192`, rounded up to `4 KiB`) to change it; explicit sizes are never changed. Stack is real memory (60
  threads x 1 MiB = 60 MiB), so keep the default unless a thread needs more. The main thread has `"mainStackKiB"`.
- An app may have 256 threads tracked at once. Threads whose end is proven leave the table at the next thread
  creation. Above 256 at once the thread is untracked and the app's code and heap stay mapped until the OS restarts.

### 3.3 Measuring threads

- `native.threadStats` (owner setting, default off, read at app start): every 5 s the app's log gets
  Trace rows (OS 1.5.4): when `nxn_capability_query(NXN_QUERY_TRACE)` is `NXN_OK`, wrap hot stages in `nxn_trace_begin("jit_compile")` / `nxn_trace_end()` (one constant name per stage, at most 23 characters, 32 names; never user data such as game titles) and publish queue depths or fps with `nxn_counter_set("shader_queue", n)`. The overlay shows `t name /s avg max` and `c name value` rows for the focused app, the app log the same per 5 s with `native.threadStats`. Measure before and after a change with the same names. Calls are cheap (roughly 150 ns per pair plus two clock reads on a host; not measured on a console) but not free: do not wrap a single instruction.
  `threads: N tracked, M running, K ended and dropped; busiest ...` and up to 8 lines with name, priority, preferred
  core (`-1` none), allowed core mask and CPU % of one core.
- `native.closeSummary` (owner setting, default on, OS 1.5.3): at the normal end of the app: frames, longest frame gap,
  GPU lock wait total, audio underruns, per-thread CPU seconds with priority, core and mask (top 8) and the final
  clocks. `clocks now:` lines (CPU / GPU / MEM MHz and the clock kind) appear while the app draws and when they
  change; read them to see which clock a console run really had (the `start:` clocks are launch-time values). Set
  `false` to turn this off.
- Vulkan ports (OS 1.5.3): the close summary adds a `vulkan:` line (present copy ms avg/p95, wait for rendering,
  pipeline creates with total and worst ms, pipeline cache seed hits) and one `vulkan after 1800 frames:` line. A
  large `pipelines ... worst call` value is a shader compile stall; the driver keeps compiled shaders per app in
  `<app data>/.vk-shaders` (`native.vkShaderCacheMB`, default 128, 0 = off), so a second run should show less.
- Name threads with `pthread_setname_np(thread, name)` (new host import; names over 39 characters are cut; `ESRCH`
  for a thread the app does not track). The name shows in the thread table, crash and hang reports and the stats
  above. Before, every pthread was named `worker`.
- The log of a windowed native app starts with one `start:` line: core masks, worker core, pthread placement mode,
  pthread stack, free heap, memory request, JIT cap, clocks and whether the build has Vulkan.
- `perf.overlay` is also drawn on the full-screen direct path, over the app's frame.

## 4. CPU core

### 4.1 Interpreter first

Keep the loop bounded: it runs a budget of cycles and returns. All guest address checks are overflow safe.

```cpp
static inline bool in_range(uint64_t addr, uint64_t len, uint64_t size) { return len <= size && addr <= size - len; }

struct Core {
    // registers, pc ...
    GuestMem mem;                                       // section 5
    int run(int cycles);                                // runs up to `cycles`, returns how many ran
    void run_frame() { int left = cycles_per_frame; while (left > 0 && !halted) left -= run(left); }
};
```

This is the version that ships first. Everything below is an optimization behind a switch you can turn off.

### 4.2 JIT (optional)

Needs the `jit` grant, `NXN_CAP_JIT` and the system setting `native.windowedJit` (all on by default since OS 1.4.4; an
explicit `false` makes `nxn_jit_*` answer `NXN_ERR_UNSUPPORTED`). A buffer has two views at different addresses: write
through `rw` (never executed), run from `rx` (never written). Compute pc-relative data against `rx`, not `rw`.

```cpp
#include <nexvyn/nxn_caps.h>
#include <nexvyn/nxn_jit.h>

struct JitBuf {
    nxn_jit* h = nullptr; uint8_t* rw = nullptr; uint8_t* rx = nullptr; size_t size = 0, used = 0;
    bool create(size_t bytes) {
        if (nxn_capability_query(NXN_QUERY_JIT) != NXN_OK) return false;     // interpreter only
        if (nxn_jit_create(bytes, &h) != NXN_OK) { h = nullptr; return false; }
        nxn_jit_info in = NXN_STRUCT_INIT(nxn_jit_info);
        if (nxn_jit_get(h, &in) != NXN_OK) { nxn_jit_destroy(h); h = nullptr; return false; }
        rw = (uint8_t*)in.rw; rx = (uint8_t*)in.rx; size = (size_t)in.bytes;
        return true;
    }
    using Entry = void (*)();
    // Emit one block: `fn(rw_ptr, rx_ptr)` writes code through rw_ptr and returns its length. Returns the address
    // to run, or nullptr when the buffer is full (flush the block cache or fall back to the interpreter).
    template <class Emit> Entry emit(size_t max, Emit fn) {
        if (used + max > size) return nullptr;
        nxn_jit_begin_write(h);                                              // not a lock: you serialize writers
        size_t n = fn(rw + used, rx + used);                                 // relocate pc-relative data for rx
        nxn_jit_end_write(h, used, n);                                       // clean dcache, invalidate icache; run only after
        Entry entry = (Entry)(rx + used);
        used += (n + 15) & ~(size_t)15;
        return entry;
    }
    void destroy() { if (h) nxn_jit_destroy(h); h = nullptr; }              // no thread may still run code in it
};
```

Rules:

- Limits: ordinary buffers and arena backing objects share a budget of 64 objects and 512 MiB per app (OS 1.5.0; 256 MiB before). A kernel pool
  of 10 code-memory objects is shared by every program. Allocate one or two large buffers and sub-allocate inside the
  port.
- Shared code arena: small buffers share one code-memory object and each keeps its own rw / rx offsets. It is on by
  default since OS 1.5.0 and needs no code change. Opting out is a system setting (`{"native":{"jitArena":false}}` in the
  OS settings file), not an `app.json` key. Use it only to compare. If padding or mapping prevents admission, the
  ordinary path is tried.
- `nxn_jit_create_near(bytes, anchor, max_distance, &h)` places the rx view within `max_distance` (at most 128 MiB) of
  an anchor function so direct `B` / `BL` reach it. `NXN_ERR_NO_MEMORY` means no window: use a smaller buffer or an
  indirect branch.
- Serialize writes and execution yourself. No thread may run code in a buffer while it is rewritten or destroyed.
  Publish the entry point only after `nxn_jit_end_write` succeeded.
- Pass the real written range to `nxn_jit_end_write(h, offset, len)`: cache maintenance covers only that range. `len` 0
  means from `offset` to the end of the buffer (the whole buffer when `offset` is 0), so avoid it for small writes in a
  large buffer.
- Test the JIT path in the emulator with the owner setting `native.jitStrictTest` (OS 1.5.4, emulator only): the `rw`
  view becomes a copy and only `nxn_jit_end_write` ranges reach the code, so a missing or short `end_write` (or a
  write through `rx`) shows up there as stale code and a `jitStrictTest` line in `system.log` instead of a console crash.
- Keep x17 out of JIT instructions that may fault: the resume path clobbers it.
- Always keep the interpreter. Choose the engine once at start from `nxn_capability_query`, and fall back when
  `emit` returns `nullptr` or `create` failed. Console verification of JIT is `NOT_RUN`; do not claim it.

## 5. Guest memory

Sparse guest RAM: reserve a large address range, commit only what the guest maps. Choose the best available backend
and fall back down a ladder. `nxn_vm.h` is not in the umbrella header; include it directly.

```cpp
#include <nexvyn/nxn_vm.h>

struct GuestMem {
    uint8_t* base = nullptr; uint64_t size = 0, granule = 0;
    nxn_vm_region* vm = nullptr; bool sparse = false, auto_commit = false, can_protect = false;

    bool init(uint64_t bytes) {
        if (nxn_capability_query(NXN_QUERY_VM_AUTO_COMMIT) == NXN_OK &&
            nxn_vm_reserve(bytes, NXN_VM_AUTO_COMMIT | NXN_VM_NEED_SPARSE, &vm) == NXN_OK) { sparse = auto_commit = true; }
        else if (nxn_vm_reserve(bytes, NXN_VM_NEED_SPARSE, &vm) == NXN_OK) { sparse = true; }   // you commit explicitly
        if (vm) {
            nxn_vm_info in = NXN_STRUCT_INIT(nxn_vm_info);
            if (nxn_vm_get(vm, &in) == NXN_OK) {
                base = (uint8_t*)in.base; size = in.bytes; granule = in.commit_granule;
                can_protect = (in.abilities & NXN_VM_CAN_PROTECT) != 0;
                return true;
            }
            nxn_vm_release(vm); vm = nullptr; sparse = auto_commit = false;
        }
        base = (uint8_t*)calloc(1, bytes); size = bytes; granule = 0;                          // flat fallback
        return base != nullptr;
    }
    // Commit when the guest maps a range, never inside the hot access path (a real-time thread must not rely on auto-commit).
    bool ensure(uint64_t off, uint64_t len) {
        if (!sparse || auto_commit || !granule) return true;
        uint64_t lo = off & ~(granule - 1), hi = (off + len + granule - 1) & ~(granule - 1);
        return nxn_vm_commit(vm, lo, hi - lo) == NXN_OK;
    }
    void release() { if (vm) nxn_vm_release(vm); else free(base); vm = nullptr; base = nullptr; }
};
```

Rules (`SDK/Guides/NATIVE_VM_AND_FAULTS.md`):

- Granules: commit is 64 KiB (`NXN_VM_COMMIT_GRANULE`), protect is 4 KiB. `nxn_vm_reserve` rounds up to 64 KiB, at most
  32 GiB, at most 64 regions per app. Read the real size, backend and granule from `nxn_vm_get`.
- Auto-commit (`NXN_VM_AUTO_COMMIT`, `NXN_CAP_VM_AUTO_COMMIT`) commits a zeroed granule on first touch. It needs the
  setting `native.windowedFaultHandler` and the `fault` grant, and it works only on a sparse backend. A refusal
  (`budget`, `kernel` or `busy`) logs one line and takes the crash path; the app fault handler is not called. Pre-commit
  everything a real-time thread touches.
- Keep a software page lookup for MMIO, mirrors and unmapped guest space regardless of the backend. Support guest access
  when a reservation fails.
- Quiesce all users of a region before `nxn_vm_decommit` or `nxn_vm_protect` with `COMMIT` / `REPLACE`.
- Free address ranges and used ranges: `nxn_vm_query(lo, hi, ranges, max, &count)`.
- Write-watch (dirty tracking for JIT invalidation or video RAM) needs `NXN_VM_CAN_PROTECT` and `native.windowedFaultHandler`:
  `nxn_vm_watch(vm, off, bytes)` arms 4 KiB pages, `nxn_vm_watch_collect(vm, offsets, max, &count)` returns and clears the
  dirty page offsets, and the host must write into watched pages with `nxn_vm_write(vm, off, src, bytes)` so they are
  marked dirty. Do not call these from the fault handler.
- Guard pages for your own `malloc` blocks: `nxn_mem_guard(block, offset, len, NXN_GUARD_NOACCESS)` (4 KiB aligned, at
  most 32 ranges, capability `NXN_CAP_GUARD_PAGES`). Guards are not a sandbox.
- Console behaviour of page faults and physical RAM accounting is `NOT_RUN`. An emulator may accept a protection change
  without enforcing it. A run in an emulator proves a code path runs; it does not prove the fault path works.

## 6. Fault handler (fast memory)

Use it when the core maps guest memory at a host address and lets the CPU fault on misses (`fault` grant, capability
`NXN_CAP_FAULT_HANDLER`, setting `native.windowedFaultHandler`). One handler per app, run on the faulting thread.

```cpp
#include <nexvyn/nxn_jit.h>

static bool has_v2(const nxn_fault* f) { return f->size >= sizeof(nxn_fault); }   // check before reading tail fields

static int on_fault(nxn_fault* f, void* user) {          // no nxn_* calls, no malloc, no locks, no blocking
    (void)user;
    if (f->kind == NXN_FAULT_DATA_ABORT && has_v2(f) && f->abort_kind == NXN_FAULT_ABORT_TRANSLATION &&
        in_guest_window(f->addr)) {
        /* emulate this one access in software (read or write f->x[...]), then skip the instruction */
        f->pc += 4;
        return 1;                                         // resume at f->pc
    }
    if (f->kind == NXN_FAULT_TRAP && has_v2(f) && f->trap == NXN_TRAP_BRK) {   // needs targetNative 1.4+
        f->pc += 4;
        return 1;
    }
    return 0;                                             // everything else ends the app through the normal crash path
}

if (nxn_capability_query(NXN_QUERY_FAULT_HANDLER) == NXN_OK) nxn_fault_handler_set(on_fault, nullptr);
else use_software_memory_path();
```

Rules: a trap resumed at the same `pc` that traps again ends the app (skip it or patch the code). `x17` is not
restored on resume. `fpcr`, `fpsr` and `v[0..31]` are restored. A fault inside the handler, inside a system function, or
an instruction abort always ends the app. Hardware breakpoints and single-step are not delivered. Auto-commit and
write-watch faults never reach the handler. Return `0` for faults that are not yours. There is no sandbox promise and
no recovery of arbitrary faults.

## 7. Video (Vulkan with a GL fallback)

Choose the API once, before you open a window (the host Vulkan resolver refuses lookups while a GL display is open, and
acquiring it reserves the window's content producer; the recipe documents no way back to GL in the same run). Start with GL; add Vulkan only when
the GL path is correct.

```cpp
#include <nexvyn/nxn_vk.h>

static bool use_vulkan() {
    if (user_forced_gl()) return false;                  // a setting you store with nxn_fs_write
    return nxn_vk_available();                           // NXN_CAP_VULKAN + NXN_GFX_API_VULKAN + weak nxn_vk_proc
}
// app_main: if (use_vulkan()) init_vulkan(); else init_gl();      // nxn_display_open only on the GL branch
```

If Vulkan initialization fails after you took the lookup, store `renderer=gl` and ask the user to reopen the app. That
is a convention for you to implement; no API switches inside a run.

GL path: open the display, load GL with `nxn_display_proc`, keep one RGBA texture for the guest picture and upload the
last finished frame once per display frame.

```cpp
static GLuint g_tex;
static void video_init(int w, int h) {
    glGenTextures(1, &g_tex); glBindTexture(GL_TEXTURE_2D, g_tex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
}
static void video_present(const uint32_t* rgba, int w, int h, uint32_t win_w, uint32_t win_h) {
    glViewport(0, 0, (GLsizei)win_w, (GLsizei)win_h);
    glClearColor(0, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
    glBindTexture(GL_TEXTURE_2D, g_tex);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, rgba);
    /* draw a textured quad scaled to fit (integer scale when it fits, aspect preserved) */
}
```

Display rules:

- Resize: read `NXN_EVENT_RESIZE`, call `nxn_display_resize` between frames, treat `NXN_ERR_BUSY` as "keep the old
  surface, retry next frame", update viewport and sizes only after `NXN_OK`. The frame loop in [3d-game.md](3d-game.md) (section B3)
  is the pattern.
- Pacing: `nxn_display_swap` paces to the display. For a 30 Hz guest call `nxn_display_set_interval(disp, 2)`.
  `NXN_DISPLAY_NO_VSYNC` publishes the frame and does not wait; it is for fast-forward only, and a fast-forward must not outrun audio pacing.
- Vulkan: the swapchain format is `VK_FORMAT_R8G8B8A8_UNORM` / sRGB non-linear, FIFO present only, 2 or 3 images, usage
  only color attachment, transfer source and transfer destination. Recreate the swapchain on `VK_ERROR_OUT_OF_DATE_KHR`.
  The surface comes from `nxn_vk_proc("nxn_vk_wsi_create_surface")`. Build with `NEXVYN_VK_SHIMS=1` after
  `python sdk/native/sysroot/build.py vulkan-headers`. Full working code: `sdk/native/examples/vk_canary/src/main.c`.
  Create one `VkPipelineCache` with no initial data. Vulkan is verified on a console only with the canary and a load
  test; a game port that uses it is not confirmed.
- Keep one copy of each shader and test both paths with the same guest picture.

## 8. Audio

Open a push stream, queue the guest's samples from the one thread that produces them, and pace the emulation by the
queue depth. The stream opens paused.

```cpp
nxn_audio_params ap = NXN_STRUCT_INIT(nxn_audio_params);
ap.rate = 48000; ap.channels = 2; ap.format = NXN_AUDIO_S16; ap.frames = 1024;      // callback NULL: push mode
nxn_audio* aud = nullptr;
bool have_audio = nxn_audio_open(&ap, &aud) == NXN_OK;                              // NXN_CAP_AUDIO
if (have_audio) nxn_audio_pause(aud, 0);

// emulation thread, once per guest frame (resample to 48000 in the core):
if (have_audio) {
    nxn_audio_queue(aud, pcm, (uint32_t)bytes);             // waits at most 250 ms when the ring is full, then refuses
    while (nxn_audio_queued_bytes(aud) > target_bytes && !stop) nxn_sleep_ns(1000000);   // pace by audio, about 3 frames
}
```

- Pause on the overlay menu and on suspend: `nxn_audio_pause(aud, 1)`. Drop stale audio on a seek, a state load or a
  reset: `nxn_audio_clear(aud)` (only with `NXN_CAP_AUDIO_CLEAR`; from the producer thread).
- A callback stream (`ap.callback`) runs on a library thread: keep it short, no file I/O, never call `nxn_audio_close`
  inside it. Push mode is simpler and is the default for a core that produces audio per frame.
- `nxn_audio_stats_get(aud, &st)` gives `underruns`, `queued_frames` and an estimated `latency_ns`. Sample it while the
  guest runs and while the shell is active.
- Without `NXN_CAP_AUDIO`, run silently; never block waiting for audio.
- `nxn_sfx_play` and `nxn_tone` are for UI sounds only, not for guest audio.

## 9. Input and mapping

`nxn_port_input.h` turns pad, touch, USB keyboard and mouse into one stream. Use `NXN_PI_PROFILE_GAMEPAD` for a
console guest (no bindings; read the pad state directly), or another profile when the guest expects a mouse and
keyboard. `nxn_pi_update` calls `nxn_input_poll` itself: never poll twice in one frame.

```cpp
#include <nexvyn/nxn_port_input.h>

static nxn_pi_ctx g_pi;                                    // large: static, one per app
nxn_pi_init(&g_pi, NXN_PI_PROFILE_GAMEPAD, (float)g_w, (float)g_h);

struct Binding { uint64_t host; uint32_t guest; const char* label_key; };   // one table: input code, mapping screen and help page
static Binding g_map[] = {
    {NXN_BTN_A, 0x01, "act.a"}, {NXN_BTN_B, 0x02, "act.b"}, {NXN_BTN_PLUS, 0x08, "act.start"},
    {NXN_BTN_UP, 0x10, "act.up"}, {NXN_BTN_DOWN, 0x20, "act.down"}, {NXN_BTN_LEFT, 0x40, "act.left"}, {NXN_BTN_RIGHT, 0x80, "act.right"},
};

// every frame, in place of a direct nxn_input_poll:
nxn_pi_update(&g_pi, dt);
uint32_t guest = 0;
for (const Binding& b : g_map) if (g_pi.pad.buttons & b.host) guest |= b.guest;
core.set_pad(guest);
nxn_pi_event ev;
while (nxn_pi_poll_event(&g_pi, &ev)) { /* NXN_PI_EV_KEY_DOWN / TEXT / MOUSE_* for keyboard or mouse guests */ }
```

Mapping rules (full code in `SDK/Guides/PORT_UI_KIT.md` section 6):

- Remap UI: show the table, capture the next press with `g_pi.pad.pressed & (~g_pi.pad.pressed + 1)` (lowest bit), refuse
  reserved input (HOME, minus hold, L+R hold, the top-edge swipe are the OS's), show a conflict notice when one button
  is bound twice, offer reset, and save the table with `nxn_fs_write(NXN_DIR_DATA, "map.bin", ...)`.
- For a mouse or keyboard guest bind with `nxn_pi_bind(&g_pi, NXN_BTN_*, NXN_PI_BIND_KEY | NXN_PI_BIND_MOUSE_BTN |
  NXN_PI_BIND_WHEEL | NXN_PI_BIND_TOGGLE_OSK, code)`, after `nxn_pi_clear_bindings`. At most 32 bindings.
- UI confirm and cancel follow the user's OS mapping (`NXN_ACT_CONFIRM`, `NXN_ACT_CANCEL` in `g_pi.pad.actions_pressed`).
- Touch: every gesture-only action needs a visible button. Track fingers by `nxn_touch.id`. A virtual pad on the touch
  screen must cancel on focus loss and suspend.
- Several controllers: `nxn_input_pad_count()` and `nxn_input_pad_poll(pad, &st)` (`NXN_CAP_INPUT_ROUTER`). Rumble:
  `nxn_rumble(strength, ms)` or `nxn_rumble_pad`.
- Test held, pressed, released and cancelled separately. A cancellation (focus loss, suspend, disconnect) must never
  become a button press.

## 10. Port screens (launcher, settings, overlay, mapping)

Draw every system-facing screen with Dear ImGui plus the OS frame layer (`nxn_os_ui.h`): the launcher with a
primary action, the settings, the in-game overlay, the mapping screen and the dialogs. The guest picture keeps its
own look; mark the source file that draws it with the comment `nxn-design: scene` so the design checker does not apply
the widget rules to it. The rules and complete code for each screen are in `SDK/Guides/PORT_UI_KIT.md`: read sections
1 to 6 and copy its frame loop. The `app` template is a working loop. Minimal overlay (drawn over the last game frame
while the game is paused):

```cpp
#include "imgui.h"
#include "imgui_impl_opengl3.h"
#include <nexvyn/nxn_os_ui.h>

static nxn_ui_tokens g_tok = NXN_STRUCT_INIT(nxn_ui_tokens);      // nxn_ui_tokens_get(&g_tok) at start and on NXN_EVENT_THEME

static void draw_overlay(uint32_t w, uint32_t h) {
    nxn_os_frame_begin_ex(&g_tok, (int)w, (int)h, NXN_OS_FRAME_NO_WINDOW);
    ImGui::SetNextWindowPos(ImVec2(w * 0.5f, h * 0.5f), ImGuiCond_Always, ImVec2(0.5f, 0.5f));
    ImGui::SetNextWindowSize(ImVec2(nxn_os_s(400), 0.0f));
    ImGui::Begin("##pause", NULL, ImGuiWindowFlags_NoDecoration | ImGuiWindowFlags_NoSavedSettings | ImGuiWindowFlags_AlwaysAutoResize);
    nxn_os_card_begin("pause", g_tok, nxn_os_fill());
    nxn_os_text(NXN_OS_TEXT_HEADER, nxn_tr("pause.title"));
    nxn_os_separator(g_tok);
    if (nxn_os_button(nxn_tr("pause.resume"), NXN_OS_BTN_PRIMARY, g_tok, ImVec2(nxn_os_fill(), 0))) close_overlay();
    if (nxn_os_button(nxn_tr("pause.save_state"), NXN_OS_BTN_DEFAULT, g_tok, ImVec2(nxn_os_fill(), 0))) request_save_state();
    if (nxn_os_button(nxn_tr("pause.exit"), NXN_OS_BTN_DESTRUCTIVE, g_tok, ImVec2(nxn_os_fill(), 0))) request_exit();
    nxn_os_card_end();
    ImGui::End();
    nxn_os_frame_end();
    ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());
}
```

Rules: open the overlay from one visible, documented control (never HOME, L+R hold, minus hold or the top-edge swipe).
Pause the game and audio while it is open, clear held buttons and touches when it opens and closes, give the focus to
Resume, and send no input to the game while the overlay has focus. Pixel sizes use `NXN_S()`; add no fonts and set no
`FontGlobalScale`. Every text goes through `nxn_tr` with eight locale files. Run `python tools/nxv_native check-design
<project>`.

## 11. Files, ROMs and save states

- Read-only package files: `NXN_DIR_BUNDLE`. Persistent data: `NXN_DIR_DATA`. Clearable cache: `NXN_DIR_CACHE`. All
  through `nxn_fs_path`, `nxn_fs_mkdirs`, `nxn_fs_write` (complete file, recoverable replacement) and `nxn_fs_read`.
- Games: the user picks them with `nxn_pick` (`NXN_CAP_PICKER`; blocks the calling thread, so call it from a worker;
  `NXN_ERR_CANCELLED` is not an error). `NXN_PICK_FOLDER | NXN_PICK_REMEMBER` keeps access to a folder across runs
  (`nxn_grant_get`, `nxn_grant_check`, `nxn_grant_revoke`).
- Games opened from Files (OS 1.5.4, `NXN_QUERY_APP_OPEN`): list the ROM extensions in `app.json`
  `"fileTypes": [".nes", ".sfc"]`. The OS then opens the port with the ROM's full path (`"sdmc:/..."`) as its launch
  argument: `argv[1]` of `main(argc, argv)` (an upstream frontend that takes the ROM on its command line works as is),
  or `nxn_launch_arg_get(buf, cap)` (length, 0 = none; `NXN_LAUNCH_ARG_MAX + 1` bytes always fit). A ROM opened while
  the port runs arrives as `NXN_EVENT_OPEN` (one window per app; `minNative` 1.1 or later): read it with
  `nxn_launch_arg_get`, then save and load the new game at a frame boundary. Keep `nxn_pick` for the user who starts
  the port without a ROM. On an older OS the calls return `NXN_ERR_UNSUPPORTED` and `argc` is 1.
- Large images: stream them. With `NXN_CAP_STREAM`, `nxn_stream_open(dir, rel, &s, &size)` and
  `nxn_stream_read(s, offset, buf, len, NXN_STREAM_NOWAIT, &got)` on the emulation thread; `NXN_ERR_BUSY` means "not in
  memory yet, retry on a later frame, never spin"; `nxn_stream_prefetch(s, offset, len)` is advisory. Close the stream
  only after all reads returned. Without the capability read the file directly. Do not load a whole large asset as a
  workaround for Busy.
- Battery saves: the user's save folder is `nxn_save_path(path, cap)` (`NXN_CAP_SAVEDATA`); on OS 1.5.4 a new app gets
  `Saved Games/<app name>`, which the user sees in Files, an older app keeps its data folder. Ask for the path, never
  build it. `nxn_save_backup(slot)` makes a named backup. Use a worker thread for these calls.
- User-visible files (screenshots, exported states, dumped media): `NXN_DIR_DOCUMENTS` (`Documents/<app name>`) when
  `nxn_capability_query(NXN_QUERY_DOCUMENTS)` is set, else `NXN_DIR_DATA`. Config, key maps and caches stay in
  `NXN_DIR_DATA` / `NXN_DIR_CACHE`. Clear data and uninstall keep Saved Games and Documents.
- Save states: serialize at a frame boundary on the emulation thread, write on a worker.

```cpp
static bool save_state(Core& core, const char* game_id, int slot) {
    std::vector<uint8_t> blob;
    core.serialize(blob);                                              // versioned: magic, core version, size, CRC
    char dir[96], rel[128];
    snprintf(dir, sizeof dir, "states/%s", game_id);
    snprintf(rel, sizeof rel, "states/%s/slot%d.sta", game_id, slot);
    if (nxn_fs_mkdirs(NXN_DIR_DATA, dir) != NXN_OK) return false;
    return nxn_fs_write(NXN_DIR_DATA, rel, blob.data(), blob.size()) == NXN_OK;
}
```

A state loader must validate magic, version and sizes before it touches core state, and it clears queued audio after
the load. A save write is recoverable but not power-loss durable; write a temp file and rename for data you cannot lose.

## 12. Power, loading and lifecycle

- Loading boost: `nxn_power_perf_hint(NXN_PERF_LOADING)` around ROM load and JIT warm-up (at most 20 s, 60 s cooldown,
  released automatically on focus loss, suspend and quit; release it yourself with `NXN_PERF_NORMAL`). It is a hint;
  the user's settings decide.
- Long loads: call `nxn_app_busy(seconds)` (1 to 600, `NXN_CAP_APP_BUSY`) so the OS does not show "not responding".
  Keep calling `nxn_event_poll` or `nxn_display_swap` on the main thread. `"loadingHint": true` in `app.json` extends
  the ceiling once a frame was shown.
- Battery and docking: `nxn_power_get(&p)` (`NXN_CAP_POWER_STATE`) and `NXN_EVENT_DOCK`. Lower the render scale or
  turn on a frame cap when the battery is low; never change the guest speed silently.
- CPU info: `nxn_cpu_info_get(&info)`; `nxn_thread_cpu_ns()` measures worker load where the kernel reports it.
- Focus loss: pause the emulation, stop audio, cancel input, keep the last frame. Suspend (`NXN_EVENT_SUSPEND`): pause,
  `nxn_audio_pause(aud, 1)`, flush battery saves, stop heavy work. Resume (`NXN_EVENT_RESUME`): queued audio is gone,
  clocks may have jumped, the network may have dropped; resume the guest only on a deliberate user action and reset your
  frame timing.
- Close (`NXN_EVENT_QUIT`, `nxn_should_quit()`): save, set `stop`, join the emulation and worker threads, close the
  stream and audio, destroy JIT buffers, release guest memory, close the display. Return within five seconds.
- What the OS does when you do not return in time: after five seconds the app is stopped, its threads are paused
  for good, and the window closes. The OS then returns the code memory (module, JIT buffers) of a stopped app once no
  thread of it can run again (setting `native.reclaimCrashed`, on by default), and returns the heap once every thread has
  ended. Memory held by threads that never end can stay locked until Nexvyn OS quits, and open files are not reclaimed.
  Do not design around this: join your threads, and treat a forced stop as a bug.

## 13. Capability checks and fallbacks

Read the capabilities once at start and keep a small struct. Never infer a capability from a version number.

```cpp
// needs #include <nexvyn/nxn_vk.h>
struct Caps { bool jit, fault, vm_auto, vulkan, audio, stream, budget, busy, power, picker; };
static Caps probe() {
    Caps c = {};
    nxn_caps n = NXN_STRUCT_INIT(nxn_caps);
    if (nxn_caps_get(&n) != NXN_OK) return c;
    c.jit = (n.features & NXN_CAP_JIT) != 0;          c.fault = (n.features & NXN_CAP_FAULT_HANDLER) != 0;
    c.vm_auto = (n.features & NXN_CAP_VM_AUTO_COMMIT) != 0;
    c.vulkan = nxn_vk_available() != 0;               c.audio = (n.features & NXN_CAP_AUDIO) != 0;
    c.stream = (n.features & NXN_CAP_STREAM) != 0;    c.budget = (n.features & NXN_CAP_MEMORY_BUDGET) != 0;
    c.busy = (n.features & NXN_CAP_APP_BUSY) != 0;    c.power = (n.features & NXN_CAP_POWER_STATE) != 0;
    c.picker = (n.features & NXN_CAP_PICKER) != 0;
    return c;
}
```

| Feature | Check | Fallback |
|---|---|---|
| JIT (`nxn_jit_*`) | `NXN_CAP_JIT`, `nxn_jit_create` result | interpreter |
| Fast memory fault path | `NXN_CAP_FAULT_HANDLER` | software memory path (page table, bounds checks) |
| Auto-commit sparse RAM | `NXN_CAP_VM_AUTO_COMMIT` | `NXN_VM_NEED_SPARSE` with explicit `nxn_vm_commit`, then flat `calloc` |
| Write-watch | `NXN_VM_CAN_PROTECT` in `nxn_vm_info.abilities` | hash or compare code pages on write |
| Vulkan | `nxn_vk_available()` | GL |
| Audio | `NXN_CAP_AUDIO` | run silent |
| Streaming | `NXN_CAP_STREAM` | direct file reads from a worker |
| Memory budget | `NXN_CAP_MEMORY_BUDGET`, `nxn_memory_budget_get` | fixed conservative cache sizes; handle `malloc` failure |
| Busy signal | `NXN_CAP_APP_BUSY` | keep the main thread alive with events and swaps |
| Multi-pad | `NXN_CAP_INPUT_ROUTER`, `nxn_input_pad_count()` | one pad through `nxn_pi_update` |

Memory: read `nxn_memory_budget_get` at start (`available_bytes`) and pick texture, JIT and cache sizes from it.
`nxn_memory_budget_request(bytes)` only checks; it never reserves, and `NXN_OK` is no guarantee. Open and close the app
ten times: memory must stay flat.

## 14. Check and package

From `<kit>`:

```text
python tools/nxv_native build <project>
python tools/nxv_native check-win <project>/build/<name>.nxvmod
python tools/nxv_native check-design <project>
python tools/nxv_native package <project>
python tools/nxv_i18n.py --check <project>
```

`build` runs the load check: every import must be offered by Nexvyn OS. Require a successful exit and the checked
`.nxvmod` line. Keep the split `.nxvmod.debug` file of each release for `python tools/nxv_native symbolize`. The package
holds the module, icon, locales, licence files and no game data.

## Performance budget

Emulator profile: 256 MB, 60 fps. Slice guest work; a guest must never run an unbounded loop on the UI or render
thread. These are proposed device targets, not measurements: frame work P95 <= 16.667 ms at 60 Hz; late presents <= 1%;
resize request-to-present P95 <= 50 ms; launch-to-window <= 50 ms; memory growth <= ~43 KB per open/close cycle after
warm-up; GPU lock wait P95 <= 5 ms. There is no guaranteed RAM allocation per app. Host or emulator results are never
device measurements. Open the on-screen performance panel with Ctrl+Alt+P and note the hardware beside every number.

## Checklist

- [ ] The interpreter runs a known test program to the expected result before any JIT code exists.
- [ ] `build` exits 0 with the checked `.nxvmod` line; `check-win` passes on that module; `check-design` ran; `package`
      holds the module, icon, locales and licence files.
- [ ] All eight `lang/{en,tr,de,es,fr,ja,ko,zh}.json` files have every used key and identical placeholders.
- [ ] The port is correct with JIT, fault handler, auto-commit and Vulkan each switched off (settings `false` or the
      capability missing).
- [ ] Close, focus loss, suspend and resume: stop heavy work and audio, save, join every thread before teardown, require
      a deliberate resume.
- [ ] Resize Busy: old surface kept, retry on a later frame, viewport updated only after success. Never spin on Busy.
- [ ] Held, pressed, released and cancelled input tested separately; controller, keyboard, touch, handheld and docked,
      minimum window size and fullscreen.
- [ ] Audio checked while the guest runs and while the shell is active (queue depth, underruns).
- [ ] Update over an installed older version and a fresh install both tested.
- [ ] Measure the budget on hardware; remove generated build and package files from source folders afterwards.

## Common mistakes

Running the guest unbounded on the UI thread; executing `malloc` memory instead of an `nxn_jit` rx view; rewriting
published code while a thread can execute it; writing pc-relative data for `rw` instead of `rx`; forgetting that
x17 is clobbered on a fault resume; calling `nxn_*` or locking inside the fault handler; relying on guards as a sandbox
or treating arbitrary faults as recoverable; relying on auto-commit in a real-time path; changing the backing of a
region while another thread still reads it; integer overflow in guest address bounds; opening a GL display and then
asking for Vulkan; polling input twice per frame (`nxn_pi_update` already polls); spinning on `NXN_ERR_BUSY`; binding
reserved system buttons; shipping BIOS, firmware or game data.

Evidence and limits of the samples: `SDK/AI/golden/RESULTS.md`. This recipe lists work to perform; it is not a claim of
completed device or interactive testing. The JIT, fault, auto-commit and Vulkan paths are verified on the host only, or
on an emulator for a few calls; console verification is `NOT_RUN`. No snippet here was compiled or run on a console.
