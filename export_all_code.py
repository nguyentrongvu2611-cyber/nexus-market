from pathlib import Path

# Thư mục gốc dự án (chính là nơi đặt file script này)
ROOT_DIR = Path(__file__).resolve().parent
OUTPUT_FILE = ROOT_DIR / "all_code.txt"

# Các thư mục cần bỏ qua
IGNORE_DIRS = {
    "node_modules",
    "venv",
    ".venv",
    "__pycache__",
    ".git",
    "dist",
    "build",
    ".idea",
    ".vscode",
    "uploads",
}

# Các file nhạy cảm hoặc không cần thiết cần bỏ qua
IGNORE_FILES = {
    ".env",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "all_code.txt",
    "export_all_code.py",
}

# Chỉ lấy các định dạng file mã nguồn
ALLOWED_EXTS = {
    ".py",
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".css",
    ".html",
    ".json",
    ".sql",
    ".ini",
    ".yml",
    ".yaml",
}


def should_skip(path: Path) -> bool:
    for part in path.parts:
        if part in IGNORE_DIRS:
            return True
    if path.name in IGNORE_FILES:
        return True
    if path.suffix.lower() not in ALLOWED_EXTS:
        return True
    return False


def main():
    files = sorted(
        [p for p in ROOT_DIR.rglob("*") if p.is_file() and not should_skip(p)]
    )

    with OUTPUT_FILE.open("w", encoding="utf-8") as out:
        out.write(f"=== PROJECT STRUCTURE ({len(files)} files) ===\n")
        for f in files:
            out.write(f"- {f.relative_to(ROOT_DIR).as_posix()}\n")
        out.write("\n")

        for f in files:
            rel_path = f.relative_to(ROOT_DIR).as_posix()
            out.write("=" * 80 + "\n")
            out.write(f"FILE: {rel_path}\n")
            out.write("=" * 80 + "\n")
            try:
                content = f.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                content = "[Binary or non-UTF8 file skipped]"
            out.write(content)
            if not content.endswith("\n"):
                out.write("\n")
            out.write("\n")

    print(f"✅ Đã xuất {len(files)} file vào: {OUTPUT_FILE}")


if __name__ == "__main__":
    main()