# System capabilities for native ports

Every system capability a native port can use today, in one place: the header, the calls, a minimal use, the version
that introduced it where the documentation says, and the verification status the documentation records. Names were
checked against the headers of the SDK. This page is an index, not a contract: the headers and the native kit
reference (`NATIVE_KIT.md`) hold the exact rules, limits and return codes. Limits are in [Native runtime limits](NATIVE_LIMITS.md).

How to read **Status**. It is copied from the existing guides and never upgraded here.

- **host**: the host test suite passed.
- **emulator**: ran in the emulator. An emulator proves a code path runs, not that the console behaves the same.
- **console**: ran on a console. `NOT_RUN` means no console run is recorded.
- "not stated": the guides record no status for it. Test on your target and record the result with its environment.

Rules that hold for every item:

- Check the capability bit first (`nxn_caps_get`, field `features`, `NXN_CAP_*`; or `nxn_capability_query` from
  `nxn_caps.h` for the JIT, guard, fault, TLS, GL, GLES, NexGFX, Vulkan and auto-commit queries). Keep a slower path
  for `NXN_ERR_UNSUPPORTED`.
- Capabilities added from Nexvyn OS 1.5.4 on live in `features2` (`NXN_CAP2_*`, bits 64-127). Test them by name with
  `nxn_capability_query(NXN_QUERY_...)` or `nxn_caps_has(&caps, NXN_QUERY_...)`; an older system answers
  `NXN_ERR_UNSUPPORTED` (it never writes `features2`).
- A stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED` for most windowed-only calls.
- Set `"minNative"` in `app.json` to the version of the newest call you use.
- Headers are under `<nexvyn/...>`; `<nexvyn/nexvyn_native.h>` includes the common ones.

```c
nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
if (nxn_caps_get(&caps) == NXN_OK && (caps.features & NXN_CAP_JIT)) { /* use the JIT path */ }
```

## 1. Code memory and faults

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| JIT buffers (`NXN_CAP_JIT`) | `nxn_jit.h` | `nxn_jit_create`, `nxn_jit_create_near`, `nxn_jit_get`, `nxn_jit_begin_write`, `nxn_jit_end_write`, `nxn_jit_destroy` | Native 1.1; near buffers 1.4; on by default since OS 1.4.4 | host; near buffers ran on an emulator; console `NOT_RUN` |
| Shared code arena | `nxn_jit.h` (same calls) | none: ordinary buffers share code-memory objects | on by default since OS 1.5.0 (`native.jitArena`) | physical-console acceptance open |
| Virtual memory reserve, commit, query (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | `nxn_vm.h` | `nxn_vm_reserve`, `nxn_vm_get`, `nxn_vm_commit`, `nxn_vm_decommit`, `nxn_vm_protect`, `nxn_vm_release`, `nxn_vm_watch`, `nxn_vm_watch_collect`, `nxn_vm_write`, `nxn_vm_query` | auto-commit, `nxn_vm_query` 1.4 | host; `nxn_vm_query` ran on an emulator; fault-dependent parts console `NOT_RUN` |
| Fault handler (`NXN_CAP_FAULT_HANDLER`) | `nxn_jit.h` | `nxn_fault_handler_set` | Native 1.1; BRK / UDF traps 1.4 | host; console `NOT_RUN` |
| Guard pages (`NXN_CAP_GUARD_PAGES`) | `nxn_jit.h` | `nxn_mem_guard` (`NXN_GUARD_OFF`, `_NOACCESS`, `_READONLY`) | Native 1.1; on by default since OS 1.4.4 | console `NOT_RUN` |

One purpose each:

- `nxn_jit_*` gives executable memory as two views: write through `rw`, run from `rx`.
- The shared arena lets small live buffers share one code-memory object; it needs no code change. Keep the
  interpreter fallback and use `"jitArena": false` in settings only to compare. A kernel pool of 10 code-memory
  objects is shared by every program.
- `nxn_vm_reserve` reserves a large address range; sparse backends commit RAM only; `NXN_VM_AUTO_COMMIT` commits a
  granule on first touch. `nxn_vm_query` lists free and used ranges of the process.
- `nxn_fault_handler_set` installs the one app handler for data aborts and traps (fastmem, debug hooks).
- `nxn_mem_guard` makes a 4 KiB-aligned part of the app's own heap inaccessible or read-only.

```c
nxn_jit* j = NULL; nxn_jit_info in = NXN_STRUCT_INIT(nxn_jit_info);
if (nxn_jit_create(256 * 1024, &j) == NXN_OK && nxn_jit_get(j, &in) == NXN_OK) {
    nxn_jit_begin_write(j);
    /* emit code through in.rw; compute pc-relative data against in.rx */
    nxn_jit_end_write(j, 0, 0);          /* 0, 0: the whole buffer; run only after this */
    ((void (*)(void))in.rx)();
    nxn_jit_destroy(j);                  /* no thread may still run code in it */
}

