/* Nexvyn Native SDK library - time, threads and logging (nxn_sys.h). */
#include "nxn_internal.h"
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

nxn_result nxn_memory_budget_get(nxn_memory_budget* out) {
    if (!out || out->size < sizeof(uint32_t)) return NXN_ERR_INVALID;
    return NXN_ERR_UNSUPPORTED;
}

nxn_result nxn_power_thermal_get(nxn_power_thermal* out) {
    if (!out || out->size < 8) return NXN_ERR_INVALID;
    return NXN_ERR_UNSUPPORTED; /* a stand-alone .nro has no clock service of Nexvyn OS */
}

/* ---------------------------------------------------------------- trace markers and counters (stand-alone) */
/* There is no overlay or thread table in a stand-alone .nro: the calls say so (NXN_CAP2_TRACE is not set). */
nxn_result nxn_trace_begin(const char* name) {
    (void)name;
    return NXN_ERR_UNSUPPORTED;
}

nxn_result nxn_trace_end(void) { return NXN_ERR_UNSUPPORTED; }

nxn_result nxn_counter_set(const char* name, int64_t value) {
    (void)name;
    (void)value;
    return NXN_ERR_UNSUPPORTED;
}

/* ---------------------------------------------------------------- thread placement and class (stand-alone) */
/* The app owns the process here: its main thread runs at 0x2C, so the classes sit at and below it. */
static int nxn__class_priority(uint32_t cls) {
    return cls == NXN_THREAD_CLASS_WORKER ? 0x3B : cls == NXN_THREAD_CLASS_APP ? 0x2D : cls == NXN_THREAD_CLASS_AUDIO ? 0x2C : 0;
}

uint32_t nxn_cpu_worker_mask(void) {
    u64 mask = 0;
    if (R_FAILED(svcGetInfo(&mask, InfoType_CoreMask, CUR_PROCESS_HANDLE, 0))) return 0;
    return (uint32_t)(mask & 0x7u);
}

/* an nxn_thread (and a libnx pthread record) starts with its libnx Thread */
static Handle nxn__thread_handle(nxn_thread* thread) {
    return thread ? ((const Thread*)thread)->handle : CUR_THREAD_HANDLE;
}

nxn_result nxn_thread_set_affinity(nxn_thread* thread, uint32_t core_mask) {
    const uint32_t workers = nxn_cpu_worker_mask();
    if (!core_mask || !workers || (core_mask & ~workers)) return NXN_ERR_DENIED;
    int ideal = 0;
    while (!(core_mask & (1u << ideal))) ideal++;
    Handle h = nxn__thread_handle(thread);
    if (!h) return NXN_ERR_INVALID;
    return R_SUCCEEDED(svcSetThreadCoreMask(h, ideal, core_mask)) ? NXN_OK : NXN_ERR_INVALID;
}

nxn_result nxn_thread_set_priority(nxn_thread* thread, nxn_thread_class cls) {
    const int prio = nxn__class_priority((uint32_t)cls);
    if (!prio) return NXN_ERR_INVALID;
    Handle h = nxn__thread_handle(thread);
    if (!h) return NXN_ERR_INVALID;
    return R_SUCCEEDED(svcSetThreadPriority(h, (u32)prio)) ? NXN_OK : NXN_ERR_INVALID;
}

nxn_result nxn_memory_budget_request(uint64_t working_set_bytes) {
    (void)working_set_bytes;
    return NXN_ERR_UNSUPPORTED;
}

/* ---------------------------------------------------------------- time */
uint64_t nxn_time_ns(void) { return armTicksToNs(armGetSystemTick()); }
int64_t nxn_time_unix(void) { return (int64_t)time(NULL); }
void nxn_sleep_ns(uint64_t ns) {
    if (!nxc_sleep_interruptible) {
        svcSleepThread((s64)ns);
        return;
    }
    /* compat linked: emulated signals are delivered while sleeping; the sleep itself still lasts the full time */
    uint64_t end = nxn_time_ns() + ns;
    for (;;) {
        if (nxc_sleep_interruptible(ns) == 0) return;
        uint64_t now = nxn_time_ns();
        if (now >= end) return;
        ns = end - now;
    }
}

/* ---------------------------------------------------------------- threads */
struct nxn_thread {
    Thread t;
    nxn_thread_fn fn;
    void* arg;
    char name[48];
};

#define NXN_MAX_THREADS 64
static struct nxn_thread* g_threads[NXN_MAX_THREADS];
static Mutex g_threads_lock;

const char* nxn__thread_name(Handle h) {
    for (int i = 0; i < NXN_MAX_THREADS; i++) {
        struct nxn_thread* t = g_threads[i];
        if (t && t->t.handle == h) return t->name;
    }
    return "";
}

int nxn__threads_pause_others(Handle self) {
    /* no lock: the crashed thread may hold it; the table only ever holds valid pointers or NULL */
    int n = 0;
    for (int i = 0; i < NXN_MAX_THREADS; i++) {
        struct nxn_thread* t = g_threads[i];
        if (t && t->t.handle != self && R_SUCCEEDED(svcSetThreadActivity(t->t.handle, ThreadActivity_Paused))) n++;
    }
    return n;
}

static void trampoline(void* p) {
    struct nxn_thread* t = (struct nxn_thread*)p;
    t->fn(t->arg);
}

