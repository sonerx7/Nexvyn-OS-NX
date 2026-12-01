/* NexGFX native: GLSL (OpenGL 4.3 core). Built one program per ngfx_device_prepare call, behind the app's progress bar. */
#ifndef NEXGFX_SHADERS_H
#define NEXGFX_SHADERS_H

#define GLSL(...) "#version 430 core\n" #__VA_ARGS__

/* ---- scene: metallic-roughness PBR, one sun with a shadow map, hemisphere ambient, alpha test --------------------
 * kSceneFS is the program of NexGFX 1.0, word for word (a recompiled variant of it can differ in the last bit of a pixel).
 * The GPU options build kSceneFSOpt, the same shader with compile-time constants from a prelude (NGFX_SCENE_PRELUDE):
 *   kOpaque    the opaque-class program: no discard at all, so the GPU keeps early depth testing for opaque chunks
 *   kShadow4   4 hardware-PCF taps at half-texel offsets instead of 9 at whole texels (a 2x2-texel bilinear footprint each)
 *   kFastBrdf  GGX with the "mobile" visibility*Fresnel fit D / (4 max(0.1, VdotH^2) (a + 0.5)) * F0 (one division,
 *              no pow) and diffuse without the (1 - F) factor
 * kSceneVSInv is the vertex shader with an invariant gl_Position, for the depth prepass and the opaque pass that tests
 * LEQUAL against it without writing depth (both must compute exactly the same depth). */
#define NGFX_SCENE_PRELUDE(o, s4, fb) "#version 430 core\nconst bool kOpaque = " o "; const bool kShadow4 = " s4 "; const bool kFastBrdf = " fb ";\n"
static const char* kSceneVS = GLSL(
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aNrm;
    layout(location = 2) in vec4 aTan;
    layout(location = 3) in vec2 aUV;
    uniform mat4 uVP;
    out vec3 vW; out vec3 vN; out vec4 vT; out vec2 vUV;
    void main() {
        vW = aPos; vN = aNrm.xyz; vT = vec4(aTan.xyz, aTan.w < 0.0 ? -1.0 : 1.0); vUV = aUV;
        gl_Position = uVP * vec4(aPos, 1.0);
    });

/* the same with an invariant position (depth prepass + the opaque pass after it) */
static const char* kSceneVSInv = GLSL(
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aNrm;
    layout(location = 2) in vec4 aTan;
    layout(location = 3) in vec2 aUV;
    uniform mat4 uVP;
    out vec3 vW; out vec3 vN; out vec4 vT; out vec2 vUV;
    invariant gl_Position;
    void main() {
        vW = aPos; vN = aNrm.xyz; vT = vec4(aTan.xyz, aTan.w < 0.0 ? -1.0 : 1.0); vUV = aUV;
        gl_Position = uVP * vec4(aPos, 1.0);
    });
static const char* kDepthFS = GLSL(void main() {});

