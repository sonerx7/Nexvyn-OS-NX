# Port launcher and settings standard

The layout and content standard for the launcher, settings and help screens of a port, an engine front end or any app
that needs data or setup before its main task. It is general: it applies to a strategy game, a shooter, a
document editor and an emulator front end alike. It does not replace
[Ports and launchers](PORT_AND_LAUNCHER.md), which holds the integration, lifecycle and shutdown contracts, nor the
[Controls and touch standard](CONTROLS_AND_TOUCH_STANDARD.md), which holds the input rules. Read both first.

Rules are **MUST** or **SHOULD**, as in the [App quality standard](APP_QUALITY_STANDARD.md). Numbers marked
"starting value" are design guidance for a first layout, not SDK limits; measure on your own app.

## 1. Decide whether you need a launcher

A launcher exists to get the user to the main task. A port that can start at once should open its main workflow
directly and keep settings and data selection reachable inside the app. A launcher earns its place when it must:
select data or a version, choose a profile, or explain missing content.

- A real-time strategy game needs a campaign or version choice, camera controls and the pointer behaviour.
- A shooter needs content, sensitivity and aiming.
- A document or 3D editor needs open and recent documents and view controls.

Show only the choices that matter for the real workflow. An option must change real behaviour, persist, and say when it
takes effect; a control for an API the build does not use is hidden or shown unavailable with the reason.

## 2. Layout

Native ImGui launchers build this with the `nxn_os_*` widgets from `nxn_os_ui.h` (`nxn_os_card_begin`, `nxn_os_text`,
`nxn_os_button`, `nxn_os_switch_row`, `nxn_os_select`, `nxn_os_dropdown`, `nxn_os_segmented_tabs`, `nxn_os_badge`,
`nxn_os_progress_bar`, `nxn_os_kv_row`). Script launchers use `nxui.row`, `nxui.column`, `nxui.card`, `nxui.tabs` and the other NXUI
controls. System-facing launcher chrome follows the OS design tokens; the game inside keeps its own identity.

- **MUST** **Hero.** A tinted card at the top: icon, title, a one-line subtitle, status badges, one large **Play** (or
  Resume, Open) button and a quieter **Exit**. On a wide window the text is on the left and the buttons on the right. On a
  narrow window the buttons stack full width under the text, Play first. Starting values: Play 56 design pixels high
  and at least 200 wide; stack below a 640 design pixel content width.
- **MUST** While required data is missing, the primary button becomes the data-selection action. Never a dead button.
- **MUST** **Cards.** Group related options in a card with its title inside the card (title, then a divider). Do not put a
  section title outside its card. Cards flow into one, two or three columns by the width they receive (starting
  value: 300 design pixels minimum per column), so the same code serves handheld, docked and a resized window.
- **SHOULD** **Tabs.** Overview, Video, Controls, How to play, Files, Logs, using only those that apply. Segmented tabs
  (`nxn_os_segmented_tabs`) when they fit, a dropdown when they do not.
- **SHOULD** **Overview** in two columns. Left, **Quick settings**: a Show FPS switch first (off by default, one line of
  hint), then the few launch choices a player changes every session. Right, **Game folder** or **Document source** with
  Browse and Verify, the path and one coloured result line. Per-file "found" and "missing" rows go in the Files tab, also in
  two columns, not in the overview. A typical overview fits handheld 720p without scrolling.
- **SHOULD** One accent colour (the OS accent), neutral cards, generous padding, short sentence-case labels, a caption
  line instead of a paragraph. Switches for on/off, selects for a choice from a list, buttons only for actions. No borders
  inside cards: use a divider or spacing. Animation is never required to understand a state.
- **SHOULD** Not too dense: one primary action per card, three to five rows before a divider, rare options behind a
  secondary tab or a collapsed section.
- **MUST** Status uses colour plus a word. Touch targets are at least 44 design pixels (see the controls standard).
- **MUST** Size everything from the OS scale and the container width: `NXN_S(px)`, `nxn_os_sp(NXN_OS_SP_*)` and
  `nxn_os_fill(fraction)` in native apps, never a bare pixel literal and never 1280x720. Follow the OS text scale, keep
  text uncut in the longest language (usually German; check Japanese, Korean and Chinese glyphs), and compact the layout
  instead of shrinking every control.
- **MUST** Check the launcher in a narrow window, handheld 720p and docked 1080p.

## 3. Handheld and docked

- **MUST** Docked has no touch screen. The launcher works from the first screen with a controller: focus starts on the
  primary button, D-pad and stick move between cards and tabs, confirm and cancel follow the user's mapping, and nothing
  needs a tap.
- **MUST** Layout reads the window width, not the mode, so both resolutions use the same code. React to
  `NXN_EVENT_RESIZE` and `NXN_EVENT_DOCK` and keep the user's state.
