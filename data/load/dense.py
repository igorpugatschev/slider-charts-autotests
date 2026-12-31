"""Подготовка синтетических книг FB-21196. Запуск из корня проекта."""
import base64
import hashlib
import json
from pathlib import Path
import random
import sys
import tempfile
from itertools import islice
from xml.etree import ElementTree
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


def rows(delta=10, seed=21196, width=960):
    rng = random.Random(seed)
    for i in range(11, 51011):
        text = base64.b64encode(rng.randbytes(width)).decode()
        yield (f'<row r="{i}"><c r="A{i}"><v>{i}</v></c>'
               f'<c r="B{i}" t="inlineStr"><is><t>{text}</t></is></c>'
               f'<c r="C{i}"><f>A{i}+D$2</f><v>{i+delta}</v></c></row>').encode()


def parts(source, lines, count, names):
    for name in source.namelist():
        value = source.read(name)
        if name == "xl/worksheets/sheet1.xml":
            value = value.replace(b'A1:E9"', f'A1:E{count+10}"'.encode(), 1)
            value = value.replace(b'</sheetData>', b''.join(lines[:count]) + b'</sheetData>')
        if name == "xl/workbook.xml" and names:
            definitions = ''.join(
                f'<definedName name="FB_{j}">Raw!$A${j+11}</definedName>'
                for j in range(names))
            value = value.replace(b'</sheets>', f'</sheets><definedNames>{definitions}</definedNames>'.encode())
        yield name, value


def series():
    plan = json.loads(Path("data/load/series.json").read_text(encoding="utf8"))
    root = Path(".reports")
    root.mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="fb21196-", dir=root))
    lines = list(rows())
    with ZipFile("data/pivot-tables/excel/03_percent.xlsx") as source:
        for count, names, expected in plan:
            target = folder / f"FB{count}_{names}.xlsx"
            with ZipFile(target, "x") as out:
                for name, value in parts(source, lines, count, names):
                    info = ZipInfo(name)
                    info.create_system = 0
                    out.writestr(info, value, compress_type=ZIP_DEFLATED)
            with ZipFile(target) as result:
                digest = hashlib.sha256()
                for name in sorted(result.namelist()):
                    digest.update(name.encode() + b"\0" + hashlib.sha256(result.read(name)).digest())
                if digest.hexdigest() != expected:
                    raise ValueError(f"Содержимое отличается от прогона 98998: {target}")
            print(target)


def lines_sheet(xml, first):
    if b'<dimension ref="A1:F3"/>' not in xml:
        raise ValueError("Изменился шаблон Lines")
    header, body = xml.split(b'<sheetData>')
    _, tail = body.split(b'</sheetData>')
    cells = []
    for row in range(1, 11):
        cells.append(f'<row r="{row}">')
        for column, letter in enumerate("ABCDEFGHIJ", 1):
            ref = f"{letter}{row}"
            if column == 1 or row == 1:
                label = "Series" if ref == "A1" else (f"Row{row}" if column == 1 else f"Col{column}")
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{label}</t></is></c>')
            else:
                value = first if ref == "B2" else row * 100 + column
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
        cells.append('</row>')
    return header.replace(b'A1:F3', b'A1:J10') + b'<sheetData>' + ''.join(cells).encode() + b'</sheetData>' + tail


def check_bulk(target, book, first):
    with ZipFile(target) as result:
        workbook = ElementTree.fromstring(result.read("xl/workbook.xml"))
        sheet = ElementTree.fromstring(result.read("xl/worksheets/sheet4.xml"))
        raw = ElementTree.fromstring(result.read("xl/worksheets/sheet1.xml"))
        if raw.findtext(".//{*}c[@r='D2']/{*}v") != "17":
            raise ValueError("Неверное значение Raw!D2")
        names = workbook.findall(".//{*}definedName")
        if workbook.findall(".//{*}sheet")[3].get("name") != "Lines":
            raise ValueError("Нет листа Lines на ожидаемой позиции")
        if len(names) != book["names"] or len(raw.findall(".//{*}f")) != book["rows"]:
            raise ValueError("Число имён или формул не совпало")
        values = {c.get("r"): c.findtext("{*}v") for c in sheet.findall(".//{*}c")}
        if len(values) != 100 or values["B2"] != str(first) or values["J10"] != "1010":
            raise ValueError("Неверные данные Lines")
        end = book["rows"] + 10
        if raw.findtext(f".//{{*}}c[@r='C{end}']/{{*}}v") != str(end + 17):
            raise ValueError("Не пересчитана последняя формула")


def bulk():
    recipe = json.loads(Path("data/regression/28670/bulk-links.json").read_text(encoding="utf8"))
    root = Path(".reports")
    root.mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="bulk28670-", dir=root))
    count = max(book["rows"] for book in recipe["books"])
    lines = list(islice(rows(17), count))
    with ZipFile("data/pivot-tables/excel/03_percent.xlsx") as source:
        for book in recipe["books"]:
            for prefix, key in (("U", "before"), ("N", "after")):
                target = folder / f'{prefix}{book["rows"]}_{book["names"]}.xlsx'
                with ZipFile(target, "x", compression=ZIP_DEFLATED) as out:
                    for name, value in parts(source, lines, book["rows"], book["names"]):
                        if name == "xl/worksheets/sheet1.xml":
                            value = value.replace(b'<c r="D2" s="2"><v>10</v>', b'<c r="D2" s="2"><v>17</v>')
                        if name == "xl/worksheets/sheet4.xml":
                            value = lines_sheet(value, recipe[key])
                        info = ZipInfo(name)
                        info.create_system = 0
                        out.writestr(info, value, compress_type=ZIP_DEFLATED)
                check_bulk(target, book, recipe[key])
                print(target, hashlib.sha256(target.read_bytes()).hexdigest())


if __name__ == "__main__":
    if sys.argv[1:] == ["--bulk"]:
        bulk()
    elif not sys.argv[1:]:
        series()
    else:
        raise SystemExit("Допустим только параметр --bulk")
