"""Offline regression checks for distinguishing hosted, source and device versions."""
import contextlib
import io
from pathlib import Path
from runpy import run_path
import tempfile
import unittest
import zipfile

import check_laptop as check

builder = run_path(str(check.STUDIO / "roku/build.py"))


class JupiterInstall(unittest.TestCase):
    def test_compare_only_checkout_modules(self):
        with tempfile.TemporaryDirectory() as folder:
            installed = Path(folder).resolve()
            for module in (check.STUDIO / "bridge").glob("*.py"):
                (installed / module.name).write_bytes(module.read_bytes().replace(b"\r\n", b"\n"))
            (installed / "unrelated.py").write_bytes(b"ignored")
            with contextlib.redirect_stdout(io.StringIO()) as log:
                check.check_connector(installed)
            self.assertIn("Runtime not queried", log.getvalue())
            (installed / "relay.py").write_bytes(b"different")
            (installed / "screen_pair.py").unlink()
            with self.assertRaisesRegex(ValueError, r"relay\.py, screen_pair\.py") as failure:
                check.check_connector(installed)
            self.assertNotIn(str(installed), str(failure.exception))
            self.assertEqual((installed / "relay.py").read_bytes(), b"different")
            self.assertFalse((installed / "screen_pair.py").exists())


class DisplayRelease(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.archive = builder["package"]()
        cls.files = builder["FILES"]
        with zipfile.ZipFile(io.BytesIO(cls.archive)) as archive:
            cls.contents = {key: archive.read(key) for key in cls.files}

    def modified(self, changes):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w") as archive:
            for name, data in {**self.contents, **changes}.items():
                if data is not None:
                    archive.writestr(name, data)
        return stream.getvalue()

    def test_match_and_line_endings(self):
        with contextlib.redirect_stdout(io.StringIO()) as log:
            check.check_channel(self.archive, self.files)
            manifest = self.contents["manifest"].replace(b"\n", b"\r\n")
            check.check_channel(self.modified({"manifest": manifest}), self.files)
        self.assertIn("Installed version not queried", log.getvalue())

    def test_drift_lists_all_changes(self):
        altered = self.modified({"manifest": b"major_version=0\nminor_version=01\nbuild_version=02\n",
                                 "components/DisplayLink.brs": b"changed"})
        with self.assertRaisesRegex(ValueError, r"download 0\.1\.2, checkout .*DisplayLink.brs, manifest"):
            check.check_channel(altered, self.files)

    def test_same_version_different_binary(self):
        icon = "images/ava-hd.png"
        with self.assertRaisesRegex(ValueError, "ava-hd.png"):
            check.check_channel(self.modified({icon: self.contents[icon] + b"x"}), self.files)

    def test_reject_surplus_or_missing_paths(self):
        for change in ({"manifest": None}, {"../extra": b"x"}):
            with self.assertRaisesRegex(ValueError, "Unexpected files"):
                check.check_channel(self.modified(change), self.files)

    def test_malformed_version(self):
        with self.assertRaisesRegex(ValueError, "malformed"):
            check.channel_version(b"major_version=1\nminor_version=2\nbuild_version=x")


if __name__ == "__main__":
    unittest.main()
