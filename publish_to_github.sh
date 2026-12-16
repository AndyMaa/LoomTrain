#!/usr/bin/env bash
# LoomTrain v1.0.0 一键上传到 GitHub（账号：AndyMaa · Public 公开仓库 · 自动触发三端 Release 编译）
# 用法：
#   bash "/Users/majie/Desktop/模型训练/training-studio/publish_to_github.sh"
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

GH_USER="AndyMaa"
REPO_NAME="${1:-LoomTrain}"
RELEASE_TAG="v1.0.0"
REPO_URL="https://github.com/${GH_USER}/${REPO_NAME}"
REMOTE_URL="${REPO_URL}.git"

if ! command -v git >/dev/null 2>&1; then
  echo "✗ 未检测到 git，请先安装 Xcode Command Line Tools：xcode-select --install"
  exit 1
fi

# 1. 初始化仓库并切到 main
if [[ ! -d .git ]]; then
  git init -b main
fi

# 确保使用 AndyMaa 的提交信息
git config user.name "${GH_USER}"

# 2. 暂存全部干净源码（.gitignore 已排除缓存/日志/密钥/模型权重/私人数据集）
git add -A
echo "============================================================"
echo "  LoomTrain ${RELEASE_TAG} 即将发布至 ${REPO_URL} (Public)"
echo "============================================================"
git status --short --branch
echo ""

if ! git diff --cached --quiet; then
  git commit -m "feat: release LoomTrain v1.0.0 (macOS, Windows, Android)"
else
  echo "✓ 工作区无新增修改，准备推送当前提交..."
fi

# 3. 创建 Public 仓库并推送 main + v1.0.0 标签
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  if git remote get-url origin >/dev/null 2>&1; then
    echo "→ 推送 main 分支到 origin..."
    git push -u origin main
  elif gh repo view "${GH_USER}/${REPO_NAME}" >/dev/null 2>&1; then
    echo "→ 远程仓库 ${GH_USER}/${REPO_NAME} 已存在，关联 origin 并推送..."
    git remote add origin "$REMOTE_URL"
    git push -u origin main
  else
    echo "→ 正在创建公开仓库 ${REPO_URL} 并推送..."
    gh repo create "${GH_USER}/${REPO_NAME}" --public --source=. --remote=origin --push \
      --description "把复杂炼丹脚本藏在幕后，动动手指训出你的专属 AI 模型 · Visual adaptive AI model training studio for macOS, Windows & Android"
  fi
  gh repo edit "${GH_USER}/${REPO_NAME}" \
    --description "把复杂炼丹脚本藏在幕后，动动手指训出你的专属 AI 模型 · Visual adaptive AI model training studio for macOS, Windows & Android" \
    --add-topic "ai-training" --add-topic "lora" --add-topic "comfyui" --add-topic "flux" --add-topic "sdxl" \
    --add-topic "macos" --add-topic "windows" --add-topic "android" --add-topic "visual-studio" >/dev/null 2>&1 || true
else
  if ! git remote get-url origin >/dev/null 2>&1; then
    git remote add origin "$REMOTE_URL"
  fi
  echo "→ 正在浏览器中打开新建仓库页（确认点击绿色 Create repository 即可）："
  NEW_REPO_LINK="https://github.com/new?name=${REPO_NAME}&visibility=public&description=Visual+adaptive+AI+model+training+studio+for+macOS%2C+Windows%2C+and+Android"
  echo "  ${NEW_REPO_LINK}"
  command -v open >/dev/null 2>&1 && open "$NEW_REPO_LINK" || true
  read -r -p "在浏览器点完「Create repository」后，回到这里按回车键继续推送 main 与 v1.0.0..." _
  git push -u origin main
fi

# 4. 打上 v1.0.0 标签并推送，自动触发 GitHub Actions 编译 macOS (.dmg) / Windows (.exe) / Android (.apk)
git tag -f "${RELEASE_TAG}" -m "LoomTrain ${RELEASE_TAG} (macOS, Windows, Android)"
git push -f origin "${RELEASE_TAG}"

echo ""
echo "============================================================"
echo "  ✓ 发布成功！LoomTrain ${RELEASE_TAG} 已上传至："
echo "    仓库主页：${REPO_URL}"
echo "    自动编译：${REPO_URL}/actions"
echo "    三端下载：${REPO_URL}/releases/tag/${RELEASE_TAG}"
echo "============================================================"
command -v open >/dev/null 2>&1 && open "${REPO_URL}/actions" || true
