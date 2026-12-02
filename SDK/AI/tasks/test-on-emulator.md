# Task: test my app in the emulator until it passes

Send after `system-prompt.md` + the language pack, once the app files exist. All emulator tests run inside the single
`_test_env/` folder managed by `SDK/Tools/nxvtest/testenv.py` (or `nxvtest.py env ...`; `tools/testenv.py` in the OS
repo). Never use an emulator anywhere else on the PC, and never provide or link keys or firmware (the user supplies
their own).

```text
Test my Nexvyn OS app automatically with SDK/Tools/nxvtest and fix what fails. Loop until the run is PASS.

Ask consent & Setup (once):
1. Read SDK/Tools/nxvtest/README.md and SDK/Guides/AutomatedTesting.md.
2. Check if the test env exists: python SDK/Tools/nxvtest/testenv.py status (or nxvtest.py env status).
3. If _test_env/ is not set up yet, tell me which files will be downloaded or copied (the standard and/or
   Vulkan emulator builds; I supply my own keys and firmware from an existing emulator data folder, Nexvyn never
   provides or links them) and ask for my consent plus the emulator data folder path (--data-from, and --emulator /
   --emulator-vulkan if local).
4. Only after I say yes, run setup with --yes (a non-interactive run without --yes refuses: that is the consent gate):
   python SDK/Tools/nxvtest/testenv.py setup --yes --data-from "<emulator-data-folder>"
   (or: python SDK/Tools/nxvtest/nxvtest.py env setup --yes --data-from "<emulator-data-folder>")
   Never use an emulator outside _test_env/. Keep only one copy of any big input via `testenv.py stage SRC SD_REL`.
5. Ensure the latest NexvynOS.nro is used:
   python SDK/Tools/nxvtest/testenv.py nro --check   (if outdated, run `nro --update --yes` with my consent, or use --os-nro latest)
   Always test on the latest release NRO (public SDK) or the current build (OS repo); use an old NRO only for an update-path test (`--allow-old` / `NEXVYN_ALLOW_OLD_NRO=1`).
6. Initialize nxvtest if nxvtest.json does not exist:
   python SDK/Tools/nxvtest/nxvtest.py init --os-nro latest --app "<my app folder>"
   then: python SDK/Tools/nxvtest/nxvtest.py setup

Write the scenario (tests/start.json, then one more per feature):
- First step: {"launch": "<the app id from app.json>"}, then {"wait": 3}.
- After every important state take {"screenshot": "<name>"} and add {"expect_screenshot": "<name>"}.
- For every click, key or controller step that changes something visible: take a screenshot before and after and add
  {"expect_screenshots_differ": ["before", "after"]}. Prefer {"wclick": [fx, fy]} (a fraction of the window) over
  absolute pixels.
- Make the app print one clear line (print / sys.log) for each user action and for startup, and check each with
  {"expect_log": "<regex>"}. Do not add log lines only for the test if the app has no use for them; a short
  "ready" line at startup is fine.
- End with {"expect_no_crash": true} and {"max_not_responding": 0}.
- Keep every scenario under 60 seconds of waiting.

Run:
- python SDK/Tools/nxvtest/nxvtest.py run tests/start.json   (each job gets its own emulator slot in _test_env/ so parallel jobs run side by side without colliding; every emulator starts minimized without focus—click its taskbar button to watch; check active slots with `testenv.py slots`; set NEXVYN_TEST_FLAVOR=vulkan for the Vulkan build)

Clean (after testing):
- Run python SDK/Tools/nxvtest/testenv.py clean (or nxvtest.py env clean) to remove temp files, logs, old runs and old NexvynOS.nro copies (keeps only the current NexvynOS.nro). The test SD is disposable (testenv.py reset-sd).

Read the result:
- The exit code: 0 = PASS, 1 = FAIL, 2 = setup problem (fix the setup, it is not an app failure).
- nxvtest-work/runs/<name>-<time>/result.json: every entry of "checks" with "ok": false is a failure and "detail"
  says why; also read "app_errors", "not_responding", "crash_files".
- app.log (what the app printed, including runtime errors) and system.log next to it. Search them (grep for
  error, traceback, not responding), do not read them top to bottom.

Screenshot rules:
- Run `python SDK/Tools/nxvtest/testenv.py shots` (or `nxvtest.py env shots`, or use the key screenshots printed by `nxvtest.py run`) and open them with the image reader to check layout, clipped or overlapping text, errors, blank areas, and the right screen. Do not scan dozens of files.
- A picture that passes "not blank" can still be wrong; if the screen looks wrong, fix the app, and add a log line or
  a screenshot comparison that would have caught it.

Fix and loop:
- Fix the cause in the app (not the test), unless the scenario itself is wrong (a wrong id, a click on the wrong spot,
  too short a wait).
- Never weaken a check to get a PASS: no deleting expectations, no raising max_not_responding, no
  app_error_ignore for a real error. A flaky wait may be made longer.
- After each fix run the same scenario again. Stop after the run is PASS twice in a row, or after 5 rounds without
  progress: then report what you tried and what still fails.

Describe what you saw (required last step):
- Open the key screenshots printed by `testenv.py shots` (or `nxvtest.py run`) with the image reader and state in your final answer what the final screen shows (which window or app, readable text, errors, blank areas). A run without looking is not a pass.
- Finish with: the scenario files, the last result summary (PASS or FAIL per check), the screenshot names you looked at and what the final screen shows, and what the tool cannot tell (looks, taste, console speed: say that a test on a real console is still needed).
```

Notes for the person using this prompt:

- Replace `<...>` before sending. An id equal to a built-in app's id is installed as `ext.<id>`; the assistant should
  check `system.log` of the first run (the line `launched <id>`).
- Emulator speed is not console speed. Never quote frame rates from the emulator.
