#ifndef NEXVYN_NXN_CAPS_H
#define NEXVYN_NXN_CAPS_H

#include "nxn_app.h"

NXN_EXTERN_C_BEGIN

typedef enum nxn_capability {
    NXN_QUERY_JIT = 1,
    NXN_QUERY_GUARD_PAGES = 2,
    NXN_QUERY_FAULT_HANDLER = 3,
    NXN_QUERY_THREAD_TLS = 4,
    NXN_QUERY_GL_CORE = 5,
    NXN_QUERY_GLES = 6,
    NXN_QUERY_NEXGFX = 7,
    NXN_QUERY_VULKAN = 8,
    NXN_QUERY_VM_AUTO_COMMIT = 9,
    /* Capability space v2 (Nexvyn OS 1.5.4): NXN_QUERY_BIT_BASE + n names bit n of the 128-bit capability space
     * (n 0-63: nxn_caps.features, NXN_CAP_*; n 64-127: nxn_caps.features2, NXN_CAP2_*). Every new capability gets a
     * named constant here (NXN_QUERY_BIT_BASE + 64 + its NXN_CAP2_* bit), so apps test it by name. */
    NXN_QUERY_BIT_BASE = 0x100,
    NXN_QUERY_CAPS_V2 = 0x100 + 64, /* NXN_CAP2_CAPS_V2: the system fills nxn_caps.features2 */
    NXN_QUERY_APP_OPEN = 0x100 + 65, /* NXN_CAP2_APP_OPEN: nxn_app_launch, nxn_os_open, nxn_launch_arg_get, NXN_EVENT_OPEN */
    NXN_QUERY_TRACE = 0x100 + 66,   /* NXN_CAP2_TRACE: nxn_trace_begin / nxn_trace_end / nxn_counter_set (nxn_sys.h) */
    NXN_QUERY_DOCUMENTS = 0x100 + 67, /* NXN_CAP2_DOCUMENTS: NXN_DIR_DOCUMENTS (nxn_fs.h) */
    NXN_QUERY_BIT_END = 0x100 + 128 /* first value past the capability space (not a capability) */
} nxn_capability;

/* Query value of a raw capability bit (0-127); prefer the named NXN_QUERY_* constants. */
#define NXN_QUERY_CAP_BIT(n) ((nxn_capability)(NXN_QUERY_BIT_BASE + (n)))

/* Bit index (0-127) of a query in the capability space, or -1 for an unknown selector. */
static inline int nxn__capability_bit(nxn_capability capability) {
    switch (capability) {
        case NXN_QUERY_JIT: return 28;           /* NXN_CAP_JIT */
        case NXN_QUERY_GUARD_PAGES: return 30;   /* NXN_CAP_GUARD_PAGES */
        case NXN_QUERY_FAULT_HANDLER: return 29; /* NXN_CAP_FAULT_HANDLER */
        case NXN_QUERY_THREAD_TLS: return 26;    /* NXN_CAP_TLS */
        case NXN_QUERY_GL_CORE: return 3;        /* NXN_CAP_GL_CORE */
        case NXN_QUERY_GLES: return 4;           /* NXN_CAP_GLES */
        case NXN_QUERY_NEXGFX: return 23;        /* NXN_CAP_NEXGFX */
        case NXN_QUERY_VULKAN: return 41;        /* NXN_CAP_VULKAN */
        case NXN_QUERY_VM_AUTO_COMMIT: return 43; /* NXN_CAP_VM_AUTO_COMMIT */
        default: break;
    }
    if ((int)capability >= (int)NXN_QUERY_BIT_BASE && (int)capability < (int)NXN_QUERY_BIT_END)
        return (int)capability - (int)NXN_QUERY_BIT_BASE;
    return -1;
}

/* Tests one capability in a filled nxn_caps snapshot by name. Returns 1 when advertised, 0 when absent, for an
 * unknown selector, for NULL, or when the word that holds the bit lies beyond caps->size (an app built before the
 * word existed). An OS before 1.5.4 never writes features2, so its bits read 0 there (use NXN_STRUCT_INIT).
 * Header-only; no host import. Thread: any. */
static inline int nxn_caps_has(const nxn_caps* caps, nxn_capability capability) {
    const int bit = nxn__capability_bit(capability);
    if (!caps || bit < 0) return 0;
    if (bit < 64) {
        if (caps->size < offsetof(nxn_caps, features) + sizeof(caps->features)) return 0;
        return (int)((caps->features >> bit) & 1u);
    }
    if (caps->size < offsetof(nxn_caps, features2) + sizeof(caps->features2)) return 0;
    return (int)((caps->features2 >> (bit - 64)) & 1u);
}

/* Runtime advertisement only. No hardware probe, allocation, context creation,
 * driver startup, or thread start. TLS describes module/library TLS, not worker admission.
 * Accepts the named NXN_QUERY_* constants and NXN_QUERY_CAP_BIT(n) for any bit of the 128-bit capability space.
 * Returns only NXN_OK (advertised), NXN_ERR_UNSUPPORTED (absent, or a features2 bit on an OS before 1.5.4),
 * NXN_ERR_INVALID (unknown selector), NXN_ERR_NOT_READY (runtime unavailable),
 * or NXN_ERR_SYSTEM (other snapshot failure).
 * Thread: same as nxn_caps_get. No new host import. */
