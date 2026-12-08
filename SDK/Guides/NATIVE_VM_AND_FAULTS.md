# Native VM, JIT and fault traps (Native SDK 1.4)

For port and emulator developers who use the native C API. This page covers four additions in Native SDK 1.4:
sparse virtual memory with auto-commit, an address space query, near JIT buffers, and a fault handler that
also receives BRK / UDF traps and a richer fault record (v2). The exact names and contracts are in the headers:
`nxn_vm.h`, `nxn_jit.h`, `nxn_caps.h` and `nxn_app.h`. Read their comments before you rely on a rule here.

Every path is optional. Check the capability first and keep a slower fallback (an interpreter, or ordinary
`malloc` memory) for systems that answer `NXN_ERR_UNSUPPORTED`. The settings for these paths are on by default since OS 1.4.4; an explicit `false` turns a path off.

## 1. Sparse memory with auto-commit

Auto-commit lets a large region stay uncommitted. The first touch of an uncommitted 64 KiB granule commits it
(zeroed) and the access runs again. You do not need to call `nxn_vm_commit` for every granule you touch.

Requirements:

- `native.windowedFaultHandler` is on (the default since OS 1.4.4) and, when `app.json` declares `"grants"`, it lists
  `"fault"`. Without it, `nxn_vm_reserve` answers `NXN_ERR_UNSUPPORTED`. The `"fault"` grant also gates
  `nxn_fault_handler_set`, `nxn_vm_watch`, `nxn_vm_watch_collect` and `nxn_vm_write` (each answers
  `NXN_ERR_UNSUPPORTED` without it).
- The region uses a sparse backend. The H backend never serves auto-commit, so an `NXN_VM_AUTO_COMMIT` reserve that
  only H could serve also answers `NXN_ERR_UNSUPPORTED`. Add `NXN_VM_NEED_SPARSE` to make the choice explicit.

```c
#include <nexvyn/nxn_caps.h>   /* includes nxn_app.h */
#include <nexvyn/nxn_vm.h>

nxn_vm_region* vm = NULL;
if (nxn_capability_query(NXN_QUERY_VM_AUTO_COMMIT) == NXN_OK &&
    nxn_vm_reserve(1ull << 30, NXN_VM_AUTO_COMMIT | NXN_VM_NEED_SPARSE, &vm) == NXN_OK) {
    nxn_vm_info in = {sizeof in};
    if (nxn_vm_get(vm, &in) == NXN_OK) {
        /* in.base is the guest space. Touch any granule: it is committed on first use. */
        ((uint8_t*)in.base)[5 * NXN_VM_COMMIT_GRANULE] = 1;
    }
    /* Give a granule back; a later touch commits a zeroed granule again. */
    nxn_vm_decommit(vm, 0, NXN_VM_COMMIT_GRANULE);
    nxn_vm_release(vm);
} else {
    /* fall back to the slow path */
}
```

Rules:

- **Backends.** The P and A backends can serve auto-commit. A sparse region reserved on the A backend is limited by
  the largest free run of the stack region. Use `nxn_vm_get` and read `backend` to learn which one you got.
- **Accounting.** An auto-committed granule is charged like a committed one. It appears in `committed` and `charged`,
  and `nxn_vm_decommit` gives it back.
- **Refusal.** The system refuses a granule when the memory budget or the system headroom denies it (`budget`), when
  the kernel refuses to map it (`kernel`), or when another thread holds a VM or allocator lock for about 100 ms
  (`busy`). The system logs one line, `vm auto-commit refused: budget` (or `kernel` / `busy`), and the fault takes the
  normal crash path. Your fault handler is not called. Nothing is committed. Pre-commit the granules that a real-time
  thread touches: auto-commit can be refused or wait on a lock.
- **Registers.** The access runs again with every register intact, including x17. Auto-commit faults never reach the
  app fault handler.