nxn_vm_region* vm = NULL;
if (nxn_vm_reserve(1ull << 30, NXN_VM_AUTO_COMMIT | NXN_VM_NEED_SPARSE, &vm) == NXN_OK) {
    nxn_vm_info vi = NXN_STRUCT_INIT(nxn_vm_info);
    if (nxn_vm_get(vm, &vi) == NXN_OK) ((uint8_t*)vi.base)[0] = 1;   /* committed on first touch */
    nxn_vm_release(vm);
}

static int on_fault(nxn_fault* f, void* user) { (void)f; (void)user; return 0; /* 0: normal crash path */ }
nxn_fault_handler_set(on_fault, NULL);
```

Manifest gates: `"grants": ["jit", "fault"]` (Native 1.5) requires the matching entry besides the global setting;
a manifest without `"grants"` keeps the setting-only rule. Details, backends, auto-commit refusal reasons, trap rules
and the x17 rule: [Native VM, JIT and fault traps](NATIVE_VM_AND_FAULTS.md).

## 2. Threads, CPU and responsiveness

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| Threads | `nxn_sys.h` | `nxn_thread_start`, `nxn_thread_join` | not stated | not stated |
| CPU info | `nxn_cpu.h` | `nxn_cpu_info_get` | add-on after ABI v1 | host; timing probes in the `thread_timing` example, console numbers not measured |
| Thread hints | `nxn_sys.h` | `nxn_thread_hint_request` (`NXN_THREAD_HINT_NORMAL`, `NXN_THREAD_HINT_THROUGHPUT`) | not stated | not stated |
| Thread placement and class (`NXN_CAP_THREAD_AFFINITY`, `NXN_CAP_THREAD_CLASS`) | `nxn_sys.h` | `nxn_cpu_worker_mask`, `nxn_thread_set_affinity`, `nxn_thread_set_priority` (`NXN_THREAD_CLASS_WORKER`, `_APP`, `_AUDIO`); compat `pthread_setaffinity_np`, `sched_setaffinity` | OS 1.5.4 | host; emulator run in the 1.5.4 notes; console `NOT_RUN` |
| Thread CPU time | `nxn_sys.h` | `nxn_thread_cpu_ns` | N6 add-on | not stated; zero where the kernel does not report it |
| Busy signal (`NXN_CAP_APP_BUSY`) | `nxn_app.h` | `nxn_app_busy` | Native 1.5 | host; console `NOT_RUN` |
| Performance hint | `nxn_power.h` | `nxn_power_perf_hint` (`NXN_PERF_NORMAL`, `NXN_PERF_LOADING`) | Native 1.5 | host; console `NOT_RUN` (the guides disagree on emulator runs: treat as not run) |
| CPU-heavy official profile (`NXN_CAP_PERF_CPU_HEAVY`) | `nxn_power.h` | `nxn_power_perf_hint(NXN_PERF_CPU_HEAVY)`: CPU 1224 MHz, lower GPU, no overclock | OS 1.5.4 | host; emulator: `NXN_ERR_UNSUPPORTED`; console `NOT_RUN` |
| Power state (`NXN_CAP_POWER_STATE`) | `nxn_power.h` | `nxn_power_get`, `NXN_EVENT_POWER` | Native 1.2 | not stated |

- `nxn_thread_start` starts a worker with a name that shows in crash records; core 3 belongs to the system.
- `nxn_cpu_info_get` returns features, core masks and cache line sizes for code dispatch and cache maintenance.
- `nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &got)` asks for worker cores; it is advisory; 0 granted
  cores means one worker. Call it before starting the workers; `nxn_thread_hint_request(0, NXN_THREAD_HINT_NORMAL, NULL)`
  clears it.
- `nxn_app_busy(seconds)` (1 to 600) tells the not-responding check that a known long job is running. It does not
  replace polling events. `nxn_power_perf_hint(NXN_PERF_LOADING)` requests the existing short loading boost and obeys
  the user's settings.

```c
nxn_cpu_info ci = NXN_STRUCT_INIT(nxn_cpu_info);
if (nxn_cpu_info_get(&ci) == NXN_OK && (ci.features & NXN_CPU_FEAT_CRC32)) use_crc32();

