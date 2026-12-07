# Native C API Coverage: every function, its purpose and an example

This guide lists every public function (and every public helper type that the symbol list counts) of the Native SDK
headers in `<nexvyn/*.h>` (Native SDK 1.5, frozen ABI v1). Each header has one section: a table with one line per
function, then short C (or C++ where the header is C++ only) examples that call every function of that header in a
realistic order.

Where to look next:

- [NATIVE_API_INDEX.md](../Reference/NATIVE_API_INDEX.md): the full symbol table (functions, structs, enums, macros) with
  header, version and requirement for each symbol.
- [NATIVE_KIT.md](NATIVE_KIT.md): the complete contract (threads, memory, limits, manifest keys, build flow).
- The headers themselves: each function carries a "Thread:" and "Memory:" note.

## How to read a section

- The `Function` column is the exact symbol. `Purpose` is one line; the header has the full rules.
- `Needs` is what must be true before the call can work: a capability bit (`NXN_CAP_*` in `nxn_caps.features`), a
  manifest grant, or `Always`. "Header-only" means a `static inline` helper that is compiled into your app and imports
  nothing from the host. `minNative` is the Native SDK version that first had the function.
- Every example assumes `#include <nexvyn/nexvyn_native.h>` (the umbrella header). Headers that the umbrella does not
  include (for example `nxn_app_api.h`, `nxn_nxui.h`, `nxn_port_input.h`, `nxn_vm.h`, `nxn_os_ui.h`) are included in the example
  that needs them. `nxn_os_ui.h`, `nxn_imgui*.h` use Dear ImGui and are C++ only; their examples are C++.
- The examples are complete snippets, not whole apps: a real app wraps them in `nxn_run` (see `nxn_app.h`).

## Rules every example follows

1. **Size-first structs.** Every struct that crosses the API starts with `uint32_t size`. Create it with
   `NXN_STRUCT_INIT(type)` (C: `{.size = sizeof(type)}`, C++: a helper that zero-fills and sets `size`) and then set
   fields. An older app keeps working on a newer system because the library reads and writes only `min(size, own size)`.
2. **Results.** Most functions return `nxn_result`: `NXN_OK` (0) or a negative `NXN_ERR_*`. Always compare with
   `NXN_OK`; treat any other negative value as a plain failure. `nxn_last_error()` has the text of the last
   `NXN_ERR_SYSTEM` or `NXN_ERR_IO`. `ngfx_*` has its own `NGFX_ERR_*` codes: never compare them with `NXN_ERR_*`.
3. **Capability check.** Optional features answer `NXN_ERR_UNSUPPORTED` when absent. Test first, keep a fallback:

   ```c
   static int have_physics(void) {
       nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
       return nxn_caps_get(&caps) == NXN_OK && (caps.features & NXN_CAP_PHYS) != 0;  /* nxn_phys_* is available */
   }
   ```

   `nxn_capability_query(NXN_QUERY_JIT)` (in `nxn_caps.h`) answers a few of them in one call.
4. **minNative.** A function added in a later Native SDK version needs `"minNative"` in `app.json` raised to that version
   (the `minNative` value in each `Needs` cell). An older Nexvyn OS then refuses to load the app with a clean message
   instead of crashing on a missing import. Optional or newer calls can instead be tested with `nxn_caps_get`.
5. **Ownership.** Nothing is allocated for you to free. Out handles are released with the matching close/destroy/free
   call (or when the app ends); returned `const char*` belong to the library.

`nexvyn_native.h` itself holds no function (it only includes the other headers and defines `NXN_ABI_VERSION`).


## `nexgfx_backend.h`

The host-side renderer table behind `ngfx_*`. Apps normally never call it: `ngfx_device_create` already asks the
system for it and falls back to the renderer compiled into the app.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_ngfx_backend` | Returns the OS's NexGFX backend table for a generation, or NULL when the system has none (the app then uses its own renderer). | `NXN_CAP_NEXGFX`; minNative 1.1 |

```c
#include <nexvyn/nexgfx_backend.h>

/* Diagnostics only: which renderer will ngfx_device_create use? */
static void log_ngfx_backend(void) {
    const nxn_ngfx_table* t = nxn_ngfx_backend(NXN_NGFX_BACKEND_GEN);
    if (!t) {
        nxn_log(NXN_LOG_INFO, "no host NexGFX backend: the renderer compiled into the app is used");
        return;
    }
    nxn_log(NXN_LOG_INFO, "host NexGFX backend \"%s\", api %u.%u, surfaces 0x%x", t->name,
            (unsigned)(t->api_version >> 16), (unsigned)(t->api_version & 0xFFFFu), (unsigned)t->surfaces);
}
```

## `nexgfx_native.h`

NexGFX for native apps: load a baked 3D scene (`.nxsc` + `.nxtx`) and draw it with the PBR renderer in the app's own
OpenGL context. One thread (the one whose GL context is current) makes every call. Results are `NGFX_OK` or a negative
`NGFX_ERR_*`.

| Function | Purpose | Needs |
|---|---|---|
| `ngfx_native_version` | Returns the API version of the ngfx library as (major << 16) | minor. | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_native_error` | Returns the text of the last ngfx failure on this thread ("" if none). | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_device_create` | Creates the renderer for the GL context that is current on this thread (needs OpenGL 4.3 core). | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_device_destroy` | Frees the device and every GL object it owns. | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_device_caps_get` | Fills the device's GPU facts (texture formats, anisotropy, GPU bytes, driver strings). | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_device_prepare` | Builds one shader program per call; returns 1 when all programs are ready, 0 while more calls are needed. | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_scene_load` | Starts loading a baked scene on a worker thread (up to 4 scenes per device). | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_scene_step` | Uploads for a time budget (geometry, then textures) and reports the load status; call it every frame while loading. | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_scene_info_get` | Reads the scene's bounds, camera, sun and counts (valid once geometry_ready). | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_scene_chunk_bounds` | Reads the bounding box of one chunk of the scene (for camera paths and tools). | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_scene_free` | Releases one scene handle and its GPU memory. | `NXN_CAP_NEXGFX`; minNative 1.0 |
| `ngfx_render` | Draws sky and scene (PBR, one shadowed sun, ACES tone mapping, optional FXAA) into the target framebuffer. | `NXN_CAP_NEXGFX`; minNative 1.0 |

```c
#include <nexvyn/nexgfx_native.h>

typedef struct Scene3D {
    ngfx_device* dev;
    ngfx_scene scene;
    int prepared;
    float eye[3], yaw, pitch;
} Scene3D;

/* Call once, after nxn_display_open (the GL context must be current on this thread). */
static int scene3d_start(Scene3D* s, const char* nxsc_path, const char* nxtx_path) {
    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    if (nxn_caps_get(&caps) != NXN_OK || !(caps.features & NXN_CAP_NEXGFX)) return -1;  /* no OpenGL 4.3 core */

    uint32_t ver = ngfx_native_version();
    nxn_log(NXN_LOG_INFO, "NexGFX api %u.%u", (unsigned)(ver >> 16), (unsigned)(ver & 0xFFFFu));

    int r = ngfx_device_create(NULL, &s->dev);
    if (r != NGFX_OK) {
        nxn_log(NXN_LOG_ERROR, "ngfx_device_create: %s", ngfx_native_error());
        return r;
    }
    ngfx_device_caps dc = NXN_STRUCT_INIT(ngfx_device_caps);
    if (ngfx_device_caps_get(s->dev, &dc) == NGFX_OK) nxn_log(NXN_LOG_INFO, "GL %s on %s", dc.gl, dc.device);

    ngfx_scene_desc sd = NXN_STRUCT_INIT(ngfx_scene_desc);
    sd.scene_path = nxsc_path;
    sd.texture_path = nxtx_path;
    r = ngfx_scene_load(s->dev, &sd, &s->scene);
    if (r != NGFX_OK) {
        nxn_log(NXN_LOG_ERROR, "ngfx_scene_load: %s", ngfx_native_error());
        ngfx_device_destroy(s->dev);
        s->dev = NULL;
    }
    return r;
}

/* Every frame: finish shader build, stream the scene in, draw. Returns 0 while loading or after a good frame. */
static int scene3d_frame(Scene3D* s, nxn_display* d) {
    uint32_t done = 0, total = 0;
    if (!s->prepared) {  /* one shader link per call: show a progress bar with done/total */
        int p = ngfx_device_prepare(s->dev, &done, &total);
        if (p < 0) { nxn_log(NXN_LOG_ERROR, "prepare: %s", ngfx_native_error()); return p; }
        s->prepared = (p == 1);
    }

    ngfx_scene_status st = NXN_STRUCT_INIT(ngfx_scene_status);
    ngfx_scene_step(s->dev, s->scene, 2000000ull /* ~2 ms of uploads */, &st);
    if (st.failed) { nxn_log(NXN_LOG_ERROR, "scene: %s", st.error); return -1; }

    if (st.geometry_ready && s->eye[0] == 0.0f && s->eye[1] == 0.0f && s->eye[2] == 0.0f) {
        ngfx_scene_info info = NXN_STRUCT_INIT(ngfx_scene_info);
        if (ngfx_scene_info_get(s->dev, s->scene, &info) == NGFX_OK && info.has_camera) {
            for (int i = 0; i < 3; i++) s->eye[i] = info.camera[i];
            s->yaw = info.camera[3];
            s->pitch = info.camera[4];
        }
        float bmin[3], bmax[3];
        if (info.chunks > 0 && ngfx_scene_chunk_bounds(s->dev, s->scene, 0, bmin, bmax) == NGFX_OK) {
            nxn_log(NXN_LOG_INFO, "chunk 0 height %.1f", (double)(bmax[1] - bmin[1]));
        }
    }

    uint32_t w = 0, h = 0;
    nxn_display_size(d, &w, &h);
    ngfx_view v = NXN_STRUCT_INIT(ngfx_view);
    v.eye[0] = s->eye[0]; v.eye[1] = s->eye[1]; v.eye[2] = s->eye[2];
    v.yaw = s->yaw; v.pitch = s->pitch; v.fov_deg = 60.0f;
    v.width = w; v.height = h;
    v.flags = NGFX_VIEW_SHADOWS | NGFX_VIEW_FXAA;
    ngfx_frame_stats fs = NXN_STRUCT_INIT(ngfx_frame_stats);
    if (s->prepared) ngfx_render(s->dev, s->scene, &v, &fs);  /* render needs prepare to have returned 1 */
    return nxn_display_swap(d);
}

static void scene3d_stop(Scene3D* s) {
    if (!s->dev) return;
    ngfx_scene_free(s->dev, s->scene);
    ngfx_device_destroy(s->dev);
    s->dev = NULL;
}
```

## `nxn_app.h`

Lifecycle, capabilities, system information and the return to Nexvyn OS. Inside Nexvyn OS `nxn_init` has already run
when `main` starts.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_init` | Reads the hand-off, opens the log and marks the launch as running (safe to call twice; already done inside Nexvyn OS). | Always; minNative 1.0 |
| `nxn_shutdown` | Writes the final return record and closes everything nxn_* opened. | Always; minNative 1.0 |
| `nxn_run` | Recommended entry: nxn_init, then your entry function inside a crash guard, then nxn_shutdown. | Always; minNative 1.0 |
| `nxn_should_quit` | True once the app should end (close request, nxn_request_return, a crashed worker); call it once per frame. | Always; minNative 1.0 |
| `nxn_app_busy` | Suppresses the not-responding dialog for 1..600 seconds while the app does known heavy work. | `NXN_CAP_APP_BUSY`; minNative 1.5 |
| `nxn_request_return` | Records why the app ends (reason, code, optional message) and makes nxn_should_quit true. | Always; minNative 1.0 |
| `nxn_caps_get` | Fills the capability snapshot (NXN_CAP_* bits, OpenGL/GLES/Vulkan version ceilings, SDK version). | Always; minNative 1.0 |
| `nxn_info_get` | Fills theme, accent colour and the user's confirm/cancel button masks. | Always; minNative 1.0 |
| `nxn_info_string` | Returns app id, versions, language, user name or theme as a read-only string. | Always; minNative 1.0 |
| `nxn_last_error` | Returns the text of the last NXN_ERR_SYSTEM or NXN_ERR_IO on this thread. | Always; minNative 1.0 |

```c
#include <nexvyn/nexvyn_native.h>

static int app_main(int argc, char** argv) {
    (void)argc; (void)argv;

    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    if (nxn_caps_get(&caps) != NXN_OK) return 1;
    nxn_info info = NXN_STRUCT_INIT(nxn_info);
    nxn_info_get(&info);
    nxn_log(NXN_LOG_INFO, "%s %s on OS %s (native %s), language %s, user %s, dark=%u",
            nxn_info_string(NXN_INFO_APP_ID), nxn_info_string(NXN_INFO_APP_VERSION),
            nxn_info_string(NXN_INFO_OS_VERSION), nxn_info_string(NXN_INFO_NATIVE_VERSION),
            nxn_info_string(NXN_INFO_LANGUAGE), nxn_info_string(NXN_INFO_USER_NAME), (unsigned)info.theme_dark);

    nxn_display* d = NULL;
    if (nxn_display_open(NULL, &d) != NXN_OK) {
        nxn_log(NXN_LOG_ERROR, "display: %s", nxn_last_error());
        nxn_request_return(NXN_RETURN_ERROR, 2, "The display could not be opened.");  /* shown by Nexvyn OS */
        return 2;
    }

    if (caps.features & NXN_CAP_APP_BUSY) nxn_app_busy(30);  /* a long first-time load: no "not responding" */
    /* ... load assets ... */

    while (!nxn_should_quit()) {  /* once per frame; also pumps system messages */
        /* ... poll input, draw ... */
        nxn_display_swap(d);
    }
    nxn_display_close(d);
    nxn_request_return(NXN_RETURN_NORMAL, 0, NULL);
    return 0;
}

int main(int argc, char** argv) {
    nxn_init_params p = NXN_STRUCT_INIT(nxn_init_params);
    p.standalone_id = "com.example.demo";  /* only used when not started by Nexvyn OS */
    return nxn_run(argc, argv, app_main, &p);
}

/* The same without nxn_run (for example to install your own crash handling): */
static int main_manual(void) {
    nxn_init_params p = NXN_STRUCT_INIT(nxn_init_params);
    p.flags = NXN_INIT_NO_CRASH_HANDLER;
    if (nxn_init(&p) != NXN_OK) return 1;
    int rc = app_main(0, NULL);
    nxn_shutdown();
    return rc;
}
```

## `nxn_app_api.h`

