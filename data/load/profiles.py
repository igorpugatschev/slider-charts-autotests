"""Синтетические входы 21196. Запуск из корня: python3 data/load/profiles.py external."""
import json
import random
import struct
import sys
import tempfile
import zlib
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
from xml.etree import ElementTree as ET

from dense import lines_sheet, parts, rows

PLAN = json.loads(Path("data/load/profiles.json").read_text(encoding="utf8"))
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships"
CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml."
TYPES = "[Content_Types].xml"
BOOK = "xl/workbook.xml"
SHEET = "xl/worksheets/sheet1.xml"
LINKS = "xl/_rels/workbook.xml.rels"


def save(file, entries):
    with ZipFile(file, "x") as out:
        for name, value in entries.items():
            info = ZipInfo(name)
            info.create_system = 0
            out.writestr(info, value, compress_type=ZIP_DEFLATED)


def relation(key, kind, target, mode="Internal"):
    return f'<Relationship Id="{key}" Type="{REL}/{kind}" Target="{target}" TargetMode="{mode}"/>'


def relations(body):
    return f'<Relationships xmlns="{PACKAGE}">{body}</Relationships>'


def override(name, kind):
    return f'<Override PartName="/{name}" ContentType="{kind}+xml"/>'


def insert(entries, name, marker, text):
    token = marker.encode()
    if entries[name].count(token) != 1:
        raise ValueError(f"Шаблон изменился: {name}")
    entries[name] = entries[name].replace(token, text.encode() + token)


def reference(folder):
    save(folder / "Ref.xlsx", {
        TYPES: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
               + override(BOOK, CONTENT+"sheet.main") + override(SHEET, CONTENT+"worksheet") + '</Types>',
        "_rels/.rels": relations(relation("rId1", "officeDocument", BOOK)),
        BOOK: f'<workbook xmlns="{MAIN}" xmlns:r="{REL}"><sheets><sheet name="Base" sheetId="1" r:id="rId1"/></sheets></workbook>',
        LINKS: relations(relation("rId1", "worksheet", "worksheets/sheet1.xml")),
        SHEET: f'<worksheet xmlns="{MAIN}"><sheetData><row r="1"><c r="A1"><v>{PLAN["external"]}</v></c></row></sheetData></worksheet>'
    })


def external(entries):
    link = "xl/externalLinks/externalLink1.xml"
    insert(entries, TYPES, "</Types>", override(link, CONTENT+"externalLink"))
    insert(entries, LINKS, "</Relationships>", relation("rExt", "externalLink", link[3:]))
    marker = "<definedNames>" if b"<definedNames>" in entries[BOOK] else "<calcPr "
    insert(entries, BOOK, marker, '<externalReferences><externalReference r:id="rExt"/></externalReferences>')
    entries[link] = (f'<externalLink xmlns="{MAIN}" xmlns:r="{REL}"><externalBook r:id="rId1">'
                     '<sheetNames><sheetName val="Base"/></sheetNames><sheetDataSet><sheetData sheetId="0">'
                     f'<row r="1"><cell r="A1" t="n"><v>{PLAN["external"]}</v></cell></row>'
                     '</sheetData></sheetDataSet></externalBook></externalLink>')
    entries["xl/externalLinks/_rels/externalLink1.xml.rels"] = relations(
        relation("rId1", "externalLinkPath", "Ref.xlsx", "External"))


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind+data))


def picture(rng, height):
    header = struct.pack(">IIBBBBB", 1000, height, 8, 2, 0, 0, 0)
    pixels = b"".join(b"\0" + rng.randbytes(3000) for _ in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
            chunk(b"IDAT", zlib.compress(pixels, 1)) + chunk(b"IEND", b""))


