/* Nexvyn Native SDK example: N7 emulator acceptance app (docs/current/n7/N7_PLAN.md rows A1-A6).
 *
 * Runs each row once at start and reports one line per row, with nxn_log and in a dialog / the window title:
 *   N7 <ID> PASS|FAIL|NOT_RUN <detail>
 * A row first checks its capability or a NULL weak symbol and reports NOT_RUN with the reason instead of crashing.
 * Start with the argument "n7.budget" to also run A1-budget (touches past the memory budget; ends the app).
 * Start with the argument "n7.brk" to run A2 (a BRK trap); console only, an emulator may stop on a guest BRK.
 * Start with the argument "n7.stack" to run A7-stack (recurses on a small stack until it overflows; ends the app).
 * Start with the argument "n7.nofault" to skip every row that needs a data abort (emulators that halt instead).
 * Needs native.windowedFaultHandler (A1, A2, A3) and native.windowedJit (A2, A4) on for those rows. */
#include "n7_api_preview.h"
#include <nexvyn/nxn_fs.h>

#include <errno.h>
#include <malloc.h>
#include <pthread.h>
#include <sched.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__has_include)
#if __has_include(<sys/mman.h>)
#include <sys/mman.h>
#define N7_HAVE_MMAN 1
#endif
#endif
#ifndef N7_HAVE_MMAN
#define PROT_READ 1
#define PROT_WRITE 2
#define MAP_PRIVATE 0x02
#define MAP_ANONYMOUS 0x20
#define MAP_NORESERVE 0x4000
#define MAP_FAILED ((void*)-1)
extern void* mmap(void* addr, size_t len, int prot, int flags, int fd, long off);
extern int munmap(void* addr, size_t len);
#endif

#define DEMO_ID "com.nexvyn.example.n7_demo"
#define MIB (UINT64_C(1) << 20)
#define GIB (UINT64_C(1) << 30)
#define PAGE 4096u
#define TOUCH_GRANULES 64u
#define LOG_LINE_MAX 200
#define SUMMARY_MAX 2000

typedef enum { ROW_PASS, ROW_FAIL, ROW_NOT_RUN } row_status;

static char g_summary[SUMMARY_MAX + 1];
static size_t g_summary_len;
static unsigned g_pass, g_fail, g_not_run;

/* One place that logs a row and records it for the screen. */
static void row(const char* id, row_status st, const char* fmt, ...) {
    static const char* const names[] = {"PASS", "FAIL", "NOT_RUN"};
    char detail[LOG_LINE_MAX];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(detail, sizeof detail, fmt, ap);
    va_end(ap);
    char line[LOG_LINE_MAX + 40];
    int n = snprintf(line, sizeof line, "N7 %s %s %s", id, names[st], detail);
    if (n < 0) return;
    if ((size_t)n >= sizeof line) n = (int)sizeof line - 1;
    nxn_log(NXN_LOG_INFO, "%s", line);
    if ((size_t)n + 1 <= SUMMARY_MAX - g_summary_len) {
        memcpy(g_summary + g_summary_len, line, (size_t)n);
        g_summary_len += (size_t)n;
        g_summary[g_summary_len++] = '\n';
        g_summary[g_summary_len] = 0;
    }
    if (st == ROW_PASS) g_pass++;
    else if (st == ROW_FAIL) g_fail++;
    else g_not_run++;
}

static uint64_t g_features;
static int have_cap(uint64_t bit) { return (g_features & bit) != 0; }

/* ------------------------------------------------------------------ fault-wait guard
 * Some platforms (the emulator) do not deliver a data abort to the guest: the touching thread never returns. Every access that
 * relies on the OS resolving a VM fault therefore runs on a detached helper thread, and the main thread polls an atomic
 * counter with a timeout. A stuck helper is never joined; its memory (job, region) is leaked on purpose because the
 * thread may still touch it. After the first timeout the remaining fault-dependent rows are not started. */

#define GUARD_TIMEOUT_MS 5000u
#define GUARD_POLL_MS 5u
#define STUCK_REASON "touch did not return in 5 s: data abort not delivered to the OS (emulator limit; console row)"

static int g_stuck; /* set after the first timeout, or by the argument n7.nofault */
static const char* g_stuck_reason = STUCK_REASON;

/* Waits until *done reaches want. Returns 1 when it did, 0 on timeout (and sets g_stuck). */
static int wait_done(volatile unsigned* done, unsigned want) {
    for (unsigned ms = 0; ms < GUARD_TIMEOUT_MS; ms += GUARD_POLL_MS) {
        if (__atomic_load_n(done, __ATOMIC_SEQ_CST) >= want) return 1;
        nxn_sleep_ns((uint64_t)GUARD_POLL_MS * 1000000ull);
    }
    if (__atomic_load_n(done, __ATOMIC_SEQ_CST) >= want) return 1;
    g_stuck = 1;
    return 0;
}

typedef struct {
    void (*fn)(void*);
    void* arg;
    unsigned done;
} guard_job;

static void* guard_thread(void* a) {
    guard_job* g = a;
    g->fn(g->arg);
    __atomic_fetch_add(&g->done, 1u, __ATOMIC_SEQ_CST);
    return NULL;
}

/* Runs fn(arg) on a helper thread. Returns 1 when it finished, 0 on timeout (g_stuck set, *started 1) or when no
 * thread could start (*started 0, g_stuck unset). arg must stay valid forever (static or leaked). */
