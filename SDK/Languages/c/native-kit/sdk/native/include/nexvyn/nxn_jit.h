/* Nexvyn Native SDK - JIT code memory, fault handler, guard pages (NATIVE_KIT.md 3.2.11).
 *
 * For recompilers (emulators) and fastmem. Every path here is optional: check the capability bit first and keep an
 * interpreter / slow path as the fallback. Inside Nexvyn OS each path is behind a user setting that is on by default since OS 1.4.4
 * (native.windowedJit, native.windowedFaultHandler, native.windowedGuardPages); with it set to false the calls answer
 * NXN_ERR_UNSUPPORTED and nothing else changes.
 *
 * JIT code memory (NXN_CAP_JIT):
 *
 *   nxn_jit* j;
 *   if (nxn_jit_create(4 << 20, &j) == NXN_OK) {
 *       nxn_jit_info in = {sizeof in};
 *       nxn_jit_get(j, &in);
 *       nxn_jit_begin_write(j);
 *       memcpy(in.rw, code, n);            // write through the rw view
 *       nxn_jit_end_write(j, 0, n);        // caches cleaned for that range
 *       ((int (*)(void))in.rx)();          // run from the rx view
 *   }
 *
 *  - The memory has two views at different addresses: rw (write, never execute) and rx (execute, never write). Code
 *    that uses pc-relative data must be written for the rx address.
 *  - nxn_jit_end_write cleans the data cache of [offset, offset + len) in rw and invalidates the instruction cache of
 *    the same range in rx (len 0: from offset to the end). Run code only after it.
 *  - Host metadata/cache operations serialize with destroy. The app must still
 *    coordinate all raw rw writes and rx execution before rewriting or destroying
 *    a buffer; begin_write is not an execution lease or a cross-thread code lock.
 *  - The default path allows up to 64 buffers and 512 MiB per app (OS 1.5.0; 256 MiB before; owner setting
 *    native.jitMaxMB, 64..1024), subject to available system resources.
 *    The opt-in shared arena can back multiple ordinary buffers with one object. Near buffers use independent
 *    mappings so their RX guard pages are preserved. Clean teardown returns the mappings. An unsafe stop may retain
 *    resources until the host establishes that they are no longer in use.
 *
 * Fault handler (NXN_CAP_FAULT_HANDLER), for fastmem:
 *  - A data abort (bad or guarded address) in app code calls the handler on the faulting thread, on that thread's own
 *    stack (512 bytes below the faulting sp). It gets every register; returning 1 resumes at f->pc with the registers
 *    in *f (change pc / x[] to skip or redo the access); returning 0 lets the fault end the app as before.
 *  - x17 (IP1) is NOT restored on a resume from this handler: it carries the resume address. Code that may fault
 *    into the handler must not keep a live value in x17 across the access. (Write-watch and auto-commit faults of
 *    nxn_vm.h never reach the handler and keep x17.) The v2 record carries FPCR / FPSR and v0-v31.
 *  - BRK / UDF traps (NXN_FAULT_TRAP) reach the handler only for an app whose app.json targetNative is 1.4 or later;
 *    older apps crash on them as before. A trap the handler resumes at its own pc (after patching the code) that
 *    traps again at that pc without another fault in between ends the app.
 *  - A fault inside the handler, inside a Nexvyn OS function, or of another kind (instruction abort, trap) always ends
 *    the app. The handler must not call nxn_* functions and must not block.
 *  - Faults of two threads at the very same moment take turns on the system's exception path (the second waits until
 *    the first reaches its handler); keep handlers short.
 *
 * Guard pages (NXN_CAP_GUARD_PAGES): a page-aligned range inside a block from the app's own malloc / memalign can be
 * made inaccessible (or read-only). A touch faults (the handler above, or the app ends). The guard goes away when the
 * block is freed or reallocated, or with nxn_mem_guard(..., NXN_GUARD_OFF). Never pass a guarded range to an nxn_*
 * or C library function. Up to 32 guarded ranges per app. */
