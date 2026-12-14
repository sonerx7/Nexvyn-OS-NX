# Release notes / Changelog

## [1.5.4]

- User-visible app folders: a new app's saves go to `Saved Games/<app>` and its user files to `Documents/<app>` (`NXN_DIR_DOCUMENTS`, capability bit 67), like on Windows; an app that already has data keeps its old save path and nothing is moved. Files shows "Saved Games" and "App Data" next to Documents (8 languages; the folder names on disk stay English). Clear data and uninstall never delete these folders.
- AI Chat providers are data: the OpenAI-compatible rows (OpenAI, NVIDIA, Free AI, OpenRouter, Groq) and their model suggestions live in `romfs/System/AI/providers.json`, and a catalog data component (`com.nexvyn.ai-providers`, a `lib` package holding `providers.json`) can replace any row, so a dead free model is fixed from the App Market without a system update. Rows are matched by id, so saved provider, model and key settings keep working; a missing or invalid file falls back to the built-in table, which is identical for an unchanged install (host test).
- Diagnostics: a TLS failure now reports why it failed without the host: clock (`net_clock`), untrusted issuer (`net_ca`), name mismatch (`net_name`), another certificate problem (`net_cert`) or handshake/connection (`net`).
- Diagnostics: usage reports are no longer sent while the console has no network; the counts wait for the next connection instead of ending as DNS or connection failures.
- Display: when another program holds all brightness-service sessions at start, the brightness setting retries for a while instead of staying unavailable and reporting a start failure.
- Native kit: a modal or popup opened inside `nxn_os_card_begin` no longer takes the card's right edge, so its content uses the popup's own width (the kit remembers which window each card was opened in).
- Launch while installing: a `launch <id>` for an app that is still being installed is kept and runs when the install ends, with an "installing, will open shortly" notification (8 languages). Before, it failed with `launch: unknown app` and showed nothing.
- Desktop system widget: the CPU row shows the average and the busiest core ("33% · max 97%") and the bar and colour follow the busiest core, so a single-thread emulator no longer reads as a quarter load.
- Controller menu bar: while a full screen app holds the controller, hold ZL + ZR for one second to open the menu bar; d-pad, A and B drive the menus and left/right switch menu titles. The full screen hint shows the shortcut. `wm.padMenuBar = false` turns it off. Emulator checked only.
- Native SDK compat (rebuild to get it): `sysconf(_SC_NPROCESSORS_ONLN)` follows the owner's `native.workerAffinity`: 3 for `free` (the default), 2 for `app` and `pinned`. It counted the loader's core mask before, which is `0xf` on a console, so ports sized worker pools for 4 cores including the system's core 3. The host publishes the count at app start (`NXN_APP_CPUS`); older hosts keep the old count.
- Thread lifecycle fixture: threads holding pthread key and `thread_local` destructors now also end while the app closes (plan OS-31). Docs: `nxn_thread_hint_request` and the emulator port recipe say which threads `native.workerAffinity` places and that `free` pthreads may use cores 0 and 3.
- GL frame pacing (`native.framePacingAuto`, default on): a windowed or fullscreen GL app (emulator ports such as PPSSPP and melonDS) whose own work per frame does not fit the 60 Hz display slot no longer waits after each swap until the desktop takes the frame. Before, such an app missed every other take and dropped to an integer divisor of the refresh rate (about 20 ms of work gave 30 fps, about 37 ms gave 20 fps); now it starts its next frame at once (frame-ahead 1) and only waits while the frame before is still waiting to be shown. Light apps keep the old low-latency wait. `false` restores the old pacing. Emulator bench (`tests/gl_pace_emulator.py`, fullscreen, off -> on): 14 ms of work per frame 32.9 -> 53.8 fps, 20 ms 27.2 -> 38.1 fps, 37 ms 18.4 -> 24.2 fps, light frames unchanged at 60 fps; the fullscreen GL frame took the direct path in every measured shell frame. Not measured on a console yet.
- Vulkan apps: zero-copy present is checked before it is used (`native.vkZeroCopyVerify`, on by default). The desktop first shows the read-back copy of each frame and compares a few rows of the GPU image (read through GL) with it; two equal frames switch to zero-copy, two different frames keep the read-back path, and fullscreen direct present waits for the check. 1.5.3 showed the GPU image unchecked, and a Vulkan app (Xenia) lost its picture on the console. The first three shown frames and the check result are in the system log.
- Vulkan apps: an app that made a Vulkan device can open a GL display afterwards once no Vulkan surface is bound (`native.vkGlAfterVulkan`, on by default), for example an emulator that falls back from Vulkan to its GL view. 1.5.3 refused the GL display for the rest of the app's life.
- Test emulator: the Vulkan start check passes without per-run settings (`native.vkVaSplitAssist` and `native.vkProbeEmptySubmit` now default to on; both are ignored on the console).
- Native SDK (ABI v1, add-only; capability bits 46 to 49): `nxn_cpu_worker_mask` and `nxn_thread_set_affinity` place any app thread on cores 1 and 2 (`NULL` = the calling thread, so pthreads and `std::thread` threads can place themselves; a mask with core 0 or 3 is `NXN_ERR_DENIED`). `nxn_thread_set_priority` moves a thread to a class: worker (0x3B, time-sliced), app (0x2E) or audio (0x2D), all below the OS main thread and the mixer; `nxn_thread_params` gets `class_given` / `thread_class` at its end so `nxn_thread_start` can start a thread in a class. The compat layer adds `cpu_set_t`, `CPU_*`, `pthread_setaffinity_np`, `pthread_getaffinity_np`, `sched_setaffinity` and `sched_getaffinity` on top of them (weak imports, `ENOSYS` on an older system). Host-tested and checked in the emulator (thread table shows the mask and priority); not run on a console.
- Native SDK: `nxn_power_perf_hint(NXN_PERF_CPU_HEAVY)` asks for the console maker's official CPU-heavy configuration while the app has the focus: CPU 1224 MHz instead of 1020, GPU 691.2 MHz docked / 230.4 MHz handheld. No overclock, no user consent; `perf.official` stays the master switch and the user's overclock still wins upward. Real hardware only (`NXN_CAP_PERF_CPU_HEAVY`); the emulator answers `NXN_ERR_UNSUPPORTED`. Not measured on a console.
- Native SDK: `nxn_window_get_mode` reads a window's mode (normal, maximized, full screen) and content size. Windows already reopen in their last mode, so ports no longer need their own file for it.
- Native apps open files: a windowed native app (an emulator port) that lists `"fileTypes"` in its `app.json` is offered by Files and Open With; it starts with the file's path as `argv[1]` (and `nxn_launch_arg_get`), and a file opened while it runs arrives as `NXN_EVENT_OPEN`. Before, the registry dropped the file types of every native app, so a ROM opened in Files never reached the emulator. New kit calls `nxn_app_launch(id, arg)` and `nxn_os_open(path_or_url)` open another app, a file, an `nxv://` link or a web page (the Browser) the way script apps do with `sys.launch` / `sys.open`; private system and other-app paths are refused and every text is bounded (1024 bytes, no control characters). Capability bit 65 (`NXN_QUERY_APP_OPEN`); an older OS answers `NXN_ERR_UNSUPPORTED`. Host-tested; not run on a console.
- Native SDK: `nxn_trace_begin`, `nxn_trace_end` and `nxn_counter_set` let an app name its own work (guest fps, JIT blocks, shader queue); the performance overlay shows the focused app's rows and the app log gets them with `native.threadStats`. `native.trace` (default on) turns it off.
- Test environment only: setting `native.jitStrictTest` (default off, ignored on real hardware) gives a JIT buffer's `rw` view as a separate copy; `nxn_jit_end_write` copies just its range into the code memory, and a buffer whose code differs from the copy when it is destroyed or the app ends is logged (a write through `rx` or a missing `end_write`). These bugs used to pass every emulator test and crash only on a console.
- Crash reports of windowed native apps: the crash kind comes from the CPU's exception class, so a trapped `cntvct_el0` read reads "trapped system register access: CNTVCT_EL0" instead of "instruction abort". Addresses inside the app's `.nxvlib` libraries and JIT buffers read `lib:<file>+0x...` and `jit#<n>+0x...` (with a `modules:` line and a `pc at ... lr at ...` line) instead of `os+0x...` offsets. SDK docs: read time with `cntpct_el0` / `armGetSystemTick`, never `cntvct_el0`.

## [1.5.3]

- Vulkan driver: NVK moves from Mesa 26.2.4 to Mesa 26.3.1 (mesa-switch `4a04094`). Driver fixes that help emulator ports: a failed GPU buffer backing reports out-of-memory instead of failing later, shared-memory drain, larger driver thread stack, the Tegra X1 timestamp period and the cube-image limit. ABI v1, static TLS and app-facing behavior are unchanged; in the emulator the canary runs the same as before. Not compared on a console yet.
- Performance: an allocation in a windowed native app no longer takes the global RAM admission lock when the app's own heap already has a free block (`malloc`, `calloc`, `memalign`). The lock is taken only to grow the heap, so allocator-heavy ports (emulators, JIT compilers) stop queueing behind each other and behind VM commits. Measured on a PC host only; the console effect is untested.
- Measurement: every windowed native app's log gets a `clocks now:` line (CPU / GPU / MEM MHz, official / boost / overclock / system default, handheld or docked) once the app draws and again whenever they change, and a `clocks at the end:` line in the close summary. The `start:` line shows the clocks at the moment of launch (the 1.5.1 console logs show the system default 1020 / 307 / 1331 there), so read the `clocks` lines for what the app ran at.
- Measurement: `native.closeSummary` (default on, read at app start) writes the close summary (frames, longest frame gap, GPU lock wait, audio underruns, top threads with priority, core and mask, final clocks) without `native.threadStats`; `{"native":{"closeSummary":false}}` turns it off.

