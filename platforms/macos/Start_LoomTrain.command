#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
PORT="${LOOMTRAIN_PORT:-8787}"

echo "[LoomTrain] Starting macOS server on http://127.0.0.1:${PORT} (pass --lan to pair Android phone)"
(sleep 1.2 && open "http://127.0.0.1:${PORT}/") &
exec python3 "$ROOT_DIR/server.py" --port "$PORT" "$@"