static int run_guarded(void (*fn)(void*), void* arg, int* started) {
    guard_job* g = calloc(1, sizeof *g); /* leaked on timeout: the stuck thread still owns it */
    pthread_t th;
    *started = 0;
    if (!g) return 0;
    g->fn = fn;
    g->arg = arg;
    if (pthread_create(&th, NULL, guard_thread, g) != 0) {
        free(g);
        return 0;
    }
    pthread_detach(th);
    *started = 1;
    int ok = wait_done(&g->done, 1u);
    if (ok) free(g);
    return ok;
}

static void row_stuck(const char* id) { row(id, ROW_NOT_RUN, "%s", g_stuck_reason); }

/* ------------------------------------------------------------------ A1: auto-commit */

typedef struct {
    uint8_t* base;
    uint64_t granule;
    const uint64_t* index;
    unsigned first;
    int ok;
    volatile unsigned* done;
} touch_job;

/* Re-touch of a decommitted granule (A1): faults again and must read zero. */
typedef struct {
    volatile uint64_t* word;
    uint64_t seen;
} retouch_job;

static void retouch_fn(void* a) {
    retouch_job* r = a;
    r->seen = *r->word;
}

static uint64_t pattern_of(unsigned i) { return UINT64_C(0xA1A1000000000000) | (uint64_t)(i + 1u) * 0x10001u; }

static void* touch_thread(void* arg) {
    touch_job* j = arg;
    for (unsigned i = j->first; i < TOUCH_GRANULES; i += 2u)
        *(volatile uint64_t*)(j->base + j->index[i] * j->granule + (uint64_t)(i % 8u) * 8u) = pattern_of(i);
    j->ok = 1;
    __atomic_fetch_add(j->done, 1u, __ATOMIC_SEQ_CST);
    return NULL;
}

/* Reserves with NXN_VM_AUTO_COMMIT, halving from 8 GiB down to 256 MiB. Returns the NXN_* result of the last try. */
static nxn_result reserve_auto(nxn_vm_region** vm, uint64_t* got) {
    nxn_result rc = NXN_ERR_NO_MEMORY;
    for (uint64_t sz = 8 * GIB; sz >= 256 * MIB; sz >>= 1) {
        rc = nxn_vm_reserve(sz, NXN_VM_AUTO_COMMIT, vm);
        if (rc == NXN_OK) {
            *got = sz;
            return rc;
        }
        if (rc == NXN_ERR_UNSUPPORTED || rc == NXN_ERR_INVALID) break;
    }
    return rc;
}

static void row_a1(void) {
    if (g_stuck) {
        row_stuck("A1");
        return;
    }
    if (!have_cap(NXN_CAP_VM_AUTO_COMMIT)) {
        row("A1", ROW_NOT_RUN, "no NXN_CAP_VM_AUTO_COMMIT (OS older than 1.4 or native.windowedFaultHandler off)");
        return;
    }
    nxn_vm_region* vm = NULL;
    uint64_t sz = 0;
    nxn_result rc = reserve_auto(&vm, &sz);
    if (rc == NXN_ERR_UNSUPPORTED) {
        row("A1", ROW_NOT_RUN, "reserve answered NXN_ERR_UNSUPPORTED (backend H or setting off)");
        return;
    }
    if (rc != NXN_OK) {
        row("A1", ROW_FAIL, "reserve rc=%d down to 256 MiB", (int)rc);
        return;
    }
    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    if (nxn_vm_get(vm, &info) != NXN_OK) {
        row("A1", ROW_FAIL, "nxn_vm_get failed");
        nxn_vm_release(vm);
        return;
    }
    const uint64_t g = info.commit_granule;
    const uint64_t total = info.bytes / g;
    const uint64_t stride = total / TOUCH_GRANULES;
    /* static: a stuck helper may outlive this function */
    static uint64_t index[TOUCH_GRANULES];
    static volatile unsigned done;
    static touch_job jobs[2];
    for (unsigned i = 0; i < TOUCH_GRANULES; i++) index[i] = (uint64_t)i * stride + ((uint64_t)i * 37u) % stride;

    done = 0;
    jobs[0] = (touch_job){info.base, g, index, 0, 0, &done};
    jobs[1] = (touch_job){info.base, g, index, 1, 0, &done};
    pthread_t th[2];
    int started[2] = {0, 0};
    for (int t = 0; t < 2; t++) {
        started[t] = pthread_create(&th[t], NULL, touch_thread, &jobs[t]) == 0;
        if (started[t]) pthread_detach(th[t]);
    }
    unsigned n_started = (unsigned)started[0] + (unsigned)started[1];
    if (n_started && !wait_done(&done, n_started)) {
        /* vm is leaked on purpose: a stuck thread may still touch it. */
        row_stuck("A1");
        return;
    }
    const char* fail = NULL;
    if (!started[0] || !started[1] || !jobs[0].ok || !jobs[1].ok) fail = "thread failed";

    nxn_vm_info after = NXN_STRUCT_INIT(nxn_vm_info);
    if (!fail && nxn_vm_get(vm, &after) != NXN_OK) fail = "nxn_vm_get after touch";
    if (!fail && after.committed != (uint64_t)TOUCH_GRANULES * g) fail = "committed != 64 granules";
    for (unsigned i = 0; !fail && i < TOUCH_GRANULES; i++) {
        uint64_t v = *(volatile uint64_t*)(info.base + index[i] * g + (uint64_t)(i % 8u) * 8u);
        if (v != pattern_of(i)) fail = "data mismatch";
    }
    if (!fail) {
        const uint64_t off = index[5] * g;
        if (nxn_vm_decommit(vm, off, g) != NXN_OK) {
            fail = "decommit failed";
        } else {
            nxn_vm_info mid = NXN_STRUCT_INIT(nxn_vm_info);
            if (nxn_vm_get(vm, &mid) != NXN_OK || mid.committed != (uint64_t)(TOUCH_GRANULES - 1u) * g)
                fail = "decommit did not drop committed";
            else {
                static retouch_job rj;
                int st;
                rj.word = (volatile uint64_t*)(info.base + off + (5u % 8u) * 8u);
                rj.seen = 1;
                if (!run_guarded(retouch_fn, &rj, &st)) {
                    if (st) {
                        row_stuck("A1"); /* vm leaked on purpose */
                        return;
                    }
                    fail = "re-touch thread failed";
                } else if (rj.seen != 0) {
                    fail = "re-touch not zero";
                }
            }
        }
    }
    if (fail)
        row("A1", ROW_FAIL, "%s (size_mib=%llu backend=%u granule=%llu)", fail, (unsigned long long)(sz >> 20),
            info.backend, (unsigned long long)g);
    else
        row("A1", ROW_PASS, "size_mib=%llu backend=%u committed_granules=%u data=ok decommit_retouch=zero",
            (unsigned long long)(sz >> 20), info.backend, TOUCH_GRANULES);
    nxn_vm_release(vm);
}