nxn_thread_hint_priority got = NXN_THREAD_HINT_NORMAL;
uint32_t workers = nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &got);
if (workers == 0) workers = 1;

nxn_power_perf_hint(NXN_PERF_LOADING);
nxn_app_busy(60);                        /* before a long, healthy load */
```

## 3. Memory

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| Memory budget (`NXN_CAP_MEMORY_BUDGET`) | `nxn_sys.h` | `nxn_memory_budget_get`, `nxn_memory_budget_request` | Native 1.2 | not stated |
| Clocks and temperature (`NXN_CAP_POWER_THERMAL`) | `nxn_sys.h` | `nxn_power_thermal_get` (read only) | OS 1.5.1 | emulator: `NXN_ERR_UNSUPPORTED`; console `NOT_RUN` |
| App heap and manifest `"memory"` | `app.json` | `"memory"` (MiB, 1 to 16384) | not stated | not stated |
| Allocator choice | `app.json` | `"allocator": "arena"` or `"system"` | OS 1.4.71 | not stated |

- The app's `malloc` comes from its own heap, returned in one step when the app ends clean. `"memory"` is the heap the
  app wants: if it is not free at start the OS says so and does not open the app.
- `"allocator": "system"` selects the OS heap for an app that needs one large contiguous block; `"arena"` asks for
  the arena. The field beats the global settings; the launch log names the allocator used.
- `nxn_memory_budget_get` reads an advisory snapshot (`available_bytes`); `nxn_memory_budget_request` only checks
  a desired size and never reserves.

```c
nxn_memory_budget mb = NXN_STRUCT_INIT(nxn_memory_budget);
size_t cache = 64u << 20;
if (nxn_memory_budget_get(&mb) == NXN_OK && mb.available_bytes < 2 * (uint64_t)cache) cache = 16u << 20;
```

## 4. Graphics, window and fullscreen

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| OpenGL core / ES (`NXN_CAP_GL_CORE`, `NXN_CAP_GLES`) | `nxn_display.h` | `nxn_display_open`, `nxn_display_close`, `nxn_display_swap`, `nxn_display_size`, `nxn_display_resize`, `nxn_display_set_interval`, `nxn_display_last_present_ns`, `nxn_display_proc` | Native 1.0 | advertised: core 4.3, ES 3.2; not stated beyond that |
| Vulkan (`NXN_CAP_VULKAN`) | `nxn_vk.h` | `nxn_vk_available`, `nxn_vk_proc` | Native 1.2 | console: the canary example and a GPU load test passed; ports that use it are not confirmed |
| NexGFX (`NXN_CAP_NEXGFX`) | `nexgfx_native.h` | `ngfx_*` | Native 1.1 | not stated |
| Window control (`NXN_CAP_WINDOW_CTL`) and fullscreen | `nxn_window.h` | `nxn_window_set_title`, `nxn_window_set_mode` (`NXN_WIN_NORMAL`, `_MAXIMIZED`, `_FULLSCREEN`), `nxn_window_set_modified` | Native 1.2 | not stated |
| Window mode read (`NXN_CAP_WINDOW_MODE_GET`) | `nxn_window.h` | `nxn_window_get_mode` (mode and content size) | OS 1.5.4 | host; emulator run in the 1.5.4 notes |
| User-visible folders (`NXN_CAP2_DOCUMENTS`, bit 67, `NXN_QUERY_DOCUMENTS`) | `nxn_fs.h`, `nxn_sys.h` | `NXN_DIR_DOCUMENTS` in `nxn_fs_*` (`Documents/<app name>`); `nxn_save_path` returns `Saved Games/<app name>` for a new app | OS 1.5.4 | host test only; not run on a console |
| Open, launch, receive files (`NXN_QUERY_APP_OPEN`, bit 65) | `nxn_sys.h`, `nxn_event.h`, `app.json` `fileTypes` | `nxn_app_launch`, `nxn_os_open`, `nxn_launch_arg_get`, `NXN_EVENT_OPEN`, `argv[1]` | OS 1.5.4 | host tests; emulator fixture in the 1.5.4 notes; not run on a console |
| Trace markers and counters (`NXN_CAP2_TRACE`, bit 66) | `nxn_sys.h` | `nxn_trace_begin`, `nxn_trace_end`, `nxn_counter_set` | OS 1.5.4 | host test only; not run on a console |
| Fullscreen pause | `app.json` | `"fullscreenPause": true` | not stated | about 18 MiB freed, measured in the emulator |
| Events | `nxn_event.h` | `nxn_event_poll` (`NXN_EVENT_RESIZE`, `_QUIT`, `_FOCUS`, `_DOCK`, `_SUSPEND`, `_RESUME`, `_THEME`, `_MENU`, `_POWER`, `_LANGUAGE`, `_OPEN` from OS 1.5.4) | Native 1.0 to 1.2 | not stated |

```c
nxn_display* d = NULL; uint32_t w = 0, h = 0;
if (nxn_display_open(NULL, &d) == NXN_OK) {
    nxn_display_size(d, &w, &h);
    nxn_display_set_interval(d, 1);
}
if (nxn_vk_available()) { /* create the Vulkan instance through nxn_vk_proc; keep GL as the fallback */ }
nxn_window_set_mode(NXN_WIN_FULLSCREEN);       /* the user leaves with the minus hold: never bind it */
```

Vulkan swapchain rules, the pipeline cache and shader checks are in the [porting checklist](PORTING_CHECKLIST.md)
section 6 and [Graphics and UI frameworks](GRAPHICS_AND_UI_FRAMEWORKS.md). Screens a port draws: [Port UI kit](PORT_UI_KIT.md).

## 5. Input

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| Pad, touch, keyboard | `nxn_input.h` | `nxn_input_poll`, `nxn_input_touch`, `nxn_input_key_held`, `nxn_input_key_poll`, `nxn_input_text`, `nxn_input_text_request`, `nxn_input_mouse` | 1.0 to 1.1 | not stated |
| User button mapping (`NXN_CAP_INPUT_ACTIONS`) | `nxn_input.h` | `nxn_input_action_buttons` | Native 1.1 | not stated |
| Input router (`NXN_CAP_INPUT_ROUTER`) | `nxn_input.h` | `nxn_input_relative_mouse`, `nxn_input_mouse_delta`, `nxn_input_pad_count`, `nxn_input_pad_poll`, `nxn_input_pad_motion`, `nxn_input_pad_sticks` | Native 1.2 | not stated |
| Rumble (`NXN_CAP_RUMBLE`) | `nxn_sys.h`, `nxn_input.h` | `nxn_rumble`, `nxn_rumble_pad` | Native 1.1 | not stated |
| Port input helper | `nxn_port_input.h` | `nxn_pi_init`, `nxn_pi_update`, `nxn_pi_bind`, `nxn_pi_clear_bindings`, `nxn_pi_apply_profile`, `nxn_pi_poll_event` | not stated | not stated |

`nxn_port_input.h` is header-only: profiles `NXN_PI_PROFILE_GAMEPAD`, `_RTS`, `_CRPG`, `_FPS` turn pad, touch gestures,
keyboard and mouse into one event stream. Rules: [Controls and touch standard](CONTROLS_AND_TOUCH_STANDARD.md).

```c
nxn_input_state in = NXN_STRUCT_INIT(nxn_input_state);
if (nxn_input_poll(&in) == NXN_OK && (in.pressed & NXN_BTN_A)) fire();

