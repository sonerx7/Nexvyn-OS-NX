/* Nexvyn Native SDK - time, threads, logging, and the system services (permissions, notification, clipboard, rumble,
 * dialogs, save folder).
 *
 * Logging goes to Nexvyn OS's log folder (System/Logs/Apps/<app id>.log), where the Console app and crash reports
 * find it; standalone it goes to the app's data folder (app.log).
 *
 * Threads: everything here may be called from any app thread (logging is serialized inside the library); a thread
 * handle is joined once, by one thread. Memory: nothing is allocated for the caller to free; nxn_thread* is freed by
 * nxn_thread_join. */
#ifndef NEXVYN_NXN_SYS_H
#define NEXVYN_NXN_SYS_H

#include "nxn_base.h"

NXN_EXTERN_C_BEGIN

/* ---------------------------------------------------------------- time */
/* Thread: any thread. Memory: none (nxn_sleep_ns only blocks the calling thread). */
NXN_API uint64_t nxn_time_ns(void);   /* monotonic, since boot */
NXN_API int64_t nxn_time_unix(void);  /* wall clock, seconds since 1970 (UTC) */
NXN_API void nxn_sleep_ns(uint64_t ns);

/* ---------------------------------------------------------------- memory budget */
typedef struct nxn_memory_budget {
    uint32_t size;
    uint32_t reserved;
    uint64_t free_heap_bytes;    /* last sampled system heap free */
    uint64_t shell_reserve_bytes;
    uint64_t available_bytes;    /* free_heap_bytes minus shell reserve, floored at zero */
} nxn_memory_budget;

/* Hosted advisory snapshot. Returns NXN_ERR_NOT_READY when no sample is available.
 * Size-prefixed: set out->size with NXN_STRUCT_INIT. Caller owns out. Any app thread. */
NXN_API nxn_result nxn_memory_budget_get(nxn_memory_budget* out);
/* Checks a desired working-set size against the snapshot. NXN_ERR_NO_MEMORY means
 * the request exceeds the estimate. NXN_OK grants no reservation or guarantee.
 * The check uses the cached sample, does not allocate and can race other apps. */
NXN_API nxn_result nxn_memory_budget_request(uint64_t working_set_bytes);

/* ---------------------------------------------------------------- clocks and temperature (read only) */
/* What the current clocks are (nxn_power_thermal.clock_kind). */
typedef enum nxn_clock_kind {
    NXN_CLOCK_DEFAULT = 0,    /* the system's own clocks */
    NXN_CLOCK_OFFICIAL = 1,   /* the highest official performance configuration */
    NXN_CLOCK_BOOST = 2,      /* the official load boost */
    NXN_CLOCK_OVERCLOCK = 3   /* the user's overclock (Settings > Performance) */
} nxn_clock_kind;

typedef struct nxn_power_thermal {
    uint32_t size;          /* in: sizeof the caller's struct (NXN_STRUCT_INIT); out: bytes filled */
    uint32_t reserved;
    uint32_t cpu_hz, gpu_hz, mem_hz;  /* current clocks, 0 unknown */
    int32_t soc_milli_c;    /* SoC temperature in thousandths of a degree Celsius, INT32_MIN unknown */
    int32_t pcb_milli_c;    /* board temperature, INT32_MIN unknown */
    int32_t cpu_load[4];    /* % per core, -1 unknown; core 3 belongs to the system */
    int32_t gpu_load;       /* %, -1 unknown */
    uint32_t clock_kind;    /* nxn_clock_kind */
    uint32_t thermal_steps; /* times the thermal watchdog stepped the clocks down since the mode was chosen */
    uint32_t docked;        /* 1 docked, 0 handheld */
    uint32_t reserved2;
} nxn_power_thermal;

/* Read-only snapshot of clocks, temperatures and load, the numbers of the performance overlay (lock-free, never
 * changes a setting, no permission). With NXN_CAP_POWER_THERMAL only: NXN_ERR_UNSUPPORTED in an emulator and in a
 * stand-alone .nro. NXN_ERR_INVALID when out is null or out->size < 8. Fills min(out->size, sizeof) bytes and sets
 * out->size to that. Values refresh about once a second. Thread: any app thread. Memory: none. Since Nexvyn OS 1.5.1. */
NXN_API nxn_result nxn_power_thermal_get(nxn_power_thermal* out);

