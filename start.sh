#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PORT="${LOOMTRAIN_PORT:-8787}"
echo "启动 LoomTrain 可视化模型训练台 -> http://127.0.0.1:${PORT}"
exec python3 server.py
