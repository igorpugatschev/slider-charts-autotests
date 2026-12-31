import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("inspect_r7_package", Path(__file__).with_name("inspect-r7-package.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class PackageReferenceTests(unittest.TestCase):
    def test_accepts_asset_relative_paths(self):
        self.assertEqual(module.asset_path("assets/editor.js"), "assets/editor.js")

    def test_rejects_traversal_and_secret_paths(self):
        for name in ["../outside", "/outside", "assets/../../outside", "assets\\outside", ".env", "cert/private.key", "auth.json"]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                module.asset_path(name)

    def test_requires_unique_package_component(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaises(ValueError): module.one(root, "PackageInfo")
            (root / "PackageInfo").write_text("fixture")
            self.assertEqual(module.one(root, "PackageInfo"), root / "PackageInfo")
            (root / "nested").mkdir()
            (root / "nested/PackageInfo").write_text("fixture")
            with self.assertRaises(ValueError): module.one(root, "PackageInfo")

    def test_rejects_wrong_package_identity_before_payload_read(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "PackageInfo").write_text('<pkg-info identifier="other.product" version="1"/>')
            with patch.object(module.subprocess, "run"), self.assertRaises(ValueError):
                module.inspect(root / "missing.pkg", root, "r7")

if __name__ == "__main__": unittest.main()