/* ---------------------------------------------------------------- threads */
typedef struct nxn_thread nxn_thread; /* opaque */
typedef void (*nxn_thread_fn)(void* arg);

/* Thread classes (Nexvyn OS 1.5.4, NXN_CAP_THREAD_CLASS): defined by behaviour, not by a number. Every class stays
 * below Nexvyn OS's main thread and the audio mixer. */
typedef enum nxn_thread_class {
    NXN_THREAD_CLASS_WORKER = 0, /* time-sliced with the other workers (0x3B, the pthread level): any CPU-bound work */
    NXN_THREAD_CLASS_APP = 1,    /* runs before workers (0x2E); must block every frame or it starves them */
    NXN_THREAD_CLASS_AUDIO = 2   /* short bursts (0x2D, the top of the app range); must block between two periods */
} nxn_thread_class;

typedef struct nxn_thread_params {
    uint32_t size;
    nxn_thread_fn fn;
    void* arg;
    uint32_t stack_size;  /* 0 = 256 KB */
    int32_t core;         /* -2 = any core (default), 0..2 = that core; core 3 belongs to the system */
    const char* name;     /* shown in crash records */
    /* Nexvyn OS 1.5.4 (NXN_CAP_THREAD_CLASS): class_given 1 starts the thread in thread_class (nxn_thread_class);
     * 0 keeps the old start priority (0x2D). An older system ignores both fields. */
    uint32_t class_given;
    uint32_t thread_class;
} nxn_thread_params;

/* A crash in a thread started here is recorded with its name and makes nxn_should_quit() true.
 * Thread: any app thread. Memory: *out is a library-owned handle, freed by nxn_thread_join (the app must join every
 * thread before it returns); `params` and `name` are read during the call only (the name is copied); `arg` is passed
 * to `fn` as is and stays the app's. Inside Nexvyn OS the thread's priority is clamped and core 3 is avoided. */
NXN_API nxn_result nxn_thread_start(const nxn_thread_params* params, nxn_thread** out);
/* Waits, then frees the handle on NXN_OK. Thread: any app thread except the thread being joined.
 * Memory: after NXN_OK, `t` must not be used. NXN_ERR_SYSTEM keeps `t` allocated for a later retry;
 * a failed wait never closes a possibly running thread. Keep its shared data alive until joining succeeds. */
NXN_API nxn_result nxn_thread_join(nxn_thread* t);

/* ---------------------------------------------------------------- thread placement and class (Nexvyn OS 1.5.4) */
/* The cores an app thread may be placed on (bit n = core n). Inside Nexvyn OS: cores 1 and 2 of the process (0x6 on a
 * console); core 0 runs Nexvyn OS's main thread and audio mixer and core 3 belongs to the system, so neither is ever
 * given. A stand-alone .nro owns the app cores: cores 0 to 2 of the process. 0 when the process mask has none of them.
 * Thread: any thread. Memory: none. */
NXN_API uint32_t nxn_cpu_worker_mask(void);

/* Restricts a thread to the cores of core_mask; the lowest core of the mask becomes its preferred core. thread NULL
 * is the calling thread, which also covers pthread_create / std::thread threads (the compat layer maps
 * pthread_setaffinity_np and sched_setaffinity here). core_mask must be a non-empty subset of nxn_cpu_worker_mask(),
 * else NXN_ERR_DENIED. NXN_ERR_INVALID when thread is not a running thread of this app. The placement stays until
 * the next call; native.workerAffinity applies only when a thread starts. Check NXN_CAP_THREAD_AFFINITY first: an
 * older system does not have this function, so the module would not load there.
 * Thread: any app thread. Memory: none. */
NXN_API nxn_result nxn_thread_set_affinity(nxn_thread* thread, uint32_t core_mask);

/* Moves a thread to a class (nxn_thread_class). thread NULL is the calling thread (pthread and std::thread too).
 * NXN_ERR_INVALID for an unknown class or a thread that is not a running thread of this app. Check
 * NXN_CAP_THREAD_CLASS first. Thread: any app thread. Memory: none. */
NXN_API nxn_result nxn_thread_set_priority(nxn_thread* thread, nxn_thread_class cls);

/* ---------------------------------------------------------------- logging */
typedef enum nxn_log_level {
    NXN_LOG_DEBUG = 0,
    NXN_LOG_INFO = 1,
    NXN_LOG_WARN = 2,
    NXN_LOG_ERROR = 3
} nxn_log_level;

