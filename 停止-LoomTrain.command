#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
RUNTIME_DIR="${HOME}/Library/Application Support/LoomTrain"
PID_FILE="${RUNTIME_DIR}/loomtrain.pid"

STOPPED=0
if [ -f "${PID_FILE}" ]; then
  PID="$(cat "${PID_FILE}" || true)"
  if [ -n "${PID}" ] && kill -0 "${PID}" 2>/dev/null; then
    kill "${PID}" 2>/dev/null || true
    STOPPED=1
  fi
  rm -f "${PID_FILE}"
fi

# 兜底清理同目录的 server.py 与原生桌面窗口进程
if pkill -f "LoomTrainDesktop" 2>/dev/null; then
  STOPPED=1
fi
if pkill -f "${APP_DIR}/server.py" 2>/dev/null; then
  STOPPED=1
fi

if [ "${STOPPED}" -eq 1 ]; then
  echo "✓ LoomTrain 本地服务已停止。"
else
  echo "当前未检测到运行中的 LoomTrain 本地服务。"
fi
