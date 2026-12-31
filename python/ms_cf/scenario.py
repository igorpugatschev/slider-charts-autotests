"""CLI подготовки и проверки CF. Offline replay не обозначается GUI/E2E PASS."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .fixtures import create_fixture
from .oracle import compare_snapshot, read_saved_model


def make_basis(manifest: dict, source: Path, chart_id: str, offline: bool = False) -> dict:
    result = {"chartId": chart_id, "sourcePath": str(source.resolve()),
              "sourceSha256": manifest["source_sha256"], "range": manifest["range"],
              "values": manifest["values"], "zeroRows": manifest["zero_rows"],
              "cells": [{"color": c, "mode": m} for c, m in zip(
                  manifest["expected_colors"], manifest["expected_modes"], strict=True)]}
    if offline:
        result["offlineProtocol"] = "legacy-direct-receipt-v1"
    return result


def verify(raw: dict, basis: dict, document: Path | None = None) -> dict:
    result = compare_snapshot(raw, basis)
    result["savedDocument"] = "NOT_RUN"
    if document is not None:
        try:
            saved = read_saved_model(document, basis["chartId"])
            model = raw["model"]
            # Проверяем данные/цвета/link, не нестабильные размеры host preview.
            equal = (saved["datasets"] == model["datasets"] and
                     saved["contexts"]["colorCells"] == model["contexts"]["colorCells"] and
                     saved["dataLinks"] == model["dataLinks"])
            result["savedDocument"] = "MATCH" if equal else "MISMATCH"
            if not equal:
                result["status"] = "TEST_PRECONDITION"
                result["issues"].append("snapshot не соответствует сохранённому документу")
        except (OSError, ValueError, KeyError) as error:
            result["status"] = "TEST_PRECONDITION"
            result["issues"].append("saved model: " + str(error))
            result["savedDocument"] = "UNQUALIFIED"
    result["nativeExecution"] = "NOT_PROVEN_BY_REPLAY"
    return result


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    prepare = sub.add_parser("prepare", help="Создать новую XLSX/manifest без запуска Office")
    prepare.add_argument("--case", required=True, choices=("extra12", "edges20", "custom-scale", "remaining29"))
    prepare.add_argument("--output", type=Path, required=True)
    for name in ("verify", "capture", "reopen"):
        command = sub.add_parser(name)
        command.add_argument("--manifest", type=Path, required=True)
        command.add_argument("--source", type=Path, required=True)
        command.add_argument("--chart-id", required=True)
        command.add_argument("--document", type=Path)
        command.add_argument("--output", type=Path, required=True)
        if name == "verify":
            command.add_argument("--receipt", type=Path, required=True)
            command.add_argument("--legacy-offline", action="store_true")
        else:
            command.add_argument("--endpoint", default="http://127.0.0.1:9335")
            command.add_argument("--editor-file", type=Path, required=True)
            command.add_argument("--gui-slot-owned", action="store_true", required=True)
            if name == "reopen":
                command.add_argument("--host", choices=("excel", "powerpoint"), required=True)
                command.add_argument("--host-pid", type=int, required=True)
                command.add_argument("--host-start-utc", required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Output уже существует; перезапись запрещена")
    try:
        if args.command == "prepare":
            destination = args.output.with_suffix(".manifest.json")
            if destination.exists():
                raise ValueError("Manifest уже существует")
            args.output.parent.mkdir(parents=True, exist_ok=True)
            manifest = create_fixture(args.case, args.output)
            with destination.open("x", encoding="utf-8") as stream:
                json.dump(manifest, stream, ensure_ascii=False, indent=2)
            print(json.dumps(manifest, ensure_ascii=False))
            return 0
        manifest = json.loads(args.manifest.read_text(encoding="utf-8-sig"))
        basis = make_basis(manifest, args.source, args.chart_id, getattr(args, "legacy_offline", False))
        if args.command in ("capture", "reopen"):
            if args.command == "reopen":
                if not args.document:
                    raise ValueError("Для native reopen нужен exact --document")
                from .native_windows import NativeOffice
                owner = NativeOffice(args.host, args.host_pid, args.document, args.chart_id, args.host_start_utc)
                try:
                    owner.reopen_editor()
                finally:
                    owner.release()
            from .capture import capture_snapshot
            raw = capture_snapshot(args.endpoint, args.editor_file, args.chart_id,
                                   args.source, args.output.with_suffix(".receipt.json"))
        else:
            raw = json.loads(args.receipt.read_text(encoding="utf-8-sig"))
        result = verify(raw, basis, args.document)
        if args.command == "reopen":
            result["nativeExecution"] = "HOST_API_SELECTION_NATIVE_RIBBON_EDIT_CAPTURE"
            result["processRestart"] = "NOT_RUN_BY_THIS_COMMAND"
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
        print(json.dumps(result, ensure_ascii=False))
        return {"PASS": 0, "FAIL": 1, "TEST_PRECONDITION": 2, "QUANTIZATION_REVIEW": 3}[result["status"]]
    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as error:
        print(json.dumps({"status": "TEST_PRECONDITION", "error": str(error)}, ensure_ascii=False))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
