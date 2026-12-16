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

# Use the official LoomTrain AppIcon.icns directly (keep icon identical across releases)
if [ -f "$SCRIPT_DIR/AppIcon.icns" ]; then
  cp -f "$SCRIPT_DIR/AppIcon.icns" "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
else
  echo "ERROR: Missing $SCRIPT_DIR/AppIcon.icns" >&2
  exit 1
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
