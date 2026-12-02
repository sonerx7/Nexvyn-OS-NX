#!/usr/bin/env python3
"""Checks the versions of every store item and sdk example app (stdlib only, also usable on the public clone).

  python app_version_check.py [--store <Store folder>] [--samples sdk/public/Samples] [--no-git]

Per item (a folder with a .nxvapp / .nxvtheme / .nxvfont package, or an app.json for sdk examples):
  1. store.json "version" (when present), the manifest version (source/app.json, source/theme.json, font.json,
     or module.json for native modules) and the version inside the package must be equal;
  2. the version is MAJOR.MINOR.PATCH;
  3. when the package differs from its git HEAD copy (git show HEAD:<path> in the store repo) the version must be
     higher than the HEAD package's: the OS replaces an installed package of the same id only when it is higher;
  4. the catalog.json entry (when present) has the same version, package sha256 and size.
One line per problem: `path: what -> fix`. Exit 1 on any problem, else 0.
"""
import argparse
import glob
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
PKG_EXT = (".nxvapp", ".nxvtheme", ".nxvfont")
MANIFESTS = ("app.json", "theme.json", "font.json")
SEMVER = re.compile(r"^\d+\.\d+\.\d+$")          # apps and games: MAJOR.MINOR.PATCH
SEMVER_LOOSE = re.compile(r"^\d+\.\d+(\.\d+)?$")  # themes and fonts also use MAJOR.MINOR


def semver(v):
    return tuple(int(x) for x in v.split(".")) if isinstance(v, str) and SEMVER_LOOSE.match(v) else None


def well_formed(v, mname):
    """An app needs MAJOR.MINOR.PATCH; a theme or font may use MAJOR.MINOR."""
    return bool(SEMVER.match(v)) if mname == "app.json" else semver(v) is not None


def read_json(path):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def package_version(data):
    """Version inside package bytes (zip root manifest), or None."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = z.namelist()
            for want in ("module.json",) + MANIFESTS:
                if want in names:
                    j = json.loads(z.read(want).decode("utf-8-sig"))
                    if j.get("version") is not None:
                        return str(j["version"])
    except (zipfile.BadZipFile, ValueError, KeyError):
        pass
    return None


def head_bytes(path):
    """Bytes of the file at git HEAD in its own repo, or None (not tracked, no git)."""
    try:
        d = os.path.dirname(os.path.abspath(path))
        top = subprocess.run(["git", "-C", d, "rev-parse", "--show-toplevel"], capture_output=True, text=True,
                             check=True).stdout.strip()
        rel = os.path.relpath(os.path.abspath(path), top).replace("\\", "/")
        r = subprocess.run(["git", "-C", top, "show", "HEAD:" + rel], capture_output=True)
        return r.stdout if r.returncode == 0 else None
    except (OSError, subprocess.CalledProcessError):
        return None


def manifest_of(item):
    """(path, json) of the item's manifest: module.json, else source/<manifest>, else <manifest> in the item."""
    mod = os.path.join(item, "module.json")
    if os.path.isfile(mod):
        return mod, read_json(mod)
    for base in (os.path.join(item, "source"), item):
        for n in MANIFESTS:
            p = os.path.join(base, n)
            if os.path.isfile(p):
                return p, read_json(p)
    return None, None


