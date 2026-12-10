# nxvtest: automatic app tests in an emulator

`nxvtest.py` starts Nexvyn OS in an emulator, installs and launches your app, runs a scripted session (waits, clicks,
keys, controller buttons, screenshots), reads the logs afterwards and prints **PASS** or **FAIL**. One file, Python
3.9+, standard library only, Windows first (Linux works with the same config). Exit code `0` = PASS, `1` = FAIL,
`2` = setup or usage problem, so it fits CI. The full guide: [AutomatedTesting](../../Guides/AutomatedTesting.md).

## Quick start

Everything lives in **one folder, the test env** (`_test_env`): the emulator, its data, the SD card, the work folder
and the evidence. The tool reads and writes nothing anywhere else, and refuses an emulator or work folder outside it.
The env is found like `testenv.py` does: `NEXVYN_TEST_ENV`, else the nearest `_test_env` (with the marker file
`.nexvyn_test_env`) searching upward from the current folder. Create it once (the user must agree to its download
plan first; keys and firmware come from a data folder you name):

```text
python testenv.py setup
```

`testenv.py` sits next to `nxvtest.py` (it is imported, not copied). You still need a Nexvyn OS `NexvynOS.nro`:
`--os-nro latest` uses `_test_env/nro/NexvynOS.nro`, fetched by `python testenv.py nro --update` (sha256 checked, the
user agrees first).

```text
python nxvtest.py init --os-nro latest --app <your app>
python nxvtest.py setup
python nxvtest.py run ../../Samples/test-demo/scenarios/button.json
python nxvtest.py report
```

With a test env, `init` defaults `emulator_exe` to `<env>/emulator/<emulator program>`, `emulator_data_template` to its
`portable` folder and `work_dir` to `<env>/runs/nxvtest`. Without one, `init` prints `python testenv.py setup`.

| Command | What it does |
|---|---|
| `init` | Writes `nxvtest.json` (emulator path, OS file or `latest`, work folder, your apps) |
| `setup` | Checks the NRO, takes a slot, builds its **empty SD card** and installs the OS and your app(s), then releases the slot. `--fresh` re-fetches the latest OS |
| `run <scenario.json>` | Takes its own slot, rebuilds the slot's SD card, runs one scenario with the emulator minimized (it never takes the focus), a hard time limit, stops the emulator and releases the slot (also on errors), writes `result.json`. Temp files and the raw SD logs are removed at the end; only the evidence stays (`--keep` is accepted and means exactly that). Ends with the review block (below) |
| `report [path]` | Prints the summary of the last run again, with the review block |
| `env <cmd>` | Forwards to `testenv.py`: `status`, `setup`, `clean`, `reset-sd`, `stage` |

`your app` can be a folder with `app.json`, a `.nxvapp`, a `.nxvmod`, or a single `.lua`, `.js` or `.py` file (the
tool then writes a minimal `app.json`). Several apps: list them in `"apps"`.

## Slots, minimized emulator, latest NRO, review

- **Slots:** `setup` and `run` take a slot (`--flavor standard|vulkan`, default `standard` or `NEXVYN_TEST_FLAVOR`):
  `_test_env/slots/<flavor>-<n>/` with its own emulator copy, data and SD card. Two nxvtest runs at the same time get
  different slots and never collide (`python testenv.py slots` lists them; up to `NEXVYN_TEST_SLOTS`, default 3, per
  flavor). The emulator, data and SD card come from the slot, not from the config.
- **Minimized:** the emulator starts minimized without taking the focus; click its taskbar button to watch it.
- **Latest NRO:** before a run the NRO must be the latest published release, else the tool prints why and exits 2.
  `--allow-old` (or `NEXVYN_ALLOW_OLD_NRO=1`) accepts an old one: only for a test of the update path.
- **Review:** at the end of `run` and in `report` the tool prints the key screenshots of the run. Open them with the
  image reader and say in your final report what the final screen shows (window or app, readable text, errors, blank
  areas). Never report a pass without looking.

## The config (`nxvtest.json`)

