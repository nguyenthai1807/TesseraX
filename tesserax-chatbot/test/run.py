"""Chạy test trong Chrome hoặc Edge ẩn, ở cỡ máy tính và cỡ hẹp. Tự mở dev_server.py ở cổng riêng.
Cách chạy: python test/run.py"""
import json, os, subprocess, sys, tempfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PORT = 8097
EXES = (r"C:\Program Files\Google\Chrome\Application\chrome.exe", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
exe = next(p for p in EXES if os.path.exists(p))
base = f"http://127.0.0.1:{PORT}/test/"

def results():
    try:
        return json.load(urllib.request.urlopen(base + "results", timeout=2))
    except OSError:
        return None

PARTS = 3  # chia bài kiểm tra cho 3 cửa sổ chạy cùng lúc

def run(job):
    size, part = job; key = f"{size}&{part}/{PARTS}"
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        b = subprocess.Popen([exe, "--headless=new", "--no-first-run", "--remote-debugging-port=0", f"--user-data-dir={d}", f"--window-size={size}", f"{base}?{key}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        end, r = time.time() + 20, None
        while time.time() < end and not r:
            time.sleep(0.4); r = (results() or {}).get(key)
        b.terminate(); b.wait(10)
    if not r:
        at = ((results() or {}).get("dang-chay " + key) or {}).get("at", "chưa mở được trang")
        return 1, f"{key}: không có kết quả sau 20 giây, dừng ở: {at}"
    return r["bad"], "\n  ".join([f"Rộng {r['width']} px, phần {part}: {r['total'] - r['bad']}/{r['total']} đạt", *r["fails"]])

server = subprocess.Popen([sys.executable, str(ROOT / "dev_server.py"), str(PORT)], stdout=subprocess.DEVNULL)
try:
    t0 = time.time()
    while results() is None and time.time() - t0 < 10:  # đợi máy chủ mở cổng rồi mới bật trình duyệt
        time.sleep(0.1)
    with ThreadPoolExecutor() as pool:
        out = list(pool.map(run, [(s, i) for s in ("1366,768", "520,844") for i in range(1, PARTS + 1)]))
finally:
    server.terminate()
print(*(t for _, t in out), sep="\n")
sys.exit(1 if any(n for n, _ in out) else 0)