def check_item(item, catalog=None, use_git=True):
    """Problems (list of 'path: what -> fix') for one item folder."""
    out = []
    mpath, man = manifest_of(item)
    if not isinstance(man, dict):
        return out
    mname = os.path.basename(mpath)
    pkgs = [p for e in PKG_EXT for p in glob.glob(os.path.join(item, "*" + e))]
    ver = str(man["version"]) if man.get("version") is not None else None
    sjp = os.path.join(item, "store.json")
    sj = read_json(sjp) or {}
    sver = str(sj["version"]) if sj.get("version") is not None else None
    if ver is None:
        out.append("%s: no version -> add \"version\": \"1.0.0\"" % mpath)
    elif not well_formed(ver, mname):
        out.append("%s: version %r is not MAJOR.MINOR.PATCH -> use e.g. \"1.0.0\"" % (mpath, ver))
    if sver is not None:
        if not well_formed(sver, mname):
            out.append("%s: version %r is not MAJOR.MINOR.PATCH -> use e.g. \"1.0.0\"" % (sjp, sver))
        if ver and sver != ver:
            out.append("%s: store.json version %s != %s version %s -> make them equal" % (sjp, sver, mname, ver))
    for pkg in pkgs:
        with open(pkg, "rb") as f:
            data = f.read()
        pv = package_version(data)
        if pv is None:
            out.append("%s: no version found in package -> rebuild the package" % pkg)
        else:
            if not well_formed(pv, mname):
                out.append("%s: package version %r is not MAJOR.MINOR.PATCH -> rebuild the package" % (pkg, pv))
            if ver and pv != ver:
                out.append("%s: package version %s != %s version %s -> rebuild the package" % (pkg, pv, mname, ver))
        old = head_bytes(pkg) if use_git else None
        if old is not None and old != data:
            ov = package_version(old)
            if semver(ov) and semver(pv) and not semver(pv) > semver(ov):
                out.append("%s: package changed but version %s is not higher than HEAD %s -> raise it in app.json, "
                           "store.json and rebuild" % (pkg, pv, ov))
        if catalog is not None:
            e = catalog.get(man.get("id"))
            if e is not None:
                if str(e.get("version")) != (ver or pv):
                    out.append("%s: catalog version %s != %s -> rebuild catalog.json" % (pkg, e.get("version"), ver or pv))
                if e.get("sha256") and e["sha256"] != hashlib.sha256(data).hexdigest():
                    out.append("%s: catalog sha256 differs from the package -> rebuild catalog.json" % pkg)
                if e.get("size") is not None and e["size"] != len(data):
                    out.append("%s: catalog size %s != %d -> rebuild catalog.json" % (pkg, e["size"], len(data)))
    return out


def item_dirs(root):
    seen = set()
    for dp, dn, fn in os.walk(root):
        dn[:] = [d for d in dn if d not in ("source", ".git", "screenshots", "node_modules")]
        if any(f.endswith(PKG_EXT) for f in fn):
            seen.add(dp)
    return sorted(seen)


def load_catalog(root):
    j = read_json(os.path.join(root, "catalog.json"))
    if not isinstance(j, dict):
        return None
    return {e.get("id"): e for e in j.get("apps", []) if isinstance(e, dict)}


def check_store(root, use_git=True):
    """All problems below a store root (the catalog.json next to the items is used when present)."""
    cat = load_catalog(root)
    out = []
    for item in item_dirs(root):
        out += check_item(item, cat, use_git)
    return out


def check_samples(root):
    """sdk example apps: folders with app.json (package/store.json checked when present; no catalog, no git)."""
    out = []
    for dp, dn, fn in os.walk(root):
        dn[:] = [d for d in dn if d not in ("source", "build", ".git")]
        if "app.json" in fn:
            out += check_item(dp, None, False)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--store", default="Store" if os.path.isdir("Store") else os.path.join(os.path.dirname(REPO), "Nexvyn-OS-NX-rel143", "Store"),
                    help="the Store folder (default: ./Store when it exists)")
    ap.add_argument("--samples", default=os.path.join(REPO, "sdk", "public", "Samples"))
    ap.add_argument("--no-git", action="store_true", help="skip the HEAD comparison")
    a = ap.parse_args(argv)
    problems = []
    if os.path.isdir(a.store):
        problems += check_store(a.store, not a.no_git)
    else:
        print("app_version_check: store %s not found (skipped)" % a.store, file=sys.stderr)
    if os.path.isdir(a.samples):
        problems += check_samples(a.samples)
    print("\n".join(problems) if problems else "app_version_check: ok")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
