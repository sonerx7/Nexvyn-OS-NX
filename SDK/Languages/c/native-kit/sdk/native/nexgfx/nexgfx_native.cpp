/* NexGFX for native apps (include/nexvyn/nexgfx_native.h): the ngfx_* shell and the renderer compiled into the app.
 * Built into the app (add this file to its SOURCES, include dirs: sdk/native/nexgfx and glad). ngfx_device_create asks
 * Nexvyn OS for its backend table first (nexgfx_backend.h); without one (an older system, the setting off, another
 * generation, an own GL loader in the desc) the device uses the renderer below, which is the same code
 * (nexgfx_renderer.inl). Everything GL runs in the app's own context through the app's GL entry points; the OS's context is
 * never touched. A device stays with the backend it was created on. */
#include <glad/glad.h>
#include <nexvyn/nexgfx_native.h>
#include <nexvyn/nexgfx_backend.h>
#include <nexvyn/nexvyn_native.h>
#include <algorithm>
#include <math.h>
#include <new>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vector>

#define NGFX_TLS                     /* apps have no TLS: one plain buffer */
#define NGFX_DEFAULT_PROC nxn_display_proc
#define NGFX_LOAD_GL(proc) gladLoadGLLoader((GLADloadproc)(proc))
#include "nexgfx_renderer.inl"

/* Weak: on a system without the function the loader binds it to NULL instead of refusing the app. */
extern "C" const nxn_ngfx_table* nxn_ngfx_backend(uint32_t gen) __attribute__((weak));

static const nxn_ngfx_table kStatic = {
    (uint32_t)sizeof(nxn_ngfx_table), NXN_NGFX_BACKEND_GEN, (uint32_t)NGFX_NATIVE_API_MAJOR << 16 | NGFX_NATIVE_API_MINOR,
    NGFX_SURFACE_GL_FBO, "static", ngr_error, ngr_device_create, ngr_device_destroy, ngr_device_caps_get,
    ngr_device_prepare, ngr_scene_load, ngr_scene_step, ngr_scene_info_get, ngr_scene_chunk_bounds, ngr_scene_free,
    ngr_render};

struct ngfx_device {
    const nxn_ngfx_table* t;
    ngfx_backend_impl* impl;
};

static const nxn_ngfx_table* g_lastTable = &kStatic; /* whose error() ngfx_native_error reports */

/* The host's table when it is usable for this device: right generation, every function this shell calls present, and it
 * draws into GL framebuffers. Asked once per device (cheap), so a setting change applies to the next device. */
static const nxn_ngfx_table* host_table(const ngfx_device_desc* desc) {
    if (!nxn_ngfx_backend) return nullptr;
    if (desc && desc->size >= offsetof(ngfx_device_desc, flags) && desc->get_proc && desc->get_proc != nxn_display_proc)
        return nullptr; /* the app loads GL its own way: only the copy in the app can use that loader */
    const nxn_ngfx_table* t = nxn_ngfx_backend(NXN_NGFX_BACKEND_GEN);
    if (!t || t->gen != NXN_NGFX_BACKEND_GEN || t->size < offsetof(nxn_ngfx_table, render) + sizeof(t->render) ||
        !(t->surfaces & NGFX_SURFACE_GL_FBO) || (t->api_version >> 16) != NGFX_NATIVE_API_MAJOR)
        return nullptr;
    return t;
}

extern "C" {

uint32_t ngfx_native_version(void) { return (uint32_t)NGFX_NATIVE_API_MAJOR << 16 | NGFX_NATIVE_API_MINOR; }
const char* ngfx_native_error(void) { return g_lastTable->error(); }

int ngfx_device_create(const ngfx_device_desc* desc, ngfx_device** out) {
    if (!out) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_device_create: out is NULL");
    *out = nullptr;
    ngfx_device* d = (ngfx_device*)NGFX_MALLOC(sizeof(ngfx_device));
    if (!d) return ngfx_fail(NGFX_ERR_NOMEM, "out of memory");
    d->t = nullptr; d->impl = nullptr;
    int rc = NGFX_ERR_INVALID;
    if (const nxn_ngfx_table* h = host_table(desc)) {
        g_lastTable = h;
        rc = h->device_create(desc, NGFX_SURFACE_GL_FBO, &d->impl);
        if (rc == NGFX_OK && d->impl) {
            d->t = h;
            nxn_log(NXN_LOG_INFO, "ngfx backend: host gen %u (%s)", (unsigned)h->gen, h->name ? h->name : "?");
        } else {
            nxn_log(NXN_LOG_WARN, "ngfx backend: host refused (%d: %s), using the app's renderer", rc, h->error());
            d->impl = nullptr;
        }
    }
    if (!d->t) {
        g_lastTable = &kStatic;
        rc = ngr_device_create(desc, NGFX_SURFACE_GL_FBO, &d->impl);
        if (rc != NGFX_OK) { NGFX_FREE(d); return rc; }
        d->t = &kStatic;
        nxn_log(NXN_LOG_INFO, "ngfx backend: static (the app's renderer)");
    }
    *out = d;
    return NGFX_OK;
}

void ngfx_device_destroy(ngfx_device* d) {
    if (!d) return;
    d->t->device_destroy(d->impl);
    NGFX_FREE(d);
}

/* Each call remembers the table that answered, so ngfx_native_error reports that backend's text. */
#define NGFX_CALL(d, fn, ...) ((d) ? (g_lastTable = (d)->t, (d)->t->fn((d)->impl, __VA_ARGS__)) \
                                   : ngfx_fail(NGFX_ERR_INVALID, "ngfx_" #fn ": no device"))

int ngfx_device_caps_get(ngfx_device* d, ngfx_device_caps* out) { return NGFX_CALL(d, device_caps_get, out); }
int ngfx_device_prepare(ngfx_device* d, uint32_t* done, uint32_t* total) { return NGFX_CALL(d, device_prepare, done, total); }
int ngfx_scene_load(ngfx_device* d, const ngfx_scene_desc* desc, ngfx_scene* out) { return NGFX_CALL(d, scene_load, desc, out); }
int ngfx_scene_step(ngfx_device* d, ngfx_scene s, uint64_t budget_ns, ngfx_scene_status* out) {
    return NGFX_CALL(d, scene_step, s, budget_ns, out);
}
int ngfx_scene_info_get(ngfx_device* d, ngfx_scene s, ngfx_scene_info* out) { return NGFX_CALL(d, scene_info_get, s, out); }
int ngfx_scene_chunk_bounds(ngfx_device* d, ngfx_scene s, uint32_t index, float bmin[3], float bmax[3]) {
    return NGFX_CALL(d, scene_chunk_bounds, s, index, bmin, bmax);
}
void ngfx_scene_free(ngfx_device* d, ngfx_scene s) {
    if (d) d->t->scene_free(d->impl, s);
}

int ngfx_render(ngfx_device* d, ngfx_scene scene, const ngfx_view* v, ngfx_frame_stats* stats) {
    if (!d || !v || v->size < offsetof(ngfx_view, flags)) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_render: bad argument");
    ngfx_surface target;
    memset(&target, 0, sizeof target);
    target.size = sizeof target; target.kind = NGFX_SURFACE_GL_FBO; target.width = v->width; target.height = v->height;
    target.handle = v->size >= offsetof(ngfx_view, target_fbo) + sizeof(uint32_t) ? v->target_fbo : 0;
    g_lastTable = d->t;
    return d->t->render(d->impl, scene, v, &target, stats);
}

}  // extern "C"