nxn_pi_ctx pi;
nxn_pi_init(&pi, NXN_PI_PROFILE_RTS, 1280.0f, 720.0f);
nxn_pi_update(&pi, dt);                  /* polls the pad itself: do not also call nxn_input_poll this frame */
nxn_pi_event ev;
while (nxn_pi_poll_event(&pi, &ev)) { /* NXN_PI_EV_MOUSE_DOWN, NXN_PI_EV_PINCH, ... */ }
```

## 6. Audio and streams

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| PCM streams (`NXN_CAP_AUDIO`) | `nxn_audio.h` | `nxn_audio_open`, `nxn_audio_close`, `nxn_audio_pause`, `nxn_audio_queue`, `nxn_audio_queued_bytes`, `nxn_audio_clear` | Native 1.0; clear 1.1 | not stated; more than two channels on the console `NOT_RUN` |
| Mixer (`NXN_CAP_MIXER`) | `nxn_audio.h` | `nxn_sfx_play`, `nxn_tone`, `nxn_sfx_stop_all` | Native 1.1 | not stated |
| Audio stats | `nxn_audio.h` | `nxn_audio_stats_get` | Native 1.2 | host; `latency_ns` is an estimate, console `NOT_RUN` |
| Block-cache streams (`NXN_CAP_STREAM`) | `nxn_stream.h` | `nxn_stream_open`, `nxn_stream_read`, `nxn_stream_prefetch`, `nxn_stream_cancel`, `nxn_stream_close` | Native 1.2 (`native.stream`, default on) | not stated |
| Files | `nxn_fs.h` | `nxn_fs_path`, `nxn_fs_mkdirs`, `nxn_fs_write`, `nxn_fs_read` | not stated | not stated |

```c
nxn_audio* a = NULL;
if (nxn_audio_open(NULL, &a) == NXN_OK) {            /* NULL: 48 kHz stereo S16, push mode */
    nxn_audio_pause(a, 0);
    nxn_audio_queue(a, pcm, pcm_bytes);
    nxn_audio_stats st = NXN_STRUCT_INIT(nxn_audio_stats);
    if (nxn_audio_stats_get(a, &st) == NXN_OK && st.underruns) slow_down();
}