/* Thread: any app thread. Memory: the text is formatted into a library buffer (about 500 bytes, longer text is cut)
 * and copied out; the caller keeps ownership of `fmt` and its arguments. */
NXN_API void nxn_log(nxn_log_level level, const char* fmt, ...) __attribute__((format(printf, 2, 3)));
/* Thread: any app thread. Memory: `message` is copied during the call. */
NXN_API void nxn_log_write(nxn_log_level level, const char* message);

/* ================================================================ system services (Native 1.1)
 * Windowed mode only (a window or full screen inside Nexvyn OS). Every service has a NXN_CAP_* bit in nxn_caps_get();
 * a library or system without it answers NXN_ERR_UNSUPPORTED (the stand-alone libnexvyn_native.a always does).
 * Each call runs on the calling app thread; whatever needs Nexvyn OS's user interface (notification, clipboard,
 * dialogs) is handed to the OS's main thread and the calling thread waits for the answer, never the other way round. A
 * call that waits for the user (nxn_pick, nxn_perm_request) keeps the app "alive" for the not-responding check and
 * returns NXN_ERR_NOT_READY when the window is closing. Put such a call on a worker thread when the frame loop must not
 * stop; a game normally calls it from a menu. */

/* ---------------------------------------------------------------- permissions */
/* The permissions app.json "permissions" can declare and a native app can use: "network" (sockets) and
 * "notifications" (nxn_notify). The user answers on the install sheet and in System Settings > Privacy & Security. */
typedef enum nxn_perm_state {
    NXN_PERM_NOT_DECLARED = 0, /* app.json does not list it: the calls it gates fail with NXN_ERR_DENIED */
    NXN_PERM_DENIED = 1,       /* declared, but the user turned it off */
    NXN_PERM_GRANTED = 2
} nxn_perm_state;

/* Current state of `name` (any letter case). NXN_ERR_INVALID for another name or NULL; NXN_ERR_UNSUPPORTED without
 * NXN_CAP_PERMISSIONS. Thread: any app thread. Memory: written to *out; `name` is read during the call. */
NXN_API nxn_result nxn_perm_query(const char* name, nxn_perm_state* out);
/* Asks the user again for a permission the app declares and the user turned off (a dialog; at most once per
 * permission and session, an app cannot nag). Waits for the answer; *out is the state afterwards. Without a question
 * to ask (granted, not declared, already asked this session) it returns the current state at once.
 * Thread: any app thread; blocks until answered. Memory: as nxn_perm_query. */
NXN_API nxn_result nxn_perm_request(const char* name, nxn_perm_state* out);

/* ---------------------------------------------------------------- notification, clipboard, rumble */
/* Posts a notification banner (a title and a body, UTF-8; longer text is cut at 200 bytes) that Nexvyn OS shows at
 * the top right. Needs the "notifications" permission: NXN_ERR_DENIED without it (one line goes to the app's log).
 * Does not wait for the banner. Thread: any app thread. Memory: both strings are copied during the call (body may be
 * NULL). */
NXN_API nxn_result nxn_notify(const char* title, const char* body);

/* The clipboard (text, UTF-8; open to every app, no permission). nxn_clipboard_get copies the text into buf (with a
 * terminating 0) and stores its length in bytes, without the 0, in *len (len may be NULL); NXN_ERR_TOO_SMALL when it does
 * not fit (*len is the size needed, buf is untouched); an empty clipboard is NXN_OK with "" in buf. It is the clipboard of
 * Nexvyn OS, shared with its apps. Thread: any app thread; both hand the work to the OS's main thread and wait a moment.
 * Memory: the caller owns buf; the text is copied during the call. */
NXN_API nxn_result nxn_clipboard_get(char* buf, size_t cap, size_t* len);
NXN_API nxn_result nxn_clipboard_set(const char* text);

/* Controller rumble: strength 0..1, ms 1..2000 (more is cut to 2000). strength 0 stops it. A newer call replaces
 * the running one; the motors stop when the time is up, when the window closes or crashes, and a window in the
 * background never rumbles (the call returns NXN_OK and does nothing). Does not wait.
 * Thread: any app thread. Memory: none. */
NXN_API nxn_result nxn_rumble(float strength, uint32_t ms);

