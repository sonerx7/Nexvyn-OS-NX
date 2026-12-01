/* The NexGFX scene renderer (GL 4.3 core) behind the ngfx_* API, shared word for word by two builds:
 *  - the app's static copy (nexgfx_native.cpp, compiled into the app: the fallback that works on every Nexvyn OS), and
 *  - Nexvyn OS's backend (offered through nxn_ngfx_backend, inside a namespace).
 * The includer provides, before including this file: the GL names (glad in the app, a table bound to the app's GPU-lock
 * trampolines in Nexvyn OS), NGFX_LOAD_GL(proc), NGFX_DEFAULT_PROC, NGFX_TLS, NGFX_MALLOC / NGFX_FREE (nexgfx_loader.h has
 * the defaults) and the nxn_* functions the renderer calls. Every GL call runs in the app's own context on the app's render
 * thread; a scene's worker thread only reads files. Memory comes from NGFX_MALLOC, i.e. the app's own heap in both builds. */
#include "nexgfx_loader.h"
#include "nexgfx_math.h"
#include "nexgfx_shaders.h"

static NGFX_TLS char g_err[200]; /* last failure of this thread (apps have no TLS: a plain buffer there) */
static int ngfx_fail(int code, const char* fmt, ...) __attribute__((format(printf, 2, 3)));
static int ngfx_fail(int code, const char* fmt, ...) {
    va_list ap; va_start(ap, fmt); vsnprintf(g_err, sizeof g_err, fmt, ap); va_end(ap);
    nxn_log(NXN_LOG_ERROR, "nexgfx: %s", g_err);
    return code;
}

enum { kShadowSize = 2048, kShaderSteps = 5, kMaxScenes = 4, kTimerSets = 8, kTimerMarks = 6 };

/* The includer may say how many frames the app has shown so far (Nexvyn OS's backend does); 0 = unknown, which keeps the
 * dynamic resolution controller off. */
#ifndef NGFX_APP_FRAMES
#define NGFX_APP_FRAMES() 0ull
#endif

struct GpuScene {
    bool used = false;
    uint32_t handle = 0;
    LoadJob* job = nullptr; nxn_thread* thread = nullptr;
    GLuint vao = 0, vbo = 0, ebo = 0;
    size_t vUploaded = 0, iUploaded = 0, gpuBytes = 0;
    bool geomBuilt = false, done = false;
    uint64_t nsGeomUp = 0, nsTexUp = 0, nsLoadStart = 0, nsStepCalls = 0; int texUps = 0; bool logged = false;
    NgVec<GLuint> tex;           /* GL texture per baked texture (0: not uploaded yet) */
    int texUploaded = 0, texTotal = 0;
    NgVec<int> opaque, mask, blend; /* chunk indices, in material order */
    NgVec<uint8_t> matClass;     /* 0 opaque, 1 mask, 2 blend */
    V3 sunDir{0.4f, 0.8f, 0.45f}, sunCol{1, 0.96f, 0.88f};
    float radius = 100;
};

struct NgBlendItem { float d; int ci; };

/* Submit options (CPU cost per frame only; the image is the same either way). Nexvyn OS's backend sets them from its
 * settings gfx.ngfxStateCache / gfx.ngfxMultiDraw when the device is made; the copy in an app keeps these defaults. Off
 * = the old submit path, call for call.
 * GPU options (Nexvyn OS's backend only, from the gfx.* settings; the copy in an app never sets them, so it draws as
 * NexGFX 1.0 did). The ones marked "same image" are pixel-identical to the path without them (checked with pixel diffs,
 * qa/reports/2026-11-06_gpu_shading.md); the others change the image within the tolerance written there:
 *   kOptOpaqueNoDiscard  opaque chunks with a program that has no discard: early depth test stays on (same image in
 *                        the bench shots; a separately compiled program, so a last-bit difference is possible)
 *   kOptShadowCacheExact the shadow map is kept while its light matrix, scene and textures do not change  (same image)
 *   kOptShadowCacheCoarse the shadow box moves on an 8 m grid (a little larger, 54 m) and is kept while it stays in the
 *                        same cell: 1 shadow pass for many frames and for several ngfx_render calls of one frame
 *   kOptShadowFast       4-tap shadow filter instead of 9
 *   kOptFastBrdf         cheaper specular fit (see nexgfx_shaders.h)
 *   kOptDepthPrepass     opaque depth first, then shading with GL_EQUAL: each opaque pixel is shaded once (same image
 *                        except where two opaque surfaces have exactly the same depth)
 *   kOptPassTimers       GPU timestamps per pass, one log line every 2 s (no image change; drivers without timers: n/a)
 *   kOptDynRes           dynamic resolution: the render scale follows the app's frame time (needs NGFX_APP_FRAMES) */
enum { kOptStateCache = 1, kOptMultiDraw = 2, kOptDefault = kOptStateCache | kOptMultiDraw,
       kOptOpaqueNoDiscard = 4, kOptShadowCacheExact = 8, kOptShadowCacheCoarse = 16, kOptShadowFast = 32,
       kOptFastBrdf = 64, kOptDepthPrepass = 128, kOptPassTimers = 256, kOptDynRes = 512 };

struct ngfx_backend_impl {
    bool hasS3TC = false, hasSRGBS3TC = false, hasRGTC = false, hasMultiDraw = false;
    unsigned opts = kOptDefault;
    int shadowSize = kShadowSize;          /* the shadow map's side (gfx.ngfxShadowSize) */
    float dynTargetMs = 1000.f / 60.f, dynMin = 0.6f; /* dynamic resolution: frame time it aims at, lowest scale */
    /* dynamic resolution state */
    uint64_t dynFrame = 0, dynT = 0, dynLogT = 0; float dynEma = 0, dynScale = 1.f; int dynN = 0;
    /* shadow map reuse: what the map in shTex holds */
    bool shValid = false; uint32_t shScene = 0; int shTex_ = -1, shSizeHeld = 0; float shVP[16];
    /* GPU pass timers: kTimerSets sets of kTimerMarks timestamps, used round robin, read when the GPU has them */
    bool tqTried = false, tqOk = false, tqNoValues = false; GLuint tq[kTimerSets][kTimerMarks]; bool tqPend[kTimerSets];
    int tqNext = 0, tqCur = -1; bool tqShadowDrawn[kTimerSets];
    double tqSum[kTimerMarks - 1]; uint32_t tqN = 0, tqShadowN = 0, tqCalls = 0; uint64_t tqT0 = 0, tqF0 = 0;
    /* GL state set by this device inside the current ngfx_render; forgotten at the start of every call (the app may change
     * anything in between), so a skipped call is only ever one that would set the value already there */
    struct StateCache {
        int unit; GLuint tex[5];
        bool matSet; float base[4], emis[3], mr[2], opacity; int flags;
        bool alphaSet;
    } C;
    /* the pending run of chunks with one material: one glMultiDrawElementsBaseVertex (kOptMultiDraw) */
    NgVec<GLsizei> mdCount; NgVec<const void*> mdOff; NgVec<GLint> mdBase;
    NgVec<NgBlendItem> blendScratch; /* the blended chunks of a frame, sorted far to near (kept: no allocation per frame) */
    uint32_t glDraws = 0, framesDrawn = 0; bool submitLogged = false;
    float maxAniso = 0;
    char gl[96] = {0}, renderer[96] = {0};
    size_t gpuBytes = 0;
    int shaderStep = 0;
    struct Progs {
        GLuint scene = 0, shadow = 0, sky = 0, tone = 0, fxaa = 0;
        GLuint sceneOpq = 0, sceneOth = 0, depth = 0; /* GPU-option builds (0: not used / not built, the scene program draws) */
        GLint dVP;
        GLint uVP, uBase, uEmis, uMR, uOpacity, uFlags, uCam, uSunDir, uSunCol, uSkyAmb, uGroundAmb, uFogCol, uFog, uLightVP, uShadowOn, uTexel, uShadowCenter, uShadowR;
        GLint sVP, sTest, sAlphaMul;
        GLint kRight, kUp, kFwd, kTan, kSunDir, kZenith, kHorizon, kSunCol;
        GLint tExposure, fInv;
    } P;
    GLuint emptyVao = 0, hdrFbo = 0, hdrTex = 0, hdrDepth = 0, ldrFbo = 0, ldrTex = 0, shFbo = 0, shTex = 0, white = 0;
    int rtW = 0, rtH = 0;
    GpuScene scenes[kMaxScenes];
    uint32_t nextGen = 1;
    ngfx_frame_stats st;
};