- File speed: Files copy and move jobs now read and write in aligned 256 KiB requests on the file descriptors instead of a small stdio buffer, with the same progress, cancel and error behaviour. Big files (4 MiB and up) are grown to their final size before the data is written, on copies and downloads, so the SD card does not extend the cluster chain request by request (volumes that cannot do it simply skip it). Downloads of store packages, homebrew packages, Studio samples and system updates are hashed with SHA-256 while they are written, so the checksum no longer needs a second full read of the file.
- Automatic performance (`perf.autoBoost`, on by default, Settings > Performance "Automatic performance for games and emulators"): while a heavy native app is in front (an app whose manifest category is games or emulator, or any native app that keeps a CPU core above 80 % for 5 s) and the console is docked or on external power, the CPU runs at 1785 MHz, memory at 1600 MHz and the GPU at the power source's cap (768 MHz on USB power, 921.6 MHz with the official charger or dock). These are the stock maximum clocks, no voltage change. On battery in handheld mode it applies only the official handheld game profile (GPU 460.8 MHz, memory 1600 MHz, CPU unchanged; logged as the handheld tier). It never overrides a manual Performance mode or a running sys-clk, backs off at the SoC temperature limit (resumes 5 C below it) and returns to the normal clocks when the app loses focus or closes. Logged as one `auto performance on/off` line. Clock changes were not measurable in the emulator; check the `clocks now:` lines of an emulator port's log on the console.
- Vulkan apps: the present read-back buffer now uses cached CPU memory with an explicit invalidate after the copy fence. The driver gave the coherent type, which the console maps uncached, so the CPU read every presented frame from uncached memory. `native.vkCachedReadback = false` restores the old type. Console gain not measured yet.
- Vulkan apps: present no longer stops the app until the GPU is done. A present was two submissions with two blocking fence waits (the app's rendering, then the frame copy), then a CPU copy of the frame into a compositor slot, so the CPU and the GPU took turns every frame. Now a present is one submission (the app's wait semaphores, the copy into one of three read-back buffers, a fence) and the app goes on to the next frame; the compositor learns that the copy finished from its GPU syncpoint (one read, no driver call) and uploads straight from the read-back buffer (the CPU copy is gone). Frames stay in order, none are dropped and none tear; at most two frames wait beyond the shown one, so a fast app still runs at the display rate. `native.vkAsyncPresent = false` restores the old path. The `vulkan:` close summary line says `present async` or `present sync` and how copies completed. Emulator numbers only; console gain not measured yet.
- Vulkan apps: zero-copy present (`native.vkZeroCopyPresent`, on by default). The GPU copies each presented frame into a GPU image the compositor imports once by its NvMap id and samples in place, so the frame no longer goes through a CPU read-back buffer and a texture upload. In the emulator the compositor's per-frame cost fell from 1.08 to 0.18 ms (window) and from 3.79 to 0.38 ms (fullscreen), and the Vulkan canary shows its real picture for the first time (the read-back path showed only the first row there). It needs the release driver object (built with the Switch helper exports); with a driver object without them, a frame size the shell GL cannot import, a failed import or `native.vkZeroCopyPresent = false`, the read-back path runs. The `vulkan:` close summary adds the compositor time per shown frame and the count of zero-copy frames. Console not tested.
- Vulkan apps: a fullscreen app on a scaled display (docked) now gets the full output size for its swapchain; the size was rounded down one row (1280x719).
- Vulkan apps: fullscreen direct present (`native.vkDirectPresent`, on by default). When a Vulkan app runs fullscreen and nothing covers it (no menu, panel, notification, dialog, pointer or performance overlay), the shell hands it the display: the shell stops drawing and presenting, and each frame goes from the app's present straight to the display buffer queue (one GPU copy into a display buffer, no compositor frame). The shell takes the display back before it draws anything over the app, on HOME, sleep, a display mode change or resize, when the app closes or crashes, and when the app stops presenting for a quarter second (watchdog); an app that loses the display that way three times keeps the composited path. A screenshot taken meanwhile shows the app's frame. In the emulator (handheld and docked) the canary ran with real pixels on screen and the hand-backs on overlay, sleep, close and watchdog returned the shell's picture; a swapchain that is not exactly the output size stays on zero-copy compositing. HOME, resize and display mode change are not yet tested. `native.vkDirectPresent = false` keeps the zero-copy compositing. Console not tested.
- Vulkan apps: compiled shaders persist per app. The driver's own shader disk cache (on by default, before 1.5.3 one unbounded folder `sdmc:/.mesa` shared by all apps) now goes to `<app data>/.vk-shaders` with a cap (`native.vkShaderCacheMB`, default 128 MiB, 0 = off); over the cap the folder is emptied at the next launch. No driver rebuild.
- Measurement: a Vulkan app's close summary adds a `vulkan:` line (present copy avg/p95/max ms and its CPU read part, wait for rendering, pipeline creates with total and worst ms, pipeline cache seed hits/misses/saves) and the shader cache size; the same numbers appear once after 1800 frames.
- Tests: `test_pkgtxn` and `test_appkeep` no longer fail now and then on Windows. An indexer or antivirus that briefly holds a just-written file made the host folder rename / remove fail; the test helpers (`tests/check.h` `hostRetry`) now retry those errors for up to 5 s. Product code is unchanged (the console SD card has no such scanner, and `pkgtxn` already waits and retries). Reproduced with a scanner script (5 of 100 runs failed, 0 of 400 after the fix).
- Menu bar: a speed icon appears while raised clocks run (automatic or manual); hovering shows CPU / GPU / MEM MHz and the SoC temperature, a tap opens a menu with the same numbers and a link to Performance settings.
- Window title bar: a light tap on a toolbar control (App Market tabs, back button, Beta) no longer starts a window drag or misses. A press on a unified toolbar goes to the app first; empty toolbar space becomes a window move only after 10 px (touch) or 4 px (mouse) of movement, and the title band waits for the same slop. Double click on empty title or toolbar space still maximizes.
- Network and Browser: TLS 1.3 and HTTP/2, with a Chrome-like handshake and request, so Cloudflare bot checks no longer turn the browser away at the door. libcurl 8.23 with its own mbedTLS 3.6.8 and nghttp2 replaces libcurl 7.69 on mbedTLS 2.28 (TLS 1.2 only); the HTTP/2 SETTINGS frame, pseudo-header order, cipher suite, group and signature-algorithm order, and the Chrome 143 header set and order (`Sec-CH-UA` with Chrome's exact brand list, `Priority`, `Accept-Encoding: gzip, deflate, br`) match Chrome. Certificate checks and the CA bundle are unchanged; a failed HTTP/2 or TLS attempt still falls back to HTTP/1.1. `navigator` now reports Chrome's PDF viewer plugins and `doNotTrack` null. A Cloudflare challenge page now gets a 30 s script budget (the 8 s guard used to interrupt it). Not matched: GREASE, extension order, ECH, ML-KEM key share (mbedTLS cannot send them), so a check that fingerprints the exact ClientHello can still tell the browser apart; managed challenges (etherscan.io, nopecha.com) still do not pass (see the next bullet).
- Browser: files can be downloaded from archive.org (and any server that redirects a download). A download saved to the SD card never followed the redirect hop (the redirect body counted as a failed download, "HTTP 302"), which hit every address that answers with a 302 first. Item files under `/download/<item>/<file>`, `?dl=1` / `export=download` links, links with the `download` attribute and more file types (disc images, cartridge dumps, documents) are saved directly; a failed download shows its reason.
- Browser: "Try Again" on an error page no longer adds `nexvyn:retry` to the address (`https://site/nexvyn:retry`). URLs with any scheme (`nexvyn:`, `tel:`, `magnet:`) are absolute, and old history entries of that form are cut back to the page.
- Browser: a site that closes the connection without answering shows its own message and the transport reason instead of "refused"; the page identity says Chrome 143 (was 131) in the user agent, client hints and `navigator.userAgentData`.
- RPCS3 no longer crashes on its first log line: Horizon traps `mrs xN, cntvct_el0` for apps (the crash reports showed it as an "instruction abort" with esr `0x6234f801`); the exception entry now rewrites that instruction in the app's module to `cntpct_el0` once per site and retries it. Not verified on a console. Code outside the module (JIT, libraries) is not patched.
- Crash reports: every fault keeps its registers (a session-wide table of four slots made every report after the fourth fault empty), and each report adds the meaning of the ESR class (a trapped register read is spelled out), what the kernel maps at pc, and the app's VM region holding a data-abort address.
- An app fault handler that resumes at an address no code can run at (pc 0) is refused: the original fault is reported with a log line instead of a second fault at pc 0 (shadps4).
- `nxn_jit_create_near` says why it failed: a buffer larger than the near distance, or no free window. Port findings of the 1.5.1 console round are in `docs/current/n8/N8_HEAVY_EMULATORS.md`.
- Browser: a hidden frame now runs its timers, its queued messages and its `load` event (before, a page ran them only after it was first painted, and a hidden frame never is). Cloudflare's Turnstile frame no longer "hangs": it runs, but the managed challenge still fails inside it (its widget looks up elements that were never created; details in `docs/BROWSER.md`). New `Element.setHTMLUnsafe` and `Document.parseHTMLUnsafe`.
- Network stack follow-ups (1.5.3): the FTP client works again. The new libcurl was built without FTP, so FTP, FTPES and FTPS were missing from the protocol list; the network library now includes FTP and FTPS (SFTP still needs libssh2 and stays unavailable). The certificate-time hook of the Chrome-like handshake replaced libcurl's own verify callback, so a connection with certificate checks turned off (FTP "verify certificate" off) still failed and a failed check gave no reason; the hook now chains to libcurl's callback. The SDK WebSocket (`net.ws`) pins HTTP/1.1 like the browser's: curl 8 offers HTTP/2 through ALPN, and a server that picked it would not understand the WebSocket upgrade. The OS now compiles against the headers of the libcurl it links (the portlibs 7.69 headers came first), a rebuilt `libnexvyn_curl.a` relinks the OS without deleting the ELF by hand, and NexvynTest links the same stack.
- HTTPS certificate errors ("SSL peer certificate or SSH remote key was not OK"): AI Chat streams, WebSocket (`wss`) and FTPS connections used libcurl handles without the CA bundle, and the linked libcurl has no built-in CA store, so every certificate failed verification. They now use the same trust setup as the rest of the OS (`net::configureCurlTrust`); verification stays on.
- A wrong console clock no longer fails the first request: the failing transfer waits (at most 8 s, once per 10 minutes) for the network time and repeats once with the certificate dates judged against it. Without a network answer the OS falls back to the system user clock (when libc time went stale) or the network system clock, only when the value is plausible.
- New error kind for apps (add-only): `net::Response::errorKind` is `ERR_TLS_CLOCK` (the console date or time looks wrong) or `ERR_TLS_CERT` (the certificate itself was refused); `net_curl.h` has `tlsAttemptBegin`, `tlsRetryAfterClockCheck` and `tlsErrorKind` for code that runs its own curl handle. AI Chat results carry it as `Result::netErrorKind`.
- A stale `sdmc:/config/nexvyn/cacert.pem` that is an older Mozilla extract than the packaged bundle is skipped, so it cannot hide newer roots.
- Package install is about 2.4x (script package, 3.2 MiB unpacked, 248 files) to 3.6x (native package, 23 MiB unpacked) faster in the emulator, same code path for updates and fresh installs. Causes: every zip read, extracted-file write, SHA-256 pass and copy went through the C library's 1 KiB file buffer, one file-system request per KiB; minizip also dropped that buffer at every central-directory entry and local header; one install decompressed and hashed the package about five times; App Guard searched the zip once per file; extraction waited for each SD write before inflating the next block. Now: aligned 256 KiB requests with a read-ahead cache under the zip reader (`zipfast`, `fastio`), one decompress-and-verify pass (hash of each file checked against `manifest.sha256` while it is written), one hash of the package (the App Guard scan result is reused), App Guard reads all its files in one zip pass, and a writer thread overlaps SD writes with inflating (new setting `io.pipeline`, default on; one short-lived worker thread per extraction, joined before the install continues). Temp-then-atomic-rename, the staged-file read-back check and the signature policy are unchanged; a refused package still leaves nothing behind.
- File read/write: `fsx::readFile` reads files from 2 KiB up with big requests (was 128 KiB), `fsx::writeFile` / `writeFileInPlace` / `copyFile` write with 256 KiB requests, `sha256File` streams with aligned 256 KiB reads. Emulator, 12 MiB package: SHA-256 62.5 to 607 MiB/s; 32 MiB file read 48 (stdio default buffer) to 1100 MiB/s (aligned 256 KiB), write 169 (stdio) to 720 MiB/s; the host disk cache makes single runs vary a lot, see qa/PERFORMANS.md. `fsx::copyFile` no longer deletes the destination when the source cannot be opened.
- Apps in a window: a file opened only for writing or appending now gets a 32 KiB stdio buffer (reads keep 64 KiB). Native SDK (rebuild to get it, no ABI change, no new symbol): `nxn_fs_read` and `nxn_file_write*` move big blocks with read()/write() requests of up to 1 MiB instead of 1 KiB stdio refills; `fopen` in the compat layer gives regular files a 64 KiB (read, +) or 32 KiB (w, a) buffer when the app runs as a full-screen app. Visible to an app only as speed; data, file names and error codes are the same.
- New autorun command `iobench [MiB] [package]` logs MiB/s of the OS file paths and an install before/after. Host test `tests/test_fastio.cpp`.
- Not measured on a console: console MiB/s, SD versus USB and the pipeline gain there are unknown. Emulator numbers come from the host disk and are relative only.
- AI Chat redesign: two clear modes, Local AI (a model on this console, offline) and Online AI, with a Local / Online switch and a settings button for the current mode in the toolbar. Each mode has its own settings sheet: Local AI lists every model with download, cancel, use and delete, the memory it needs, whether it fits now, an estimated speed class and the storage used; Online AI groups providers honestly (no key, free key with sign-up and limits, paid key, own server), has a key Test button, a selectable model list and reply options.
- AI Chat first-run guide: on the first start (and from the Chat menu, Setup Guide) it asks Local or Online, then shows the on-device models or the providers with plain steps for free keys. Updated systems whose AI Chat already has chats, keys or models do not see it again. The setup step of the OS offers the same three choices and downloads the model the guide recommends.
- AI Chat honesty and errors: the keyless service (Pollinations) is labelled with its real limits (one reply every 45 s, one model, checked 2026-12-09); its "free limit" reply is shown as a wait, not a billing error. A failed certificate check ("SSL peer certificate ... was not OK", usually a wrong console clock) is shown as "Secure connection failed" with a Date & Time button; raw transfer errors are never shown alone. Fixed: fetched model lists are now shown and selectable in the settings (before only their count appeared).
- On-device AI keeps the system responsive: its compute threads run below the UI thread's priority on cores 1-2 with two threads (Balanced, default) or three threads on cores 0-2 (Fast), in one persistent pool whose idle threads sleep instead of spinning; prompts are processed in shorter steps; the KV cache is q8_0 (about half the memory) and the default context is 1024 tokens. Sampling for small models uses top-k 40, top-p 0.9, temperature 0.7 and a light repetition penalty over the last 64 tokens (including the end of the prompt) so replies do not echo the question. Replies show tokens/s.

## [1.5.2]

- AI Chat works out of the box. It is installed by default (new and updated systems, once; removing it later sticks), sits on the desktop, and the first-run setup has an "AI assistant" step. The default provider is a free, keyless one (Pollinations), so the first message needs no account or key.
- More free providers: OpenRouter (free models) and Groq join Gemini and NVIDIA as free-key providers; the settings sheet marks each provider "Free", "No key" or "Key needed" and explains how to get a key.
- On-device models (offline): llama.cpp (CPU) runs small GGUF models on the console. AI Chat lists five models (SmolLM2 360M and 1.7B, Qwen2.5 0.5B and 1.5B, Llama 3.2 1B), checks free memory before downloading, downloads them to the SD card, and returns the model's memory when the window closes. Verified in the emulator with SmolLM2 360M (real reply); not tested on a console, and speed there is not measured.
- App Market: it always opens on Discover. Discover gains Top 10 games, Top 10 apps, hidden gems, recently updated, "made with Nexvyn Studio" and developer shelves; the toolbar has a prominent Back button and its text no longer overflows in narrow windows (the Beta button and tabs fall back to icons).
- Setup wizard (8 languages) and AI Chat / App Market strings translated.

## [1.5.1]

- `pthread_detach` works: libnx has no `__syscall_thread_detach`, so it returned 88 (ENOSYS) and `std::thread::detach()` aborted the app. Nexvyn OS now defines it (`threadreg.cpp`); detached threads are joined once they end (at every detach and four times a second from the manager tick), which frees their handle, stack and libnx record. `PTHREAD_CREATE_DETACHED` is honoured (`nxw_pthread_create`).
- The per-app thread table holds 256 threads at the same time instead of 64 over the app's life. Records of threads whose end is proven leave the table at the app's next thread creation; their GL call counters carry over to the stats line. Above the limit one log line says so.
- New optional `app.json` field `"threadStackKiB"` (128-8192): stack of pthreads that ask for no size. Missing keeps libnx's 128 KiB.
- `svcSetThreadPriority` imported by an app is clamped to 0x2D-0x3F (user-visible behaviour change for apps that raised a thread to 0x2C or above), logged once per app.
- pthread placement: libnx resets a pthread's core mask after the create hook, so `native.workerCore` and the worker hint never placed pthreads. New setting `native.workerAffinity` (`free` default = unchanged, `app` = cores 1-2, `pinned` = one core) applies on the new thread.
- Measurement: `perf.overlay` is drawn on the full-screen direct path; every app log starts with a `start:` line (cores, stack, heap, reserve, memory request, JIT cap, clocks); the `native.coreStats` line counts threads with no fixed core instead of dropping them; `native.threadStats` (default off) logs a per-thread table every 5 s and a summary at the app's end; `pthread_setname_np` is a new host import.
- Memory of a closed or crashed app comes back on the system heap too. An app with `"allocator": "system"` (RPCS3 0.6.7 and later) or without the heap arena (`minNative` before 1.1) used Nexvyn OS's own heap, and every block it left stayed there until Nexvyn OS restarted: the next app was refused with "not enough memory" while nothing was open, and Clean on the memory widget could not help. Its blocks are now recorded (`nxwin_ptrset.h`) and given back at a clean end, a crash or a stop, with the same rule as the arena for a paused thread's blocks. Allocation is unchanged (same allocator, same addresses).
- Crashed and stopped apps return their heap again. Up to 1.5.0 an app that had made more than 64 threads in its life lost every reclaim (heap, code memory, streams) until Nexvyn OS restarted; emulator ports reach that within minutes. With the 256-at-a-time table this no longer happens.
- `getline` / `getdelim` grow the caller's buffer with the app's own allocator; the C library's versions resized an arena block with Nexvyn OS's allocator. `posix_memalign` is a new host import (a module calling it failed to load).
- Native SDK compat (rebuild to get it): `getrlimit(RLIMIT_STACK)` reports the thread's real stack instead of 8 MiB, `CLOCK_THREAD_CPUTIME_ID` reports the thread's CPU time, and the first `mprotect` of a heap mapping that cannot be enforced is logged once.
- New read-only `nxn_power_thermal_get` (`nxn_sys.h`, `NXN_CAP_POWER_THERMAL` bit 45, real hardware only): clocks, temperatures, load, clock kind, thermal steps and dock state, the numbers of the performance overlay. An emulator returns `NXN_ERR_UNSUPPORTED`.
- Emulator only: closing a thread waits 2 ms and a detached thread is joined 10 ms after it ends, because the emulator still reads an ending thread's memory after it signals the end. The console path is unchanged.
- Native SDK 1.5, script SDK 1.16 and ABI v1 unchanged (add-only: one call, one struct, one cap bit, five host imports). Not measured on a console yet.

## [1.5.0]

- Faster file reads for windowed native ports, with no rebuild needed. A `read` into guest memory that is not committed yet or is write-watched now goes through a bounce buffer of up to 1 MiB. Before, libnx fell back to one 4 KiB request per call for such memory. A regular file opened for reading with `fopen` gets a 64 KiB stdio buffer instead of 1 KiB (`nxwin_file.cpp`). The compat layer's `pread` no longer asks for the file size on every call and locks per descriptor; ports get this after a rebuild. Console throughput is not measured yet.
- The shared JIT code arena is on by default; `{"native":{"jitArena":false}}` turns it off. It falls back to an individually mapped buffer when arena padding prevents admission or mapping, keeps guarded near mappings and returns the code-memory object with the last buffer.
- Emulator ports get more of the console: a native app's worker threads that ask for the default core now run on the free app core (core 2 with the main thread on core 1) instead of core 0 with the desktop (`native.workerCore`, `0` restores the old placement), and the per-app JIT budget is 512 MiB instead of 256 MiB, still admitted against free memory (`native.jitMaxMB`). Not measured on a console yet.
- Video picks what the console can play smoothly. An HLS master playlist keeps one variant, the largest picture the decoder keeps up with (software about 480p at 30 fps, 1080p with hardware decoding), plus its default audio. FFmpeg no longer fetches every variant, rendition and subtitle playlist in parallel, and unused streams are discarded in the demuxer (`media_caps.h`). The browser's MediaSource answers from the same caps. It no longer advertises H.264 4.1 / 1080p on real hardware while `media.hwdec` is off. VP9 is offered as profile 0, 8-bit, up to level 3.0 (4.1 with hardware decoding).
- Defaults audit (`docs/current/n11/DEFAULTS_AUDIT.md`): the heavy workload profile (`perf.heavyWorkload`) is now on. While a window is fullscreen, hidden native apps that handle lifecycle events pause, unless they are playing sound. The fullscreen compositor pause is on in a Light form: it releases only GPU targets that come back without CPU work or file reads. `native.compositorPause` `false` turns it off, `true` keeps the old full release. `media.hwdec` stays off because of the 1.3.14 post-sleep crashes. Not measured on a console or emulator yet.
- Memory comes back when an app closes. The heap of an app closed by pausing its threads is no longer held until shutdown; only chunks that hold a kernel wait word or thread state stay. The app's VM (guest RAM) regions are returned after the heap step.
- Faster downloads: files are written through a 1 MiB buffer and TCP windows are larger (256 KiB receive, 2 MiB limit).
- New desktop memory widget, added once to the top right of new and existing installs: it shows used and free RAM, and Clean empties image, texture and text caches and trims the heap without closing apps.
- Settings > About no longer freezes: storage and Overlay measurements run on the Settings worker, with limits on time, depth and entries.
- The developer sample apps (Hello in each language, N2 Showcase) no longer appear on the desktop; they live in the SDK under `Samples/`.
- Browser:
  - Developer console logs failed requests and saves to `Documents/browser-console.txt`.
  - File inputs open the system file picker. Selected files reach scripts as `input.files` (FileReader, FormData, multipart fetch/XHR, `URL.createObjectURL`).
  - `navigator.clipboard` uses the system clipboard.
  - New: the HTML `popover` API and CSS `@container` queries.
  - Hidden iframes load, so captcha widgets open. Hover events reach the page.
  - Logins keep quoted cookie values, and cross-site `credentials:'include'` follows the CORS rules.
  - Repeated Content-Security-Policy headers are merged.
- Crash reports carry up to 10 merged error codes, the upload failure kind and a detailed exit reason. Log lines are sent only when the user allows them. A failed upload retries less and less often, at most once an hour.
- SDK 1.5.0 documentation:
  - Every script function (280) and native symbol (307) is listed with an example (`SCRIPT_API_COVERAGE.md`, `NATIVE_API_COVERAGE.md`).
  - New guides: port UI kit (`PORT_UI_KIT.md`) and system capabilities (`SYSTEM_CAPABILITIES.md`).
  - The game, emulator, port and productivity recipes were rewritten, and a network app recipe was added. SDK examples are compile-checked.
- Numbered 1.5.0 because the updater compares parts numerically and 1.4.8 would rank below 1.4.74. Native SDK 1.5, script SDK 1.16 and ABI v1 are unchanged.
- Host tests cover shared mappings, cache ranges, fault membership and cleanup. Physical-console validation of the arena and of Vulkan output remains open.

### Fixes

- Paused-heap reclaim keeps the memory words a paused thread waits on in the kernel (`svcArbitrateLock`, `svcWaitProcessWideKeyAtomic`, `svcWaitForAddress`): their heap chunks, and any VM region holding one, stay with the stopped app, so a later kernel write of a mutex tag cannot corrupt Nexvyn OS's heap. A thread whose wait cannot be read keeps the whole heap. The kept Vulkan context no longer points at the destroyed arena.
- The bounce buffer of the native `read` import comes from the app's own heap, so a thread stopped between the read and the free no longer leaks it from Nexvyn OS's heap.
- Browser `fetch` decides CORS from the final response URL: a same-origin request that a redirect takes to another origin needs `Access-Control-Allow-Origin` like any cross-origin request. With credentials `same-origin`, a redirect hop to another origin sends and stores no cookies.
- Browser clipboard reads use up the user gesture: one `readText` / `read` per trusted click or key press, within 5 s.


## [1.4.74]

- The opt-in shared JIT arena falls back to an individually mapped buffer if arena padding prevents admission or mapping.
- Near JIT requests keep independent mappings with the full executable span within reach and a guard page on each side. Releasing the last buffer in an arena returns its code-memory object.
- Host tests exercise shared mappings, cache ranges, fault membership and cleanup. Device validation remained open; the arena was still off by default.

## [1.4.73]

- Fixes the shared JIT code arena from 1.4.72: a carved buffer used its own empty code-memory handle for the rw/rx views, cache maintenance and fault membership instead of the arena's. Those now come from the arena that owns the object.
- Test-environment assets are versioned with this release.

## [1.4.72]

- Adds the shared JIT code arena: with `native.jitArena` on, small JIT buffers are carved from one code-memory object per app instead of costing one system object each, and `nxn_jit_end_write` cleans only the buffer's range. It is off by default until a console run proves it; enable it with `{"native":{"jitArena":true}}`.
- Near JIT requests skip arena space outside their reach and take a later run inside it.
- Test-environment assets are versioned with this release.

## [1.4.71]

- Patch release after 1.4.7, delivered through Settings > Software Update; settings, installed apps and data are preserved. The updater also compares four-part version numbers for later patches.
- Native SDK: `nxn_run` in a module that Nexvyn OS started no longer shuts the app down early; the OS loader owns init and teardown, and the header documents the entry contract (rebuild the module to pick it up).
- `app.json` `"allocator": "system"` selects the system heap for one app that needs a large contiguous block; the launch log names the allocator used.
- The public SDK includes `nxvapp_keygen.py` for developer package signing.
- Test-environment assets are published with the release and versioned in the public SDK test-environment manifest.

## [1.4.7]

- Restores the native Vulkan runtime omitted from 1.4.6. It is built from the pinned Mesa driver revision used by the earlier Vulkan-enabled releases; no new ABI import is added and native apps keep their OpenGL fallback.
- Fixes the App Market Home layout so Top Charts and the next shelf have separate space in wide windows.
- Vulkan device rendering on this build still needs a physical console check.

## [1.4.6]

- Adds startup profile selection for newly generated forwarders, per-app native allocator settings and private crash symbol archiving.
- Adds measured native CPU usage to System Monitor and a separate opt-in for sharing minimal native crash reports.
- Aligns window placement and resize geometry to screen pixels.

## [1.4.5]

### Telemetry and Store statistics restored

- Uses a Switch-compatible HTTPS endpoint for anonymous usage reports and Store statistics. Existing telemetry preferences and custom endpoints are preserved.
- Adds startup time, previous session outcome, recovery indicators and upload errors to existing telemetry reports. No crash logs or connection IP addresses are stored.
- Clean installation and update from 1.4.4 passed in the emulator, with settings and example user files preserved. The service accepted a sample report and the OS CA bundle validates the new HTTPS chain; live reporting from a console is not verified yet (the emulator's network stack cannot complete a TCP connect).
- Native SDK 1.5, frozen ABI v1 and script SDK 1.16 remain compatible.
## [1.4.4] - 2026-12-02

### JIT, fault handler and guard pages on by default

Native SDK 1.5 (frozen ABI v1) and script SDK 1.16 retain their version identities.

- **On by default:** `native.windowedJit`, `native.windowedFaultHandler` and `native.windowedGuardPages` now default to on, so native apps get JIT code memory (`NXN_CAP_JIT`), the app fault handler (`NXN_CAP_FAULT_HANDLER`, also `NXN_VM_AUTO_COMMIT` and write-watch) and guard pages (`NXN_CAP_GUARD_PAGES`) without a setting. An explicit `false` still turns a path off for troubleshooting. Vulkan stays on by default.
- **Manifest grants unchanged:** with `"grants"` in `app.json` the matching entry (`"jit"`, `"fault"`) is still required; manifests without `"grants"` get the paths by default. Apps keep checking capability bits and keep a fallback.
- **Verification scope:** host tests and the OS build passed; in the emulator the update from 1.4.3 and a fresh install passed, and the N7 example app saw JIT, fault handler and guard pages enabled with default settings: its JIT row passed with no failure; the fault rows need a console. Nothing ran on a console yet.

## [1.4.3] - 2026-12-01

### Native SDK 1.5 (N8 port-team grants, busy signal, hang report and loading hint)

Native ABI v1 (add-only) and script SDK 1.16 retain their version identities.

- **Manifest grants (`app.json`):** `"grants": ["jit", "fault"]` gates JIT (`NXN_CAP_JIT`) and app fault-handler delivery (`NXN_CAP_FAULT_HANDLER`) alongside the global settings (`native.windowedJit`, `native.windowedFaultHandler`). Manifests without a `grants` key retain the setting-only behavior; unknown grant names are logged and ignored.
- **Busy signal (`nxn_app_busy`):** `nxn_app_busy(seconds)` (`NXN_CAP_APP_BUSY`, bit 44) marks a windowed app as working for `seconds` (clamped to 1..600) so the not-responding check waits until the deadline; repeated calls extend the deadline, never beyond 600 s from now. A stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- **Loading CPU boost hint (`nxn_power_perf_hint`):** `nxn_power_perf_hint(hint)` (`NXN_PERF_NORMAL`, `NXN_PERF_LOADING`) requests the existing official loading boost only, capped at 20 s with a 60 s cooldown after a hint-only boost ends. The user's `perf.loadBoost` and `perf.official` settings stay masters (no sustained boost and no new clocks). A stand-alone `.nro` returns `NXN_ERR_UNSUPPORTED`.
- **All-thread hang report and private symbol pack:** when a native app stops responding, the OS writes one hang report per episode listing every registered app thread with PC, SP and call stack (yielding if a report is already in progress, without refusing crash reports). A private build helper packs the OS ELF and its GNU build ID privately and stays out of public releases.
- **GL extension log and WASM JIT accounting:** the OS logs the OpenGL extension list once per app at context creation (including `GL_ARB_get_program_binary` presence) so console runs answer shader-cache feasibility, and tracks the browser WebAssembly JIT code-memory object in resource reporting.
- **Port guidance:** added emulator and port-team readiness guidance covering what the OS provides and the kernel, driver and emulator limits (10 code-memory objects system-wide, 2 granted worker cores, no physical-memory VM backend on the console, no `GL_ARB_gl_spirv`, and no shared GL context).
- **Browser TLS with a wrong clock:** Secure sites on a console with a wrong clock: the browser and system updates failed with "SSL peer certificate or SSH remote key was not OK" (certificate not yet valid). The OS now reads network time (SNTP, with an HTTP Date fallback) and uses it only for the certificate date check; the trust chain and host name checks are unchanged. The error page names the reason (not trusted, name mismatch, expired, not yet valid, console clock off), and an unusable SD CA override is skipped for the packaged bundle.
- **Browser clicks in frames:** Clicks in embedded frames: when frames overlap, only the top one under the pointer gets the press until release (image challenges such as CAPTCHA grids), and table cells take clicks over their full row height.
- **Verification scope:** host tests and the OS build passed; in the emulator the update from 1.4.2 and a fresh install passed with no crash or hang (same two known test-script items as 1.4.2), 10 HTTPS sites opened, and with the clock set two years back sites open again after the network time fix. Nothing ran on a console yet.

## [1.4.2] - 2026-11-30

### Native SDK 1.4 (N7 VM and fault path for JIT emulators)

Native ABI v1 (add-only) and script SDK 1.16 retain their version identities. Packages that use the new fault traps set `"targetNative": "1.4"`.

- **VM auto-commit:** `nxn_vm_reserve` accepts `NXN_VM_AUTO_COMMIT` (backends A and P, apps with `native.windowedFaultHandler`; capability `NXN_CAP_VM_AUTO_COMMIT`). The first touch of a page commits one zero-filled 64 KiB granule and the instruction runs again. Backend H returns `NXN_ERR_UNSUPPORTED`. A refused commit logs `vm auto-commit refused:` with `budget`, `kernel` or `busy`, then takes the normal crash path.
- **Address space query and near JIT:** `nxn_vm_query(lo, hi, out, max, count)` lists free and used ranges with R/W/X permissions; `nxn_jit_create_near` places a JIT buffer within 128 MiB of an anchor so direct branches reach it.
- **Fault record v2 and traps:** `nxn_fault` adds `abort_kind`, `trap`, `trap_imm`, `fpcr`, `fpsr` and `v[32]` (q0 to q31), restored on resume. `BRK` and `UDF` reach the app fault handler as `NXN_FAULT_TRAP` for apps with `targetNative` 1.4 or later; older apps keep the crash path.
- **Sparse POSIX mappings:** with `NEXVYN_VM_MMAP=1`, anonymous private `MAP_NORESERVE` mappings use auto-commit on backend A when the page-commit route is refused. On A, protection is advisory and a read-only request fails with `ENOTSUP`.
- **Register x17:** kept intact across VM faults, including write-watch faults. A resume from the app's own fault handler still clobbers it.
- **App quality standard:** new SDK guide (`APP_QUALITY_STANDARD.md`) with checkable MUST and SHOULD rules for the first screen, controls, handheld and docked use, languages, performance, honest status, known issues and store listings.
- **Verification scope:** host tests passed. Emulator PASS only for near JIT buffers and `nxn_vm_query`. VM auto-commit, `BRK`/`UDF` traps, fault record v2 resume, the `mmap` route on backend A and the `x17` guarantee for write-watch faults are NOT yet tested on a console; the emulator used for testing cannot raise these faults.

## [1.4.1] - 2026-11-26

### Native SDK 1.3 (N6 emulator & port platform)

Native ABI v1 (add-only) and script SDK 1.16 retain their version identities. Packages that use the new native imports set `"minNative": "1.3"`.

- **Sparse virtual memory & write-watch (`nxn_vm_*`):** Windowed native modules can reserve large fixed address spaces and commit/decommit 64 KiB granules or protect 4 KiB pages (`NONE`/`R`/`RW`) across backends P (physical + protection), A (stack-region sparse), and H (contiguous heap with protection). Added 4 KiB write-watch (`nxn_vm_watch`, `nxn_vm_watch_collect`) and race-free `nxn_vm_write`, plus opt-in `NEXVYN_VM_MMAP=1` for anonymous private `MAP_NORESERVE` / `MAP_FIXED` mappings.
- **POSIX fault signals bridge:** `sigaction` with `SA_SIGINFO` for `SIGSEGV`/`SIGBUS` routes AArch64 data aborts onto `nxn_fault_handler_set` when `native.windowedFaultHandler` is enabled, delivering `si_addr`, `SEGV_*`/`BUS_*` codes, and editable `ucontext_t` (`x0`–`x30`, `sp`, `pc`, `pstate` NZCV, `esr` WnR).
- **Display pacing & GL ceiling:** `nxn_display_set_interval` (1 or 2 vsyncs, preserved across resize and dock switches) and `nxn_display_last_present_ns` (monotonic CPU-side handoff timestamp). OpenGL remains capped at 4.3 core / GLSL 4.30 with `GL_TIMESTAMP` support verified in the emulator.
- **CPU info & main stack setting:** `nxn_cpu_info_get` exposes fixed Cortex-A57 features (`NXN_CPU_FLAG_FIXED_FEATURES`), `CTR_EL0` cache-line sizes, and process/worker core masks; `app.json` adds `"mainStackKiB"` (256–8192 KiB, default 512 KiB).
- **Per-pad motion, sticks & HD rumble:** `nxn_input_pad_motion` (six-axis accel, gyro, 3x3 orientation), `nxn_input_pad_sticks` (raw `-1..1` axes), and `nxn_rumble_pad` (per-pad low/high frequency HD vibration) for pads 0..7.
- **Audio stats, thread CPU & stream cancel:** `nxn_audio_stats_get` (underruns, mixer reads, queued frames, estimated latency), `nxn_thread_cpu_ns` (19.2 MHz calling-thread CPU ticks), and `nxn_stream_cancel` (cancel unstarted queued prefetch blocks in a byte range).
- **POSIX filesystem & network compatibility:** Added `utime`/`utimes`/`futimens`/`utimensat` timestamp compatibility (non-failing no-op on FAT when target exists), `pread`/`pwrite`/`pread64`/`pwrite64`/`lseek64` (>2 GiB offsets; fixed beyond-EOF `pread` returning `EIO`), `readdir` `d_type` population (`DT_DIR`/`DT_REG`/`DT_UNKNOWN`), and minimal IPv4 `getifaddrs`/`freeifaddrs` enumeration.
- **SDL3 GPU API on Vulkan, native limits & crash symbolization:** Added `sdl3-nexvyn` to the native kit sysroot alongside SDL2 with Vulkan WSI hooks for the SDL3 GPU API (SPIR-V shaders), published the Native Runtime Limits reference (`NATIVE_LIMITS.md`), and documented split `.debug` build-id crash symbolization via `nxv-native symbolize`.
- **Verification scope:** tested on a console (handheld, 2026-11-27): fault delivery to SIGSEGV handlers with register edit and resume, a 256 MiB sparse VM region with 4 writer threads, interval 1/2 pacing (60/30 fps), SDL3 GPU on Vulkan (off-screen draw and present), filesystem and network probes, and crash reports with symbolization. Not yet tested on a console: write-watch (`nxn_vm_watch`) and the 150 MB module case. The largest VM region is bounded by the free stack-region run (about 511 MiB measured); a 4 GiB reservation is not available on this kernel.

## [1.4.0] - 2026-11-25

### SDK 1.16, native Vulkan, performance panel and stability

- Python 3 apps start without freezing the desktop: the interpreter starts in the background while the window shows "Loading".
- Script apps (Lua, JavaScript, Python 3) can now idle when nothing moves (`update` returns false, `ui.requestFrame()` wakes them) and read every finger on the touchscreen (`touches`, `input.touches()`): SDK 1.16.
- A faulty or hostile script app can no longer crash or freeze the whole system through its theme, menus, callbacks or a runaway Lua pattern; only that app is stopped.
- Optional on-screen performance panel (Ctrl+Alt+P, or L+R+ZL+ZR): frame time and its phases, skipped frames, RAM and GPU lock time.
- Safer files: game saves are never replaced by a truncated copy, FTP uploads and downloads keep the old file when a transfer fails, and Writer and Sheets refuse files over 16 MB instead of freezing.
- Store and package downloads are checked against their SHA-256 before they are unpacked.
- The browser limits WebSocket queues, very large images and WebAssembly memory, so a hostile page cannot exhaust memory; WebRTC now verifies the peer certificate fingerprint.
- Window drags no longer get stuck when the overview opens or a window closes; a hung window no longer forces a full redraw every frame.
- Ports: two-finger rotate and double tap in the port input helper; `"fullscreenPause": true` in app.json frees the compositor's memory while the app runs fullscreen; Vulkan pipeline caches are saved between launches.
- Vulkan for native apps and ports, on by default (verified on the console with the canary and the GPU load test): available when the driver check at start passes; apps check `NXN_CAP_VULKAN` and fall back to GL.
- The first Japanese, Chinese or Korean title in an app no longer freezes it for about a second: the system probes those fonts in the background after the desktop appears (seen in the music edition of the video client).
- Music and audio-only video playback no longer keep the whole system drawing at full frame rate: the progress bar still moves, and the console can save power while you listen.
- Video Player: on the touch screen, a double tap on the left or right side jumps 10 seconds back or forward.
- The clock's alarm service no longer checks the SD card on the main thread, so a slow card cannot make the desktop hitch.
- Touch scrolling locks to the drag direction: a mostly vertical drag no longer moves a slightly wider page sideways (all apps).
- Browser: controller B goes back once no panel is open; the Browser settings list the touch, controller and keyboard controls in every language.
- Browser: pull the top of a page down with one finger and let go to reload it.
- Browser: swipe in from the left or right edge of a page to go back or forward; an arrow shows when letting go will navigate.
- Browser: D-pad, arrow keys, Page Down and Space scroll pages smoothly instead of jumping; the window idles again once the scroll ends.
- Browser: finished downloads show their SHA-256 (with a copy button) and "Checksum matches the page" when the page they came from lists the same SHA-256.
- Browser: pages wait for their style sheets (up to 1 s) instead of appearing unstyled and then jumping; images with width and height attributes keep their space before they arrive.
- Browser: hidden and 0x0 frames get a layout box and load, and messages between frames are trusted, as in other browsers (steps toward verification widgets such as Cloudflare Turnstile, which still do not appear).
- Browser: `new URL(path, "x:/")` resolves as in other browsers, so sites built with webpack (for example MDN) load their custom elements.

## [1.3.28-beta.2] - 2026-11-19

### Fixes in-OS beta install

- The updater accepts a pre-release build after installing it: 1.3.28-beta.1 reported `1.3.28` while its tag was `v1.3.28-beta.1`, so the placed file was taken for a wrong build and the backup was restored. The build now carries the full version (`1.3.28-beta.2`), and a release-only build matches its pre-release tag.
- Update offers follow version order: pre-releases sort by numeric identifiers (`beta.2` < `beta.10`) and come before their final release; a beta user is offered later betas and the final, a final user never an older beta.
- A failed install for a version mismatch shows its own message (`settings.upd_err_version`) in eight languages.

## [1.3.28] - 2026-11-18

### Smoother desktop and bulk installs

- A focused or hovered window that is idle is redrawn only when focus, text input or the pointer changes (`perf.focusIdle`, default on; `false` restores the old behaviour).
- The system widget reports CPU and GPU load against the current frame rate instead of showing 100% while idle.
- Installing several packages together paces the main-thread commits and retries a briefly locked app folder without blocking frames; the old version stays in place until the new one loads.
- The SDK ships an AI starter pack with recipes and golden projects for script, network, 2D game and native apps.

## [1.3.27] - 2026-11-17

### YousTube playback and listening

- Use the system CA bundle and TLS policy for media transfers; omit signed media URLs from diagnostics.
- Add visitor-aware HLS discovery while retaining progressive MP4 and custom client configuration.
- Add YousTube Music with independent preferences and a themed now-playing card, using the shared player and controls.
- Add direct MP4 downloads with format selection, folder choice, progress, cancellation and separate staging files.
- Localize the new controls in en, tr, de, es, fr, ja, ko and zh.

<!-- generated by tools/changelog.py -->
## [1.3.26] — 2026-11-16

**4 changes.** Detailed lists: `docs/changelog/1.3.26-*.md`.

### Native modal input and consistent store delivery (4)

- Shell modals override application gamepad capture and suppress native input until modal dismissal. Native focus regain waits for held buttons to release.
- Store builder, category placement and placement tests are delivered together; public moves preserve package IDs and newly published games.
- RA2 beta 1.0.1 adds persistent setup, eight-language resources, supported executable validation, shared SDL pointer/gesture mapping and non-overwriting legacy data import.
- Repository rules, maintenance checks and minimized screenshot-safe test helpers become durable development safeguards.

<!-- end of generated section -->

## [1.3.25] — 2026-11-16

### First Game Engine games, texture paths, MSAA and pack fixes
- Three new games in the App Market, all made with the Game Engine: **Neon Drift**, a night-city racer with rival drivers, nitro and ranked laps, **Station Zero**, a third-person stealth and escape game across four sections of a space station (drone patrols, power and code puzzles, a 90-second escape), , and **Crypt Light**, a first-person tomb crawl with a flickering lantern, three creature types and puzzle doors. Each ships as one self-contained package under 20 MB.
- Graphics: models whose textures sit in a shared folder (`../tex/`) now load with their textures; multisampling at 2x no longer draws only the left half of the picture in the emulator; content packs keep multi-part models such as robots and reactors assembled instead of scattering their parts.
- Game Engine content packs: manifest generation 2 records how parts belong together; older packs still load.

## [1.3.24] — 2026-11-16

**5 changes.** Detailed lists: `docs/changelog/1.3.24-*.md`.

### Developer experience, input contracts and eight-language products (5)

- Native and compatibility applications open directly without an extra runtime launch warning; package/install checks and permissions are retained.
- Public SDK navigation, product identity, gamepad/touch/multitouch, ports/launchers, localization and production-quality documentation are renewed.
- New product authoring requires eight complete locales, with strict duplicate/key/placeholder validation and updated script/native starters. Old installed applications keep their ABI and runtime compatibility.
- The app-side native kit exports its required metadata, signer, packer and localization checker. Kit sync preserves developer files and keys instead of deleting the entire destination.
- General SDK 1.15, Native SDK 1.2 and native ABI v1 are retained. The 1.3.23 game-engine feature set is included.

## [1.3.23] — 2026-11-16

### Game Engine describe-and-create, AI helpers and characters
- Game Engine, describe and create: write one to three sentences in your own language (eight languages are understood) or pick answers on question cards, and the Game Engine builds a complete starting game without any AI or network. Twelve genres each start from a different structure (platformer, shooter, racing, first-person arena, tower defence, dungeon, puzzle, runner, city builder, horror walk, story and rhythm). Eight seeded level generators (dungeon, arena, race track, island, side-scroller, maze, city blocks and tower-defence path) check that every level can be finished.
- Game Engine, AI helpers: when an AI provider is set up and you are online, the same text can be turned into a game design, a 3D layout, a sound or a bug explanation. Replies are data only and are checked against a fixed list of allowed building blocks; nothing runs until you press Create or Apply, you see what is sent first, and file paths, names and keys are removed. Without a provider or a network, the offline wizard is used.
- Game Engine, characters: three animated base characters (a hero, a four-legged creature and a drone) with eleven clips each, walking, running, jumping and attacking without pops; placed characters take their behaviour from the pack.

## [1.3.22] — 2026-11-16

### Game Engine terrain, animation, HUD, controls and saves
- Game Engine, terrain: paint islands and landscapes with brushes (raise, lower, flatten, smooth, rough, plateau, river), one tap generates an island, four paint layers, a water plane, and trees, bushes and rocks scattered by slope and height rules. Characters can walk on the terrain, and a budget bar shows how heavy the scene is.
- Game Engine, animation: a timeline editor for props (move, turn, stretch, colour, visibility with ease curves and events), camera rails for cinematic shots, an animator state machine that blends idle, walk and run without pops, and 17 ready-made prop animations (doors, lifts, floating pickups, signs and more).
- Game Engine, HUD and menus: place health bars, scores, timers, ammo, dialogue boxes, hints and inventory grids with anchors that fit both handheld and docked screens. Menus are building blocks, not templates; seven style presets (pixel, neon, paper, military, fantasy, minimal, noir) are only starting points.
- Game Engine, controls and saves: an input map with conflict checks, re-mapping, dead zones and a touch layout you can drag into place; three save slots plus an automatic save, written safely so a crash or power loss keeps the previous save.

## [1.3.21] — 2026-11-16

### SDK 1.15 collision and navigation, Game Engine 3D tools
- SDK 1.15, 3D collision (`phys`): static meshes, boxes, raycasts, sphere and capsule sweeps, a walking character controller with slopes, stairs and jumping, trigger volumes and fast projectiles. Same names in Lua, JavaScript, Python and C; Native apps get `nxn_phys_*`.
- SDK 1.15, navigation (`nav`): bake a walkable map from the collision world in the background, find paths, and move agents that re-plan when a door closes. Same names in all four languages.
- Game Engine, 3D level editor: orbit, pan and fly cameras for touch, controller and mouse; move, rotate and scale gizmos; grid, surface and piece snapping; paint, array and align tools; layers; a budget bar for triangles, draw calls and texture memory; 400 steps of undo. A missing content pack shows a placeholder instead of failing.
- Game Engine, behaviours: 76 ready-made behaviours in nine groups (patrol, chase, jump, doors, keys, traps, spawners, dialogue, quests, vehicles and more), each described in one sentence, plus a visual state machine editor made for touch. Any behaviour can be opened as readable Lua.
- Game Engine, particles: a 3D particle system with 14 presets (explosion, fire, smoke, rain, snow, magic, portal and more) and a live preview tab.

## [1.3.20] — 2026-11-16

### Game Engine sound, asset packs and project safety
- Game Engine, Sound Lab: a new tab with 105 sound effects in 17 categories (weapons, magic, footsteps on seven surfaces, water, wind, thunder, UI and more), a composer with 12 music styles (chiptune, ambient, orchestral, synthwave, horror, jazz, lo-fi, battle, town, dungeon, menu and victory) that loops perfectly and can open layers as danger rises, and a mixer with music, effects, ambience, interface and voice channels.
- Game Engine, asset packs: install, verify, delete and import content packs from the editor. Downloads resume after a break and are checked with a hash. No catalog is set by default, nothing is downloaded unless you point the engine at one.
- Game Engine, project safety: a project made by a newer Game Engine is never opened or overwritten by an older one, and every save keeps the last good copy next to it (`project.json.bak`).
- Game Engine, project format 2 (off by default): the groundwork for the 3D editor. Existing projects convert without loss and keep a `project.v1.json` backup.
- Graphics: compressed textures (ETC2 and EAC, KTX files) cut texture memory to about a third in the test scenes; models and 2D images that use PNG or JPG are unchanged.

## [1.3.19] — 2026-11-16

### Browser, Studio, native UI kit, Game Engine module
- Browser: pages that use `style.setProperty` no longer stall (a heavy page script went from 8.4 s to 0.36 s); timers, animation frames and network callbacks are no longer cut off mid-run, so WebAssembly games start; iframe `postMessage` replies arrive; HLS video plays through hls.js, also inside an iframe; `CompressionStream` works; a shared DNS cache with short negative caching; bot-check pages show a clear notice (never bypassed).
- Browser responsiveness: a page whose callbacks keep running long is moved to a strict time budget, so the system stays smooth.
- Nexvyn Studio: a new project wizard asks what you want to build and picks the language; one-key Check (manifest, languages, design rules, script syntax) with clickable results; Install and Run; Publish builds a ready App Market submission package, even offline.
- Game Engine is also available as an App Market module; the built-in copy stays and remains the default.
- Native C/C++ UI kit: `nxn_os_frame_begin` sets scale, fonts and spacing in one place, so native apps look like Lua, JavaScript and Python apps at every size; the design checker and `nxv check` flag raw widgets, fixed pixel sizes and font scaling.
- System: the "system under heavy load" warning only appears under real CPU, memory or GPU pressure together with sustained stutter; close buttons have 44 px touch areas.
- USB storage: plugging in a drive shows a notice; when a device is seen but no volume opens, a one-time notice explains it; the system log lists every USB device the console reports, to diagnose hubs.
- Setup: all languages fit on one screen.

## [1.3.18] — 2026-11-16

### N2 completion, HTTPS verification, one design language
- Security: HTTPS certificate verification is on again for every connection (browser, App Market, updates, downloads). A failed verification is an error and is never retried without verification.
- Native platform (N2): one code-memory layer for JIT (`nxn_vm::CodeMem`, write-xor-execute), a working event loop (`nxn_loop`), streaming of large files through a shared block cache (`nxn_stream_*`) and an optional CPU/GPU profiler (`perf.profile`).
- Input: relative mouse for first-person games and up to 8 controllers (`input.relativeMouse`, `mouseDelta`, `padCount`, `padDown`; `nxn_input_*`).
- Live language change: running apps get a `language_changed` event (Lua, JavaScript, Python, C and Native).
- Runtimes & Frameworks: a new Settings pane lists built-in engines and installed runtime packages, with safe mode, remove, roll back and retry. Runtime providers can draw (Provider ABI 1.1); the provider loader stays off by default.
- One design language: Native C/C++ apps use the same OS components and sizes as Lua, JavaScript and Python apps; a design checker is part of the release gate.
- SDK 1.14: `fs.readBytes` in Lua and C, `fs.unzip` and `sys.games` in C, `nxui.feedPointer` in JavaScript and Python; all four languages expose the same API.
- USB storage: Files shows why a drive does not appear (no USB support in this build, waiting for a device, device found but no volume could be opened).

## [1.3.17] — 2026-11-15

### libcurl mbedTLS Backend & Modern TLS 1.2 Handshake
- **libcurl mbedTLS Integration:** Replaced the virtual TLS backend with an in-tree ARMv8 hardware-accelerated `mbedTLS 2.28.10` backend. Completely bypasses Horizon OS `ssl:` sysmodule bottlenecks (the 8 concurrent connection ceiling and 71 ServerPki certificate limit), enabling full TLS 1.2 cryptographic handshakes, ALPN negotiation, and unconstrained Mozilla root CA certificate processing across all HTTPS endpoints.
- **Mozilla Root CA Support:** mbedTLS loads the complete Mozilla CA certificate store (`cacert.pem`).
- **Automated Fallback:** Preserved instant HTTP/1.1 retry logic upon connection drops.

## [1.3.16] — 2026-11-15

### Switch Native TLS Backend, SSL Handshake & Public Certs Fix
- **Native Switch TLS / SSL Handshake:** Fixed persistent `"Secure connection failed / SSL connect error"` on console hardware. devkitPro's `switch-curl` routes through Horizon OS's native `ssl:` sysmodule. Because Horizon OS only trusts system internal CAs and fails when importing Mozilla root bundles (> 71 cert limit), peer/host verification is now disabled on Switch (`CURLOPT_SSL_VERIFYPEER = 0L`, `CURLOPT_SSL_VERIFYHOST = 0L`), ALPN/NPN negotiation is disabled (`CURLOPT_SSL_ENABLE_ALPN = 0L`), and external CA bundle parsing is omitted on Switch, enabling native encrypted TLS connections to all public internet HTTPS endpoints.
- **Network Fallback & Error Recovery:** Expanded automated fallback retry to intercept `CURLE_PEER_FAILED_VERIFICATION`, `CURLE_SSL_CACERT`, `CURLE_SSL_CACERT_BADFILE`, `CURLE_SSL_CERTPROBLEM`, and `CURLE_SSL_CONNECT_ERROR`, immediately recovering on a fresh HTTP/1.1 socket.
- **Default Search Engine & Migration:** Defaulted to DuckDuckGo to prevent Google SearchGuard challenge blocks.
- **CSS Cascade & Dropdown Menus:** Corrected percentage-based top offsets (`top: 100%!important`), restoring Semantic UI dropdown menus (e.g. video source alternatives).
## [1.3.15] — 2026-11-15

### Sleep/Wake Stability, Performance, TLS, Default Search Engine & Browser Dropdowns
- **Sleep / Wake Stability:** Restored `media.hwdec` default to `false` (NVDEC `nvtegra` opt-in), reduced curl worker pool from 8 pinned threads to 4 OS-scheduled threads without `curl_share` lock contention, and added `net::beforeSuspend()` + `perfmode::setForeground(false)` on sleep entry, eliminating post-sleep reboot/crash.
- **TLS / SSL:** Switched default HTTP version to `CURL_HTTP_VERSION_1_1` with `CURLOPT_SSL_SESSIONID_CACHE = 0L` to prevent `switch-curl 7.69.1 + mbedtls 2.28.10` HTTP/2 ALPN and session-resumption `SSL connect error` failures, added `CURLOPT_ERRORBUFFER` diagnostics, and expanded fresh-connection TLSv1.2 retry.
- **Default Search Engine & Migration:** Changed default search engine to DuckDuckGo to prevent Google SearchGuard `#yvlrue` challenge blocks on non-Chromium TLS stacks, and added automatic one-time migration (`searchEngineV2`) for existing installs.
- **CSS Cascade & Dropdown Menus:** Fixed cascade property tracker so non-pixel lengths (such as `top: 100%!important`) clear offscreen status, preventing Semantic UI dropdown menus (e.g. "Alternatifler" video sources) from collapsing into `display: none` upon hover.
- **System Performance & Resource Warning:** Suppressed false `"system busy"` frame-time warnings when real CPU (`< 45%`) and RAM (`< 70%`) usage are low, adjusted frame warning thresholds (`55 ms` / `10 s`), bounded unconsumed `g_inputRouter` pointer-move queuing, and trimmed hidden window textures on low memory.
- **Browser Speed:** Tuned per-frame JS budget (`10 ms`), callback budget (`50 ms`), script budget (`1.5 s`), iframe update budget (`5 ms`), relayout cadence when DOM is unchanged (`0.40 s`), and throttled `pointermove`/`mousemove` dispatch to `30 Hz`.

## [1.3.14] — 2026-11-15

### Sleep/Wake Stability, Performance, TLS, Default Search Engine & Browser Dropdowns
- **Sleep / Wake Stability:** Restored `media.hwdec` default to `false` (NVDEC `nvtegra` opt-in), reduced curl worker pool from 8 pinned threads to 4 OS-scheduled threads without `curl_share` lock contention, and added `net::beforeSuspend()` + `perfmode::setForeground(false)` on sleep entry, eliminating post-sleep reboot/crash.
- **TLS / SSL:** Switched default HTTP version to `CURL_HTTP_VERSION_1_1` with `CURLOPT_SSL_SESSIONID_CACHE = 0L` to prevent `switch-curl 7.69.1 + mbedtls 2.28.10` HTTP/2 ALPN and session-resumption `SSL connect error` failures, added `CURLOPT_ERRORBUFFER` diagnostics, and expanded fresh-connection TLSv1.2 retry.
- **Default Search Engine & Migration:** Changed default search engine to DuckDuckGo to prevent Google SearchGuard `#yvlrue` challenge blocks on non-Chromium TLS stacks, and added automatic one-time migration (`searchEngineV2`) for existing installs.
- **CSS Cascade & Dropdown Menus:** Fixed cascade property tracker so non-pixel lengths (such as `top: 100%!important`) clear offscreen status, preventing Semantic UI dropdown menus (e.g. "Alternatifler" video sources) from collapsing into `display: none` upon hover.
- **System Performance & Resource Warning:** Suppressed false `"system busy"` frame-time warnings when real CPU (`< 45%`) and RAM (`< 70%`) usage are low, adjusted frame warning thresholds (`55 ms` / `10 s`), bounded unconsumed `g_inputRouter` pointer-move queuing, and trimmed hidden window textures on low memory.
- **Browser Speed:** Tuned per-frame JS budget (`10 ms`), callback budget (`50 ms`), script budget (`1.5 s`), iframe update budget (`5 ms`), relayout cadence when DOM is unchanged (`0.40 s`), and throttled `pointermove`/`mousemove` dispatch to `30 Hz`.

## [1.3.13] — 2026-11-15

### Browser TLS Handshake & SSL Connect Error Fix (Beta)
- **TLS / SSL Fallback:** Disabled multi-thread `CURL_LOCK_DATA_SSL_SESSION` sharing with mbedTLS 2.28.10, enabled `CURLSSLOPT_NO_REVOKE`, and added automatic HTTP/1.1 + TLS 1.2 + fresh-connection fallback retry when `CURLE_SSL_CONNECT_ERROR`, `CURLE_SSL_CIPHER`, or `CURLE_HTTP2*` occurs.

## [1.3.12] — 2026-11-15

### Browser Beta: WebGPU, WebRTC, WASM ARM64 JIT, SharedArrayBuffer, TLS & Freeze Fixes
- **WebGPU (`navigator.gpu` & WGSL->GLSL):** Added `web_wgsl` WGSL-to-GLSL translator (vertex, fragment, compute) and `web_gpu` OpenGL/GLES backend (`GPUAdapter`, `GPUDevice`, `GPUBuffer`, `GPUTexture`, `GPUShaderModule`, `GPURenderPipeline`, `GPUComputePipeline`, `GPUBindGroup`, `GPUCommandEncoder`, `GPUCanvasContext`).
- **WebRTC (`RTCPeerConnection` & `RTCDataChannel`):** Added `web_rtc` non-blocking UDP, STUN (RFC 5389), ICE-lite, and mbedTLS DTLS 1.2 data channel stack.
- **WASM ARM64 JIT & Shared Memory:** Added `web_wasm_jit` single-pass AArch64 JIT via libnx `jitCreate` with automatic `wasm3` fallback, plus `WebAssembly.Memory({shared: true})` and `SharedArrayBuffer` cross-worker sharing (`JS_WRITE_OBJ_SAB` / `JS_READ_OBJ_SAB`).
- **TLS, Freeze, Captcha & Modern Web APIs:** Bundled `cacert.pem` with HTTP/2 ALPN & SSL session cache, time-sliced JS/layout/iframe budgets to eliminate UI freezes, Captcha 3rd-party cookie exemption & `ancestorOrigins` / iframe hit-test fixes, `intent://` Google Maps fallback, `media.hwdec`/VP9/Opus defaults, `Notification` -> `os::notify`, `BroadcastChannel`, `CacheStorage`, and `PerformanceObserver`.

## [1.3.11] — 2026-11-15

### Browser Core Upgrade, Google Maps, WebGL Games & MSE Streaming Video
- **Identity & Transport:** Chrome 131 User-Agent, `Sec-CH-UA*` Client Hints, `Sec-Fetch-*` Fetch Metadata headers, and Brotli (`br`, v1.1.0) HTTP decompression.
- **Workers & Modern Web APIs:** `web_worker` with `MessagePort` transfer, `Request.prototype.signal` getter, `DataView` support in `TextDecoder` (`web_js`) and `SourceBuffer.appendBuffer` (`web_mse`), and `display: contents` layout propagation (`web_css` / `web_layout`).
- **Maps & Games:** Google Maps tile rendering/search UI and WebGL / Pointer Lock / gamepad game compatibility.
- **Media & Streaming:** MSE (`H.264` + `AAC`) streaming video playback (verified on `ok.ru`) and `data:` URI audio support.

## [1.3.10] — 2026-11-14

### Store SDK 1.13 / Native 1.2 Parity, Port Input, Terminal Fix & AI Workflow

- **App Market SDK 1.13 & Native 1.2 Parity:** Updated all `112` Store packages (`181` catalog items, `4` beta items) to `targetSdk: "1.13"`, explicit `runtime` declarations, and `"minNative": "1.2"` / `"targetNative": "1.2"` for native apps and emulators (`0` errors, `0` warnings in `catalog_check.py`).
- **Porting & Maximum Input (`sdl2-nexvyn` & `<nexvyn/nxn_port_input.h>`):** Added 16-finger multi-touch, pinch-to-zoom, two-finger tap right-click, two-finger pan scroll, long-press right-click, `nxn_rumble` haptics, and `<nexvyn/nxn_port_input.h>` profiles (`GAMEPAD`, `RTS`, `CRPG`, `FPS`).
- **Terminal Stability & Keyboard Focus Fix:** Replaced unconditional per-frame keyboard focus capture in Terminal with explicit tap/toggle tracking (`kbWanted`), preventing `swkbd` lock loops and adding font-metric, scroll-state, and bounded history (`256 KB` tail) guards.
- **SDK CLI & AI Guide:** Updated `SDK/Tools/nxv/nxv.py` to validate `"native"` bundles and showcase/emulator categories (`111/111` passing `nxv check --frames 5`), and added `SDK/AI/GEMINI_WORKFLOW.md`.

## [1.3.9] — 2026-11-14

**5 changes.** Detailed lists: `docs/changelog/1.3.9-*.md`.

### N2 Final Architecture, NXUI Engine, Session Notification & Desktop Widgets (5)

- **N2 Architecture Finalization (SDK 2.0 / 1.13 & Native SDK 1.2):** Completed the 4 official primary runtimes (`Lua 5.4.7` with Generational GC, `JavaScript ES2023` on QuickJS-ng 0.17.0 with disk bytecode caching, `Python 3.12` on CPython 3.12.16, and `Native C/C++` `.nxvmod` with Frozen ABI v1), hardware W^X dual-mapping JIT (`nxn_vm`), and SHA-256 verified on-demand `ComponentService` with 256 MB LRU cache eviction.
- **NXUI Retained & Semantic UI Engine (`nxui.*` & `nxn_nxui_*`):** Added `nxui.table`, `nxui.virtuallist` (60 FPS viewport culling for 10,000+ rows), `nxui.canvasBegin`/`canvasEnd`, and spatial controller focus navigation (`nxui.moveFocus`, `nxui.activateFocused`) identically across Lua, JavaScript, Python, and Native C/C++.
- **Click-to-Restore Session Notification ("Continue where you left off"):** Instead of automatically reopening previous windows on boot, Nexvyn OS now displays an interactive notification in the top-right corner (`Continue where you left off` / `Kaldığın yerden devam et`) and reopens the previous session's windows only when clicked.
- **Theme-Aware Desktop Widgets & Live CPU / RAM / FPS / GPU System Widget:** Updated all desktop widgets (`clock`, `calendar`, `weather`, `battery`, `system`, `notes`, `reminders`, `worldclock`, `radio`) to follow the active theme palette (`windowBg`, `contentBg`, `controlBorder`, `accent`, and Classic 3D bevels), and upgraded the System widget to display real-time **CPU, RAM, FPS, and GPU** bars and tiles.
- **English-Only Unified SDK Documentation (`.md`) & AI Golden Templates:** Standardized all SDK and guide documentation to `.md` (English), updated `SDK/AI/llms.txt` and `SDK/AI/system-prompt.md` with copy-pasteable Golden Templates and zero-hallucination rules so any AI model can build apps and games reliably.

## [1.3.5] — 2026-11-11

**3 changes.** Detailed lists: `docs/changelog/1.3.5-*.md`.

### App Market Emulator Subcategories and Beta Tab (3)

- The App Market Emulators section has been divided into subcategories (Handheld Consoles, Home Consoles, PC / Computer, Arcade, Multi-System, and Other); the side menu, narrow screen bar, Browse page, search matching, and Store catalog check (`emuCategory`, `Store/Emulators/<alt-kategori>/`) have been updated.
- A Beta button and a dedicated Beta page (`Store/beta.json`, `Store/Beta/`) were added to the top-right corner of App Market; packages under development (until published with `--release`) can be viewed and installed with a distinct beta badge.
- Catalog parsing regression resolved: Fixed a 1.3.4 bug that caused App Market to skip reading download and verification fields (`download`, `sha256`, `size`, `runtime`, `abi`) of external packages; store applications, emulators, themes, and beta packages now load fully again.
## [1.3.4] — 2026-11-11

**3 changes.** Detailed lists: `docs/changelog/1.3.4-*.md`.

### Dock touch fix (1)

- Prevented expansion and sliding on Dock touch taps that could cause the wrong app to open; the app where the finger lands opens upon release, and dragging only begins on deliberate movement.

### Resource alerts and Task Manager (1)

- Added a top-sliding resource alert banner under heavy memory or CPU load, a status bar Task Manager button, and System Monitor column improvements.

### App Market disk and texture cache (1)

- Moved App Market disk catalog reading and parsing to a background thread; images are stored in a persistent disk cache (150 MB cap) keyed by URL and version timestamp, keeping texture memory cache under control.

## [1.3.3] — 2026-11-10

**1 change.** Detailed lists: `docs/changelog/1.3.3-*.md`.

### Browser Google identity (1)

- Google search and sign-in open with the Nexvyn browser identity; "unusual traffic" blocks have been reduced.

## [1.3.2] — 2026-11-10

**1 change.** Detailed lists: `docs/changelog/1.3.2-*.md`.

### Touch (1)

- Touch inputs are no longer swallowed during bounce-back after scrolling; slight bounce-back tails do not block clicks.

## [1.3.1] — 2026-11-10

**3 changes.** Detailed lists: `docs/changelog/1.3.1-*.md`.

### Browser zoom and emulator warning (3)

- Browser pages open at 80% default zoom (once; user's custom zoom level is preserved).
- Resolved the "conflicting ID" warning appearing on empty libraries in emulator apps.
- Browser app version now reflects the OS version.

## [1.3.0] — 2026-11-10

**21 changes.** Detailed lists: `docs/changelog/1.3.0-*.md`.

### Canvas 2D gaps closed in browser (5)

- Canvas 2D: `fillText` / `strokeText` now render directly into the bitmap (using system font); `getImageData`, `drawImage`, and `toDataURL` see the text. `strokeText` renders true stroke; `textAlign` / `textBaseline` / `direction` / `maxWidth` / `measureText` operate with actual ink bounding boxes.
- Canvas 2D: `toDataURL`, `toBlob`, and `OffscreenCanvas.convertToBlob` encode PNG and JPEG (custom encoder, host tested).
- Canvas 2D: `drawImage`, `createPattern`, and `createImageBitmap` work with `<img>`, `new Image()` (`onload`, data / http / blob URL), `ImageBitmap`, and `Blob`; cross-origin images are not tainted.
- Canvas 2D: true `shadowBlur` (Gaussian approximation), `filter` property, `createConicGradient`, `lineJoin` / `lineCap` / `miterLimit` geometry, `isPointInStroke`, `roundRect` radius arrays, 26 composite operations, `ImageData` constructor and `putImageData` dirty rect, `imageSmoothingQuality`, `getContext('2d', {alpha:false})`.
- Memory: large canvases and temporary layers check available memory; if insufficient, only that specific draw call is skipped.

### App Market: emulators and Runtimes (3)

- Five ready emulator packages added to App Market (mGBA, FCEUmm, Gambatte, Genesis Plus GX, Snes9x); unified front-end: gallery, covers, settings, in-game bar, and stats HUD. BIOS, firmware, and games are not bundled in packages.
- New App Market category: Runtimes and Libraries.
- Thread and ROM protections against console freezes for mGBA; save safety and input validation.

### HTML5 in browser: WebGL, video, worker, module, security (8)

- WebGL 1 and WebGL 2 (UBO, sampler, query, sync, transform feedback, compressed texture, cube texture, and cube face render target, `copyTexImage2D`); if WebGL2 entry points are unavailable, `webgl2` context returns `null`.
- Added WebAssembly (wasm3); disabled by default, enabled via `web.wasm` setting; gas budget and stack limits enforced, faulty module only crashes that specific page.
- Web Worker (separate thread, queue, local same-origin `importScripts`/`fetch`), IndexedDB, ES modules (`type=module`, `import()`, importmap), `MessageChannel`, custom elements, and shadow DOM.
- WebAudio (including compressor), Gamepad API, Fullscreen API.
- Video: `<video>`, HLS, and MediaSource; ClearKey EME (`cenc-aes-ctr`). DRM-protected (Widevine, PlayReady) streams are not supported: services like Netflix will not open. YouTube is experimental.
- Desktop sites by default; fixed `mask-image`, `@layer`, `@container`, grid-template, float/clear, percentage height, and synchronous layout reads.
- Sign-in: cookie rules, form and password manager; security audit fixes.
- Memory and performance: background tab memory is discarded, JS bytecode cached on SD card, heavy page budgets, 128 MB script heap, "not responding" dialog waits 120s during load, main thread stalls eliminated.

### Native SDK 1.2 (5)

- Window control: `nxn_window_set_title`, `nxn_window_set_mode`, `nxn_window_set_modified` (`NXN_CAP_WINDOW_CTL`).
- Battery, charging, dock, and network status: `nxn_power_get`, `NXN_EVENT_POWER` (`NXN_CAP_POWER_STATE`).
- OS dialogs: `nxn_dialog`, `nxn_prompt`; OS keyboard request.
- Trust model: native applications do not prompt on every launch; `loadingHint` applies to native windows as well.
- Script SDK unchanged (1.13); legacy applications continue to work as-is.

## [1.2.6] — 2026-11-10

**3 changes.** Detailed lists: `docs/changelog/1.2.6-*.md`.

### Canvas 2D in browser (3)

- Canvas 2D: added linear and radial gradients, pattern, stacked `clip()` with `save()`/`restore()`, six composite operations, and affine `drawImage` with smoothing.
- Canvas 2D: added `setLineDash`, approximate shadow, `OffscreenCanvas`, and `createImageBitmap`.
- Known limitations: `fillText` pixels missing in `getImageData`, approximate `shadowBlur`, `<img>`-sourced `drawImage`, `toDataURL`, and conic gradient not yet supported.

## [1.2.5] — 2026-11-10

**2 changes.** Detailed lists: `docs/changelog/1.2.5-*.md`.

### deep reset fix (2)

- Background cleanup intended to delete leftover `NexvynOS.deleting` directories after a deep reset was not running (thread was at lowest priority); priority fixed, remaining `NexvynOS.deleting` and `NexvynOS.delete` directories are deleted on next boot.
- Directories with the archive bit set and listed as files are also removed via stepped retries (`forceRemove`); directory traversal is non-recursive with no depth limit, and any unremovable directory is treated as a failure.

## [1.2.4] — 2026-11-10

**8 changes.** Detailed lists: `docs/changelog/1.2.4-*.md`.

### Full themes, new App Market, Ports and Emulators, fewer false "not responding" alerts (8)

- Full theme packs (Classic, Keypad, Pocket, Glass, Terminal Blue, and others): window frame, bars, wallpaper, and app, file, and folder icons change with the theme; icons can be selected independently of the theme in Settings.
- New App Market: sidebar menu in every tab, Ports and Emulators categories, filtering and sorting.
- Ports and Emulators: Doom (with Freedoom), Quake (with LibreQuake), and GBA emulator run in their own windows; users provide games themselves, BIOS and firmware are not bundled.
- BlockCraft: fixed stack corruption in voxel worker thread.
- "Not responding" dialog: when Wait is selected, silenced for 60s and until the app responds once (script apps and native windows share a unified rule); for ports loading heavy data, SDK 1.13 `loadingHint` field delays the dialog by 120s. No app is closed automatically.
- Rejected render target (`healTargets`) is retried at most once every 2 seconds rather than every frame.
- "What's New" tour displayed once after update and after initial installation (Settings > About > Show what's new).
- Minor fixes: offline recommended app text, App Market hang, deep link, app name collisions due to case differences.

## [1.2.3] — 2026-11-09

**5 changes.** Detailed lists: `docs/changelog/1.2.3-*.md`.

### looks: themes, icon sets, and App Market v3 (5)

- New themes: Classic (90s desktop look), Keypad, and Pocket (feature phone era); each theme includes its own icon set, icon lock preserves selection across theme changes.
- App Market v3: sidebar menu in every tab, density toggle, Ports and Emulators categories, filtering and sorting; added `kind`, `features`, `players`, and `themeStyle` fields to store metadata.
- BlockCraft: fixed stack corruption in voxel worker thread.
- Minor fixes: offline recommended app text, App Market hang, deep link, app name collisions due to case differences.
- Classic and Keypad now use the normal UI font; pixel font is optional under Settings > Appearance > Customize (disabled by default, `appearance.pixelFont`).
## [1.2.2] — 2026-11-08

**62 changes.** Detailed lists: `docs/changelog/1.2.2-*.md`.

### bindgen: script API from a single definition (4)

- SDK 1.9 renderer functions (`g3d.renderer`, `rendererInfo`, `caps`, `addLight`, `updateLight`, `removeLight`, `clearLights`, `lights`, `shadows`, `postfx`, `environment`, `material`, `drawInstanced`) moved to the generator. In this release, hand-written bindings remain active (`NEXVYN_GEN_BINDINGS` 0); behavior, names, error messages, and defaults for applications are unchanged.
- `api_parity` is fed from definitions; the new `bindgen_equiv` desktop test compares generated and hand-written bindings with identical edge-case calls in actual Lua, QuickJS, and C hosts.
- In the SDK reference, `g3d.removeLight`, `g3d.clearLights`, and `g3d.lights` are on separate rows with brief descriptions.

### deepreset: deep reset and SDK 1.9 runtime library (3)

- New **Settings > Developer > Deep reset**: The SD card reverts to the state of the initial single `.nro` installation. Everything written by Nexvyn OS is deleted: `sdmc:/NexvynOS` (users, PINs, settings, files, apps, modules, themes, cache, logs, saved keys, `autorun.txt`) and items outside the folder (the legacy `sdmc:/SnxOS` folder, updater `.nro.bak` / `.new` / `.swap` copies, `switch/NexvynOS/install.log`). The page lists items to be deleted along with their sizes, and items to be preserved (`.nro`, homebrew installed via Nexvyn OS, `atmosphere/contents` mods, patches, other homebrew settings) separately; requires PIN and a 3-second hold. It does not touch games, save data, Album, or Atmosphère.
- Power-outage resilient: everything is first renamed to the `sdmc:/NexvynOS.deleting` folder (settings first), then deleted from there. If interrupted, the next boot finishes the move, opens the setup wizard, and deletes the remainder in the background. The whitelist of deletable paths is maintained and guarded by desktop tests.
- SDK 1.9 runtime library: Lua gets `net.request` (PUT, PATCH, DELETE...), JavaScript gets `TextEncoder` / `TextDecoder`, `URL` / `URLSearchParams`, `structuredClone`; in Python, pocketpy's missing `str` methods (`isdigit`, `isalpha`, `title`, `partition`, `rfind`, `rsplit`, `split(sep, maxsplit)`...), `dict.setdefault` / `fromkeys`, `pow()`, and to the system library `urllib.parse`, `html`, `uuid`. Behavior of legacy apps is unchanged.

### freezefix: App Market, installation, and language change freezes (4)

- On first launch (when cache is empty), the App Market used to freeze for minutes on slow SD cards searching for files on the SD for every image on every frame; existence checks, decoding, and catalog cache reading have been moved to a background worker.
- During package installation, sha256, signature verification, and zip extraction are now handled in a shared background worker (`bgjob`); the main thread only moves the prepared folder into place and registers the application. Old versions and temporary files are deleted in the background.
- Language change: tables are read in the background, only the latest selection is applied when changed repeatedly; desktop folder and shortcut maintenance runs in 4 ms slices.
- Mod Finder: "Switch-compatible mods only" filter (on by default, remembered).

### modabi: older modules run on newer releases as well (2)

- A native module's ABI identity is no longer tied to the OS version or header digest; it depends solely on a manually bumped generation number (`NEXVYN_MODULE_ABI_GEN`). Previously, every build (1.2.0 → 1.2.2-beta.1) rejected older modules as "built for another version".
- If a function required by a module is missing in the running OS, it is rejected before loading with a clean error ("missing symbol"); otherwise, it runs.

### nativeperf: Native SDK speed, performance mode, ports (7)

- Measured console performance in Native SDK: Scene demo went from 10 / 15 fps to 59 fps, Showcase from 10-16 fps to 60 fps; a GBA emulator runs at full speed in actual gameplay (59.6 fps, 100%); app frame handoff to the system dropped from 15-24 ms to 0.1 ms, scene loading from ~30 s to 0.6 s (`qa/PERFORMANS.md`).
- Settings > Performance: official peak clocks (CPU / GPU / memory, without warning, on by default), CPU boost during loading, and optional overclocking (off by default, requires warning and confirmation on first toggle); live panel displays per-core CPU %, GPU %, clock speeds, and temperature.
- Package installation in background: sha256, signature verification, and zip extraction do not hold the main thread; the desktop does not freeze on slow SD cards.
- Joy-Con and touch fixes: button and touch input arrives consistently in windowed native apps.
- New ports (as standalone apps): Doom (with Freedoom), a GBA emulator, and a Quake engine; BIOS, firmware, and game data are not bundled.
- New "Nexvyn Bench" sample app: stresses GPU and CPU with a city scene, measures frame times.
- Port kit: fetching source, patching, building, packaging, and smoke-testing a port are unified into a single recipe; `SDK/Guides/NATIVE_PORT_KIT`.

### perf7: console-proven performance settings default, audio and shutdown fixes (4)

- Performance settings that ran flawlessly during Round 4-6 console test runs are now enabled by default: GPU lock only during rendering (`native.gpuLazyLock`), lock-free shader compilation (`native.gpuUnlockedCompile`), direct rendering in fullscreen (`native.fullscreenDirect`), presentation skipped on unchanged frames (`compose.idleSkip`), opaque NexGFX rendering without `discard` (identical visual). Each reverts to previous behavior via `false`.
- Two NexGFX settings that alter the image by at most 3 in 255 (4-sample shadow filter, coarse shadow cache) are enabled only for new apps with `minNative` 1.1 and above; 1.0 apps render as before.
- Crackling in Doom fixed: the kit's SDL2 could not convert any audio formats (NEON detection was off), playing game sound effects through a crude fallback path. Rebuilt SDL2 games play 11/22 kHz effects and U8/S32/F32 audio cleanly; audio with more than 2 channels correctly downmixes to stereo.
- Exits that hang during shutdown no longer get stuck on a black screen: if exit does not complete within 10 s (or if + and - are held for 2 s), the process is terminated and returns to the console menu; the next boot logs the stage where it hung (`sys.exitWatchdog`, 0 = off).

### public19: SDK 1.9 documentation, samples, and public repository (10)

- New guides (en + tr, `SDK/Guides`): `PBR_GAME_RECIPE` and `SOCIAL_APP_RECIPE` (a complete small PBR game and a feed application; full in Lua and JavaScript, alongside Python and C versions; code passes checkers, mirrored in `check_docs.py` verifies the code in the guide remains identical), `AI_WORKFLOW` (from AI-generated code, model, and texture to console-ready file: scale, pivot, LOD, texture dimensions, ORM and MetallicSmoothness, glass and emissive, reflection probe, rights), `SDK_VERSIONS` (SDK 1.0-1.9 history, language policy, choosing `minSdk` / `targetSdk`).
- New SDK sample "PBR, Lights and Shadows" (`SDK/Samples/lua/pbr3d`, identical to the Studio template) and Social Feed sample in the public SDK; `samples.json` now has 27 samples.
- New texture tool (`SDK/Tools/textures/textures.py`, Pillow): audits texture sets, downsamples maps, packs ORM, converts MetallicSmoothness to roughness, and inverts -Y (green-down) normal maps to +Y (green-up).
- AI prompts cover SDK 1.9: pbr renderer, feed / media / network calls, language parity, 5 store screenshots, and the `hold` step; new `make-social-app` task.
- Public repository: roadmap removed, README (en + tr) rewritten (1.2.2 highlights, requirements, installation, documentation index), new `SECURITY` and `CONTRIBUTING` (en + tr), system and Atmosphère version alongside `system.log` path in bug report template, new app submission template, NexGFX screenshots with English interface.
- `MAKE_A_GAME` and SDK reference brought in line with code: in FBX, only MetallicSmoothness, Metallic, Roughness, and AO are resolved from sidecar files; normal and emissive maps must be wired in the file. Light, shadow, and bloom introduced with the pbr renderer are documented; two broken links fixed.
- C SDK: `nxv_response` received SDK 1.9 fields (`fromCache`, `stale`, `path`), enabling C applications to inspect cached and offline responses; fixed 1.9 string lifetime comment in `nexvyn.h` (next 15 SDK calls).
- `nxv check`: no longer requires permission for `sys.clipboard` (`"clipboard"` in app.json is only a warning); `"launch"` only required for `sys.launch` and `sys.open("nxv://...")`. `nxv install` does not assume a specific emulator directory (`--sd`, `NXV_SD`, or the single emulator SD folder containing `NexvynOS/`).
- `js_check`: dynamically registered TR keys fall back to English if missing from the app's localization file (matching console behavior); no longer false-flags apps without tr.json.
- Third-party brand names, emulator names, and game engine names are omitted from public texts; `release.py` leak check now catches these as well.

### renderer: NexGFX 1.0, pbr renderer (SDK 1.9) (12)

- NexGFX: new, named, and versioned graphics core (C ABI header `nexgfx.h`, version 1.0,
- New `g3d.renderer("pbr")`: a second GPU path in GLES 3 context (shaders
- Materials: metallic-roughness BRDF (GGX), normal (tangents from screen derivatives), metallic, roughness,
- Lights: sun (`g3d.light`) + up to 16 point / spot / directional lights (`g3d.addLight` / `updateLight` /
- Shadows (`g3d.shadows`): view-fitted, texel-aligned sun shadow (1024 / 2048 px, 1 / 9 / 16 samples
- Environment: ambient and reflection from hemisphere or 6-sided cube map (`g3d.environment`).
- Post effects (`g3d.postfx`): RGBA16F target, ACES / filmic tone mapping, 5-level bloom, 2 / 4 / 8x MSAA, fog,
- `g3d.drawInstanced`: single GPU draw call up to 128 instances; drawn individually in basic renderer.
- `g3d.caps()`: console capabilities (Switch and PC test environment: OpenGL ES 3.2, GLSL ES 3.20, 8x MSAA, 4096 uniform vectors,
- Across four languages (Lua, JavaScript, Python, C `nexvyn.h`, including `"python3"`); Squirrel and Java frozen. SDK 1.9
- "3D: PBR, lights and shadows" template in Studio (`pbr3d`, a 187 KB crate created in Blender).
- Tests: `scene_api_test` (79 checks), PBR map check and `--materials` mode added to `model_loader_test`,

### socialsdk: feed, photo, and short-video applications with SDK 1.9 (8)

- New networking capabilities (`net.request` SDK 1.9 options): JSON, form, multipart, and file bodies; photo and video streaming upload from disk, upload progress; download to file; app-scoped cookie jar; retries (backoff and `Retry-After`); offline cache validated via ETag. `net.cancel`, `net.clearCookies`, `net.clearCache`. Behavior of legacy calls is unchanged.
- WebSocket client (`net.ws`, `wsSend`, `wsPoll`, `wsClose`, `wsState`) and login via the console's web browser (`net.oauth`, with state and PKCE verification).
- Web images (`gfx.imageUrl`, `gfx.imageState`): disk and memory cache, thumbnails; background downloading and decoding, off-screen images skipped.
- Embeddable video and audio player for applications (`media.*`: file, MP4, HLS); virtual scrolling feed and grid, pull-to-refresh, infinite scroll (`ui.beginFeed`), vertically scrolling pager (`ui.pager`), rich text with links, mentions, and tags (`ui.richText`), `sys.relativeTime` in 8 languages.
- All available in Lua, JavaScript, Python (pocketpy and CPython), and C; checker mocks, SDK reference (section 8d), new `MAKE_A_SOCIAL_APP` guide (en + tr), and Social Feed sample app (CC0 media).
- Store screenshots: `store_shots.py` now captures 5 screenshots; automated scripts for games and apps lacking a `shots` script, `--missing` and `--app` flags; English interface.
- Game Engine templates and samples now have English equivalents for Turkish strings; English is displayed in languages other than Turkish, becoming plain text in the user's language upon project cloning.
- `lua_check` catches floating-point color components in applications with minSdk below 1.9 (a cause of crashes in Nexvyn OS 1.2.0 and earlier).

### storehome: App Market Home tab (8)

- The first tab of the App Market is now Home: a bento grid on top (1 large + 2-4 small tiles, apps and games mixed; one tile slowly transitions at a time), followed by Trending, Top charts (two columns, large ranking numerals), Recommended, collection tiles (Most high-tech, Office, Switch Tools, New), Games to try, and Did you check these? shelves. Existing tabs remain untouched.
- Shelves are computed strictly from the catalog, statistics, and apps installed/opened by the user; shelves with fewer than 3 items are hidden. The catalog format is unchanged.
- Images are loaded only for visible cards from the existing background worker; Home caches at most 24 MB of images, releasing them entirely when the Store closes. Tile rotation and transitions are disabled when "Reduce motion" is enabled.
- Home cards feature a genre tag (Game · Action), rating or download count (NEW only for newly added apps when no data is available; ratings are never fabricated), Free + size chip, Popular badge (1000+ downloads), and a single-line description on focus. Shimmer on large tiles, staggered fade-in on shelves, numeral roll on Top charts; all disabled when "Reduce motion" is enabled. Image uploads to the GPU are throttled to ~3 MB per frame.
- The App Market now opens on Home: a bento grid on top (1 large + 2-4 small tiles, apps and games mixed; one tile at a time slowly changes), then Trending, Top charts (two columns, big numerals), Recommended, collection tiles (Most high-tech, Office, Switch Tools, New), Games to try and Did you check these? shelves. Existing tabs are unchanged.
- Shelves come only from the catalog, the stats and what the user installed or opened; a shelf with fewer than 3 items is hidden. The catalog format did not change.
- Pictures load only for visible cards through the existing background worker; Home keeps at most 24 MB of pictures and drops them all when the Store closes. With "Reduce motion" on, tile changes and transitions are off.
- Home cards show a kind label (Game · Action), the rating or download count (a NEW label only for a new app when there are no numbers; ratings are never invented), a Free + size chip, a Popular badge (1000+ downloads) and a one-line description on focus. The large tile has a shimmer, shelf cards fade in one after another and the Top charts numerals count up; all off with "Reduce motion". Picture uploads to the GPU are capped at about 3 MB per frame.

## [1.2.2-beta.1] — 2026-11-08

**20 changes.** Detailed lists: `docs/changelog/1.2.2-*.md`.

### beta: SDK 1.9 and system work (2)

- NexGFX 1.0 PBR renderer, social and media SDK, language library gaps (SDK 1.9).
- Factory reset, firmware 22.5.0 notification, audio and game feel kits.

### freezefix: App Market, installation and language change freezes (4)

- The App Market froze for minutes on slow SD cards because it searched for files on the SD on every frame for every image during first launch (when the cache was empty); existence checks, decoding, and catalog cache reading have been moved to a background worker.
- In package installation, sha256, signature verification, and zip extraction are now in a shared background worker (`bgjob`); the main thread only moves the prepared folder into place and registers the app. Old versions and temporary files are deleted in the background.
- Language change: tables are read in the background, only the last selection is applied during rapid successive selections; desktop folder and shortcut maintenance runs in 4 ms steps.
- Mod Finder: "Switch-compatible mods only" filter (on by default, remembered).

### modabi: older modules also work on the new version (2)

- A native module's ABI identity is no longer tied to the OS version or header file digests; it depends only on a manually bumped generation number (`NEXVYN_MODULE_ABI_GEN`). Previously, every build (1.2.0 → 1.2.2-beta.1) rejected older modules as "built for another version".
- If a module requires a function that does not exist in the running OS, it is rejected before loading with a clean error ("missing symbol"); otherwise, it works.

### perf7: console-proven speed settings default, audio and shutdown fixes (4)

- Speed settings that ran without error during the console's Round 4-6 test trials are now enabled by default: GPU lock only during rendering (`native.gpuLazyLock`), lockless shader compilation (`native.gpuUnlockedCompile`), direct presentation in fullscreen (`native.fullscreenDirect`), presentation skipped on unchanged frames (`compose.idleSkip`), opaque NexGFX rendering without `discard` (identical visual output). Each can be reverted with `false`.
- Two NexGFX settings that alter the image by at most 3 in 255 (4-sample shadow filter, coarse shadow cache) are enabled only for new apps with `minNative` 1.1 and above; 1.0 apps render as before.
- Fixed crackling in Doom: the kit's SDL2 could not convert any audio formats (NEON detection was disabled), and game sound effects were played through a crude fallback path. In recompiled SDL2 games, 11/22 kHz sound effects and U8/S32/F32 audio are clean; multi-channel audio (>2 channels) is downmixed to stereo properly.
- Exits that hang during shutdown no longer get stuck on a black screen: if exit does not finish in 10 s (or if + and - are held for 2 s), the process is terminated and returns to the console menu, and the next boot logs at which stage it hung (`sys.exitWatchdog`, 0 = disabled).

### storehome: App Market Home tab (8)

- The App Market now opens on Home: a bento grid on top (1 large + 2-4 small tiles, apps and games mixed; one tile at a time slowly changes), then Trending, Top charts (two columns, big numerals), Recommended, collection tiles (Most high-tech, Office, Switch Tools, New), Games to try and Did you check these? shelves. Existing tabs are unchanged.
- Shelves come only from the catalog, the stats and what the user installed or opened; a shelf with fewer than 3 items is hidden. The catalog format did not change.
- Pictures load only for visible cards through the existing background worker; Home keeps at most 24 MB of pictures and drops them all when the Store closes. With "Reduce motion" on, tile changes and transitions are off.
- Home cards show a kind label (Game · Action), the rating or download count (a NEW label only for a new app when there are no numbers; ratings are never invented), a Free + size chip, a Popular badge (1000+ downloads) and a one-line description on focus. The large tile has a shimmer, shelf cards fade in one after another and the Top charts numerals count up; all off with "Reduce motion". Picture uploads to the GPU are capped at about 3 MB per frame.
- The App Market now opens on Home: a bento grid on top (1 large + 2-4 small tiles, apps and games mixed; one tile at a time slowly changes), then Trending, Top charts (two columns, big numerals), Recommended, collection tiles (Most high-tech, Office, Switch Tools, New), Games to try and Did you check these? shelves. Existing tabs are unchanged.
- Shelves come only from the catalog, the stats and what the user installed or opened; a shelf with fewer than 3 items is hidden. The catalog format did not change.
- Pictures load only for visible cards through the existing background worker; Home keeps at most 24 MB of pictures and drops them all when the Store closes. With "Reduce motion" on, tile changes and transitions are off.
- Home cards show a kind label (Game · Action), the rating or download count (a NEW label only for a new app when there are no numbers; ratings are never invented), a Free + size chip, a Popular badge (1000+ downloads) and a one-line description on focus. The large tile has a shimmer, shelf cards fade in one after another and the Top charts numerals count up; all off with "Reduce motion". Picture uploads to the GPU are capped at about 3 MB per frame.
## [1.2.0] — 2026-11-03

**47 changes.** Detailed lists: `docs/changelog/1.2.0-*.md`.

### fieldfix: field feedback (freezes, leaks, full browser, firmware) (7)

- Resolved the freeze occurring every 3 seconds on some consoles: the desktop's 3 s folder and Trash scan is now on a worker thread, rebuilt only when the folder changes. Under slow SD simulation (`debug.slowSdMs` 300) in the PC test environment, the 930 ms hitch every 3 s dropped to 0 (1183 frames, 17.2 ms average).
- New `core/bgio`: setting, state, and log writes are handled in a single background thread, coalescing writes to the same file. Waits at most 3 s on shutdown. `io.background=false` reverts to the old behavior.
- `settings::set` does not write to disk if the value has not changed (`settings.json` was being rewritten every 3 s when the desktop overflowed).
- New stall log (`core/stall`): logs which layer, service, and app a frame exceeding `perf.stallMs` (150) spent time in.
- Remaining GL objects are deleted immediately after 3D apps close; when no open 3D apps remain, textures, voxel atlas, and offscreen target are released after 5 s (`g3d.idleRelease`).
- Full browser (system web applet) is disabled by default on system versions above those tested: pages open in the internal browser, can be enabled from Browser settings. Every result code is logged, log is flushed to disk before the applet (Atmosphère fatal reports on some newer versions).
- Firmware and Atmosphère check (`core/fwcompat`): minimum 5.0.0, newest tested 20.5.x, recommended Atmosphère 1.12.1. A one-time notification is shown after installation if outside the range; shown once more if the version changes.

### mainthread: frozen app does not freeze the desktop (6)

- New `core/scriptwatch`: interrupts Lua, JavaScript, and Python scripts when an app callback times out (loading 10 s, others 3 s); time elapsed during sleep, HOME, system keyboard, and user selector is not counted.
- targetSdk 1.8 and built-in apps: "This app is not responding" screen (Reload / Close / Copy).
- Apps with older SDKs are never closed: the window is put on hold and prompts "not responding: Wait / Close", while the desktop remains usable.
- In Lua, interruption is now set upon timeout instead of a continuous count hook: 34% overhead in a heavy script dropped to 0; pcall and coroutine cannot bypass the time limit. In pocketpy, the clock is not read on every bytecode.
- For non-returning native code: holding + and − for 2 s exits, windows are restored on the next launch; "Force Close / Wait" on callbacks taking longer than 12 s that eventually return.
- New `g3d.loadModel(path[, size], callback)` (Lua, JavaScript, Python, C): loads model in the background.

### modules: native module loader fixed (3)

- Identified the cause of the crash in the native module loader disabled in 1.0.0: when creating code memory, the kernel fills pages with 0xFF, the module's `.bss` started with 0xFF, leaving static variables uninitialized. The loader now zeroes both views after mapping and copies segments; all 8 modules that crashed in 1.0.0 now open.
- Modules match the OS ABI ID; non-matching modules are not loaded, queuing a build for this system. After 3 crashes, the module is disabled until reinstalled.
- Infrastructure for moving apps to the Store is ready but disabled in this release: all apps remain in NRO.

### toolchain: pinned compiler, CI, and C sandbox (4)

- Pinned toolchain (devkitA64 r29-3 GCC 15.2.0, libnx 4.10.0); the build warns on a different version. Two build errors introduced with GCC 15.2 have been fixed.
- CI builds the NRO on every push using a pinned image, running desktop tests and checkers.
- C apps (targetSdk 1.8): non-bundle and non-SDK `#include`s and inline asm are rejected. Old apps only log.
- Runtime policy: new APIs only come to Lua, JavaScript, Python, and C; Squirrel and Java are frozen at 1.8, their legacy apps continue to work.

### model3d: 3D model files (SDK 1.8) (14)

- New `g3d.model(path[, size])`: `.glb`, `.gltf` (cgltf 1.15), and `.fbx` (ufbx 0.23.1, binary and text) files; `.obj` and `.stl` also open as single-node models. FBX files are converted to right-handed, Y-up, and meters upon loading, with faces triangulated.
- Reads node hierarchy, materials (base color, base color texture, alpha mode OPAQUE / MASK / BLEND, double-sided, unlit; metallic / roughness / emissive stored for future lighting work), skins, and animation clips.
- Embedded textures (`.glb` buffer views, `data:` URIs, images inside FBX) are decoded from memory and entered into the g3d texture cache with the key `"<model path>#tex<N>"`; external images are looked up in the model's folder. When the model is freed, the GL texture is deleted one frame later.
- GPU skinning: second program of the GLES2 mesh shader with `SKIN` defined, 32 bones per draw call (96 uniform vectors, fits within GLES2's minimum of 128). Large skeletons are partitioned into 32-bone palettes on load. If the program fails to compile (or on the CPU renderer), skinning is performed on the CPU on the Animator's own meshes.
- `g3d::Animator`: `play` (name or index, loop, speed, reverse playback), crossfade from current pose, `stop` (with transition), `update`, `setTime`, node matrices. Two handles of the same file share data while keeping separate animations.
- Model cache (`loadModelShared`): files with the same path, size, and date are loaded once, sharing GPU data.
- Safety: limits of 96 MB file size, 1,000,000 vertices, 1,500,000 triangles, 20,000 nodes, 1024 bones per skeleton, and 4,000,000 animation keys, with clear error messages; cgltf_validate, ufbx memory limits (384 MB), all indices validated, parent cycles broken. A corrupted file only causes `g3d.model` to fail.
- `g3d.drawMatrix(mesh | model, matrix16, tint, flags)`: paired with `model:nodeMatrix` for handheld objects.
- Script API across all runtimes: `model:info / play / stop / update / time / clip / playing / node / nodeMatrix / triangles / free` in Lua, JavaScript, and Python; `g3d.model*` functions for Squirrel, C (`nexvyn.h`), Java (`nexvyn.jar`, `G3d.model*`), and `"python3"`, with the same methods on the `Mesh` class in Squirrel. `g3d.draw`, `g3d.triangles`, and `g3d.free` also accept models.
- g3d core: added `Mesh::skin` and `DrawOpts` (`alphaCutoff`, `blendTexture`, `bones`); defaults preserve legacy behavior exactly (texel alpha < 0.5 is discarded), existing 1.0-1.7 apps run unmodified (`compat_check`: 28/28).
- SDK 1.8: `NEXVYN_SDK_VERSION`, `sdkcompat::osForSdk` (1.8 -> 1.2.0), checker mocks (`lua_check`, `js_check`, `py_check`), `compat_check` now scans model methods; new "3D models" section in the SDK reference.
- "3D models" template in Studio: a rigged stick with two clips and a crate with embedded textures (5 KB total), clip transitions, and a ball attached to a bone.
- Build: fixed two legacy errors with devkitA64 GCC 15: `timespec_get` was defined twice, and link failed because linker symbols remained inside an anonymous namespace.

### quickmode: Quick Game in Game Engine (4)

- Quick Game: instantly playable game with genre, world, and options (difficulty, lives, timer, controls). 17 genres, 6 new: runner2d, flap, breakout, arena, 3D adventure, 3D maze.
- 14 presets: platformer character, cameras, car, patrol and chase enemy, collectible + score, key and door, checkpoint, health HUD, countdown, waves, day/night, moving platform.
- 40 custom textures (3D objects and terrain) and 67 sound effects; recording audio to project via Sound Generator.
- Asset panel: search, categories, recents, touch-to-preview.

### modelerpro: 3D Modeling professional tools (4)

- New tools: bevel, loop cut, knife, bridge, fill, dissolve, spin, mirror; loop / ring / grow / shrink / linked selection; proportional editing, vertex snapping, exact numeric transform.
- Modifier stack: mirror, array, subdivision (Catmull-Clark), solidify, bevel, smooth, decimate; stored in `.nxv3d`, made permanent with Apply.
- UV unwrapping (smart projection, box, cylinder, sphere, plane) and UV view; per-face material slots and PBR values.
- Quad view, statistics, and measurement; `.glb` export. `.nxv3d` version 2, legacy files open seamlessly.

### sdkkit: SDK 1.8 guide and release fixes (5)

- New "Make a game" guide (`docs/MAKE_A_GAME`): complete walkthrough from setup to release, 3D model export, `g3d.loadModel`, collision, audio, art direction, key art icon.
- AI prompts updated for SDK 1.8; Turkish requirement removed for app creators, only English is required.
- New Studio template Ember Field (Kor Tarlası): 3D game featuring a rigged, animated `.glb` character.
- Fixed desktop freeze when opening App Market: replaced SDL spinlock with a version that actually puts the waiting thread to sleep; also present in 1.1.2.
- Solitaire: no longer throws a script error when held cards disappear.
## [1.1.2] — 2026-11-02

**26 changes.** Detailed lists: `docs/changelog/1.1.2-*.md`.

### rumble112: stuck vibration, sleep/wake, first boot after update (26)

- `haptics::rumble(strength, ms, owner)` is non-blocking. Every vibration has a deadline, at most `kMaxMs` = 2000 ms (even if the app requests more). Stop is sent automatically every frame by `haptics::update()` (from `input::update`).
- Single state, single deadline: a new call replaces the old one, overlapping calls do not leak. If the same strength is received again (emulator core), only the deadline is extended, no new HID write is performed.
- Stop goes to all handles across No1-No8 for handheld, FullKey (Pro Controller), JoyDual, JoyLeft, and JoyRight. It is sent to connected styles and every group that previously received a non-zero value. It is repeated twice after 60 ms and 210 ms; if a write fails, it is retried every 30 ms.
- Watchdog: when nothing is active (after rumble has been used once), zero is sent once per second to every connected device. Controller Test drives its own motors; with `haptics::noteExternal()`, the watchdog does not interfere during that time.
- `haptics::threadWatch()` is called twice per second from lifecycle's watchdog thread: even if the main thread hangs (a script in an infinite loop), overdue vibration past its deadline is cut off (`std::mutex` + `try_lock`).
- Owner: SDK bindings (C/Squirrel/Java/CPython also pass through here) now call `App::vibrate()`. Vibration only starts when the app's window is in focus and belongs to the app. Vibration owner is released on app exit, crash, or teardown in the same manner as audio. `sys.vibrate(0)` only stops the app's own vibration.
- `haptics::stopAll()`: when focus moves to another window (`wm::focus`), when focus leaves `InFocus` (HOME, sleep, library applet), in `suspendNow`, on resume/wake, on system exit request, and on system exit.
- Intensity: strength is clamped to 0..1, NaN becomes 0, at most 0.8 goes to the motor (1.0 made the Joy-Con buzz/rattle). Defaults remain the same (0.5, 60 ms). Touch feedback pulses (0.16-0.4, 16-45 ms) are unchanged.
- `sys::vibrate` now only forwards to `haptics::rumble`: Retro's 90 ms pulses and login/erase screens' 80-120 ms pulses do not block the main thread.
- SDK reference (`sdk/SDK.md`, `SDK.md`): 2000 ms limit, working only while in focus, and `sys.vibrate(0)`.
- Hang watchdog: if the interval between two checks is longer than 3 s (process suspended, console asleep) or within 15 s after resume/wake, its clock restarts. Gaps during sleep are not counted as hangs, main thread is not paused for register dump.
- `power:` logs: `sleep (HOME menu / sleep): saving`, `sleep: ready in N ms`, `wake signal`, `resume after X s away (wall clock Y s)`, `onResume` duration of every app taking longer than 100 ms, `resume: audio output ...`, `resume: done`, `wake: console woke up`, FTP restart, `wake: done`. Whichever line the log ends on is the stuck step.
- `shell::resetIdleClock()`: time spent in sleep is not counted as idle. Screen saver, dim, and idle pacing do not kick in immediately upon waking (if system tick advanced during sleep, the 3D screen saver was launching right after wake).
- `net::afterWake()`: transfers started before sleep immediately fail with an error ("connection lost while the console was asleep"), allowing apps to retry. All curl requests receive `CURLOPT_LOW_SPEED_LIMIT/TIME` (1 B/s, 45 s) and `TCP_KEEPALIVE`: large downloads without a timeout do not wait forever on a dead socket.
- `audio::afterResume()`: logs output device status, unpauses if system left it paused.
- Autorun: `sleep` / `wake` commands run the same suspend and resume+wake steps without a system suspend (`life::simulatePower`).
- `net::shutdown` waits for workers for at most 2 s in total, then abandons them and proceeds (the process is terminating anyway).
- System shutdown is measured step by step: any step taking longer than 200 ms is logged as `quit: <step> took N ms`.
- Shell performance: every frame longer than 500 ms is logged as `perf: slow frame N ms (update, window contents, draw, present; front <app>)`. There is also a `boot: desktop drawn N ms after the start` line. The next console log will reveal where the 30 s went.
- lang_check (8 languages 100%), lua_check, js_check, py_check, rt_check, compat_check (145/145): OK.
- PC test could not be run: the script that modifies and restores the shared SD was rejected by the permission classifier.
- TNT in BlockCraft: vibration must end within at most 2 s. Pressing HOME, sleeping, or closing the window during an explosion must stop it immediately. Should be tested with Handheld, dual Joy-Con, single Joy-Con, and Pro Controller.
- Holding down in Controller Test must not cause intermittent vibration.
- Sleep → wake: desktop must respond immediately. If it freezes, check the last `power:` line in `Logs/system.log`.
- In the next update: how many seconds restart takes, and the `quit:`, `boot:`, and `perf: slow frame` lines in the log.
## [1.1.1] — 2026-11-02

**79 changes.** Detailed lists: `docs/changelog/1.1.1-*.md`.

### update111: update, compatibility, voxel memory limit (12)

- Updater performs a staged install:
- `update.pending` (tag, from, path, size, sha256): `sset::upd::afterRestart()` runs on the first launch of the new version.
- Every step is written to system.log with the `update:` prefix: download, SHA, staging, backup, replacement, `restart requested`,
- Safe Mode: the crash/hang note left by the replaced version when shutting down for an update no longer counts toward the "two crashes in a row" counter
- App SDK check (`installable()` = `sdkcompat::runnable`) and the `NeedsNewerApp` dialog at startup were already present;
- `sdkcompat::osForSdk("1.7") = "1.1.0"` and `sdkcompat::requirement()` added ("Requires Nexvyn OS 1.1.0 or newer" /
- Lua and Python: a freed mesh now throws a script error instead of a native null pointer. JS bindings already
- `g3d.voxels` rejects with a descriptive `RangeError` if there is less than 96 MB free heap (with an R hint in applet mode).

### osfix111: game music, touch scroll, IR camera (23)

- `audio::Owner` (`App*` that started the audio): `play`, `tone`, `musicLoad`, `addStreamSource` take an owner; the owner of each channel is tracked (`g_chanOwner`), and the music stream owner is `g_musicOwner`.
- `audio::releaseOwner(app)`: stops the app's channels, closes its music stream, removes stream sources, and releases only the sound files (decoded `Mix_Chunk`) used by it.
- Normal exit, crash, and termination call it (including CPU fault, without touching app memory), covering script apps embedded inside a native app as well.
- All runtime bindings pass app as the owner; `audio.stop`, `musicStop`, `musicPause` only affect the app's own channel / music. Native apps (Music, Video, Tube background audio) remain without an owner, their behavior unchanged. There is no separate background audio mode in the SDK.
- The SDK reference (`sdk/SDK.md`, `SDK.md`) explains this rule.
- `ui::flingStep(pos, v, dt)`: drag + constant friction (`dv/dt = -6 v - 1000`): stops at ~0.38 s for 1500 px/s, ~0.49 s for 3000 px/s; settles on a whole pixel below `kFlingRest` (25 px/s), no sub-pixel creep.
- `ui::flingCatch(v)`: velocity is immediately reset on finger touch; only if the velocity is above `kFlingTap` (90 px/s) does that press not turn into a click. When slow or stopped, tap clicks normally.
- `ui::flingRelease(v, since)`: fling velocity upon finger release (no fling after 80 ms idle, `kFlingMax` limit).
- `ui::frameDt()`: frame duration.
- Scrollable text areas, Sheets, Slides, Writer, Weather, and Maps use these. Mouse wheel and D-pad scrolling remain unchanged.
- Files still uses its own `exp(-3.2 t)` fling; should be migrated to the same three calls.
- IR Camera used fixed thresholds: "no picture" if two samples do not arrive within 4 s, "stopped" if no new frame arrives within 2.5 s. Over Bluetooth, a 320x240 image arrives in ~300 fragments; since the default format is 320x240, a working camera was showing an error.
- Auto exposure called `configure` every 0.7 s, and the worker restarted the processor each time: it restarted before the first image arrived, and each restart cost 1 MiB of transfer memory left outside the heap by the `__libnx_free` workaround if the service was still holding it.
- Only a single npad was being tried; "no picture" and "stopped" errors did not show a result code.
- Timing according to format (`frameInterval`): for 320x240 no-signal 12 s / lost 9 s, for 160x120 5 s / 3 s. Goes live on the first image with `sampling_number > 0` (the emulator's single empty response is still discarded).
- Exposure / gain / light / filter changes await the current processor's first image before restarting; sensor mode or format changes are applied immediately.
- `irsInitialize`, then npads in the order provided by the app (the selected one, Joy-Con attached in handheld, No1, others): `irsGetIrCameraHandle`, `irsCheckFirmwareUpdateNecessity`, `irsRun*Processor`; cleanup with `irsStopImageProcessor` for failed ones and proceed to next npad. At shutdown, `irsStopImageProcessor` + `irsExit`.
- Every error path logs the libnx result (`camera` tag) and displays `(error 2xxx-yyyy)` on screen; for no-signal / lost, it displays the result of the last failed state query. Pro Controller (FullKey) and left Joy-Con are treated as having no camera, displaying the message "This controller has no IR camera".
- In 320x240 / 160x120, state query is at 8 ms intervals (each query copies 75 KB).
- When Turbo Isles (and any Lua/JS game using `audio.music`) closes, the music cuts off immediately; a song playing in the Music app continues when a game is opened and closed (unless the game started its own music).
- Swipe in Settings left menu: list stops within ~0.5 s; when stopped, the first tap clicks; while scrolling fast, tap only stops it.
- IR camera: 320x240 image comes through in handheld (attached Joy-Con) and detached right Joy-Con; image is not interrupted while auto exposure is on; clear message with Pro Controller; on error, the result code on screen and `camera` lines in `System/Logs/system.log`.

### market111: App Market redesign (22)

- **Tab bar** (center of toolbar, pill): Games, Apps, Updates (red count badge), Library, Search. In a narrow window, unselected tabs are icon-only. Last selected home screen stored in `store.tab` setting. Ctrl+1..5 tabs, Ctrl+F Search.
- **Games / Apps**: showcase carousel on top, horizontally scrolling rows below. - Carousel: 5 cards, background is the first screenshot (cover + bottom shadow), icon, name, subtitle, developer, rating, Install/Open button. Automatically advances every 5.5 s (only while on screen; `update()` + `redraw()`, no continuous `animate()`), page dots (active one is long). Navigated via swipe, mouse arrows, dot clicking, D-pad (side cards are focus stops), and L / R; pauses for 6-8 s when pointer is over it or after being touched. No slide animation in Reduce Motion. - Card selection: items with catalog `"featured": true`, followed by curated list (Games: blockcraft, turboisles, lanternfall, voiddelve, aldmoor, photongarden; Apps: linkwise, flowmap, chiptrack, numbook, regexlab), then newest with screenshots. - Rows: New (`added` in the last 30 days), Recently Updated (`updated` / `history`), Top Picks / Essentials (downloads x rating if count exists in stats service, otherwise curated), followed by genre rows (Action, Racing, Puzzle, Strategy, Sandbox, Arcade, Board, Sports, Word...; single-game genres in "More Games") or category rows (Productivity, Media, Utilities, Developer, Switch Tools, Internet, System, Other, Themes, Fonts). Up to 20 cards per row; "See All" opens a grid page (with sort popup). - Genre: reads the `"genre"` field in the catalog; if missing, `genreOf()` uses a table aware of the release repo's `Store/Games/<genre>/` layout. Suggestion: `Tools/build_store.py` can write the folder name as `"genre"`.
- **Badges** (on cards and in detail): NEW (30 days), UPDATED (new version within 30 days; UPDATED first on card, both in detail), Installed, Update, System update needed. `kFreshDays` 14 -> 30.
- **System update needed** (`installable()` check from update111 is preserved): orange "Update System" button instead of Install, opens Settings > Software Update. Button in detail is "Software Update", note line is `sdkcompat::requirement()` text. In the Updates screen, installed apps whose new version requires a newer OS are in a separate section.
- **Updates**: header, "N updates available · checked 5 min ago", Check for Updates (catalog + homebrew), Update All, cards with version transition (1.0 -> 1.1), size, date, and changelog. 6-hour automatic check remains as is.
- **Library**: Installed / Homebrew segmented; Install from File button.
- **Search**: large search input; genre and category tiles when empty, results (with sorting) when typing.
- **Detail**: full-width hero (first screenshot, shadowed), large icon, name, subtitle, developer, badges, rating; primary button on the right + Uninstall / Remove / Apply (semi-transparent). Below: note line, info grid (version, size, SDK requirement, license, source...), What's New, Ratings, screenshot strip (click: full screen), About, version history, permissions, signature, Report.
- Only visible rows and cards are rendered (horizontal and vertical culling).
- Images are lazy-loaded, pulsing placeholder while loading. Image cache key is now `url@size` (icon, row thumbnail, showcase, and full screen are separate textures of the same file); if the same file is requested in two sizes, it is downloaded once. 48 MB texture budget in addition to LRU; textures currently on screen are not evicted.
- Light theme: light gray page + white cards; dark: semi-transparent cards, accent glow on hover / focus.
- Offline: all screens work with cached catalog; skeleton on initial load.
- Every card, tab, button is a focus stop; card scales up and gains an accent border on hover / focus.
- If the card reached via D-pad is not fully visible, the row scrolls sideways and the page scrolls up / down smoothly, with the pointer moving along with the card (`padFollow`). Only in controller mode and when the pointer actually moves: content scrolling under the pointer via right stick / wheel is not counted as focus (in the initial attempt, chain scrolling occurred in keyboard mode; fixed).
- **L / R**: if the focused app's menu has an item whose shortcut is that button's glyph ("L" / "R"), the button is routed to it. App Market lists these items only while the showcase is on screen; in other cases, L / R remains a window switcher.
- Deep links remain the same: `nxv://store/<id>`, `store/<id>`, bare id (store_shots opens uninstalled apps this way), `updates`, `homebrew`, `themes`, `fonts`, `publish`; new: `games`, `apps`, `search`. Deep link selects the tab of the opened item.
- New strings in 8 languages.
- Whether carousel swipe conflicts with page vertical scrolling (10 px horizontal intent, 12 px vertical threshold).
- Whether tab bar fits in Handheld 100% and TV; transition to icon-only mode in narrow window.
- Horizontal scroll and pointer tracking when reaching the end of a row with D-pad; L / R cycles showcase, acts as switcher on other screens.
- Memory after prolonged browsing (48 MB texture budget).

### Browser, Files, and Text Editor: deletable favorites, GitHub release pages, WebKit security, file dates, non-deletable Documents folder (22)

- **Why:** favorites were in a hardcoded table inside the browser (`kFavorites`: Wikipedia TR/EN, Hacker News, BBC Türkçe, NPR, 68k.news...). They were not saved, so none could be deleted or edited; Turkish news sites appeared regardless of language.
- Favorites are now the user's list inside `prefs.json` (`favorites`). On first launch, populated once with a small and neutral set according to the UI language (en tr de fr es ja zh ko): DuckDuckGo, Wikipedia for that language, weather (wttr.in, with language parameter), and the Nexvyn OS page on GitHub. A news site is only present in Turkish (BBC Türkçe).
- Deletions are permanent (even after restarts and updates). Since the list was never saved in pre-1.1.1 installations, the untouched old list is replaced once with the new defaults of the current language.
- **Edit** on Start Page: Edit / Remove for each tile, adding with **+**, **Restore Defaults**. "Frequently Visited" tiles can also be removed (`hiddenFrequent`). These `nexvyn:fav-*` commands only work from internal pages (a web page cannot trigger them).
- **Why:** GitHub lazily loads the Assets list of a release page via an `<include-fragment src=".../expanded_assets/vX">` inside `<details>`. The engine did not recognize this custom element; only "Loading" remained in the list.
- New `web::resolveIncludeFragments`: before the page is parsed, up to 4 fragments (`Accept: text/html`, 10 s timeout, using the page's credentials and cookies) are downloaded and replace the element; works whether JavaScript is enabled or disabled. Those meant for menus (`accept="text/fragment+html"`) are skipped. `NavRequest` received a new `timeout` field.
- `/releases/download/` URLs are always treated as downloads; redirected via 302 to the release-assets server, filename is obtained from `Content-Disposition` (now also for names with extensions), saved to the selected download folder. A notification appears when download starts, progress is shown in the downloads panel.
- App type check was already present (did not open in applet mode / emulator). Startup was hardened for an unlocatable crash on console: only when `AppletType_Application`; arguments accepted by every firmware (page cache and Web Audio flags were removed, suspected on video sites like YouTube); before opening, all windows autosave, media in tabs stops, music pauses.
- A prompt explaining what is happening on first use ("Do not ask again").
- Crash protection: the `webkit.running` marker file persists while the applet is open. If found on the next launch (console or Nexvyn OS did not return), the full browser closes automatically and the user is told why; it can be re-enabled from Settings.
- **Why:** for safe saving, `fsx::writeFile` wrote to a temporary file, deleted the old one, and renamed; every save meant a new directory entry, i.e., a new Created date.
- New `fsx::writeFileInPlace`: data is first fully written to a temporary file, then the existing file is overwritten in place (entry and Created date are preserved), and finally the temporary file is deleted. Text Editor and Code use this.
- **Root cause (`projectsDir()`):** For Game Workshop projects, it was creating the `Documents/Oyunlarım` directory for each user (when Game Workshop opened, even while reading the list). The character "ı" is written in an unlistable format because the FAT driver partially interprets UTF-8 names as Shift-JIS: it can be opened by its exact folder name, but does not appear in any directory listing. Because of this, Documents appeared empty but could not be deleted (Sphaira and NX-Shell were also unable to delete it). The Crash Logs export directory suffered from the same issue in tr/ja/ko/zh.
- Game Workshop now uses `Documents/Game Workshop`; Crash Logs uses an SD-compatible name (`fsname::forDir`, "Crash Reports" for CJK).
- `fsname::legacyNames()` lists legacy names. `paths::setUser` calls `fsx::healLegacyNames(Belgeler)` on every login: the legacy folder is found by its exact name and migrated to the new name (projects are not lost).
- `fsx::removeUnlisted`: if a folder cannot be deleted, known legacy names are removed using their exact names, an attempt is made to clear the read-only attribute (`chmod`), and then it is retried. `fsx::removeAll`, Files' delete / empty Trash job, and "Erase Nexvyn OS" (also with registered user folder names under `Users/`) use this.
- Nexvyn OS does not write attributes (read-only / system / archive) to the SD card; system file locking is purely path-based.
- On an existing installation, the Start Page shows the new defaults; a deleted favorite does not reappear after a reboot.
- https://github.com/sonerx7/Nexvyn-OS-NX/releases/tag/v1.1.0 Assets list appears, NexvynOS.nro is downloaded.
- Full browser for YouTube in Title mode: opens and returns; if it crashes, it reports that it is disabled on the next launch.
- On a card that has `Oyunlarım` in Documents: the `Game Workshop` folder appears after login, and Documents can be deleted.
- In Text Editor, Created date does not change after saving; Modified date is preserved when copying to a USB drive.
## [1.1.0] — 2026-11-01

**20 changes.** Detailed lists: `docs/changelog/1.1.0-*.md`.

### craft: SDK 1.7 voxel worlds (`g3d.voxels`) (14)

- `g3d.voxels(options)` → world (JavaScript only): chunk streaming (`view` + `update` every frame), built-in terrain generator (`"terrain"`: continents, mountains, 7 biomes, spaghetti + cheese caves, ore veins, oak / birch / spruce trees, cacti and plants; `"flat"`; `"none"`), sky + block light (BFS), smooth lighting + ambient occlusion, writing modified chunks to disk (RLE, `"NXVC"` files), ray cast, box physics (`move` including step climbing, `blocked`), `clearArea` (no trees in village areas), `stats`, `close`. Documentation: `sdk/SDK.md` section 8b *Voxel worlds*.
- Block models: `cube`, `cutout`, `cross`, `liquid`, `torch`, `box`, `fence`, `crop`, `fire`, `cactus`; texture tiles, opacity, light, collision / selection boxes, wave / glow / emissive flags for each block.
- `mesh.setTexture(path, pixelated)` (JavaScript and Lua): scales up pixel art without smoothing.
- `NEXVYN_SDK_VERSION` 1.6 → 1.7; `js_check` / `lua_check` / `py_check` mocks updated; `js_check.mjs` now has a `g3d.voxels` mock (flat, always loaded world).
- Voxel world engine: World, chunk map, a pool of 2 worker threads shared across all worlds, jobs hold a `shared_ptr` to the world's shared data, results of closed worlds are discarded; load / generate / mesh / save jobs, streaming (loads radius + 1, unloads beyond + 2), FRESH window (app's `set` on a newly generated chunk doesn't count as "modified"), queries, DDA ray cast, AABB physics.
- Terrain generation: procedural noise algorithms (mulberry32, simplex 2D/3D, fbm) and terrain generators (`generateNormal`, `generateFlat`).
- Voxel mesher: 3 x 3 chunk region, sky light column + lateral propagation, block light BFS, per-vertex smooth light + AO, quad flip, liquid levels, torch / fence / plant / door / bed geometry. Output has three passes: solid, cutout (tiles with transparent pixels in their texture), liquid.
- Voxel GPU pipeline: 16-byte vertex (`VoxVert`: 1/32 block int16 position, uint16 atlas UV, sky / blk / shade / fx bytes), quad index buffer shared by all chunks, per-chunk AABB frustum culling, solid and cutout front-to-back (early-z), water back-to-front with culling disabled. Atlas: NEAREST magnification, cell-based 2x2 box filter mipmapping (no bleeding across tiles, leaf coverage preserved with 35% threshold). Shader: classic light curve (`lightCurve`), daylight x sky tint, warm block light, swaying leaves / plants, water wave normal + fresnel sky reflection + sun glare + depth-based opacity increase. Old GL objects are deleted one frame later.
- JavaScript bindings: `VoxelWorld` JS class, `g3d.voxels`.
- PC testing: title screen panorama, new world, spawning near a village, inventory.
- Handheld mode FPS (`perf` lines in application log: `sdmc:/NexvynOS/System/Logs/Apps/com.sonerx7.blocklands.log`).
- Spawning worker threads on cores 1 and 2 (including in applet mode), no stuttering while loading chunks.
- Memory: GPU memory usage at view distance 12 (~100-300 KB vertex per chunk).

### store110: App Market refresh (6)

- 30 simple / repetitive items removed (single-formula calculators, clones of built-in apps, single-screen toys); remaining 78 items improved and bumped to version 1.1.0.
- 5 new games: Turbo Isles (3D racing: Grand Prix, time trial with ghost, drift + mini-turbo), Lanternfall (platformer with 3 worlds, 12 levels, 3 bosses), Void Delve (twin-stick roguelite: 3 floors, 22 relics, persistent upgrades), Photon Garden (120 light puzzles + level editor, sharing via code), Banners of Aldmoor (tactical campaign with 8 battles).
- 10 new programs: Linkwise (Markdown knowledge base, backlink + graph), Flowmap (flowchart + mind map, SVG / Mermaid), Chiptrack (4-channel tracker, WAV export), Regex Lab, Hexpad (hex editor), Logic Lab (circuit simulator), Chordbook (chords / scales / circle of fifths), Recipe Box (portion scaling, cooking mode), Bracket (single-elimination, league, Swiss tournament), Numbook (scratchpad calculator with units).
- All in 8 languages, controller + touch + keyboard, handheld and TV layouts; new icon motifs in `Tools/icons/`.
- `nexvyn.game` input: a key held down during a scene transition is not counted as a new press (`I.reset(latch)`); the + button no longer immediately closes the pause menu it just opened.
## [1.0.2] — 2026-11-01

**80 changes.** Detailed lists: `docs/changelog/1.0.2-*.md`.

### Game Library and Game Engine fixes (19)

- **Racing (3D car) template reopens and plays.** Root cause: project folder using the game's name
- Project folder now uses the plain-letter spelling of the game's name (`ws::fileNameFor` = `fsname::forDir`): `Yarış` → `Yaris`,
- Same rule applies to Export (`Belgeler/<ad>.nxvapp`), Add to Desktop (`<ad>.nxvlink`), and temporary files during installation
- Copying is more careful: incomplete copies are deleted, the reason is logged to `system.log` (`gameengine: copy ... failed`),
- Projects saved under the old name that do not appear in the folder list (e.g. `Koşucu 3D`, `Robot Koşusu`): per session
- `lua_check --workshop` now copies each template and example first, just like the application copies them
- **"Recently Played" title no longer overlaps the "Play" button.** Hero height `clamp(H × 0.6, 300, 440)`
- Everything is calculated on every frame from the current window size (the window's logical size includes UI scale):
- Game page header using the same method: cover `clamp(min(H × 0.3, W × 0.22), 110, 210)`, header block is measured,
- **Positions left over from the old scale are cleaned up.** When window size or UI scale changes (`onRelayout`):
- Handheld mode in PC test environment %100 (1280×616 / 760×510), %125 (1024×472 / 760×472), and %150 (852×376 / 760×376)
- **Cached library opens instantly.** Titles, names, play stats, and sizes from the last scan
- **Incremental refresh.** Scanning only checks new or changed titles ("last updated" of the ns record
- **Limited loading per frame.** `gamelib::pump()` loads at most 4 textures and ~3 ms per frame (previously 10):
- **Main thread does not call ns, pdm, or caps** (all are in the library worker). Durations are logged:
- **Small "Updating…" chip instead of full-screen loading.** While the cached list is on screen, scanning in the toolbar
- **No unnecessary work per frame:** list is published only when it genuinely changes (`publish` equality check) and
- Launch arguments for automation: `tab:library`, `tab:home`, `detail` (page of the game in hero).

### Files: freeze during name repair, system-assigned names, Nexvyn OS volume and SD Card, delete/move confirmations (22)

- **Root cause (1.0.1):** Files called `offerHiddenRepair()` inside `onStart` (old line 328)
- Search is now a background job (`fjob::CUSTOM`, new job type: running in worker thread, with progress and cancellation fields
- Found files are suggested via a card in the bottom right of the Files window instead of a modal prompt (**Repair** / **Not Now**,
- Repair also runs in the background: Files job card displays progress ("3 / 12") and **Cancel**; each name at most 99
- **Same items are not suggested again:** every suggested path is written to the `files.repairOffered` setting (up to 400) and subsequent
- **File > Repair File Names…** also uses the same job: the plan is extracted from the in-memory folder list (separate for each name
- **Root cause:** screenshots (old line 287) and Camera photos/videos
- `fsx::uniqueName(dir, ad)` now first makes the name compliant with the volume via `fsname::forDir` (plain letters on SD card,
- Covered places: screenshots ("Ekran Goruntusu 2026-10-31 15.46.36.png"; two images taken within the same second now
- **Save backups (Save Backup):** folders opened by game and profile name ("Pokémon", "Soner Çakır") in the list
- The localized name visible to the user has not changed: notifications and applications show the actual file name, name's
- Sidebar starts at the top with the **Nexvyn OS** volume (Nexvyn OS logo, username beneath it): Home, Desktop,
- SD card root is no longer in the main list: at the bottom of the sidebar, as a separate **SD Card** like an external drive
- **Navigating outside Nexvyn OS:** root of the SD card or any path outside `sdmc:/NexvynOS` (new
- Combined with console system file warning: if the visited folder belongs to custom firmware (`fsname::isConsoleSystemPath`)
- New `os::ask`: which button Escape/B maps to, red button, and an optional confirmation
- **Move to Trash Bin** now prompts: "Move 3 items to Trash Bin?" (with names, up to 4 + "and N more";
- **Moving** prompts: Cut + Paste, dragging onto a folder / sidebar location / tab, and
- Two new preferences in the View menu (and the "…" menu on the command bar): **Ask Before Deleting or Moving**
- Save dialog shows the resulting file name right below the name field while typing, before saving:
- When renaming in Files (including new folder / new file), the same information appears below the name field in a small bubble

### Live TV: left channel list while watching (21)

- While watching, a channel list opens on the left of the player; space is allocated for the list in the window and the video shrinks to the right
- Header of the list shows the currently playing group / section (Favorites, Recently Watched, All Channels, or a group); clicking the header
- Favorites and last 5 watched channels (excluding current) at the top, then channels of the list with numbers (number entry,
- Tapping a channel immediately switches to that channel without exiting the player. A favorite / recent channel not in the playing list
- Long press / right click / X: Add to / Remove from Favorites, Copy Stream URL.
- Toggle: list button next to the back button on the player bar (`view_list`), **L** on the keyboard, in the menu
- **D-pad left:** shell passes arrow key to app only if focus navigation finds no stop to the left; but fullscreen
- ZL was not used: by default mapping ZL opens Notification Center and never reaches the app
- In fullscreen, the list slides in from the left as a semi-transparent panel over the video, video size
- If no input occurs for 6 seconds, the list closes automatically (does not close while search box is in use). A tap on the video
- Switching to fullscreen starts with the list closed; returning to window restores the open / closed state from the window.
- **Root cause:** When D-pad up / down changes channel, `tune()` hides/shows bars
- While list is open, keyboard up / down selects a row in the list (highlight box), Enter plays; PgUp / PgDn channel
- Previously fixed fullscreen touch flicker (touch down opened bars and tap from same touch closed them)
- The list is virtualized: rows (`PRow`: type, source, index, number) are updated only when something they display changes
- Logos are requested only for visible rows and use the existing `mx::RemoteImages` cache (small bitmap on disk,
- During slide animation, the window renders every frame (`animating()`), returning to idle frame rate once the animation ends.
- `ui::ctx()->focus` check inside `onEvent` always sees 0 (events are processed outside the window's ui context
- Ctrl+F opens the list and focuses the search box while watching.
- There was no EPG / now-next information in the application (`tvg-url` in M3U is not parsed); this change did not add it either.
- New strings in 8 languages: `channel_list`, `show_list`, `hide_list`, `search_groups`.

### Browser: modern site compatibility and zero idle cost (18)

- `position: absolute` is now out of flow, positioned relative to the nearest positioned (or transformed) ancestor box: top / right / bottom / left, `inset`, stretching between two edges, centering with auto margin, static position, `%` height
- `position: fixed` is fixed to the viewport: sticky headers, cookie banners, notifications, and modals stay in place as the page scrolls
- Positioned boxes are rendered above flow in z-index order; clicks and `elementFromPoint` hit the topmost layer
- `calc()` is evaluated as a full expression: `+ - * /`, parentheses, nested `calc`, `calc(100% - 20px)` is now exact; `min()` / `max()` / `clamp()`
- `:hover`, `:focus`, `:focus-within`, `:focus-visible`, `:active`, `:target`, `:has()`, `:placeholder-shown` work; dropdown menus open on mouse hover; restyling occurs only if an affected selector exists
- `overflow: auto / scroll` boxes are scrollable (drag, wheel, scrollbar); horizontal carousels do not widen the page
- `text-overflow: ellipsis` and `-webkit-line-clamp` / `line-clamp`
- `object-fit` / `object-position` (contain, cover, none, scale-down)
- `filter` color functions (brightness, contrast, grayscale, sepia, invert, saturate, opacity); translucent surfaces with `backdrop-filter` remain readable
- `width: fit-content` / `max-content` / `min-content`
- `<video>` and `<audio>` play in-page via system media player (FFmpeg): poster, play button, control bar, seeking, volume, "Open in Video Player"; `HTMLMediaElement` API and events
- `<picture>`: source matching `type` and `media`; `srcset` selected according to `sizes` and image width
- `<dialog>`: `showModal()` centered on dimmed page, `close()`, `returnValue`, Escape, `<form method=dialog>`
- Form: `range` slider, `color` color picker, `number`, date / time fields, `<progress>` and `<meter>` bars
- JS: `ResizeObserver` notifies size changes on every layout, `matchMedia` `change` events, real `structuredClone` (cycles, Map, Set, Date)
- `getBoundingClientRect` returns the block's own box (including relative offset and translate)
- When browser closes, the engine retains nothing: worker threads stop, QuickJS compilation runtimes, bytecode cache, prelude, cookie jar, Web Storage, and font metrics are purged from memory (logged as "engine released" and "workers stopped")
## [1.0.1] — 2026-10-31

**66 changes.** Detailed lists: `docs/changelog/1.0.1-*.md`.

### Welcome Tour (25)

- When pressing **Get Started** in the setup wizard (`getStarted()`), if the tour was not previously completed, instead of Tips
- Ten steps; each displays a spotlight (dimming + yellow ring) over a real UI element and a card next to it:
- During "Show me", a ghost pointer glides to the target and taps it; actions via shell APIs
- Step 1, Real windows: Three apps open; left half, right half, then quarter (apps fitting half on small screens first: Terminal, Text Editor, Files); followed by Window View.
- Step 2, Launcher and Quick Search: The Launcher (Start menu in taskbar layout) opens; two letters of an app are typed into Quick Search (a prefix that does not collide with another app is chosen from its name in that language) and opened with Enter.
- Step 3, Two desktop layouts: Dock ↔ taskbar layout switches live, Start menu opens, reverts back.
- Step 4, Control Center: Panel opens, dark mode is toggled on (or off if already on), three accent colors are tried, all reverted.
- Step 5, Real multitasking: Browser on the left half; Radio on the right (installed, if station is known and online, it starts playing) or System Monitor with live graphs; Browser scrolls.
- Step 6, App Store and security: App Market opens, alongside Settings > Privacy and Permissions (App Guard). Permissions once, App Guard and `sdmc:/NexvynOS` are explained.
- Step 7, App in 20 seconds: "Tour Snake" project is created from the `snake_py` template (`studio::writeProject`, `renderIcon`, `registry::installPackage`), opened in Studio, the Run command in the menu (`windowMenuDispatch`) is executed, the app opens next to the code. 6 languages are mentioned (including real CPython 3.12).
- Step 8, Game in three taps: Game Engine opens, Game wizard: genre (wizard's controller focus), theme, and Create my game! (calculated from wizard layout), then Play; game window opens.
- Step 9, Handheld mode, TV, and inputs: Keyboard Shortcuts (including controller buttons) window, then Settings > Controllers. The card indicates whether currently in handheld mode or TV.
- Step 10, Language and accessibility: The entire UI switches to Japanese for 2.4 s (English if already in Japanese) and reverts back; then Settings > Accessibility (Screen Reader).
- Settings modified by a showcase (`shell.layout`, `appearance.mode`, `appearance.accent`) revert to their previous values when the step ends
- Windows opened by the showcase close when the step ends; unless the user started using one during "Let me try"
- The Game Engine step borrows controller mode (`MODALITY_PAD`) for genre selection and immediately returns it.
- Touch and mouse: buttons on the card. Controller: **A** = Show me / Next (if focus is on a card button, that button),
- While the tour card is open (intro, choice, showcase, finished), no input passes to the underlying UI: at the beginning of shell `route()`
- **Reduce Motion**: spotlight does not slide, ring does not pulse, pointer jumps without gliding, card appears without sliding.
- If Screen Reader is enabled, each card is read with its title and text; buttons are labeled.
- Scaled for handheld mode 125% (1024×576 logical) and TV; card is placed next to the target, on large targets (windows, panels)
- Setting keys: `tour.showcaseDone` (finished or closed, no longer starts automatically), `tour.showcaseStep`
- Restarting: **Tips** ("Welcome Tour" button in the hero section, Go menu, `tips` argument `tour`),
- The legacy "welcome tour replay" in the setup card (intro + what you can do + short tour pages,
- `autorun.txt`: `setup <language> tour` (setup + tour as if "Get Started"), `tour [start|end]`, `tourwait <mode>` (tour

### Forum reports: filenames, Save As, deletion and merging, reset, system file warning (29)

- **Root cause (former line 475):** The Save button always constructed the path using the currently open folder (`fsx::join(d.dir, ad)`). Tapping a folder once in the list (the most natural gesture on Switch) merely selected that folder, while saving occurred into the parent folder: the file appeared "as if saved to the selected location" but ended up elsewhere. Now, if a folder is selected in the list, the file is saved there (double-tapping continues to open the folder). Since Text Editor, Writer, Sheets, Slides, Paint, Code, 3D Modeling, Notes export, and the SDK's `ui.saveFile` call use the same dialog, all are fixed; the apps' own Save As code was already using the selected path correctly.
- The save dialog displays the full target path beneath the name field ("Destination: sdmc:/NexvynOS/Users/<ad>/Documents/Odev.txt"); the path below the title is now also the actual path instead of `~`.
- When pressing Cancel on the "Replace?" prompt, the save dialog does not disappear, it returns intact.
- In Text Editor, **File > Show in Files** now opens the file's folder with the file selected (previously it only opened the folder).
- The Files status bar displays the real path of the open folder or selected item (`sdmc:/NexvynOS/Users/<ad>/Documents/...`): clarifying that the folder appearing as "Documents" in the UI is `Documents` on the card.
- Added "Where are my files?" section to user guide (en + tr): Documents = `sdmc:/NexvynOS/Users/<ad>/Documents`, English names of other folders on the card, entire SD card under **This Console > SD Card** in Files.
- **Root cause:** Nexvyn OS was writing names as valid, NFC (composed) UTF-8; there were no NFD, corrupted UTF-8, or Latin-5 bytes. The issue is in the console's own FAT driver: FS service receives the UTF-8 name, but the underlying FAT driver reads part of the bytes as Shift-JIS (switchbrew/libnx issue #90). UTF-8 bytes of characters like `ş ğ Ç Ğ Ö Ş Ü` are considered "lead bytes" in Shift-JIS; followed by a space, period, digit, or end of string, the name is stored irreversibly. It can be opened by its filename (the saving app continues to find it) but is absent from the directory listing: because Nexvyn OS Files, sphaira, and other homebrew use the same service, none of them show it, whereas a computer does. (Example: `Kuş.txt`, `Görüş 2.md`.)
- New `core/fsname` (pure functions, host-tested): `clean()` fixes invalid UTF-8 (Windows-1254), converts Latin letter + combining accent to a single character (NFC), replaces FAT-forbidden characters `" * / : < > ? \ |` and control characters with `_`, trims leading/trailing spaces and trailing periods, prepends `_` to device names like `CON`/`NUL`, truncates the name to 255 bytes (preserving extension). `ascii()` also strips accents (`ş→s`, `İ→I`, `ß→ss`, `æ→ae`, typographic quotes and dashes), converts other alphabets to `_`; if no letters remain, name becomes "File".
- Every name created on the SD card (`sdmc:`) is converted to plain ASCII letters via `fsname::forDir()`; USB drives (libusbhsfs, custom driver) preserve all characters, applying only `clean()`. Covered areas: save dialog and "New folder" button, new folder/file in Files, rename, batch rename, copy/move/paste (including subfolders), zip extraction and compression, move to Trash and restore, new folder and rename on desktop, Browser downloads.
- User is notified when a name changes: in the save dialog "On SD card, characters like ş, ö, ü... become s, o, u", in Files after rename notification "Renamed to Odev.txt".
- **Recovering old files:** On first launch (once, `files.nameRepairV1`), Files searches recent files and Trash records (`.origins`) for files under the home directory that do not appear in the listing, and if found, offers to repair their names; files are renamed with their names to become visible, Recents and Trash records track the new names (`os::recentReplace`).
- **File > Repair Filenames…** converts non-compliant names in the open folder (and old files hidden in this folder) to plain-letter names after prompting with a sample list. A repaired name cannot be reverted to its old (unlisted) name via Undo.
- **Delete Immediately**, **Empty Trash**, and deleting within Trash always prompt and display the item count, the number of files inside them, and the total size ("3 items · 245 files · 1.2 GB"; for very large folders, counting stops at 4000 items and is shown with a "+").
- Delete on USB drive no longer copies items to the Trash on SD card (previously copying everything to SD card): warns that there is no Trash on USB, prompts with count and size, and deletes permanently.
- When pasting/moving, if a folder with the same name exists, the primary and default option is **Merge**: new content is added to the existing folder, subfolders are merged as well. If there are conflicting files inside, a single prompt (Replace / Keep Both / Skip) decides for all. When moving on the same volume, items are moved by renaming (rename), and the source folder is deleted once empty; skipped files remain in the source.
- **Replace** on folders now explicitly prompts: "Everything inside existing folders will be deleted first (1 item · 812 files · 3.4 GB). This action cannot be undone. Select Merge to keep everything and add new items."
- `fjob::C_MERGE` and `innerConflict` (files_jobs): copy, move, and merge run in a thread under the same rules; progress and cancellation as before.
- **Root cause 1 (`resetAllSettings`):** Developer > Reset all settings (and About > Reset > Reset Settings) intentionally preserved the `user.setupDone` value; additionally, because `users.switchLinks` was deleted, on the next boot the Switch profile remained unlinked and a new user could be created with the profile name. Now, reset writes `user.setupAgain`; the first `settings::load()` on the next boot turns this into `setupDone = false`, opening the setup wizard pre-filled with name and language. Profile links and home folder are preserved; the setup wizard uses the existing home folder even if the name changes (only altering the display name). The reset session continues to work as before until restarted.
- **Root cause 2 (Erase Nexvyn OS):** After erasure started, in-memory settings (`setupDone = true`) still lingered; during the final frames of the erase screen or at shutdown (`shell::shutdown` → `settings::saveNow`), `settings.json` was rewritten, and only `erase::finalSweep()` in `main()` cleaned it up. If shutdown didn't reach that point (an error during shutdown, closing via HOME), the file remained and setup was skipped. Now, when erasure begins, `settings::eraseAndFreeze()` resets in-memory settings to defaults (setup not completed) and writes nothing to disk during that session.
- Descriptions of reset options (8 languages) state what actually happens: settings revert to defaults, setup wizard runs on next boot; files, applications, and users remain. The description of Erase Nexvyn OS also mentions the setup wizard. The "Resetting settings" section in the user guide has been updated.
- Files, Terminal, Text Editor, and Code warn before modifying anything under `sdmc:/atmosphere`, `sdmc:/bootloader`, the system's own data folder, `sdmc:/emuMMC` (`emummc`), `sdmc:/switch`, `sdmc:/config`, and `hbmenu.nro`, `boot.dat`, `boot.ini`, `payload.bin`, `exosphere.ini` at the root: "This is a system file belonging to your Switch's custom firmware. Modifying or deleting it may prevent your Switch from booting." The default button is **Cancel** (B / Escape also cancels), **I understand, proceed** performs the action; the **Don't ask again this session** checkbox suppresses the prompt until restart. This is a warning, not a block.
- Operations prompted in Files: move to Trash, Delete Immediately, rename (before starting to type), batch rename, cut/paste and drag-and-drop move (since the originating folder also changes), copy/paste inside, duplicate, compress, extract, new file/folder, Repair Filenames. The save dialog prompts before saving to these locations.
- Terminal: prompts on `rm`, `rmdir`, `mv` (source and destination), `cp` (destination), `touch`, `mkdir`, `curl -o` / `wget -O` (or working directory), and `>` / `>>` redirections; on Cancel, prints "Cancelled: console system files were not modified."
- Text Editor and Code: prompt once on the first save (including autosave) of a file in these locations; if rejected, document is locked and must be saved elsewhere via Save As.
- Reading, opening, and copying out of these folders never prompts. Switch tools (Mod Manager, Cheats, Sysmodules, Overlays, YamaNX) write to these paths intentionally and use their own confirmations; they are not intercepted. `sdmc:/NexvynOS/System` remains locked with App Guard as before.
- A single shared helper: `fsname::isConsoleSystemPath()` (case, `.`/`..`/`//`, and trailing dots are normalized) and `os::confirmConsoleChange()` (confirmation dialog in shell, new alert type with checkbox). Described in the Files section of the user guide.
- Version 1.0.1.

### Nexvyn OS Studio fixes (12)

- C, Squirrel, and Java files now open in a tab in Studio. `.c`, `.h`, `.nut`, and `.java` were missing from the `isTextFile()` list; files such as `main.c` were sent to the separate Code Editor app. `.mjs`, `.toml`, `.yml`, and `.yaml` were also added to the list; these files now also appear in Find in Project results.
- Syntax highlighting (`code_highlight`) gained two new languages: Java (keywords, primitive types, annotations like `@Override`) and Squirrel (`foreach`, `local`, `clone`... with `//`, `/* */`, and `#` comments). C files open in C mode; since Studio compiles C applications with TinyCC, `.h` headers are also treated as C (Code Editor continues opening `.h` as C++, both use the same C-like highlighter).
- Ctrl+/ (toggle comment) uses `//` in Java and Squirrel.
- Code Editor's Language menu also includes Java and Squirrel; `.java` and `.nut` files are highlighted there as well.
- Python and JavaScript files previously showed "Plain Text". The language name is now correct for every supported language: Lua, JavaScript, Python, Squirrel, C, Java, JSON, Markdown, HTML, CSS, YAML, TOML… Names come from the `code.lang.*` keys shared with Code Editor; unused `studio.lang_*` keys were removed.
- Run / Restart in Studio was shifting the app window 28/24 px to the right and down each time. The "do not open directly on top of another window of the same app" rule in `wm::create()` was also counting the old window that was still closing. Closing (`closing`) and crashed (`faulted`) windows are no longer counted; restarted apps open in their saved position.
- Legacy texts have been updated; in all 8 languages: the slogan now says "apps in six languages", "Open Example" no longer mentions only Lua, and "SDK Reference" states that it covers all six languages.
- The template count under "New Project" is not hardcoded (it previously said "15 templates" when there were 18): template and language counts are calculated dynamically ("Start with one of 18 templates in 6 languages").
- Language filters are generated from the templates themselves: Lua, JS, Python, Squirrel, C, and Java (only languages with at least one template). There is a small gap between type chips and language chips; in a narrow window, chips squeeze together but fit on the line.
- A filter that hides the selected template selects the first visible template; Next no longer proceeds with a hidden template.
- Selection with D-pad: when the gallery opens (and when returning via "Choose Another Template"), controller focus moves to the selected card (`ui::padFocus`, scrolling until the card is visible if necessary). As the D-pad navigates between cards, the selection follows along; pressing A on a selected card advances to the next step.
- Language badges on example and template cards (especially dark blue "Lua" on a dark card) were illegible. `languageBadge()` now lightens the text color in dark theme and darkens it in light theme (roughly 4.5:1 and higher contrast in both themes); the badge background remains a subtle tint of the color.
## [1.0.0] — 2026-10-30

**1198 changes.** Detailed lists: `docs/changelog/1.0.0-*.md`.

### System-wide and store (17)

- Video and Live TV: Tapping the screen in full screen toggles controls; the UI no longer flashes on every tap, double-tap toggles full screen
- App Store: 120 apps, games, and demos; with categories, screenshots, permissions, and SHA-256 verification
- App Store: Chess, Solitaire, Minesweeper, Racer, Kanban, Piano, and 23 more apps moved from system to store; old data is preserved when installed with the same ID
- Desktop: Default folders do not include apps moved to the store; Games folder contains PC Games, Retro, Game Workshop, and Homebrew
- Desktop: Tips and App Store on desktop; also added once to existing desktops
- Modding folder: 12 apps including new tools; also added to the Modding folder on existing desktops
- Links: nxv://app, nxv://store, and nxv://settings links open from anywhere, including Browser, Files, and Notes
- Quick Search: Search results from open apps are listed under the "In Apps" heading
- App Installer: Confirmation notice appears only when network or file permissions are requested; old "SXAPP" text on its icon is now "NXVAPP"
- App uninstallation is logged to the system log
- Files: Spreadsheet, presentation, font, and document files have their own icons; CSV and TSV previewed as text
- Wallpapers: Turkish and English names for five new wallpapers
- Languages: Entire UI and all built-in apps translated into German, French, and Spanish
- Developer tools: lua_check catches unknown icon names; py_check catches nested conditionals that do not run in the console
- Developer tools: make_icon.py generates built-in styled app icons with a single command
- Developer tools: ui_smoke.py launches all apps in an emulator, captures screenshots, and reports crashes; release.py publishes releases with a single command
- App Store repository: build_store.py generates packages, catalog, and lists; catches used but undeclared permissions before publishing

### Reset, Switch profile, Switch Tools, and SDK 1.6 (24)

- Settings > General > Reset: new "Erase Nexvyn OS" option wipes all data inside sdmc:/NexvynOS and reverts Nexvyn OS to its freshly downloaded state; setup wizard starts on next boot
- Erase Nexvyn OS: items to be deleted (all users, installed apps, added fonts and sounds, settings and PINs, system updates, backups, mod saves, logs, caches) are listed with size and file count
- Erase Nexvyn OS: button is held for 3 seconds to confirm; prompts for PIN first if set; guest session cannot perform erasure
- Erase Nexvyn OS: closes all apps first, stops FTP/MTP, music, and radio; erasure runs in the background with a progress bar, then Nexvyn OS reboots automatically
- Erase Nexvyn OS: only touches sdmc:/NexvynOS; games, save data, Atmosphère, sdmc:/switch, other homebrew, and the NexvynOS.nro file are preserved (even if .nro is in this folder)
- Erase Nexvyn OS: files written during shutdown are also cleaned up in a final pass; any undeleted items are listed and written to System/Logs/erase.log
- Settings > General > Reset section also includes "Reset Settings"; the difference between the two options is explained below
- Switch profile on boot: the console profile from which Nexvyn OS was launched logs directly into the user linked to that profile, skipping the Nexvyn OS user picker
- In applet mode (Album), the console's native profile picker opens; if only one profile exists, it is selected automatically; if canceled, it continues with the last user
- When a profile appears for the first time, its user is created automatically (name: profile nickname, picture: profile picture) or an existing user with the same name is linked to it; the link is stored by profile ID
- Profile picture is saved to the user's Library folder and updated when changed on the console (unless the user has chosen another picture)
- If the user has a PIN, it is still prompted; guest session continues to be accessible from the lock screen
- Setup wizard populates name and picture from the selected Switch profile
- Settings > Users: "Use Switch profile on boot" (default on); when disabled, the old user list returns
- New "Switch Tools" category: Mod Manager, Mod Finder, Cheat Manager, System Modules, Game Info, Turkish Patches, YamaNX, Save Backup, Clock Profiles, Overlays, Atmosphère Settings, Crash Reports, Patch Manager, and Homebrew all in one place
- Switch Tools appears with its own category (red icon) in the app list, taskbar menu, and app store; named in five languages
- The "Modding" folder on the desktop is renamed once to "Switch Tools", preserving your custom items inside and adding missing tools
- Game Engine moves from the Games folder on the desktop to next to Studio; old "Game Workshop" shortcuts take the new name
- Modding cards in the Tips app explain the Switch Tools folder
- SDK 1.6: `fs.unzip(zip, hedef, bitti, ilerleme)` extracts zip files in the background; creates folders, overwrites existing files, skips zip-slip paths, with a limit of 20,000 files / 1 GB
- SDK 1.6: `sys.games()` lists games on the console with ID, name, version, and publisher; if a callback is provided, the full list is returned once scanning completes
- New "games" (Installed games) permission: shown in five languages in the install window and Studio's permission list
- fs.unzip and sys.games work in Lua, JavaScript (including Promise), Python, and Squirrel apps; Studio autocomplete and SDK documentation updated
- App checkers (lua_check, js_check, py_check, rt_check) recognize new functions; apps using sys.games without declaring the "games" permission trigger a warning

### Display modes and input (23)

- TV: Display is now rendered at the TV's native 1080p resolution in docked mode (Settings > Display > TV resolution: 1080p / 720p; 720p in applet mode due to insufficient memory)
- TV: UI scale can shrink down to 67% on TV; 67% is pixel-for-pixel native resolution on a 1080p TV, default is 80% (1600 × 900)
- Display: "Layout" option: "Separate for handheld and TV (recommended)" or "Same on both"
- Display: Handheld and TV UI scales in two side-by-side cards, with a small preview of the screen and logical resolution; adjusted via − / + buttons (also with controller)
- In separate layout, TV retains its own Dock size and position, desktop icon size and arrangement, font size, cursor size, and cursor hiding settings
- Windows remember their position and size for each mode; docking/undocking restores them to where they were left in that mode (if no position is remembered, moved proportionally and kept onscreen), with a brief, smooth fade-to-black transition
- Desktop and Accessibility settings indicate which mode's setting is being modified in separate layout
- UI scale buttons in Control Center use TV steps when on TV
- Setup wizard's scale selection uses new TV values (small 67%, normal 80%, large 100%); no new question added
- Controller: Settings > Controllers > Button mapping: each button (A, B, X, Y, L, R, ZL, ZR, +, −, both stick clicks, four D-pad buttons) can be assigned an action: select/click, back/close (×), close window, context menu, app launcher / Start, switch window, show desktop, Notification Center, Control Center, on-screen keyboard, screenshot, search, assistant, scroll mode, zoom, volume and brightness up/down, lock screen, focus navigation, or nothing
- Controller: Preset layouts: Standard layout (default, B = back/close), Alternative layout (A/B swapped), and Southpaw layout; "Reset to defaults" button
- Controller: Button test area: displays which function the pressed button triggers without executing anything (ends after a few seconds or when holding + and −)
- Controller: Red warning appears if no button is assigned to select or go back
- Controller: Mapping applies to desktop, menus, dialogs, and built-in apps; games and apps reading the controller directly continue receiving raw inputs
- App SDK: Lua, JavaScript, and Python apps can optionally read user-mapped actions via `input.action("back")`
- Controller: While holding the button assigned to "Scroll mode", the left stick scrolls the page instead of moving the cursor
- Controller: Shortcut summary (Ctrl+/) shows current button mappings and two fixed hold combinations in the controller column
- Input type tracking: the system tracks the last active input method (touch, mouse, keyboard, controller) and adapts accordingly
- Controller: Cursor is hidden when navigating with the D-pad, and a persistent focus ring highlights the selected item; focus ring does not appear on touch
- Controller: Cursor hides if the stick is idle for 3 seconds (Settings > Controllers > Hide cursor when idle); pressing A while hidden reveals the cursor first without blindly clicking
- Controller: Focus defaults to the primary button when alert and confirmation dialogs appear; A and B hints (showing the correct button letter based on mapping) appear on buttons
- Keyboard: Tab / Shift+Tab and arrow keys move the focus ring across Control Center, Notification Center, menus, and desktop; Enter / Space activates the selected item
- Settings > Keyboard: "All keyboard shortcuts" cheat sheet can be opened and navigated to key mapping

### Permissions: single decision per app (22)

- When selecting "Get" for an app requesting permissions in the App Store, the install page opens first: requested permissions are listed with their icons and descriptions; choosing "Install" grants these permissions.
- The small "Customize" link on the install page adds a toggle to each permission; unwanted permissions can be disabled before installation.
- If an update in the App Store requests a new permission, only that permission is shown in the update confirmation ("Update"); previously answered permissions are not prompted again.
- Updates that do not request new permissions (and such updates within "Update All") start immediately without prompting; those requiring new permissions are brought up individually for confirmation.
- The install page opened from a file (App Installer) uses the same permission rows and "Customize" link; "Install" or "Run" saves your decision.
- When updating from a file, new permissions are marked with a "New" tag, previous responses ("Allowed" / "Not allowed") are displayed next to old permissions, and these responses are no longer overwritten.
- The App Store app details page displays your decision next to each permission for installed apps.
- "Install from File" in the App Store now opens the install page showing permissions and signature instead of installing the package directly.
- An app arriving without an install page (manually copied to SD card, legacy package) is prompted only once in a single dialog on first launch; it is never asked again.
- Apps never prompt for permissions at the moment they use a feature; unauthorized calls fail silently and the reason is written to the app's log.
- `sys.requestPermission` prompts again for a disabled permission only when the app explicitly requests it and only once per session; this is the only runtime permission prompt possible.
- Your own app run from Studio or the Code app is granted its declared permissions without prompting.
- Permissions checked in Studio take effect immediately on the next "Run" without reinstalling the app.
- Built-in system apps and optional system apps installed from the App Store are trusted and never prompt for permissions.
- Clipboard is no longer a permission: `sys.clipboard` works for reading and writing across all apps (Lua, JavaScript, Python, Squirrel, C, Java).
- The `"clipboard"` permission in legacy apps' `app.json` files is silently accepted; the app continues to run unchanged.
- Clipboard permission has been removed from install pages, first-launch prompts, Studio's permission list, and Settings > Privacy and Permissions.
- Studio cleans up the now obsolete `"clipboard"` entry when saving `app.json`.
- Settings > Privacy and Permissions remains the place to change your decisions via per-app toggles; packages run only once (not installed) no longer appear in the list.
- `nxvapp_pack.py`, `catalog_check.py` (also with `--strict`), and Lua/JS/Python/new runtime checkers issue a "clipboard no longer needs a permission" warning instead of an error for `"clipboard"`.
- SDK reference (SDK.md), `.nxvapp` format specification, and developer guides document the new permission flow and permissionless clipboard; Studio autocomplete reflects the new return value for `sys.clipboard`.
- New strings added in English, Turkish, German, French, and Spanish.

### System resilience and app lifecycle (65)

- An uncaught C++ exception in an app (e.g. `std::stoi` invalid argument, `vector::at` out of range, out of memory) now only closes that app's window; Nexvyn OS continues running.
- A memory error in app code (null pointer, etc.) is isolated once per session: the window closes, the system stays up, and the user is advised to restart soon (`system.crashIsolation` setting, default on).
- An alert stating "“X” quit unexpectedly" appears for the terminated app, with error message and Reopen / Show Report / OK buttons.
- A detailed report is saved to the System/Logs/Crashes folder for each isolated crash.
- An app that crashes three times in the same session will not reopen; an alert is shown explaining the reason and advising the user to restart Nexvyn OS.
- Background services (alarms, reminders, automation, etc.) also run protected: a failing service is stopped for that session and a notification is displayed, preventing the system from crashing on every frame.
- App object instantiation, `onOpen`, `onLowMemory`, `canClose`, `onClose`, and destructor calls are also covered by the same protection.
- Mouse and touch events now also include the app name in the crash report (previously only keyboard and update calls were named).
- The crash log now includes the version, application ID, uptime, memory usage, registers, in-code addresses (for addr2line), and the call stack extracted from the frame pointer.
- The last 50 log lines are appended to the end of the crash log; these lines are kept in a fixed buffer without using the heap, allowing them to be written even with corrupted memory.
- In unhandled C++ exceptions (`std::terminate`), the log also writes the exception type and message.
- On boot following a crash, a "Nexvyn OS closed unexpectedly" window appears: Reopen / Show Report / Ignore.
- Crash reports are named with the date and time and stored in the System/Logs/Crashes folder; the latest 10 reports are kept.
- Thanks to the session flag (Logs/session.lock), sessions that ended without leaving a log (power outage, forced shutdown) are also detected, and an "improper shutdown" notification is displayed.
- After two consecutive crashes, Nexvyn OS boots into Safe Mode.
- If ZL + ZR are held down during boot, Nexvyn OS boots into Safe Mode.
- In Safe Mode, login items do not open, windows are not restored, and automations do not run.
- An orange "Safe Mode" badge appears at the top of the screen; tapping it displays options: Exit Safe Mode / Stay in Safe Mode / Turn Off System Updates.
- Upon exiting Safe Mode, skipped login items and windows open immediately without requiring a restart.
- A crashed application is not automatically reopened on the next boot, neither via login items nor via window restoration.
- If the settings file is unreadable, its last intact copy (settings.json.bak) is restored; user settings do not revert to defaults.
- A separate watchdog thread notes which application is running if the main loop does not progress for 10 seconds; if the system recovers, the note is deleted and how long it stalled is logged.
- If a frozen session was force-closed, a "The system became unresponsive while running 'X'" warning is shown on the next boot, and that application is not automatically opened.
- The time spent per frame by each window is measured; a consistently lagging window is marked as "Not Responding".
- "(Not Responding)" is appended to the title of an unresponsive window, its content is dimmed, and an hourglass icon is placed in its center (also in Window View).
- If unresponsiveness persists for several seconds, a "Force Quit / Wait" prompt appears; if Wait is selected, it will not prompt again for 30 seconds.
- A slow background window is updated twice a second and drawn once every two seconds; thus, it cannot slow down the entire system.
- When the window speeds up again, the flag is removed automatically.
- New "Force Quit Applications" window: open applications are listed with their icons, statuses (Running / Minimized / Not Responding / window count), frame times, and memory usages.
- The Ctrl+Alt+Esc shortcut opens the Force Quit window.
- Holding down the + and − buttons together for 1.5 seconds opens the Force Quit window even if a game has captured the controller; during this, neither Launcher nor Window View remains open.
- New `onSuspend` / `onResume` events for applications: called when the HOME menu opens or when the console goes to sleep and resumes.
- New `onFocusChanged` event: called when a window gains or loses keyboard focus.
- New `onAutosave` event: each window is saved sequentially at the interval set in `system.autosave` (default 120 s), one window per frame.
- All applications are saved and settings are written to the card when exiting to the HOME menu or before sleeping.
- New `hasUnsavedChanges` query: applications with unsaved work are known at shutdown.
- "Quit Nexvyn OS" now closes applications one by one; save prompts appear, and if an application selects Cancel, the exit is aborted and it reports which application blocked it.
- "Restart Nexvyn OS" no longer forcefully closes windows and discards unsaved work; applications grant shutdown permission, and windows are reopened after login.
- Before restarting or shutting down the console, applications are saved, the session is remembered, and the session is marked as properly closed; if the request fails, everything reverts to its previous state.
- Battery, network, and dock information are refreshed immediately upon waking from sleep; a running FTP server is restarted in place of a dead listening socket.
- A PIN-protected console displays the lock screen upon waking from sleep (`security.lockOnWake`, default on).
- Open windows (application, opened file/address, desktop, minimized state) are remembered and reopened on the next login (`system.reopenWindows`, default on).
- The session is updated every 20 seconds (written only if changed), allowing windows to be restored even after a crash.
- During restoration, games, hidden/portable applications, the last crashed application, and applications that are already login items are skipped; non-existent files are no longer attempted to be opened.
- Unused `wm::route` code was removed.
- A window dragged and dropped outside the screen is pulled back; at least 80 pixels and the title bar always remain accessible.
- When scale, dock, or layout changes, the restore sizes of windows are also fitted to the screen; a window exiting maximization does not remain off-screen.
- When a window opened as maximized is unmaximized for the first time, it no longer has zero size, but takes a reasonable centered size.
- Windows snapped to half or quarter screen do not turn into fullscreen when scale/layout changes; they retain their snapped layout.
- When dock size, position, or auto-hide changes, maximized and snapped windows adjust to the new area.
- Corrupted or hand-edited saved window sizes (zero, infinite, excessively large) are ignored; minimum sizes larger than the screen are fitted to the screen.
- Ctrl+` / Ctrl+Shift+` cycles between windows of the frontmost application.
- Ctrl+Alt+B brings all windows of the frontmost application on this desktop to the front.
- When switching desktops, the left-behind window's text focus and controller capture are properly released (bug fix).
- A closed window never remains focused, and its previous slot in Window View is cleared (bug fix).
- "Show Desktop" remembers windows by their IDs; a wrong window is not restored in place of a window closed in the meantime (bug fix).
- Content textures of windows that have been minimized for 20 seconds or on another desktop for 60 seconds are released; they are redrawn when the window becomes visible.
- When memory runs low, textures of hidden windows are freed immediately, and a notification listing the top memory-consuming windows is shown; tapping the notification opens the Force Quit window.
- Battery Saver: when not charging and battery drops below 20%, frame rate is capped at 30 fps, and at 10 fps while idle, displaying a notification (`power.batterySaver`, `power.batterySaverLevel`).
- Idle dimming: if no input occurs for `power.dimAfter` seconds, screen brightness dims to one-third, returning on the first touch; windows holding the controller, such as games and videos, keep the screen awake.
- If a crash or power outage occurs while dimmed, brightness is restored on the next boot; brightness is also restored when exiting to HOME and on shutdown.
- Boot time is logged stage by stage (settings, SDL, fonts, input/audio/network, shell).
- The log file begins with a real date/time stamp.
- Sleep, wake, dock changes, system quit requests, lagging windows, and memory warnings are logged with "life" / "warn" tags; reports also display the number of warnings in the session.
- The language checker does not mistake .log/.txt/.json filenames for translation keys.

### Desktop shell (70)

- Launcher: Simply start typing; anything typed without tapping the search box immediately filters applications
- Launcher: If a USB keyboard is used, the search box is focused as soon as it opens; the on-screen keyboard does not open automatically on touch or controller
- Launcher: Search is case-insensitive and insensitive to Turkish characters (ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c), typing letters in sequence also finds matches ("hsp" → Calculator), and it also searches by category name
- Launcher: Results are sorted by match quality and application launch frequency
- Launcher: Arrow keys select an application, Enter opens it; Page Up/Down switches pages, Home goes to the first application
- Launcher: "Recents" row at the top (Setting key `launcher.showRecents`, default on)
- Launcher: When the on-screen keyboard is open, the application grid stays above the keyboard, preventing results from being obscured
- Launcher: "Edit Applications" mode: icons jiggle, installed applications are uninstalled via the × button, exit with "Done"
- Launcher: A dot beneath the names of running applications, and a red number badge on those with unread notifications
- Launcher: "Keep in Dock" option in the right-click menu
- Launcher: Button to perform the same search in Quick Search with a single tap if there are no results
- Launcher: In touch mode, category tabs and pagination dots have larger touch targets
- Quick Search: File index is persistent (~/Library/Caches/quicksearch); not rescanned from scratch on reboot
- Quick Search: The index is updated in the background in slices of a few milliseconds per frame without system hitching; up to 15,000 items and 8 folders deep, excluding ~/Library
- Quick Search: System Settings sections in results; found with words like "wifi", "brightness", "wallpaper", directly opening the relevant section
- Quick Search: System actions: Lock, Screenshot, Window View, Show Desktop, Sleep, Dark Mode, Do Not Disturb, Night Mode, Battery Saver, Empty Trash, Keyboard Shortcuts
- Quick Search: Unit conversion ("10 km miles", "72 f", "5 kg to lb", "2.5 gb mb"); length, weight, volume, temperature, speed, data, duration, area
- Quick Search: Currency conversion ("100 usd try", "50 € ₺") using rates downloaded by the Currency app; if no rates, suggests opening Currency
- Quick Search: Frontmost application's menu commands are also searched and executed upon selection
- Quick Search: Results in titled groups (Top Result, Answers, Applications, System Settings, Actions, Files, Web)
- Quick Search: On an empty search, recent searches (clearable) and recently used applications are displayed
- Quick Search: Switch between groups with Tab, Page Up/Down, show file in Files with Ctrl+Enter; typing after tapping a row returns to search
- Quick Search: "Show N more files" displays all file matches; long lists scroll and keep the selected row visible
- Quick Search: Its panel stays above the on-screen keyboard and the Dock
- Quick Search: Recently opened files are prioritized in file results; applications are also searchable by their descriptions
- Notification Center: Notifications are grouped by application; multiple notifications appear as a stack and expand upon tapping
- Notification Center: Each group has its own clear button, each card has its own dismiss button
- Notifications: Timestamps are displayed as "Just now", "5m ago", "Yesterday", "3 days ago", or as a date
- Notifications: History persists after reboot (System/Config/notifications.json)
- Do Not Disturb: "For 1 Hour", "Until Tomorrow Morning", and "Every Night 22:00–07:00" options (hold / right-click in Control Center)
- Dock: Number badge on icons of applications with unread notifications; disappears once the application is used
- Notification banners: Do not dismiss while hovered by the cursor; "+N more notifications" button if more than three appear simultaneously
- Notification Center: Dot on unread notifications, "No Notifications" text when empty, moon icon when Do Not Disturb is active
- Control Center: Night Mode button (Display settings on long press)
- Control Center: Battery Saver button (`power.batterySaver`) and status ("Currently active" / "Below 20%"); while saver is active, Dock magnification is disabled and screen saver shows a clock instead of 3D
- Control Center: Now playing radio tile: station, song, play/pause, and next
- Control Center: Tapping the speaker icon mutes/unmutes audio; brightness and volume percentages are displayed
- Control Center: Icon according to Wi-Fi signal strength, remaining time estimate on the bottom battery row (Battery settings on tap); panel scrolls at large UI scales
- Dock: Pinned applications are reordered by dragging, removed when dragged outside the Dock
- Dock: Recent applications section (enabled from Dock menu, `dock.showRecents`)
- Dock: Right-click on background or divider: Magnification, Auto-Hide, Recents, Dock Settings
- Dock: In application menu: "Show All Windows", "Bring All to Front", "Hide", and "New Window"; the frontmost window is marked in the window list, minimized ones indicated
- Dock: Trash full/empty state is not read from the SD card every frame (smoother)
- Dock: Right-click on Downloads: Open and Add to Desktop
- Menu bar: Clicking the clock opens the calendar; month navigation, today, dots on days with events, events for the selected day, Calendar and Notification Center buttons
- Menu bar: Remaining time / time until full estimate, Battery Saver, and "Show Percentage" options in the Battery menu
- Menu bar: Help menu: search in menu commands, Keyboard Shortcuts, Quick Search
- Menu bar: Moon icon when Do Not Disturb is active; clicking opens its options
- Menu bar: Long application menus no longer overflow beneath icons on the right
- Menu bar: Status icons are wider in touch mode; signal quality and "Copy IP Address" in the Wi-Fi menu
- Menu bar: "Keyboard Shortcuts…" in the System menu; "Force Quit…" now opens the Force Quit Applications window; "Bring All to Front" (Ctrl+Alt+B) in the Window menu
- Desktop: A shortcut to an uninstalled application appears faded with a download badge; opening it suggests the App Store or removing the shortcut instead of a broken shortcut error
- Desktop: Default folders are created only with applications available in this release; if none exist, no folder is created
- Desktop: Select icon by typing letters (first icon whose name starts with typed characters)
- Desktop: Ctrl+Shift+N new folder, Ctrl+D duplicate, Ctrl+I info, Ctrl+/ shortcuts, Home/End first/last icon
- Desktop: "Clean Up" command arranges icons by closing gaps without altering their order
- Desktop: "Select All" and "Keyboard Shortcuts…" in the right-click menu
- Desktop: Automatic wallpaper change (every 5 min, 15 min, hourly, daily) and "Next Wallpaper"
- Keyboard Shortcuts window: keyboard and controller shortcuts in two columns
- Alert dialogs: Button selection via Tab and arrow keys (focus ring), Enter/Space activates
- File picker dialog: Search box and filter-as-you-type; selection with arrow keys, open with Enter
- File picker dialog: "New Folder" button when saving and selecting folders
- File picker dialog: Shrinks and slides up when the on-screen keyboard is open, keeping the name field and buttons visible
- On-screen keyboard: The last three copied texts in the suggestion bar before typing a word; tap to paste
- Screensaver: New "Clock" style; wallpaper slowly pans and zooms in (this style is used when Battery Saver is on)
- Screensaver: Clock repositions every minute (leaves no burn-in on OLED screens); battery percentage and unread notification count are displayed
- Window View: Windows of other desktops appear in their actual positions with app icons on the desktop strip; window count is displayed
- App switcher: Quit app with the × button or Q key
- App switcher: App name below icons, count badge for multiple windows, minimized apps dimmed, window title at the bottom
- App switcher: Navigated with arrow keys, Enter, and Escape; in Alt+Tab, switches immediately when Alt is released

### System Settings, appearance, accessibility, languages, users, and login screen (70)

- Increase contrast: fully dark text in light and dark modes, distinct borders and dividers, opaque panels.
- Text size slider (%85–%130): only enlarges text, independent of UI scaling; includes a preview line.
- Bold text: system fonts are drawn one step bolder.
- Button shapes: frames for borderless buttons, underline always shown for links.
- On/off labels: switches indicate their state not only by color but also with I / O marks.
- Color tint filter (rose, amber, blue, green, lavender) and intensity adjustment; applied to the entire screen.
- Reduce white point: lowers bright colors below the minimum brightness.
- Mono audio: system sounds and music play together across both channels.
- Audio balance (left/right) slider and test sound button.
- Accessibility shortcut: Ctrl+Alt+F5 toggles the selected feature (zoom, invert colors, contrast, bold text, large text, color tint); can be tested in Settings.
- Custom accent color: any color using the color picker alongside eight preset colors.
- Time selection for automatic appearance: start and end times for dark mode can be adjusted (previously fixed at 19:00–07:00).
- Always show scrollbars option.
- Reduce transparency now also makes input fields and row backgrounds opaque.
- Search within Settings: sidebar search finds individual setting rows alongside sections; clicking opens the relevant section, scrolls to the row, and highlights it.
- History navigation shortcuts: Alt+Left/Right and Ctrl+[ / Ctrl+]; Esc clears search.
- "Reset This Section" button: resets the settings of Sound, Appearance, Desktop & Dock, Display, Accessibility, Keyboard, Language and Region, Date and Time sections to defaults upon confirmation.
- New "Privacy and Permissions" section: permissions requested by each app installed from the SD card can be toggled on/off with switches, and decisions can be reset with "Ask Again".
- Energy group in the Battery section: battery saver switch, activation threshold (%5–%50), and "turn off display after" option; the battery ring appears yellow when battery saver is active.
- "Windows and documents" in the Applications section: autosave frequency (Off/30 s/1/2/5 min), reopen windows on startup, and "Force Quit…" button (also available in About).
- Keyboard: USB keyboard layout (Turkish Q / US) can now be changed from Settings.
- Keyboard: system shortcuts list (zoom, invert colors, accessibility shortcut, search, back/forward).
- Storage: empty Trash with a single tap (along with its size).
- Storage: clear app caches and temporary files.
- Storage: find the largest files (20 MB and above) in the home folder; each can be opened in Files or moved to Trash.
- About: color-coded bar displaying SD card usage by category and "Manage" button.
- About: build information (version, build date, compiler, user count, and language count).
- About: "Licenses" row showing open-source licenses.
- About: "Replay welcome tour" button.
- Privacy text fixed: correctly states that usage statistics are enabled by default.
- Percentage values are displayed according to regional format (%50, 50 %, 50%).
- Update channel: Stable or Beta (including pre-releases).
- Check frequency: daily or weekly.
- "Skip This Version": no notification or sidebar badge is shown for the skipped version; can be undone.
- Restore previous version: NexvynOS.nro.bak saved by the last update can be restored with a single tap.
- Download speed and remaining time are displayed during download.
- Multiple local users: each has their own home folder, name, picture, and PIN.
- Add, rename, and delete users (the deleted user's home folder is moved to Trash so it can be recovered).
- Switch between users and "Log Out": all windows close, opening the user list on the lock screen.
- Guest user: session without PIN; all files are deleted upon logging out or rebooting the console.
- User picker with avatars on the lock screen; locked users are indicated with a lock icon.
- Per-user PIN: the lock screen prompts for the selected user's PIN.
- PIN hint: displayed on the lock screen after three incorrect attempts.
- 30-second lockout (with countdown) after five incorrect PIN entries.
- "Lock on wake" toggle (when a PIN is set) and lock screen message (e.g. "If found, please contact this person").
- If multiple users exist at startup, the user list is shown; "Auto log in" logs straight into the last user.
- User picture picker: console account picture or built-in avatars can be changed from Settings.
- Lock screen also unlocks with Enter/Space; battery percentage is displayed in regional format.
- Live welcome screen: floating lights in accent color; if "Reduce motion" is enabled, everything remains static and only fades in.
- "What you can do" step: cards for windows and desktop, App Store, making apps/games with Studio, game library, and mod tools slide in sequentially.
- Privacy step: clearly explains exactly what anonymous usage statistics contain, what is never sent, and where to disable them (remains on by default).
- "Get Started" button: transitions to desktop when setup finishes and opens the Tips app if installed.
- Welcome tour can be replayed (welcome, what you can do, and short tour; touches no settings).
- German, French, and Spanish language packs: listed in the language selector (during setup and in Settings) in the order of English, Türkçe, Deutsch, Français, Español; untranslated strings fall back to English.
- Date, month/day names, decimal and thousands separators, login/welcome strings, and Settings section names for these three languages.
- Fallback chain: a language pack can specify a "fallback" in "_meta.json"; regional codes like "pt-BR" automatically fall back to "pt", then to English.
- Regional formats can be selected independently of the UI language (e.g. English interface, Turkish date and number format).
- Short date format order selection: automatic, DD.MM.YYYY, MM/DD/YYYY, or YYYY-MM-DD; applies system-wide.
- Number format preview and number formatting using locale-based thousands/decimal separators.
- Translation percentage of each language and language pack badge from the SD card are shown in the language list.
- Pseudolocalization and "show keys" debugging modes (Developer section): hardcoded or truncated strings are easily found.
- Export missing translations: a CSV with key, English text, and empty translation columns for each language is written to the Documents/Translations folder.
- Language check tool (`lang_check`): English and Turkish must be complete; other languages are reported with coverage percentages.
- "Crash isolation" toggle in the Developer section.
- Settings backup: all preferences are saved as a file to Documents and can be restored (account, home folder, and PIN are preserved).
- Do Not Disturb scheduling: turns on automatically between specified hours using two time pickers (in half-hour steps).
- Toggles to show recent apps in Dock and Launcher.
- Automatic wallpaper change frequency (Off/15 min/30 min/1 hr/4 hr).
- "Clock" style added to screensaver.
- If the console language is German, French, or Spanish at first boot (including regional variants, e.g. es-419, fr-CA), the system starts in that language.

### Tips (18)

- New **Tips** app (System category): The welcome, tutorial, and showcase app of Nexvyn OS.
- **Welcome** page: Eight features that make Nexvyn OS special; each card features a button that opens the relevant app or panel.
- Progress ring on the Welcome page showing tutorial progress and single-tap jump to the next tutorial with the "Continue" button.
- **Tutorials** page: 12 step-by-step tutorials covering cursor, windows, Apps & Search, Dock and taskbar, Notification and Control Center, Files, App Store, System Settings, Studio, Game Workshop, Modding folder, and shortcuts.
- **Try It** buttons on tutorial cards open the actual app, panel, or System Settings pane.
- Illustrated **Joy-Con map** with labels: hovering over or tapping a label highlights the corresponding button.
- **Keyboard shortcuts** table illustrated with keycaps.
- Interactive illustration showing window snap zones (left half, right half, maximize).
- Illustration showing touch edge gestures and three-finger gestures with numbered arrows.
- Completed tutorials are saved; progress bar appears in the sidebar, and checkmarks appear on tutorial cards.
- Celebration card upon tutorial completion and a button to proceed to the next tutorial.
- **How Do I?** page: 44 questions and answers organized by topic; most feature a button to open the relevant app or setting.
- Search within answers: searches question and answer text, also displays matching tutorials.
- **What's New in 1.0** page: 15 highlighted features.
- Controller, touch, and keyboard usage: switch between buttons with arrow keys, change steps with ← →, back with Esc, pages with Ctrl+1–4, search with Ctrl+F.
- Subtle transition animations (page and step transitions); no animations when Reduce Motion is enabled.
- "Reset Tutorial Progress…" in the Go menu.
- All text available in Turkish and English.

### App platform (SDK 1.4) (65)

- `launch` permission is now mandatory: apps installed from SD card cannot launch other apps without permission (`sys.launch`, `nxv://` links).
- `notifications` permission is now mandatory: apps without permission cannot display or schedule notifications.
- `clipboard` permission is now mandatory: apps without permission cannot read or modify the clipboard (your own copy/paste operations in text fields are unaffected).
- Permissions are checked identically across Lua, JavaScript, and Python apps; a denied call returns an explicit "permission denied: <permission>" error.
- Permission denial is logged in the app log with the reason: whether it was "not declared in app.json" or "denied by user".
- The permission prompt only asks for unhandled permissions; your previous decisions are preserved for updated apps.
- Legacy packages that do not declare permissions are prompted for all five permissions individually upon first launch.
- New `sys.hasPermission(ad)` allows apps to check if a permission is granted.
- New `sys.requestPermission(ad, fn)` re-prompts for a denied permission at most once per session (apps cannot nag repeatedly).
- Arguments coming from shared text or links never grant file access (text containing `sdmc:/` does not grant access to the SD card).
- A 64 MB memory limit has been added to Lua apps, just like in JavaScript and Python; an app cannot exhaust the console's memory.
- A clear "This app ran out of memory" screen for out-of-memory apps (shared across Lua, JavaScript, and Python).
- New `sys.memory()` returns how much memory the app is using and its limit.
- Apps receive lifecycle events: `app.suspend()`, `app.resume()`, `app.focus(odakta)`, `app.autosave()`, `app.unsaved()`.
- App data (`store`) is written to disk during console sleep and autosave as well; no data is lost during sleep.
- Error screen is identical and drawn from shared code across all three runtimes.
- `nxv://app/<id>?arg=...` links launch an app and pass text to it.
- `nxv://store/<id>` link opens the app's Store page.
- `nxv://settings/<bölme>` link opens System Settings to the relevant pane.
- A link targeting an uninstalled app suggests finding the app in the Store.
- New `sys.appUrl(id, arg)` allows apps to generate their own links (for notes, QR codes, sharing).
- New Share page: `sys.share(metinVeyaDosya)` displays preview, Copy, and apps capable of receiving the item.
- Apps can receive shares by specifying `"shareTargets"` (text, link, file, image, or extension) in `app.json`.
- Scheduled notifications: `sys.schedule(zaman, başlık, gövde)` triggers on time even when the app is closed and after reboots.
- Scheduled notifications can be cancelled and listed via `sys.unschedule` and `sys.scheduled` (up to 64 per app).
- Tapping a notification opens the app with the relevant content.
- Apps can provide results to Quick Search via `app.search(sorgu)` (`appsearch::query` interface for the shell).
- `.nxvapp` packages can now be signed by the developer using ECDSA P-256 (`manifest.sig`).
- The installation page displays the "Signed by: AB12:CD34:EF56:7890" fingerprint.
- Packages with invalid signatures or modified after signing cannot be installed or run.
- If an update is signed with a different key than the installed version, a "Signed by a different developer" warning is displayed.
- Packages larger than 20000 files or 1 GB are rejected without unpacking anything (zip bomb protection).
- The install page correctly displays Python apps (previously showed "Lua").
- The install page includes signature, opened file types, and received shares rows.
- When a corrupted package is opened, the error screen also shows the cause.
- Lists can be sorted by name, newest, and size.
- The new "All Apps" section displays the entire catalog.
- Scrollable category list with app counts in the sidebar (Games at the top).
- Search first shows name matches; it also searches tags and app IDs.
- Screenshots open in full screen; navigated with arrows, scrolling, and Esc.
- "What's New" section on the details page.
- Required SDK, runtime, and last update date on the details page; shown in red if your system is insufficient.
- Annotated list of permissions requested by the app on the details page.
- Signer key and share button on the details page (`nxv://store/<id>` link).
- Store opens directly on that app's page with an app ID or `nxv://store/<id>`; the page opens once the catalog loads, and if the app does not exist, an explanatory message appears.
- "Open App Store" on the shortcut of an uninstalled app on the desktop now directly opens that app's page.
- At most two downloads occur simultaneously; "Update All" queues the others ("Queued…").
- Downloads are automatically retried twice on dropped connections.
- If the catalog cannot be retrieved, the Store automatically retries at increasing intervals (5 s, 15 s, 45 s … max 5 min).
- If a developer key (`signer`) is specified in the catalog, only packages signed with that key can be installed.
- Background update check twice a day; a single notification appears for new updates (`store.autoCheck`).
- "Update All" button in the Installed tab and Homebrew section.
- Featured carousel pauses on mouse hover; selection is made with arrows and dots.
- In a catalog of hundreds of apps, icons are kept limited in memory (160 most recently used) and released when memory runs low.
- If the same ID appears twice in the catalog, only the first one is shown.
- `nxvapp_keygen.py` generates a signing key (requires no additional packages, compatible with OpenSSL keys).
- `nxvapp_pack.py --sign anahtar.pem` signs the package, adds `signer` to the `--index` entry.
- `nxvapp_pack.py --verify paket.nxvapp` verifies the package as the console would (list, values, signature).
- The packager validates the `shareTargets` field and file names, notifying size limits in advance.
- The new `catalog_check.py` validates the Store catalog (schema, unique ID, https, sha256, SDK, signature, date).
- Mock SDKs of Lua, JavaScript, and Python linters recognize SDK 1.4 functions and lifecycle events.
- SDK version 1.4; `sdk/SDK.md`, `docs/NXVAPP_FORMAT.md`, `docs/JS_APPS.md`, `docs/PY_APPS.md` updated with all new APIs.
- Nexvyn OS Studio autocomplete suggests new `sys` functions and app callbacks.

### New app languages (SDK 1.5) (22)

- Apps can now be written in Squirrel: C++-like syntax, classes and inheritance, `"runtime": "squirrel"` in `app.json` (`main.nut`)
- Squirrel apps use the entire same SDK as Lua/Python (drawing, UI, 3D, files, network, audio, timers, translations, SDK 1.4 features)
- In Squirrel apps, other `.nut` files are loaded with `import("dosya")`; `print` output goes to the app log
- Squirrel apps are limited to 64 MB of memory and 3 seconds per callback; the error screen displays a stack trace with function and line numbers
- Apps can now be written in C: `.c` files in the package are compiled with TinyCC on the console when the app starts, no PC compilation required (`"runtime": "c"`)
- C apps access the full SDK via `#include <nexvyn.h>` (`gfx_rect`, `ui_button`, `net_json`, `sys_schedule`...) and use a minimal C library (`printf`, `malloc`, `string.h`, `math.h`...)
- C compilation errors appear on the error screen with file and line numbers; `printf` writes to the app log
- C apps are limited to 64 MB of memory, and remaining memory is automatically freed when the window closes
- Apps can now be written in Java: `app.jar` compiled on PC runs with miniJVM on the console (`"runtime": "java"`, Java 8, with lambdas and collections)
- The Java SDK (`nexvyn` package: `App`, `Gfx`, `Ui`, `Store`, `Net`, `Sys`...) includes all SDK functions; `System.out` goes to the app log
- In Java apps, the main class is read from the `app.json` `"mainClass"` field or from the jar's manifest
- Java apps are limited to a 64 MB heap, and main-thread callbacks are limited to 3 seconds
- If unsandboxed C and Java apps are installed from the SD card, a one-time "Run / Cancel" prompt is displayed on first launch
- New sample apps: Hello Squirrel, Hello C, and Hello Java (to-do list, clock or bouncing balls, live weather JSON)
- Three new project templates in Studio: Empty Squirrel, Empty C, and Empty Java app
- Studio writes `"minSdk": "1.5"` for new Squirrel, C, and Java projects and also populates the `{{NAME}}` placeholder in template `.nut`, `.c`, `.h`, and `.java` files
- The install page correctly displays the app's language (Squirrel, C (TinyCC), Java (miniJVM))
- System library for Python apps: `itertools`, `string`, `textwrap`, `copy`, `statistics`, `base64`, `colorsys` can now be used via `import`
- SDK version bumped to 1.5 (`sys.sdkVersion()` → `"1.5"`); `app.json` `"runtime"` values: `"lua"`, `"js"`, `"python"`, `"squirrel"`, `"c"`, `"java"`
- `rt_check.py` for developers: verifies Squirrel, C, and Java apps on PC (SDK names and argument counts, C compilation, Java compilation, translations, network permission)
- `java_build.py` for developers: compiles Java sources against the console's class library and generates `app.jar`
- Added Squirrel, C, and Java sections to the SDK documentation, Turkish guides under `docs/` (`SQUIRREL_APPS.md`, `C_APPS.md`, `JAVA_APPS.md`), and language research (`LANGUAGE_SUPPORT.md`)

### Built-in apps (143)

- Files: Batch rename: when multiple items are selected, F2 numbers with a single name; `#` sets the number placement and digit count ("IMG_###" → IMG_001), extensions are preserved
- Files: Undo (Ctrl+Z): undo rename, batch rename, move to Trash, and new folder/file (30 steps)
- Files: Name collision dialog on paste and drag-and-drop: Replace / Keep Both / Skip / Cancel (replace writes a temporary copy first to prevent data loss)
- Files: CRC32, MD5, SHA-1, and SHA-256 checksums in the Info window; with progress bar and copy buttons
- Files: "Folders First" sorting option (persisted)
- Files: Select with patterns like `*.jpg; *.png` via "Select Matches…"
- Files: "Copy Name" command
- Files: Quick Look and Info windows smoothly appear and open by sliding slightly upward
- Terminal: Incremental history search with Ctrl+R (also on touch key bar)
- Terminal: New commands: md5sum, sha1sum, sha256sum, crc32, stat, basename, dirname, uniq, rev, seq (autocompleted with Tab)
- Terminal: Save Output As (Ctrl+S): scrollback history is written to a text file without color codes
- Terminal: Font size preference is persistent
- Console: Export displayed (filtered) lines to a .log file (Ctrl+S)
- Console: Jump to next/previous warning or error (F8 / Shift+F8); error and warning counts under the header
- Console: List navigation with Home/End/PageUp/PageDown
- Console: Details panel slides open from the bottom and closes
- Disk Manager: USB drives appear in the volume list and are safely ejected with "Eject"; the list monitors connection/disconnection
- Disk Manager: "Largest Files" view in the analyzer (top 100 largest files; open, reveal, move to Trash)
- Disk Manager: "Rescan" button and Ctrl+R
- Disk Manager: Donut chart rotates and expands when changing folders
- Archive Manager: Search/filter in archive (Ctrl+F); matching items are listed with folder paths
- Archive Manager: "Test Archive" (Ctrl+T): CRCs of all files are checked without writing anything, corrupt files are reported by name
- Archive Manager: "Recent Archives" list on the welcome screen
- Archive Manager: Result message appears with a smooth transition
- Calculator: Tape can be copied to the clipboard and saved as .txt (Ctrl+S)
- Calculator: Deleted tape can be restored with Ctrl+Z or via the "Restore Deleted Tape" link
- Calculator: New result added to the tape slides in from the right
- Calendar: Event search window (Ctrl+F): searches titles and notes, tapping a result jumps to that day; slides open
- Calendar: .ics import/export (Ctrl+O / Ctrl+E); .ics files open directly in Calendar from Files
- Clock: Stopwatch laps can be copied to the clipboard (Ctrl+C) and saved as CSV (Ctrl+S)
- Clock: Snoozed alarms appear with remaining time and can be canceled
- Clock: Duplicate alarm
- Reminders: Sorting options (Manual / Date / Priority / Title), persistent
- Reminders: Deleted reminder can be restored with Ctrl+Z or via the sliding "Undo" bar
- Weather: Locations can be reordered (Alt+↑/↓, menu)
- Weather: "Copy Weather" (Ctrl+Shift+C)
- Contacts: When importing vCard, existing contacts are skipped and their count is reported
- Contacts: "Copy Contact Card" (Ctrl+Shift+C)
- Contacts: "Duplicate Contact" (Ctrl+D)
- Currency: Calculations can be performed in amount fields ("250+30", "12,5×4"), previewing the result
- Currency: "Copy Conversion" (Ctrl+Shift+C); Ctrl+R refreshes exchange rates, Ctrl+Shift+S swaps currencies
- Dictionary: Entire entry can be copied (Ctrl+Shift+C); Ctrl+D adds to favorites, Alt+←/→ back/forward
- Dictionary: Suggestions from history and favorites in the search field
- Color Picker: Enter colors by typing hex code, rgb(), or hsl() (Ctrl+E)
- Color Picker: Export saved colors as GIMP palette (.gpl), CSS, or plain text (Ctrl+P)
- Color Picker: WCAG contrast ratios against white and black text
- Fonts: Preset sample texts (English and Turkish pangram, alphabet, numerals, Lorem ipsum)
- Fonts: "Find Character…" (Ctrl+G): find by character or code like U+00E7
- Fonts: View, size, and search shortcuts (Ctrl+1/2/3, Ctrl++/−/0, Ctrl+F)
- Maps: Recent searches list (persistent, clearable)
- Maps: Entering coordinates like "41.0082, 28.9784" directly drops a pin
- Maps: Measure distance (right click → "Measure Distance From Here")
- News: Search in news (Ctrl+F); search bar slides open, a message is displayed if there are no results
- News: Jump to the next unread article with N key
- Code: File > Open Recent submenu; recent files are also listed on an empty editor screen
- Code: Reopen closed tab (Ctrl+Shift+T, last 20 tabs)
- Code: Duplicate line (Ctrl+D, works with all selected lines)
- Code: Move line up/down (Alt+Up / Alt+Down), undone in a single step
- Code: In multi-line selection, Tab indents, Shift+Tab outdents (previously Tab deleted selection)
- Code: View > Line Numbers can be toggled, preference is saved
- Code: "Match whole word" option in Find bar; next/previous search wraps around
- Code: Find/Replace bar slides open and closed (instantly when Reduce Motion is enabled)
- Notes: Sort notes (Date Modified / Date Created / Title), saved
- Notes: Duplicate note (Ctrl+D)
- Notes: Copy note text to clipboard (Ctrl+Shift+C)
- Notes: Export as Markdown (.md, first line becomes title)
- Notes: Live word count in editor
- Writer: File > Open Recent submenu
- Writer: Insert > Today's Date (Ctrl+Shift+D) and Current Time
- Writer: Word Count dialog (words, characters, paragraphs, pages, reading time, selection statistics)
- Writer: Estimated reading time in status bar; notification smoothly fades out
- Sticky Notes: Orange and Mint colors; change color with Ctrl+1–8
- Sticky Notes: Duplicate note (Ctrl+D)
- Sticky Notes: List of all notes in window menu, Show All Notes and Edit All Notes; Copy Text
- Sticky Notes: Color change occurs with a smooth transition
- Sheets: Export as Web Page (.html) (formatting and colors preserved)
- Sheets: Copy as Markdown table (Ctrl+Shift+C)
- Sheets: Ctrl+Shift+Arrow keys extend selection again (bug fix)
- Sheets: Notification in bottom bar appears in accent color and fades out
- Presentation: File > Open Recent submenu
- Presentation: Export outlines (titles, bullets, speaker notes) as Markdown
- Presentation: Move slide up/down (Alt+Up / Alt+Down)
- Presentation: Notification bubble slides in and fades out
- Paint: Undo history increased from 20 steps to 50 steps
- Paint: Export as JPEG and BMP; Open Recent
- Paint: Crop to Selection (Ctrl+Shift+X), Invert Colors (Ctrl+Shift+I), Grayscale (Ctrl+Shift+G)
- Music: Sleep timer (15/30/45/60/90 min or "stop when song ends"); audio slowly fades out during the last 10 seconds, remaining minutes displayed in player bar
- Music: Rewind/fast-forward 10 s with ←/→ (30 s with Shift); "10 s Rewind / 10 s Fast Forward" added to Controls menu
- Music: "Get Info" panel sliding open from the right for songs (Ctrl+I): cover art, tags, duration, format, size, location; Play and Reveal in Files buttons
- Music: Export playlist as M3U
- Music: Import M3U playlist; relative paths are resolved, warnings issued for missing songs
- Music: Cover art and title slide and fade in when switching to a new song
- Video: Playback speed 0.5×–2× (menu, button on control bar, [ and ] keys); preference is saved, disabled in live streams
- Video: Sort by Date Added / Name / Size in library (saved)
- Video: Right-click menu in library: Play, Play from Beginning, Forget Position, Show in Files, Move to Trash
- Video: Slide-in notification when resuming: "Resuming from … · Start from Beginning"
- Video: Home returns to beginning, 0–9 jumps to 0–90% of the video, J/L seeks 10 sec backward/forward
- Photos: Slideshow paused and resumed with Space, "Paused · 3 / 20" indicator
- Photos: Slide duration selection (3 / 5 / 10 sec), saved
- Photos: Grid sorting: Newest First / Oldest First (saved)
- Photos: Rename photo (F2); favorites and albums are moved to the new name
- Photos: "3 / 42" index indicator in viewer; navigate to first/last photo with Home/End
- Photos: Info panel slides in from the right, photo scales down smoothly
- Radio: Station right-click menu: Play, Add/remove favorite, change favorite order, Remove from Recently Played, Copy Stream URL, Open Website
- Radio: Add custom station by URL (Ctrl+N); URL is validated, station is added to favorites and played
- Radio: Navigate station list via keyboard/D-pad (↑/↓, PgUp/PgDn, Home/End, Enter); Ctrl+→/← next/previous favorite, Ctrl+D favorite
- Radio: Added 45/90/120 min options to sleep timer and "Copy Stream URL" to menu
- Live TV: Switch by channel number by typing digits while watching (fading number box displaying channel name)
- Live TV: Return to previous channel (Backspace)
- Live TV: Navigate channel list via keyboard/D-pad, right-click menu; Clear Recently Watched and Copy Stream URL menus
- Screenshot: Added 3-second option to timer (None / 3 / 5 / 10 sec)
- Screenshot: Aspect ratio lock in crop editor (Free / 16:9 / 4:3 / 1:1), saved
- Screenshot: Open in Photos, Rename, Set as Desktop Background for recent captures; new thumbnails fade in
- Text Editor: Added File > Recent menu (with Clear Menu)
- Text Editor: Go to Line (Ctrl+L)
- Text Editor: Convert selected text to UPPER/lower case and capitalize each word (compatible with Turkish characters)
- Text Editor: Show line numbers option (remembered)
- Text Editor: Line ending selection (LF / CRLF); also displayed in status bar
- Text Editor: Insert date and time command
- Text Editor: Find bar opens with a smooth slide animation (instant when Reduce Motion is on)
- Browser: Reopen closed tab (Ctrl+Shift+T, also in File menu)
- Browser: Switch tabs with Ctrl+1…9, save page with Ctrl+S
- Browser: Next/previous match with Ctrl+G / Ctrl+Shift+G; Esc closes the bar in find field
- Browser: Bookmarks can be renamed and moved up/down
- Browser: Reading list items can be marked as read/unread
- Browser: Clearly states when there are no results in sidebar search
- Activity Monitor: Navigate window table with up/down arrows, bring window to front with Enter
- Activity Monitor: Selected tab and sort column are remembered
- Activity Monitor: Ctrl+F goes to search field, Esc clears search; message displayed if no match
- Network: Edit > Copy Network Details (Ctrl+Shift+C) copies status, SSID, IP, subnet, router, DNS, and public IP to clipboard
- Network: Double-tapping or right-clicking a value in Info tab copies the value or line; a smoothly fading-in "copied" notification is displayed
- Network: Last opened tab is remembered on next launch
- AI Chat: Export chat as Markdown file (Ctrl+Shift+E)
- AI Chat: Copy full chat to clipboard
- AI Chat: Ctrl+F opens search in chats, Esc clears search
- FTP: Navigate file panels with arrow keys, Home/End; Tab switches between local and remote panels
- System Modules: Search by name or title ID (Ctrl+F), rescan with Ctrl+R
- System Modules: Right-clicking a module shows Show in Files, Copy Title ID, and Copy Name
- Cheats: Toggle all cheats in a cheat file at once (also applies to running game), copy file path
- Save Backup: Added File menu (Backup Now Ctrl+B, Backup All, zip option, Show Backups in Files)
- Save Backup: Ctrl+R refresh, Ctrl+F search (Esc clears), navigate game list with arrows
- Homebrew: Sorting (name / date / size) can also be selected from menu bar, current selection appears checked
- Game Info: Copy All Info (Ctrl+Shift+C) copies game or system information as text; View menu and refresh with Ctrl+R

### Optional apps and native modules (31)

- Apps: 39 system apps are now optional; they do not appear in Launcher, Quick Search, Dock, taskbar, and Start menu until "Get" is selected in App Store
- Apps: By default, only core apps remain (Files, Settings, App Store, Browser, Notes, Calendar, Music, Photos, Video, Studio, Code, Console, Game Engine, Terminal, Chess, Solitaire...)
- Update: On systems updating from a previous version, all optional apps remain installed once; no apps are lost
- App Store: Built-in optional apps are listed like other apps; "Get" installs instantly (no download), "Uninstall" uninstalls without touching their data
- App Store: The page for optional apps not in the catalog is generated from the app's own metadata; opens even when the store is offline
- App Store: A single-line tagline (subtitle) is displayed under the name on cards, lists, and details page; also used in search
- App Store: Name, subtitle, and description are displayed in the UI language (Turkish, English, German, French, Spanish), or English if no translation is available
- App Store: On details page, built-in apps display "Comes with Nexvyn OS · no download" and "Built-in" instead of size
- App Store: Installed tab has an Uninstall button next to optional apps
- Quick Search: Typing the name of an uninstalled app returns a single "Get … from App Store" result
- Opening apps: Opening an uninstalled app (shortcut, link, automation, another app) opens its App Store page
- Desktop: Shortcuts to uninstalled apps appear dimmed with a download badge; clicking opens the App Store page; returns to normal immediately once the app is installed
- Desktop: On new systems, only shortcuts for installed apps are placed into default folders (Tools, Office, Media, Games, Modding)
- Settings > Apps: New "Optional apps" section; each listed with Added / Not Added status, along with Get, Open, and Uninstall buttons
- Settings > Apps: App list and count only show installed apps; Dock and Login items pickers also display only installed apps
- Launcher: Optional apps can also be uninstalled in edit mode and right-click menu (data is preserved)
- Open With / Share: Uninstalled apps do not appear in file associations and share targets
- Automation, Games library, System Info, and Terminal (`apps`) only list installed apps; session restore does not open uninstalled apps
- Resetting settings preserves optional apps added from App Store
- Native modules: C++ applications can now be downloaded from App Store; Nexvyn OS loads them into memory on first launch and runs them as if built-in
- Native modules: Color Meter, Controller Test, Fonts, Dictionary, Currency, News, Sticky Notes, and Network apps are not embedded in the system, but modules installed from App Store; NexvynOS.nro is smaller
- Native modules: On first launch, a C++ app requests confirmation once because it does not run in a sandbox
- Native modules: A module compiled for a different Nexvyn OS build will not open and says "Must be recompiled for Nexvyn OS x.y"; redirects to App Store
- Native modules: App Store only lists modules compatible with the running system; shows "Update" if an installed module is for an older build
- Native modules: An updated module runs with its new code on the next launch without a reboot
- Native modules: Installation page and App Store display the runtime environment as "C++ (native module)"
- Native modules: Uninstalled module apps appear with their name and icon in Quick Search, desktop shortcuts, and links, leading to their App Store page
- Packaging: `nxvapp_pack.py` recognizes module packages (`"native": "<id>.nxvmod"`, `"abi"`), and `catalog_check.py` recognizes `builtin`, `subtitle`, and module entries
- Developers: Added `enableall` command to autorun script; `set apps.optionalEnabled [...]` also takes effect immediately
- Documentation: `docs/NATIVE_MODULES.md` (module format, loader, ABI, build), `docs/NXVAPP_FORMAT.md`, and `sdk/SDK.md` updated

### Live App Store (23)

- App Store: Catalog is now read from `AppStore/catalog.json` in the release repository; if this URL does not exist yet (404), fallback once to legacy `store/catalog.json`; custom catalog URL setting works as before
- Homebrew packages: Package catalog is read from `AppStore/packages.json`; if not found, fallback once to legacy `store/packages.json`
- App Store: Catalog is refreshed every time the store is opened (if reopened within a minute, latest copy is shown without waiting)
- App Store: Background check runs every 6 hours instead of 12; does not attempt while offline, checks again half an hour later
- App Store: "NEW" badge for apps added in the last 14 days and "UPDATED" badge for those updated in the last 14 days appear on cards, lists, and details page
- App Store: "New in Store" shelf at the top of Discover page displays newly added items starting from newest
- App Store: Count of unseen new apps appears as a badge on Discover tab in sidebar; resets when the shelf is opened
- App Store: If there are unseen new apps, an "N new apps in App Store" notification is sent at most once a day (badge on Dock and Launcher); not sent when Do Not Disturb is enabled
- App Store: Star rating (average and rating count) and download count are displayed in short format (1.2K) on cards, lists, and details page
- App Store: "Ratings" section on details page: large average, five stars, rating count, and total downloads
- App Store: An installed app or theme can be rated 1–5 stars; submitted rating is remembered and can be changed anytime
- App Store: Added "Most Downloaded" and "Highest Rated" to sort menu (a single 5-star rating with few votes cannot surpass well-rated apps with many votes)
- App Store: If download and rating service is unreachable, counts and stars are hidden without showing an error; last fetched counts are displayed offline for one week
- App Store: Downloads and ratings are counted anonymously: only a randomly generated ID created for this purpose is sent (telemetry ID is not used); this information is stated under Discover and on details page
- App Store: "Send Downloads and Ratings" toggle (under Discover and in Store menu) disables sending
- App Store: Themes are installed from the store: "Get" downloads the `.nxvtheme` package, verifies with SHA-256, and installs; followed by "Apply" / "In Use" and "Uninstall" buttons
- App Store: Always a "Themes" category in sidebar; says "No themes in catalog yet" if there are no themes in catalog
- App Store: "Get More Themes" in Settings > Appearance opens the store directly in Themes category
- App Store: When a newer version of an installed theme is released, it appears in Updates tab and updates with "Update All"
- App Store: "For Developers" shelf under Discover: "Open Samples" opens Nexvyn OS Studio sample projects
- App Store: Built-in optional apps and themes appear like other apps in search, categories, New shelf, and sorting
- App Store: Developer info box displays the new location of the official catalog (`AppStore/catalog.json`)
- Developer: `catalog_check.py` recognizes `added` date, `kind` field, and `themes` category

### Themes (.nxvtheme) (16)

- New package type `.nxvtheme`: appearance (light/dark/auto), accent color, wallpaper, optional dark wallpaper, UI sounds, and several Dock/desktop settings in a single file.
- Themes are installed into `~/Library/Themes/<kimlik>/`; package is first checked for size, file type, and zip-slip, extracted to a temporary folder, and re-verified.
- Theme with the same ID is updated in place; active theme is immediately reapplied upon update.
- "Themes" section at the top of System Settings > Appearance: each theme is a card with wallpaper preview, appearance icon, and accent color; applied upon click.
- Right-clicking a theme card shows (X) Apply and Uninstall; confirmation requested before uninstalling.
- Current theme, its version, and "Uninstall this theme" row; install button from .nxvtheme file.
- "Reset to Defaults": light appearance, blue accent, default wallpaper and sounds, settings modifiable by the theme revert to default; installed themes are not deleted.
- "More Themes" tile opens App Store with themes.
- When opening a .nxvtheme in Files, Theme Installer: preview, name, version, author, appearance, dark wallpaper, sounds, and size; Install or Install and Apply.
- Dark wallpaper: the theme's dark image is automatically shown when dark appearance is enabled (in the evening in automatic mode); forgotten when another wallpaper is selected.
- Theme sounds: the `sounds/` folder in the theme plays in place of click, notification, error, trash, and startup sounds; sounds update immediately when the theme changes.
- In the Wallpaper pane, images from installed themes are listed under a separate "Theme Wallpapers" header.
- When the active theme is uninstalled, wallpaper and sounds revert to defaults, colors remain as they are.
- Settings search includes "Themes" and "Reset to Defaults"; `nxv://settings/themes` opens the Appearance pane.
- Format document: docs/NXVAPP_FORMAT.md section 9 and a brief summary in SDK.md.
- 8 themes for the App Store: Northern Lights, Sakura, Ocean, Forest, Sunset, Midnight Neon, Paper, and Retro Terminal with 8-bit sound.

### Camera (25)

- Camera: New built-in app (Media), in the Media folder on Desktop; live view and real-time fps from the right Joy-Con's IR camera
- Camera: Attached Joy-Con in handheld mode, Joy-Con pair, or single right Joy-Con is automatically detected; controller can be selected from the panel
- Camera: Resolution selection 320×240 (default), 160×120, 80×60, 40×30
- Camera: Auto exposure (exposure 7–600 µs, digital gain when needed), manual exposure and gain sliders
- Camera: IR light mode Off / Near / Far / Both and the sensor's ambient light filter (ignores sunlight and lamp light)
- Camera: Night vision button: both IR lights, noise smoothing, and green night vision look with a single tap
- Camera: Seven false-color palettes (grayscale, night vision, thermal, ice, sepia, invert, spectrum); changes via color buttons below the view or with ←/→
- Camera: Brightness, contrast, gamma, and auto contrast; Edges, Posterize, and Pixels effects; temporal noise smoothing
- Camera: Mirror, vertical flip, and 90° rotation (as the sensor is oriented sideways in the Joy-Con)
- Camera: Digital zoom (up to 8×): with two fingers, mouse wheel, ↑/↓; pan by dragging or with right stick, reset with double tap; also applies to photos and videos
- Camera: Rule of thirds grid, live histogram, and smooth / sharp scaling options
- Camera: Photo: shutter (A, ZR, Space, or large on-screen button), flash effect, shutter sound, and rumble; full-resolution PNG to the Pictures/Camera folder
- Camera: 3 and 10-second timer (with countdown and beep) and 5-frame burst shot; a second press cancels
- Camera: Optionally, the sensor's raw grayscale image is also saved as a second PNG
- Camera: Video recording: as 20 fps Motion JPEG (.avi) to Movies/Camera folder; recording duration indicator, 1/5/15-minute upper limit; plays in Video Player
- Camera: Time-lapse: one frame every 1, 2, 5, 10, or 30 seconds, as video played back at 15 fps
- Camera: Motion mode: moving areas glow red and get framed, sensitivity adjustment and level indicator; automatically takes a photo when something moves while tracking is on
- Camera: Sensor modes: Blobs (up to 16 bright objects tracked by the sensor itself, with numbered frames and center marks) and Heat grid (smooth heat map from an 8×6 brightness grid)
- Camera: Recent captures strip and thumbnail: opens in Photos or Video Player; right-click to show in Files and move to Trash
- Camera: Saving is done in the background, viewfinder never stutters; recorded video is announced via notification
- Camera: Informational screen if no IR camera: reason (no controller, controller without IR camera, connection, update required, no image feed), Retry, Pair Controller / Update Controller, and Demo Mode
- Camera: Demo Mode: all features can be tested without a controller and in an emulator using a generated animated IR scene (hand waving, IR markers, propeller)
- Camera: When the window is minimized, switched to HOME menu, or closed, the camera stops and is released; if recording or motion tracking is active, it continues in the minimized window
- Camera: Controller-first usage: while pointer is on viewfinder: A shutter, L/R mode, ←/→ color, ↑/↓ zoom, Y night vision, X panel, ZL timer, B return to pointer; keyboard shortcuts and menus
- Camera: All settings are saved; interface in Turkish, English, German, French, and Spanish

### Saving, sleep, and resume in document and media apps (30)

- An unsaved (untitled) document is written as a draft during auto-save to the app's Library/Caches/<app>/drafts folder; this draft remains when Nexvyn OS crashes, the console powers off, or it is closed from the HOME menu.
- On its next launch, starting with an empty window, the app asks "Restore unsaved document?"; Restore opens the document as an untitled document marked "Edited", Discard deletes the draft.
- The restored draft remains that window's draft until the document is saved or closed, and is updated in subsequent auto-saves; a second window does not suggest the same draft.
- The draft is deleted when the document is saved to a file, closed choosing "Don't Save", or completely emptied.
- When Nexvyn OS closes without asking (closing from the HOME menu), drafts of unsaved documents that are still open are not deleted; they are offered again when the session is restored.
- Text Editor: a document with an associated file is silently saved during auto-save (via the same path as Ctrl+S, without prompts); an untitled or read-only document is written to a recovery draft.
- Text Editor: only documents with actual content enter the unsaved work list upon closing; when returning to Nexvyn OS, it immediately checks whether the file was modified externally (FTP, MTP).
- Code: tabs with an associated file are saved during auto-save, each untitled tab maintains its own recovery draft; remaining drafts at launch are offered individually for restoration.
- Code: upon resume, open files and the folder tree are immediately re-checked for changes on disk.
- Writer: a document with an associated file is saved during auto-save; an untitled, imported (.docx, .md, .txt), or read-only document is written to a recovery draft (.nxvdoc).
- Slides: a presentation with an associated file is saved during auto-save; an untitled or read-only presentation is written to a recovery draft.
- Sheets: auto-save saves a spreadsheet with an associated file without closing the cell currently being edited (with confirmed content); an untitled spreadsheet is written to Sheets' existing recovery copy and appears in the "Recovered" list on the startup screen.
- Sheets: scroll momentum stops when entering sleep; upon resume, file changes are checked and volatile formulas such as NOW() / TODAY() are recalculated.
- Paint: a PNG document is saved in place during auto-save (written to a temporary file first, then replaced); an untitled image or imported JPEG/BMP is written to a recovery draft (PNG).
- Paint: auto-save does not wait while a brush stroke, shape drawing, or floating selection is in progress and does not touch them; it writes the pixels committed at that moment. Pending tool preferences are also written.
- 3D Modeler: a scene with an associated file is saved during auto-save; an untitled or sample scene is written to a recovery draft (keeping texture paths absolute); paused during dragging or transformation.
- All document apps (Text Editor, Code, Writer, Sheets, Slides, Paint, 3D Modeler) report unsaved changes to the system; Exit / Restart Nexvyn OS recognizes these windows.
- The "— Edited" mark in window titles is shown consistently across all document apps, including restored drafts.
- Notes, Sticky Notes, Reminders, Calendar, and Contacts: pending saves with a short delay are immediately written to disk during auto-save, when entering sleep, and before shutdown.
- Sticky Notes: window position is also saved at the same time.
- Notes: upon resume, "Today" / "Yesterday" groups are rebuilt.
- Calendar: upon resume, today's date, "now" line, mini calendar, and Upcoming list are refreshed; re-read if the event file was modified elsewhere.
- Video Player: when Nexvyn OS moves to the background (HOME menu, sleep), video is paused, controls remain visible; position and settings are saved.
- Video Player: playback position is saved during auto-save.
- Video Player: "Retry" button added to the screen for streams that fail to open or lose connection.
- IPTV: channel is paused when going to the background; upon resume, reconnects to live broadcast (remains paused if the user paused it manually); pending state is saved.
- Radio: broadcast continues in the background as before; upon resume, station or country lists that failed to load due to lack of connection automatically reload.
- Music: playback continues in the background as before; pending volume changes are saved when entering sleep, time zone and date labels are refreshed upon resume.
- Photos: slideshow is paused when going to the background; upon resume, newly added images are searched for and date sections are refreshed; pending thumbnail size setting is saved.
- Terminal: a running command (copying, downloading) is reported as unsaved work when exiting Nexvyn OS.

### Tube 1.0.0 changes (38)

- Channels can be subscribed to without an account: the Subscribe button on channel and watch pages follows the channel on this console while logged out.
- New videos from channels followed on this console appear on the Subscriptions page in a feed ordered from newest to oldest.
- The Subscriptions row in the sidebar shows the count of unseen new videos from followed channels with a badge.
- When logged in, the Subscriptions page has "Account" and "On this console" tabs; holding down on a channel in the channel strip (or pressing X) allows unsubscribing.
- "From channels you follow" shelf added to the home page.
- Recommendation shelf based on the last watched video added to the home page: "Because you watched …" (watched videos are not shown).
- Public playlists can be saved to this console via the Save button on their pages or from the card menu.
- The Playlists page now opens without an account as well; when logged in, it has "Saved" and "Your account" tabs.
- Shuffle button added to Playlist, Watch Later, and Liked pages.
- The Videos tab of the channel page has Play All and Shuffle buttons.
- Card menu expanded: Play next, Add to queue, Share with QR, Copy link, Subscribe to channel; playlist and channel cards now have a menu too.
- Videos can be removed from the Queue list, the queue can be cleared with a single tap; the queue is also displayed in narrow window mode.
- Repeat modes added: off, repeat queue, repeat this video (R key).
- Sleep timer added: pauses playback in 15–90 minutes or at the end of the video, remaining time is visible on the button.
- Audio-only mode added: plays audio with cover art, saves data without downloading video at all when the video provides a separate audio stream (A key).
- Subtitle size can be adjusted (small, normal, large, very large).
- Subtitle background can be selected (outline only, semi-transparent, dark).
- Seek step setting added (5, 10, or 30 seconds); buttons, J / L, and double tap adhere to this.
- When volume, speed, seeking, repeat, and subtitles are changed via key, a brief indicator appears over the video.
- New keyboard shortcuts: 0–9 to jump to 0%–90% of the video, Home / End, Shift + , / . for speed, N for next video.
- On videos resuming playback, a chip showing "Resume from … · Start over" is displayed for a few seconds.
- Stats overlay added (I key): client, stream type, codecs, video dimensions, buffer, speed, and volume.
- "Shortcuts and gestures" window added (? key, Video menu, or Settings): explains keyboard, controller, and touch usage.
- A focus ring in the accent color is drawn on cards, related videos, topic chips, and the channel strip when hovered over with the controller D-pad or mouse.
- Skeleton placeholders shaped like the content are displayed instead of a spinning spinner while loading (grids, shelves, queue list); respects the reduce motion setting.
- Lists and the player show a "You're offline" state when disconnected; when the connection returns, everything that failed reloads automatically.
- When the search field is focused, recent searches appear in a dropdown list; matches while typing show above suggestions and can be deleted individually.
- Feature filter added to search (live, 4K, HD, subtitles, Creative Commons) along with a single-tap button to reset filters.
- Search can be performed by title or channel name on the History page.
- Watch history can be paused; when paused, the History page indicates this and can be resumed with a single tap.
- On all lists (home, search, channel, queue), progress bars for watched videos and a "Watched" badge for videos watched to the end are shown.
- "Remove watched" button and a setting to automatically remove finished videos from the list added to the Watch Later list.
- Next video button added to mini player; mini player can be dragged to another corner and its position is remembered.
- While the mini player is on other pages, it can be paused with Space / K and skipped to the next video with N.
- Mute / unmute button added to the Shorts sidebar, along with a setting to advance to the next short when one finishes.
- Autoplay toggle added to the Queue header.
- Next video button added to controls in the wide player.
- Settings organized into sections (Playback, Subtitles, Library, Content and quality, Storage); thumbnail cache size is displayed and can be cleared.

### Browser (23)

- Browser: Suggestion that "it may work better in a full browser" along with the reason on pages that strain the engine (pure JavaScript single-page apps, video, WebGL, canvas, "JavaScript required" warnings, heavy web frameworks, script errors)
- Browser: "Full Browser (WebKit)" button opens the page in the console's native WebKit browser (pointer, touch, page cache, and Web Audio enabled); closing with B returns to Nexvyn OS
- Browser: Per-site "Always open in full browser": every time you visit that site, a redirect page appears in the tab and WebKit opens ("Reopen", "Open Here This Time", "Stop opening this site in full browser")
- Browser: When returning from the full browser, the last opened page is recorded in history; if a different page was navigated to, an "open that page here" notification appears
- Browser: When the full browser is unavailable (applet mode, emulator), the reason is explained in the suggestion bar with "Why is WebKit unavailable?"
- Browser: Added "Suggest full browser", "Always open <site> in full browser", and "Request dark theme from websites" to Settings
- Browser: Private tab (Ctrl+Shift+N or right-click on a link): history, sessions, and closed tab records are not kept; cookies and site storage are kept separate, not written to disk, and deleted when the last private tab closes
- Browser: Private tabs are indicated with a purple badge in the tab strip and address bar; links opened from a private tab also open in private mode
- Browser: Navigate between links with controller D-pad: directional buttons move the focus ring to the nearest link, the pointer hovers over it, and opens with A; if no link is nearby, the page scrolls
- Browser: Ctrl+W closes the active tab instead of the window when multiple tabs are open (the shortcut in the menu is now correct)
- Browser: In generated Bookmarks / Reading List pages, deleting always deleted the first item, fixed
- Browser: "Always Open This Site in Full Browser" toggle in the Share menu; "System Browser" renamed to "Full Browser (WebKit)"
- Web engine: CSS variables (`--renk` and `var()`), with nested variables and fallback values; colors and spacing of modern sites are now accurate
- Web engine: `prefers-color-scheme` respects the "Request dark theme from websites" setting (CSS and matchMedia)
- Web engine: Real flexbox rows: flex-grow/shrink/basis, flex-wrap, row-reverse, gap, justify-content, margin: auto, align-items/align-self, vertical centering at fixed height
- Web engine: gap and align-items: center/end in column flexbox
- Web engine: CSS grid: grid-template-columns (px, %, fr, auto, minmax, repeat, auto-fill/auto-fit), gap, and grid-column (span, 1 / -1)
- Web engine: SVG images (`<img src=…svg>`, data-URI SVG) render sharply even when zoomed in
- Web engine: Inline `<svg>` icons and drawings are now visible; currentColor and `<use href="#…">` icon sprites are supported
- Web engine: `<canvas>` 2D drawing: paths, curves, arcs, transforms, fill/stroke, text, pixel read/write, copying from another canvas; with antialiasing
- Web engine: requestAnimationFrame and canvas animations run smoothly without dropping frames
- Web engine: `CSS.supports()` reports features actually supported by the engine

### Studio, Game Engine, and Game Workshop (62)

- Quick Open (Ctrl+P): type a few letters of the file name to open any file in the project with fuzzy search; select with arrow keys and Enter.
- Search in Project (Ctrl+Shift+F): search across all text files in the project; tapping a result opens the file at that line with the match selected.
- Replace in Project: all found matches are replaced at once; can be undone with Ctrl+Z in open files.
- Go to Symbol (Ctrl+Shift+O): list of functions and classes in Lua, JavaScript, and Python files, indented and with line numbers.
- Duplicate Line (Ctrl+D): the cursor's line or selected lines are copied directly below.
- Move Line Up / Down (Alt+↑ / Alt+↓): lines or selection move in a single action.
- Next / Previous Problem (F8 / Shift+F8): navigate between errors and warnings from file to file; message appears in the status bar.
- Switch between tabs with Ctrl+Tab / Ctrl+Shift+Tab.
- Added "Close Tabs to the Right", "Copy Path", and "Show in Files" to the tab menu.
- "Duplicate" in the file tree: creates a duplicate of a file or folder named "copy".
- "Import File Here…" in the file tree: PNG, audio, model, font, and text files are copied into the project; the bundle:/ path is copied to the clipboard.
- Assets window (Ctrl+Shift+I): project images are listed as thumbnails (with dimensions), audio with a preview button, and models/maps/scenes with icons.
- Importing from the Assets window: images automatically go to img/, audio to sounds/, models to models/, fonts to fonts/.
- "Copy Path" and "Insert into Code" from the Assets window: writes the selected asset's "bundle:/..." path to the clipboard or at the cursor.
- Snapshots (Ctrl+Shift+S): takes a timestamped zip copy of the project; the latest 20 are kept.
- Restoring a snapshot: reverts the project to the selected point in time; an automatic snapshot of the current state is taken beforehand.
- Keyboard Shortcuts window (Ctrl+K): all Studio shortcuts in two columns.
- Publish to App Store guide: error checking, forking the repository, app source folder, Store build tool, and pull request steps; paths are copied with a single tap.
- Console filter: All / Errors / Output selection and text filter.
- Restart on Save (Run menu): saving restarts the running application; if there is an error in the code, it does not start and shows a warning.
- Ctrl+Space completion now also suggests names from the open file (local variables, fields, custom functions).
- Permissions section in Application Settings: network, files, launching apps, notifications, and clipboard can be toggled individually.
- Icon generator now renders with the same look as built-in app icons: soft shadow, top gloss, illuminated top edge, shadowed glyph.
- Added 5 new colors (yellow, indigo, mint, coffee, midnight) and 16 new glyphs to the icon generator; colors wrap to the next line in narrow windows.
- Filter chips in the template gallery: All, Games, Applications, Lua, JavaScript, Python.
- Status bar displays the number of selected characters and lines.
- Added Assets button to the toolbar; Publish and snapshot commands added to the package menu.
- New template: Space Shooter (Lua) – particle presets, screen shake, flash, scene transitions, hearts, high score, and rebindable keys.
- New template: Dungeon (Lua) – dark dungeon lit by torches, ghosts pathfinding with A*, dialogue box, and three save slots.
- New template: To-Do List (Lua) – text field, list, checkboxes, filter, row menu, and store.
- New template: Trivia Quiz (Python) – timed, translated questions; answering with touch, buttons, and D-pad.
- New template: Clicker Game (JavaScript) – ES module, shop list, floating text, and auto-save.
- "New Project" description on the welcome screen updated to explain the new templates.
- New scene transitions: slide (4 directions), wipe, circle (iris), blinds, and pixel dissolve; default transition is customizable.
- 13 new easing curves (inOutBounce, inOutElastic, inOutBack, inCirc/outCirc, smoothstep…) and stepped game.tween.steps(n).
- Tween loops: repeat and back-and-forth playback with tween:loop(sayı, yoyo); "come from here" animation with game.tween.from.
- Particle presets: explosion, smoke, sparkle, rain, snow, fire, confetti, dust, blood, and magic; single-line effect with game.particles.burst.
- Particles can now spawn within an area (area): screen-filling rain and snow.
- Camera: smooth zoom (zoomTo), pan (panTo), kickback (kick), and on-screen check (visible).
- game.flash: a fading colored full-screen flash (hit, pickup, lightning).
- Light layer (game.lights): flickering torches and lamps in dark scenes; minimal draw calls by merging cells of the same tone.
- A* pathfinding: on tilemaps with harita:path, on any grid with game.path.find; search budget, non-corner-cutting diagonal movement, additional cost, and obstacle functions.
- Tilemap renders by merging same-colored tiles row by row (fewer draw calls).
- Key rebinding: game.run{controls = {...}} adds "Controls" to the pause menu; the player binds a new key or controller button to an action, and the choice is saved.
- Added setBinding, binding, bindingLabel ("Space / A"), listen, resetBindings, saveBindings, and loadBindings to the Input API.
- Save slots: game.save.slot(i), slots(n) list (summary and "2 min ago"), stamp, exists, delete, and copyTo.
- UI toolkit: hearts (including half-heart), slider, toggle, and round icon button.
- Modal dialog navigable with controller: game.ui.dialog{title, text, buttons}.
- Typewriter dialogue box: game.ui.dialogue (speaker name, advance with A/touch, subtle typing sound).
- Debug overlay: frame time graph of the last 90 frames, pointer's world coordinates, and values tracked with game.watch.
- Helpers: game.chance, game.randInt, and game.weighted for weighted selection.
- All new APIs added to GAME_ENGINE.md and SDK.md (8c) documentation.
- New block: "Throw confetti" – colored confetti burst at selected location (2D and 3D).
- New block: "Flash screen" – a brief white flash.
- New block: "Teleport" – moves self or touching entity to a random location, near the player, or here.
- New condition: "If key is held down".
- Code tab also translates new blocks to Lua; ws.held, ws.flash, ws.confetti, and ws.teleport can be used in scripts.
- New template: Apple Race – collect 20 apples in 40 seconds, star surprises, beware of the bee.
- New template: Meteor Shower – dodge meteors, teleport with shield, reach 30 points.
- New template: Treasure Hunt – find the key in the platform level, unlock the treasure chest.
- 8 new drawings added to the library: Caterpillar, Fish, Cherry, Banana, Cake, Trophy, Cactus, and Lantern.
- GAME_ENGINE_PROJECTS.md updated with new blocks, templates, and drawings.

### Game Engine (41)

- **Game Workshop is now Game Engine** (English: Game Engine, German: Spiel-Engine, French: Moteur de jeu, Spanish: Motor de juegos); app name, window title, Tips texts, and guides use the new name.
- Game Engine is located alongside Studio in the **Developer** group in Applications and Start menu; remains a built-in application.
- Legacy projects, samples, and the `Belgeler/Oyunlarım` folder open as-is; project format has not changed.
- The first card on the home screen is the **Game wizard**: sets up an immediately playable game with genre → world → name steps.
- Six genres in the wizard: Platformer, Adventure (top-down), Space combat, Puzzle, Racing 3D, and Runner 3D.
- Seven worlds in the wizard: Forest, Snow, Desert, Cave, Space, Candy Land, and Ocean; characters, enemies, collectibles, decorations, tiles, background, music, and in 3D, sky and ground colors vary by world.
- Wizard's world cards preview that world's background and hero; smooth transitions between steps.
- Eight-step **guided tour** on first launch: a glowing light glides to the palette, canvas/stage, Undo / History, mode button, Share, and Play; skippable with Skip.
- The tour can be restarted from the **Help** button on the toolbar and from the Help menu; when "Reduce motion" is enabled, the light does not glide or blink.
- Link in the Help menu to the Game Engine tutorial in Tips.
- Refreshed toolbar: labels below icons (Games, Undo, Redo, History, Help, Share); icons only in narrow windows.
- Auto-save status appears under the game's name: "Saving…" or "Saved".
- **History** panel: recent changes are listed with what was done and the timestamp; tapping a step and confirming reverts everything done since that point, and Redo restores it all.
- Three large buttons in the Share window, each with a brief description below.
- **Share as application**: game is saved as `Belgeler/<Oyun>.nxvapp` and opens immediately in App Installer.
- **Open in Studio**: game is built as an application with Lua code and opens in Studio; continue with code while the project in Game Engine remains untouched.
- Green ▶ button on My Games cards: opens and launches the game with a single tap.
- Friendly warning when Play is pressed if there is no player in the first level: "Your game needs a hero!"; "Add hero" opens the Characters list, "Play anyway" launches.
- Opening, playing, and packaging errors are displayed in child-friendly sentences; technical details remain in parentheses at the end.
- If a script in the game errors, the game no longer stops: a red note indicates the line of the error, that script shuts down, and the game continues.
- A line below each block in the Events palette explaining what it does.
- When a behavior is enabled, what it does is shown in a single sentence; behavior cards in Advanced mode also include a description line.
- New behavior **Wanders randomly**: wanders in random directions.
- New behavior **Counts when collected**: when collected, an on-screen variable increments by 1 (variable is created automatically).
- New behavior **Has health**: enemy is defeated in a few hits, displaying a health bar above it.
- New behavior **Says something**: displays speech when the player approaches; prompts for what to say when enabled.
- New behavior **Disappears after a while**: blinks during its final second and disappears.
- New behavior **Trampoline**: player stepping on it bounces high (2D and 3D).
- "Damage" setting added to **Loses health on touch** behavior: choose how much health is lost per touch.
- "Aims at player" setting added to **Shoots** behavior: when disabled, the object becomes a turret that fires in its facing direction at set intervals.
- New **Runner** control for 3D player: automatically runs forward, stick moves left and right, can jump.
- New event block **"When {değişken} becomes {n}"** and new action block **"Decrease health by {n}"**.
- **Win** and **game over message** in Settings: displayed on the end screen below "You Won!" / "Game Over".
- New templates: **Forest Adventure** (top-down adventure), **Key Puzzle** (timed key hunt), and **Runner 3D**.
- New sample games: **Penguin Adventure** (two levels with springs, crystal counter, timers, and a Giant Jelly defeated in five hits) and **Robot Run** (3D space runner with turrets).
- New characters added to the library: Dog and Chick; new enemies: Turtle and Giant Jelly.
- New collectibles and decorations for the library: Potion, Clock, Spring, Snowman, and Palm Tree.
- New tiles (Candy, Castle stone) and new backgrounds (Desert, Candy Land).
- New 3D models: Snowman, Cactus, Barrel, Mushroom, and Spring.
- Eight new synthesized sound effects: Boing, Bell, Whoosh, Level up, Buzz, Splash, Click, and Alarm.
- All new interface texts in Turkish, English, German, French, and Spanish.

### Studio: Samples (13)

- Studio: New "Samples" section: Ready-to-use games, applications, demos, and templates in the DevStore catalog are listed as cards (icon, name, subtitle, language badge, type, and size)
- Studio: Samples can be accessed from the Welcome to Samples screen, the File > Samples… menu, and the "Online Samples" button in the New Project template gallery
- Studio: Sample name, subtitle, and description are displayed in the interface language (in English if there is no translation)
- Studio: Filtering by language (Lua, JS, Python, Squirrel, C, Java) and type (application, game, demo, template); search across name, description, and tags
- Studio: Sample page: description, screenshots navigated via arrows or touch, and formatted README (links open in browser)
- Studio: "Download and Open": the sample is downloaded, its size and SHA-256 checksum are verified, opened as a new project in the Applications folder, and Run can be pressed immediately
- Studio: If a folder with the same name exists, the project is opened with an available name such as "Name 2.nxvapp"; if the app ID is in use, it receives a new ID, ensuring no existing application is overwritten
- Studio: "New" badge for samples added in the last 14 days; "Installed" badge for previously downloaded ones, along with "Open" and "Download a New Copy" buttons
- Studio: Download is shown with a progress bar and can be canceled; a warning is displayed for samples requiring a newer SDK
- Studio: Catalog, icons, screenshots, and READMEs are cached; the last saved list is shown while offline, updated via the Refresh button
- Studio: Clear error messages and a "Retry" button for situations like no connection, catalog not yet available, or corrupted download
- Studio: Other applications can open the Samples section directly: `os::launch("studio", "samples")` and for a single sample `sample:<slug>`
- Studio: Language badge on template cards now also correctly displays Squirrel, C, and Java templates (previously showed "Lua")

### Modding (31)

- Game Library and PC Games: Clicking game tiles after switching between Steam and PC tabs now reopens the game page (the list is now refreshed on every tab switch; previously wrong or empty entries were shown and clicking did nothing).
- PC Games: If the CorkDeck / Autorun program has been deleted from the SD card, Play suggests reinstalling it via the package manager (instead of silently doing nothing).
- PC Games: If the game's executable is no longer on the card, it notifies this and re-reads the library.
- PC Games: In Applet (Album) mode, Play displays a separate warning about low memory and title override mode (can be continued with "Launch anyway").
- PC Games: Pressing A on a tile with a controller opens the page and moves the cursor directly to the Play button; a second A launches the game. Pressing B to go back returns the cursor to the same tile.
- PC Games: If the CorkDeck package is missing from the catalog, the Steam tab shows a button that opens the package manager.
- Turkish Translations: YamaNX card at the top of the Installed Patches page: if installed, "Open YamaNX" launches it directly like the Homebrew Menu; if not, "Install YamaNX" installs it via the package manager; download progress is visible on the card.
- Package Manager: SertAy's YamaNX (v2.1.0) added; its license (all rights reserved, non-commercial use), that it is a third-party app, and that patches belong to translators are clearly stated.
- Turkish Translations: A note regarding the memory limit is displayed when opening YamaNX in Applet mode.
- Turkish Translations: Search (game, team, title ID) and sorting (by game, newest, largest) in installed patches.
- New **Clock Profiles** app: For sys-clk, separate CPU, GPU, and memory clocks can be selected per game in docked, handheld, and charging states; options are sourced from sys-clk's clock table.
- Clock Profiles: Shows whether sys-clk is installed and running; if not installed, there is a button to install it via the package manager.
- Clock Profiles: config.ini is backed up before every save; can be restored to an older backup with a single tap; unsaved changes are prompted when closing the window.
- Clock Profiles: Explanations regarding handheld / USB charging GPU limits, profile order, and thermal behavior; profiles can also be added for title IDs not in the list.
- New **Overlays** app: Tesla overlays in switch/.overlays are listed with name, version, and author; each can be toggled on/off with a single tap (by renaming the file) or moved to the Trash.
- Overlays: Shows the installed / running state of nx-ovlloader and presence of Tesla menu; if missing, can be installed via the package manager.
- Overlays: The menu key combination (config/tesla/config.ini) can be changed with automatic backup; overlays requiring a system module (sys-clk, emuiibo, ldn_mitm, sys-tune, Fizeau, SysDVR) warn if the module is not installed.
- New **Atmosphère Settings** app: Documented options in system_settings.ini and override_config.ini (DNS MITM, error reporting, cheats, USB 3.0, reboot on fatal error, Homebrew Menu and mod / cheat button combos...) can be configured with descriptions.
- Atmosphère Settings: Shows Atmosphère and system version, emuMMC / sysMMC; defaults are read from the template on the card; the file is backed up before the first change, can be reset to template, and a reboot button appears after changes.
- New **Crash Reports** app: Atmosphère crash, fatal error, and error reports are listed with program name, error code (2xxx-xxxx), and a clear description; can be filtered by type and searched.
- Crash Reports: Reports can be read in full text, exported to Documents, opened in Text Editor, or deleted; reports older than 30 days or all reports can be cleaned at once.
- New **Patch Manager** app: IPS patch sets in exefs_patches and kip_patches can be enabled or disabled per set or per file; which installed game and version each patch targets is resolved from build IDs; invalid IPS files are flagged.
- Patch Manager: System patch sets are flagged and warn before being disabled; sets can be moved to the Trash; disabled patches are kept in the same location as Mod Manager.
- New **Mod Finder** app: GameBanana mods for installed games are listed via the official API (featured / newest / updated, mod search, paginated loading).
- Mod Finder: Screenshots, description, license, and files on the mod page; when a .zip file is downloaded, Mod Manager opens the installation for the correct game (including conflict checks); other archives are saved to Downloads.
- Mod Finder: The GameBanana match for the game is remembered; if there are multiple results, a choice is prompted and can be corrected with "Change match".
- Package Manager: Added sys-clk, nx-ovlloader, and Tesla Menu; "Open" buttons launch the Clock Profiles and Overlays apps.
- Cheat Manager: Before a cheat file is modified or deleted, a copy is saved to NexvynOS/Backups/Modding/cheats.
- Mod Manager: Game list can be sorted by name, active mod count, or mod count (View menu); Ctrl+R refreshes, Ctrl+F searches.
- Mod Manager: "Find Mods" button for the selected game opens Mod Finder for that game; archives from Mod Finder are installed to the correct game without prompting to select a game.
- Game Info: "Clock Profile" button opens the game's sys-clk profile in Clock Profiles.

### Visuals and sounds (45)

- Application icons are rendered with 6x supersampling; edges and fine details are clearer at small sizes.
- Icon background gradients are in OKLab within the same lightness range; colors harmonize smoothly with no muddiness.
- Each icon features a soft top light and subtle bottom shadow; icons appear deeper.
- Dark icons have a thin, light outline around their edges; they do not blend into dark desktop backgrounds.
- Icon glyphs share the same visual weight; wide glyphs no longer appear larger than others.
- Glyphs are layered: background-tinted long shadow, contact shadow, and top-edge highlight.
- Browser icon redrawn: compass with blue dial and red-and-white needle.
- Music icon redrawn: two beamed notes in front of vinyl grooves.
- Photos icon redrawn: fanned landscape photo prints.
- Video Player icon redrawn: colorful screen, play button, and progress bar.
- Tube icon redrawn: white disc and red play triangle within a halo.
- App Market icon redrawn: shopping bag with a download arrow.
- Notes icon redrawn: lined notepad with yellow header and holes.
- Calculator icon redrawn: plus, minus, multiply, and orange equals keys.
- Maps icon redrawn: map featuring a park, lake, roads, and a red location pin.
- Weather icon redrawn: fluffy cloud in front of a shining sun.
- Screenshot icon redrawn: small desktop inside selection corners.
- Nexvyn OS Studio icon redrawn: window with colored lines of code and a green run badge.
- Game Workshop icon redrawn: white gamepad with star sparkles.
- Game Library icon redrawn: three fanned-out game cartridges.
- Paint icon redrawn: paint-splattered palette and brush.
- Spreadsheet icon redrawn: spreadsheet with header row, active cell, and colored cells.
- Presentation icon redrawn: presentation screen on a stand with pie and column charts.
- Word Processor icon redrawn: page with a folded corner and a tilted pencil over it.
- AI Chat icon redrawn: two speech bubbles with an AI sparkle.
- Document icons feature a folded corner carrying the file type's color; type is distinguishable even at 32 pixels.
- File type badges are larger and bolder; long labels do not overflow outside the page.
- New spreadsheet file icon (green table, CSV label).
- New presentation file icon (orange slide, PPTX label).
- New font file icon (purple "Aa", FONT label).
- New document file icon (blue header and text lines, DOC label).
- Glyphs on special folder icons share the same size and feature more prominent embossing.
- File and folder icons are also rendered with 6x supersampling.
- New wallpaper "Dawn": light mesh gradient in peach, pink, and lilac tones.
- New wallpaper "Midnight": dark mesh gradient in navy, purple, and cyan tones.
- New wallpaper "Light Waves": layered waves in light blue and lilac.
- New wallpaper "Aurora Veil": pink-purple and turquoise northern lights against a starry sky.
- New wallpaper "Pearl Silk": silk folds in pearlescent tones.
- New startup sound: a four-note chime motif rising over a warm chord.
- Click, keypress, dropdown menu, and volume sounds are softer and quieter.
- Notification sound plays alongside a soft chime; less sharp.
- Error sound is no longer a buzz, but two descending gentle marimba notes.
- All system sounds are distortion-free: low-frequency rumble is filtered, peak level headroom is preserved.
- NRO icon refreshed: radiant background, halo, layered logo, and typography.
- HOME menu forwarder icon refreshed: larger logo, same design language.

### Brand cleanup (brandclean) (20)

- File manager app ID changed to `files` (display name remains Files).
- App grid renamed to Launcher; app ID `launcher`, `romfs:/Applications/launcher.app` ("Applications" name remains unchanged)
- Search panel renamed to Quick Search; code file index `~/Library/Caches/quicksearch` (old index folder is deleted once, index is rebuilt)
- The view showing all windows is now named Window Overview everywhere; in code `wm::setOverview()` / `wm::overviewShown()` / `os::showOverview()`
- Night light feature named Night Mode in all languages; `display.nightShift*` setting keys remain unchanged
- Legacy app IDs continue to work: thanks to an internal alias table, `os::launch`, `sys.launch`, `nxv://app/<id>`, desktop shortcuts, and automation routines open the new app using the legacy ID
- App folders saved with the legacy ID in `~/Library/Application Support` and `~/Library/Caches` are migrated to the new ID on first launch (for each user)
- `settings.json` is updated once (`system.renamesV1`): window positions and states (including `@tv`), Dock, taskbar and Start pins, recent apps, launch counts, session windows, and login items use the new IDs; the same migration applies when restoring an old backup
- Setting keys: `spotlight.recent` → `search.recent`, `launchpad.showRecents` → `launcher.showRecents`
- Desktop layout setting `shell.layout` now takes either `"dock"` (menu bar + Dock) or `"taskbar"` (taskbar + Start); legacy values are migrated once
- Taskbar layout switch button renders its own icon instead of four squares
- Connect to Computer: "How to connect from a computer" tabs made generic (File manager, FTP client, Phone or tablet); no product names mentioned
- Text Editor: line ending options "Unix (LF)" and "CRLF (DOS)"
- Files: preview command language key `files.quick_preview` (display name "Quick Preview" remains unchanged)
- App Market is referenced by its display name in text as well: "App Market" in English, German, French, and Spanish, "Uygulama Mağazası" in Turkish
- Developer automation (`autorun.txt`): new commands `launcher`, `search <text>`, `overview`; legacy `launchpad`, `spotlight`, `mission` commands also work
- Language keys follow new names (`shell.qs_*`, `shell.sc_quicksearch`, `shell.sc_launcher`, `shell.sc_overview`, `shell.cc_overview`, `shell.night_mode`, `setup.k_quicksearch`, `setup.layout_dock` / `layout_taskbar` ...); en, tr, de, fr, es complete
- Comments, documentation (guides, SDK, README, FEATURES, CHANGELOG, and legacy changelogs), tool scripts, and preview image names do not compare against other systems; app lists use actual display names (System Monitor, Disk Manager, Network Tools, Archive Manager, Fonts)
- SDK documentation: file manager's id is `files`, app grid's is `launcher`; states that legacy ids also work
- Author export (HTML) uses `system-ui` in the font list instead of vendor font names

### App Guard (17)

- Apps on the SD card cannot read or write Nexvyn OS's own data (`sdmc:/NexvynOS/System`: settings, users and PIN, permissions, logs, Overlay; except extension folders `Library` and `Fonts`), even with the `files` permission
- Likewise, `Application Support` and `Caches` folders of other apps are locked: Browser cookies, history, and saved passwords, AI Chat keys, FTP passwords, Tube account, and words learned by the keyboard are no longer accessible to any third-party app
- Packages inside `Applications` of other apps and `Library` folders of other users are also locked; from another user's home folder, only the file explicitly picked by the user in the file dialog is opened
- Paths are compared as the SD card compares them (case-insensitive, `..`, `\`, trailing dot): the sandbox cannot be bypassed with an alternate spelling of the same folder; a rejected protected path is written once to the app's log as `protected path: ...`
- The new App Guard scanner reads the package's text sources (`.lua`, `.js`, `.py`, `.nut`, `.c`, `.java`, `.json`) with a size limit and on its own background thread, assigning each finding a level (note / review / dangerous) and a short reason
- The scan catches: paths to private data or console keys ("can send your data" with network permission = Dangerous), custom firmware / bootloader / `.nro` files, downloaded-and-executed code, code decoded from an encoded blob, Lua `string.dump`, harvesting typed input in a network-enabled app, raw sockets to unusual ports in CPython apps, and permissions never used by code
- The App Installer sheet scans the package while open and shows the "No issues found" / "Review" / "Dangerous" card; "Show Details" lists findings with file and line
- For a dangerous package, the Install and Run buttons become "Install Anyway" / "Run Anyway" and prompt once more listing the reasons; both buttons wait until scanning finishes
- App Store's permission sheet states "Reviewed by Nexvyn OS" for apps in the store's own catalog; every download is scanned with the same rules before install, and dangerous ones await "Install Anyway" confirmation
- The App Store catalog can carry an optional `security.blocklist` (sha256 + reason): listed packages appear as Dangerous; since Nexvyn OS keeps the hash of the package each app was installed from in `Config/appguard.json`, installed apps also match
- The blocklist only warns: App Guard does not shut down, uninstall, or block any app, and nothing from the internet can force this; the decision belongs to the user
- At the top of System Settings > Privacy & Permissions, a new App Guard section: "Scan apps before installing" toggle (`appguard.scanBeforeInstall`, on by default)
- In the same section, "Scan installed apps": scans every app on the SD card with progress, listing each with its level, findings, "Permissions" leading to permission toggles below, and "Uninstall" buttons; runs only when Scan is pressed
- Files shows system files under `sdmc:/NexvynOS/System` but does not modify them: lock icon and "System file — Managed by Nexvyn OS" note; rename, move, delete, paste, and new item are disabled, open and copy work
- Terminal rejects `touch`, `mkdir`, `rm`, `rmdir`, `cp`, `mv`, `>` redirection, and downloading into this folder; file dialogs do not save there, Text Editor and Code Editor open these files read-only
- In the Developer section, "Allow system edits" toggle (`developer.allowSystemEdits`, off by default); Settings' own writes work in all cases
- App Guard strings in 8 languages (en, tr, de, fr, es, ja, zh, ko); `catalog_check.py` validates `security.blocklist` format; host unit tests cover sandbox rules and scanning rules.

### App compatibility (compat) (27)

- `app.json` new field `"targetSdk"`: the SDK the app was built and tested against; if omitted, defaults to `minSdk`, and if that is also omitted, defaults to `"1.0"` and never falls below `minSdk`
- The system behaves as in each app's `targetSdk`: if a function's behavior changes in the future, only apps targeting that SDK receive the new behavior (`sdkcompat::atLeast` / `behaves`), built-in apps always receive the latest behavior
- `app.json` new field `"runtimeVersion"`: records the engine version the app was tested with (so that in a future engine upgrade, a shim or legacy engine can be retained for older apps)
- No SDK functions are removed: replaced functions continue to work, and a note `deprecated: ... still works; use ...` is written once per run to the app's log (`sdkcompat::deprecated`)
- First deprecated API: `require("snx.*")` in Lua continues to load the same module, logging a note to use `require("nexvyn.*")`
- Runtime capability table (`nxvruntime::kRuntimes`): Lua 5.4.7, QuickJS-ng 0.17.0, pocketpy 2.2.0, CPython 3.12.16, Squirrel 3.2, TinyCC 0.9.28rc, miniJVM 2.2.0, and the SDK version each was introduced in
- An unknown `"runtime"` is no longer executed with the wrong interpreter (mostly Lua) based on file extension; the app is shown as requiring a newer Nexvyn OS
- An app on the SD card requiring a newer SDK or a runtime not present on this system no longer disappears from the list: it remains in the Launcher, and when opened, displays the "This app requires a newer version of Nexvyn OS" dialog, the reason, and a Software Update button
- Such an app receives no file open, share target, or permission prompt; the install screen blocks Install and Run along with the reason ("This app is written in X; this version of Nexvyn OS does not support this language")
- The App Store no longer suggests an update that requires a newer Nexvyn OS (Updates tab, Update All, badge, and background check); the installed version continues to run and its page displays "Version x requires a newer Nexvyn OS"
- The App Store does not place un-installable new apps on the New shelf or in "new apps" notifications; the Get button remains disabled and displays "This app requires a newer version of Nexvyn OS"
- The App Store and install screen display the name of each runtime (including Squirrel, C, Java, and Python 3)
- Unknown `app.json` fields and unknown permissions of newer apps are not rejected: they are ignored (the permission grants nothing)
- Studio writes the current SDK (1.6) as `minSdk` and `targetSdk` for new projects; Game Engine exports record `targetSdk`; `targetSdk` edited in Studio takes effect on the next Run
- Compatibility check: runs every store app, game, SDK sample, built-in script app, and Studio template (159 apps) in the release repository through its runtime checker with current SDK mocks
- The suite also checks the checkers: every function registered by Lua, JavaScript, pocketpy, and python3 runtimes (including deprecated ones) must be present in the mock, and the mocks' `sys.sdkVersion()` must match the SDK
- Missing `mesh:setTexture` and `mesh:texture` added to the Lua checker's mock; python3 apps find `g3d.setColor` / `flat` / `triangles` / `setTexture` / `texture` / `free` functions in `py_check`
- `catalog_check.py` recognizes `targetSdk`: warns on format errors, `targetSdk` below `minSdk`, `minSdk` / `targetSdk` above SDK, and a runtime newer than the entry's `minSdk`
- `nxvapp_pack.py` validates `minSdk` / `targetSdk` / `runtimeVersion`, warns if `targetSdk` is missing, rejects unknown runtimes, resolves each runtime's default main file, and appends `targetSdk` and `runtime` to the `--index` entry
- The release repository store builder exports `targetSdk` into the catalog
- New document `docs/COMPATIBILITY.md` / `.md`: three version numbers (Nexvyn OS semver, SDK, runtime engines), what increments what, SDK 1.0 … 1.6 table, six rules, deprecated names, compat suite, and a checklist for system changes
- SDK reference (`sdk/SDK.md` / `.md`): `targetSdk` and `runtimeVersion` fields, "Compatibility: targetSdk and deprecation" section, `"python3"` on the SDK 1.6 line; Game Engine and native module links with new names
- Missing Japanese, Korean, and Chinese strings from the CPython merge (Python 3 runtime messages and Hello Python 3) added; language check back to 100%

### Game Engine and sheet fixes (18)

- **Game wizard works again**: touching genre cards, clicking with a mouse, or pressing A on a controller in the "What kind of game?" step now selects the card; the wizard no longer gets stuck (the underlying main screen's scroll area was capturing clicks/taps on empty space).
- While the wizard is open, the underlying main screen receives no touches, scrolls, or keypresses; D-pad navigates the focus only between the wizard's cards and buttons.
- B (or Escape) goes back one step in the wizard, closing the wizard on the first step.
- When opening each step of the wizard with a controller, focus moves to the first card (to the **Create my game!** button on the final step); immediately selectable with A.
- On the wizard's final step, the **Create my game!** button shortens in small windows and does not overlap with the name field and description.
- In the Game Engine, while the **Share** dialog, **History** panel, and **guided tour** are open, the underlying editor receives no input; buttons on these dialogs can be clicked anywhere.
- The Share dialog shortens in small windows; large image buttons and their descriptions remain within the dialog. With a controller, focus moves to the **Share as App** button.
- The guided tour tooltip bubble does not overflow outside the window; with a controller, focus moves to the **Next** button on each step.
- **Windows fit the screen**: if an app's minimum size in app.json is larger than the workspace (between menu bar and Dock), the window shrinks to fit the workspace; at 125–150% UI scale and in TV mode, the bottom of the window no longer ends up under the Dock or off-screen.
- **App Installer** (.nxvapp sheet, also opened by "Share as App") fits the screen: details scroll, and **Cancel**, **Run**, and **Install** buttons always remain visible in a fixed bottom bar.
- New **Cancel** button in App Installer; B or Escape also closes the sheet. With a controller, focus moves to the **Install** button (or Cancel if the package is unusable), button hints for A and B are shown.
- In App Installer, the **Show contents** link was moved from the bottom bar to below the information.
- **App Market** install/update permissions sheet fits the screen: for an app requesting many permissions, permission rows scroll while **Cancel** and **Install** buttons stay at the bottom; with a controller, focus moves to Install.
- While the App Market permissions sheet is open, buttons on the underlying sheet are not D-pad focus stops.
- In system alerts, long text no longer overflows the alert off-screen: text scrolls within the alert, buttons always remain visible; if the on-screen keyboard is open, the alert stays above the keyboard.
- **Erase Nexvyn OS** sheet scrolls on small screens: title, list, and descriptions scroll together, while **Cancel** / **Continue** and confirmation step **Back** / **Cancel** buttons remain fixed at the bottom.
- The **PIN** sheet in Settings switches to a compact layout in short windows (lock icon is hidden, keypad condenses); the **Cancel** button remains inside the window.
- While the PIN sheet is open, panes underneath Settings are not D-pad focus stops.

### Launcher layouts and USB mouse (fixlauncher) (17)

- Launcher now displays 3 rows in handheld mode (1280×720, 125% UI scale); cell size is not fixed, calculated based on the remaining space on the logical display
- There is a new layout picker in the top-left corner of the Launcher: Large (3 rows), Medium (4 rows), Small (5 rows), and List
- Row and column counts adapt to the screen, UI scale, Dock, and on-screen keyboard; if space is tight, the grid decreases row count instead of shrinking cells
- List layout: icon, name, and category rows, columns fill top-to-bottom; arrow keys also navigate according to this order
- Selection is stored in the `launcher.grid` setting and kept separate per display mode (if TV has its own layout, TV's selection is separate); default is Large in handheld mode, Medium in TV mode. With "Same layout", both modes share a single selection
- The "Recent" row is only shown if the selected layout fits underneath with full row count (hidden in handheld mode under Large layout to make room for 3 rows)
- Settings > Desktop & Dock: "Launcher layout" option added (same setting as the picker in Launcher), also appears in settings search
- USB mouse is now read via libnx HID (`hidInitializeMouse` / `hidGetMouseStates`): works on the dock's USB ports and the console's USB-C port (with an OTG adapter)
- Mouse movement is relative and accelerated; speed is scaled according to logical screen width, so crossing the screen requires the same hand movement across all UI scales and on TV (1080p, 80%); cursor stays within the logical screen
- Left button click (including double click), right button context menu, middle button middle click, wheel vertical and horizontal scrolling; the side Back button performs the system Back function like B
- All HID samples arriving between frames are processed sequentially; a quick click between two frames is not lost
- When the mouse is used, the cursor appears and the focus ring is hidden (input type "mouse"); once the HID mouse is detected, SDL mouse events are ignored, preventing events from firing twice
- If the mouse is disconnected, pressed buttons are considered released (no stuck dragging)
- USB keyboard is read from SDL as before; if keys that SDL never reports appear pressed on the HID keyboard, the keyboard starts reading from HID (same key and text events, Turkish Q / US layout, numeric keypad, repeat on hold)
- Idle shell also wakes up with HID mouse and keyboard input
- Added "Mouse" section to Settings > Keyboard & Input: whether USB mouse is connected, "Mouse speed" slider (`input.mouseSpeed`, 0.3×–3×) and "Swap buttons" (`input.mouseSwap`), with a USB-C (OTG) adapter note
- New texts in English, Turkish, German, French, and Spanish

### Game Library fixes (14)

- **Top tabs work again**: Touching, mouse-clicking, and pressing A on a controller for the **Library**, **Steam**, and **PC** tabs, search box, refresh, and back buttons on the Home screen and game page now work (the page's scroll view previously extended under the toolbar and intercepted presses on empty areas).
- This fix is system-wide: any button, tab, sheet, or panel drawn over a scroll view receives the press; the scroll view starts dragging from empty space only if nothing is on top of it. In nested scroll views, the innermost wins.
- Touching the toolbar above a flinging list now not only stops the list, but also activates the touched button.
- **Stuttering resolved**: Large cover art on the game page and Home screen is no longer read from the SD card on the main thread; it is decoded in the background, showing the small cover until ready.
- Steam / PC tabs (CorkDeck and Autorun scanning, package checking) start only when these tabs are first opened; this scan is not performed on the SD card when opening the Game Library.
- File checks performed on the SD card for each new cover while scrolling the Steam / PC grid have been moved to a background worker thread; the grid does not stutter while scrolling.
- A maximum of two Steam / PC covers are uploaded to the GPU per frame (360×540 images); no frame drops during fast scrolling.
- The owned game list and game name cache in Steam (owned.json, names.json) are read and written in the background.
- Sorting in large Steam libraries (thousands of games) is much faster because it does not lowercase strings on every name comparison; the grid does not stutter while game names load.
- The library updates several times per second while scanning console games (previously every 6 games); the UI remains smooth during scanning.
- Package status check is performed only for CorkDeck and Autorun packages in the Steam / PC tab.
- **Right-click / long-press menu for Steam / PC games**: Play, Details, Show Folder (previously, right-clicking launched the game directly).
- **Keyboard navigation for Steam / PC**: Arrow keys navigate covers, Home / End go to the first and last cover, Enter opens the cover; on the game page, Enter presses the **Play** (or Download / Select Program) button. Ctrl+F opens search, Ctrl+R refreshes, Escape clears search. The same keyboard support is also present in the PC Games app.
- The **Home** tab is visible even when there are no games on the console; you can return from the Steam / PC tab.

### Post-camera freeze fix (fixfreeze) (3)

- libnx frees the memory of a transfer memory (IR camera work buffer, six-axis sensor buffer) as soon as its handle is closed; if the service is still holding the memory (the emulator's stub `irs` service never closes the handle received from `RunImageTransferProcessor`, which can also happen on console while stopping is in progress), the kernel keeps this range borrowed (locked). When the heap reallocated the same memory, GPU buffers (`SetMemoryAttribute`) and IPC buffers (`SendSyncRequest`) failed with `InvalidCurrentMemory` and the system froze. Now `__libnx_free` checks with `svcQueryMemory` before returning memory to the heap; blocks still held by the service remain outside the heap, and a warning is logged to the system log
- Fixed a freeze in the PC test environment when switching to other apps after opening and closing Camera; the full UI smoke test (74 apps) finishes without crashes or script errors

### 3D playtest crash, Switch Tools folder, and language-tracking desktop folders (fix11) (14)

- **Root cause (g3d GPU back end):** When clicking **Play** in a 3D project within Game Engine, the editor's 3D scene and the playtest window are rendered in the same frame. Because the playtest viewport is larger, g3d's offscreen texture is enlarged, and the old texture (which the editor had copied to the screen in that same frame) and depth renderbuffer were deleted before the frame was presented to the screen. The GPU driver (Switch nouveau) was still holding them in that frame's push buffer and freed them a second time inside `SDL_RenderPresent` (`nouveau_bo_del` → `free` → double free). The emulator crashed without logs (0xC0000005 in HostMappedUnsafe); the console suffered from the same issue. 2D Platformer was unaffected because the 2D editor does not use g3d.
- g3d now deletes GL objects it no longer uses (buffers of dead meshes, outgrown offscreen textures, old depth buffers) one frame later: the new `gfx::frameIndex()` advances every frame, and no object is deleted before the frame in which it was used is presented. An expanding target allocates a new renderbuffer instead of resizing the depth buffer currently in use.
- In the PC test environment, 3D Runner, 3D Racing, 3D Collect, and Empty 3D templates along with Robot Run and Golden Island samples were opened and playtested from Game Engine: all work properly. `lua_check --workshop` runs every genre across every theme (78 packages) with no errors.
- **Runner style:** When the auto-running player collided with a box (solid) in their lane, they would get stuck there indefinitely. Now, pressing against an obstacle ahead for a moment counts as a hit: a life is lost (as per the templates' "don't hit boxes!" warning), and the player bounces back one step, allowing them to dodge or jump. Grazing an obstacle from the side does not take away lives.
- After a fresh install, only YamaNX was in the **Switch Tools** folder: other tools are optional built-in apps installed when selecting **Get** from the App Market, but their shortcuts were never added to the folder. Now, when an app is installed or an optional app is added, its shortcut is added to its respective default desktop folder (Games, Tools, Office, Media, Switch Tools); if the folder does not exist, it is not recreated. Built-in apps are placed according to `defaultGroups()` lists, and package-installed apps according to the app.json `category` field (`switch` → Switch Tools, `games` → Games, `utilities` → Tools, `productivity` → Office, `media` → Media). A second shortcut in a folder is not created for an app that already has a shortcut on the desktop.
- When an app is uninstalled or an optional app is removed, the system-created shortcut is also removed from the folder; it is restored when re-added.
- A shortcut deleted by the user does not return: deleted shortcuts are kept in the `desktop.linksRemoved` setting (folder type → app IDs), and each folder's known apps are stored in `desktop.folderApps`.
- On previously set up desktops, shortcuts for tools that are installed but missing from the folder are added once at startup (`desktop.folderSyncV1`).
- Multiple shortcuts pointing to the same app within the same folder (e.g., "Cheat Manager" and "Hile Yöneticisi", both `cheats`) are deduplicated to one; the remaining shortcut takes the name in the current language. User-renamed copies are preserved, and shortcuts with `arg` are untouched.
- Folders created during installation previously remained in the installation language (English "Office, Tools, Games, Media, Switch Tools" in a Japanese UI; Turkish folders in an English UI on an old SD card). Now, when the UI language changes and once at startup, system-created folders (identified not by their names, but by the `.nxvfolder` marker and icon) take their names in the new language.
- `.nxvfolder` now also stores the system-assigned name (`"sysName"`); written when the system creates or renames a folder. Regardless of where the user renames the folder (Desktop, Files, Terminal, FTP), since the name no longer matches `sysName`, the flag is considered cleared and the folder keeps the user-given name. For pre-1.0.0 markers lacking a name, if the folder name is a default name in one of the 8 supported languages, it is considered a system name (new `i18n::translations()`).
- System shortcuts on the desktop and in these folders (`.nxvlink`, `{"app": id}` only) also take the app's name in the new language; they also store `"sysName"`, leaving user-renamed ones unchanged. Desktop icons preserve their grid positions (`desktop.layout`) when renamed.
- Name collisions are safe: a user file or folder is never overwritten. If a system folder of the same type exists under the target name, contents are moved there (system shortcuts to the same app are dropped, everything else retains its name or takes an available name) and the emptied folder is deleted; if something else exists, the folder retains its old name.
- The "Folders" section of the user guide (en + tr) explains this behavior.

### Final touches (8)

- Studio autocomplete now recognizes the `nexvyn.game` engine: `game.` and submodules like `game.ui.`, `game.input.`, `game.tween.`, `game.save.`, `game.particles.`, `game.path.` show all documented calls with short signatures and return values (including `game.flash`, `game.chance`, `game.weighted`, `game.watch`, scene transitions, key bindings, dialog boxes, save slots).
- Typing a colon after variables such as `kamera:`, `cam:`, `harita:`, `dunya:`, `isiklar:`, `kayit:` in Studio suggests object methods (`cam:zoomTo`, `map:path`, `lights:add`, `save:stamp` ...).
- Presentations: new slide shortcut is now Ctrl+Shift+N; the old Ctrl+M never worked because it minimized the window. It appears in the Insert > New Slide menu and in the slide list right-click menu.
- Studio: Ctrl+W now closes the active tab instead of the entire window, just like in Files (as stated in the menu).
- Ctrl+/ shortcut list opens everywhere; it is deferred only in Code Editor and Studio, which use this key combination for commenting lines.
- The shortcut list notes that Ctrl+Shift+N creates a new folder on the Desktop and in Files.
- When exiting or restarting Nexvyn OS, names of windows with unsaved work are listed: Save All (each app prompts its own save dialog), Review (brings the relevant window to the front), and Cancel.
- Clean compilation without warnings: warnings in the text editor auto-indent condition, Spreadsheet formula engine, and password vault have been resolved without altering behavior.

### Browser: fast launch, modern CSS, and motion (26)

- Browser now opens instantly: window appears without waiting; history, bookmarks, reading list, session, and cookies are read in the background, opening when the first tab is ready
- Password vault key is derived in the background at launch (does not freeze startup or the shell)
- Large cookie files load much faster (duplicate checking via hash set)
- JavaScript prelude is compiled in the background at startup; the first scripted page does not wait
- Large scripts (8 KB and above) are compiled to bytecode in the background without UI freezes during page parsing; identical bundles are served from a 12 MB cache
- Pages request metrics only for characters present in the text; exact layout is computed in a short time instead of seconds
- Window maintains full frame rate during page loading and animations, returning to idle frame rate when done
- Initial paint waits at most 2 seconds for scripts; images use a single connection while stylesheets and scripts load
- History file is written in batches and in the background; no stutter during page transitions
- DOM clones on scripted pages do not carry script sources; reflows are throttled based on cloning cost
- Startup timeline in the log (onStart, data, cookies, password vault, first page) with metrics in the console
- CSS `transform`: translate, scale, rotate, skew, matrix (X / Y / 3d forms), `transform-origin`, `calc()` with % and px
- Rotated / scaled elements are drawn sharply from a cached texture; clicks and form elements follow the transform
- CSS `transition`: for opacity, transform, colors, background, border color, width / height, and top / left / right / bottom; ease, linear, cubic-bezier, steps, and delay
- CSS `@keyframes` animations: duration, delay, repeat count (infinite), direction, fill-mode, play-state
- transitionrun / transitionstart / transitionend and animationstart / animationiteration / animationend events reach scripts
- `Element.animate()` (finished, cancel, pause, play, reverse, finish, onfinish)
- When Reduce Motion is enabled, sites see `prefers-reduced-motion: reduce` (CSS and matchMedia)
- True `opacity`, `box-shadow`, `linear-gradient` / `radial-gradient` / repeating gradients
- `overflow: hidden` clipping, `position: relative` offsets, `position: sticky` (sticky headers), and `z-index` ordering
- Grid: `grid-template-rows`, `grid-template-areas`, `grid-area`, row spanning (`grid-row: span n`), and line placement
- Flexbox: `order`, `align-content` / `place-content` on wrapped lines
- `@supports` conditions are actually evaluated (fallback styles are used for unsupported properties)
- `requestAnimationFrame` runs at 60 Hz; `getComputedStyle` returns transform (including animated matrix), opacity, z-index, transition, and animation values
- Real `IntersectionObserver` (thresholds, rootMargin; checked on layout, scroll, and resize changes): lazy-loaded images and "appear on scroll" contents work

### Japanese, Chinese, and Korean (CJK) (25)

- 日本語 (ja), 简体中文 (zh), and 한국어 (ko) are available in the language list (Settings > Language & Region, setup wizard); missing text appears in English
- If the console language is Japanese, Chinese (zh-Hans / zh-CN), or Korean, Nexvyn OS boots into that language on first launch
- The secondary name in the language list is now displayed in the selected UI language ("日本語 · Japanese"); language names added for en, tr, de, fr, and es
- Japanese, Chinese, and Korean characters are rendered everywhere (file names, web pages, chat, notes): the console's native shared fonts (pl:u) are used at runtime, no fonts were added to the NRO
- Han characters are rendered using the regional variant of the UI language (ja → Japanese, zh → Simplified Chinese, ko → Korean font), or the console language's variant if the UI is not CJK; updates immediately when the language is changed
- Fallback glyphs are aligned to the Latin baseline; button symbols (extended symbol font) also appear in text
- If shared fonts are missing (an emulator without firmware fonts), a Noto Sans CJK font pack in `sdmc:/NexvynOS/System/Fonts/` (NotoSansCJK-Regular.ttc or NotoSansJP / SC / KR / TC) is used; streamed from the card without loading the file into memory
- Settings > Language & Region: "CJK Font" row shows the source (console font / font pack / not found); note explaining what to do if not found
- Line breaking: CJK text breaks between any two characters; does not break before closing punctuation (、。」）, small kana, ー) or after opening punctuation (「（) (kinsoku); words are not split in Korean UI
- Web pages break CJK text using the same rules, Hangul anywhere like CSS; tables with CJK text no longer expand unnecessarily
- Double-tap / long-press and "Select" in text fields select CJK words; the text editor's word count counts each ideogram as one word
- On-screen keyboard: Korean 2-set layout; jamos compose into syllables while typing (ㅎ ㅏ ㄴ → 한), Shift provides tense consonants, Backspace undoes the last jamo
- On-screen keyboard: Japanese romaji layout; romaji converts to hiragana (nihongo → にほんご), katakana via Shift / caps lock, 、。「」ー keys
- On-screen keyboard: in Japanese, Chinese, or Korean UI (or layout), an IME key opens the system keyboard with the proper keyboard type (Korean, Simplified Chinese pinyin, Japanese kana-kanji); the result is entered into the focused field
- System keyboard can now type CJK everywhere (keyboard menu, "system keyboard" input mode); previously only opened QWERTY
- "System keyboard" option in the text editing callout in CJK UI
- If the system keyboard cannot be opened (applet mode), a notification explaining the reason and solution appears (once per session); canceling does not show a notification
- Globe key switches between the UI language's layouts (Korean UI: English ↔ Korean; Turkish: Türkçe Q ↔ English); Korean and Japanese layouts in the keyboard menu
- Settings > Keyboard and setup wizard offer Korean / Japanese on-screen keyboard layouts; defaults to that layout in Korean or Japanese UI
- In Korean / Japanese layouts, the word suggestion bar only shows clipboard history (no word list for these languages)
- 12-hour clock localized by language: "午後9:05", "오후 9:05", "9:05 PM"; calendar, clock, reminders, and weather time labels as well
- App Store: name, subtitle, description, and changelog in the catalog are displayed localized via `ja`, `zh` / `zh-Hans`, `ko` / `ko-KR` keys, falling back to English
- Developer: `lang_check` reports ja / zh / ko packages with percentages, treats unknown named placeholders and missing `_meta.json` as errors
- Developer: `catalog_check.py` counts CJK characters as two against the 45-character subtitle limit

### CPython (python3) runtime (20)

- New runtime: `"runtime": "python3"` in `app.json` runs the app with CPython 3.12.16; `"python"` (pocketpy) and standalone `.py` main files remain as before
- Full language support: generator expressions, `try`/`finally`, `nonlocal`, `async`/`await`, `match`, dataclasses, and everything missing in pocketpy
- Standard library: ~290 modules as `.pyc` inside `romfs:/System/Python3/lib.zip` (~2.2 MB); C modules `math`, `_json`, `_datetime`, `_struct`, `array`, `select`, `_socket`, `_random`, `_pickle`, `_csv`, `zlib`, `binascii`, hashes (`md5`, `sha1`, `sha2`, `sha3`, `blake2`), and core modules are embedded into the NRO
- SDK as `nexvyn` module: `from nexvyn import gfx, ui, fs`; modules are also available as builtins for pocketpy compatibility, SDK's `sys` functions are in Python's `sys` module, `json.encode` / `json.decode` added to standard `json`
- SDK functions also accept optional arguments by keyword (`gfx.text("Merhaba", 20, 20, size=18)`); invalid names raise `TypeError`
- Records (event, date, network response) are `dict`s whose keys can also be read as attributes (`e.type`, `e["type"]`); g3d meshes are `Mesh` objects
- `open()` and `os` work with the same permissions as `fs.*`: bundle and data directory (`fs.path(...)`) are unrestricted, other paths require `"files"` permission; raw `socket` requires `"network"` (audit hook)
- To protect the shared process, `os.system`, `exec`, `fork`, `kill`, `os.chdir`, environment variables, and threads are blocked for applications
- Each window runs in its own CPython subinterpreter: apps do not share modules or globals; up to 4 python3 apps concurrently (the 5th displays an error explaining why)
- Limits as in other runtimes: 3 seconds per callback (`TimeoutError`, halts even if caught) and 64 MB per window (`MemoryError`); `sys.memory()` shows usage
- Errors appear on the crash screen with full tracebacks, file names truncated relative to the bundle (`File "main.py", line 12, in draw`); `print` and `sys.stderr` go to the app log
- `sys.exit()` / `exit()` closes the window; `input()` returns an empty string; `sys.platform` `"switch"`
- In applet (album) mode, python3 apps do not open due to insufficient memory; the message explains how to launch with full memory access
- New sample app "Hello Python 3" (`hellopy3`): interpreter info, dice chart using `statistics` + `collections.Counter`, note saving to file with `open()`
- `py_check.py` detects python3 bundles: compiles using Python 3.12 on the PC instead of pocketpy rules, provides mock SDK as `import nexvyn`, uses a temporary data directory for `open()`; `--cpython` enforces it on every bundle
- New runtime name "Python 3 (CPython)" in the installation screen and package info (in 5 languages)
- NRO grows by ~7.8 MB (~5.6 MB code/data + 2.2 MB standard library); `unicodedata` (1.1 MB) intentionally excluded
- Documentation: `sdk/SDK.*.md` section 12 "CPython", `docs/PY_APPS.*.md` "CPython (python3)", `THIRD_PARTY_NOTICES.md` (PSF-2.0), `docs/DEGERLENDIRME.md` C2, `docs/DIL_DESTEGI.*.md`
- Items to verify on console: initial boot, subinterpreter open/close, watchdog interrupting infinite loops, memory accounting, launch time, and memory per window

### New release repository layout, font packages, and verified publishing (22)

- App Store: Catalog is read from `Store/catalog.json` in the release repository; if this URL returns 404, legacy `AppStore/catalog.json` and `store/catalog.json` are tried in order
- Homebrew packages: Package catalog is read from `Store/packages.json`; if 404 is returned, `AppStore/packages.json` and `store/packages.json` are tried
- Studio: "Samples" list is read from `SDK/samples.json`; falls back to legacy `DevStore/samples.json` if absent
- App Store: New "Fonts" category; `"kind": "font"` entries download `.nxvfont` font packages, verify with SHA-256, and install under `sdmc:/NexvynOS/System/Fonts/User/<id>/`
- App Store: For installed font packages, button changes to "Installed" and opens the Fonts app focused on that font; detail page includes "Uninstall"
- Font packages: Package can only contain fonts, `font.json`, license, and readme; size limits and `manifest.sha256` are verified before installation
- Fonts: Font packages installed from the App Store are listed in the "User" collection, and the list refreshes automatically upon install or uninstall
- Text Editor: Installed font families are listed in the font menu after Sans and Mono; selection is saved as a preference
- Text: An installed CJK font pack (Noto Sans JP / KR / SC) renders Japanese, Korean, and Chinese characters when console shared fonts are absent; fallback list is rebuilt when a package is installed or removed
- App Store: "Publish Your App" in sidebar, developer shelf in Discover, and Store menu; opened page explains the fork → `Store/...` → checks → pull request → maintainer review steps
- App Store: "Publishing Guide" button on the publish page opens `SDK/Publishing` in Browser, "Open Studio" shows Studio's publishing steps with the active project; page can also be launched via `os::launch("appstore", "publish")`
- App Store: New "About App Store" page: catalog and SHA-256 verification, "Reviewed by Nexvyn OS" note (everything in the store is reviewed prior to publishing), report path, and anonymous metrics
- App Store: Information table on the detail page expanded to three rows: added license, initial release date, and a "View on GitHub" link to source code; fonts show styles instead of "Requires"
- App Store: "Version History" on detail page: `history` list from the catalog (version and date, newest first), falling back to current version and date
- App Store: "Report This App" on every detail page: opens the release repository's report form in Browser pre-filled with the app ID
- Studio: Publishing steps point to `Store/Apps/<kategori>/` and `Store/Games/<tür>/` folders and describe maintainer review
- Website: Store page reads catalog from `Store/catalog.json` and displays the Fonts category; Developers page describes the new repository layout and verified publishing workflow
- Tools: `store_shots.py` discovers items under `Store/**` and `SDK/Samples` (including built-in app pages in category folders); legacy layouts work as fallback
- Tools: `catalog_check.py` checks `"kind": "font"`, `"fonts"` category, `styles`, `license`, `source`, and `history` fields
- Documentation: `NXVAPP_FORMAT` covers font packages (`.nxvfont`, `font.json`) in a new section 10; developer guide and package format show the new catalog URL and verified publishing

### Start menu and taskbar layout (27)

- Start menu: Category tabs at the top: All, Pinned, and every category with applications (Productivity, Tools, Media, Internet, Developer, System, Switch Tools, Games...)
- Start menu: All tab shows pinned apps in two rows; for more, the "N more" button switches to the Pinned tab
- Start menu: "Recommended" section below pinned items: recent apps on the left, recent files on the right
- Start menu: "Suggestions for you" section shows apps added from App Market that have not been opened yet ("New from App Market") and frequently opened apps ("Opened N times")
- Start menu: A category tab displays the apps in that category in an A–Z grid
- Start menu: Search field filters apps in the selected tab as you type (case/diacritic-insensitive for Turkish letters, frequent items prioritized slightly); matching recent files also appear on the All tab
- Start menu: At the end of search results, "Search files and settings" row continues search in Quick Search, the last row searches the web; Enter opens the first result
- Start menu: Added side panel toggled by a button next to the search field
- Start menu: "All apps" in the side panel is an A–Z list; tapping a letter header opens a letter grid and jumps to the selected letter
- Start menu: "Details" tab in the side panel shows the app or file under the cursor with its large icon, category, version, description, and window count if running
- Start menu: Details and right-click menu include Open, Pin to Start / Unpin from Start, Move to Top, Pin to Taskbar, Add to Desktop, Show in Files, App Info, and Uninstall for installed apps
- Start menu: For files: Open, Show in Files (opens with file selected), and Add to Desktop; details show size, modified date/time, and folder
- Start menu: "App Info" shows version, developer, category, ID, location, and permissions; apps from App Market also have an "App Market Page" button
- Start menu: In the bottom bar, user name and picture opens Users & Accounts; on the right are Files, Settings, and Power (Lock Screen, Sleep, Restart Console, Shut Down Console, Restart Nexvyn OS, Exit Nexvyn OS) buttons
- Start menu: With a controller, D-pad navigates between items, L / R switches tabs, A opens, X opens menu, B closes the letter grid first then the menu; when opened with a controller, focus goes to the first pinned app
- Start menu: When using a controller, L and R hints appear at both ends of the tab row
- Start menu: Typing on the keyboard always goes to search; Down or Tab moves from the search field to the first item, arrows and Tab navigate, Enter opens, Ctrl+Tab switches tabs
- Start menu: Tab switching is a brief slide and fade, selected tab highlight slides smoothly, side panel opens softly; when "Reduce motion" is on, everything happens instantly
- Start menu: Fits at 1280×720 handheld mode at 125% UI scale (approx. 1024×576) and on TV; on narrow screens, the side panel starts closed and opens as a sliding sheet over the main area
- Settings > Appearance: Added "Show recommended in Start", "Show recent files in Start", and "Open Start with side panel expanded" toggles to taskbar layout
- Taskbar: New "Taskbar size" setting (Small, Medium, Large); default Medium, with a taller bar and larger icons than before
- Taskbar: Running apps have a distinct short line underneath, focused apps have an elevated background and a wide accent-colored line
- Taskbar: Icon scales down slightly when pressed, bounces once on click (does not bounce when "Reduce motion" is on)
- Taskbar: Wi-Fi, volume, and battery icons alongside the clock in the system area share the same size and spacing, scaling with the bar size
- Taskbar: If there are unread notifications, the count appears to the left of the clock in an accent-colored badge
- Taskbar: The "Show desktop" strip on the right edge is slightly widened and highlights on hover
- User Guide: Taskbar layout section updated with the new Start menu, controller / keyboard usage, and new settings

### Text-to-Speech (TTS) and Screen Reader (23)

- Text-to-speech engine: eSpeak NG added to NRO as a static library; includes English, Turkish, German, French, Spanish, Japanese, and Korean voices (voice data 1,1 MB, no internet required)
- Speech never blocks the UI: synthesis runs on a separate worker thread, audio mixes with other sounds in the system mixer and follows the master volume
- Settings > Accessibility > Screen Reader: toggle on/off (default off), voice language (default UI language), speech rate, pitch, speech volume, and "Test voice" button
- Screen Reader reads the focused control: when the focus ring is moved via D-pad, Tab on the keyboard, or when hovering over a control briefly with touch or mouse
- Controls are read with their type and state: button, link, toggle (on/off), checkbox (checked/unchecked), radio button, slider (with value), dropdown menu (with selected value), tab, number spinner, color picker, text field (with content)
- When a control's state changes while focused (toggle flipped, slider moved, selection changed), only the new state is read
- Unnamed controls (icon-only, custom-drawn rows, toggles in setting rows) are labeled using text inside or adjacent to them; thus all built-in apps are read out automatically
- Contents of password fields are never read: only the character count is spoken, each character typed on the on-screen keyboard is read as "bullet"
- When the window changes, its title and the app name are read
- Alerts and dialog boxes are read with their title, text, and buttons; subsequent focus does not interrupt this announcement and is read afterwards
- Notification banners are read with app name, title, and text ("Read notifications" setting)
- Menu items are read with their position in the menu ("3 of 12"), whether checked, has a submenu, or disabled
- Dock items are read with their order, running status, and unread notification counts
- App Launcher, Start menu, Control Center, and Quick Search contents are read; in Quick Search, the selected result section and index via arrow keys are read
- On the on-screen keyboard, the focused key and typed characters are read (special keys like space, backspace, Enter, caps, keyboard language by name)
- Rows in the open/save file dialog are read with their position in the list
- "Read hints": speaks which controller button to use after a control ("Press A to activate")
- If "Read under pointer" is turned off, it stays silent during touch and mouse navigation, continuing to read D-pad and keyboard focus
- Quick toggle: triple-press the selected controller button quickly (default L3; R3, +, − or off selectable), works even when a game captures the controller
- Screen Reader tile in Control Center: tap to toggle on/off, long press to open its settings
- New option for Accessibility shortcut (Ctrl+Alt+F5): Screen Reader
- SDK 1.6: `sys.speak(text[, lang])` and `sys.stopSpeaking()` in Lua, JavaScript, Python, Squirrel, C (`sys_speak`, `sys_stopSpeaking`), and Java (`Sys.speak`, `Sys.stopSpeaking`); no permissions required, available in Studio autocompletion and SDK documentation
- Screen Reader and all its strings in English, Turkish, German, French, and Spanish
