"""Чистый oracle snapshot/OPC. Никакого управления GUI или изменения источника."""
from __future__ import annotations

import hashlib
import json
import math
import re
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile


def _number(value: object) -> bool:
    return type(value) in (int, float) and math.isfinite(value)


def _color(value: object) -> bool:
    return isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value) is not None


def _rgb(value: str) -> list[int]:
    return [int(value[i:i + 2], 16) for i in (1, 3, 5)]


def _adapt(raw: dict, basis: dict) -> dict:
    if "model" not in raw:
        return raw
    offline = basis.get("offlineProtocol") == "legacy-direct-receipt-v1"
    origin = raw["origin"]
    model = raw["model"]
    return {
        "readOnly": raw.get("readOnly") == "direct serialize; no facade cache sync or setters",
        "directUnchanged": raw.get("directUnchanged"), "chartId": model["id"],
        "sourceSha256": raw.get("sourceSha256"),
        "datasets": [{"values": d["values"], "colors": raw["stored"] if i == 0 else [],
                      "fromTable": bool(d["colors"]) and all(c["colors"][0].get("fromTable") is True for c in d["colors"]),
                      "gradient": model["contexts"]["style"]["useGradient"]} for i, d in enumerate(model["datasets"])],
        "links": model["dataLinks"], "primary": {**origin,
            "visible": origin.get("visible", True if offline else None),
            "unique": origin.get("unique", True if offline else None)},
        "canvas": raw["canvas"],
        "samples": [{"index": s.get("i", s.get("index")), "geometry": s["geometry"],
                     "pixels": s["pixels"]} for s in raw["samples"]],
    }


