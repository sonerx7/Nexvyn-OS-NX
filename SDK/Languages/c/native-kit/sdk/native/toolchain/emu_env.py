"""Locate the Nexvyn test env (the one folder that holds every emulator, SD card and test artifact).

Stdlib only. Layout is kept in sync with tools/testenv.py (FLAVORS, MARKER).
"""
import os

MARKER = ".nexvyn_test_env"
DIRNAME = "_test_env"
FLAVORS = {"standard": "emulator", "vulkan": "emulator-vulkan"}
_MSG = ("no test env: run python SDK/Tools/nxvtest/testenv.py setup "
        "(OS repo: python tools/testenv.py setup)")


def env_root():
    env = os.environ.get("NEXVYN_TEST_ENV")
    if env:
        root = os.path.abspath(env)
        if os.path.isfile(os.path.join(root, MARKER)):
            return root
        raise SystemExit(_MSG)
    starts = [os.getcwd()]
    try:
        import inspect
        for fr in inspect.stack()[1:]:
            f = fr.filename
            if f and os.path.isfile(f):
                starts.append(os.path.dirname(os.path.abspath(f)))
                break
    except Exception:
        pass
    for start in starts:
        cur = os.path.abspath(start)
        while True:
            cand = os.path.join(cur, DIRNAME)
            if os.path.isfile(os.path.join(cand, MARKER)):
                return cand
            parent = os.path.dirname(cur)
            if parent == cur:
                break
            cur = parent
    raise SystemExit(_MSG)


def _flavor_dir(flavor):
    if flavor not in FLAVORS:
        raise SystemExit("unknown flavor %r (use %s)" % (flavor, ", ".join(FLAVORS)))
    return os.path.join(env_root(), FLAVORS[flavor])


def exe(flavor="standard"):
    folder = _flavor_dir(flavor)
    names = sorted(n for n in os.listdir(folder) if n.lower().endswith(".exe")) if os.path.isdir(folder) else []
    return os.path.join(folder, names[0] if names else "emulator.exe")


def data_dir(flavor="standard"):
    return os.path.join(_flavor_dir(flavor), "portable")


def sd_card(flavor="standard"):
    return os.path.join(data_dir(flavor), "sdcard")
