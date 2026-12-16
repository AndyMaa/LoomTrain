#!/usr/bin/env python3
"""将 static/ 打包成零依赖、跨平台（macOS / Windows / Android 浏览器）双击即用的单文件离线 HTML。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
OUT = ROOT / "LoomTrain-离线单文件版.html"

SCRIPT_FILES = [
    "offline-engine.js",
    "libraries-fx.js",
    "liquid-glass.js",
    "i18n-tips.js",
    "i18n.js",
    "explore-catalog.js",
    "app.js",
]


def build() -> None:
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    css = (STATIC / "styles.css").read_text(encoding="utf-8")

    html = html.replace(
        '<link rel="manifest" href="/manifest.webmanifest">\n',
        "",
    )
    html = html.replace(
        '<link rel="stylesheet" href="/styles.css">',
        f"<style>\n{css}\n</style>",
        1,
    )

    for fname in SCRIPT_FILES:
        src = (STATIC / fname).read_text(encoding="utf-8").replace("</script>", "<\\/script>")
        tag = f'<script src="/{fname}"></script>'
        if tag in html:
            html = html.replace(tag, f"<script>\n{src}\n</script>", 1)

    OUT.write_text(html, encoding="utf-8")
    print(f"已生成纯离线单文件版：{OUT} ({OUT.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    build()
