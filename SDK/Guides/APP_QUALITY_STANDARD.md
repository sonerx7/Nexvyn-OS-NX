# App quality standard

The bar for any Nexvyn OS app, game or port before it is packaged or submitted. It adds checkable rules to
[Product identity and quality](PRODUCT_QUALITY.md), [Input contract](INPUT_CONTRACT.md),
[Localization contract](LOCALIZATION_CONTRACT.md) and [Ports and launchers](PORT_AND_LAUNCHER.md). It does not replace them.
The detailed how-to for controls and for launcher layout is in the
[Controls and touch standard](CONTROLS_AND_TOUCH_STANDARD.md) and the [Port launcher and settings standard](PORT_LAUNCHER_STANDARD.md). Ports build their screens with the [Port UI kit](PORT_UI_KIT.md), whose UI acceptance checklist reviewers apply.

Each rule is **MUST** (do not ship without it) or **SHOULD** (ship without it only with a reason in the known issues).
Each rule can be checked by running the app, reading a screenshot or reading a file.

## 1. First screen and launcher

- **MUST** The first screen leads to the main task: play, resume, open, or select data. One primary action, visibly the largest.
- **MUST** If required data is missing, the primary action becomes the data-selection action. Never show a dead button.
- **MUST** Use the system file picker for data. Show what was chosen, what is missing or unsupported, and allow choosing again.
- **MUST** Show real loading phases. Provide a cancel or error path. Never show an endless spinner.
- **MUST** Give the first screen a gamepad focus target. Docked mode has no touch screen: the whole first workflow works with a pad.
- **MUST** Status uses colour plus a word. Colour alone is not a status.
- **MUST** Touch targets are at least 44 design pixels.
- **SHOULD** Group options in titled cards. Keep three to five rows per group. Put rare options behind a secondary tab or section.
- **SHOULD** Use one accent colour, neutral cards, short sentence-case labels, switches for on/off, selects for choices, buttons for actions.
- **SHOULD** Keep a typical launcher on one screen at handheld 720p without scrolling.
- **SHOULD** Offer a Show FPS switch (off by default) and reset-to-defaults for settings that affect video.
- **SHOULD** A launcher with settings follows the [Port launcher and settings standard](PORT_LAUNCHER_STANDARD.md): hero with one primary action, titled cards in one to three columns by width, a generated How to play page.

## 2. Controls and gestures: declared and shown

- **MUST** Define actions first (select, cancel, menu, camera, aim, interact), then bind each to gamepad, touch and keyboard/mouse.
- **MUST** `select`, `cancel` and `menu` exist in every mode the app supports.
- **MUST** Never bind HOME, the L+R hold, the minus hold or the top-edge swipe. The OS owns them.
- **MUST** Test each gesture in the running app before you document it. A pinch that sends a wheel event is useless if the app ignores the wheel. Remove any control that does nothing from the help text.
- **MUST** The help screen is generated from the same table the input code reads. Do not keep a second hand-written copy of the controls.
- **MUST** Help shows the pad card first while docked and the touch card first in handheld. Button prompts match the current device.
- **MUST** Clear held buttons and touches on focus loss, system dialogs, controller disconnect and suspend.
- **MUST** Identify fingers by their stable contact `id`, never by array index. Ordinary widgets are single-pointer; only a canvas, map or game control area reads several fingers. A gesture never turns into a click after a cancel.
- **MUST** Every gesture, hold and rapid-tap control has a visible alternative (a button, a menu entry or a pad action). Docked mode has no touch: no action exists only as a gesture.
- **MUST** Choose a cursor mode per screen (direct touch, mouse or controller cursor, virtual stick cursor, relative mouse look) and keep absolute position, relative motion and text input separate.
- **MUST** Follow the OS accessibility settings that the SDK exposes: text scale, bold text, high contrast and theme. Focus is always visible.
- **SHOULD** Offer action-based remapping, conflict notices, and per-action and whole-profile reset. Version the stored settings.
- **SHOULD** Expose dead zone, sensitivity, inversion and rumble where the app implements them.

## 3. Handheld, docked and window changes

- **MUST** Lay out from the window width and the OS size helpers. Never hard-code 1280x720 or pixel positions.
- **MUST** Handheld 720p, docked 1080p, a narrow window and a wide window all show a correct, uncropped, unstretched picture.
- **MUST** On resize or dock change, update the viewport, aspect ratio, pointer mapping and HUD together. Keep the session and unsaved work.
- **MUST** Survive suspend, resume and focus loss without losing progress.
- **SHOULD** Say in the UI when a setting needs a restart.

## 4. Text scale and locales

