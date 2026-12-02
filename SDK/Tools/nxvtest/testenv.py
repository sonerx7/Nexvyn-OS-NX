#!/usr/bin/env python3
r"""Nexvyn test environment: ONE folder that holds every emulator, SD card and test artifact.

Nothing a test needs or leaves behind lives outside it, so cleaning up is one command and no stray copies of
ISOs, profiles or SD cards pile up on the PC. Python 3.9+, standard library only (shipped in the public SDK).

  python tools/testenv.py status                  where it is, what is installed, how big it is
  python tools/testenv.py slots                   the parallel emulator slots (who holds which, what runs)
  python tools/testenv.py nro [--update] [--yes]  the NexvynOS.nro under test: is it the latest release? fetch it
  python tools/testenv.py shots [RUN]             the key screenshots of a run, to look at and describe
  python tools/testenv.py setup [--yes] [...]     create it (asks first; --yes is the user's consent)
  python tools/testenv.py reset-sd [--flavor F]   empty the test SD card of one emulator
  python tools/testenv.py clean [--keep-runs N]   remove temp files, logs, old runs and old NROs
  python tools/testenv.py stage SRC SD_REL        put a big input (ISO, ROM) on the test SD without a second copy
  python tools/testenv.py pack [--out DIR]        zip the emulators (no keys, firmware, logs) for the public release

Layout (the folder is <project>/_test_env, or NEXVYN_TEST_ENV; a git worktree uses its main checkout's folder):

  _test_env/.nexvyn_test_env     marker; the tool only deletes below a folder that has it
  _test_env/emulator/            flavor "standard": the standard emulator, portable (data in emulator/portable)
  _test_env/emulator-vulkan/     flavor "vulkan": the Vulkan-compatible build, portable the same way
  _test_env/slots/<flavor>-<n>/  one emulator per running job: the files are hard links of the flavor folder (no extra
                                 disk), its own portable data and SD card. Jobs run side by side without collisions;
                                 every emulator starts minimized (click its taskbar button to watch it)
  _test_env/inputs/              big inputs, one copy each (staged onto the SD as hard links)
  _test_env/nro/                 the current NexvynOS.nro only
  _test_env/runs/                evidence of the latest runs (old ones are pruned)
  _test_env/tmp/                 temp files and the emulator lock

The NexvynOS.nro under test must be the latest release (the OS repo: the current build of its source). `nro --check`
says so; the launch helpers refuse an older one unless the test is about updating from it.

Keys and firmware are never shipped: setup copies them from an emulator data folder you name (--data-from), once,
into each emulator's portable folder.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import atexit
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
MARKER = ".nexvyn_test_env"
DIRNAME = "_test_env"
FLAVORS = {"standard": "emulator", "vulkan": "emulator-vulkan"}
DEFAULT_FLAVOR = "standard"
MANIFEST = os.path.join(HERE, "testenv_manifest.json")
# Config.json changes for a test emulator: no log files (they grew to 3 GB), no update checks, no prompts
CONFIG_PATCH = {"enable_file_log": False, "check_updates_on_start": False, "show_confirm_exit": False,
                "enable_discord_integration": False, "game_dirs": [], "autoload_dirs": [], "start_fullscreen": False}
LOG_DIRS = ("Logs", os.path.join("portable", "Logs"))


class Fail(Exception):
    """A problem the user can act on (message printed, exit code 2)."""


# ------------------------------------------------------------------ locating the folder

def _git_main_checkout(start):
    r = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=start,
                       capture_output=True, text=True)
    if r.returncode == 0 and r.stdout.strip():
        common = os.path.normpath(r.stdout.strip())
        if os.path.basename(common) == ".git":
            return os.path.dirname(common)
    return None


def find_root(start=None):
    """The test env folder: NEXVYN_TEST_ENV, else <start>/_test_env, else the main checkout's. Not created."""
    env = os.environ.get("NEXVYN_TEST_ENV")
    if env:
        return os.path.abspath(env)
    start = os.path.abspath(start or os.getcwd())
    for base in (start, _git_main_checkout(start)):
        if base and os.path.isfile(os.path.join(base, DIRNAME, MARKER)):
            return os.path.join(base, DIRNAME)
    return os.path.join(start, DIRNAME)


def flavor_dir(root, flavor):
    if flavor not in FLAVORS:
        raise Fail("unknown flavor %r (use %s)" % (flavor, ", ".join(FLAVORS)))
    return os.path.join(root, FLAVORS[flavor])


def env_flavor():
    """The emulator flavor a script uses: NEXVYN_TEST_FLAVOR (standard or vulkan), default standard."""
    f = (os.environ.get("NEXVYN_TEST_FLAVOR") or os.environ.get("NEXVYN_RYU_FLAVOR") or DEFAULT_FLAVOR).strip().lower()
    return f if f in FLAVORS else DEFAULT_FLAVOR


