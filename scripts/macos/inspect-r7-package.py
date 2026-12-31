"""Создаёт reference payload из pkg задачи; installer scripts не выполняются."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile


def asset_path(name: str) -> str:
    p = PurePosixPath(name)
    if not name or p.is_absolute() or ".." in p.parts or "\\" in name:
        raise ValueError("Небезопасный путь payload")
    if re.search(r"(^|/)(\.env(?:\..*)?|auth\.json|.*(?:secret|token).*|.*\.(?:key|pem))$", name, re.I):
        raise ValueError("Секретный путь запрещён для payload reference")
    return p.as_posix()


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def one(root: Path, name: str) -> Path:
    matches = [p for p in root.rglob(name) if p.is_file()]
    if len(matches) != 1:
        raise ValueError(f"Ожидался один {name}, найдено {len(matches)}")
    return matches[0]


def inspect(package: Path, output: Path, kind: str) -> dict:
    subprocess.run(["/usr/sbin/pkgutil", "--expand-full", str(package), str(output)], check=True, capture_output=True)
    info = ET.parse(one(output, "PackageInfo")).getroot().attrib
    expected = {"r7": "ru.slider-ai.diagram.r7-office", "ms": "ru.slider-ai.diagram.ms-office"}[kind]
    if info.get("identifier") != expected:
        raise ValueError(f"Неверный package identifier для {kind}")
    service = one(output, "slider-diagram-macos")
    result = {"kind": kind, "packageName": package.name, "packageVersion": info["version"],
              "packageSha256": digest(package.read_bytes()), "sha256": digest(service.read_bytes())}
    if kind == "r7":
        with zipfile.ZipFile(one(output, "slider.plugin")) as archive:
            config = json.loads(archive.read("config.json"))
            assets = [{"path": asset_path(item.filename), "sha256": digest(archive.read(item))}
                      for item in archive.infolist() if not item.is_dir()]
        if not assets or len({a["path"] for a in assets}) != len(assets):
            raise ValueError("Пустой либо дублированный payload")
        result["plugin"] = {"version": config["version"], "guid": config["guid"],
                            "files": sorted(assets, key=lambda a: a["path"])}
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("r7_package", type=Path)
    parser.add_argument("--ms-package", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="slider-payload-") as temporary:
        root = Path(temporary)
        r7 = inspect(args.r7_package.resolve(), root / "r7", "r7")
        services = [{k: v for k, v in r7.items() if k != "plugin"}]
        if args.ms_package:
            services.append(inspect(args.ms_package.resolve(), root / "ms", "ms"))
        reference = {"schemaVersion": 1, "sourceTask": 28554,
                     "r7PackageSha256": r7["packageSha256"], "plugin": r7["plugin"], "services": services}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(reference, ensure_ascii=False, indent=2) + "\n")
    print(f"Reference: {len(reference['plugin']['files'])} plugin files, {len(services)} service variants -> {args.output}")


if __name__ == "__main__":
    main()