/* ---------------------------------------------------------------- file and folder dialogs, folder access */
typedef enum nxn_pick_kind {
    NXN_PICK_OPEN_FILE = 0,
    NXN_PICK_SAVE_FILE = 1,
    NXN_PICK_FOLDER = 2
} nxn_pick_kind;

enum {
    NXN_PICK_REMEMBER = 1u << 0 /* NXN_PICK_FOLDER: keep the folder as one the user gave this app access to */
};

typedef struct nxn_pick_params {
    uint32_t size;
    uint32_t kind;             /* nxn_pick_kind */
    uint32_t flags;            /* NXN_PICK_* */
    const char* title;         /* dialog title, NULL = the system's */
    const char* extensions;    /* NXN_PICK_OPEN_FILE: ".png;.jpg" (any case); NULL or "" = every file */
    const char* default_name;  /* NXN_PICK_SAVE_FILE: the name offered ("save.dat"), NULL = "untitled" */
} nxn_pick_params;

/* Shows Nexvyn OS's open / save / folder dialog and waits for the user. On NXN_OK `path` holds the chosen full path
 * ("sdmc:/...", for stdio / POSIX calls); NXN_ERR_CANCELLED when the user dismissed it (path is ""); NXN_ERR_TOO_SMALL
 * when the path does not fit. A path the user picked is the app's to use; native code is not sandboxed by the kernel, so
 * this is the honest way to ask (Store review checks it). With NXN_PICK_REMEMBER a folder stays granted across runs
 * (nxn_grant_*): the app asks once and finds the folder again at its next start.
 * Thread: any app thread, not meant for a frame loop (it waits for the user). Memory: the caller owns `path`; the
 * params and their strings are read during the call. */
NXN_API nxn_result nxn_pick(const nxn_pick_params* params, char* path, size_t cap);
/* The index-th folder the user gave this app access to (kept in Nexvyn OS's settings, not in the app's data: the user
 * can take it back); NXN_ERR_NOT_FOUND at the end of the list. */
NXN_API nxn_result nxn_grant_get(uint32_t index, char* path, size_t cap);
/* *granted = 1 when `path` is a granted folder or lies inside one. */
NXN_API nxn_result nxn_grant_check(const char* path, int* granted);
/* Gives a granted folder back (the exact path nxn_grant_get returned); NXN_ERR_NOT_FOUND when it is not in the list.
 * Thread of the three: any app thread (settings access, no dialog). Memory: caller buffers; strings read during the call. */
NXN_API nxn_result nxn_grant_revoke(const char* path);

/* ---------------------------------------------------------------- the user's save folder and its backups */
/* Each Nexvyn OS user has their own save folder for the app (the data folder is per user already). An app that is new on
 * Nexvyn OS 1.5.4 or later saves to <home>/Saved Games/<app folder> (a folder the user sees in Files; the name is the
 * app's default manifest name, fixed once created, "name (app id)" when another app has it); an app that already had
 * data keeps <data>/save inside NXN_DIR_DATA, and the choice never changes. Treat the path as opaque: ask for it,
 * do not build it. Clearing the app's data or uninstalling never deletes Saved Games. Backups live outside the app's data, in the user's Library/Backups/<app id>/<slot>, so clearing the
 * app's data does not take them. A slot name is 1..48 characters of A-Z a-z 0-9 . _ - and not "." or "..".
 * These calls copy files on the calling thread and can take a while on a slow SD card: call them from a worker thread.
 * Thread of all nxn_save_*: any app thread (two threads on one slot race like any file access). Memory: caller buffers. */
/* Full path of the save folder (created when missing). */
NXN_API nxn_result nxn_save_path(char* path, size_t cap);
/* Copies the save folder into the slot; an older backup of the same name is replaced only after the copy succeeded. */
NXN_API nxn_result nxn_save_backup(const char* slot);
/* Replaces the save folder with the slot's copy. The current save is kept until the copy is in place; on any failure it
 * stays as it was. NXN_ERR_NOT_FOUND when the slot does not exist. */
NXN_API nxn_result nxn_save_restore(const char* slot);
/* The index-th slot name, sorted by name; NXN_ERR_NOT_FOUND at the end of the list. */
NXN_API nxn_result nxn_save_backup_get(uint32_t index, char* slot, size_t cap);
NXN_API nxn_result nxn_save_backup_delete(const char* slot);

/* ---------------------------------------------------------------- optional worker scheduling */
typedef enum nxn_thread_hint_priority {
    NXN_THREAD_HINT_NORMAL = 0,
    NXN_THREAD_HINT_THROUGHPUT = 1
} nxn_thread_hint_priority;

