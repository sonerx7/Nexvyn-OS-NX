# Port UI kit

Concrete rules and code for the screens of a native port: launcher, settings, in-game menu and controls mapping. Use it
with the [Port launcher and settings standard](PORT_LAUNCHER_STANDARD.md) (what a launcher contains) and the
[Controls and touch standard](CONTROLS_AND_TOUCH_STANDARD.md) (what the input rules are). This page is the how: which
calls to use so that a port looks and behaves like part of Nexvyn OS. A port with a hand-drawn, fixed-pixel, pad-only
or English-only interface does not pass review ([UI acceptance](#11-ui-acceptance-checklist)).

Rules are **MUST** or **SHOULD**, as in the [App quality standard](APP_QUALITY_STANDARD.md). Status of the code on this
page: every call exists in the SDK headers and the loop is the one of the app template; the snippets were written for
this guide and were not compiled or run on a console. The overlay snippet (section 5) is unverified in a running port.

## 1. Pick the right UI layer

| Window kind | Draw with | Header |
|---|---|---|
| Native GL or Vulkan window (every port) | Dear ImGui plus the frame layer and `nxn_os_*` widgets | `nxn_os_ui.h`, `nxn_imgui.h`, `nxn_imgui_input.h` |
| Retained tree (script-style apps, tools without their own GL thread) | `nxn_nxui_*` | `nxn_nxui.h` |

**MUST** A native window with its own OpenGL context is never drawn by `nxn_nxui_*`: the tree is built, laid out and
input is routed, but `nxn_nxui_end_ex()` returns `NXN_ERR_UNSUPPORTED` and the shared renderer is not touched. A port
therefore draws its launcher, settings, overlay and mapping screens with `nxn_os_*`. The two layers use the same OS
design tokens, so the result looks the same. Use `nxn_nxui_tokens_get` only to read the tokens in code that has no
ImGui (it carries the 4 / 8 / 12 / 16 / 24 / 32 spacing, the 36 / 44 / 52 control heights and the five type sizes).

**MUST** The game picture keeps the game's own look. Only the system-facing screens (launcher, settings, overlay menu,
mapping, dialogs) use the OS look.

## 2. The frame loop

One loop serves every screen. It reads the OS tokens, scale, fonts and style through the frame layer; the port adds no
fonts and sets no `FontGlobalScale`.

```cpp
#include <glad/glad.h>
#include <nexvyn/nexvyn_native.h>
#include "imgui.h"
#include "imgui_impl_opengl3.h"
#include <nexvyn/nxn_os_ui.h>

static nxn_display* g_disp;
static uint32_t g_w, g_h;
static nxn_ui_tokens g_tok = NXN_STRUCT_INIT(nxn_ui_tokens);
static nxn_input_state g_in = NXN_STRUCT_INIT(nxn_input_state);

static int app_main(int, char**) {
    if (nxn_display_open(NULL, &g_disp) != NXN_OK) return 1;
    gladLoadGLLoader((GLADloadproc)nxn_display_proc);
    nxn_display_size(g_disp, &g_w, &g_h);
    ImGui::CreateContext();
    ImGuiIO& io = ImGui::GetIO();
    io.IniFilename = nullptr;
    nxn_imgui_enable_gamepad(io);              /* D-pad / stick move the focus */
    nxn_ui_tokens_get(&g_tok);
    ImGui_ImplOpenGL3_Init("#version 330 core");
    static nxn_imgui_input_state backend;
    uint64_t last = nxn_time_ns();
    while (!nxn_should_quit()) {
        nxn_event ev = NXN_STRUCT_INIT(nxn_event);
        while (nxn_event_poll(&ev) > 0) {
            nxn_imgui_input_event(ev);
            if (ev.type == NXN_EVENT_RESIZE && nxn_display_resize(g_disp, ev.width, ev.height) == NXN_OK)
                nxn_display_size(g_disp, &g_w, &g_h);
            if (ev.type == NXN_EVENT_THEME) nxn_ui_tokens_get(&g_tok);
            ev = NXN_STRUCT_INIT(nxn_event);
        }
        nxn_input_poll(&g_in);
        uint64_t now = nxn_time_ns();
        nxn_imgui_input(backend, g_in, (float)((now - last) / 1e9));
        last = now;
        nxn_os_frame_begin(&g_tok, (int)g_w, (int)g_h);
        draw_current_screen();                 /* sections 3 to 6 */
        nxn_os_frame_end();
        glViewport(0, 0, (GLsizei)g_w, (GLsizei)g_h);
        ImVec4 bg = nxn_os_clear_color(g_tok);
        glClearColor(bg.x, bg.y, bg.z, 1.f);
        glClear(GL_COLOR_BUFFER_BIT);
        ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());
        nxn_display_swap(g_disp);
    }
    return 0;
}
int main(int argc, char** argv) { return nxn_run(argc, argv, app_main, NULL); }
```

A port that uses `nxn_pi_update` (section 6) already calls `nxn_input_poll` inside it: feed `nxn_imgui_input` from
`pi.pad` and do not poll twice in one frame. A complete working loop is the app template that
`nxv_native new <name> --template app` creates.

## 3. Launcher and game-list screen

**MUST** One hero card with one primary action, then titled cards. While data is missing the primary action is the
file picker. Cards flow into columns by the width they get, so the same code serves handheld, docked and a resized
window. Layout rules and starting values are in the [launcher standard](PORT_LAUNCHER_STANDARD.md).

```cpp
static void draw_launcher(Launcher& L) {
    const nxn_ui_tokens& t = g_tok;

    nxn_os_card_begin("hero", t);
    nxn_os_row_begin();
    nxn_os_text(NXN_OS_TEXT_TITLE, nxn_tr("title"));
    nxn_os_badge(nxn_tr(L.ready ? "status.ready" : "status.no_data"),   /* colour plus a word */
                 L.ready ? t.success : t.error, t);
    nxn_os_row_end();
    nxn_os_text(NXN_OS_TEXT_CAPTION, nxn_tr("subtitle"));
    nxn_os_gap(NXN_OS_SP_M);
    if (L.first_frame) ImGui::SetKeyboardFocusHere();           /* the pad starts on the primary action */
    const char* primary = L.ready ? "action.play" : "action.choose_data";
    if (nxn_os_button(nxn_tr(primary), NXN_OS_BTN_PRIMARY, t,
                      ImVec2(nxn_os_fill(), NXN_S(56)))) {
        if (L.ready) start_game(L); else choose_data(L);
    }
    nxn_os_card_end();

    nxn_os_gap(NXN_OS_SP_M);
    nxn_os_section_label(nxn_tr("games.heading"), t);
    nxn_os_card_begin("games", t);
    for (int i = 0; i < L.count; i++) {                         /* the game list: one row per entry */
        char id[16]; snprintf(id, sizeof id, "g%d", i);
        if (nxn_os_list_row(id, L.games[i].title, L.games[i].subtitle, NULL, i == L.selected, true))
            L.selected = i;
    }
    if (L.count == 0) nxn_os_text(NXN_OS_TEXT_CAPTION, nxn_tr("games.empty"));
    nxn_os_card_end();
}
```

- **MUST** List rows come from `nxn_os_list_row`: it keeps the 44 design pixel touch target and draws the focus ring.
  For a long list keep the row count small per frame (draw visible rows through `ImGuiListClipper`) and never scan the
  card inside the draw call: scan on Browse and on Verify, store the result.
- **MUST** `nxn_os_list_row` returns true on activation by touch, mouse click or the confirm button: the same code
  path serves all three.
- **SHOULD** Tabs (`nxn_os_segmented_tabs`) or a dropdown for Overview, Video, Controls, How to play, Files; a sidebar
  (`nxn_os_sidebar_begin`, `nxn_os_rail_item`) when the window is wide.

## 4. Settings screen

Group by effect, one titled card per group, three to five rows per card, switches for on/off, selects for choices.

```cpp
nxn_os_section_label(nxn_tr("settings.video"), g_tok);
nxn_os_card_begin("video", g_tok);
nxn_os_switch_row(nxn_tr("settings.show_fps"), &S.show_fps);    /* off by default */
static const char* const scales[3] = {"scale.auto", "scale.native", "scale.half"};
const char* shown[3] = {nxn_tr(scales[0]), nxn_tr(scales[1]), nxn_tr(scales[2])};
nxn_os_labeled(nxn_tr("settings.render_scale"), [&] { nxn_os_select("scale", shown, 3, &S.scale, nxn_os_fill()); });
nxn_os_slider_int("volume", &S.volume, 0, 100, nxn_os_fill());
nxn_os_separator(g_tok);
if (nxn_os_button(nxn_tr("settings.reset_video"), NXN_OS_BTN_DEFAULT, g_tok)) S = Settings::defaults();
nxn_os_card_end();
```

- **MUST** Translate the choice labels before you pass them (`nxn_tr`), never the stored value.
- **MUST** A setting that needs a restart says so in a caption line under it. A setting the build cannot honour is
  shown disabled with the reason, never hidden silently.
- **MUST** Save with a temp file plus rename (`nxn_fs_write` into `NXN_DIR_DATA`, one write per change, not per frame).
  Write a default only when the key is absent, so an update never overwrites a choice.
- **MUST** A reset-to-defaults button for every video group, and a way back from a setting that gives no picture (a
  safe profile used automatically on the next start after a failed first frame).
- Destructive confirmations use `nxn_dialog` (section 7), not a hand-drawn box.

## 5. In-game overlay menu

The overlay is the same frame layer drawn on top of the game's last frame. The game pauses while it is open.

```cpp
/* each frame, after the game has rendered into the window */
if (overlay_open) {
    /* NO_WINDOW: the default root window fills and covers the whole picture; the overlay opens its own window */
    nxn_os_frame_begin_ex(&g_tok, (int)g_w, (int)g_h, NXN_OS_FRAME_NO_WINDOW);
    ImGui::SetNextWindowPos(ImVec2(g_w * 0.5f, g_h * 0.5f), ImGuiCond_Always, ImVec2(0.5f, 0.5f));
    ImGui::SetNextWindowSize(ImVec2(nxn_os_s(400), 0.0f));
    ImGui::Begin("##pause", NULL, ImGuiWindowFlags_NoDecoration | ImGuiWindowFlags_NoSavedSettings |
                                      ImGuiWindowFlags_AlwaysAutoResize);
    nxn_os_card_begin("pause", g_tok, nxn_os_fill());
    nxn_os_text(NXN_OS_TEXT_HEADER, nxn_tr("pause.title"));
    nxn_os_separator(g_tok);
    if (nxn_os_button(nxn_tr("pause.resume"), NXN_OS_BTN_PRIMARY, g_tok, ImVec2(nxn_os_fill(), 0))) overlay_open = false;
    if (nxn_os_button(nxn_tr("pause.save_state"), NXN_OS_BTN_DEFAULT, g_tok, ImVec2(nxn_os_fill(), 0))) save_state();
    if (nxn_os_button(nxn_tr("pause.controls"), NXN_OS_BTN_DEFAULT, g_tok, ImVec2(nxn_os_fill(), 0))) screen = SCREEN_MAP;
    if (nxn_os_button(nxn_tr("pause.exit"), NXN_OS_BTN_DESTRUCTIVE, g_tok, ImVec2(nxn_os_fill(), 0))) confirm_exit();
    nxn_os_card_end();
    ImGui::End();
    nxn_os_frame_end();
    ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());
}
```

- **MUST** Open it from one visible, documented control (a pad combination, a touch button, a keyboard key). Never
  HOME, L+R hold, minus hold or the top-edge swipe: the OS owns those.
- **MUST** Pause the game and audio while it is open (`nxn_audio_pause`), clear held buttons and touches when it opens
  and closes, and give focus to **Resume**. B (cancel) closes it.
- **MUST** The game gets no input while the overlay has focus. Route by one flag, not by guessing.
- **SHOULD** Show the current profile (handheld or docked) and the active controller name in a caption.

## 6. Controller, touch and mouse mapping screen

**MUST** Actions come first. One table is read by the input code, drawn by the mapping screen and generated into the
How to play page. Never keep a second hand-written copy.

```cpp
struct Action { const char* key; uint64_t pad; uint32_t hid; uint32_t mouse; };   /* key is an nxn_tr key */
static Action g_actions[] = {
    {"act.select",  NXN_BTN_A, 40, 0},          /* Return */
    {"act.cancel",  NXN_BTN_B, 41, 0},          /* Escape */
    {"act.menu",    NXN_BTN_PLUS, 0, 0},
    {"act.primary", NXN_BTN_ZR, 0, NXN_MOUSE_LEFT},
};

/* capture the next pad button for one action, from the same poll the frame already did */
static void mapping_screen(nxn_pi_ctx& pi, int& waiting) {
    nxn_os_section_label(nxn_tr("map.heading"), g_tok);
    nxn_os_card_begin("map", g_tok);
    for (int i = 0; i < (int)(sizeof g_actions / sizeof g_actions[0]); i++) {
        nxn_os_row_begin();
        nxn_os_text(NXN_OS_TEXT_BODY, nxn_tr(g_actions[i].key));
        nxn_os_align_right(NXN_S(160));
        if (nxn_os_button(waiting == i ? nxn_tr("map.press") : button_name(g_actions[i].pad),
                          NXN_OS_BTN_DEFAULT, g_tok, ImVec2(NXN_S(160), 0))) waiting = i;
        nxn_os_row_end();
    }
    if (waiting >= 0 && pi.pad.pressed) {
        uint64_t b = pi.pad.pressed & (~pi.pad.pressed + 1);          /* lowest pressed bit */
        if (!(b & (NXN_BTN_MINUS))) {                                  /* reserved input is refused */
            g_actions[waiting].pad = b;
            rebind(pi);                                                /* nxn_pi_clear_bindings + nxn_pi_bind */
        }
        waiting = -1;
    }
    nxn_os_separator(g_tok);
    if (nxn_os_button(nxn_tr("map.reset"), NXN_OS_BTN_DEFAULT, g_tok)) reset_mapping();
    nxn_os_card_end();
}
```

- **MUST** Ports that need keyboard and mouse semantics start from `nxn_pi_init(&pi, NXN_PI_PROFILE_*, w, h)` and bind
  with `nxn_pi_bind(&pi, NXN_BTN_*, NXN_PI_BIND_KEY | NXN_PI_BIND_MOUSE_BTN | NXN_PI_BIND_WHEEL |
  NXN_PI_BIND_TOGGLE_OSK, code)`. Read touch gestures, mouse, keyboard and text from the one stream
  `nxn_pi_poll_event` (`NXN_PI_EV_PINCH`, `_TWO_FINGER_TAP`, `_ROTATE`, `_DOUBLE_TAP`, `_TEXT`, `_MOUSE_*`, `_KEY_*`).
- **MUST** The UI confirm and cancel buttons follow the user's OS mapping: test `NXN_ACT_CONFIRM` and `NXN_ACT_CANCEL`
  (or read `nxn_input_action_buttons("confirm", &mask)`), not a fixed A and B.
- **MUST** Show a conflict notice when one button is bound twice, and refuse reserved input (HOME, minus hold, L+R hold).
- **MUST** Touch alternatives: every gesture-only action has a visible button or menu entry. Fingers are tracked by
  `nxn_touch.id`, never by index.
- **SHOULD** Show the pad card first while docked and the touch card first in handheld (`NXN_EVENT_DOCK`, `ev.docked`).

## 7. File picker and dialogs

```cpp
static void choose_data(Launcher& L) {
    nxn_pick_params p = NXN_STRUCT_INIT(nxn_pick_params);
    p.kind = NXN_PICK_OPEN_FILE;                  /* NXN_PICK_FOLDER with NXN_PICK_REMEMBER keeps folder access */
    p.title = nxn_tr("action.choose_data");
    p.extensions = ".rom;.bin";
    char path[512];
    nxn_result r = nxn_pick(&p, path, sizeof path);    /* waits for the user; call it from a worker to keep drawing */
    if (r == NXN_ERR_CANCELLED) return;                /* not an error */
    if (r != NXN_OK) { L.error = "error.pick_failed"; return; }
    verify_selection(L, path);                         /* version check once, show found and missing rows */
}

static bool confirm_overwrite() {
    const char* labels[2] = {nxn_tr("dlg.overwrite"), nxn_tr("dlg.cancel")};
    nxn_dialog_params dp = NXN_STRUCT_INIT(nxn_dialog_params);
    dp.title = nxn_tr("dlg.title"); dp.message = nxn_tr("dlg.save_exists");
    dp.buttons = labels; dp.button_count = 2; dp.danger_button = 0; dp.cancel_button = 1;
    uint32_t picked = 1;
    return nxn_dialog(&dp, &picked) == NXN_OK && picked == 0;
}
```

- **MUST** Check `NXN_CAP_PICKER` and `NXN_CAP_DIALOG` first. Show what was chosen, what is missing or unsupported,
  and let the user choose again. Never modify the user's original files.
- **MUST** The text fields of `nxn_dialog_params` are `nxn_tr` keys or plain text; `nxn_prompt` asks for a name.
  One dialog per app at a time: `NXN_ERR_BUSY` means a second was refused.

## 8. Strings in eight locales

- **MUST** Every visible string is an `nxn_tr` key (`nxn_tr_format` for numbers and names with placeholders) in
  `lang/en.json`, `tr`, `de`, `es`, `fr`, `ja`, `ko`, `zh`. No literal in the draw code. Check `NXN_CAP_TEXT`.
- **MUST** `nxv_i18n.py --check` passes. It proves keys and placeholders, not layout: read every language on screen.
- **MUST** Never build a sentence by joining pieces: word order differs. Use one key with placeholders.

```cpp
char num[16], text[96];
snprintf(num, sizeof num, "%d", L.count);
const char* args[1] = {num};
if (nxn_tr_format("games.count", text, sizeof text, args, 1) == NXN_OK) nxn_os_text(NXN_OS_TEXT_CAPTION, text);
```

- **MUST** Buttons and labels wrap or elide (`nxn_os_text_wrapped`), never overflow a card: German is usually the
  longest, Japanese, Korean and Chinese need their glyphs (the frame layer loads them for the user's language).
  React to `NXN_EVENT_LANGUAGE` by reading `nxn_app_language()` again.
- **SHOULD** A game's own text, file names and titles keep their original script; the frame layer draws them.

## 9. Focus and navigation

- **MUST** Call `nxn_imgui_enable_gamepad(io)` once after `ImGui::CreateContext()`. D-pad and stick move the focus,
  confirm activates it, cancel goes back one level.
- **MUST** Focus is always visible and starts on the primary action (`ImGui::SetKeyboardFocusHere()` on the first
  frame of a screen). Focus never lands on a disabled or invisible item and never gets trapped: every screen has a
  Back or cancel path with the pad alone.
- **MUST** Focus order follows the visual order (left to right, top to bottom); a card that scrolls keeps the focused
  row in view. Returning from a sub-screen puts the focus on the item that opened it.
- **MUST** Docked has no touch screen: the whole first workflow works with a pad.
- In a retained NXUI window the same moves are `nxn_nxui_move_focus(0..3)` (up, down, left, right) and
  `nxn_nxui_activate_focused()`.

## 10. Scaling, docked and safe fullscreen

- **MUST** Size from the scale, never from pixels: `NXN_S(px)` for a pixel count, `nxn_os_sp(NXN_OS_SP_*)` for gaps,
  `nxn_os_fill(fraction)` for widths, `nxn_os_s()` for card widths. 1.0 is the 1280 x 720 layout; docked 1080p and the
  user's interface size scale it. Never hard-code 1280x720 and never use `FontGlobalScale`.
- **MUST** The layout reads the window width, not the mode. On `NXN_EVENT_RESIZE` call `nxn_display_resize`, then read
  `nxn_display_size`; on `NXN_EVENT_DOCK` keep the session. The viewport, aspect ratio, pointer mapping and HUD change
  together. Give the game a letterboxed viewport, never a stretched one.
- **MUST** Safe fullscreen. Declare `"mode": "fullscreen"` for games, or switch with
  `nxn_window_set_mode(NXN_WIN_FULLSCREEN)`. Handle `NXN_EVENT_FOCUS` (lose focus: clear input, pause audio),
  `NXN_EVENT_SUSPEND`, `NXN_EVENT_RESUME` and `NXN_EVENT_QUIT`. The user leaves a fullscreen app with the minus hold:
  do not bind it. The launcher and every error screen are reachable without a picture from the game.
- **MUST** Respect the OS text size: `nxn_os_set_text_zoom` is for the app's own extra zoom; the OS scale and
  accessibility settings are applied by the frame layer.
- **SHOULD** Test at 1280x720 handheld, 1920x1080 docked, a narrow window (under 640 design pixels, buttons stack), and
  a wide window (three card columns).

## 11. UI acceptance checklist

A reviewer applies this to the packaged build and records each answer with the environment (host, emulator, console).
Items not run are listed as not run.

- [ ] A screenshot of each screen: launcher with data, launcher without data, settings (every tab), overlay menu,
      mapping screen, file picker result, an error state, loading. Each image was opened and read by a person
      ([screenshot review template](SCREENSHOT_REVIEW_TEMPLATE.md)).
- [ ] Screenshots for handheld 720p and docked 1080p, plus one narrow window.
- [ ] Focus traversal: starting from a fresh launch, the pad alone reaches every control on every screen in a logical
      order, activates it, and gets back out. The focus ring is visible on every stop.
- [ ] Touch: every touch target is at least 44 design pixels in both directions; a swipe scrolls a list and never
      activates a row; no action exists only as a gesture.
- [ ] Mouse and keyboard: hover and click work, Tab and arrow keys move the focus, text fields accept typing.
- [ ] No clipped, overlapping or cut-off text in any of the eight locales, at the default and the largest OS text
      size. At least one CJK screenshot.
- [ ] Every status uses colour plus a word. Disabled controls say why.
- [ ] Dock, undock and resize keep the session; held input is cleared on focus loss and suspend.
- [ ] Second launch keeps settings; update over an old version keeps settings; fresh install works.
- [ ] No fixed pixel literal and no `FontGlobalScale` in the UI code (`NXN_S`, `nxn_os_sp`, `nxn_os_fill` only).
