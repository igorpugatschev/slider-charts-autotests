"""Повторяемые stdlib XLSX fixtures; ожидаемые цвета заданы литералами native reference.

Генерация не запускает Office и не доказывает native PASS новой книги.
"""
from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
import math
from pathlib import Path
from typing import Literal, TypedDict
from xml.etree import ElementTree as ET
from zipfile import ZIP_STORED, ZipFile, ZipInfo

BASE, RED, BLUE, GREEN = "#123456", "#FF0000", "#0000FF", "#00FF00"
NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"
CONTENT = "http://schemas.openxmlformats.org/package/2006/content-types"
Mode = Literal["exact", "model-only", "quantization-review"]


class FixtureManifest(TypedDict):
    scenario: str
    sheet: str
    range: str
    values: list[int | float]
    zero_rows: int
    control_values: list[list[int]]
    expected_colors: list[str]
    expected_modes: list[Mode]
    case_ids: list[str]
    source_sha256: str
    status: str
    oracle_basis: str


@dataclass(frozen=True)
class Rule:
    scope: str
    kind: str
    priority: int
    fill: str | None = RED
    attrs: tuple[tuple[str, str], ...] = ()
    formulas: tuple[str, ...] = ()
    font: str | None = None
    scale_values: tuple[int, ...] = ()
    scale_colors: tuple[str, ...] = ()


@dataclass(frozen=True)
class Scenario:
    values: tuple[int | float, ...]
    colors: tuple[str, ...]
    case_ids: tuple[str, ...]
    rules: tuple[Rule, ...]
    modes: tuple[Mode, ...] = ()
    oracle_basis: str = "Независимый native Excel DisplayFormat reference от 15.10.2026; новая книга NATIVE_NOT_RUN"


def _ids(*groups: tuple[str, int]) -> tuple[str, ...]:
    return tuple(name for name, count in groups for _ in range(count))


def _compare(scope: str, operator: str, operands: tuple[str, ...], priority: int, fill: str = RED) -> Rule:
    return Rule(scope, "cellIs", priority, fill, (("operator", operator),), operands)


EXTRA = Scenario(
    (5, 5, 8, 2, 5, 8, 2, 5, 8, 15, 25, 12),
    (BASE, BASE, RED, BASE, BASE, RED, BASE, RED, RED, RED, RED, BASE),
    _ids(("unique-values", 3), ("above-average-strict", 3), ("above-average-inclusive", 3), ("contains-text-5", 3)),
    (
        Rule("B2:D2", "uniqueValues", 1),
        Rule("E2:G2", "aboveAverage", 2, attrs=(("aboveAverage", "1"), ("equalAverage", "0"))),
        Rule("H2:J2", "aboveAverage", 3, attrs=(("aboveAverage", "1"), ("equalAverage", "1"))),
        Rule("K2:M2", "containsText", 4, attrs=(("operator", "containsText"), ("text", "5")), formulas=('NOT(ISERROR(SEARCH("5",K2)))',)),
    ),
)
EDGES = Scenario(
    (2, 5, 8, 2, 5, 8, 2, 5, 8, 2, 5, 8, 9, 9, 7, 0, 5, 10, 5, 5),
    (BASE, BASE, RED, BASE, BASE, RED, RED, RED, RED, RED, BASE, BASE, RED, RED, BASE, "#000000", "#7F7F7F", "#FFFFFF", RED, RED),
    _ids(("top10-percent", 3), ("top34-percent", 3), ("top100-percent", 3), ("bottom10-percent", 3), ("ties-top1", 3), ("two-point-scale", 3), ("font-stop-true", 1), ("font-stop-false", 1)),
    (
        Rule("B2:D2", "top10", 1, attrs=(("percent", "1"), ("rank", "10"))),
        Rule("E2:G2", "top10", 2, attrs=(("percent", "1"), ("rank", "34"))),
        Rule("H2:J2", "top10", 3, attrs=(("percent", "1"), ("rank", "100"))),
        Rule("K2:M2", "top10", 4, attrs=(("percent", "1"), ("bottom", "1"), ("rank", "10"))),
        Rule("N2:P2", "top10", 5, attrs=(("rank", "1"),)),
        Rule("Q2:S2", "colorScale", 6, None, scale_values=(0, 10), scale_colors=("#000000", "#FFFFFF")),
        Rule("T2", "cellIs", 7, None, (("stopIfTrue", "1"), ("operator", "equal")), ("5",), BLUE),
        _compare("T2", "equal", ("5",), 8),
        Rule("U2", "cellIs", 9, None, (("stopIfTrue", "0"), ("operator", "equal")), ("5",), BLUE),
        _compare("U2", "equal", ("5",), 10),
    ),
    modes=("exact",) * 15 + ("model-only", "quantization-review", "exact", "exact", "exact"),
)
CUSTOM = Scenario(
    (2, 4, 8, 0, 0, 0, 0),
    ("#007F80", GREEN, "#A95600", BASE, BASE, BASE, BASE),
    _ids(("custom-numeric-scale", 3), ("padding-outside-scope", 4)),
    (Rule("B2:D2", "colorScale", 1, None, scale_values=(0, 4, 10), scale_colors=(BLUE, GREEN, RED)),),
    modes=("quantization-review", "exact", "quantization-review") + ("model-only",) * 4,
)