- **MUST** Ship all eight locales: en, tr, de, es, fr, ja, ko, zh. Include loading, help, settings and error text.
- **MUST** `nxv_i18n.py --check` passes (keys and placeholders). It does not prove translation quality: read each language on screen.
- **MUST** Use the OS text scale. Text stays readable and uncut at the largest scale and in the longest locale (usually German; check ja, ko and zh glyphs too).
- **MUST** No hard-coded visible string outside the dictionaries.
- **SHOULD** Capture at least one screenshot in a CJK locale per release.

## 5. Performance profile and honest frame pacing

- **MUST** Define a handheld profile and a docked profile (internal render size, frame cap, scaling) from measurements, not from guesses.
- **MUST** Show or document the active profile. Offer supported manual choices.
- **MUST** Measure before and after each performance change, same scene and same profile, with the OS performance panel (Ctrl+Alt+P or L+R+ZL+ZR).
- **MUST** Name the environment of every number: host, emulator or console. Emulator frame rates are never quoted as console numbers.
- **MUST** Idle apps stop redrawing. Return false from `update` (scripts) or skip frames in native code when nothing changes.
- **MUST** Keep per-frame work cheap: no file, network or model loading inside `draw`.
- **SHOULD** Record peak memory and the lowest frame rate seen, not only the average.
- **SHOULD** A heavy engine starts from a lower render scale and a 30 fps cap. Raise it only after a measurement.

## 6. Never fake

- **MUST** Never present a stand-in as the real thing: a built-in demo, a generated scene, a test pattern or a pre-rendered picture in place of the app's or game's real output.
- **MUST** A stand-in or status screen shows a visible label that says what it is ("Status: engine not started") and why.
- **MUST** If the real program does not run yet, report it as not reached. Do not count a status, loader, menu or error screen as proof of play.
- **MUST** A feature that is not implemented is hidden or marked unavailable. A control, setting or store claim must do what it says.
- **MUST** Do not claim a result you did not see. Report what ran on the host, in an emulator and on a console as three separate facts.

## 7. Screenshot review, every release

Capture from the packaged build, not from a mock-up. Capture both handheld and docked. Record each run in the [screenshot review template](SCREENSHOT_REVIEW_TEMPLATE.md).

- **MUST** Capture: first screen, data selection or setup, the main task in progress (a real game scene or real app result), settings or controls, and one error or empty state.
- **MUST** Capture a second main-task shot after a few seconds and confirm the picture changed. A frozen frame is a failure.
- **MUST** Open every image yourself. Write for each: what it shows, whether it is the real main task, and any problem. A passing automatic check alone is not a review.
- **MUST** Check each image: correct size and aspect for the mode, no stretched or cut UI, readable text, HUD present in play, no black or garbage regions, prompts match the device, no error dialog, no desktop or other app visible.
- **MUST** If the app closed or crashed, the run fails, even when the screenshots look busy.
- **SHOULD** Keep the screenshots and the written review with the release record.

## 8. Known issues honesty

- **MUST** Keep a known-issues list with a section for each released version. Give each issue its effect, its conditions and a workaround if one exists.
- **MUST** Mark each verified environment: host, emulator, console.
- **MUST** Do not hide a known crash, a missing feature or an untested mode. List untested modes as untested.
- **SHOULD** Link each issue to the version that fixes it when it is fixed.

## 9. Packaging and store listing

- **MUST** Use a stable reverse-domain `id` and a `MAJOR.MINOR.PATCH` `version`. Raise the version for every update: the OS replaces a package of the same id only when the version is higher.
- **MUST** Every update raises the version in `store.json`, `app.json` and the package together, and all three are equal. Check with `python SDK/Tools/nxv/app_version_check.py --store <Store folder>`; it also compares the package with its git HEAD copy and with `catalog.json`.
- **MUST** Set `minSdk` and `targetNative` from the APIs you really use. Never invent a manifest key.
- **MUST** The package passes `nxv check` and installs on a clean system and over the previous version, with user data and saves kept.
- **MUST** Do not ship keys, credentials, personal paths or other people's data in the package, logs or screenshots.
- **MUST** Do not bundle content you have no right to redistribute. Say where users obtain required data.
- **MUST** Store listing: an English name and description at least; three to five real screenshots from the same release, cropped to the app, main task first; no desktop, accounts, notifications or debug overlays.
- **MUST** Store screenshots are taken in handheld mode with the app window in full-screen window mode (maximized to the whole screen), unless the developer asks for something else. `"shotMode": {"docked": true, "window": "normal"}` in `store.json` overrides it per item.
- **MUST** The description states what the app does, what data it needs, and its known limits. No claim the build does not meet.
- **SHOULD** Provide the description in the other supported locales. Keep the icon true to the app, not a placeholder.
- **SHOULD** Keep a changelog entry per version.

## Final check

Before you hand off, state: the approach, the version, the package path, which checks passed, which environment each ran in, and the known issues. Anything not run is listed as not run.
