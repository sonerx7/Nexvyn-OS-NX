/* Baked scene loader: file formats (.nxsc geometry, .nxtx textures), the worker thread that streams them, and the CPU
 * fallback decoders for block-compressed textures. The worker never touches OpenGL: the main thread uploads what is ready
 * (see main.cpp), a little per frame, so loading never stalls a frame. */
#ifndef NEXGFX_LOADER_H
#define NEXGFX_LOADER_H
#include <nexvyn/nexvyn_native.h>  /* nxn_* (the worker reads files with libc and never touches OpenGL) */
#include <atomic>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <new>
#include <vector>

/* Allocation of the renderer and loader. NGFX_MALLOC / NGFX_FREE default to the app's malloc / free (in a windowed app the
 * host's heap functions, i.e. the app's own heap); Nexvyn OS's backend sets them to the same app-heap functions. */
#ifndef NGFX_MALLOC
#define NGFX_MALLOC malloc
#define NGFX_FREE free
#endif
template <class T> struct NgAlloc {
    using value_type = T;
    NgAlloc() = default;
    template <class U> NgAlloc(const NgAlloc<U>&) {}
    T* allocate(size_t n) { return (T*)NGFX_MALLOC(n * sizeof(T)); }
    void deallocate(T* p, size_t) { NGFX_FREE(p); }
    template <class U> bool operator==(const NgAlloc<U>&) const { return true; }
    template <class U> bool operator!=(const NgAlloc<U>&) const { return false; }
};
template <class T> using NgVec = std::vector<T, NgAlloc<T>>;
template <class T> static inline T* ngfx_new() { void* p = NGFX_MALLOC(sizeof(T)); return p ? new (p) T() : nullptr; }
template <class T> static inline void ngfx_delete(T* p) { if (p) { p->~T(); NGFX_FREE(p); } }
template <class T> static inline T* ngfx_new_array(size_t n) { /* trivially destructible element types only: freed with NGFX_FREE */
    T* p = (T*)NGFX_MALLOC(n * sizeof(T)); if (p) for (size_t i = 0; i < n; i++) new (p + i) T();
    return p;
}

struct SMaterial { float base[4], emis[3], metal, rough, opacity; int32_t tex[4]; };
struct SChunk { uint32_t mat, vOff, vCount, iOff, iCount; float bmin[3], bmax[3]; };
struct SHeader {
    uint32_t nmat, ntex, nchunk, nvert, nidx;
    float bmin[3], bmax[3];
    uint32_t hasCam; float cam[5], fov;
    uint32_t hasSun; float sunDir[3], sunCol[3], sunInt;
};
enum { TF_RGBA8 = 0, TF_BC1 = 1, TF_BC3 = 2, TF_BC5 = 3 };
struct TexInfo { uint32_t fmt, w, h, mips, flags; uint64_t off; uint32_t bytes; };
struct TexSlot { std::atomic<int> state{0}; /* 0 pending, 1 ready, 2 uploaded or failed */ uint8_t* data = nullptr; size_t bytes = 0; };

struct LoadJob {
    char path_sc[512], path_tx[512];
    bool decode;                        /* CPU-decode BC data to RGBA8 (the driver has no S3TC / RGTC) */
    std::atomic<int> cancel{0};
    std::atomic<int> stage{0};          /* 0 reading geometry, 1 geometry ready, 2 all textures read, -1 failed */
    std::atomic<size_t> bytesRead{0}, bytesTotal{0}, pending{0};
    std::atomic<int> texRead{0};
    uint8_t* scBuf = nullptr; size_t scSize = 0; /* the whole .nxsc file; freed by the main thread after upload */
    SHeader hdr{}; NgVec<SMaterial> mats; NgVec<SChunk> chunks; size_t vOffset = 0, iOffset = 0;
    NgVec<TexInfo> tinfo; TexSlot* slots = nullptr;
    char err[160] = {0};
    /* where the time of a load goes (the worker fills these, the worker logs one line when it ends) */
    bool smallReads = false;                      /* diagnostic: no big stdio buffer (ngfx_scene_desc flags bit 0) */
    char* ioBuf[2] = {nullptr, nullptr};          /* big stdio buffers of the two files (the console's default is ~1 KB) */
    uint64_t nsGeomRead = 0, nsValidate = 0, nsTexRead = 0, nsDecode = 0, nsWait = 0, nsTotal = 0, bytesDecoded = 0;
};
static const size_t kIoBuf = 1u << 20;
/* A 1 MB stdio buffer for a file read front to back: one SD card request per MB instead of one per ~1 KB. */
static inline void ngfx_big_buffer(FILE* f, char** slot, bool off) {
    if (off) return;
    *slot = (char*)NGFX_MALLOC(kIoBuf);
    if (*slot && setvbuf(f, *slot, _IOFBF, kIoBuf) != 0) { NGFX_FREE(*slot); *slot = nullptr; }
}