REMAINING = Scenario(
    (3, 2, 1, 4, 5, 6, 1, 2, 3, 5, 6, 7, 2, 5, 6, 1, 3, 7, 5, 5, 2, 5, 8, 2, 5, 8, 5, 5, 8),
    (RED, BASE, BASE, RED, BASE, RED, RED, BASE, BASE, BASE, BASE, RED, BLUE, RED, RED, BLUE, BLUE, RED, BASE, BASE, BLUE, GREEN, RED, BASE, BASE, RED, RED, RED, BASE),
    _ids(("no-match", 3), ("not-equal", 3), ("not-between-low", 3), ("not-between-high", 3), ("reverse-priority", 3), ("priority-extra-boundaries", 3), ("outside-scope", 2), ("color-scale", 3), ("top-one", 3), ("duplicates", 3)),
    (
        _compare("B2:D2", "greaterThan", ("2",), 10),
        _compare("E2:G2", "notEqual", ("5",), 20),
        _compare("H2:J2", "notBetween", ("2", "6"), 30),
        _compare("K2:M2", "notBetween", ("2", "6"), 40),
        _compare("N2:P2", "lessThan", ("6",), 60, BLUE),
        _compare("N2:P2", "greaterThan", ("2",), 50),
        _compare("Q2:S2", "lessThan", ("6",), 70, BLUE),
        _compare("Q2:S2", "greaterThan", ("2",), 80),
        Rule("V2:X2", "colorScale", 90, None, scale_values=(2, 5, 8), scale_colors=(BLUE, GREEN, RED)),
        Rule("Y2:AA2", "top10", 100, attrs=(("rank", "1"), ("percent", "0"), ("bottom", "0"))),
        Rule("AB2:AD2", "duplicateValues", 110),
    ),
    oracle_basis="Литералы OOXML и ранее ограниченный native Slider batch29. Новый fg+bg fixture требует отдельного native Excel reference; NATIVE_NOT_RUN",
)

CATALOG: dict[str, Scenario] = {"extra12": EXTRA, "edges20": EDGES, "custom-scale": CUSTOM, "remaining29": REMAINING}


def _column(number: int) -> str:
    result = ""
    while number:
        number, remainder = divmod(number - 1, 26)
        result = chr(65 + remainder) + result
    return result


def _xml(element: ET.Element) -> bytes:
    return ET.tostring(element, encoding="utf-8", xml_declaration=True)


def _tag(name: str) -> str:
    return f"{{{NS}}}{name}"


def _fill(parent: ET.Element, color: str) -> None:
    pattern = ET.SubElement(ET.SubElement(parent, _tag("fill")), _tag("patternFill"), patternType="solid")
    ET.SubElement(pattern, _tag("fgColor"), rgb="FF" + color[1:])
    ET.SubElement(pattern, _tag("bgColor"), rgb="FF" + color[1:])


