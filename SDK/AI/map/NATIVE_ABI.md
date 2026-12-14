# NATIVE_ABI

## Purpose
Defines the frozen C-only Native ABI v1 boundary, struct versioning, capability discovery, and manifest compatibility rules for `.nxvmod` native modules.

## Keys
| symbol/function | header or module | one-line meaning |
|---|---|---|
| `NXN_ABI_VERSION` | `nexvyn_native.h` | Frozen ABI family constant (`1`) |
| `NXN_ABI_GEN` | `nxn_base.h` | Binary ABI generation (`1`), raised only on incompatible changes |
| `NXN_VERSION_MAJOR` / `MINOR` | `nxn_base.h` | Native header version (`1.5`, `NXN_VERSION_STRING` `"1.5"`) |
| `NXN_STRUCT_INIT(type)` | `nxn_base.h` | Zero-initializes a versioned struct and sets its leading `size` field |
| `nxn_result` / `NXN_OK` | `nxn_base.h` | Status codes (`NXN_ERR_INVALID`..`NXN_ERR_LIMIT`, negative on error) |
| `nxn_init` / `nxn_shutdown` | `nxn_app.h` | Initializes/tears down native runtime (already called before `main` in `.nxvmod`) |
| `nxn_run` | `nxn_app.h` | Recommended entry wrapper with crash guard and clean shutdown |
| `nxn_should_quit` | `nxn_app.h` | Per-frame quit check; also signals liveness to watchdog |
| `nxn_app_busy` | `nxn_app.h` | Extends the not-responding deadline (`1..600` s, `NXN_CAP_APP_BUSY`, Native 1.5) |
| `nxn_power_perf_hint` / `nxn_perf_hint` | `nxn_power.h` | `NXN_PERF_NORMAL` / `NXN_PERF_LOADING`: requests official 20 s loading CPU boost (`perf.loadBoost`/`perf.official` stay masters, Native 1.5); `NXN_PERF_CPU_HEAVY` (OS 1.5.4, `NXN_CAP_PERF_CPU_HEAVY`): official CPU 1224 MHz configuration while focused |
| `"grants"` | `app.json` | Optional `["jit", "fault"]` manifest permission gates (`native.windowedJit` / `native.windowedFaultHandler` stay masters; omitted keeps old behavior) |
| `nxn_request_return` | `nxn_app.h` | Sets return reason (`NXN_RETURN_*`) and triggers `nxn_should_quit()` |
| `nxn_caps_get` / `nxn_caps` | `nxn_app.h` | Queries `abi_gen`, native version, `features` (`NXN_CAP_*`), `features2` (`NXN_CAP2_*`, OS 1.5.4), `gfx_apis` (`NXN_GFX_API_*`), and GL/GLES/Vulkan ceilings (no driver start) |
| `nxn_capability_query` / `nxn_gfx_api_query` | `nxn_caps.h` | Header-only inline queries (`NXN_QUERY_*` by name, `nxn_caps_has`, `nxn_caps_has_gfx_api`, `nxn_caps_gfx_version` -> `NXN_OK` or `NXN_ERR_UNSUPPORTED`) |
| `nxn_info_get` / `nxn_info_string` | `nxn_app.h` | Reads hosted flag, theme, accent, confirm/cancel masks, and `NXN_INFO_*` strings |
| `nxn_last_error` | `nxn_app.h` | Per-thread error string for `NXN_ERR_SYSTEM` / `NXN_ERR_IO` |
| `nxn_app_exit` / `nxn_app_info` | `nxn_app_api.h` | Generated C module helpers (`nxn_app_language`, `nxn_app_theme`, `nxn_input_action_down/pressed`, `nxn_system_*`) |
| `nxn_display_*` | `nxn_display.h` | Single-thread EGL/GL display (`open`, `close`, `swap`, `size`, `resize`, `set_interval`, `last_present_ns`, `proc`) |
| `nxn_event_poll` / `nxn_event` | `nxn_event.h` | Window/dock/focus/suspend/theme/menu/power/language event queue (`NXN_CAP_EVENTS`) |
| `nxn_input_*` / `nxn_rumble_pad` | `nxn_input.h` | Pads, touch, USB keyboard/text/OSK, mouse, relative mouse, actions, per-pad motion/sticks/HD rumble |
| `nxn_audio_*` / `nxn_sfx_*` / `nxn_tone` | `nxn_audio.h` | PCM push/callback streams (up to 8), clear, stats, and OS mixer effects (`NXN_CAP_AUDIO`, `NXN_CAP_MIXER`) |
| `nxn_fs_*` / `nxn_dir` | `nxn_fs.h` | Scoped app paths (`NXN_DIR_DATA`, `CACHE`, `BUNDLE`) and serialized read/write/mkdirs helpers |
| `nxn_stream_*` | `nxn_stream.h` | Read-only shared block-cache streaming (`open`, `read`, `prefetch`, `cancel`, `close`, `NXN_CAP_STREAM`) |
| `nxn_time_*` / `nxn_thread_*` / `nxn_memory_budget_*` | `nxn_sys.h` | Clocks, sleep, memory budget, crash-guarded threads, worker hints, thread affinity / class (`nxn_cpu_worker_mask`, `nxn_thread_set_affinity`, `nxn_thread_set_priority`, OS 1.5.4), CPU time, `nxn_trace_begin` / `nxn_trace_end` / `nxn_counter_set` (OS 1.5.4, bit 66), log, perms, notify, clipboard, rumble, picker/grants, savedata |
| `nxn_ui_*` / `nxn_tr*` | `nxn_ui.h` | OS design tokens, system/CJK/icon fonts, icon codepoints, and package translations (`NXN_CAP_UI_TOKENS`, `NXN_CAP_TEXT`) |
| `nxn_nxui_*` | `nxn_nxui.h` | Retained semantic UI layout/focus tree (`nxn_nxui_end_ex` returns `NXN_ERR_UNSUPPORTED` on GL windows) |
| `nxn_os_*` / `nxn_imgui_*` / `nxn_pi_*` / `nxn_scroll_*` | `nxn_os_ui.h`, `nxn_imgui*.h`, `nxn_port_input.h`, `nxn_scroll_physics.h` | Header-only OS ImGui frame/widget kit, font/input/Vulkan helpers, port input profiles/gestures, and inertial scroll math |
| `nxn_menu_*` / `nxn_window_*` / `nxn_dialog` / `nxn_prompt` | `nxn_menu.h`, `nxn_window.h`, `nxn_dialog.h` | Window menu bar (1.1), title/mode/modified control (1.2), `nxn_window_get_mode` (OS 1.5.4), and blocking OS alerts/prompts (1.2) |
| `nxn_app_launch` / `nxn_os_open` / `nxn_launch_arg_get` | `nxn_sys.h` | Open another app, open a path or URL with the system, read the launch argument (`argv[1]`, `NXN_EVENT_OPEN`); kit functions over weak `*_host` imports, `NXN_QUERY_APP_OPEN` (OS 1.5.4) |
| `nxn_cpu_info_get` / `nxn_cpu_info` | `nxn_cpu.h` | Fixed Cortex-A57 features, core/worker masks (`0x6` max), and cache-line sizes from `CTR_EL0` |
| `nxn_jit_*` / `nxn_fault_handler_set` / `nxn_mem_guard` | `nxn_jit.h` | Dual-view RW/RX JIT buffers (incl. 1.4 `nxn_jit_create_near`), AArch64 fault/trap handler (`nxn_v128`), and guard pages |
| `nxn_vm_*` | `nxn_vm.h` | Sparse VM reserve/commit/decommit/protect (1.2), write-watch (1.3), `NXN_VM_AUTO_COMMIT` and `nxn_vm_query` (1.4) |
| `nxn_lib_*` / `nxn_provider_*` | `nxn_lib.h`, `nxn_provider.h` | `.nxvlib` dynamic loader (`NXN_CAP_SHARED_LIBS`) and Runtime Provider ABI v1 / v1.1 surface hooks |
| `nxn_phys_*` / `nxn_nav_*` | `nxn_phys.h`, `nxn_nav.h` | Hosted 3D collision worlds/controllers/triggers (`NXN_CAP_PHYS`) and async nav-grid bake/A*/agents (`NXN_CAP_NAV`) |
| `nxn_vk_available` / `nxn_vk_proc` | `nxn_vk.h` | Weak Vulkan dispatch check (`NXN_CAP_VULKAN` + `NXN_GFX_API_VULKAN`); always keep a GL fallback |
| `ngfx_*` / `nxn_ngfx_backend` | `nexgfx_native.h`, `nexgfx_backend.h` | NexGFX 1.0 PBR scene renderer (`NXN_CAP_NEXGFX`, separate `NGFX_ERR_*` codes) and host backend table |
| `minNative` / `targetNative` | `app.json` | Minimum Native SDK required and tested behavior target (e.g. `"1.4"` for `NXN_FAULT_TRAP`; separate from `minSdk`) |
| `mainStackKiB` / `threadStackKiB` / `memory` / `loadingHint` / `liveResize` / `fullscreenPause` / `vulkan` / `permissions` | `app.json` | Hosted main stack (`256..8192` KiB, default `512`; `threadStackKiB` `128..8192`, default `128`, OS 1.5.1, is the default pthread stack), heap budget (`1..16384` MiB), 120 s load hint, live resize, fullscreen compositor pause, Vulkan check, and `"network"` / `"notifications"` permissions |