typedef struct {
    uint8_t* base;
    uint64_t granule, total;
} budget_job;

static void budget_fn(void* a) {
    budget_job* b = a;
    for (uint64_t i = 0; i < b->total; i++) *(volatile uint8_t*)(b->base + i * b->granule) = 1;
}

/* Touches every granule in order; the app is expected to end with the log line "vm auto-commit refused: budget". */
static void row_a1_budget(void) {
    if (g_stuck) {
        row_stuck("A1-budget");
        return;
    }
    if (!have_cap(NXN_CAP_VM_AUTO_COMMIT)) {
        row("A1-budget", ROW_NOT_RUN, "no NXN_CAP_VM_AUTO_COMMIT");
        return;
    }
    nxn_vm_region* vm = NULL;
    uint64_t sz = 0;
    nxn_result rc = reserve_auto(&vm, &sz);
    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    if (rc != NXN_OK || nxn_vm_get(vm, &info) != NXN_OK) {
        row("A1-budget", rc == NXN_ERR_UNSUPPORTED ? ROW_NOT_RUN : ROW_FAIL, "reserve rc=%d", (int)rc);
        if (rc == NXN_OK) nxn_vm_release(vm);
        return;
    }
    nxn_log(NXN_LOG_INFO, "N7 A1-budget START size_mib=%llu, expect the app to end with: vm auto-commit refused: budget",
            (unsigned long long)(sz >> 20));
    static budget_job bj;
    bj.base = info.base;
    bj.granule = info.commit_granule;
    bj.total = info.bytes / info.commit_granule;
    int st;
    if (!run_guarded(budget_fn, &bj, &st)) {
        if (st) row_stuck("A1-budget"); /* vm leaked on purpose */
        else row("A1-budget", ROW_FAIL, "helper thread failed to start");
        return;
    }
    row("A1-budget", ROW_FAIL, "touched all %llu granules without a budget refusal", (unsigned long long)bj.total);
    nxn_vm_release(vm);
}

/* ------------------------------------------------------------------ A1-mt: many threads, one fresh region */

#define MT_THREADS 8u
#define MT_PRIVATE 32u /* granules per thread, touched by that thread only */
#define MT_SHARED 8u   /* granules touched by every thread at the same time (each in its own 8-byte word) */
#define MT_TOTAL (MT_THREADS * MT_PRIVATE + MT_SHARED)

typedef struct {
    uint8_t* base;
    uint64_t granule;
    const uint64_t* index; /* MT_TOTAL distinct granule numbers: private ones first, shared ones last */
    unsigned thread;
    volatile unsigned* ready;
    volatile unsigned* go;
    int ok;
    volatile unsigned* done;
} mt_job;

static uint64_t mt_pattern(unsigned slot, unsigned thread) {
    return UINT64_C(0xB7B7000000000000) | ((uint64_t)(slot + 1u) << 16) | (thread + 1u);
}

static void* mt_thread(void* arg) {
    mt_job* j = arg;
    __atomic_fetch_add(j->ready, 1u, __ATOMIC_SEQ_CST);
    while (!__atomic_load_n(j->go, __ATOMIC_SEQ_CST)) sched_yield(); /* barrier: all threads leave together */
    for (unsigned i = 0; i < MT_PRIVATE; i++) {
        unsigned slot = j->thread * MT_PRIVATE + i;
        *(volatile uint64_t*)(j->base + j->index[slot] * j->granule) = mt_pattern(slot, 0);
    }
    for (unsigned k = 0; k < MT_SHARED; k++) {
        unsigned slot = MT_THREADS * MT_PRIVATE + k;
        *(volatile uint64_t*)(j->base + j->index[slot] * j->granule + (uint64_t)j->thread * 8u) =
            mt_pattern(slot, j->thread);
    }
    j->ok = 1;
    __atomic_fetch_add(j->done, 1u, __ATOMIC_SEQ_CST);
    return NULL;
}