def _validate(scenario: Scenario) -> None:
    length = len(scenario.values)
    if length < 7 or len(scenario.colors) != length or len(scenario.case_ids) != length:
        raise ValueError("Размер каталога не согласован; нужно не менее семи категорий")
    if any(type(value) not in (int, float) or not math.isfinite(value) for value in scenario.values):
        raise ValueError("Требуются конечные числа: bool и строки запрещены")
    if scenario.modes and len(scenario.modes) != length:
        raise ValueError("Размер expected_modes не совпадает с values")


def _parts(scenario: Scenario) -> dict[str, bytes]:
    styles = ET.Element(_tag("styleSheet"))
    fonts = ET.SubElement(styles, _tag("fonts"), count="1")
    font = ET.SubElement(fonts, _tag("font"))
    ET.SubElement(font, _tag("sz"), val="11")
    ET.SubElement(font, _tag("name"), val="Calibri")
    fills = ET.SubElement(styles, _tag("fills"), count="3")
    for pattern in ("none", "gray125"):
        ET.SubElement(ET.SubElement(fills, _tag("fill")), _tag("patternFill"), patternType=pattern)
    # _fill создаёт обёртку fill внутри переданного родителя.
    _fill(fills, BASE)
    borders = ET.SubElement(styles, _tag("borders"), count="1")
    ET.SubElement(borders, _tag("border"))
    xfs = ET.SubElement(styles, _tag("cellStyleXfs"), count="1")
    ET.SubElement(xfs, _tag("xf"), numFmtId="0", fontId="0", fillId="0", borderId="0")
    cells = ET.SubElement(styles, _tag("cellXfs"), count="2")
    for fill_id in (0, 2):
        ET.SubElement(cells, _tag("xf"), numFmtId="0", fontId="0", fillId=str(fill_id), borderId="0", xfId="0", applyFill="1")
    cell_styles = ET.SubElement(styles, _tag("cellStyles"), count="1")
    ET.SubElement(cell_styles, _tag("cellStyle"), name="Normal", xfId="0", builtinId="0")
    dxfs = ET.SubElement(styles, _tag("dxfs"), count="0")
    sheet = ET.Element(_tag("worksheet"))
    last = _column(len(scenario.values) + 1)
    ET.SubElement(sheet, _tag("dimension"), ref=f"A1:{last}4")
    data = ET.SubElement(sheet, _tag("sheetData"))
    for row_index in range(1, 5):
        row = ET.SubElement(data, _tag("row"), r=str(row_index))
        for column_index in range(1, len(scenario.values) + 2):
            address = f"{_column(column_index)}{row_index}"
            if row_index == 1 or column_index == 1:
                cell = ET.SubElement(row, _tag("c"), r=address, t="inlineStr")
                text = ("Проверка" if column_index == 1 else f"{scenario.case_ids[column_index - 2]}:{column_index - 1}") if row_index == 1 else ("Данные" if row_index == 2 else f"Нулевой ряд {row_index - 2}")
                ET.SubElement(ET.SubElement(cell, _tag("is")), _tag("t")).text = text
            else:
                attrs = {"r": address, "t": "n"}
                if row_index == 2:
                    attrs["s"] = "1"
                cell = ET.SubElement(row, _tag("c"), attrs)
                value = scenario.values[column_index - 2] if row_index == 2 else 0
                ET.SubElement(cell, _tag("v")).text = str(value)
    scopes: dict[str, ET.Element] = {}
    for rule in scenario.rules:
        if rule.scope not in scopes:
            scopes[rule.scope] = ET.SubElement(sheet, _tag("conditionalFormatting"), sqref=rule.scope)
        attrs = {"type": rule.kind, "priority": str(rule.priority), **dict(rule.attrs)}
        if rule.fill or rule.font:
            attrs["dxfId"] = str(len(dxfs))
            dxf = ET.SubElement(dxfs, _tag("dxf"))
            if rule.font:
                ET.SubElement(ET.SubElement(dxf, _tag("font")), _tag("color"), rgb="FF" + rule.font[1:])
            if rule.fill:
                _fill(dxf, rule.fill)
        element = ET.SubElement(scopes[rule.scope], _tag("cfRule"), attrs)
        for formula in rule.formulas:
            ET.SubElement(element, _tag("formula")).text = formula
        if rule.scale_values:
            scale = ET.SubElement(element, _tag("colorScale"))
            for value in rule.scale_values:
                ET.SubElement(scale, _tag("cfvo"), type="num", val=str(value))
            for color in rule.scale_colors:
                ET.SubElement(scale, _tag("color"), rgb="FF" + color[1:])
    dxfs.set("count", str(len(dxfs)))
    workbook = ET.Element(_tag("workbook"))
    sheets = ET.SubElement(workbook, _tag("sheets"))
    ET.SubElement(sheets, _tag("sheet"), {"name": "Данные", "sheetId": "1", f"{{{REL}}}id": "rId1"})
    ET.SubElement(workbook, _tag("calcPr"), calcId="191029", fullCalcOnLoad="1")
    relationships = ET.Element(f"{{{PKG}}}Relationships")
    for identity, kind, target in (("rId1", "worksheet", "worksheets/sheet1.xml"), ("rId2", "styles", "styles.xml")):
        ET.SubElement(relationships, f"{{{PKG}}}Relationship", Id=identity, Type=f"{REL}/{kind}", Target=target)
    package_rels = ET.Element(f"{{{PKG}}}Relationships")
    ET.SubElement(package_rels, f"{{{PKG}}}Relationship", Id="rId1", Type=f"{REL}/officeDocument", Target="xl/workbook.xml")
    content = ET.Element(f"{{{CONTENT}}}Types")
    ET.SubElement(content, f"{{{CONTENT}}}Default", Extension="rels", ContentType="application/vnd.openxmlformats-package.relationships+xml")
    ET.SubElement(content, f"{{{CONTENT}}}Default", Extension="xml", ContentType="application/xml")
    for name, kind in (("workbook.xml", "sheet.main"), ("worksheets/sheet1.xml", "worksheet"), ("styles.xml", "styles")):
        ET.SubElement(content, f"{{{CONTENT}}}Override", PartName=f"/xl/{name}", ContentType=f"application/vnd.openxmlformats-officedocument.spreadsheetml.{kind}+xml")
    return {"[Content_Types].xml": _xml(content), "_rels/.rels": _xml(package_rels), "xl/workbook.xml": _xml(workbook), "xl/_rels/workbook.xml.rels": _xml(relationships), "xl/styles.xml": _xml(styles), "xl/worksheets/sheet1.xml": _xml(sheet)}


