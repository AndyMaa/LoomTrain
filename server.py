#!/usr/bin/env python3
"""
LoomTrain — 可视化自适应 AI 模型训练台后端
零第三方依赖（仅用 Python 标准库 + Pillow），开箱即用。
"""

import argparse
import atexit
import base64
import hashlib
import io
import json
import mimetypes
import os
import platform
import re
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import webbrowser
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from PIL import Image, ImageOps, ImageStat

mimetypes.add_type("application/manifest+json", ".webmanifest")

SERVER_VERSION = "1.0.0-crossplatform"
IS_ANDROID = bool(os.environ.get("ANDROID_ROOT") or os.environ.get("TERMUX_VERSION"))
IS_FROZEN = bool(getattr(sys, "frozen", False))
APP_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent)) if IS_FROZEN else Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"


def _resolve_runtime_dir() -> Path:
    """跨平台标准应用数据目录（macOS Application Support / Windows AppData / Android Termux / Linux XDG）。"""
    sys_name = platform.system()
    if IS_ANDROID:
        base = Path.home() / ".local" / "share" / "LoomTrain"
    elif sys_name == "Darwin":
        base = Path.home() / "Library" / "Application Support" / "LoomTrain"
    elif sys_name == "Windows":
        appdata = os.environ.get("APPDATA") or os.environ.get("LOCALAPPDATA")
        base = (Path(appdata) if appdata else (Path.home() / "AppData" / "Roaming")) / "LoomTrain"
    else:
        xdg = os.environ.get("XDG_DATA_HOME")
        base = (Path(xdg) if xdg else (Path.home() / ".local" / "share")) / "LoomTrain"
    base.mkdir(parents=True, exist_ok=True)
    return base


RUNTIME_DIR = _resolve_runtime_dir()


def _pick_writable_dir(preferred: Path, fallback_name: str) -> Path:
    try:
        preferred.mkdir(parents=True, exist_ok=True)
        probe = preferred / ".write_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return preferred
    except Exception:
        fb = RUNTIME_DIR / fallback_name
        fb.mkdir(parents=True, exist_ok=True)
        return fb


EXPORTS_DIR = _pick_writable_dir(RUNTIME_DIR / "exports" if IS_FROZEN else APP_DIR / "exports", "exports")
UPLOAD_DIR = _pick_writable_dir(RUNTIME_DIR / "uploads", "uploads")
TEMP_VISION_DIR = _pick_writable_dir(RUNTIME_DIR / "vision_tmp", "vision_tmp")
ICONS_DIR = _pick_writable_dir(STATIC_DIR / "icons", "icons")
PROJECTS_DIR = _pick_writable_dir(RUNTIME_DIR / "projects", "projects")
CUSTOM_DIRS_FILE = RUNTIME_DIR / "dataset_dirs.json"
EXPLORE_SETTINGS_FILE = RUNTIME_DIR / "explore_settings.json"


def format_display_path(p: Path) -> str:
    """将用户主目录前缀缩写为 ~/，方便在界面胶囊和提示词中清晰展示且跨平台通用。"""
    s = str(p)
    try:
        home_s = str(Path.home())
        if s == home_s:
            return "~"
        if s.startswith(home_s + os.sep):
            return "~" + s[len(home_s):].replace("\\", "/")
    except Exception:
        pass
    return s.replace("\\", "/")


def _resolve_collected_datasets_root() -> Path:
    """为「00 方向探索」自动搜集规定跨平台统一的默认根目录：~/Documents/LoomTrain_Datasets（永久保留，不随退出清理）。"""
    candidates: List[Path] = []
    if IS_ANDROID:
        candidates.extend([
            Path.home() / "storage" / "shared" / "Documents" / "LoomTrain_Datasets",
            Path("/sdcard/Documents/LoomTrain_Datasets"),
        ])
    candidates.extend([
        Path.home() / "Documents" / "LoomTrain_Datasets",
        Path.home() / "Downloads" / "LoomTrain_Datasets",
        RUNTIME_DIR / "LoomTrain_Datasets",
    ])
    for cand in candidates:
        try:
            cand.mkdir(parents=True, exist_ok=True)
            probe = cand / ".write_probe"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink(missing_ok=True)
            return cand.resolve()
        except Exception:
            continue
    return _pick_writable_dir(RUNTIME_DIR / "LoomTrain_Datasets", "LoomTrain_Datasets").resolve()


COLLECTED_ROOT_DIR = _resolve_collected_datasets_root()


def _resolve_models_vault_root() -> Path:
    """为「05 模型资产 / 训后交付」规定跨平台统一的本地模型归档目录：~/Documents/LoomTrain_Models（永久保留）。"""
    candidates: List[Path] = []
    if IS_ANDROID:
        candidates.extend([
            Path.home() / "storage" / "shared" / "Documents" / "LoomTrain_Models",
            Path("/sdcard/Documents/LoomTrain_Models"),
        ])
    candidates.extend([
        Path.home() / "Documents" / "LoomTrain_Models",
        Path.home() / "Downloads" / "LoomTrain_Models",
        RUNTIME_DIR / "LoomTrain_Models",
    ])
    for cand in candidates:
        try:
            cand.mkdir(parents=True, exist_ok=True)
            probe = cand / ".write_probe"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink(missing_ok=True)
            return cand.resolve()
        except Exception:
            continue
    return _pick_writable_dir(RUNTIME_DIR / "LoomTrain_Models", "LoomTrain_Models").resolve()


MODELS_VAULT_DIR = _resolve_models_vault_root()


def _validate_writable_dir(raw_path: str) -> Path:
    p = Path(raw_path).expanduser().resolve()
    p.mkdir(parents=True, exist_ok=True)
    probe = p / ".loomtrain_write_probe"
    probe.write_text("ok", encoding="utf-8")
    probe.unlink(missing_ok=True)
    return p


def get_explore_save_root(override_path: Optional[str] = None) -> Path:
    """返回「00 方向探索」新建文件夹的固定根目录（优先本次显式路径 → 用户持久化设定 → 默认 ~/Documents/LoomTrain_Datasets）。"""
    if override_path and str(override_path).strip():
        try:
            return _validate_writable_dir(str(override_path).strip())
        except Exception:
            pass
    if EXPLORE_SETTINGS_FILE.is_file():
        try:
            cfg = json.loads(EXPLORE_SETTINGS_FILE.read_text(encoding="utf-8"))
            saved = str((cfg or {}).get("save_root") or "").strip()
            if saved:
                return _validate_writable_dir(saved)
        except Exception:
            pass
    try:
        COLLECTED_ROOT_DIR.mkdir(parents=True, exist_ok=True)
    except Exception:
        pass
    return COLLECTED_ROOT_DIR


def get_explore_save_dir_info() -> Dict[str, Any]:
    active = get_explore_save_root()
    is_def = active.resolve() == COLLECTED_ROOT_DIR.resolve()
    return {
        "ok": True,
        "save_root": str(active),
        "display_path": format_display_path(active),
        "default_root": str(COLLECTED_ROOT_DIR),
        "default_display": format_display_path(COLLECTED_ROOT_DIR),
        "is_default": is_def,
        "exists": active.is_dir(),
    }


def set_explore_save_root(path_str: str = "", reset: bool = False) -> Dict[str, Any]:
    if reset or not str(path_str or "").strip():
        try:
            EXPLORE_SETTINGS_FILE.unlink(missing_ok=True)
        except Exception:
            pass
        info = get_explore_save_dir_info()
        info["presets"] = discover_presets()
        return info
    try:
        validated = _validate_writable_dir(str(path_str).strip())
    except Exception as exc:
        raise ValueError(f"无法创建或写入该目录：{exc}")
    payload = {
        "save_root": str(validated),
        "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    tmp = EXPLORE_SETTINGS_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(EXPLORE_SETTINGS_FILE)
    info = get_explore_save_dir_info()
    info["presets"] = discover_presets()
    return info


def choose_explore_save_root_native() -> Dict[str, Any]:
    """唤起原生系统目录选择器（macOS Finder / Windows Explorer / Linux），选定后自动保存为固定新建文件夹路径。"""
    cur = get_explore_save_root()
    sys_name = platform.system()
    chosen = ""
    try:
        if sys_name == "Darwin":
            safe_cur = str(cur).replace("\\", "\\\\").replace('"', '\\"')
            script = (
                f'set defaultLoc to POSIX file "{safe_cur}"\n'
                'set chosenFolder to choose folder with prompt "选择 LoomTrain 搜集资料新建文件夹的保存目录：" default location defaultLoc\n'
                'POSIX path of chosenFolder'
            )
            proc = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=120)
            if proc.returncode != 0:
                return {"ok": True, "cancelled": True, **get_explore_save_dir_info()}
            chosen = (proc.stdout or "").strip()
        elif sys_name == "Windows":
            ps = (
                "Add-Type -AssemblyName System.Windows.Forms; "
                "$f = New-Object System.Windows.Forms.FolderBrowserDialog; "
                "$f.Description = '选择 LoomTrain 新建训练资料文件夹的保存目录'; "
                f"$f.SelectedPath = '{str(cur)}'; "
                "if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }"
            )
            proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=120)
            chosen = (proc.stdout or "").strip()
            if not chosen:
                return {"ok": True, "cancelled": True, **get_explore_save_dir_info()}
        else:
            for tool, args in (
                ("zenity", ["zenity", "--file-selection", "--directory", f"--filename={cur}/"]),
                ("kdialog", ["kdialog", "--getexistingdirectory", str(cur)]),
            ):
                if shutil.which(tool):
                    proc = subprocess.run(args, capture_output=True, text=True, timeout=120)
                    chosen = (proc.stdout or "").strip()
                    break
            if not chosen:
                return {"ok": True, "cancelled": True, **get_explore_save_dir_info()}
    except Exception as exc:
        raise ValueError(f"打开系统目录选择器失败：{exc}")

    if not chosen:
        return {"ok": True, "cancelled": True, **get_explore_save_dir_info()}
    res = set_explore_save_root(chosen, reset=False)
    res["cancelled"] = False
    return res


def get_allowed_dataset_roots() -> List[Path]:
    roots: List[Path] = []
    seen = set()
    for p in (get_explore_save_root(), COLLECTED_ROOT_DIR, MODELS_VAULT_DIR, EXPORTS_DIR, RUNTIME_DIR):
        try:
            rp = p.resolve()
            if str(rp) not in seen:
                seen.add(str(rp))
                roots.append(rp)
        except Exception:
            pass
    return roots


# ==================== 可中断长任务注册表（供 SSE 进度流与前端「停止」按钮实时协作） ====================

class TaskCancelledError(Exception):
    """用户主动点击「停止/取消」时抛出的可控中断异常。"""


ACTIVE_TASKS: Dict[str, Dict[str, Any]] = {}
ACTIVE_TASKS_LOCK = threading.Lock()


def register_task(task_id: Optional[str]) -> str:
    tid = (task_id or "").strip() or uuid.uuid4().hex[:12]
    with ACTIVE_TASKS_LOCK:
        ACTIVE_TASKS[tid] = {
            "cancel_event": threading.Event(),
            "proc": None,
            "started_at": time.time(),
        }
    return tid


def unregister_task(task_id: Optional[str]) -> None:
    if not task_id:
        return
    with ACTIVE_TASKS_LOCK:
        ACTIVE_TASKS.pop(task_id, None)


def set_task_proc(task_id: Optional[str], proc: Optional[subprocess.Popen]) -> None:
    if not task_id:
        return
    with ACTIVE_TASKS_LOCK:
        entry = ACTIVE_TASKS.get(task_id)
        if entry is not None:
            entry["proc"] = proc


def is_task_cancelled(task_id: Optional[str]) -> bool:
    if not task_id:
        return False
    with ACTIVE_TASKS_LOCK:
        entry = ACTIVE_TASKS.get(task_id)
        return bool(entry and entry["cancel_event"].is_set())


def cancel_task(task_id: str) -> Dict[str, Any]:
    tid = (task_id or "").strip()
    if not tid:
        return {"ok": False, "cancelled": False}
    proc_to_kill: Optional[subprocess.Popen] = None
    found = False
    with ACTIVE_TASKS_LOCK:
        entry = ACTIVE_TASKS.get(tid)
        if entry:
            found = True
            entry["cancel_event"].set()
            proc_to_kill = entry.get("proc")
    if proc_to_kill is not None:
        try:
            proc_to_kill.terminate()
        except Exception:
            pass
    return {"ok": True, "cancelled": found, "task_id": tid}


def reveal_path_in_os(target_p: Path) -> bool:
    """跨平台在系统文件管理器中打开并高亮目标文件夹或 .zip（macOS Finder / Windows Explorer / Android Termux / Linux XDG）。"""
    sys_name = platform.system()
    try:
        if IS_ANDROID:
            folder = target_p.parent if target_p.is_file() else target_p
            if shutil.which("termux-open"):
                subprocess.Popen(["termux-open", str(folder)])
                return True
            return False
        if sys_name == "Darwin":
            cmd = ["open", "-R", str(target_p)] if target_p.is_file() else ["open", str(target_p)]
            subprocess.Popen(cmd)
            return True
        if sys_name == "Windows":
            if target_p.is_file():
                subprocess.Popen(["explorer", "/select,", str(target_p)])
            else:
                os.startfile(str(target_p))  # type: ignore[attr-defined]
            return True
        folder = target_p.parent if target_p.is_file() else target_p
        subprocess.Popen(["xdg-open", str(folder)])
        return True
    except Exception:
        return False


def _launch_local_desktop_app(app_path: str) -> bool:
    """跨平台启动本地已安装的桌面应用程序（macOS .app / Windows .exe / Linux）。"""
    if not app_path:
        return False
    sys_name = platform.system()
    try:
        if sys_name == "Darwin":
            subprocess.Popen(["open", app_path])
            return True
        if sys_name == "Windows":
            try:
                os.startfile(app_path)  # type: ignore[attr-defined]
            except Exception:
                subprocess.Popen([app_path], close_fds=True)
            return True
        if IS_ANDROID:
            return False
        subprocess.Popen(["xdg-open", app_path])
        return True
    except Exception:
        return False


def get_lan_ipv4_addresses() -> List[str]:
    """探测本机局域网 IPv4 地址（供 Android 手机与同一 Wi-Fi 下的 Windows/macOS 桌面端配对联机）。"""
    ips: List[str] = []
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.4)
        sock.connect(("8.8.8.8", 80))
        primary = sock.getsockname()[0]
        sock.close()
        if primary and not primary.startswith("127."):
            ips.append(primary)
    except Exception:
        pass
    try:
        host_ips = socket.gethostbyname_ex(socket.gethostname())[2]
        for ip in host_ips:
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips[:4]


# ==================== 用户自定义常用素材目录 & 可恢复项目草稿（Projects） ====================

def load_custom_dataset_dirs() -> List[str]:
    if not CUSTOM_DIRS_FILE.is_file():
        return []
    try:
        raw = json.loads(CUSTOM_DIRS_FILE.read_text(encoding="utf-8"))
        if isinstance(raw, list):
            out = []
            seen = set()
            for item in raw:
                p = str(item or "").strip()
                if p and p not in seen:
                    seen.add(p)
                    out.append(p)
            return out[:20]
    except Exception:
        pass
    return []


def save_custom_dataset_dirs(dirs: List[str]) -> List[str]:
    cleaned: List[str] = []
    seen = set()
    for d in dirs:
        s = str(d or "").strip()
        if s and s not in seen:
            seen.add(s)
            cleaned.append(s)
    CUSTOM_DIRS_FILE.write_text(json.dumps(cleaned[:20], ensure_ascii=False, indent=2), encoding="utf-8")
    return cleaned[:20]


def add_custom_dataset_dir(path_str: str) -> Dict[str, Any]:
    raw = (path_str or "").strip()
    if not raw:
        raise ValueError("请输入文件夹或 .zip 压缩包路径")
    p = Path(raw).expanduser().resolve()
    if not p.exists():
        raise FileNotFoundError(f"找不到路径：{p}")
    dirs = load_custom_dataset_dirs()
    sp = str(p)
    if sp not in dirs:
        dirs.insert(0, sp)
    saved = save_custom_dataset_dirs(dirs)
    return {"ok": True, "custom_dirs": saved, "presets": discover_presets()}


def remove_custom_dataset_dir(path_str: str) -> Dict[str, Any]:
    raw = (path_str or "").strip()
    dirs = [d for d in load_custom_dataset_dirs() if d != raw]
    saved = save_custom_dataset_dirs(dirs)
    return {"ok": True, "custom_dirs": saved, "presets": discover_presets()}


def list_project_drafts() -> List[Dict[str, Any]]:
    """读取永久保存的项目草稿（与退出清理的临时缓存严格分离，方便跨天续训与多套 LoRA 管理）。"""
    drafts: List[Dict[str, Any]] = []
    if not PROJECTS_DIR.is_dir():
        return drafts
    for fp in PROJECTS_DIR.glob("*.json"):
        try:
            obj = json.loads(fp.read_text(encoding="utf-8"))
            if isinstance(obj, dict) and obj.get("id"):
                drafts.append(obj)
        except Exception:
            continue
    drafts.sort(key=lambda x: float(x.get("updated_ts") or 0.0), reverse=True)
    return drafts[:40]


def save_project_draft(payload: Dict[str, Any]) -> Dict[str, Any]:
    pid = re.sub(r"[^a-zA-Z0-9_\-]+", "", str(payload.get("id") or "").strip()) or f"proj_{uuid.uuid4().hex[:10]}"
    name = str(payload.get("name") or "").strip()[:60]
    ctx = payload.get("ctx") if isinstance(payload.get("ctx"), dict) else {}
    if not name:
        ds_part = str(payload.get("dataset_name") or ctx.get("dataset_name") or "未命名训练集").strip()
        bm_part = str(ctx.get("base_model_name") or "").strip()
        name = f"{ds_part} · {bm_part}" if bm_part else ds_part

    draft = {
        "id": pid,
        "name": name,
        "updated_ts": time.time(),
        "updated_at": time.strftime("%Y-%m-%d %H:%M"),
        "active_stage": str(payload.get("active_stage") or "clean"),
        "dataset_path": str(payload.get("dataset_path") or "").strip(),
        "dataset_name": str(payload.get("dataset_name") or ctx.get("dataset_name") or "").strip(),
        "dataset_count": int(payload.get("dataset_count") or ctx.get("dataset_count") or 0),
        "goal": str(payload.get("goal") or ctx.get("goal") or "").strip(),
        "trigger_word": str(payload.get("trigger_word") or ctx.get("trigger_word") or "").strip(),
        "current_train_step": int(payload.get("current_train_step") or 0),
        "completed_steps": [int(x) for x in (payload.get("completed_steps") or []) if isinstance(x, (int, float))],
        "ctx": ctx,
        "decision_log": (payload.get("decision_log") or [])[:12],
    }
    target = PROJECTS_DIR / f"{pid}.json"
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(draft, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(target)
    return {"ok": True, "project": draft, "projects": list_project_drafts()}


def delete_project_draft(project_id: str) -> Dict[str, Any]:
    pid = re.sub(r"[^a-zA-Z0-9_\-]+", "", str(project_id or "").strip())
    if not pid:
        raise ValueError("缺少项目 ID")
    target = PROJECTS_DIR / f"{pid}.json"
    if target.is_file():
        target.unlink(missing_ok=True)
    return {"ok": True, "deleted": pid, "projects": list_project_drafts()}
STATE_FILE = RUNTIME_DIR / "studio_state.json"
BRAIN_CFG_FILE = RUNTIME_DIR / "studio_brain.json"
MACHINE_PROFILE_FILE = RUNTIME_DIR / "machine_profile.json"
MACHINE_PROFILE_SCHEMA_VERSION = 2
_LOCKED_MACHINE_PROFILE: Optional[Dict[str, Any]] = None
_MACHINE_PROFILE_LOCK = threading.Lock()
LEGACY_BRAIN_CFG_FILE = APP_DIR / "studio_brain.json"
if not BRAIN_CFG_FILE.exists() and LEGACY_BRAIN_CFG_FILE.is_file():
    try:
        BRAIN_CFG_FILE.write_text(LEGACY_BRAIN_CFG_FILE.read_text(encoding="utf-8"), encoding="utf-8")
    except Exception:
        pass

# 官方品牌矢量图标映射（来自开源 @lobehub/icons-static-svg，拉取一次后永久缓存在本地 static/icons/）
REMOTE_ICON_SLUGS: Dict[str, List[str]] = {
    "antigravity": ["antigravity-color", "antigravity"],
    "claude": ["claude-color", "claude"],
    "codex": ["openai"],
    "gemini": ["gemini-color", "gemini"],
    "ollama": ["ollama"],
    "lmstudio": ["lmstudio"],
    "cursor": ["cursor"],
    "qwen": ["qwen-color", "qwen"],
    "opencode": ["opencode", "aider"],
    "copilot": ["githubcopilot", "copilot"],
}


def fetch_or_get_icon_svg(icon_name: str) -> Optional[bytes]:
    safe = re.sub(r"[^a-z0-9_-]+", "", icon_name.lower())
    if not safe or safe not in REMOTE_ICON_SLUGS:
        return None
    cached = ICONS_DIR / f"{safe}.svg"
    if cached.is_file() and cached.stat().st_size > 40:
        return cached.read_bytes()

    cdn_bases = [
        "https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons",
        "https://unpkg.com/@lobehub/icons-static-svg@latest/icons",
    ]
    for slug in REMOTE_ICON_SLUGS[safe]:
        for base in cdn_bases:
            url = f"{base}/{slug}.svg"
            raw = b""
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "LoomTrain/1.0"})
                with urllib.request.urlopen(req, timeout=4.0) as resp:
                    raw = resp.read()
            except Exception:
                # macOS Python.org 安装包常见 SSL 证书缺失，自动回退到系统 curl（走系统 Keychain 根证书）
                try:
                    proc = subprocess.run(
                        ["curl", "-fsSL", "--max-time", "4", url],
                        capture_output=True,
                        timeout=5.0,
                    )
                    if proc.returncode == 0:
                        raw = proc.stdout
                except Exception:
                    raw = b""
            if raw and b"<svg" in raw[:300].lower():
                try:
                    cached.write_bytes(raw)
                except Exception:
                    pass
                return raw
    return None

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}

# 内存中缓存已扫描的数据集会话，便于缩略图与清洗快速读取
SESSIONS: Dict[str, Dict[str, Any]] = {}
SESSION_LOCK = threading.Lock()


def cleanup_runtime_caches() -> Dict[str, Any]:
    """清理本次运行产生的临时缓存（内存会话、HF 检索缓存、临时上传与视觉中间图、临时状态文件）。
    保留用户长期配置（studio_brain.json）、首次探测锁定的硬件档案（machine_profile.json）、静态图标缓存与已导出的成品训练包（exports/）。
    """
    cleared_sessions = 0
    with SESSION_LOCK:
        cleared_sessions = len(SESSIONS)
        SESSIONS.clear()

    cleared_hf = 0
    try:
        cleared_hf = len(HF_API_CACHE)
        HF_API_CACHE.clear()
    except Exception:
        pass

    removed_files = 0
    for tmp_dir in (UPLOAD_DIR, TEMP_VISION_DIR):
        try:
            if tmp_dir.is_dir():
                for child in list(tmp_dir.iterdir()):
                    try:
                        if child.is_dir():
                            shutil.rmtree(child, ignore_errors=True)
                        else:
                            child.unlink(missing_ok=True)
                        removed_files += 1
                    except Exception:
                        pass
        except Exception:
            pass

    try:
        if STATE_FILE.is_file():
            STATE_FILE.unlink(missing_ok=True)
            removed_files += 1
    except Exception:
        pass

    return {
        "ok": True,
        "cleared_sessions": cleared_sessions,
        "cleared_hf_cache": cleared_hf,
        "removed_temp_items": removed_files,
    }


def compute_dhash(img: Image.Image, hash_size: int = 8) -> int:
    gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    pixels = list(gray.getdata())
    diff = 0
    for row in range(hash_size):
        row_start = row * (hash_size + 1)
        for col in range(hash_size):
            left = pixels[row_start + col]
            right = pixels[row_start + col + 1]
            diff = (diff << 1) | (1 if left > right else 0)
    return diff


def hamming_distance(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def slugify_trigger(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", name.lower()).strip("_")
    cleaned = re.sub(r"^(dataset_\d+_|^\d+_)", "", cleaned)
    parts = [p for p in cleaned.split("_") if p][:3]
    suffix = "_".join(parts) if parts else "custom"
    return f"trgr_{suffix}"


def discover_presets() -> List[Dict[str, Any]]:
    """跨平台自动发现可用素材包（AI 搜集目录、用户收藏目录、同级便携 datasets/designs 与已导出训练包），零个人硬编码路径。"""
    presets: List[Dict[str, Any]] = []
    seen_paths = set()

    def _add_preset(item: Dict[str, Any]) -> None:
        p = str(item.get("path") or "")
        if not p or p in seen_paths:
            return
        seen_paths.add(p)
        presets.append(item)

    # 1. AI 探索页自动搜集并存入固定根目录的 .zip 数据集（同时扫描当前设定目录与默认根目录，按最新时间优先排在前面）
    scan_roots: List[Path] = []
    for root_cand in (get_explore_save_root(), COLLECTED_ROOT_DIR):
        if root_cand.is_dir() and root_cand.resolve() not in [r.resolve() for r in scan_roots]:
            scan_roots.append(root_cand)
    collected_zips: List[Path] = []
    for root_dir in scan_roots:
        try:
            collected_zips.extend(root_dir.glob("*/*.zip"))
        except Exception:
            continue
    collected_zips.sort(key=lambda p: -p.stat().st_mtime)
    for zf_path in collected_zips[:14]:
        folder_title = zf_path.parent.name
        clean_title = re.sub(r"_\d{8}_\d{4,6}$", "", folder_title) or zf_path.stem
        cnt_imgs = None
        ds_sub = zf_path.parent / "dataset"
        if ds_sub.is_dir():
            cnt_imgs = sum(1 for f in ds_sub.iterdir() if f.suffix.lower() in IMAGE_EXTS)
        _add_preset({
            "id": f"ai_collected_{folder_title}",
            "title": clean_title,
            "badge": "AI 搜集打包",
            "kind": "zip",
            "path": str(zf_path),
            "count": cnt_imgs,
            "suggested_goal": clean_title.replace("_", " "),
            "suggested_trigger": slugify_trigger(clean_title),
        })

    # 2. 用户自定义收藏的本地素材目录 / .zip（在界面点击「+ 收藏目录」即可持久化管理）
    for raw_dir in load_custom_dataset_dirs():
        cp = Path(raw_dir).expanduser()
        if not cp.exists():
            continue
        if cp.is_file() and cp.suffix.lower() == ".zip":
            _add_preset({
                "id": f"custom_zip_{cp.stem}",
                "title": cp.stem,
                "badge": "收藏 ZIP",
                "kind": "zip",
                "path": str(cp),
                "count": None,
                "suggested_goal": cp.stem.replace("_", " "),
                "suggested_trigger": slugify_trigger(cp.stem),
                "custom_dir": raw_dir,
            })
            continue
        if cp.is_dir():
            direct_imgs = sum(1 for f in cp.iterdir() if f.is_file() and f.suffix.lower() in IMAGE_EXTS)
            if direct_imgs > 0:
                _add_preset({
                    "id": f"custom_dir_{cp.name}",
                    "title": cp.name,
                    "badge": "收藏目录",
                    "kind": "folder",
                    "path": str(cp),
                    "count": direct_imgs,
                    "suggested_goal": cp.name.replace("_", " "),
                    "suggested_trigger": slugify_trigger(cp.name),
                    "custom_dir": raw_dir,
                })
            else:
                # 扫描一层子目录与 .zip 方便收藏总素材库
                for sub in sorted(cp.iterdir())[:12]:
                    if sub.is_file() and sub.suffix.lower() == ".zip":
                        _add_preset({
                            "id": f"custom_subzip_{sub.stem}",
                            "title": sub.stem,
                            "badge": "收藏 ZIP",
                            "kind": "zip",
                            "path": str(sub),
                            "count": None,
                            "suggested_goal": sub.stem.replace("_", " "),
                            "suggested_trigger": slugify_trigger(sub.stem),
                            "custom_dir": raw_dir,
                        })
                    elif sub.is_dir() and not sub.name.startswith("."):
                        scan_d = (sub / "dataset") if (sub / "dataset").is_dir() else sub
                        cnt = sum(1 for f in scan_d.iterdir() if f.is_file() and f.suffix.lower() in IMAGE_EXTS)
                        if cnt > 0:
                            _add_preset({
                                "id": f"custom_subdir_{sub.name}",
                                "title": sub.name,
                                "badge": "收藏目录",
                                "kind": "folder",
                                "path": str(scan_d),
                                "count": cnt,
                                "suggested_goal": sub.name.replace("_", " "),
                                "suggested_trigger": slugify_trigger(sub.name),
                                "custom_dir": raw_dir,
                            })

    # 3. 便携同级目录发现（任意用户在应用旁放 datasets/ 或 designs/ 文件夹均自动识别，无个人硬编码）
    app_str = str(APP_DIR).replace("\\", "/")
    if not any(seg in app_str for seg in ("/Applications/", "/Program Files/")):
        for rel_name in ("datasets", "designs"):
            sib = APP_DIR.parent / rel_name
            if not sib.is_dir():
                continue
            for sub in sorted(sib.iterdir())[:8]:
                if sub.is_dir() and not sub.name.startswith("."):
                    scan_d = (sub / "dataset") if (sub / "dataset").is_dir() else sub
                    cnt = sum(1 for f in scan_d.iterdir() if f.is_file() and f.suffix.lower() in IMAGE_EXTS)
                    if cnt > 0:
                        _add_preset({
                            "id": f"local_{rel_name}_{sub.name}",
                            "title": sub.name.replace("-", " ").replace("_", " "),
                            "badge": "本地项目素材",
                            "kind": "folder",
                            "path": str(scan_d),
                            "count": cnt,
                            "suggested_goal": sub.name.replace("-", " ").replace("_", " "),
                            "suggested_trigger": slugify_trigger(sub.name),
                        })

    # 4. 最近导出的精选清洗包
    if EXPORTS_DIR.is_dir():
        for zf_exp in sorted(EXPORTS_DIR.glob("*.zip"), key=lambda p: -p.stat().st_mtime)[:6]:
            _add_preset({
                "id": f"export_{zf_exp.stem}",
                "title": zf_exp.stem.replace("_ready", ""),
                "badge": "已导出精选包",
                "kind": "zip",
                "path": str(zf_exp),
                "count": None,
                "suggested_goal": zf_exp.stem.replace("_ready", "").replace("_", " "),
                "suggested_trigger": slugify_trigger(zf_exp.stem.replace("_ready", "")),
            })

    return presets


def read_item_bytes(session: Dict[str, Any], item: Dict[str, Any]) -> bytes:
    if session["source_kind"] == "zip":
        with zipfile.ZipFile(session["source_path"], "r") as zf:
            return zf.read(item["arcname"])
    else:
        return Path(item["abs_path"]).read_bytes()


def scan_source(path_str: str) -> Dict[str, Any]:
    path = Path(path_str).expanduser().resolve()
    if not path.exists():
        raise FileNotFoundError(f"找不到路径：{path}")

    session_id = uuid.uuid4().hex[:10]
    items: List[Dict[str, Any]] = []
    manifest_domains: Dict[str, str] = {}

    if path.is_file() and path.suffix.lower() == ".zip":
        source_kind = "zip"
        with zipfile.ZipFile(path, "r") as zf:
            names = zf.namelist()
            # 读取 manifest 中的 source_domain（若有）
            for mname in names:
                if os.path.basename(mname) == "dataset_manifest.csv":
                    import csv
                    raw_csv = zf.read(mname).decode("utf-8", errors="ignore")
                    for row in csv.DictReader(io.StringIO(raw_csv)):
                        fn = row.get("filename") or row.get("file") or ""
                        dom = row.get("source_domain") or row.get("domain") or row.get("source") or ""
                        if fn:
                            manifest_domains[os.path.basename(fn)] = dom
            txt_map: Dict[str, str] = {}
            for n in names:
                if n.lower().endswith(".txt") and not os.path.basename(n).startswith("."):
                    stem = os.path.splitext(os.path.basename(n))[0]
                    txt_map[stem] = zf.read(n).decode("utf-8", errors="ignore").strip()

            img_names = sorted(
                n for n in names
                if os.path.splitext(n)[1].lower() in IMAGE_EXTS
                and "preview_grid" not in os.path.basename(n).lower()
                and not os.path.basename(n).startswith(".")
                and "__MACOSX" not in n
            )
            for idx, n in enumerate(img_names, start=1):
                fname = os.path.basename(n)
                stem = os.path.splitext(fname)[0]
                raw = zf.read(n)
                try:
                    with Image.open(io.BytesIO(raw)) as im:
                        im = ImageOps.exif_transpose(im)
                        w, h = im.size
                        stat = ImageStat.Stat(im.convert("L"))
                        luma_mean = round(stat.mean[0], 1)
                        luma_std = round(stat.stddev[0], 1)
                        dhash = compute_dhash(im)
                except Exception as exc:
                    w, h, luma_mean, luma_std, dhash = 0, 0, 0.0, 0.0, 0
                    items.append({
                        "id": f"{idx:03d}",
                        "filename": fname,
                        "arcname": n,
                        "width": 0, "height": 0,
                        "aspect": 0,
                        "luma_mean": 0, "luma_std": 0,
                        "dhash": 0,
                        "caption": txt_map.get(stem, ""),
                        "original_caption": txt_map.get(stem, ""),
                        "source_domain": manifest_domains.get(fname, ""),
                        "status": "drop",
                        "score": 0,
                        "reason": f"图片文件损坏无法解码 ({exc})",
                        "tags": ["损坏文件"],
                    })
                    continue

                items.append({
                    "id": f"{idx:03d}",
                    "filename": fname,
                    "arcname": n,
                    "width": w,
                    "height": h,
                    "aspect": round(max(w, h) / max(1, min(w, h)), 2),
                    "luma_mean": luma_mean,
                    "luma_std": luma_std,
                    "dhash": dhash,
                    "caption": txt_map.get(stem, ""),
                    "original_caption": txt_map.get(stem, ""),
                    "source_domain": manifest_domains.get(fname, ""),
                    "status": "pending",
                    "score": None,
                    "reason": "待清洗分析",
                    "tags": [],
                })
    else:
        source_kind = "folder"
        # 如果用户指向包含 dataset/ 子目录的外层目录，自动进入 dataset/
        scan_dir = path
        if (path / "dataset").is_dir() and any(
            f.suffix.lower() in IMAGE_EXTS for f in (path / "dataset").iterdir() if f.is_file()
        ):
            scan_dir = path / "dataset"

        img_files = sorted(
            f for f in scan_dir.iterdir()
            if f.is_file()
            and f.suffix.lower() in IMAGE_EXTS
            and "preview_grid" not in f.name.lower()
            and not f.name.startswith(".")
        )
        for idx, f in enumerate(img_files, start=1):
            txt_file = f.with_suffix(".txt")
            cap = txt_file.read_text(encoding="utf-8", errors="ignore").strip() if txt_file.exists() else ""
            try:
                with Image.open(f) as im:
                    im = ImageOps.exif_transpose(im)
                    w, h = im.size
                    stat = ImageStat.Stat(im.convert("L"))
                    luma_mean = round(stat.mean[0], 1)
                    luma_std = round(stat.stddev[0], 1)
                    dhash = compute_dhash(im)
            except Exception as exc:
                items.append({
                    "id": f"{idx:03d}",
                    "filename": f.name,
                    "abs_path": str(f),
                    "width": 0, "height": 0, "aspect": 0,
                    "luma_mean": 0, "luma_std": 0, "dhash": 0,
                    "caption": cap, "original_caption": cap,
                    "source_domain": "local",
                    "status": "drop", "score": 0,
                    "reason": f"无法解码 ({exc})", "tags": ["损坏文件"],
                })
                continue

            items.append({
                "id": f"{idx:03d}",
                "filename": f.name,
                "abs_path": str(f),
                "width": w,
                "height": h,
                "aspect": round(max(w, h) / max(1, min(w, h)), 2),
                "luma_mean": luma_mean,
                "luma_std": luma_std,
                "dhash": dhash,
                "caption": cap,
                "original_caption": cap,
                "source_domain": "local",
                "status": "pending",
                "score": None,
                "reason": "待清洗分析",
                "tags": [],
            })

    name = path.stem if path.is_file() else (path.parent.name if path.name == "dataset" else path.name)
    trigger = slugify_trigger(name)
    session = {
        "session_id": session_id,
        "name": name,
        "source_kind": source_kind,
        "source_path": str(path),
        "trigger_word": trigger,
        "created_at": time.time(),
        "items": items,
        "thumb_cache": {},
    }
    with SESSION_LOCK:
        SESSIONS[session_id] = session

    return serialize_session(session)


def serialize_session(session: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "session_id": session["session_id"],
        "name": session["name"],
        "source_kind": session["source_kind"],
        "source_path": session["source_path"],
        "trigger_word": session["trigger_word"],
        "total": len(session["items"]),
        "items": [
            {k: v for k, v in it.items() if k not in ("dhash", "abs_path", "arcname")}
            for it in session["items"]
        ],
    }


def rewrite_trigger(caption: str, trigger: str, fallback_desc: str = "") -> str:
    cap = caption.strip()
    if not cap:
        return f"{trigger}, {fallback_desc or 'high-craft design visual composition, clean studio lighting'}"
    if re.match(r"^trgr_[a-zA-Z0-9_]+\s*,", cap):
        return re.sub(r"^trgr_[a-zA-Z0-9_]+\s*,\s*", f"{trigger}, ", cap, count=1)
    if cap.lower().startswith(trigger.lower()):
        return cap
    return f"{trigger}, {cap}"


def call_vision_llm(
    img_bytes: bytes,
    goal: str,
    trigger: str,
    existing_caption: str,
    llm_cfg: Dict[str, str],
) -> Optional[Dict[str, Any]]:
    """可选：真实调用 OpenAI 兼容多模态大模型 API（Qwen-VL / GPT-4o / Gemini / Ollama）。"""
    api_key = (llm_cfg.get("api_key") or "").strip()
    api_base = (llm_cfg.get("api_base") or "https://dashscope.aliyuncs.com/compatible-mode/v1").rstrip("/")
    model = (llm_cfg.get("model") or "qwen-vl-max").strip()
    if not api_key and "localhost" not in api_base and "127.0.0.1" not in api_base:
        return None

    # 压缩到 512px 以节省 Token 并提速
    with Image.open(io.BytesIO(img_bytes)) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((512, 512), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=82)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    prompt = (
        f"你是专业的 AI LoRA 数据集质检专家。目标训练风格：{goal}。\n"
        f"请审视这张图，返回严格 JSON（不要 markdown 代码块）：\n"
        f'{{"score": 0到100整数, "status": "keep"或"review"或"drop", '
        f'"reason": "25字以内中文判断理由（说明为何留或删，重点检查水印/空白/文字广告/跑题）", '
        f'"caption": "以 {trigger}, 开头的简洁自然语言英文描述（描述画面主体、结构、材质、光线，不要写通用风格词）"}}\n'
        f"参考原有描述：{existing_caption[:160]}"
    )

    payload = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}},
                ],
            }
        ],
    }
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    req = urllib.request.Request(
        f"{api_base}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            content = body["choices"][0]["message"]["content"]
            match = re.search(r"\{.*\}", content, re.S)
            if match:
                parsed = json.loads(match.group(0))
                return {
                    "score": int(parsed.get("score", 70)),
                    "status": parsed.get("status", "review"),
                    "reason": str(parsed.get("reason", "视觉模型已评估")),
                    "caption": rewrite_trigger(str(parsed.get("caption", existing_caption)), trigger),
                }
    except Exception:
        return None
    return None


# ==================== 大模型 / Harness 接入与视觉风格识别 ====================

HARNESS_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "antigravity",
        "name": "Antigravity (AGY)",
        "desc": "复用 Google Antigravity 账号，直连 Gemini / Claude 等多模型",
        "tier": "featured",
        "kind": "cli",
        "bins": ["agy"],
        "icon": "antigravity",
        "models": [],
    },
    {
        "id": "claude_code",
        "name": "Claude Code",
        "desc": "复用 Claude Pro / Max 订阅，直接分析样图与排错",
        "tier": "featured",
        "kind": "cli",
        "bins": ["claude"],
        "icon": "claude",
        "models": ["", "claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5"],
    },
    {
        "id": "codex_cli",
        "name": "Codex CLI (ChatGPT)",
        "desc": "复用 ChatGPT Plus / Pro 订阅，免额外买 API",
        "tier": "featured",
        "kind": "cli",
        "bins": ["codex"],
        "icon": "codex",
        "models": ["", "gpt-5.4", "gpt-5-codex", "o4-mini", "gpt-4o"],
    },
    {
        "id": "gemini_cli",
        "name": "Gemini CLI",
        "desc": "复用 Google / Gemini 订阅，多模态看图能力极强",
        "tier": "featured",
        "kind": "cli",
        "bins": ["gemini"],
        "icon": "gemini",
        "models": ["", "gemini-2.5-pro", "gemini-2.5-flash", "gemini-3-pro"],
    },
    {
        "id": "ollama",
        "name": "Ollama 本地模型",
        "desc": "读取本机离线视觉/语言模型，零费用",
        "tier": "other",
        "kind": "ollama",
        "bins": ["ollama"],
        "icon": "ollama",
        "models": ["qwen2.5vl:7b", "llama3.2-vision", "llava:latest"],
    },
    {
        "id": "lm_studio",
        "name": "LM Studio",
        "desc": "直连本机 1234 端口模型服务",
        "tier": "other",
        "kind": "lmstudio",
        "bins": ["lms"],
        "icon": "lmstudio",
        "models": ["local-model"],
    },
    {
        "id": "cursor_agent",
        "name": "Cursor Agent",
        "desc": "复用 Cursor 订阅 CLI",
        "tier": "other",
        "kind": "cli",
        "bins": ["cursor-agent", "agent"],
        "icon": "cursor",
        "models": ["", "claude-sonnet-4-6", "gpt-5.4", "gemini-2.5-pro"],
    },
    {
        "id": "qwen_code",
        "name": "Qwen Code",
        "desc": "复用通义千问代码 CLI",
        "tier": "other",
        "kind": "cli",
        "bins": ["qwen"],
        "icon": "qwen",
        "models": ["", "qwen3-coder-plus", "qwen-vl-max", "qwen2.5-vl-72b"],
    },
    {
        "id": "opencode",
        "name": "OpenCode / Aider",
        "desc": "开源终端 Agent Harness",
        "tier": "other",
        "kind": "cli",
        "bins": ["opencode", "aider"],
        "icon": "opencode",
        "models": [""],
    },
    {
        "id": "copilot_cli",
        "name": "Copilot CLI",
        "desc": "复用 GitHub Copilot 订阅",
        "tier": "other",
        "kind": "cli",
        "bins": ["copilot"],
        "icon": "copilot",
        "models": [],
    },
    {
        "id": "openai_api",
        "name": "通用 API",
        "desc": "DashScope / DeepSeek / OpenAI",
        "tier": "other",
        "kind": "api",
        "bins": [],
        "icon": "api",
        "models": ["qwen-vl-max", "gpt-4o", "deepseek-chat", "gemini-2.5-pro"],
    },
    {
        "id": "cline_custom",
        "name": "自定义 CLI",
        "desc": "Cline / OpenClaw / Hermes",
        "tier": "other",
        "kind": "custom_cli",
        "bins": [],
        "icon": "terminal",
        "models": [""],
    },
    {
        "id": "builtin",
        "name": "内置本地引擎",
        "desc": "零成本纯像素 + 规则引擎",
        "tier": "other",
        "kind": "builtin",
        "bins": [],
        "icon": "builtin",
        "models": [],
    },
]


def build_expanded_path() -> str:
    home = str(Path.home())
    sys_name = platform.system()
    if sys_name == "Windows":
        appdata = os.environ.get("APPDATA", "")
        localapp = os.environ.get("LOCALAPPDATA", "")
        progfiles = os.environ.get("ProgramFiles", r"C:\Program Files")
        extra = [
            os.path.join(appdata, "npm") if appdata else "",
            os.path.join(localapp, "Programs", "Ollama") if localapp else "",
            os.path.join(localapp, "Programs", "Antigravity", "resources", "app", "bin") if localapp else "",
            os.path.join(localapp, "Programs", "cursor", "resources", "app", "bin") if localapp else "",
            os.path.join(localapp, "Microsoft", "WindowsApps") if localapp else "",
            os.path.join(progfiles, "nodejs"),
            os.path.join(home, ".local", "bin"),
            os.path.join(home, ".claude", "local"),
            os.path.join(home, ".volta", "bin"),
            os.path.join(home, ".bun", "bin"),
            os.path.join(home, "scoop", "shims"),
        ]
    else:
        extra = [
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/Applications/Antigravity.app/Contents/Resources/app/bin",
            f"{home}/.local/bin",
            f"{home}/.antigravity/bin",
            f"{home}/.npm-global/bin",
            f"{home}/.claude/local",
            f"{home}/.opencode/bin",
            f"{home}/.cursor/bin",
            f"{home}/.volta/bin",
            f"{home}/.bun/bin",
        ]
        if IS_ANDROID:
            extra.insert(0, "/data/data/com.termux/files/usr/bin")
        nvm_dir = Path(home) / ".nvm" / "versions" / "node"
        if nvm_dir.exists():
            for ver in sorted(nvm_dir.iterdir(), reverse=True):
                b = ver / "bin"
                if b.is_dir():
                    extra.append(str(b))
    cur = os.environ.get("PATH", "")
    parts = [p for p in extra if p and os.path.isdir(p)] + ([cur] if cur else [])
    return os.pathsep.join(parts)


# 仅允许白名单内的官方安装脚本/包管理器命令，绝不执行任意外部命令
INSTALL_JOBS: Dict[str, Dict[str, Any]] = {}
INSTALL_LOCK = threading.Lock()


def get_install_recipe(h_id: str) -> Optional[Dict[str, Any]]:
    is_win = platform.system() == "Windows"
    has_npm = bool(find_cli_binary(["npm", "npm.cmd"] if is_win else ["npm"]))
    has_brew = (not is_win) and bool(find_cli_binary(["brew"]))
    has_winget = is_win and bool(find_cli_binary(["winget"]))

    if is_win:
        win_recipes: Dict[str, Dict[str, Any]] = {
            "antigravity": {
                "install_cmd": "irm https://antigravity.google/cli/install.ps1 | iex",
                "can_auto_install": True,
                "login_cmd": "agy",
                "docs_url": "https://antigravity.google/docs/getting-started",
                "note": "通过 PowerShell 安装 Google 官方 Antigravity CLI (agy)，装完后运行 agy 登录即可。",
            },
            "claude_code": {
                "install_cmd": "irm https://claude.ai/install.ps1 | iex",
                "can_auto_install": True,
                "login_cmd": "claude",
                "docs_url": "https://docs.anthropic.com/en/docs/claude-code",
                "note": "Windows 原生 PowerShell 安装脚本，装完后运行 claude 登录 Claude Pro / Max 订阅。",
            },
            "codex_cli": {
                "install_cmd": "npm install -g --no-audit --no-fund --loglevel=error @openai/codex",
                "can_auto_install": has_npm,
                "login_cmd": "codex",
                "docs_url": "https://github.com/openai/codex",
                "note": "通过 npm 安装 OpenAI 官方 Codex CLI；若未装 Node.js 请先安装 Node.js LTS。",
            },
            "gemini_cli": {
                "install_cmd": "npm install -g --no-audit --no-fund --loglevel=error @google/gemini-cli",
                "can_auto_install": has_npm,
                "login_cmd": "gemini",
                "docs_url": "https://github.com/google-gemini/gemini-cli",
                "note": "通过 npm 安装 Google 官方 Gemini CLI，装完后运行 gemini 登录 Google 账号。",
            },
            "qwen_code": {
                "install_cmd": "npm install -g --no-audit --no-fund --loglevel=error @qwen-code/qwen-code@latest",
                "can_auto_install": has_npm,
                "login_cmd": "qwen",
                "docs_url": "https://github.com/QwenLM/qwen-code",
                "note": "通过 npm 安装通义千问官方 Qwen Code CLI。",
            },
            "cursor_agent": {
                "install_cmd": "irm https://cursor.com/install.ps1 | iex",
                "can_auto_install": True,
                "login_cmd": "cursor-agent login",
                "docs_url": "https://cursor.com/cli",
                "note": "通过 PowerShell 安装 Cursor 官方 Agent CLI。",
            },
            "opencode": {
                "install_cmd": "npm install -g opencode-ai" if has_npm else "winget install -e --id SST.opencode",
                "can_auto_install": has_npm or has_winget,
                "login_cmd": "opencode",
                "docs_url": "https://opencode.ai",
                "note": "通过 npm 或 winget 安装开源终端 Agent OpenCode。",
            },
            "copilot_cli": {
                "install_cmd": "npm install -g --no-audit --no-fund --loglevel=error @github/copilot",
                "can_auto_install": has_npm,
                "login_cmd": "copilot",
                "docs_url": "https://github.com/github/copilot-cli",
                "note": "通过 npm 安装 GitHub Copilot CLI。",
            },
            "ollama": {
                "install_cmd": "winget install -e --id Ollama.Ollama --accept-package-agreements --accept-source-agreements" if has_winget else "start https://ollama.com/download/windows",
                "can_auto_install": has_winget,
                "login_cmd": "ollama serve",
                "docs_url": "https://ollama.com/download/windows",
                "note": "通过 winget 一键安装 Windows 版 Ollama；装完后可运行 ollama pull qwen2.5vl。" if has_winget else "点击前往 Ollama 官网下载 Windows 安装包。",
            },
            "lm_studio": {
                "install_cmd": "winget install -e --id ElementLabs.LMStudio --accept-package-agreements --accept-source-agreements" if has_winget else "start https://lmstudio.ai/",
                "can_auto_install": has_winget,
                "login_cmd": "start https://lmstudio.ai/",
                "docs_url": "https://lmstudio.ai/",
                "note": "通过 winget 一键安装 Windows 版 LM Studio，打开后启用 Local Server (1234 端口)。" if has_winget else "点击前往 LM Studio 官网下载 Windows 安装包。",
            },
        }
        return win_recipes.get(h_id)

    recipes: Dict[str, Dict[str, Any]] = {
        "antigravity": {
            "install_cmd": "curl -fsSL https://antigravity.google/cli/install.sh | bash",
            "can_auto_install": True,
            "login_cmd": "agy",
            "docs_url": "https://antigravity.google/docs/getting-started",
            "note": "安装 Google 官方 Antigravity CLI (agy)，装完后自动唤起终端登录，直接复用你的 Antigravity 账号模型。",
        },
        "claude_code": {
            "install_cmd": "curl -fsSL https://claude.ai/install.sh | bash",
            "can_auto_install": True,
            "login_cmd": "claude",
            "docs_url": "https://docs.anthropic.com/en/docs/claude-code",
            "note": "官方原生安装脚本（免 Node.js 依赖），装完后运行 claude 登录 Claude Pro / Max 订阅即可。",
        },
        "codex_cli": {
            "install_cmd": "npm install -g --no-audit --no-fund --loglevel=error @openai/codex" if has_npm else "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
            "can_auto_install": True,
            "login_cmd": "codex",
            "docs_url": "https://github.com/openai/codex",
            "note": "安装 OpenAI 官方 Codex CLI，装完后自动唤起终端并打开浏览器登录 ChatGPT Plus / Pro 订阅账号。",
        },
        "gemini_cli": {
            "install_cmd": (
                "npm install -g --no-audit --no-fund --loglevel=error @google/gemini-cli"
                if has_npm else ("brew install gemini-cli" if has_brew else "npm install -g --no-audit --no-fund --loglevel=error @google/gemini-cli")
            ),
            "can_auto_install": has_npm or has_brew,
            "login_cmd": "gemini",
            "docs_url": "https://github.com/google-gemini/gemini-cli",
            "note": (
                "安装 Google 官方 Gemini CLI，装完后自动弹出终端并拉起浏览器登录你的 Google 账号。"
                if (has_npm or has_brew) else "本机暂未检测到 Node.js (npm) 或 Homebrew，请先安装 Node.js 后执行下方命令。"
            ),
        },
        "qwen_code": {
            "install_cmd": (
                "npm install -g --no-audit --no-fund --loglevel=error @qwen-code/qwen-code@latest"
                if has_npm else "curl -fsSL https://qwen-code-assets.oss-cn-hangzhou.aliyuncs.com/installation/install-qwen-standalone.sh | bash"
            ),
            "can_auto_install": True,
            "login_cmd": "qwen",
            "docs_url": "https://github.com/QwenLM/qwen-code",
            "note": "安装通义千问官方 Qwen Code CLI，装完后自动弹出终端扫码或 OAuth 登录。",
        },
        "cursor_agent": {
            "install_cmd": "curl https://cursor.com/install -fsS | bash",
            "can_auto_install": True,
            "login_cmd": "cursor-agent login",
            "docs_url": "https://cursor.com/cli",
            "note": "安装 Cursor 官方 Agent CLI，装完后自动唤起浏览器登录 Cursor 订阅。",
        },
        "opencode": {
            "install_cmd": "curl -fsSL https://opencode.ai/install | bash",
            "can_auto_install": True,
            "login_cmd": "opencode",
            "docs_url": "https://opencode.ai",
            "note": "安装开源终端 Agent OpenCode，支持接入多种订阅与本地模型。",
        },
        "copilot_cli": {
            "install_cmd": (
                "npm install -g --no-audit --no-fund --loglevel=error @github/copilot"
                if has_npm else ("brew install --cask copilot-cli" if has_brew else "npm install -g --no-audit --no-fund --loglevel=error @github/copilot")
            ),
            "can_auto_install": has_npm or has_brew,
            "login_cmd": "copilot",
            "docs_url": "https://github.com/github/copilot-cli",
            "note": (
                "安装 GitHub Copilot CLI，装完后自动唤起终端登录 GitHub 订阅账号。"
                if (has_npm or has_brew) else "需先安装 Node.js (npm) 或 Homebrew 后再安装 Copilot CLI。"
            ),
        },
        "ollama": {
            "install_cmd": "brew install --cask ollama" if has_brew else "open https://ollama.com/download",
            "can_auto_install": has_brew,
            "login_cmd": "ollama serve",
            "docs_url": "https://ollama.com/download",
            "note": (
                "通过 Homebrew 安装 Ollama macOS 应用；装完后可运行 ollama pull qwen2.5vl 拉取本地视觉模型。"
                if has_brew else "点击前往 Ollama 官网下载 macOS 安装包（拖入应用程序即可）。"
            ),
        },
        "lm_studio": {
            "install_cmd": "brew install --cask lm-studio" if has_brew else "open https://lmstudio.ai/",
            "can_auto_install": has_brew,
            "login_cmd": 'open -a "LM Studio"',
            "docs_url": "https://lmstudio.ai/",
            "note": (
                "通过 Homebrew 安装 LM Studio 桌面端，打开后启用 Local Server (1234 端口) 即可直连。"
                if has_brew else "点击前往 LM Studio 官网下载 macOS 安装包。"
            ),
        },
    }
    return recipes.get(h_id)


def start_harness_install(h_id: str) -> Dict[str, Any]:
    recipe = get_install_recipe(h_id)
    if not recipe:
        raise ValueError("该接入项无需安装或不支持自动安装")
    if not recipe.get("can_auto_install"):
        raise ValueError(recipe.get("note") or "当前环境缺少依赖包管理器，请先通过官网安装")

    job_id = uuid.uuid4().hex[:10]
    cmd = recipe["install_cmd"]
    job: Dict[str, Any] = {
        "job_id": job_id,
        "provider": h_id,
        "command": cmd,
        "status": "running",
        "log": f"$ {cmd}\n正在下载并安装，请稍候（通常需要 15~60 秒）...\n",
        "returncode": None,
        "started_at": time.time(),
    }
    with INSTALL_LOCK:
        INSTALL_JOBS[job_id] = job

    def _worker() -> None:
        env = dict(os.environ)
        env["PATH"] = build_expanded_path()
        env["NONINTERACTIVE"] = "1"
        try:
            shell_argv = (
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", cmd]
                if platform.system() == "Windows"
                else ["/bin/bash", "-lc", cmd]
            )
            proc = subprocess.Popen(
                shell_argv,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                env=env,
            )
            assert proc.stdout is not None
            for line in proc.stdout:
                with INSTALL_LOCK:
                    job["log"] = (job["log"] + line)[-6000:]
            rc = proc.wait(timeout=300)
            with INSTALL_LOCK:
                job["returncode"] = rc
                job["status"] = "done" if rc == 0 else "error"
                if rc == 0:
                    job["log"] = (job["log"] + "\n✓ 安装完成！正在重新扫描本机 CLI 与订阅模型...\n")[-6000:]
                else:
                    job["log"] = (job["log"] + f"\n✗ 安装进程退出（退出码 {rc}），可尝试在终端手动运行或检查网络/权限。\n")[-6000:]
        except Exception as exc:
            with INSTALL_LOCK:
                job["returncode"] = -1
                job["status"] = "error"
                job["log"] = (job["log"] + f"\n✗ 安装异常：{exc}\n")[-6000:]

    threading.Thread(target=_worker, daemon=True).start()
    return {"job_id": job_id, "command": cmd, "status": "running"}


def open_harness_login_terminal(h_id: str) -> Dict[str, Any]:
    """跨平台唤起登录终端（macOS .command + Terminal / Windows PowerShell / Linux 桌面终端）。"""
    recipe = get_install_recipe(h_id)
    if not recipe or not recipe.get("login_cmd"):
        raise ValueError("该接入项没有可打开的终端登录命令")
    login_cmd = recipe["login_cmd"]
    sys_name = platform.system()
    if sys_name == "Darwin":
        if login_cmd.startswith("open "):
            subprocess.Popen(["/bin/bash", "-lc", login_cmd])
            return {"ok": True, "login_cmd": login_cmd}

        safe_id = re.sub(r"[^a-z0-9_]+", "", h_id.lower()) or "cli"
        script_path = TEMP_VISION_DIR / f"login_{safe_id}.command"
        path_prefix = build_expanded_path()
        script_body = (
            "#!/usr/bin/env bash\n"
            f'export PATH="{path_prefix}:$PATH"\n'
            'clear\n'
            'echo "============================================================"\n'
            f'echo "  LoomTrain 登录向导 — 正在启动：{login_cmd}"\n'
            'echo "  提示：按屏幕指引选择登录方式，浏览器会自动打开授权页。"\n'
            'echo "  完成登录后关闭本窗口，回到 LoomTrain 点「我已登录，刷新模型」即可！"\n'
            'echo "============================================================"\n'
            'echo ""\n'
            f'{login_cmd}\n'
            'echo ""\n'
            'echo "✓ 登录向导已结束，现在可以关闭此窗口回到 LoomTrain。"\n'
        )
        script_path.write_text(script_body, encoding="utf-8")
        os.chmod(script_path, 0o755)
        subprocess.Popen(["open", "-a", "Terminal", str(script_path)])
        return {"ok": True, "login_cmd": login_cmd, "script": str(script_path)}
    if sys_name == "Windows":
        try:
            subprocess.Popen(["cmd", "/c", "start", "powershell", "-NoExit", "-Command", login_cmd])
            return {"ok": True, "login_cmd": login_cmd}
        except Exception:
            return {"ok": False, "login_cmd": login_cmd}
    for term_bin, args in (
        ("x-terminal-emulator", ["-e", "bash", "-lc", f"{login_cmd}; read -p 'Press Enter to close...'"]),
        ("gnome-terminal", ["--", "bash", "-lc", f"{login_cmd}; read -p 'Press Enter to close...'"]),
        ("konsole", ["-e", "bash", "-lc", f"{login_cmd}; read -p 'Press Enter to close...'"]),
        ("xterm", ["-hold", "-e", "bash", "-lc", login_cmd]),
    ):
        found_term = shutil.which(term_bin)
        if found_term:
            try:
                subprocess.Popen([found_term, *args])
                return {"ok": True, "login_cmd": login_cmd}
            except Exception:
                continue
    return {"ok": False, "login_cmd": login_cmd}


def check_cli_logged_in(h_id: str) -> bool:
    """检测本机是否已有对应订阅 CLI 的真实登录凭证/缓存。"""
    home = Path.home()
    if h_id == "antigravity":
        for p in (
            home / ".gemini" / "antigravity-cli" / "settings.json",
            home / ".gemini" / "antigravity",
        ):
            if p.exists():
                return True
        return False
    if h_id == "gemini_cli":
        if os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"):
            return True
        for p in (home / ".gemini" / "oauth_creds.json", home / ".gemini" / "google_accounts.json"):
            if p.is_file() and p.stat().st_size > 10:
                return True
        return False
    if h_id == "codex_cli":
        if os.environ.get("OPENAI_API_KEY"):
            return True
        for p in (home / ".codex" / "auth.json", home / ".codex" / "models_cache.json"):
            if p.is_file() and p.stat().st_size > 10:
                return True
        return False
    if h_id == "claude_code":
        if os.environ.get("ANTHROPIC_API_KEY"):
            return True
        for p in (home / ".claude" / ".credentials.json", home / ".claude.json"):
            if p.is_file() and p.stat().st_size > 20:
                return True
        return False
    if h_id == "qwen_code":
        if os.environ.get("DASHSCOPE_API_KEY") or os.environ.get("OPENAI_API_KEY"):
            return True
        if (home / ".qwen" / "oauth_creds.json").is_file() and (home / ".qwen" / "oauth_creds.json").stat().st_size > 10:
            return True
        return False
    if h_id == "copilot_cli":
        if os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN"):
            return True
        for p in (home / ".copilot" / "config.json", home / ".config" / "gh" / "hosts.yml"):
            if p.is_file() and p.stat().st_size > 10:
                return True
        return False
    return True


def find_cli_binary(names: List[str]) -> Optional[str]:
    search_path = build_expanded_path()
    for name in names:
        found = shutil.which(name, path=search_path)
        if found:
            return found
    return None


def list_ollama_models(base_url: str = "http://127.0.0.1:11434") -> Tuple[List[str], bool]:
    """优先查运行中的 Ollama HTTP 接口；未启动时扫描本机 ~/.ollama/models 磁盘清单。"""
    try:
        req = urllib.request.Request(f"{base_url.rstrip('/')}/api/tags", method="GET")
        with urllib.request.urlopen(req, timeout=0.35) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
            if models:
                return models, True
    except Exception:
        pass

    disk_models: List[str] = []
    lib_dir = Path.home() / ".ollama" / "models" / "manifests" / "registry.ollama.ai" / "library"
    if lib_dir.is_dir():
        try:
            for mdir in sorted(lib_dir.iterdir()):
                if mdir.is_dir():
                    for tag in sorted(mdir.iterdir()):
                        if tag.is_file() and not tag.name.startswith("."):
                            disk_models.append(f"{mdir.name}:{tag.name}")
        except Exception:
            pass
    return disk_models, False


def list_lmstudio_models(base_url: str = "http://127.0.0.1:1234/v1") -> Tuple[List[str], bool]:
    try:
        req = urllib.request.Request(f"{base_url.rstrip('/')}/models", method="GET")
        with urllib.request.urlopen(req, timeout=0.35) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            models = [m.get("id", "") for m in data.get("data", []) if m.get("id")]
            if models:
                return models, True
    except Exception:
        pass

    disk_models: List[str] = []
    for root in (Path.home() / ".lmstudio" / "models", Path.home() / ".cache" / "lm-studio" / "models"):
        if root.is_dir():
            try:
                for p in sorted(root.glob("*/*")):
                    if p.is_dir() and not p.name.startswith("."):
                        disk_models.append(f"{p.parent.name}/{p.name}")
            except Exception:
                pass
    return disk_models[:12], False


def list_openai_api_models(api_base: str, api_key: str) -> List[str]:
    base = (api_base or "").rstrip("/")
    if not base:
        return []
    headers = {"User-Agent": "LoomTrain/1.0"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    try:
        req = urllib.request.Request(f"{base}/models", headers=headers, method="GET")
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return [m.get("id", "") for m in data.get("data", []) if m.get("id")][:24]
    except Exception:
        try:
            cmd = ["curl", "-fsSL", "--max-time", "5", f"{base}/models"]
            if api_key:
                cmd.extend(["-H", f"Authorization: Bearer {api_key}"])
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=6.0)
            if proc.returncode == 0 and proc.stdout:
                data = json.loads(proc.stdout)
                return [m.get("id", "") for m in data.get("data", []) if m.get("id")][:24]
        except Exception:
            pass
        return []


def _dedup_keep_order(seq: List[str]) -> List[str]:
    out: List[str] = []
    seen = set()
    for s in seq:
        val = (s or "").strip()
        if val not in seen:
            seen.add(val)
            out.append(val)
    return out


def discover_subscription_models(h_id: str, bin_path: Optional[str]) -> Tuple[List[str], str]:
    """真实检测本机订阅/CLI 配置与缓存里实际可用的模型列表。"""
    home = Path.home()
    env = dict(os.environ)
    env["PATH"] = build_expanded_path()

    if h_id == "antigravity":
        if not bin_path:
            return [], "未安装 Antigravity CLI (agy)"
        found: List[str] = []
        agy_cfg = home / ".gemini" / "antigravity-cli" / "settings.json"
        if agy_cfg.is_file():
            try:
                d = json.loads(agy_cfg.read_text(encoding="utf-8", errors="ignore"))
                m_obj = d.get("model")
                if isinstance(m_obj, str) and m_obj.strip():
                    found.append(m_obj.strip())
                elif isinstance(m_obj, dict) and isinstance(m_obj.get("name"), str):
                    found.append(m_obj["name"].strip())
            except Exception:
                pass

        def _parse_agy_text(raw_text: str) -> List[str]:
            out: List[str] = []
            stripped = (raw_text or "").strip()
            if not stripped:
                return out
            # 1) 若返回 JSON 直接解析
            if stripped.startswith("{") or stripped.startswith("["):
                try:
                    parsed = json.loads(stripped)
                    seq = parsed.get("models") if isinstance(parsed, dict) else (parsed if isinstance(parsed, list) else [])
                    for item in seq or []:
                        if isinstance(item, str) and item.strip():
                            out.append(item.strip())
                        elif isinstance(item, dict):
                            nm = item.get("name") or item.get("displayName") or item.get("id") or item.get("model")
                            if nm:
                                out.append(str(nm).strip())
                    if out:
                        return out
                except Exception:
                    pass
            # 2) 解析终端列表/表格文本（兼容边框符、圆点、对勾、多列）
            model_kw = ("gemini", "claude", "gpt", "o3", "o4", "flash", "pro", "sonnet", "opus", "haiku")
            skip_pfx = ("available", "models", "model ", "usage:", "run ", "select ", "default ", "note:", "error", "warning", "tip:", "id ", "name ")
            for raw_line in stripped.splitlines():
                line = re.sub(r"\x1b\[[0-9;?]*[a-zA-Z]", "", raw_line).strip()
                line = re.sub(r"^[│┃|\-\*\•\u2022✓✔→>\d\.\)\s]+", "", line).strip()
                if not line or len(line) < 3:
                    continue
                if set(line) <= set("-=_─━┌┐└┘├┤┬┴┼│ "):
                    continue
                low_l = line.lower()
                if any(low_l.startswith(pfx) for pfx in skip_pfx):
                    continue
                # 按表格竖线或多空格分列，找出真正包含模型名的列
                cols = [c.strip(" │|•✓✔*") for c in re.split(r"[│|]|\t|\s{2,}", line) if c.strip(" │|•✓✔*")]
                for col in cols:
                    cl = col.lower()
                    if 3 <= len(col) <= 64 and any(k in cl for k in model_kw) and not any(cl.startswith(p) for p in skip_pfx):
                        cleaned = re.sub(r"\s*\((?:default|current|active|默认|当前)\)\s*$", "", col, flags=re.I).strip()
                        if cleaned:
                            out.append(cleaned)
                        break
            return out

        agy_auth_needed = False
        for agy_cmd in ([bin_path, "models", "--output-format", "json"], [bin_path, "models"]):
            try:
                proc = subprocess.run(
                    agy_cmd,
                    stdin=subprocess.DEVNULL,
                    capture_output=True,
                    text=True,
                    timeout=7.0,
                    env=env,
                )
                combined = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
                if proc.returncode == 0:
                    parsed_ms = _parse_agy_text(proc.stdout or combined)
                    if parsed_ms:
                        found.extend(parsed_ms)
                        break
                else:
                    low_err = combined.lower()
                    if any(k in low_err for k in ("login", "sign in", "unauthenticated", "authenticate", "not logged in", "credentials")):
                        agy_auth_needed = True
                    if agy_cmd == [bin_path, "models"]:
                        print(f"[LoomTrain][agy models] rc={proc.returncode} out={combined[:260]}", flush=True)
            except Exception as exc:
                if agy_cmd == [bin_path, "models"]:
                    print(f"[LoomTrain][agy models] err={exc}", flush=True)

        found = _dedup_keep_order(found)[:16]
        if found:
            # Antigravity 直接列出每个真实模型，不放“默认”占位项
            return found, f"已自动读取本机 Antigravity 可用模型（{len(found)} 个）"
        if agy_auth_needed or not agy_cfg.is_file():
            return [], "尚未完成 Antigravity CLI 登录 — 请点击「打开登录向导（agy）」完成后点刷新读取模型"
        return [], "暂未从 agy models 读取到模型列表，请点击「重新扫描本机 CLI」重试"

    if h_id == "codex_cli":
        found: List[str] = []
        cfg_toml = home / ".codex" / "config.toml"
        catalog_path = None
        if cfg_toml.is_file():
            try:
                raw_t = cfg_toml.read_text(encoding="utf-8", errors="ignore")
                m = re.search(r'^\s*model\s*=\s*"([^"]+)"', raw_t, re.M)
                if m:
                    found.append(m.group(1))
                mc = re.search(r'^\s*model_catalog_json\s*=\s*"([^"]+)"', raw_t, re.M)
                if mc:
                    catalog_path = Path(mc.group(1)).expanduser()
            except Exception:
                pass
        for cache_file in [catalog_path, home / ".codex" / "models_cache.json"]:
            if cache_file and cache_file.is_file():
                try:
                    data = json.loads(cache_file.read_text(encoding="utf-8", errors="ignore"))
                    raw_models = data.get("models") if isinstance(data, dict) else (data if isinstance(data, list) else [])
                    for item in raw_models or []:
                        if isinstance(item, str):
                            found.append(item)
                        elif isinstance(item, dict):
                            if item.get("visibility") == "hide":
                                continue
                            slug = item.get("slug") or item.get("id") or item.get("model") or item.get("name")
                            if slug:
                                found.append(str(slug))
                except Exception:
                    pass
        found = _dedup_keep_order(found)[:14]
        if found:
            return [""] + found, f"已自动读取本机 Codex 订阅模型（{len(found)} 个）"
        if bin_path:
            return [""], "已检测到 Codex CLI（首次运行 codex 登录后会自动同步订阅模型列表）"
        return [], "未安装 Codex CLI"

    if h_id == "claude_code":
        if not bin_path:
            return [], "未安装 Claude Code CLI"
        if not check_cli_logged_in("claude_code"):
            return [], "已安装 Claude Code，尚未登录 Claude 账号 — 请先点击「打开登录向导」完成浏览器授权"
        found = []
        for p in (home / ".claude" / "settings.json", home / ".claude" / "settings.local.json"):
            if p.is_file():
                try:
                    d = json.loads(p.read_text(encoding="utf-8", errors="ignore"))
                    if isinstance(d.get("model"), str) and d["model"].strip():
                        found.append(d["model"].strip())
                    env_d = d.get("env") or {}
                    if isinstance(env_d.get("ANTHROPIC_MODEL"), str) and env_d["ANTHROPIC_MODEL"].strip():
                        found.append(env_d["ANTHROPIC_MODEL"].strip())
                    if isinstance(d.get("availableModels"), list):
                        found.extend(str(x) for x in d["availableModels"] if x)
                except Exception:
                    pass
        found = _dedup_keep_order(found + ["sonnet", "opus", "haiku"])
        return [""] + found, "已登录 Claude Code（支持订阅别名与自定义模型）"

    if h_id == "gemini_cli":
        if not bin_path:
            return [], "未安装 Gemini CLI"
        if not check_cli_logged_in("gemini_cli"):
            return [], "已安装 Gemini CLI，尚未登录 Google 账号 — 请先点击「打开登录向导」完成浏览器授权"

        found = []
        g_cfg = home / ".gemini" / "settings.json"
        if g_cfg.is_file():
            try:
                d = json.loads(g_cfg.read_text(encoding="utf-8", errors="ignore"))
                m_obj = d.get("model")
                if isinstance(m_obj, str) and m_obj.strip():
                    found.append(m_obj.strip())
                elif isinstance(m_obj, dict) and isinstance(m_obj.get("name"), str):
                    found.append(m_obj["name"].strip())
            except Exception:
                pass

        # 若本机存在 GEMINI_API_KEY 环境变量，实时向 Google 官方接口查询可用模型（个人 OAuth 走 Code Assist，跳过无效 403 请求避免 3s 卡顿）
        api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or ""
        if api_key:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models?key={urllib.parse.quote(api_key)}"
                proc = subprocess.run(["curl", "-fsSL", "--max-time", "2", url], capture_output=True, text=True, timeout=2.5)
                if proc.returncode == 0 and proc.stdout:
                    data = json.loads(proc.stdout)
                    for item in data.get("models") or []:
                        methods = item.get("supportedGenerationMethods") or []
                        name = str(item.get("name") or "").replace("models/", "")
                        if name.startswith("gemini-") and "generateContent" in methods:
                            found.append(name)
            except Exception:
                pass

        # Gemini CLI v0.73+ 采用多 chunk 打包（bundle/gemini.js + bundle/chunk-*.js）；
        # 登录后直接扫描同目录所有 .js chunk 提取当前安装版本真实支持的模型清单
        try:
            resolved_bin = Path(bin_path).resolve()
            bundle_dir = resolved_bin.parent
            js_files = sorted(bundle_dir.glob("*.js")) if bundle_dir.is_dir() else [resolved_bin]
            bad_parts = (
                "-exp", "-001", "-002", "-tts", "-image", "-embedding", "-thinking",
                "-live", "-audio", "-customtools", "-latest", "-vision", "-internal",
                "-test", "-mock", "-alpha", "-beta", "-tuning", "-code", "-search",
                "-vertex", "-studio", "-cli", "-agent", "-router", "-fallback",
            )
            valid_re = re.compile(
                r'["\'](gemini-(?:2\.5|3(?:\.\d+)?)-(?:pro|flash|flash-lite|ultra)(?:-[a-z0-9\-]{1,18})?)["\']'
            )
            bundle_models: List[str] = []
            total_read = 0
            for jf in js_files:
                try:
                    sz = jf.stat().st_size
                    if sz <= 0 or total_read + sz > 60 * 1024 * 1024:
                        continue
                    raw_js = jf.read_text(encoding="utf-8", errors="ignore")
                    total_read += sz
                    for m_id in valid_re.findall(raw_js):
                        if any(bp in m_id for bp in bad_parts):
                            continue
                        if m_id.endswith("-") or re.search(r"-\d{2}-\d{2}$", m_id):
                            continue
                        bundle_models.append(m_id)
                except Exception:
                    continue
            bundle_models = _dedup_keep_order(bundle_models)
            # 按版本新旧与主力档位排序（3.x -> 2.5-pro -> 2.5-flash -> flash-lite）
            def _gem_rank(name: str) -> Tuple[int, int, int, str]:
                v_rank = 0 if name.startswith("gemini-3") else 1
                t_rank = 0 if "-pro" in name else (1 if "-flash-lite" not in name and "-flash" in name else 2)
                p_rank = 1 if "preview" in name else 0
                return (v_rank, t_rank, p_rank, name)
            bundle_models.sort(key=_gem_rank)
            found.extend(bundle_models)
        except Exception:
            pass

        found = _dedup_keep_order(found)[:12]
        if found:
            return [""] + found, f"已登录 Gemini CLI · 自动识别当前版本可用模型（{len(found)} 个）"
        return [""], "已登录 Gemini CLI（留空自动使用当前 Google 账号默认模型）"

    if h_id == "cursor_agent":
        if bin_path:
            found = []
            try:
                proc = subprocess.run([bin_path, "models"], capture_output=True, text=True, timeout=3.0, env=env)
                for line in (proc.stdout or "").splitlines():
                    m = re.match(r"^\s*([a-zA-Z0-9][a-zA-Z0-9\.\-_:/]{2,48})\b", line.strip())
                    if m and m.group(1).lower() not in ("available", "models", "model", "name", "id", "default"):
                        found.append(m.group(1))
            except Exception:
                pass
            found = _dedup_keep_order(found)[:12]
            if found:
                return [""] + found, f"已自动读取 Cursor 订阅模型（{len(found)} 个）"
            return [""], "已检测到 Cursor Agent（留空使用当前账号默认模型）"
        return [], "未安装 Cursor Agent CLI"

    if h_id == "opencode":
        if bin_path and os.path.basename(bin_path) == "opencode":
            found = []
            try:
                proc = subprocess.run([bin_path, "models"], capture_output=True, text=True, timeout=3.0, env=env)
                for line in (proc.stdout or "").splitlines():
                    tok = line.strip().split()[0] if line.strip() else ""
                    if "/" in tok and len(tok) < 70:
                        found.append(tok)
            except Exception:
                pass
            found = _dedup_keep_order(found)[:14]
            if found:
                return [""] + found, f"已自动读取 OpenCode 可用模型（{len(found)} 个）"
            return [""], "已检测到 OpenCode（留空使用默认配置模型）"
        return ([""], "已检测到 Aider CLI") if bin_path else ([], "未安装 OpenCode / Aider")

    if h_id == "qwen_code":
        found = []
        q_cfg = home / ".qwen" / "settings.json"
        if q_cfg.is_file():
            try:
                d = json.loads(q_cfg.read_text(encoding="utf-8", errors="ignore"))
                m_val = d.get("model")
                if isinstance(m_val, str) and m_val.strip():
                    found.append(m_val.strip())
                elif isinstance(m_val, dict) and isinstance(m_val.get("name"), str):
                    found.append(m_val["name"].strip())
                mp = d.get("modelProviders") or {}
                if isinstance(mp, dict):
                    for prov_list in mp.values():
                        if isinstance(prov_list, list):
                            for item in prov_list:
                                if isinstance(item, dict) and item.get("id"):
                                    found.append(str(item["id"]))
            except Exception:
                pass
        found = _dedup_keep_order(found)[:12]
        if found:
            return [""] + found, f"已自动读取本机 Qwen Code 配置模型（{len(found)} 个）"
        if bin_path:
            return [""], "已检测到 Qwen Code（留空使用当前账号默认模型）"
        return [], "未安装 Qwen Code CLI"

    if h_id == "copilot_cli":
        return ([""], "已检测到 Copilot CLI（沿用当前 GitHub 订阅默认模型）") if bin_path else ([], "未安装 Copilot CLI")

    return [], ""


HARNESS_CACHE_LOCK = threading.Lock()
HARNESS_CACHE: Dict[str, Any] = {"ts": 0.0, "data": None}
HARNESS_CACHE_TTL = 120.0


def _probe_single_harness(
    h: Dict[str, Any],
    ollama_info: Tuple[List[str], bool],
    lms_info: Tuple[List[str], bool],
    active_cfg: Dict[str, Any],
) -> Dict[str, Any]:
    ollama_models, ollama_running = ollama_info
    lmstudio_models, lms_running = lms_info
    entry = dict(h)
    if h["kind"] == "ollama":
        bin_path = find_cli_binary(h["bins"])
        has_app = Path("/Applications/Ollama.app").exists()
        entry["installed"] = bool(bin_path or ollama_models or has_app)
        entry["running"] = ollama_running
        entry["bin_path"] = bin_path or ""
        entry["models"] = ollama_models
        entry["models_source"] = (
            f"已自动检测到本机 Ollama 模型（{len(ollama_models)} 个）"
            if ollama_models else ("本机尚未拉取 Ollama 模型（可运行 ollama pull qwen2.5vl）" if (bin_path or has_app) else "未安装 Ollama")
        )
        entry["status_text"] = (
            f"运行中 · {len(ollama_models)} 个模型"
            if ollama_running else (f"已安装 · {len(ollama_models)} 个本地模型" if ollama_models else ("已安装 · 未拉模型" if (bin_path or has_app) else "未安装"))
        )
    elif h["kind"] == "lmstudio":
        bin_path = find_cli_binary(h["bins"])
        has_app = Path("/Applications/LM Studio.app").exists()
        entry["installed"] = bool(bin_path or lmstudio_models or has_app)
        entry["running"] = lms_running
        entry["bin_path"] = bin_path or ""
        entry["models"] = lmstudio_models
        entry["models_source"] = (
            f"已自动检测到本机 LM Studio 模型（{len(lmstudio_models)} 个）"
            if lmstudio_models else ("已安装 · 请在 LM Studio 开启 Local Server" if has_app else "未安装 LM Studio")
        )
        entry["status_text"] = (
            f"运行中 · {len(lmstudio_models)} 个模型"
            if lms_running else (f"发现 {len(lmstudio_models)} 个本地模型" if lmstudio_models else ("已安装 · 未启动" if has_app else "未安装"))
        )
    elif h["kind"] == "cli":
        bin_path = find_cli_binary(h["bins"])
        entry["installed"] = bool(bin_path)
        entry["running"] = bool(bin_path)
        entry["bin_path"] = bin_path or ""
        detected_models, src_note = discover_subscription_models(h["id"], bin_path)
        entry["models"] = detected_models
        entry["models_source"] = src_note
        real_cnt = len([m for m in detected_models if m])
        if h["id"] == "antigravity":
            entry["logged_in"] = bool(bin_path and (real_cnt > 0 or (Path.home() / ".gemini" / "antigravity-cli" / "settings.json").is_file()))
        else:
            entry["logged_in"] = bool(bin_path and check_cli_logged_in(h["id"]))
        if not bin_path:
            entry["status_text"] = "未检测到"
        elif not entry["logged_in"]:
            entry["status_text"] = "已安装 · 待登录账号"
        elif real_cnt > 0:
            entry["status_text"] = f"已就绪 · {real_cnt} 个订阅模型"
        else:
            entry["status_text"] = "已就绪 · 默认订阅模型"
    elif h["kind"] == "api":
        api_models = []
        if active_cfg.get("provider") == "openai_api" and active_cfg.get("api_key"):
            api_models = list_openai_api_models(active_cfg.get("api_base", ""), active_cfg.get("api_key", ""))
        entry["installed"] = True
        entry["running"] = True
        entry["bin_path"] = ""
        entry["models"] = api_models
        entry["models_source"] = (
            f"已实时拉取接口可用模型（{len(api_models)} 个）"
            if api_models else "填入 Base URL 和 API Key 后，点击「探测可用模型」自动拉取"
        )
        entry["status_text"] = "可配置"
    elif h["kind"] == "builtin":
        entry["installed"] = True
        entry["running"] = True
        entry["bin_path"] = ""
        entry["models"] = []
        entry["models_source"] = "纯本地零成本引擎，无需选择模型"
        entry["status_text"] = "随时可用"
    else:
        entry["installed"] = True
        entry["running"] = True
        entry["bin_path"] = ""
        entry["models"] = [""]
        entry["models_source"] = "可填写自定义 CLI 模板与模型名"
        entry["status_text"] = "可配置"
    entry["install_info"] = get_install_recipe(h["id"])
    return entry


def detect_harnesses(force_refresh: bool = False) -> Dict[str, Any]:
    """并行扫描本机 Harness 并带 120s 内存缓存，切换 Agent / 模型时毫秒级响应（不再卡顿数秒）。"""
    active_cfg = load_brain_cfg()
    now = time.time()
    if not force_refresh:
        with HARNESS_CACHE_LOCK:
            cached = HARNESS_CACHE.get("data")
            if cached and (now - float(HARNESS_CACHE.get("ts") or 0.0) < HARNESS_CACHE_TTL):
                return {**cached, "active_brain": active_cfg}

    with ThreadPoolExecutor(max_workers=8) as pool:
        f_ollama = pool.submit(list_ollama_models)
        f_lms = pool.submit(list_lmstudio_models)
        ollama_info = f_ollama.result()
        lms_info = f_lms.result()
        futures = [pool.submit(_probe_single_harness, h, ollama_info, lms_info, active_cfg) for h in HARNESS_CATALOG]
        items = [f.result() for f in futures]

    payload = {
        "harnesses": items,
        "ollama_models": ollama_info[0],
        "lmstudio_models": lms_info[0],
        "active_brain": active_cfg,
    }
    with HARNESS_CACHE_LOCK:
        HARNESS_CACHE["ts"] = time.time()
        HARNESS_CACHE["data"] = payload
    return payload


def load_brain_cfg() -> Dict[str, Any]:
    default_cfg = {
        "provider": "builtin",
        "label": "内置零成本本地引擎",
        "model": "",
        "api_base": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "api_key": "",
        "ollama_url": "http://127.0.0.1:11434",
        "custom_cmd": "",
    }
    if BRAIN_CFG_FILE.exists():
        try:
            saved = json.loads(BRAIN_CFG_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                default_cfg.update(saved)
        except Exception:
            pass
    return default_cfg


def _is_valid_model_syntax(model: str) -> bool:
    if not model:
        return True
    if len(model) < 2 or len(model) > 96:
        return False
    if not re.search(r"[a-zA-Z]", model):
        return False
    return bool(re.fullmatch(r"[a-zA-Z0-9._:/\- ()+]+", model))


def validate_brain_cfg(cfg: Dict[str, Any]) -> Tuple[Optional[str], Dict[str, Any], Dict[str, Any]]:
    """严格校验所有 Agent / Harness 与模型名，拒绝不存在或乱填的模型（如 111）及未就绪服务。"""
    cur = load_brain_cfg()
    merged = dict(cur)
    for k in ("provider", "label", "model", "api_base", "api_key", "ollama_url", "custom_cmd"):
        if k in cfg and cfg[k] is not None:
            merged[k] = str(cfg[k]).strip()

    provider = merged.get("provider") or "builtin"
    model = merged.get("model") or ""
    detected = detect_harnesses()
    h_info = next((h for h in detected["harnesses"] if h["id"] == provider), None)
    if not h_info:
        return f"未知的接入类型：{provider}", merged, detected

    if not cfg.get("label"):
        merged["label"] = h_info["name"]

    kind = h_info["kind"]
    if kind == "builtin":
        merged["model"] = ""
        return None, merged, detected

    if model and not _is_valid_model_syntax(model):
        return f"模型名称「{model}」格式无效（不能是纯数字或非法字符），请从可用列表点选或留空使用默认配置。", merged, detected

    if kind == "cli":
        if not h_info.get("installed"):
            return f"本机尚未安装 {h_info['name']}，请先完成安装后再接入。", merged, detected
        if h_info.get("logged_in") is False:
            return f"{h_info['name']} 尚未登录订阅账号，请先点击「打开登录向导」完成浏览器授权。", merged, detected
        if provider == "antigravity" and not model:
            real_models = [m for m in (h_info.get("models") or []) if m]
            if real_models:
                merged["model"] = real_models[0]
                model = real_models[0]
            else:
                return "未检测到 Antigravity 可用模型，请先完成终端登录（agy）并点击「重新扫描本机 CLI」。", merged, detected
        if model:
            real_models = [m for m in (h_info.get("models") or []) if m]
            if real_models:
                lower_map = {m.lower(): m for m in real_models}
                if model.lower() in lower_map:
                    merged["model"] = lower_map[model.lower()]
                else:
                    preview = "、".join(real_models[:4])
                    return f"模型「{model}」不在 {h_info['name']} 当前可用模型中（例如：{preview}）。请直接点选上方模型胶囊，或留空沿用默认模型。", merged, detected
            else:
                # 若该 CLI 无本地模型缓存清单，仍按各厂商命名规范拦截明显胡乱输入
                provider_hints = {
                    "gemini_cli": ("gemini", "auto"),
                    "claude_code": ("claude", "sonnet", "opus", "haiku"),
                    "codex_cli": ("gpt", "o1", "o3", "o4", "codex"),
                    "qwen_code": ("qwen", "qwq", "coder"),
                    "antigravity": ("gemini", "claude", "gpt", "o3", "o4", "pro", "flash", "sonnet", "opus"),
                }
                hints = provider_hints.get(provider)
                if hints and not any(k in model.lower() for k in hints):
                    return f"「{model}」不是有效的 {h_info['name']} 模型名称，请输入正确模型 ID 或留空沿用订阅默认模型。", merged, detected
        return None, merged, detected

    if kind == "ollama":
        if not h_info.get("installed"):
            return "本机尚未安装 Ollama，请先安装后再接入。", merged, detected
        ollama_url = merged.get("ollama_url") or "http://127.0.0.1:11434"
        if not re.match(r"^https?://", ollama_url, re.I):
            return "Ollama 服务地址格式无效，需以 http:// 或 https:// 开头。", merged, detected
        o_models, o_running = list_ollama_models(ollama_url)
        if not o_models:
            return "本机 Ollama 尚未拉取任何模型，请先在终端运行 ollama pull qwen2.5vl 后再接入。", merged, detected
        if not o_running:
            return f"Ollama 服务当前未启动（{ollama_url}），请先打开 Ollama 应用后再接入。", merged, detected
        if not model:
            merged["model"] = o_models[0]
        else:
            o_map = {m.lower(): m for m in o_models}
            if model.lower() in o_map:
                merged["model"] = o_map[model.lower()]
            elif f"{model.lower()}:latest" in o_map:
                merged["model"] = o_map[f"{model.lower()}:latest"]
            else:
                preview = "、".join(o_models[:4])
                return f"本机 Ollama 未找到模型「{model}」（当前已安装：{preview}）。", merged, detected
        return None, merged, detected

    if kind == "lmstudio":
        lms_models, lms_running = list_lmstudio_models()
        if not lms_running:
            return "LM Studio Local Server 未运行（127.0.0.1:1234），请先打开 LM Studio 并启动本地服务。", merged, detected
        if not lms_models:
            return "LM Studio 尚未加载任何模型，请先在 LM Studio 内加载模型。", merged, detected
        if not model:
            merged["model"] = lms_models[0]
        else:
            l_map = {m.lower(): m for m in lms_models}
            if model.lower() in l_map:
                merged["model"] = l_map[model.lower()]
            else:
                preview = "、".join(lms_models[:4])
                return f"LM Studio 当前未加载模型「{model}」（已加载：{preview}）。", merged, detected
        return None, merged, detected

    if kind == "api":
        api_base = (merged.get("api_base") or "").rstrip("/")
        api_key = merged.get("api_key") or ""
        if not re.match(r"^https?://", api_base, re.I):
            return "请填写有效的 API Base URL（以 http:// 或 https:// 开头）。", merged, detected
        is_local = ("127.0.0.1" in api_base) or ("localhost" in api_base)
        if not is_local and not api_key:
            return "请先填写 API Key（仅本机地址可留空）。", merged, detected
        if not model:
            return "请先点击「探测可用模型」并选择模型，或填写有效的模型 ID。", merged, detected
        # 实时向 /models 校验 API Key 与模型名是否真实存在
        try:
            headers = {"User-Agent": "LoomTrain/1.0"}
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"
            req = urllib.request.Request(f"{api_base}/models", headers=headers, method="GET")
            with urllib.request.urlopen(req, timeout=5.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                api_ms = [m.get("id", "") for m in data.get("data", []) if m.get("id")]
                if api_ms:
                    a_map = {m.lower(): m for m in api_ms}
                    if model.lower() in a_map:
                        merged["model"] = a_map[model.lower()]
                    else:
                        preview = "、".join(api_ms[:4])
                        return f"该 API 接口不存在模型「{model}」（可用示例：{preview}）。请点「探测可用模型」后直接点选。", merged, detected
        except urllib.error.HTTPError as he:
            if he.code in (401, 403):
                return f"API Key 鉴权失败（HTTP {he.code}），请核对 API Key 或 Base URL。", merged, detected
        except Exception:
            # 某些兼容代理未开放 /models，已完成基础格式校验则放行
            pass
        return None, merged, detected

    if kind == "custom_cli":
        tmpl = merged.get("custom_cmd") or ""
        if not tmpl or "{prompt}" not in tmpl:
            return "请填写包含 {prompt} 占位符的自定义 CLI 命令模板，例如：openclaw ask \"{prompt}\"。", merged, detected
        first_tok = tmpl.split()[0].strip("\"'")
        if not (find_cli_binary([first_tok]) or Path(first_tok).expanduser().is_file()):
            return f"本机未找到可执行命令「{first_tok}」，请确认已安装或填写绝对路径。", merged, detected
        return None, merged, detected

    return None, merged, detected


def save_brain_cfg(cfg: Dict[str, Any]) -> Dict[str, Any]:
    cur = load_brain_cfg()
    for k in ("provider", "label", "model", "api_base", "api_key", "ollama_url", "custom_cmd"):
        if k in cfg and cfg[k] is not None:
            cur[k] = str(cfg[k]).strip()
    match = next((h for h in HARNESS_CATALOG if h["id"] == cur["provider"]), None)
    if match and not cfg.get("label"):
        cur["label"] = match["name"]
    BRAIN_CFG_FILE.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
    return cur


def _extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    if not text:
        return None
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:
        return None


def _run_cancellable_cmd(
    cmd_args: List[str],
    env: Dict[str, str],
    timeout: int,
    task_id: Optional[str] = None,
) -> Tuple[int, str, str]:
    """执行可中途取消的 CLI 子进程（轮询 cancel_event 并及时 terminate 释放后台进程）。"""
    if is_task_cancelled(task_id):
        raise TaskCancelledError("任务已取消")
    proc = subprocess.Popen(
        cmd_args,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    set_task_proc(task_id, proc)
    deadline = time.time() + max(5, int(timeout or 35))
    try:
        while True:
            if is_task_cancelled(task_id):
                try:
                    proc.terminate()
                except Exception:
                    pass
                try:
                    proc.wait(timeout=1.5)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                raise TaskCancelledError("任务已取消")
            rc = proc.poll()
            if rc is not None:
                out, err = proc.communicate()
                return rc, out or "", err or ""
            if time.time() >= deadline:
                try:
                    proc.terminate()
                except Exception:
                    pass
                try:
                    proc.kill()
                except Exception:
                    pass
                return -1, "", "timeout"
            time.sleep(0.14)
    finally:
        set_task_proc(task_id, None)


def invoke_brain_json(
    prompt: str,
    image_bytes_list: Optional[List[bytes]] = None,
    brain_cfg: Optional[Dict[str, Any]] = None,
    timeout: int = 35,
    task_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """统一调用用户接入的大模型（订阅制 CLI Harness / 本地 Ollama / 兼容 API），支持中途取消。"""
    if is_task_cancelled(task_id):
        raise TaskCancelledError("任务已取消")
    cfg = brain_cfg or load_brain_cfg()
    provider = (cfg.get("provider") or "builtin").strip()
    if provider == "builtin":
        return None

    # 预处理缩略图，避免过大拖慢多模态推理
    b64_imgs: List[str] = []
    temp_paths: List[Path] = []
    for idx, raw in enumerate((image_bytes_list or [])[:4]):
        try:
            with Image.open(io.BytesIO(raw)) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((512, 512), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=82)
                jpg = buf.getvalue()
                b64_imgs.append(base64.b64encode(jpg).decode("ascii"))
                tp = TEMP_VISION_DIR / f"sample_{uuid.uuid4().hex[:8]}_{idx}.jpg"
                tp.write_bytes(jpg)
                temp_paths.append(tp)
        except Exception:
            continue

    try:
        # 1. 本地 Ollama（原生支持视觉模型）
        if provider == "ollama":
            base = (cfg.get("ollama_url") or "http://127.0.0.1:11434").rstrip("/")
            model = (cfg.get("model") or "").strip()
            if not model:
                models, _ = list_ollama_models(base)
                model = models[0] if models else ""
            if not model:
                return None
            msg: Dict[str, Any] = {"role": "user", "content": prompt}
            if b64_imgs:
                msg["images"] = b64_imgs
            payload = {"model": model, "stream": False, "messages": [msg]}
            req = urllib.request.Request(
                f"{base}/api/chat",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                content = (body.get("message") or {}).get("content") or ""
                return _extract_json_block(content)

        # 2. OpenAI 兼容 API 或 LM Studio 本地服务
        if provider in ("openai_api", "lm_studio"):
            is_lms = provider == "lm_studio"
            api_key = "" if is_lms else (cfg.get("api_key") or "").strip()
            api_base = ("http://127.0.0.1:1234/v1" if is_lms else (cfg.get("api_base") or "https://dashscope.aliyuncs.com/compatible-mode/v1")).rstrip("/")
            model = (cfg.get("model") or "").strip()
            if is_lms and not model:
                lms_ms, _ = list_lmstudio_models(api_base)
                model = lms_ms[0] if lms_ms else "local-model"
            elif not model:
                model = "qwen-vl-max"
            if not is_lms and not api_key and "127.0.0.1" not in api_base and "localhost" not in api_base:
                return None
            content_parts: List[Dict[str, Any]] = [{"type": "text", "text": prompt}]
            for b64 in b64_imgs:
                content_parts.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}})
            payload = {
                "model": model,
                "temperature": 0.2,
                "messages": [{"role": "user", "content": content_parts}],
            }
            headers = {"Content-Type": "application/json"}
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"
            req = urllib.request.Request(
                f"{api_base}/chat/completions",
                data=json.dumps(payload).encode("utf-8"),
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                content = body["choices"][0]["message"]["content"]
                return _extract_json_block(content)

        # 3. 订阅制 CLI Harness（Claude Code / Codex / Gemini / Qwen / OpenCode / Copilot / 自定义 CLI）
        env = dict(os.environ)
        env["PATH"] = build_expanded_path()
        full_prompt = prompt
        if temp_paths:
            paths_str = "\n".join(f"- {p}" for p in temp_paths)
            full_prompt += f"\n\n（本地样图文件位置，若支持看图可直接读取参考：\n{paths_str}\n）"

        chosen_model = (cfg.get("model") or "").strip()
        cmd_args: Optional[List[str]] = None
        if provider == "antigravity":
            b = find_cli_binary(["agy"])
            if b:
                cmd_args = [b, "-p", full_prompt, "--output-format", "text"]
                if chosen_model:
                    cmd_args.extend(["--model", chosen_model])
        elif provider == "claude_code":
            b = find_cli_binary(["claude"])
            if b:
                cmd_args = [b, "-p", full_prompt, "--output-format", "text"]
                if chosen_model:
                    cmd_args.extend(["--model", chosen_model])
        elif provider == "codex_cli":
            b = find_cli_binary(["codex"])
            if b:
                cmd_args = [b, "exec"]
                if chosen_model:
                    cmd_args.extend(["-m", chosen_model])
                cmd_args.append(full_prompt)
        elif provider == "gemini_cli":
            b = find_cli_binary(["gemini"])
            if b:
                cmd_args = [b]
                if chosen_model:
                    cmd_args.extend(["-m", chosen_model])
                cmd_args.extend(["-p", full_prompt])
        elif provider == "qwen_code":
            b = find_cli_binary(["qwen"])
            if b:
                cmd_args = [b]
                if chosen_model:
                    cmd_args.extend(["-m", chosen_model])
                cmd_args.extend(["-p", full_prompt])
        elif provider == "cursor_agent":
            b = find_cli_binary(["cursor-agent", "agent"])
            if b:
                cmd_args = [b]
                if chosen_model:
                    cmd_args.extend(["--model", chosen_model])
                cmd_args.extend(["-p", full_prompt])
        elif provider == "opencode":
            b = find_cli_binary(["opencode", "aider"])
            if b:
                if os.path.basename(b) == "opencode":
                    cmd_args = [b, "run"] + (["-m", chosen_model] if chosen_model else []) + [full_prompt]
                else:
                    cmd_args = [b, "--message", full_prompt, "--yes"] + (["--model", chosen_model] if chosen_model else [])
        elif provider == "copilot_cli":
            b = find_cli_binary(["copilot"])
            if b:
                cmd_args = [b, "-p", full_prompt]
                if chosen_model:
                    cmd_args.extend(["--model", chosen_model])
        elif provider == "cline_custom":
            tmpl = (cfg.get("custom_cmd") or "").strip()
            if tmpl:
                try:
                    raw_tokens = shlex.split(tmpl)
                    cmd_args = [tok.replace("{prompt}", full_prompt).replace("{model}", chosen_model) for tok in raw_tokens]
                except Exception:
                    cmd_args = None

        if cmd_args:
            rc, out_s, err_s = _run_cancellable_cmd(cmd_args, env=env, timeout=timeout, task_id=task_id)
            if rc != 0:
                err_snip = ((err_s or out_s or "").strip().splitlines() or [""])[0][:200]
                print(f"[LoomTrain][brain:{provider}] rc={rc} {err_snip}", flush=True)
            return _extract_json_block(out_s or err_s)
    except TaskCancelledError:
        raise
    except Exception:
        return None
    finally:
        for tp in temp_paths:
            try:
                tp.unlink(missing_ok=True)
            except Exception:
                pass
    return None


def analyze_session_style(session: Dict[str, Any], brain_cfg: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """上传/载入素材后自动检测视觉风格特征，生成输入框里的浅色建议文字。"""
    cfg = brain_cfg or load_brain_cfg()
    valid_items = [it for it in session["items"] if it.get("width", 0) > 0 and it.get("height", 0) > 0]
    if not valid_items:
        return {
            "suggested_goal": "高清商业设计视觉风格，构图干净、材质与光影统一",
            "suggested_trigger": session.get("trigger_word") or "trgr_custom",
            "visual_features": ["待补充素材"],
            "analyzed_by": cfg.get("label") or "内置视觉引擎",
            "used_external_brain": False,
        }

    # 均匀抽样 4 张代表图计算真实视觉像素统计
    step = max(1, len(valid_items) // 4)
    samples = valid_items[::step][:4]
    sample_bytes: List[bytes] = []
    lumas: List[float] = []
    sats: List[float] = []
    orient_counts = {"landscape": 0, "portrait": 0, "square": 0}
    sample_caps: List[str] = []

    for it in samples:
        if it.get("original_caption"):
            sample_caps.append(it["original_caption"][:140])
        w, h = it["width"], it["height"]
        if w > h * 1.15:
            orient_counts["landscape"] += 1
        elif h > w * 1.15:
            orient_counts["portrait"] += 1
        else:
            orient_counts["square"] += 1
        try:
            raw = read_item_bytes(session, it)
            sample_bytes.append(raw)
            with Image.open(io.BytesIO(raw)) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((256, 256), Image.Resampling.LANCZOS)
                hsv = im.convert("HSV")
                st_l = ImageStat.Stat(im.convert("L"))
                st_h = ImageStat.Stat(hsv)
                lumas.append(st_l.mean[0])
                sats.append(st_h.mean[1])
        except Exception:
            continue

    avg_luma = sum(lumas) / max(1, len(lumas)) if lumas else 128.0
    avg_sat = sum(sats) / max(1, len(sats)) if sats else 60.0
    tone_zh = "深色暗调" if avg_luma < 85 else ("明亮浅色" if avg_luma > 175 else "柔和中性明暗")
    sat_zh = "低饱和极简配色" if avg_sat < 48 else ("高饱和鲜明色彩" if avg_sat > 115 else "克制均衡配色")
    dom_orient = max(orient_counts, key=orient_counts.get)
    orient_zh = {"landscape": "横版构图", "portrait": "竖版构图", "square": "方形构图"}[dom_orient]

    # 结合名称与已有描述推断设计主题类别（用于兜底或辅助大模型）
    joined_hint = (session.get("name", "") + " " + " ".join(sample_caps)).lower()
    if any(k in joined_hint for k in ("dashboard", "mobile_ui", "ui", "interface", "sidebar", "kpi")):
        domain_zh = "现代界面与数据仪表盘 UI，模块化卡片排版、清晰信息层级"
        trig_guess = "trgr_dark_ui" if avg_luma < 95 else "trgr_clean_ui"
    elif any(k in joined_hint for k in ("packaging", "box", "bottle", "mockup", "cosmetic", "tube")):
        domain_zh = "极简商业包装与产品样机，细腻材质肌理与自然棚拍光影"
        trig_guess = "trgr_pkg_mockup"
    elif any(k in joined_hint for k in ("arch", "concrete", "facade", "shadow", "building")):
        domain_zh = "极简几何建筑与利落日光斜影摄影，干净留白"
        trig_guess = "trgr_arch_shadow"
    elif any(k in joined_hint for k in ("serif", "wordmark", "typography", "letter")):
        domain_zh = "高对比衬线品牌字标与编辑排版，精致负空间"
        trig_guess = "trgr_luxury_serif"
    elif any(k in joined_hint for k in ("data_viz", "chart", "histogram", "infographic")):
        domain_zh = "极简数据可视化与信息图表设计，清爽网格与清晰层级"
        trig_guess = "trgr_data_viz"
    elif any(k in joined_hint for k in ("lantern", "花灯", "灯笼", "palace", "pomegranate", "majiayao")):
        domain_zh = "中国传统纯手工透光花灯设计，暖黄内光绸布与红金木框工艺"
        trig_guess = "trgr_artisan_lantern"
    elif any(k in joined_hint for k in ("glass", "3d", "clay", "chrome", "podium", "inflated")):
        domain_zh = "3D 视觉渲染与材质光影设计，柔和立体体积感"
        trig_guess = slugify_trigger(session.get("name", "3d_style"))
    else:
        domain_zh = "统一视觉语言与精致构图的设计作品风格"
        trig_guess = slugify_trigger(session.get("name", "custom"))

    fallback_goal = f"{tone_zh}{orient_zh}，{sat_zh}，{domain_zh}"
    features = [tone_zh, sat_zh, orient_zh, f"共 {len(valid_items)} 张"]

    # 若用户接入了外部 Harness / Ollama / API，调用它做更精准的视觉特征总结
    used_external = False
    if (cfg.get("provider") or "builtin") != "builtin":
        prompt = (
            "你是资深视觉设计总监与 LoRA 数据集策划。请根据提供的样图及统计特征，提炼这套训练素材的核心视觉风格，"
            "并返回严格 JSON（不要 markdown 代码块）：\n"
            '{"suggested_goal": "一句 22~45 字的自然中文风格描述，突出画面色调、材质/媒介、构图与设计语言",'
            ' "suggested_trigger": "以 trgr_ 开头的全小写英文下划线独立触发词（2~3个词）",'
            ' "visual_features": ["特征标签1", "特征标签2", "特征标签3"]}\n'
            f"数据集名称：{session.get('name', '')}\n"
            f"像素统计：{tone_zh}（平均亮度 {avg_luma:.0f}/255）、{sat_zh}（平均饱和度 {avg_sat:.0f}/255）、{orient_zh}\n"
            f"已有样本描述参考：{' | '.join(sample_caps[:3]) or '无'}"
        )
        res = invoke_brain_json(prompt, sample_bytes, cfg, timeout=30)
        if res and res.get("suggested_goal"):
            used_external = True
            sg = str(res["suggested_goal"]).strip()
            st = str(res.get("suggested_trigger") or trig_guess).strip()
            if not st.startswith("trgr_"):
                st = slugify_trigger(st)
            vf = res.get("visual_features")
            if isinstance(vf, list) and vf:
                features = [str(x)[:16] for x in vf[:4]]
            return {
                "suggested_goal": sg,
                "suggested_trigger": st,
                "visual_features": features,
                "analyzed_by": cfg.get("label") or cfg.get("provider"),
                "used_external_brain": True,
            }

    return {
        "suggested_goal": fallback_goal,
        "suggested_trigger": trig_guess,
        "visual_features": features,
        "analyzed_by": (f"{cfg.get('label')}（本地像素辅助）" if cfg.get("provider") != "builtin" else "内置视觉特征引擎"),
        "used_external_brain": used_external,
    }


def heuristic_clean_session(
    session: Dict[str, Any],
    goal: str,
    trigger: str,
    llm_cfg: Optional[Dict[str, str]] = None,
    emit: Optional[Callable[[str, Dict[str, Any]], None]] = None,
    task_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    结合视觉像素指标 + 感知哈希去重 + 语义漂移/水印规则 + 用户已接入的大模型（Harness / Ollama / API）
    对整个数据集执行一键智能清洗，支持真实流式 SSE 进度汇报与中途停止。
    """
    def _emit(ev: str, payload: Dict[str, Any]) -> None:
        if emit:
            try:
                emit(ev, payload)
            except Exception:
                pass

    if is_task_cancelled(task_id):
        raise TaskCancelledError("清洗任务已取消")

    brain_cfg = load_brain_cfg()
    if llm_cfg and isinstance(llm_cfg, dict):
        for k, v in llm_cfg.items():
            if v:
                brain_cfg[k] = v

    provider = brain_cfg.get("provider") or "builtin"
    session["trigger_word"] = trigger
    items = session["items"]
    total_items = len(items)
    used_llm = False
    llm_count = 0
    per_image_vision = provider in ("ollama", "openai_api", "lm_studio")

    _emit("phase", {
        "stage": 0,
        "badge": "像素初筛",
        "orb": "searching",
        "text": f"开始解析 {total_items} 张素材分辨率、像素方差与感知哈希指纹…",
    })

    # 水印 / 广告 / 跑偏关键词规则
    watermark_re = re.compile(r"(watermark|shutterstock|depositphotos|pngtree|istock|getty|editable template|mockup \d|framer|mega sale|clearance sale|boikot|protest|keep out)", re.I)
    archival_re = re.compile(r"(nist|annual report|19th century|scanned book|blank page|government report|election poster|reward poster|wikipedia|font specimen|historical portrait|black-and-white photograph)", re.I)
    promo_re = re.compile(r"(gaming dashboard ui design|your website in framer|brand name|lorem ipsum|up to \d+% off)", re.I)

    goal_low = goal.lower()
    wants_ui = any(k in goal_low for k in ("ui", "dashboard", "data", "viz", "界面", "仪表", "看板", "图表"))
    wants_3d = any(k in goal_low for k in ("3d", "clay", "glass", "podium", "chrome", "inflated", "粘土", "玻璃", "展台"))
    wants_typo = any(k in goal_low for k in ("serif", "wordmark", "poster", "typo", "字体", "海报", "排版"))

    seen_hashes: List[Tuple[str, int]] = []
    thoughts: List[str] = [
        f"载入数据集「{session['name']}」，共 {len(items)} 张候选素材，目标风格「{goal[:42]}」，触发词 `{trigger}`。",
    ]
    if provider != "builtin":
        thoughts.append(f"当前已接入大脑：{brain_cfg.get('label', provider)}，将结合视觉特征与像素体检联合清洗。")
    else:
        thoughts.append("当前使用内置零成本本地视觉质检引擎（像素方差检空白 + dHash 感知去重 + 分辨率/比例体检 + 水印与跑偏初筛）。")

    # 若接入的是订阅制 CLI Harness（如 Claude Code / Codex / Gemini），用 1 次批量摘要调用辅助判定离群样本（避免循环开 50 个子进程卡死）
    harness_drops: Dict[str, str] = {}
    if provider not in ("builtin", "ollama", "openai_api", "lm_studio"):
        _emit("phase", {
            "stage": 2,
            "badge": "语义质检",
            "orb": "weaving",
            "text": f"正在调用 {brain_cfg.get('label', provider)} 对 {min(60, total_items)} 张素材做全局风格与离群评审…",
        })
        cap_lines = [
            f"{it['id']}|{it['filename']}|{it['width']}x{it['height']}|std={it['luma_std']}|{(it.get('original_caption') or '')[:90]}"
            for it in items[:60]
        ]
        batch_prompt = (
            f"你是 LoRA 数据集质检专家。目标风格：{goal}。\n"
            f"以下是候选素材清单（编号|文件名|尺寸|亮度标准差|原始描述），请挑出明显跑题、水印、空白、广告或风格冲突的编号，"
            f"返回严格 JSON（不要 markdown）：{{\"drop\": {{\"003\": \"原因\"}}, \"note\": \"一句话总结整体质量\"}}\n"
            + "\n".join(cap_lines)
        )
        batch_res = invoke_brain_json(batch_prompt, [], brain_cfg, timeout=35, task_id=task_id)
        if batch_res and isinstance(batch_res.get("drop"), dict):
            used_llm = True
            for k, v in batch_res["drop"].items():
                harness_drops[str(k).zfill(3)] = str(v)[:36]
            if batch_res.get("note"):
                thoughts.append(f"{brain_cfg.get('label', provider)} 整体评审：{batch_res['note']}")

    _emit("phase", {
        "stage": 1,
        "badge": "逐张体检",
        "orb": "solving",
        "text": f"开始逐张执行感知去重、水印筛查与触发词 `{trigger}` 标准化…",
    })
    counts = {"keep": 0, "review": 0, "drop": 0}

    for idx_it, it in enumerate(items, start=1):
        if is_task_cancelled(task_id):
            raise TaskCancelledError("清洗任务已取消")
        tags: List[str] = []
        reasons: List[str] = []
        score = 88

        if it["id"] in harness_drops:
            score -= 55
            tags.append(f"{brain_cfg.get('label', 'Harness')} 建议剔除")
            reasons.append(harness_drops[it["id"]])

        if it["width"] == 0 or it["height"] == 0:
            it["score"] = 0
            it["status"] = "drop"
            it["reason"] = "文件损坏，无法解码"
            it["tags"] = ["损坏文件"]
            counts["drop"] += 1
            continue

        # 1. 空白 / 纯色检测
        if it["luma_std"] < 14.0:
            score -= 75
            tags.append("纯色/空白废图")
            reasons.append(f"画面几乎纯色（亮度标准差仅 {it['luma_std']}）")

        # 2. 分辨率与比例检测
        short_edge = min(it["width"], it["height"])
        long_edge = max(it["width"], it["height"])
        if long_edge < 768 or short_edge < 512:
            score -= 42
            tags.append("分辨率偏低")
            reasons.append(f"尺寸过小 ({it['width']}×{it['height']})")
        elif long_edge < 1024:
            score -= 10
            tags.append("中分辨率")

        if it["aspect"] > 2.6:
            score -= 28
            tags.append("比例极端")
            reasons.append(f"长宽比过大 ({it['aspect']}:1)")

        # 3. 感知哈希去重
        dup_of = None
        for prev_id, prev_hash in seen_hashes:
            if hamming_distance(it["dhash"], prev_hash) <= 5:
                dup_of = prev_id
                break
        if dup_of:
            score -= 55
            tags.append("近似重复")
            reasons.append(f"与 #{dup_of} 构图高度重复")
        else:
            seen_hashes.append((it["id"], it["dhash"]))

        # 4. 文本描述 & 来源质量语义检测
        cap = it.get("original_caption") or ""
        dom = (it.get("source_domain") or "").lower()

        if watermark_re.search(cap):
            score -= 60
            tags.append("疑似水印/广告")
            reasons.append("描述命中水印或促销模板特征")
        if promo_re.search(cap):
            score -= 48
            tags.append("营销文案杂图")
            reasons.append("含明显推广标语，易污染生成画面")
        if archival_re.search(cap):
            score -= 45
            tags.append("老旧扫描/跑偏")
            reasons.append("命中老旧档案/扫描件特征，与现代设计风格偏离")

        if wants_ui and any(k in cap.lower() for k in ("hand holding", "paper on desk", "wooden desk", "magnifying glass", "printed sheet")):
            score -= 36
            tags.append("实拍偏离 UI")
            reasons.append("检测到桌面纸张/手持实拍，非纯界面风格")

        if wants_3d and any(k in cap.lower() for k in ("stone statue", "marble statue", "pottery wheel", "outdoor", "museum", "cat in grass")):
            score -= 46
            tags.append("实景摄影跑题")
            reasons.append("偏向真实雕塑/户外摄影，与目标 3D 渲染偏离")

        if wants_typo and any(k in cap.lower() for k in ("book cover", "open book", "library", "sans-serif logo")):
            score -= 35
            tags.append("非目标字标")
            reasons.append("疑似古籍书页或无关字体标牌")

        if "wikimedia" in dom or "openverse" in dom:
            score -= 14
            tags.append("公共图库需复核")
            if not reasons:
                reasons.append("来自公共百科/图库源，建议快速人工复核风格一致性")
        elif "dribbble" in dom or "manuscdn" in dom:
            score += 6
            tags.append("高纯度设计源")

        # 5. 若接入了本地 Ollama 视觉模型或兼容 API，对前 25 张逐张调用真实视觉打分
        if per_image_vision and llm_count < 25:
            try:
                raw_bytes = read_item_bytes(session, it)
                v_prompt = (
                    f"你是专业的 AI LoRA 数据集质检专家。目标训练风格：{goal}。\n"
                    f"请审视这张图，返回严格 JSON（不要 markdown 代码块）：\n"
                    f'{{"score": 0到100整数, "status": "keep"或"review"或"drop", '
                    f'"reason": "25字以内中文判断理由（重点检查水印/空白/文字广告/跑题）", '
                    f'"caption": "以 {trigger}, 开头的简洁英文描述"}}\n'
                    f"参考原有描述：{cap[:140]}"
                )
                llm_res = invoke_brain_json(v_prompt, [raw_bytes], brain_cfg, timeout=25, task_id=task_id)
                if llm_res and "score" in llm_res:
                    used_llm = True
                    llm_count += 1
                    score = int(llm_res.get("score", score))
                    it["caption"] = rewrite_trigger(str(llm_res.get("caption", cap)), trigger, fallback_desc=goal)
                    it["reason"] = str(llm_res.get("reason", "视觉模型已评估"))
                    st_val = llm_res.get("status", "")
                    it["status"] = st_val if st_val in ("keep", "review", "drop") else (
                        "keep" if score >= 75 else ("review" if score >= 52 else "drop")
                    )
                    it["score"] = max(0, min(100, score))
                    it["tags"] = tags + [f"{brain_cfg.get('label', '视觉模型')}复核"]
                    counts[it["status"]] += 1
                    _emit("progress", {
                        "done": idx_it,
                        "total": total_items,
                        "keep": counts["keep"],
                        "review": counts["review"],
                        "drop": counts["drop"],
                        "filename": it["filename"],
                        "stage": 2,
                        "badge": "视觉复核",
                        "text": f"视觉模型已评估 {idx_it}/{total_items} 张（保留 {counts['keep']} · 复核 {counts['review']} · 剔除 {counts['drop']}）",
                    })
                    continue
            except TaskCancelledError:
                raise
            except Exception:
                pass

        score = max(0, min(100, score))
        if score >= 75:
            status = "keep"
            reason = reasons[0] if reasons else "构图清晰、画质达标且与目标风格一致"
        elif score >= 50:
            status = "review"
            reason = reasons[0] if reasons else "风格边缘匹配，建议展开预览后决定"
        else:
            status = "drop"
            reason = "；".join(reasons[:2]) if reasons else "综合质检分偏低，建议剔除防污染"

        it["score"] = score
        it["status"] = status
        it["reason"] = reason
        it["tags"] = tags if tags else ["画质达标"]
        it["caption"] = rewrite_trigger(cap, trigger, fallback_desc=goal)
        counts[status] += 1
        if emit and (idx_it == total_items or idx_it % max(1, total_items // 10) == 0):
            _emit("progress", {
                "done": idx_it,
                "total": total_items,
                "keep": counts["keep"],
                "review": counts["review"],
                "drop": counts["drop"],
                "filename": it["filename"],
                "stage": 3 if idx_it > total_items * 0.7 else 1,
                "badge": "重写描述" if idx_it > total_items * 0.7 else "感知去重",
                "text": f"已质检 {idx_it}/{total_items} 张（保留 {counts['keep']} · 复核 {counts['review']} · 剔除 {counts['drop']}）",
            })

    thoughts.append(
        f"清洗完成：推荐保留 {counts['keep']} 张，待人工复核 {counts['review']} 张，建议剔除 {counts['drop']} 张。"
    )
    if counts["keep"] < 15:
        thoughts.append("提示：高分图少于 15 张，建议从「待确认」中补选，或在后续步骤用 192G 算力做种子扩增。")
    elif counts["keep"] >= 30:
        thoughts.append("数据集纯度与数量均已达到 FLUX.1-dev LoRA 理想起步线，可直接打包进入平台选择。")

    return {
        "used_llm": used_llm,
        "llm_scored_count": llm_count,
        "summary": counts,
        "thoughts": thoughts,
        "session": serialize_session(session),
    }


def export_clean_package(session: Dict[str, Any], selected_ids: Optional[List[str]] = None) -> Dict[str, Any]:
    trigger = session["trigger_word"]
    safe_name = re.sub(r"[^a-zA-Z0-9_\-]+", "_", session["name"]).strip("_") or "custom_design"
    out_zip = EXPORTS_DIR / f"{safe_name}_ready.zip"

    chosen = []
    id_set = set(selected_ids) if selected_ids is not None else None
    for it in session["items"]:
        if id_set is not None:
            if it["id"] in id_set:
                chosen.append(it)
        elif it["status"] == "keep":
            chosen.append(it)

    if not chosen:
        raise ValueError("当前没有勾选任何保留图片，请至少保留 1 张素材。")

    with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        for idx, it in enumerate(chosen, start=1):
            stem = f"{idx:03d}"
            img_bytes = read_item_bytes(session, it)
            cap = rewrite_trigger(it.get("caption") or "", trigger)
            zf.writestr(f"dataset/{stem}.jpg", img_bytes)
            zf.writestr(f"dataset/{stem}.txt", cap.encode("utf-8"))

    return {
        "export_zip": str(out_zip),
        "zip_filename": out_zip.name,
        "size_mb": round(out_zip.stat().st_size / (1024 * 1024), 2),
        "count": len(chosen),
        "dataset_name": safe_name,
        "trigger_word": trigger,
    }


# ==================== 自适应步进训练决策引擎 ====================

PLATFORMS = {
    "modelscope": {
        "name": "魔搭 ModelScope（免费实例）",
        "login_url": "https://www.modelscope.cn/my/mynotebook",
        "workspace_root": "/mnt/workspace/lora_work",
        "model_source": "modelscope",
        "guide": [
            "点击上方按钮将在浏览器打开魔搭「我的 Notebook」，完成账号登录。",
            "直接点击现成「GPU环境（显存24G）」右侧的【启动】即可，不要点右上角跳去阿里云 PAI 的付费新建实例。",
            "进入网页版 Code Editor 后，点击底部【终端】标签，按下方每一步提示粘贴并回传结果。",
        ],
    },
    "colab": {
        "name": "Google Colab（海外免费 / Pro）",
        "login_url": "https://colab.research.google.com/",
        "workspace_root": "/content/lora_work",
        "model_source": "huggingface",
        "guide": [
            "点击上方按钮在浏览器打开 Google Colab 并登录 Google 账号，点击「新建笔记本」。",
            "在顶部菜单点【代码执行程序 → 更改运行时类型】，硬件加速器选 GPU（免费版为 T4 15G，Pro 可选 L4 24G / A100）。",
            "在代码格里用 `!` 前缀运行命令（或打开左下角终端），若需持久化权重建议挂载 Google Drive。",
        ],
    },
    "kaggle": {
        "name": "Kaggle Notebooks（每周免费 30 小时）",
        "login_url": "https://www.kaggle.com/code",
        "workspace_root": "/kaggle/working/lora_work",
        "model_source": "huggingface",
        "guide": [
            "点击上方按钮在浏览器登录 Kaggle（需完成手机号验证），点击「+ New Notebook」。",
            "在右侧 Settings 面板打开【Internet On】，Accelerator 选择【GPU T4 x2】（每周 30 小时免费额度）。",
            "注意 /kaggle/working 持久化目录约 20GB，训练 SDXL 非常宽裕；若跑 FLUX 建议把临时基座缓存放在 /tmp 并及时下载 .safetensors。",
        ],
    },
    "autodl": {
        "name": "AutoDL 弹性算力",
        "login_url": "https://www.autodl.com/console/instance/list",
        "workspace_root": "/root/autodl-tmp/lora_work",
        "model_source": "modelscope",
        "guide": [
            "在浏览器登录 AutoDL 控制台，租用 RTX 4090 (24G) 或 A100 实例。",
            "选择 PyTorch 2.3+ / CUDA 12.x 镜像开机后，可使用 JupyterLab 终端或直接填写 SSH 连接。",
            "建议把模型与数据集放在 /root/autodl-tmp 数据盘，避免系统盘爆满。",
        ],
    },
    "runpod": {
        "name": "RunPod 云端 GPU",
        "login_url": "https://www.runpod.io/console/pods",
        "workspace_root": "/workspace/lora_work",
        "model_source": "huggingface",
        "guide": [
            "登录 RunPod，部署 RTX 4090 / A40 / A100 Pod（挂载 /workspace 持久化卷）。",
            "海外节点直连 HuggingFace 速度快，若拉取 FLUX.1-dev 需提前备好 HF_TOKEN。",
        ],
    },
    "custom_ssh": {
        "name": "自有 Linux / SSH 服务器",
        "login_url": "",
        "workspace_root": "~/lora_work",
        "model_source": "modelscope",
        "guide": [
            "确保本机已配置 SSH 免密登录（或选择半自动复制模式）。",
            "支持 NVIDIA CUDA 24G+ 与 AMD ROCm 显卡，第一步探测将自动识别架构并切换参数。",
        ],
    },
}


# ==================== Hugging Face 通用基座模型库与实时检索 ====================

CURATED_HF_MODELS: List[Dict[str, Any]] = [
    {
        "repo_id": "black-forest-labs/FLUX.1-dev",
        "name": "FLUX.1-dev",
        "author": "black-forest-labs",
        "arch": "flux",
        "arch_label": "FLUX",
        "category": "flux",
        "pipeline_tag": "text-to-image",
        "vram_gb": 24,
        "vram_hint": "24G+ VRAM",
        "scheduler": "flowmatch",
        "guidance": 3.5,
        "gated": True,
        "ms_repo": "AI-ModelScope/FLUX.1-dev",
        "downloads": 2450000,
        "likes": 12400,
        "license": "Non-Commercial",
        "summary": "当前画质、材质光影与文字排版综合标杆，推荐 24G 及以上云端显卡训练设计 LoRA。",
        "tags": ["flux", "flowmatch", "高画质", "排版强"],
    },
    {
        "repo_id": "black-forest-labs/FLUX.1-schnell",
        "name": "FLUX.1-schnell",
        "author": "black-forest-labs",
        "arch": "flux",
        "arch_label": "FLUX",
        "category": "flux",
        "pipeline_tag": "text-to-image",
        "vram_gb": 24,
        "vram_hint": "24G+ VRAM",
        "scheduler": "flowmatch",
        "guidance": 1.0,
        "gated": False,
        "ms_repo": "AI-ModelScope/FLUX.1-schnell",
        "downloads": 1820000,
        "likes": 6200,
        "license": "Apache-2.0",
        "summary": "Apache 2.0 宽松商用许可，4 步极速出图且无需 HF 授权协议，适合商用快速迭代。",
        "tags": ["flux", "apache-2.0", "免授权", "极速"],
    },
    {
        "repo_id": "ostris/Flex.1-alpha",
        "name": "Flex.1-alpha",
        "author": "ostris",
        "arch": "flux",
        "arch_label": "FLUX",
        "category": "flux",
        "pipeline_tag": "text-to-image",
        "vram_gb": 24,
        "vram_hint": "24G+ VRAM",
        "scheduler": "flowmatch",
        "guidance": 3.5,
        "gated": False,
        "ms_repo": "",
        "downloads": 185000,
        "likes": 1150,
        "license": "Apache-2.0",
        "summary": "由 ai-toolkit 作者打造的无引导蒸馏开源 FLUX 架构，免协议且对微调极度友好。",
        "tags": ["flux", "apache-2.0", "易微调"],
    },
    {
        "repo_id": "stabilityai/stable-diffusion-xl-base-1.0",
        "name": "SDXL 1.0 Base",
        "author": "stabilityai",
        "arch": "sdxl",
        "arch_label": "SDXL",
        "category": "sdxl",
        "pipeline_tag": "text-to-image",
        "vram_gb": 12,
        "vram_hint": "12G+ VRAM",
        "scheduler": "ddpm",
        "guidance": 7.0,
        "gated": False,
        "ms_repo": "AI-ModelScope/stable-diffusion-xl-base-1.0",
        "downloads": 6100000,
        "likes": 6800,
        "license": "OpenRAIL++",
        "summary": "生态最成熟的 1024px 经典基座，完美兼容免费 15G T4 与本机 Mac 离线推理。",
        "tags": ["sdxl", "轻量快速", "Mac离线"],
    },
    {
        "repo_id": "SG161222/RealVisXL_V5.0",
        "name": "RealVisXL V5.0",
        "author": "SG161222",
        "arch": "sdxl",
        "arch_label": "SDXL",
        "category": "sdxl",
        "pipeline_tag": "text-to-image",
        "vram_gb": 12,
        "vram_hint": "12G+ VRAM",
        "scheduler": "ddpm",
        "guidance": 6.5,
        "gated": False,
        "ms_repo": "",
        "downloads": 920000,
        "likes": 1950,
        "license": "OpenRAIL++",
        "summary": "商业棚拍、产品样机与真实人像写实风格首选 SDXL 社区基座，材质肌理细腻。",
        "tags": ["sdxl", "商业摄影", "写实"],
    },
    {
        "repo_id": "cagliostrolc/animagine-xl-4.0",
        "name": "Animagine XL 4.0",
        "author": "cagliostrolc",
        "arch": "sdxl",
        "arch_label": "SDXL",
        "category": "sdxl",
        "pipeline_tag": "text-to-image",
        "vram_gb": 12,
        "vram_hint": "12G+ VRAM",
        "scheduler": "ddpm",
        "guidance": 6.0,
        "gated": False,
        "ms_repo": "",
        "downloads": 640000,
        "likes": 2400,
        "license": "Fair AI",
        "summary": "二次元插画、角色原画与平面动漫风格标杆 SDXL 基座，线条与色块表现稳定。",
        "tags": ["sdxl", "插画", "二次元"],
    },
    {
        "repo_id": "stabilityai/stable-diffusion-3.5-large",
        "name": "SD 3.5 Large",
        "author": "stabilityai",
        "arch": "sd3",
        "arch_label": "SD 3.5",
        "category": "sd3",
        "pipeline_tag": "text-to-image",
        "vram_gb": 24,
        "vram_hint": "24G+ VRAM",
        "scheduler": "flowmatch",
        "guidance": 4.5,
        "gated": True,
        "ms_repo": "AI-ModelScope/stable-diffusion-3.5-large",
        "downloads": 1350000,
        "likes": 3600,
        "license": "Stability Community",
        "summary": "8B 参数 MMDiT 架构，强于复杂多主体构图、空间关系与提示词精准遵循。",
        "tags": ["sd3.5", "mmdit", "多主体"],
    },
    {
        "repo_id": "stabilityai/stable-diffusion-3.5-medium",
        "name": "SD 3.5 Medium",
        "author": "stabilityai",
        "arch": "sd3",
        "arch_label": "SD 3.5",
        "category": "sd3",
        "pipeline_tag": "text-to-image",
        "vram_gb": 16,
        "vram_hint": "16G+ VRAM",
        "scheduler": "flowmatch",
        "guidance": 4.5,
        "gated": True,
        "ms_repo": "AI-ModelScope/stable-diffusion-3.5-medium",
        "downloads": 620000,
        "likes": 1520,
        "license": "Stability Community",
        "summary": "2.5B 轻量级 MMDiT-X，兼顾高分辨率细节与 16G 显存友好度，微调收敛快。",
        "tags": ["sd3.5", "16G友好", "均衡"],
    },
    {
        "repo_id": "Qwen/Qwen-Image",
        "name": "Qwen-Image",
        "author": "Qwen",
        "arch": "qwen_image",
        "arch_label": "DiT",
        "category": "dit",
        "pipeline_tag": "text-to-image",
        "vram_gb": 24,
        "vram_hint": "24G+ VRAM",
        "scheduler": "flowmatch",
        "guidance": 4.0,
        "gated": False,
        "ms_repo": "Qwen/Qwen-Image",
        "downloads": 890000,
        "likes": 4300,
        "license": "Apache-2.0",
        "summary": "原生中英文文字渲染与商业海报排版表现极佳的新一代开源多模态生图基座。",
        "tags": ["中文排版", "海报", "apache-2.0"],
    },
    {
        "repo_id": "Kwai-Kolors/Kolors",
        "name": "Kolors 可图",
        "author": "Kwai-Kolors",
        "arch": "kolors",
        "arch_label": "DiT / 中文",
        "category": "dit",
        "pipeline_tag": "text-to-image",
        "vram_gb": 16,
        "vram_hint": "16G+ VRAM",
        "scheduler": "ddpm",
        "guidance": 6.5,
        "gated": False,
        "ms_repo": "Kwai-Kolors/Kolors",
        "downloads": 410000,
        "likes": 1780,
        "license": "Apache-2.0",
        "summary": "基于 ChatGLM 文本编码器的中英双语生图基座，国风、东方美学与中文理解突出。",
        "tags": ["中文理解", "东方美学", "16G"],
    },
    {
        "repo_id": "PixArt-alpha/PixArt-Sigma-XL-2-1024-MS",
        "name": "PixArt-Σ 1024",
        "author": "PixArt-alpha",
        "arch": "pixart",
        "arch_label": "DiT",
        "category": "dit",
        "pipeline_tag": "text-to-image",
        "vram_gb": 12,
        "vram_hint": "12G+ VRAM",
        "scheduler": "ddpm",
        "guidance": 4.5,
        "gated": False,
        "ms_repo": "AI-ModelScope/PixArt-Sigma-XL-2-1024-MS",
        "downloads": 310000,
        "likes": 940,
        "license": "OpenRAIL++",
        "summary": "仅 0.6B 参数却支持 1024~4K 极高分辨率的轻量 DiT 架构，极省显存与磁盘。",
        "tags": ["0.6B超轻", "高分", "省显存"],
    },
    {
        "repo_id": "stable-diffusion-v1-5/stable-diffusion-v1-5",
        "name": "Stable Diffusion 1.5",
        "author": "stable-diffusion-v1-5",
        "arch": "sd15",
        "arch_label": "SD 1.5",
        "category": "sd15",
        "pipeline_tag": "text-to-image",
        "vram_gb": 8,
        "vram_hint": "8G+ VRAM",
        "scheduler": "ddpm",
        "guidance": 7.5,
        "gated": False,
        "ms_repo": "AI-ModelScope/stable-diffusion-v1-5",
        "downloads": 9800000,
        "likes": 5100,
        "license": "OpenRAIL",
        "summary": "最轻量化、训练极快、插件与移动端兼容面最广的经典 512px 开源基座。",
        "tags": ["sd1.5", "8G可训", "极速"],
    },
]

CURATED_HF_MAP: Dict[str, Dict[str, Any]] = {m["repo_id"].lower(): m for m in CURATED_HF_MODELS}
HF_API_CACHE: Dict[str, Tuple[float, Any]] = {}
HF_CACHE_TTL = 180.0


def normalize_hf_repo_id(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return ""
    val = re.sub(r"^https?://(?:www\.)?(?:huggingface\.co|hf-mirror\.com)/", "", val, flags=re.I)
    val = val.split("?", 1)[0].split("#", 1)[0].strip("/")
    parts = [p for p in val.split("/") if p]
    if len(parts) >= 2:
        return f"{parts[0]}/{parts[1]}"
    return val


def infer_hf_model_meta(
    repo_id: str,
    tags: Optional[List[str]] = None,
    pipeline_tag: str = "",
    gated: Any = False,
    downloads: int = 0,
    likes: int = 0,
) -> Dict[str, Any]:
    clean_id = normalize_hf_repo_id(repo_id)
    curated = CURATED_HF_MAP.get(clean_id.lower())
    if curated:
        out = dict(curated)
        if downloads:
            out["downloads"] = downloads
        if likes:
            out["likes"] = likes
        if gated is not None:
            out["gated"] = bool(gated)
        return out

    low = (clean_id + " " + " ".join(tags or []) + " " + (pipeline_tag or "")).lower()
    author, name = clean_id.split("/", 1) if "/" in clean_id else ("huggingface", clean_id)
    is_gated = bool(gated) and str(gated).lower() not in ("false", "0", "none")

    if any(k in low for k in ("flux", "flex.1", "chroma", "shuttle-3", "kontext")):
        arch, arch_label, cat, vram, sched, guidance = "flux", "FLUX", "flux", 24, "flowmatch", 3.5
    elif any(k in low for k in ("sd3", "stable-diffusion-3", "sd-3")):
        vram = 16 if "medium" in low else 24
        arch, arch_label, cat, sched, guidance = "sd3", "SD 3.5", "sd3", "flowmatch", 4.5
    elif "qwen-image" in low or "qwen_image" in low:
        arch, arch_label, cat, vram, sched, guidance = "qwen_image", "DiT", "dit", 24, "flowmatch", 4.0
    elif "kolors" in low:
        arch, arch_label, cat, vram, sched, guidance = "kolors", "DiT / 中文", "dit", 16, "ddpm", 6.5
    elif "pixart" in low:
        arch, arch_label, cat, vram, sched, guidance = "pixart", "DiT", "dit", 12, "ddpm", 4.5
    elif any(k in low for k in ("hunyuan", "lumina", "cogview", "hidream", "sana", "aura-flow", "auraflow")):
        arch, arch_label, cat, vram, sched, guidance = "dit", "DiT", "dit", 20, "flowmatch", 4.5
    elif any(k in low for k in ("wan2", "wan-", "ltx-video", "cogvideo", "mochi", "text-to-video")):
        arch, arch_label, cat, vram, sched, guidance = "video", "Video DiT", "dit", 24, "flowmatch", 5.0
    elif any(k in low for k in ("sdxl", "xl", "pony", "illustrious", "animagine", "realvis", "juggernaut")):
        arch, arch_label, cat, vram, sched, guidance = "sdxl", "SDXL", "sdxl", 12, "ddpm", 7.0
    elif any(k in low for k in ("sd-1", "v1-5", "v1.5", "sd15", "sd1.5", "dreamshaper-8", "anything-v", "realistic-vision")):
        arch, arch_label, cat, vram, sched, guidance = "sd15", "SD 1.5", "sd15", 8, "ddpm", 7.5
    else:
        arch, arch_label, cat, vram, sched, guidance = "diffusers", "Diffusers", "dit", 16, "flowmatch", 5.0

    tag_pills = [arch_label]
    if pipeline_tag:
        tag_pills.append(pipeline_tag)
    if is_gated:
        tag_pills.append("需 HF Token")

    return {
        "repo_id": clean_id,
        "name": name,
        "author": author,
        "arch": arch,
        "arch_label": arch_label,
        "category": cat,
        "pipeline_tag": pipeline_tag or "text-to-image",
        "vram_gb": vram,
        "vram_hint": f"{vram}G+ VRAM",
        "scheduler": sched,
        "guidance": guidance,
        "gated": is_gated,
        "ms_repo": "",
        "downloads": int(downloads or 0),
        "likes": int(likes or 0),
        "license": "",
        "summary": f"来自 Hugging Face 社区（{author}），已自动识别为 {arch_label} 架构并匹配 {sched} 调度策略。",
        "tags": tag_pills[:4],
    }


def _hf_get_json(api_path: str, timeout: float = 5.5) -> Tuple[Optional[Any], str, int]:
    """访问 Hugging Face API（自动支持 hf-mirror.com 镜像与 macOS 系统 curl 回退）。"""
    now = time.time()
    cached = HF_API_CACHE.get(api_path)
    if cached and (now - cached[0]) < HF_CACHE_TTL:
        return cached[1], "cache", 200

    endpoints = [
        ("https://huggingface.co", "huggingface.co"),
        ("https://hf-mirror.com", "hf-mirror.com"),
    ]
    last_status = 0
    for base, label in endpoints:
        url = f"{base}{api_path}"
        raw = b""
        status = 0
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "LoomTrain/2.3", "Accept": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                status = getattr(resp, "status", 200)
                raw = resp.read()
        except urllib.error.HTTPError as he:
            status = he.code
            if status in (401, 403, 404):
                return None, label, status
        except Exception:
            try:
                proc = subprocess.run(
                    ["curl", "-sS", "-L", "--max-time", str(int(timeout)), "-w", "\n%{http_code}", url],
                    capture_output=True,
                    timeout=timeout + 1.5,
                )
                if proc.returncode == 0 and proc.stdout:
                    body_bytes, _, code_bytes = proc.stdout.rpartition(b"\n")
                    status = int(code_bytes.decode("ascii", "ignore").strip() or "0")
                    if status == 200:
                        raw = body_bytes
                    elif status in (401, 403, 404):
                        return None, label, status
            except Exception:
                status = 0
        last_status = status
        if status == 200 and raw:
            try:
                parsed = json.loads(raw.decode("utf-8"))
                HF_API_CACHE[api_path] = (now, parsed)
                return parsed, label, 200
            except Exception:
                continue
    return None, "", last_status


def search_hf_models(query: str = "", category: str = "all", limit: int = 18) -> Dict[str, Any]:
    q = (query or "").strip()
    cat = (category or "all").strip().lower()
    limit = max(6, min(30, int(limit or 18)))

    # 1. 空搜索且非热榜模式：瞬间返回内置精选模型目录（零延迟，离线亦可用）
    if not q and cat != "trending":
        items = [m for m in CURATED_HF_MODELS if cat in ("all", "") or m["category"] == cat]
        return {"models": items, "live": False, "curated": True, "endpoint": "curated", "total": len(items)}

    # 2. 若用户直接输入 owner/repo 或 HF 链接，同时尝试精确校验该仓库
    norm_direct = normalize_hf_repo_id(q)
    if "/" in norm_direct and re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", norm_direct):
        exact = inspect_hf_model(norm_direct)
        if exact.get("ok") and exact.get("model"):
            return {
                "models": [exact["model"]],
                "live": bool(exact.get("verified")),
                "curated": False,
                "endpoint": exact.get("endpoint", "huggingface.co"),
                "total": 1,
                "exact": True,
                "warning": exact.get("warning", ""),
            }

    # 3. 实时检索 Hugging Face Hub API
    params: Dict[str, str] = {
        "sort": "downloads",
        "direction": "-1",
        "limit": str(limit),
    }
    if q:
        params["search"] = q
        params["filter"] = "diffusers"
    else:
        params["pipeline_tag"] = "text-to-image"
        params["filter"] = "diffusers"

    qs_str = urllib.parse.urlencode(params)
    data, ep, _ = _hf_get_json(f"/api/models?{qs_str}")

    # 若带 diffusers 过滤结果太少，放宽为全站搜索（覆盖 GGUF / Comfy / 最新 DiT 仓库）
    if q and (not isinstance(data, list) or len(data) < 3):
        broad_qs = urllib.parse.urlencode({"search": q, "sort": "downloads", "direction": "-1", "limit": str(limit)})
        broad_data, broad_ep, _ = _hf_get_json(f"/api/models?{broad_qs}")
        if isinstance(broad_data, list) and len(broad_data) > len(data or []):
            data, ep = broad_data, broad_ep

    if isinstance(data, list) and data:
        results: List[Dict[str, Any]] = []
        seen = set()
        for row in data:
            rid = row.get("id") or row.get("modelId") or ""
            if not rid or rid.lower() in seen:
                continue
            seen.add(rid.lower())
            results.append(
                infer_hf_model_meta(
                    rid,
                    tags=row.get("tags") or [],
                    pipeline_tag=row.get("pipeline_tag") or "",
                    gated=row.get("gated", False),
                    downloads=row.get("downloads", 0),
                    likes=row.get("likes", 0),
                )
            )
        return {"models": results, "live": True, "curated": False, "endpoint": ep, "total": len(results)}

    # 4. 离线 / 网络不可达优雅降级：过滤内置精选目录
    ql = q.lower()
    fallback = [
        m for m in CURATED_HF_MODELS
        if (not ql or ql in m["repo_id"].lower() or ql in m["name"].lower() or ql in m["summary"].lower() or any(ql in t.lower() for t in m["tags"]))
    ]
    return {
        "models": fallback,
        "live": False,
        "curated": True,
        "endpoint": "offline-fallback",
        "total": len(fallback),
        "warning": "当前网络暂不可达 Hugging Face API，已显示内置精选目录（你仍可直接粘贴任意 owner/repo 仓库名选用）。",
    }


def inspect_hf_model(raw_repo: str) -> Dict[str, Any]:
    repo_id = normalize_hf_repo_id(raw_repo)
    if not repo_id or not re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", repo_id):
        return {"ok": False, "status": 400, "error": "仓库格式需为 owner/repo（例如 black-forest-labs/FLUX.1-dev 或完整 Hugging Face 链接）。"}

    data, ep, status = _hf_get_json(f"/api/models/{urllib.parse.quote(repo_id, safe='/')}")
    if status == 404:
        return {"ok": False, "status": 404, "error": f"未在 Hugging Face 上找到仓库「{repo_id}」，请核对作者与模型名称拼写。"}
    if isinstance(data, dict) and (data.get("id") or data.get("modelId")):
        meta = infer_hf_model_meta(
            data.get("id") or data.get("modelId") or repo_id,
            tags=data.get("tags") or [],
            pipeline_tag=data.get("pipeline_tag") or "",
            gated=data.get("gated", False),
            downloads=data.get("downloads", 0),
            likes=data.get("likes", 0),
        )
        return {"ok": True, "verified": True, "endpoint": ep, "model": meta}

    # 401/403（私有或受限）或网络离线时按仓库名推断，不阻断用户
    meta = infer_hf_model_meta(repo_id, gated=(status in (401, 403)))
    warn = (
        "该仓库为受限/私有仓库，拉取时请填写你的 HF Token。"
        if status in (401, 403)
        else "当前暂未连通 Hugging Face 校验接口，已按仓库名自动推断训练架构，可直接使用。"
    )
    return {"ok": True, "verified": False, "endpoint": ep or "inferred", "model": meta, "warning": warn}


def resolve_base_model_spec(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """将任意 Hugging Face 仓库 ID 或兼容旧 key（flux_dev / sdxl）统一解析为完整训练基座规格。"""
    raw_repo = (ctx.get("base_model_repo") or "").strip()
    raw_key = (ctx.get("base_model") or "flux_dev").strip()

    if not raw_repo:
        if raw_key == "flux_dev":
            raw_repo = "black-forest-labs/FLUX.1-dev"
        elif raw_key == "sdxl":
            raw_repo = "stabilityai/stable-diffusion-xl-base-1.0"
        elif "/" in raw_key:
            raw_repo = normalize_hf_repo_id(raw_key)
        else:
            raw_repo = "black-forest-labs/FLUX.1-dev"

    spec = infer_hf_model_meta(raw_repo)
    if ctx.get("base_model_arch"):
        spec["arch"] = ctx["base_model_arch"]
    if ctx.get("base_model_name"):
        spec["name"] = ctx["base_model_name"]
    if "base_model_gated" in ctx:
        spec["gated"] = bool(ctx["base_model_gated"])
    if ctx.get("base_model_ms_repo"):
        spec["ms_repo"] = ctx["base_model_ms_repo"]

    slug = re.sub(r"[^a-zA-Z0-9._-]+", "_", spec["name"]).strip("_") or "custom_base"
    spec["slug"] = slug
    return spec


def build_dynamic_yaml(ctx: Dict[str, Any]) -> str:
    """根据前序步骤实测硬件、所选任意 Hugging Face 基座与数据集结果，动态生成训练配置。"""
    ds_name = ctx.get("dataset_name", "custom_design")
    trigger = ctx.get("trigger_word", "trgr_custom")
    ws = ctx.get("workspace_root", "/mnt/workspace/lora_work")
    spec = resolve_base_model_spec(ctx)
    base_model = ctx.get("resolved_model_path") or f"{ws}/models/{spec['slug']}"
    vram_gb = float(ctx.get("vram_gb", 24))
    is_rocm = bool(ctx.get("is_rocm", False))
    count = max(1, int(ctx.get("dataset_count", 35)))
    intensity = int(ctx.get("intensity", 55))  # 0~100 光学刻度尺

    repeats = 2 if count >= 60 else (3 if count >= 40 else (4 if count >= 25 else 5))
    steps = max(900, min(2400, int(round(count * (26 + intensity * 0.25) / 100.0) * 100)))
    save_every = 300 if steps >= 1200 else 250

    arch = spec["arch"]
    is_flux = arch == "flux"
    is_v3 = arch == "sd3"
    is_xl = arch in ("sdxl", "kolors")
    is_sd15 = arch == "sd15"
    needs_quant = is_flux or is_v3 or arch in ("qwen_image", "dit", "video")

    low_vram = (not is_rocm) and vram_gb <= 26
    quantize = (not is_rocm) and vram_gb <= 26 and needs_quant
    optimizer = "adamw" if is_rocm else ("adamw8bit" if vram_gb <= 32 else "adamw")
    res_list = [512] if is_sd15 else ([512, 768] if vram_gb < 20 else [512, 768, 1024])
    sample_dim = 512 if is_sd15 else 1024
    rank = 16 if vram_gb < 20 else 32
    lr = ctx.get("override_lr", "0.0001")
    gpu_low = str(ctx.get("gpu_name", "")).lower()
    train_dtype = "fp16" if ("t4" in gpu_low or "p100" in gpu_low) else "bf16"
    noise_sched = spec.get("scheduler", "flowmatch" if needs_quant else "ddpm")
    sample_sched = noise_sched
    guidance = str(spec.get("guidance", 3.5 if needs_quant else 7.0))

    model_flags_lines = [f"        name_or_path: {base_model}"]
    if is_flux:
        model_flags_lines.append("        is_flux: true")
    elif is_v3:
        model_flags_lines.append("        is_v3: true")
    elif is_xl:
        model_flags_lines.append("        is_xl: true")
    else:
        model_flags_lines.append(f"        # 自动识别架构: {spec['arch_label']} ({spec['repo_id']})")
        model_flags_lines.append("        is_flux: false")
    model_flags_lines.append(f"        quantize: {'true' if quantize else 'false'}")
    model_flags_lines.append(f"        low_vram: {'true' if low_vram else 'false'}")
    model_block = "\n".join(model_flags_lines)

    sample_goal = ctx.get("goal", "minimalist refined editorial design composition")
    p1 = f"{trigger}, {sample_goal}, clean balanced composition, refined material detail, studio lighting"
    p2 = f"{trigger}, modern product presentation showcasing {sample_goal}, crisp geometry, subtle shadows"
    p3 = f"{trigger}, editorial visual study inspired by {sample_goal}, rich texture, high clarity"

    res_yaml = "\n".join(f"            - {r}" for r in res_list)
    return f"""# 由 LoomTrain 自适应决策引擎按实测硬件与所选基座动态生成
# 基座仓库: {spec['repo_id']} ({spec['arch_label']})
# 实测显卡: {ctx.get('gpu_name', 'NVIDIA A10')} ({vram_gb:.0f}GB) | 样本数: {count} | 强度刻度: {intensity}%
job: extension
config:
  name: {ds_name}_v1
  process:
    - type: sd_trainer
      training_folder: {ws}/output/{ds_name}_v1
      device: cuda:0
      trigger_word: {trigger}

      network:
        type: lora
        linear: {rank}
        linear_alpha: {rank}

      save:
        dtype: float16
        save_every: {save_every}
        max_step_saves_to_keep: 5
        push_to_hub: false

      datasets:
        - folder_path: {ws}/datasets/{ds_name}/dataset
          caption_ext: txt
          caption_dropout_rate: {ctx.get('caption_dropout', '0.05')}
          shuffle_tokens: false
          cache_latents_to_disk: true
          resolution:
{res_yaml}
          num_repeats: {repeats}

      train:
        batch_size: 1
        steps: {steps}
        gradient_accumulation_steps: 1
        train_unet: true
        train_text_encoder: false
        gradient_checkpointing: true
        noise_scheduler: {noise_sched}
        optimizer: {optimizer}
        lr: {lr}
        dtype: {train_dtype}

      model:
{model_block}

      sample:
        sampler: {sample_sched}
        sample_every: {save_every}
        width: {sample_dim}
        height: {sample_dim}
        seed: 42
        walk_seed: true
        guidance_scale: {guidance}
        sample_steps: 20
        prompts:
          - {p1}
          - {p2}
          - {p3}
"""


def plan_current_step(step_index: int, ctx: Dict[str, Any]) -> Dict[str, Any]:
    """只生成当前这一步需要执行的极简操作，绝不提前把所有未知步骤硬编码死。"""
    plat_id = ctx.get("platform", "modelscope")
    plat = PLATFORMS.get(plat_id, PLATFORMS["modelscope"])
    ws = ctx.get("workspace_root") or plat["workspace_root"]
    ds_name = ctx.get("dataset_name", "02_dark_dashboard_ui")
    zip_name = ctx.get("zip_filename", f"{ds_name}_ready.zip")
    use_http1 = ctx.get("git_http1", True)
    use_gh_mirror = ctx.get("git_mirror", False)
    base_model_key = ctx.get("base_model", "flux_dev")

    if step_index == 0:
        cmd = (
            f"mkdir -p {ws} && df -h {ws} && "
            "(nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader 2>/dev/null "
            "|| rocm-smi --showproductname --showmeminfo vram 2>/dev/null) && "
            "python3 -c 'import torch; print(\"TORCH:\", torch.__version__, \"CUDA:\", torch.version.cuda, \"HIP:\", getattr(torch.version, \"hip\", None))'"
        )
        return {
            "step": 0,
            "id": "env_probe",
            "title": "探测云端显卡与磁盘环境",
            "subtitle": "先摸清真实显存、PyTorch 版本和可用空间，再决定后续安装与量化策略。",
            "why": "不盲目假设显卡型号：A10 24G、4090 24G、AMD 192G 的优化器和显存参数截然不同。",
            "action_label": "在云端终端运行这 1 行探测命令，然后把结果粘贴回下方",
            "command": cmd,
            "sample_ok_output": (
                f"0baa548e5a.nas.aliyuncs.com  1.0P  13T 1012T  2% {ws}\n"
                "NVIDIA A10, 23028 MiB, 22837 MiB\n"
                "TORCH: 2.13.0+cu130 CUDA: 13.0 HIP: None"
            ),
            "sample_err_outputs": [
                {"label": "演练：Colab/Kaggle T4 15G 免费卡", "text": "Tesla T4, 15360 MiB, 15101 MiB\nTORCH: 2.5.1+cu121 CUDA: 12.1 HIP: None\n/kaggle/working 19.5G avail"},
                {"label": "演练：AMD 192G ROCm 环境", "text": "AMD Instinct MI300X, 196608 MiB\nTORCH: 2.12.0+rocm7.2 CUDA: None HIP: 7.2.3\n/mnt/workspace 200G avail"},
                {"label": "演练：磁盘仅剩 18G 告警", "text": "/dev/vda1 40G 22G 18G 55% /mnt/workspace\nNVIDIA A10, 23028 MiB, 22837 MiB\nTORCH: 2.13.0 CUDA: 13.0 HIP: None"},
            ],
        }

    if step_index == 1:
        git_prefix = "git -c http.version=HTTP/1.1 -c http.postBuffer=524288000" if use_http1 else "git"
        repo_url = "https://ghfast.top/https://github.com/ostris/ai-toolkit.git" if use_gh_mirror else "https://github.com/ostris/ai-toolkit.git"
        is_rocm = bool(ctx.get("is_rocm", False))
        # 原地注释 torch（以及 ROCm 下注释 bitsandbytes），避免覆盖镜像预装 PyTorch，且彻底规避 /tmp/requirements_base.txt 路径问题
        sed_pattern = (
            r"s/^(torch|torchvision|torchaudio|bitsandbytes)([=<>!~[:space:]]|$)/# \1\2/"
            if is_rocm else
            r"s/^(torch|torchvision|torchaudio)([=<>!~[:space:]]|$)/# \1\2/"
        )
        mirror_cfg = 'git config --global url."https://ghfast.top/https://github.com/".insteadOf "https://github.com/" && ' if use_gh_mirror else ""
        cmd = (
            f"cd {ws} && {mirror_cfg}"
            f"(test -d ai-toolkit/.git || {git_prefix} clone --depth 1 {repo_url} ai-toolkit) && "
            f"cd ai-toolkit && {git_prefix} submodule update --init --recursive && "
            f"sed -i -E '{sed_pattern}' requirements*.txt && "
            "pip install -r requirements.txt && echo 'TOOLKIT_READY'"
        )
        decision_note = (
            "基于上一步结果：检测到镜像已自带 PyTorch，已自动启用「原地保护 PyTorch」策略"
            + ("，并针对 AMD ROCm 剔除了 CUDA 专属的 bitsandbytes。" if is_rocm else "，并强制采用 HTTP/1.1 降低 GitHub 断流风险。")
        )
        return {
            "step": 1,
            "id": "toolkit_setup",
            "title": "拉取训练引擎并对齐依赖",
            "subtitle": decision_note,
            "why": "按上一步实测环境定制安装，防止 pip 误覆盖平台预装的 CUDA/ROCm PyTorch。",
            "action_label": "运行依赖安装命令，若中途出现任何红字报错直接贴进来，系统会自动修复",
            "command": cmd,
            "sample_ok_output": "正在更新文件: 100% (872/872), 完成.\nSuccessfully installed diffusers transformers accelerate peft...\nTOOLKIT_READY",
            "sample_err_outputs": [
                {"label": "演练：GitHub HTTP2 断流报错", "text": "error: RPC 失败。curl 16 Error in the HTTP2 framing layer\nfetch-pack: unexpected disconnect while reading sideband packet\nfatal: 过早的文件结束符 (EOF)"},
                {"label": "演练：requirements_base 缺失报错", "text": "ERROR: Could not open requirements file: [Errno 2] 没有那个文件或目录: '/tmp/requirements_base.txt'"},
            ],
        }

    if step_index == 2:
        cmd = (
            f"mkdir -p {ws}/datasets/{ds_name} && "
            f"python3 -m zipfile -e {ws}/{zip_name} {ws}/datasets/{ds_name} && "
            f"python3 -c 'import glob,os; p=\"{ws}/datasets/{ds_name}/dataset\"; "
            "imgs=glob.glob(p+\"/*.jpg\"); txts=glob.glob(p+\"/*.txt\"); "
            "print(f\"DATASET_OK imgs={len(imgs)} txts={len(txts)}\")'"
        )
        return {
            "step": 2,
            "id": "dataset_load",
            "title": "上传并核验清洗后数据包",
            "subtitle": f"请先将本地导出的 `{zip_name}` 拖入云端 `{ws}/` 目录，再执行核验。",
            "why": "使用 Python 内置 zipfile 解压（不依赖系统是否装了 unzip），并现场核对图片与 .txt 数量完全一致。",
            "action_label": f"拖入 `{zip_name}` 后运行核验命令",
            "command": cmd,
            "sample_ok_output": f"DATASET_OK imgs={ctx.get('dataset_count', 48)} txts={ctx.get('dataset_count', 48)}",
            "sample_err_outputs": [
                {"label": "演练：压缩包还没传对目录", "text": f"FileNotFoundError: [Errno 2] No such file or directory: '{ws}/{zip_name}'"},
            ],
        }

    if step_index == 3:
        has_base = bool((ctx.get("base_model_repo") or "").strip() or (ctx.get("base_model") or "").strip())
        if not has_base:
            return {
                "step": 3,
                "id": "model_fetch",
                "missing_base_model": True,
                "title": "拉取基座权重（尚未选择基座）",
                "subtitle": "当前尚未选定任何训练基座模型，因此不会擅自套用上次缓存或默认模型。",
                "why": "不同架构（FLUX / SDXL / SD3.5 / DiT）的权重仓库与下载源完全不同，请先在「02 基座」页确认目标模型。",
                "action_label": "请先前往「02 基座」页面选择或检索一个 Hugging Face 基座模型",
                "command": "# 尚未选择训练基座：请先在顶部「02 基座」页面点选任意开源模型或粘贴 owner/repo，系统将自动生成高速拉取命令。",
                "sample_ok_output": "",
                "sample_err_outputs": [],
            }
        spec = resolve_base_model_spec(ctx)
        pref_source = (ctx.get("model_source") or "auto").strip().lower()
        plat_source = plat["model_source"]
        model_dir = f"{ws}/models/{spec['slug']}"
        hf_repo = spec["repo_id"]
        ms_repo = spec.get("ms_repo") or ""
        hf_token = (ctx.get("hf_token") or "").strip()

        use_ms = (pref_source == "modelscope" and bool(ms_repo)) or (pref_source == "auto" and plat_source == "modelscope" and bool(ms_repo))
        use_hf_mirror = (pref_source == "hf_mirror") or (pref_source == "auto" and plat_source == "modelscope" and not ms_repo)

        if use_ms:
            cmd = (
                f"mkdir -p {ws}/models && "
                f"(test -f {model_dir}/model_index.json || "
                f"(pip install -q -U modelscope && modelscope download --model {ms_repo} --local_dir {model_dir})) && "
                f"echo 'MODEL_READY path={model_dir}'"
            )
            why = f"已匹配国内魔搭镜像 `{ms_repo}`（对应 `{hf_repo}`），阿里云内网免 Token 高速拉取。"
        else:
            env_parts = []
            if use_hf_mirror:
                env_parts.append("HF_ENDPOINT=https://hf-mirror.com")
            if hf_token:
                env_parts.append(f"HF_TOKEN={hf_token}")
            elif spec.get("gated"):
                env_parts.append("HF_TOKEN=YOUR_HF_TOKEN")
            env_prefix = ("export " + " ".join(env_parts) + " && ") if env_parts else ""
            cmd = (
                f"mkdir -p {ws}/models && {env_prefix}"
                f"(test -f {model_dir}/model_index.json || "
                f"(pip install -q -U huggingface_hub && huggingface-cli download {hf_repo} --local-dir {model_dir})) && "
                f"echo 'MODEL_READY path={model_dir}'"
            )
            src_desc = "HF Mirror 国内加速镜像" if use_hf_mirror else "Hugging Face 官方直连"
            token_tip = "（受限协议仓库，请先在基座页或命令中填入 HF_TOKEN）" if (spec.get("gated") and not hf_token) else ""
            why = f"将通过 {src_desc} 拉取所选基座 `{hf_repo}`（{spec['arch_label']}）{token_tip}。"

        return {
            "step": 3,
            "id": "model_fetch",
            "title": f"拉取基座权重 · {spec['name']}",
            "subtitle": why,
            "why": f"已锁定 Hugging Face 基座 `{hf_repo}`，权重持久化保存后，后续训练多套风格都可直接复用。",
            "action_label": "执行高速拉取命令，完成后粘贴结果",
            "command": cmd,
            "sample_ok_output": f"Downloading [model_index.json]: 100%\nMODEL_READY path={model_dir}",
            "sample_err_outputs": [
                {"label": "演练：HuggingFace 401 权限拦截", "text": f"huggingface_hub.utils._errors.GatedRepoError: 401 Client Error: Access to model {hf_repo} is restricted."},
                {"label": "演练：磁盘空间不足报错", "text": "OSError: [Errno 28] No space left on device"},
            ],
        }

    if step_index == 4:
        has_base = bool((ctx.get("base_model_repo") or "").strip() or (ctx.get("base_model") or "").strip())
        if not has_base:
            return {
                "step": 4,
                "id": "train_launch",
                "missing_base_model": True,
                "title": "动态生成配置并启动训练（尚未选择基座）",
                "subtitle": "尚未选定训练基座，无法生成对应模型架构的训练 YAML。",
                "why": "请先在顶部「02 基座」页面选定目标模型，系统会自动按所选架构与实测显存推算超参。",
                "action_label": "请先前往「02 基座」页面选择基座模型，再回来生成动态开训命令",
                "command": "# 尚未选择训练基座：请先在顶部「02 基座」页面选择目标模型后再生成动态 YAML 与开训命令。",
                "sample_ok_output": "",
                "sample_err_outputs": [],
            }
        yaml_text = build_dynamic_yaml(ctx)
        cfg_path = f"{ws}/datasets/{ds_name}/{ds_name}_adaptive.yaml"
        cmd = (
            f"cat << 'EOF' > {cfg_path}\n{yaml_text}EOF\n"
            f"cd {ws}/ai-toolkit && python run.py {cfg_path}"
        )
        return {
            "step": 4,
            "id": "train_launch",
            "title": "动态生成配置并启动训练",
            "subtitle": f"已根据实测 {ctx.get('gpu_name', 'GPU')} ({ctx.get('vram_gb', 24)}G) 与 {ctx.get('dataset_count', 48)} 张素材，现场推算出防过拟合超参与量化方案。",
            "why": "这一步才真正落盘 YAML：包含实测显存开关、独立触发词、每 300 步自动出预览图与断点存档。",
            "action_label": "一键写入动态配置并正式开训",
            "command": cmd,
            "generated_yaml": yaml_text,
            "sample_ok_output": (
                f"{ds_name}_v1:  17%|███       | 300/1800 [21:14<1:46:02, 4.24s/it, lr: 1.0e-04 loss: 3.412e-01]\n"
                f"Saved checkpoint to {ws}/output/{ds_name}_v1/{ds_name}_v1_000000300.safetensors"
            ),
            "sample_err_outputs": [
                {"label": "演练：训练中途 CUDA OOM 爆显存", "text": "torch.cuda.OutOfMemoryError: CUDA out of memory. Tried to allocate 1.42 GiB."},
            ],
        }

    # Step 5: 监控与验收决策
    return {
        "step": 5,
        "id": "monitor_eval",
        "title": "训练进度监控与 Checkpoint 验收",
        "subtitle": "把每 300 步的日志或你对预览图的直观感受告诉我，系统帮你决定继续训、微调还是立刻收网下载。",
        "why": "LoRA 训练最怕训过头（过拟合）：看着预览图和 Loss 曲线及时停在甜点步数，比死跑完全程画质更好。",
        "action_label": "在下方勾选你看到预览图的状态，或粘贴最新训练日志",
        "command": f"ls -lh {ws}/output/{ds_name}_v1/*.safetensors {ws}/output/{ds_name}_v1/samples/",
        "sample_ok_output": (
            f"{ds_name}_v1:  67%|██████████| 1200/1800 [1:24:10<42:05, 4.20s/it, lr: 1.0e-04 loss: 2.185e-01]\n"
            f"Saved checkpoint to {ws}/output/{ds_name}_v1/{ds_name}_v1_000001200.safetensors"
        ),
        "sample_err_outputs": [],
    }


STEP_LABELS = [
    "01 环境探测（显卡/显存/PyTorch/磁盘）",
    "02 引擎安装（ai-toolkit 与依赖对齐）",
    "03 数据核验（ZIP 解压与图片/触发词配对）",
    "04 拉取基座（Hugging Face / 魔搭基座权重下载）",
    "05 动态开训（自适应 YAML 生成与启动训练）",
    "06 验收收网（训练日志进度与 Checkpoint 挑图）",
]

ALLOWED_CTX_PATCH_KEYS = {
    "gpu_name", "vram_gb", "is_rocm", "git_http1", "git_mirror", "model_source",
    "dataset_count", "resolved_model_path", "current_step", "total_steps",
    "latest_loss", "intensity", "override_lr", "caption_dropout",
    "base_model", "base_model_repo", "base_model_name", "base_model_arch",
    "base_model_arch_label", "base_model_vram", "base_model_gated", "base_model_ms_repo",
}

LANG_DISPLAY_NAMES = {
    "zh-CN": "简体中文",
    "zh-TW": "繁體中文",
    "en": "English",
    "es": "Español",
    "ja": "日本語",
    "ko": "한국어",
}


def _format_brain_display(cfg: Optional[Dict[str, Any]]) -> str:
    if not isinstance(cfg, dict):
        return "内置规则引擎"
    provider = (cfg.get("provider") or "builtin").strip()
    if provider == "builtin":
        return "内置规则引擎"
    label = (cfg.get("label") or provider).strip()
    model = (cfg.get("model") or "").strip()
    if model and model.lower() not in label.lower():
        return f"{label} · {model}"
    return label


def _sanitize_ctx_patch(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    clean: Dict[str, Any] = {}
    for k, v in raw.items():
        if k not in ALLOWED_CTX_PATCH_KEYS:
            continue
        if k in ("vram_gb", "latest_loss"):
            try:
                clean[k] = round(float(v), 4)
            except Exception:
                continue
        elif k in ("dataset_count", "current_step", "total_steps", "intensity"):
            try:
                val = int(v)
                if k == "intensity":
                    val = max(15, min(95, val))
                clean[k] = val
            except Exception:
                continue
        elif k in ("is_rocm", "git_http1", "git_mirror", "base_model_gated"):
            clean[k] = bool(v)
        elif isinstance(v, (str, int, float)):
            clean[k] = str(v).strip()[:200]
    return clean


def _evaluate_step_baseline(step_index: int, output_text: str, ctx: Dict[str, Any]) -> Dict[str, Any]:
    """
    基础规则解析器：提取终端硬件/进度/报错信号并生成可执行的安全补丁候选，
    既供用户接入的大模型作为结构化上下文参考，也作为内置模式/超时兜底。
    """
    text = (output_text or "").strip()
    low = text.lower()
    new_ctx = dict(ctx)

    # ---- 通用硬件/环境解析（Step 0 或任意步骤出现）----
    gpu_match = re.search(r"((?:NVIDIA|Tesla)\s+[A-Za-z0-9\s\-]+),\s*(\d+)\s*MiB", text)
    if gpu_match:
        new_ctx["gpu_name"] = gpu_match.group(1).strip()
        new_ctx["vram_gb"] = round(int(gpu_match.group(2)) / 1024.0, 1)
        new_ctx["is_rocm"] = False

    if "rocm" in low or "mi300" in low or "amd" in low:
        new_ctx["is_rocm"] = True
        new_ctx["gpu_name"] = "AMD ROCm GPU"
        m_vram = re.search(r"(\d{5,6})\s*MiB", text)
        new_ctx["vram_gb"] = round(int(m_vram.group(1)) / 1024.0, 1) if m_vram else 192.0

    # ---- 错误拦截 1：GitHub HTTP/2 断流 / EOF ----
    if any(k in low for k in ("http2 framing layer", "curl 16", "unexpected disconnect", "index-pack", "过早的文件结束符")):
        return {
            "verdict": "error_repair",
            "title": "诊断到 GitHub HTTP/2 传输断流",
            "explanation": "国内云主机直连 GitHub 时，HTTP/2 长连接容易被中途掐断。这是网络传输层问题，代码本身没问题。",
            "auto_patch": {"git_http1": True, "git_mirror": True},
            "choices": [
                {
                    "id": "fix_http1_mirror",
                    "label": "一键套用 HTTP/1.1 + 国内镜像重试（推荐）",
                    "desc": "自动重写拉取地址并清理残留目录，通常 20 秒内完成克隆。",
                    "patch": {"git_http1": True, "git_mirror": True},
                    "next_step": 1,
                },
                {
                    "id": "fix_http1_only",
                    "label": "仅切换 HTTP/1.1 直连重试",
                    "desc": "不走第三方镜像，仅降级 Git 协议并加大 postBuffer。",
                    "patch": {"git_http1": True, "git_mirror": False},
                    "next_step": 1,
                },
            ],
            "ctx": new_ctx,
        }

    # ---- 错误拦截 2：/tmp/requirements_base.txt 缺失 ----
    if "requirements_base.txt" in low or ("could not open requirements file" in low):
        return {
            "verdict": "error_repair",
            "title": "诊断到 requirements 相对路径错位",
            "explanation": "ai-toolkit 的 requirements.txt 引用了同目录下的 requirements_base.txt，跨目录过滤会导致找不到子文件。",
            "choices": [
                {
                    "id": "fix_inplace_sed",
                    "label": "一键切换为目录内原地过滤并续装（推荐）",
                    "desc": "保留已克隆好的代码，直接原地注释 torch 重装项后完成 pip 安装。",
                    "patch": {"git_http1": True},
                    "next_step": 1,
                }
            ],
            "ctx": new_ctx,
        }

    # ---- 错误拦截 3：磁盘空间不足 ----
    disk_low = False
    m_avail = re.search(r"\b(\d+(?:\.\d+)?)G\s+\d+%\s+/mnt/workspace", text)
    if m_avail and float(m_avail.group(1)) < 35:
        disk_low = True
    if "no space left on device" in low or disk_low:
        return {
            "verdict": "user_decision",
            "title": "需要你的决定：可用磁盘空间偏紧",
            "explanation": "FLUX.1-dev 完整基座加缓存约需 35~45GB 空间，当前磁盘剩余空间不足以安全容纳完整 FLUX。",
            "choices": [
                {
                    "id": "switch_sdxl",
                    "label": "切换为 SDXL 轻量基座（仅需 ~7GB，推荐）",
                    "desc": "大幅节省磁盘与时间，且训出的权重还能在你的 MacBook Air M1 上纯离线流畅跑！",
                    "patch": {"base_model": "sdxl", "base_model_repo": "stabilityai/stable-diffusion-xl-base-1.0", "base_model_name": "SDXL 1.0 Base", "base_model_arch": "sdxl", "base_model_gated": False, "base_model_ms_repo": "AI-ModelScope/stable-diffusion-xl-base-1.0"},
                    "next_step": max(step_index, 1),
                },
                {
                    "id": "keep_flux_clean",
                    "label": "继续用 FLUX.1-dev（我将先手动清理网盘空间）",
                    "desc": "保持 FLUX.1-dev 配置不变，清理完后点重试即可。",
                    "patch": {"base_model": "flux_dev"},
                    "next_step": step_index,
                },
            ],
            "ctx": new_ctx,
        }

    # ---- 错误拦截 4：HuggingFace 401 / GatedRepo ----
    if any(k in low for k in ("gatedrepoerror", "401 client error", "access to model", "restricted", "connection timed out")):
        spec = resolve_base_model_spec(new_ctx)
        choices = []
        if spec.get("ms_repo"):
            choices.append({
                "id": "switch_modelscope_src",
                "label": f"一键切换魔搭内网高速源 {spec['ms_repo']}（推荐）",
                "desc": "无需 HF_TOKEN，阿里云内网全速下载，几分钟即可拉完。",
                "patch": {"model_source": "modelscope"},
                "next_step": 3,
            })
        choices.append({
            "id": "switch_hf_mirror",
            "label": "切换 HF Mirror 国内加速镜像重试",
            "desc": "通过 hf-mirror.com 加速通道拉取（受限模型需在「02 基座」页填入 HF Token）。",
            "patch": {"model_source": "hf_mirror"},
            "next_step": 3,
        })
        return {
            "verdict": "error_repair",
            "title": f"诊断到 {spec['name']} 鉴权或网络受限",
            "explanation": f"`{spec['repo_id']}` 属于受限协议模型或当前直连 Hugging Face 超时。",
            "choices": choices,
            "ctx": new_ctx,
        }

    # ---- 错误拦截 5：压缩包未找到 ----
    if "no such file or directory" in low and ".zip" in low:
        return {
            "verdict": "user_decision",
            "title": "未在云端找到上传的数据压缩包",
            "explanation": f"请确认已将 `{new_ctx.get('zip_filename', '数据集.zip')}` 拖拽上传到了云端的 `{new_ctx.get('workspace_root', '/mnt/workspace/lora_work')}` 目录内。",
            "choices": [
                {
                    "id": "retry_unzip",
                    "label": "我已上传完成，重新核验数据包",
                    "desc": "再次执行解压与图片/描述配对校验。",
                    "patch": {},
                    "next_step": 2,
                }
            ],
            "ctx": new_ctx,
        }

    # ---- 错误拦截 6：CUDA OOM 显存溢出 ----
    if "out of memory" in low or "outofmemoryerror" in low:
        return {
            "verdict": "error_repair",
            "title": "诊断到 GPU 显存溢出（CUDA OOM）",
            "explanation": "当前分辨率桶或权重秩超出了单卡剩余显存，建议立刻降压重试，避免反复崩溃。",
            "choices": [
                {
                    "id": "fix_oom_lowvram",
                    "label": "自动降压：锁定 512/768 分辨率 + Rank 16 重启（推荐）",
                    "desc": "动态重写 YAML（将显存估算下调至 18GB 档位），稳妥跑通不爆显存。",
                    "patch": {"vram_gb": 18.0},
                    "next_step": 4,
                },
                {
                    "id": "fix_oom_sdxl",
                    "label": "改用 SDXL 基座重训",
                    "desc": "显存占用砍半，训练速度提升 3 倍。",
                    "patch": {"base_model": "sdxl", "base_model_repo": "stabilityai/stable-diffusion-xl-base-1.0", "base_model_name": "SDXL 1.0 Base", "base_model_arch": "sdxl", "base_model_gated": False, "base_model_ms_repo": "AI-ModelScope/stable-diffusion-xl-base-1.0"},
                    "next_step": 3,
                },
            ],
            "ctx": new_ctx,
        }

    # ---- 未知报错信号标记（统一交由外层用户接入的大模型深度诊断，无外置模型时走通用排错提示） ----
    if any(k in low for k in ("traceback", "error:", "exception", "failed", "fatal:", "报错")):
        return {
            "verdict": "error_repair",
            "title": "检测到云端终端异常报错",
            "explanation": "终端输出中包含错误或异常栈，建议结合报错信息调整环境依赖或参数后重试当前步骤。",
            "choices": [
                {"id": "retry_cur", "label": "重新执行当前步骤", "desc": "修复环境后再次验证当前步骤。", "patch": {}, "next_step": step_index}
            ],
            "ctx": new_ctx,
        }

    # ---- 正常推进与智能上下文提炼 ----
    if step_index == 0:
        gpu_label = new_ctx.get("gpu_name", "NVIDIA 24G GPU")
        vram = new_ctx.get("vram_gb", 24)
        # Colab / Kaggle 免费 T4 / P100 (<=16G) 若选了 24G+ 大基座主动弹出决策建议，避免硬跑爆显存
        spec = resolve_base_model_spec(new_ctx)
        if (not new_ctx.get("is_rocm")) and vram <= 16.5 and spec.get("vram_gb", 16) >= 20:
            return {
                "verdict": "user_decision",
                "title": f"检测到 {gpu_label}（{vram} GB）· 建议调整基座",
                "explanation": f"Colab / Kaggle 免费卡显存仅 {vram}GB 且不支持原生 bf16，硬训 {spec['name']}（推荐 {spec['vram_hint']}）极易爆显存或极慢：",
                "choices": [
                    {
                        "id": "t4_switch_sdxl",
                        "label": "一键切换为 SDXL 1.0 + fp16（强烈推荐）",
                        "desc": "15GB T4 上跑得又快又稳，不爆显存，且训完还能在 Mac 上离线用！",
                        "patch": {"base_model": "sdxl", "base_model_repo": "stabilityai/stable-diffusion-xl-base-1.0", "base_model_name": "SDXL 1.0 Base", "base_model_arch": "sdxl", "base_model_gated": False, "base_model_ms_repo": "AI-ModelScope/stable-diffusion-xl-base-1.0"},
                        "next_step": 1,
                    },
                    {
                        "id": "t4_force_cur",
                        "label": f"坚持尝试 {spec['name']}（512/768 + Rank 16 极限量化）",
                        "desc": "自动降压至 Rank 16 与 512/768 分辨率桶继续推进。",
                        "patch": {},
                        "next_step": 1,
                    },
                ],
                "ctx": new_ctx,
            }
        extra = (
            "已检测到 AMD ROCm 大显存环境：下一步将自动剔除 CUDA 专属插件，并免量化 bf16 运行！"
            if new_ctx.get("is_rocm")
            else f"已识别显卡 {gpu_label}（可用约 {vram} GB），磁盘空间充裕；下一步将保护镜像预装 PyTorch 并安装 ai-toolkit。"
        )
        return {
            "verdict": "ok",
            "title": f"环境体检通过 · {gpu_label}",
            "explanation": extra,
            "next_step": 1,
            "ctx": new_ctx,
        }

    if step_index == 1:
        return {
            "verdict": "ok",
            "title": "训练引擎与依赖已就绪",
            "explanation": "ai-toolkit 及全部核心依赖已对齐完成，接下来进入数据包载入与配对核验。",
            "next_step": 2,
            "ctx": new_ctx,
        }

    if step_index == 2:
        m_cnt = re.search(r"imgs=(\d+)\s+txts=(\d+)", text)
        if m_cnt:
            imgs_n, txts_n = int(m_cnt.group(1)), int(m_cnt.group(2))
            new_ctx["dataset_count"] = imgs_n
            if imgs_n != txts_n or imgs_n == 0:
                return {
                    "verdict": "user_decision",
                    "title": f"数据配对数量异常（图片 {imgs_n} / 描述 {txts_n}）",
                    "explanation": "图片与 .txt 描述文件数量不一致，训练时可能会漏标或报错。",
                    "choices": [
                        {"id": "reexport", "label": "返回第一步重新导出干净包", "desc": "确保每张图都有唯一配对的 .txt 描述。", "patch": {}, "next_step": 2}
                    ],
                    "ctx": new_ctx,
                }
        return {
            "verdict": "ok",
            "title": f"数据包核验通过（{new_ctx.get('dataset_count', 48)} 组图文完整配对）",
            "explanation": "所有图片与独立触发词描述无缺失，下一步开始高速拉取基座权重。",
            "next_step": 3,
            "ctx": new_ctx,
        }

    if step_index == 3:
        m_path = re.search(r"path=(\S+)", text)
        if m_path:
            new_ctx["resolved_model_path"] = m_path.group(1)
        else:
            ws = new_ctx.get("workspace_root", "/mnt/workspace/lora_work")
            spec = resolve_base_model_spec(new_ctx)
            new_ctx["resolved_model_path"] = f"{ws}/models/{spec['slug']}"
        return {
            "verdict": "ok",
            "title": "基座模型已就位",
            "explanation": f"权重路径已锁定为 `{new_ctx['resolved_model_path']}`，接下来根据实测硬件动态生成最终 YAML 并启动训练！",
            "next_step": 4,
            "ctx": new_ctx,
        }

    if step_index == 4:
        m_step = re.search(r"(\d+)\s*/\s*(\d+)", text)
        m_loss = re.search(r"loss:\s*([0-9eE\.\-\+]+)", text)
        if m_step:
            new_ctx["current_step"] = int(m_step.group(1))
            new_ctx["total_steps"] = int(m_step.group(2))
        if m_loss:
            try:
                new_ctx["latest_loss"] = round(float(m_loss.group(1)), 4)
            except Exception:
                pass
        return {
            "verdict": "ok",
            "title": "训练已稳定跑起，并生成了首个 Checkpoint！",
            "explanation": "显卡与 Loss 走势平稳，现进入可视化监控与挑图验收阶段。",
            "next_step": 5,
            "ctx": new_ctx,
        }

    # Step 5: 进度解析
    m_step = re.search(r"(\d+)\s*/\s*(\d+)", text)
    m_loss = re.search(r"loss:\s*([0-9eE\.\-\+]+)", text)
    if m_step:
        new_ctx["current_step"] = int(m_step.group(1))
        new_ctx["total_steps"] = int(m_step.group(2))
    if m_loss:
        try:
            new_ctx["latest_loss"] = round(float(m_loss.group(1)), 4)
        except Exception:
            pass
    return {
        "verdict": "ok",
        "title": "已同步最新训练状态",
        "explanation": "建议对比 600 / 900 / 1200 步的 samples/ 预览图，挑出既还原风格又不僵硬的那一步下载归档。",
        "next_step": 5,
        "ctx": new_ctx,
    }


def evaluate_step_output(
    step_index: int,
    output_text: str,
    ctx: Dict[str, Any],
    brain_cfg: Optional[Dict[str, Any]] = None,
    lang: str = "zh-CN",
    emit: Optional[Callable[[str, Dict[str, Any]], None]] = None,
    task_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    核心自适应诊断引擎：优先交由用户接入的大模型 / Harness（Antigravity / Claude / Codex / Gemini / Ollama / API 等）
    结合真实终端日志与结构化硬件/报错信号给出专属诊断与下一步决策，支持 SSE 进度与中途取消。
    """
    def _emit(ev: str, payload: Dict[str, Any]) -> None:
        if emit:
            try:
                emit(ev, payload)
            except Exception:
                pass

    if is_task_cancelled(task_id):
        raise TaskCancelledError("诊断任务已取消")

    _emit("phase", {
        "stage": 0,
        "badge": "解析日志",
        "orb": "searching",
        "text": f"正在提取第 {step_index + 1} 步终端输出中的 GPU、显存、依赖与报错信号…",
    })
    baseline = _evaluate_step_baseline(step_index, output_text, ctx)
    new_ctx = dict(baseline.get("ctx") or ctx)
    cfg = brain_cfg if (isinstance(brain_cfg, dict) and brain_cfg.get("provider")) else load_brain_cfg()
    provider = (cfg.get("provider") or "builtin").strip()
    brain_display = _format_brain_display(cfg)

    if provider == "builtin":
        baseline["analyzed_by"] = "内置规则引擎"
        baseline["used_external_brain"] = False
        baseline["brain_provider"] = "builtin"
        baseline["brain_model"] = ""
        baseline["thoughts"] = [
            f"已解析第 {step_index + 1} 步终端输出（共 {len(output_text or '')} 字符）",
            f"硬件/进度上下文：GPU={new_ctx.get('gpu_name', '待探测')} · VRAM={new_ctx.get('vram_gb', 0)}GB · 基座={new_ctx.get('base_model_name') or new_ctx.get('base_model_repo') or '未选'}",
            f"规则引擎判定：{baseline.get('verdict')} -> {baseline.get('title', '')}",
        ]
        return baseline

    step_label = STEP_LABELS[step_index] if 0 <= step_index < len(STEP_LABELS) else f"Step {step_index + 1}"
    lang_name = LANG_DISPLAY_NAMES.get(lang, "简体中文")
    base_choices = baseline.get("choices") or []
    compact_ctx = {
        "platform": new_ctx.get("platform", ""),
        "base_model_repo": new_ctx.get("base_model_repo", ""),
        "base_model_name": new_ctx.get("base_model_name", ""),
        "base_model_arch": new_ctx.get("base_model_arch", ""),
        "gpu_name": new_ctx.get("gpu_name", ""),
        "vram_gb": new_ctx.get("vram_gb", 0),
        "is_rocm": bool(new_ctx.get("is_rocm", False)),
        "dataset_count": new_ctx.get("dataset_count", 0),
        "trigger_word": new_ctx.get("trigger_word", ""),
        "intensity": new_ctx.get("intensity", 55),
        "current_step": new_ctx.get("current_step", 0),
        "total_steps": new_ctx.get("total_steps", 1800),
        "latest_loss": new_ctx.get("latest_loss", 0),
    }

    prompt = (
        f"你是 LoomTrain 资深 AI 模型（LoRA / Diffusers / FLUX / SDXL）训练运维与自适应决策专家。\n"
        f"请严格使用【{lang_name}】回答，并返回严格 JSON（不要 markdown 代码块或额外前后缀）。\n"
        f"当前步骤：{step_label}（step_index={step_index}，范围 0~5）\n"
        f"当前训练上下文：{json.dumps(compact_ctx, ensure_ascii=False)}\n"
        f"系统预解析信号：verdict={baseline.get('verdict')}，参考标题={baseline.get('title')}，"
        f"参考下一步={baseline.get('next_step', step_index)}，"
        f"参考可执行选项={json.dumps(base_choices, ensure_ascii=False)}\n"
        f"云端终端真实输出：\n{(output_text or '')[:2200]}\n\n"
        "请你真正读懂上面的终端输出并给出精准判断与大白话解释：\n"
        "- verdict 只能是 \"ok\"（验证通过可推进）、\"error_repair\"（报错并提供修复按钮）或 \"user_decision\"（风险提示/需要用户拍板）。\n"
        "- title：一句简短明确的结论（24字以内）。\n"
        "- explanation：结合终端里真实出现的显卡、显存、Loss、报错关键词给出 2~3 句清晰易懂的诊断原因与建议。\n"
        "- next_step：整数 0~5（正常通过通常推进到 min(5, step_index+1)，报错或重跑留在当前步或需要回退的步骤）。\n"
        "- ctx_patch：可选 JSON 对象，仅在从日志中发现更准确数值或需调参时填写（允许字段：gpu_name, vram_gb, is_rocm, git_http1, git_mirror, model_source, dataset_count, resolved_model_path, current_step, total_steps, latest_loss, intensity, override_lr, caption_dropout）。\n"
        "- choices：当 verdict != \"ok\" 时给出 1~2 个按钮选项，每项包含 {id, label, desc, patch, next_step}；若参考可执行选项已有对应 patch，请尽量保留该 id 与 patch 以保证一键修复能真正重写脚本。\n"
        "- thoughts：字符串数组（2~4 条，每条 15~40 字），按顺序列出你阅读日志、核对硬件/依赖与得出结论的关键分析步骤。\n"
        '返回格式：{"verdict":"ok","title":"...","explanation":"...","next_step":1,"ctx_patch":{},"choices":[],"thoughts":["步骤1","步骤2","步骤3"]}'
    )

    _emit("phase", {
        "stage": 1,
        "badge": "模型推理",
        "orb": "solving",
        "text": f"已提取硬件/日志上下文（GPU: {new_ctx.get('gpu_name', '待探测')}），正在等待 {brain_display} 研判…",
    })
    ai_res = invoke_brain_json(prompt, [], cfg, timeout=32, task_id=task_id)
    _emit("phase", {
        "stage": 2,
        "badge": "整理方案",
        "orb": "composing",
        "text": "正在校对可执行修复补丁并生成下一步训练决策…",
    })
    if isinstance(ai_res, dict) and ai_res.get("title") and ai_res.get("explanation"):
        verdict = str(ai_res.get("verdict") or baseline.get("verdict") or "ok").strip()
        if verdict not in ("ok", "error_repair", "user_decision"):
            verdict = baseline.get("verdict", "ok")

        ai_patch = _sanitize_ctx_patch(ai_res.get("ctx_patch"))
        if ai_patch:
            new_ctx.update(ai_patch)

        try:
            next_step = int(ai_res.get("next_step", baseline.get("next_step", step_index)))
            next_step = max(0, min(5, next_step))
        except Exception:
            next_step = int(baseline.get("next_step", step_index))

        # 合并可执行按钮：保留大模型生成的文案，同时确保已知修复项的 patch 完整不丢
        base_by_id = {c.get("id"): c for c in base_choices if isinstance(c, dict) and c.get("id")}
        sanitized_choices: List[Dict[str, Any]] = []
        raw_choices = ai_res.get("choices")
        if verdict != "ok" and isinstance(raw_choices, list):
            for idx_c, ch in enumerate(raw_choices[:3]):
                if not isinstance(ch, dict) or not ch.get("label"):
                    continue
                cid = str(ch.get("id") or f"ai_choice_{idx_c}")
                base_match = base_by_id.get(cid)
                patch = _sanitize_ctx_patch(ch.get("patch"))
                if not patch and base_match and isinstance(base_match.get("patch"), dict):
                    patch = dict(base_match["patch"])
                try:
                    c_next = max(0, min(5, int(ch.get("next_step", (base_match or {}).get("next_step", step_index)))))
                except Exception:
                    c_next = step_index
                sanitized_choices.append({
                    "id": cid,
                    "label": str(ch["label"]).strip()[:80],
                    "desc": str(ch.get("desc") or "").strip()[:180],
                    "patch": patch,
                    "next_step": c_next,
                })

        if verdict != "ok" and not sanitized_choices:
            sanitized_choices = base_choices or [
                {"id": "retry_cur", "label": "重新执行当前步骤", "desc": "调整后再次验证当前步骤。", "patch": {}, "next_step": step_index}
            ]

        raw_thoughts = ai_res.get("thoughts")
        thoughts_list = [str(x).strip()[:160] for x in raw_thoughts[:5] if str(x).strip()] if isinstance(raw_thoughts, list) else []
        if not thoughts_list:
            thoughts_list = [
                f"已读取第 {step_index + 1} 步终端反馈并核对基座 {new_ctx.get('base_model_name') or '当前基座'} 与显卡 {new_ctx.get('gpu_name', 'GPU')}",
                f"{brain_display} 判定结论：{str(ai_res['title']).strip()[:80]}",
            ]

        return {
            "verdict": verdict,
            "title": str(ai_res["title"]).strip()[:120],
            "explanation": str(ai_res["explanation"]).strip()[:650],
            "next_step": next_step,
            "choices": sanitized_choices if verdict != "ok" else [],
            "thoughts": thoughts_list,
            "ctx": new_ctx,
            "analyzed_by": brain_display,
            "used_external_brain": True,
            "brain_provider": provider,
            "brain_model": (cfg.get("model") or "").strip(),
        }

    baseline["ctx"] = new_ctx
    baseline["analyzed_by"] = f"{brain_display}（未响应，已回退规则引擎）"
    baseline["used_external_brain"] = False
    baseline["brain_fallback"] = True
    baseline["brain_provider"] = provider
    baseline["brain_model"] = (cfg.get("model") or "").strip()
    baseline["thoughts"] = [
        f"已尝试调用 {brain_display} 分析第 {step_index + 1} 步终端输出，模型暂未返回结构化结果",
        f"已平滑回退内置规则引擎完成硬件与报错解析：{baseline.get('title', '')}",
    ]
    return baseline


def evaluate_qa_feedback(
    qa_kind: str,
    ctx: Dict[str, Any],
    brain_cfg: Optional[Dict[str, Any]] = None,
    lang: str = "zh-CN",
) -> Dict[str, Any]:
    """训练预览图主观测评（偏弱 / 刚刚好 / 过拟合）：优先调用用户接入的大模型给出针对当前步数与 Loss 的调参建议。"""
    kind = (qa_kind or "sweet").strip().lower()
    new_ctx = dict(ctx or {})
    cfg = brain_cfg if (isinstance(brain_cfg, dict) and brain_cfg.get("provider")) else load_brain_cfg()
    provider = (cfg.get("provider") or "builtin").strip()
    brain_display = _format_brain_display(cfg)

    if kind == "underfit":
        new_ctx["intensity"] = min(95, int(new_ctx.get("intensity", 55)) + 15)
        base_res = {
            "qa": "underfit",
            "verdict": "user_decision",
            "title": "预览图评估：画风偏弱 · 建议继续训练",
            "explanation": f"已自动将拟合倾向提高至 {new_ctx['intensity']}%，建议继续跑完下个 300 步节点再对比样图；若到终点仍偏弱可适当延长总步数。",
            "toast_title": "决策建议：继续训练",
            "toast_msg": "已上调拟合倾向 15%，建议继续跑完下个 300 步节点复核",
            "ctx": new_ctx,
        }
    elif kind == "overfit":
        new_ctx["override_lr"] = "0.00005"
        new_ctx["caption_dropout"] = "0.10"
        base_res = {
            "qa": "overfit",
            "verdict": "error_repair",
            "title": "预览图评估：出现过拟合迹象 · 优先回退权重",
            "explanation": "建议直接取用前 1~2 个较早节点保存的 .safetensors 权重，无需重头训练；若需重训已自动将学习率降至 5e-5 并提高 caption dropout 至 0.10。",
            "toast_title": "决策建议：优先回退权重",
            "toast_msg": "优先采用较早步数存档；如需重训参数已自动调柔和",
            "ctx": new_ctx,
        }
    else:
        base_res = {
            "qa": "sweet",
            "verdict": "ok",
            "title": "预览图评估：达到最佳甜点 · 可以收网",
            "explanation": "当前步数兼具风格还原度与泛化能力，建议立刻在云端 output/ 下载对应 .safetensors 归档，并及时停止云端 GPU 实例节省时长。",
            "toast_title": "甜点权重已锁定",
            "toast_msg": "建议立即下载当前步数 .safetensors 并停止云端实例",
            "ctx": new_ctx,
        }

    if provider == "builtin":
        base_res["analyzed_by"] = "内置规则引擎"
        base_res["used_external_brain"] = False
        base_res["thoughts"] = [
            f"当前进度：{new_ctx.get('current_step', 0)}/{new_ctx.get('total_steps', 1800)} 步 · 最新 Loss {new_ctx.get('latest_loss', 0.42)}",
            f"规则引擎已按「{kind}」反馈调整建议参数并生成验收决策",
        ]
        return base_res

    lang_name = LANG_DISPLAY_NAMES.get(lang, "简体中文")
    qa_desc = {"underfit": "画风偏弱（欠拟合）", "sweet": "画风与构图刚刚好（甜点）", "overfit": "画风僵硬/死板（过拟合）"}.get(kind, kind)
    prompt = (
        f"你是资深 LoRA 训练调参顾问。用户刚查看了训练预览图，反馈状态为：{qa_desc}。\n"
        f"请严格使用【{lang_name}】返回严格 JSON（不要 markdown 代码块）：\n"
        f"当前上下文：基座={new_ctx.get('base_model_name') or new_ctx.get('base_model_repo') or '未知'}，"
        f"当前步数={new_ctx.get('current_step', 0)}/{new_ctx.get('total_steps', 1800)}，"
        f"最新 Loss={new_ctx.get('latest_loss', 0.42)}，素材张数={new_ctx.get('dataset_count', 0)}，"
        f"当前拟合刻度={new_ctx.get('intensity', 55)}%（已预调参数：lr={new_ctx.get('override_lr', '默认')}）。\n"
        '返回格式：{"title":"简短结论(20字内)","explanation":"针对当前基座/步数/Loss 的2~3句实操建议","toast_title":"简短通知标题","toast_msg":"一句通知摘要","thoughts":["分析步骤1","分析步骤2"]}'
    )
    ai_res = invoke_brain_json(prompt, [], cfg, timeout=28)
    if isinstance(ai_res, dict) and ai_res.get("title") and ai_res.get("explanation"):
        raw_t = ai_res.get("thoughts")
        qa_thoughts = [str(x).strip()[:160] for x in raw_t[:4] if str(x).strip()] if isinstance(raw_t, list) else [
            f"已结合当前基座 {new_ctx.get('base_model_name') or '所选基座'} 与 Loss={new_ctx.get('latest_loss', 0.42)} 分析「{qa_desc}」反馈",
            f"{brain_display} 给出调参建议：{str(ai_res['title']).strip()[:80]}",
        ]
        return {
            "qa": kind,
            "verdict": base_res["verdict"],
            "title": str(ai_res["title"]).strip()[:100],
            "explanation": str(ai_res["explanation"]).strip()[:550],
            "toast_title": str(ai_res.get("toast_title") or ai_res["title"]).strip()[:60],
            "toast_msg": str(ai_res.get("toast_msg") or ai_res["explanation"]).strip()[:140],
            "thoughts": qa_thoughts,
            "ctx": new_ctx,
            "analyzed_by": brain_display,
            "used_external_brain": True,
            "brain_provider": provider,
            "brain_model": (cfg.get("model") or "").strip(),
        }

    base_res["analyzed_by"] = f"{brain_display}（未响应，已回退规则引擎）"
    base_res["used_external_brain"] = False
    base_res["brain_fallback"] = True
    base_res["thoughts"] = [
        f"已尝试调用 {brain_display} 评估「{qa_desc}」反馈，暂未收到响应",
        "已自动回退内置调参策略并更新推荐参数",
    ]
    return base_res


def _probe_local_hardware_once() -> Dict[str, Any]:
    """跨平台探测本机真实硬件（仅在首次打开应用时执行一次，后续永久锁定）。"""
    os_name = platform.system()
    arch = platform.machine() or ""
    chip = (platform.processor() or arch or "Local CPU").strip()
    ram_gb = 16
    gpu_name = ""
    gpu_vendor = "unknown"
    vram_gb = 0
    is_apple_silicon = False

    if os_name == "Darwin":
        try:
            out = subprocess.check_output(["sysctl", "-n", "hw.memsize"], text=True, timeout=2).strip()
            ram_gb = max(1, int(round(int(out) / (1024 ** 3))))
        except Exception:
            pass
        try:
            brand = subprocess.check_output(["sysctl", "-n", "machdep.cpu.brand_string"], text=True, timeout=2).strip()
            if brand:
                chip = brand
        except Exception:
            pass
        if arch.lower() in ("arm64", "aarch64") or "apple" in chip.lower():
            is_apple_silicon = True
            gpu_vendor = "apple"
            gpu_name = chip
            vram_gb = 0
        else:
            # Intel Mac：轻量探测独立显卡（AMD / NVIDIA）
            try:
                sp = subprocess.check_output(
                    ["system_profiler", "SPDisplaysDataType"], text=True, timeout=3.0, stderr=subprocess.DEVNULL
                )
                chips = re.findall(r"Chipset Model:\s*(.+)", sp)
                vrams = re.findall(r"VRAM(?:\s*\([^)]+\))?:\s*(\d+)\s*(GB|MB)", sp, re.I)
                for c_idx, cname in enumerate(chips):
                    low_c = cname.lower()
                    if any(k in low_c for k in ("amd", "radeon", "nvidia", "geforce", "rtx", "gtx")):
                        gpu_name = cname.strip()
                        gpu_vendor = "nvidia" if any(k in low_c for k in ("nvidia", "geforce", "rtx", "gtx")) else "amd"
                        if c_idx < len(vrams):
                            val, unit = int(vrams[c_idx][0]), vrams[c_idx][1].upper()
                            vram_gb = val if unit == "GB" else max(1, int(round(val / 1024)))
                        break
            except Exception:
                pass

    elif os_name == "Windows":
        try:
            import ctypes

            class _MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = _MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                ram_gb = max(1, int(round(stat.ullTotalPhys / (1024 ** 3))))
        except Exception:
            pass
        try:
            ps_cpu = subprocess.check_output(
                ["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name)"],
                text=True, timeout=3.0, stderr=subprocess.DEVNULL,
            ).strip()
            if ps_cpu:
                chip = ps_cpu
        except Exception:
            pass
        try:
            nv = subprocess.check_output(
                ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                text=True, timeout=2.5, stderr=subprocess.DEVNULL,
            ).strip()
            best_vram = 0
            for line in nv.splitlines():
                parts = [p.strip() for p in line.split(",")]
                if len(parts) >= 2 and parts[1].isdigit():
                    gb = max(1, int(round(int(parts[1]) / 1024)))
                    if gb > best_vram:
                        best_vram = gb
                        gpu_name = parts[0]
                        gpu_vendor = "nvidia"
                        vram_gb = gb
        except Exception:
            pass
        if not gpu_name:
            try:
                ps_gpu = subprocess.check_output(
                    ["powershell", "-NoProfile", "-Command", "Get-CimInstance Win32_VideoController | ForEach-Object { \"$($_.Name)|$($_.AdapterRAM)\" }"],
                    text=True, timeout=3.0, stderr=subprocess.DEVNULL,
                ).strip()
                for line in ps_gpu.splitlines():
                    if "|" not in line:
                        continue
                    g_n, g_r = [p.strip() for p in line.split("|", 1)]
                    low_g = g_n.lower()
                    if any(k in low_g for k in ("nvidia", "radeon", "amd", "rx ", "arc", "intel")):
                        gb = int(round(int(g_r) / (1024 ** 3))) if g_r.isdigit() else 0
                        if any(k in low_g for k in ("nvidia", "radeon", "amd", "rx ")):
                            gpu_name = g_n
                            gpu_vendor = "nvidia" if "nvidia" in low_g else "amd"
                            vram_gb = max(vram_gb, gb)
                            break
                        elif not gpu_name:
                            gpu_name = g_n
                            gpu_vendor = "intel"
            except Exception:
                pass

    else:
        # Linux / Android Termux / BSD
        if IS_ANDROID:
            os_name = "Android"
            for prop in ("ro.soc.model", "ro.product.model", "ro.hardware"):
                try:
                    val = subprocess.check_output(["getprop", prop], text=True, timeout=1.5, stderr=subprocess.DEVNULL).strip()
                    if val:
                        chip = val
                        break
                except Exception:
                    pass
        try:
            with open("/proc/meminfo", "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if line.startswith("MemTotal:"):
                        kb = int(re.findall(r"\d+", line)[0])
                        ram_gb = max(1, int(round(kb / (1024 * 1024))))
                        break
        except Exception:
            pass
        if not chip or chip == platform.machine():
            try:
                with open("/proc/cpuinfo", "r", encoding="utf-8", errors="ignore") as f:
                    for line in f:
                        low_l = line.lower()
                        if (low_l.startswith("model name") or low_l.startswith("hardware")) and ":" in line:
                            chip = line.split(":", 1)[1].strip()
                            break
            except Exception:
                pass
        try:
            nv = subprocess.check_output(
                ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                text=True, timeout=2.5, stderr=subprocess.DEVNULL,
            ).strip()
            best_vram = 0
            for line in nv.splitlines():
                parts = [p.strip() for p in line.split(",")]
                if len(parts) >= 2 and parts[1].isdigit():
                    gb = max(1, int(round(int(parts[1]) / 1024)))
                    if gb > best_vram:
                        best_vram = gb
                        gpu_name = parts[0]
                        gpu_vendor = "nvidia"
                        vram_gb = gb
        except Exception:
            pass
        if not gpu_name:
            try:
                rocm = subprocess.check_output(
                    ["rocm-smi", "--showproductname", "--showmeminfo", "vram"],
                    text=True, timeout=2.5, stderr=subprocess.DEVNULL,
                )
                m_prod = re.search(r"Card series:\s*(.+)", rocm)
                m_mem = re.search(r"VRAM Total Memory \(B\):\s*(\d+)", rocm)
                if m_prod or m_mem:
                    gpu_vendor = "amd"
                    gpu_name = (m_prod.group(1).strip() if m_prod else "AMD ROCm GPU")
                    if m_mem:
                        vram_gb = max(1, int(round(int(m_mem.group(1)) / (1024 ** 3))))
            except Exception:
                pass

    return {
        "os": os_name,
        "arch": arch,
        "chip": chip,
        "ram_gb": ram_gb,
        "gpu_name": gpu_name,
        "gpu_vendor": gpu_vendor,
        "vram_gb": vram_gb,
        "is_apple_silicon": is_apple_silicon,
    }


def classify_machine_profile(hw: Dict[str, Any]) -> Dict[str, Any]:
    """根据首次探测的真实硬件划分档位并生成专属部署方案。"""
    os_name = hw.get("os") or platform.system()
    chip = (hw.get("chip") or platform.machine() or "Local Device").strip()
    ram_gb = int(hw.get("ram_gb") or 16)
    gpu_name = (hw.get("gpu_name") or "").strip()
    gpu_vendor = (hw.get("gpu_vendor") or "unknown").lower()
    vram_gb = int(hw.get("vram_gb") or 0)
    is_apple_silicon = bool(hw.get("is_apple_silicon")) or (
        os_name == "Darwin" and ("apple" in chip.lower() or str(hw.get("arch", "")).lower() in ("arm64", "aarch64"))
    )

    short_gpu = re.sub(r"^NVIDIA\s+GeForce\s+", "NVIDIA ", gpu_name, flags=re.I).strip() if gpu_name else ""
    short_chip = re.sub(r"\(R\)|\(TM\)|CPU\s*@.*$", "", chip, flags=re.I).strip()
    short_chip = re.sub(r"\s{2,}", " ", short_chip)

    if gpu_vendor == "nvidia" and vram_gb >= 20:
        profile_id = "nvidia_24g"
        display_title = f"{short_gpu} · {vram_gb}GB VRAM"
        advice = f"检测到旗舰独显 {short_gpu}（{vram_gb}GB 显存 / {ram_gb}GB 内存）：本机即可满速运行 FLUX BF16/FP8 与 SDXL LoRA，完全零云端成本出图。"
        deploy_cards = [
            {
                "title": "本地 ComfyUI",
                "tag": "原画主力",
                "tag_kind": "accent",
                "tip_title": "本地满血出图 · ComfyUI CUDA",
                "tip": f"本机 {vram_gb}GB 显存可直接加载全精度 FLUX / SDXL 基座与自训 .safetensors，秒级出图且支持多节点工作流。",
                "tip_meta": f"推荐 {vram_gb}GB CUDA 独显",
            },
            {
                "title": "本地 Forge / WebUI",
                "tag": "离线秒出",
                "tag_kind": "ok",
                "tip_title": "轻量交互出图 · WebUI Forge",
                "tip": "适合日常快速对比不同步数权重、调节 LoRA 强度与批量出图验收，零网络依赖。",
                "tip_meta": "FLUX / SDXL 通用",
            },
        ]
    elif gpu_vendor == "nvidia" and vram_gb >= 10:
        profile_id = "nvidia_12g"
        display_title = f"{short_gpu} · {vram_gb}GB VRAM"
        advice = f"检测到独显 {short_gpu}（{vram_gb}GB 显存 / {ram_gb}GB 内存）：本地 ComfyUI 可流畅运行 FLUX FP8/GGUF 与全精度 SDXL LoRA；超大图或复杂多控可按需接云端。"
        deploy_cards = [
            {
                "title": "本地 ComfyUI",
                "tag": "FP8 主力",
                "tag_kind": "accent",
                "tip_title": "本地高性价比主力 · ComfyUI FP8",
                "tip": f"{vram_gb}GB 显存配合 FP8 / GGUF Q8 量化即可在本机高速出 FLUX 1024 高清图，SDXL 更是全速运行。",
                "tip_meta": f"{vram_gb}GB VRAM 友好",
            },
            {
                "title": "云端 ComfyUI",
                "tag": "满血高清",
                "tag_kind": "ok",
                "tip_title": "重负载扩展 · 云端 24G+ GPU",
                "tip": "需要多 ControlNet 叠加、4K 精修或批量高并发渲染时，一键挂到云端显卡即可免爆显存。",
                "tip_meta": "按需弹性扩展",
            },
        ]
    elif gpu_vendor == "nvidia" and vram_gb >= 6:
        profile_id = "nvidia_8g"
        display_title = f"{short_gpu} · {vram_gb}GB VRAM"
        advice = f"检测到独显 {short_gpu}（{vram_gb}GB 显存 / {ram_gb}GB 内存）：SDXL LoRA 本地可流畅出图，FLUX 建议用 GGUF Q4 量化或直接挂云端 ComfyUI 保证最高画质与速度。"
        deploy_cards = [
            {
                "title": "本地 Forge",
                "tag": "SDXL / Q4",
                "tag_kind": "accent",
                "tip_title": "本地离线出图 · SDXL / FLUX Q4",
                "tip": f"{vram_gb}GB 显存跑 SDXL LoRA 非常轻快；若跑 FLUX 可启用 GGUF Q4 + 内存卸载模式。",
                "tip_meta": f"适配 {vram_gb}GB 独显",
            },
            {
                "title": "云端 ComfyUI",
                "tag": "主力画质",
                "tag_kind": "ok",
                "tip_title": "主力全精度 · 云端 24G GPU",
                "tip": "将自训 FLUX LoRA 挂在云端 24G 显卡上远程出图，避免 8GB 显存频繁换页拖慢节奏。",
                "tip_meta": "推荐 FLUX LoRA",
            },
        ]
    elif is_apple_silicon and ram_gb >= 32:
        profile_id = "apple_32g_plus"
        display_title = f"{short_chip} · {ram_gb}GB"
        advice = f"检测到 {short_chip}（{ram_gb}GB 大统一内存）：显存池充裕，本机即可通过 ComfyUI MPS 或 Draw Things 原生离线流畅运行 FLUX Q8/FP8 与 SDXL LoRA。"
        deploy_cards = [
            {
                "title": "本地 ComfyUI",
                "tag": "MPS 主力",
                "tag_kind": "accent",
                "tip_title": "大内存原生工作流 · ComfyUI Metal",
                "tip": f"{ram_gb}GB 统一内存可直接本地跑 FLUX GGUF Q8 / FP8 与 SDXL LoRA，断网也能完整复现节点流。",
                "tip_meta": f"{ram_gb}GB 统一内存充裕",
            },
            {
                "title": "本地 Draw Things",
                "tag": "原生离线",
                "tag_kind": "ok",
                "tip_title": "macOS Metal 原生加速 · Draw Things",
                "tip": "苹果芯片深度优化客户端，直接导入 .safetensors LoRA 即可低功耗静音出图。",
                "tip_meta": "Apple Silicon 优化",
            },
        ]
    elif is_apple_silicon and ram_gb >= 16:
        profile_id = "apple_16g"
        display_title = f"{short_chip} · {ram_gb}GB"
        advice = f"检测到 {short_chip}（{ram_gb}GB 统一内存）：建议将自训 LoRA 归档在本地，日常高画质 FLUX 挂云端 ComfyUI 秒出；断网离线时可用 Draw Things 流畅跑 SDXL 或 FLUX Q4。"
        deploy_cards = [
            {
                "title": "云端 ComfyUI",
                "tag": "主力画质",
                "tag_kind": "accent",
                "tip_title": "主力画质 · 云端 24G ComfyUI",
                "tip": "将训好的 .safetensors 挂载到魔搭 / 云端 24G GPU，本机浏览器远程出图，几秒一张 1024 高清稿。",
                "tip_meta": "推荐 FLUX LoRA",
            },
            {
                "title": "本地 Draw Things",
                "tag": "断网离线",
                "tag_kind": "ok",
                "tip_title": "断网离线 · Draw Things Metal",
                "tip": f"本机 {ram_gb}GB 统一内存通过 Draw Things 可离线稳跑 SDXL LoRA 及轻量化 FLUX Q4。",
                "tip_meta": f"本地 {ram_gb}GB 友好",
            },
        ]
    elif is_apple_silicon:
        profile_id = "apple_8g"
        display_title = f"{short_chip} · {ram_gb}GB"
        advice = f"检测到 {short_chip}（{ram_gb}GB 统一内存）：内存较紧凑，强烈建议以云端 ComfyUI 作为主力出图；本地断网仅推荐 Draw Things 搭配轻量 SDXL / SD1.5 LoRA。"
        deploy_cards = [
            {
                "title": "云端 ComfyUI",
                "tag": "首选主力",
                "tag_kind": "accent",
                "tip_title": "首选方案 · 云端 GPU 零压力出图",
                "tip": f"避免 {ram_gb}GB 内存频繁交换卡顿，将自训 FLUX / SDXL LoRA 放在云端 24G 显卡上秒级出图。",
                "tip_meta": "免内存交换卡顿",
            },
            {
                "title": "Draw Things",
                "tag": "轻量离线",
                "tag_kind": "ok",
                "tip_title": "轻量断网预览 · Draw Things SDXL/SD1.5",
                "tip": "适合离线预览 SDXL 量化或 SD1.5 风格 LoRA；不建议在 8GB 内存上直接跑完整 FLUX。",
                "tip_meta": "建议 SDXL / SD1.5",
            },
        ]
    elif gpu_vendor == "amd" and vram_gb >= 12:
        profile_id = "amd_rocm"
        display_title = f"{short_gpu} · {vram_gb}GB VRAM"
        advice = f"检测到 AMD 独显 {short_gpu}（{vram_gb}GB 显存 / {ram_gb}GB 内存）：Linux 下可用 ComfyUI ROCm 本地推理，日常追求零插件兼容问题也可一键挂载云端 CUDA ComfyUI。"
        deploy_cards = [
            {
                "title": "本地 ComfyUI",
                "tag": "ROCm 可用",
                "tag_kind": "accent",
                "tip_title": "AMD 显存加速 · ComfyUI ROCm",
                "tip": f"利用 {vram_gb}GB 显存本地运行 SDXL 与量化 FLUX LoRA，免额外云算力开销。",
                "tip_meta": f"{vram_gb}GB AMD 独显",
            },
            {
                "title": "云端 ComfyUI",
                "tag": "主力画质",
                "tag_kind": "ok",
                "tip_title": "全兼容主力 · 云端 CUDA ComfyUI",
                "tip": "完整兼容全部 CUDA 加速节点与最新 FLUX / DiT 扩展插件，开箱即用。",
                "tip_meta": "全插件零兼容坑",
            },
        ]
    else:
        profile_id = "cpu_only"
        display_title = f"{short_chip} · {ram_gb}GB"
        advice = f"检测到 {short_chip}（{ram_gb}GB 内存，无大显存独显）：本地纯 CPU 生图耗时较长，强烈建议将训好的 .safetensors 挂载到云端 ComfyUI 或在线生图工作台，随时高速出图。"
        deploy_cards = [
            {
                "title": "云端 ComfyUI",
                "tag": "首选主力",
                "tag_kind": "accent",
                "tip_title": "云端高速推理 · ComfyUI 24G GPU",
                "tip": "将训好的 .safetensors 上传至魔搭 / AutoDL / RunPod 云端 ComfyUI，出图速度比纯 CPU 快数十倍。",
                "tip_meta": "FLUX / SDXL 全支持",
            },
            {
                "title": "在线生图工作台",
                "tag": "零配置",
                "tag_kind": "ok",
                "tip_title": "免部署即开即用 · 在线 LoRA 托管",
                "tip": "直接将 .safetensors 上传至 Liblib / Shakker / Civitai / Replicate 等托管平台，浏览器随时调用。",
                "tip_meta": "零环境配置",
            },
        ]

    return {
        "schema_version": MACHINE_PROFILE_SCHEMA_VERSION,
        "locked": True,
        "detected_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "profile_id": profile_id,
        "display_title": display_title,
        "os": os_name,
        "arch": hw.get("arch") or platform.machine(),
        "chip": short_chip,
        "ram_gb": ram_gb,
        "gpu_name": short_gpu,
        "gpu_vendor": gpu_vendor,
        "vram_gb": vram_gb,
        "is_apple_silicon": is_apple_silicon,
        "flux_local_advice": advice,
        "deploy_cards": deploy_cards,
    }


def get_local_machine_info() -> Dict[str, Any]:
    """首次启动时探测本机真实硬件并永久落盘锁定，后续启动直接读取档案不再变更。"""
    global _LOCKED_MACHINE_PROFILE
    with _MACHINE_PROFILE_LOCK:
        if _LOCKED_MACHINE_PROFILE is not None:
            return _LOCKED_MACHINE_PROFILE

        if MACHINE_PROFILE_FILE.is_file():
            try:
                saved = json.loads(MACHINE_PROFILE_FILE.read_text(encoding="utf-8"))
                if isinstance(saved, dict) and saved.get("schema_version") == MACHINE_PROFILE_SCHEMA_VERSION and saved.get("profile_id"):
                    _LOCKED_MACHINE_PROFILE = saved
                    return saved
            except Exception:
                pass

        hw = _probe_local_hardware_once()
        profile = classify_machine_profile(hw)
        try:
            MACHINE_PROFILE_FILE.parent.mkdir(parents=True, exist_ok=True)
            tmp_path = MACHINE_PROFILE_FILE.with_suffix(".tmp")
            tmp_path.write_text(json.dumps(profile, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp_path.replace(MACHINE_PROFILE_FILE)
        except Exception:
            pass
        _LOCKED_MACHINE_PROFILE = profile
        return profile


# ==================== 阶段 00：方向探索对话、多源无水印图片检索与新建文件夹 .zip 打包引擎 ====================

EXPLORE_DIRECTIONS_CATALOG: Dict[str, Dict[str, Any]] = {
    "brand_design": {
        "title": "品牌海报与字体版式",
        "base_repo": "Qwen/Qwen-Image",
        "base_name": "Qwen-Image",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_editorial_poster",
        "style_goal": "现代商业品牌海报与瑞士网格版式设计，留白克制、字体层级清晰、高级印刷质感",
        "caption_prefix": "modern graphic poster design, swiss editorial layout, clean typography hierarchy, high-craft studio print aesthetic",
        "queries": [
            "graphic design poster modernist typography",
            "swiss graphic poster exhibition design",
            "minimalist editorial book cover design",
            "bauhaus modernist graphic art print",
        ],
    },
    "ui_icon_3d": {
        "title": "UI 液态玻璃与 3D 图标",
        "base_repo": "black-forest-labs/FLUX.1-schnell",
        "base_name": "FLUX.1-schnell",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_liquid_icon",
        "style_goal": "半透明磨砂玻璃与 3D 立体质感图标设计，柔和焦散折射光影、干净纯色或渐变背景",
        "caption_prefix": "translucent glass object render, soft refractive studio lighting, clean minimalist form, tactile industrial surface",
        "queries": [
            "translucent glass sculpture studio lighting",
            "modernist geometric glass design object",
            "minimalist industrial design object studio",
            "optical prism glass contemporary design",
        ],
    },
    "industrial_cmf": {
        "title": "产品工业与包装设计",
        "base_repo": "black-forest-labs/FLUX.1-dev",
        "base_name": "FLUX.1-dev",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_cmf_product",
        "style_goal": "高定工业产品与商业礼盒包装棚拍视觉，金属阳极氧化与哑光材质细节、柔光箱布光",
        "caption_prefix": "industrial product design studio photography, refined CMF material texture, softbox rim lighting, clean composition",
        "queries": [
            "industrial product design studio object",
            "minimalist packaging bottle design studio",
            "braun dieter rams industrial design",
            "modern tableware object studio photography",
        ],
    },
    "oriental_craft": {
        "title": "东方国风与非遗器物",
        "base_repo": "Kwai-Kolors/Kolors",
        "base_name": "Kolors",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_oriental_craft",
        "style_goal": "东方传统器物、花灯绸布与宋代美学工艺视觉，温润釉色、暖光通透与中式对称构图",
        "caption_prefix": "traditional east asian craft aesthetic, warm glowing silk and porcelain texture, museum studio lighting, serene composition",
        "queries": [
            "chinese porcelain ceramic vessel museum",
            "traditional chinese lantern silk art",
            "song dynasty ceramic jade decorative art",
            "east asian lacquerware textile pattern",
        ],
    },
    "character_ip": {
        "title": "插画绘本与潮玩 IP",
        "base_repo": "cagliostrolab/animagine-xl-3.1",
        "base_name": "Animagine XL 3.1",
        "alt_light_repo": "cagliostrolab/animagine-xl-3.1",
        "trigger": "trgr_storybook_ip",
        "style_goal": "治愈系绘本插画与潮玩角色概念设定，色彩柔和统一、轮廓干净、角色比例鲜明",
        "caption_prefix": "stylized character illustration art, cohesive pastel color palette, expressive silhouette, clean studio art",
        "queries": [
            "vintage storybook illustration art print",
            "japanese woodblock character print art",
            "botanical whimsical watercolor illustration",
            "figurine sculpture toy character museum",
        ],
    },
    "arch_interior": {
        "title": "建筑空间与展陈光影",
        "base_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "base_name": "SDXL 1.0 Base",
        "alt_light_repo": "PixArt-alpha/PixArt-Sigma-XL-2-1024-MS",
        "trigger": "trgr_spatial_light",
        "style_goal": "极简当代建筑与美术馆展陈室内空间，清水混凝土与原木材质、自然天光漫射层次",
        "caption_prefix": "minimalist contemporary architecture interior, natural daylight shadow play, concrete and warm timber material, architectural photography",
        "queries": [
            "minimalist modern architecture concrete building",
            "contemporary art gallery interior daylight",
            "modernist architectural pavilion glass steel",
            "japanese minimalist interior wood architecture",
        ],
    },
    # Photo & Commercial Realism (HF text-to-image · realism)
    "editorial_portrait": {
        "title": "商业人像与杂志大片",
        "base_repo": "SG161222/RealVisXL_V5.0",
        "base_name": "RealVisXL V5.0",
        "alt_light_repo": "SG161222/RealVisXL_V5.0",
        "trigger": "trgr_editorial_port",
        "style_goal": "高级杂志商业人像摄影，自然肤质纹理、柔和棚拍轮廓光与电影级景深构图",
        "caption_prefix": "editorial studio portrait photography, authentic natural skin texture, refined rim lighting, magazine cover framing",
        "queries": ["editorial studio portrait photography dramatic lighting", "classic black and white portrait photography", "fashion magazine portrait natural light"],
    },
    "fashion_lookbook": {
        "title": "服装面料与高定 Lookbook",
        "base_repo": "black-forest-labs/FLUX.1-dev",
        "base_name": "FLUX.1-dev",
        "alt_light_repo": "SG161222/RealVisXL_V5.0",
        "trigger": "trgr_fashion_lookbook",
        "style_goal": "设计师服装高定 Lookbook，针织羊毛与真丝面料垂坠质感、极简秀场与画册棚拍光影",
        "caption_prefix": "haute couture fashion lookbook photography, finely woven textile drape, clean editorial studio light",
        "queries": ["haute couture fashion garment museum studio", "woven textile fabric drape fashion design", "avant garde runway fashion editorial"],
    },
    "jewelry_macro": {
        "title": "珠宝腕表与微距棚拍",
        "base_repo": "stabilityai/stable-diffusion-3.5-large",
        "base_name": "SD 3.5 Large",
        "alt_light_repo": "SG161222/RealVisXL_V5.0",
        "trigger": "trgr_jewelry_macro",
        "style_goal": "贵金属拉丝折射、宝石切面火彩与暗调微距商业棚拍视觉",
        "caption_prefix": "luxury jewelry macro photography, sharp gemstone facets, precious metal reflections, dark studio rim light",
        "queries": ["fine jewelry gold gemstone studio photography", "luxury mechanical wristwatch macro studio", "decorative metalwork brooch gold museum"],
    },
    "culinary_studio": {
        "title": "美食餐饮与静物布光",
        "base_repo": "RunDiffusion/Juggernaut-XL-v9",
        "base_name": "Juggernaut XL v9",
        "alt_light_repo": "RunDiffusion/Juggernaut-XL-v9",
        "trigger": "trgr_culinary_still",
        "style_goal": "精致餐饮料理摆盘、手冲咖啡器皿与暖调自然窗光静物摄影",
        "caption_prefix": "artisan culinary plating still life photography, ceramic tableware, warm natural window light, shallow depth of field",
        "queries": ["still life gastronomy ceramic tableware photography", "artisan coffee pastry cafe natural light", "fine dining culinary plating photography"],
    },
    "cinematic_film": {
        "title": "胶片电影感与街拍色调",
        "base_repo": "ostris/Flex.1-alpha",
        "base_name": "Flex.1-alpha",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_cinema_film",
        "style_goal": "35mm 胶片细腻颗粒、夜景霓虹反射与宽银幕电影级氛围调色",
        "caption_prefix": "35mm analog film street photography, subtle film grain, atmospheric widescreen cinematic color grading",
        "queries": ["cinematic street night photography film grain", "vintage analog film photography urban light", "atmospheric rainy neon street cinema still"],
    },
    "game_environment": {
        "title": "游戏场景概念与大世界",
        "base_repo": "stabilityai/stable-diffusion-3.5-medium",
        "base_name": "SD 3.5 Medium",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_world_concept",
        "style_goal": "史诗大景深地貌气氛图、云层体积光与游戏关卡美术概念设定",
        "caption_prefix": "epic game environment concept art, volumetric clouds and dramatic atmospheric perspective, sweeping landscape vista",
        "queries": ["atmospheric landscape painting dramatic clouds", "ancient architectural ruins dramatic landscape", "nordic mountain mist scenic photography"],
    },
    # Image-to-Image & Control (HF image-to-image)
    "sketch_render": {
        "title": "线稿上色与草图渲染",
        "base_repo": "black-forest-labs/FLUX.1-Kontext-dev",
        "base_name": "FLUX.1-Kontext",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_sketch_render",
        "style_goal": "手绘工业/建筑线稿草图转实体材质渲染，精准保留结构线条与透视",
        "caption_prefix": "architectural and industrial concept sketch render, crisp line structure, refined material shading",
        "queries": ["architectural ink sketch drawing design", "industrial design marker sketch concept", "botanical pen ink line drawing illustration"],
    },
    "ecom_relight": {
        "title": "电商换景与产品重打光",
        "base_repo": "black-forest-labs/FLUX.1-Fill-dev",
        "base_name": "FLUX.1-Fill",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_ecom_stage",
        "style_goal": "极简石材台面商品置景与真实影棚接触投影重打光风格",
        "caption_prefix": "minimalist e-commerce product podium staging, marble stone plinth, natural contact shadows, clean studio light",
        "queries": ["minimalist pedestal product photography shadow", "cosmetic bottle marble stone studio backdrop", "clean studio set design still life"],
    },
    "style_restyle": {
        "title": "风格迁移与艺术重绘",
        "base_repo": "Qwen/Qwen-Image-Edit",
        "base_name": "Qwen-Image-Edit",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_art_restyle",
        "style_goal": "Risograph 孔版印刷肌理、木刻版画与艺术水粉插画重绘风格",
        "caption_prefix": "risograph print illustration texture, woodblock and gouache editorial restyle, cohesive ink palette",
        "queries": ["risograph print graphic illustration art", "japanese woodblock ukiyo-e art print", "gouache editorial art painting texture"],
    },
    "pbr_texture": {
        "title": "无缝材质贴图与 PBR 纹理",
        "base_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "base_name": "SDXL 1.0 Base",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_pbr_surface",
        "style_goal": "俯拍平光天然石材、编织织物与陶瓷釉面无缝 PBR 材质贴图纹理",
        "caption_prefix": "top-down flat-lit seamless PBR material texture, natural stone and woven surface micro detail, tileable pattern",
        "queries": ["seamless woven textile surface macro texture", "natural stone travertine marble slab texture", "ceramic glaze craft surface closeup texture"],
    },
    "interior_restyle": {
        "title": "室内软装与户型翻新",
        "base_repo": "black-forest-labs/FLUX.1-Depth-dev",
        "base_name": "FLUX.1-Depth",
        "alt_light_repo": "stabilityai/stable-diffusion-xl-base-1.0",
        "trigger": "trgr_room_restyle",
        "style_goal": "侘寂原木、中古与北欧极简室内软装空间，深度几何结构保持严谨",
        "caption_prefix": "wabi-sabi and mid-century minimalist interior architecture, warm timber and plaster texture, soft daylight",
        "queries": ["scandinavian minimalist living room interior design", "wabi sabi wood plaster interior room", "mid century modern lounge architecture interior"],
    },
    "super_restore": {
        "title": "画质超分与微细节精修",
        "base_repo": "stabilityai/stable-diffusion-x4-upscaler",
        "base_name": "SD x4 Upscaler",
        "alt_light_repo": "stabilityai/stable-diffusion-x4-upscaler",
        "trigger": "trgr_micro_detail",
        "style_goal": "4K 印刷级微距画布笔触、纸张纤维与建筑立面精细纹理细节",
        "caption_prefix": "ultra-sharp high resolution macro surface detail, crisp print fiber and craft texture, studio clarity",
        "queries": ["fine art oil painting brushstroke macro detail", "high resolution architectural facade detail photography", "macro botanical paper print craft detail"],
    },
    # Text-to-Video & Motion (HF text-to-video / image-to-video)
    "motion_poster": {
        "title": "品牌动态海报与 MG 动效",
        "base_repo": "Wan-AI/Wan2.1-T2V-1.3B",
        "base_name": "Wan2.1-1.3B",
        "alt_light_repo": "Wan-AI/Wan2.1-T2V-1.3B",
        "trigger": "trgr_motion_mg",
        "style_goal": "现代几何流体动效图形、瑞士网格动态字体与品牌动效海报关键帧",
        "caption_prefix": "kinetic modernist graphic poster keyframe, geometric optical motion art, bold clean studio visual",
        "queries": ["kinetic modernist geometric graphic poster art", "abstract optical op art wave design", "contemporary swiss motion typography poster"],
    },
    "cinema_camera": {
        "title": "影视运镜与镜头语言",
        "base_repo": "Wan-AI/Wan2.1-T2V-14B",
        "base_name": "Wan2.1-14B",
        "alt_light_repo": "Wan-AI/Wan2.1-T2V-1.3B",
        "trigger": "trgr_cinema_cam",
        "style_goal": "宽银幕电影戏剧光影镜头、明暗对照调度与导演专属影调氛围",
        "caption_prefix": "widescreen cinematic film still, dramatic chiaroscuro lighting, director camera composition",
        "queries": ["cinema film frame moody architectural lighting", "dramatic chiaroscuro theatrical stage light", "widescreen cinematic landscape mist sunrise"],
    },
    "product_turntable": {
        "title": "产品 360° 环拍展示",
        "base_repo": "Wan-AI/Wan2.1-I2V-14B-480P",
        "base_name": "Wan2.1-I2V",
        "alt_light_repo": "Wan-AI/Wan2.1-T2V-1.3B",
        "trigger": "trgr_orbit_360",
        "style_goal": "工业产品多角度棚拍单品与镜面扫光 360° 环绕展示质感",
        "caption_prefix": "studio product turntable angle, sweeping metallic rim light reflections, crisp industrial craft form",
        "queries": ["minimalist industrial gadget studio angle", "luxury perfume glass bottle studio lighting", "modern sculptural chair design object"],
    },
    "anime_motion": {
        "title": "番剧动态与角色演出",
        "base_repo": "THUDM/CogVideoX-5b",
        "base_name": "CogVideoX-5B",
        "alt_light_repo": "Wan-AI/Wan2.1-T2V-1.3B",
        "trigger": "trgr_cel_motion",
        "style_goal": "手绘赛璐璐风格化动画原画与富有动感的角色演出版面视觉",
        "caption_prefix": "hand-drawn cel animation keyframe art, expressive stylized character silhouette, cohesive anime palette",
        "queries": ["japanese cel animation art illustration", "expressive watercolor motion storybook art", "stylized fantasy character painting print"],
    },
    "timelapse_light": {
        "title": "自然光影与延时摄影",
        "base_repo": "Lightricks/LTX-Video",
        "base_name": "LTX-Video",
        "alt_light_repo": "Lightricks/LTX-Video",
        "trigger": "trgr_light_lapse",
        "style_goal": "云海流动、海浪波纹与森林晨雾日光推移的自然延时摄影质感",
        "caption_prefix": "atmospheric nature light timelapse photography, moving clouds and ocean ripples, serene golden daylight",
        "queries": ["dramatic sunset clouds mountain time lapse", "ocean wave foam aerial minimalist photography", "forest morning fog sunbeams nature"],
    },
    "ad_storyboard": {
        "title": "商业短片分镜与氛围",
        "base_repo": "tencent/HunyuanVideo",
        "base_name": "HunyuanVideo",
        "alt_light_repo": "Lightricks/LTX-Video",
        "trigger": "trgr_brand_reel",
        "style_goal": "品牌 TVC 广告级光影构图、建筑暮色暖光与先锋装置艺术氛围",
        "caption_prefix": "luxury brand commercial film frame, twilight architectural glow, sculptural stage light atmosphere",
        "queries": ["luxury commercial film production lighting still", "modern architecture twilight warm interior glow", "avant garde stage art installation light"],
    },
    # Image-to-3D & Spatial (HF image-to-3d / text-to-3d)
    "toy_3d_ip": {
        "title": "潮玩手办与 IP 立体建模",
        "base_repo": "microsoft/TRELLIS-image-large",
        "base_name": "TRELLIS 3D",
        "alt_light_repo": "stabilityai/TripoSR",
        "trigger": "trgr_designer_toy",
        "style_goal": "极简雕塑感潮玩手办单品与光滑哑光材质立体造型",
        "caption_prefix": "sculpted designer art toy figurine, clean matte studio surface, isolated 3D collectible form",
        "queries": ["sculpted designer figurine ceramic toy art", "minimalist wooden carved figure sculpture", "vinyl art sculpture character museum studio"],
    },
    "industrial_mesh": {
        "title": "工业产品白模与渲染资产",
        "base_repo": "tencent/Hunyuan3D-2",
        "base_name": "Hunyuan3D 2.0",
        "alt_light_repo": "stabilityai/TripoSR",
        "trigger": "trgr_3d_product",
        "style_goal": "纯色棚拍工业设计单品、灯具与极简器物正交三维建模参考",
        "caption_prefix": "isolated industrial design object studio shot, clean hard-surface chamfer geometry, neutral light",
        "queries": ["minimalist ceramic teapot vessel studio white", "modernist table lamp industrial design object", "vintage camera industrial design studio"],
    },
    "game_prop_3d": {
        "title": "游戏道具与低模资产库",
        "base_repo": "stabilityai/TripoSR",
        "base_name": "TripoSR",
        "alt_light_repo": "stabilityai/TripoSR",
        "trigger": "trgr_game_prop",
        "style_goal": "孤立主体游戏复古道具、器物箱柜与装饰雕塑单品参考",
        "caption_prefix": "isolated game prop artifact on neutral background, clear silhouette and craft detail for 3D reconstruction",
        "queries": ["antique wooden chest decorative prop museum", "medieval lantern metal artifact object", "decorative ceramic vase urn studio isolated"],
    },
    "furniture_3d": {
        "title": "家具器物与展陈单品",
        "base_repo": "TencentARC/InstantMesh",
        "base_name": "InstantMesh",
        "alt_light_repo": "stabilityai/TripoSR",
        "trigger": "trgr_furniture_3d",
        "style_goal": "北欧与中古设计师实木单椅、茶几与雕塑感家具棚拍单品",
        "caption_prefix": "designer mid-century wooden chair and sculptural furniture studio isolated shot, balanced proportions",
        "queries": ["mid century modern wooden armchair studio", "sculptural ceramic stool furniture design", "nordic minimalist side table oak studio"],
    },
    "multiview_sheet": {
        "title": "角色三视图与多视角一致",
        "base_repo": "sudo-ai/zero123plus-v1.2",
        "base_name": "Zero123++ v1.2",
        "alt_light_repo": "sudo-ai/zero123plus-v1.2",
        "trigger": "trgr_turnaround_mv",
        "style_goal": "正侧背面多角度雕塑造型与角色服装设定三视图一致性参考",
        "caption_prefix": "multi-angle turnaround sheet reference, front side back consistent silhouette, clean studio lighting",
        "queries": ["character turnaround model sheet design", "classical marble sculpture multi angle museum", "costume mannequin front back museum studio"],
    },
    "sculpture_relief": {
        "title": "雕塑浮雕与工艺造型",
        "base_repo": "microsoft/TRELLIS-text-large",
        "base_name": "TRELLIS Text-3D",
        "alt_light_repo": "stabilityai/TripoSR",
        "trigger": "trgr_relief_sculpt",
        "style_goal": "博物馆石膏浮雕纹样、现代青铜雕塑与极简立体艺术摆件",
        "caption_prefix": "carved stone relief and modernist bronze sculpture study, crisp sculptural shadow depth, gallery lighting",
        "queries": ["architectural carved stone relief frieze museum", "modern bronze abstract sculpture gallery", "neoclassical plaster bust sculpture studio"],
    },
    # Multimodal · LLM · Audio (HF image-text-to-text / text-generation / text-to-speech / text-to-audio)
    "vlm_design_critic": {
        "title": "视觉审图与设计评分",
        "base_repo": "Qwen/Qwen2.5-VL-7B-Instruct",
        "base_name": "Qwen2.5-VL-7B",
        "alt_light_repo": "Qwen/Qwen2.5-VL-7B-Instruct",
        "trigger": "trgr_vlm_critic",
        "style_goal": "高水准视觉平面版式与品牌设计审美评判视觉样本",
        "caption_prefix": "high-craft graphic design layout benchmark, balanced visual hierarchy and typography grid, studio critique reference",
        "queries": ["modernist graphic design poster exhibition", "editorial layout typography print book", "minimalist ui industrial design photography"],
    },
    "brand_copy_llm": {
        "title": "品牌文案与专属语气 LLM",
        "base_repo": "Qwen/Qwen2.5-7B-Instruct",
        "base_name": "Qwen2.5-7B",
        "alt_light_repo": "Qwen/Qwen2.5-7B-Instruct",
        "trigger": "trgr_brand_voice",
        "style_goal": "极简品牌画册排版、展览序言与设计刊物视觉语言参考",
        "caption_prefix": "minimalist brand editorial catalog spread, refined letterpress typography, cohesive visual identity",
        "queries": ["minimalist editorial book spread typography", "museum exhibition catalog graphic design", "vintage letterpress print typography poster"],
    },
    "layout_ocr_vlm": {
        "title": "版式文档与多模态 OCR",
        "base_repo": "deepseek-ai/DeepSeek-VL2-Small",
        "base_name": "DeepSeek-VL2",
        "alt_light_repo": "Qwen/Qwen2.5-VL-7B-Instruct",
        "trigger": "trgr_doc_ocr",
        "style_goal": "建筑蓝图制图、信息图表与精密多栏图版文档解析参考",
        "caption_prefix": "technical architectural blueprint and Swiss infographic layout plate, structured annotations and crisp lines",
        "queries": ["architectural blueprint technical drawing vintage", "swiss infographic chart editorial print", "vintage botanical diagram scientific plate"],
    },
    "frontend_code_llm": {
        "title": "设计系统与前端组件代码",
        "base_repo": "Qwen/Qwen2.5-Coder-7B-Instruct",
        "base_name": "Qwen2.5-Coder-7B",
        "alt_light_repo": "Qwen/Qwen2.5-Coder-7B-Instruct",
        "trigger": "trgr_ui_codegen",
        "style_goal": "瑞士网格设计系统、包豪斯几何规范与现代界面模块结构参考",
        "caption_prefix": "modular swiss grid geometric design system, Bauhaus structural diagram, crisp architectural proportion",
        "queries": ["minimalist swiss grid geometric system art", "bauhaus geometric diagram modern design", "monochrome architectural grid facade pattern"],
    },
    "voice_clone_tts": {
        "title": "品牌播客与专属音色 TTS",
        "base_repo": "fishaudio/fish-speech-1.5",
        "base_name": "Fish Speech 1.5",
        "alt_light_repo": "fishaudio/fish-speech-1.5",
        "trigger": "trgr_brand_voice_tts",
        "style_goal": "现代声学录音棚、极简播客麦克风与暖调模拟音响视觉氛围",
        "caption_prefix": "minimalist acoustic recording studio design, condenser microphone and warm analog hi-fi craft",
        "queries": ["vintage studio condenser microphone acoustic room", "minimalist podcast studio audio equipment", "warm analog sound equipment hi-fi design"],
    },
    "ambient_music": {
        "title": "氛围配乐与空间音效",
        "base_repo": "facebook/musicgen-medium",
        "base_name": "MusicGen Medium",
        "alt_light_repo": "facebook/musicgen-medium",
        "trigger": "trgr_ambient_sound",
        "style_goal": "极简合成器音乐工作室、艺术展馆声光装置与温润原声乐器氛围",
        "caption_prefix": "minimalist analog synthesizer studio and gallery sound installation, warm acoustic atmosphere",
        "queries": ["minimalist synthesizer analog audio studio", "acoustic grand piano concert hall light", "ambient art gallery sound installation"],
    },
}

_EXPLORE_WATERMARK_RE = re.compile(
    r"(watermark|shutterstock|getty|alamy|istock|depositphotos|123rf|dreamstime|banner|screenshot|diagram|map of|chart)",
    re.I,
)


def _http_fetch_bytes(url: str, timeout: float = 6.5, accept: str = "*/*") -> Optional[bytes]:
    """通用 HTTP 二进制/JSON 拉取（自动兼容 macOS Python SSL 缺失回退系统 curl）。"""
    if not url or not url.startswith(("http://", "https://")):
        return None
    headers = {
        "User-Agent": "LoomTrainStudio/2.3 (https://localhost; educational dataset curator)",
        "Accept": accept,
    }
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            if status == 200:
                return resp.read()
    except Exception:
        pass
    try:
        proc = subprocess.run(
            ["curl", "-fsSL", "--max-time", str(max(3, int(timeout))), "-H", f"Accept: {accept}", "-A", headers["User-Agent"], url],
            capture_output=True,
            timeout=timeout + 2.0,
        )
        if proc.returncode == 0 and proc.stdout:
            return proc.stdout
    except Exception:
        pass
    return None


def _http_fetch_json(url: str, timeout: float = 6.0) -> Optional[Any]:
    raw = _http_fetch_bytes(url, timeout=timeout, accept="application/json")
    if not raw:
        return None
    try:
        return json.loads(raw.decode("utf-8", errors="ignore"))
    except Exception:
        return None


def _clean_html_caption(raw_text: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", str(raw_text or ""))
    txt = re.sub(r"\s+", " ", txt).strip()
    txt = re.sub(r"[^\w\s,\-.'()\u4e00-\u9fff]+", " ", txt)
    return re.sub(r"\s+", " ", txt).strip(" ,.-")[:140]


def _search_openverse_images(query: str, limit: int = 16) -> List[Dict[str, Any]]:
    qs = urllib.parse.urlencode({"q": query, "page_size": str(min(20, max(6, limit)))})
    data = _http_fetch_json(f"https://api.openverse.org/v1/images/?{qs}", timeout=5.5)
    out: List[Dict[str, Any]] = []
    if not isinstance(data, dict):
        return out
    for row in (data.get("results") or []):
        if not isinstance(row, dict):
            continue
        url = str(row.get("url") or "").strip()
        thumb = str(row.get("thumbnail") or "").strip()
        title = _clean_html_caption(row.get("title") or "")
        if not url or _EXPLORE_WATERMARK_RE.search(title + " " + url):
            continue
        if any(url.lower().endswith(ext) for ext in (".svg", ".gif", ".tif", ".tiff", ".pdf")):
            continue
        tags = [str(t.get("name") or "").strip() for t in (row.get("tags") or [])[:5] if isinstance(t, dict) and t.get("name")]
        desc = ", ".join([x for x in ([title] + tags) if x])[:130]
        out.append({
            "url": url,
            "fallback_url": thumb,
            "caption_hint": desc or query,
            "source_domain": f"openverse:{row.get('source') or 'cc'}",
        })
    return out


def _search_artic_images(query: str, limit: int = 14) -> List[Dict[str, Any]]:
    qs = urllib.parse.urlencode({
        "q": query,
        "fields": "id,title,image_id,style_title,classification_title,medium_display,is_public_domain",
        "limit": str(min(20, max(6, limit))),
    })
    data = _http_fetch_json(f"https://api.artic.edu/api/v1/artworks/search?{qs}", timeout=5.5)
    out: List[Dict[str, Any]] = []
    if not isinstance(data, dict):
        return out
    for row in (data.get("data") or []):
        if not isinstance(row, dict):
            continue
        img_id = str(row.get("image_id") or "").strip()
        if not img_id:
            continue
        title = _clean_html_caption(row.get("title") or "")
        style = _clean_html_caption(row.get("style_title") or row.get("classification_title") or "")
        medium = _clean_html_caption(row.get("medium_display") or "")
        parts = [p for p in (title, style, medium) if p]
        out.append({
            "url": f"https://www.artic.edu/iiif/2/{img_id}/full/843,/0/default.jpg",
            "fallback_url": f"https://www.artic.edu/iiif/2/{img_id}/full/600,/0/default.jpg",
            "caption_hint": ", ".join(parts)[:130] or query,
            "source_domain": "artic.edu",
        })
    return out


def _search_cleveland_images(query: str, limit: int = 14) -> List[Dict[str, Any]]:
    qs = urllib.parse.urlencode({
        "q": query,
        "has_image": "1",
        "cc0": "1",
        "limit": str(min(20, max(6, limit))),
    })
    data = _http_fetch_json(f"https://openaccess-api.clevelandart.org/api/artworks/?{qs}", timeout=5.5)
    out: List[Dict[str, Any]] = []
    if not isinstance(data, dict):
        return out
    for row in (data.get("data") or []):
        if not isinstance(row, dict):
            continue
        imgs = row.get("images") or {}
        web_img = (imgs.get("web") or {}).get("url") if isinstance(imgs, dict) else ""
        url = str(web_img or "").strip()
        if not url:
            continue
        title = _clean_html_caption(row.get("title") or "")
        tech = _clean_html_caption(row.get("technique") or row.get("type") or "")
        parts = [p for p in (title, tech) if p]
        out.append({
            "url": url,
            "fallback_url": "",
            "caption_hint": ", ".join(parts)[:130] or query,
            "source_domain": "clevelandart.org",
        })
    return out


def _search_wikimedia_images(query: str, limit: int = 16) -> List[Dict[str, Any]]:
    qs = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": f"{query} filetype:bitmap",
        "gsrlimit": str(min(24, max(8, limit))),
        "prop": "imageinfo",
        "iiprop": "url|size|mime",
        "iiurlwidth": "1080",
        "format": "json",
    })
    data = _http_fetch_json(f"https://commons.wikimedia.org/w/api.php?{qs}", timeout=5.5)
    out: List[Dict[str, Any]] = []
    pages = ((data or {}).get("query") or {}).get("pages") if isinstance(data, dict) else None
    if not isinstance(pages, dict):
        return out
    for page in pages.values():
        if not isinstance(page, dict):
            continue
        raw_title = str(page.get("title") or "").replace("File:", "")
        raw_title = os.path.splitext(raw_title)[0].replace("_", " ")
        title = _clean_html_caption(raw_title)
        if _EXPLORE_WATERMARK_RE.search(title):
            continue
        iinfo = (page.get("imageinfo") or [None])[0]
        if not isinstance(iinfo, dict):
            continue
        mime = str(iinfo.get("mime") or "").lower()
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        w = int(iinfo.get("width") or 0)
        h = int(iinfo.get("height") or 0)
        if min(w, h) < 500:
            continue
        thumb_url = str(iinfo.get("thumburl") or iinfo.get("url") or "").strip()
        orig_url = str(iinfo.get("url") or "").strip()
        if not thumb_url:
            continue
        out.append({
            "url": thumb_url,
            "fallback_url": orig_url,
            "caption_hint": title or query,
            "source_domain": "commons.wikimedia.org",
        })
    return out


def _synthesize_offline_design_studies(
    target_count: int,
    dataset_title: str,
    trigger_word: str,
    caption_prefix: str,
) -> List[Dict[str, Any]]:
    """仅当本机完全断网、所有公开图库均无法连接时的离线兜底合成色卡，确保断网也不会生成空压缩包。"""
    from PIL import ImageDraw
    palettes = [
        ((24, 30, 46), (91, 140, 255), (235, 240, 252)),
        ((244, 241, 234), (218, 86, 58), (32, 34, 40)),
        ((20, 38, 36), (52, 211, 153), (226, 244, 238)),
        ((42, 24, 38), (236, 118, 168), (250, 236, 244)),
        ((246, 247, 250), (45, 108, 255), (22, 28, 42)),
        ((34, 28, 22), (235, 176, 78), (248, 240, 224)),
    ]
    results: List[Dict[str, Any]] = []
    cnt = max(6, min(12, target_count))
    for i in range(cnt):
        bg, acc, fg = palettes[i % len(palettes)]
        im = Image.new("RGB", (1024, 1024), bg)
        draw = ImageDraw.Draw(im)
        margin = 96 + (i % 3) * 28
        draw.rounded_rectangle([margin, margin, 1024 - margin, 1024 - margin], radius=48, outline=fg, width=4)
        cx = 300 + (i * 97) % 420
        cy = 300 + (i * 131) % 420
        r = 150 + (i % 4) * 34
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=acc)
        draw.rectangle([margin + 56, 1024 - margin - 140, 1024 - margin - 56, 1024 - margin - 92], fill=fg)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=90)
        jpg = buf.getvalue()
        results.append({
            "jpg_bytes": jpg,
            "width": 1024,
            "height": 1024,
            "caption": f"{trigger_word}, geometric composition study #{i + 1}, {caption_prefix}",
            "source_domain": "offline-study",
            "source_url": "local://offline-study",
        })
    return results


def _download_and_validate_candidate(cand: Dict[str, Any], trigger_word: str, caption_prefix: str) -> Optional[Dict[str, Any]]:
    raw = _http_fetch_bytes(cand.get("url") or "", timeout=6.5, accept="image/*,*/*;q=0.8")
    if not raw and cand.get("fallback_url"):
        raw = _http_fetch_bytes(cand.get("fallback_url") or "", timeout=6.5, accept="image/*,*/*;q=0.8")
    if not raw or len(raw) < 6000:
        return None
    try:
        with Image.open(io.BytesIO(raw)) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            w, h = im.size
            if min(w, h) < 460 or max(w, h) < 600:
                return None
            aspect = max(w, h) / max(1, min(w, h))
            if aspect > 2.55:
                return None
            stat_l = ImageStat.Stat(im.convert("L"))
            if stat_l.stddev[0] < 14.0:
                return None
            if max(w, h) > 1360:
                im.thumbnail((1360, 1360), Image.Resampling.LANCZOS)
                w, h = im.size
            dhash = compute_dhash(im)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=90, optimize=True)
            jpg_bytes = buf.getvalue()
    except Exception:
        return None

    hint = _clean_html_caption(cand.get("caption_hint") or "")
    cap_parts = [trigger_word]
    if hint:
        cap_parts.append(hint)
    if caption_prefix:
        cap_parts.append(caption_prefix)
    return {
        "jpg_bytes": jpg_bytes,
        "width": w,
        "height": h,
        "dhash": dhash,
        "caption": ", ".join(cap_parts),
        "source_domain": str(cand.get("source_domain") or "open-web"),
        "source_url": str(cand.get("url") or ""),
    }


def _collect_and_pack_dataset(
    dataset_title: str,
    trigger_word: str,
    style_goal: str,
    caption_prefix: str,
    search_queries: List[str],
    target_count: int,
    recommended_base_repo: str,
    emit: Optional[Callable[[str, Dict[str, Any]], None]] = None,
    task_id: Optional[str] = None,
    save_root: Optional[Path] = None,
) -> Dict[str, Any]:
    """并发检索公开高清图源、去重质检、写入配对 .txt 标注，并在新建文件夹内生成完整 .zip 训练集（支持实时 SSE 进度与中途取消）。"""
    def _emit(ev: str, payload: Dict[str, Any]) -> None:
        if emit:
            try:
                emit(ev, payload)
            except Exception:
                pass

    if is_task_cancelled(task_id):
        raise TaskCancelledError("搜集任务已取消")

    target_count = max(8, min(30, int(target_count or 18)))
    queries = [q.strip() for q in (search_queries or []) if q and q.strip()][:4]
    if not queries:
        queries = ["modern graphic design poster studio", "minimalist industrial design object"]

    _emit("phase", {
        "phase": "search",
        "orb": "searching",
        "text": f"正在并发检索 4 个公开高清图源（关键词：{', '.join(queries[:3])}）…",
    })

    candidates: List[Dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = []
        for q in queries:
            futs.append(pool.submit(_search_artic_images, q, 12))
            futs.append(pool.submit(_search_openverse_images, q, 14))
            futs.append(pool.submit(_search_cleveland_images, q, 10))
            futs.append(pool.submit(_search_wikimedia_images, q, 12))
        for f in as_completed(futs):
            if is_task_cancelled(task_id):
                raise TaskCancelledError("搜集任务已取消")
            try:
                rows = f.result()
                if rows:
                    candidates.extend(rows)
            except Exception:
                continue

    # 交错混排不同来源，保证视觉丰富度并去掉重复 URL
    seen_urls = set()
    unique_cands: List[Dict[str, Any]] = []
    by_source: Dict[str, List[Dict[str, Any]]] = {}
    for c in candidates:
        u = c.get("url") or ""
        if not u or u in seen_urls:
            continue
        seen_urls.add(u)
        dom = c.get("source_domain") or "web"
        by_source.setdefault(dom, []).append(c)

    max_len = max((len(v) for v in by_source.values()), default=0)
    for idx in range(max_len):
        for dom_list in by_source.values():
            if idx < len(dom_list):
                unique_cands.append(dom_list[idx])

    _emit("progress", {
        "phase": "download",
        "orb": "searching",
        "downloaded": 0,
        "target": target_count,
        "candidates": len(unique_cands),
        "skipped_dup": 0,
        "text": f"已检索到 {len(unique_cands)} 条候选，开始并发下载并执行清晰度与感知去重校验…",
    })

    validated: List[Dict[str, Any]] = []
    seen_hashes: List[int] = []
    skipped_dup = 0
    batch_limit = min(len(unique_cands), max(target_count * 3, 36))

    if batch_limit > 0:
        with ThreadPoolExecutor(max_workers=8) as pool:
            dl_futs = [
                pool.submit(_download_and_validate_candidate, c, trigger_word, caption_prefix)
                for c in unique_cands[:batch_limit]
            ]
            for f in as_completed(dl_futs):
                if is_task_cancelled(task_id):
                    raise TaskCancelledError("搜集任务已取消")
                if len(validated) >= target_count:
                    break
                try:
                    item = f.result()
                except Exception:
                    item = None
                if not item:
                    continue
                if any(hamming_distance(item["dhash"], h0) <= 5 for h0 in seen_hashes):
                    skipped_dup += 1
                    continue
                seen_hashes.append(item["dhash"])
                validated.append(item)
                _emit("progress", {
                    "phase": "download",
                    "orb": "searching",
                    "downloaded": len(validated),
                    "target": target_count,
                    "candidates": len(unique_cands),
                    "skipped_dup": skipped_dup,
                    "text": f"已下载校验 {len(validated)} / {target_count} 张高清参考图（感知去重剔除 {skipped_dup} 张）…",
                })

    if is_task_cancelled(task_id):
        raise TaskCancelledError("搜集任务已取消")

    used_offline_fallback = False
    if not validated:
        used_offline_fallback = True
        validated = _synthesize_offline_design_studies(target_count, dataset_title, trigger_word, caption_prefix)

    target_root = save_root if isinstance(save_root, Path) else get_explore_save_root()
    target_root.mkdir(parents=True, exist_ok=True)
    display_root = format_display_path(target_root)

    _emit("phase", {
        "phase": "pack",
        "orb": "composing",
        "text": f"正在写入 {len(validated)} 份触发词 `{trigger_word}` 标注并打包 .zip 存入 {display_root} 下的新建文件夹…",
    })

    # 在规定根目录内创建专属新建文件夹（<主题>_<YYYYMMDD_HHMMSS>），保存解压态 dataset/ 与可直接上传云端的 .zip 压缩包
    safe_title = re.sub(r"[^a-zA-Z0-9_\-\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+", "_", dataset_title).strip("_") or "AI_设计训练集"
    safe_title = safe_title[:36].strip("_") or "AI_设计训练集"
    stamp = time.strftime("%Y%m%d_%H%M%S")
    new_folder = target_root / f"{safe_title}_{stamp}"
    ds_dir = new_folder / "dataset"
    ds_dir.mkdir(parents=True, exist_ok=True)
    zip_path = new_folder / f"{safe_title}_dataset.zip"

    manifest_lines = ["filename,width,height,source_domain,trigger_word"]
    for idx, it in enumerate(validated, start=1):
        stem = f"{idx:03d}"
        jpg_file = ds_dir / f"{stem}.jpg"
        txt_file = ds_dir / f"{stem}.txt"
        jpg_file.write_bytes(it["jpg_bytes"])
        txt_file.write_text(it["caption"], encoding="utf-8")
        manifest_lines.append(f"{stem}.jpg,{it['width']},{it['height']},{it['source_domain']},{trigger_word}")

    manifest_csv = "\n".join(manifest_lines) + "\n"
    (new_folder / "dataset_manifest.csv").write_text(manifest_csv, encoding="utf-8")
    readme_txt = (
        f"# {dataset_title}\n\n"
        f"- Trigger Word: `{trigger_word}`\n"
        f"- Target Style: {style_goal}\n"
        f"- Recommended Open-Source Base Model: `{recommended_base_repo}`\n"
        f"- Images Collected: {len(validated)}\n"
        f"- Created At: {time.strftime('%Y-%m-%d %H:%M:%S')}\n"
    )
    (new_folder / "README.md").write_text(readme_txt, encoding="utf-8")

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for idx, it in enumerate(validated, start=1):
            stem = f"{idx:03d}"
            zf.writestr(f"dataset/{stem}.jpg", it["jpg_bytes"])
            zf.writestr(f"dataset/{stem}.txt", it["caption"].encode("utf-8"))
        zf.writestr("dataset_manifest.csv", manifest_csv.encode("utf-8"))
        zf.writestr("README.md", readme_txt.encode("utf-8"))

    scanned_session = scan_source(str(zip_path))
    source_set = sorted({it["source_domain"].split(":")[0] for it in validated if it.get("source_domain")})
    return {
        "folder_path": str(new_folder),
        "folder_name": new_folder.name,
        "zip_path": str(zip_path),
        "zip_filename": zip_path.name,
        "size_mb": round(zip_path.stat().st_size / (1024 * 1024), 2),
        "count": len(validated),
        "candidates_scanned": len(unique_cands),
        "sources": source_set,
        "trigger_word": trigger_word,
        "style_goal": style_goal,
        "dataset_title": dataset_title,
        "used_offline_fallback": used_offline_fallback,
        "session": scanned_session,
    }


def _infer_custom_direction_fallback(
    message: str,
    direction_id: str,
    machine: Dict[str, Any],
    direction_meta: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """当使用内置零成本引擎或外部 CLI 超时时，从用户自然语言及所选 Hugging Face 分类预设中精准提取主题、基座与检索词。"""
    has_explicit_cat = direction_id in EXPLORE_DIRECTIONS_CATALOG
    if has_explicit_cat:
        cat = dict(EXPLORE_DIRECTIONS_CATALOG[direction_id])
    elif isinstance(direction_meta, dict) and direction_meta.get("base_repo"):
        cat = {
            "title": str(direction_meta.get("title") or direction_id or "自定义设计方向"),
            "base_repo": str(direction_meta.get("base_repo") or "Qwen/Qwen-Image"),
            "base_name": str(direction_meta.get("base_name") or "Qwen-Image"),
            "alt_light_repo": str(direction_meta.get("base_repo") or "stabilityai/stable-diffusion-xl-base-1.0"),
            "trigger": str(direction_meta.get("trigger") or slugify_trigger(direction_id or "custom")),
            "style_goal": str(direction_meta.get("style_goal") or direction_meta.get("title") or ""),
            "caption_prefix": "high-craft studio visual training reference, refined lighting and clean composition",
            "queries": [str(q).strip() for q in (direction_meta.get("queries") or []) if str(q).strip()] or ["modernist design studio reference"],
        }
        has_explicit_cat = True
    else:
        cat = dict(EXPLORE_DIRECTIONS_CATALOG["brand_design"])
    low = message.lower()

    # 提取用户自定义主题词（剥离常见指令套话）
    cleaned_topic = re.sub(
        r"(帮我|请帮我|麻烦|我想|我要|搜集|搜索|收集|寻找|找一些|找点|整理|打包成|打包为|打包|做成|存进|存入|新建文件夹|文件夹|高清|无水印|训练参考图|训练资料|训练素材|参考图|素材|图片|描述词|触发词|\.zip|zip|\d+\s*张|[，。！？、,.!?「」『』\"'])",
        " ",
        message,
        flags=re.I,
    )
    cleaned_topic = re.sub(r"\s+", " ", cleaned_topic).strip()

    keyword_query_map = [
        (("海报", "版式", "字体", "排版", "平面", "封面", "品牌", "poster", "typography", "editorial"), "brand_design", [
            "modernist graphic design poster typography",
            "swiss editorial layout print design",
            "minimalist exhibition poster art",
            "book cover graphic design studio",
        ]),
        (("ui", "图标", "玻璃", "界面", "组件", "icon", "glass", "3d"), "ui_icon_3d", [
            "translucent glass sculpture studio lighting",
            "geometric modern glass art object",
            "minimalist 3d industrial form render",
            "optical crystal design studio",
        ]),
        (("包装", "工业", "产品", "香水", "瓶", "耳机", "家具", "灯具", "packaging", "product", "industrial"), "industrial_cmf", [
            "industrial product design studio photography",
            "minimalist bottle packaging design",
            "modern furniture industrial design object",
            "ceramic glass vessel studio lighting",
        ]),
        (("花灯", "灯笼", "国风", "东方", "陶瓷", "瓷器", "刺绣", "丝绸", "非遗", "古风", "宋代", "茶具", "lantern", "oriental", "ceramic"), "oriental_craft", [
            "chinese porcelain ceramic vessel museum",
            "traditional silk lantern decorative art",
            "east asian decorative craft museum",
            "song dynasty ceramic glaze art",
        ]),
        (("插画", "绘本", "动漫", "二次元", "角色", "潮玩", "手办", "ip", "illustration", "anime", "character"), "character_ip", [
            "storybook illustration print art",
            "ukiyo-e woodblock character print",
            "whimsical botanical watercolor illustration",
            "sculpted character figurine art",
        ]),
        (("建筑", "室内", "空间", "展陈", "美术馆", "家居", "极简空间", "architecture", "interior"), "arch_interior", [
            "minimalist modern architecture concrete daylight",
            "contemporary art gallery interior architecture",
            "japanese timber minimalist architecture",
            "modernist glass pavilion architecture",
        ]),
        (("珠宝", "首饰", "腕表", "金属", "jewelry", "watch"), "industrial_cmf", [
            "fine jewelry gold gemstone museum studio",
            "decorative metalwork brooch ring museum",
            "luxury watch decorative object studio",
            "art nouveau jewelry design",
        ]),
        (("服装", "时尚", "穿搭", "面料", "纺织", "fashion", "textile"), "brand_design", [
            "haute couture fashion garment museum",
            "woven textile pattern design studio",
            "fashion illustration editorial print",
            "silk embroidery costume design",
        ]),
    ]

    matched_cat_id = direction_id if has_explicit_cat else "brand_design"
    queries = list(cat["queries"])
    if not has_explicit_cat:
        for kws, cid, q_list in keyword_query_map:
            if any(k in low for k in kws):
                matched_cat_id = cid
                cat = dict(EXPLORE_DIRECTIONS_CATALOG[cid])
                queries = list(q_list)
                break

    # 若用户输入了纯英文特定词，拼入首位精准检索词
    ascii_words = " ".join(re.findall(r"[a-zA-Z]{3,}", cleaned_topic))
    if ascii_words and len(ascii_words) >= 4:
        queries.insert(0, f"{ascii_words} design studio")

    ram_gb = int(machine.get("ram_gb") or 16)
    vram_gb = int(machine.get("vram_gb") or 0)
    is_light_hw = (vram_gb < 16 and ram_gb <= 16)
    rec_repo = cat["alt_light_repo"] if (is_light_hw and "FLUX.1-dev" in cat["base_repo"]) else cat["base_repo"]
    if cat["base_repo"] in ("Qwen/Qwen-Image", "black-forest-labs/FLUX.1-dev", "black-forest-labs/FLUX.1-schnell", "Kwai-Kolors/Kolors"):
        # 仍优先给出该方向效果最强的开源基座，同时结合本机硬件说明云训+本地部署策略
        rec_repo = cat["base_repo"]

    title = cleaned_topic[:22] if (cleaned_topic and 2 <= len(cleaned_topic) <= 26) else cat["title"]
    trig = slugify_trigger(ascii_words or matched_cat_id)
    goal = f"{title}（{cat['style_goal']}）" if title != cat["title"] else cat["style_goal"]
    return {
        "dataset_title": title,
        "trigger_word": trig,
        "style_goal": goal,
        "recommended_base_repo": rec_repo,
        "caption_prefix": cat["caption_prefix"],
        "search_queries": queries[:4],
    }


def repack_explore_dataset(
    zip_path_str: str,
    keep_filenames: List[str],
    trigger_word: str = "",
    style_goal: str = "",
    dataset_title: str = "",
) -> Dict[str, Any]:
    """根据用户在「00 探索」缩略图预览中剔除后的清单，原地精简新建文件夹内的 dataset/ 与 .zip 压缩包。"""
    if not zip_path_str:
        raise ValueError("缺少目标 .zip 路径")
    zp = Path(zip_path_str).expanduser().resolve()
    allowed_roots = get_allowed_dataset_roots()
    if not zp.is_file() or not any(str(zp).startswith(str(r)) for r in allowed_roots):
        raise FileNotFoundError("找不到对应的训练集 .zip 文件")
    keep_set = {os.path.basename(str(fn).strip()) for fn in (keep_filenames or []) if str(fn).strip()}
    if not keep_set:
        raise ValueError("请至少保留 1 张参考图再重新打包")

    kept_entries: List[Tuple[str, bytes, str]] = []
    manifest_rows: List[str] = ["filename,width,height,source_domain,trigger_word"]
    readme_bytes: Optional[bytes] = None
    manifest_map: Dict[str, Dict[str, str]] = {}

    with zipfile.ZipFile(zp, "r") as zin:
        names = zin.namelist()
        txt_map: Dict[str, str] = {}
        for n in names:
            bn = os.path.basename(n)
            if bn == "README.md":
                readme_bytes = zin.read(n)
            elif bn == "dataset_manifest.csv":
                import csv
                raw_csv = zin.read(n).decode("utf-8", errors="ignore")
                for row in csv.DictReader(io.StringIO(raw_csv)):
                    if row.get("filename"):
                        manifest_map[os.path.basename(row["filename"])] = row
            elif n.lower().endswith(".txt") and not bn.startswith("."):
                txt_map[os.path.splitext(bn)[0]] = zin.read(n).decode("utf-8", errors="ignore").strip()

        img_names = sorted(
            n for n in names
            if os.path.splitext(n)[1].lower() in IMAGE_EXTS
            and os.path.basename(n) in keep_set
            and "__MACOSX" not in n
        )
        for n in img_names:
            bn = os.path.basename(n)
            stem = os.path.splitext(bn)[0]
            kept_entries.append((bn, zin.read(n), txt_map.get(stem, "")))

    if not kept_entries:
        raise ValueError("未匹配到可保留的图片文件")

    folder = zp.parent
    ds_dir = folder / "dataset"
    if ds_dir.is_dir():
        for old_f in list(ds_dir.iterdir()):
            if old_f.is_file() and (old_f.suffix.lower() in IMAGE_EXTS or old_f.suffix.lower() == ".txt"):
                old_f.unlink(missing_ok=True)
    else:
        ds_dir.mkdir(parents=True, exist_ok=True)

    tmp_zip = zp.with_suffix(".repack.tmp")
    eff_trig = trigger_word.strip()
    with zipfile.ZipFile(tmp_zip, "w", zipfile.ZIP_DEFLATED) as zout:
        for idx, (orig_bn, raw_img, cap_txt) in enumerate(kept_entries, start=1):
            stem = f"{idx:03d}"
            ext = os.path.splitext(orig_bn)[1].lower() or ".jpg"
            new_fn = f"{stem}{ext}"
            meta = manifest_map.get(orig_bn) or {}
            if not eff_trig and meta.get("trigger_word"):
                eff_trig = meta["trigger_word"]
            cap_final = rewrite_trigger(cap_txt, eff_trig) if eff_trig else cap_txt
            (ds_dir / new_fn).write_bytes(raw_img)
            (ds_dir / f"{stem}.txt").write_text(cap_final, encoding="utf-8")
            zout.writestr(f"dataset/{new_fn}", raw_img)
            zout.writestr(f"dataset/{stem}.txt", cap_final.encode("utf-8"))
            manifest_rows.append(
                f"{new_fn},{meta.get('width', '')},{meta.get('height', '')},{meta.get('source_domain', 'curated')},{eff_trig}"
            )
        manifest_csv = "\n".join(manifest_rows) + "\n"
        (folder / "dataset_manifest.csv").write_text(manifest_csv, encoding="utf-8")
        zout.writestr("dataset_manifest.csv", manifest_csv.encode("utf-8"))
        if readme_bytes:
            zout.writestr("README.md", readme_bytes)

    tmp_zip.replace(zp)
    scanned_session = scan_source(str(zp))
    return {
        "ok": True,
        "package": {
            "folder_path": str(folder),
            "folder_name": folder.name,
            "zip_path": str(zp),
            "zip_filename": zp.name,
            "size_mb": round(zp.stat().st_size / (1024 * 1024), 2),
            "count": len(kept_entries),
            "trigger_word": eff_trig or scanned_session.get("trigger_word", ""),
            "style_goal": style_goal,
            "dataset_title": dataset_title or folder.name,
            "session": scanned_session,
        },
    }


def handle_explore_chat(
    message: str,
    direction_id: str = "brand_design",
    target_count: int = 18,
    history: Optional[List[Dict[str, Any]]] = None,
    brain_cfg: Optional[Dict[str, Any]] = None,
    lang: str = "zh-CN",
    emit: Optional[Callable[[str, Dict[str, Any]], None]] = None,
    task_id: Optional[str] = None,
    direction_meta: Optional[Dict[str, Any]] = None,
    save_root: Optional[str] = None,
) -> Dict[str, Any]:
    """处理「00 方向探索」对话：用所选模型做方向咨询，或自动全网检索无水印参考图并在新建文件夹生成 .zip 数据集（支持 SSE 与取消）。"""
    def _emit(ev: str, payload: Dict[str, Any]) -> None:
        if emit:
            try:
                emit(ev, payload)
            except Exception:
                pass

    if is_task_cancelled(task_id):
        raise TaskCancelledError("任务已取消")

    t0 = time.time()
    cfg = brain_cfg or load_brain_cfg()
    provider = (cfg.get("provider") or "builtin").strip()
    model_id = (cfg.get("model") or "").strip()
    provider_label = (cfg.get("label") or provider).strip()
    brain_display = f"{provider_label} · {model_id}" if (model_id and model_id not in provider_label) else provider_label

    machine = get_local_machine_info()
    hw_title = machine.get("display_title") or f"{machine.get('chip', 'Local')} · {machine.get('ram_gb', 16)}GB"
    target_save_root = get_explore_save_root(save_root)
    target_save_display = format_display_path(target_save_root)
    fallback_plan = _infer_custom_direction_fallback(message, direction_id, machine, direction_meta=direction_meta)

    _emit("phase", {
        "phase": "plan",
        "orb": "weaving",
        "text": f"正在调用 {brain_display} 结合 {hw_title} 规划训练方向与开源基座…",
    })

    # 判断用户意图：纯问方向 vs 搜索整理并打包 .zip
    collect_re = re.compile(
        r"(搜集|搜索|收集|找图|找一些|找点|寻找|整理|打包|压缩包|zip|新建文件夹|下载|抓图|生成数据集|准备素材|训练资料|训练素材|collect|search|gather|build dataset|pack|download)",
        re.I,
    )
    pure_question_re = re.compile(
        r"(什么方向|推荐几个|有哪些方向|不知道练什么|不知道训练什么|选哪个基座|有什么区别|怎么选|what direction|which base model|recommend directions)",
        re.I,
    )
    default_intent = "advise" if (pure_question_re.search(message) and not collect_re.search(message)) else "collect"

    lang_names = {
        "zh-CN": "简体中文",
        "zh-TW": "繁體中文",
        "en": "English",
        "es": "Español",
        "ja": "日本語",
        "ko": "한국어",
    }
    reply_lang = lang_names.get(lang, "简体中文")

    hist_lines = []
    for turn in (history or [])[-4:]:
        if isinstance(turn, dict) and turn.get("content"):
            role_tag = "用户" if turn.get("role") == "user" else "助手"
            hist_lines.append(f"{role_tag}: {str(turn['content'])[:220]}")
    hist_block = "\n".join(hist_lines) if hist_lines else "（首次提问）"

    llm_plan: Optional[Dict[str, Any]] = None
    used_llm = False
    if provider != "builtin":
        prompt = (
            f"你是 LoomTrain 可视化模型训练台的资深 AI 视觉数据集策展与开源基座架构师。\n"
            f"用户本机硬件档案：{hw_title}（芯片: {machine.get('chip')}, 内存: {machine.get('ram_gb')}GB, GPU: {machine.get('gpu_name')}, VRAM: {machine.get('vram_gb')}GB）。\n"
            f"当前点选的方向预设：{fallback_plan['dataset_title']}（默认推荐基座：{fallback_plan['recommended_base_repo']}）。\n"
            f"新建文件夹固定保存根目录：{target_save_display}（完整路径：{target_save_root}，系统会自动在其下按「数据集名_时间戳」新建子文件夹并生成 .zip）。\n"
            f"最近对话上下文：\n{hist_block}\n\n"
            f"用户本轮输入：{message}\n"
            f"目标搜集图片张数：{target_count} 张。\n\n"
            f"请判断用户意图并输出严格 JSON（不要 markdown 代码块，所有面向用户的自然语言字段必须使用 {reply_lang}）：\n"
            f"{{\n"
            f'  "intent": "collect" 或 "advise"（只要用户想找训练资料/搜集图片/打包zip/或者直接输入了一个具体视觉风格主题，一律设为 "collect"；仅当用户明确只询问方向建议且暂不搜集时设为 "advise"）,\n'
            f'  "reply": "给用户的精炼专业回答（2~4句话：点明该训练方向的视觉核心特征、为什么推荐该开源基座、以及结合用户 {hw_title} 硬件的云端训练与本地部署建议）",\n'
            f'  "dataset_title": "简短干净的数据集文件夹名称（4~16字，用目标语言）",\n'
            f'  "trigger_word": "trgr_开头的英文小写下划线唯一触发词，如 trgr_minimal_poster",\n'
            f'  "style_goal": "可直接填入清洗台的视觉风格目标描述（1句话）",\n'
            f'  "recommended_base_repo": "最匹配的 Hugging Face 开源基座仓库 owner/repo（如 Qwen/Qwen-Image、black-forest-labs/FLUX.1-dev、black-forest-labs/FLUX.1-schnell、Kwai-Kolors/Kolors、cagliostrolab/animagine-xl-3.1、stabilityai/stable-diffusion-xl-base-1.0）",\n'
            f'  "recommended_base_reason": "一句话说明为什么该开源基座适合此方向及本机硬件",\n'
            f'  "search_queries": ["3到4组用于检索高清无水印公开设计/艺术/摄影图库的精准英文关键词，每组3~5个英文单词"],\n'
            f'  "caption_prefix": "用于写入每张训练图 .txt 标注的英文视觉风格后缀词（10~18个英文词）",\n'
            f'  "thoughts": ["3条简短的推理与检索规划步骤（使用 {reply_lang}）"],\n'
            f'  "follow_ups": ["2到3条用户下一步可按 Tab 或点击继续执行的简短建议指令（使用 {reply_lang}）"]\n'
            f"}}"
        )
        llm_res = invoke_brain_json(prompt, brain_cfg=cfg, timeout=34, task_id=task_id)
        if isinstance(llm_res, dict) and (llm_res.get("reply") or llm_res.get("search_queries")):
            llm_plan = llm_res
            used_llm = True

    intent = str((llm_plan or {}).get("intent") or default_intent).strip().lower()
    if collect_re.search(message):
        intent = "collect"
    if intent not in ("collect", "advise"):
        intent = "collect"

    dataset_title = str((llm_plan or {}).get("dataset_title") or fallback_plan["dataset_title"]).strip() or fallback_plan["dataset_title"]
    raw_trig = str((llm_plan or {}).get("trigger_word") or fallback_plan["trigger_word"]).strip()
    trigger_word = raw_trig if re.match(r"^trgr_[a-z0-9_]{2,28}$", raw_trig) else slugify_trigger(raw_trig or dataset_title)
    style_goal = str((llm_plan or {}).get("style_goal") or fallback_plan["style_goal"]).strip()
    rec_repo = normalize_hf_repo_id(str((llm_plan or {}).get("recommended_base_repo") or fallback_plan["recommended_base_repo"])) or fallback_plan["recommended_base_repo"]
    rec_model_meta = infer_hf_model_meta(rec_repo)

    raw_queries = (llm_plan or {}).get("search_queries")
    search_queries = [str(q).strip() for q in raw_queries if str(q).strip()] if isinstance(raw_queries, list) else []
    if not search_queries:
        search_queries = fallback_plan["search_queries"]

    caption_prefix = str((llm_plan or {}).get("caption_prefix") or fallback_plan["caption_prefix"]).strip()

    raw_thoughts = (llm_plan or {}).get("thoughts")
    thoughts: List[str] = [str(x).strip() for x in raw_thoughts if str(x).strip()][:4] if isinstance(raw_thoughts, list) else []
    if not thoughts:
        thoughts = [
            f"结合本机硬件（{hw_title}）与训练主题「{dataset_title}」，匹配开源基座 {rec_repo}",
            f"生成多源英文视觉检索词：{', '.join(search_queries[:3])}",
        ]

    reply_text = str((llm_plan or {}).get("reply") or "").strip()
    rec_reason = str((llm_plan or {}).get("recommended_base_reason") or "").strip()
    if not rec_reason:
        rec_reason = f"{rec_model_meta['name']} 在「{dataset_title}」方向表现稳定，结合 {hw_title} 可云端快训并按需本地离线或云端部署。"

    pack_info: Optional[Dict[str, Any]] = None
    if intent == "collect":
        pack_info = _collect_and_pack_dataset(
            dataset_title=dataset_title,
            trigger_word=trigger_word,
            style_goal=style_goal,
            caption_prefix=caption_prefix,
            search_queries=search_queries,
            target_count=target_count,
            recommended_base_repo=rec_repo,
            emit=emit,
            task_id=task_id,
            save_root=target_save_root,
        )
        thoughts.append(
            f"已并发检索 {pack_info['candidates_scanned']} 张公开候选图，经分辨率与 dHash 感知去重保留 {pack_info['count']} 张高清图"
        )
        thoughts.append(
            f"已写入独立触发词 {trigger_word} 配对标注，并存入规定路径 {target_save_display}/{pack_info['folder_name']}/{pack_info['zip_filename']}"
        )
        if not reply_text:
            reply_text = (
                f"已为你围绕「{dataset_title}」规划好训练方案，并自动搜集整理出 {pack_info['count']} 张高清无水印参考图（每张均已配齐以 `{trigger_word}` 开头的 `.txt` 训练标注）。\n"
                f"基于你的本机硬件（{hw_title}），推荐搭配开源基座 `{rec_repo}`：文件已完整打包为 `.zip` 存入 `{target_save_display}/{pack_info['folder_name']}`，你可以直接点击下方「载入到 01 清洗」做视觉质检，同时一键锁定推荐基座。"
            )
    else:
        if not reply_text:
            reply_text = (
                f"结合你的本机设备（{hw_title}），如果你偏好设计视觉类个人模型，非常推荐从「品牌海报版式（Qwen-Image）」、「UI 液态玻璃与 3D 图标（FLUX.1-schnell）」或「商业产品工业包装（FLUX.1-dev / SDXL）」切入。\n"
                f"只需点选上方任一方向卡片（或直接告诉我你喜欢的具体细分风格），按 Tab 采纳提示词发送，我就会自动为你搜索高清参考图并整理成 `.zip` 存进 `{target_save_display}` 下的新建文件夹。"
            )

    raw_followups = (llm_plan or {}).get("follow_ups")
    follow_ups = [str(x).strip() for x in raw_followups if str(x).strip()][:3] if isinstance(raw_followups, list) else []
    if not follow_ups:
        if intent == "advise":
            follow_ups = [
                f"帮我搜集 {target_count} 张高清「{dataset_title}」无水印参考图并打包成 .zip 存入新建文件夹",
                f"帮我搜集 {target_count} 张「极简香水与礼盒工业包装设计」训练图集打包为 .zip",
                f"帮我搜集 {target_count} 张「东方非遗花灯与丝绸光影设计」训练素材打包为 .zip",
            ]
        else:
            follow_ups = [
                f"再帮我搜集 {target_count} 张更偏「极简光影与材质特写」的 {dataset_title} 参考图打包成新 .zip",
                "为什么这个方向推荐该开源基座？在我的电脑上怎么用最流畅？",
            ]

    elapsed_s = round(time.time() - t0, 1)
    return {
        "ok": True,
        "intent": intent,
        "used_llm": used_llm,
        "analyzed_by": brain_display if used_llm else f"LoomTrain 内置策展引擎（当前接入：{brain_display}）" if provider != "builtin" else "LoomTrain 内置策展引擎",
        "reply": reply_text,
        "dataset_title": dataset_title,
        "trigger_word": trigger_word,
        "style_goal": style_goal,
        "recommended_base": rec_model_meta,
        "recommended_base_reason": rec_reason,
        "search_queries": search_queries,
        "thoughts": thoughts,
        "follow_ups": follow_ups,
        "package": pack_info,
        "elapsed_s": elapsed_s,
    }


# ==================== 训后一键交付与出图向导（Post-Train Launchpad & Model Vault） ====================

POSTTRAIN_SAFE_URL_HOSTS = {
    "www.modelscope.cn", "modelscope.cn",
    "colab.research.google.com",
    "www.kaggle.com", "kaggle.com",
    "www.autodl.com", "autodl.com",
    "www.runpod.io", "runpod.io",
    "huggingface.co", "hf-mirror.com",
    "www.liblib.art", "liblib.art",
    "www.shakker.ai", "shakker.ai",
    "civitai.com", "www.civitai.com",
    "replicate.com", "www.replicate.com",
    "drawthings.ai", "www.comfy.org", "comfy.org", "github.com",
    "ollama.com", "www.ollama.com",
    "lmstudio.ai", "www.lmstudio.ai",
    "pinokio.computer", "www.pinokio.computer",
    "www.blender.org", "blender.org",
    "www.invoke.ai", "invoke.ai",
    "diffusionbee.com", "www.diffusionbee.com",
    "jan.ai", "www.jan.ai",
    "anythingllm.com", "www.anythingllm.com",
}


def _safe_model_slug(name: str) -> str:
    raw = re.sub(r"[^a-zA-Z0-9_\-\u4e00-\u9fff]+", "_", str(name or "").strip()).strip("_")
    return raw[:64] if raw else "custom_lora_v1"


def _find_mac_app(app_names: List[str]) -> str:
    if platform.system() != "Darwin":
        return ""
    home = Path.home()
    for name in app_names:
        for base in (Path("/Applications"), home / "Applications"):
            cand = base / name
            if cand.exists():
                return str(cand)
    return ""


def _find_win_app(rel_paths: List[str], glob_patterns: Optional[List[str]] = None) -> str:
    if platform.system() != "Windows":
        return ""
    home = Path.home()
    roots = [
        Path(os.environ.get("LOCALAPPDATA", str(home / "AppData" / "Local"))),
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")),
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")),
        home,
    ]
    for rel in rel_paths:
        p_direct = Path(rel)
        if p_direct.is_absolute() and p_direct.exists():
            return str(p_direct)
        for r in roots:
            cand = r / rel
            if cand.exists():
                return str(cand)
    for pat in (glob_patterns or []):
        for r in roots:
            try:
                matches = sorted(r.glob(pat), reverse=True)
                if matches:
                    return str(matches[0])
            except Exception:
                continue
    return ""


def detect_local_inference_apps() -> Dict[str, Any]:
    """自动探测本机已安装的全模态本地桌面端（macOS / Windows / Linux：ComfyUI 桌面端 / Draw Things / Forge / InvokeAI / DiffusionBee / Ollama / LM Studio / Jan / Blender / Pinokio）。"""
    home = Path.home()
    is_win = platform.system() == "Windows"

    # 1. ComfyUI Desktop & 源码/便携目录（支持生图 / 视频 / 3D / 音频多模态节点）
    comfy_app_path = (
        _find_win_app([
            r"Programs\@comfyorgcomfyui-electron\ComfyUI.exe",
            r"Programs\ComfyUI\ComfyUI.exe",
            r"ComfyUI\ComfyUI.exe",
        ])
        if is_win else _find_mac_app(["ComfyUI.app"])
    )
    comfy_candidates = [
        home / "Documents" / "ComfyUI",
        home / "ComfyUI",
        home / "Desktop" / "ComfyUI",
        home / "Applications" / "ComfyUI",
        home / "Library" / "Application Support" / "ComfyUI",
    ]
    if is_win:
        comfy_candidates.extend([
            Path(r"C:\ComfyUI"),
            Path(r"D:\ComfyUI"),
            Path(r"C:\ComfyUI_windows_portable\ComfyUI"),
            Path(r"D:\ComfyUI_windows_portable\ComfyUI"),
            Path(os.environ.get("APPDATA", str(home / "AppData" / "Roaming"))) / "ComfyUI",
        ])
    comfy_root: Optional[Path] = None
    comfy_loras: Optional[Path] = None
    comfy_workflows: Optional[Path] = None
    for c in comfy_candidates:
        if (c / "models" / "loras").is_dir():
            comfy_root = c
            comfy_loras = c / "models" / "loras"
            wf = c / "user" / "default" / "workflows"
            if wf.is_dir():
                comfy_workflows = wf
            break

    # 2. Draw Things (macOS Metal 原生生图/视频)
    dt_path = "" if is_win else _find_mac_app(["Draw Things.app"])

    # 3. WebUI Forge / A1111
    forge_candidates = [
        home / "stable-diffusion-webui-forge",
        home / "Documents" / "stable-diffusion-webui-forge",
        home / "sd-webui-forge",
        home / "stable-diffusion-webui",
    ]
    if is_win:
        forge_candidates.extend([
            Path(r"C:\stable-diffusion-webui-forge"),
            Path(r"D:\stable-diffusion-webui-forge"),
            Path(r"C:\webui_forge_cu121_torch231\webui"),
            Path(r"D:\webui_forge_cu121_torch231\webui"),
            home / "webui_forge_cu121_torch231" / "webui",
        ])
    forge_loras: Optional[Path] = None
    for fc in forge_candidates:
        if (fc / "models" / "Lora").is_dir():
            forge_loras = fc / "models" / "Lora"
            break

    # 4. InvokeAI / DiffusionBee
    invoke_path = (
        _find_win_app([r"Programs\Invoke\Invoke.exe", r"Programs\InvokeAI\InvokeAI.exe"])
        if is_win else _find_mac_app(["Invoke.app", "InvokeAI.app"])
    )
    invoke_dir = next((p for p in (home / "invokeai", home / "Documents" / "InvokeAI", Path(r"C:\invokeai")) if p.is_dir()), None)
    dbee_path = "" if is_win else _find_mac_app(["DiffusionBee.app"])

    # 5. Ollama / LM Studio / Jan (LLM & VLM 本地桌面引擎)
    ollama_app = (
        _find_win_app([r"Programs\Ollama\ollama app.exe", r"Programs\Ollama\ollama.exe"])
        if is_win else _find_mac_app(["Ollama.app"])
    )
    ollama_bin = find_cli_binary(["ollama"]) or ""
    lmstudio_app = (
        _find_win_app([r"LM-Studio\LM Studio.exe", r"Programs\LM Studio\LM Studio.exe"])
        if is_win else _find_mac_app(["LM Studio.app"])
    )
    jan_app = (
        _find_win_app([r"Programs\Jan\Jan.exe", r"Programs\jan\Jan.exe"])
        if is_win else _find_mac_app(["Jan.app"])
    )

    # 6. Blender (3D 本地资产编辑与渲染) & Pinokio (全模态一键本地启动器：视频/音频/3D/图像)
    blender_app = (
        _find_win_app([], [r"Blender Foundation\Blender *\blender.exe"])
        if is_win else _find_mac_app(["Blender.app"])
    )
    pinokio_app = (
        _find_win_app([r"Programs\pinokio\Pinokio.exe", r"Programs\Pinokio\Pinokio.exe"])
        if is_win else _find_mac_app(["Pinokio.app"])
    )
    pinokio_dir = next((p for p in (home / "pinokio", Path(r"C:\pinokio"), Path(r"D:\pinokio")) if p.is_dir()), None)

    return {
        "comfyui": {
            "installed": bool(comfy_loras or comfy_app_path),
            "app_installed": bool(comfy_app_path),
            "app_path": comfy_app_path,
            "root": str(comfy_root) if comfy_root else "",
            "loras_dir": str(comfy_loras) if comfy_loras else "",
            "loras_display": format_display_path(comfy_loras) if comfy_loras else "",
            "workflows_dir": str(comfy_workflows) if comfy_workflows else "",
            "label": "本地 ComfyUI 桌面端",
            "download_url": "https://www.comfy.org/download",
            "modalities": ["image", "video", "3d", "audio"],
        },
        "draw_things": {
            "installed": bool(dt_path),
            "app_path": dt_path,
            "label": "本地 Draw Things",
            "download_url": "https://drawthings.ai/",
            "modalities": ["image", "video"],
        },
        "forge": {
            "installed": bool(forge_loras),
            "app_path": "",
            "loras_dir": str(forge_loras) if forge_loras else "",
            "loras_display": format_display_path(forge_loras) if forge_loras else "",
            "label": "本地 WebUI Forge",
            "download_url": "https://github.com/lllyasviel/stable-diffusion-webui-forge",
            "modalities": ["image"],
        },
        "invokeai": {
            "installed": bool(invoke_path or invoke_dir),
            "app_path": invoke_path,
            "root": str(invoke_dir) if invoke_dir else "",
            "label": "本地 InvokeAI",
            "download_url": "https://www.invoke.ai/downloads",
            "modalities": ["image"],
        },
        "diffusionbee": {
            "installed": bool(dbee_path),
            "app_path": dbee_path,
            "label": "本地 DiffusionBee",
            "download_url": "https://diffusionbee.com/",
            "modalities": ["image"],
        },
        "ollama": {
            "installed": bool(ollama_app or ollama_bin),
            "app_path": ollama_app,
            "bin_path": ollama_bin,
            "label": "本地 Ollama",
            "download_url": "https://ollama.com/download",
            "modalities": ["llm"],
        },
        "lmstudio": {
            "installed": bool(lmstudio_app),
            "app_path": lmstudio_app,
            "label": "本地 LM Studio",
            "download_url": "https://lmstudio.ai/",
            "modalities": ["llm"],
        },
        "jan": {
            "installed": bool(jan_app),
            "app_path": jan_app,
            "label": "本地 Jan AI",
            "download_url": "https://jan.ai/",
            "modalities": ["llm"],
        },
        "blender": {
            "installed": bool(blender_app),
            "app_path": blender_app,
            "label": "本地 Blender 3D",
            "download_url": "https://www.blender.org/download/",
            "modalities": ["3d"],
        },
        "pinokio": {
            "installed": bool(pinokio_app or pinokio_dir),
            "app_path": pinokio_app,
            "root": str(pinokio_dir) if pinokio_dir else "",
            "label": "本地 Pinokio",
            "download_url": "https://pinokio.computer/",
            "modalities": ["video", "audio", "3d", "image", "llm"],
        },
    }


def detect_model_modality(ctx: Optional[Dict[str, Any]] = None) -> str:
    """根据当前基座架构、HF 仓库名、目标描述自动识别模型模态：image / video / 3d / llm / audio。"""
    c = ctx or {}
    arch = str(c.get("base_model_arch") or "").strip().lower()
    repo = str(c.get("base_model_repo") or "").strip().lower()
    name = str(c.get("base_model_name") or "").strip().lower()
    goal = str(c.get("goal") or "").strip().lower()
    ds = str(c.get("dataset_name") or "").strip().lower()
    blob = " ".join([arch, repo, name, goal, ds])

    if arch == "video" or any(k in blob for k in ("wan2", "wan-", "hunyuanvideo", "cogvideo", "ltx-video", "mochi", "text-to-video", "image-to-video", "animatediff", "svd", "视频动效", "视频生成")):
        return "video"
    if arch == "3d" or any(k in blob for k in ("triposr", "trellis", "hunyuan3d", "instantmesh", "shap-e", "zero123", "3d资产", "3d 资产", "3d建模", "mesh", "gaussian")):
        return "3d"
    if arch == "audio" or any(k in blob for k in ("fish-speech", "f5-tts", "cosyvoice", "whisper", "musicgen", "audioldm", "bark", "rvc", "audiocraft", "text-to-speech", "text-to-audio", "语音", "音频", "配音", "音乐生成")):
        return "audio"
    is_qwen_img = "qwen-image" in blob or "qwen_image" in blob
    if arch in ("llm", "vlm") or (not is_qwen_img and any(k in blob for k in ("llama", "qwen2", "qwen3", "deepseek", "gemma", "mistral", "phi-3", "phi-4", "smollm", "minicpm", "internvl", "chatglm", "text-generation", "gguf", "对话模型", "大语言"))):
        return "llm"
    return "image"


def build_local_runtimes_matrix(local_apps: Dict[str, Any], machine: Optional[Dict[str, Any]] = None) -> Dict[str, List[Dict[str, Any]]]:
    """为 5 大模态（生图 / 视频 / 3D / 大语言 / 音频）生成带自动探测状态的一键本地/云端运行软件列表。"""
    mach = machine if isinstance(machine, dict) and machine.get("profile_id") else get_local_machine_info()
    pid = str(mach.get("profile_id") or "apple_16g")
    is_apple = bool(mach.get("is_apple_silicon")) or pid.startswith("apple")
    ram_gb = int(mach.get("ram_gb") or 16)

    def _entry(app_id: str, title_key: str, default_tag_key: str, tip_key: str, cloud_url: str = "") -> Dict[str, Any]:
        info = local_apps.get(app_id) or {}
        installed = bool(info.get("installed"))
        return {
            "id": app_id,
            "title_key": title_key,
            "installed": installed,
            "tag_key": "rtInstalled" if installed else default_tag_key,
            "tag_kind": "ok" if installed else ("accent" if app_id in ("comfyui", "cloud_comfyui", "ollama", "lmstudio") else "ok"),
            "tip_key": tip_key,
            "download_url": cloud_url or info.get("download_url", ""),
            "loras_display": info.get("loras_display", ""),
            "is_cloud": app_id == "cloud_comfyui",
        }

    # 1. 生图 / 图像编辑（明确纳入「本地 ComfyUI 桌面端」+ Draw Things / Forge / InvokeAI + 云端 ComfyUI）
    img_list = [
        _entry("comfyui", "rtComfyDesktop", "rtLocalDesktop", "tipComfyDesktop"),
        _entry("draw_things", "rtDrawThings", "rtAppleMetal", "tipDrawThings") if is_apple else _entry("forge", "rtForge", "rtLocalWebui", "tipForge"),
        _entry("invokeai", "rtInvokeAI", "rtLocalStudio", "tipInvokeAI") if local_apps.get("invokeai", {}).get("installed") or not is_apple else _entry("diffusionbee", "rtDiffusionBee", "rtZeroSetupMac", "tipDiffusionBee"),
        _entry("cloud_comfyui", "rtCloudComfy", "rtCloudFlagship", "tipCloudComfy", "https://www.modelscope.cn/my/mynotebook"),
    ]
    if is_apple and ram_gb <= 16 and not local_apps.get("comfyui", {}).get("installed"):
        # 16G 以下 Mac 依然把本地 ComfyUI 桌面端排在前两位，同时保留云端 ComfyUI 供重负载
        pass

    # 2. 视频动效（本地 ComfyUI 桌面端 + Pinokio Wan2GP + Draw Things + 云端 ComfyUI）
    vid_list = [
        _entry("comfyui", "rtComfyDesktop", "rtLocalDesktop", "tipComfyVideo"),
        _entry("pinokio", "rtPinokio", "rtOneClickVideo", "tipPinokioVideo"),
        _entry("draw_things", "rtDrawThings", "rtAppleMetal", "tipDrawThings") if is_apple else _entry("forge", "rtForge", "rtLocalWebui", "tipForge"),
        _entry("cloud_comfyui", "rtCloudComfy", "rtCloudFlagship", "tipCloudVideo", "https://www.modelscope.cn/my/mynotebook"),
    ]

    # 3. 3D 资产（本地 ComfyUI 桌面端 + Blender + Pinokio + 云端 ComfyUI）
    d3_list = [
        _entry("comfyui", "rtComfyDesktop", "rtComfy3D", "tipComfy3D"),
        _entry("blender", "rtBlender", "rt3DEditor", "tipBlender"),
        _entry("pinokio", "rtPinokio", "rtOneClick3D", "tipPinokio3D"),
        _entry("cloud_comfyui", "rtCloudComfy", "rtCloudFlagship", "tipCloudComfy", "https://www.modelscope.cn/my/mynotebook"),
    ]

    # 4. 大语言 / 多模态模型（Ollama + LM Studio + Jan AI + Pinokio）
    llm_list = [
        _entry("ollama", "rtOllama", "rtLocalEngine", "tipOllama"),
        _entry("lmstudio", "rtLMStudio", "rtLocalDesktop", "tipLMStudio"),
        _entry("jan", "rtJan", "rtOfflineChat", "tipJan"),
        _entry("pinokio", "rtPinokio", "rtUniversalApp", "tipPinokioAll"),
    ]

    # 5. 语音 / 音频 / 音乐（本地 ComfyUI 桌面端 + Pinokio TTS/Music + Ollama/WebUI + 云端）
    aud_list = [
        _entry("comfyui", "rtComfyDesktop", "rtComfyAudio", "tipComfyAudio"),
        _entry("pinokio", "rtPinokio", "rtOneClickAudio", "tipPinokioAudio"),
        _entry("lmstudio", "rtLMStudio", "rtLocalDesktop", "tipLMStudio"),
        _entry("cloud_comfyui", "rtCloudComfy", "rtCloudFlagship", "tipCloudComfy", "https://www.modelscope.cn/my/mynotebook"),
    ]

    matrix = {"image": img_list, "video": vid_list, "3d": d3_list, "llm": llm_list, "audio": aud_list}
    # 本机已安装的本地客户端自动优先置顶（保持其余相对顺序）
    for mod, arr in matrix.items():
        arr.sort(key=lambda r: (0 if r["installed"] else (2 if r["is_cloud"] else 1)))
    return matrix


def get_arch_inference_profile(arch: str, repo_id: str = "") -> Dict[str, Any]:
    a = (arch or "").strip().lower()
    low_repo = (repo_id or "").lower()
    if a == "flux" or "flux" in low_repo or "flex.1" in low_repo:
        is_schnell = "schnell" in low_repo
        return {
            "arch": "flux",
            "arch_label": "FLUX",
            "sampler": "euler",
            "scheduler": "simple",
            "steps": 8 if is_schnell else 24,
            "cfg": 1.0 if is_schnell else 3.5,
            "width": 1024,
            "height": 1024,
            "lora_strength": 0.85,
            "negative_prompt": "",
            "unet_hint": "flux1-schnell-fp8.safetensors" if is_schnell else "flux1-dev-fp8.safetensors",
            "clip_l_hint": "clip_l.safetensors",
            "t5_hint": "t5xxl_fp8_e4m3fn.safetensors",
            "vae_hint": "ae.safetensors",
            "ckpt_hint": "flux1-dev-fp8.safetensors",
            "uses_negative": False,
        }
    if a == "sd3" or "sd3" in low_repo or "3.5" in low_repo:
        return {
            "arch": "sd3",
            "arch_label": "SD 3.5",
            "sampler": "dpmpp_2m",
            "scheduler": "sgm_uniform",
            "steps": 28,
            "cfg": 4.5,
            "width": 1024,
            "height": 1024,
            "lora_strength": 0.85,
            "negative_prompt": "blurry, watermark, lowres, messy typography, distorted geometry, jpeg artifacts",
            "ckpt_hint": "sd3.5_large.safetensors",
            "uses_negative": True,
        }
    if a in ("qwen_image", "dit", "kolors", "pixart"):
        return {
            "arch": a or "dit",
            "arch_label": "Qwen-Image" if a == "qwen_image" else ("Kolors" if a == "kolors" else "DiT"),
            "sampler": "euler",
            "scheduler": "simple",
            "steps": 28,
            "cfg": 4.0 if a != "kolors" else 6.0,
            "width": 1024,
            "height": 1024,
            "lora_strength": 0.85,
            "negative_prompt": "low quality, watermark, blurry, oversaturated, cluttered layout",
            "ckpt_hint": f"{_safe_model_slug(repo_id.split('/')[-1] if '/' in repo_id else 'dit_base')}.safetensors",
            "uses_negative": True,
        }
    if a == "sd15":
        return {
            "arch": "sd15",
            "arch_label": "SD 1.5",
            "sampler": "dpmpp_2m",
            "scheduler": "karras",
            "steps": 28,
            "cfg": 7.0,
            "width": 512,
            "height": 768,
            "lora_strength": 0.80,
            "negative_prompt": "lowres, bad anatomy, watermark, blurry, worst quality, low quality, jpeg artifacts",
            "ckpt_hint": "v1-5-pruned-emaonly.safetensors",
            "uses_negative": True,
        }
    # 默认 SDXL / 通用 Diffusers
    return {
        "arch": "sdxl",
        "arch_label": "SDXL",
        "sampler": "dpmpp_2m",
        "scheduler": "karras",
        "steps": 28,
        "cfg": 6.5,
        "width": 1024,
        "height": 1024,
        "lora_strength": 0.85,
        "negative_prompt": "lowres, watermark, blurry, oversharpened, cluttered background, jpeg artifacts",
        "ckpt_hint": "sd_xl_base_1.0.safetensors",
        "uses_negative": True,
    }


def build_prompt_recipes(ctx: Dict[str, Any], profile: Dict[str, Any], strength: Optional[float] = None) -> List[Dict[str, Any]]:
    trigger = str(ctx.get("trigger_word") or "trgr_custom").strip() or "trgr_custom"
    goal = str(ctx.get("goal") or "").strip()
    if not goal:
        goal = str(ctx.get("dataset_name") or "refined editorial visual design").replace("_", " ").strip()
    base_str = round(float(strength if strength is not None else profile.get("lora_strength", 0.85)), 2)
    neg = profile.get("negative_prompt", "")
    is_flux = profile.get("arch") == "flux"

    if is_flux:
        return [
            {
                "id": "hero",
                "title": "主力质感 · 标准出图",
                "tag": f"权重 {base_str}",
                "strength": base_str,
                "prompt": f"{trigger}, a high-craft studio editorial visual in the style of {goal}, balanced Swiss grid hierarchy, tactile surface materials, crisp natural lighting, ultra clean presentation, sharp focus",
                "negative": neg,
            },
            {
                "id": "product",
                "title": "商业应用 · 产品与包装",
                "tag": f"权重 {round(max(0.55, base_str - 0.10), 2)}",
                "strength": round(max(0.55, base_str - 0.10), 2),
                "prompt": f"{trigger}, luxury minimalist product packaging and flagship display inspired by {goal}, refined studio softbox lighting, subtle glass reflections, clean negative space, commercial photography",
                "negative": neg,
            },
            {
                "id": "poster",
                "title": "强风格锁定 · 主视觉海报",
                "tag": f"权重 {round(min(1.05, base_str + 0.10), 2)}",
                "strength": round(min(1.05, base_str + 0.10), 2),
                "prompt": f"{trigger}, museum-grade exhibition poster showcasing {goal}, bold geometric layout, refined color harmony, tactile fine paper grain, gallery studio lighting",
                "negative": neg,
            },
        ]

    return [
        {
            "id": "hero",
            "title": "主力质感 · 标准出图",
            "tag": f"权重 {base_str}",
            "strength": base_str,
            "prompt": f"{trigger}, {goal}, masterpiece, best quality, clean refined composition, crisp material detail, soft studio lighting, balanced color palette",
            "negative": neg,
        },
        {
            "id": "product",
            "title": "商业应用 · 跨题材混搭",
            "tag": f"权重 {round(max(0.55, base_str - 0.15), 2)}",
            "strength": round(max(0.55, base_str - 0.15), 2),
            "prompt": f"{trigger}, modern commercial product showcase inspired by {goal}, studio photography, refined textures, generous negative space, crisp focus",
            "negative": neg,
        },
        {
            "id": "poster",
            "title": "强风格锁定 · 视觉大片",
            "tag": f"权重 {round(min(1.05, base_str + 0.10), 2)}",
            "strength": round(min(1.05, base_str + 0.10), 2),
            "prompt": f"{trigger}, signature editorial poster art in the aesthetic of {goal}, high contrast composition, crisp geometry, gallery print finish",
            "negative": neg,
        },
    ]


def build_comfyui_workflow_dict(
    ctx: Dict[str, Any],
    lora_filename: str,
    strength: Optional[float] = None,
    prompt_text: Optional[str] = None,
    negative_text: Optional[str] = None,
    steps: Optional[int] = None,
    cfg: Optional[float] = None,
    sampler: Optional[str] = None,
) -> Dict[str, Any]:
    """生成真正可直接拖入 ComfyUI 运行的标准图谱 JSON（按 FLUX 与 SDXL/SD3/SD1.5 自动切换节点拓扑）。"""
    spec = resolve_base_model_spec(ctx)
    profile = get_arch_inference_profile(spec.get("arch", "sdxl"), spec.get("repo_id", ""))
    recipes = build_prompt_recipes(ctx, profile, strength=strength)
    use_prompt = (prompt_text or recipes[0]["prompt"]).strip()
    use_neg = (negative_text if negative_text is not None else profile.get("negative_prompt", "")).strip()
    use_strength = round(float(strength if strength is not None else profile["lora_strength"]), 2)
    use_steps = int(steps if steps is not None else profile["steps"])
    use_cfg = round(float(cfg if cfg is not None else profile["cfg"]), 2)
    use_sampler = (sampler or profile["sampler"]).strip()
    use_sched = profile["scheduler"]
    w, h = int(profile["width"]), int(profile["height"])
    lora_file = lora_filename if lora_filename.endswith(".safetensors") else f"{lora_filename}.safetensors"
    prefix = _safe_model_slug(Path(lora_file).stem)

    if profile["arch"] == "flux":
        return {
            "last_node_id": 11,
            "last_link_id": 12,
            "nodes": [
                {
                    "id": 1, "type": "UNETLoader", "pos": [40, 80], "size": [320, 82],
                    "flags": {}, "order": 0, "mode": 0,
                    "outputs": [{"name": "MODEL", "type": "MODEL", "links": [1], "slot_index": 0}],
                    "properties": {"Node name for S&R": "UNETLoader"},
                    "widgets_values": [profile["unet_hint"], "fp8_e4m3fn"],
                },
                {
                    "id": 2, "type": "DualCLIPLoader", "pos": [40, 210], "size": [320, 106],
                    "flags": {}, "order": 1, "mode": 0,
                    "outputs": [{"name": "CLIP", "type": "CLIP", "links": [2, 3], "slot_index": 0}],
                    "properties": {"Node name for S&R": "DualCLIPLoader"},
                    "widgets_values": [profile["clip_l_hint"], profile["t5_hint"], "flux"],
                },
                {
                    "id": 3, "type": "VAELoader", "pos": [40, 360], "size": [320, 58],
                    "flags": {}, "order": 2, "mode": 0,
                    "outputs": [{"name": "VAE", "type": "VAE", "links": [10], "slot_index": 0}],
                    "properties": {"Node name for S&R": "VAELoader"},
                    "widgets_values": [profile["vae_hint"]],
                },
                {
                    "id": 4, "type": "LoraLoaderModelOnly", "pos": [410, 80], "size": [320, 82],
                    "flags": {}, "order": 3, "mode": 0,
                    "inputs": [{"name": "model", "type": "MODEL", "link": 1}],
                    "outputs": [{"name": "MODEL", "type": "MODEL", "links": [4], "slot_index": 0}],
                    "properties": {"Node name for S&R": "LoraLoaderModelOnly"},
                    "widgets_values": [lora_file, use_strength],
                },
                {
                    "id": 5, "type": "CLIPTextEncode", "pos": [410, 210], "size": [380, 150],
                    "flags": {}, "order": 4, "mode": 0,
                    "inputs": [{"name": "clip", "type": "CLIP", "link": 2}],
                    "outputs": [{"name": "CONDITIONING", "type": "CONDITIONING", "links": [5], "slot_index": 0}],
                    "properties": {"Node name for S&R": "CLIPTextEncode"},
                    "widgets_values": [use_prompt],
                },
                {
                    "id": 6, "type": "FluxGuidance", "pos": [830, 210], "size": [220, 58],
                    "flags": {}, "order": 5, "mode": 0,
                    "inputs": [{"name": "conditioning", "type": "CONDITIONING", "link": 5}],
                    "outputs": [{"name": "CONDITIONING", "type": "CONDITIONING", "links": [6], "slot_index": 0}],
                    "properties": {"Node name for S&R": "FluxGuidance"},
                    "widgets_values": [use_cfg],
                },
                {
                    "id": 7, "type": "CLIPTextEncode", "pos": [410, 400], "size": [380, 90],
                    "flags": {}, "order": 6, "mode": 0,
                    "inputs": [{"name": "clip", "type": "CLIP", "link": 3}],
                    "outputs": [{"name": "CONDITIONING", "type": "CONDITIONING", "links": [7], "slot_index": 0}],
                    "properties": {"Node name for S&R": "CLIPTextEncode"},
                    "widgets_values": [""],
                },
                {
                    "id": 8, "type": "EmptySD3LatentImage", "pos": [830, 320], "size": [260, 106],
                    "flags": {}, "order": 7, "mode": 0,
                    "outputs": [{"name": "LATENT", "type": "LATENT", "links": [8], "slot_index": 0}],
                    "properties": {"Node name for S&R": "EmptySD3LatentImage"},
                    "widgets_values": [w, h, 1],
                },
                {
                    "id": 9, "type": "KSampler", "pos": [1130, 120], "size": [320, 262],
                    "flags": {}, "order": 8, "mode": 0,
                    "inputs": [
                        {"name": "model", "type": "MODEL", "link": 4},
                        {"name": "positive", "type": "CONDITIONING", "link": 6},
                        {"name": "negative", "type": "CONDITIONING", "link": 7},
                        {"name": "latent_image", "type": "LATENT", "link": 8},
                    ],
                    "outputs": [{"name": "LATENT", "type": "LATENT", "links": [9], "slot_index": 0}],
                    "properties": {"Node name for S&R": "KSampler"},
                    "widgets_values": [42, "randomize", use_steps, 1.0, use_sampler, use_sched, 1.0],
                },
                {
                    "id": 10, "type": "VAEDecode", "pos": [1490, 160], "size": [210, 46],
                    "flags": {}, "order": 9, "mode": 0,
                    "inputs": [
                        {"name": "samples", "type": "LATENT", "link": 9},
                        {"name": "vae", "type": "VAE", "link": 10},
                    ],
                    "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [11], "slot_index": 0}],
                    "properties": {"Node name for S&R": "VAEDecode"},
                },
                {
                    "id": 11, "type": "SaveImage", "pos": [1740, 120], "size": [320, 270],
                    "flags": {}, "order": 10, "mode": 0,
                    "inputs": [{"name": "images", "type": "IMAGE", "link": 11}],
                    "properties": {"Node name for S&R": "SaveImage"},
                    "widgets_values": [f"LoomTrain_{prefix}"],
                },
            ],
            "links": [
                [1, 1, 0, 4, 0, "MODEL"],
                [2, 2, 0, 5, 0, "CLIP"],
                [3, 2, 0, 7, 0, "CLIP"],
                [4, 4, 0, 9, 0, "MODEL"],
                [5, 5, 0, 6, 0, "CONDITIONING"],
                [6, 6, 0, 9, 1, "CONDITIONING"],
                [7, 7, 0, 9, 2, "CONDITIONING"],
                [8, 8, 0, 9, 3, "LATENT"],
                [9, 9, 0, 10, 0, "LATENT"],
                [10, 3, 0, 10, 1, "VAE"],
                [11, 10, 0, 11, 0, "IMAGE"],
            ],
            "groups": [],
            "config": {},
            "extra": {"generated_by": "LoomTrain", "base_model": spec.get("repo_id", ""), "trigger_word": ctx.get("trigger_word", "")},
            "version": 0.4,
        }

    # SDXL / SD3.5 / SD1.5 / 通用 Diffusers Checkpoint + LoraLoader 工作流
    return {
        "last_node_id": 8,
        "last_link_id": 10,
        "nodes": [
            {
                "id": 1, "type": "CheckpointLoaderSimple", "pos": [40, 120], "size": [320, 98],
                "flags": {}, "order": 0, "mode": 0,
                "outputs": [
                    {"name": "MODEL", "type": "MODEL", "links": [1], "slot_index": 0},
                    {"name": "CLIP", "type": "CLIP", "links": [2], "slot_index": 1},
                    {"name": "VAE", "type": "VAE", "links": [9], "slot_index": 2},
                ],
                "properties": {"Node name for S&R": "CheckpointLoaderSimple"},
                "widgets_values": [profile["ckpt_hint"]],
            },
            {
                "id": 2, "type": "LoraLoader", "pos": [410, 120], "size": [320, 126],
                "flags": {}, "order": 1, "mode": 0,
                "inputs": [
                    {"name": "model", "type": "MODEL", "link": 1},
                    {"name": "clip", "type": "CLIP", "link": 2},
                ],
                "outputs": [
                    {"name": "MODEL", "type": "MODEL", "links": [3], "slot_index": 0},
                    {"name": "CLIP", "type": "CLIP", "links": [4, 5], "slot_index": 1},
                ],
                "properties": {"Node name for S&R": "LoraLoader"},
                "widgets_values": [lora_file, use_strength, use_strength],
            },
            {
                "id": 3, "type": "CLIPTextEncode", "pos": [780, 80], "size": [380, 145],
                "flags": {}, "order": 2, "mode": 0,
                "inputs": [{"name": "clip", "type": "CLIP", "link": 4}],
                "outputs": [{"name": "CONDITIONING", "type": "CONDITIONING", "links": [6], "slot_index": 0}],
                "properties": {"Node name for S&R": "CLIPTextEncode"},
                "widgets_values": [use_prompt],
            },
            {
                "id": 4, "type": "CLIPTextEncode", "pos": [780, 260], "size": [380, 115],
                "flags": {}, "order": 3, "mode": 0,
                "inputs": [{"name": "clip", "type": "CLIP", "link": 5}],
                "outputs": [{"name": "CONDITIONING", "type": "CONDITIONING", "links": [7], "slot_index": 0}],
                "properties": {"Node name for S&R": "CLIPTextEncode"},
                "widgets_values": [use_neg],
            },
            {
                "id": 5, "type": "EmptyLatentImage", "pos": [780, 410], "size": [280, 106],
                "flags": {}, "order": 4, "mode": 0,
                "outputs": [{"name": "LATENT", "type": "LATENT", "links": [8], "slot_index": 0}],
                "properties": {"Node name for S&R": "EmptyLatentImage"},
                "widgets_values": [w, h, 1],
            },
            {
                "id": 6, "type": "KSampler", "pos": [1210, 120], "size": [320, 262],
                "flags": {}, "order": 5, "mode": 0,
                "inputs": [
                    {"name": "model", "type": "MODEL", "link": 3},
                    {"name": "positive", "type": "CONDITIONING", "link": 6},
                    {"name": "negative", "type": "CONDITIONING", "link": 7},
                    {"name": "latent_image", "type": "LATENT", "link": 8},
                ],
                "outputs": [{"name": "LATENT", "type": "LATENT", "links": [10], "slot_index": 0}],
                "properties": {"Node name for S&R": "KSampler"},
                "widgets_values": [42, "randomize", use_steps, use_cfg, use_sampler, use_sched, 1.0],
            },
            {
                "id": 7, "type": "VAEDecode", "pos": [1570, 160], "size": [210, 46],
                "flags": {}, "order": 6, "mode": 0,
                "inputs": [
                    {"name": "samples", "type": "LATENT", "link": 10},
                    {"name": "vae", "type": "VAE", "link": 9},
                ],
                "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [11], "slot_index": 0}],
                "properties": {"Node name for S&R": "VAEDecode"},
            },
            {
                "id": 8, "type": "SaveImage", "pos": [1820, 120], "size": [320, 270],
                "flags": {}, "order": 7, "mode": 0,
                "inputs": [{"name": "images", "type": "IMAGE", "link": 11}],
                "properties": {"Node name for S&R": "SaveImage"},
                "widgets_values": [f"LoomTrain_{prefix}"],
            },
        ],
        "links": [
            [1, 1, 0, 2, 0, "MODEL"],
            [2, 1, 1, 2, 1, "CLIP"],
            [3, 2, 0, 6, 0, "MODEL"],
            [4, 2, 1, 3, 0, "CLIP"],
            [5, 2, 1, 4, 0, "CLIP"],
            [6, 3, 0, 6, 1, "CONDITIONING"],
            [7, 4, 0, 6, 2, "CONDITIONING"],
            [8, 5, 0, 6, 3, "LATENT"],
            [9, 1, 2, 7, 1, "VAE"],
            [10, 6, 0, 7, 0, "LATENT"],
            [11, 7, 0, 8, 0, "IMAGE"],
        ],
        "groups": [],
        "config": {},
        "extra": {"generated_by": "LoomTrain", "base_model": spec.get("repo_id", ""), "trigger_word": ctx.get("trigger_word", "")},
        "version": 0.4,
    }


def build_model_card_markdown(ctx: Dict[str, Any], profile: Dict[str, Any], recipes: List[Dict[str, Any]], lora_filename: str) -> str:
    spec = resolve_base_model_spec(ctx)
    trigger = str(ctx.get("trigger_word") or "trgr_custom").strip()
    model_title = Path(lora_filename).stem
    prompt_lines = "\n".join(
        f"### {r['title']} (`{r['tag']}`)\n```text\n{r['prompt']}\n```\n"
        for r in recipes
    )
    return (
        "---\n"
        f"base_model: {spec.get('repo_id', 'black-forest-labs/FLUX.1-dev')}\n"
        f"instance_prompt: {trigger}\n"
        "tags:\n"
        "  - lora\n"
        "  - diffusers\n"
        "  - loomtrain\n"
        "---\n\n"
        f"# {model_title}\n\n"
        f"- **基座模型 (Base Model)**: `{spec.get('repo_id', '')}` ({profile['arch_label']})\n"
        f"- **独立触发词 (Trigger Word)**: `{trigger}`\n"
        f"- **推荐 LoRA 权重**: `{profile['lora_strength']}`（轻混搭 `0.65` · 主力 `{profile['lora_strength']}` · 强锁定 `1.0`）\n"
        f"- **推荐出图参数**: Steps `{profile['steps']}` · CFG/Guidance `{profile['cfg']}` · Sampler `{profile['sampler']}` / `{profile['scheduler']}` · `{profile['width']}×{profile['height']}`\n\n"
        "## 一键使用方式\n\n"
        "1. **ComfyUI**：将 `.safetensors` 放入 `ComfyUI/models/loras/`，直接把同目录的 `comfyui_workflow.json` 拖入画布即可出图。\n"
        "2. **Draw Things (Mac/iPad)**：在 LoRA 列表点击导入 `.safetensors`，勾选对应基座并填入触发词。\n"
        "3. **云端托管 (Liblib / Shakker / Civitai)**：上传 `.safetensors`，填入上方基座与触发词即可零部署在线生图。\n\n"
        "## 推荐提示词配方\n\n"
        f"{prompt_lines}"
    )


def build_cloud_preview_cmd(ctx: Dict[str, Any], profile: Dict[str, Any], recipes: List[Dict[str, Any]], primary_remote_lora: str) -> str:
    ws = ctx.get("workspace_root") or "/mnt/workspace/lora_work"
    ds_name = _safe_model_slug(ctx.get("dataset_name") or "custom_design")
    spec = resolve_base_model_spec(ctx)
    model_path = ctx.get("resolved_model_path") or f"{ws}/models/{spec['slug']}"
    p0 = recipes[0]["prompt"].replace('"', '\\"')
    p1 = recipes[1]["prompt"].replace('"', '\\"')
    steps = profile["steps"]
    cfg = profile["cfg"]
    w, h = profile["width"], profile["height"]
    py_code = (
        "import torch, os\n"
        "from diffusers import AutoPipelineForText2Image\n"
        f"out = '{ws}/output/{ds_name}_v1/final_previews'\n"
        "os.makedirs(out, exist_ok=True)\n"
        f"pipe = AutoPipelineForText2Image.from_pretrained('{model_path}', torch_dtype=torch.bfloat16)\n"
        "pipe.enable_model_cpu_offload()\n"
        f"pipe.load_lora_weights('{primary_remote_lora}')\n"
        f"prompts = [\"{p0}\", \"{p1}\"]\n"
        "for i, pr in enumerate(prompts, 1):\n"
        f"    img = pipe(pr, num_inference_steps={steps}, guidance_scale={cfg}, width={w}, height={h}).images[0]\n"
        "    img.save(f'{out}/verify_{i:02d}.png')\n"
        "print('PREVIEW_DONE:', out)\n"
    )
    return (
        f"python3 - << 'EOF'\n{py_code}EOF\n"
        f"tar -czf {ws}/output/{ds_name}_delivery.tar.gz -C {ws}/output/{ds_name}_v1 "
        f"$(basename {primary_remote_lora}) final_previews 2>/dev/null || ls -lh {primary_remote_lora}"
    )


def list_vault_models() -> List[Dict[str, Any]]:
    """扫描 ~/Documents/LoomTrain_Models 下的全部已归档自训模型与 recipe.json。"""
    MODELS_VAULT_DIR.mkdir(parents=True, exist_ok=True)
    items: List[Dict[str, Any]] = []
    seen_paths = set()

    # 1. 子目录归档模型（含 recipe.json 或 .safetensors）
    for sub in sorted(MODELS_VAULT_DIR.iterdir(), key=lambda x: -x.stat().st_mtime if x.exists() else 0):
        if sub.is_dir() and not sub.name.startswith("."):
            recipe_p = sub / "recipe.json"
            recipe: Dict[str, Any] = {}
            if recipe_p.is_file():
                try:
                    recipe = json.loads(recipe_p.read_text(encoding="utf-8"))
                except Exception:
                    recipe = {}
            sf_files = sorted(sub.glob("*.safetensors"), key=lambda x: -x.stat().st_mtime)
            wf_p = sub / "comfyui_workflow.json"
            kit_files = sorted(sub.glob("*_delivery_kit.zip"), key=lambda x: -x.stat().st_mtime)
            if not sf_files and not recipe and not wf_p.is_file():
                continue
            main_sf = sf_files[0] if sf_files else None
            mtime_src = main_sf or (recipe_p if recipe_p.is_file() else wf_p)
            size_mb = round(main_sf.stat().st_size / (1024 * 1024), 1) if main_sf else 0.0
            items.append({
                "id": sub.name,
                "name": recipe.get("model_name") or (main_sf.stem if main_sf else sub.name),
                "filename": main_sf.name if main_sf else recipe.get("lora_filename", f"{sub.name}.safetensors"),
                "has_weights": bool(main_sf),
                "lora_path": str(main_sf) if main_sf else "",
                "folder_path": str(sub),
                "folder_display": format_display_path(sub),
                "workflow_path": str(wf_p) if wf_p.is_file() else "",
                "kit_path": str(kit_files[0]) if kit_files else "",
                "size_mb": size_mb,
                "mtime": time.strftime("%Y-%m-%d %H:%M", time.localtime(mtime_src.stat().st_mtime)) if mtime_src and mtime_src.exists() else "",
                "base_model_repo": recipe.get("base_model_repo", ""),
                "base_model_name": recipe.get("base_model_name", ""),
                "base_model_arch": recipe.get("base_model_arch", "sdxl"),
                "base_model_arch_label": recipe.get("base_model_arch_label", "LoRA"),
                "trigger_word": recipe.get("trigger_word", ""),
                "goal": recipe.get("goal", ""),
                "lora_strength": recipe.get("lora_strength", 0.85),
            })
            seen_paths.add(str(sub.resolve()))

    # 2. 直接散落在根目录的 .safetensors
    for sf in sorted(MODELS_VAULT_DIR.glob("*.safetensors"), key=lambda x: -x.stat().st_mtime):
        if str(sf.resolve()) in seen_paths:
            continue
        items.append({
            "id": sf.stem,
            "name": sf.stem,
            "filename": sf.name,
            "has_weights": True,
            "lora_path": str(sf),
            "folder_path": str(sf.parent),
            "folder_display": format_display_path(sf.parent),
            "workflow_path": "",
            "kit_path": "",
            "size_mb": round(sf.stat().st_size / (1024 * 1024), 1),
            "mtime": time.strftime("%Y-%m-%d %H:%M", time.localtime(sf.stat().st_mtime)),
            "base_model_repo": "",
            "base_model_name": "",
            "base_model_arch": "flux" if "flux" in sf.stem.lower() else "sdxl",
            "base_model_arch_label": "FLUX" if "flux" in sf.stem.lower() else "LoRA",
            "trigger_word": "",
            "goal": "",
            "lora_strength": 0.85,
        })
    return items[:40]


def _write_model_vault_artifacts(
    model_slug: str,
    lora_filename: str,
    ctx: Dict[str, Any],
    strength: Optional[float] = None,
    prompt_text: Optional[str] = None,
    steps: Optional[int] = None,
    cfg: Optional[float] = None,
    sampler: Optional[str] = None,
) -> Dict[str, Any]:
    """在 ~/Documents/LoomTrain_Models/<model_slug>/ 下写入 comfyui_workflow.json + README.md + recipe.json。"""
    spec = resolve_base_model_spec(ctx)
    profile = get_arch_inference_profile(spec.get("arch", "sdxl"), spec.get("repo_id", ""))
    if strength is not None:
        profile["lora_strength"] = round(float(strength), 2)
    if steps is not None:
        profile["steps"] = int(steps)
    if cfg is not None:
        profile["cfg"] = round(float(cfg), 2)
    if sampler:
        profile["sampler"] = str(sampler).strip()

    recipes = build_prompt_recipes(ctx, profile, strength=profile["lora_strength"])
    wf_dict = build_comfyui_workflow_dict(
        ctx, lora_filename,
        strength=profile["lora_strength"],
        prompt_text=prompt_text,
        steps=profile["steps"],
        cfg=profile["cfg"],
        sampler=profile["sampler"],
    )
    readme_md = build_model_card_markdown(ctx, profile, recipes, lora_filename)

    folder = MODELS_VAULT_DIR / _safe_model_slug(model_slug)
    folder.mkdir(parents=True, exist_ok=True)
    wf_path = folder / "comfyui_workflow.json"
    readme_path = folder / "README.md"
    recipe_path = folder / "recipe.json"

    wf_json_str = json.dumps(wf_dict, ensure_ascii=False, indent=2)
    wf_path.write_text(wf_json_str, encoding="utf-8")
    readme_path.write_text(readme_md, encoding="utf-8")

    recipe_obj = {
        "model_name": model_slug,
        "lora_filename": lora_filename,
        "base_model_repo": spec.get("repo_id", ""),
        "base_model_name": spec.get("name", ""),
        "base_model_arch": profile["arch"],
        "base_model_arch_label": profile["arch_label"],
        "trigger_word": str(ctx.get("trigger_word") or "trgr_custom").strip(),
        "goal": str(ctx.get("goal") or "").strip(),
        "lora_strength": profile["lora_strength"],
        "steps": profile["steps"],
        "cfg": profile["cfg"],
        "sampler": profile["sampler"],
        "scheduler": profile["scheduler"],
        "recipes": recipes,
        "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    recipe_path.write_text(json.dumps(recipe_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "folder": folder,
        "workflow_path": wf_path,
        "readme_path": readme_path,
        "recipe_path": recipe_path,
        "workflow_json": wf_json_str,
        "workflow_dict": wf_dict,
        "readme_md": readme_md,
        "recipe": recipe_obj,
        "profile": profile,
        "recipes": recipes,
    }


def build_posttrain_plan(ctx: Dict[str, Any], machine: Optional[Dict[str, Any]] = None, lang: str = "zh-CN") -> Dict[str, Any]:
    """根据训练上下文 + 锁定硬件档案 + 本机已装客户端，生成全自动 1-Click 训后交付与出图方案。"""
    plat_id = str(ctx.get("platform") or "modelscope").strip()
    plat = PLATFORMS.get(plat_id, PLATFORMS["modelscope"])
    ws = str(ctx.get("workspace_root") or plat.get("workspace_root") or "/mnt/workspace/lora_work")
    ds_name = _safe_model_slug(ctx.get("dataset_name") or "custom_design")
    model_slug = f"{ds_name}_v1"
    spec = resolve_base_model_spec(ctx)
    profile = get_arch_inference_profile(spec.get("arch", "sdxl"), spec.get("repo_id", ""))
    recipes = build_prompt_recipes(ctx, profile)

    total_steps = max(300, int(ctx.get("total_steps") or 1800))
    cur_step = int(ctx.get("current_step") or 0)
    sweet_step = cur_step if cur_step >= 300 else max(300, int(round(total_steps * 0.67 / 300.0) * 300))
    sweet_step = min(total_steps, max(300, sweet_step))
    backup_step = max(300, sweet_step - 300) if sweet_step >= 600 else sweet_step

    primary_filename = f"{model_slug}_{sweet_step:09d}.safetensors"
    backup_filename = f"{model_slug}_{backup_step:09d}.safetensors"
    remote_dir = f"{ws}/output/{model_slug}"
    primary_remote = f"{remote_dir}/{primary_filename}"
    backup_remote = f"{remote_dir}/{backup_filename}"

    local_apps = detect_local_inference_apps()
    mach = machine if isinstance(machine, dict) and machine.get("profile_id") else get_local_machine_info()
    detected_modality = detect_model_modality(ctx)
    runtimes_by_modality = build_local_runtimes_matrix(local_apps, mach)
    pid = str(mach.get("profile_id") or "apple_16g")
    is_apple = bool(mach.get("is_apple_silicon")) or pid.startswith("apple")
    strong_local = pid in ("nvidia_24g", "nvidia_12g", "apple_32g_plus", "amd_rocm")

    # 硬件 × 基座智能排序出图通道
    channels = [
        {
            "id": "comfyui",
            "title": "ComfyUI 一键工作流",
            "badge": "本机已装" if local_apps["comfyui"]["installed"] else ("主力推荐" if strong_local else "画质最强"),
            "recommended": bool(local_apps["comfyui"]["installed"] or strong_local),
            "summary": f"自动生成已填好 {profile['arch_label']} 基座、触发词与权重 {profile['lora_strength']} 的 .json，拖入画布即出图。",
            "installed": local_apps["comfyui"]["installed"],
            "loras_display": local_apps["comfyui"]["loras_display"],
        },
        {
            "id": "cloud_verify",
            "title": "云端趁热 30 秒验货",
            "badge": "关机前必做",
            "recommended": not strong_local and not local_apps["draw_things"]["installed"],
            "summary": "趁云端 GPU 还没释放，1 行命令现场跑 2 张不同题材验货图并顺手打包带走。",
            "installed": True,
        },
        {
            "id": "local_app",
            "title": "Draw Things 离线出图" if is_apple else "WebUI Forge 本地出图",
            "badge": "本机已装" if (local_apps["draw_things"]["installed"] if is_apple else local_apps["forge"]["installed"]) else ("断网可用" if is_apple else "轻量交互"),
            "recommended": bool(local_apps["draw_things"]["installed"] and profile["arch"] in ("sdxl", "sd15", "flux")),
            "summary": (
                "苹果芯片原生 Metal 静音出图，一键唤起 Draw Things 并定位 .safetensors 拖入即可。"
                if is_apple else
                "直接把 .safetensors 放进 Forge models/Lora/ 目录，离线调权重秒出图。"
            ),
            "installed": local_apps["draw_things"]["installed"] if is_apple else local_apps["forge"]["installed"],
            "app_kind": "draw_things" if is_apple else "forge",
        },
        {
            "id": "hosted",
            "title": "零部署托管 & HF 发布",
            "badge": "免显卡 / 分享",
            "recommended": pid in ("cpu_only", "apple_8g"),
            "summary": "上传 .safetensors 到 Liblib / Shakker / Civitai 在线秒出图，或一键推送 Hugging Face 备份。",
            "installed": True,
        },
    ]

    # 按推荐度把最匹配本机硬件的排在第一张卡
    channels.sort(key=lambda c: (0 if c["recommended"] else 1))
    if not any(c["recommended"] for c in channels):
        channels[0]["recommended"] = True

    cloud_preview_cmd = build_cloud_preview_cmd(ctx, profile, recipes, primary_remote)
    hf_upload_cmd = (
        f"pip install -q huggingface_hub && "
        f"huggingface-cli upload YOUR_NAME/{model_slug} "
        f"\"{MODELS_VAULT_DIR / model_slug}\" --repo-type model"
    )
    ssh_target = str(ctx.get("ssh_target") or "").strip()
    scp_cmd = (
        f"scp \"{ssh_target}:{primary_remote}\" \"{MODELS_VAULT_DIR / model_slug}/\""
        if ssh_target else
        f"ls -lh {remote_dir}/*.safetensors"
    )

    return {
        "ok": True,
        "model_slug": model_slug,
        "lora_filename": primary_filename,
        "base_model_repo": spec.get("repo_id", ""),
        "base_model_name": spec.get("name", ""),
        "base_model_arch": profile["arch"],
        "base_model_arch_label": profile["arch_label"],
        "trigger_word": str(ctx.get("trigger_word") or "trgr_custom").strip(),
        "goal": str(ctx.get("goal") or "").strip(),
        "platform": plat_id,
        "platform_name": plat.get("name", plat_id),
        "platform_console_url": plat.get("login_url", ""),
        "vault_dir": str(MODELS_VAULT_DIR),
        "vault_display": format_display_path(MODELS_VAULT_DIR),
        "sweet_checkpoint": {
            "step": sweet_step,
            "filename": primary_filename,
            "remote_path": primary_remote,
            "backup_step": backup_step,
            "backup_filename": backup_filename,
            "backup_remote_path": backup_remote,
        },
        "profile": profile,
        "recipes": recipes,
        "channels": channels,
        "local_apps": local_apps,
        "detected_modality": detected_modality,
        "runtimes_by_modality": runtimes_by_modality,
        "commands": {
            "cloud_preview": cloud_preview_cmd,
            "pull_or_list": scp_cmd,
            "hf_upload": hf_upload_cmd,
        },
        "vault_models": list_vault_models(),
    }


def import_safetensors_to_vault(
    source_path: str = "",
    ctx: Optional[Dict[str, Any]] = None,
    native_pick: bool = False,
) -> Dict[str, Any]:
    """一键导入本机 .safetensors（支持弹出系统原生文件选择器），自动归档到 ~/Documents/LoomTrain_Models 并同步生成 ComfyUI 工作流与说明书。"""
    chosen = str(source_path or "").strip()
    if native_pick or not chosen:
        sys_name = platform.system()
        default_loc = Path.home() / "Downloads"
        if not default_loc.is_dir():
            default_loc = MODELS_VAULT_DIR
        try:
            if sys_name == "Darwin":
                safe_dl = str(default_loc).replace("\\", "\\\\").replace('"', '\\"')
                script = (
                    f'set defaultLoc to POSIX file "{safe_dl}"\n'
                    'set chosenFile to choose file with prompt "选择刚下载好的 .safetensors 模型权重（将自动归档并配齐工作流）：" default location defaultLoc\n'
                    'POSIX path of chosenFile'
                )
                proc = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=120)
                if proc.returncode != 0:
                    return {"ok": True, "cancelled": True, "vault_models": list_vault_models()}
                chosen = (proc.stdout or "").strip()
            elif sys_name == "Windows":
                ps = (
                    "Add-Type -AssemblyName System.Windows.Forms; "
                    "$f = New-Object System.Windows.Forms.OpenFileDialog; "
                    "$f.Filter = 'Safetensors (*.safetensors)|*.safetensors|All files (*.*)|*.*'; "
                    "if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.FileName }"
                )
                proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=120)
                chosen = (proc.stdout or "").strip()
                if not chosen:
                    return {"ok": True, "cancelled": True, "vault_models": list_vault_models()}
            else:
                if shutil.which("zenity"):
                    proc = subprocess.run(["zenity", "--file-selection", "--file-filter=*.safetensors"], capture_output=True, text=True, timeout=120)
                    chosen = (proc.stdout or "").strip()
                if not chosen:
                    return {"ok": True, "cancelled": True, "vault_models": list_vault_models()}
        except Exception as exc:
            raise ValueError(f"打开系统文件选择器失败：{exc}")

    src = Path(chosen).expanduser().resolve()
    if not src.is_file():
        raise ValueError("所选模型文件不存在")
    if src.suffix.lower() not in (".safetensors", ".ckpt", ".pt", ".bin", ".gguf"):
        raise ValueError("请选择 .safetensors（或 .gguf / .ckpt）模型权重文件")

    slug = _safe_model_slug(src.stem)
    dest_dir = MODELS_VAULT_DIR / slug
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_file = dest_dir / src.name
    if src.resolve() != dest_file.resolve():
        shutil.copy2(src, dest_file)

    merged_ctx = dict(ctx or {})
    if not merged_ctx.get("dataset_name"):
        merged_ctx["dataset_name"] = slug
    arts = _write_model_vault_artifacts(slug, dest_file.name, merged_ctx)
    return {
        "ok": True,
        "cancelled": False,
        "model_slug": slug,
        "lora_path": str(dest_file),
        "lora_filename": dest_file.name,
        "folder_path": str(dest_dir),
        "folder_display": format_display_path(dest_dir),
        "workflow_path": str(arts["workflow_path"]),
        "readme_path": str(arts["readme_path"]),
        "size_mb": round(dest_file.stat().st_size / (1024 * 1024), 1),
        "vault_models": list_vault_models(),
    }


def pull_model_via_ssh(ssh_target: str, remote_path: str, ctx: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    target = str(ssh_target or "").strip()
    rpath = str(remote_path or "").strip()
    if not target or not rpath:
        raise ValueError("请先在「03 算力」填好 SSH 地址")
    if not re.match(r"^[a-zA-Z0-9_.\-@:]+$", target):
        raise ValueError("SSH 地址格式不合法")
    fname = os.path.basename(rpath) or "custom_lora_v1.safetensors"
    slug = _safe_model_slug(Path(fname).stem)
    dest_dir = MODELS_VAULT_DIR / slug
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_file = dest_dir / fname

    parts = ["scp", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10"]
    if ":" in target and "@" in target:
        host_part, port = target.rsplit(":", 1)
        if port.isdigit():
            parts.extend(["-P", port, f"{host_part}:{rpath}", str(dest_file)])
        else:
            parts.extend([f"{target}:{rpath}", str(dest_file)])
    else:
        parts.extend([f"{target}:{rpath}", str(dest_file)])

    proc = subprocess.run(parts, capture_output=True, text=True, timeout=180)
    if proc.returncode != 0 or not dest_file.is_file():
        err = (proc.stderr or proc.stdout or "SCP 拉取失败").strip()[:260]
        raise ValueError(f"远端拉取失败：{err}")

    arts = _write_model_vault_artifacts(slug, dest_file.name, dict(ctx or {}))
    reveal_path_in_os(dest_dir)
    return {
        "ok": True,
        "model_slug": slug,
        "lora_path": str(dest_file),
        "lora_filename": dest_file.name,
        "folder_path": str(dest_dir),
        "folder_display": format_display_path(dest_dir),
        "workflow_path": str(arts["workflow_path"]),
        "size_mb": round(dest_file.stat().st_size / (1024 * 1024), 1),
        "vault_models": list_vault_models(),
    }


def install_model_to_local_app(app_id: str, lora_path: str = "", workflow_path: str = "", model_slug: str = "") -> Dict[str, Any]:
    """一键将已归档权重装入或唤起任意已探测到的本地桌面端（ComfyUI 桌面端 / Draw Things / Forge / InvokeAI / DiffusionBee / Ollama / LM Studio / Jan / Blender / Pinokio）。"""
    apps = detect_local_inference_apps()
    aid = str(app_id or "").strip().lower()
    sf = Path(lora_path).expanduser().resolve() if lora_path else None
    wf = Path(workflow_path).expanduser().resolve() if workflow_path else None
    target_folder = sf.parent if (sf and sf.is_file()) else MODELS_VAULT_DIR

    if aid == "comfyui":
        info = apps["comfyui"]
        copied: List[str] = []
        if info.get("loras_dir") and sf and sf.is_file():
            dst = Path(info["loras_dir"]) / sf.name
            shutil.copy2(sf, dst)
            copied.append(str(dst))
        if info.get("workflows_dir") and wf and wf.is_file():
            wf_dst = Path(info["workflows_dir"]) / f"LoomTrain_{sf.stem if sf else 'workflow'}.json"
            shutil.copy2(wf, wf_dst)
            copied.append(str(wf_dst))
        if info.get("app_path"):
            _launch_local_desktop_app(info["app_path"])
        if not copied and not info.get("installed"):
            return {"ok": True, "action": "open_download", "download_url": info.get("download_url", "https://www.comfy.org/download"), "message": "未检测到本机 ComfyUI 桌面端，已打开官方下载页"}
        return {
            "ok": True,
            "action": "installed_comfyui",
            "copied": copied,
            "message": f"已自动装入本地 ComfyUI 桌面端（{len(copied)} 个文件）并唤起" if copied else "已唤起本地 ComfyUI 桌面端",
        }

    if aid == "forge":
        info = apps["forge"]
        if not info.get("loras_dir"):
            return {"ok": True, "action": "open_download", "download_url": info.get("download_url", ""), "message": "未检测到本机 WebUI Forge，已打开项目主页"}
        if not sf or not sf.is_file():
            reveal_path_in_os(Path(info["loras_dir"]))
            return {"ok": True, "action": "opened_forge_dir", "message": "已打开 Forge LoRA 目录，放入权重后刷新即可"}
        dst = Path(info["loras_dir"]) / sf.name
        shutil.copy2(sf, dst)
        return {"ok": True, "action": "installed_forge", "copied": [str(dst)], "message": f"已一键装入本地 Forge：{dst.name}"}

    if aid == "ollama":
        info = apps["ollama"]
        slug = _safe_model_slug(model_slug or (sf.stem if sf else "custom_llm"))
        mf_dir = target_folder if target_folder != MODELS_VAULT_DIR else (MODELS_VAULT_DIR / slug)
        mf_dir.mkdir(parents=True, exist_ok=True)
        mf_path = mf_dir / "Modelfile"
        from_ref = str(sf) if (sf and sf.is_file()) else "./model.gguf"
        mf_path.write_text(f"FROM {from_ref}\nPARAMETER temperature 0.7\n", encoding="utf-8")
        cmd_str = f"ollama create {slug} -f \"{mf_path}\" && ollama run {slug}"
        if info.get("app_path"):
            _launch_local_desktop_app(info["app_path"])
        reveal_path_in_os(mf_dir)
        if not info.get("installed"):
            return {"ok": True, "action": "open_download", "download_url": info.get("download_url", "https://ollama.com/download"), "command": cmd_str, "message": "已生成 Ollama Modelfile；未检测到本机 Ollama，请安装后执行命令"}
        return {"ok": True, "action": "prepared_ollama", "command": cmd_str, "modelfile": str(mf_path), "message": f"已生成 Modelfile 并复制命令：{cmd_str}"}

    if aid in ("draw_things", "lmstudio", "jan", "blender", "pinokio", "invokeai", "diffusionbee"):
        info = apps.get(aid) or {}
        if not info.get("installed"):
            return {"ok": True, "action": "open_download", "download_url": info.get("download_url", ""), "message": f"未检测到本机 {info.get('label', aid)}，已打开官方获取页面"}
        if info.get("app_path"):
            _launch_local_desktop_app(info["app_path"])
        reveal_path_in_os(target_folder)
        return {"ok": True, "action": f"opened_{aid}", "message": f"已唤起 {info.get('label', aid)} 并打开模型目录，拖入即可本地运行"}

    raise ValueError(f"不支持的本地客户端：{aid}")


def create_delivery_kit_bundle(payload: Dict[str, Any]) -> Dict[str, Any]:
    """一键打包可交付完整包（ComfyUI .json + Model Card README.md + recipe.json + 云端验货脚本 + 本地已归档权重）。"""
    ctx = dict(payload.get("ctx") or {})
    model_slug = _safe_model_slug(payload.get("model_slug") or f"{ctx.get('dataset_name') or 'custom_design'}_v1")
    lora_filename = str(payload.get("lora_filename") or f"{model_slug}.safetensors").strip()
    arts = _write_model_vault_artifacts(
        model_slug, lora_filename, ctx,
        strength=payload.get("strength"),
        prompt_text=payload.get("prompt"),
        steps=payload.get("steps"),
        cfg=payload.get("cfg"),
        sampler=payload.get("sampler"),
    )
    folder: Path = arts["folder"]
    preview_sh = folder / "run_cloud_preview.sh"
    ws = str(ctx.get("workspace_root") or "/mnt/workspace/lora_work")
    remote_lora = f"{ws}/output/{model_slug}/{lora_filename}"
    preview_sh.write_text("#!/usr/bin/env bash\nset -e\n" + build_cloud_preview_cmd(ctx, arts["profile"], arts["recipes"], remote_lora) + "\n", encoding="utf-8")

    kit_zip = folder / f"{model_slug}_delivery_kit.zip"
    included = []
    with zipfile.ZipFile(kit_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        for p in (arts["workflow_path"], arts["readme_path"], arts["recipe_path"], preview_sh):
            if p.is_file():
                zf.write(p, arcname=p.name)
                included.append(p.name)
        for sf in sorted(folder.glob("*.safetensors")):
            zf.write(sf, arcname=sf.name)
            included.append(sf.name)

    if payload.get("reveal", True):
        reveal_path_in_os(folder)

    return {
        "ok": True,
        "model_slug": model_slug,
        "kit_path": str(kit_zip),
        "kit_filename": kit_zip.name,
        "kit_display": format_display_path(kit_zip),
        "folder_path": str(folder),
        "folder_display": format_display_path(folder),
        "size_mb": round(kit_zip.stat().st_size / (1024 * 1024), 2),
        "included": included,
        "vault_models": list_vault_models(),
    }


def compose_posttrain_prompt(
    idea: str,
    ctx: Dict[str, Any],
    brain_cfg: Optional[Dict[str, Any]] = None,
    lang: str = "zh-CN",
    strength: Optional[float] = None,
) -> Dict[str, Any]:
    """根据用户一句话场景需求，复用用户接入的大模型改写出适配当前基座与触发词的生产级出图 Prompt。"""
    spec = resolve_base_model_spec(ctx)
    profile = get_arch_inference_profile(spec.get("arch", "sdxl"), spec.get("repo_id", ""))
    trigger = str(ctx.get("trigger_word") or "trgr_custom").strip() or "trgr_custom"
    goal = str(ctx.get("goal") or "").strip()
    use_str = round(float(strength if strength is not None else profile["lora_strength"]), 2)
    scene = (idea or "").strip() or "现代品牌主视觉海报，高级质感与干净构图"

    cfg_obj = brain_cfg if (isinstance(brain_cfg, dict) and brain_cfg.get("provider")) else load_brain_cfg()
    provider = (cfg_obj.get("provider") or "builtin").strip()
    brain_display = _format_brain_display(cfg_obj)

    if provider != "builtin":
        lang_name = LANG_DISPLAY_NAMES.get(lang, "简体中文")
        sys_prompt = (
            f"你是资深 AI 视觉提示词工程师（擅长 {profile['arch_label']} LoRA 出图语法）。\n"
            f"请返回严格 JSON（不要 markdown 代码块）。\n"
            f"基座模型：{spec.get('repo_id', '')} ({profile['arch_label']})\n"
            f"必须包含的触发词：{trigger}\n"
            f"LoRA 目标风格参考：{goal or '自定义视觉风格'}\n"
            f"用户想画的新场景：{scene}\n\n"
            "要求：\n"
            "1. prompt：必须以触发词开头，用最适配当前基座的高质量英文生图提示词（FLUX 用自然流畅描述句，SDXL/SD1.5 用精炼构图+光影+材质短语），60~110 词。\n"
            "2. negative：适配该基座的负向词（FLUX 留空字符串 \"\"）。\n"
            "3. strength：推荐 LoRA 权重数字（0.55~1.05）。\n"
            f"4. tip：用【{lang_name}】写一句简短出图小建议（25字以内）。\n"
            '返回格式：{"prompt":"...","negative":"...","strength":0.85,"tip":"..."}'
        )
        ai_res = invoke_brain_json(sys_prompt, [], cfg_obj, timeout=22)
        if isinstance(ai_res, dict) and str(ai_res.get("prompt") or "").strip():
            pr = str(ai_res["prompt"]).strip()
            if trigger.lower() not in pr.lower():
                pr = f"{trigger}, {pr}"
            try:
                rec_s = round(max(0.45, min(1.15, float(ai_res.get("strength", use_str)))), 2)
            except Exception:
                rec_s = use_str
            return {
                "ok": True,
                "prompt": pr,
                "negative": "" if profile["arch"] == "flux" else str(ai_res.get("negative") or profile["negative_prompt"]),
                "strength": rec_s,
                "cfg": profile["cfg"],
                "steps": profile["steps"],
                "tip": str(ai_res.get("tip") or "已按当前基座语法优化，点击即可复制出图"),
                "analyzed_by": brain_display,
                "used_external_brain": True,
            }

    # 内置零成本快速拼装引擎（离线/未接外部模型瞬间响应）
    if profile["arch"] == "flux":
        pr = (
            f"{trigger}, a crisp studio-grade visual scene of {scene}, styled with {goal or 'refined minimalist aesthetics'}, "
            "harmonious proportions, authentic tactile surfaces, soft directional studio light, ultra clean framing"
        )
    else:
        pr = (
            f"{trigger}, {scene}, {goal or 'refined design aesthetic'}, masterpiece, best quality, "
            "clean balanced composition, crisp lighting, tactile material finish, sharp focus"
        )
    return {
        "ok": True,
        "prompt": pr,
        "negative": profile["negative_prompt"],
        "strength": use_str,
        "cfg": profile["cfg"],
        "steps": profile["steps"],
        "tip": f"已绑定触发词 {trigger} 与 {profile['arch_label']} 黄金参数",
        "analyzed_by": "内置提示词引擎",
        "used_external_brain": False,
    }


def diagnose_first_render(
    symptom: str,
    note: str,
    image_b64: str,
    ctx: Dict[str, Any],
    brain_cfg: Optional[Dict[str, Any]] = None,
    lang: str = "zh-CN",
) -> Dict[str, Any]:
    """首图体检与闭环调参：优先给「免重训 1-Click 改参数重导工作流」，同时提供「一键带参重训 v2」。"""
    spec = resolve_base_model_spec(ctx)
    profile = get_arch_inference_profile(spec.get("arch", "sdxl"), spec.get("repo_id", ""))
    sym = str(symptom or "weak").strip().lower()
    cur_intensity = int(ctx.get("intensity") or 55)

    presets = {
        "weak": {
            "title": "风格偏弱 · 先提权重再看是否加训",
            "explanation": f"首图风格感不足时 80% 无需重训：先把 LoRA 权重提高到 0.95 并确认提示词最前面写了触发词 `{ctx.get('trigger_word') or 'trgr_custom'}`；若仍偏淡，再一键把拟合强度上调 15% 续训 v2。",
            "instant_fix": {
                "label": "免重训：权重升至 0.95 重导工作流",
                "strength": 0.95,
                "cfg": profile["cfg"],
                "steps": min(36, profile["steps"] + 4),
                "sampler": profile["sampler"],
            },
            "v2_retrain": {
                "label": "一键提高拟合强度去训 v2 →",
                "target_stage": "platform",
                "ctx_patch": {"intensity": min(90, cur_intensity + 15)},
            },
        },
        "overfit": {
            "title": "画面偏死板 / 抄原图 · 立刻降权或换早一档权重",
            "explanation": "这是典型的轻度过拟合：直接把 LoRA 强度降到 0.65（或改用早 300 步的备选权重）通常立竿见影；若要重训 v2，已为你备好降低学习率至 5e-5 并提高 Caption Dropout 的防死板参数。",
            "instant_fix": {
                "label": "免重训：权重降至 0.65 重导工作流",
                "strength": 0.65,
                "cfg": max(1.0, round(profile["cfg"] - 0.5, 1)) if profile["arch"] != "flux" else 3.2,
                "steps": profile["steps"],
                "sampler": profile["sampler"],
            },
            "v2_retrain": {
                "label": "一键防过拟合参数去训 v2 →",
                "target_stage": "platform",
                "ctx_patch": {"intensity": max(25, cur_intensity - 15), "override_lr": "0.00005", "caption_dropout": "0.10"},
            },
        },
        "artifacts": {
            "title": "构图或细节崩坏 · 先校准 CFG 与采样步数",
            "explanation": (
                "FLUX 架构若误把 CFG 设成 SDXL 的 7.0 必出畸变噪点，请锁定 Guidance=3.5 / KSampler CFG=1.0；"
                if profile["arch"] == "flux" else
                "优先把 CFG 压回 6.0、步数提到 30 并保持 LoRA 权重在 0.78；"
            ) + "若仍出现坏图，建议回到「01 清洗」剔除模糊或残缺样本。",
            "instant_fix": {
                "label": f"免重训：校准 CFG={profile['cfg']} / 权重 0.78 重导",
                "strength": 0.78,
                "cfg": profile["cfg"],
                "steps": max(26, profile["steps"]),
                "sampler": profile["sampler"],
            },
            "v2_retrain": {
                "label": "返回「01 清洗」复查低质素材 →",
                "target_stage": "clean",
                "ctx_patch": {"override_lr": "0.00008"},
            },
        },
        "dull": {
            "title": "发灰偏色 / 质感不足 · 校准 VAE 与光影精度",
            "explanation": "画面发灰多由低精度量化（Q4）或未加载对应 VAE 引起：建议切换 FP8/Q8 基座并把步数微调至 28、权重保持 0.85，并在提示词补足自然光影材质描述。",
            "instant_fix": {
                "label": "免重训：校准 28 步 / 权重 0.85 重导",
                "strength": 0.85,
                "cfg": profile["cfg"],
                "steps": 28,
                "sampler": profile["sampler"],
            },
            "v2_retrain": {
                "label": "返回「01 清洗」检查偏色素材 →",
                "target_stage": "clean",
                "ctx_patch": {},
            },
        },
    }
    base = presets.get(sym, presets["weak"])
    out = {
        "ok": True,
        "symptom": sym,
        "title": base["title"],
        "explanation": base["explanation"],
        "instant_fix": dict(base["instant_fix"]),
        "v2_retrain": dict(base["v2_retrain"]),
        "analyzed_by": "内置首图体检引擎",
        "used_external_brain": False,
    }

    cfg_obj = brain_cfg if (isinstance(brain_cfg, dict) and brain_cfg.get("provider")) else load_brain_cfg()
    provider = (cfg_obj.get("provider") or "builtin").strip()
    tmp_img: Optional[Path] = None
    try:
        img_paths: List[Path] = []
        if image_b64 and "," in image_b64:
            image_b64 = image_b64.split(",", 1)[1]
        if image_b64 and len(image_b64) > 32:
            raw_b = base64.b64decode(image_b64)
            tmp_img = TEMP_VISION_DIR / f"render_diag_{uuid.uuid4().hex[:8]}.jpg"
            tmp_img.write_bytes(raw_b)
            img_paths.append(tmp_img)

        if provider != "builtin":
            lang_name = LANG_DISPLAY_NAMES.get(lang, "简体中文")
            prompt = (
                f"你是资深 AI 图像 LoRA 验收与调参专家，请用【{lang_name}】返回严格 JSON（不要 markdown 代码块）。\n"
                f"基座：{spec.get('repo_id', '')} ({profile['arch_label']}) | 触发词：{ctx.get('trigger_word', '')}\n"
                f"用户反馈症状：{sym} | 补充说明：{note or '无'} | 是否附带首图：{'是' if img_paths else '否'}\n"
                f"默认参考处方：{json.dumps(base, ensure_ascii=False)}\n"
                "请给出简洁易懂的诊断（先给免重训推理参数微调，再给必要时的 v2 建议）：\n"
                '{"title":"20字内结论","explanation":"2~3句清晰建议","strength":0.85,"cfg":3.5,"steps":26}'
            )
            ai_res = invoke_brain_json(prompt, img_paths, cfg_obj, timeout=28)
            if isinstance(ai_res, dict) and str(ai_res.get("title") or "").strip():
                out["title"] = str(ai_res["title"]).strip()
                if str(ai_res.get("explanation") or "").strip():
                    out["explanation"] = str(ai_res["explanation"]).strip()
                for k, lo, hi in (("strength", 0.4, 1.2), ("cfg", 1.0, 12.0), ("steps", 8, 50)):
                    if k in ai_res:
                        try:
                            val = float(ai_res[k])
                            val = max(lo, min(hi, val))
                            out["instant_fix"][k] = int(round(val)) if k == "steps" else round(val, 2)
                        except Exception:
                            pass
                out["analyzed_by"] = _format_brain_display(cfg_obj)
                out["used_external_brain"] = True
    finally:
        if tmp_img:
            try:
                tmp_img.unlink(missing_ok=True)
            except Exception:
                pass

    return out


class StudioHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        # 保持终端输出简洁
        pass

    def _cors_origin(self) -> Optional[str]:
        origin = (self.headers.get("Origin") or "").strip()
        if not origin:
            return None
        if origin == "null":
            return "*"
        low = origin.lower()
        if (
            low.startswith("https://appassets.androidplatform.net")
            or low.startswith("capacitor://")
            or low.startswith("http://127.0.0.1")
            or low.startswith("http://localhost")
            or low.startswith("http://192.168.")
            or low.startswith("http://10.")
            or re.match(r"^http://172\.(1[6-9]|2\d|3[0-1])\.", low)
        ):
            return origin
        return None

    def _send_cors_headers(self) -> None:
        allow = self._cors_origin()
        if allow:
            self.send_header("Access-Control-Allow-Origin", allow)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")
            self.send_header("Vary", "Origin")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _send_json(self, data: Any, status: int = 200) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _send_bytes(self, raw: bytes, content_type: str, status: int = 200, cache: str = "no-cache") -> None:
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def _start_sse(self) -> None:
        self.send_response(200)
        self._send_cors_headers()
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-store")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

    def _send_sse(self, event: str, data: Any) -> bool:
        try:
            payload = json.dumps(data, ensure_ascii=False)
            chunk = f"event: {event}\ndata: {payload}\n\n".encode("utf-8")
            self.wfile.write(chunk)
            self.wfile.flush()
            return True
        except Exception:
            return False

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        route = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if route == "/api/health":
            self._send_json({
                "ok": True,
                "version": SERVER_VERSION,
                "os": "Android" if IS_ANDROID else platform.system(),
                "is_android": IS_ANDROID,
            })
            return

        if route == "/api/network-info":
            bind_host, bind_port = self.server.server_address[:2]
            lan_ips = get_lan_ipv4_addresses()
            self._send_json({
                "ok": True,
                "bind_host": str(bind_host),
                "port": int(bind_port),
                "lan_enabled": str(bind_host) in ("0.0.0.0", "::"),
                "lan_ips": lan_ips,
                "lan_urls": [f"http://{ip}:{bind_port}" for ip in lan_ips],
                "local_url": f"http://127.0.0.1:{bind_port}",
                "os": "Android" if IS_ANDROID else platform.system(),
            })
            return

        if route.startswith("/api/icon/"):
            icon_name = route.split("/api/icon/", 1)[1].strip("/")
            raw_svg = fetch_or_get_icon_svg(icon_name)
            if raw_svg:
                self._send_bytes(raw_svg, "image/svg+xml; charset=utf-8", cache="public, max-age=86400")
            else:
                self._send_json({"error": "icon not found"}, 404)
            return

        if route == "/api/brain/install-status":
            job_id = (qs.get("job_id") or [""])[0]
            with INSTALL_LOCK:
                job = dict(INSTALL_JOBS.get(job_id) or {})
            if not job:
                self._send_json({"error": "install job not found"}, 404)
                return
            if job.get("status") in ("done", "error"):
                job["brain"] = detect_harnesses(force_refresh=True)
            self._send_json(job)
            return

        if route == "/api/brain":
            force_ref = (qs.get("refresh") or ["0"])[0] in ("1", "true", "yes")
            self._send_json(detect_harnesses(force_refresh=force_ref))
            return

        if route == "/api/hf/search":
            q = (qs.get("q") or [""])[0]
            cat = (qs.get("category") or ["all"])[0]
            lim = int((qs.get("limit") or ["18"])[0] or "18")
            self._send_json(search_hf_models(q, cat, lim))
            return

        if route == "/api/hf/model":
            repo = (qs.get("repo") or [""])[0]
            res = inspect_hf_model(repo)
            self._send_json(res, status=res.get("status", 200) if not res.get("ok") else 200)
            return

        if route == "/api/projects":
            self._send_json({"projects": list_project_drafts()})
            return

        if route == "/api/presets/dirs":
            self._send_json({"custom_dirs": load_custom_dataset_dirs(), "presets": discover_presets()})
            return

        if route == "/api/explore/save-dir":
            self._send_json(get_explore_save_dir_info())
            return

        if route == "/api/posttrain/models":
            self._send_json({
                "ok": True,
                "vault_dir": str(MODELS_VAULT_DIR),
                "vault_display": format_display_path(MODELS_VAULT_DIR),
                "vault_models": list_vault_models(),
                "local_apps": detect_local_inference_apps(),
            })
            return

        if route == "/api/presets":
            local_apps_boot = detect_local_inference_apps()
            mach_boot = get_local_machine_info()
            self._send_json({
                "presets": discover_presets(),
                "custom_dirs": load_custom_dataset_dirs(),
                "explore_save_dir": get_explore_save_dir_info(),
                "vault_dir": str(MODELS_VAULT_DIR),
                "vault_display": format_display_path(MODELS_VAULT_DIR),
                "vault_models": list_vault_models(),
                "local_apps": local_apps_boot,
                "runtimes_by_modality": build_local_runtimes_matrix(local_apps_boot, mach_boot),
                "projects": list_project_drafts(),
                "platforms": PLATFORMS,
                "curated_models": CURATED_HF_MODELS,
                "machine": mach_boot,
                "brain": detect_harnesses(),
                "exports": [
                    {
                        "filename": f.name,
                        "path": str(f),
                        "size_mb": round(f.stat().st_size / (1024 * 1024), 2),
                        "mtime": time.strftime("%Y-%m-%d %H:%M", time.localtime(f.stat().st_mtime)),
                    }
                    for f in sorted(EXPORTS_DIR.glob("*.zip"), key=lambda x: -x.stat().st_mtime)
                ],
            })
            return

        if route in ("/api/thumb", "/api/image"):
            sid = (qs.get("session_id") or [""])[0]
            iid = (qs.get("id") or [""])[0]
            session = SESSIONS.get(sid)
            if not session:
                self._send_json({"error": "session not found"}, 404)
                return
            item = next((x for x in session["items"] if x["id"] == iid), None)
            if not item:
                self._send_json({"error": "item not found"}, 404)
                return
            if route == "/api/thumb" and iid in session["thumb_cache"]:
                self._send_bytes(session["thumb_cache"][iid], "image/jpeg", cache="public, max-age=3600")
                return
            try:
                raw = read_item_bytes(session, item)
                if route == "/api/thumb":
                    with Image.open(io.BytesIO(raw)) as im:
                        im = ImageOps.exif_transpose(im).convert("RGB")
                        im.thumbnail((360, 360), Image.Resampling.LANCZOS)
                        buf = io.BytesIO()
                        im.save(buf, format="JPEG", quality=82)
                        out = buf.getvalue()
                        session["thumb_cache"][iid] = out
                        self._send_bytes(out, "image/jpeg", cache="public, max-age=3600")
                        return
                else:
                    self._send_bytes(raw, "image/jpeg", cache="public, max-age=3600")
                    return
            except Exception as exc:
                self._send_json({"error": str(exc)}, 500)
                return

        # 静态资源服务
        if route == "/" or route == "":
            target = STATIC_DIR / "index.html"
        else:
            rel = route.lstrip("/")
            target = (STATIC_DIR / rel).resolve()
            if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
                self._send_json({"error": "Not found"}, 404)
                return

        ctype, _ = mimetypes.guess_type(str(target))
        self._send_bytes(target.read_bytes(), ctype or "application/octet-stream")

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        route = parsed.path

        try:
            body = self._read_json()

            if route == "/api/brain/install":
                pid = (body.get("provider") or "").strip()
                res = start_harness_install(pid)
                self._send_json(res)
                return

            if route == "/api/brain/open-login":
                pid = (body.get("provider") or "").strip()
                res = open_harness_login_terminal(pid)
                self._send_json(res)
                return

            if route == "/api/brain/models":
                api_base = body.get("api_base", "")
                api_key = body.get("api_key", "")
                ms = list_openai_api_models(api_base, api_key)
                self._send_json({"models": ms, "count": len(ms)})
                return

            if route == "/api/brain":
                err_msg, validated_cfg, detected = validate_brain_cfg(body)
                if err_msg:
                    self._send_json({"error": err_msg}, 400)
                    return
                saved = save_brain_cfg(validated_cfg)
                self._send_json({"ok": True, **detected, "active_brain": saved})
                return

            if route == "/api/analyze-style":
                sid = body.get("session_id", "")
                session = SESSIONS.get(sid)
                if not session:
                    self._send_json({"error": "请先导入素材"}, 404)
                    return
                res = analyze_session_style(session, body.get("brain_cfg"))
                self._send_json(res)
                return

            if route == "/api/scan":
                res = scan_source(body.get("path", ""))
                self._send_json(res)
                return

            if route == "/api/upload-base64":
                # 支持前端直接拖入多张图片或 zip 包
                batch_name = re.sub(r"[^a-zA-Z0-9_\-\u4e00-\u9fff]+", "_", body.get("name", "uploaded_set")).strip("_") or "uploaded_set"
                files = body.get("files", [])
                if not files:
                    self._send_json({"error": "未接收到文件"}, 400)
                    return
                batch_dir = UPLOAD_DIR / f"{batch_name}_{uuid.uuid4().hex[:6]}"
                batch_dir.mkdir(parents=True, exist_ok=True)
                target_scan = batch_dir
                for fobj in files:
                    fname = os.path.basename(fobj.get("name", "file.jpg"))
                    raw = base64.b64decode(fobj["data_b64"])
                    dest = batch_dir / fname
                    dest.write_bytes(raw)
                    if fname.lower().endswith(".zip") and len(files) == 1:
                        target_scan = dest
                res = scan_source(str(target_scan))
                self._send_json(res)
                return

            if route == "/api/clean":
                sid = body.get("session_id", "")
                session = SESSIONS.get(sid)
                if not session:
                    self._send_json({"error": "请先导入素材"}, 404)
                    return
                res = heuristic_clean_session(
                    session,
                    goal=body.get("goal", ""),
                    trigger=body.get("trigger_word") or session["trigger_word"],
                    llm_cfg=body.get("llm_cfg"),
                )
                self._send_json(res)
                return

            if route == "/api/update-item":
                sid = body.get("session_id", "")
                iid = body.get("id", "")
                session = SESSIONS.get(sid)
                if not session:
                    self._send_json({"error": "session not found"}, 404)
                    return
                item = next((x for x in session["items"] if x["id"] == iid), None)
                if not item:
                    self._send_json({"error": "item not found"}, 404)
                    return
                if "status" in body:
                    item["status"] = body["status"]
                if "caption" in body:
                    item["caption"] = body["caption"]
                self._send_json({"ok": True, "item": {k: v for k, v in item.items() if k not in ("dhash", "abs_path", "arcname")}})
                return

            if route == "/api/batch-update-items":
                sid = body.get("session_id", "")
                status_val = str(body.get("status") or "").strip()
                raw_ids = body.get("ids")
                session = SESSIONS.get(sid)
                if not session:
                    self._send_json({"error": "session not found"}, 404)
                    return
                if status_val not in ("keep", "review", "drop", "pending"):
                    self._send_json({"error": "invalid status"}, 400)
                    return
                apply_all = raw_ids == "all" or raw_ids is None
                id_set = None if apply_all else set(str(x) for x in (raw_ids if isinstance(raw_ids, list) else []))
                updated = 0
                for it in session["items"]:
                    if apply_all or it["id"] in id_set:
                        it["status"] = status_val
                        updated += 1
                summary = {
                    "all": len(session["items"]),
                    "keep": sum(1 for x in session["items"] if x["status"] == "keep"),
                    "review": sum(1 for x in session["items"] if x["status"] == "review"),
                    "drop": sum(1 for x in session["items"] if x["status"] == "drop"),
                }
                self._send_json({"ok": True, "updated": updated, "summary": summary})
                return

            if route == "/api/export":
                sid = body.get("session_id", "")
                session = SESSIONS.get(sid)
                if not session:
                    self._send_json({"error": "请先导入素材"}, 404)
                    return
                if body.get("trigger_word"):
                    session["trigger_word"] = body["trigger_word"]
                res = export_clean_package(session, body.get("selected_ids"))
                self._send_json(res)
                return

            if route == "/api/open-platform":
                pid = body.get("platform", "modelscope")
                plat = PLATFORMS.get(pid)
                if not plat:
                    self._send_json({"error": "未知平台"}, 400)
                    return
                opened = False
                if plat["login_url"] and body.get("open_browser", True):
                    try:
                        webbrowser.open(plat["login_url"])
                        opened = True
                    except Exception:
                        opened = False
                self._send_json({"ok": True, "opened": opened, "platform": plat})
                return

            if route == "/api/cache/clear":
                self._send_json(cleanup_runtime_caches())
                return

            if route == "/api/step/plan":
                step_idx = int(body.get("step", 0))
                ctx = body.get("ctx") or {}
                self._send_json(plan_current_step(step_idx, ctx))
                return

            if route == "/api/step/evaluate":
                step_idx = int(body.get("step", 0))
                out_text = body.get("output", "")
                ctx = body.get("ctx") or {}
                brain_cfg = body.get("brain_cfg")
                lang = body.get("lang") or "zh-CN"
                self._send_json(evaluate_step_output(step_idx, out_text, ctx, brain_cfg=brain_cfg, lang=lang))
                return

            if route == "/api/step/qa":
                qa_kind = body.get("qa", "sweet")
                ctx = body.get("ctx") or {}
                brain_cfg = body.get("brain_cfg")
                lang = body.get("lang") or "zh-CN"
                self._send_json(evaluate_qa_feedback(qa_kind, ctx, brain_cfg=brain_cfg, lang=lang))
                return

            if route == "/api/explore/chat":
                msg = (body.get("message") or "").strip()
                direction_id = (body.get("direction_id") or "brand_design").strip()
                target_count = int(body.get("target_count") or 18)
                history = body.get("history") if isinstance(body.get("history"), list) else []
                brain_cfg = body.get("brain_cfg")
                lang = (body.get("lang") or "zh-CN").strip()
                if not msg:
                    self._send_json({"error": "请输入你的训练方向或按 Tab 采纳建议提示词"}, 400)
                    return
                res = handle_explore_chat(
                    message=msg,
                    direction_id=direction_id,
                    target_count=target_count,
                    history=history,
                    brain_cfg=brain_cfg,
                    lang=lang,
                    direction_meta=body.get("direction_meta") if isinstance(body.get("direction_meta"), dict) else None,
                    save_root=str(body.get("save_root") or "").strip() or None,
                )
                self._send_json(res)
                return

            if route == "/api/tasks/cancel":
                tid = str(body.get("task_id") or "").strip()
                self._send_json(cancel_task(tid))
                return

            if route == "/api/presets/dirs/add":
                self._send_json(add_custom_dataset_dir(body.get("path", "")))
                return

            if route == "/api/presets/dirs/remove":
                self._send_json(remove_custom_dataset_dir(body.get("path", "")))
                return

            if route == "/api/projects/save":
                self._send_json(save_project_draft(body or {}))
                return

            if route == "/api/projects/delete":
                self._send_json(delete_project_draft(body.get("id", "")))
                return

            if route == "/api/clean-stream":
                sid = body.get("session_id", "")
                session = SESSIONS.get(sid)
                if not session:
                    self._send_json({"error": "请先导入素材"}, 404)
                    return
                tid = register_task(body.get("task_id"))
                self._start_sse()
                self._send_sse("start", {"task_id": tid})
                try:
                    res = heuristic_clean_session(
                        session,
                        goal=body.get("goal", ""),
                        trigger=body.get("trigger_word") or session["trigger_word"],
                        llm_cfg=body.get("llm_cfg"),
                        emit=lambda ev, d: self._send_sse(ev, d),
                        task_id=tid,
                    )
                    self._send_sse("done", res)
                except TaskCancelledError as ce:
                    self._send_sse("cancelled", {"message": str(ce), "task_id": tid})
                except Exception as exc:
                    self._send_sse("error", {"error": str(exc), "task_id": tid})
                finally:
                    unregister_task(tid)
                return

            if route == "/api/step/evaluate-stream":
                step_idx = int(body.get("step", 0))
                out_text = body.get("output", "")
                ctx = body.get("ctx") or {}
                brain_cfg = body.get("brain_cfg")
                lang = body.get("lang") or "zh-CN"
                tid = register_task(body.get("task_id"))
                self._start_sse()
                self._send_sse("start", {"task_id": tid})
                try:
                    res = evaluate_step_output(
                        step_idx,
                        out_text,
                        ctx,
                        brain_cfg=brain_cfg,
                        lang=lang,
                        emit=lambda ev, d: self._send_sse(ev, d),
                        task_id=tid,
                    )
                    self._send_sse("done", res)
                except TaskCancelledError as ce:
                    self._send_sse("cancelled", {"message": str(ce), "task_id": tid})
                except Exception as exc:
                    self._send_sse("error", {"error": str(exc), "task_id": tid})
                finally:
                    unregister_task(tid)
                return

            if route == "/api/explore/chat-stream":
                msg = (body.get("message") or "").strip()
                direction_id = (body.get("direction_id") or "brand_design").strip()
                target_count = int(body.get("target_count") or 18)
                history = body.get("history") if isinstance(body.get("history"), list) else []
                brain_cfg = body.get("brain_cfg")
                lang = (body.get("lang") or "zh-CN").strip()
                if not msg:
                    self._send_json({"error": "请输入你的训练方向或按 Tab 采纳建议提示词"}, 400)
                    return
                tid = register_task(body.get("task_id"))
                self._start_sse()
                self._send_sse("start", {"task_id": tid})
                try:
                    res = handle_explore_chat(
                        message=msg,
                        direction_id=direction_id,
                        target_count=target_count,
                        history=history,
                        brain_cfg=brain_cfg,
                        lang=lang,
                        emit=lambda ev, d: self._send_sse(ev, d),
                        task_id=tid,
                        direction_meta=body.get("direction_meta") if isinstance(body.get("direction_meta"), dict) else None,
                        save_root=str(body.get("save_root") or "").strip() or None,
                    )
                    self._send_sse("done", res)
                except TaskCancelledError as ce:
                    self._send_sse("cancelled", {"message": str(ce), "task_id": tid})
                except Exception as exc:
                    self._send_sse("error", {"error": str(exc), "task_id": tid})
                finally:
                    unregister_task(tid)
                return

            if route == "/api/explore/repack":
                res = repack_explore_dataset(
                    zip_path_str=str(body.get("zip_path") or ""),
                    keep_filenames=body.get("keep_filenames") if isinstance(body.get("keep_filenames"), list) else [],
                    trigger_word=str(body.get("trigger_word") or ""),
                    style_goal=str(body.get("style_goal") or ""),
                    dataset_title=str(body.get("dataset_title") or ""),
                )
                self._send_json(res)
                return

            if route == "/api/explore/save-dir":
                res = set_explore_save_root(
                    path_str=str(body.get("path") or ""),
                    reset=bool(body.get("reset")),
                )
                self._send_json(res)
                return

            if route == "/api/explore/choose-save-dir":
                res = choose_explore_save_root_native()
                self._send_json(res)
                return

            if route == "/api/explore/reveal":
                raw_target = (body.get("path") or "").strip()
                if not raw_target:
                    self._send_json({"error": "缺少路径"}, 400)
                    return
                target_p = Path(raw_target).expanduser().resolve()
                allowed_roots = get_allowed_dataset_roots()
                if not target_p.exists() or not any(str(target_p).startswith(str(r)) for r in allowed_roots):
                    self._send_json({"error": "目标文件夹不存在或不在允许打开的数据集目录内"}, 404)
                    return
                opened = reveal_path_in_os(target_p)
                self._send_json({"ok": True, "opened": opened, "path": str(target_p)})
                return

            if route == "/api/posttrain/plan":
                res = build_posttrain_plan(
                    ctx=body.get("ctx") if isinstance(body.get("ctx"), dict) else {},
                    machine=body.get("machine") if isinstance(body.get("machine"), dict) else None,
                    lang=str(body.get("lang") or "zh-CN"),
                )
                self._send_json(res)
                return

            if route == "/api/posttrain/comfyui-workflow":
                ctx_obj = body.get("ctx") if isinstance(body.get("ctx"), dict) else {}
                slug = _safe_model_slug(body.get("model_slug") or f"{ctx_obj.get('dataset_name') or 'custom_design'}_v1")
                lora_fn = str(body.get("lora_filename") or f"{slug}.safetensors").strip()
                arts = _write_model_vault_artifacts(
                    slug, lora_fn, ctx_obj,
                    strength=body.get("strength"),
                    prompt_text=body.get("prompt"),
                    steps=body.get("steps"),
                    cfg=body.get("cfg"),
                    sampler=body.get("sampler"),
                )
                if body.get("reveal"):
                    reveal_path_in_os(arts["folder"])
                self._send_json({
                    "ok": True,
                    "model_slug": slug,
                    "filename": f"{slug}_comfyui_workflow.json",
                    "workflow_path": str(arts["workflow_path"]),
                    "folder_path": str(arts["folder"]),
                    "folder_display": format_display_path(arts["folder"]),
                    "workflow_json": arts["workflow_json"],
                    "vault_models": list_vault_models(),
                })
                return

            if route == "/api/posttrain/delivery-kit":
                res = create_delivery_kit_bundle(body or {})
                self._send_json(res)
                return

            if route == "/api/posttrain/import-model":
                res = import_safetensors_to_vault(
                    source_path=str(body.get("path") or ""),
                    ctx=body.get("ctx") if isinstance(body.get("ctx"), dict) else None,
                    native_pick=bool(body.get("native_pick", True)),
                )
                self._send_json(res)
                return

            if route == "/api/posttrain/install-to-app":
                res = install_model_to_local_app(
                    app_id=str(body.get("app_id") or ""),
                    lora_path=str(body.get("lora_path") or ""),
                    workflow_path=str(body.get("workflow_path") or ""),
                    model_slug=str(body.get("model_slug") or ""),
                )
                self._send_json(res)
                return

            if route == "/api/posttrain/pull-ssh":
                res = pull_model_via_ssh(
                    ssh_target=str(body.get("ssh_target") or ""),
                    remote_path=str(body.get("remote_path") or ""),
                    ctx=body.get("ctx") if isinstance(body.get("ctx"), dict) else None,
                )
                self._send_json(res)
                return

            if route == "/api/posttrain/compose-prompt":
                res = compose_posttrain_prompt(
                    idea=str(body.get("idea") or ""),
                    ctx=body.get("ctx") if isinstance(body.get("ctx"), dict) else {},
                    brain_cfg=body.get("brain_cfg") if isinstance(body.get("brain_cfg"), dict) else None,
                    lang=str(body.get("lang") or "zh-CN"),
                    strength=body.get("strength"),
                )
                self._send_json(res)
                return

            if route == "/api/posttrain/diagnose":
                res = diagnose_first_render(
                    symptom=str(body.get("symptom") or "weak"),
                    note=str(body.get("note") or ""),
                    image_b64=str(body.get("image_b64") or ""),
                    ctx=body.get("ctx") if isinstance(body.get("ctx"), dict) else {},
                    brain_cfg=body.get("brain_cfg") if isinstance(body.get("brain_cfg"), dict) else None,
                    lang=str(body.get("lang") or "zh-CN"),
                )
                self._send_json(res)
                return

            if route == "/api/posttrain/open-url":
                raw_url = str(body.get("url") or "").strip()
                u = urllib.parse.urlparse(raw_url)
                if u.scheme != "https" or (u.hostname or "").lower() not in POSTTRAIN_SAFE_URL_HOSTS:
                    self._send_json({"error": "不支持打开该链接"}, 400)
                    return
                opened = False
                try:
                    webbrowser.open(raw_url)
                    opened = True
                except Exception:
                    opened = False
                self._send_json({"ok": True, "opened": opened, "url": raw_url})
                return

            if route == "/api/posttrain/reveal":
                raw_target = str(body.get("path") or "").strip() or str(MODELS_VAULT_DIR)
                target_p = Path(raw_target).expanduser().resolve()
                if not target_p.exists() and target_p == MODELS_VAULT_DIR.resolve():
                    target_p.mkdir(parents=True, exist_ok=True)
                allowed_roots = get_allowed_dataset_roots()
                if not target_p.exists() or not any(str(target_p).startswith(str(r)) for r in allowed_roots):
                    self._send_json({"error": "目录不存在或不在允许打开的模型归档目录内"}, 404)
                    return
                opened = reveal_path_in_os(target_p)
                self._send_json({"ok": True, "opened": opened, "path": str(target_p)})
                return

            if route == "/api/step/exec-ssh":
                ssh_target = (body.get("ssh_target") or "").strip()
                cmd = (body.get("command") or "").strip()
                if not ssh_target or not cmd:
                    self._send_json({"error": "请填写 SSH 目标（如 root@1.2.3.4）与命令"}, 400)
                    return
                if not re.match(r"^[a-zA-Z0-9_.\-@:]+$", ssh_target):
                    self._send_json({"error": "SSH 目标格式不合法"}, 400)
                    return
                parts = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8"]
                if ":" in ssh_target and "@" in ssh_target:
                    host_part, port = ssh_target.rsplit(":", 1)
                    if port.isdigit():
                        parts.extend(["-p", port, host_part])
                    else:
                        parts.append(ssh_target)
                else:
                    parts.append(ssh_target)
                parts.append(cmd)
                proc = subprocess.run(parts, capture_output=True, text=True, timeout=60)
                combined = (proc.stdout + "\n" + proc.stderr).strip()
                self._send_json({"returncode": proc.returncode, "output": combined})
                return

            self._send_json({"error": f"Unknown route: {route}"}, 404)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)


class ReusableHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def main(argv: Optional[List[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="LoomTrain Visual AI Model Training Studio Server")
    parser.add_argument("--host", default=os.environ.get("LOOMTRAIN_HOST", "127.0.0.1"), help="Bind host (use 0.0.0.0 or --lan for Android Wi-Fi pairing)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("LOOMTRAIN_PORT", "8787")), help="Bind port (default 8787)")
    parser.add_argument("--lan", action="store_true", help="Listen on 0.0.0.0 so Android phones on the same Wi-Fi can connect")
    args, _ = parser.parse_known_args(argv)

    # 启动时先清一次遗留临时缓存（防止上次异常强退残留）
    cleanup_runtime_caches()
    atexit.register(cleanup_runtime_caches)

    host = "0.0.0.0" if args.lan else (args.host or "127.0.0.1")
    port = int(args.port or 8787)
    server = ReusableHTTPServer((host, port), StudioHandler)

    def _handle_exit_signal(signum: int, _frame: Any) -> None:
        cleanup_runtime_caches()
        threading.Thread(target=server.shutdown, daemon=True).start()

    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            signal.signal(sig, _handle_exit_signal)
        except Exception:
            pass

    print(f"LoomTrain 可视化模型训练台已启动 -> http://127.0.0.1:{port}", flush=True)
    if host == "0.0.0.0":
        for ip in get_lan_ipv4_addresses():
            print(f"Android / 局域网访问地址 -> http://{ip}:{port}", flush=True)
    # 首次启动即完成一次本机硬件探测并永久锁定（后续启动直接秒读缓存档案，不再变更）
    threading.Thread(target=get_local_machine_info, daemon=True).start()
    # 启动后立即后台并行预热本机 Harness 与模型缓存，让 UI 点击零等待
    threading.Thread(target=lambda: detect_harnesses(force_refresh=True), daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        cleanup_runtime_caches()
        server.server_close()


if __name__ == "__main__":
    main()