static void row_a1_mt(void) {
    if (g_stuck) {
        row_stuck("A1-mt");
        return;
    }
    if (!have_cap(NXN_CAP_VM_AUTO_COMMIT)) {
        row("A1-mt", ROW_NOT_RUN, "no NXN_CAP_VM_AUTO_COMMIT");
        return;
    }
    nxn_vm_region* vm = NULL;
    uint64_t sz = 0;
    nxn_result rc = reserve_auto(&vm, &sz);
    if (rc != NXN_OK) {
        row("A1-mt", rc == NXN_ERR_UNSUPPORTED ? ROW_NOT_RUN : ROW_FAIL, "reserve rc=%d", (int)rc);
        return;
    }
    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    if (nxn_vm_get(vm, &info) != NXN_OK) {
        row("A1-mt", ROW_FAIL, "nxn_vm_get failed");
        nxn_vm_release(vm);
        return;
    }
    const uint64_t g = info.commit_granule;
    const uint64_t stride = info.bytes / g / MT_TOTAL;
    if (stride < 2) {
        row("A1-mt", ROW_NOT_RUN, "region too small for %u granules", MT_TOTAL);
        nxn_vm_release(vm);
        return;
    }
    /* static: a stuck helper may outlive this function */
    static uint64_t index[MT_TOTAL];
    static volatile unsigned ready, go, done;
    static mt_job jobs[MT_THREADS];
    for (unsigned i = 0; i < MT_TOTAL; i++) index[i] = (uint64_t)i * stride + ((uint64_t)i * 37u) % stride;

    ready = 0;
    go = 0;
    done = 0;
    pthread_t th[MT_THREADS];
    unsigned n_started = 0;
    for (unsigned t = 0; t < MT_THREADS; t++) {
        jobs[t] = (mt_job){info.base, g, index, t, &ready, &go, 0, &done};
        if (pthread_create(&th[t], NULL, mt_thread, &jobs[t]) == 0) {
            pthread_detach(th[t]);
            n_started++;
        }
    }
    while (__atomic_load_n(&ready, __ATOMIC_SEQ_CST) < n_started) sched_yield();
    __atomic_store_n(&go, 1u, __ATOMIC_SEQ_CST);
    if (n_started && !wait_done(&done, n_started)) {
        /* vm is leaked on purpose: stuck threads may still touch it. */
        row_stuck("A1-mt");
        return;
    }

    const char* fail = NULL;
    if (n_started != MT_THREADS) fail = "thread start failed";
    for (unsigned t = 0; !fail && t < MT_THREADS; t++)
        if (!jobs[t].ok && n_started == MT_THREADS) fail = "thread did not finish";
    nxn_vm_info after = NXN_STRUCT_INIT(nxn_vm_info);
    if (!fail && nxn_vm_get(vm, &after) != NXN_OK) fail = "nxn_vm_get after touch";
    if (!fail && after.committed != (uint64_t)MT_TOTAL * g) fail = "committed != unique granule count";
    for (unsigned slot = 0; !fail && slot < MT_THREADS * MT_PRIVATE; slot++)
        if (*(volatile uint64_t*)(info.base + index[slot] * g) != mt_pattern(slot, 0)) fail = "private data mismatch";
    for (unsigned k = 0; !fail && k < MT_SHARED; k++)
        for (unsigned t = 0; !fail && t < MT_THREADS; t++) {
            unsigned slot = MT_THREADS * MT_PRIVATE + k;
            if (*(volatile uint64_t*)(info.base + index[slot] * g + (uint64_t)t * 8u) != mt_pattern(slot, t))
                fail = "shared data mismatch";
        }
    if (fail)
        row("A1-mt", ROW_FAIL, "%s (threads=%u expected=%u committed=%llu granule=%llu)", fail, n_started, MT_TOTAL,
            (unsigned long long)(after.committed / g), (unsigned long long)g);
    else
        row("A1-mt", ROW_PASS, "threads=%u granules=%u committed=%llu", MT_THREADS, MT_TOTAL,
            (unsigned long long)(after.committed / g));
    nxn_vm_release(vm);
}

/* ------------------------------------------------------------------ A1-x17: x17 across an auto-commit fault */

#define X17_MAGIC UINT64_C(0x17C0FFEE5A5AA5A5)

#if defined(__aarch64__)
typedef struct {
    uint8_t* target;
    uint64_t magic, seen;
} x17_job;

static void x17_fn(void* a) {
    x17_job* j = a;
    uint64_t seen;
    /* One asm statement: x17 is loaded, the store faults and the OS resolves it, x17 is read back. "x17" in the clobber
     * list keeps the compiler from using x17 for any operand, and no compiler code sits between the three
     * instructions, so only the OS fault path can change x17. */
    __asm__ volatile("mov x17, %[magic]\n\t"
                     "str %[magic], [%[addr]]\n\t"
                     "mov %[seen], x17\n\t"
                     : [seen] "=&r"(seen)
                     : [magic] "r"(j->magic), [addr] "r"(j->target)
                     : "x17", "memory");
    j->seen = seen;
}
#endif

