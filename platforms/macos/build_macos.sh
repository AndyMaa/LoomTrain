#!/usr/bin/env bash
# Build standalone LoomTrain.app, LoomTrain-macOS.zip, and LoomTrain-macOS.dmg
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
DIST_DIR="$ROOT_DIR/dist/macos"
BUILD_DIR="$ROOT_DIR/build/macos"
APP_BUNDLE="$DIST_DIR/LoomTrain.app"

rm -rf "$APP_BUNDLE" "$BUILD_DIR"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources/backend" "$BUILD_DIR"

echo "[LoomTrain] Compiling native Swift WKWebView desktop launcher..."
swiftc -O \
  -framework Cocoa \
  -framework WebKit \
  "$ROOT_DIR/desktop_app.swift" \
  -o "$APP_BUNDLE/Contents/MacOS/LoomTrain"

cp "$SCRIPT_DIR/Info.plist" "$APP_BUNDLE/Contents/Info.plist"
cp "$ROOT_DIR/server.py" "$APP_BUNDLE/Contents/Resources/backend/server.py"
cp -R "$ROOT_DIR/static" "$APP_BUNDLE/Contents/Resources/backend/static"

# Generate macOS AppIcon.icns dynamically via Pillow + iconutil
ICONSET_DIR="$BUILD_DIR/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"
python3 - "$ICONSET_DIR" <<'PY'
import sys
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(sys.argv[1])
base = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
draw = ImageDraw.Draw(base)
draw.rounded_rectangle([48, 48, 976, 976], radius=232, fill=(59, 130, 246, 255))
draw.rounded_rectangle([68, 68, 956, 956], radius=216, outline=(255, 255, 255, 115), width=14)
draw.rounded_rectangle([264, 264, 760, 760], radius=136, outline=(255, 255, 255, 245), width=68)
draw.ellipse([436, 436, 588, 588], fill=(255, 255, 255, 240))

for size in (16, 32, 128, 256, 512):
    base.resize((size, size), Image.Resampling.LANCZOS).save(out / f"icon_{size}x{size}.png")
    base.resize((size * 2, size * 2), Image.Resampling.LANCZOS).save(out / f"icon_{size}x{size}@2x.png")
PY

if command -v iconutil >/dev/null 2>&1; then
  iconutil -c icns "$ICONSET_DIR" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
fi

if command -v codesign >/dev/null 2>&1; then
  codesign --force --deep --sign - "$APP_BUNDLE" || true
fi

# Package .zip
rm -f "$DIST_DIR/LoomTrain-macOS.zip"
(cd "$DIST_DIR" && ditto -c -k --sequesterRsrc --keepParent "LoomTrain.app" "LoomTrain-macOS.zip")

# Package drag-to-Applications .dmg
DMG_STAGE="$BUILD_DIR/dmg_stage"
rm -rf "$DMG_STAGE" "$DIST_DIR/LoomTrain-macOS.dmg"
mkdir -p "$DMG_STAGE"
cp -R "$APP_BUNDLE" "$DMG_STAGE/LoomTrain.app"
ln -s /Applications "$DMG_STAGE/Applications"
if command -v hdiutil >/dev/null 2>&1; then
  hdiutil create -volname "LoomTrain" -srcfolder "$DMG_STAGE" -ov -format UDZO "$DIST_DIR/LoomTrain-macOS.dmg"
fi

echo "[LoomTrain] Built macOS artifacts in $DIST_DIR:"
ls -lh "$DIST_DIR"