static bool gl_has_ext(const char* name) {
    GLint n = 0; glGetIntegerv(GL_NUM_EXTENSIONS, &n);
    for (GLint i = 0; i < n; i++) { const char* e = (const char*)glGetStringi(GL_EXTENSIONS, (GLuint)i); if (e && !strcmp(e, name)) return true; }
    return false;
}
static GLuint compile_shader(GLenum type, const char* src, const char* prelude = NULL) {
    GLuint s = glCreateShader(type);
    if (prelude) { /* the prelude brings its own #version line: the source's first line is skipped */
        const char* nl = strchr(src, '\n'); const char* parts[2] = {prelude, nl ? nl + 1 : src};
        glShaderSource(s, 2, parts, NULL);
    } else glShaderSource(s, 1, &src, NULL);
    glCompileShader(s);
    GLint ok = 0; glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) { char log[1024]; glGetShaderInfoLog(s, sizeof log, NULL, log); ngfx_fail(NGFX_ERR_GL, "shader: %s", log); }
    return s;
}
static GLuint link_program(const char* vs, const char* fs, const char* fsPrelude = NULL) {
    const uint64_t t0 = nxn_time_ns();
    GLuint v = compile_shader(GL_VERTEX_SHADER, vs), f = compile_shader(GL_FRAGMENT_SHADER, fs, fsPrelude), p = glCreateProgram();
    glAttachShader(p, v); glAttachShader(p, f); glLinkProgram(p);
    GLint ok = 0; glGetProgramiv(p, GL_LINK_STATUS, &ok);
    glDeleteShader(v); glDeleteShader(f);
    nxn_log(NXN_LOG_INFO, "nexgfx: shader program compiled and linked in %.0f ms", (nxn_time_ns() - t0) / 1e6);
    if (!ok) { char log[1024]; glGetProgramInfoLog(p, sizeof log, NULL, log); ngfx_fail(NGFX_ERR_GL, "link: %s", log); glDeleteProgram(p); return 0; }
    return p;
}

static const char* ngr_error(void) { return g_err; }

static int ngr_device_create(const ngfx_device_desc* desc, uint32_t surface_kind, ngfx_backend_impl** out) {
    if (!out) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_device_create: out is NULL");
    *out = nullptr; g_err[0] = 0;
    if (desc && desc->size < sizeof(uint32_t) * 2) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_device_desc is too small");
    if (surface_kind != NGFX_SURFACE_GL_FBO) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_device_create: this renderer draws into GL framebuffers only");
    void* (*proc)(const char*) = (desc && desc->size >= offsetof(ngfx_device_desc, flags) && desc->get_proc) ? desc->get_proc : NGFX_DEFAULT_PROC;
    if (!glCreateShader || !glDrawElementsBaseVertex) { /* GL not loaded yet (an app that loaded it keeps its own table) */
        if (!NGFX_LOAD_GL(proc)) return ngfx_fail(NGFX_ERR_GL, "OpenGL entry points could not be loaded");
    }
    if (!glGetString || !glGetString(GL_VERSION) || !glDrawElementsBaseVertex || !glTexStorage2D || !glGenVertexArrays) return ngfx_fail(NGFX_ERR_GL, "OpenGL 4.3 core is needed (no current context?)");
    GLint major = 0, minor = 0; glGetIntegerv(GL_MAJOR_VERSION, &major); glGetIntegerv(GL_MINOR_VERSION, &minor);
    if (major < 4 || (major == 4 && minor < 3)) return ngfx_fail(NGFX_ERR_GL, "OpenGL 4.3 core is needed, the context is %d.%d", major, minor);
    ngfx_backend_impl* d = ngfx_new<ngfx_backend_impl>();
    if (!d) return ngfx_fail(NGFX_ERR_NOMEM, "out of memory");
    snprintf(d->gl, sizeof d->gl, "%s", (const char*)glGetString(GL_VERSION));
    snprintf(d->renderer, sizeof d->renderer, "%s", (const char*)glGetString(GL_RENDERER));
    d->hasS3TC = gl_has_ext("GL_EXT_texture_compression_s3tc");
    d->hasSRGBS3TC = gl_has_ext("GL_EXT_texture_sRGB") || gl_has_ext("GL_EXT_texture_compression_s3tc_srgb");
    d->hasRGTC = gl_has_ext("GL_ARB_texture_compression_rgtc") || gl_has_ext("GL_EXT_texture_compression_rgtc");
    if (gl_has_ext("GL_EXT_texture_filter_anisotropic")) glGetFloatv(0x84FF, &d->maxAniso);
    d->hasMultiDraw = glMultiDrawElementsBaseVertex != NULL; /* GL 3.2 core; without it the runs are drawn one by one */
    memset(&d->st, 0, sizeof d->st);
    *out = d;
    return NGFX_OK;
}

/* steps of ngfx_device_prepare: the five programs of NexGFX 1.0, then the builds the GPU options need (none by default) */
static bool opt_needs_opq(const ngfx_backend_impl* d) { return d->opts & (kOptOpaqueNoDiscard | kOptShadowFast | kOptFastBrdf | kOptDepthPrepass); }
static bool opt_needs_oth(const ngfx_backend_impl* d) { return d->opts & (kOptShadowFast | kOptFastBrdf); }
static int shader_steps(const ngfx_backend_impl* d) {
    return kShaderSteps + (opt_needs_opq(d) ? 1 : 0) + (opt_needs_oth(d) ? 1 : 0) + ((d->opts & kOptDepthPrepass) ? 1 : 0);
}

static int ngr_device_caps_get(ngfx_backend_impl* d, ngfx_device_caps* out) {
    if (!d || !out || out->size < offsetof(ngfx_device_caps, max_anisotropy)) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_device_caps_get: bad argument");
    ngfx_device_caps c; memset(&c, 0, sizeof c);
    c.size = sizeof c; c.api_version = (uint32_t)NGFX_NATIVE_API_MAJOR << 16 | NGFX_NATIVE_API_MINOR;
    c.bc_native = d->hasS3TC; c.bc_srgb = d->hasSRGBS3TC; c.rgtc = d->hasRGTC; c.shaders_ready = d->shaderStep >= shader_steps(d);
    c.max_anisotropy = d->maxAniso; c.gpu_bytes = d->gpuBytes;
    snprintf(c.gl, sizeof c.gl, "%s", d->gl); snprintf(c.device, sizeof c.device, "%s", d->renderer);
    uint32_t n = std::min<uint32_t>(out->size, (uint32_t)sizeof c);
    memcpy(out, &c, n); out->size = n;
    return NGFX_OK;
}

/* A GPU-option build is used only when its uniforms sit where the scene program's do (bind_material and render_scene set
 * them once, for whichever scene program is in use); a mismatch keeps the scene program (logged). */
static bool scene_uniforms_ok(GLuint p, const ngfx_backend_impl::Progs& P) {
    static const char* const names[] = {"uVP", "uBase", "uEmis", "uMR", "uOpacity", "uFlags", "uCam", "uSunDir", "uSunCol", "uSkyAmb",
                                        "uGroundAmb", "uFogCol", "uFog", "uLightVP", "uShadowOn", "uTexel", "uShadowCenter", "uShadowR"};
    const GLint* want = &P.uVP;
    for (int i = 0; i < 18; i++) if (glGetUniformLocation(p, names[i]) != want[i]) return false;
    return true;
}
static GLuint scene_variant(const ngfx_backend_impl::Progs& P, bool opaque, bool shadow4, bool fastBrdf, bool invariantPos) {
    const char* pre = opaque ? (shadow4 ? (fastBrdf ? NGFX_SCENE_PRELUDE("true", "true", "true") : NGFX_SCENE_PRELUDE("true", "true", "false"))
                                        : (fastBrdf ? NGFX_SCENE_PRELUDE("true", "false", "true") : NGFX_SCENE_PRELUDE("true", "false", "false")))
                             : (shadow4 ? (fastBrdf ? NGFX_SCENE_PRELUDE("false", "true", "true") : NGFX_SCENE_PRELUDE("false", "true", "false"))
                                        : (fastBrdf ? NGFX_SCENE_PRELUDE("false", "false", "true") : NGFX_SCENE_PRELUDE("false", "false", "false")));
    GLuint p = link_program(invariantPos ? kSceneVSInv : kSceneVS, kSceneFSOpt, pre);
    if (p && !scene_uniforms_ok(p, P)) { nxn_log(NXN_LOG_WARN, "nexgfx: an option build of the scene program has other uniform slots, not used"); glDeleteProgram(p); p = 0; }
    if (!p) { g_err[0] = 0; nxn_log(NXN_LOG_WARN, "nexgfx: an option build of the scene program failed, the scene program draws instead"); }
    return p;
}

