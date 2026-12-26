"""Minimal native Windows Desktop wrapper for TesseraX (Edge WebView2 + embedded static server)."""
import ctypes
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import mimetypes
import os
from pathlib import Path
import sys
import threading

# Ensure standard JS/CSS/JSON MIME types even when Windows Registry overrides .js
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/json", ".json")


def resolve_dist_dir() -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1] / "frontend"))
    dist = base / "dist"
    if not dist.is_dir():
        raise FileNotFoundError(f"Bundled frontend not found at {dist}")
    return dist


def resolve_icon_path() -> str | None:
    candidates = [
        Path(getattr(sys, "_MEIPASS", "")) / "tesserax.ico",
        Path(__file__).resolve().parent / "tesserax.ico",
    ]
    for path in candidates:
        if path.is_file():
            return str(path)
    return None


class QuietStaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        return

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def start_local_server(dist_dir: Path) -> tuple[ThreadingHTTPServer, str]:
    handler = partial(QuietStaticHandler, directory=str(dist_dir))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{port}/"


def main() -> int:
    dist_dir = resolve_dist_dir()
    server, url = start_local_server(dist_dir)

    if "--smoke-test" in sys.argv:
        import urllib.request

        with urllib.request.urlopen(url, timeout=5) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
            assert resp.status == 200 and "TesseraX" in body, f"Unexpected response: {resp.status}"
        server.shutdown()
        return 0

    import webview

    if sys.platform == "win32":
        try:
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("TesseraX.Desktop.2.0")
        except Exception:
            pass

    icon_path = resolve_icon_path()
    try:
        webview.create_window(
            "TesseraX Desktop",
            url,
            width=1360,
            height=860,
            min_size=(960, 640),
        )
        webview.start(gui="edgechromium", icon=icon_path)
    finally:
        server.shutdown()
    return 0


if __name__ == "__main__":
    os.environ.setdefault("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF070D18")
    raise SystemExit(main())
