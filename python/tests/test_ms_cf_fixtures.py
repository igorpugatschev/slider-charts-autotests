"""Unit только структуры/литералов: Office и GUI не запускаются."""
from dataclasses import replace
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from ms_cf.fixtures import BASE, CATALOG, EXTRA, create_fixture, _validate

NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


class FixturesTest(unittest.TestCase):
    def test_deterministic_all_catalogs_and_real_numeric_zeros(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            for name, scenario in CATALOG.items():
                with self.subTest(scenario=name):
                    first, second = root / f"{name}-a.xlsx", root / f"{name}-b.xlsx"
                    manifest = create_fixture(name, first)
                    repeated = create_fixture(name, second)
                    self.assertEqual(first.read_bytes(), second.read_bytes())
                    self.assertEqual(manifest, repeated)
                    self.assertEqual(manifest["source_sha256"], sha256(first.read_bytes()).hexdigest())
                    self.assertEqual(manifest["status"], "NATIVE_NOT_RUN")
                    self.assertEqual(len(manifest["case_ids"]), len(scenario.values))
                    self.assertEqual(len(manifest["expected_modes"]), len(scenario.values))
                    with ZipFile(first) as archive:
                        for item in archive.infolist():
                            self.assertEqual(item.date_time, (1980, 1, 1, 0, 0, 0))
                            ET.fromstring(archive.read(item.filename))
                        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
                        self.assertEqual(sheet.find("s:dimension", NS).get("ref"), manifest["range"])
                        for index in (3, 4):
                            row = sheet.find(f"s:sheetData/s:row[@r='{index}']", NS)
                            numeric = row.findall("s:c[@t='n']", NS)
                            self.assertEqual(len(numeric), len(scenario.values))
                            self.assertTrue(all(cell.find("s:v", NS).text == "0" for cell in numeric))
                        styles = ET.fromstring(archive.read("xl/styles.xml"))
                        for fill in styles.findall("s:dxfs/s:dxf/s:fill/s:patternFill", NS):
                            self.assertEqual(fill.find("s:fgColor", NS).attrib, fill.find("s:bgColor", NS).attrib)

    def test_extra_inclusive_and_literal_oracle(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "extra.xlsx"
            manifest = create_fixture("extra12", output)
            self.assertEqual(manifest["expected_colors"], [BASE, BASE, "#FF0000", BASE, BASE, "#FF0000", BASE, "#FF0000", "#FF0000", "#FF0000", "#FF0000", BASE])
            with ZipFile(output) as archive:
                sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
                inclusive = sheet.find("s:conditionalFormatting[@sqref='H2:J2']/s:cfRule", NS)
                self.assertEqual(inclusive.get("equalAverage"), "1")
                strict = sheet.find("s:conditionalFormatting[@sqref='E2:G2']/s:cfRule", NS)
                self.assertEqual(strict.get("equalAverage"), "0")

    def test_custom_scale_padding_and_numeric_anchors(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "custom.xlsx"
            manifest = create_fixture("custom-scale", output)
            self.assertEqual(manifest["range"], "A1:H4")
            self.assertEqual(manifest["values"], [2, 4, 8, 0, 0, 0, 0])
            self.assertEqual(manifest["expected_colors"][:3], ["#007F80", "#00FF00", "#A95600"])
            self.assertEqual(manifest["expected_modes"][3:], ["model-only"] * 4)
            with ZipFile(output) as archive:
                sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
                anchors = sheet.findall("s:conditionalFormatting/s:cfRule/s:colorScale/s:cfvo", NS)
                self.assertEqual([(x.get("type"), x.get("val")) for x in anchors], [("num", "0"), ("num", "4"), ("num", "10")])

    def test_edges_native_literals_and_nonstandard_cases(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "edges.xlsx"
            manifest = create_fixture("edges20", output)
            self.assertEqual(manifest["expected_colors"][15:], ["#000000", "#7F7F7F", "#FFFFFF", "#FF0000", "#FF0000"])
            self.assertEqual(manifest["expected_modes"][15:17], ["model-only", "quantization-review"])
            with ZipFile(output) as archive:
                sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
                self.assertEqual(sheet.find("s:conditionalFormatting[@sqref='B2:D2']/s:cfRule", NS).get("percent"), "1")
                self.assertEqual(sheet.find("s:conditionalFormatting[@sqref='T2']/s:cfRule", NS).get("stopIfTrue"), "1")

    def test_no_overwrite_or_invalid_case(self):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "one.xlsx"
            create_fixture("extra12", output)
            before = output.read_bytes()
            with self.assertRaises(FileExistsError):
                create_fixture("extra12", output)
            self.assertEqual(output.read_bytes(), before)
            with self.assertRaises(ValueError):
                create_fixture("unknown", Path(directory) / "unknown.xlsx")
            with self.assertRaises(ValueError):
                create_fixture("extra12", Path(directory) / "wrong.json")

    def test_catalog_rejects_bool_string_and_nonfinite(self):
        for value in (True, "5", float("nan"), float("inf")):
            with self.subTest(value=value), self.assertRaises(ValueError):
                _validate(replace(EXTRA, values=(value,) + EXTRA.values[1:]))


if __name__ == "__main__":
    unittest.main()
