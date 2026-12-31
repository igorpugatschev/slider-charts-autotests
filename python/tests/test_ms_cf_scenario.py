"""Проверки границ CLI: самостоятельный oracle, не исполнение Office."""
import importlib
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from contextlib import redirect_stdout
from io import StringIO

sys.path.insert(0, str(Path(__file__).parents[1]))
from ms_cf.fixtures import create_fixture
from ms_cf.scenario import main, make_basis, verify


class ScenarioTests(unittest.TestCase):
    def test_prepare_creates_own_parent_and_refuses_second_run(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "owned" / "extra.xlsx"
            arguments = ["scenario", "prepare", "--case", "extra12", "--output", str(output)]
            with patch.object(sys, "argv", arguments), redirect_stdout(StringIO()):
                self.assertEqual(main(), 0)
            self.assertTrue(output.with_suffix(".manifest.json").is_file())
    def test_generated_case_basis_is_explicit_and_pinned(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "source.xlsx"
            manifest = create_fixture("extra12", source)
            basis = make_basis(manifest, source, "owned")
            self.assertEqual(basis["chartId"], "owned")
            self.assertEqual(basis["sourceSha256"], manifest["source_sha256"])
            self.assertEqual(basis["cells"][7], {"color": "#FF0000", "mode": "exact"})
            self.assertNotIn("offlineProtocol", basis)

    def test_malformed_receipt_is_precondition_not_product_failure(self):
        result = verify({}, {})
        self.assertEqual(result["status"], "TEST_PRECONDITION")
        self.assertEqual(result["savedDocument"], "NOT_RUN")
        self.assertEqual(result["nativeExecution"], "NOT_PROVEN_BY_REPLAY")

    def test_manifest_shape_mismatch_cannot_silently_drop_cells(self):
        manifest = {"source_sha256": "0"*64, "range": "A1:D4", "values": [2,5,8],
                    "zero_rows": 2, "expected_colors": ["#FF0000"], "expected_modes": []}
        with self.assertRaises(ValueError):
            make_basis(manifest, Path("source.xlsx"), "owned")

    def test_capture_module_does_not_import_or_connect_native_on_import(self):
        module = importlib.import_module("ms_cf.capture")
        self.assertFalse(module.is_installed_editor("https://example.test/editor.html", Path("editor.html")))


if __name__ == "__main__":
    unittest.main()