nxn_result nxn_thread_start(const nxn_thread_params* p, nxn_thread** out) {
    if (!p || !out || p->size < offsetof(nxn_thread_params, arg) + sizeof(void*) || !p->fn) return NXN_ERR_INVALID;
    int has_stack = p->size >= offsetof(nxn_thread_params, stack_size) + sizeof(uint32_t);
    int has_core = p->size >= offsetof(nxn_thread_params, core) + sizeof(int32_t);
    int has_name = p->size >= offsetof(nxn_thread_params, name) + sizeof(const char*);
    struct nxn_thread* t = (struct nxn_thread*)calloc(1, sizeof *t);
    if (!t) return NXN_ERR_NO_MEMORY;
    t->fn = p->fn;
    t->arg = p->arg;
    snprintf(t->name, sizeof t->name, "%s", has_name && p->name ? p->name : "worker");
    size_t stack = has_stack && p->stack_size ? p->stack_size : 256 * 1024;
    int core = has_core ? p->core : -2;
    if (core == 3 || core < -2 || core > 3) core = -2;
    int prio = 0x2C;
    if (p->size >= offsetof(nxn_thread_params, thread_class) + sizeof(uint32_t) && p->class_given) {
        int cls = nxn__class_priority(p->thread_class);
        if (!cls) {
            free(t);
            return NXN_ERR_INVALID;
        }
        prio = cls;
    }
    Result rc = threadCreate(&t->t, trampoline, t, NULL, (stack + 0xFFF) & ~(size_t)0xFFF, prio, core);
    if (R_FAILED(rc)) {
        free(t);
        nxn__set_error("threadCreate failed (0x%x)", rc);
        return NXN_ERR_SYSTEM;
    }
    mutexLock(&g_threads_lock);
    for (int i = 0; i < NXN_MAX_THREADS; i++)
        if (!g_threads[i]) {
            g_threads[i] = t;
            break;
        }
    mutexUnlock(&g_threads_lock);
    rc = threadStart(&t->t);
    if (R_FAILED(rc)) {
        nxn_thread_join(t);
        nxn__set_error("threadStart failed (0x%x)", rc);
        return NXN_ERR_SYSTEM;
    }
    *out = t;
    return NXN_OK;
}

nxn_result nxn_thread_join(nxn_thread* t) {
    if (!t) return NXN_ERR_INVALID;
    if (nxc_signal_poll) {
        /* compat linked: wait in slices so emulated signals reach this thread while it joins */
        while (R_FAILED(waitSingleHandle(t->t.handle, 10000000ull))) nxc_signal_poll();
    } else {
        threadWaitForExit(&t->t);
    }
    mutexLock(&g_threads_lock);
    for (int i = 0; i < NXN_MAX_THREADS; i++)
        if (g_threads[i] == t) g_threads[i] = NULL;
    mutexUnlock(&g_threads_lock);
    Result rc = threadClose(&t->t);
    if (R_FAILED(rc)) {
        /* libnx still lists the thread: the struct stays allocated (no dangling pointer), the teardown reports the
         * stack pages that stay locked */
        nxn_log(NXN_LOG_WARN, "thread %s: threadClose failed (0x%x)", t->name, rc);
        return NXN_ERR_SYSTEM;
    }
    free(t);
    return NXN_OK;
}

/* ---------------------------------------------------------------- logging */
static FILE* g_log;
static Mutex g_log_lock;

void nxn__log_open(void) {
    if (g_log || !g_nxn.log[0]) return;
    struct stat st;
    /* one launch per log, like Nexvyn OS's own app logs; a huge old log starts over */
    int fresh = stat(g_nxn.log, &st) != 0 || st.st_size > 512 * 1024;
    g_log = fopen(g_nxn.log, fresh ? "w" : "a");
}

void nxn__log_close(void) {
    mutexLock(&g_log_lock);
    if (g_log) fclose(g_log);
    g_log = NULL;
    mutexUnlock(&g_log_lock);
}

void nxn_log_write(nxn_log_level level, const char* message) {
    static const char kLevel[] = "DIWE";
    if (!message) return;
    time_t now = time(NULL);
    struct tm tmv;
    localtime_r(&now, &tmv);
    mutexLock(&g_log_lock);
    if (g_log) {
        fprintf(g_log, "[%02d:%02d:%02d] %c %s\n", tmv.tm_hour, tmv.tm_min, tmv.tm_sec,
                kLevel[(unsigned)level < 4 ? (unsigned)level : 1], message);
        fflush(g_log);
        /* commit to the card: the line must survive a crash or power-off right after it (debug lines skip this) */
        if (level >= NXN_LOG_INFO) fsync(fileno(g_log));
    }
    mutexUnlock(&g_log_lock);
}

void nxn_log(nxn_log_level level, const char* fmt, ...) {
    char buf[512];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof buf, fmt, ap);
    va_end(ap);
    nxn_log_write(level, buf);
}

/* N6 add-on: CPU time of the calling thread from the kernel's per-thread tick count (the same query as windowed mode). */
uint64_t nxn_thread_cpu_ns(void) {
    u64 ticks = 0;
    if (R_FAILED(svcGetInfo(&ticks, InfoType_ThreadTickCount, CUR_THREAD_HANDLE, TickCountInfo_Total)) &&
        R_FAILED(svcGetInfo(&ticks, InfoType_ThreadTickCountDeprecated, CUR_THREAD_HANDLE, TickCountInfo_Total)))
        return 0;
    return armTicksToNs(ticks);
}