/* Sets the app-wide hint for future worker threads and returns the number of cores granted (0..2).
 * Zero clears the hint. Throughput yields to normal-priority work. The grant is advisory.
 * It places only threads made with nxn_thread_start (and threads made with threadCreate on the default core).
 * pthread / std::thread threads are not placed by default: libnx creates them at priority 0x3B and then allows the
 * whole process core mask, after the OS chose a core, so the hint (and its priority floor) has no effect on them.
 * Since OS 1.5.1 the owner setting native.workerAffinity ("app": cores 1 and 2, "pinned": the hint's core) places
 * them on the new thread; the default "free" keeps libnx's placement. The priority floor never applies to them.
 * Older hosts and standalone apps return zero and report normal priority.
 * Thread: any app thread. Memory: granted_priority may be NULL and is written during the call. */
uint32_t nxn_thread_hint_request(uint32_t worker_cores, nxn_thread_hint_priority priority,
                                 nxn_thread_hint_priority* granted_priority);

/* Optional host import used by the kit shim. Apps call nxn_thread_hint_request. */
NXN_API uint32_t nxn_thread_hint_host_request(uint32_t worker_cores, nxn_thread_hint_priority priority,
                                           nxn_thread_hint_priority* granted_priority);

/* ---------------------------------------------------------------- thread CPU time (N6 add-on) */
/* CPU time the calling thread has used since it started, in nanoseconds (the kernel's per-thread tick count, converted at
 * 19.2 MHz: one tick is ~52 ns; time spent sleeping or waiting is not counted). Subtract two readings for the cost of a
 * stretch of work. It reads the calling thread only. 0 when the kernel does not report it (also in an emulator that does
 * not implement the query; unverified on the console). Thread: any thread. Memory: none. */
NXN_API uint64_t nxn_thread_cpu_ns(void);

/* ---------------------------------------------------------------- open, launch, launch argument (Nexvyn OS 1.5.4) */
/* A windowed app is opened with an argument when the user opens a file of a type in its app.json "fileTypes" (Files,
 * Open With, the desktop), when another app launches it with one, or from an nxv:// link. The argument is a full path
 * ("sdmc:/...") or a text of at most NXN_LAUNCH_ARG_MAX bytes without control characters. Ports that read
 * main(argc, argv) get it as argv[1] (argc 2; argc 1 without one). A running app is not started twice (one window
 * per app): a new argument arrives as NXN_EVENT_OPEN (nxn_event.h) and nxn_launch_arg_get then returns it.
 * Check NXN_QUERY_APP_OPEN (nxn_caps.h) first. These three are kit functions over weak host imports: on Nexvyn OS
 * 1.5.3 or older and in a stand-alone .nro they return NXN_ERR_UNSUPPORTED, so one build runs everywhere. */
#define NXN_LAUNCH_ARG_MAX 1024u /* bytes, without the terminating 0 */

/* Opens another app by its id (app.json "id"), with an optional argument (NULL or "" = none). The app opens in its
 * window, or its open window comes to the front and gets the argument (NXN_EVENT_OPEN for a native app). The OS may
 * ask the user first (an app that is not installed opens its App Market page); NXN_OK means the OS took the request.
 * NXN_ERR_INVALID for a NULL or malformed id (1..128 characters of A-Z a-z 0-9 . _ -) or an argument with control
 * characters; NXN_ERR_LIMIT for an argument longer than NXN_LAUNCH_ARG_MAX; NXN_ERR_NOT_FOUND when no app has the id;
 * NXN_ERR_UNSUPPORTED on an older OS or stand-alone. Thread: any app thread; hands the work to the OS main thread and
 * waits a moment. Memory: both strings are copied during the call. */
nxn_result nxn_app_launch(const char* app_id, const char* arg);

/* Opens a path or a URL with the system, as the user would from Files: an http:// or https:// URL opens in the
 * Browser, an nxv:// link opens its app, a folder opens in Files, a file opens in the app registered for its type.
 * A relative path is inside the app's data folder (NXN_DIR_DATA). Paths the OS keeps private (the system folder,
 * other apps' data, another user's Library) are refused with NXN_ERR_DENIED. NXN_ERR_INVALID for NULL, "", control
 * characters or another URL scheme; NXN_ERR_LIMIT past NXN_LAUNCH_ARG_MAX; NXN_ERR_NOT_FOUND when the path does not
 * exist or no app opens its type (the OS tells the user); NXN_ERR_UNSUPPORTED on an older OS or stand-alone.
 * Thread: any app thread; hands the work to the OS main thread and waits a moment. Memory: copied during the call. */
