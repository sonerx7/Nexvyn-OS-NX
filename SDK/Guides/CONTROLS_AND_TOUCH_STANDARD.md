# Controls and touch standard

How every app, game and port reads input and presents controls: controller, touch, multitouch gestures,
keyboard and mouse, handheld and docked. It tells you which SDK call to use for each rule. It adds no API and
does not repeat the details of the [Input contract](INPUT_CONTRACT.md) (capture, cancellation, scroll ownership,
lifecycle) or the table of calls per runtime in [Input and play modes](INPUT_AND_PLAY_MODES.md). Read those for
the exact behaviour; this page is the checklist you build and review against.

Rules are **MUST** (do not ship without it) or **SHOULD** (ship without it only with a reason in the known
issues), as in the [App quality standard](APP_QUALITY_STANDARD.md). Anything that has only run on the host or in an
emulator is not a device result: record the three environments separately.

## 1. Start from actions, not devices

- **MUST** List the actions first (select, cancel, menu, move, aim, camera, interact, plus the app's own). Then bind each
  one to the controller, to touch and to keyboard/mouse. One action table feeds the input code, the help screen and
  the settings screen.
- **MUST** `select`, `cancel` and `menu` work in every input mode the app offers.
- **MUST** Take confirm and cancel from the user's own button mapping, never from a fixed physical button:
  - Native: `NXN_ACT_CONFIRM` / `NXN_ACT_CANCEL` in `nxn_input_state.actions` and `.actions_pressed`
    (`nxn_input_poll`), or the physical mask of any mapped function from
    `nxn_input_action_buttons(name, &mask)` (names such as `"select"`, `"back"`, `"context"`, `"nav_up"`,
    `"nav_down"`, `"nav_left"`, `"nav_right"`; needs `NXN_CAP_INPUT_ACTIONS`, returns `NXN_ERR_NOT_FOUND` for an
    unknown name). Read the mask when you need it; do not cache it for a session.
  - Native, non-consuming per-frame queries: `nxn_input_action_down(name)` and `nxn_input_action_pressed(name)`
    (declared in `nxn_app_api.h`). They are not an event queue. A loop that needs every edge uses `nxn_input_poll`.
  - Scripts: `input.action(name)`; C scripts: `input_action(name)`.
- **MUST** Never bind what the OS owns: HOME, the L+R hold, the minus hold (leaves full screen) and the top-edge swipe.
  A short press of minus still reaches the app, so do not use a held minus for anything.
- **SHOULD** Keep `held`, `pressed` and `released` separate in your own table. A held key must not repeat an action
  that is meant to fire once.

## 2. Controller

- **MUST** The whole first workflow works with a controller alone. Every action reachable by touch is reachable on the pad.
- **MUST** Do not assume a pad exists. The console can be docked with no controller, or handheld with the
  controllers attached. Do not assume two sticks either: a single detached controller held sideways has one stick.
  Keep the core of a game on one stick and four buttons and put the rest in menus.
- **MUST** One owner reads the controller. Call `nxn_input_poll` once per frame on one thread, and do not also poll
  SDL joystick or game-controller state in the same app. `nxn_pi_update` (section 6) calls `nxn_input_poll` itself, so
  an app that uses it does not call `nxn_input_poll` again.
- **SHOULD** Several controllers: `nxn_input_pad_count()` and `nxn_input_pad_poll(pad, &state)` (pad 0 to 7,
  needs `NXN_CAP_INPUT_ROUTER`). When `nxn_input_pad_poll` returns `NXN_ERR_NOT_FOUND`, end that controller's held
  actions and captures. Scripts: `input.padCount()`, `input.padDown(pad, button)`.
- **SHOULD** Sticks: apply a dead zone and one response curve for every consumer, and offer sensitivity and axis
  inversion where the app has an aiming or camera stick. `nxn_input_pad_sticks(pad, &sticks)` gives raw values with no
  dead zone, for apps that apply their own.
- **SHOULD** Rumble and motion are optional extras, never the only feedback: `nxn_rumble(strength, ms)` or
  `nxn_rumble_pad(pad, &params)` (`NXN_CAP_RUMBLE`, only while the window has focus), `sys.vibrate(strength, ms)` in
  scripts, `nxn_input_pad_motion(pad, &motion)` and `input.motion()`. Offer a switch to turn each off.
- **SHOULD** Show button glyphs that match the pad the user is holding and the user's mapping; show tap hints when
  `input.touch()` is true and the last input was a finger.

## 3. Handheld and docked

- **MUST** Docked has no touch screen. Nothing may need a tap: no "tap to start", no touch-only close or back button.
- **MUST** Handheld normally uses 1280x720 and docked defaults to 1920x1080. Do not infer the mode from the
  resolution, and never hard-code either size. Lay out from the window or surface size. See
  [Input and play modes](INPUT_AND_PLAY_MODES.md) section 1 for the safe-margin and resize rules.
- **MUST** React to the change as it happens: `NXN_EVENT_RESIZE` (`width`, `height`, `docked`) and, with
  `NXN_CAP_POWER_EVENTS`, `NXN_EVENT_DOCK` (`docked` 1 or 0). Update the viewport, pointer mapping and HUD together
  (`nxn_display_resize`), keep the session, and cancel gestures that were in progress. Scripts have no dock event:
  read `gfx.size()` each frame.
- **MUST** Map touch and mouse positions through the visible viewport. `nxn_touch` and `nxn_mouse` positions are
  surface pixels, not engine pixels, when the picture is letterboxed or scaled.
- **SHOULD** Keep important controls inside a 5 percent margin on a TV.

## 4. Touch targets and on-screen controls

- **MUST** Touch targets are at least 44 design pixels. The OS controls follow this
  (`NXN_OS_TOUCH_MIN` in `nxn_os_ui.h`; `control_regular` is 44 and `control_large` 52 in `nxn_nxui_tokens`). Size your own
  controls in design pixels multiplied by the UI scale (`NXN_S(px)` in native ImGui apps; `ui_scale` in
  `nxn_ui_tokens`), so the 44 stays 44 at the user's interface size.
- **MUST** Keep a gap of at least one spacing step between neighbouring targets so a thumb does not hit two.
- **MUST** No hover-only actions. A drag and a tap must not need two different buttons.
- **MUST** Activate on release inside the target. A drag that turns into a scroll cancels the pending click, and a
  cancelled gesture (focus loss, suspend, a second finger joining) never becomes a click.
- **MUST** Do not place controls under the top edge, where a swipe shows the **Exit full screen** button.
- **SHOULD** On-screen game controls (virtual stick, buttons) are a user setting, not a permission. Place them
  within thumb reach in the lower corners, let the user move or resize them where practical, and show them only
  while the last input was touch. A virtual stick tracks the contact `id` it started on and ignores other fingers.
  Turning the option off cancels the active contacts and selects the primary-pointer fallback.
- **SHOULD** Use one finger as the pointer for ordinary controls; reserve two-finger gestures for a canvas, map or
  document, and give every gesture a visible alternative (a button or menu entry) for users who cannot perform it.

## 5. Multitouch and gestures

Ordinary widgets are single-pointer. Only a game canvas, map or document reads several fingers.

- **MUST** Identify a finger by its `id`, never by its array index. Native: `nxn_input_state.touch_count` after
  `nxn_input_poll`, then `nxn_input_touch(i, &touch)` for each `i`, with `NXN_STRUCT_INIT(nxn_touch)` and a check of
  every return value (up to 16 fingers; the first finger is id 0; needs `"minNative": "1.1"` or later in `app.json`).
  Scripts (SDK 1.16, `"minSdk": "1.16"`; Lua, JavaScript, Python `"python3"`): `input.touches()` and `e.touches`, each
  finger `{id, x, y, phase}`. There is no `multitouch` manifest flag.
- **MUST** Keep a small bounded map of previous contacts by `id`. An `id` that disappears is a release. Clear every
  capture on focus loss, suspend, close and input reset. Do not synthesize a click after a pinch.
- **MUST** Declare gesture ownership. Two fingers that start on two separate game controls drive two controls. Two
  fingers that start on a canvas drive pinch, rotate or pan. A second contact must not steal a slider or text edit
  that another finger holds.
- **MUST** Reset the baseline (distance, angle, centre) when either participating `id` changes, and when a third
  finger joins.
- **MUST** Test each gesture in the running app before you document it. A pinch that only sends a wheel event does nothing
  if the app ignores the wheel.

Gestures you can offer and the calls behind them:

| Gesture | Typical action | Script event | Native |
|---|---|---|---|
| Tap | select | `"mousedown"` / `"mouseup"` with `e.touch` | `nxn_input_touch`, or `NXN_PI_EV_MOUSE_DOWN` / `UP` |
| Double tap | zoom to fit, reset | two taps in your own timer | `NXN_PI_EV_DOUBLE_TAP` |
| Long press | context / secondary action | your own timer | `long_press_right` in `nxn_pi_ctx` sends a secondary click |
| One-finger drag | scroll, move, box select | `"mousemove"`, or `"scroll"` | `nxn_input_touch` positions |
| Two-finger pan | scroll or move the camera | `"scroll"` | `NXN_PI_EV_MOUSE_WHEEL` with `wheel_x` and `wheel_y` |
| Pinch | zoom | `"pinch"` with `e.scale` | `NXN_PI_EV_PINCH` (`pinch_delta`), wheel notches or Ctrl plus `=` / `-` by `pinch_mode` |
| Two-finger rotate | rotate a view or object | `"rotate"` with `e.angle` | `NXN_PI_EV_ROTATE` (`angle_delta`, `angle_total`, radians, positive clockwise) |
| Two-finger tap | cancel or secondary click | none | `NXN_PI_EV_TWO_FINGER_TAP` (also a right click) |

Apply pinch and rotate only to a canvas or document that supports them. A control that exists only as a gesture
needs a reachable alternative on the pad and in the menu.

Scrolling: a drag becomes a scroll after a small movement threshold, the deepest eligible nested pane owns it, a new
touch stops a fling without activating the row under it, and a mostly vertical or horizontal drag locks to one
axis. The shared helpers do this for you (`nxn_scroll_physics.h`, `nxn_os_ui.h` frame layer, script `ui.beginScroll`);
do not write a second fling model. See the [Input contract](INPUT_CONTRACT.md).

## 6. The port input helper

`nxn_port_input.h` (header only) is a ready recogniser for ports that expect mouse and keyboard. `nxn_pi_init(&ctx, profile,
view_w, view_h)`, then once per frame `nxn_pi_update(&ctx, dt_sec)` and `while (nxn_pi_poll_event(&ctx, &ev))`. One queue
combines the USB keyboard, typed text, the mouse, touch gestures and controller bindings. Profiles:

| Profile | Controller behaviour |
|---|---|
| `NXN_PI_PROFILE_GAMEPAD` | no extra bindings; gestures only |
| `NXN_PI_PROFILE_RTS` | left stick moves a cursor, ZR and A click, ZL right-click, L and R zoom, D-pad arrow keys |
| `NXN_PI_PROFILE_CRPG` | left stick moves a cursor, ZR and A click, ZL and X right-click |
| `NXN_PI_PROFILE_FPS` | left stick sends W, A, S, D, right stick sends relative mouse motion, ZR and ZL click |

- **MUST** Change bindings with `nxn_pi_clear_bindings` and `nxn_pi_bind`, not by editing the table in a copy of the header.
  Tunables are fields of `nxn_pi_ctx`: `cursor_speed`, `deadzone`, `long_press_right`, `two_finger_gestures`, `pinch_mode`,
  `rotate_deadzone` (radians) and `double_tap_ms` / `double_tap_dist`.
- **MUST** Set `view_w` and `view_h` to the real surface size, and update them when the surface changes.
- **MUST** The helper has no cancel call. On focus loss, suspend or close, call `nxn_pi_init` again to drop gesture and
  long-press state, and release any key or button your own code still believes is held (the FPS profile sends
  key-down for W, A, S, D and its matching key-up only when the stick leaves that direction).
- The helper reads the first two contacts of the list for a gesture and restarts the gesture when either `id` changes. It is a
  starting point: a game that needs three-finger or per-control multitouch reads `nxn_input_touch` itself.

## 7. Cursor and pointer modes

Pick one mode per screen, show which one is active, and keep each mode's input separate from the others.

| Mode | Use | Calls |
|---|---|---|
| Direct touch | the finger is the pointer; menus, maps, editors | `nxn_input_touch`; script pointer events with `e.touch` |
| Mouse and controller cursor | the OS cursor over the window as a mouse | `nxn_input_mouse(&mouse)` once per frame. The first call stops the pointer from also counting as touch 0 |
| Virtual cursor from a stick | ports that expect a mouse | `NXN_PI_PROFILE_RTS` or `NXN_PI_PROFILE_CRPG`; keep the cursor inside the surface |
| Relative mouse (camera look) | first-person view | `nxn_input_relative_mouse(1)` then `nxn_input_mouse_delta(&dx, &dy)`; scripts `input.relativeMouse(true)` and `input.mouseDelta()` |

- **MUST** Relative mouse needs the window focus and ends with it. It can be refused (`NXN_ERR_DENIED`; scripts get
  `false`) when the user turned "Relative mouse" off in Settings. Handle the refusal with a stick or touch look, and give
  the cursor back (`nxn_input_relative_mouse(0)`) in menus, dialogs and on pause.
- **MUST** Keep absolute pointer position, relative motion, virtual axes and typed text separate. Keep text composition
  separate from gameplay shortcuts, and do not require a physical keyboard for pause, settings or content selection.
- **SHOULD** Typed text: tell the OS when a text field is active with `nxn_input_text_request(1)` and `(0)` when it
  stops, read `nxn_input_text` and `nxn_input_key_poll`. The ImGui backend does it for you.

## 8. Focus navigation

- **MUST** Every control can be reached and activated without touch, and the focus is always visible. Focus returns to a
  sensible control after a dialog closes, and scrolls into view.
- Native ImGui apps: `nxn_imgui_input` turns on keyboard and gamepad navigation for you and maps confirm, cancel, D-pad,
  shoulder buttons and the left stick to ImGui navigation. A game that draws its own menus without that backend calls
  `nxn_imgui_enable_gamepad(io)` once after `ImGui::CreateContext()`.
- NXUI: `nxn_nxui_move_focus(direction)` (0 up, 1 down, 2 left, 3 right) and `nxn_nxui_activate_focused()`; scripts
  `nxui.moveFocus(dir)` and `nxui.activateFocused()`. Not to be confused with `nxn_nav.h`, which is 3D pathfinding.
  NXUI never paints in a native OpenGL window (`nxn_nxui_end_ex` returns `NXN_ERR_UNSUPPORTED`); there use ImGui with
  `nxn_os_ui.h`.
- **MUST** Wire the native ImGui feed in this order: forward each lifecycle event with `nxn_imgui_input_event`, poll
  `nxn_input_poll`, call `nxn_imgui_input(state, in, dt)`, then `nxn_os_frame_begin`. Never feed a second backend.
- **SHOULD** Right stick scrolls the focused or hovered pane; left stick and D-pad move focus.

## 9. Keyboard and mouse

- **MUST** Tab and Shift+Tab move focus, arrows adjust sliders and lists, Escape cancels, Enter confirms, and
  text is UTF-8. A physical keyboard is optional, never required.
- **SHOULD** Mouse wheel scrolls the pane under the pointer, and a click drag that leaves a slider keeps its capture.
- Native key state: `nxn_input_key_held(usage)` for a held key (USB HID usage ids), `nxn_input_key_poll` for the ordered
  event queue (drain until it returns 0, it is 64 deep), `NXN_MOD_*` for modifiers.

## 10. Lifecycle, remapping and settings

- **MUST** Clear held buttons, keys, touches and captures on focus loss, system dialogs, controller disconnect, suspend
  and close. Handle `NXN_EVENT_FOCUS`, `NXN_EVENT_SUSPEND`, `NXN_EVENT_RESUME` and `NXN_EVENT_QUIT`; scripts
  `app.focus(false)`, `app.suspend()`, `app.resume()` and `app.close()`. A release that follows a cancellation is not a click.
- **MUST** Generate the help screen from the same table the input code reads. Show the pad card first while docked and
  the touch card first in handheld. Remove a control that does nothing from the help text.
- **SHOULD** Action-based remapping with a conflict notice, per-action and whole-profile reset, and a version number in the
  stored settings so an update can migrate them. Mark the OS-reserved inputs as not bindable.
- **SHOULD** Persist the input mode, the multitouch option and sensitivity values; an update never overwrites a saved choice
  with a new default.

## 11. Accessibility

- **MUST** Follow the OS text scale and bold text: `nxn_ui_tokens.text_scale` and `.bold_text`, scripts
  `ui.tokens().textScale` and `.boldText`. Text stays readable and uncut at the largest scale and in the longest
  language.
- **MUST** Respect high contrast and the theme: read `nxn_ui_tokens.high_contrast` and `.dark`, and read the tokens
  again on `NXN_EVENT_THEME` (apps with `"minNative": "1.1"`; older apps compare `nxn_ui_tokens.revision` once a
  frame). Games keep their own look but keep text contrast and a visible focus indicator.
- **MUST** Status is colour plus a word or shape, never colour alone.
- **MUST** No interaction depends on timing alone, on one finger count, or on one device. Offer a visible alternative to every
  gesture, hold and rapid-tap control.
- **SHOULD** Offer a hold-to-tap toggle or a longer hold time for any action that needs a hold, a one-handed layout where
  the game allows it, and a switch for rumble, screen shake and flashing effects.
- **SHOULD** Check the app with the user's own settings turned up: largest text, high contrast, bold text.
- Not verified on a device: the standard describes what the SDK exposes; how a setting feels on hardware needs a
  device test.

## 12. Test it

Run each of these in the running app and record the environment (host, emulator, console):

1. Touch only (handheld) and controller only (docked, touch untouched) through the first workflow and a full session.
2. Detached controllers, and one detached controller where the app claims to support it.
3. Dock and undock while running; resize from wide to compact and back with a gesture in progress.
4. Two fingers on two controls at once; pinch and rotate on the canvas; lift fingers in either order; a third finger joining.
5. Focus loss, suspend and close with a button, key and finger held. No stuck movement, no duplicate click, no callback
   into a closed app.
6. Controller disconnect and reconnect; switching between touch, pad and keyboard without losing state.
7. Largest text scale, high contrast, the longest language, and a CJK language.
8. Help text matches what the controls really do.

The autorun test command `finger <n> down|move|up <x> <y>` injects several fingers (two ids make pinch, rotate and
two-finger pan). A scripted gesture or a screenshot does not establish physical multitouch or controller coverage; a
device run does.
