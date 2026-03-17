#!/usr/bin/env python3
"""
dev_up.py - Development server startup script
Spins up both backend and frontend servers, piping logs to console
"""

import os
import socket
import subprocess
from pathlib import Path
import threading
import time

# Colors for log output
COLORS = {
    "backend": "\033[36m",  # Cyan
    "frontend": "\033[33m",  # Yellow
    "system": "\033[32m",   # Green
    "reset": "\033[0m",
    "bold": "\033[1m",
}


def log(service, message):
    """Print colored log message"""
    color = COLORS.get(service, "")
    reset = COLORS["reset"]
    bold = COLORS["bold"]
    print(
        f"{color}[{bold}{service.upper()}{reset}{color}]{reset} {message}", flush=True
    )


def get_local_ip():
    """Get the local IP address of the machine"""
    try:
        # Create a dummy socket to detect preferred interface
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def run_backend():
    """Run FastAPI backend server"""
    backend_dir = Path(__file__).parent.parent / "backend"

    log("backend", "Starting FastAPI server on http://0.0.0.0:8000")

    return subprocess.Popen(
        [
            "uv",
            "run",
            "uvicorn",
            "main:app",
            "--host",
            "0.0.0.0",
            "--port",
            "8000",
            "--reload",
        ],
        cwd=backend_dir,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )


def run_frontend():
    """Run frontend development server"""
    frontend_dir = Path(__file__).parent.parent / "frontend"

    node_modules = frontend_dir / "node_modules"
    if not node_modules.exists():
        log("frontend", "Installing dependencies...")
        subprocess.run(["npm", "install"], cwd=frontend_dir, check=True)

    log("frontend", "Verifying Expo SDK dependencies...")
    env = os.environ.copy()
    env["CI"] = "1"
    subprocess.run(["npx", "expo", "install", "--check"], 
                   cwd=frontend_dir, stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL, env=env)

    log("frontend", "Starting Expo dev server (Metro)...")

    return subprocess.Popen(
        ["npm", "run", "start"],
        cwd=frontend_dir,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )


def stream_output(process, service):
    """Stream output from a process with service prefix"""
    try:
        for line in process.stdout:
            line = line.rstrip()
            if line:
                log(service, line)
    except Exception:
        pass


def main():
    """Main entry point"""
    print(
        f"\n{COLORS['bold']}🎾 Ping Pong Pro - Development Servers{COLORS['reset']}\n"
    )

    local_ip = get_local_ip()
    api_url = f"http://{local_ip}:8000/api"
    os.environ["EXPO_PUBLIC_API_URL"] = api_url

    log("system", f"Detected local IP: {local_ip}")
    log("system", f"Backend API URL: {api_url}")

    backend_proc = None
    frontend_proc = None

    try:
        # Start both servers
        backend_proc = run_backend()
        frontend_proc = run_frontend()

        log("system", "Both servers starting... Press Ctrl+C to stop")
        print()

        # Stream output from both processes
        backend_thread = threading.Thread(
            target=stream_output, args=(backend_proc, "backend"), daemon=True
        )
        frontend_thread = threading.Thread(
            target=stream_output, args=(frontend_proc, "frontend"), daemon=True
        )

        backend_thread.start()
        frontend_thread.start()

        # Wait for both processes
        while backend_proc.poll() is None or frontend_proc.poll() is None:
            time.sleep(0.1)

    except KeyboardInterrupt:
        print(f"\n{COLORS['bold']}Shutting down...{COLORS['reset']}")
    finally:
        # Cleanup
        if backend_proc:
            backend_proc.terminate()
            try:
                backend_proc.wait(timeout=2)
            except:
                backend_proc.kill()

        if frontend_proc:
            frontend_proc.terminate()
            try:
                frontend_proc.wait(timeout=2)
            except:
                frontend_proc.kill()

        log("system", "Servers stopped")


if __name__ == "__main__":
    main()