#ifndef NEXVYN_NXN_JIT_H
#define NEXVYN_NXN_JIT_H

#include "nxn_base.h"

NXN_EXTERN_C_BEGIN

/* ---------------------------------------------------------------- JIT code memory */

typedef struct nxn_jit nxn_jit; /* opaque */

typedef struct nxn_jit_info {
    uint32_t size; /* set by the caller: sizeof(nxn_jit_info) */
    uint32_t reserved;
    void* rw;       /* write view */
    void* rx;       /* execute view */
    uint64_t bytes; /* buffer size (a multiple of 4096) */
} nxn_jit_info;

/* Makes a buffer of `bytes` (rounded up to 4096). NXN_OK and *out, or NXN_ERR_UNSUPPORTED (setting off, no code memory
 * in this process), NXN_ERR_INVALID (bytes 0, out NULL), NXN_ERR_NO_MEMORY (limit reached or the system said no).
 * Thread: any app thread. Memory: *out is a library-owned handle, freed by nxn_jit_destroy or when the app ends. */
NXN_API nxn_result nxn_jit_create(uint64_t bytes, nxn_jit** out);
/* Native SDK 1.4. Like nxn_jit_create, but the whole rx view lies within max_distance bytes of anchor, in both
 * directions (so a direct branch, ADR or ADRP from code in the module or another near buffer can reach it). The rw view
 * goes wherever the system puts it. The window is searched in the address range code memory is mapped in (the one the
 * module itself is loaded into), around anchor, in free address space with an unmapped page on each side.
 * NXN_ERR_INVALID: anchor NULL, max_distance 0 or above 128 MiB, bytes 0, out NULL. NXN_ERR_NO_MEMORY: no free window
 * of that size within the distance (the anchor too close to the edge of the range, or the space around it taken), or
 * the limits and failures of nxn_jit_create. NXN_ERR_UNSUPPORTED as there. Nothing is placed anywhere else.
 * After creation the buffer is an ordinary one: nxn_jit_get, begin_write, end_write, nxn_jit_destroy, app teardown.
 * Thread: any app thread. Memory: as nxn_jit_create. */
NXN_API nxn_result nxn_jit_create_near(uint64_t bytes, const void* anchor, uint64_t max_distance, nxn_jit** out);
/* Fills min(out->size, sizeof(nxn_jit_info)) bytes (out->size set by the caller). Thread: any app thread. Memory: written
 * into the caller's struct; rw / rx stay valid until nxn_jit_destroy. */
NXN_API nxn_result nxn_jit_get(nxn_jit* j, nxn_jit_info* out);
/* Before writing code (cheap; keeps the contract when a later system needs a permission change).
 * Thread: the thread that writes the code. Memory: none. */
NXN_API nxn_result nxn_jit_begin_write(nxn_jit* j);
/* After writing code, before running it: cache maintenance of [offset, offset + len) (len 0: from offset to the end).
 * Thread: the thread that wrote the code. Memory: none. */
NXN_API nxn_result nxn_jit_end_write(nxn_jit* j, uint64_t offset, uint64_t len);
/* Gives the buffer back. No thread may run code in it any more. NULL is ignored.
 * Thread: any app thread. Memory: frees the handle and both views; none of them may be used afterwards. */
NXN_API void nxn_jit_destroy(nxn_jit* j);

/* ---------------------------------------------------------------- fault handler */

enum {
    NXN_FAULT_DATA_ABORT = 1, /* load / store at a bad, unmapped or guarded address (SIGSEGV / SIGBUS) */
    NXN_FAULT_TRAP = 2        /* Native SDK 1.4: BRK or UDF executed by app code (nxn_fault.trap) */
};
/* nxn_fault.abort_kind (data aborts), from the ESR's fault status code */
enum { NXN_FAULT_ABORT_OTHER = 0, NXN_FAULT_ABORT_TRANSLATION = 1, NXN_FAULT_ABORT_PERMISSION = 2,
       NXN_FAULT_ABORT_ALIGNMENT = 3 };