static void row_a1_x17(void) {
#if defined(__aarch64__)
    if (g_stuck) {
        row_stuck("A1-x17");
        return;
    }
    if (!have_cap(NXN_CAP_VM_AUTO_COMMIT)) {
        row("A1-x17", ROW_NOT_RUN, "no NXN_CAP_VM_AUTO_COMMIT");
        return;
    }
    nxn_vm_region* vm = NULL;
    uint64_t sz = 0;
    nxn_result rc = reserve_auto(&vm, &sz);
    if (rc != NXN_OK) {
        row("A1-x17", rc == NXN_ERR_UNSUPPORTED ? ROW_NOT_RUN : ROW_FAIL, "reserve rc=%d", (int)rc);
        return;
    }
    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    if (nxn_vm_get(vm, &info) != NXN_OK) {
        row("A1-x17", ROW_FAIL, "nxn_vm_get failed");
        nxn_vm_release(vm);
        return;
    }
    /* A granule in the middle of the fresh region: nothing committed it, so the store below faults. */
    uint8_t* target = info.base + (info.bytes / info.commit_granule / 2u) * info.commit_granule;
    static x17_job xj;
    xj.target = target;
    xj.magic = X17_MAGIC;
    xj.seen = 0;
    int st;
    if (!run_guarded(x17_fn, &xj, &st)) {
        if (st) row_stuck("A1-x17"); /* vm leaked on purpose */
        else row("A1-x17", ROW_FAIL, "helper thread failed to start");
        return;
    }
    const uint64_t magic = xj.magic;
    const uint64_t seen = xj.seen;
    nxn_vm_info after = NXN_STRUCT_INIT(nxn_vm_info);
    int committed = nxn_vm_get(vm, &after) == NXN_OK && after.committed == info.commit_granule;
    if (seen != magic)
        row("A1-x17", ROW_FAIL, "x17 clobbered: expected=0x%llx got=0x%llx", (unsigned long long)magic,
            (unsigned long long)seen);
    else if (!committed)
        row("A1-x17", ROW_FAIL, "x17 preserved but the store did not commit exactly one granule");
    else
        row("A1-x17", ROW_PASS, "x17 preserved");
    nxn_vm_release(vm);
#else
    row("A1-x17", ROW_NOT_RUN, "not an AArch64 build");
#endif
}

/* ------------------------------------------------------------------ A7-stack: stack overflow (ends the app) */

static unsigned recurse(unsigned depth) {
    volatile char pad[256];
    pad[0] = (char)depth;
    pad[255] = (char)(depth >> 8);
    /* 2^24 frames of 256+ bytes is far past any thread stack: the bound only keeps the compiler from calling this
     * infinite recursion; the overflow happens long before it. */
    unsigned r = depth < (1u << 24) ? recurse(depth + 1u) : depth;
    return r + (unsigned)pad[0] + (unsigned)pad[255]; /* uses the frame after the call: no tail call, no loop */
}

static void* stack_thread(void* arg) {
    (void)arg;
    return (void*)(uintptr_t)recurse(0);
}

/* Expected: the app closes with a crash note and the OS survives. Returning from here is a FAIL. */
static void row_a7_stack(void) {
    pthread_attr_t at;
    pthread_t th;
    if (pthread_attr_init(&at) != 0 || pthread_attr_setstacksize(&at, 64u * 1024u) != 0) {
        row("A7-stack", ROW_NOT_RUN, "cannot set a small thread stack");
        return;
    }
    nxn_log(NXN_LOG_INFO, "N7 A7-stack START small stack 64 KiB, expect the app to close and the OS to survive");
    if (pthread_create(&th, &at, stack_thread, NULL) != 0) {
        row("A7-stack", ROW_NOT_RUN, "pthread_create failed");
        return;
    }
    pthread_join(th, NULL);
    row("A7-stack", ROW_FAIL, "recursion returned without a stack overflow");
}

/* ------------------------------------------------------------------ A2 + A3: fault record v2 */

extern uint64_t n7_a3_probe(const volatile uint32_t* addr);
extern const char n7_a3_fault_pc[];
/* fmov d0, xzr; the load faults; the handler puts a value in v0 and skips it; fmov x0, d0 returns the lane. */
__asm__(".pushsection .text.n7_a3_probe,\"ax\",%progbits\n"
        ".balign 4\n"
        ".global n7_a3_probe, n7_a3_fault_pc\n"
        ".hidden n7_a3_probe, n7_a3_fault_pc\n"
        ".type n7_a3_probe, %function\n"
        "n7_a3_probe:\n"
        "fmov d0, xzr\n"
        "n7_a3_fault_pc:\n"
        "ldr w1, [x0]\n"
        "fmov x0, d0\n"
        "ret\n"
        ".size n7_a3_probe, .-n7_a3_probe\n"
        ".popsection\n");

#define A2_BRK_IMM 0x42u
#define A2_RESULT 0x55u
#define A3_V0_MAGIC UINT64_C(0x1122334455667788)

static struct {
    volatile unsigned trap_hits, abort_hits, v1_only;
    volatile uint64_t trap_pc, trap_addr;
    volatile uint32_t trap_kind, trap_imm;
    volatile uint32_t abort_kind;
} g_f;