/* NexGFX 1.0's scene fragment shader, unchanged: the scene program every default draw uses */
static const char* kSceneFS = GLSL(
    in vec3 vW; in vec3 vN; in vec4 vT; in vec2 vUV;
    out vec4 oColor;
    layout(binding = 0) uniform sampler2D tBase;
    layout(binding = 1) uniform sampler2D tNormal;
    layout(binding = 2) uniform sampler2D tMR;
    layout(binding = 3) uniform sampler2D tEmis;
    layout(binding = 4) uniform sampler2DShadow tShadow;
    uniform vec4 uBase; uniform vec3 uEmis; uniform vec2 uMR; uniform float uOpacity;
    uniform int uFlags; /* 1 base map, 2 normal map, 4 metal-rough map, 8 emissive map, 16 alpha test */
    uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uSunCol;
    uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uFogCol; uniform float uFog;
    uniform mat4 uLightVP; uniform float uShadowOn; uniform float uTexel; uniform vec3 uShadowCenter; uniform float uShadowR;
    const float PI = 3.14159265;
    float shadowAt(vec3 wp, vec3 n, float ndl) {
        if (uShadowOn < 0.5) return 1.0;
        vec3 p = wp + n * (uTexel * 2.5) + uSunDir * (uTexel * 0.8);
        vec4 sc = uLightVP * vec4(p, 1.0);
        vec3 c = sc.xyz * 0.5 + 0.5;
        if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
        float ts = 1.0 / float(textureSize(tShadow, 0).x);
        float s = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
            s += texture(tShadow, vec3(c.xy + vec2(x, y) * ts, c.z - 0.0004));
        s /= 9.0;
        float edge = smoothstep(uShadowR * 0.8, uShadowR, length(wp.xz - uShadowCenter.xz)); /* fade out at the border */
        return mix(s, 1.0, edge);
    }
    void main() {
        vec4 base = uBase;
        if ((uFlags & 1) != 0) base *= texture(tBase, vUV);
        if ((uFlags & 16) != 0 && base.a < 0.5) discard;
        vec3 N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        if ((uFlags & 2) != 0) {
            vec2 nm = texture(tNormal, vUV).rg * 2.0 - 1.0;
            vec3 tn = vec3(nm, sqrt(max(1.0 - dot(nm, nm), 0.0)));
            vec3 T = normalize(vT.xyz - N * dot(vT.xyz, N));
            vec3 B = cross(N, T) * vT.w;
            N = normalize(mat3(T, B, N) * tn);
        }
        float rough = uMR.x, metal = uMR.y;
        if ((uFlags & 4) != 0) { vec3 mr = texture(tMR, vUV).rgb; rough *= mr.g; metal *= mr.b; }
        rough = clamp(rough, 0.05, 1.0);
        vec3 V = normalize(uCam - vW);
        vec3 L = uSunDir;
        float ndl = max(dot(N, L), 0.0), ndv = max(dot(N, V), 1e-4);
        vec3 F0 = mix(vec3(0.04), base.rgb, metal);
        vec3 diffuse = base.rgb * (1.0 - metal);
        vec3 H = normalize(V + L);
        float a = rough * rough, a2 = a * a;
        float ndh = max(dot(N, H), 0.0), vdh = max(dot(V, H), 0.0);
        float dd = ndh * ndh * (a2 - 1.0) + 1.0;
        float D = a2 / (PI * dd * dd);
        float k = (rough + 1.0) * (rough + 1.0) / 8.0;
        float G = (ndl / (ndl * (1.0 - k) + k)) * (ndv / (ndv * (1.0 - k) + k));
        vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
        vec3 spec = D * G * F / max(4.0 * ndl * ndv, 1e-3);
        float sh = ndl > 0.0 ? shadowAt(vW, N, ndl) : 0.0;
        vec3 direct = (diffuse * (1.0 - F) / PI + spec) * uSunCol * ndl * sh;
        /* hemisphere ambient: diffuse from the normal, specular from the reflection vector (IBL-lite) */
        vec3 R = reflect(-V, N);
        vec3 ambD = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);
        vec3 ambS = mix(mix(uGroundAmb, uSkyAmb, R.y * 0.5 + 0.5), (uGroundAmb + uSkyAmb) * 0.5, rough);
        vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022), c1 = vec4(1.0, 0.0425, 1.04, -0.04);
        vec4 r = rough * c0 + c1; float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
        vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
        vec3 ambient = diffuse * ambD + ambS * (F0 * ab.x + ab.y);
        vec3 col = direct + ambient;
        if ((uFlags & 8) != 0) col += uEmis * texture(tEmis, vUV).rgb; else col += uEmis;
        float dist = length(uCam - vW);
        col = mix(col, uFogCol, 1.0 - exp(-(uFog * dist) * (uFog * dist)));
        oColor = vec4(col, ((uFlags & 16) != 0) ? 1.0 : base.a * uOpacity);
    });

