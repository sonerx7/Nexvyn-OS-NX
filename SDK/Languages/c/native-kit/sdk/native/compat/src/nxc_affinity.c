/* Nexvyn compat layer - CPU affinity (Nexvyn OS 1.5.4, OS-10).
 *
 * pthread_setaffinity_np / sched_setaffinity map to nxn_thread_set_affinity, so upstream code that pins its threads
 * runs unchanged. Only the cores of nxn_cpu_worker_mask() can be given (cores 1 and 2 inside Nexvyn OS); a set with
 * any other core fails with EINVAL, as Linux does for a CPU the process may not use. The get calls report the worker
 * mask (what a thread may be given), so "pin one worker per CPU of the set" loops stay inside it.
 *
 * A pthread_t other than the caller is passed as the thread: a libnx pthread record starts with its libnx Thread, like
 * an nxn_thread, and Nexvyn OS checks that its handle belongs to a running thread of the app. sched_* take a pid: 0 (or
 * the process's own id) is the calling thread; anything else is ESRCH.
 *
 * The nxn_* imports are weak: on a system without them (before 1.5.4) the calls fail with ENOSYS and the module loads. */
#include <errno.h>
#include <pthread.h>
#include <string.h>
#include <unistd.h>

#include "nexvyn/compat_posix.h"
#include "nxc_internal.h"

#ifndef NXC_NO_CPU_SET

pid_t __wrap_getpid(void);
typedef struct nxn_thread nxn_thread;
extern int32_t nxn_thread_set_affinity(nxn_thread* thread, uint32_t core_mask) __attribute__((weak));
extern uint32_t nxn_cpu_worker_mask(void) __attribute__((weak));

/* nxn_result values (nxn_base.h) */
enum { NXC_NXN_OK = 0, NXC_NXN_ERR_INVALID = -1, NXC_NXN_ERR_DENIED = -5 };

static int nxc_errno_of(int32_t r) {
    if (r == NXC_NXN_OK) return 0;
    if (r == NXC_NXN_ERR_DENIED) return EINVAL;
    if (r == NXC_NXN_ERR_INVALID) return ESRCH;
    return EINVAL;
}

static int nxc_mask_of(size_t size, const cpu_set_t* set, uint32_t* mask) {
    if (!set || size < sizeof(unsigned long)) return EINVAL;
    *mask = (uint32_t)(set->__bits[0] & 0xFFFFFFFFUL);
    return 0;
}

static int nxc_set(nxn_thread* thread, size_t size, const cpu_set_t* set) {
    uint32_t mask = 0;
    int e = nxc_mask_of(size, set, &mask);
    if (e) return e;
    if (!nxn_thread_set_affinity) return ENOSYS;
    return nxc_errno_of(nxn_thread_set_affinity(thread, mask));
}

static int nxc_get(size_t size, cpu_set_t* set) {
    if (!set || size < sizeof(unsigned long)) return EINVAL;
    if (!nxn_cpu_worker_mask) return ENOSYS;
    memset(set, 0, size < sizeof *set ? size : sizeof *set);
    set->__bits[0] = nxn_cpu_worker_mask();
    return 0;
}

int pthread_setaffinity_np(pthread_t thread, size_t size, const cpu_set_t* set) {
    return nxc_set(pthread_equal(thread, pthread_self()) ? NULL : (nxn_thread*)thread, size, set);
}

int pthread_getaffinity_np(pthread_t thread, size_t size, cpu_set_t* set) {
    (void)thread;
    return nxc_get(size, set);
}

int sched_setaffinity(pid_t pid, size_t size, const cpu_set_t* set) {
    if (pid != 0 && pid != __wrap_getpid()) return NXC_FAIL(ESRCH);
    int e = nxc_set(NULL, size, set);
    return e ? NXC_FAIL(e) : 0;
}

int sched_getaffinity(pid_t pid, size_t size, cpu_set_t* set) {
    if (pid != 0 && pid != __wrap_getpid()) return NXC_FAIL(ESRCH);
    int e = nxc_get(size, set);
    return e ? NXC_FAIL(e) : 0;
}

#endif