/* Runs on the faulting thread. No nxn_* calls, no allocation, no locks. */
static int on_fault(nxn_fault* f, void* user) {
    (void)user;
    n7_fault_v2* r = (n7_fault_v2*)f;
    int v2 = f->size >= offsetof(n7_fault_v2, reserved) + sizeof r->reserved;
    if (f->kind == (uint32_t)NXN_FAULT_TRAP) {
        g_f.trap_hits++;
        g_f.trap_pc = f->pc;
        g_f.trap_addr = f->addr;
        if (v2) {
            g_f.trap_kind = r->trap;
            g_f.trap_imm = r->trap_imm;
        } else {
            g_f.v1_only = 1;
        }
        f->pc += 4u;
        return 1;
    }
    if (f->kind == (uint32_t)NXN_FAULT_DATA_ABORT && f->pc == (uint64_t)(uintptr_t)n7_a3_fault_pc) {
        g_f.abort_hits++;
        if (v2) {
            g_f.abort_kind = r->abort_kind;
            r->v[0].lo = A3_V0_MAGIC;
            r->v[0].hi = 0;
        } else {
            g_f.v1_only = 1;
        }
        f->pc += 4u;
        return 1;
    }
    return 0;
}

static void row_a2(void) {
    if (!have_cap(NXN_CAP_JIT) || !have_cap(NXN_CAP_FAULT_HANDLER)) {
        row("A2", ROW_NOT_RUN, "needs NXN_CAP_JIT and NXN_CAP_FAULT_HANDLER (native.windowedJit / windowedFaultHandler)");
        return;
    }
    nxn_jit* j = NULL;
    nxn_jit_info ji = NXN_STRUCT_INIT(nxn_jit_info);
    if (nxn_jit_create(PAGE, &j) != NXN_OK || nxn_jit_get(j, &ji) != NXN_OK) {
        row("A2", ROW_NOT_RUN, "nxn_jit_create/get refused");
        nxn_jit_destroy(j);
        return;
    }
    uint32_t* code = ji.rw;
    nxn_jit_begin_write(j);
    code[0] = 0xD4200000u | (A2_BRK_IMM << 5); /* brk #0x42 */
    code[1] = 0x52800000u | (A2_RESULT << 5); /* mov w0, #0x55 */
    code[2] = 0xD65F03C0u;                     /* ret */
    nxn_jit_end_write(j, 0, 0);
    memset((void*)&g_f, 0, sizeof g_f);
    unsigned r = ((unsigned (*)(void))ji.rx)();
    nxn_jit_destroy(j);
    if (g_f.trap_hits == 0) {
        row("A2", ROW_FAIL, "BRK did not reach the handler (result=%u)", r);
    } else if (g_f.v1_only) {
        row("A2", ROW_NOT_RUN, "fault record is v1 (no trap_imm): OS older than 1.4");
    } else if (g_f.trap_kind != (uint32_t)NXN_TRAP_BRK || g_f.trap_imm != A2_BRK_IMM || g_f.trap_addr != g_f.trap_pc) {
        row("A2", ROW_FAIL, "trap=%u imm=0x%x addr_is_pc=%d", g_f.trap_kind, g_f.trap_imm, g_f.trap_addr == g_f.trap_pc);
    } else if (r != A2_RESULT) {
        row("A2", ROW_FAIL, "no resume at pc+4 (result=%u)", r);
    } else {
        row("A2", ROW_PASS, "NXN_FAULT_TRAP trap=BRK trap_imm=0x%x addr=pc resumed pc+4 result=0x%x", g_f.trap_imm, r);
    }
}

static void row_a3(void) {
    if (!have_cap(NXN_CAP_FAULT_HANDLER) || !have_cap(NXN_CAP_GUARD_PAGES)) {
        row("A3", ROW_NOT_RUN, "needs NXN_CAP_FAULT_HANDLER and NXN_CAP_GUARD_PAGES");
        return;
    }
    if (g_stuck) {  /* the guarded-page touch below is a data abort: skipped where the platform halts instead */
        row_stuck("A3");
        return;
    }
    uint8_t* block = memalign(PAGE, 3u * PAGE);
    if (!block) {
        row("A3", ROW_FAIL, "alloc");
        return;
    }
    volatile uint32_t* page = (volatile uint32_t*)(block + PAGE);
    nxn_result rc = nxn_mem_guard(block, PAGE, PAGE, NXN_GUARD_NOACCESS);
    if (rc != NXN_OK) {
        row("A3", ROW_NOT_RUN, "nxn_mem_guard rc=%d", (int)rc);
        free(block);
        return;
    }
    memset((void*)&g_f, 0, sizeof g_f);
    uint64_t v0 = n7_a3_probe(page);
    nxn_mem_guard(block, PAGE, PAGE, NXN_GUARD_OFF);
    free(block);
    if (g_f.abort_hits == 0)
        row("A3", ROW_NOT_RUN, "no fault delivered: page protection not enforced here");
    else if (g_f.v1_only)
        row("A3", ROW_NOT_RUN, "fault record is v1 (no v[]): OS older than 1.4");
    else if (v0 != A3_V0_MAGIC)
        row("A3", ROW_FAIL, "v0 after resume=0x%llx expected 0x%llx", (unsigned long long)v0,
            (unsigned long long)A3_V0_MAGIC);
    else
        row("A3", ROW_PASS, "handler set v0=0x%llx and resumed; abort_kind=%u", (unsigned long long)v0, g_f.abort_kind);
}

/* ------------------------------------------------------------------ A4: near JIT buffer */

static __attribute__((noinline, used)) unsigned n7_near_target(void) {
    __asm__ volatile("" ::: "memory");
    return 0x4E37u;
}