static int ngr_device_prepare(ngfx_backend_impl* d, uint32_t* done, uint32_t* total) {
    if (!d) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_device_prepare: no device");
    ngfx_backend_impl::Progs& P = d->P;
    const int steps = shader_steps(d);
    const bool fast4 = d->opts & kOptShadowFast, fastB = d->opts & kOptFastBrdf, pre = d->opts & kOptDepthPrepass;
    switch (d->shaderStep) {
    case 0:
        P.scene = link_program(kSceneVS, kSceneFS); if (!P.scene) return NGFX_ERR_GL; /* NexGFX 1.0's program, unchanged */
        P.uVP = glGetUniformLocation(P.scene, "uVP"); P.uBase = glGetUniformLocation(P.scene, "uBase"); P.uEmis = glGetUniformLocation(P.scene, "uEmis");
        P.uMR = glGetUniformLocation(P.scene, "uMR"); P.uOpacity = glGetUniformLocation(P.scene, "uOpacity"); P.uFlags = glGetUniformLocation(P.scene, "uFlags");
        P.uCam = glGetUniformLocation(P.scene, "uCam"); P.uSunDir = glGetUniformLocation(P.scene, "uSunDir"); P.uSunCol = glGetUniformLocation(P.scene, "uSunCol");
        P.uSkyAmb = glGetUniformLocation(P.scene, "uSkyAmb"); P.uGroundAmb = glGetUniformLocation(P.scene, "uGroundAmb"); P.uFogCol = glGetUniformLocation(P.scene, "uFogCol");
        P.uFog = glGetUniformLocation(P.scene, "uFog"); P.uLightVP = glGetUniformLocation(P.scene, "uLightVP"); P.uShadowOn = glGetUniformLocation(P.scene, "uShadowOn");
        P.uTexel = glGetUniformLocation(P.scene, "uTexel"); P.uShadowCenter = glGetUniformLocation(P.scene, "uShadowCenter"); P.uShadowR = glGetUniformLocation(P.scene, "uShadowR");
        break;
    case 1:
        P.shadow = link_program(kShadowVS, kShadowFS); if (!P.shadow) return NGFX_ERR_GL;
        P.sVP = glGetUniformLocation(P.shadow, "uVP"); P.sTest = glGetUniformLocation(P.shadow, "uTest"); P.sAlphaMul = glGetUniformLocation(P.shadow, "uAlphaMul");
        break;
    case 2:
        P.sky = link_program(kFullVS, kSkyFS); if (!P.sky) return NGFX_ERR_GL;
        P.kRight = glGetUniformLocation(P.sky, "uRight"); P.kUp = glGetUniformLocation(P.sky, "uUp"); P.kFwd = glGetUniformLocation(P.sky, "uFwd"); P.kTan = glGetUniformLocation(P.sky, "uTan");
        P.kSunDir = glGetUniformLocation(P.sky, "uSunDir"); P.kZenith = glGetUniformLocation(P.sky, "uZenith"); P.kHorizon = glGetUniformLocation(P.sky, "uHorizon"); P.kSunCol = glGetUniformLocation(P.sky, "uSunCol");
        break;
    case 3: P.tone = link_program(kFullVS, kTonemapFS); if (!P.tone) return NGFX_ERR_GL; P.tExposure = glGetUniformLocation(P.tone, "uExposure"); break;
    case 4: P.fxaa = link_program(kFullVS, kFxaaFS); if (!P.fxaa) return NGFX_ERR_GL; P.fInv = glGetUniformLocation(P.fxaa, "uInv"); break;
    default: { /* option builds: a failure only turns that option's program off (the scene program draws) */
        int k = d->shaderStep - kShaderSteps;
        if (opt_needs_opq(d)) { if (k == 0) { P.sceneOpq = scene_variant(P, true, fast4, fastB, pre); break; } k--; }
        if (opt_needs_oth(d)) { if (k == 0) { P.sceneOth = scene_variant(P, false, fast4, fastB, false); break; } k--; }
        if (pre && k == 0) {
            P.depth = link_program(kSceneVSInv, kDepthFS);
            if (P.depth) P.dVP = glGetUniformLocation(P.depth, "uVP"); else g_err[0] = 0;
        }
        break;
    }
    }
    if (d->shaderStep < steps) d->shaderStep++;
    if (done) *done = (uint32_t)d->shaderStep;
    if (total) *total = (uint32_t)steps;
    return d->shaderStep >= steps ? 1 : 0;
}

/* ------------------------------------------------------------------ scenes */
static GpuScene* scene_of(ngfx_backend_impl* d, ngfx_scene h) {
    if (!d || !h) return nullptr;
    for (GpuScene& s : d->scenes) if (s.used && s.handle == h) return &s;
    return nullptr;
}

static void scene_release(ngfx_backend_impl* d, GpuScene& S) {
    if (S.job) {
        S.job->cancel = 1;
        if (S.thread) nxn_thread_join(S.thread);
        for (uint32_t i = 0; S.job->slots && i < S.job->tinfo.size(); i++) NGFX_FREE(S.job->slots[i].data);
        NGFX_FREE(S.job->scBuf); NGFX_FREE(S.job->slots); NGFX_FREE(S.job->ioBuf[0]); NGFX_FREE(S.job->ioBuf[1]); ngfx_delete(S.job); S.job = nullptr; S.thread = nullptr;
    }
    for (GLuint t : S.tex) if (t) glDeleteTextures(1, &t);
    if (S.vbo) glDeleteBuffers(1, &S.vbo);
    if (S.ebo) glDeleteBuffers(1, &S.ebo);
    if (S.vao) glDeleteVertexArrays(1, &S.vao);
    d->gpuBytes -= std::min(d->gpuBytes, S.gpuBytes);
    S = GpuScene();
}

static int ngr_scene_load(ngfx_backend_impl* d, const ngfx_scene_desc* desc, ngfx_scene* out) {
    if (!d || !desc || !out || desc->size < offsetof(ngfx_scene_desc, flags) || !desc->scene_path || !desc->texture_path) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_scene_load: bad argument");
    *out = 0;
    GpuScene* S = nullptr;
    for (GpuScene& s : d->scenes) if (!s.used) { S = &s; break; }
    if (!S) return ngfx_fail(NGFX_ERR_LIMIT, "at most %d scenes per device", (int)kMaxScenes);
    FILE* probe = fopen(desc->scene_path, "rb"); if (!probe) return ngfx_fail(NGFX_ERR_FILE, "scene file not found: %s", desc->scene_path); fclose(probe);
    probe = fopen(desc->texture_path, "rb"); if (!probe) return ngfx_fail(NGFX_ERR_FILE, "texture file not found: %s", desc->texture_path); fclose(probe);
    S->nsLoadStart = nxn_time_ns();
    S->used = true; S->handle = (d->nextGen++ << 8) | ((uint32_t)(S - d->scenes) + 1);
    S->job = ngfx_new<LoadJob>();
    if (!S->job) { *S = GpuScene(); return ngfx_fail(NGFX_ERR_NOMEM, "out of memory"); }
    snprintf(S->job->path_sc, sizeof S->job->path_sc, "%s", desc->scene_path);
    snprintf(S->job->path_tx, sizeof S->job->path_tx, "%s", desc->texture_path);
    S->job->smallReads = desc->size >= sizeof(ngfx_scene_desc) && (desc->flags & 1u);
    S->job->decode = !(d->hasS3TC && d->hasSRGBS3TC && d->hasRGTC);
    nxn_thread_params tp = NXN_STRUCT_INIT(nxn_thread_params);
    tp.fn = load_worker; tp.arg = S->job; tp.stack_size = 256 * 1024; tp.core = -2; tp.name = "ngfx-load";
    if (nxn_thread_start(&tp, &S->thread) != NXN_OK) { snprintf(S->job->err, sizeof S->job->err, "cannot start the loader thread"); S->job->stage = -1; }
    *out = S->handle;
    return NGFX_OK;
}

