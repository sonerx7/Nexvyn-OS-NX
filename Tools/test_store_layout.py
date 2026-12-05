"""Host-only regression checks: python -m unittest discover -s Tools -p test_store_layout.py"""
from datetime import date
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from store_layout import placement, validate


class StoreLayoutTests(unittest.TestCase):
    def test_existing_store_archive_is_kept_for_text_line_endings(self):
        from build_store import pack, keep_catalog_package
        from hashlib import sha256

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source"
            source.mkdir()
            config = source / "config.ini"
            config.write_bytes(b"video=gl\r\n")
            bundle = root / "test.nxvapp"
            old = pack(source)
            bundle.write_bytes(old)
            expected = sha256(old).hexdigest()
            config.write_bytes(b"video=gl\n")
            rebuilt = pack(source)
            self.assertNotEqual(rebuilt, old)
            self.assertEqual(keep_catalog_package(bundle, rebuilt, expected), old)
            self.assertEqual(keep_catalog_package(bundle, rebuilt, "0" * 64), rebuilt)
            config.write_bytes(b"video=vk\n")
            changed = pack(source)
            self.assertEqual(keep_catalog_package(bundle, changed, expected), changed)
            asset = source / "texture.dat"
            asset.write_bytes(b"data\r\n")
            old_binary = pack(source)
            bundle.write_bytes(old_binary)
            asset.write_bytes(b"data\n")
            changed_binary = pack(source)
            self.assertEqual(keep_catalog_package(bundle, changed_binary, sha256(old_binary).hexdigest()), changed_binary)

    def test_beta_dates_survive_later_checks_and_change_with_version(self):
        import build_store

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            store, sdk = root / "Store", root / "SDK"
            beta = store / "Beta"
            catalog = store / "beta.json"
            app = beta / "Apps/utilities/clock/app.json"
            app.parent.mkdir(parents=True)
            app_id = "com.test.clock"
            version = {"id": app_id, "name": "Clock", "category": "utilities", "version": "1.0.0"}
            app.write_text(json.dumps(version), encoding="utf-8")
            # Existing installations have a generated date and no Beta row in dates.json yet.
            previous = {"apps": [{"id": app_id, "version": "1.0.0", "updated": "2026-12-01"}]}
            catalog.write_text(json.dumps(previous), encoding="utf-8")
            clock = SimpleNamespace(date=SimpleNamespace(today=lambda: date(2026, 12, 2)))
            with patch.multiple(
                build_store, ROOT=str(root), STORE=str(store), BETA=str(beta), SDK=str(sdk),
                EMU_DIR=str(store / "Emulators"), CATALOG=str(store / "catalog.json"),
                BETA_CATALOG=str(catalog), SAMPLES=str(sdk / "samples.json"),
                DATES=str(store / "dates.json"), datetime=clock,
            ):
                self.assertEqual(build_store.build(False), 0)
                self.assertEqual(json.loads(catalog.read_text(encoding="utf-8"))["apps"][0]["updated"], "2026-12-01")
                clock.date.today = lambda: date(2026, 12, 3)
                self.assertEqual(build_store.build(True), 0)
                self.assertEqual(json.loads((store / "dates.json").read_text(encoding="utf-8"))[f"beta:{app_id}"]["version"], "1.0.0")
                catalog.unlink()
                self.assertEqual(build_store.build(False), 0)
                self.assertEqual(json.loads(catalog.read_text(encoding="utf-8"))["apps"][0]["updated"], "2026-12-01")
                version["version"] = "1.0.1"
                app.write_text(json.dumps(version), encoding="utf-8")
                self.assertEqual(build_store.build(True), 1)
                self.assertEqual(build_store.build(False), 0)
                self.assertEqual(json.loads(catalog.read_text(encoding="utf-8"))["apps"][0]["updated"], "2026-12-03")
                self.assertEqual(build_store.build(True), 0)

    def test_catalog_preserves_package_requirements(self):
        from build_store import store_meta
        entry = {}
        store_meta(entry, {"runtime": "native", "minOs": "1.3.26", "minNative": "1.2"},
                   None, {"kind": "port", "features": ["offline"], "minOs": "1.0.0"},
                   "port", "Store/Beta/Ports/strategy/redalert2", [])
        self.assertEqual(entry["minOs"], "1.3.26")
        self.assertEqual(entry["minNative"], "1.2")

    def test_manifest_override_conflict(self):
        with self.assertRaises(ValueError):
            placement({"category": "system"}, {"category": "ai"}, "Apps", "ai")

    def test_emulator_primary_category(self):
        result = placement({"category": "games"}, {"kind": "emulator", "emuCategory": ["handheld", "console"]}, "Games", "arcade")
        self.assertEqual(result, ("Emulators", "handheld", "games", "emulator"))

    def test_port_and_demo_sections(self):
        self.assertEqual(placement({"category": "games"}, {"kind": "port", "genre": "strategy"}, "Ports", "strategy")[:3],
                         ("Ports", "strategy", "games"))
        self.assertEqual(placement({"category": "showcase"}, {"kind": "demo"}, "Apps", "showcase")[:3],
                         ("Apps", "showcase", "showcase"))

    def test_reject_unsafe_genre(self):
        with self.assertRaises(ValueError):
            placement({"category": "games"}, {"kind": "port", "genre": "../system"}, "Ports", "action")

    def test_misfiled_page_detected_before_packaging(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Path(tmp)
            page = store / "Apps/ai/benchmark/source"
            page.mkdir(parents=True)
            (page / "app.json").write_text(json.dumps({"category": "system"}), encoding="utf-8")
            self.assertIn("move to Apps/system/benchmark", validate(store)[0])


if __name__ == "__main__":
    unittest.main()
