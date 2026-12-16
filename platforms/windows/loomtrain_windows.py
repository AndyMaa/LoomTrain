#!/usr/bin/env python3
"""
LoomTrain Windows Native Desktop Launcher
- Embeds LoomTrain's Python backend directly (zero external server setup).
- Opens a standalone native desktop window via Edge WebView2 (pywebview) when available,
  or automatically falls back to a chromeless Microsoft Edge / Chrome --app desktop window.
- Cleans up transient caches automatically on window close.
"""

import argparse
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path


def _resolve_root() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)  # type: ignore[attr-defined]
    here = Path(__file__).resolve()
    for cand in (here.parent, here.parent.parent, here.parent.parent.parent):
        if (cand / "server.py").is_file():
            return cand
    return here.parent


ROOT_DIR = _resolve_root()
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import server as loom_server  # noqa: E402


def _pick_free_port(preferred: int = 8787) -> int:
    for port in (preferred, 8788, 8789, 8790, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return int(s.getsockname()[1])
            except OSError:
                continue
    return preferred


def _wait_health(port: int, timeout_s: float = 8.0) -> bool:
    deadline = time.time() + timeout_s
    url = f"http://127.0.0.1:{port}/api/health"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=0.6) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


def _find_chromium_edge() -> str:
    candidates = [
        os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), r"Microsoft\Edge\Application\msedge.exe"),
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), r"Microsoft\Edge\Application\msedge.exe"),
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), r"Google\Chrome\Application\chrome.exe"),
        os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), r"Google\Chrome\Application\chrome.exe"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Google\Chrome\Application\chrome.exe"),
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return shutil.which("msedge") or shutil.which("chrome") or ""


def _run_server_background(host: str, port: int):
    loom_server.cleanup_runtime_caches()
    httpd = loom_server.ReusableHTTPServer((host, port), loom_server.StudioHandler)
    threading.Thread(target=loom_server.get_local_machine_info, daemon=True).start()
    threading.Thread(target=lambda: loom_server.detect_harnesses(force_refresh=True), daemon=True).start()
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd


def main() -> None:
    parser = argparse.ArgumentParser(description="LoomTrain Windows Desktop App")
    parser.add_argument("--host", default=os.environ.get("LOOMTRAIN_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("LOOMTRAIN_PORT", "8787")))
    parser.add_argument("--lan", action="store_true", help="Bind 0.0.0.0 so Android phones on Wi-Fi can connect")
    parser.add_argument("--browser", action="store_true", help="Open in default browser instead of standalone desktop window")
    args, _ = parser.parse_known_args()

    host = "0.0.0.0" if args.lan else (args.host or "127.0.0.1")
    port = _pick_free_port(args.port)
    httpd = _run_server_background(host, port)
    _wait_health(port, timeout_s=8.0)

    url = f"http://127.0.0.1:{port}/"
    print(f"LoomTrain Windows Studio running at {url}", flush=True)
    if host == "0.0.0.0":
        for ip in loom_server.get_lan_ipv4_addresses():
            print(f"Android Wi-Fi Companion URL -> http://{ip}:{port}", flush=True)

    try:
        # 1. Native Edge WebView2 window via pywebview (preferred standalone experience)
        if not args.browser:
            try:
                import webview  # type: ignore

                window = webview.create_window(
                    "LoomTrain — Visual AI Model Training Studio",
                    url,
                    width=1340,
                    height=860,
                    min_size=(940, 620),
                    text_select=True,
                )
                webview.start(gui="edgechromium")
                return
            except Exception:
                pass

            # 2. Zero-dependency standalone chromeless Edge/Chrome App Window
            browser_bin = _find_chromium_edge()
            if browser_bin:
                profile_dir = loom_server.RUNTIME_DIR / "EdgeAppProfile"
                profile_dir.mkdir(parents=True, exist_ok=True)
                proc = subprocess.Popen([
                    browser_bin,
                    f"--app={url}",
                    f"--user-data-dir={profile_dir}",
                    "--window-size=1340,860",
                    "--no-first-run",
                    "--no-default-browser-check",
                ])
                proc.wait()
                return

        # 3. Fallback: open default browser and keep server alive
        webbrowser.open(url)
        while True:
            time.sleep(1.0)
    except KeyboardInterrupt:
        pass
    finally:
        try:
            loom_server.cleanup_runtime_caches()
            httpd.shutdown()
            httpd.server_close()
        except Exception:
            pass


if __name__ == "__main__":
    main()