- **MUST** The **How to play** page lists the controller card first while docked and the touch card first in handheld.
  It is generated from the same action table the input code reads: one card per control scheme, one line per action. It
  includes a zoom line only when the port really handles pinch or wheel zoom. Never keep a second hand-written copy.
- **SHOULD** Per-mode performance profile: internal render size, frame cap and scaling for handheld (720p) and docked
  (1080p), chosen from measurements of your engine, not guesses. Show the active profile; "Automatic" must have a defined
  policy and a visible current choice; offer the supported manual choices. Explain which video settings a profile locks
  and why. Record the numbers with their environment (host, emulator, console). Native hooks:
  `nxn_display_resize`, `nxn_display_set_interval`, `nxn_power_perf_hint`.
- **MUST** Say in the UI when a setting needs a restart. Dock, undock, resize and suspend keep the session or document.

## 4. Data and files

- **MUST** Use the system file or folder picker (`nxn_pick`; retained folder access with `nxn_grant_*`; `NXN_CAP_PICKER`).
  Show what was chosen, what is missing or unsupported, and let the user choose again. The user can cancel
  (`NXN_ERR_CANCELLED` is not an error).
- **MUST** Say which versions and files are supported, validate the selection before starting, and explain a missing
  or incompatible file in plain words. Never scan the whole card every frame; verify on Browse and on Verify.
- **MUST** Keep three namespaces apart: files bundled with the package, files the user selected, and the app's own
  saves and settings. Never modify the user's original files. Put patches, translations and mods in an overlay in the
  app's data folder, and make the overlay removable.
- **MUST** Remember the selected data and the profile between sessions. Missing or moved content returns to a usable
  selection screen, not to a crash or a black window.
- **MUST** Do not bundle content you have no right to redistribute. Say where users obtain required data.

## 5. Settings

- **MUST** Group settings by effect: Video, Audio, Controls, Data, Advanced. Keep rarely used options on a secondary tab.
- **MUST** For each setting record its default, allowed range, when it takes effect, where it is stored and how it was
  tested. Explain why a setting is disabled ("needs the Vulkan path", "docked only").
- **MUST** Provide a reset to defaults for settings that affect video, and a way to recover from a setting that produces no picture (a safe
  profile reachable without a picture, or automatic fallback on the next start).
- **SHOULD** Version the stored settings so an update can migrate them. An update never overwrites a saved choice with a new
  default; write a default only when the key is absent.
- **SHOULD** Show FPS is a switch inside the app, off by default. It does not replace the OS performance panel
  (Ctrl+Alt+P, or L+R+ZL+ZR). Scripts can read `sys.fps()`.
- **SHOULD** Input settings follow the [Controls and touch standard](CONTROLS_AND_TOUCH_STANDARD.md): dead zone, sensitivity,
  inversion, rumble where implemented; action-based remapping with conflict and reserved-input notices.

## 6. Loading and errors

- **MUST** Show real loading phases and progress, a cancel or error path, and keep the shell responsive. `loadingHint` in
  `app.json` and `nxn_app_busy` tell the OS about a long, healthy load; they do not replace polling events and
  background I/O.
- **MUST** An error says what failed, what the user can do, and offers Back or retry. Never an endless spinner.
- **MUST** Cancellation is cooperative: stop new work, release capture, drain registered work, then return to the
  launcher or the desktop. See the shutdown order in [Ports and launchers](PORT_AND_LAUNCHER.md).
- **MUST** A status or loading screen is labelled as such and is never counted as proof that the port runs
  ([App quality standard](APP_QUALITY_STANDARD.md) section 6).

## 7. Text and locales

- **MUST** Every visible string, including loading, help, settings and error text, goes through `nxn_tr` / `nxn_tr_format`
  (or `TR` in scripts) and ships in `en tr de es fr ja ko zh`. `nxv_i18n.py --check` proves keys and placeholders, not
  translation quality or layout: read each language on screen.
- **MUST** Record the source and rights of data, translations and patches in the package notes.

## 8. Acceptance

Run these in the packaged build and record each result with its environment (host, emulator, console); list what was not
run as not run. Add the rest of the matrix from [Ports and launchers](PORT_AND_LAUNCHER.md).

| Scenario | What to verify |
|---|---|
| First launch, missing or incompatible data, reselect, cancel | Version check, actionable error, safe return to the launcher or desktop |
| Real main task | Load time, frame time under load, peak memory, audio, graphics |
| Handheld, dock, handheld, and live resize | Resolution, render scale, aspect ratio, pointer mapping, session continuity |
| Controller, touch, keyboard and mouse, remapping | Launcher and real use, input changes, focus loss, stuck input, persistence |
| Suspend and resume, reopen, update over the previous version | Audio and capture cleanup, saves and settings kept |
| Locales | All eight, long strings, CJK layout, visible errors |

Capture the launcher in handheld and docked and review each image yourself
([screenshot review template](SCREENSHOT_REVIEW_TEMPLATE.md)).
