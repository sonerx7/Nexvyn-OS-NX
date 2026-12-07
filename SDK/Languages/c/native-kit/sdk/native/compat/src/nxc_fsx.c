/* Nexvyn compat layer - POSIX file timestamp no-ops, 64-bit positional I/O / seek, and readdir d_type consistency.
 *
 * Horizon FAT filesystems do not expose writable file timestamps through newlib's devoptab, so utime/utimes/futimens/
 * utimensat validate the target path or descriptor and return 0 as a documented no-op that preserves existing times
 * (returning ENOENT/EBADF/EINVAL otherwise, never ENOSYS).
 *
 * pread/pwrite/pread64/pwrite64 preserve the file offset across seek+read/write under a per-descriptor lock (one of
 * NXC_POS_STRIPES, shared with lseek64), supporting 64-bit offsets above 2 GiB. The file size is asked only when a read
 * fails (nxc_pos_io in nxc_rdbounce.h). Outside a window a read into memory the kernel cannot map for IPC goes through
 * a heap bounce buffer (nxc_rd_bounced); in a window Nexvyn OS's read import does that itself. */
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/iosupport.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>
#include <utime.h>

#include "nexvyn/compat_posix.h"
#include "nxc_internal.h"
#include "nxc_path.h"
#include "nxc_rdbounce.h"

_Static_assert(sizeof(off_t) == 8 && sizeof(off64_t) == 8, "64-bit off_t/off64_t required");

struct dirent* __real_readdir(DIR* dirp);

/* Positional I/O on one descriptor must not interleave with another seek on it; different descriptors only wait for
 * each other when they share a stripe. */
#define NXC_POS_STRIPES 16
static Mutex g_pos_mu[NXC_POS_STRIPES];
static Mutex* pos_lock(int fd) { return &g_pos_mu[(unsigned)fd % NXC_POS_STRIPES]; }

static int valid_timespec(const struct timespec times[2]) {
    if (!times) return 1;
    for (int i = 0; i < 2; i++) {
        long ns = times[i].tv_nsec;
        if (ns == UTIME_NOW || ns == UTIME_OMIT) continue;
        if (ns < 0 || ns >= 1000000000L) return 0;
    }
    return 1;
}

static int valid_timeval(const struct timeval times[2]) {
    if (!times) return 1;
    for (int i = 0; i < 2; i++) {
        if (times[i].tv_usec < 0 || times[i].tv_usec >= 1000000L) return 0;
    }
    return 1;
}

