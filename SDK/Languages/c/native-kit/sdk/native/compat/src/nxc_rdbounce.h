/* Nexvyn compat layer - file read helpers shared with Nexvyn OS (source/runtimes/nxwin_file.cpp includes this file).
 * Pure C, no libnx: tests/test_nxwin_file.cpp runs it on the desktop with injected functions.
 *
 * nxc_rd_bounced: one read() call whose destination the kernel may refuse to map for IPC. libnx's fsdev_read then
 * falls back to fsdev_read_safe, which reads 4 KiB per IPC into a stack buffer: a read into memory that is reserved but
 * not committed yet (nxn_vm auto-commit) or write-watched (read-only until the first write) ran at a few hundred KB/s.
 * Here such a read goes through a heap bounce buffer of up to NXC_RD_BOUNCE_MAX bytes instead; the memcpy into the
 * destination then takes the normal commit / write-watch faults. Return value and errno are those of one read() call:
 * the byte count (short at end of file), 0 at end of file, -1 with errno when nothing was read.
 *
 * nxc_pos_io: pread / pwrite on top of seek + read / write, with the file offset restored. A read at or past the end
 * of the file answers 0 (POSIX); the size is asked only when the read or the seek failed, never on every call. */
#ifndef NXC_RDBOUNCE_H
#define NXC_RDBOUNCE_H

#include <errno.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/types.h>

#define NXC_RD_BOUNCE_MAX ((size_t)1 << 20) /* largest bounce buffer: one IPC per MiB */
#define NXC_RD_BOUNCE_MIN ((size_t)64 << 10) /* retried when the large one cannot be allocated */

typedef struct nxc_rd_ops {
    /* One read of len bytes into buf; done = bytes this call already delivered (a positional reader adds it). */
    ssize_t (*read)(void* ctx, void* buf, size_t len, uint64_t done);
    /* 1: [buf, buf + len) is mapped read/write, so the kernel can map it for the file system's IPC. */
    int (*rw_ok)(void* ctx, const void* buf, size_t len);
    void* (*alloc)(void* ctx, size_t len);
    void (*release)(void* ctx, void* p);
    void* ctx;
    size_t bounce_max; /* 0: NXC_RD_BOUNCE_MAX */
} nxc_rd_ops;

static inline ssize_t nxc_rd_bounced(const nxc_rd_ops* o, void* dst, size_t len) {
    if (len == 0 || !dst || o->rw_ok(o->ctx, dst, len)) return o->read(o->ctx, dst, len, 0);
    const size_t max = o->bounce_max ? o->bounce_max : NXC_RD_BOUNCE_MAX;
    size_t cap = len < max ? len : max;
    void* b = o->alloc(o->ctx, cap);
    if (!b && cap > NXC_RD_BOUNCE_MIN) {
        cap = NXC_RD_BOUNCE_MIN;
        b = o->alloc(o->ctx, cap);
    }
    if (!b) return o->read(o->ctx, dst, len, 0); /* no memory: the C library's own 4 KiB fallback */
    size_t total = 0;
    int failed = 0;
    while (total < len) {
        const size_t want = len - total < cap ? len - total : cap;
        const ssize_t n = o->read(o->ctx, b, want, total);
        if (n < 0) {
            failed = total == 0; /* after some data: the bytes so far, like an interrupted read() */
            break;
        }
        memcpy((uint8_t*)dst + total, b, (size_t)n);
        total += (size_t)n;
        if ((size_t)n < want) break; /* end of file or a short read: one read() would stop here too */
    }
    const int e = errno;
    o->release(o->ctx, b);
    errno = e;
    return failed ? -1 : (ssize_t)total;
}

typedef struct nxc_pos_ops {
    off_t (*seek)(void* ctx, off_t off, int whence);
    /* rbuf for a read, wbuf for a write (exactly one is set). */
    ssize_t (*io)(void* ctx, void* rbuf, const void* wbuf, size_t count);
    int (*size)(void* ctx, off_t* out); /* 0 and *out: the file's size */
    void* ctx;
} nxc_pos_ops;

/* 1: a read at offset is at or past the end of the file (the libnx file layer answers EIO or EINVAL there). */
static inline int nxc_pos_past_end(const nxc_pos_ops* o, off_t offset) {
    off_t sz = 0;
    return o->size(o->ctx, &sz) == 0 && offset >= sz;
}

/* The caller holds the descriptor's position lock and has checked offset >= 0 and the descriptor. */
static inline ssize_t nxc_pos_io(const nxc_pos_ops* o, void* rbuf, const void* wbuf, size_t count, off_t offset) {
    const off_t save = o->seek(o->ctx, 0, SEEK_CUR);
    if (save < 0) {
        if (errno == ENOSYS) errno = ESPIPE;
        return -1;
    }
    if (count == 0) return 0;
    if (o->seek(o->ctx, offset, SEEK_SET) < 0) {
        const int e = errno;
        const int eof = rbuf && nxc_pos_past_end(o, offset);
        o->seek(o->ctx, save, SEEK_SET);
        if (eof) return 0;
        errno = e;
        return -1;
    }
    ssize_t n = o->io(o->ctx, rbuf, wbuf, count);
    int io_err = n < 0 ? errno : 0;
    if (n < 0 && rbuf && (io_err == EIO || io_err == EINVAL) && nxc_pos_past_end(o, offset)) n = 0;
    const off_t restored = o->seek(o->ctx, save, SEEK_SET);
    const int restore_err = errno;
    if (n < 0) {
        errno = io_err;
        return -1;
    }
    if (restored < 0) {
        errno = restore_err;
        return -1;
    }
    return n;
}

#endif
