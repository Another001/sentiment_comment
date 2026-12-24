#!/usr/bin/env python3
"""Cross-platform one-click launcher for GameReview Sentiment Desk (Next.js + FastAPI).

Starts both FastAPI Backend and Next.js Frontend, opens the browser automatically,
and shuts down cleanly on Ctrl+C.
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
BACKEND_DIR = REPO_ROOT / "backend"
FRONTEND_DIR = REPO_ROOT / "frontend"

REQUIRED_BACKEND_MODULES = (
    "fastapi",
    "uvicorn",
    "pydantic",
    "multipart",
    "sklearn",
    "joblib",
    "pandas",
    "numpy",
    "nltk",
    "symspellpy",
    "google_play_scraper",
)


def _npm_command() -> str:
    return "npm.cmd" if os.name == "nt" else "npm"


def _ensure_backend_deps() -> None:
    missing = [mod for mod in REQUIRED_BACKEND_MODULES if importlib.util.find_spec(mod) is None]
    if missing:
        print(
            f"[launcher] Thiếu thư viện Python ({', '.join(missing)}) — đang cài backend/requirements.txt..."
        )
        subprocess.run(
            [
                sys.executable,
                "-m",
                "pip",
                "install",
                "-r",
                str(BACKEND_DIR / "requirements.txt"),
            ],
            cwd=str(REPO_ROOT),
            check=True,
        )


def _ensure_nltk_data() -> None:
    import nltk

    required = (
        ("taggers/averaged_perceptron_tagger_eng", "averaged_perceptron_tagger_eng"),
        ("corpora/wordnet", "wordnet"),
        ("corpora/omw-1.4", "omw-1.4"),
    )
    missing = []
    for resource_path, pkg in required:
        try:
            nltk.data.find(resource_path)
        except LookupError:
            missing.append(pkg)
    if missing:
        print(f"[launcher] Đang tải dữ liệu NLTK còn thiếu ({', '.join(missing)})...")
        for pkg in missing:
            nltk.download(pkg, quiet=True)


def _ensure_frontend_deps() -> None:
    node_modules = FRONTEND_DIR / "node_modules"
    if not node_modules.is_dir():
        if shutil.which(_npm_command()) is None:
            raise RuntimeError("Không tìm thấy Node.js / npm. Hãy cài Node.js >= 20.")
        print("[launcher] Chưa có frontend/node_modules — đang chạy npm install...")
        subprocess.run([_npm_command(), "install"], cwd=str(FRONTEND_DIR), check=True)


def _wait_http_ok(
    url: str,
    label: str,
    timeout: float = 45.0,
    proc: subprocess.Popen[bytes] | None = None,
) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc is not None and proc.poll() is not None:
            print(f"[launcher] {label} thoát sớm với mã lỗi {proc.returncode}.")
            return False
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if 200 <= resp.status < 400:
                    print(f"[launcher] {label} sẵn sàng ({url})")
                    return True
        except (OSError, urllib.error.URLError):
            time.sleep(0.5)
    return False


def _terminate_processes(*procs: subprocess.Popen[bytes]) -> None:
    for proc in procs:
        if proc.poll() is None:
            proc.terminate()
    for proc in procs:
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=2)


def _spawn_services(
    dev: bool, backend_port: int, frontend_port: int
) -> tuple[subprocess.Popen[bytes], subprocess.Popen[bytes]]:
    if shutil.which("node") is None:
        raise RuntimeError("Không tìm thấy 'node'. Hãy cài Node.js >= 20.")

    next_bin = FRONTEND_DIR / "node_modules" / "next" / "dist" / "bin" / "next"
    if not next_bin.is_file():
        raise RuntimeError(
            f"Không tìm thấy Next.js CLI tại {next_bin}. Hãy chạy 'npm install' trong frontend/."
        )

    use_dev = dev or not (FRONTEND_DIR / ".next" / "BUILD_ID").is_file()
    next_mode = "dev" if use_dev else "start"

    env_api = {**os.environ, "PYTHONPATH": str(BACKEND_DIR)}
    env_web = {
        **os.environ,
        "API_INTERNAL_URL": f"http://127.0.0.1:{backend_port}",
    }

    print(f"[launcher] Đang khởi động FastAPI Backend (http://127.0.0.1:{backend_port})...")
    api_proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(backend_port),
        ],
        cwd=str(BACKEND_DIR),
        env=env_api,
    )

    frontend_url = f"http://localhost:{frontend_port}"
    print(f"[launcher] Đang khởi động Next.js Frontend ({next_mode}, {frontend_url})...")
    web_proc = subprocess.Popen(
        ["node", str(next_bin), next_mode, "-p", str(frontend_port)],
        cwd=str(FRONTEND_DIR),
        env=env_web,
    )
    return api_proc, web_proc


def main() -> int:
    parser = argparse.ArgumentParser(
        description="One-click launcher for GameReview Sentiment Desk (Next.js + FastAPI)."
    )
    parser.add_argument(
        "--dev", action="store_true", help="Chạy Next.js ở chế độ dev hot-reload."
    )
    parser.add_argument(
        "--no-browser", action="store_true", help="Không tự động mở trình duyệt."
    )
    parser.add_argument(
        "--backend-port", type=int, default=8000, help="Cổng FastAPI Backend (mặc định 8000)."
    )
    parser.add_argument(
        "--frontend-port", type=int, default=3000, help="Cổng Next.js Frontend (mặc định 3000)."
    )
    args = parser.parse_args()

    _ensure_backend_deps()
    _ensure_nltk_data()
    _ensure_frontend_deps()

    api_proc, web_proc = _spawn_services(
        dev=args.dev,
        backend_port=args.backend_port,
        frontend_port=args.frontend_port,
    )
    shutdown_requested = False

    def _request_shutdown(*_args: object) -> None:
        nonlocal shutdown_requested
        shutdown_requested = True

    prev_sigterm = None
    if hasattr(signal, "SIGTERM"):
        prev_sigterm = signal.signal(signal.SIGTERM, _request_shutdown)

    backend_health_url = f"http://127.0.0.1:{args.backend_port}/api/v1/healthz"
    frontend_url = f"http://localhost:{args.frontend_port}"

    try:
        if not _wait_http_ok(backend_health_url, "FastAPI Backend", timeout=45.0, proc=api_proc):
            if api_proc.poll() is not None:
                return api_proc.returncode or 1
            print("[launcher] Cảnh báo: Backend mất nhiều thời gian khởi động hơn dự kiến.")
        if _wait_http_ok(frontend_url, "Next.js Frontend", timeout=45.0, proc=web_proc):
            print(f"\n=== GameReview Sentiment Desk đang chạy tại {frontend_url} ===")
            print("Nhấn Ctrl+C hoặc đóng cửa sổ này để tắt ứng dụng.\n")
            if not args.no_browser:
                webbrowser.open(frontend_url)
        elif web_proc.poll() is not None:
            return web_proc.returncode or 1

        while not shutdown_requested and api_proc.poll() is None and web_proc.poll() is None:
            time.sleep(0.5)

        if shutdown_requested:
            print("\n[launcher] Đang tắt GameReview Sentiment Desk...")
            return 0
        return api_proc.returncode or web_proc.returncode or 1
    except KeyboardInterrupt:
        print("\n[launcher] Đang tắt GameReview Sentiment Desk...")
        return 0
    finally:
        if prev_sigterm is not None and hasattr(signal, "SIGTERM"):
            signal.signal(signal.SIGTERM, prev_sigterm)
        _terminate_processes(web_proc, api_proc)


if __name__ == "__main__":
    raise SystemExit(main())
