#!/usr/bin/env python3
"""Sync static/ web assets into platforms/android/app/src/main/assets/."""
import shutil
from pathlib import Path

ANDROID_DIR = Path(__file__).resolve().parent
ROOT_DIR = ANDROID_DIR.parent.parent
SRC_STATIC = ROOT_DIR / "static"
DST_ASSETS = ANDROID_DIR / "app" / "src" / "main" / "assets"


def main() -> None:
    if DST_ASSETS.exists():
        shutil.rmtree(DST_ASSETS)
    shutil.copytree(SRC_STATIC, DST_ASSETS)
    print(f"Synced {SRC_STATIC} -> {DST_ASSETS}")


if __name__ == "__main__":
    main()
