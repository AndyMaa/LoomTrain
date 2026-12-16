#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
RUNTIME_DIR="${HOME}/Library/Application Support/LoomTrain"
mkdir -p "${RUNTIME_DIR}"
PORT="${LOOMTRAIN_PORT:-8787}"
URL="http://127.0.0.1:${PORT}"
PID_FILE="${RUNTIME_DIR}/loomtrain.pid"
LOG_FILE="${RUNTIME_DIR}/server.log"

# 查找带 Pillow 的 Python 3（兼容 Finder 双击时的极简 PATH）
find_python() {
  for cand in \
    "/Library/Frameworks/Python.framework/Versions/3.10/bin/python3" \
    "/Library/Frameworks/Python.framework/Versions/3.11/bin/python3" \
    "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3" \
    "/opt/homebrew/bin/python3" \
    "/usr/local/bin/python3" \
    "$(command -v python3 2>/dev/null || true)"; do
    if [ -n "$cand" ] && [ -x "$cand" ] && "$cand" -c "import PIL" >/dev/null 2>&1; then
      echo "$cand"
      return 0
    fi
  done
  return 1
}

PY="$(find_python || true)"
if [ -z "$PY" ]; then
  echo "未找到已安装 Pillow 的 python3，请先执行: python3 -m pip install pillow"
  exit 1
fi

is_server_healthy() {
  "$PY" -c "import urllib.request,sys
try:
  r=urllib.request.urlopen('http://127.0.0.1:${PORT}/api/health', timeout=1.0)
  body=r.read().decode('utf-8', 'ignore')
  sys.exit(0 if (r.status==200 and '2.2-desktop-antigravity-r6-sse-projects' in body) else 1)
except Exception:
  sys.exit(1)"
}

if is_server_healthy; then
  echo "✓ LoomTrain 最新版本地服务已在运行：${URL}"
else
  # 如果有旧版或失效进程占着端口，先干净停掉再拉起最新版
  pkill -f "training-studio/server.py" 2>/dev/null || true
  sleep 0.3
  echo "正在后台启动 LoomTrain 本地服务（含本地目录扫描 / ZIP直读 / Harness 订阅直连 / SSH 特权）..."
  nohup "$PY" "${APP_DIR}/server.py" > "${LOG_FILE}" 2>&1 < /dev/null &
  echo $! > "${PID_FILE}"

  for _ in $(seq 1 40); do
    if is_server_healthy; then
      break
    fi
    sleep 0.15
  done

  if ! is_server_healthy; then
    echo "启动失败，请查看日志：${LOG_FILE}"
    tail -n 20 "${LOG_FILE}" || true
    exit 1
  fi
  echo "✓ LoomTrain 后台已就绪：${URL}"
fi

# 一键打包成真正的独立原生 macOS 应用（/Applications/LoomTrain.app）并生成标准 DMG 安装包！
SWIFT_SRC="${RUNTIME_DIR}/desktop_app.swift"
if [ -f "${APP_DIR}/desktop_app.swift" ]; then
  cp -f "${APP_DIR}/desktop_app.swift" "${SWIFT_SRC}"
fi

DESKTOP_BIN="${RUNTIME_DIR}/LoomTrainDesktop"
SWIFTC=""
if [ -x "/Library/Developer/CommandLineTools/usr/bin/swiftc" ]; then
  SWIFTC="/Library/Developer/CommandLineTools/usr/bin/swiftc"
elif xcode-select -p >/dev/null 2>&1 && command -v swiftc >/dev/null 2>&1; then
  SWIFTC="$(command -v swiftc)"
fi

if [ -z "$SWIFTC" ]; then
  echo "✗ 未检测到 Apple Swift 编译器，请先执行 xcode-select --install"
  exit 1
fi