def find_exe(folder):
    """The emulator program of a folder: its only .exe (a pack carries exactly one)."""
    try:
        names = sorted(n for n in os.listdir(folder) if n.lower().endswith(".exe"))
    except OSError:
        names = []
    return os.path.join(folder, names[0] if names else "emulator.exe")


def exe(root, flavor=DEFAULT_FLAVOR):
    return find_exe(flavor_dir(root, flavor))


def data_dir(root, flavor=DEFAULT_FLAVOR):
    return os.path.join(flavor_dir(root, flavor), "portable")


def sd_card(root, flavor=DEFAULT_FLAVOR):
    return os.path.join(data_dir(root, flavor), "sdcard")


def lock_path(root):
    return os.path.join(root, "tmp", "emulator.lock")


def inside(root, path):
    """True when path is below root (after resolving links): the only place this tool deletes."""
    r = os.path.normcase(os.path.realpath(root))
    p = os.path.normcase(os.path.realpath(path))
    return p.startswith(r + os.sep)


def _safe_rmtree(root, path):
    if not os.path.isfile(os.path.join(root, MARKER)):
        raise Fail("refusing to delete: %s is not a test env (no %s)" % (root, MARKER))
    if not inside(root, path):
        raise Fail("refusing to delete outside the test env: %s" % path)
    if os.path.isdir(path):
        def onerror(func, p, _e):
            try:
                os.chmod(p, 0o700)
                func(p)
            except OSError:
                pass
        shutil.rmtree(path, onerror=onerror)


def tree_size(path):
    total = 0
    for base, _d, files in os.walk(path):
        for n in files:
            try:
                total += os.lstat(os.path.join(base, n)).st_size
            except OSError:
                pass
    return total


# ------------------------------------------------------------------ processes (only this env's emulators)

def _emulator_processes():
    if os.name != "nt":
        return []
    ps = "Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath } | ForEach-Object { \"$($_.ProcessId)|$($_.ExecutablePath)\" }"
    out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True,
                         errors="replace").stdout
    rows = []
    for line in out.splitlines():
        pid, _, path = line.partition("|")
        if pid.strip().isdigit() and path.strip():
            rows.append((int(pid), os.path.normcase(os.path.abspath(path))))
    return rows


def _bases(root, flavor=None, slot=None):
    """Folders whose emulator program belongs to the asked emulators: a slot, a flavor (its folder and its slots), or all."""
    if slot:
        return [os.path.normcase(slot_dir(root, slot)) + os.sep]
    out = []
    for f in [flavor] if flavor else list(FLAVORS):
        out.append(os.path.normcase(flavor_dir(root, f)) + os.sep)
        out.append(os.path.normcase(os.path.join(slots_dir(root), f + "-")))
    return out


def running(root, flavor=None, slot=None):
    """True while an emulator of THIS test env runs (other copies on the PC are never counted or stopped)."""
    bases = _bases(root, flavor, slot)
    return any(p.startswith(b) for _pid, p in _emulator_processes() for b in bases)


def stop_all(root, flavor=None, slot=None):
    """Stops the emulators of this test env (of one slot or flavor when given); never another copy on the PC."""
    bases = _bases(root, flavor, slot)
    for pid, path in _emulator_processes():
        if any(path.startswith(b) for b in bases):
            subprocess.run(["taskkill", "/F", "/PID", str(pid), "/T"], capture_output=True)


def _minimize_windows(pids):
    """Minimize, without activating, every visible window of these processes that is not minimized yet."""
    import ctypes
    from ctypes import wintypes
    user32 = ctypes.windll.user32
    proc_type = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    hit = []

    def visit(hwnd, _lparam):
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in pids and user32.IsWindowVisible(hwnd) and not user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, 7)  # SW_SHOWMINNOACTIVE
            hit.append(hwnd)
        return True

    user32.EnumWindows(proc_type(visit), 0)
    return len(hit)


def keep_minimized(proc, seconds=90):
    """While an emulator starts, keep its windows minimized: the first window of a build may open normally even when the
    process was started minimized. Runs in a background thread; click the taskbar button to watch the emulator."""
    if os.name != "nt":
        return

    def run():
        end = time.time() + seconds
        while time.time() < end and proc.poll() is None:
            try:
                _minimize_windows({proc.pid})
            except Exception:
                return
            time.sleep(0.5)

    threading.Thread(target=run, daemon=True).start()


def slot_nro(exe_path, nro):
    """The NRO path to start in a slot. The emulator keeps its NRO open and locked while it runs, so two jobs may not
    start the same file: each slot gets its own copy (inside the slot, removed with it). Outside a slot: unchanged."""
    folder = os.path.dirname(os.path.abspath(exe_path))
    if os.path.basename(os.path.dirname(folder)) != "slots":
        return nro
    os.makedirs(os.path.join(folder, "nro"), exist_ok=True)
    dest = os.path.join(folder, "nro", os.path.basename(nro))
    if not os.path.isfile(dest) or os.path.getsize(dest) != os.path.getsize(nro) or \
            abs(os.path.getmtime(dest) - os.path.getmtime(nro)) > 2:
        shutil.copy2(nro, dest)
    return dest


