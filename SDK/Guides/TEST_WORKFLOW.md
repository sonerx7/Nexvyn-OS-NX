# Testing an app or the system without a console

You can test most of an app on a PC, with a scripted run that you can repeat. The real console is still the final
check, but this loop catches crashes, hangs, memory leaks and layout errors early. This guide is for app makers and
for AI coding assistants that run the loop for you (see [`AI/tasks/test-on-emulator.md`](../AI/tasks/test-on-emulator.md)).

## 1. Set up the PC emulator

All PC emulator testing uses one folder, `_test_env/` (under the project root, or `NEXVYN_TEST_ENV`; a git worktree uses its main checkout's `_test_env/`). It holds every test emulator (`_test_env/emulator/` for the standard emulator build and `_test_env/emulator-vulkan/` for the Vulkan-compatible build), per-job emulator slots (`_test_env/slots/<flavor>-<n>/`, hard-linked with their own portable data and SD card), the current `NexvynOS.nro` (`_test_env/nro/`), staged big inputs (`_test_env/inputs/`), run evidence (`_test_env/runs/`), and temp/lock files (`_test_env/tmp/`). Nothing else on the PC is used or written.

Before testing the first time, tell the user which files will be downloaded or copied (the standard emulator build and/or the Vulkan-compatible build; keys and firmware are always supplied by the user — Nexvyn never provides, links or supports them), ask for the user's consent, and only after a yes run setup with `--yes`:

- Public SDK: `python SDK/Tools/nxvtest/testenv.py setup --yes --data-from <emulator-data-folder>` (or `python SDK/Tools/nxvtest/nxvtest.py env setup --yes ...`)
- OS source repo: `python tools/testenv.py setup --yes --data-from <emulator-data-folder>`

Pass `--emulator <dir|zip>` and/or `--emulator-vulkan <dir|zip>` when supplying local emulator builds. A non-interactive run without `--yes` refuses to proceed (that is the consent gate). Setup copies the emulators into `_test_env/` and imports keys, firmware and settings once from the the emulator data folder the user names (`--data-from`).

Test-environment rules and commands (`SDK/Tools/nxvtest/testenv.py`, or `tools/testenv.py` in the OS repo; `nxvtest.py env ...` forwards to `testenv.py`):

- **Never use an emulator outside `_test_env/`.** No external data folders, desktop copies, or overrides pointing outside `_test_env/` are allowed (`NEXVYN_TEST_FLAVOR=vulkan` selects `_test_env/emulator-vulkan/`, the default is `emulator`).
- `status`: check where `_test_env/` is, what is installed, and disk usage (`python tools/testenv.py status`).
- `slots`: list the parallel emulator slots (`python tools/testenv.py slots`). Each running job gets its own slot under `_test_env/slots/` so several jobs run side by side without collisions; every emulator starts minimized without taking focus (click its taskbar button to watch it).
- `nro --check` / `nro --update --yes`: check or download (SHA-256 checked) the latest release `NexvynOS.nro` into `_test_env/nro/` (`nro --check` exits 1 when outdated). Always test on the latest release NRO (public SDK) or the current build of the source (OS repo); an old NRO is allowed only for an update-path test (`--allow-old` in `nxvtest.py`, or `NEXVYN_ALLOW_OLD_NRO=1`).
- `shots [RUN]`: print the key screenshots of a run so you can open them and describe what the final screen shows.
- `stage SRC SD_REL [--flavor F]`: keep one copy of each big input (ISO, ROM) in `_test_env/inputs/` and hard-link it onto the test SD; never make per-test copies of ISOs, ROMs, or `.nro` files.
- `clean [--keep-runs N]`: keep only the current `NexvynOS.nro` and remove temp files, logs and old runs.
- `reset-sd [--flavor F]`: empty the test SD card of one emulator (the test SD is disposable).

The SD card root `<SD>` in this guide is `_test_env/emulator/portable/sdcard` (or `_test_env/emulator-vulkan/portable/sdcard` when `NEXVYN_TEST_FLAVOR=vulkan`).

## 2. Copy the files

- The system: always test on the latest release `NexvynOS.nro` (public SDK: `testenv.py nro --check` / `nro --update --yes`, stored in `_test_env/nro/`) or the current source build (OS repo); an old NRO is allowed only for an update-path test (`--allow-old` / `NEXVYN_ALLOW_OLD_NRO=1`). Keep only the single current `NexvynOS.nro` in `_test_env/nro/` and `<SD>/switch/`; `testenv.py clean` removes old copies so an outdated `.nro` is never started by mistake.
- Big inputs (ISOs, ROMs): stage once with `testenv.py stage SRC SD_REL` instead of copying per test.
- Your app: build and package it, then copy the `.nxvapp` to `<SD>/NexvynOS/Applications/` (or run
  `python SDK/Tools/nxv/nxv.py install <folder> --sd <SD>`; native apps: `python tools/nxv_native run <app> --sd <SD>`
  from the kit folder). An unsigned package installs with a warning.
- Wait until a large package has finished installing before you launch it (a 55 MB package takes a few seconds).

### The SD card folder

```
<SD>/NexvynOS/
├── autorun.txt             the script, run at every boot while the file exists (see below)
├── autoshots/<name>.png    screenshots taken by the script
├── System/Config/          settings.json
├── System/Logs/            system.log, Apps/<app id>.log, Crashes/
├── Applications/           installed apps (.nxvapp)
└── Users/<name>/           the user's files
```

`<SD>` lives inside `_test_env/<flavor>/portable/sdcard` and is disposable (`testenv.py reset-sd`). Remove `autorun.txt` when you are done, or the next boot runs it again.

## 3. The autorun script

If `<SD>/NexvynOS/autorun.txt` exists, Nexvyn OS runs its commands one after another after boot. One command per line;
lines starting with `#` are comments. Typical script:

```text
setup en
wait 4
launch com.example.myapp
wait 6
shot myapp_start
click 640 360
wait 2
shot myapp_after_click
stats after_click
close
log done
exit
```

### Commands

| Command | What it does |
|---|---|
| `wait <seconds>` | pause the script |
| `setup <lang>` | run the first-run setup with defaults in a language (`setup <lang> tour` also starts the Welcome Tour) |
| `setupstep <lang> <step>` | stay on one step of the setup assistant (`intro`, `language`, ... `summary`) |
| `unlock` | pass the lock screen |
| `launch <appId> [arg]` | open an app |
| `close` / `closeall` | close the focused window / every window |
| `minimize` | minimize the focused window |
| `launcher`, `search <text>`, `overview` | open the launcher, search, the window overview |
| `shot <name>` | save a screenshot as `autoshots/<name>.png` |
| `click <x> <y>`, `rclick <x> <y>`, `mclick <x> <y>`, `move <x> <y>` | mouse input in screen pixels |
| `wclick <fx> <fy>`, `wmove <fx> <fy>` | click or point at a fraction (0..1) of the focused window's content |
| `drag`, `scroll` | drag and wheel input |
| `finger <n> down\|move\|up <x> <y>` | a touch contact; two at once make pinch, rotate or a two-finger pan |
| `key [ctrl+\|shift+\|alt+]<name>` | press and release a key |
| `hold <key> <seconds>` | hold a key |
| `text <string>` | type text |
| `dpad <button>` | a controller button, press and release |
| `padhold <button> [seconds]` | hold a controller button (leaving full screen: `minus`, 1.2 s) |
| `dark <0\|1\|2>`, `lang <code>`, `langreq <code>` | switch appearance or language (`langreq` works like the Settings app) |
| `sleep` / `wake` | the suspend and resume steps, without the system really suspending |
| `trust <appId>` / `untrust <appId>` | answer the "Run it?" question of a native app before it is asked, and take it back |
| `enableall` | add every optional app at once |
| `tour [start\|end]`, `tourwait <mode>` | drive the Welcome Tour and wait for a state |
| `winframe` | log the focused window's frame |
| `stats [label]` | one `stats` line in `system.log`: memory, windows, GL objects, mixer, stalls, frame time |
| `log <message>` | write your own line to the log, to mark steps |
| `exit` | end the run |

Notes:

- Older scripts that use `launchpad`, `spotlight` or `mission` keep working.
- The script is for development. Use a short `wait` after `launch` so the window exists before you click or take a shot.
- `trust` is only for your own test apps; run `untrust` at the end so the test leaves the settings as it found them.

## 4. Screenshots and logs

- Screenshots: `shot <name>` writes `<SD>/NexvynOS/autoshots/<name>.png`. Take one at each important step. After a run, list the key screenshots with `testenv.py shots [RUN]`, open them with the image reader, and state in your final answer what the final screen shows (window or app, readable text, errors, blank areas); a run without looking is not a pass. Do not try to scan dozens of images.
- Take Store screenshots with the system language set to English (`lang en`).
- Logs: `<SD>/NexvynOS/System/Logs/system.log` (system and runtime lines, `stats`, `stall`, `perf`),
  `System/Logs/Apps/<app id>.log` (what your app printed) and `System/Logs/Crashes/` (crash reports with addresses).
- Lines worth searching for: `not responding`, `stopped` (a crash closed the window), `stall`, `fps`, `heap free`,
  `module load`, `FAIL`, `error`. Add your own `log` marks so you can cut the file by step.
- Read the log with a search (`grep` for the lines above), not from top to bottom.

## 5. The console profile (relative numbers only)

A modern PC is several times faster than the console, so a CPU problem can hide on the PC. A **console profile** makes
the emulator behave more like the console:

- limit the emulator to four CPU cores (different physical cores), put a CPU cap on them (for example 60 percent) and
  run at a lower priority;
- keep the GPU load at console level: 1x resolution, no extra anti-aliasing;
- measure handheld mode and docked mode separately.

On Windows a job object can hold the emulator's CPU limit and affinity; on other systems use the equivalent of
`taskset` and `nice`. The rules for numbers:

- Compare **before and after** a change under the same profile: a ratio, or a frame time in ms.
- **Never quote emulator frame rates as console frame rates.** Console numbers come only from the console.
- The emulated hardware is the console the app runs on. Newer hardware cannot be emulated, so such results are not valid there.
- Write each measurement down: profile (cap, cores, resolution, handheld or docked), version, and what changed.

## 6. The remote test kit (idea)

When the console is far away, a small test program can run a fixed script on the console and send the results to you:

- A special test build runs a script whose first line is `#remote_test`. Only a safe subset of commands is allowed
  (launch, close, click, key, `stats`, and result commands), and the file is deleted when it is read, so a crash can never
  loop it.
- The script marks progress before every step, measures frame rate, stalls, CPU per core and memory for each app, checks
  windows are open or gone, and writes a results table (PASS / FAIL / INFO) and a few small screenshots.
- The test program uploads the results and logs to a private place that the test owner controls; it needs no account of
  the console's user and never sends personal data.
- Keys and tokens are never written into scripts, documents or the repository.

You can build the same idea for your own app: a script that exercises it, a results file, and a person pressing one
button on the console.

## 7. Two user paths

Test both for every change:

1. **Updating user.** Start from a SD card profile that already has settings, installed apps, a theme and data, from
   the previous stable and the previous beta version. After the update, the settings, apps, themes and data must be
   there; a new default must not overwrite an old choice; one-time screens appear once.
2. **Fresh install.** A clean profile: the setup assistant, installing without a network, default theme and settings,
   recommended apps.

For an app: install it over the previous version (data kept, data version handled) and install it new.

## 8. The open / close test

After you add a thread, a timer, an allocation or a window feature, open and close the app ten times in a row:

```text
launch com.example.myapp
wait 3
close
wait 1
```

(repeat ten times, then `stats after_10`). Compare the `stats` line with one taken before: memory in use, windows and
resources must not grow. A hang or a growing number is a bug. Do it again in groups of ten if you still doubt.

## 9. Clean up and etiquette

- **Restore the SD.** Everything you changed in `<SD>` goes back: delete `autorun.txt`, remove test apps and test data,
  restore changed settings, empty `autoshots/` after you moved what you need. A test must leave the profile as it found it.
- **Keep sessions short** (under about 60 seconds each). Long sessions make the emulator's memory grow and hide real
  numbers.
- **Start the emulator minimized**, without taking window focus, so it never jumps in front of whatever you are doing (click its taskbar button to watch it).
- **Parallel jobs use separate slots.** Each job gets its own slot under `_test_env/slots/` (hard-linked emulator, own portable data and SD card, released on exit), so several jobs run side by side without collisions; `testenv.py slots` lists them. Kill a stuck emulator only if it belongs to your slot in `_test_env/`.
- Never use your real accounts, keys or save data in a test profile, and never use an emulator outside `_test_env/`.

### Emulator flavors in `_test_env/`

All emulator tests run through `tools/ryu_env.py` against `_test_env/` (each job acquires its own slot and starts minimized without focus; click its taskbar button to watch). Set `NEXVYN_TEST_FLAVOR=vulkan` to run the Vulkan-compatible build in `_test_env/emulator-vulkan/` instead of the default `_test_env/emulator/`. External installs and legacy overrides pointing outside `_test_env/` are refused. With the console profile (`NEXVYN_CONSOLE_PROFILE=1`), `NEXVYN_CONSOLE_MASK` can override the CPU affinity mask.

## 10. Public tools

| Tool | Use in the loop |
|---|---|
| [`SDK/Tools/nxv`](../Tools/nxv/README.md) | `new`, `check` (manifest, files, icon, translations, permissions), `pack`, `install` into the SD folder, `push` to the console |
| [`SDK/Languages/c/native-kit`](../Languages/c/native-kit/README.md) (`nxv-native`) | native build, `check`, `package`, `run --sd <SD>` |
| [`SDK/Tools/theme`](../Tools/theme/README.md) | `themecheck.py` for theme packs |
| [`SDK/Tools/textures`](../Tools/textures/README.md) | check and prepare PBR texture sets |
| [`SDK/Tools/icon`](../Tools/icon/README.md) | key-art Store icons |

Check first (`nxv check`), then the emulator loop, then the console.
