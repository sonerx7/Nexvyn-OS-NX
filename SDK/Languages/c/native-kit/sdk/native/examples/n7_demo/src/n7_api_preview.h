/* Preview of the N7 API (docs/current/n7/N7_API.md) for SDKs older than 1.4.
 * Declares exactly the names of that contract. Everything is guarded: once the real nxn_vm.h defines
 * NXN_VM_AUTO_COMMIT (or the build passes -DN7_SDK_HAS_N7_API) this header declares nothing new and the demo
 * compiles against the real headers. Include it after <nexvyn/nexvyn_native.h>. */
#ifndef N7_API_PREVIEW_H
#define N7_API_PREVIEW_H

#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_vm.h>
#include <nexvyn/nxn_jit.h>

#include <stddef.h>
#include <stdint.h>

#if defined(NXN_VM_AUTO_COMMIT) && !defined(N7_SDK_HAS_N7_API)
#define N7_SDK_HAS_N7_API 1
#endif

/* A1 */
#ifndef NXN_VM_AUTO_COMMIT
#define NXN_VM_AUTO_COMMIT 0x8u
#endif
#ifndef NXN_CAP_VM_AUTO_COMMIT
#define NXN_CAP_VM_AUTO_COMMIT (UINT64_C(1) << 43)
#endif

#ifndef N7_SDK_HAS_N7_API
/* A2 + A3: NXN_FAULT_DATA_ABORT = 1 already exists in nxn_jit.h. */
enum { NXN_FAULT_TRAP = 2 };
enum {
    NXN_FAULT_ABORT_OTHER = 0,
    NXN_FAULT_ABORT_TRANSLATION = 1,
    NXN_FAULT_ABORT_PERMISSION = 2,
    NXN_FAULT_ABORT_ALIGNMENT = 3
};
enum { NXN_TRAP_NONE = 0, NXN_TRAP_BRK = 1, NXN_TRAP_UDF = 2 };
typedef struct nxn_v128 {
    uint64_t lo, hi;
} nxn_v128;

/* A5 */
enum { NXN_VM_RANGE_FREE = 0, NXN_VM_RANGE_USED = 1 };
#define NXN_VM_RANGE_R 0x1u
#define NXN_VM_RANGE_W 0x2u
#define NXN_VM_RANGE_X 0x4u
typedef struct nxn_vm_range {
    uint64_t addr;
    uint64_t bytes;
    uint32_t state;
    uint32_t perm;
} nxn_vm_range;
NXN_API nxn_result nxn_vm_query(uint64_t lo, uint64_t hi, nxn_vm_range* out, size_t max, size_t* count);

/* A4 */
NXN_API nxn_result nxn_jit_create_near(uint64_t bytes, const void* anchor, uint64_t max_distance, nxn_jit** out);
#endif /* !N7_SDK_HAS_N7_API */

/* Weak, so an older OS that lacks the import leaves a NULL address (the rows then log NOT_RUN). */
extern nxn_result nxn_vm_query(uint64_t lo, uint64_t hi, nxn_vm_range* out, size_t max, size_t* count)
    __attribute__((weak));
extern nxn_result nxn_jit_create_near(uint64_t bytes, const void* anchor, uint64_t max_distance, nxn_jit** out)
    __attribute__((weak));

/* nxn_fault with the v2 tail (N7_API.md A2 + A3). The system record of SDK 1.4 has this layout; the demo reads the
 * tail through this view only after checking f->size, so it also compiles against the 1.3 nxn_fault. */
typedef struct n7_fault_v2 {
    uint32_t size;
    uint32_t kind;
    uint64_t addr;
    uint64_t esr;
    uint64_t pc;
    uint64_t sp;
    uint64_t x[31];
    uint64_t pstate;
    uint32_t abort_kind;
    uint32_t trap;
    uint32_t trap_imm;
    uint32_t fpcr;
    uint32_t fpsr;
    uint32_t reserved;
    nxn_v128 v[32];
} n7_fault_v2;

_Static_assert(offsetof(n7_fault_v2, pstate) == offsetof(nxn_fault, pstate), "nxn_fault v1 prefix changed");

#endif /* N7_API_PREVIEW_H */
