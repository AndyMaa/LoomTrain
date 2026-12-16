#!/usr/bin/env bash
# LoomTrain Android Termux Full Python Backend Launcher
# Usage on Android Termux:
#   pkg update && pkg install -y python python-pillow
#   bash platforms/android/start_termux.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
PORT="${LOOMTRAIN_PORT:-8787}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "[LoomTrain] Installing Python 3 in Termux..."
  pkg update -y && pkg install -y python
fi

if ! python3 -c "import PIL" >/dev/null 2>&1; then
  echo "[LoomTrain] Installing Pillow in Termux..."
  pkg install -y python-pillow || python3 -m pip install pillow
fi

echo "[LoomTrain] Starting Android Termux Studio -> http://127.0.0.1:${PORT}"
if command -v termux-open-url >/dev/null 2>&1; then
  (sleep 1.5 && termux-open-url "http://127.0.0.1:${PORT}/") &
fi

exec python3 "$ROOT_DIR/server.py" --host 127.0.0.1 --port "$PORT"