def launch_minimized(exe_path, args=(), **kw):
    """Start an emulator minimized and without taking the focus: click its taskbar button to watch it."""
    si = None
    if os.name == "nt":
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        si.wShowWindow = 7  # SW_SHOWMINNOACTIVE
    args = [slot_nro(exe_path, a) if str(a).lower().endswith(".nro") and os.path.isfile(str(a)) else a for a in args]
    proc = subprocess.Popen([exe_path] + list(args), startupinfo=si, **kw)
    keep_minimized(proc)
    return proc


# ------------------------------------------------------------------ slots: parallel emulators without collisions

MAX_SLOTS = max(1, int(os.environ.get("NEXVYN_TEST_SLOTS", "3")))
LOCK_MAX_AGE = 12 * 3600  # a slot lock older than this is stale even if its pid exists (pid reuse)
BIG_FILE = 1 << 20        # files from this size are hard-linked into a slot, smaller ones are copied


def slots_dir(root):
    return os.path.join(root, "slots")


def slot_dir(root, name):
    return os.path.join(slots_dir(root), name)


def slot_exe(root, name):
    return find_exe(slot_dir(root, name))


def slot_data(root, name):
    return os.path.join(slot_dir(root, name), "portable")


def slot_sd(root, name):
    return os.path.join(slot_data(root, name), "sdcard")


def slot_lock(root, name):
    return os.path.join(root, "tmp", "slot-%s.lock" % name)


def emulator_lock(root, name):
    """The emulator lock file of a slot. Only the job that holds the slot may use it."""
    return os.path.join(root, "tmp", "emulator-%s.lock" % name)


def _pid_alive(pid):
    if os.name != "nt":
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    import ctypes
    k32 = ctypes.windll.kernel32
    handle = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return False
    code = ctypes.c_ulong()
    ok = k32.GetExitCodeProcess(handle, ctypes.byref(code))
    k32.CloseHandle(handle)
    return bool(ok) and code.value == 259  # STILL_ACTIVE


