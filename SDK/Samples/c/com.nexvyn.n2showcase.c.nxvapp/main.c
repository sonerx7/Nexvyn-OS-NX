/* Nexvyn OS N2 — Official 4th Track: devkitA64 GCC AOT Native C/C++
 * App: N2 C CyberDrive (com.nexvyn.n2showcase.c)
 * Features:
 *   - Real OpenGL 3.3 Core 3D Warp-Speed Starfield (220 Stars with perspective streak lines)
 *   - Retro Synthwave Perspective Horizon Grid with animated neon scanlines
 *   - NXUI Native C ABI integration (nxn_nxui_tokens_get, nxn_nxui_begin/end, layout & controls)
 *   - Synthesized Warp Drive audio sweep via nxn_audio_queue
 *   - Ahead-Of-Time compiled ARM64 windowed module (.nxvmod) adhering to Native ABI v1
 */
#include <nexvyn/nexvyn_native.h>
#include <nexvyn/nxn_nxui.h>
#include <glad/glad.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define NUM_STARS 220
#define MAX_VERTS 2048

typedef struct {
    float x, y, z;
    float prevZ;
} Star;

typedef struct {
    float x, y;
    float r, g, b, a;
} Vertex;

static Star g_stars[NUM_STARS];
static Vertex g_verts[MAX_VERTS];
static int g_vertCount = 0;
static float g_warpSpeed = 16.0f;
static int g_warpTrips = 0;
static int g_activeTab = 0;

static const char* kVertShader =
    "#version 330 core\n"
    "layout(location = 0) in vec2 aPos;\n"
    "layout(location = 1) in vec4 aCol;\n"
    "out vec4 vCol;\n"
    "void main() {\n"
    "    gl_Position = vec4(aPos, 0.0, 1.0);\n"
    "    vCol = aCol;\n"
    "}\n";

static const char* kFragShader =
    "#version 330 core\n"
    "in vec4 vCol;\n"
    "out vec4 FragColor;\n"
    "void main() {\n"
    "    FragColor = vCol;\n"
    "}\n";

static GLuint compile_shader(GLenum type, const char* src) {
    GLuint s = glCreateShader(type);
    glShaderSource(s, 1, &src, NULL);
    glCompileShader(s);
    GLint ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char log[512];
        glGetShaderInfoLog(s, sizeof(log), NULL, log);
        nxn_log(NXN_LOG_ERROR, "[CyberDrive] shader error: %s", log);
    }
    return s;
}

static void push_line(float x0, float y0, float x1, float y1, float r, float g, float b, float a) {
    if (g_vertCount + 2 > MAX_VERTS) return;
    g_verts[g_vertCount].x = x0;
    g_verts[g_vertCount].y = y0;
    g_verts[g_vertCount].r = r;
    g_verts[g_vertCount].g = g;
    g_verts[g_vertCount].b = b;
    g_verts[g_vertCount].a = a;
    g_vertCount++;

    g_verts[g_vertCount].x = x1;
    g_verts[g_vertCount].y = y1;
    g_verts[g_vertCount].r = r;
    g_verts[g_vertCount].g = g;
    g_verts[g_vertCount].b = b;
    g_verts[g_vertCount].a = a;
    g_vertCount++;
}

static void play_warp_sfx(nxn_audio* audio, float speed) {
    if (!audio) return;
    static int16_t pcm[48000 / 5 * 2]; /* 0.20s stereo */
    const int frames = 48000 / 5;
    float baseFreq = 220.0f + speed * 14.0f;
    for (int i = 0; i < frames; i++) {
        float progress = (float)i / (float)frames;
        float freq = baseFreq * (1.0f + progress * 0.75f);
        float env = (1.0f - progress);
        int16_t sample = (int16_t)(sinf((float)i * 2.0f * 3.14159265f * freq / 48000.0f) * 8500.0f * env);
        pcm[i * 2] = sample;
        pcm[i * 2 + 1] = sample;
    }
    nxn_audio_queue(audio, pcm, sizeof(pcm));
}

static void init_stars(void) {
    unsigned int seed = 0xC0FFEE42u;
    for (int i = 0; i < NUM_STARS; i++) {
        seed = seed * 1664525u + 1013904223u;
        g_stars[i].x = ((float)(seed % 1600u) - 800.0f);
        seed = seed * 1664525u + 1013904223u;
        g_stars[i].y = ((float)(seed % 1000u) - 500.0f);
        seed = seed * 1664525u + 1013904223u;
        g_stars[i].z = (float)(seed % 850u) + 50.0f;
        g_stars[i].prevZ = g_stars[i].z;
    }
}