/* (after its prelude: the #version line of this string is skipped) */
static const char* kSceneFSOpt = GLSL(
    in vec3 vW; in vec3 vN; in vec4 vT; in vec2 vUV;
    out vec4 oColor;
    layout(binding = 0) uniform sampler2D tBase;
    layout(binding = 1) uniform sampler2D tNormal;
    layout(binding = 2) uniform sampler2D tMR;
    layout(binding = 3) uniform sampler2D tEmis;
    layout(binding = 4) uniform sampler2DShadow tShadow;
    uniform vec4 uBase; uniform vec3 uEmis; uniform vec2 uMR; uniform float uOpacity;
    uniform int uFlags; /* 1 base map, 2 normal map, 4 metal-rough map, 8 emissive map, 16 alpha test */
    uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uSunCol;
    uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uFogCol; uniform float uFog;
    uniform mat4 uLightVP; uniform float uShadowOn; uniform float uTexel; uniform vec3 uShadowCenter; uniform float uShadowR;
    const float PI = 3.14159265;
    float shadowAt(vec3 wp, vec3 n, float ndl) {
        if (uShadowOn < 0.5) return 1.0;
        vec3 p = wp + n * (uTexel * 2.5) + uSunDir * (uTexel * 0.8);
        vec4 sc = uLightVP * vec4(p, 1.0);
        vec3 c = sc.xyz * 0.5 + 0.5;
        if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
        float ts = 1.0 / float(textureSize(tShadow, 0).x);
        float s = 0.0;
        if (kShadow4) {
            for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++)
                s += texture(tShadow, vec3(c.xy + (vec2(x, y) - 0.5) * ts, c.z - 0.0004));
            s *= 0.25;
        } else {
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
                s += texture(tShadow, vec3(c.xy + vec2(x, y) * ts, c.z - 0.0004));
            s /= 9.0;
        }
        float edge = smoothstep(uShadowR * 0.8, uShadowR, length(wp.xz - uShadowCenter.xz)); /* fade out at the border */
        return mix(s, 1.0, edge);
    }
    void main() {
        vec4 base = uBase;
        if ((uFlags & 1) != 0) base *= texture(tBase, vUV);
        if (!kOpaque && (uFlags & 16) != 0 && base.a < 0.5) discard;
        vec3 N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        if ((uFlags & 2) != 0) {
            vec2 nm = texture(tNormal, vUV).rg * 2.0 - 1.0;
            vec3 tn = vec3(nm, sqrt(max(1.0 - dot(nm, nm), 0.0)));
            vec3 T = normalize(vT.xyz - N * dot(vT.xyz, N));
            vec3 B = cross(N, T) * vT.w;
            N = normalize(mat3(T, B, N) * tn);
        }
        float rough = uMR.x, metal = uMR.y;
        if ((uFlags & 4) != 0) { vec3 mr = texture(tMR, vUV).rgb; rough *= mr.g; metal *= mr.b; }
        rough = clamp(rough, 0.05, 1.0);
        vec3 V = normalize(uCam - vW);
        vec3 L = uSunDir;
        float ndl = max(dot(N, L), 0.0), ndv = max(dot(N, V), 1e-4);
        vec3 F0 = mix(vec3(0.04), base.rgb, metal);
        vec3 diffuse = base.rgb * (1.0 - metal);
        vec3 H = normalize(V + L);
        float a = rough * rough, a2 = a * a;
        float ndh = max(dot(N, H), 0.0), vdh = max(dot(V, H), 0.0);
        float dd = ndh * ndh * (a2 - 1.0) + 1.0;
        float D = a2 / (PI * dd * dd);
        float sh = ndl > 0.0 ? shadowAt(vW, N, ndl) : 0.0;
        vec3 direct;
        if (kFastBrdf) {
            vec3 spec = F0 * (D / (4.0 * max(0.1, vdh * vdh) * (a + 0.5)));
            direct = (diffuse / PI + spec) * uSunCol * ndl * sh;
        } else {
            float k = (rough + 1.0) * (rough + 1.0) / 8.0;
            float G = (ndl / (ndl * (1.0 - k) + k)) * (ndv / (ndv * (1.0 - k) + k));
            vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
            vec3 spec = D * G * F / max(4.0 * ndl * ndv, 1e-3);
            direct = (diffuse * (1.0 - F) / PI + spec) * uSunCol * ndl * sh;
        }
        /* hemisphere ambient: diffuse from the normal, specular from the reflection vector (IBL-lite) */
        vec3 R = reflect(-V, N);
        vec3 ambD = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);
        vec3 ambS = mix(mix(uGroundAmb, uSkyAmb, R.y * 0.5 + 0.5), (uGroundAmb + uSkyAmb) * 0.5, rough);
        vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022), c1 = vec4(1.0, 0.0425, 1.04, -0.04);
        vec4 r = rough * c0 + c1; float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
        vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
        vec3 ambient = diffuse * ambD + ambS * (F0 * ab.x + ab.y);
        vec3 col = direct + ambient;
        if ((uFlags & 8) != 0) col += uEmis * texture(tEmis, vUV).rgb; else col += uEmis;
        float dist = length(uCam - vW);
        col = mix(col, uFogCol, 1.0 - exp(-(uFog * dist) * (uFog * dist)));
        oColor = vec4(col, ((uFlags & 16) != 0) ? 1.0 : base.a * uOpacity);
    });