static GLenum tex_internal(const TexInfo& t, bool decoded) {
    bool srgb = t.flags & 1;
    if (decoded || t.fmt == TF_RGBA8) return srgb ? GL_SRGB8_ALPHA8 : GL_RGBA8;
    if (t.fmt == TF_BC1) return srgb ? 0x8C4C : 0x83F0;
    if (t.fmt == TF_BC3) return srgb ? 0x8C4F : 0x83F3;
    return 0x8DBD; /* RGTC2 */
}
static void upload_texture(ngfx_backend_impl* d, GpuScene& S, int i) {
    TexInfo& t = S.job->tinfo[i]; TexSlot& sl = S.job->slots[i];
    GLuint id = 0; glGenTextures(1, &id); glBindTexture(GL_TEXTURE_2D, id);
    GLenum ifmt = tex_internal(t, t.fmt == TF_RGBA8);
    glTexStorage2D(GL_TEXTURE_2D, (GLsizei)t.mips, ifmt, (GLsizei)t.w, (GLsizei)t.h);
    const uint8_t* p = sl.data; uint32_t w = t.w, h = t.h;
    for (uint32_t m = 0; m < t.mips; m++) {
        size_t n = mip_bytes(t.fmt, w, h);
        if (t.fmt == TF_RGBA8) glTexSubImage2D(GL_TEXTURE_2D, (GLint)m, 0, 0, (GLsizei)w, (GLsizei)h, GL_RGBA, GL_UNSIGNED_BYTE, p);
        else glCompressedTexSubImage2D(GL_TEXTURE_2D, (GLint)m, 0, 0, (GLsizei)w, (GLsizei)h, ifmt, (GLsizei)n, p);
        p += n; w = w > 1 ? w / 2 : 1; h = h > 1 ? h / 2 : 1;
    }
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAX_LEVEL, (GLint)t.mips - 1);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    if (d->maxAniso > 1.f) glTexParameterf(GL_TEXTURE_2D, 0x84FE, d->maxAniso < 8.f ? d->maxAniso : 8.f);
    S.tex[i] = id; d->gpuBytes += sl.bytes; S.gpuBytes += sl.bytes;
    S.job->pending -= sl.bytes; NGFX_FREE(sl.data); sl.data = nullptr; sl.state = 2;
}

/* Builds the GL buffers from the file, a few MB per call, then the draw lists. */
static void geometry_step(ngfx_backend_impl* d, GpuScene& S) {
    LoadJob* j = S.job; const uint64_t tg0 = nxn_time_ns();
    struct Acc { uint64_t& v; uint64_t t; ~Acc() { v += nxn_time_ns() - t; } } acc{S.nsGeomUp, tg0};
    if (!S.vao) {
        glGenVertexArrays(1, &S.vao); glBindVertexArray(S.vao);
        glGenBuffers(1, &S.vbo); glBindBuffer(GL_ARRAY_BUFFER, S.vbo);
        glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)j->hdr.nvert * 28, NULL, GL_STATIC_DRAW);
        glGenBuffers(1, &S.ebo); glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, S.ebo);
        glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)j->hdr.nidx * 4, NULL, GL_STATIC_DRAW);
        glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 28, (void*)0); glEnableVertexAttribArray(0);
        glVertexAttribPointer(1, 4, GL_BYTE, GL_TRUE, 28, (void*)12); glEnableVertexAttribArray(1);
        glVertexAttribPointer(2, 4, GL_BYTE, GL_TRUE, 28, (void*)16); glEnableVertexAttribArray(2);
        glVertexAttribPointer(3, 2, GL_FLOAT, GL_FALSE, 28, (void*)20); glEnableVertexAttribArray(3);
        size_t b = (size_t)j->hdr.nvert * 28 + (size_t)j->hdr.nidx * 4; d->gpuBytes += b; S.gpuBytes += b;
        S.tex.assign(j->tinfo.size(), 0); S.texTotal = (int)j->tinfo.size();
        return;
    }
    const size_t slice = 3u << 20; size_t vtotal = (size_t)j->hdr.nvert * 28, itotal = (size_t)j->hdr.nidx * 4;
    glBindVertexArray(S.vao);
    if (S.vUploaded < vtotal) {
        size_t n = std::min(slice, vtotal - S.vUploaded);
        glBindBuffer(GL_ARRAY_BUFFER, S.vbo); glBufferSubData(GL_ARRAY_BUFFER, (GLintptr)S.vUploaded, (GLsizeiptr)n, j->scBuf + j->vOffset + S.vUploaded);
        S.vUploaded += n; return;
    }
    if (S.iUploaded < itotal) {
        size_t n = std::min(slice, itotal - S.iUploaded);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, S.ebo); glBufferSubData(GL_ELEMENT_ARRAY_BUFFER, (GLintptr)S.iUploaded, (GLsizeiptr)n, j->scBuf + j->iOffset + S.iUploaded);
        S.iUploaded += n; return;
    }
    /* classify the materials: alpha-tested (the base texture has alpha), blended (opacity < 1), opaque */
    S.matClass.assign(j->mats.size(), 0);
    for (size_t m = 0; m < j->mats.size(); m++) {
        int ti = j->mats[m].tex[0];
        if (ti >= 0 && ti < (int)j->tinfo.size() && (j->tinfo[ti].flags & 2)) S.matClass[m] = 1;
        else if (j->mats[m].opacity < 0.99f) S.matClass[m] = 2;
    }
    for (size_t c = 0; c < j->chunks.size(); c++) {
        uint8_t k = S.matClass[j->chunks[c].mat];
        (k == 0 ? S.opaque : k == 1 ? S.mask : S.blend).push_back((int)c);
    }
    SHeader& h = j->hdr;
    if (h.hasSun) { S.sunDir = norm(V3{-h.sunDir[0], -h.sunDir[1], -h.sunDir[2]}); S.sunCol = {h.sunCol[0], h.sunCol[1], h.sunCol[2]}; }
    else S.sunDir = norm(V3{0.4f, 0.8f, 0.45f});
    V3 ext{h.bmax[0] - h.bmin[0], h.bmax[1] - h.bmin[1], h.bmax[2] - h.bmin[2]};
    S.radius = 0.5f * sqrtf(dot(ext, ext));
    NGFX_FREE(j->scBuf); j->scBuf = nullptr; /* geometry lives on the GPU now */
    S.geomBuilt = true;
}

static void textures_step(ngfx_backend_impl* d, GpuScene& S, uint64_t budgetNs) {
    LoadJob* j = S.job; uint64_t t0 = nxn_time_ns();
    for (int i = 0; i < S.texTotal; i++) {
        if (j->slots[i].state.load() == 1) {
            upload_texture(d, S, i); S.texUps++;
            if (nxn_time_ns() - t0 > budgetNs) break;
        }
    }
    S.nsTexUp += nxn_time_ns() - t0;
    int uploaded = 0, dead = 0;
    for (int i = 0; i < S.texTotal; i++) { if (S.tex[i]) uploaded++; else if (j->slots[i].state.load() == 2) dead++; }
    S.texUploaded = uploaded;
    if (j->stage.load() == 2 && uploaded + dead == S.texTotal) {
        S.done = true;
        if (!S.logged) {
            S.logged = true;
            nxn_log(NXN_LOG_INFO, "nexgfx: scene ready %.0f ms after the load call (geometry upload %.0f ms of GL work, texture upload %.0f ms of GL work for %d textures, %.0f MB on the GPU)",
                    (nxn_time_ns() - S.nsLoadStart) / 1e6, S.nsGeomUp / 1e6, S.nsTexUp / 1e6, S.texUps, S.gpuBytes / 1048576.0);
        }
    }
}

static int ngr_scene_step(ngfx_backend_impl* d, ngfx_scene h, uint64_t budget_ns, ngfx_scene_status* out) {
    GpuScene* S = scene_of(d, h);
    if (!S || !out || out->size < offsetof(ngfx_scene_status, progress)) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_scene_step: bad scene or argument");
    LoadJob* j = S->job;
    int rc = NGFX_OK;
    if (j && j->stage.load() >= 1 && !S->done) {
        if (!S->geomBuilt) geometry_step(d, *S); else textures_step(d, *S, budget_ns ? budget_ns : 5000000ull);
    }
    ngfx_scene_status st; memset(&st, 0, sizeof st);
    st.size = sizeof st;
    if (j) {
        if (j->stage.load() < 0) { st.failed = 1; snprintf(st.error, sizeof st.error, "%s", j->err); rc = NGFX_ERR_FORMAT; }
        size_t tot = j->bytesTotal.load(); st.progress = S->done ? 1.f : tot ? std::min(1.f, (float)j->bytesRead.load() / (float)tot) : 0.f;
    }
    st.geometry_ready = S->geomBuilt; st.ready = S->done; st.textures_total = (uint32_t)S->texTotal; st.textures_uploaded = (uint32_t)S->texUploaded; st.gpu_bytes = S->gpuBytes;
    uint32_t n = std::min<uint32_t>(out->size, (uint32_t)sizeof st);
    memcpy(out, &st, n); out->size = n;
    if (rc != NGFX_OK) snprintf(g_err, sizeof g_err, "%s", st.error);
    return rc;
}