/* nxn_fault.trap (NXN_FAULT_TRAP) */
enum { NXN_TRAP_NONE = 0, NXN_TRAP_BRK = 1, NXN_TRAP_UDF = 2 };

typedef struct nxn_v128 {
    uint64_t lo, hi;
} nxn_v128;

typedef struct nxn_fault {
    uint32_t size; /* sizeof(nxn_fault) of the system; a handler reads only what it knows */
    uint32_t kind; /* NXN_FAULT_* */
    uint64_t addr; /* the faulting data address (FAR) */
    uint64_t esr;  /* the syndrome (ESR) */
    uint64_t pc;   /* the faulting instruction; set it to where execution goes on */
    uint64_t sp;
    uint64_t x[31]; /* x0..x30 (x29 = fp, x30 = lr); x17 is not restored */
    uint64_t pstate; /* NZCV in bits 31..28 are restored */
    /* Native SDK 1.4 tail: present when size >= sizeof(nxn_fault) of the 1.4 headers (the system always passes it
     * whole; a handler built with older headers never looks at it). */
    uint32_t abort_kind; /* NXN_FAULT_ABORT_*, data aborts only */
    uint32_t trap;       /* NXN_TRAP_*, NXN_FAULT_TRAP only */
    uint32_t trap_imm;   /* the BRK or UDF imm16 */
    uint32_t fpcr;       /* the faulting thread's FPCR at handler entry; restored on resume */
    uint32_t fpsr;       /* the faulting thread's FPSR at handler entry; restored on resume */
    uint32_t reserved;
    nxn_v128 v[32];      /* q0..q31 at the fault; restored on resume */
} nxn_fault;

/* NXN_FAULT_TRAP: a BRK #imm (ESR class 0x3c) or a UDF #imm (instruction word 0x0000iiii at pc) executed in the
 * app's module, one of its libraries or one of its JIT buffers (either view) goes to the handler first, with addr =
 * pc, esr as is and kind = NXN_FAULT_TRAP. The handler returns 1 after setting f->pc (pc + 4 skips the instruction)
 * or 0 for the normal crash path; without a handler a trap ends the app as before. A handler that only knows data
 * aborts must check kind first (an older handler that does not will see traps too once it is installed).
 * Hardware breakpoints, single-step and watchpoints are not delivered. Emulators may not report BRK like the console. */

/* Returns 1 to resume with *f, 0 to let the fault end the app. */
typedef int (*nxn_fault_fn)(nxn_fault* f, void* user);

/* Sets the app's one fault handler (NULL removes it). NXN_ERR_UNSUPPORTED when the setting is off.
 * Thread: any app thread (the handler then runs on whichever app thread faults). Memory: `user` is passed to the
 * handler as is and stays the app's; *f belongs to the system and is valid only during the handler call. */
NXN_API nxn_result nxn_fault_handler_set(nxn_fault_fn fn, void* user);

/* ---------------------------------------------------------------- guard pages */

enum {
    NXN_GUARD_OFF = 0,      /* back to read / write */
    NXN_GUARD_NOACCESS = 1, /* every touch faults */
    NXN_GUARD_READONLY = 2  /* writes fault */
};

/* block: a pointer the app's malloc / memalign returned; [block + offset, block + offset + len) page-aligned and inside
 * it. NXN_ERR_UNSUPPORTED (setting off, no own heap, or the system refuses the permission), NXN_ERR_INVALID (not such a
 * range), NXN_ERR_NO_MEMORY (32 ranges guarded already). Thread: any app thread. Memory: the block stays the app's;
 * freeing or reallocating it removes the guard. */
NXN_API nxn_result nxn_mem_guard(void* block, uint64_t offset, uint64_t len, uint32_t mode);

NXN_EXTERN_C_END

#endif