def compare_snapshot(actual: dict, basis: dict) -> dict:
    """Сравнивает предоставленное evidence; offline protocol никогда не доказывает native."""
    invalid: list[str] = []
    failures: list[str] = []
    review: list[str] = []

    def check(ok: bool, label: str) -> None:
        if not ok:
            invalid.append(label)

    try:
        actual = _adapt(actual, basis)
        check(actual.get("readOnly") is True and actual.get("directUnchanged") is True, "direct-readonly receipt")
        check(isinstance(basis["chartId"], str) and bool(basis["chartId"]) and actual["chartId"] == basis["chartId"], "owned chart ID")
        values, cells = basis["values"], basis["cells"]
        check(isinstance(values, list) and len(values) > 0 and all(_number(v) for v in values) and len(cells) == len(values), "literal basis shape")
        path, address = basis["sourcePath"], basis["range"]
        check(isinstance(path, str) and bool(path.strip()) and isinstance(address, str) and bool(address.strip()), "source basis")
        expected_hash = basis["sourceSha256"]
        check(isinstance(expected_hash, str) and re.fullmatch(r"[0-9a-fA-F]{64}", expected_hash) is not None, "basis source hash")
        # Источник проверяется чтением локального файла; значение никогда не исправляется.
        check(hashlib.sha256(Path(path).read_bytes()).hexdigest().lower() == expected_hash.lower(), "source file hash")
        if actual.get("sourceSha256") is not None:
            check(actual["sourceSha256"].lower() == expected_hash.lower(), "receipt source hash")
        zero_rows = basis["zeroRows"]
        check(type(zero_rows) is int and zero_rows >= 0, "zero row count")
        rows = actual["datasets"]
        check(len(rows) == zero_rows + 1, "dataset count")
        for i, row in enumerate(rows):
            expected = values if i == 0 else [0] * len(values)
            check(isinstance(row["values"], list) and len(row["values"]) == len(expected) and all(_number(n) and n == e for n, e in zip(row["values"], expected)), f"values row {i}")
        links = actual["links"]
        check(len(links) == 1 and links[0]["range"] == address and links[0]["path"].replace('\\', '/') == path.replace('\\', '/'), "source link scope/path")
        origin = actual["primary"]
        check(type(origin["datasetIndex"]) is int and origin["datasetIndex"] == 0 and origin["isSystem"] is False and origin["visible"] is True and origin["unique"] is True, "unique visible origin0")
        row = rows[0]
        check(row["fromTable"] is True and row["gradient"] is False, "fromTable/gradient")
        check(len(row["colors"]) == len(cells) and all(_color(c) for c in row["colors"]), "stored colors shape")
        canvas = actual["canvas"]
        w, h, cw, ch = [canvas[k] for k in ("width", "height", "chartWidth", "chartHeight")]
        check(type(w) is int and w > 0 and type(h) is int and h > 0 and _number(cw) and cw > 0 and _number(ch) and ch > 0, "canvas dimensions")
        samples = actual["samples"]
        indexes = [s["index"] for s in samples]
        check(len(set(indexes)) == len(indexes) and all(type(i) is int and 0 <= i < len(cells) for i in indexes), "sample indexes")
        for i, expected in enumerate(cells):
            color, mode = expected["color"], expected["mode"]
            check(_color(color) and mode in ("exact", "model-only", "quantization-review"), f"oracle {i}")
            def compare_color(channels: list[int], label: str) -> None:
                delta = max(abs(a - b) for a, b in zip(_rgb(color), channels))
                if delta:
                    (review if mode == "quantization-review" and delta == 1 else failures).append(label)
            if _color(row["colors"][i]) and _color(color):
                compare_color(_rgb(row["colors"][i]), f"stored color {i}")
            sample = next((s for s in samples if s["index"] == i), None)
            if values[i] == 0:
                check(mode == "model-only", f"explicit model-only zero {i}")
            if values[i] == 0 or mode == "model-only":
                check(sample is None or sample["pixels"] == [], f"no raster model-only {i}")
                if values[i] == 0 and sample:
                    check(_number(sample["geometry"]["top"]) and sample["geometry"]["top"] == sample["geometry"]["bottom"], f"zero height {i}")
                continue
            check(sample is not None, f"sample missing {i}")
            if sample is None:
                continue
            g = sample["geometry"]
            left, right, top, bottom = [g[k] for k in ("left", "right", "top", "bottom")]
            check(all(_number(v) for v in (left, right, top, bottom)) and 0 <= left < right <= cw and 0 <= top < bottom <= ch, f"segment rect {i}")
            pixels = sample["pixels"]
            check(len(pixels) == 3 and len({(p["x"], p["y"]) for p in pixels}) == 3, f"three probes {i}")
            for p in pixels:
                x, y, rgba = p["x"], p["y"], p["rgba"]
                valid = type(x) is int and type(y) is int and 0 <= x < w and 0 <= y < h and left * w / cw < x + .5 < right * w / cw and top * h / ch < y + .5 < bottom * h / ch and isinstance(rgba, list) and len(rgba) == 4 and all(type(n) is int and 0 <= n <= 255 for n in rgba) and rgba[3] == 255
                check(valid, f"opaque interior probe {i}")
                if valid and _color(color):
                    compare_color(rgba[:3], f"raster color {i}")
    except (KeyError, TypeError, ValueError, IndexError, AttributeError, OSError, OverflowError):
        invalid.append("malformed evidence/basis or unavailable source")
    candidate_cells = basis.get("cells") if isinstance(basis, dict) else None
    modes = [c.get("mode") for c in candidate_cells if isinstance(c, dict)] if isinstance(candidate_cells, list) else []
    coverage = "MODEL_ONLY" if modes and all(m == "model-only" for m in modes) else "MIXED" if "model-only" in modes else "RASTER"
    return {"status": "TEST_PRECONDITION" if invalid else "FAIL" if failures else "QUANTIZATION_REVIEW" if review else "PASS", "issues": invalid + failures + review, "coverage": coverage, "scope": "Только предоставленный snapshot; native выполнение и сохранение не доказываются", "offline": isinstance(basis, dict) and basis.get("offlineProtocol") == "legacy-direct-receipt-v1"}


def read_saved_model(file: Path, chart_id: str) -> dict:
    """Извлекает единственную модель ID из PPTX tags/shape либо XLSX drawing title.

    Идентичные зеркала PPTX допустимы; конфликтующие модели/duplicate ZIP parts нет.
    """
    if not isinstance(chart_id, str) or not chart_id:
        raise ValueError("Нужен непустой chart_id")
    found: list[dict] = []
    with ZipFile(file) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Повтор OPC part")
        for name in names:
            if not (re.fullmatch(r"ppt/(?:tags/tag\d+|slides/slide\d+)\.xml", name) or re.fullmatch(r"xl/drawings/drawing\d+\.xml", name)):
                continue
            root = ET.fromstring(archive.read(name))
            for node in root.iter():
                for text in [*node.attrib.values(), node.text]:
                    if not isinstance(text, str) or not text.lstrip().startswith('{'):
                        continue
                    try:
                        model = json.loads(text, parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Нефинитный JSON")))
                    except (json.JSONDecodeError, ValueError):
                        if chart_id in text:
                            raise ValueError("Повреждённый JSON целевой модели") from None
                        continue
                    if isinstance(model, dict) and model.get("id") == chart_id and "datasets" in model and "chartType" in model:
                        found.append(model)
    distinct = {json.dumps(m, sort_keys=True, ensure_ascii=False, allow_nan=False) for m in found}
    if len(distinct) != 1:
        raise ValueError("Целевая модель отсутствует либо неоднозначна")
    return found[0]
