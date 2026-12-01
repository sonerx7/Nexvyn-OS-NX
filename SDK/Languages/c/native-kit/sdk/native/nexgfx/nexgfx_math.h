/* Tiny column-major vector / matrix helpers (NexGFX native and its example apps) (OpenGL conventions, right-handed, -Z forward). */
#ifndef NEXGFX_MATH_H
#define NEXGFX_MATH_H
#include <math.h>
#include <string.h>

struct V3 { float x, y, z; };
static inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V3 norm(V3 a) { float l = sqrtf(dot(a, a)); return l > 1e-12f ? a * (1.f / l) : V3{0, 0, 0}; }

struct M4 { float m[16]; }; /* m[col * 4 + row] */
static inline M4 m4_mul(const M4& a, const M4& b) {
    M4 r;
    for (int c = 0; c < 4; c++)
        for (int rI = 0; rI < 4; rI++) {
            float s = 0;
            for (int k = 0; k < 4; k++) s += a.m[k * 4 + rI] * b.m[c * 4 + k];
            r.m[c * 4 + rI] = s;
        }
    return r;
}
static inline M4 m4_identity() { M4 r; memset(&r, 0, sizeof r); r.m[0] = r.m[5] = r.m[10] = r.m[15] = 1; return r; }
static inline M4 m4_perspective(float fovy, float aspect, float n, float f) {
    M4 r; memset(&r, 0, sizeof r);
    float t = 1.f / tanf(fovy * 0.5f);
    r.m[0] = t / aspect; r.m[5] = t; r.m[10] = (f + n) / (n - f); r.m[11] = -1; r.m[14] = 2 * f * n / (n - f);
    return r;
}
static inline M4 m4_ortho(float l, float rr, float b, float t, float n, float f) {
    M4 r = m4_identity();
    r.m[0] = 2 / (rr - l); r.m[5] = 2 / (t - b); r.m[10] = -2 / (f - n);
    r.m[12] = -(rr + l) / (rr - l); r.m[13] = -(t + b) / (t - b); r.m[14] = -(f + n) / (f - n);
    return r;
}
static inline M4 m4_lookat(V3 eye, V3 fwd, V3 up) {
    V3 f = norm(fwd), s = norm(cross(f, up)), u = cross(s, f);
    M4 r = m4_identity();
    r.m[0] = s.x; r.m[4] = s.y; r.m[8] = s.z;
    r.m[1] = u.x; r.m[5] = u.y; r.m[9] = u.z;
    r.m[2] = -f.x; r.m[6] = -f.y; r.m[10] = -f.z;
    r.m[12] = -dot(s, eye); r.m[13] = -dot(u, eye); r.m[14] = dot(f, eye);
    return r;
}

/* Six frustum planes (inward normals, ax + by + cz + d >= 0 is inside) from a view-projection matrix. */
struct Frustum {
    float p[6][4];
    void set(const M4& vp) {
        const float* m = vp.m;
        for (int i = 0; i < 4; i++) {
            p[0][i] = m[i * 4 + 3] + m[i * 4 + 0]; p[1][i] = m[i * 4 + 3] - m[i * 4 + 0];
            p[2][i] = m[i * 4 + 3] + m[i * 4 + 1]; p[3][i] = m[i * 4 + 3] - m[i * 4 + 1];
            p[4][i] = m[i * 4 + 3] + m[i * 4 + 2]; p[5][i] = m[i * 4 + 3] - m[i * 4 + 2];
        }
    }
    bool sees(const float* bmin, const float* bmax) const {
        for (int i = 0; i < 6; i++) {
            float x = p[i][0] >= 0 ? bmax[0] : bmin[0], y = p[i][1] >= 0 ? bmax[1] : bmin[1], z = p[i][2] >= 0 ? bmax[2] : bmin[2];
            if (p[i][0] * x + p[i][1] * y + p[i][2] * z + p[i][3] < 0) return false;
        }
        return true;
    }
};
#endif
