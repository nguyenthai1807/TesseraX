"""Máy chủ chạy thử: phục vụ file tĩnh và giả lập POST /api/chat (SSE) cho test. Không phải backend thật.
Chạy: python dev_server.py [cổng]. Chỉ nghe trên máy này."""
import json, sys, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent

class H(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}
    last = {}
    results = {}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path in ("/test/last-request", "/test/results"):
            b = json.dumps(H.last if self.path.endswith("request") else H.results).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
        elif self.path == "/":
            self.send_response(302); self.send_header("Location", "/demo/"); self.end_headers()
        else:
            super().do_GET()

    def do_POST(self):
        body = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 6_000_000)) or b"{}")
        if self.path == "/test/result":
            H.results[body.get("run", "")] = body
            self.send_response(204); self.end_headers(); return
        if not self.path.startswith("/api/chat"):
            return self.send_error(404)
        H.last = body
        case = self.path.partition("?case=")[2]
        if case == "429":
            self.send_response(429); self.send_header("Retry-After", "7"); self.send_header("Content-Length", "0"); self.end_headers(); return
        if case == "500":
            return self.send_error(500)
        self.send_response(200); self.send_header("Content-Type", "text/event-stream; charset=utf-8"); self.end_headers()
        def ev(name, data, nl="\n"):
            return f"event: {name}{nl}data: {json.dumps(data, ensure_ascii=False)}{nl}{nl}".encode()
        def out(b):
            self.wfile.write(b); self.wfile.flush()
        try:
            if case == "idle":
                out(b": giu ket noi\n\n"); time.sleep(3); return
            if case in ("refused_safety", "refused_out_of_scope"):
                out(ev("status", {"status": case}) + ev("done", {"message_id": "m", "is_ai_generated": True})); return
            nl = "\r\n" if case == "crlf" else "\n"
            raw = ev("status", {"status": "answered"}, nl) + b"".join(ev("token", {"text": t}, nl) for t in ("Độ rộng ", "khổ vải ", "được đọc từ `W`."))
            if case != "cut":
                raw += ev("done", {"message_id": "m1", "is_ai_generated": True, "sources": [{"title": "Khổ vải"}]}, nl)
            for i in range(0, len(raw), 7):  # cắt cả giữa ký tự tiếng Việt
                out(raw[i:i + 7]); time.sleep(0.002)
        except (BrokenPipeError, ConnectionError):
            pass

    def log_message(self, *a):
        pass

class Server(ThreadingHTTPServer):
    # Mặc định chỉ xếp hàng 5 kết nối. Trình duyệt tải nhiều file cùng lúc sẽ bị từ chối và trang trắng.
    request_queue_size = 128
    daemon_threads = True

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8090
    print(f"http://127.0.0.1:{port}/demo/  va  http://127.0.0.1:{port}/test/", flush=True)
    Server(("127.0.0.1", port), partial(H, directory=str(ROOT))).serve_forever()