- **Scope.** Only data aborts with a valid fault address are handled. Instruction fetches and cache maintenance are not.
- **Livelock.** The same instruction that faults twice in a row at the same address on committed memory is a livelock.
  The system logs `vm auto-commit: the same access faulted twice ...` and the app crashes. A straddling access (an
  unaligned, pair or vector access whose address lies within 64 bytes of a committed granule's end) also commits the
  next granule of the region.

## 2. Address space query

Use `nxn_vm_query` when an allocator needs the process's free and used ranges. It replaces parsing `/proc/self/maps`
on the platforms where that file is not available.

```c
nxn_vm_range ranges[64];
size_t count = 0;
nxn_result r = nxn_vm_query(0, 1ull << 40, ranges, 64, &count);
if (r == NXN_OK || r == NXN_ERR_LIMIT) {
    /* ranges[0 .. count) are ascending, clipped to [lo, hi), and merged when state and perm are equal. */
    for (size_t i = 0; i < count; i++) {
        if (ranges[i].state == NXN_VM_RANGE_FREE) {
            /* a candidate window of ranges[i].bytes bytes at ranges[i].addr */
        }
    }
}
```

- `NXN_ERR_LIMIT` means there were more ranges than `max`. The first `max` are written and `count` is set.
- `NXN_ERR_INVALID` means `lo >= hi`, `count` is NULL, or `max > 0` with `out` NULL.
- The answer is a snapshot. Another thread can map or unmap right after the call, so re-check before you use an address.

## 3. Near JIT buffers

`nxn_jit_create` places a buffer anywhere. A direct branch (`B` / `BL`, `ADR`, `ADRP`) can reach only about ±128 MiB
(`BL` has a 26-bit word offset). `nxn_jit_create_near` places the buffer so that its whole rx view lies within
`max_distance` bytes of an anchor, in both directions.

```c
#include <nexvyn/nxn_jit.h>

static int make_near_buffer(nxn_jit** out_jit) {
    /* The anchor is code that branches into the buffer. Use a function in your module. */
    const void* anchor = (const void*)&make_near_buffer;
    nxn_result r = nxn_jit_create_near(256u * 1024u, anchor, 128u * 1024u * 1024u, out_jit);
    if (r != NXN_OK) return 0;   /* NO_MEMORY: no window near the anchor; UNSUPPORTED: setting off */

    nxn_jit_info in = {sizeof in};
    nxn_jit_get(*out_jit, &in);
    nxn_jit_begin_write(*out_jit);
    /* Write code through in.rw. Code that uses pc-relative data must be written for the rx address (in.rx). */
    nxn_jit_end_write(*out_jit, 0, 0);   /* 0: the whole buffer. Run the code only after this. */
    return 1;
}
```

- `anchor` NULL, `max_distance` 0 or above 128 MiB: `NXN_ERR_INVALID`.
- No free window of that size near the anchor: `NXN_ERR_NO_MEMORY`. Try a smaller buffer or another anchor, or fall back.
- `max_distance` 128 MiB keeps every buffer instruction within branch reach of the anchor. A branch from another
  place in the module must be checked against its own distance before you emit it.
- The rw view goes wherever the system puts it. Only the rx view is near the anchor.
- Destroy it with `nxn_jit_destroy`, like any other buffer. No thread may run code in it after that.

## 4. Fault handler and record v2

`nxn_fault_handler_set(fn, user)` installs one handler per app. It runs on the faulting thread, on that thread's
stack. Return `1` to resume at `f->pc` with the registers in `*f`. Return `0` to let the fault end the app.

The record is `nxn_fault`. The fields up to `pstate` are the 1.0 layout. The v2 tail (`abort_kind`, `trap`,
`trap_imm`, `fpcr`, `fpsr`, `reserved`, `v[32]`) exists only when `f->size >= sizeof(nxn_fault)` in SDK 1.4 headers.
Check the size before you read any tail field.

```c
#include <nexvyn/nxn_jit.h>

static int has_v2(const nxn_fault* f) {
    return f->size >= sizeof(nxn_fault);
}

static int on_fault(nxn_fault* f, void* user) {
    (void)user;
    if (f->kind == NXN_FAULT_DATA_ABORT) {
        uint32_t why = has_v2(f) ? f->abort_kind : NXN_FAULT_ABORT_OTHER;
        if (why == NXN_FAULT_ABORT_TRANSLATION) {
            /* Example: a fastmem miss. Emulate this one load in software (not shown), then skip the instruction. */
            f->pc += 4;
            return 1;
        }
        return 0;   /* permission, alignment or other: normal crash path */
    }
    if (f->kind == NXN_FAULT_TRAP && has_v2(f) && f->trap == NXN_TRAP_BRK) {
        /* A BRK in your code, for example a debug hook. Handle it, then skip it. */
        f->pc += 4;
        return 1;
    }
    return 0;
}

void install_fault_handler(void) {  /* at startup */
    nxn_fault_handler_set(on_fault, NULL);
}
```

Notes:

- **Data aborts.** `kind == NXN_FAULT_DATA_ABORT`. `abort_kind` says why: `NXN_FAULT_ABORT_TRANSLATION` (unmapped or
  uncommitted), `_PERMISSION`, `_ALIGNMENT`, or `_OTHER`. The auto-commit faults of section 1 never reach the handler.
- **Traps.** `kind == NXN_FAULT_TRAP` for a `BRK` (`trap == NXN_TRAP_BRK`) or a `UDF` (`trap == NXN_TRAP_UDF`) in app
  code or in an app JIT buffer. `addr` and `pc` are the trapping instruction. `trap_imm` holds the immediate. Traps
  reach the handler only when the manifest sets `"targetNative": "1.4"` or later. Older apps keep the crash path.
- **Repeat rule.** A trap resumed at the same `pc` that traps again there, with no other fault in between, ends the
  app. Either skip it (`pc + 4`) or patch the code before you resume at the same `pc`.
- **FP and SIMD state.** `fpcr`, `fpsr` and `v[0..31]` are restored on resume. Change them if your handler emulates a
  vector access. Leave them as they are otherwise.
- **x17.** A resume from the app handler does not restore x17. It carries the resume address. Code that may fault into
  the handler must not keep a live value in x17 across the access.
- **Limits.** A fault inside the handler, inside a system function, or of an instruction abort always ends the app.
  The handler must not call `nxn_*` functions and must not block. Keep it short: faults of two threads at the same
  moment take turns.
- **Hardware breakpoints, single-step and watchpoints** are not delivered to the handler.

## 5. POSIX mmap route (backend A)

On a POSIX-style port, set `NEXVYN_VM_MMAP=1` to let an anonymous private `MAP_NORESERVE` mapping use the sparse route
when the normal page-commit route refuses it. The mapping then reserves with `NXN_VM_AUTO_COMMIT | NXN_VM_NEED_SPARSE`
if the OS reports `NXN_CAP_VM_AUTO_COMMIT`. Otherwise the first error stands.

Rules on backend A (the stack-region backend):

- `madvise(MADV_DONTNEED)` gives zeroed pages. On A it gives back whole granules inside the range. A granule is
  given back once its last live page is unmapped.
- Protection is advisory. `PROT_NONE` and read-write are accepted but not enforced. A read-only request fails with
  `ENOTSUP`. Do not rely on a guard page on this backend.
- `MAP_FIXED` replacement needs whole granules. `MAP_FIXED_NOREPLACE` fails with `EEXIST` over a used range.
- `MADV_HUGEPAGE` and `MADV_NOHUGEPAGE` return 0.
- The size is limited by the largest free run of the stack region.

## Testing

- Emulators may not deliver data aborts the way the console does. An emulator may also accept a protection change
  without enforcing it, and may not report `BRK` like the console. A passing run in an emulator proves a code path
  runs. It does not prove the fault path works.
- Verify on a console: auto-commit refusal (`budget`, `kernel`, `busy`), the livelock message, the fault handler on a
  real translation fault, `BRK` and `UDF` resumes (including the repeat rule), and the x17 behaviour your code depends on.
- Record each result with the environment it ran in: host, emulator or console. Do not quote emulator numbers as
  console results.
- Check the capability at run time on every target. Do not infer it from the SDK version.
