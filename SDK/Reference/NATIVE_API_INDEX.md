# Nexvyn Native C API Index

Complete public symbol index for `<nexvyn/*.h>` (Native SDK `1.5`, frozen ABI `v1`).
Every row maps a public function, header-only inline helper, capability macro, struct, enum, or callback typedef to its header, Native SDK version, requirement, and full documentation section in [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#native-c-api-reference).

- **Count:** 462 public header declarations across 34 headers (`nxn_base.h` and `nexvyn_native.h` hold the base types, version macros and error codes; see the Error codes link below; internal double-underscore header helpers such as `nxn__struct_init` and `nxn_os__*` are omitted because they are private implementation details).
- **Error codes & manifest keys:** see [Error codes](../Guides/NATIVE_KIT.md#error-codes-nxn_result-nxn_baseh), [Native manifest keys](../Guides/NATIVE_KIT.md#native-manifest-keys-appjson), and [NXVAPP_FORMAT.md](../Guides/NXVAPP_FORMAT.md).
- **Compatibility layer:** see [NATIVE_COMPAT.md](../Guides/NATIVE_COMPAT.md).

| Symbol | Kind | Header | Native Version | Capability / Grant | Doc Link |
|---|---|---|---|---|---|
| `nxn_ngfx_backend` | function (`NXN_API`) | `nexgfx_backend.h` | 1.1 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_surface` | struct | `nexgfx_backend.h` | 1.1 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_backend_impl` | struct | `nexgfx_backend.h` | 1.1 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `nxn_ngfx_table` | struct | `nexgfx_backend.h` | 1.1 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_native_version` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_native_error` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device_create` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device_destroy` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device_caps_get` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device_prepare` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_load` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_step` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_info_get` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_chunk_bounds` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_free` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_render` | function | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device_desc` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_device_caps` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_desc` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_status` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_scene_info` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_view` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `ngfx_frame_stats` | struct | `nexgfx_native.h` | 1.0 | `NXN_CAP_NEXGFX` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nexgfx-nexgfx_nativeh-nexgfx_backendh) |
| `nxn_init` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_shutdown` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_run` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_should_quit` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_app_busy` | function (`NXN_API`) | `nxn_app.h` | 1.5 | `NXN_CAP_APP_BUSY` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_request_return` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_caps_get` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_info_get` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_info_string` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_last_error` | function (`NXN_API`) | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_HOSTED` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_RETURN` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_CRASH_GUARD` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_GL_CORE` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_GLES` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_AUDIO` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_TOUCH` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_KEYBOARD` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_APPLET_MODE` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_EVENTS` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_SHARED_LIBS` | capability macro | `nxn_app.h` | 1.0 | `native.windowedLibs` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_WINDOWED` | capability macro | `nxn_app.h` | 1.0 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_AUDIO_CLEAR` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_USB_INPUT` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_POWER_EVENTS` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_NOTIFY` | capability macro | `nxn_app.h` | 1.1 | `"notifications"` permission | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_CLIPBOARD` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_RUMBLE` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_PICKER` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_SAVEDATA` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_PERMISSIONS` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_UI_TOKENS` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_TEXT` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_NEXGFX` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_MIXER` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_INPUT_ACTIONS` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_TLS` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_CXX_EXCEPTIONS` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_JIT` | capability macro | `nxn_app.h` | 1.1 | `native.windowedJit` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_FAULT_HANDLER` | capability macro | `nxn_app.h` | 1.1 | `native.windowedFaultHandler` + `"fault"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_GUARD_PAGES` | capability macro | `nxn_app.h` | 1.1 | `native.windowedGuardPages` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_MENU` | capability macro | `nxn_app.h` | 1.1 | `native.windowMenu`, `minNative >= 1.1` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_UI_FONT_CJK` | capability macro | `nxn_app.h` | 1.1 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_WINDOW_CTL` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_POWER_STATE` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_DIALOG` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_TEXT_REQUEST` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_INPUT_ROUTER` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_STREAM` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_PHYS` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_NAV` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_VULKAN` | capability macro | `nxn_app.h` | 1.2 | `native.vulkanOff != 1` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_MEMORY_BUDGET` | capability macro | `nxn_app.h` | 1.2 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_VM_AUTO_COMMIT` | capability macro | `nxn_app.h` | 1.4 | `native.windowedFaultHandler` + `"fault"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_APP_BUSY` | capability macro | `nxn_app.h` | 1.5 | Capability bit (`nxn_caps.features`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_POWER_THERMAL` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.1) | Capability bit (`nxn_caps.features`), real hardware only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_THREAD_AFFINITY` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.4) | Capability bit (`nxn_caps.features`), bit 46 | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_THREAD_CLASS` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.4) | Capability bit (`nxn_caps.features`), bit 47 | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_PERF_CPU_HEAVY` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.4) | Capability bit (`nxn_caps.features`), bit 48, real hardware only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP_WINDOW_MODE_GET` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.4) | Capability bit (`nxn_caps.features`), bit 49 | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP2_CAPS_V2` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.4) | Capability bit (`nxn_caps.features2`), bit 64 | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `NXN_CAP2_APP_OPEN` | capability macro | `nxn_app.h` | 1.5 (OS 1.5.4) | Capability bit (`nxn_caps.features2`), bit 65 | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_init_params` | struct | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_caps` | struct | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_info` | struct | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_return_reason` | enum | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_info_key` | enum | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_entry_fn` | callback typedef | `nxn_app.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_app_exit` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_app_info` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_app_language` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_app_theme` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_ui_measure_text` | function (app_api) | `nxn_app_api.h` | 1.2 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_ui_button` | function (app_api) | `nxn_app_api.h` | 2.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_ui_label` | function (app_api) | `nxn_app_api.h` | 2.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_input_touch_count` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_input_action_down` | function (app_api) | `nxn_app_api.h` | 2.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_input_action_pressed` | function (app_api) | `nxn_app_api.h` | 2.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_system_ticks_ms` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_system_battery_level` | function (app_api) | `nxn_app_api.h` | 1.0 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#app-nxn_apph-nxn_app_apih) |
| `nxn_audio_open` | function (`NXN_API`) | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_close` | function (`NXN_API`) | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_pause` | function (`NXN_API`) | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_queue` | function (`NXN_API`) | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_queued_bytes` | function (`NXN_API`) | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_clear` | function (`NXN_API`) | `nxn_audio.h` | 1.1 | `NXN_CAP_AUDIO_CLEAR` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_sfx_play` | function (`NXN_API`) | `nxn_audio.h` | 1.1 | `NXN_CAP_MIXER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_tone` | function (`NXN_API`) | `nxn_audio.h` | 1.1 | `NXN_CAP_MIXER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_sfx_stop_all` | function (`NXN_API`) | `nxn_audio.h` | 1.1 | `NXN_CAP_MIXER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_stats_get` | function (`NXN_API`) | `nxn_audio.h` | 1.3 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio` | struct | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_params` | struct | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_stats` | struct | `nxn_audio.h` | 1.3 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_format` | enum | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_audio_callback` | callback typedef | `nxn_audio.h` | 1.0 | `NXN_CAP_AUDIO` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#audio-nxn_audioh) |
| `nxn_capability_query` | inline helper | `nxn_caps.h` | 1.2 | Header-only (`nxn_caps_get`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `nxn_caps_has_gfx_api` | inline helper | `nxn_caps.h` | 1.2 | Header-only (`nxn_caps_get`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `nxn_caps_gfx_version` | inline helper | `nxn_caps.h` | 1.2 | Header-only (`nxn_caps_get`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `nxn_gfx_api_query` | inline helper | `nxn_caps.h` | 1.2 | Header-only (`nxn_caps_get`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `nxn_capability` | enum | `nxn_caps.h` | 1.2 | Header-only (`nxn_caps_get`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `nxn_caps_has` | inline helper | `nxn_caps.h` | 1.5 (OS 1.5.4) | Header-only (filled `nxn_caps`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `NXN_QUERY_CAP_BIT` | inline helper | `nxn_caps.h` | 1.5 (OS 1.5.4) | Header-only (`nxn_capability_query`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#caps-nxn_capsh) |
| `nxn_cpu_info_get` | function (`NXN_API`) | `nxn_cpu.h` | 1.3 | Always (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#cpu-nxn_cpuh) |
| `nxn_cpu_info` | struct | `nxn_cpu.h` | 1.3 | Always (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#cpu-nxn_cpuh) |
| `nxn_dialog` | function (`NXN_API`) | `nxn_dialog.h` | 1.2 | `NXN_CAP_DIALOG` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#dialog-nxn_dialogh) |
| `nxn_prompt` | function (`NXN_API`) | `nxn_dialog.h` | 1.2 | `NXN_CAP_DIALOG` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#dialog-nxn_dialogh) |
| `nxn_dialog_params` | struct | `nxn_dialog.h` | 1.2 | `NXN_CAP_DIALOG` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#dialog-nxn_dialogh) |
| `nxn_display_open` | function (`NXN_API`) | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_close` | function (`NXN_API`) | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_swap` | function (`NXN_API`) | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_size` | function (`NXN_API`) | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_resize` | function (`NXN_API`) | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_set_interval` | function (`NXN_API`) | `nxn_display.h` | 1.3 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_last_present_ns` | function (`NXN_API`) | `nxn_display.h` | 1.3 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_proc` | function (`NXN_API`) | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display` | struct | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_display_params` | struct | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_gfx_api` | enum | `nxn_display.h` | 1.0 | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#display-nxn_displayh) |
| `nxn_event_poll` | function (`NXN_API`) | `nxn_event.h` | 1.0 | `NXN_CAP_EVENTS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#event-nxn_eventh) |
| `nxn_event` | struct | `nxn_event.h` | 1.0 | `NXN_CAP_EVENTS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#event-nxn_eventh) |
| `nxn_event_type` | enum | `nxn_event.h` | 1.0 | `NXN_CAP_EVENTS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#event-nxn_eventh) |
| `nxn_fs_path` | function (`NXN_API`) | `nxn_fs.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#fs-nxn_fsh) |
| `nxn_fs_mkdirs` | function (`NXN_API`) | `nxn_fs.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#fs-nxn_fsh) |
| `nxn_fs_write` | function (`NXN_API`) | `nxn_fs.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#fs-nxn_fsh) |
| `nxn_fs_read` | function (`NXN_API`) | `nxn_fs.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#fs-nxn_fsh) |
| `nxn_dir` | enum | `nxn_fs.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#fs-nxn_fsh) |
| `nxn_imgui_enable_gamepad` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_language` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_ranges` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_text_builder` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_text_generation` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_add_text` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_add_lang_text` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_cjk_ranges` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_add_font` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_text_sync` | inline helper | `nxn_imgui.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_lifecycle` | inline helper | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_input_event` | inline helper | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_hid_key` | inline helper | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_input` | inline helper | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_scroll_position` | struct | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_input_state` | struct | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_lifecycle_state` | struct | `nxn_imgui_input.h` | 1.1 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_imgui_vulkan_init` | inline helper | `nxn_imgui_vk.h` | 1.2 | `NXN_CAP_VULKAN` (header-only) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#imgui-nxn_imguih-nxn_imgui_inputh-nxn_imgui_vkh) |
| `nxn_input_poll` | function (`NXN_API`) | `nxn_input.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_touch` | function (`NXN_API`) | `nxn_input.h` | 1.0 | `NXN_CAP_TOUCH` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_key_held` | function (`NXN_API`) | `nxn_input.h` | 1.0 | `NXN_CAP_KEYBOARD` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_key_poll` | function (`NXN_API`) | `nxn_input.h` | 1.1 | `NXN_CAP_USB_INPUT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_text` | function (`NXN_API`) | `nxn_input.h` | 1.1 | `NXN_CAP_USB_INPUT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_text_request` | function (`NXN_API`) | `nxn_input.h` | 1.1 | `NXN_CAP_TEXT_REQUEST` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_mouse` | function (`NXN_API`) | `nxn_input.h` | 1.1 | `NXN_CAP_USB_INPUT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_action_buttons` | function (`NXN_API`) | `nxn_input.h` | 1.1 | `NXN_CAP_INPUT_ACTIONS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_relative_mouse` | function (`NXN_API`) | `nxn_input.h` | 1.2 | `NXN_CAP_INPUT_ROUTER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_mouse_delta` | function (`NXN_API`) | `nxn_input.h` | 1.2 | `NXN_CAP_INPUT_ROUTER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_pad_count` | function (`NXN_API`) | `nxn_input.h` | 1.2 | `NXN_CAP_INPUT_ROUTER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_pad_poll` | function (`NXN_API`) | `nxn_input.h` | 1.2 | `NXN_CAP_INPUT_ROUTER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_pad_motion` | function (`NXN_API`) | `nxn_input.h` | 1.3 | Windowed (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_rumble_pad` | function (`NXN_API`) | `nxn_input.h` | 1.3 | Windowed (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_pad_sticks` | function (`NXN_API`) | `nxn_input.h` | 1.3 | Windowed (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_input_state` | struct | `nxn_input.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_touch` | struct | `nxn_input.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_key_event` | struct | `nxn_input.h` | 1.1 | `NXN_CAP_USB_INPUT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_mouse` | struct | `nxn_input.h` | 1.1 | `NXN_CAP_USB_INPUT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_pad_state` | struct | `nxn_input.h` | 1.2 | `NXN_CAP_INPUT_ROUTER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_pad_motion` | struct | `nxn_input.h` | 1.3 | Windowed (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_pad_rumble` | struct | `nxn_input.h` | 1.3 | Windowed (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_pad_sticks` | struct | `nxn_input.h` | 1.3 | Windowed (1.3 host) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#input-nxn_inputh) |
| `nxn_jit_create` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit_create_near` | function (`NXN_API`) | `nxn_jit.h` | 1.4 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit_get` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit_begin_write` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit_end_write` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit_destroy` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_fault_handler_set` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_FAULT_HANDLER` + `"fault"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_mem_guard` | function (`NXN_API`) | `nxn_jit.h` | 1.1 | `NXN_CAP_GUARD_PAGES` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit` | struct | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_jit_info` | struct | `nxn_jit.h` | 1.1 | `NXN_CAP_JIT` + `"jit"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_v128` | struct | `nxn_jit.h` | 1.4 | `NXN_CAP_FAULT_HANDLER` + `"fault"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_fault` | struct | `nxn_jit.h` | 1.1 | `NXN_CAP_FAULT_HANDLER` + `"fault"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_fault_fn` | callback typedef | `nxn_jit.h` | 1.1 | `NXN_CAP_FAULT_HANDLER` + `"fault"` grant | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#jit-nxn_jith) |
| `nxn_lib_open` | function (`NXN_API`) | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_lib_sym` | function (`NXN_API`) | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_lib_close` | function (`NXN_API`) | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_lib_error` | function (`NXN_API`) | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_lib_version` | function (`NXN_API`) | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_lib_name` | function (`NXN_API`) | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_lib` | struct | `nxn_lib.h` | 1.0 | `NXN_CAP_SHARED_LIBS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#lib-nxn_libh) |
| `nxn_menu_set` | function (`NXN_API`) | `nxn_menu.h` | 1.1 | `NXN_CAP_MENU` (`minNative >= 1.1`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#menu-nxn_menuh) |
| `nxn_menu_clear` | function (`NXN_API`) | `nxn_menu.h` | 1.1 | `NXN_CAP_MENU` (`minNative >= 1.1`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#menu-nxn_menuh) |
| `nxn_menu_item` | struct | `nxn_menu.h` | 1.1 | `NXN_CAP_MENU` (`minNative >= 1.1`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#menu-nxn_menuh) |
| `nxn_menu_menu` | struct | `nxn_menu.h` | 1.1 | `NXN_CAP_MENU` (`minNative >= 1.1`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#menu-nxn_menuh) |
| `nxn_menu_spec` | struct | `nxn_menu.h` | 1.1 | `NXN_CAP_MENU` (`minNative >= 1.1`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#menu-nxn_menuh) |
| `nxn_nav_bake` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_destroy` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_state` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_cancel` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_path` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_snap` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_block` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_cost` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_unblock` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_add` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_goto` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_stop` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_remove` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_state_get` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_update` | function (`NXN_API`) | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_desc` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_info` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_path_info` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_desc` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_agent_state` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nav_event` | struct | `nxn_nav.h` | 1.2 | `NXN_CAP_NAV` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nav-nxn_navh) |
| `nxn_nxui_tokens_get` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_begin` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_end` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_end_ex` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_release_window` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_row_begin` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_row_end` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_column_begin` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_column_end` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_card_begin` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_card_end` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_scroll_begin` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_scroll_end` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_canvas_begin` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_canvas_end` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_button` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_label` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_badge` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_toggle` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_spacer` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_tabs` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_slider` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_textfield` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_dropdown` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_dialog` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_table` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_virtuallist` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_move_focus` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_activate_focused` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_feed_pointer` | function (`NXN_API`) | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_tokens` | struct | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_typo` | enum | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_nxui_btn_variant` | enum | `nxn_nxui.h` | 1.2 | Windowed (non-GL) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#nxui-nxn_nxuih) |
| `nxn_os_scale` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_imvec4` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_u32` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_lerp_u32` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_shift_u32` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_clear_color` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_default_tokens` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_frame_state` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_s` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_tok` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_sp` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_radius` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_gap` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_font` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_push_role` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_pop_role` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_row_begin` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_row_end` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_fill` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_align_right` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_text_colored` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_text` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_text_wrapped` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_apply_style` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_separator` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_section_label` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_card_stack` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_card_depth` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_card_begin_ex` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_card_begin` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_card_end` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_segmented_tabs` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_switch` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_button` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_dropdown` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_badge` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_progress_bar` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_slider` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_kv_row` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_use_icon` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_use_icons` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_icon` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_icon_button` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_toggle_button` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_select` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_input` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_input_multiline` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_slider_int` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_switch_row` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_labeled_begin` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_labeled` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_sidebar_begin` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_sidebar_end` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_rail_item` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_list_row` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_set_font_uploader` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_set_text_zoom` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_frame_begin_ex` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_frame_begin` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_frame_end` | inline helper | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `NxnOsTouchScroll` | struct | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `NxnOsRowState` | struct | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `NxnOsFrameState` | struct | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `NxnOsCardState` | struct | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_btn_variant` | enum | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_os_text_role` | enum | `nxn_os_ui.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#os_ui-nxn_os_uih) |
| `nxn_phys_world_create` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_world_destroy` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_add_mesh` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_add_box` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_set_pos` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_pos` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_set_layer` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_remove` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_raycast` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_raycast_all` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_sweep_sphere` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_sweep_capsule` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_overlap` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_controller` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_move` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_jump` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_trigger` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_events` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_stats` | function (`NXN_API`) | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_world` | struct | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_hit` | struct | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_controller_desc` | struct | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_state` | struct | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_event` | struct | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_phys_counts` | struct | `nxn_phys.h` | 1.2 | `NXN_CAP_PHYS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#phys-nxn_physh) |
| `nxn_pi_now_ms` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_push` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_clear_bindings` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_bind` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_apply_profile` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_init` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_wrap_angle` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_finish_tap` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_emit_zoom` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_update` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_poll_event` | inline helper | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_binding` | struct | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_event` | struct | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_ctx` | struct | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_profile` | enum | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_pinch_mode` | enum | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_ev_type` | enum | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_pi_bind_kind` | enum | `nxn_port_input.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#port_input-nxn_port_inputh) |
| `nxn_power_get` | function (`NXN_API`) | `nxn_power.h` | 1.2 | `NXN_CAP_POWER_STATE` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#power-nxn_powerh) |
| `nxn_power_perf_hint` | function (`NXN_API`) | `nxn_power.h` | 1.5 | Windowed (`perf.loadBoost` & `perf.official`); `NXN_PERF_CPU_HEAVY` (OS 1.5.4): `NXN_CAP_PERF_CPU_HEAVY` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#power-nxn_powerh) |
| `nxn_power` | struct | `nxn_power.h` | 1.2 | `NXN_CAP_POWER_STATE` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#power-nxn_powerh) |
| `nxn_perf_hint` | enum | `nxn_power.h` | 1.5 | Windowed (`perf.loadBoost` & `perf.official`) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#power-nxn_powerh) |
| `nxn_provider_info` | struct | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider` | struct | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_host` | struct | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_surface` | struct | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_kind` | enum | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_surface_format` | enum | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_query_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_create_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_start_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_stop_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_destroy_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_surface_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_provider_draw_fn` | callback typedef | `nxn_provider.h` | 1.2 | `runtime.providerLoader` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#provider-nxn_providerh) |
| `nxn_scroll_can_move` | inline helper | `nxn_scroll_physics.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#scroll_physics-nxn_scroll_physicsh) |
| `nxn_scroll_release` | inline helper | `nxn_scroll_physics.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#scroll_physics-nxn_scroll_physicsh) |
| `nxn_scroll_step` | inline helper | `nxn_scroll_physics.h` | 1.2 | Header-only | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#scroll_physics-nxn_scroll_physicsh) |
| `nxn_stream_open` | function (`NXN_API`) | `nxn_stream.h` | 1.2 | `NXN_CAP_STREAM` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#stream-nxn_streamh) |
| `nxn_stream_read` | function (`NXN_API`) | `nxn_stream.h` | 1.2 | `NXN_CAP_STREAM` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#stream-nxn_streamh) |
| `nxn_stream_prefetch` | function (`NXN_API`) | `nxn_stream.h` | 1.2 | `NXN_CAP_STREAM` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#stream-nxn_streamh) |
| `nxn_stream_close` | function (`NXN_API`) | `nxn_stream.h` | 1.2 | `NXN_CAP_STREAM` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#stream-nxn_streamh) |
| `nxn_stream_cancel` | function (`NXN_API`) | `nxn_stream.h` | 1.3 | `NXN_CAP_STREAM` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#stream-nxn_streamh) |
| `nxn_stream` | struct | `nxn_stream.h` | 1.2 | `NXN_CAP_STREAM` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#stream-nxn_streamh) |
| `nxn_time_ns` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_time_unix` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_sleep_ns` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_memory_budget_get` | function (`NXN_API`) | `nxn_sys.h` | 1.2 | `NXN_CAP_MEMORY_BUDGET` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_memory_budget_request` | function (`NXN_API`) | `nxn_sys.h` | 1.2 | `NXN_CAP_MEMORY_BUDGET` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_power_thermal_get` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.1) | `NXN_CAP_POWER_THERMAL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_power_thermal` | struct | `nxn_sys.h` | 1.5 (OS 1.5.1) | `NXN_CAP_POWER_THERMAL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_clock_kind` | enum | `nxn_sys.h` | 1.5 (OS 1.5.1) | `NXN_CAP_POWER_THERMAL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_start` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_join` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_cpu_worker_mask` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_AFFINITY` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_set_affinity` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_AFFINITY` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_set_priority` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_CLASS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_class` | enum | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP_THREAD_CLASS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_log` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_log_write` | function (`NXN_API`) | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_perm_query` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_PERMISSIONS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_perm_request` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_PERMISSIONS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_notify` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_NOTIFY` + `"notifications"` permission | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_clipboard_get` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_CLIPBOARD` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_clipboard_set` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_CLIPBOARD` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_rumble` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_RUMBLE` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_pick` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_PICKER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_grant_get` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_PICKER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_grant_check` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_PICKER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_grant_revoke` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_PICKER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_save_path` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_SAVEDATA` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_save_backup` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_SAVEDATA` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_save_restore` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_SAVEDATA` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_save_backup_get` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_SAVEDATA` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_save_backup_delete` | function (`NXN_API`) | `nxn_sys.h` | 1.1 | `NXN_CAP_SAVEDATA` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_hint_host_request` | function (`NXN_API`) | `nxn_sys.h` | 1.2 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_cpu_ns` | function (`NXN_API`) | `nxn_sys.h` | 1.3 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_hint_request` | function | `nxn_sys.h` | 1.2 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_app_launch` | function | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` (kit function; `NXN_ERR_UNSUPPORTED` on an older OS) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_os_open` | function | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` (kit function; `NXN_ERR_UNSUPPORTED` on an older OS) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_launch_arg_get` | function | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` (kit function; `NXN_ERR_UNSUPPORTED` on an older OS) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_app_launch_host` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_launch_arg_get_host` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_os_open_host` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `NXN_LAUNCH_ARG_MAX` | macro | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_QUERY_APP_OPEN` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_memory_budget` | struct | `nxn_sys.h` | 1.2 | `NXN_CAP_MEMORY_BUDGET` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread` | struct | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_params` | struct | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_pick_params` | struct | `nxn_sys.h` | 1.1 | `NXN_CAP_PICKER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_log_level` | enum | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_perm_state` | enum | `nxn_sys.h` | 1.1 | `NXN_CAP_PERMISSIONS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_pick_kind` | enum | `nxn_sys.h` | 1.1 | `NXN_CAP_PICKER` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_hint_priority` | enum | `nxn_sys.h` | 1.2 | Windowed | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_thread_fn` | callback typedef | `nxn_sys.h` | 1.0 | Always | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_counter_set` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP2_TRACE` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_trace_begin` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP2_TRACE` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_trace_end` | function (`NXN_API`) | `nxn_sys.h` | 1.5 (OS 1.5.4) | `NXN_CAP2_TRACE` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#sys-nxn_sysh) |
| `nxn_ui_tokens_get` | function (`NXN_API`) | `nxn_ui.h` | 1.1 | `NXN_CAP_UI_TOKENS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_ui_font_get` | function (`NXN_API`) | `nxn_ui.h` | 1.1 | `NXN_CAP_UI_TOKENS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_ui_icon_code` | function (`NXN_API`) | `nxn_ui.h` | 1.1 | `NXN_CAP_UI_TOKENS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_tr` | function (`NXN_API`) | `nxn_ui.h` | 1.1 | `NXN_CAP_TEXT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_tr_format` | function (`NXN_API`) | `nxn_ui.h` | 1.1 | `NXN_CAP_TEXT` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_ui_tokens` | struct | `nxn_ui.h` | 1.1 | `NXN_CAP_UI_TOKENS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_ui_font` | enum | `nxn_ui.h` | 1.1 | `NXN_CAP_UI_TOKENS` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#ui-nxn_uih) |
| `nxn_vk_proc` | function | `nxn_vk.h` | 1.2 | `NXN_CAP_VULKAN` + `NXN_GFX_API_VULKAN` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vk-nxn_vkh) |
| `nxn_vk_available` | inline helper | `nxn_vk.h` | 1.2 | `NXN_CAP_VULKAN` + `NXN_GFX_API_VULKAN` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vk-nxn_vkh) |
| `nxn_vm_reserve` | function (`NXN_API`) | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_get` | function (`NXN_API`) | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_commit` | function (`NXN_API`) | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_decommit` | function (`NXN_API`) | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_protect` | function (`NXN_API`) | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_release` | function (`NXN_API`) | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_watch` | function (`NXN_API`) | `nxn_vm.h` | 1.3 | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_watch_collect` | function (`NXN_API`) | `nxn_vm.h` | 1.3 | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_write` | function (`NXN_API`) | `nxn_vm.h` | 1.3 | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_query` | function (`NXN_API`) | `nxn_vm.h` | 1.4 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_region` | struct | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_info` | struct | `nxn_vm.h` | 1.2 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_vm_range` | struct | `nxn_vm.h` | 1.4 | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit) | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#vm-nxn_vmh) |
| `nxn_window_set_title` | function (`NXN_API`) | `nxn_window.h` | 1.2 | `NXN_CAP_WINDOW_CTL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#window-nxn_windowh) |
| `nxn_window_set_mode` | function (`NXN_API`) | `nxn_window.h` | 1.2 | `NXN_CAP_WINDOW_CTL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#window-nxn_windowh) |
| `nxn_window_get_mode` | function (`NXN_API`) | `nxn_window.h` | 1.5 (OS 1.5.4) | `NXN_CAP_WINDOW_MODE_GET` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#window-nxn_windowh) |
| `nxn_window_state` | struct | `nxn_window.h` | 1.5 (OS 1.5.4) | `NXN_CAP_WINDOW_MODE_GET` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#window-nxn_windowh) |
| `nxn_window_set_modified` | function (`NXN_API`) | `nxn_window.h` | 1.2 | `NXN_CAP_WINDOW_CTL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#window-nxn_windowh) |
| `nxn_window_mode` | enum | `nxn_window.h` | 1.2 | `NXN_CAP_WINDOW_CTL` | [NATIVE_KIT.md](../Guides/NATIVE_KIT.md#window-nxn_windowh) |