/* ---- shadow depth pass ------------------------------------------------------------------------------------------ */
static const char* kShadowVS = GLSL(
    layout(location = 0) in vec3 aPos;
    layout(location = 3) in vec2 aUV;
    uniform mat4 uVP;
    out vec2 vUV;
    void main() { vUV = aUV; gl_Position = uVP * vec4(aPos, 1.0); });
static const char* kShadowFS = GLSL(
    in vec2 vUV;
    layout(binding = 0) uniform sampler2D tBase;
    uniform int uTest; uniform float uAlphaMul;
    void main() { if (uTest != 0 && texture(tBase, vUV).a * uAlphaMul < 0.5) discard; });

/* ---- fullscreen triangle + sky ---------------------------------------------------------------------------------- */
static const char* kFullVS = GLSL(
    out vec2 vUV;
    void main() {
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        vUV = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    });
static const char* kSkyFS = GLSL(
    in vec2 vUV; out vec4 oColor;
    uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uFwd; uniform vec2 uTan;
    uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunCol;
    void main() {
        vec2 q = vUV * 2.0 - 1.0;
        vec3 d = normalize(uFwd + uRight * (q.x * uTan.x) + uUp * (q.y * uTan.y));
        float h = clamp(d.y, 0.0, 1.0);
        vec3 c = mix(uHorizon, uZenith, pow(h, 0.55));
        if (d.y < 0.0) c = mix(uHorizon, uHorizon * 0.55, clamp(-d.y * 4.0, 0.0, 1.0));
        float s = max(dot(d, uSunDir), 0.0);
        c += uSunCol * (pow(s, 600.0) * 6.0 + pow(s, 12.0) * 0.12);
        oColor = vec4(c, 1.0);
    });

/* ---- tone mapping (ACES fit) + sRGB encode ---------------------------------------------------------------------- */
static const char* kTonemapFS = GLSL(
    in vec2 vUV; out vec4 oColor;
    layout(binding = 0) uniform sampler2D tHdr;
    uniform float uExposure;
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    void main() { oColor = vec4(enc(aces(texture(tHdr, vUV).rgb * uExposure)), 1.0); });

/* ---- FXAA (edge-directed blur, one pass on the tone-mapped image) ------------------------------------------------ */
static const char* kFxaaFS = GLSL(
    in vec2 vUV; out vec4 oColor;
    layout(binding = 0) uniform sampler2D tLdr;
    uniform vec2 uInv;
    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
        vec3 rgbM = texture(tLdr, vUV).rgb;
        vec3 rgbNW = textureOffset(tLdr, vUV, ivec2(-1, 1)).rgb, rgbNE = textureOffset(tLdr, vUV, ivec2(1, 1)).rgb;
        vec3 rgbSW = textureOffset(tLdr, vUV, ivec2(-1, -1)).rgb, rgbSE = textureOffset(tLdr, vUV, ivec2(1, -1)).rgb;
        float lM = luma(rgbM), lNW = luma(rgbNW), lNE = luma(rgbNE), lSW = luma(rgbSW), lSE = luma(rgbSE);
        float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
        vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
        float dirReduce = max((lNW + lNE + lSW + lSE) * 0.25 * (1.0 / 8.0), 1.0 / 128.0);
        float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
        dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * uInv;
        vec3 rgbA = 0.5 * (texture(tLdr, vUV + dir * (1.0 / 3.0 - 0.5)).rgb + texture(tLdr, vUV + dir * (2.0 / 3.0 - 0.5)).rgb);
        vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(tLdr, vUV + dir * -0.5).rgb + texture(tLdr, vUV + dir * 0.5).rgb);
        float lB = luma(rgbB);
        oColor = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, 1.0);
    });
#endif