SDK_PATH="$(xcrun --show-sdk-path 2>/dev/null || echo /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk)"
echo "正在编译真正的原生 macOS 应用二进制（Apple Silicon 原生 Mach-O，约需 2 秒）..."
"$SWIFTC" -sdk "${SDK_PATH}" -swift-version 5 -O "${SWIFT_SRC}" -o "${DESKTOP_BIN}.tmp" -framework Cocoa -framework WebKit
mv -f "${DESKTOP_BIN}.tmp" "${DESKTOP_BIN}"
chmod +x "${DESKTOP_BIN}"
codesign --force --sign - "${DESKTOP_BIN}" 2>/dev/null || true

# 构建 100% 自包含的独立应用包：/Applications/LoomTrain.app（像 DMG 拖进应用程序一样的独立 App！）
STANDALONE_APP="/Applications/LoomTrain.app"
STAGE_DIR="${RUNTIME_DIR}/stage_dmg"
rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}/LoomTrain.app/Contents/MacOS" "${STAGE_DIR}/LoomTrain.app/Contents/Resources/backend"

cp -f "${DESKTOP_BIN}" "${STAGE_DIR}/LoomTrain.app/Contents/MacOS/LoomTrain"
chmod +x "${STAGE_DIR}/LoomTrain.app/Contents/MacOS/LoomTrain"
cp -f "${APP_DIR}/LoomTrain.app/Contents/Info.plist" "${STAGE_DIR}/LoomTrain.app/Contents/Info.plist"
cp -f "${APP_DIR}/LoomTrain.app/Contents/Resources/AppIcon.icns" "${STAGE_DIR}/LoomTrain.app/Contents/Resources/AppIcon.icns"
cp -f "${APP_DIR}/server.py" "${STAGE_DIR}/LoomTrain.app/Contents/Resources/backend/server.py"
cp -R "${APP_DIR}/static" "${STAGE_DIR}/LoomTrain.app/Contents/Resources/backend/static"
codesign --force --deep --sign - "${STAGE_DIR}/LoomTrain.app" 2>/dev/null || true
xattr -dr com.apple.quarantine "${STAGE_DIR}/LoomTrain.app" 2>/dev/null || true

# 安装到 /Applications/LoomTrain.app（也同步更新桌面目录里的 LoomTrain.app）
rm -rf "${STANDALONE_APP}" 2>/dev/null || true
if cp -R "${STAGE_DIR}/LoomTrain.app" "${STANDALONE_APP}" 2>/dev/null; then
  xattr -dr com.apple.quarantine "${STANDALONE_APP}" 2>/dev/null || true
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "${STANDALONE_APP}" 2>/dev/null || true
  echo "✓ 已自动安装为独立 macOS 应用：${STANDALONE_APP}"
fi

# 同步生成标准 macOS .dmg 安装镜像（含 Applications 快捷方式，可随时双击安装或拷贝给别的 Mac）
DMG_PATH="${APP_DIR}/LoomTrain-macOS.dmg"
ln -s /Applications "${STAGE_DIR}/Applications"
rm -f "${DMG_PATH}"
if hdiutil create -volname "LoomTrain" -srcfolder "${STAGE_DIR}" -ov -format UDZO "${DMG_PATH}" >/dev/null 2>&1; then
  echo "✓ 已生成标准 macOS 安装镜像：${DMG_PATH}"
fi
rm -rf "${STAGE_DIR}"

# 启动真正的独立原生 macOS 应用（绝不打开浏览器）
if [ -d "${STANDALONE_APP}" ]; then
  echo "正在启动原生独立应用：/Applications/LoomTrain.app ..."
  open -a "${STANDALONE_APP}"
else
  open -a "${APP_DIR}/LoomTrain.app"
fi

echo "✓ LoomTrain 原生桌面应用已启动！以后直接在「应用程序」文件夹、聚焦搜索 (Cmd+空格 搜 LoomTrain) 或程序坞即可秒开。"
echo "如需停止后台服务，双击同目录的「停止-LoomTrain.command」即可。"