/* ---- CPU decoders (BC1 / BC3 / BC5 to RGBA8), used only when the driver lacks the compressed formats ------------ */
static inline void bc_color_block(const uint8_t* b, uint8_t out[16][4], bool opaque4) {
    uint16_t c0 = (uint16_t)(b[0] | b[1] << 8), c1 = (uint16_t)(b[2] | b[3] << 8);
    uint8_t p[4][4];
    auto expand = [](uint16_t c, uint8_t* o) { o[0] = (uint8_t)(((c >> 11) & 31) * 255 / 31); o[1] = (uint8_t)(((c >> 5) & 63) * 255 / 63); o[2] = (uint8_t)((c & 31) * 255 / 31); o[3] = 255; };
    expand(c0, p[0]); expand(c1, p[1]);
    if (c0 > c1 || opaque4) {
        for (int i = 0; i < 3; i++) { p[2][i] = (uint8_t)((2 * p[0][i] + p[1][i]) / 3); p[3][i] = (uint8_t)((p[0][i] + 2 * p[1][i]) / 3); }
        p[2][3] = p[3][3] = 255;
    } else {
        for (int i = 0; i < 3; i++) { p[2][i] = (uint8_t)((p[0][i] + p[1][i]) / 2); p[3][i] = 0; }
        p[2][3] = 255; p[3][3] = 0;
    }
    uint32_t bits = b[4] | b[5] << 8 | b[6] << 16 | (uint32_t)b[7] << 24;
    for (int i = 0; i < 16; i++) memcpy(out[i], p[(bits >> (2 * i)) & 3], 4);
}
static inline void bc_alpha_block(const uint8_t* b, uint8_t out[16]) { /* BC4 / BC3 alpha / BC5 channel */
    uint8_t a[8]; a[0] = b[0]; a[1] = b[1];
    if (a[0] > a[1]) for (int i = 1; i < 7; i++) a[i + 1] = (uint8_t)(((7 - i) * a[0] + i * a[1]) / 7);
    else { for (int i = 1; i < 5; i++) a[i + 1] = (uint8_t)(((5 - i) * a[0] + i * a[1]) / 5); a[6] = 0; a[7] = 255; }
    uint64_t bits = 0; for (int i = 0; i < 6; i++) bits |= (uint64_t)b[2 + i] << (8 * i);
    for (int i = 0; i < 16; i++) out[i] = a[(bits >> (3 * i)) & 7];
}
/* Decodes one mip level; dst is w * h * 4 bytes. */
static inline void bc_decode(uint32_t fmt, const uint8_t* src, uint32_t w, uint32_t h, uint8_t* dst) {
    uint32_t bw = (w + 3) / 4, bh = (h + 3) / 4, bs = fmt == TF_BC1 ? 8 : 16;
    for (uint32_t by = 0; by < bh; by++)
        for (uint32_t bx = 0; bx < bw; bx++) {
            const uint8_t* b = src + (by * bw + bx) * bs; uint8_t px[16][4]; uint8_t al[16], al2[16];
            if (fmt == TF_BC5) {
                bc_alpha_block(b, al); bc_alpha_block(b + 8, al2);
                for (int i = 0; i < 16; i++) { px[i][0] = al[i]; px[i][1] = al2[i]; px[i][2] = 0; px[i][3] = 255; }
            } else {
                bc_color_block(b + (fmt == TF_BC3 ? 8 : 0), px, fmt == TF_BC3);
                if (fmt == TF_BC3) { bc_alpha_block(b, al); for (int i = 0; i < 16; i++) px[i][3] = al[i]; }
            }
            for (int y = 0; y < 4 && by * 4 + y < h; y++)
                for (int x = 0; x < 4 && bx * 4 + x < w; x++) memcpy(dst + ((by * 4 + y) * w + bx * 4 + x) * 4, px[y * 4 + x], 4);
        }
}
static inline size_t mip_bytes(uint32_t fmt, uint32_t w, uint32_t h) {
    if (fmt == TF_RGBA8) return (size_t)w * h * 4;
    return (size_t)((w + 3) / 4) * ((h + 3) / 4) * (fmt == TF_BC1 ? 8 : 16);
}