| Key | Meaning |
|---|---|
| `emulator_exe` | Informational only: the emulator of the job's slot is used |
| `emulator_args` | Its arguments; `{data}` = the slot's data folder, `{nro}` = the OS file on the slot's SD card. Default `["-r", "{data}", "{nro}"]`; change it if your emulator uses other flags |
| `emulator_data_template` | Not used any more (keys and firmware are linked into every slot by `testenv.py`) |
| `os_nro` | Path to `NexvynOS.nro`, or `"latest"` (`_test_env/nro/NexvynOS.nro` from `testenv.py nro --update`) |
| `work_dir` | Where data, SD card, results and screenshots go; must be inside the test env |
| `apps` | Your app(s) |

## A scenario

```json
{
  "name": "my-app",
  "time_limit": 80,
  "steps": [
    { "launch": "com.me.myapp" },
    { "wait": 3 },
    { "screenshot": "start" },
    { "wclick": [0.5, 0.6] },
    { "wait": 1 },
    { "screenshot": "after_click" },
    { "expect_log": "button clicked" },
    { "expect_screenshot": { "name": "start", "min_size": [640, 360] } },
    { "expect_screenshots_differ": ["start", "after_click"] },
    { "expect_no_crash": true },
    { "max_not_responding": 0 }
  ]
}
```

Each step has exactly one key. **Actions** run inside Nexvyn OS in order: `launch` (app id, or `true` for the first
installed app; an id equal to a built-in app's id is installed as `ext.<id>`, check `system.log`), `wait` (seconds),
`screenshot` (name), `click` / `rclick` / `move` (`[x, y]` screen pixels), `wclick` (`[fx, fy]` fraction of the
focused window), `finger` (`[n, "down|move|up", x, y]`), `key` (`"enter"`, `"ctrl+s"`), `hold` (`[key, seconds]`),
`pad` (`"a"`, `"up"` ...), `padhold` (`[button, seconds]`), `text`, `close`, `closeall`, `log`, `stats`, and `raw`
(any autorun line, see the TEST_WORKFLOW guide of Nexvyn OS). **Expectations** are checked after the run:

| Step | Passes when |
|---|---|
| `expect_log` | a line matches the regex (`"pat"` or `{"pattern": ..., "source": "app", "absent": false}`; `source` is `app`, `system` or `any`; default: the app log) |
| `expect_no_log` | no line matches |
| `expect_screenshot` | the PNG exists; options `min_size`, `not_blank` (default on), `not_black` (default on) |
| `expect_screenshots_differ` | two screenshots are not identical (a click changed something) |
| `expect_closed` | the OS logged the app's window as closed (by the app itself or by a `close` step) |
| `expect_no_crash` | no crash report, no `crash` line for your app, the emulator did not exit early (also checked implicitly) |
| `max_not_responding` | at most N "not responding" lines (default 0) |

Top-level options: `time_limit` (hard limit in seconds, default 90), `boot` (replace the start lines), `fail_on_app_error`
(default true: lines with `error`, `traceback`, `attempt to`, `exception` in the app log fail the run),
`app_error_patterns`, `app_error_ignore` (regexes), `implicit_crash_check`, `os_settings` (merged into the OS settings of
the fresh card), `sd_files` (`{"<path on the card>": "<file on this PC>"}`: copied onto the fresh card before the boot,
for test images a file picker must find; card paths are relative to the card root, PC paths may be relative to the
scenario). Stick tilts: the OS autorun has no stick command; an app can read a test file written with `{"raw":
"rtdata <appId> <name> <text>"}` (the QEMU port plays `test_input.txt` steps this way).

## Results

Each run writes `<work_dir>/runs/<name>-<time>/` with `result.json` (machine-readable: every check with `ok` and
`detail`, `not_responding`, `crash_files`, `app_errors`, `screenshots`), `system.log`, `app.log` and `shots/`.
Look at one or two key screenshots yourself; the tool only proves that a picture exists, is not blank and changed.

## What it cannot do

- It cannot judge looks, layout or taste. It checks that a picture is not empty and that it changed.
- Emulator speed is not console speed: do not quote frame rates from it. A final test on a real console is still needed.
- It does not provide keys or firmware (`testenv.py setup` installs the emulator only after the user agrees), and it does not run on hosted CI machines without one.
- At most `NEXVYN_TEST_SLOTS` (default 3) runs per flavor at the same time; more wait for a free slot.