Generated cross-runtime helpers (opt-in header, not part of the umbrella). Include `nexvyn_native.h` first so the typed
`nxn_ui_tokens_get(nxn_ui_tokens*)` of `nxn_ui.h` wins over the legacy declaration in this header. Windowed apps only.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_app_exit` | Asks the OS to close this application cleanly. | Windowed; minNative 1.0 |
| `nxn_app_info` | Returns opaque, read-only manifest information of the app (id, version, build, runtime). | Windowed; minNative 1.0 |
| `nxn_app_language` | Returns the current 2-letter system language code ("en", "tr", ...). | Windowed; minNative 1.0 |
| `nxn_app_theme` | Returns the current theme name ("dark", "light", "high-contrast"). | Windowed; minNative 1.0 |
| `nxn_ui_measure_text` | Returns the logical width and height of a string at a font size (opaque host result). | Windowed; minNative 1.2 |
| `nxn_ui_button` | Declares an NXUI semantic button with touch, gamepad focus and a localized label; true when activated. | Windowed; minNative 2.0 |
| `nxn_ui_label` | Declares an NXUI label with a typography role (largeTitle, title, body, caption). | Windowed; minNative 2.0 |
| `nxn_input_touch_count` | Returns the number of active touches on the content surface. | Windowed; minNative 1.0 |
| `nxn_input_action_down` | Non-consuming: is the system-mapped action ("confirm", "cancel", "menu", "up", ...) held now? | Windowed; minNative 2.0 |
| `nxn_input_action_pressed` | Non-consuming: did the system-mapped action go down in this input frame? | Windowed; minNative 2.0 |
| `nxn_system_ticks_ms` | Returns a monotonic millisecond timer since system start. | Windowed; minNative 1.0 |
| `nxn_system_battery_level` | Returns the battery percentage 0..100. | Windowed; minNative 1.0 |

```c
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_app_api.h>

