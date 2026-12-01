"""Attach the classroom bridge to a generated Cocos Creator iOS application target."""
import argparse
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
FINALIZE = re.compile(r"^[ \t]*cc_ios_after_target\s*\(\s*\"?\$\{EXECUTABLE_NAME\}\"?\s*\)[^\r\n]*$", re.M)


def configure(project: Path) -> bool:
    if not project.is_file():
        raise ValueError(f"没有找到 {project}。请先从 Creator 导出 iOS 工程。")
    # Use relative paths so both the repository and the generated project can be moved together.
    module = ROOT / "platform/ios/ClassroomBridge.cmake"
    relative = Path(os.path.relpath(module, project.parent)).as_posix()
    include = 'include("${CMAKE_CURRENT_LIST_DIR}/' + relative + '")'
    raw = project.read_bytes()
    text = raw.decode("utf-8")
    if include in text.splitlines():
        return False
    newline = "\r\n" if "\r\n" in text else "\n"
    matches = list(FINALIZE.finditer(text.replace("\r\n", "\n")))
    if len(matches) != 1:
        raise ValueError("未找到唯一的 cc_ios_after_target 调用，请检查 Creator 导出的 iOS CMakeLists.txt。")
    normalized = text.replace("\r\n", "\n")
    end = matches[0].end()
    updated = normalized[:end] + "\n" + include + normalized[end:]
    with NamedTemporaryFile(dir=project.parent, delete=False) as temp:
        destination = Path(temp.name)
        try:
            temp.write(updated.replace("\n", newline).encode("utf-8"))
            temp.flush()
            os.chmod(temp.name, project.stat().st_mode)
            os.replace(temp.name, project)
        finally:
            destination.unlink(missing_ok=True)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cmake", type=Path, default=ROOT / "client/native/engine/ios/CMakeLists.txt")
    project = parser.parse_args().cmake.resolve()
    try:
        changed = configure(project)
    except (ValueError, OSError) as exc:
        parser.exit(1, f"{exc}\n")
    print(("已接入 iOS 原生桥 · " if changed else "iOS 原生桥已就绪 · ") + str(project))


if __name__ == "__main__":
    main()
