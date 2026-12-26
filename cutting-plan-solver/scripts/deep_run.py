"""Deep runs of the frozen solver, split over three machines. Keeps the best valid result of every dataset.

python scripts/deep_run.py --machine 1 --until 04:00        (resumes when started again)
Output: results/deep/mayN/runs.json (every run) and <dataset>.result.json / .report.json (best run only).
"""
import argparse, json, os, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "solver"))
from validator import validate_file

# datasets below 90 % get more seeds; listed twice as often as the others
WORK = {1: (["232161", "54304"], ["282626", "IN51"]), 2: (["228", "V3207-BLUE"], ["44720", "dev3-105-pcs"]), 3: (["9968", "PPJ-QJM-002-100CT"], ["Z80252"])}
a = argparse.ArgumentParser()
a.add_argument("--machine", type=int, required=True, choices=WORK); a.add_argument("--time", type=float, default=300)
a.add_argument("--until", default="04:00", help="local time after which no run may end"); a.add_argument("--seeds", type=int, default=9)
v = a.parse_args()
out = os.path.join(ROOT, "results", "deep", f"may{v.machine}")
os.makedirs(out, exist_ok=True)
store = os.path.join(out, "runs.json")
runs = json.load(open(store)) if os.path.exists(store) else {}
h, m = map(int, v.until.split(":"))
t = time.localtime()
end = time.mktime((t.tm_year, t.tm_mon, t.tm_mday, h, m, 0, 0, 0, -1))
weak, strong = WORK[v.machine]
queue = [(n, s) for s in range(1, v.seeds + 1) for n in weak + (strong if s % 2 else [])]
for name, seed in queue:
    key = f"{name}|{seed}"
    if key in runs:
        continue
    if time.time() + v.time > end:
        break
    data, tmp = os.path.join(ROOT, "dataset", "dataset-FinalHackathon-main", name + ".json"), os.path.join(out, "tmp")
    p = subprocess.run([sys.executable, os.path.join(ROOT, "solver", "run.py"), data, "--time", str(v.time), "--seed", str(seed), "--out", tmp], capture_output=True, text=True, encoding="utf-8", errors="replace")
    r = {"ok": False, "why": (p.stdout + p.stderr)[-300:]}
    if p.returncode == 0:
        e, s = validate_file(data, os.path.join(tmp, name + ".result.json"))
        rep = json.load(open(os.path.join(tmp, name + ".report.json"), encoding="utf-8"))
        r = {"ok": not e, "errors": e[:3], "util": round(s["util"], 4), "fabric_m": round(s["fabric_m"], 4), "ideal_m": round(s["ideal_m"], 4),
             "min_gap": round(min(s["min_gap"], s["min_edge"]), 5), "sec": rep["runtime_s"], "seed": seed, "finished": time.strftime("%H:%M")}
        best = max([x["util"] for k, x in runs.items() if k.startswith(name + "|") and x["ok"]], default=0)
        if r["ok"] and r["util"] > best:
            for ext in (".result.json", ".report.json"):
                shutil.copy(os.path.join(tmp, name + ext), os.path.join(out, name + ext))
    runs[key] = r
    json.dump(runs, open(store, "w"), indent=0)
    print(time.strftime("%H:%M"), key, r.get("util"), "OK" if r["ok"] else r, flush=True)
shutil.rmtree(os.path.join(out, "tmp"), ignore_errors=True)
print("\n| Bộ | Tốt nhất (%) | Các lần chạy |\n|---|---|---|")
for n in weak + strong:
    u = [x["util"] for k, x in runs.items() if k.startswith(n + "|") and x["ok"]]
    print(f"| {n} | {max(u, default=0):.2f} | {', '.join(f'{x:.2f}' for x in u)} |")