def images(entries, pictures):
    drawing = "xl/drawings/drawing3.xml"
    sheet = "xl/worksheets/sheet6.xml"
    insert(entries, TYPES, "</Types>", override(sheet, CONTENT+"worksheet") +
           override(drawing, "application/vnd.openxmlformats-officedocument.drawing"))
    insert(entries, TYPES, "<Override PartName=\"/xl/workbook.xml\"", '<Default Extension="png" ContentType="image/png"/>')
    insert(entries, BOOK, "</sheets>", '<sheet name="Images" sheetId="6" r:id="rImages"/>')
    insert(entries, LINKS, "</Relationships>", relation("rImages", "worksheet", sheet[3:]))
    entries[sheet] = f'<worksheet xmlns="{MAIN}" xmlns:r="{REL}"><sheetData/><drawing r:id="rId1"/></worksheet>'
    entries["xl/worksheets/_rels/sheet6.xml.rels"] = relations(relation("rId1", "drawing", "../drawings/drawing3.xml"))
    anchors, refs = [], []
    for i, (image, height) in enumerate(pictures, 1):
        entries[f"xl/media/image{i}.png"] = image
        refs.append(relation(f"rId{i}", "image", f"../media/image{i}.png"))
        anchors.append('<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff>'
                       '<xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
                       f'<xdr:ext cx="12700000" cy="{height*12700}"/><xdr:pic><xdr:nvPicPr>'
                       f'<xdr:cNvPr id="{i}" name="Load{i}"/><xdr:cNvPicPr/></xdr:nvPicPr>'
                       f'<xdr:blipFill><a:blip r:embed="rId{i}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'
                       '<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>'
                       '<xdr:clientData/></xdr:oneCellAnchor>')
    entries["xl/drawings/_rels/drawing3.xml.rels"] = relations("".join(refs))
    entries[drawing] = ('<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '
                        f'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="{REL}">'
                        + "".join(anchors) + "</xdr:wsDr>")


def verify(target, mode, size, names, count):
    with ZipFile(target) as book:
        raw = ET.fromstring(book.read(SHEET))
        end = size+10
        if raw.findtext(f".//{{*}}c[@r='A{end}']/{{*}}v") != str(end):
            raise ValueError("Не совпало число строк")
        expected = {"external": str(end+22), "formulas": str(end+17)}.get(mode)
        if raw.findtext(f".//{{*}}c[@r='C{end}']/{{*}}v") != expected:
            raise ValueError("Неверное контрольное значение")
        if len(ET.fromstring(book.read(BOOK)).findall(".//{*}definedName")) != names:
            raise ValueError("Неверное число имён")
        if len([n for n in book.namelist() if n.startswith("xl/media/")]) != count:
            raise ValueError("Неверное число изображений")
        if mode == "external" and book.read(SHEET).count(b"[1]Base!$A$1") != size:
            raise ValueError("Неверное число внешних формул")


def generate(mode):
    root = Path(".reports")
    root.mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="load-"+mode+"-", dir=root))
    if mode == "external":
        reference(folder)
    sequence = PLAN["steps"]
    data, pictures = [], []
    previous = 0
    rng = random.Random(PLAN["seed"])
    if mode == "images":
        sequence = [(n, 0) for n in PLAN["images"]]
    else:
        delta = PLAN["raw"] + (PLAN["external"] if mode == "external" else 0)
        for row in rows(delta, PLAN["seed"], PLAN["bytes"]):
            if mode == "text":
                row = row.split(b'<c r="C')[0] + b"</row>"
            if mode == "external":
                row = row.replace(b"</f>", b"+[1]Base!$A$1</f>")
            data.append(row)
    with ZipFile("data/pivot-tables/excel/03_percent.xlsx") as source:
        for size, names in sequence:
            if mode == "images":
                height = (size-previous+2)//3
                pictures.append((picture(rng, height), height))
                data.append(f'<row r="{size+10}"><c r="A{size+10}"><v>{size+10}</v></c></row>'.encode())
                previous = size
            entries = dict(parts(source, data, size, names))
            entries[SHEET] = entries[SHEET].replace(b'<c r="D2" s="2"><v>10</v>', b'<c r="D2" s="2"><v>17</v>')
            entries["xl/worksheets/sheet4.xml"] = lines_sheet(entries["xl/worksheets/sheet4.xml"], 202)
            if mode == "external":
                external(entries)
            if mode == "images":
                images(entries, pictures)
            target = folder / f"N{size}_{names}.xlsx"
            save(target, entries)
            verify(target, mode, size, names, len(pictures))
            print(target)


if __name__ == "__main__":
    if len(sys.argv)!=2 or sys.argv[1] not in ("text", "formulas", "external", "images"):
        raise SystemExit("Укажите text, formulas, external или images")
    generate(sys.argv[1])