nxn_result nxn_os_open(const char* path_or_url);

/* Copies the app's current launch argument (the one it was opened with, or the newest NXN_EVENT_OPEN one) into buf
 * with a terminating 0 and returns its length in bytes (0: no argument, buf is ""). cap 0 returns the length only
 * (buf is not touched). NXN_ERR_TOO_SMALL when it does not fit (buf is ""), NXN_ERR_INVALID for NULL buf with cap > 0,
 * NXN_ERR_UNSUPPORTED on an older OS or stand-alone. A buffer of NXN_LAUNCH_ARG_MAX + 1 bytes always fits.
 * Thread: any app thread. Memory: the caller owns buf. */
int nxn_launch_arg_get(char* buf, size_t cap);

/* Host import used by the kit function nxn_app_launch (same arguments and results). Apps call nxn_app_launch. */
NXN_API nxn_result nxn_app_launch_host(const char* app_id, const char* arg);
/* Host import used by the kit function nxn_os_open (same arguments and results). Apps call nxn_os_open. */
NXN_API nxn_result nxn_os_open_host(const char* path_or_url);
/* Host import used by the kit function nxn_launch_arg_get (same arguments and results). Apps call nxn_launch_arg_get. */
NXN_API int nxn_launch_arg_get_host(char* buf, size_t cap);
/* ---------------------------------------------------------------- trace markers and counters (Nexvyn OS 1.5.4) */
/* Names of your own work for the performance overlay and the app log, so a port measures its guest fps, JIT blocks or
 * shader queue with the same tool as the system (NXN_CAP2_TRACE, NXN_QUERY_TRACE: check it first; an older system, a
 * stand-alone .nro, or setting native.trace off answers NXN_ERR_UNSUPPORTED to all three calls and costs one branch).
 * A name is at most 23 printable ASCII characters (longer is cut, other bytes show as '?'); give it a string you chose
 * (a constant), never user content: the names are written to the app log and shown in the overlay. Each app has room for
 * 32 span names and 16 counter names; a new name past that is counted ("dropped" in the log), never an error for spans.
 * The overlay (perf.overlay) shows, for the focused app, a row per name of the last second: "t name 120/s avg 0.31 max 1.9
 * ms" for a span, "c name 7" for a counter. With native.threadStats the app log gets the same per 5 s with the totals.
 * Cost: a few ns when off, roughly 150 ns per begin/end pair plus two clock reads when on (host measurement, not a console), no lock and no allocation after a name's first use (measured on a host, not
 * on a console). */

/* Opens a span named `name` on the calling thread. Spans nest per thread (8 deep are timed; deeper ones are counted and
 * ignored). Every successful begin needs one nxn_trace_end on the same thread. NXN_OK, NXN_ERR_INVALID (name NULL or
 * empty: nothing was opened, so do not call nxn_trace_end), NXN_ERR_NOT_READY (not an app thread),
 * NXN_ERR_UNSUPPORTED. Thread: any app thread. Memory: none. A full name table still returns NXN_OK (the span is not
 * recorded; it is counted as dropped). */
NXN_API nxn_result nxn_trace_begin(const char* name);

/* Closes the newest open span of the calling thread and adds its time to its name's calls / total / longest.
 * NXN_OK, NXN_ERR_INVALID (no open span on this thread: ignored and counted in the log), NXN_ERR_NOT_READY,
 * NXN_ERR_UNSUPPORTED. Thread: the thread that called nxn_trace_begin. Memory: none. */
NXN_API nxn_result nxn_trace_end(void);

/* Sets the counter `name` to `value` (the last value is shown; call it as often as you like, e.g. once per frame).
 * NXN_OK, NXN_ERR_INVALID (name NULL or empty), NXN_ERR_LIMIT (16 counter names already in use),
 * NXN_ERR_NOT_READY, NXN_ERR_UNSUPPORTED. Thread: any app thread. Memory: none. */
NXN_API nxn_result nxn_counter_set(const char* name, int64_t value);

NXN_EXTERN_C_END

#endif /* NEXVYN_NXN_SYS_H */