static int ngr_scene_info_get(ngfx_backend_impl* d, ngfx_scene h, ngfx_scene_info* out) {
    GpuScene* S = scene_of(d, h);
    if (!S || !out || out->size < offsetof(ngfx_scene_info, has_camera) || !S->geomBuilt) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_scene_info_get: scene not ready");
    const SHeader& hd = S->job->hdr;
    ngfx_scene_info i; memset(&i, 0, sizeof i);
    i.size = sizeof i; memcpy(i.bmin, hd.bmin, 12); memcpy(i.bmax, hd.bmax, 12); i.radius = S->radius;
    i.has_camera = hd.hasCam; memcpy(i.camera, hd.cam, 20); i.fov_deg = hd.fov; i.has_sun = hd.hasSun;
    i.sun_dir[0] = S->sunDir.x; i.sun_dir[1] = S->sunDir.y; i.sun_dir[2] = S->sunDir.z; i.sun_color[0] = S->sunCol.x; i.sun_color[1] = S->sunCol.y; i.sun_color[2] = S->sunCol.z;
    i.materials = hd.nmat; i.textures = hd.ntex; i.chunks = hd.nchunk; i.vertices = hd.nvert; i.triangles = hd.nidx / 3;
    uint32_t n = std::min<uint32_t>(out->size, (uint32_t)sizeof i);
    memcpy(out, &i, n); out->size = n;
    return NGFX_OK;
}

static int ngr_scene_chunk_bounds(ngfx_backend_impl* d, ngfx_scene h, uint32_t index, float bmin[3], float bmax[3]) {
    GpuScene* S = scene_of(d, h);
    if (!S || !S->geomBuilt || !bmin || !bmax || index >= S->job->chunks.size()) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_scene_chunk_bounds: bad argument");
    memcpy(bmin, S->job->chunks[index].bmin, 12); memcpy(bmax, S->job->chunks[index].bmax, 12);
    return NGFX_OK;
}

static void ngr_scene_free(ngfx_backend_impl* d, ngfx_scene h) {
    GpuScene* S = scene_of(d, h);
    if (S) scene_release(d, *S);
}

static void ngr_device_destroy(ngfx_backend_impl* d) {
    if (!d) return;
    for (GpuScene& s : d->scenes) if (s.used) scene_release(d, s);
    if (d->hdrFbo) { glDeleteFramebuffers(1, &d->hdrFbo); glDeleteTextures(1, &d->hdrTex); glDeleteRenderbuffers(1, &d->hdrDepth); glDeleteFramebuffers(1, &d->ldrFbo); glDeleteTextures(1, &d->ldrTex); }
    if (d->shFbo) { glDeleteFramebuffers(1, &d->shFbo); glDeleteTextures(1, &d->shTex); glDeleteTextures(1, &d->white); }
    if (d->emptyVao) glDeleteVertexArrays(1, &d->emptyVao);
    GLuint progs[8] = {d->P.scene, d->P.shadow, d->P.sky, d->P.tone, d->P.fxaa, d->P.sceneOpq, d->P.sceneOth, d->P.depth};
    if (d->tqOk) for (int i = 0; i < kTimerSets; i++) glDeleteQueries(kTimerMarks, d->tq[i]);
    for (GLuint p : progs) if (p) glDeleteProgram(p);
    ngfx_delete(d);
}

/* ------------------------------------------------------------------ rendering */
static void targets_ensure(ngfx_backend_impl* d, int w, int h) {
    if (!d->emptyVao) glGenVertexArrays(1, &d->emptyVao);
    if (!d->shFbo) {
        glGenTextures(1, &d->shTex); glBindTexture(GL_TEXTURE_2D, d->shTex);
        glTexStorage2D(GL_TEXTURE_2D, 1, GL_DEPTH_COMPONENT24, d->shadowSize, d->shadowSize);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_COMPARE_MODE, GL_COMPARE_REF_TO_TEXTURE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_COMPARE_FUNC, GL_LEQUAL);
        glGenFramebuffers(1, &d->shFbo); glBindFramebuffer(GL_FRAMEBUFFER, d->shFbo);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, d->shTex, 0);
        glDrawBuffer(GL_NONE); glReadBuffer(GL_NONE);
        d->gpuBytes += (size_t)d->shadowSize * d->shadowSize * 4;
        uint8_t px[4] = {255, 255, 255, 255};
        glGenTextures(1, &d->white); glBindTexture(GL_TEXTURE_2D, d->white);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
    }
    if (w == d->rtW && h == d->rtH && d->hdrFbo) return;
    if (d->hdrFbo) { glDeleteFramebuffers(1, &d->hdrFbo); glDeleteTextures(1, &d->hdrTex); glDeleteRenderbuffers(1, &d->hdrDepth); glDeleteFramebuffers(1, &d->ldrFbo); glDeleteTextures(1, &d->ldrTex); d->gpuBytes -= (size_t)d->rtW * d->rtH * 12; }
    d->rtW = w; d->rtH = h;
    glGenTextures(1, &d->hdrTex); glBindTexture(GL_TEXTURE_2D, d->hdrTex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_R11F_G11F_B10F, w, h, 0, GL_RGB, GL_FLOAT, NULL);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glGenRenderbuffers(1, &d->hdrDepth); glBindRenderbuffer(GL_RENDERBUFFER, d->hdrDepth); glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, w, h);
    glGenFramebuffers(1, &d->hdrFbo); glBindFramebuffer(GL_FRAMEBUFFER, d->hdrFbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, d->hdrTex, 0);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, d->hdrDepth);
    glGenTextures(1, &d->ldrTex); glBindTexture(GL_TEXTURE_2D, d->ldrTex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glGenFramebuffers(1, &d->ldrFbo); glBindFramebuffer(GL_FRAMEBUFFER, d->ldrFbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, d->ldrTex, 0);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    d->gpuBytes += (size_t)w * h * 12;
}

/* Submits the pending run of chunks (kOptMultiDraw): one draw for one chunk, else one multi-draw. A multi-draw is the same
 * as its draws issued one after another, in order (GL spec), so the image does not change. Called before any state change
 * that the pending chunks must not see. */
static void md_flush(ngfx_backend_impl* d) {
    size_t n = d->mdCount.size();
    if (!n) return;
    if (n == 1) glDrawElementsBaseVertex(GL_TRIANGLES, d->mdCount[0], GL_UNSIGNED_INT, d->mdOff[0], d->mdBase[0]);
    else glMultiDrawElementsBaseVertex(GL_TRIANGLES, d->mdCount.data(), GL_UNSIGNED_INT, d->mdOff.data(), (GLsizei)n, d->mdBase.data());
    d->glDraws++;
    d->mdCount.clear(); d->mdOff.clear(); d->mdBase.clear();
}

/* Texture `id` on unit `unit`. With kOptStateCache a bind that is already in place is skipped (the cache holds only what this
 * call of ngfx_render set); without it the calls are the old ones: glActiveTexture + glBindTexture every time. */
static void bind_tex(ngfx_backend_impl* d, int unit, GLuint id) {
    ngfx_backend_impl::StateCache& C = d->C;
    if (!(d->opts & kOptStateCache)) { glActiveTexture(GL_TEXTURE0 + unit); glBindTexture(GL_TEXTURE_2D, id); return; }
    if (C.tex[unit] == id) return;
    if (C.unit != unit) { glActiveTexture(GL_TEXTURE0 + unit); C.unit = unit; }
    glBindTexture(GL_TEXTURE_2D, id); C.tex[unit] = id;
}

static void cache_reset(ngfx_backend_impl* d) {
    ngfx_backend_impl::StateCache& C = d->C;
    C.unit = -1; for (GLuint& t : C.tex) t = ~0u; /* unknown: the first bind of each unit is always made */
    C.matSet = false; C.alphaSet = false;
}

static void bind_material(ngfx_backend_impl* d, GpuScene& S, uint32_t m, bool shadowPass, int& lastMat) {
    if ((int)m == lastMat) return;
    md_flush(d); /* the chunks queued so far use the previous material */
    lastMat = (int)m;
    const ngfx_backend_impl::Progs& P = d->P;
    ngfx_backend_impl::StateCache& C = d->C;
    const bool cache = d->opts & kOptStateCache;
    const SMaterial& mt = S.job->mats[m];
    int ti = mt.tex[0]; GLuint base = (ti >= 0 && ti < (int)S.tex.size()) ? S.tex[ti] : 0;
    if (shadowPass) {
        bind_tex(d, 0, base ? base : d->white);
        if (!cache || !C.alphaSet) { glUniform1f(P.sAlphaMul, 1.f); C.alphaSet = true; }
        return;
    }
    int flags = 0; float bc[4] = {mt.base[0], mt.base[1], mt.base[2], mt.base[3]};
    bind_tex(d, 0, base ? base : d->white);
    if (base) flags |= 1; else if (ti >= 0) bc[0] = bc[1] = bc[2] = 0.5f; /* still streaming: neutral grey */
    if (S.matClass[m] == 1) flags |= 16;
    int nt = mt.tex[1]; if (nt >= 0 && nt < (int)S.tex.size() && S.tex[nt]) { flags |= 2; bind_tex(d, 1, S.tex[nt]); }
    int mr = mt.tex[2]; if (mr >= 0 && mr < (int)S.tex.size() && S.tex[mr]) { flags |= 4; bind_tex(d, 2, S.tex[mr]); }
    int et = mt.tex[3]; if (et >= 0 && et < (int)S.tex.size() && S.tex[et]) { flags |= 8; bind_tex(d, 3, S.tex[et]); }
    float opacity = S.matClass[m] == 2 ? mt.opacity : 1.f;
    if (!cache || !C.matSet) {
        glUniform4fv(P.uBase, 1, bc); glUniform3fv(P.uEmis, 1, mt.emis);
        glUniform2f(P.uMR, mt.rough, mt.metal); glUniform1f(P.uOpacity, opacity); glUniform1i(P.uFlags, flags);
    } else { /* only the values that differ from the ones the program holds (bitwise: -0 and NaN are uploaded) */
        if (memcmp(C.base, bc, sizeof bc)) glUniform4fv(P.uBase, 1, bc);
        if (memcmp(C.emis, mt.emis, sizeof C.emis)) glUniform3fv(P.uEmis, 1, mt.emis);
        if (memcmp(&C.mr[0], &mt.rough, 4) || memcmp(&C.mr[1], &mt.metal, 4)) glUniform2f(P.uMR, mt.rough, mt.metal);
        if (memcmp(&C.opacity, &opacity, 4)) glUniform1f(P.uOpacity, opacity);
        if (C.flags != flags) glUniform1i(P.uFlags, flags);
    }
    memcpy(C.base, bc, sizeof bc); memcpy(C.emis, mt.emis, sizeof C.emis); C.mr[0] = mt.rough; C.mr[1] = mt.metal;
    C.opacity = opacity; C.flags = flags; C.matSet = true;
}

