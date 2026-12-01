"""Conservative preflight on an exported WeChat game's raw main-package bytes."""
import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path, help="Creator export containing game.json and game.js")
    root = parser.parse_args().build.resolve()
    config = json.loads((root / "game.json").read_text(encoding="utf-8"))
    if not (root / "game.js").is_file():
        parser.error("game.js is missing")
    packages = config.get("subpackages", config.get("subPackages", []))
    excluded = set()
    for entry in packages:
        rel = Path(entry["root"])
        if rel.is_absolute() or ".." in rel.parts or rel == Path("."):
            parser.error(f"invalid subpackage root: {rel}")
        excluded.add((root / rel).resolve())
    skipped_files = {"project.config.json", "project.private.config.json", ".DS_Store"}
    total = sum(file.stat().st_size for file in root.rglob("*")
                if file.is_file() and file.name not in skipped_files
                and not excluded.intersection(file.parents))
    print(f"Main package (raw): {total:,} bytes / {4 * 1024**2:,} bytes")
    raise SystemExit(0 if total < 4 * 1024**2 else 1)


if __name__ == "__main__":
    main()