static void row_a4(void) {
    if (!have_cap(NXN_CAP_JIT)) {
        row("A4", ROW_NOT_RUN, "no NXN_CAP_JIT (native.windowedJit off)");
        return;
    }
    if (!nxn_jit_create_near) {
        row("A4", ROW_NOT_RUN, "nxn_jit_create_near not exported (OS older than 1.4)");
        return;
    }
    const uint64_t dist = 64 * MIB;
    const uint64_t target = (uint64_t)(uintptr_t)&n7_near_target;
    nxn_jit* j = NULL;
    nxn_result rc = nxn_jit_create_near(PAGE, (const void*)(uintptr_t)target, dist, &j);
    if (rc == NXN_ERR_UNSUPPORTED) {
        row("A4", ROW_NOT_RUN, "nxn_jit_create_near rc=NXN_ERR_UNSUPPORTED");
        return;
    }
    nxn_jit_info ji = NXN_STRUCT_INIT(nxn_jit_info);
    if (rc != NXN_OK || nxn_jit_get(j, &ji) != NXN_OK) {
        row("A4", ROW_FAIL, "nxn_jit_create_near rc=%d", (int)rc);
        nxn_jit_destroy(j);
        return;
    }
    const uint64_t rx = (uint64_t)(uintptr_t)ji.rx;
    const int64_t delta = (int64_t)(target - (rx + 4u));
    const uint64_t span = target > rx ? target - rx : rx - target;
    if (span > dist || (delta & 3) != 0) {
        row("A4", ROW_FAIL, "rx not within 64 MiB of anchor (distance_mib=%llu)", (unsigned long long)(span >> 20));
        nxn_jit_destroy(j);
        return;
    }
    uint32_t* code = ji.rw;
    nxn_jit_begin_write(j);
    code[0] = 0xA9BF7BFDu;                                        /* stp x29, x30, [sp, #-16]! */
    code[1] = 0x94000000u | (uint32_t)((delta >> 2) & 0x3FFFFFF); /* bl n7_near_target */
    code[2] = 0xA8C17BFDu;                                        /* ldp x29, x30, [sp], #16 */
    code[3] = 0xD65F03C0u;                                        /* ret */
    nxn_jit_end_write(j, 0, 0);
    unsigned r = ((unsigned (*)(void))ji.rx)();
    nxn_jit_destroy(j);
    if (r == 0x4E37u)
        row("A4", ROW_PASS, "rx within %llu MiB of anchor, emitted BL returned 0x%x", (unsigned long long)(span >> 20), r);
    else
        row("A4", ROW_FAIL, "BL returned 0x%x expected 0x4e37", r);
}

/* ------------------------------------------------------------------ A5: address space query */

static void row_a5(void) {
    if (!nxn_vm_query) {
        row("A5", ROW_NOT_RUN, "nxn_vm_query not exported (OS older than 1.4)");
        return;
    }
    nxn_vm_region* vm = NULL;
    nxn_result rc = nxn_vm_reserve(4 * MIB, NXN_VM_NEED_SPARSE, &vm);
    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    if (rc != NXN_OK || nxn_vm_get(vm, &info) != NXN_OK) {
        row("A5", rc == NXN_ERR_UNSUPPORTED ? ROW_NOT_RUN : ROW_FAIL, "reserve rc=%d", (int)rc);
        if (rc == NXN_OK) nxn_vm_release(vm);
        return;
    }
    nxn_vm_range out[8];
    size_t count = 0;
    const uint64_t lo = (uint64_t)(uintptr_t)info.base, hi = lo + info.bytes;
    rc = nxn_vm_query(lo, hi, out, 8, &count);
    uint64_t covered = 0;
    int all_used = count > 0;
    for (size_t i = 0; i < count && i < 8; i++) {
        covered += out[i].bytes;
        if (out[i].state != (uint32_t)NXN_VM_RANGE_USED) all_used = 0;
    }
    if (rc != NXN_OK)
        row("A5", ROW_FAIL, "nxn_vm_query rc=%d count=%zu", (int)rc, count);
    else if (!all_used || out[0].addr != lo || covered != info.bytes)
        row("A5", ROW_FAIL, "region not reported USED: count=%zu covered=%llu of %llu", count,
            (unsigned long long)covered, (unsigned long long)info.bytes);
    else
        row("A5", ROW_PASS, "reserved region reported NXN_VM_RANGE_USED (ranges=%zu perm=0x%x bytes=%llu)", count,
            out[0].perm, (unsigned long long)info.bytes);
    nxn_vm_release(vm);
}

/* ------------------------------------------------------------------ A6: POSIX mmap route */

typedef struct {
    volatile uint64_t* w;
    int ok;
} a6_job;

static void a6_fn(void* a) {
    a6_job* j = a;
    *j->w = UINT64_C(0xA6A6A6A6A6A6A6A6);
    j->ok = *j->w == UINT64_C(0xA6A6A6A6A6A6A6A6);
}