def create_fixture(case_name: str, output: Path) -> FixtureManifest:
    """Создать новую XLSX-книгу без перезаписи; вернуть переносимый manifest.

    Поддерживаются extra12, edges20, custom-scale, remaining29. Cross-positive
    намеренно отсутствует до независимой native-квалификации его x14 структуры.
    """
    if case_name not in CATALOG:
        raise ValueError(f"Неизвестный сценарий: {case_name}")
    if not isinstance(output, Path) or output.suffix.lower() != ".xlsx":
        raise ValueError("output должен быть Path с расширением .xlsx")
    scenario = CATALOG[case_name]
    _validate(scenario)
    buffer = BytesIO()
    # Без сжатия: байты не зависят от версии zlib между Windows и Mac.
    with ZipFile(buffer, "w", compression=ZIP_STORED) as archive:
        for name, content in sorted(_parts(scenario).items()):
            info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_STORED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content)
    content = buffer.getvalue()
    # Режим xb защищает от гонки писателей; родительский каталог задаёт caller.
    with output.open("xb") as stream:
        stream.write(content)
    modes = list(scenario.modes or tuple("model-only" if value == 0 else "exact" for value in scenario.values))
    return {
        "scenario": case_name, "sheet": "Данные", "range": f"A1:{_column(len(scenario.values) + 1)}4",
        "values": list(scenario.values), "zero_rows": 2, "control_values": [[0] * len(scenario.values) for _ in range(2)],
        "expected_colors": list(scenario.colors), "expected_modes": modes, "case_ids": list(scenario.case_ids),
        "source_sha256": sha256(content).hexdigest(), "status": "NATIVE_NOT_RUN", "oracle_basis": scenario.oracle_basis,
    }