static const size_t kMaxPending = 40u << 20; /* the worker waits when this many texture bytes are not uploaded yet */

static void load_worker(void* arg) {
    LoadJob* j = (LoadJob*)arg;
    auto fail = [&](const char* m) { snprintf(j->err, sizeof j->err, "%s", m); j->stage = -1; };
    const uint64_t tw0 = nxn_time_ns();
    FILE* f = fopen(j->path_sc, "rb");
    if (!f) return fail("scene file not found");
    ngfx_big_buffer(f, &j->ioBuf[0], j->smallReads);
    fseek(f, 0, SEEK_END); long sz = ftell(f); fseek(f, 0, SEEK_SET);
    FILE* ft = fopen(j->path_tx, "rb");
    if (!ft) { fclose(f); return fail("texture file not found"); }
    ngfx_big_buffer(ft, &j->ioBuf[1], j->smallReads);
    fseek(ft, 0, SEEK_END); long tsz = ftell(ft); fseek(ft, 0, SEEK_SET);
    j->bytesTotal = (size_t)sz + (size_t)tsz;
    j->scBuf = (uint8_t*)NGFX_MALLOC((size_t)sz); j->scSize = (size_t)sz;
    if (!j->scBuf) { fclose(f); fclose(ft); return fail("out of memory"); }
    for (long done = 0; done < sz;) { /* 1 MB reads: progress, and the thread stays responsive to cancel */
        if (j->cancel) { fclose(f); fclose(ft); return; }
        size_t n = fread(j->scBuf + done, 1, (size_t)(sz - done < (1 << 20) ? sz - done : (1 << 20)), f);
        if (n == 0) { fclose(f); fclose(ft); return fail("short read"); }
        done += (long)n; j->bytesRead += n;
    }
    fclose(f);
    NGFX_FREE(j->ioBuf[0]); j->ioBuf[0] = nullptr;
    const uint64_t tw1 = nxn_time_ns(); j->nsGeomRead = tw1 - tw0;
    const uint8_t* p = j->scBuf;
    if (sz < 12 || memcmp(p, "NXSC", 4)) { fclose(ft); return fail("bad scene file"); }
    p += 8; /* magic, version */
    uint32_t u[5]; memcpy(u, p, 20); p += 20;
    SHeader& h = j->hdr; h.nmat = u[0]; h.ntex = u[1]; h.nchunk = u[2]; h.nvert = u[3]; h.nidx = u[4];
    memcpy(h.bmin, p, 12); p += 12; memcpy(h.bmax, p, 12); p += 12;
    memcpy(&h.hasCam, p, 4); p += 4; memcpy(h.cam, p, 20); p += 20; memcpy(&h.fov, p, 4); p += 4;
    memcpy(&h.hasSun, p, 4); p += 4; memcpy(h.sunDir, p, 12); p += 12; memcpy(h.sunCol, p, 12); p += 12; memcpy(&h.sunInt, p, 4); p += 4;
    /* the file must be exactly what its header says: a damaged file stops here, before anything is copied or uploaded */
    if (h.nchunk == 0 || h.nmat > (1u << 24) || h.ntex > (1u << 20) || h.nchunk > (1u << 24) || h.nvert > (1u << 28) || h.nidx > (1u << 28)) { fclose(ft); return fail("scene file counts are not plausible"); }
    uint64_t want = (uint64_t)(p - j->scBuf) + (uint64_t)h.nmat * sizeof(SMaterial) + (uint64_t)h.nchunk * sizeof(SChunk) + (uint64_t)h.nvert * 28 + (uint64_t)h.nidx * 4;
    if (want != (uint64_t)sz) { fclose(ft); return fail("scene file does not match its header"); }
    j->mats.resize(h.nmat); memcpy(j->mats.data(), p, h.nmat * sizeof(SMaterial)); p += h.nmat * sizeof(SMaterial);
    j->chunks.resize(h.nchunk); memcpy(j->chunks.data(), p, h.nchunk * sizeof(SChunk)); p += h.nchunk * sizeof(SChunk);
    for (const SMaterial& m : j->mats) for (int k = 0; k < 4; k++) if (m.tex[k] < -1 || m.tex[k] >= (int32_t)h.ntex) { fclose(ft); return fail("a material points at a texture that does not exist"); }
    {   /* every chunk inside the vertex / index lists, every index inside its chunk (the GPU would read past the buffer) */
        const uint32_t* idx = (const uint32_t*)(j->scBuf + (size_t)(p - j->scBuf) + (size_t)h.nvert * 28);
        for (const SChunk& c : j->chunks) {
            if (c.mat >= h.nmat || (uint64_t)c.vOff + c.vCount > h.nvert || (uint64_t)c.iOff + c.iCount > h.nidx || c.iCount % 3) { fclose(ft); return fail("a chunk lies outside the scene data"); }
            for (uint32_t i = 0; i < c.iCount; i++) { uint32_t v; memcpy(&v, idx + c.iOff + i, 4); if (v >= c.vCount) { fclose(ft); return fail("an index points outside its chunk"); } }
        }
    }
    j->nsValidate = nxn_time_ns() - tw1;
    j->vOffset = (size_t)(p - j->scBuf); j->iOffset = j->vOffset + (size_t)h.nvert * 28;
    /* texture table */
    char hd[12]; if (fread(hd, 1, 12, ft) != 12 || memcmp(hd, "NXTX", 4)) { fclose(ft); return fail("bad texture file"); }
    uint32_t cnt; memcpy(&cnt, hd + 8, 4);
    if (cnt != h.ntex || cnt > (1u << 20) || 12 + 32 * (uint64_t)cnt > (uint64_t)tsz) { fclose(ft); return fail("texture file does not match the scene"); }
    j->tinfo.resize(cnt); j->slots = ngfx_new_array<TexSlot>(cnt ? cnt : 1);
    if (!j->slots) { fclose(ft); return fail("out of memory"); }
    for (uint32_t i = 0; i < cnt; i++) {
        uint8_t e[32]; if (fread(e, 1, 32, ft) != 32) { fclose(ft); return fail("short texture table"); }
        TexInfo& t = j->tinfo[i]; memcpy(&t.fmt, e, 4); memcpy(&t.w, e + 4, 4); memcpy(&t.h, e + 8, 4); memcpy(&t.mips, e + 12, 4);
        memcpy(&t.flags, e + 16, 4); memcpy(&t.off, e + 20, 8); memcpy(&t.bytes, e + 28, 4);
        if (t.w != 0) { /* the data of a texture must be exactly its mip chain and lie inside the file */
            uint64_t tot = 0; uint32_t mw = t.w, mh = t.h;
            bool okf = t.fmt <= TF_BC5 && t.w <= 16384 && t.h <= 16384 && t.mips >= 1 && t.mips <= 15;
            for (uint32_t m = 0; okf && m < t.mips; m++) { tot += mip_bytes(t.fmt, mw, mh); mw = mw > 1 ? mw / 2 : 1; mh = mh > 1 ? mh / 2 : 1; }
            if (!okf || tot != t.bytes || t.off + t.bytes > (uint64_t)tsz) { fclose(ft); return fail("a texture does not match its table entry"); }
        }
    }
    j->bytesRead += 12 + 32 * (size_t)cnt;
    j->stage = 1; /* geometry and the texture table are ready: the main thread can build the buffers */
    for (uint32_t i = 0; i < cnt; i++) {
        TexInfo& t = j->tinfo[i];
        { const uint64_t tq = nxn_time_ns(); while (j->pending > kMaxPending && !j->cancel) nxn_sleep_ns(2000000); j->nsWait += nxn_time_ns() - tq; }
        if (j->cancel) { fclose(ft); return; }
        if (t.w == 0) { j->slots[i].state = 2; j->texRead++; continue; } /* source was unreadable: factor colour is used */
        uint8_t* raw = (uint8_t*)NGFX_MALLOC(t.bytes);
        if (!raw) { j->slots[i].state = 2; j->texRead++; continue; }
        const uint64_t tr0 = nxn_time_ns();
        fseek(ft, (long)t.off, SEEK_SET);
        size_t got = 0;
        while (got < t.bytes && !j->cancel) {
            size_t n = fread(raw + got, 1, t.bytes - got < (1u << 20) ? t.bytes - got : (1u << 20), ft);
            if (n == 0) break;
            got += n; j->bytesRead += n;
        }
        j->nsTexRead += nxn_time_ns() - tr0;
        if (j->cancel) { NGFX_FREE(raw); fclose(ft); return; }
        if (got != t.bytes) { NGFX_FREE(raw); j->slots[i].state = 2; j->texRead++; continue; }
        if (j->decode && t.fmt != TF_RGBA8) { /* RGBA8 with the same mip chain, decoded here on the worker */
            const uint64_t td0 = nxn_time_ns();
            size_t total = 0; uint32_t w = t.w, hh = t.h;
            for (uint32_t m = 0; m < t.mips; m++) { total += (size_t)w * hh * 4; w = w > 1 ? w / 2 : 1; hh = hh > 1 ? hh / 2 : 1; }
            uint8_t* dec = (uint8_t*)NGFX_MALLOC(total);
            if (dec) {
                const uint8_t* s = raw; uint8_t* d = dec; w = t.w; hh = t.h;
                for (uint32_t m = 0; m < t.mips; m++) {
                    bc_decode(t.fmt, s, w, hh, d);
                    s += mip_bytes(t.fmt, w, hh); d += (size_t)w * hh * 4; w = w > 1 ? w / 2 : 1; hh = hh > 1 ? hh / 2 : 1;
                }
                NGFX_FREE(raw); raw = dec; t.bytes = (uint32_t)total; t.fmt = TF_RGBA8; j->bytesDecoded += total;
            }
            j->nsDecode += nxn_time_ns() - td0;
        }
        j->slots[i].data = raw; j->slots[i].bytes = t.bytes; j->pending += t.bytes; j->slots[i].state = 1; j->texRead++;
    }
    fclose(ft);
    NGFX_FREE(j->ioBuf[0]); NGFX_FREE(j->ioBuf[1]); j->ioBuf[0] = j->ioBuf[1] = nullptr;  /* both files are closed */
    j->nsTotal = nxn_time_ns() - tw0;
    nxn_log(NXN_LOG_INFO, "scene worker: %.0f ms (geometry read %.0f ms for %.1f MB = %.1f MB/s, validate %.0f ms, textures read %.0f ms for %.1f MB = %.1f MB/s, decode %.0f ms, waited for the GPU thread %.0f ms)",
            j->nsTotal / 1e6, j->nsGeomRead / 1e6, j->scSize / 1048576.0, j->nsGeomRead ? j->scSize / 1048576.0 / (j->nsGeomRead / 1e9) : 0.0,
            j->nsValidate / 1e6, j->nsTexRead / 1e6, (double)tsz / 1048576.0, j->nsTexRead ? tsz / 1048576.0 / (j->nsTexRead / 1e9) : 0.0, j->nsDecode / 1e6, j->nsWait / 1e6);
    j->stage = 2;
}
#endif