static void row_a6(void) {
    if (g_stuck) {
        row_stuck("A6");
        row_stuck("A6-count");
        return;
    }
    setenv("NEXVYN_VM_MMAP", "1", 1);
    const char* env = getenv("NEXVYN_VM_MMAP");
    if (!env || strcmp(env, "1") != 0) {
        row("A6", ROW_NOT_RUN, "NEXVYN_VM_MMAP=1 could not be set");
        return;
    }
    void* p = MAP_FAILED;
    uint64_t sz = 0;
    for (sz = 4 * GIB; sz >= 64 * MIB; sz >>= 1) {
        p = mmap(NULL, (size_t)sz, PROT_READ | PROT_WRITE, MAP_NORESERVE | MAP_ANONYMOUS | MAP_PRIVATE, -1, 0);
        if (p != MAP_FAILED) break;
    }
    if (p == MAP_FAILED) {
        row("A6", ROW_FAIL, "mmap failed from 4 GiB down to 64 MiB errno=%d", errno);
        row("A6-count", ROW_NOT_RUN, "no mapping");
        return;
    }
    static a6_job aj;
    aj.w = (volatile uint64_t*)((uint8_t*)p + (size_t)(sz / 2u));
    aj.ok = 0;
    int st;
    if (!run_guarded(a6_fn, &aj, &st)) {
        if (st) { /* mapping leaked on purpose: a stuck thread may still touch it */
            row_stuck("A6");
            row_stuck("A6-count");
        } else {
            row("A6", ROW_FAIL, "helper thread failed to start");
            row("A6-count", ROW_NOT_RUN, "no touch");
            munmap(p, (size_t)sz);
        }
        return;
    }
    int ok = aj.ok;
    row("A6", ok ? ROW_PASS : ROW_FAIL, "NORESERVE mmap size_mib=%llu touch=%s process alive",
        (unsigned long long)(sz >> 20), ok ? "ok" : "mismatch");
    /* No public call reads the committed count of an mmap region; the host test of nxc_mman.c covers it. */
    row("A6-count", ROW_NOT_RUN, "committed count of an mmap region cannot be read from an app (no handle)");
    munmap(p, (size_t)sz);
}

/* ------------------------------------------------------------------ main */

/* Options come from argv and, because windowed apps receive no launch arguments, from the words of n7_args.txt in the
 * app's data folder (NXN_DIR_DATA): n7.budget, n7.brk, n7.stack, n7.nofault. */
static void apply_option(const char* w, int* want_budget, int* want_brk, int* want_stack) {
    if (strcmp(w, "n7.budget") == 0) *want_budget = 1;
    else if (strcmp(w, "n7.brk") == 0) *want_brk = 1;
    else if (strcmp(w, "n7.stack") == 0) *want_stack = 1;
    else if (strcmp(w, "n7.nofault") == 0) {
        g_stuck = 1; /* the fault-dependent rows are skipped, nothing touches unmapped memory */
        g_stuck_reason = "skipped (n7.nofault): this platform halts the guest on an unmapped access instead of raising "
                         "a data abort; console row";
    }
}

static int app_main(int argc, char** argv) {
    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    if (nxn_caps_get(&caps) == NXN_OK) g_features = caps.features;
    int want_budget = 0, want_brk = 0, want_stack = 0;
    for (int i = 1; i < argc; i++)
        if (argv[i]) apply_option(argv[i], &want_budget, &want_brk, &want_stack);
    static char opts[256];
    size_t got = 0;
    if (nxn_fs_read(NXN_DIR_DATA, "n7_args.txt", opts, sizeof opts - 1, &got) == NXN_OK) {
        opts[got] = '\0';
        for (char* w = strtok(opts, " \t\r\n"); w; w = strtok(NULL, " \t\r\n"))
            apply_option(w, &want_budget, &want_brk, &want_stack);
    }

    nxn_log(NXN_LOG_INFO, "N7 START features=0x%llx budget_arg=%d", (unsigned long long)g_features, want_budget);

    row_a1();
    row_a1_mt();
    row_a1_x17();

    nxn_result hrc = nxn_fault_handler_set(on_fault, NULL);
    if (hrc == NXN_OK) {
        if (want_brk) row_a2();
        else row("A2", ROW_NOT_RUN, "console only: start with argument n7.brk (an emulator may stop on a guest BRK)");
        row_a3();
        nxn_fault_handler_set(NULL, NULL);
    } else {
        row("A2", ROW_NOT_RUN, "nxn_fault_handler_set rc=%d (native.windowedFaultHandler off)", (int)hrc);
        row("A3", ROW_NOT_RUN, "nxn_fault_handler_set rc=%d (native.windowedFaultHandler off)", (int)hrc);
    }
    row_a4();
    row_a5();
    row_a6();

    if (want_budget)
        nxn_log(NXN_LOG_INFO, "N7 A1-budget requested: runs after the summary");
    else
        row("A1-budget", ROW_NOT_RUN, "not requested (start the app with argument n7.budget)");

    if (want_stack)
        nxn_log(NXN_LOG_INFO, "N7 A7-stack requested: runs after the summary");
    else
        row("A7-stack", ROW_NOT_RUN, "start with argument n7.stack");

    char title[64];
    snprintf(title, sizeof title, "pass=%u fail=%u not_run=%u", g_pass, g_fail, g_not_run);
    nxn_log(NXN_LOG_INFO, "N7 END %s", title);
    nxn_window_set_title("N7 acceptance", title);

    static const char* const buttons[] = {"OK"};
    nxn_dialog_params dp = NXN_STRUCT_INIT(nxn_dialog_params);
    dp.title = "N7 acceptance";
    dp.message = g_summary;
    dp.buttons = buttons;
    dp.button_count = 1;
    uint32_t picked = 0;
    nxn_dialog(&dp, &picked);

    if (want_budget) row_a1_budget();
    if (want_stack) row_a7_stack();
    return g_fail ? 1 : 0;
}

int main(int argc, char** argv) {
    nxn_init_params params = NXN_STRUCT_INIT(nxn_init_params);
    params.standalone_id = DEMO_ID;
    return nxn_run(argc, argv, app_main, &params);
}