static int has_drive_prefix(const char* path) {
    return ((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z')) && path[1] == ':';
}

/* ---- timestamp no-ops (existing path/fd -> 0, preserving FAT timestamps) ---- */

int __wrap_utime(const char* path, const struct utimbuf* times) {
    (void)times;
    if (!path) return NXC_FAIL(EFAULT);
    if (!*path) return NXC_FAIL(ENOENT);
    struct stat st;
    return stat(path, &st) == 0 ? 0 : -1;
}

int __wrap_utimes(const char* path, const struct timeval times[2]) {
    if (!path) return NXC_FAIL(EFAULT);
    if (!*path) return NXC_FAIL(ENOENT);
    if (!valid_timeval(times)) return NXC_FAIL(EINVAL);
    struct stat st;
    return stat(path, &st) == 0 ? 0 : -1;
}

int futimens(int fd, const struct timespec times[2]) {
    if (!valid_timespec(times)) return NXC_FAIL(EINVAL);
    if (fd < 0) return NXC_FAIL(EBADF);
    __handle* h = __get_handle(fd);
    if (!h || !h->refcount) return NXC_FAIL(EBADF);
    struct stat st;
    if (fstat(fd, &st) == 0) return 0;
    return errno == ENOSYS ? 0 : -1;
}

int utimensat(int dirfd, const char* path, const struct timespec times[2], int flags) {
    if (flags & ~AT_SYMLINK_NOFOLLOW) return NXC_FAIL(EINVAL);
    if (!valid_timespec(times)) return NXC_FAIL(EINVAL);
    if (!path) return NXC_FAIL(EFAULT);
    if (path[0] == '\0') return NXC_FAIL(ENOENT);
    if (dirfd == AT_FDCWD || path[0] == '/' || path[0] == '\\' ||
        nxc_path_device_len(path) > 0 || has_drive_prefix(path)) {
        struct stat st;
        return (flags & AT_SYMLINK_NOFOLLOW) ? lstat(path, &st) : stat(path, &st);
    }
    __handle* h = dirfd >= 0 ? __get_handle(dirfd) : NULL;
    if (!h || !h->refcount) return NXC_FAIL(EBADF);
    return NXC_FAIL(ENOTDIR);
}

/* ---- 64-bit seek and positional I/O ---- */

off64_t lseek64(int fd, off64_t offset, int whence) {
    if (fd < 0) return NXC_FAIL(EBADF);
    Mutex* mu = pos_lock(fd);
    mutexLock(mu);
    off64_t result = lseek(fd, offset, whence);
    mutexUnlock(mu);
    return result;
}

static off_t pos_seek(void* ctx, off_t off, int whence) { return lseek(*(int*)ctx, off, whence); }

#if !NXC_WINDOWED
/* 1: every page of [buf, buf + len) is mapped read/write (what the kernel needs to map it for the file system). */
static int pos_rw_ok(void* ctx, const void* buf, size_t len) {
    (void)ctx;
    uintptr_t a = (uintptr_t)buf, end = a + len;
    if (end < a) return 0;
    while (a < end) {
        MemoryInfo mi;
        u32 pi;
        if (R_FAILED(svcQueryMemory(&mi, &pi, a)) || mi.type == MemType_Unmapped || (mi.perm & Perm_Rw) != Perm_Rw)
            return 0;
        const uintptr_t next = (uintptr_t)(mi.addr + mi.size);
        if (next <= a) return 0;
        a = next;
    }
    return 1;
}
static ssize_t pos_plain_read(void* ctx, void* buf, size_t len, uint64_t done) {
    (void)done; /* the descriptor's offset moves with each read */
    return read(*(int*)ctx, buf, len);
}
static void* pos_alloc(void* ctx, size_t len) {
    (void)ctx;
    return malloc(len);
}
static void pos_release(void* ctx, void* p) {
    (void)ctx;
    free(p);
}
#endif

static ssize_t pos_rw(void* ctx, void* rbuf, const void* wbuf, size_t count) {
    const int fd = *(int*)ctx;
    if (wbuf) return write(fd, wbuf, count);
#if NXC_WINDOWED
    return read(fd, rbuf, count); /* Nexvyn OS's read import bounces when it has to (nxwin_file.cpp) */
#else
    const nxc_rd_ops ops = {pos_plain_read, pos_rw_ok, pos_alloc, pos_release, ctx, 0};
    return nxc_rd_bounced(&ops, rbuf, count);
#endif
}

static int pos_size(void* ctx, off_t* out) {
    struct stat st;
    if (fstat(*(int*)ctx, &st) != 0) return -1;
    *out = st.st_size;
    return 0;
}

static ssize_t pos_io(int fd, void* rbuf, const void* wbuf, size_t count, off_t offset) {
    if (offset < 0) return NXC_FAIL(EINVAL);
    if (!rbuf && !wbuf && count) return NXC_FAIL(EFAULT);
    if (fd < 0) return NXC_FAIL(EBADF);
    __handle* h = __get_handle(fd);
    if (!h || !h->refcount) return NXC_FAIL(EBADF);
    const nxc_pos_ops ops = {pos_seek, pos_rw, pos_size, &fd};
    Mutex* mu = pos_lock(fd);
    mutexLock(mu);
    const ssize_t n = nxc_pos_io(&ops, rbuf, wbuf, count, offset);
    const int e = errno;
    mutexUnlock(mu);
    errno = e;
    return n;
}

ssize_t pread(int fd, void* buf, size_t count, off_t offset) {
    return pos_io(fd, buf, NULL, count, offset);
}

ssize_t pwrite(int fd, const void* buf, size_t count, off_t offset) {
    return pos_io(fd, NULL, buf, count, offset);
}

ssize_t pread64(int fd, void* buf, size_t count, off64_t offset) {
    return pos_io(fd, buf, NULL, count, (off_t)offset);
}

ssize_t pwrite64(int fd, const void* buf, size_t count, off64_t offset) {
    return pos_io(fd, NULL, buf, count, (off_t)offset);
}

/* ---- readdir d_type consistency ---- */

struct dirent* __wrap_readdir(DIR* dirp) {
    if (!dirp) {
        errno = EBADF;
        return NULL;
    }
    struct dirent* e = __real_readdir(dirp);
    if (!e) return NULL;
    switch (e->d_type) {
        case DT_UNKNOWN:
        case DT_FIFO:
        case DT_CHR:
        case DT_DIR:
        case DT_BLK:
        case DT_REG:
        case DT_LNK:
        case DT_SOCK:
        case DT_WHT:
            break;
        default:
            e->d_type = DT_UNKNOWN;
            break;
    }
    return e;
}
