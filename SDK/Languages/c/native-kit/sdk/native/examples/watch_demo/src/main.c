#include <nexvyn/nxn_vm.h>
#include <stdio.h>

#define PAGE NXN_VM_PROTECT_GRANULE

#define X17_MAGIC 0xc0de5a17ull

// Fix the faulting instruction's registers, including across LTO and compiler versions. x17 holds a magic value
// across the watched store: it must come back unchanged (write-watch resumes keep x17 from Nexvyn OS N7 on).
static uint64_t direct_store(uint8_t* target) {
    register uint8_t* address __asm__("x9") = target;
    register unsigned value __asm__("w10") = 0x42;
    uint64_t after;
    __asm__ volatile("movz x17, #0x5a17\n\t"
                     "movk x17, #0xc0de, lsl #16\n\t"
                     "strb %w[value], [%[address]]\n\t"
                     "mov %[after], x17"
                     : [after] "=&r"(after)
                     : [address] "r"(address), [value] "r"(value)
                     : "x17", "memory");
    return after;
}

int main(void) {
    nxn_vm_region* vm = NULL;
    nxn_vm_info info = NXN_STRUCT_INIT(nxn_vm_info);
    const char* status = "FAIL";
    uint64_t dirty[2];
    size_t count = 0;
    const uint8_t payload = 0x7b;
    int permissions_enforced = 0;

    fflush(stdout);
    nxn_result rc = nxn_vm_reserve(NXN_VM_COMMIT_GRANULE, NXN_VM_NEED_PROTECT, &vm);
    if (rc == NXN_OK) rc = nxn_vm_get(vm, &info);
    if (rc == NXN_OK) rc = nxn_vm_commit(vm, 0, info.commit_granule);
    if (rc == NXN_OK) rc = nxn_vm_watch(vm, 0, 2 * PAGE);
    printf("WATCH arm_rc=%d\n", rc);
    fflush(stdout);
    if (rc == NXN_ERR_UNSUPPORTED) status = "UNSUPPORTED";
    if (rc != NXN_OK) goto done;

    uint8_t* base = info.base;
    const uint64_t x17 = direct_store(base);
    rc = nxn_vm_watch_collect(vm, dirty, 2, &count);
    if (rc != NXN_OK || base[0] != 0x42 || count > 1 || (count && dirty[0] != 0)) goto done;
    permissions_enforced = count == 1;
    printf("WATCH direct_dirty=%zu\n", count);
    printf("WATCH x17_kept=%d\n", x17 == X17_MAGIC);
    if (!permissions_enforced) puts("WATCH note=protection not enforced");
    else if (x17 != X17_MAGIC) goto done;  // a write-watch resume clobbered x17 (Nexvyn OS before N7)

    rc = nxn_vm_write(vm, PAGE + 3, &payload, sizeof payload);
    if (rc != NXN_OK || base[PAGE + 3] != payload) goto done;
    rc = nxn_vm_watch_collect(vm, dirty, 2, &count);
    if (rc != NXN_OK || count != 1 || dirty[0] != PAGE) goto done;
    printf("WATCH copy_dirty_offset=%llu\n", (unsigned long long)dirty[0]);
    rc = nxn_vm_watch_collect(vm, dirty, 2, &count);
    if (rc != NXN_OK || count != 0) goto done;
    status = permissions_enforced ? "PASS" : "LIMITED";

done:
    nxn_vm_release(vm);
    printf("WATCH END status=%s\n", status);
    fflush(stdout);
    return status[0] == 'F';
}