def _read_lock(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def slot_locked(root, name):
    """True while a live process holds the slot."""
    info = _read_lock(slot_lock(root, name))
    return bool(info) and _pid_alive(int(info.get("pid", 0))) and time.time() - info.get("time", 0) < LOCK_MAX_AGE


def _link_tree(src, dst, skip=()):
    """Mirror src into dst: big files as hard links (no extra disk), small ones copied (the emulator may rewrite them)."""
    for base, dirs, files in os.walk(src):
        rel = os.path.relpath(base, src)
        if rel == ".":
            dirs[:] = [d for d in dirs if d not in skip]
        out = dst if rel == "." else os.path.join(dst, rel)
        os.makedirs(out, exist_ok=True)
        for n in files:
            s_, d_ = os.path.join(base, n), os.path.join(out, n)
            if os.path.lexists(d_):
                continue
            if os.path.getsize(s_) >= BIG_FILE:
                try:
                    os.link(s_, d_)
                    continue
                except OSError:
                    pass
            shutil.copy2(s_, d_)


def ensure_slot(root, flavor, number):
    """Create (or rebuild when the flavor was reinstalled) the slot folder; returns its name."""
    name = "%s-%d" % (flavor, number)
    template, d = flavor_dir(root, flavor), slot_dir(root, name)
    tpl_exe = find_exe(template)
    sig = "%d-%d" % (os.path.getsize(tpl_exe), int(os.path.getmtime(tpl_exe)))
    mark = os.path.join(d, ".slot")
    cur = _read_lock(mark)
    if cur and cur.get("sig") == sig and os.path.isfile(find_exe(d)):
        return name
    if os.path.isdir(d):
        _safe_rmtree(root, d)
    _link_tree(template, d, skip=("portable", "Logs"))
    src_data, data = os.path.join(template, "portable"), slot_data(root, name)
    for sub_ in ("system", os.path.join("bis", "system", "Contents")):
        if os.path.isdir(os.path.join(src_data, sub_)):
            _link_tree(os.path.join(src_data, sub_), os.path.join(data, sub_))
    cfg = os.path.join(src_data, "Config.json")
    os.makedirs(os.path.join(data, "sdcard"), exist_ok=True)
    if os.path.isfile(cfg):
        shutil.copy2(cfg, os.path.join(data, "Config.json"))
    with open(mark, "w", encoding="utf-8") as f:
        json.dump({"sig": sig, "flavor": flavor, "number": number}, f)
    return name


def release_slot(root, name):
    path = slot_lock(root, name)
    info = _read_lock(path)
    if info and info.get("pid") == os.getpid():
        try:
            os.remove(path)
        except OSError:
            pass


def acquire_slot(root, flavor=DEFAULT_FLAVOR, wait=0):
    """Take a free emulator slot for this process (and its children, through NEXVYN_TEST_SLOT). Returns (name, number).
    Jobs that run at the same time get different slots: their emulators, SD cards and locks never collide."""
    inherited, owner = os.environ.get("NEXVYN_TEST_SLOT", ""), os.environ.get("NEXVYN_TEST_SLOT_PID", "")
    if inherited.startswith(flavor + "-") and owner.isdigit() and _pid_alive(int(owner)):
        ensure_slot(root, flavor, int(inherited.rsplit("-", 1)[1]))
        return inherited, int(inherited.rsplit("-", 1)[1])
    os.makedirs(os.path.join(root, "tmp"), exist_ok=True)
    deadline = time.time() + wait
    while True:
        for n in range(1, MAX_SLOTS + 1):
            name, path = "%s-%d" % (flavor, n), slot_lock(root, "%s-%d" % (flavor, n))
            if os.path.exists(path) and not slot_locked(root, name):
                try:
                    os.remove(path)  # stale: its process is gone
                except OSError:
                    continue
            try:
                fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            except OSError:
                continue
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump({"pid": os.getpid(), "time": time.time(), "cmd": " ".join(sys.argv)[:200]}, f)
            if running(root, slot=name):  # an orphan emulator of that slot still runs: leave it alone
                release_slot(root, name)
                continue
            try:
                ensure_slot(root, flavor, n)
                if os.path.exists(emulator_lock(root, name)):  # left behind by a job that was killed: the slot is ours
                    os.remove(emulator_lock(root, name))
            except Exception:
                release_slot(root, name)
                raise
            os.environ["NEXVYN_TEST_SLOT"] = name
            os.environ["NEXVYN_TEST_SLOT_PID"] = str(os.getpid())
            atexit.register(release_slot, root, name)
            return name, n
        if time.time() >= deadline:
            raise Fail("all %d test slots (%s) are busy: wait for a job to finish (testenv.py slots)" % (MAX_SLOTS, flavor))
        time.sleep(5)


def cmd_slots(a):
    root = find_root(a.project)
    sl = slots_dir(root)
    names = sorted(os.listdir(sl)) if os.path.isdir(sl) else []
    print("slots: %s (up to %d per flavor)" % (sl, MAX_SLOTS))
    for name in names:
        info = _read_lock(slot_lock(root, name)) or {}
        held = slot_locked(root, name)
        print("  %-12s %-7s emulator %-7s %s" % (name, "HELD" if held else "free",
                                                "running" if running(root, slot=name) else "closed",
                                                (info.get("cmd", "") if held else "")[:80]))
    if not names:
        print("  none yet (a slot is created when a job asks for an emulator)")


# ------------------------------------------------------------------ the NexvynOS.nro under test

RELEASE_API = "https://api.github.com/repos/sonerx7/Nexvyn-OS-NX/releases/latest"


def nro_version(path):
    """The version the NRO reports in its NACP (the Homebrew Menu shows the same)."""
    with open(path, "rb") as f:
        head = f.read(0x20)
        if len(head) < 0x20 or head[0x10:0x14] != b"NRO0":
            raise Fail("not an NRO: %s" % path)
        size = struct.unpack_from("<I", head, 0x18)[0]
        f.seek(size)
        aset = f.read(0x38)
        if aset[:4] != b"ASET":
            return ""
        off, length = struct.unpack_from("<QQ", aset, 0x18)
        if length < 0x3070:
            return ""
        f.seek(size + off + 0x3060)
        return f.read(16).split(b"\0")[0].decode("utf-8", "replace").strip()


def nro_title(path):
    """The application name in the NRO's NACP ("Nexvyn OS" for the system; other NROs are test programs)."""
    with open(path, "rb") as f:
        head = f.read(0x20)
        if len(head) < 0x20 or head[0x10:0x14] != b"NRO0":
            return ""
        f.seek(struct.unpack_from("<I", head, 0x18)[0])
        aset = f.read(0x38)
        if aset[:4] != b"ASET":
            return ""
        f.seek(struct.unpack_from("<Q", aset, 0x18)[0] + struct.unpack_from("<I", head, 0x18)[0])
        return f.read(0x40).split(b"\0")[0].decode("utf-8", "replace")


def makefile_version(repo):
    try:
        with open(os.path.join(repo, "Makefile"), encoding="utf-8") as f:
            m = re.search(r"^APP_VERSION\s*:=\s*(\S+)", f.read(), re.M)
        return m.group(1) if m else ""
    except OSError:
        return ""


def latest_release(root=None, max_age=3600):
    """{tag, version, assets{name: url}} of the newest published release, or None when offline."""
    cache = os.path.join(root, "tmp", "latest_release.json") if root else None
    if cache and os.path.isfile(cache) and time.time() - os.path.getmtime(cache) < max_age:
        got = _read_lock(cache)
        if got:
            return got
    try:
        req = urllib.request.Request(RELEASE_API, headers={"User-Agent": "nexvyn-testenv",
                                                           "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=15) as r:
            j = json.load(r)
        rel = {"tag": j["tag_name"], "version": j["tag_name"].lstrip("v"),
               "assets": {x["name"]: x["browser_download_url"] for x in j.get("assets", [])}}
    except Exception:
        return None
    if cache and os.path.isdir(os.path.dirname(cache)):
        with open(cache, "w", encoding="utf-8") as f:
            json.dump(rel, f)
    return rel


def _newest_source(repo):
    newest = 0.0
    for sub_ in ("source", "."):
        for base, dirs, files in os.walk(os.path.join(repo, "source")) if sub_ == "source" else [(repo, [], ["Makefile"])]:
            for n in files:
                if n.endswith((".cpp", ".c", ".h", ".hpp", ".s", ".inc", "Makefile")):
                    try:
                        newest = max(newest, os.path.getmtime(os.path.join(base, n)))
                    except OSError:
                        pass
    return newest


def check_nro(root, nro, repo=None, allow_old=False):
    """(ok, message): is this the NexvynOS.nro a test must use? In the OS repo: the build of the current source.
    Everywhere else: the latest published release. allow_old (or NEXVYN_ALLOW_OLD_NRO=1) is for update-path tests."""
    if allow_old or os.environ.get("NEXVYN_ALLOW_OLD_NRO") == "1":
        return True, "old NRO allowed for this test (%s)" % (nro_version(nro) or "?")
    if nro_title(nro) != "Nexvyn OS":
        return True, "not the Nexvyn OS NRO: not checked"
    v = nro_version(nro)
    in_env = inside(os.path.join(root, "nro"), nro)
    expect = makefile_version(repo) if repo and not in_env else ""
    if expect:
        if v != expect:
            return False, ("the NRO says %s but the source is %s: rebuild it (./build.sh); an old NRO is allowed "
                           "only for an update-path test" % (v or "?", expect))
        if os.path.getmtime(nro) + 2 < _newest_source(repo):
            return False, "the NRO is older than the source: rebuild it (./build.sh)"
        return True, "candidate build %s matches the source" % v
    rel = latest_release(root)
    if rel is None:
        return True, "offline: could not check that %s is the latest release" % (v or "?")
    if v != rel["version"]:
        return False, ("the NRO is %s but the latest release is %s: run `testenv.py nro --update` "
                       "(or allow an old NRO only for an update-path test)" % (v or "?", rel["version"]))
    return True, "latest release %s" % v


def cmd_nro(a):
    root = find_root(a.project)
    nro_dir = os.path.join(root, "nro")
    final = os.path.join(nro_dir, "NexvynOS.nro")
    rel = latest_release(root, max_age=0)
    have = nro_version(final) if os.path.isfile(final) else ""
    print("NRO in the test env: %s" % (have or "none"))
    print("latest release:      %s" % (rel["version"] if rel else "unknown (offline)"))
    if not a.update:
        if rel and have != rel["version"]:
            print("outdated: run `python tools/testenv.py nro --update --yes`")
            return 1
        return 0
    if not rel:
        raise Fail("cannot reach the release server")
    if have == rel["version"]:
        print("already the latest")
        return 0
    url, sums = rel["assets"].get("NexvynOS.nro"), rel["assets"].get("SHA256SUMS.txt")
    if not url or not sums:
        raise Fail("release %s has no NexvynOS.nro with SHA256SUMS.txt" % rel["tag"])
    _consent(root, ["download NexvynOS.nro of release %s (sha256 checked) into %s" % (rel["tag"], nro_dir)], a.yes)
    os.makedirs(os.path.join(root, "tmp"), exist_ok=True)
    os.makedirs(nro_dir, exist_ok=True)
    sumfile = os.path.join(root, "tmp", "SHA256SUMS.txt")
    urllib.request.urlretrieve(sums, sumfile)
    want = ""
    with open(sumfile, encoding="utf-8") as f:
        for line in f:
            parts = line.split()
            if len(parts) >= 2 and parts[-1].lstrip("*") == "NexvynOS.nro":
                want = parts[0].lower()
    if not want:
        raise Fail("SHA256SUMS.txt does not list NexvynOS.nro")
    part = final + ".part"
    urllib.request.urlretrieve(url, part)
    if _sha256(part) != want:
        os.remove(part)
        raise Fail("download does not match SHA256SUMS.txt: refusing to use it")
    os.replace(part, final)
    with open(os.path.join(nro_dir, "NexvynOS.json"), "w", encoding="utf-8") as f:
        json.dump({"version": rel["version"], "tag": rel["tag"], "sha256": want, "fetched": time.strftime("%Y-%m-%d")}, f)
    print("NexvynOS.nro %s ready: %s" % (rel["version"], final))
    return 0


# ------------------------------------------------------------------ screenshots: look at them, say what they show

def key_shots(run_dir, limit=3):
    pngs = []
    for base, _d, files in os.walk(run_dir):
        pngs += [os.path.join(base, n) for n in files if n.lower().endswith(".png")]
    pngs.sort(key=os.path.getmtime)
    if len(pngs) <= limit:
        return pngs
    picks = [pngs[0], pngs[len(pngs) // 2], pngs[-1]]
    return [p for i, p in enumerate(picks) if p not in picks[:i]]


def cmd_shots(a):
    root = find_root(a.project)
    run = a.run
    if not run:
        runs = os.path.join(root, "runs")
        dirs = [os.path.join(runs, d) for d in os.listdir(runs)] if os.path.isdir(runs) else []
        run = max(dirs, key=os.path.getmtime) if dirs else ""
    if not run or not os.path.isdir(run):
        raise Fail("no run folder with screenshots yet")
    shots = key_shots(run)
    print("%d key screenshot(s) of %s:" % (len(shots), run))
    for p in shots:
        print("  " + p)
    print("REVIEW: open these with the image reader and say in your final report what the final screen shows "
          "(window or app, readable text, errors, blank areas). Do not report a pass without looking.")


# ------------------------------------------------------------------ setup

def _consent(root, plan, yes):
    print("The test environment will be created in:\n  %s" % root)
    for line in plan:
        print("  - " + line)
    if yes:
        return
    if not sys.stdin.isatty():
        raise Fail("no consent: run again with --yes after the user agreed to this plan")
    try:
        answer = input("Go ahead? [y/N] ").strip().lower()
    except EOFError:
        raise Fail("no consent: run again with --yes after the user agreed to this plan")
    if answer not in ("y", "yes", "e", "evet"):
        raise Fail("cancelled, nothing changed")


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _manifest():
    try:
        with open(MANIFEST, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _fetch(entry, tmp):
    """Download one manifest entry (sha256 checked) into tmp, return the zip path."""
    url, want = entry.get("url"), entry.get("sha256")
    if not url or not want:
        raise Fail("no download is published for this emulator yet. Get it from %s and pass it with "
                   "--emulator / --emulator-vulkan (a folder or a zip)" % entry.get("page", "its official page"))
    dest = os.path.join(tmp, os.path.basename(url.split("?")[0]) or "emulator.zip")
    print("downloading %s" % url)
    urllib.request.urlretrieve(url, dest)
    if _sha256(dest) != want.lower():
        os.remove(dest)
        raise Fail("download does not match the published sha256: refusing to use it")
    return dest


def _emulator_tree(src, tmp):
    """src is a folder with the emulator program (.exe), or a zip that holds one (maybe under a single top folder)."""
    if os.path.isdir(src):
        base = src
    else:
        if not zipfile.is_zipfile(src):
            raise Fail("not a folder or zip: %s" % src)
        base = os.path.join(tmp, "unzip-" + os.path.basename(src))
        with zipfile.ZipFile(src) as z:
            for m in z.namelist():  # no path tricks from an archive
                if os.path.isabs(m) or ".." in m.replace("\\", "/").split("/"):
                    raise Fail("unsafe path in the archive: %s" % m)
            z.extractall(base)
    for cand in [base] + [os.path.join(base, d) for d in sorted(os.listdir(base))]:
        if os.path.isfile(find_exe(cand)):
            return cand
    raise Fail("no emulator program (.exe) in %s" % src)


def _install_flavor(root, flavor, src, data_from, tmp):
    dst = flavor_dir(root, flavor)
    if running(root, flavor):
        raise Fail("the %s emulator of this test env is running: close it first" % flavor)
    tree = _emulator_tree(src, tmp)
    if os.path.isdir(dst):
        _safe_rmtree(root, dst)
    shutil.copytree(tree, dst, ignore=shutil.ignore_patterns("Logs", "portable", "*.log", "sdcard"))
    data = data_dir(root, flavor)
    os.makedirs(os.path.join(data, "sdcard"), exist_ok=True)
    if data_from:
        for sub in ("system", os.path.join("bis", "system", "Contents")):
            s = os.path.join(data_from, sub)
            if os.path.isdir(s):
                shutil.copytree(s, os.path.join(data, sub), dirs_exist_ok=True)
        cfg = os.path.join(data_from, "Config.json")
        if os.path.isfile(cfg):
            with open(cfg, encoding="utf-8") as f:
                conf = json.load(f)
            conf.update(CONFIG_PATCH)
            if flavor == "vulkan":
                conf["graphics_backend"] = "Vulkan"
            with open(os.path.join(data, "Config.json"), "w", encoding="utf-8") as f:
                json.dump(conf, f, indent=2)
    print("installed %-8s %s" % (flavor, dst))


def cmd_setup(a):
    root = find_root(a.project)
    srcs = {"standard": a.emulator, "vulkan": a.emulator_vulkan}
    data_from = a.data_from
    if data_from and not os.path.isdir(data_from):
        raise Fail("data folder not found: %s" % data_from)
    man = _manifest()
    plan = []
    for fl, src in srcs.items():
        entry = man.get(fl, {})
        plan.append("%s: %s" % (fl, src or ("download (%s)" % entry["url"] if entry.get("url") else "no source given")))
    plan.append("keys + firmware + settings copied once from: %s" % (data_from or "nowhere (add them later: --data-from)"))
    plan.append("everything stays below that folder; nothing is written elsewhere")
    if not any(srcs.values()) and not any(man.get(f, {}).get("url") for f in FLAVORS):
        raise Fail("nothing to install: pass --emulator and/or --emulator-vulkan (a folder or zip), or publish "
                   "a download in testenv_manifest.json")
    _consent(root, plan, a.yes)
    os.makedirs(os.path.join(root, "tmp"), exist_ok=True)
    for sub in ("inputs", "nro", "runs"):
        os.makedirs(os.path.join(root, sub), exist_ok=True)
    with open(os.path.join(root, MARKER), "w", encoding="utf-8") as f:
        json.dump({"schema": 1, "created": time.strftime("%Y-%m-%d")}, f)
    tmp = tempfile.mkdtemp(prefix="setup-", dir=os.path.join(root, "tmp"))
    try:
        for fl, src in srcs.items():
            if not src and not man.get(fl, {}).get("url"):
                continue
            _install_flavor(root, fl, src or _fetch(man[fl], tmp), data_from, tmp)
    finally:
        _safe_rmtree(root, tmp)
    cmd_status(a)


# ------------------------------------------------------------------ status, reset, clean, stage, pack

def _flavor_state(root, fl):
    d = flavor_dir(root, fl)
    if not os.path.isfile(find_exe(d)):
        return "not installed"
    data = data_dir(root, fl)
    keys = os.path.isfile(os.path.join(data, "system", "prod.keys"))
    fw = os.path.isdir(os.path.join(data, "bis", "system", "Contents", "registered"))
    return "installed, keys %s, firmware %s, %d MB" % ("ok" if keys else "MISSING", "ok" if fw else "MISSING",
                                                        tree_size(d) // 2**20)


def cmd_status(a):
    root = find_root(getattr(a, "project", None))
    print("test env: %s (%s)" % (root, "exists" if os.path.isfile(os.path.join(root, MARKER)) else "not set up"))
    for fl in FLAVORS:
        print("  %-8s %s" % (fl, _flavor_state(root, fl)))
    if os.path.isdir(root):
        sl = slots_dir(root)
        held = [n for n in os.listdir(sl) if slot_locked(root, n)] if os.path.isdir(sl) else []
        nro = os.path.join(root, "nro", "NexvynOS.nro")
        print("  nro      %s" % (nro_version(nro) if os.path.isfile(nro) else "none (testenv.py nro --update)"))
        print("  slots    %d held%s; emulators running: %s" % (len(held), " (%s)" % ", ".join(held) if held else "",
                                                               "yes" if running(root) else "no"))
        print("  total    ~%d MB (hard links counted once per file only roughly)" % (tree_size(root) // 2**20))


def cmd_reset_sd(a):
    root = find_root(a.project)
    slot = getattr(a, "slot", None) or os.environ.get("NEXVYN_TEST_SLOT")
    if slot and os.path.isdir(slot_dir(root, slot)):  # the SD of the emulator this job holds
        if running(root, slot=slot):
            raise Fail("close the emulator first")
        sd = slot_sd(root, slot)
    else:
        if running(root, a.flavor):
            raise Fail("close the emulator first")
        sd = sd_card(root, a.flavor)
    _safe_rmtree(root, sd)
    os.makedirs(sd)
    print("empty SD card: %s" % sd)


def cmd_clean(a):
    root = find_root(a.project)
    if not os.path.isfile(os.path.join(root, MARKER)):
        raise Fail("no test env at %s" % root)
    freed = 0
    tmp = os.path.join(root, "tmp")
    for name in os.listdir(tmp) if os.path.isdir(tmp) else []:
        p = os.path.join(tmp, name)
        if not name.endswith(".lock") and not running(root):
            freed += tree_size(p) if os.path.isdir(p) else os.path.getsize(p)
            _safe_rmtree(root, p) if os.path.isdir(p) else os.remove(p)
    sl = slots_dir(root)
    for name in os.listdir(sl) if os.path.isdir(sl) else []:
        if not slot_locked(root, name) and not running(root, slot=name):  # rebuilt on demand from hard links
            freed += tree_size(slot_sd(root, name))
            _safe_rmtree(root, slot_dir(root, name))
    for fl in FLAVORS:
        for rel in LOG_DIRS:
            p = os.path.join(flavor_dir(root, fl), rel)
            if os.path.isdir(p):
                freed += tree_size(p)
                _safe_rmtree(root, p)
    runs = os.path.join(root, "runs")
    old = sorted((os.path.join(runs, r) for r in os.listdir(runs)), key=os.path.getmtime, reverse=True)[a.keep_runs:] \
        if os.path.isdir(runs) else []
    for p in old:
        freed += tree_size(p) if os.path.isdir(p) else os.path.getsize(p)
        _safe_rmtree(root, p) if os.path.isdir(p) else os.remove(p)
    nro = os.path.join(root, "nro")
    files = sorted((os.path.join(nro, f) for f in os.listdir(nro) if f.lower().endswith(".nro")),
                   key=os.path.getmtime, reverse=True) if os.path.isdir(nro) else []
    for p in files[1:]:  # only the newest .nro stays (its NexvynOS.json is not an NRO)
        freed += os.path.getsize(p)
        os.remove(p)
    print("freed %.1f MB" % (freed / 2**20))


def stage_input(root, src, sd_dest, flavor=DEFAULT_FLAVOR, slot=None):
    """Put one big input on the test SD: a single copy in inputs/, a hard link on the SD (a copy across volumes)."""
    os.makedirs(os.path.join(root, "inputs"), exist_ok=True)
    keep = os.path.join(root, "inputs", os.path.basename(src))
    if not os.path.isfile(keep) or os.path.getsize(keep) != os.path.getsize(src):
        shutil.copy2(src, keep)
    slot = slot or os.environ.get("NEXVYN_TEST_SLOT")
    card = slot_sd(root, slot) if slot and os.path.isdir(slot_dir(root, slot)) else sd_card(root, flavor)
    dest = os.path.join(card, sd_dest)
    if not inside(card, dest):
        raise Fail("destination leaves the SD card: %s" % sd_dest)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest):
        os.remove(dest)
    try:
        os.link(keep, dest)
    except OSError:
        shutil.copy2(keep, dest)
    return dest


def cmd_stage(a):
    root = find_root(a.project)
    print(stage_input(root, a.src, a.sd_rel, a.flavor, getattr(a, "slot", None)))


def cmd_pack(a):
    root = find_root(a.project)
    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    entries = {}
    for fl in FLAVORS:
        d = flavor_dir(root, fl)
        if not os.path.isfile(find_exe(d)):
            continue
        name = os.path.join(out, "NexvynTestEnv-%s.zip" % FLAVORS[fl])
        with zipfile.ZipFile(name, "w", zipfile.ZIP_DEFLATED) as z:
            for base, dirs, files in os.walk(d):
                dirs[:] = [x for x in dirs if x not in ("portable", "Logs")]
                for n in files:
                    if not n.endswith(".log"):
                        p = os.path.join(base, n)
                        z.write(p, os.path.join("emulator", os.path.relpath(p, d)))
        entries[fl] = {"file": os.path.basename(name), "sha256": _sha256(name), "bytes": os.path.getsize(name)}
        print("packed %s %s" % (fl, entries[fl]["sha256"][:16]))
    with open(os.path.join(out, "testenv_pack.json"), "w", encoding="utf-8") as f:
        json.dump(entries, f, indent=2)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    ap.add_argument("--project", help="project folder that owns _test_env (default: current folder)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status").set_defaults(fn=cmd_status)
    p = sub.add_parser("setup")
    p.add_argument("--yes", action="store_true", help="the user's consent to the printed plan")
    p.add_argument("--emulator", help="standard emulator: a folder with the emulator program, or a zip")
    p.add_argument("--emulator-vulkan", help="Vulkan-compatible emulator: a folder or zip")
    p.add_argument("--data-from", help="an emulator data folder to copy keys, firmware and settings from")
    p.set_defaults(fn=cmd_setup)
    sub.add_parser("slots").set_defaults(fn=cmd_slots)
    p = sub.add_parser("nro")
    p.add_argument("--update", action="store_true", help="download the latest release NRO into the test env")
    p.add_argument("--check", action="store_true", help="only report (the default); exit 1 when outdated")
    p.add_argument("--yes", action="store_true", help="the user's consent to the download")
    p.set_defaults(fn=cmd_nro)
    p = sub.add_parser("shots")
    p.add_argument("run", nargs="?", help="a run folder (default: the newest one)")
    p.set_defaults(fn=cmd_shots)
    p = sub.add_parser("reset-sd")
    p.add_argument("--flavor", default=DEFAULT_FLAVOR, choices=list(FLAVORS))
    p.add_argument("--slot", help="a slot name (default: the slot of this job, else the flavor's own card)")
    p.set_defaults(fn=cmd_reset_sd)
    p = sub.add_parser("clean")
    p.add_argument("--keep-runs", type=int, default=5)
    p.set_defaults(fn=cmd_clean)
    p = sub.add_parser("stage")
    p.add_argument("src")
    p.add_argument("sd_rel")
    p.add_argument("--flavor", default=DEFAULT_FLAVOR, choices=list(FLAVORS))
    p.set_defaults(fn=cmd_stage)
    p = sub.add_parser("pack")
    p.add_argument("--out", default="build/testenv-dist")
    p.set_defaults(fn=cmd_pack)
    a = ap.parse_args(argv)
    try:
        return a.fn(a) or 0
    except Fail as e:
        print("testenv: %s" % e, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
