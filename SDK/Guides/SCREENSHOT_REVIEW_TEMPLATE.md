# Screenshot review template

Copy this file into the release record for each run, one copy per mode (handheld and docked). It fills in section 7
of the [App quality standard](APP_QUALITY_STANDARD.md). Capture from the packaged build, never from a mock-up.
Replace every `<...>` placeholder. Leave a row PENDING until you have opened that image yourself.

A passing automatic check (size, aspect, "the picture changed") is not a review. You must look at each image.

---

# Run review: `<app id and version>`, `<handheld | docked>`

Run id: `<run id>`
Build: `<package file name and version>`
Environment: `<host | emulator | console>` (name the emulator or console model; one environment per run)
Locale: `<en | tr | de | es | fr | ja | ko | zh>`
Text scale: `<OS text scale, for example 100% or the largest step>`
Date: `<YYYY-MM-DD>`
Reviewer: `<name or role>`

Status: `<PASS | FAIL | PENDING>`
Status line: `<one honest sentence: what ran, what passed, what failed or was not reached>`

## Automatic checks

| Check | Result | Note |
| --- | --- | --- |
| app started and stayed open for the whole run | `<PASS / FAIL>` | |
| first screen captured | `<PASS / FAIL>` | |
| data selection or setup captured | `<PASS / FAIL / N/A>` | N/A only if the app needs no data |
| main task in progress captured (real game scene or real result) | `<PASS / FAIL>` | |
| second main-task shot captured after a few seconds | `<PASS / FAIL>` | |
| picture changed between the two main-task shots | `<PASS / FAIL>` | a frozen frame is a failure |
| settings or controls captured | `<PASS / FAIL>` | |
| error or empty state captured | `<PASS / FAIL / N/A>` | N/A only if the app has no such state |
| system log free of hang, crash, missing symbol and out-of-memory | `<PASS / FAIL>` | |
| app did not close or crash during the run | `<PASS / FAIL>` | a crash fails the run, even with busy screenshots |

Performance (optional, same environment as above):

- Frame rate: median `<n>`, minimum `<n>`, maximum `<n>` over `<n>` samples.
- Peak memory: `<n> MB`.

## Shots

Open every image. Fill each row, then set the matching automatic check and the status above.

PASS needs the expected content. The main-task shots must show the real main task, not a menu, a loader or an error.

| Shot file | Expected content | Metrics (size, mean, sd) | What the image shows | Real main task? | Problems | Result |
| --- | --- | --- | --- | --- | --- | --- |
| `first_screen.png` | first screen | `<size>` | | | | `<PASS / FAIL>` |
| `data_select.png` | data selection or setup | `<size>` | | | | `<PASS / FAIL / N/A>` |
| `main_task_a.png` | real main task | `<size>` | | | | `<PASS / FAIL>` |
| `main_task_b.png` | real main task, a few seconds later | `<size>` | | | | `<PASS / FAIL>` |
| `settings.png` | settings or controls | `<size>` | | | | `<PASS / FAIL>` |
| `error_or_empty.png` | error or empty state | `<size>` | | | | `<PASS / FAIL / N/A>` |

Check each image for:

- Store screenshots: handheld mode and the app window full screen, unless the developer asked for another mode (`shotMode` in `store.json`). Name the mode used.
- Version: `store.json`, `app.json` and the package carry the same `MAJOR.MINOR.PATCH` version, higher than the previous release (`python SDK/Tools/nxv/app_version_check.py`).
- Correct resolution and aspect for the mode (handheld or docked). Not stretched, not cropped.
- No cut or overlapping UI. Text is readable at the chosen text scale and in the chosen locale.
- HUD present in the main task.
- No black, blank or garbage regions.
- Button prompts match the device (pad prompts while docked, touch hints in handheld).
- No error dialog, no desktop or other app visible, no debug overlay.
- The shot is the packaged build, not a stand-in. A stand-in must carry a visible label that says what it is.

## Known issues

List every issue seen in this run and every mode or locale not tested. Give each issue its effect, its conditions and
a workaround if one exists. Do not hide a crash, a missing feature or an untested mode.

| Issue | Effect | Conditions | Workaround | Environment |
| --- | --- | --- | --- | --- |
| `<issue>` | `<effect>` | `<conditions>` | `<workaround or none>` | `<host / emulator / console>` |

Untested modes or locales: `<list, or none>`

## Notes for the next run

`<what to change in the capture or the app before the next run>`

---

### How to fill the status

- **PASS**: every automatic check and every shot row is PASS (or N/A with a reason), and the app did not close.
- **FAIL**: any check or shot row is FAIL, or the app closed or crashed.
- **PENDING**: any row is still empty or not opened.

Write the status line in plain words, for example "Handheld, emulator, en: all six shots show the real main task;
the picture changed between the two main-task shots. Not run on a console." Do not write "PASS" without the environment.