## Rules
- C ABI boundary only; no C++ types, exceptions, or `thread_local` may cross `nxn_*` calls.
- Every versioned struct starts with `uint32_t size`; always initialize with `NXN_STRUCT_INIT(type)`.
- Handles (`nxn_display*`, `nxn_audio*`, `nxn_thread*`, `nxn_stream*`, `nxn_jit*`, `nxn_vm_region*`, `nxn_phys_world*`, `nxn_nav*`, `nxn_lib*`, `nxn_provider*`, `ngfx_device*`) are opaque; caller owns input buffers, library owns returned `const char*`.
- ABI v1 (`sdk/native/toolchain/nxn_abi_v1.json`) is append-only; new functions or struct fields (appended at the end, never into padding) require raising `minNative` in `app.json`.
- Check `nxn_caps_get` (`NXN_CAP_*`, `uint64_t` masks) or `nxn_capability_query` before optional calls and always provide a fallback.
- Windowed/fullscreen native apps are in-process `.nxvmod` modules with no kernel memory isolation.
- Full per-header reference: `docs/NATIVE_KIT.md` (Native C API Reference) and per-symbol index: `sdk/public/Reference/NATIVE_API_INDEX.md`.

## Pitfalls
- Confusing `minNative` (Native SDK version, e.g. `"1.2"`) with `minSdk` (script SDK version, e.g. `"1.10"`+ required for native packages).
- Treating `nxn_caps` flags or GL ceilings as hardware guarantees; they are runtime advertisements—always check actual operation results.
- Comparing `ngfx_*` (`NGFX_ERR_*`) return codes against `NXN_ERR_*` values (they are separate enums).
- Omitting `NXN_STRUCT_INIT` or passing `size = 0`, causing `NXN_ERR_INVALID` or fallback defaults.

## See also
- [INDEX](INDEX.md)
- [SYSTEM](SYSTEM.md)
- [LIFECYCLE_WINDOW](LIFECYCLE_WINDOW.md)
- [PACKAGING](PACKAGING.md)