static void update_stars(float dt, float speed) {
    float step = speed * (dt * 60.0f);
    if (step < 1.0f) step = speed * 0.5f;
    unsigned int seed = (unsigned int)(nxn_time_ns() & 0xFFFFFFFFu);
    for (int i = 0; i < NUM_STARS; i++) {
        g_stars[i].prevZ = g_stars[i].z;
        g_stars[i].z -= step;
        if (g_stars[i].z <= 12.0f) {
            g_stars[i].z = 900.0f;
            g_stars[i].prevZ = 900.0f;
            seed = seed * 1664525u + 1013904223u;
            g_stars[i].x = ((float)(seed % 1600u) - 800.0f);
            seed = seed * 1664525u + 1013904223u;
            g_stars[i].y = ((float)(seed % 1000u) - 500.0f);
        }
    }
}

static int app_main(int argc, char** argv) {
    (void)argc;
    (void)argv;

    nxn_caps caps = NXN_STRUCT_INIT(nxn_caps);
    nxn_caps_get(&caps);
    nxn_info info = NXN_STRUCT_INIT(nxn_info);
    nxn_info_get(&info);

    nxn_nxui_tokens tokens;
    memset(&tokens, 0, sizeof(tokens));
    tokens.size = sizeof(tokens);
    nxn_nxui_tokens_get(&tokens);

    nxn_log(NXN_LOG_INFO, "[N2 C CyberDrive] devkitA64 GCC AOT Native ABI v%u (%u.%u) initialized",
            caps.abi_gen, caps.version_major, caps.version_minor);

    init_stars();

    nxn_display* disp = NULL;
    if (nxn_display_open(NULL, &disp) != NXN_OK) {
        nxn_request_return(NXN_RETURN_ERROR, 1, "OpenGL display unavailable");
        return 1;
    }
    gladLoadGLLoader((GLADloadproc)nxn_display_proc);

    GLuint prog = glCreateProgram();
    GLuint vs = compile_shader(GL_VERTEX_SHADER, kVertShader);
    GLuint fs = compile_shader(GL_FRAGMENT_SHADER, kFragShader);
    glAttachShader(prog, vs);
    glAttachShader(prog, fs);
    glLinkProgram(prog);
    glDeleteShader(vs);
    glDeleteShader(fs);

    GLuint vao = 0, vbo = 0;
    glGenVertexArrays(1, &vao);
    glGenBuffers(1, &vbo);
    glBindVertexArray(vao);
    glBindBuffer(GL_ARRAY_BUFFER, vbo);
    glBufferData(GL_ARRAY_BUFFER, sizeof(g_verts), NULL, GL_DYNAMIC_DRAW);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, sizeof(Vertex), (void*)0);
    glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(Vertex), (void*)(2 * sizeof(float)));
    glEnableVertexAttribArray(0);
    glEnableVertexAttribArray(1);

    uint32_t sw = 1280, sh = 720;
    nxn_display_size(disp, &sw, &sh);
    glViewport(0, 0, (GLsizei)sw, (GLsizei)sh);

    nxn_audio* audio = NULL;
    if (nxn_audio_open(NULL, &audio) == NXN_OK) {
        nxn_audio_pause(audio, 0);
    }

    uint64_t prevNs = nxn_time_ns();
    float gridPhase = 0.0f;

    while (!nxn_should_quit()) {
        nxn_event ev = NXN_STRUCT_INIT(nxn_event);
        while (nxn_event_poll(&ev) > 0) {
            if (ev.type == NXN_EVENT_RESIZE && nxn_display_resize(disp, ev.width, ev.height) == NXN_OK) {
                nxn_display_size(disp, &sw, &sh);
                glViewport(0, 0, (GLsizei)sw, (GLsizei)sh);
            }
            ev.size = sizeof(ev);
        }

        uint64_t nowNs = nxn_time_ns();
        float dt = (float)((double)(nowNs - prevNs) / 1e9);
        if (dt <= 0.0f || dt > 0.25f) dt = 1.0f / 60.0f;
        prevNs = nowNs;

        nxn_input_state in = NXN_STRUCT_INIT(nxn_input_state);
        nxn_input_poll(&in);

        if ((in.actions_pressed & NXN_ACT_CONFIRM) || (in.pressed & NXN_BTN_A)) {
            g_warpSpeed += 4.0f;
            if (g_warpSpeed > 36.0f) g_warpSpeed = 12.0f;
            g_warpTrips++;
            play_warp_sfx(audio, g_warpSpeed);
        }
        if ((in.actions_pressed & NXN_ACT_CANCEL) || (in.pressed & (NXN_BTN_X | NXN_BTN_R))) {
            g_activeTab = 1 - g_activeTab;
        }
        if (in.pressed & NXN_BTN_PLUS) {
            nxn_request_return(NXN_RETURN_USER, 0, NULL);
        }

        /* Drive NXUI declarative layout tree via C ABI */
        nxn_nxui_begin((float)sw, (float)sh);
        nxn_nxui_column_begin("cyber_root", 12.0f);
        nxn_nxui_label("cyber_title", "N2 C CyberDrive Engine (devkitA64 GCC AOT)", NXN_TYPO_TITLE);
        const char* tabItems[] = {"3D Warp Starfield", "Synthwave Grid & Diagnostics"};
        nxn_nxui_tabs("cyber_tabs", tabItems, 2, &g_activeTab);
        if (nxn_nxui_button("btn_warp", "Engage Warp Drive (+Speed)", NXN_BTN_PRIMARY)) {
            g_warpSpeed += 4.0f;
            if (g_warpSpeed > 36.0f) g_warpSpeed = 12.0f;
            g_warpTrips++;
            play_warp_sfx(audio, g_warpSpeed);
        }
        nxn_nxui_column_end();
        nxn_nxui_end();

        update_stars(dt, g_warpSpeed);
        gridPhase = fmodf(gridPhase + dt * (g_warpSpeed * 0.08f), 1.0f);

        glClearColor(0.04f, 0.05f, 0.10f, 1.0f);
        glClear(GL_COLOR_BUFFER_BIT);

        g_vertCount = 0;

        /* 1. Render 220 3D Warp Stars in NDC [-1, 1] */
        float fov = 0.85f;
        float aspect = (sh > 0) ? ((float)sw / (float)sh) : (16.0f / 9.0f);
        for (int i = 0; i < NUM_STARS; i++) {
            float sx = (g_stars[i].x / g_stars[i].z) * fov / aspect;
            float sy = (g_stars[i].y / g_stars[i].z) * fov;
            float px = (g_stars[i].x / g_stars[i].prevZ) * fov / aspect;
            float py = (g_stars[i].y / g_stars[i].prevZ) * fov;

            float bright = 1.0f - (g_stars[i].z / 950.0f);
            if (bright < 0.15f) bright = 0.15f;
            push_line(px, py, sx, sy, 0.25f * bright, 0.82f * bright, 1.0f * bright, 1.0f);
        }

        /* 2. Render Retro Synthwave Perspective Horizon Grid at bottom [-0.95, -0.15] */
        float horizonY = -0.12f;
        float bottomY = -0.96f;
        for (int i = 0; i < 10; i++) {
            float frac = ((float)i + gridPhase) / 10.0f;
            float gy = horizonY + powf(frac, 1.85f) * (bottomY - horizonY);
            float halfW = 0.25f + frac * 0.72f;
            push_line(-halfW, gy, halfW, gy, 0.85f, 0.20f, 0.95f, 0.85f);
        }
        for (int i = -8; i <= 8; i++) {
            float topX = (float)i * (0.25f / 8.0f);
            float botX = (float)i * (0.97f / 8.0f);
            push_line(topX, horizonY, botX, bottomY, 0.15f, 0.90f, 0.95f, 0.75f);
        }

        glUseProgram(prog);
        glBindVertexArray(vao);
        glBindBuffer(GL_ARRAY_BUFFER, vbo);
        glBufferSubData(GL_ARRAY_BUFFER, 0, (GLsizeiptr)(g_vertCount * sizeof(Vertex)), g_verts);
        glDrawArrays(GL_LINES, 0, g_vertCount);

        nxn_display_swap(disp);
    }

    if (audio) nxn_audio_close(audio);
    glDeleteBuffers(1, &vbo);
    glDeleteVertexArrays(1, &vao);
    glDeleteProgram(prog);
    nxn_display_close(disp);
    return 0;
}

int main(int argc, char** argv) {
    return nxn_run(argc, argv, app_main, NULL);
}