nxn_stream* s = NULL; uint64_t size = 0, got = 0;
if (nxn_stream_open(NXN_DIR_BUNDLE, "data/big.bin", &s, &size) == NXN_OK) {
    nxn_stream_read(s, 0x8000, buf, 2048, 0, &got);  /* waits for the data if needed */
    nxn_stream_close(s);
}
```

## 7. Files, dialogs, text and UI

| Capability | Header | Calls | Since | Status |
|---|---|---|---|---|
| File and folder picker, kept folder access (`NXN_CAP_PICKER`) | `nxn_sys.h` | `nxn_pick`, `nxn_grant_get`, `nxn_grant_check`, `nxn_grant_revoke` | Native 1.1 | not stated |
| Dialogs (`NXN_CAP_DIALOG`) | `nxn_dialog.h` | `nxn_dialog`, `nxn_prompt` | Native 1.2 | not stated |
| Save folder and backups (`NXN_CAP_SAVEDATA`) | `nxn_sys.h` | `nxn_save_path`, `nxn_save_backup`, `nxn_save_restore`, `nxn_save_backup_get`, `nxn_save_backup_delete` | Native 1.1 | not stated |
| Localization (`NXN_CAP_TEXT`) | `nxn_ui.h` | `nxn_tr`, `nxn_tr_format` | Native 1.1 | not stated |
| OS look (`NXN_CAP_UI_TOKENS`) | `nxn_ui.h`, `nxn_os_ui.h`, `nxn_nxui.h` | `nxn_ui_tokens_get`, `nxn_os_frame_begin`, `nxn_nxui_tokens_get` | Native 1.1 | not stated |
| Clipboard, notifications, permissions | `nxn_sys.h` | `nxn_clipboard_get`, `nxn_clipboard_set`, `nxn_notify`, `nxn_perm_query`, `nxn_perm_request` | Native 1.1 | not stated |
| Window menu (`NXN_CAP_MENU`) | `nxn_menu.h` | `nxn_menu_set`, `nxn_menu_clear` | Native 1.1 | console `NOT_RUN` |

```c
nxn_pick_params p = NXN_STRUCT_INIT(nxn_pick_params);
p.kind = NXN_PICK_FOLDER; p.flags = NXN_PICK_REMEMBER; p.title = nxn_tr("action.choose_data");
char path[512];
nxn_result r = nxn_pick(&p, path, sizeof path);       /* NXN_ERR_CANCELLED is not an error */
```

The screens that use these are in the [Port UI kit](PORT_UI_KIT.md).

## 8. Crash symbols

A fault in any thread of the app closes its window, writes the crash line to the app log and a report to
`System/Logs/Crashes`; the OS keeps running. Every module link adds a build ID and moves debug information to
`<name>.nxvmod.debug` in the build folder; it is never packaged. Keep it for every release:

```text
python tools/nxv_native archive-symbols build/<name>.nxvmod.debug --symbol-dir <private-root>
python tools/nxv_native symbolize <report>-native.txt --elf build/<name>.nxvmod.debug
```

With a recorded build ID the symbolizer requires the matching ELF. An unresponsive native app gets one all-thread hang
report per episode (Native 1.5). Status: host. See `NATIVE_KIT.md` for the report format.

## 9. Manifest fields that matter to ports

| Field | Purpose | Since |
|---|---|---|
| `runtime`, `mode` | `"native"`; `"window"` or `"fullscreen"` | not stated |
| `minNative`, `targetNative` | Floor and tested level; `"1.4"` or later delivers BRK / UDF traps | traps 1.4 |
| `grants` | `["jit", "fault"]` gates | Native 1.5 |
| `memory` | Heap wanted, MiB | not stated |
| `allocator` | `"arena"` or `"system"` | OS 1.4.71 |
| `permissions` | `"network"`, `"notifications"` | not stated |
| `loadingHint` | Longer not-responding ceiling for a long first frame | SDK 1.13 |
| `fullscreenPause` | Shell frees caches while the app is fullscreen and focused | not stated |
| `vulkan` | Declares a Vulkan-aware module; does not switch Vulkan on | not stated |
| `mainStackKiB` | Main thread stack, 256 to 8192 | Native 1.3 |
| `threadStackKiB` | Default pthread stack, 128 to 8192 | OS 1.5.1 |
| `window` | `width`, `height`, `minWidth`, `minHeight`, `resizable` | not stated |

## 10. Packaging

```text
python tools/nxv_native doctor
python tools/nxv_native build <project> --sysroot <sysroot>
python tools/nxv_native package <project>          # build/<name>.nxvapp
```

`build` runs the load check: every import must be offered by the host. A package is at most 1 GiB unpacked and 20000
files. For the Store follow `../Publishing/PUBLISHING.md`; the catalog `sha256` is checked before unpacking. The
checklist for the whole path is the [Porting checklist](PORTING_CHECKLIST.md).

## Not available

`fork`, `exec`, `system`, `popen`, a second SDL window and POSIX `PROT_EXEC` (use `nxn_jit_*`). Physics and navigation
(`nxn_phys.h`, `nxn_nav.h`) exist for apps that need them and are windowed-only.