/* kind: 0 a scene draw, 1 a shadow-map draw, 2 a depth-prepass draw (counted in neither) */
static void draw_chunk(ngfx_backend_impl* d, const SChunk& c, int kind) {
    if (kind == 1) d->st.shadow_draws++; else if (kind == 0) { d->st.draws++; d->st.triangles += c.iCount / 3; }
    const void* off = (const void*)((size_t)c.iOff * 4);
    if (!(d->opts & kOptMultiDraw) || !d->hasMultiDraw) {
        glDrawElementsBaseVertex(GL_TRIANGLES, (GLsizei)c.iCount, GL_UNSIGNED_INT, off, (GLint)c.vOff); d->glDraws++;
        return;
    }
    size_t n = d->mdCount.size();
    if (n && d->mdBase[n - 1] == (GLint)c.vOff && (const char*)d->mdOff[n - 1] + (size_t)d->mdCount[n - 1] * 4 == (const char*)off) {
        d->mdCount[n - 1] += (GLsizei)c.iCount; /* the next indices of the same vertex range: one longer draw, same triangles in the same order */
        return;
    }
    d->mdCount.push_back((GLsizei)c.iCount); d->mdOff.push_back(off); d->mdBase.push_back((GLint)c.vOff);
}

/* ------------------------------------------------------------------ GPU pass timers (kOptPassTimers)
 * Timestamps (glQueryCounter: no begin/end pair, so they work inside an app's own GL_TIME_ELAPSED query) at the start of a
 * call and after shadow, sky, opaque (+ prepass, alpha-tested), blended and post. A set is read only once the GPU reports
 * it available (never a stall); a set still in flight leaves that call untimed. One log line every 2 s. */
static void tq_mark(ngfx_backend_impl* d, int k) { if (d->tqCur >= 0) glQueryCounter(d->tq[d->tqCur][k], GL_TIMESTAMP); }
static void tq_begin(ngfx_backend_impl* d) {
    d->tqCur = -1;
    if (!(d->opts & kOptPassTimers)) return;
    if (!d->tqTried) {
        d->tqTried = true;
        d->tqOk = glGenQueries && glQueryCounter && glGetQueryObjectiv && glGetQueryObjectui64v && glDeleteQueries;
        if (d->tqOk) { for (int i = 0; i < kTimerSets; i++) { glGenQueries(kTimerMarks, d->tq[i]); d->tqPend[i] = false; } }
        else nxn_log(NXN_LOG_INFO, "nexgfx: pass timers: no timestamp queries in this GL");
        memset(d->tqSum, 0, sizeof d->tqSum); d->tqT0 = nxn_time_ns(); d->tqF0 = NGFX_APP_FRAMES();
    }
    if (!d->tqOk) return;
    for (int n = 0; n < kTimerSets; n++) { /* collect the finished sets, oldest first */
        int i = (d->tqNext + n) % kTimerSets;
        if (!d->tqPend[i]) continue;
        GLint avail = 0; glGetQueryObjectiv(d->tq[i][kTimerMarks - 1], GL_QUERY_RESULT_AVAILABLE, &avail);
        if (!avail) continue;
        GLuint64 t[kTimerMarks];
        for (int k = 0; k < kTimerMarks; k++) glGetQueryObjectui64v(d->tq[i][k], GL_QUERY_RESULT, &t[k]);
        for (int k = 0; k + 1 < kTimerMarks; k++) d->tqSum[k] += t[k + 1] >= t[k] ? (double)(t[k + 1] - t[k]) / 1e6 : 0.0;
        d->tqN++; if (d->tqShadowDrawn[i]) d->tqShadowN++;
        d->tqPend[i] = false;
    }
    uint64_t now = nxn_time_ns();
    if (now - d->tqT0 >= 2000000000ull && d->tqN) {
        double tot = 0; for (int k = 0; k + 1 < kTimerMarks; k++) tot += d->tqSum[k];
        double n = (double)d->tqN; uint64_t fr = NGFX_APP_FRAMES() - d->tqF0;
        if (tot / n < 0.005) {
            if (!d->tqNoValues) nxn_log(NXN_LOG_INFO, "nexgfx: pass timers: the GPU gives no timestamps here (n/a; emulator?)");
            d->tqNoValues = true;
        } else
            nxn_log(NXN_LOG_INFO, "nexgfx: gpu ms per render (%u timed of %u calls, %llu frames, %.1f s): shadow %.2f (map drawn in %u), sky %.2f, opaque %.2f, blend %.2f, post %.2f, total %.2f",
                    d->tqN, d->tqCalls, (unsigned long long)fr, (now - d->tqT0) / 1e9, d->tqSum[0] / n, d->tqShadowN, d->tqSum[1] / n, d->tqSum[2] / n,
                    d->tqSum[3] / n, d->tqSum[4] / n, tot / n);
        memset(d->tqSum, 0, sizeof d->tqSum); d->tqN = d->tqShadowN = d->tqCalls = 0; d->tqT0 = now; d->tqF0 = NGFX_APP_FRAMES();
    }
    d->tqCalls++;
    int i = d->tqNext;
    if (d->tqPend[i]) return; /* still in flight: this call goes untimed */
    d->tqCur = i; d->tqNext = (i + 1) % kTimerSets; d->tqShadowDrawn[i] = false;
    tq_mark(d, 0);
}
static void tq_end(ngfx_backend_impl* d) { if (d->tqCur >= 0) { tq_mark(d, kTimerMarks - 1); d->tqPend[d->tqCur] = true; d->tqCur = -1; } }

/* ------------------------------------------------------------------ dynamic resolution (kOptDynRes)
 * The scale follows the app's frame time (wall clock between the first ngfx_render calls of two frames that follow each
 * other): above the target by 8 % the scale steps down 0.05, below 80 % of it up 0.05, at most once per 20 frames,
 * between dynMin and 1 (times the view's own render_scale). Needs the app's frame count (NGFX_APP_FRAMES); without it
 * the scale stays 1. */
static float dyn_scale(ngfx_backend_impl* d) {
    if (!(d->opts & kOptDynRes)) return 1.f;
    uint64_t fr = NGFX_APP_FRAMES();
    if (!fr || fr == d->dynFrame) return d->dynScale;
    uint64_t now = nxn_time_ns();
    if (d->dynFrame && fr == d->dynFrame + 1 && d->dynT) {
        float ms = (float)((now - d->dynT) / 1e6);
        d->dynEma = d->dynEma > 0.f ? d->dynEma * 0.85f + ms * 0.15f : ms;
        if (++d->dynN >= 20) {
            d->dynN = 0;
            float old = d->dynScale;
            if (d->dynEma > d->dynTargetMs * 1.08f) d->dynScale = std::max(d->dynMin, d->dynScale - 0.05f);
            else if (d->dynEma < d->dynTargetMs * 0.8f) d->dynScale = std::min(1.f, d->dynScale + 0.05f);
            if (d->dynScale != old && now - d->dynLogT > 5000000000ull) {
                d->dynLogT = now;
                nxn_log(NXN_LOG_INFO, "nexgfx: dynamic resolution %.2f (frame %.1f ms, target %.1f ms)", d->dynScale, d->dynEma, d->dynTargetMs);
            }
        }
    }
    d->dynFrame = fr; d->dynT = now;
    return d->dynScale;
}

