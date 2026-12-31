"""Восстановление книг LL-03 из обезличенных частей OOXML и двух общих PNG."""
import json
from pathlib import Path
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


if __name__ == "__main__":
    media = Path("data/load/media")
    plan = json.loads((media / "images.json").read_text(encoding="utf8"))
    images = {size[0]: (media / f"{size}.png").read_bytes() for size in ("large", "small")}
    root = Path(".reports")
    root.mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="ll03-", dir=root))
    for mb in (10, 20, 25, 30, 35, 50):
        target = folder / f"Book{mb}.xlsx"
        with ZipFile(media / f"Book{mb}.zip") as parts, ZipFile(target, "x") as out:
            for name in parts.namelist():
                out.writestr(ZipInfo(name), parts.read(name), compress_type=ZIP_DEFLATED)
            for i, key in enumerate(plan[target.name], 1):
                out.writestr(ZipInfo(f"xl/media/image{i}.png"), images[key], compress_type=ZIP_DEFLATED)
        print(target, target.stat().st_size)