static void quick_helpers(void) {
    const char* lang = nxn_app_language();
    const char* theme = nxn_app_theme();
    const void* manifest = nxn_app_info();  /* opaque, read-only, never freed */
    int32_t t0 = nxn_system_ticks_ms();
    int32_t battery = nxn_system_battery_level();
    nxn_log(NXN_LOG_INFO, "lang %s theme %s manifest %p tick %d battery %d%%", lang, theme, manifest, (int)t0, (int)battery);

    const void* size = nxn_ui_measure_text("Hello Nexvyn", 15.0f);  /* host-owned measurement result */
    (void)size;

    nxn_ui_label("Hello", "title");
    if (nxn_ui_button("ok_button", "OK")) nxn_log(NXN_LOG_INFO, "OK activated");

    if (nxn_input_touch_count() > 0) nxn_log(NXN_LOG_DEBUG, "touching the screen");
    if (nxn_input_action_down("confirm")) nxn_log(NXN_LOG_DEBUG, "confirm held");
    if (nxn_input_action_pressed("cancel")) nxn_app_exit();  /* back / B ends the app cleanly */
}
```

## `nxn_audio.h`

One output stream (pulled by a callback or pushed by the app), the OS sound mixer for short effects and tones, and
stream statistics. Up to 8 streams per app inside Nexvyn OS.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_audio_open` | Opens an output stream (paused); a callback pulls samples, or push mode uses nxn_audio_queue. | `NXN_CAP_AUDIO`; minNative 1.0 |
| `nxn_audio_close` | Closes the stream and frees the handle (not from the stream's own callback). | `NXN_CAP_AUDIO`; minNative 1.0 |
| `nxn_audio_pause` | Pauses (1) or resumes (0) a stream. | `NXN_CAP_AUDIO`; minNative 1.0 |
| `nxn_audio_queue` | Push mode: appends interleaved samples to the stream's ring (may wait up to 250 ms when full). | `NXN_CAP_AUDIO`; minNative 1.0 |
| `nxn_audio_queued_bytes` | Returns how many bytes are queued but not yet played. | `NXN_CAP_AUDIO`; minNative 1.0 |
| `nxn_audio_clear` | Push mode: drops everything queued but not played (seek, restart, leaving a menu). | `NXN_CAP_AUDIO_CLEAR`; minNative 1.1 |
| `nxn_sfx_play` | Plays a system sound by name ("click", "notify", ...) or a wav/ogg/mp3 file through the OS mixer. | `NXN_CAP_MIXER`; minNative 1.1 |
| `nxn_tone` | Plays a synthesized tone (sine, square, saw, triangle or noise) through the OS mixer. | `NXN_CAP_MIXER`; minNative 1.1 |
| `nxn_sfx_stop_all` | Stops every sound this app started with nxn_sfx_play or nxn_tone. | `NXN_CAP_MIXER`; minNative 1.1 |
| `nxn_audio_stats_get` | Fills underrun count, mixer reads, queued frames and an estimated latency of one stream. | `NXN_CAP_AUDIO`; minNative 1.3 |

```c
#include <math.h>

/* Pull mode: the library calls this on its own audio thread. No file or network I/O in here. */
static void fill_sine(void* user, void* buffer, uint32_t bytes) {
    float* phase = (float*)user;
    int16_t* out = (int16_t*)buffer;
    uint32_t frames = bytes / (2u * (uint32_t)sizeof(int16_t));  /* stereo S16 */
    for (uint32_t i = 0; i < frames; i++) {
        int16_t v = (int16_t)(sinf(*phase) * 8000.0f);
        *phase += 6.2831853f * 440.0f / 48000.0f;
        out[2 * i] = v;
        out[2 * i + 1] = v;
    }
}

static void audio_demo(void) {
    /* 1. Callback stream: 48 kHz stereo S16 (zeros select those defaults). */
    static float phase;
    nxn_audio_params ap = NXN_STRUCT_INIT(nxn_audio_params);
    ap.format = NXN_AUDIO_S16;
    ap.callback = fill_sine;
    ap.user = &phase;
    nxn_audio* beep = NULL;
    if (nxn_audio_open(&ap, &beep) == NXN_OK) {
        nxn_audio_pause(beep, 0);  /* streams open paused */
        /* ... later ... */
        nxn_audio_pause(beep, 1);
        nxn_audio_close(beep);
    }

    /* 2. Push stream (params NULL: 48 kHz stereo S16, push mode). */
    nxn_audio* music = NULL;
    if (nxn_audio_open(NULL, &music) != NXN_OK) return;
    static int16_t chunk[2 * 1024];  /* silence; a decoder would fill this */
    nxn_audio_pause(music, 0);
    if (nxn_audio_queue(music, chunk, sizeof chunk) == NXN_ERR_TOO_SMALL) {
        /* the ring stayed full for 250 ms: try again next frame */
    }
    if (nxn_audio_queued_bytes(music) > 0) nxn_log(NXN_LOG_DEBUG, "audio still queued");
    nxn_audio_stats st = NXN_STRUCT_INIT(nxn_audio_stats);
    if (nxn_audio_stats_get(music, &st) == NXN_OK && st.underruns > 0) nxn_log(NXN_LOG_WARN, "audio underruns: %llu", (unsigned long long)st.underruns);
    nxn_audio_clear(music);  /* a seek: forget the queued samples (needs NXN_CAP_AUDIO_CLEAR) */
    nxn_audio_close(music);

    /* 3. The OS mixer: no stream of your own (needs NXN_CAP_MIXER). */
    nxn_sfx_play("click", 1.0f, 0);       /* a system sound, once */
    nxn_sfx_play("sounds/hit.wav", 0.6f, 0);  /* or a file */
    nxn_tone(440.0f, 0.2f, 0.5f, 0);      /* 0.2 s sine at 440 Hz */
    nxn_sfx_stop_all();
}
```

## `nxn_base.h`

Shared base types: the result type, the `NXN_ERR_*` codes, `NXN_STRUCT_INIT`, the version macros. Its only symbol in the
function list is the result typedef.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_result` | Type (int32_t): NXN_OK (0) or a negative NXN_ERR_* code returned by most nxn_* functions. | Always; minNative 1.0 |

```c
static const char* describe(nxn_result r) {
    switch (r) {
        case NXN_OK: return "ok";
        case NXN_ERR_UNSUPPORTED: return "not available on this system (check nxn_caps_get)";
        case NXN_ERR_NOT_READY: return "nxn_init missing, or the object is closed";
        case NXN_ERR_DENIED: return "refused: path outside the app's folders, or no permission";
        case NXN_ERR_NOT_FOUND: return "not found";
        case NXN_ERR_CANCELLED: return "the user dismissed the dialog";
        default: return r < 0 ? "failed" : "unknown";  /* later versions add codes below -14 */
    }
}

static void use_result(void) {
    nxn_result r = nxn_fs_mkdirs(NXN_DIR_DATA, "saves");
    if (r != NXN_OK) nxn_log(NXN_LOG_WARN, "mkdirs: %s (%d)", describe(r), (int)r);
}
```


## `nxn_caps.h`

Header-only helpers on top of `nxn_caps_get` (`nxn_app.h`): query one feature or one graphics API without reading the
bitmask by hand. None of them starts a driver or probes hardware.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_capability_query` | Answers NXN_OK or NXN_ERR_UNSUPPORTED for one NXN_QUERY_* feature (JIT, guard pages, fault handler, TLS, GL, GLES, NexGFX, Vulkan, VM auto-commit). | Header-only (`nxn_caps_get`); minNative 1.2 |
| `nxn_caps_has_gfx_api` | Tells whether one NXN_GFX_API_* bit is advertised in a filled nxn_caps snapshot. | Header-only (`nxn_caps_get`); minNative 1.2 |
| `nxn_caps_gfx_version` | Reads the advertised maximum major.minor version of one graphics API from a snapshot. | Header-only (`nxn_caps_get`); minNative 1.2 |
| `nxn_gfx_api_query` | One call: fetches the snapshot and returns availability and maximum version of one graphics API. | Header-only (`nxn_caps_get`); minNative 1.2 |

```c
static void pick_graphics_api(void) {
    if (nxn_capability_query(NXN_QUERY_JIT) == NXN_OK) nxn_log(NXN_LOG_INFO, "recompiler allowed");
    if (nxn_capability_query(NXN_QUERY_NEXGFX) != NXN_OK) nxn_log(NXN_LOG_INFO, "no NexGFX: use your own renderer");

    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    if (nxn_caps_get(&caps) != NXN_OK) return;
    if (nxn_caps_has_gfx_api(&caps, NXN_GFX_API_VULKAN)) nxn_log(NXN_LOG_INFO, "Vulkan is advertised");

    uint16_t major = 0, minor = 0;
    if (nxn_caps_gfx_version(&caps, NXN_GFX_API_GL_CORE, &major, &minor) == NXN_OK)
        nxn_log(NXN_LOG_INFO, "OpenGL core up to %u.%u", (unsigned)major, (unsigned)minor);

    if (nxn_gfx_api_query(NXN_GFX_API_GLES, &major, &minor) == NXN_OK)  /* same answer, no snapshot needed */
        nxn_log(NXN_LOG_INFO, "OpenGL ES up to %u.%u", (unsigned)major, (unsigned)minor);
}
```

## `nxn_cpu.h`

| Function | Purpose | Needs |
|---|---|---|
| `nxn_cpu_info_get` | Fills CPU facts: ISA feature bits, core count, core masks, current core and cache line sizes. | Always (1.3 host); minNative 1.3 |

```c
static void cpu_demo(void) {
    nxn_cpu_info c = NXN_STRUCT_INIT(nxn_cpu_info);
    if (nxn_cpu_info_get(&c) != NXN_OK) return;
    if (c.features & NXN_CPU_FEAT_CRC32) nxn_log(NXN_LOG_INFO, "hardware CRC32 available");
    nxn_log(NXN_LOG_INFO, "%u cores, worker mask 0x%x, running on core %u, dcache line %u bytes",
            (unsigned)c.core_count, (unsigned)c.worker_core_mask, (unsigned)c.current_core, (unsigned)c.dcache_line);
}
```

## `nxn_dialog.h`

The OS alert / question / text prompt. Both calls wait for the user: use a worker thread when the app has to keep
running.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_dialog` | Shows an OS alert or question with 1 to 4 buttons and waits; returns the index of the pressed button. | `NXN_CAP_DIALOG`; minNative 1.2 |
| `nxn_prompt` | Shows an OS text prompt (field with OK and Cancel) and waits; the text comes back in your buffer. | `NXN_CAP_DIALOG`; minNative 1.2 |

```c
static void dialogs(void) {
    const char* labels[] = {"Overwrite", "Cancel"};
    nxn_dialog_params dp = NXN_STRUCT_INIT(nxn_dialog_params);
    dp.title = "Overwrite save?";
    dp.message = "The slot already has a save.";
    dp.buttons = labels;
    dp.button_count = 2;
    dp.danger_button = 0;  /* drawn in the destructive style */
    dp.cancel_button = 1;  /* Esc / B answers with this one */
    uint32_t picked = 1;
    if (nxn_dialog(&dp, &picked) == NXN_OK && picked == 0) nxn_log(NXN_LOG_INFO, "overwriting");

    char name[64];
    nxn_result r = nxn_prompt("New profile", "Name of the profile", "Player 1", name, sizeof name);
    if (r == NXN_OK) nxn_log(NXN_LOG_INFO, "profile name: %s", name);
    else if (r == NXN_ERR_CANCELLED) nxn_log(NXN_LOG_INFO, "prompt cancelled");
}
```

## `nxn_display.h`

One full-screen EGL surface with an OpenGL 4.x core or OpenGL ES 3.2 context. The thread that opens it owns it: every
GL call, swap, size, resize and close must come from that thread.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_display_open` | Creates the surface and a GL or GLES context and makes it current on this thread. | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.0 |
| `nxn_display_close` | Destroys the display and frees the handle. | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.0 |
| `nxn_display_swap` | Publishes the frame and paces to the display (counts as "alive" for the not-responding check). | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.0 |
| `nxn_display_size` | Reads the surface width and height in pixels. | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.0 |
| `nxn_display_resize` | Recreates the surface at a new size (0, 0: the current mode's size); the context stays current. | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.0 |
| `nxn_display_set_interval` | Sets the presentation interval: 1 = every vsync, 2 = every second vsync. | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.3 |
| `nxn_display_last_present_ns` | Reads the nxn_time_ns timestamp of the last presented frame (0 before the first). | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.3 |
| `nxn_display_proc` | Returns a GL / GLES entry point by name, for a loader such as glad. | `NXN_CAP_GL_CORE` / `NXN_CAP_GLES`; minNative 1.0 |

```c
typedef void (*GlClearColorFn)(float, float, float, float);
typedef void (*GlClearFn)(unsigned);

static int display_demo(void) {
    nxn_display_params p = NXN_STRUCT_INIT(nxn_display_params);
    p.api = NXN_GFX_GL_CORE;          /* major/minor 0, 0: the default (4.3 core) */
    p.flags = 0;                      /* NXN_DISPLAY_NO_VSYNC would unpace the swap */
    nxn_display* d = NULL;
    if (nxn_display_open(&p, &d) != NXN_OK) {
        nxn_log(NXN_LOG_ERROR, "display: %s", nxn_last_error());
        return 1;
    }
    GlClearColorFn clear_color = (GlClearColorFn)nxn_display_proc("glClearColor");
    GlClearFn clear = (GlClearFn)nxn_display_proc("glClear");
    if (!clear_color || !clear) { nxn_display_close(d); return 1; }

    nxn_display_set_interval(d, 2);  /* 30 fps at 60 Hz for a heavy scene */
    uint32_t w = 0, h = 0;
    nxn_display_size(d, &w, &h);
    nxn_log(NXN_LOG_INFO, "surface %ux%u", (unsigned)w, (unsigned)h);

    while (!nxn_should_quit()) {
        clear_color(0.1f, 0.1f, 0.12f, 1.0f);
        clear(0x4000u /* GL_COLOR_BUFFER_BIT */);
        if (nxn_display_swap(d) != NXN_OK) nxn_log(NXN_LOG_WARN, "frame dropped: %s", nxn_last_error());
        uint64_t last = 0;
        if (nxn_display_last_present_ns(d, &last) == NXN_OK && last != 0) { /* cadence = difference of two values */ }
    }

    nxn_display_resize(d, 0, 0);  /* back to the current mode's size (also done on NXN_EVENT_RESIZE) */
    nxn_display_close(d);
    return 0;
}
```

## `nxn_event.h`

A small system event queue the app drains once per frame (events are collected while `nxn_should_quit` runs).

| Function | Purpose | Needs |
|---|---|---|
| `nxn_event_poll` | Takes the oldest event off the queue (resize, quit, focus, dock, suspend, resume, theme, menu, power, language); returns 1, 0 or a negative error. | `NXN_CAP_EVENTS`; minNative 1.0 |

```c
static void handle_events(nxn_display* d) {
    nxn_event e = NXN_STRUCT_INIT(nxn_event);  /* set size before every poll */
    while (nxn_event_poll(&e) > 0) {
        switch (e.type) {
            case NXN_EVENT_RESIZE: nxn_display_resize(d, e.width, e.height); break;  /* then reset glViewport */
            case NXN_EVENT_QUIT: nxn_log(NXN_LOG_INFO, "save and return soon"); break;
            case NXN_EVENT_FOCUS: nxn_log(NXN_LOG_DEBUG, "focused=%u", (unsigned)e.focused); break;
            case NXN_EVENT_DOCK: nxn_log(NXN_LOG_DEBUG, "docked=%u output %ux%u", (unsigned)e.docked, (unsigned)e.width, (unsigned)e.height); break;
            case NXN_EVENT_SUSPEND: /* save, stop sound and heavy work */ break;
            case NXN_EVENT_RESUME: /* check time and network again */ break;
            case NXN_EVENT_THEME: /* read nxn_ui_tokens_get again */ break;
            case NXN_EVENT_MENU: nxn_log(NXN_LOG_DEBUG, "menu item %u", (unsigned)e.item_id); break;
            case NXN_EVENT_POWER: /* read nxn_power_get */ break;
            case NXN_EVENT_LANGUAGE: /* reload your texts */ break;
            default: break;  /* ignore types this header does not know */
        }
        e = (nxn_event)NXN_STRUCT_INIT(nxn_event);  /* size is reset for the next poll */
    }
}
```

## `nxn_fs.h`

The app's own folders: `NXN_DIR_DATA` (kept), `NXN_DIR_CACHE` (may be cleared), `NXN_DIR_BUNDLE` (read-only package). `rel`
is a relative path: no "..", no leading "/", no drive.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_fs_path` | Writes the full path ("sdmc:/...") of a relative path inside a folder, for stdio / POSIX calls. | Always; minNative 1.0 |
| `nxn_fs_mkdirs` | Creates a folder and its parents inside a writable folder. | Always; minNative 1.0 |
| `nxn_fs_write` | Writes a complete file with recoverable replacement (refused for the bundle). | Always; minNative 1.0 |
| `nxn_fs_read` | Reads a whole file into your buffer; NXN_ERR_TOO_SMALL when it does not fit. | Always; minNative 1.0 |

```c
#include <stdio.h>

static void save_and_load(void) {
    nxn_fs_mkdirs(NXN_DIR_DATA, "saves");
    const char text[] = "level=3\n";
    nxn_result r = nxn_fs_write(NXN_DIR_DATA, "saves/slot1.txt", text, sizeof text - 1);
    if (r != NXN_OK) { nxn_log(NXN_LOG_ERROR, "write failed: %d (%s)", (int)r, nxn_last_error()); return; }

    char buf[256];
    size_t got = 0;
    r = nxn_fs_read(NXN_DIR_DATA, "saves/slot1.txt", buf, sizeof buf - 1, &got);
    if (r == NXN_OK) { buf[got] = 0; nxn_log(NXN_LOG_INFO, "loaded %u bytes: %s", (unsigned)got, buf); }
    else if (r == NXN_ERR_NOT_FOUND) nxn_log(NXN_LOG_INFO, "no save yet");

    nxn_result b = nxn_fs_read(NXN_DIR_BUNDLE, "assets/level1.bin", buf, sizeof buf, &got);  /* read-only package */
    (void)b;

    char path[512];  /* when a library wants a real path (fopen, SQLite, ...) */
    if (nxn_fs_path(NXN_DIR_CACHE, "tmp/work.dat", path, sizeof path) == NXN_OK) {
        nxn_fs_mkdirs(NXN_DIR_CACHE, "tmp");
        FILE* f = fopen(path, "wb");
        if (f) { fputs("scratch", f); fclose(f); }
    }
}
```


## `nxn_imgui.h`

Dear ImGui font helper (header-only, C++): the system font with the glyph ranges of the user's language, CJK merging, and
gamepad navigation. Include `<imgui.h>` and `<nexvyn/nexvyn_native.h>` first. Call it before the first frame.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_imgui_enable_gamepad` | Turns on ImGui gamepad navigation (flags NavEnableGamepad and HasGamepad); call once after CreateContext. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_language` | Writes the 2-letter lower-case language group of the app's language ("pt-BR" gives "pt"). | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_ranges` | Returns the zero-terminated glyph ranges (Latin-1, Latin Extended-A, punctuation, plus script ranges) for the app's language. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_text_builder` | Returns the shared glyph-range builder that collects the app's own CJK text. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_text_generation` | Returns a counter that grows each time text was added to the builder. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_add_text` | Adds the characters of a UTF-8 string to the CJK glyph set (call before the first nxn_imgui_add_font). | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_add_lang_text` | Adds every character of the bundle's lang/<code>.json to the CJK glyph set. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_cjk_ranges` | Returns the glyph ranges to merge for ja / ko / zh, or NULL for other languages. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_add_font` | Adds a system font (sans, mono, icons, ...) to an ImGui atlas with the right ranges and, for CJK languages, the merged CJK font. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_text_sync` | Opens or closes the OS on-screen keyboard when io.WantTextInput changes; call it once per frame. | Header-only (C++, ImGui); minNative 1.1 |

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_imgui.h>

struct Fonts { ImFont* body; ImFont* mono; };

/* Once, after ImGui::CreateContext() and before the first frame / backend init. */
static Fonts setup_fonts() {
    ImGuiIO& io = ImGui::GetIO();
    nxn_imgui_enable_gamepad(io);  /* nxn_imgui_add_font also does it */

    char lang[3];
    nxn_imgui_language(lang);  /* "en", "tr", "ja", ... */
    const ImWchar* latin = nxn_imgui_ranges(0);  /* what the font will get for this language */
    (void)latin;

    /* CJK only: tell the atlas which characters the app really shows (cheaper than the common set). */
    if (nxn_imgui_cjk_ranges(io.Fonts, lang, 0) != NULL) {
        nxn_imgui_add_lang_text(nxn_info_string(NXN_INFO_LANGUAGE));  /* every character of lang/<code>.json */
        nxn_imgui_add_text("Generated names and titles");              /* plus text built at run time */
        ImFontGlyphRangesBuilder& builder = nxn_imgui_text_builder();
        (void)builder;
        nxn_log(NXN_LOG_INFO, "CJK text generation %u", nxn_imgui_text_generation());
    }

    Fonts f;
    f.body = nxn_imgui_add_font(io.Fonts, NXN_UI_FONT_SANS, 16.0f, 0, NULL);  /* never NULL-failing: falls back to ImGui's font */
    f.mono = nxn_imgui_add_font(io.Fonts, NXN_UI_FONT_MONO, 14.0f, NXN_IMGUI_NO_CJK, NULL);
    return f;
}

/* Every frame, after ImGui::Render(): open the OS keyboard while a text field is being edited. */
static void after_render() {
    nxn_imgui_text_sync();
}
```

## `nxn_imgui_input.h`

The shared input backend for ImGui (header-only, C++): controller, touch, mouse, USB keyboard and typed text become ImGui
input, with lifecycle handling (focus loss, suspend, quit). Include after `imgui.h` and `nexvyn_native.h`. Call it once
per frame before `ImGui::NewFrame`, after `nxn_input_poll`; do not feed a second backend. The three struct types listed
here are in the symbol list too.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_imgui_input` | Feeds this frame's pad, touch, mouse, keys and text to ImGui (call before NewFrame). | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_input_event` | Forwards focus, suspend, resume and quit events so ImGui releases keys and active edits. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_hid_key` | Converts a USB HID usage id to an ImGuiKey (ImGuiKey_None when unknown). | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_lifecycle` | Returns the shared window-lifecycle latch (focused, suspended, closed, cancel pending). | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_input_state` | Type: per-app state of nxn_imgui_input (finger id, touch position, scroll remainder). | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_lifecycle_state` | Type: the lifecycle latch that nxn_imgui_lifecycle returns. | Header-only (C++, ImGui); minNative 1.1 |
| `nxn_imgui_scroll_position` | Type: fractional scroll helper with read/write for a window (kinetic scrolling stays exact). | Header-only (C++, ImGui); minNative 1.1 |

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_imgui_input.h>

static void new_ui_frame(nxn_imgui_input_state& state, float dt) {
    /* 1. lifecycle events first */
    nxn_event e = NXN_STRUCT_INIT(nxn_event);
    while (nxn_event_poll(&e) > 0) {
        nxn_imgui_input_event(e);
        e = NXN_STRUCT_INIT(nxn_event);
    }
    /* 2. controller and touch state, then the backend, then the ImGui frame */
    nxn_input_state in = NXN_STRUCT_INIT(nxn_input_state);
    nxn_input_poll(&in);
    nxn_imgui_input(state, in, dt);
    ImGui::NewFrame();
}

static void input_helpers(nxn_imgui_scroll_position& scroll) {
    ImGuiKey key_a = nxn_imgui_hid_key(4);  /* USB HID usage 4 is the 'a' key */
    (void)key_a;
    const nxn_imgui_lifecycle_state& life = nxn_imgui_lifecycle();
    if (!life.focused || life.suspended) return;  /* the window is in the background */

    ImGui::Begin("List");
    ImGuiWindow* w = ImGui::GetCurrentWindow();
    ImVec2 pos = scroll.read(w);                          /* logical (fractional) position */
    scroll.write(w, ImVec2(pos.x, pos.y + 12.0f));        /* move 12 px down, keeping the remainder */
    ImGui::End();
}
```

## `nxn_imgui_vk.h`

ImGui on Vulkan (header-only, C++). Vulkan is optional and checked at run time (`NXN_CAP_VULKAN`); the app owns the
instance, device, rendering and shutdown. This example was syntax-checked against a minimal stand-in for the Vulkan and
`imgui_impl_vulkan.h` declarations (the real headers are not part of the Native SDK headers).

| Function | Purpose | Needs |
|---|---|---|
| `nxn_imgui_vulkan_init` | Loads the Vulkan entry points from the OS resolver and calls ImGui_ImplVulkan_Init; false when Vulkan is unavailable. | `NXN_CAP_VULKAN` (header-only); minNative 1.2 |

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_vk.h>
#include <nexvyn/nxn_imgui_vk.h>

/* `info` has Instance and Device filled by the app (created through nxn_vk_proc("vkGetInstanceProcAddr")). */
static bool start_vulkan_ui(ImGui_ImplVulkan_InitInfo* info) {
    if (!nxn_vk_available()) {  /* caps + resolver present: otherwise stay on OpenGL */
        nxn_log(NXN_LOG_INFO, "Vulkan not available: using the OpenGL path");
        return false;
    }
    if (!nxn_imgui_vulkan_init(info)) {
        nxn_log(NXN_LOG_ERROR, "ImGui Vulkan backend failed to start");
        return false;
    }
    return true;
}
```

## `nxn_input.h`

Controller (player 1 and handheld), touch screen, USB keyboard, mouse and text, plus several pads, six-axis motion and HD
rumble. Poll from one thread once per frame. Inside Nexvyn OS input is empty while the window has no focus.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_input_poll` | Reads controller buttons, sticks, confirm/cancel actions and the touch count; call once per frame. | Always; minNative 1.0 |
| `nxn_input_touch` | Reads touch number index (0 <= index < touch_count of the last poll). | `NXN_CAP_TOUCH`; minNative 1.0 |
| `nxn_input_key_held` | Tells whether a USB keyboard key (HID usage id) was held at the last poll. | `NXN_CAP_KEYBOARD`; minNative 1.0 |
| `nxn_input_key_poll` | Takes the oldest USB key event off a 64-deep queue (press or release with modifiers). | `NXN_CAP_USB_INPUT`; minNative 1.1 |
| `nxn_input_text` | Copies the UTF-8 text the user typed since the last call (keyboard layout and on-screen keyboard included). | `NXN_CAP_USB_INPUT`; minNative 1.1 |
| `nxn_input_text_request` | Asks Nexvyn OS to open (1) or close (0) its on-screen keyboard while a text field is being edited. | `NXN_CAP_TEXT_REQUEST`; minNative 1.1 |
| `nxn_input_mouse` | Reads the pointer as a mouse (position, motion, wheel, buttons); the first call switches the app to mouse mode. | `NXN_CAP_USB_INPUT`; minNative 1.1 |
| `nxn_input_action_buttons` | Returns the button mask the user mapped to a named action ("select", "back", "nav_up", ...). | `NXN_CAP_INPUT_ACTIONS`; minNative 1.1 |
| `nxn_input_relative_mouse` | Turns mouse-look on (1) or off (0): the OS stops moving its cursor and collects motion. | `NXN_CAP_INPUT_ROUTER`; minNative 1.2 |
| `nxn_input_mouse_delta` | Returns the mouse motion since the previous call while relative mode is on. | `NXN_CAP_INPUT_ROUTER`; minNative 1.2 |
| `nxn_input_pad_count` | Returns the number of connected controllers (0 while the window has no focus). | `NXN_CAP_INPUT_ROUTER`; minNative 1.2 |
| `nxn_input_pad_poll` | Reads buttons and edges of controller 0..7. | `NXN_CAP_INPUT_ROUTER`; minNative 1.2 |
| `nxn_input_pad_motion` | Reads the latest six-axis sample (accelerometer, gyro, orientation) of one controller. | Windowed (1.3 host); minNative 1.3 |
| `nxn_rumble_pad` | Starts HD vibration on one controller (low and high band amplitude and frequency). | Windowed (1.3 host); minNative 1.3 |
| `nxn_input_pad_sticks` | Reads the raw sticks of one controller (no dead zone, no curve). | Windowed (1.3 host); minNative 1.3 |

```c
static void input_frame(void) {
    nxn_input_state in = NXN_STRUCT_INIT(nxn_input_state);
    if (nxn_input_poll(&in) != NXN_OK) return;

    if (in.actions_pressed & NXN_ACT_CONFIRM) nxn_log(NXN_LOG_DEBUG, "confirm (the user's mapping)");
    if (in.pressed & NXN_BTN_A) nxn_log(NXN_LOG_DEBUG, "A pressed");
    float move_x = in.lx, move_y = in.ly;  /* -1..1, y up */
    (void)move_x; (void)move_y;

    for (uint32_t i = 0; i < in.touch_count; i++) {  /* only up to touch_count */
        nxn_touch t = NXN_STRUCT_INIT(nxn_touch);
        if (nxn_input_touch(i, &t) == NXN_OK) nxn_log(NXN_LOG_DEBUG, "touch %u at %.0f,%.0f", (unsigned)t.id, (double)t.x, (double)t.y);
    }

    /* the buttons the user mapped to "select" (needs NXN_CAP_INPUT_ACTIONS) */
    uint64_t select_mask = 0;
    if (nxn_input_action_buttons("select", &select_mask) == NXN_OK && (in.pressed & select_mask)) nxn_log(NXN_LOG_DEBUG, "select");
}

static void keyboard_mouse_frame(int text_field_focused) {
    if (nxn_input_key_held(4)) nxn_log(NXN_LOG_DEBUG, "'a' is held");  /* HID usage 4 */

    nxn_key_event ke = NXN_STRUCT_INIT(nxn_key_event);
    while (nxn_input_key_poll(&ke) > 0) {  /* drain the queue */
        if (ke.down && (ke.mods & NXN_MOD_CTRL) && ke.usage == 22) nxn_log(NXN_LOG_INFO, "Ctrl+S");
        ke.size = sizeof ke;
    }

    nxn_input_text_request(text_field_focused);  /* the on-screen keyboard follows the focus */
    char typed[64];
    int n = nxn_input_text(typed, sizeof typed);
    if (n > 0) nxn_log(NXN_LOG_DEBUG, "typed: %s", typed);

    nxn_mouse m = NXN_STRUCT_INIT(nxn_mouse);
    if (nxn_input_mouse(&m) == NXN_OK && m.present && (m.pressed & NXN_MOUSE_LEFT)) nxn_log(NXN_LOG_DEBUG, "click at %.0f,%.0f", (double)m.x, (double)m.y);

    if (nxn_input_relative_mouse(1) == NXN_OK) {  /* mouse look; may be NXN_ERR_DENIED if the user turned it off */
        float dx = 0, dy = 0;
        nxn_input_mouse_delta(&dx, &dy);
        nxn_input_relative_mouse(0);  /* give the cursor back (normally when a menu opens) */
    }
}

static void multi_pad_frame(void) {
    int pads = nxn_input_pad_count();
    for (int i = 0; i < pads && i < 8; i++) {
        nxn_pad_state ps = NXN_STRUCT_INIT(nxn_pad_state);
        if (nxn_input_pad_poll((uint32_t)i, &ps) != NXN_OK || !ps.connected) continue;

        nxn_pad_sticks st = NXN_STRUCT_INIT(nxn_pad_sticks);
        nxn_input_pad_sticks((uint32_t)i, &st);

        nxn_pad_motion mo = NXN_STRUCT_INIT(nxn_pad_motion);
        if (nxn_input_pad_motion((uint32_t)i, &mo) == NXN_OK && mo.valid) { /* mo.gyro[0..2], mo.accel[0..2] */ }

        if (ps.pressed & NXN_BTN_X) {  /* a short rumble on the pad that pressed X */
            nxn_pad_rumble r = NXN_STRUCT_INIT(nxn_pad_rumble);
            r.duration_ms = 120;
            r.low_amp = 0.6f;
            r.high_amp = 0.3f;
            nxn_rumble_pad((uint32_t)i, &r);
        }
    }
}
```

## `nxn_jit.h`

JIT code memory for recompilers, a fault handler and guard pages. Every path is optional and sits behind its own
capability and setting: check the bit first and keep an interpreter or slow path as the fallback. The manifest needs the
matching grants (`"jit"`, `"fault"`).

| Function | Purpose | Needs |
|---|---|---|
| `nxn_jit_create` | Makes an executable buffer with two views at different addresses: rw (write) and rx (execute). | `NXN_CAP_JIT` + `"jit"` grant; minNative 1.1 |
| `nxn_jit_create_near` | Like nxn_jit_create, but the rx view lies within max_distance bytes of an anchor (direct branches can reach it). | `NXN_CAP_JIT` + `"jit"` grant; minNative 1.4 |
| `nxn_jit_get` | Fills the buffer's rw and rx view pointers and its size. | `NXN_CAP_JIT` + `"jit"` grant; minNative 1.1 |
| `nxn_jit_begin_write` | Marks the start of a code write (cheap; keeps the contract for later systems). | `NXN_CAP_JIT` + `"jit"` grant; minNative 1.1 |
| `nxn_jit_end_write` | Cleans the data cache and invalidates the instruction cache for the written range; run code only after it. | `NXN_CAP_JIT` + `"jit"` grant; minNative 1.1 |
| `nxn_jit_destroy` | Gives the buffer back (no thread may still run code in it). | `NXN_CAP_JIT` + `"jit"` grant; minNative 1.1 |
| `nxn_fault_handler_set` | Installs (or with NULL removes) the app's fault handler for data aborts and BRK/UDF traps (fastmem). | `NXN_CAP_FAULT_HANDLER` + `"fault"` grant; minNative 1.1 |
| `nxn_mem_guard` | Makes a page-aligned range of your own heap block inaccessible, read-only or normal again. | `NXN_CAP_GUARD_PAGES`; minNative 1.1 |

```c
#include <stdlib.h>
#include <string.h>

static int jit_demo(void) {
    if (nxn_capability_query(NXN_QUERY_JIT) != NXN_OK) return -1;  /* fall back to the interpreter */

    nxn_jit* j = NULL;
    if (nxn_jit_create(64 * 1024, &j) != NXN_OK) return -1;
    nxn_jit_info info = NXN_STRUCT_INIT(nxn_jit_info);
    if (nxn_jit_get(j, &info) != NXN_OK) { nxn_jit_destroy(j); return -1; }

    const uint32_t code[] = {0x52800540u /* mov w0, #42 */, 0xD65F03C0u /* ret */};  /* AArch64 */
    nxn_jit_begin_write(j);
    memcpy(info.rw, code, sizeof code);            /* write through the rw view */
    nxn_jit_end_write(j, 0, sizeof code);          /* caches cleaned for that range */
    int result = ((int (*)(void))info.rx)();       /* run from the rx view */

    nxn_jit* near_buf = NULL;                      /* a buffer a direct branch from this module can reach */
    if (nxn_jit_create_near(4096, (const void*)&jit_demo, 64u * 1024u * 1024u, &near_buf) == NXN_OK) nxn_jit_destroy(near_buf);

    nxn_jit_destroy(j);                            /* no thread may run code in it any more */
    return result;
}

/* Fault handler (fastmem): resume after a faulting load by skipping it. Must be short; no nxn_* calls inside. */
static int on_fault(nxn_fault* f, void* user) {
    (void)user;
    if (f->kind != NXN_FAULT_DATA_ABORT) return 0;  /* traps and other kinds: let the normal crash path run */
    f->x[0] = 0;
    f->pc += 4;                                      /* skip the access */
    return 1;                                        /* 1 = resume with *f */
}

static int guard_demo(void) {
    if (nxn_fault_handler_set(on_fault, NULL) != NXN_OK) return -1;  /* NXN_ERR_UNSUPPORTED when the setting is off */
    void* block = aligned_alloc(4096, 3 * 4096);                       /* a block of the app's own malloc */
    if (!block) return -1;
    nxn_result r = nxn_mem_guard(block, 4096, 4096, NXN_GUARD_NOACCESS);  /* the middle page now faults */
    if (r == NXN_OK) nxn_mem_guard(block, 4096, 4096, NXN_GUARD_OFF);     /* back to read / write */
    free(block);
    nxn_fault_handler_set(NULL, NULL);  /* remove the handler */
    return r == NXN_OK ? 0 : -1;
}
```

## `nxn_lib.h`

Shared libraries (`.nxvlib`) loaded at run time. Static linking stays the default; use this for a library many ports share.
Needs `NXN_CAP_SHARED_LIBS`; every failure leaves the app running and `nxn_lib_error()` says why.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_lib_open` | Loads (or finds the already loaded) library by name or path, with a minimum version like "1.2". | `NXN_CAP_SHARED_LIBS`; minNative 1.0 |
| `nxn_lib_sym` | Returns the address of an exported symbol of a library (lib NULL: the app's own exports, then all open libraries). | `NXN_CAP_SHARED_LIBS`; minNative 1.0 |
| `nxn_lib_close` | Drops one reference (the code stays mapped until the app ends). | `NXN_CAP_SHARED_LIBS`; minNative 1.0 |
| `nxn_lib_error` | Returns the last nxn_lib_* failure text of this thread ("" when none). | `NXN_CAP_SHARED_LIBS`; minNative 1.0 |
| `nxn_lib_version` | Returns the version string of an open library ("1.4.2"). | `NXN_CAP_SHARED_LIBS`; minNative 1.0 |
| `nxn_lib_name` | Returns the name of an open library. | `NXN_CAP_SHARED_LIBS`; minNative 1.0 |

```c
static int lib_demo(void) {
    nxn_lib* lib = NULL;
    if (nxn_lib_open("greet", "1.0", &lib) != NXN_OK) {
        nxn_log(NXN_LOG_ERROR, "greet library: %s", nxn_lib_error());  /* run without it */
        return -1;
    }
    nxn_log(NXN_LOG_INFO, "loaded %s %s", nxn_lib_name(lib), nxn_lib_version(lib));

    const char* (*hello)(void) = (const char* (*)(void))nxn_lib_sym(lib, "greet_hello");
    if (hello) nxn_log(NXN_LOG_INFO, "%s", hello());
    else nxn_log(NXN_LOG_WARN, "greet_hello is not exported");

    return nxn_lib_close(lib) == NXN_OK ? 0 : -1;
}
```

## `nxn_menu.h`

The app's menus in the OS menu bar while its window is focused (editors, tools; games draw their own pause menu). A pick
arrives as `NXN_EVENT_MENU` with the item's id. Needs `NXN_CAP_MENU` and `"minNative"` 1.1 or later.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_menu_set` | Replaces the app's menus with a copy of the spec (menus, items, shortcuts, enabled and checked flags). | `NXN_CAP_MENU` (`minNative >= 1.1`); minNative 1.1 |
| `nxn_menu_clear` | Removes the app's menus. | `NXN_CAP_MENU` (`minNative >= 1.1`); minNative 1.1 |

```c
enum { CMD_NEW = 1, CMD_SAVE = 2, CMD_QUIT = 3 };

static void install_menu(int saved) {
    const nxn_menu_item file_items[] = {
        {sizeof(nxn_menu_item), CMD_NEW, "menu.new", "Ctrl+N", 0, 0},          /* size, id, label, shortcut, flags, reserved */
        {sizeof(nxn_menu_item), CMD_SAVE, "menu.save", "Ctrl+S", saved ? NXN_MENU_CHECKED : 0u, 0},
        {sizeof(nxn_menu_item), 0, NULL, NULL, NXN_MENU_SEPARATOR, 0},
        {sizeof(nxn_menu_item), CMD_QUIT, "menu.quit", "Ctrl+Q", 0, 0},
    };
    const nxn_menu_menu menus[] = {
        {sizeof(nxn_menu_menu), "menu.file", file_items, 4, sizeof(nxn_menu_item)},
    };
    nxn_menu_spec spec = {sizeof(nxn_menu_spec), menus, 1, sizeof(nxn_menu_menu)};
    nxn_result r = nxn_menu_set(&spec);  /* call again whenever an item changes: it replaces the whole menu */
    if (r == NXN_ERR_UNSUPPORTED) nxn_log(NXN_LOG_INFO, "no OS menu bar: the app keeps running without it");
}

static void on_menu_event(const nxn_event* e) {
    if (e->type == NXN_EVENT_MENU && e->item_id == CMD_QUIT) {
        nxn_menu_clear();
        nxn_request_return(NXN_RETURN_USER, 0, NULL);
    }
}
```


## `nxn_nav.h`

3D navigation on top of a physics world: a walkable grid baked on a worker thread, A* paths, blockers and cost areas, and
walking agents. Windowed apps only (`NXN_CAP_NAV`); a stand-alone `.nro` answers `NXN_ERR_UNSUPPORTED`. y is up; zero
means "the default" for every number the header marks so.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_nav_bake` | Starts baking the walkable grid of a physics world on a worker thread and returns at once. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_destroy` | Frees the grid and its agents (a running bake is cancelled and waited for). | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_state` | Reads the bake state (baking, ready, failed, cancelled), progress and counts. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_cancel` | Stops a running bake. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_path` | Finds a path between two points: up to capacity points (3 floats each) and a summary (count, length, cost). | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_snap` | Finds the walkable spot nearest to a point within a distance. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_block` | Closes the spots inside a cylinder until nxn_nav_unblock; returns a blocker id. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_cost` | Multiplies the walking cost (1..32) inside a cylinder; returns a cost-area id. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_unblock` | Removes a blocker or a cost area by id. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_agent_add` | Adds a walking agent at a point (at most 256). | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_agent_goto` | Sends an agent to a point; NXN_ERR_NOT_FOUND when no path exists. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_agent_stop` | Stops an agent where it stands. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_agent_remove` | Removes an agent. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_agent_state_get` | Reads an agent's position, yaw, state, remaining distance and goal. | `NXN_CAP_NAV`; minNative 1.2 |
| `nxn_nav_update` | Moves every agent by dt seconds and reports arrived, failed and re-planned events. | `NXN_CAP_NAV`; minNative 1.2 |

```c
#include <nexvyn/nxn_nav.h>

/* `world` is an nxn_phys_world (see nxn_phys.h) that already holds the static level. */
static int nav_demo(nxn_phys_world* world) {
    nxn_nav_desc d = NXN_STRUCT_INIT(nxn_nav_desc);  /* zeros: default cell, walker size and the world's bounds */
    nxn_nav* nav = NULL;
    if (nxn_nav_bake(world, &d, &nav) != NXN_OK) return -1;  /* returns at once */

    nxn_nav_info info = NXN_STRUCT_INIT(nxn_nav_info);
    for (int frame = 0; frame < 600; frame++) {  /* poll once per frame, never in a busy loop */
        nxn_nav_state(nav, &info);
        if (info.state != NXN_NAV_BAKING) break;
        if (frame == 599) nxn_nav_cancel(nav);   /* give up: the state becomes NXN_NAV_CANCELLED */
        /* ... draw a progress bar with info.progress, nxn_display_swap ... */
    }
    if (info.state != NXN_NAV_READY) { nxn_nav_destroy(nav); return -1; }

    float ox, oy, oz;
    if (nxn_nav_snap(nav, 0.3f, 0.2f, 0.1f, 0.0f, &ox, &oy, &oz) == NXN_OK) { /* the walkable spot nearest to the point */ }

    float pts[3 * 64];
    nxn_nav_path_info pi = NXN_STRUCT_INIT(nxn_nav_path_info);
    if (nxn_nav_path(nav, -6, 0, 0, 6, 0, 0, NXN_NAV_PARTIAL, 0.0f, pts, 64, &pi) == NXN_OK) {
        nxn_log(NXN_LOG_INFO, "path: %u points, %.1f m", (unsigned)pi.count, (double)pi.length);
    }

    int32_t gate = 0, mud = 0;
    nxn_nav_block(nav, 0, 0, 0, 1.0f, 0.0f, &gate);       /* a closed door; height 0 = 2 */
    nxn_nav_cost(nav, 3, 0, 0, 2.0f, 0.0f, 4.0f, &mud);   /* walking over the mud costs 4x */

    int32_t guard = 0;
    if (nxn_nav_agent_add(nav, -6, 0, 0, NULL, &guard) == NXN_OK &&
        nxn_nav_agent_goto(nav, guard, 6, 0, 0) == NXN_OK) {
        for (int frame = 0; frame < 120; frame++) {  /* every frame of the game */
            nxn_nav_event ev[8];
            ev[0].size = sizeof ev[0];
            uint32_t n = 0;
            nxn_nav_update(nav, 1.0f / 60, ev, 8, &n);
            for (uint32_t i = 0; i < n; i++)
                if (ev[i].type == NXN_NAV_EVENT_ARRIVED) nxn_log(NXN_LOG_INFO, "agent %d arrived", (int)ev[i].agent);
            nxn_nav_agent_state st = NXN_STRUCT_INIT(nxn_nav_agent_state);
            nxn_nav_agent_state_get(nav, guard, &st);  /* st.x, st.y, st.z, st.yaw place the model */
            if (st.state == NXN_NAV_AGENT_ARRIVED) break;
        }
        nxn_nav_agent_stop(nav, guard);
        nxn_nav_agent_remove(nav, guard);
    }

    nxn_nav_unblock(nav, gate);  /* the door opens */
    nxn_nav_unblock(nav, mud);
    nxn_nav_destroy(nav);
    return 0;
}
```

## `nxn_nxui.h`

NXUI, the retained semantic UI tree: layout containers, controls, gamepad focus and a pointer bridge. Not part of the
umbrella header. A native window that draws with OpenGL (its own thread) is never painted by NXUI: the tree is built and
laid out and input is routed, but `nxn_nxui_end_ex` answers `NXN_ERR_UNSUPPORTED`; such apps draw with ImGui and
`nxn_os_ui.h` instead (see that section).

| Function | Purpose | Needs |
|---|---|---|
| `nxn_nxui_tokens_get` | Fills the NXUI design tokens (spacing, radii, control heights, font sizes, colours). | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_begin` | Starts a frame of the retained tree for a surface of width x height. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_end` | Ends the frame (lays out, routes input, draws where drawing is allowed). | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_end_ex` | Like nxn_nxui_end and reports whether the frame was drawn (NXN_OK or NXN_ERR_UNSUPPORTED). | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_release_window` | Drops the retained state of one window. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_row_begin` | Opens a horizontal container with a gap. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_row_end` | Closes the row. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_column_begin` | Opens a vertical container with a gap. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_column_end` | Closes the column. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_card_begin` | Opens a card (surface with padding and border). | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_card_end` | Closes the card. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_scroll_begin` | Opens a clipped scroll area of a fixed size; the scroll offset lives in your float. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_scroll_end` | Closes the scroll area. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_canvas_begin` | Opens a fixed-size region the app draws into itself. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_canvas_end` | Closes the canvas. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_button` | Declares a button (default, primary, destructive or plain); true when activated. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_label` | Declares a text label with a typography role. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_badge` | Declares a small coloured badge. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_toggle` | Declares a switch bound to your bool; true when it changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_spacer` | Adds empty space. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_tabs` | Declares tabs bound to your selected index; true when it changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_slider` | Declares a slider bound to your float between min and max; true when it changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_textfield` | Declares a text field editing your buffer, with a placeholder; true when the value changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_dropdown` | Declares a dropdown bound to your selected index; true when it changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_dialog` | Declares a dialog with a title, a message and confirm and cancel labels; true when the user's answer arrived. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_table` | Declares a table with column headers and rows; true when the selected row changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_virtuallist` | Declares a long list that only lays out the visible rows; true when the selection changed. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_move_focus` | Moves the spatial gamepad focus (0 up, 1 down, 2 left, 3 right); true when handled. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_activate_focused` | Activates the focused control (the A button); true when handled. | Windowed (non-GL); minNative 1.2 |
| `nxn_nxui_feed_pointer` | Feeds a pointer (touch or mouse) position and down, pressed and released state into the tree; true when handled. | Windowed (non-GL); minNative 1.2 |

```c
#include <nexvyn/nxn_nxui.h>

typedef struct UiState {
    bool wifi;
    float volume;
    int tab;
    int mode;
    int row;
    int item;
    float scroll;
    char name[48];
    bool confirm_open;
} UiState;

static void nxui_frame(UiState* s, float w, float h, const nxn_input_state* in) {
    nxn_nxui_tokens tok = NXN_STRUCT_INIT(nxn_nxui_tokens);
    nxn_nxui_tokens_get(&tok);  /* tok.accent, tok.space4, tok.control_regular ... for your own canvas drawing */

    /* input bridge: D-pad moves the focus, A activates, touch/mouse is injected as a pointer */
    if (in->pressed & NXN_BTN_DOWN) nxn_nxui_move_focus(1);
    if (in->pressed & NXN_BTN_UP) nxn_nxui_move_focus(0);
    if (in->pressed & NXN_BTN_RIGHT) nxn_nxui_move_focus(3);
    if (in->pressed & NXN_BTN_LEFT) nxn_nxui_move_focus(2);
    if (in->pressed & NXN_BTN_A) nxn_nxui_activate_focused();
    nxn_touch t = NXN_STRUCT_INIT(nxn_touch);
    if (in->touch_count > 0 && nxn_input_touch(0, &t) == NXN_OK) nxn_nxui_feed_pointer(t.x, t.y, true, false, false);

    static const char* tabs[] = {"General", "Network", "Audio"};
    static const char* modes[] = {"Auto", "Light", "Dark"};
    static const char* cols[] = {"Name", "Size"};
    static const char* r0[] = {"a.txt", "1 KB"};
    static const char* r1[] = {"b.txt", "3 KB"};
    static const char** rows[] = {r0, r1};
    static const char* items[] = {"One", "Two", "Three", "Four"};

    nxn_nxui_begin(w, h);
    nxn_nxui_column_begin("root", 12.0f);
        nxn_nxui_label("title", "Settings", NXN_TYPO_LARGE_TITLE);
        nxn_nxui_tabs("tabs", tabs, 3, &s->tab);
        nxn_nxui_card_begin("card");
            nxn_nxui_row_begin("wifi_row", 8.0f);
                nxn_nxui_label("wifi_label", "Wi-Fi", NXN_TYPO_BODY);
                nxn_nxui_badge("wifi_badge", s->wifi ? "On" : "Off", 0xFF30D158u);
                nxn_nxui_toggle("wifi", &s->wifi);
            nxn_nxui_row_end();
            nxn_nxui_slider("volume", &s->volume, 0.0f, 1.0f);
            nxn_nxui_dropdown("mode", modes, 3, &s->mode);
            nxn_nxui_textfield("name", s->name, sizeof s->name, "Device name");
            nxn_nxui_spacer(8.0f);
            if (nxn_nxui_button("reset", "Reset", NXN_BTN_DESTRUCTIVE)) s->confirm_open = true;
        nxn_nxui_card_end();
        nxn_nxui_table("files", cols, 2, rows, 2, &s->row);
        nxn_nxui_scroll_begin("scroll", w - 32.0f, 160.0f, &s->scroll);
            nxn_nxui_virtuallist("list", items, 4, 36.0f, 160.0f, &s->item);
        nxn_nxui_scroll_end();
        nxn_nxui_canvas_begin("preview", 200.0f, 100.0f);  /* your own drawing goes here */
        nxn_nxui_canvas_end();
        if (s->confirm_open && nxn_nxui_dialog("confirm", "Reset?", "All settings return to default.", "Reset", "Cancel")) s->confirm_open = false;
    nxn_nxui_column_end();

    if (nxn_nxui_end_ex() == NXN_ERR_UNSUPPORTED) {
        /* an OpenGL native window: the tree is laid out but not painted; draw the state with ImGui / nxn_os_ui.h */
    }
}

static void nxui_close(int window_id) {
    nxn_nxui_end();  /* the plain form of the frame end, for code that does not need the draw result */
    nxn_nxui_release_window(window_id);
}
```

## `nxn_os_ui.h`

The Nexvyn OS design system and widget kit for Dear ImGui (header-only, **C++ only**): the frame layer (scale, fonts,
style), text roles, rows and cards, and the OS-look controls. Include `<imgui.h>` first; the header pulls in
`nexvyn_native.h` and `nxn_imgui.h` itself. It is meant for tools, dashboards, settings panels and emulator front ends;
games keep their own art direction. Every widget takes the current `nxn_ui_tokens` (the OS look) and sizes in surface
pixels: pass `NXN_S(px)`, `nxn_os_fill(frac)` or 0 for the default size (a bare pixel literal is a design error).

Typical frame, between the backend init (`ImGui_ImplOpenGL3_Init`) and the buffer swap:

```cpp
#include <imgui.h>
#include <imgui_impl_opengl3.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_os_ui.h>

struct App { bool vsync = true; int quality = 1; };

static void draw_frame(App& app, nxn_display* d, int fb_w, int fb_h) {
    nxn_ui_tokens tok = NXN_STRUCT_INIT(nxn_ui_tokens);
    if (nxn_ui_tokens_get(&tok) != NXN_OK) nxn_os_default_tokens(&tok, true);  /* no system tokens: the kit's dark defaults */

    nxn_os_frame_begin(&tok, fb_w, fb_h);   /* scale, fonts, style, ImGui::NewFrame, full-window root */
        nxn_os_text(NXN_OS_TEXT_TITLE, "Settings");
        nxn_os_row_begin();
            static const char* items[] = {"Low", "Medium", "High"};
            nxn_os_select("quality", items, 3, &app.quality, nxn_os_fill(0.5f));
            if (nxn_os_button("Apply", NXN_OS_BTN_PRIMARY, tok)) app.vsync = !app.vsync;
        nxn_os_row_end();
    nxn_os_frame_end();                     /* closes open rows and the root window, ImGui::Render() */

    ImVec4 c = nxn_os_clear_color(tok);     /* the window background colour */
    (void)c;  /* glClearColor(c.x, c.y, c.z, c.w); glClear(...) through nxn_display_proc, then: */
    ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());
    nxn_display_swap(d);
}
```

| Function | Purpose | Needs |
|---|---|---|
| `nxn_os_frame_begin` | Starts an OS-look frame: refreshes tokens and UI scale, rebuilds fonts when needed, applies the style, starts ImGui and opens the full-window root. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_frame_begin_ex` | Like nxn_os_frame_begin with flags (NXN_OS_FRAME_NO_WINDOW: no root window; NXN_OS_FRAME_NO_BACKEND: another renderer backend). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_frame_end` | Closes open rows and the root window and calls ImGui::Render(). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_set_font_uploader` | Sets the callback that uploads the rebuilt font atlas to the renderer (only for a renderer other than the OpenGL 3 backend). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_set_text_zoom` | Sets the app's own text size (0.8 to 1.6) on top of the user's accessibility text size; fonts are rebuilt sharp. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_frame_state` | Returns the shared frame-layer state (scale, active, frame counter) used by every widget. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_scale` | Returns the current UI scale (1.0 is the OS's 1280 x 720 layout). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_s` | Converts OS pixels to surface pixels at the current scale (macro NXN_S does the same). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_tok` | Returns the kit's current tokens (the system's, refreshed each frame; defaults in a stand-alone .nro). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_sp` | Returns one of the OS spacing steps (4, 8, 12, 16, 24, 32) scaled. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_radius` | Returns an OS corner radius (control, field, row, card, pill) scaled. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_default_tokens` | Fills a token struct with the OS light or dark palette and metrics. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_imvec4` | Converts a 0xAARRGGBB token colour to an ImVec4 (optionally multiplying alpha). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_u32` | Converts a 0xAARRGGBB token colour to an ImU32 (optionally multiplying alpha). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_lerp_u32` | Blends two ImU32 colours. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_shift_u32` | Lightens or darkens a token colour by adding a delta to its RGB. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_clear_color` | Returns the window background colour to clear the surface with. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_apply_style` | Applies the OS light, dark or high-contrast look and metrics to ImGuiStyle (the frame layer does it every frame). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_font` | Returns the ImFont of a text role (NULL before the first frame). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_push_role` | Pushes a text role's font and colour for custom ImGui text. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_pop_role` | Pops what nxn_os_push_role pushed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_text` | Draws text in a role's font and colour (title, header, body, caption, strong, mono). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_text_colored` | Draws role text in an explicit 0xAARRGGBB colour. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_text_wrapped` | Draws a wrapped paragraph in a role inside a width (0 = the width left). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_gap` | Adds vertical space of one spacing step. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_row_begin` | Starts a line of controls with equal height, centred (optional height and gap). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_row_end` | Ends the row. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_fill` | Returns a width equal to a fraction (0..1) of the width left for the next item. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_align_right` | Makes the next item of the row end at the right edge. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_separator` | Draws a 1 px hairline across the available width. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_section_label` | Draws a subtle section header above a group of cards. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_card_begin` | Opens a card with the OS padding. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_card_begin_ex` | Opens a card with explicit width, padding and colours. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_card_end` | Closes the card. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_card_stack` | Returns the internal card nesting stack (normally unused by apps). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_card_depth` | Returns a reference to the current card nesting depth (normally unused by apps). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_labeled_begin` | Starts a form row: a label column, then the next widgets on the same line (close with nxn_os_row_end). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_labeled` | One-call form of a form row: label plus a lambda that draws the widget. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_button` | Draws an OS button (default, primary, destructive, plain or toolbar); true when clicked. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_toggle_button` | Draws a button with a clear on and off state; true when pressed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_icon_button` | Draws a square 44 px button with a system icon (with a text fallback); true when clicked. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_switch` | Draws the animated OS pill switch bound to a bool; true when it changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_switch_row` | Draws a row with a label and a switch; the whole row toggles; true when it changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_segmented_tabs` | Draws OS segmented capsule tabs bound to an index; true when it changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_dropdown` | Draws an OS dropdown with explicit tokens and height; true when the selection changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_select` | Draws an OS dropdown with the kit's tokens and control height; true when the selection changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_slider` | Draws the OS pill slider for a float; true when it changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_slider_int` | Draws the OS slider for an int; true when it changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_input` | Draws a single-line OS text field with a placeholder; true when the text changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_input_multiline` | Draws a multi-line OS text box; true when the text changed. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_badge` | Draws a pill status badge in a colour. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_progress_bar` | Draws a capsule progress bar for a fraction 0..1. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_kv_row` | Draws a key and value row with an optional divider. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_use_icon` | Registers a system icon so its glyph is in the font atlas (returns its code point; 0 if unknown). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_use_icons` | Registers several system icons at once. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_icon` | Returns the UTF-8 text of a registered icon for use inside ImGui text ("" when unavailable). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_sidebar_begin` | Opens a navigation side panel in the sidebar colour. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_sidebar_end` | Closes the side panel (always call it, even when begin returned false). | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_rail_item` | Draws a 44 px navigation rail row with icon and label; true when clicked. | Header-only (C++, ImGui); minNative 1.2 |
| `nxn_os_list_row` | Draws a 44 px (56 with subtitle) list row with title, subtitle, trailing text and chevron; true when clicked. | Header-only (C++, ImGui); minNative 1.2 |

Setup and helpers (frame state, scale, colours, text roles, alternative renderer):

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_os_ui.h>

static void upload_font_atlas() { /* re-create the font texture in your own renderer backend */ }

static void os_ui_setup_and_helpers(const nxn_ui_tokens& tok, int w, int h) {
    /* A renderer other than ImGui's OpenGL 3 backend: tell the kit how to upload the rebuilt atlas. */
    nxn_os_set_font_uploader(upload_font_atlas);
    nxn_os_set_text_zoom(1.25f);  /* an in-app "Large text" option */

    if (nxn_os_frame_begin_ex(&tok, w, h, NXN_OS_FRAME_NO_BACKEND)) {  /* NO_BACKEND: the app runs its own NewFrame */
        NxnOsFrameState& fs = nxn_os_frame_state();
        float scale = nxn_os_scale();
        const nxn_ui_tokens& live = nxn_os_tok();

        /* sizes: never a bare pixel literal */
        float pad = nxn_os_s(12.0f);                    /* the same as NXN_S(12) */
        float step = nxn_os_sp(NXN_OS_SP_L);
        float radius = nxn_os_radius(NXN_OS_R_CARD);
        (void)fs; (void)scale; (void)pad;

        /* colours */
        ImVec4 text_col = nxn_os_imvec4(live.text);
        ImU32 accent = nxn_os_u32(live.accent);
        ImU32 hover = nxn_os_shift_u32(live.accent, 0.08f);
        ImU32 mixed = nxn_os_lerp_u32(accent, nxn_os_u32(live.error), 0.5f);
        ImVec2 p = ImGui::GetCursorScreenPos();
        ImDrawList* dl = ImGui::GetWindowDrawList();
        dl->AddRectFilled(p, ImVec2(p.x + step * 4, p.y + step), mixed, radius);
        dl->AddRect(p, ImVec2(p.x + step * 4, p.y + step), hover, radius);
        ImGui::Dummy(ImVec2(step * 4, step));
        ImGui::PushStyleColor(ImGuiCol_Text, text_col);
        ImGui::PopStyleColor();

        /* text roles and fonts */
        nxn_os_text(NXN_OS_TEXT_HEADER, "Header");
        nxn_os_text_colored(NXN_OS_TEXT_CAPTION, "Caption in the error colour", live.error);
        nxn_os_text_wrapped(NXN_OS_TEXT_BODY, "A paragraph that wraps inside the width that is left.", 0.0f);
        nxn_os_push_role(NXN_OS_TEXT_MONO);
        ImGui::TextUnformatted("monospace log line");
        nxn_os_pop_role();
        ImFont* strong = nxn_os_font(NXN_OS_TEXT_STRONG);
        (void)strong;
        nxn_os_apply_style(live);  /* done by the frame layer every frame; call it yourself only without it */
        nxn_os_frame_end();
    }

    ImVec4 bg = nxn_os_clear_color(tok);
    (void)bg;
}
```

Layout, cards and form rows:

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_os_ui.h>

struct Form { bool vsync = true; int quality = 1; char name[48] = "My console"; };

static void layout_demo(Form& f, const nxn_ui_tokens& tok) {
    nxn_os_section_label("DISPLAY", tok);
    nxn_os_card_begin("display_card", tok, 0.0f);        /* width 0 = the width left */
        nxn_os_kv_row("Resolution", "1280 x 720", tok, true, 0);
        nxn_os_switch_row("Vertical sync", &f.vsync);
        static const char* levels[] = {"Low", "Medium", "High"};
        nxn_os_labeled("Quality", [&] { nxn_os_select("quality", levels, 3, &f.quality, nxn_os_fill(1.0f)); });
        nxn_os_labeled_begin("Name", 0.36f, 0.0f);       /* label column, then the widgets on the same line */
            nxn_os_input("name", "Device name", f.name, sizeof f.name, nxn_os_fill(1.0f));
        nxn_os_row_end();
    nxn_os_card_end();
    nxn_os_gap();                                        /* one spacing step */
    nxn_os_separator(tok);

    nxn_os_card_begin_ex("custom_card", NXN_S(320), NXN_S(16), NXN_S(12), tok, nxn_os_u32(tok.surface), nxn_os_u32(tok.border));
        int depth = 0;
        NxnOsCardState* stack = nxn_os_card_stack(&depth);  /* internal nesting state: normally unused */
        int& nest = nxn_os_card_depth();
        (void)stack; (void)nest;
        nxn_os_row_begin(0.0f, -1.0f);                      /* height 0 and gap -1 mean the OS defaults */
            nxn_os_text(NXN_OS_TEXT_BODY, "Left");
            nxn_os_align_right(NXN_S(80));                  /* the next item ends at the right edge */
            nxn_os_badge("New", tok.success, tok);
        nxn_os_row_end();
    nxn_os_card_end();
}
```

Controls (buttons, switches, tabs, dropdowns, sliders, text, progress, icons):

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_os_ui.h>

struct Panel { bool on = false, sw = true; int tab = 0, pick = 0, volume = 5; float gain = 0.5f; char note[256] = ""; char field[48] = ""; };

static void controls_demo(Panel& p, const nxn_ui_tokens& tok) {
    /* once, before the frame that shows the icons: they must be in the font atlas */
    static const char* icon_names[] = {"settings", "folder"};
    nxn_os_use_icons(icon_names, 2);
    uint32_t wifi_code = nxn_os_use_icon("wifi");
    (void)wifi_code;

    static const char* tabs[] = {"General", "Audio", "About"};
    nxn_os_segmented_tabs("tabs", tabs, 3, &p.tab, tok, 0.0f, 0.0f);

    nxn_os_row_begin();
        if (nxn_os_button("Save", NXN_OS_BTN_PRIMARY, tok)) nxn_log(NXN_LOG_INFO, "saved");
        if (nxn_os_button("Delete", NXN_OS_BTN_DESTRUCTIVE, tok, ImVec2(NXN_S(96), 0))) nxn_log(NXN_LOG_INFO, "deleted");
        nxn_os_toggle_button("Rumble", &p.on, 0.0f, "ON", "OFF");
        if (nxn_os_icon_button("open", "folder", "Open", NXN_OS_BTN_PLAIN, 0.0f)) nxn_log(NXN_LOG_INFO, "open");
    nxn_os_row_end();

    nxn_os_switch("sw", &p.sw, tok, 0.0f, 0.0f);

    static const char* modes[] = {"Auto", "Light", "Dark"};
    nxn_os_dropdown("mode", modes, 3, &p.pick, NXN_S(180), tok, 0.0f);

    nxn_os_slider("gain", &p.gain, 0.0f, 1.0f, tok, 0.0f, 0.0f);
    nxn_os_slider_int("volume", &p.volume, 0, 10, 0.0f);
    nxn_os_progress_bar(p.gain, NXN_S(240), 0.0f, tok.accent, tok);

    nxn_os_input("field", "Search", p.field, sizeof p.field, 0.0f, 0);
    nxn_os_input_multiline("note", p.note, sizeof p.note, ImVec2(0, 0), 0);

    ImGui::Text("%s Network", nxn_os_icon("wifi"));  /* an icon inside ordinary ImGui text */
}
```

Navigation (sidebar, rail items, list rows):

```cpp
#include <imgui.h>
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_os_ui.h>

static void navigation_demo(int& page) {
    if (nxn_os_sidebar_begin("sidebar", 0.0f, 0.0f)) {  /* width 0 = 220 px scaled; height 0 = the height left */
        if (nxn_os_rail_item("nav_general", "settings", "General", page == 0)) page = 0;
        if (nxn_os_rail_item("nav_files", "folder", "Files", page == 1)) page = 1;
    }
    nxn_os_sidebar_end();  /* always, like ImGui::EndChild */

    ImGui::SameLine();
    if (nxn_os_list_row("row_game", "Super Game", "Last played yesterday", "1.2 GB", page == 2, true)) page = 2;
    if (nxn_os_list_row("row_plain", "Plain row", NULL, NULL, false, false)) page = 3;
}
```


## `nxn_phys.h`

3D collision: static meshes and boxes, ray, sphere and capsule queries, capsule character controllers and trigger
volumes. Windowed apps only (`NXN_CAP_PHYS`). y is up. Zero means "the default" (max_dist 0 = 1000, mask 0 = every
layer, dt 0 = 1/60 s). Ids are `int32_t`; queries may run on several threads while nothing changes the world.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_phys_world_create` | Creates a collision world with a memory budget in MB (0 = 64); at most 16 worlds per app. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_world_destroy` | Frees the world and everything in it. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_add_mesh` | Adds a static triangle mesh (vertices and optional indices are copied); returns a body id. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_add_box` | Adds a solid box (centre and half extents); returns a body id. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_set_pos` | Moves a body or trigger (a moving platform carries controllers) or teleports a controller. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_pos` | Reads the position of an object (a controller: its feet). | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_set_layer` | Changes the layer bit mask of an object. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_remove` | Removes a body, controller or trigger. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_raycast` | Returns the nearest hit along a direction (bodies and controllers); NXN_ERR_NOT_FOUND when none. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_raycast_all` | Returns every hit along a direction, nearest first. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_sweep_sphere` | Moves a sphere along a direction and returns its first contact (fast projectiles do not pass thin walls). | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_sweep_capsule` | Moves a standing capsule along a direction and returns its first contact. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_overlap` | Lists the ids of everything a sphere touches (bodies, controllers, triggers). | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_controller` | Creates a capsule character controller with its feet at a point. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_move` | Steps a controller by dt with a horizontal speed: gravity, slopes, steps, wall sliding. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_jump` | Makes the controller jump on the next move (NXN_ERR_NOT_READY when it is not on the ground). | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_trigger` | Creates a trigger volume (box, sphere or capsule) that reports controllers entering and leaving. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_events` | Returns the trigger enter and leave events since the last call. | `NXN_CAP_PHYS`; minNative 1.2 |
| `nxn_phys_stats` | Reads body, controller, trigger and triangle counts and memory use. | `NXN_CAP_PHYS`; minNative 1.2 |

```c
#include <nexvyn/nxn_phys.h>

static int phys_demo(void) {
    nxn_phys_world* w = NULL;
    if (nxn_phys_world_create(0, &w) != NXN_OK) return -1;  /* NXN_ERR_UNSUPPORTED without NXN_CAP_PHYS */

    int32_t floor_id = 0, ramp_id = 0, hero = 0, zone = 0;
    nxn_phys_add_box(w, 0, -0.5f, 0, 50, 0.5f, 50, 0, &floor_id);  /* centre, half extents, layer 0 = default */
    static const float tri[] = {0, 0, 0, 4, 0, 0, 0, 0, 4};          /* one triangle: xyz per vertex */
    nxn_phys_add_mesh(w, tri, 3, NULL, 0, 10, 0, 10, 0, &ramp_id);   /* no indices: every 3 vertices are a triangle */
    nxn_phys_set_pos(w, ramp_id, 12, 0, 10);
    float x, y, z;
    nxn_phys_pos(w, ramp_id, &x, &y, &z);
    nxn_phys_set_layer(w, ramp_id, 1);

    nxn_phys_controller(w, 0, 0, 0, NULL, &hero);                      /* default capsule (0.35 m x 1.8 m) */
    nxn_phys_trigger(w, NXN_PHYS_SPHERE, 5, 0, 0, 1.5f, 0, 0, 0, &zone);

    for (int frame = 0; frame < 60; frame++) {  /* every frame */
        nxn_phys_state st = NXN_STRUCT_INIT(nxn_phys_state);
        nxn_phys_move(w, hero, 3.0f, 0.0f, 1.0f / 60, &st);  /* walk +x at 3 m/s */
        if (frame == 10 && st.grounded) nxn_phys_jump(w, hero);

        nxn_phys_event ev[8];
        ev[0].size = sizeof ev[0];
        uint32_t n = 0;
        if (nxn_phys_events(w, ev, 8, &n) == NXN_OK)
            for (uint32_t i = 0; i < n; i++)
                nxn_log(NXN_LOG_DEBUG, "trigger %d %s", (int)ev[i].trigger, ev[i].enter ? "entered" : "left");
    }

    nxn_phys_hit hit = NXN_STRUCT_INIT(nxn_phys_hit);
    if (nxn_phys_raycast(w, 0, 5, 0, 0, -1, 0, 0, 0, &hit) == NXN_OK) nxn_log(NXN_LOG_INFO, "ground %.2f m below, normal y %.2f", (double)hit.dist, (double)hit.ny);

    nxn_phys_hit hits[8];
    hits[0].size = sizeof hits[0];  /* records are hits[0].size bytes each */
    uint32_t count = 0;
    nxn_phys_raycast_all(w, 0, 5, 0, 0, -1, 0, 0, 0, hits, 8, &count);

    nxn_phys_sweep_sphere(w, 0, 2, 0, 0.2f, 1, 0, 0, 20.0f, 0, &hit);            /* a projectile */
    nxn_phys_sweep_capsule(w, 0, 0, 0, 0.35f, 1.8f, 1, 0, 0, 5.0f, 0, &hit);    /* can the character go there? */

    int32_t ids[16];
    uint32_t touching = 0;
    nxn_phys_overlap(w, 5, 0, 0, 2.0f, 0, ids, 16, &touching);  /* what is inside the zone */

    nxn_phys_counts stats = NXN_STRUCT_INIT(nxn_phys_counts);
    if (nxn_phys_stats(w, &stats) == NXN_OK) nxn_log(NXN_LOG_INFO, "%u bodies, %u KB of %u KB", (unsigned)stats.bodies, (unsigned)stats.memory_kb, (unsigned)stats.budget_kb);

    nxn_phys_remove(w, zone);
    nxn_phys_world_destroy(w);
    return 0;
}
```


## `nxn_port_input.h`

Universal port input (header-only, C and C++): turns gamepad, multi-touch gestures, mouse, USB keyboard and the on-screen
keyboard into one event stream for ported PC games and emulators. Four ready profiles (gamepad, RTS, CRPG, FPS) plus your
own button bindings. Not part of the umbrella header. Most apps call only `nxn_pi_init`, `nxn_pi_update` and
`nxn_pi_poll_event`; the other helpers are the building blocks those use and may be called to inject events.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_pi_init` | Zeroes a context and sets it up for a profile and a view size (cursor, dead zone, gesture thresholds). | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_apply_profile` | Replaces the bindings with the preset of a profile (gamepad, RTS, CRPG or FPS). | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_clear_bindings` | Removes every button binding of the context. | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_bind` | Adds one binding from a button mask to a key, mouse button, wheel step or on-screen keyboard toggle. | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_update` | Polls all inputs once per frame and queues events (call before nxn_pi_poll_event). | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_poll_event` | Takes the oldest queued event; returns 1 when one was written, 0 when none is left. | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_push` | Adds a synthetic event to the queue (the oldest is dropped when the queue is full). | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_now_ms` | Returns the monotonic time in milliseconds used by the gesture timers. | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_wrap_angle` | Wraps an angle in radians into -pi..pi (0 for a non-finite or huge value). | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_finish_tap` | Internal: ends a single-finger tap and detects a double tap. | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_pi_emit_zoom` | Internal: queues a zoom step as a wheel notch, Ctrl and plus or minus keys, or a pinch event. | Header-only (inline helper, no host import); minNative 1.2 |

```c
#include <string.h>
#include <nexvyn/nxn_port_input.h>

static nxn_pi_ctx pi;  /* a large struct: keep it static or on the heap */

static void port_input_setup(void) {
    nxn_pi_init(&pi, NXN_PI_PROFILE_RTS, 1280.0f, 720.0f);  /* stick cursor, pinch zoom, two-finger right click */
    pi.pinch_mode = NXN_PI_PINCH_WHEEL;
    pi.cursor_speed = 600.0f;

    /* custom mapping instead of a preset */
    nxn_pi_clear_bindings(&pi);
    nxn_pi_bind(&pi, NXN_BTN_A, NXN_PI_BIND_KEY, 40);                    /* A sends Return (HID 40) */
    nxn_pi_bind(&pi, NXN_BTN_ZR, NXN_PI_BIND_MOUSE_BTN, NXN_MOUSE_LEFT);
    nxn_pi_bind(&pi, NXN_BTN_Y, NXN_PI_BIND_TOGGLE_OSK, 0);              /* Y opens the on-screen keyboard */
    nxn_pi_apply_profile(&pi, NXN_PI_PROFILE_FPS);                        /* or go back to a preset */
}

static void port_input_frame(float dt) {
    nxn_pi_update(&pi, dt);
    nxn_pi_event ev;
    while (nxn_pi_poll_event(&pi, &ev)) {
        switch (ev.type) {
            case NXN_PI_EV_MOUSE_MOVE: /* ev.x, ev.y, ev.dx, ev.dy */ break;
            case NXN_PI_EV_MOUSE_DOWN: /* ev.button is NXN_MOUSE_* */ break;
            case NXN_PI_EV_KEY_DOWN: nxn_log(NXN_LOG_DEBUG, "key %u mods %u", (unsigned)ev.hid_usage, (unsigned)ev.mods); break;
            case NXN_PI_EV_PINCH: /* ev.pinch_delta > 0 zooms in */ break;
            case NXN_PI_EV_TEXT: nxn_log(NXN_LOG_DEBUG, "text %s", ev.text); break;
            default: break;
        }
    }
}

static void port_input_synthetic(void) {  /* helpers behind the scenes; also usable to inject events */
    nxn_pi_event ev;
    memset(&ev, 0, sizeof ev);
    ev.type = NXN_PI_EV_KEY_DOWN;
    ev.hid_usage = 44;  /* Space */
    nxn_pi_push(&pi, &ev);
    nxn_pi_emit_zoom(&pi, 640.0f, 360.0f, +1);   /* one zoom-in step in the current pinch mode */
    nxn_pi_finish_tap(&pi, nxn_pi_now_ms());     /* normally driven by nxn_pi_update */
    float a = nxn_pi_wrap_angle(7.0f);            /* about 0.72 rad */
    (void)a;
}
```

## `nxn_power.h`

Battery, charger, dock and network state, and the loading boost. `NXN_EVENT_POWER` (apps with `minNative` 1.2) says
something changed.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_power_get` | Fills battery percent (-1 unknown), charging, docked and online flags; cheap enough to call every frame. | `NXN_CAP_POWER_STATE`; minNative 1.2 |
| `nxn_power_perf_hint` | Requests the official CPU loading boost for up to 20 seconds while loading, or returns to normal. | Windowed (`perf.loadBoost` & `perf.official`); minNative 1.5 |

```c
static void adapt_to_power(void) {
    nxn_power p = NXN_STRUCT_INIT(nxn_power);
    if (nxn_power_get(&p) != NXN_OK) return;  /* NXN_ERR_UNSUPPORTED in a stand-alone .nro */
    if (p.percent >= 0 && p.percent < 15 && !p.charging) nxn_log(NXN_LOG_INFO, "low battery: lower the frame rate");
    if (!p.online) nxn_log(NXN_LOG_INFO, "offline: skip online requests");
}

static void load_level(void) {
    nxn_power_perf_hint(NXN_PERF_LOADING);  /* boost during the load window */
    /* ... read and decompress the level ... */
    nxn_power_perf_hint(NXN_PERF_NORMAL);
}
```

## `nxn_provider.h`

The runtime provider ABI v1: the contract of a package (`"type": "lib"`) that runs apps of one language. The header
declares only types and the export symbol names; **the provider package defines the C functions below** and the OS calls
them. Its drawing entry point is optional. (The optional size export is named like the surface struct typedef, so this
guide does not show it; see [NATIVE_KIT.md](NATIVE_KIT.md), "Runtime providers".)

| Function | Purpose | Needs |
|---|---|---|
| `nxn_provider_query` | Provider export: writes the provider identity (id, version, kind, runtime); must not allocate or start threads. | Runtime provider package export (type lib) |
| `nxn_provider_create` | Provider export: creates one instance for one app from the host table and a JSON config. | Runtime provider package export (type lib) |
| `nxn_provider_start` | Provider export: starts or resumes the app. | Runtime provider package export (type lib) |
| `nxn_provider_stop` | Provider export: pauses the app (may be absent; a stop without a start is a no-op). | Runtime provider package export (type lib) |
| `nxn_provider_destroy` | Provider export: releases the instance. | Runtime provider package export (type lib) |
| `nxn_provider_draw` | Provider export (optional): draws one RGBA8 frame into the host-owned surface; NXN_ERR_BUSY keeps the previous frame. | Runtime provider package export (type lib), optional, provider ABI 1.1 |

```c
#include <stdlib.h>
#include <nexvyn/nxn_provider.h>

struct nxn_provider {            /* the provider's own instance state; the OS only sees the pointer */
    const nxn_provider_host* host;
    int running;
};

NXN_API nxn_result nxn_provider_query(uint32_t abi_gen, nxn_provider_info* out) {
    if (!out || abi_gen != NXN_PROVIDER_ABI_GEN) return NXN_ERR_UNSUPPORTED;  /* another generation: clean refusal */
    out->abi_gen = NXN_PROVIDER_ABI_GEN;
    out->id = "example.runtime.demo";
    out->version = "1.0.0";
    out->kind = NXN_PROVIDER_RUNTIME;
    out->runtime = "demo";
    out->capabilities = NULL;
    return NXN_OK;
}

NXN_API nxn_result nxn_provider_create(const nxn_provider_host* host, const char* config, size_t config_size, nxn_provider** out) {
    (void)config; (void)config_size;  /* NUL-terminated JSON; keep no pointer to it after returning */
    nxn_provider* p = (nxn_provider*)calloc(1, sizeof *p);
    if (!p) return NXN_ERR_NO_MEMORY;
    p->host = host;
    if (host && host->log) host->log(host->user, 0, "demo provider created");
    *out = p;
    return NXN_OK;
}

NXN_API nxn_result nxn_provider_start(nxn_provider* p) { p->running = 1; return NXN_OK; }
NXN_API void nxn_provider_stop(nxn_provider* p) { p->running = 0; }
NXN_API void nxn_provider_destroy(nxn_provider* p) { free(p); }

NXN_API nxn_result nxn_provider_draw(nxn_provider* p, nxn_provider_surface* s) {
    if (!p->running || s->format != NXN_PROVIDER_SURFACE_RGBA8) return NXN_ERR_BUSY;  /* nothing new to show */
    for (uint32_t y = 0; y < s->height; y++) {
        uint8_t* row = (uint8_t*)s->pixels + (size_t)y * s->stride;
        for (uint32_t x = 0; x < s->width; x++) {
            row[4 * x + 0] = (uint8_t)(x & 0xFFu);
            row[4 * x + 1] = (uint8_t)(y & 0xFFu);
            row[4 * x + 2] = 0x80;
            row[4 * x + 3] = 0xFF;
        }
    }
    return NXN_OK;  /* never keep s->pixels after returning */
}

/* The function types in the header let the compiler check every signature above. */
static const nxn_provider_query_fn check_query = nxn_provider_query;
static const nxn_provider_create_fn check_create = nxn_provider_create;
static const nxn_provider_draw_fn check_draw = nxn_provider_draw;
```

## `nxn_scroll_physics.h`

Shared kinetic scrolling math (header-only, C-compatible, no host imports): finger drag, fling on release, friction that
does not depend on the frame rate.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_scroll_can_move` | Tells whether a drag of finger_delta can move a list at this position within 0..limit. | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_scroll_release` | Turns the release velocity into a fling velocity (0 when the finger paused or the speed is below the catch speed). | Header-only (inline helper, no host import); minNative 1.2 |
| `nxn_scroll_step` | Advances a fling by dt seconds with exact friction; returns 1 while it is still moving. | Header-only (inline helper, no host import); minNative 1.2 |

```c
#include <nexvyn/nxn_scroll_physics.h>

static float list_pos, list_vel;

/* A finger moved by dy pixels (dragging down moves the content down: position decreases). */
static void on_drag(float dy, float content_limit) {
    if (nxn_scroll_can_move(list_pos, content_limit, dy)) list_pos -= dy;
}

/* The finger lifted after moving at `velocity` px/s; `idle_s` is the pause between the last move and the lift. */
static void on_release(float velocity, double idle_s) {
    list_vel = nxn_scroll_release(velocity, idle_s);
}

/* Every frame while the list is not being dragged. */
static int on_frame(float dt, float content_limit) {
    int moving = nxn_scroll_step(&list_pos, &list_vel, dt);
    if (list_pos < 0.0f || list_pos > content_limit) {  /* hit an end: stop the fling and clamp */
        list_vel = 0.0f;
        list_pos = list_pos < 0.0f ? 0.0f : content_limit;
        moving = 0;
    }
    return moving;
}
```

## `nxn_stream.h`

Streaming reads of big files (disc images, data packs, ROMs) without loading them whole, through the system's shared
block cache. Needs `NXN_CAP_STREAM` for the cache; in a stand-alone `.nro` reads go to the file directly. `rel` follows
the same folder rules as `nxn_fs.h`. Streams are read-only.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_stream_open` | Opens a file inside the app's folders for streaming and reports its size. | `NXN_CAP_STREAM`; minNative 1.2 |
| `nxn_stream_read` | Reads a byte range into your buffer; with NXN_STREAM_NOWAIT returns NXN_ERR_BUSY when the data is not in memory yet. | `NXN_CAP_STREAM`; minNative 1.2 |
| `nxn_stream_prefetch` | Starts loading a range in the background and returns at once (a hint). | `NXN_CAP_STREAM`; minNative 1.2 |
| `nxn_stream_cancel` | Takes back queued prefetch work for a range that has not started loading (after a seek). | `NXN_CAP_STREAM`; minNative 1.3 |
| `nxn_stream_close` | Closes the stream and gives its cached blocks back. | `NXN_CAP_STREAM`; minNative 1.2 |

```c
static int stream_demo(void) {
    nxn_stream* s = NULL;
    uint64_t size = 0;
    if (nxn_stream_open(NXN_DIR_DATA, "games/disc.iso", &s, &size) != NXN_OK) return -1;

    nxn_result r = nxn_stream_prefetch(s, 0, 1u << 20);  /* the first megabyte, loaded in the background */
    if (r == NXN_ERR_BUSY) { /* admission budget full: retry on a later frame, do not spin */ }

    static uint8_t buf[2048];
    uint64_t got = 0;
    if (nxn_stream_read(s, 0x8000, buf, sizeof buf, 0, &got) == NXN_OK)  /* waits for the data if needed */
        nxn_log(NXN_LOG_INFO, "read %llu of %llu bytes", (unsigned long long)got, (unsigned long long)size);

    /* from an audio or render thread: never wait for the card */
    if (nxn_stream_read(s, 0x100000, buf, sizeof buf, NXN_STREAM_NOWAIT, &got) == NXN_ERR_BUSY) { /* not cached yet */ }

    uint64_t cancelled = 0;
    nxn_stream_cancel(s, 0, 1u << 20, &cancelled);  /* the user seeked away */
    nxn_stream_close(s);
    return 0;
}
```

## `nxn_sys.h`

Time, threads, logging, the memory budget and the system services (permissions, notification, clipboard, rumble, file
dialogs, granted folders, the save folder and its backups). The service calls are windowed-mode only and answer
`NXN_ERR_UNSUPPORTED` without their capability bit.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_time_ns` | Returns a monotonic time in nanoseconds since boot. | Always; minNative 1.0 |
| `nxn_time_unix` | Returns the wall clock in seconds since 1970 (UTC). | Always; minNative 1.0 |
| `nxn_sleep_ns` | Blocks the calling thread for a number of nanoseconds. | Always; minNative 1.0 |
| `nxn_memory_budget_get` | Fills the advisory free-heap snapshot (free heap, shell reserve, available bytes). | `NXN_CAP_MEMORY_BUDGET`; minNative 1.2 |
| `nxn_memory_budget_request` | Checks a desired working-set size against the snapshot (NXN_ERR_NO_MEMORY means too big; no reservation). | `NXN_CAP_MEMORY_BUDGET`; minNative 1.2 |
| `nxn_thread_start` | Starts a worker thread with a name, stack size and core hint; a crash in it ends the app cleanly. | Always; minNative 1.0 |
| `nxn_thread_join` | Waits for the thread and frees its handle (every thread must be joined before the app returns). | Always; minNative 1.0 |
| `nxn_log` | Writes a printf-style line to the app's log (Console app and crash reports read it). | Always; minNative 1.0 |
| `nxn_log_write` | Writes a plain message to the app's log without formatting. | Always; minNative 1.0 |
| `nxn_perm_query` | Returns the state of a permission ("network", "notifications"): not declared, denied or granted. | `NXN_CAP_PERMISSIONS`; minNative 1.1 |
| `nxn_perm_request` | Asks the user again for a declared but denied permission (at most once per session); waits for the answer. | `NXN_CAP_PERMISSIONS`; minNative 1.1 |
| `nxn_notify` | Posts a notification banner with a title and body (needs the "notifications" permission). | `NXN_CAP_NOTIFY` + `"notifications"` permission; minNative 1.1 |
| `nxn_clipboard_get` | Copies the clipboard text (UTF-8) into your buffer. | `NXN_CAP_CLIPBOARD`; minNative 1.1 |
| `nxn_clipboard_set` | Replaces the clipboard text. | `NXN_CAP_CLIPBOARD`; minNative 1.1 |
| `nxn_rumble` | Rumbles all controllers with one strength (0..1) for 1..2000 ms; 0 stops it. | `NXN_CAP_RUMBLE`; minNative 1.1 |
| `nxn_pick` | Shows the OS open-file, save-file or folder dialog and waits; returns the chosen full path. | `NXN_CAP_PICKER`; minNative 1.1 |
| `nxn_grant_get` | Returns the index-th folder the user gave this app access to. | `NXN_CAP_PICKER`; minNative 1.1 |
| `nxn_grant_check` | Tells whether a path is a granted folder or lies inside one. | `NXN_CAP_PICKER`; minNative 1.1 |
| `nxn_grant_revoke` | Gives a granted folder back. | `NXN_CAP_PICKER`; minNative 1.1 |
| `nxn_save_path` | Returns the full path of the user's save folder for the app (created when missing). | `NXN_CAP_SAVEDATA`; minNative 1.1 |
| `nxn_save_backup` | Copies the save folder into a named backup slot outside the app's data. | `NXN_CAP_SAVEDATA`; minNative 1.1 |
| `nxn_save_restore` | Replaces the save folder with a backup slot (the current save is kept until the copy is in place). | `NXN_CAP_SAVEDATA`; minNative 1.1 |
| `nxn_save_backup_get` | Returns the name of the index-th backup slot, sorted by name. | `NXN_CAP_SAVEDATA`; minNative 1.1 |
| `nxn_save_backup_delete` | Deletes a backup slot. | `NXN_CAP_SAVEDATA`; minNative 1.1 |
| `nxn_thread_hint_request` | Requests worker cores (0..2) and a throughput or normal priority hint; returns the cores granted. | Windowed; minNative 1.2 |
| `nxn_thread_hint_host_request` | Host import behind nxn_thread_hint_request (apps call the wrapper instead). | Windowed; minNative 1.2 |
| `nxn_thread_cpu_ns` | Returns the CPU time the calling thread has used, in nanoseconds (0 when the kernel does not report it). | Windowed; minNative 1.3 |

Time, threads, memory and logging:

```c
static void worker_main(void* arg) {
    int* counter = (int*)arg;
    for (int i = 0; i < 100; i++) (*counter)++;
    nxn_log(NXN_LOG_DEBUG, "worker cpu time %llu ns", (unsigned long long)nxn_thread_cpu_ns());
}

static int sys_core_demo(void) {
    uint64_t t0 = nxn_time_ns();
    int64_t wall = nxn_time_unix();
    nxn_log(NXN_LOG_INFO, "unix time %lld", (long long)wall);
    nxn_log_write(NXN_LOG_WARN, "a plain message, no formatting");

    nxn_memory_budget mb = NXN_STRUCT_INIT(nxn_memory_budget);
    if (nxn_memory_budget_get(&mb) == NXN_OK && nxn_memory_budget_request(256ull << 20) == NXN_ERR_NO_MEMORY)
        nxn_log(NXN_LOG_WARN, "256 MB working set will not fit (%llu bytes free)", (unsigned long long)mb.available_bytes);

    nxn_thread_hint_priority granted = NXN_THREAD_HINT_NORMAL;
    uint32_t cores = nxn_thread_hint_request(2, NXN_THREAD_HINT_THROUGHPUT, &granted);  /* before starting workers */
    uint32_t cores_direct = nxn_thread_hint_host_request(0, NXN_THREAD_HINT_NORMAL, NULL); /* the import the wrapper uses; apps do not call it */
    (void)cores; (void)cores_direct;

    static int counter;
    nxn_thread_params tp = NXN_STRUCT_INIT(nxn_thread_params);
    tp.fn = worker_main;
    tp.arg = &counter;
    tp.name = "loader";
    tp.core = -2;  /* any worker core */
    nxn_thread* t = NULL;
    if (nxn_thread_start(&tp, &t) != NXN_OK) return -1;
    nxn_sleep_ns(1000000ull);  /* 1 ms */
    if (nxn_thread_join(t) != NXN_OK) return -1;  /* frees the handle on success */
    nxn_log(NXN_LOG_INFO, "elapsed %llu ns", (unsigned long long)(nxn_time_ns() - t0));
    return 0;
}
```

Permissions, notification, clipboard, rumble:

```c
static void services_demo(void) {
    nxn_perm_state ps = NXN_PERM_NOT_DECLARED;
    if (nxn_perm_query("notifications", &ps) == NXN_OK && ps == NXN_PERM_DENIED)
        nxn_perm_request("notifications", &ps);  /* a dialog, at most once per session */
    if (ps == NXN_PERM_GRANTED) nxn_notify("Download finished", "level3.pak is ready");

    nxn_clipboard_set("copied from the app");
    char text[256];
    size_t len = 0;
    if (nxn_clipboard_get(text, sizeof text, &len) == NXN_OK) nxn_log(NXN_LOG_INFO, "clipboard (%u bytes): %s", (unsigned)len, text);

    nxn_rumble(0.5f, 150);  /* all controllers, half strength, 150 ms */
}
```

File dialogs, granted folders and the save folder:

```c
static void files_demo(void) {
    nxn_pick_params pp = NXN_STRUCT_INIT(nxn_pick_params);
    pp.kind = NXN_PICK_FOLDER;
    pp.flags = NXN_PICK_REMEMBER;  /* keep the folder granted across runs */
    pp.title = "Choose your ROM folder";
    char path[512];
    nxn_result r = nxn_pick(&pp, path, sizeof path);  /* waits for the user: call from a menu or a worker thread */
    if (r == NXN_ERR_CANCELLED) return;               /* the user dismissed it; nothing is wrong */
    if (r == NXN_OK) nxn_log(NXN_LOG_INFO, "chosen: %s", path);

    int granted = 0;
    if (nxn_grant_check(path, &granted) == NXN_OK && granted) nxn_log(NXN_LOG_INFO, "access is kept");
    char kept[512];
    for (uint32_t i = 0; nxn_grant_get(i, kept, sizeof kept) == NXN_OK; i++) nxn_log(NXN_LOG_INFO, "granted folder %u: %s", (unsigned)i, kept);
    nxn_grant_revoke(path);  /* give it back (the exact path nxn_grant_get returned) */

    char save_dir[512];
    if (nxn_save_path(save_dir, sizeof save_dir) == NXN_OK) nxn_log(NXN_LOG_INFO, "save folder: %s", save_dir);
    if (nxn_save_backup("before-boss") == NXN_OK) {  /* slot names: 1..48 of A-Z a-z 0-9 . _ - */
        char slot[64];
        for (uint32_t i = 0; nxn_save_backup_get(i, slot, sizeof slot) == NXN_OK; i++) nxn_log(NXN_LOG_INFO, "slot %s", slot);
        nxn_save_restore("before-boss");
        nxn_save_backup_delete("before-boss");
    }
}
```

## `nxn_ui.h`

The Nexvyn OS look for apps that should look like part of the system (tools, settings, editors, emulator front ends):
UI tokens, system fonts, icon names, and the app's own translated texts (`lang/<code>.json`). Games build their own look
and do not use it.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_ui_tokens_get` | Fills the OS colours, radii, spacing, font sizes, text scale and UI scale (a snapshot refreshed on theme change). | `NXN_CAP_UI_TOKENS`; minNative 1.1 |
| `nxn_ui_font_get` | Returns the bytes of a system font (sans, medium, bold, mono, icons, CJK) for ImGui or any text renderer. | `NXN_CAP_UI_TOKENS`; minNative 1.1 |
| `nxn_ui_icon_code` | Returns the code point of a system icon name ("folder", "wifi") in the icon font (0 when unknown). | `NXN_CAP_UI_TOKENS`; minNative 1.1 |
| `nxn_tr` | Returns the translated text of a key from lang/<code>.json, or the key itself when missing. | `NXN_CAP_TEXT`; minNative 1.1 |
| `nxn_tr_format` | Returns a translated text with {0}, {1}... replaced by your arguments, into your buffer. | `NXN_CAP_TEXT`; minNative 1.1 |

```c
static void ui_demo(void) {
    nxn_ui_tokens t = NXN_STRUCT_INIT(nxn_ui_tokens);
    if (nxn_ui_tokens_get(&t) == NXN_OK)  /* needs NXN_CAP_UI_TOKENS; call again on NXN_EVENT_THEME */
        nxn_log(NXN_LOG_INFO, "dark=%u accent=0x%08x radius=%.1f ui_scale=%.2f", (unsigned)t.dark, (unsigned)t.accent,
                (double)t.corner_radius, (double)t.ui_scale);

    const void* font = NULL;
    size_t font_bytes = 0;
    if (nxn_ui_font_get(NXN_UI_FONT_SANS, &font, &font_bytes) == NXN_OK) { /* feed ImGui AddFontFromMemoryTTF; never free */ }

    uint32_t folder = nxn_ui_icon_code("folder");  /* draw it with NXN_UI_FONT_ICONS */
    (void)folder;

    nxn_log(NXN_LOG_INFO, "%s", nxn_tr("title"));  /* {"title": "Counter"} in lang/en.json */
    char line[128];
    const char* args[] = {"7"};
    if (nxn_tr_format("times", line, sizeof line, args, 1) == NXN_OK)  /* "Clicked {0} times" */
        nxn_log(NXN_LOG_INFO, "%s", line);
}
```

## `nxn_vk.h`

The Vulkan entry resolver. `nxn_vk_proc` is an optional import (weak): test it before calling. Windowed modules only;
the app owns every Vulkan object.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_vk_proc` | Weak host import: returns a Vulkan function pointer by name (start with "vkGetInstanceProcAddr"); NULL when unavailable. | `NXN_CAP_VULKAN` + `NXN_GFX_API_VULKAN`; minNative 1.2 |
| `nxn_vk_available` | Header-only check: Vulkan capability set, advertised in the graphics API bits, and the resolver present. | `NXN_CAP_VULKAN` + `NXN_GFX_API_VULKAN`; minNative 1.2 |

```c
#include <nexvyn/nxn_vk.h>

typedef void (*VoidFn)(void);

static int vulkan_loader(VoidFn* get_instance_proc_addr) {
    if (!nxn_vk_available()) return 0;          /* never call nxn_vk_proc without this (or a NULL check) */
    void* p = nxn_vk_proc("vkGetInstanceProcAddr");
    if (!p) return 0;
    *get_instance_proc_addr = (VoidFn)p;        /* cast to PFN_vkGetInstanceProcAddr and create the VkInstance */
    return 1;
}
```


## `nxn_vm.h`

Sparse virtual memory for emulators and runtimes that need a large fixed address range (a guest address space, a GC
heap) but back only the parts they touch: reserve, commit, decommit, protect, write-watch and an address-space query.
Windowed apps; `nxn_vm.h` is not part of the umbrella header. Auto-commit needs `NXN_CAP_VM_AUTO_COMMIT`, protection and write-watch need `NXN_VM_CAN_PROTECT` and the
fault handler setting.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_vm_reserve` | Reserves a fixed address range (up to 32 GiB) without backing RAM; picks the best backend for the flags. | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.2 |
| `nxn_vm_get` | Fills the region's base address, size, backend, abilities and committed bytes. | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.2 |
| `nxn_vm_commit` | Backs a range (64 KiB granules) with zeroed read-write memory. | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.2 |
| `nxn_vm_decommit` | Takes the backing of a range away (RAM returns with a sparse backend). | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.2 |
| `nxn_vm_protect` | Sets 4 KiB pages of committed granules to none, read-only or read-write. | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.2 |
| `nxn_vm_release` | Gives the whole region back (backing, address range, charge). | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.2 |
| `nxn_vm_watch` | Arms write-watch on committed read-write pages: a store marks the page dirty and continues. | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler`; minNative 1.3 |
| `nxn_vm_watch_collect` | Copies the offsets of dirty pages (ascending) and clears those marks. | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler`; minNative 1.3 |
| `nxn_vm_write` | Copies bytes into watched pages with the host's page locking (marks them dirty). | `NXN_VM_CAN_PROTECT` + `native.windowedFaultHandler`; minNative 1.3 |
| `nxn_vm_query` | Lists free and used ranges of the process address space between two addresses. | Windowed (`NXN_CAP_VM_AUTO_COMMIT` for auto-commit); minNative 1.4 |

```c
#include <string.h>
#include <nexvyn/nxn_vm.h>

static int vm_demo(void) {
    nxn_vm_region* vm = NULL;
    if (nxn_vm_reserve(1ull << 30, NXN_VM_NEED_PROTECT | NXN_VM_NEED_SPARSE, &vm) != NXN_OK) return -1;

    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    if (nxn_vm_get(vm, &info) != NXN_OK || nxn_vm_commit(vm, 0, 2 * NXN_VM_COMMIT_GRANULE) != NXN_OK) {
        nxn_vm_release(vm);
        return -1;
    }
    memset(info.base, 1, 2 * NXN_VM_COMMIT_GRANULE);  /* only committed granules may be touched */

    if (info.abilities & NXN_VM_CAN_PROTECT) {
        nxn_vm_protect(vm, 0, NXN_VM_PROTECT_GRANULE, NXN_VM_PROT_R);   /* the first 4 KiB page: read-only */
        nxn_vm_protect(vm, 0, NXN_VM_PROTECT_GRANULE, NXN_VM_PROT_RW);  /* and writable again */

        /* write-watch (a recompiler's self-modifying-code detector) */
        if (nxn_vm_watch(vm, 0, NXN_VM_COMMIT_GRANULE) == NXN_OK) {
            static const uint8_t patch[16] = {1, 2, 3};
            nxn_vm_write(vm, 0x100, patch, sizeof patch);  /* the host-assisted copy marks the page dirty */
            uint64_t dirty[16];
            size_t n = 0;
            if (nxn_vm_watch_collect(vm, dirty, 16, &n) == NXN_OK && n > 0) {
                /* dirty[0] is the offset of a modified page: invalidate its translated code, then rearm */
                nxn_vm_watch(vm, dirty[0], NXN_VM_PROTECT_GRANULE);
            }
        }
    }
    nxn_vm_decommit(vm, 0, NXN_VM_COMMIT_GRANULE);  /* its RAM goes back; a later commit reads zero */

    nxn_vm_region* guest = NULL;  /* a guest RAM region that commits itself on first touch */
    if (nxn_vm_reserve(1ull << 32, NXN_VM_AUTO_COMMIT, &guest) == NXN_OK) nxn_vm_release(guest);

    nxn_vm_range ranges[32];
    size_t count = 0;
    nxn_result q = nxn_vm_query(0, 1ull << 40, ranges, 32, &count);  /* NXN_ERR_LIMIT: more ranges than 32 (first 32 written) */
    if (q == NXN_OK || q == NXN_ERR_LIMIT)
        for (size_t i = 0; i < count; i++)
            if (ranges[i].state == NXN_VM_RANGE_FREE && ranges[i].bytes >= (64ull << 20)) nxn_log(NXN_LOG_DEBUG, "free window at 0x%llx", (unsigned long long)ranges[i].addr);

    nxn_vm_release(vm);
    return 0;
}
```

## `nxn_window.h`

Window control for windowed apps (needs `NXN_CAP_WINDOW_CTL`): title bar text, full-screen switch and the unsaved-work
mark. The calls return at once; the OS applies them within a frame.

| Function | Purpose | Needs |
|---|---|---|
| `nxn_window_set_title` | Sets the title bar text ("title - subtitle"); NULL or "" keeps the app's name. | `NXN_CAP_WINDOW_CTL`; minNative 1.2 |
| `nxn_window_set_mode` | Requests a window mode: normal, maximized or full screen (a request; NXN_EVENT_RESIZE follows). | `NXN_CAP_WINDOW_CTL`; minNative 1.2 |
| `nxn_window_set_modified` | Marks the window as having unsaved work (the OS asks before quitting) or clears the mark. | `NXN_CAP_WINDOW_CTL`; minNative 1.2 |

```c
static void window_demo(int unsaved, int fullscreen) {
    nxn_window_set_title("Super Game", "Level 3");  /* title bar: "Super Game - Level 3" */
    nxn_window_set_mode(fullscreen ? NXN_WIN_FULLSCREEN : NXN_WIN_NORMAL);  /* F11 */
    nxn_window_set_modified(unsaved);  /* NXN_ERR_UNSUPPORTED in a stand-alone .nro: ignore it */
}
```


## Coverage

How this guide was checked: every function name declared in the Native SDK headers appears in a table row of its
header's section and inside a fenced example (comments do not count). Every C and C++ example was syntax-checked with
`gcc` / `g++ -fsyntax-only -Wall -Wextra` against the headers (host compiler: no linking, nothing was run on a console).
The `nxn_imgui_vk.h` example used minimal stand-in Vulkan and `imgui_impl_vulkan.h` declarations because those third-party
headers are not part of the Native SDK headers; the `aligned_alloc` call in the `nxn_jit.h` example was checked with a
host declaration shim (the console C library has it).

**Coverage: 307 functions documented / 307** (303 callable functions and helpers, plus the 4 type names the symbol list
also counts: `nxn_result` and the three ImGui helper structs `nxn_imgui_input_state`, `nxn_imgui_lifecycle_state`,
`nxn_imgui_scroll_position`; each has a table row and appears in an example). The six `nxn_provider_*` rows are the
exports a provider package defines, not calls an app makes.