/* the per-frame uniforms of a scene program (set again whenever another scene program build takes over) */
struct NgFrameU { M4 vp, lightVP; V3 eye, sunDir, sunCol, skyAmb, groundAmb, fogCol, shCenter; float fog, shadowOn, texel, shR; };
static void set_frame_uniforms(const ngfx_backend_impl::Progs& P, const NgFrameU& f) {
    glUniformMatrix4fv(P.uVP, 1, GL_FALSE, f.vp.m); glUniform3f(P.uCam, f.eye.x, f.eye.y, f.eye.z);
    glUniform3f(P.uSunDir, f.sunDir.x, f.sunDir.y, f.sunDir.z); glUniform3f(P.uSunCol, f.sunCol.x, f.sunCol.y, f.sunCol.z);
    glUniform3f(P.uSkyAmb, f.skyAmb.x, f.skyAmb.y, f.skyAmb.z); glUniform3f(P.uGroundAmb, f.groundAmb.x, f.groundAmb.y, f.groundAmb.z);
    glUniform3f(P.uFogCol, f.fogCol.x, f.fogCol.y, f.fogCol.z); glUniform1f(P.uFog, f.fog);
    glUniformMatrix4fv(P.uLightVP, 1, GL_FALSE, f.lightVP.m); glUniform1f(P.uShadowOn, f.shadowOn); glUniform1f(P.uTexel, f.texel);
    glUniform3f(P.uShadowCenter, f.shCenter.x, f.shCenter.y, f.shCenter.z); glUniform1f(P.uShadowR, f.shR);
}

static void render_scene(ngfx_backend_impl* d, GpuScene* Sp, const ngfx_view& v, int rw, int rh) {
    const ngfx_backend_impl::Progs& P = d->P;
    bool have = Sp && Sp->geomBuilt;
    float radius = have ? Sp->radius : 100.f;
    V3 sunDirV = have ? Sp->sunDir : norm(V3{0.4f, 0.8f, 0.45f}), sunColV = have ? Sp->sunCol : V3{1, 0.96f, 0.88f};
    V3 eye{v.eye[0], v.eye[1], v.eye[2]};
    float fov = v.fov_deg * 3.14159265f / 180.f;
    float aspect = (float)rw / (float)rh;
    V3 fwd{sinf(v.yaw) * cosf(v.pitch), sinf(v.pitch), -cosf(v.yaw) * cosf(v.pitch)};
    M4 proj = m4_perspective(fov, aspect, 0.2f, have ? radius * 2.2f + 50.f : 500.f);
    M4 view = m4_lookat(eye, fwd, {0, 1, 0});
    M4 vp = m4_mul(proj, view);
    Frustum fr; fr.set(vp);

    bool shadowsOn = (v.flags & NGFX_VIEW_SHADOWS) && have;
    M4 lightVP = m4_identity(); float texel = 0.05f; V3 shCenter = eye; const float shR = 48.f;
    const int shSize = d->shadowSize;
    if (shadowsOn) {
        V3 dir = sunDirV; /* direction towards the sun */
        V3 up = fabsf(dir.y) > 0.99f ? V3{1, 0, 0} : V3{0, 1, 0};
        V3 center = eye + V3{fwd.x, 0, fwd.z} * (shR * 0.45f);
        V3 r = norm(cross(up, dir)), u = cross(dir, r);
        float boxR = shR; V3 sc;
        if (d->opts & kOptShadowCacheCoarse) { /* the box on an 8 m grid, grown so the fitted 48 m circle always fits */
            const float G = 8.f; boxR = shR + G * 0.75f;
            texel = 2.f * boxR / (float)shSize;
            float cx = roundf(dot(center, r) / G) * G, cy = roundf(dot(center, u) / G) * G, cz = roundf(dot(center, dir) / G) * G;
            sc = r * cx + u * cy + dir * cz;
            float tx = floorf(dot(center, r) / texel) * texel, ty = floorf(dot(center, u) / texel) * texel;
            shCenter = r * tx + u * ty + dir * dot(center, dir); /* the fade ring follows the camera as before */
        } else {
            texel = 2.f * shR / (float)shSize;
            float cx = floorf(dot(center, r) / texel) * texel, cy = floorf(dot(center, u) / texel) * texel, cz = dot(center, dir);
            sc = r * cx + u * cy + dir * cz; shCenter = sc;
        }
        float depth = std::max(radius, 150.f);
        M4 lv = m4_lookat(sc + dir * depth, dir * -1.f, up);
        M4 lp = m4_ortho(-boxR, boxR, -boxR, boxR, 0.f, depth * 2.f);
        lightVP = m4_mul(lp, lv);
        /* the map already holds this: same light matrix, scene, streamed textures (alpha-tested casters) and map size */
        const bool reuse = (d->opts & (kOptShadowCacheExact | kOptShadowCacheCoarse)) && d->shValid && d->shScene == Sp->handle &&
                           d->shTex_ == Sp->texUploaded && d->shSizeHeld == shSize && !memcmp(d->shVP, lightVP.m, sizeof d->shVP);
        if (!reuse) {
        Frustum lf; lf.set(lightVP);
        if (d->tqCur >= 0) d->tqShadowDrawn[d->tqCur] = true;
        glBindFramebuffer(GL_FRAMEBUFFER, d->shFbo); glViewport(0, 0, shSize, shSize);
        glEnable(GL_DEPTH_TEST); glDepthMask(GL_TRUE); glDisable(GL_BLEND); glDisable(GL_CULL_FACE);
        glClear(GL_DEPTH_BUFFER_BIT);
        glEnable(GL_POLYGON_OFFSET_FILL); glPolygonOffset(1.5f, 3.f);
        glUseProgram(P.shadow); glUniformMatrix4fv(P.sVP, 1, GL_FALSE, lightVP.m);
        glBindVertexArray(Sp->vao);
        for (int pass = 0; pass < 2; pass++) {
            const NgVec<int>& list = pass == 0 ? Sp->opaque : Sp->mask;
            glUniform1i(P.sTest, pass); int last = -1;
            for (int ci : list) {
                const SChunk& c = Sp->job->chunks[ci];
                if (!lf.sees(c.bmin, c.bmax)) continue;
                if (pass == 1) { int ti = Sp->job->mats[c.mat].tex[0]; if (ti < 0 || !Sp->tex[ti]) continue; bind_material(d, *Sp, c.mat, true, last); }
                draw_chunk(d, c, 1);
            }
            md_flush(d); /* depth only: the whole opaque pass is one run */
        }
        glDisable(GL_POLYGON_OFFSET_FILL);
        d->shValid = true; d->shScene = Sp->handle; d->shTex_ = Sp->texUploaded; d->shSizeHeld = shSize; memcpy(d->shVP, lightVP.m, sizeof d->shVP);
        } else { /* the map is kept: the state the shadow pass leaves behind, so what follows sees the same */
            glEnable(GL_DEPTH_TEST); glDepthMask(GL_TRUE); glDisable(GL_BLEND); glDisable(GL_CULL_FACE);
        }
    }
    tq_mark(d, 1);

    glBindFramebuffer(GL_FRAMEBUFFER, d->hdrFbo); glViewport(0, 0, rw, rh);
    glDisable(GL_SCISSOR_TEST); glDepthMask(GL_TRUE); glClearColor(0, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    const V3 zenith{0.16f, 0.30f, 0.62f}, horizon{0.60f, 0.72f, 0.88f};
    V3 sunCol = sunColV * 3.0f, skyAmb{0.34f, 0.43f, 0.58f}, groundAmb{0.20f, 0.18f, 0.16f};
    /* sky */
    V3 right = norm(cross(fwd, V3{0, 1, 0})), upv = cross(right, fwd);
    glDisable(GL_DEPTH_TEST); glUseProgram(P.sky); glBindVertexArray(d->emptyVao);
    glUniform3f(P.kRight, right.x, right.y, right.z); glUniform3f(P.kUp, upv.x, upv.y, upv.z); glUniform3f(P.kFwd, fwd.x, fwd.y, fwd.z);
    float th = tanf(fov * 0.5f); glUniform2f(P.kTan, th * aspect, th);
    glUniform3f(P.kSunDir, sunDirV.x, sunDirV.y, sunDirV.z); glUniform3f(P.kZenith, zenith.x, zenith.y, zenith.z);
    glUniform3f(P.kHorizon, horizon.x, horizon.y, horizon.z); glUniform3f(P.kSunCol, sunCol.x * 0.3f, sunCol.y * 0.3f, sunCol.z * 0.3f);
    glDrawArrays(GL_TRIANGLES, 0, 3);
    tq_mark(d, 2);
    if (!have) { tq_mark(d, 3); tq_mark(d, 4); return; }
    GpuScene& S = *Sp;

    /* scene program builds: opaque chunks (no discard / fast options / invariant for the prepass), the others; 0 = the
     * scene program (every option off, or its build failed) */
    const GLuint progOpq = P.sceneOpq ? P.sceneOpq : P.scene, progOth = P.sceneOth ? P.sceneOth : P.scene;
    const bool prepass = (d->opts & kOptDepthPrepass) && P.depth && P.sceneOpq;
    NgFrameU fu;
    fu.vp = vp; fu.lightVP = lightVP; fu.eye = eye; fu.sunDir = sunDirV; fu.sunCol = sunCol; fu.skyAmb = skyAmb; fu.groundAmb = groundAmb;
    fu.fogCol = horizon; fu.fog = 1.6f / (radius + 60.f); fu.shadowOn = shadowsOn ? 1.f : 0.f; fu.texel = texel; fu.shCenter = shCenter; fu.shR = shR;
    glEnable(GL_DEPTH_TEST); glDepthFunc(GL_LESS); glDisable(GL_CULL_FACE);
    glBindVertexArray(S.vao);
    d->st.chunks_total = (uint32_t)S.job->chunks.size();
    if (prepass) { /* opaque depth only: the shading pass below then runs once per visible opaque pixel */
        glColorMask(GL_FALSE, GL_FALSE, GL_FALSE, GL_FALSE);
        glUseProgram(P.depth); glUniformMatrix4fv(P.dVP, 1, GL_FALSE, vp.m);
        for (int ci : S.opaque) { const SChunk& c = S.job->chunks[ci]; if (fr.sees(c.bmin, c.bmax)) draw_chunk(d, c, 2); }
        md_flush(d);
        glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);
        glDepthFunc(GL_LEQUAL); glDepthMask(GL_FALSE);
    }
    GLuint curProg = progOpq;
    glUseProgram(curProg);
    set_frame_uniforms(P, fu);
    bind_tex(d, 4, d->shTex);
    for (int pass = 0; pass < 2; pass++) { /* opaque, then alpha-tested (material sorted already) */
        const NgVec<int>& list = pass == 0 ? S.opaque : S.mask; int last = -1;
        if (pass == 1) {
            md_flush(d);
            if (prepass) { glDepthFunc(GL_LESS); glDepthMask(GL_TRUE); }
            if (progOth != curProg) { curProg = progOth; glUseProgram(curProg); set_frame_uniforms(P, fu); d->C.matSet = false; }
        }
        for (int ci : list) {
            const SChunk& c = S.job->chunks[ci];
            if (!fr.sees(c.bmin, c.bmax)) continue;
            if (pass == 1) { int ti = S.job->mats[c.mat].tex[0]; if (ti < 0 || !S.tex[ti]) continue; }
            d->st.chunks_seen++; bind_material(d, S, c.mat, false, last); draw_chunk(d, c, 0);
        }
        md_flush(d);
    }
    if (prepass) { glDepthFunc(GL_LESS); glDepthMask(GL_TRUE); }
    tq_mark(d, 3);
    if (!S.blend.empty()) { /* blended: far to near */
        NgVec<NgBlendItem>& bl = d->blendScratch; bl.clear();
        for (int ci : S.blend) {
            const SChunk& c = S.job->chunks[ci];
            if (!fr.sees(c.bmin, c.bmax)) continue;
            V3 m{(c.bmin[0] + c.bmax[0]) * 0.5f - eye.x, (c.bmin[1] + c.bmax[1]) * 0.5f - eye.y, (c.bmin[2] + c.bmax[2]) * 0.5f - eye.z};
            bl.push_back({dot(m, m), ci});
        }
        std::sort(bl.begin(), bl.end(), [](const NgBlendItem& a, const NgBlendItem& b) { return a.d > b.d; });
        glEnable(GL_BLEND); glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA); glDepthMask(GL_FALSE);
        int last = -1;
        if (P.sceneOth && progOth != curProg) { md_flush(d); curProg = progOth; glUseProgram(curProg); set_frame_uniforms(P, fu); d->C.matSet = false; last = -1; }
        for (const NgBlendItem& b : bl) { const SChunk& c = S.job->chunks[b.ci]; d->st.chunks_seen++; bind_material(d, S, c.mat, false, last); draw_chunk(d, c, 0); }
        md_flush(d);
        glDepthMask(GL_TRUE); glDisable(GL_BLEND);
    }
    tq_mark(d, 4);
}