static inline nxn_result nxn_capability_query(nxn_capability capability) {
    if (nxn__capability_bit(capability) < 0) return NXN_ERR_INVALID;

    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    nxn_result result = nxn_caps_get(&caps);
    if (result == NXN_ERR_NOT_READY || result == NXN_ERR_UNSUPPORTED) return result;
    if (result != NXN_OK) return NXN_ERR_SYSTEM;
    return nxn_caps_has(&caps, capability) ? NXN_OK : NXN_ERR_UNSUPPORTED;
}

/* Reports whether a single NXN_GFX_API_* bit is advertised in a filled nxn_caps snapshot.
 * Compatible with older OSes that leave gfx_apis zeroed: falls back to caps->features when
 * gfx_apis is absent or 0. Never starts a driver or reads past caps->size. */
static inline int nxn_caps_has_gfx_api(const nxn_caps* caps, uint32_t api_bit) {
    if (!caps || api_bit == 0u || (api_bit & (api_bit - 1u)) != 0u) return 0;
    if (caps->size >= offsetof(nxn_caps, gfx_apis) + sizeof(caps->gfx_apis) && caps->gfx_apis != 0u) {
        return (caps->gfx_apis & api_bit) != 0u;
    }
    if (caps->size < offsetof(nxn_caps, features) + sizeof(caps->features)) return 0;
    if (api_bit == (uint32_t)NXN_GFX_API_GL_CORE) return (caps->features & NXN_CAP_GL_CORE) != 0u;
    if (api_bit == (uint32_t)NXN_GFX_API_GLES) return (caps->features & NXN_CAP_GLES) != 0u;
    if (api_bit == (uint32_t)NXN_GFX_API_VULKAN) return (caps->features & NXN_CAP_VULKAN) != 0u;
    return 0;
}

/* Reads the advertised maximum major.minor version for one NXN_GFX_API_* bit from a filled
 * nxn_caps snapshot. Always zeroes *max_major and *max_minor first when non-NULL.
 * Returns NXN_OK when advertised, NXN_ERR_UNSUPPORTED when unavailable, or NXN_ERR_INVALID
 * for NULL caps or an unknown/multi-bit api_bit. Never starts a driver or reads past caps->size. */
static inline nxn_result nxn_caps_gfx_version(const nxn_caps* caps, uint32_t api_bit,
                                              uint16_t* max_major, uint16_t* max_minor) {
    if (max_major) *max_major = 0u;
    if (max_minor) *max_minor = 0u;
    if (!caps) return NXN_ERR_INVALID;
    if (api_bit != (uint32_t)NXN_GFX_API_GL_CORE &&
        api_bit != (uint32_t)NXN_GFX_API_GLES &&
        api_bit != (uint32_t)NXN_GFX_API_VULKAN) {
        return NXN_ERR_INVALID;
    }
    if (!nxn_caps_has_gfx_api(caps, api_bit)) return NXN_ERR_UNSUPPORTED;

    uint16_t maj = 0u;
    uint16_t min = 0u;
    if (api_bit == (uint32_t)NXN_GFX_API_GL_CORE) {
        if (caps->size >= offsetof(nxn_caps, gl_max_minor) + sizeof(caps->gl_max_minor)) {
            maj = caps->gl_max_major;
            min = caps->gl_max_minor;
        }
    } else if (api_bit == (uint32_t)NXN_GFX_API_GLES) {
        if (caps->size >= offsetof(nxn_caps, gles_max_minor) + sizeof(caps->gles_max_minor)) {
            maj = caps->gles_max_major;
            min = caps->gles_max_minor;
        }
    } else if (api_bit == (uint32_t)NXN_GFX_API_VULKAN) {
        if (caps->size >= offsetof(nxn_caps, vk_max_minor) + sizeof(caps->vk_max_minor)) {
            maj = caps->vk_max_major;
            min = caps->vk_max_minor;
        }
    }
    if (max_major) *max_major = maj;
    if (max_minor) *max_minor = min;
    return NXN_OK;
}

/* Convenience query: fetches nxn_caps_get and returns availability and maximum version for one
 * NXN_GFX_API_* bit. Build-time/runtime advertisement only; never starts a driver. No new host import. */
static inline nxn_result nxn_gfx_api_query(uint32_t api_bit, uint16_t* max_major, uint16_t* max_minor) {
    if (max_major) *max_major = 0u;
    if (max_minor) *max_minor = 0u;
    if (api_bit != (uint32_t)NXN_GFX_API_GL_CORE &&
        api_bit != (uint32_t)NXN_GFX_API_GLES &&
        api_bit != (uint32_t)NXN_GFX_API_VULKAN) {
        return NXN_ERR_INVALID;
    }

    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    nxn_result result = nxn_caps_get(&caps);
    if (result == NXN_ERR_NOT_READY || result == NXN_ERR_UNSUPPORTED) return result;
    if (result != NXN_OK) return NXN_ERR_SYSTEM;
    return nxn_caps_gfx_version(&caps, api_bit, max_major, max_minor);
}

NXN_EXTERN_C_END

#endif