static void render_post(ngfx_backend_impl* d, const ngfx_view& v, int rw, int rh) {
    const ngfx_backend_impl::Progs& P = d->P;
    float exposure = v.exposure > 0.f ? v.exposure : 1.f;
    glDisable(GL_DEPTH_TEST); glDisable(GL_BLEND); glBindVertexArray(d->emptyVao);
    glActiveTexture(GL_TEXTURE0);
    if (v.flags & NGFX_VIEW_FXAA) {
        glBindFramebuffer(GL_FRAMEBUFFER, d->ldrFbo); glViewport(0, 0, rw, rh);
        glUseProgram(P.tone); glUniform1f(P.tExposure, exposure); glBindTexture(GL_TEXTURE_2D, d->hdrTex); glDrawArrays(GL_TRIANGLES, 0, 3);
        glBindFramebuffer(GL_FRAMEBUFFER, v.target_fbo); glViewport(0, 0, (GLsizei)v.width, (GLsizei)v.height);
        glUseProgram(P.fxaa); glUniform2f(P.fInv, 1.f / (float)rw, 1.f / (float)rh); glBindTexture(GL_TEXTURE_2D, d->ldrTex); glDrawArrays(GL_TRIANGLES, 0, 3);
    } else {
        glBindFramebuffer(GL_FRAMEBUFFER, v.target_fbo); glViewport(0, 0, (GLsizei)v.width, (GLsizei)v.height);
        glUseProgram(P.tone); glUniform1f(P.tExposure, exposure); glBindTexture(GL_TEXTURE_2D, d->hdrTex); glDrawArrays(GL_TRIANGLES, 0, 3);
    }
}

static int ngr_render(ngfx_backend_impl* d, ngfx_scene scene, const ngfx_view* v, const ngfx_surface* target, ngfx_frame_stats* stats) {
    if (!d || !v || v->size < offsetof(ngfx_view, flags) || !target || target->size < offsetof(ngfx_surface, flags) || target->kind != NGFX_SURFACE_GL_FBO ||
        !target->width || !target->height || target->width > 16384 || target->height > 16384 || target->handle > 0xffffffffull) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_render: bad argument");
    if (d->shaderStep < shader_steps(d)) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_render: call ngfx_device_prepare until it returns 1 first");
    GpuScene* S = scene ? scene_of(d, scene) : nullptr;
    if (scene && !S) return ngfx_fail(NGFX_ERR_INVALID, "ngfx_render: unknown scene");
    ngfx_view vv; memset(&vv, 0, sizeof vv);
    memcpy(&vv, v, std::min<size_t>(v->size, sizeof vv)); /* an older caller leaves the newer fields at 0 (= defaults) */
    vv.width = target->width; vv.height = target->height; vv.target_fbo = (uint32_t)target->handle; /* the surface decides where */
    float sc = vv.render_scale <= 0.f ? 1.f : std::max(0.25f, std::min(1.f, vv.render_scale));
    if (d->opts & kOptDynRes) sc = std::max(0.25f, sc * dyn_scale(d));
    int rw = std::max(64, (int)((float)vv.width * sc)), rh = std::max(36, (int)((float)vv.height * sc));
    memset(&d->st, 0, sizeof d->st); d->st.size = sizeof d->st;
    targets_ensure(d, rw, rh);
    cache_reset(d); d->glDraws = 0;
    tq_begin(d);
    render_scene(d, S, vv, rw, rh);
    render_post(d, vv, rw, rh);
    tq_end(d);
    d->st.render_width = (uint32_t)rw; d->st.render_height = (uint32_t)rh;
    if (S && S->done && !d->submitLogged && ++d->framesDrawn >= 300) { /* one line per device: what the submit options save */
        d->submitLogged = true;
        nxn_log(NXN_LOG_INFO, "nexgfx: submit: %u chunk draws + %u shadow in %u GL draw calls (state cache %s, multi-draw %s)",
                d->st.draws, d->st.shadow_draws, d->glDraws, (d->opts & kOptStateCache) ? "on" : "off",
                (d->opts & kOptMultiDraw) && d->hasMultiDraw ? "on" : "off");
    }
    if (stats && stats->size >= offsetof(ngfx_frame_stats, draws)) { uint32_t n = std::min<uint32_t>(stats->size, (uint32_t)sizeof d->st); memcpy(stats, &d->st, n); stats->size = n; }
    return NGFX_OK;
}
