"""Official sets x orientation modes x seeds. Resumable: finished runs in results/benchmark/runs.json are kept.

python scripts/benchmark.py [--time 45] [--seeds 1 2 3] [--jobs 4] [--solver path/to/run.py --tag name --modes free_180]
"""
import argparse, glob, json, os, subprocess, sys, threading
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "solver"))
from validator import validate_file

a = argparse.ArgumentParser()
a.add_argument("--time", type=float, default=45); a.add_argument("--jobs", type=int, default=4); a.add_argument("--seeds", type=int, nargs="+", default=[1, 2, 3])
a.add_argument("--modes", nargs="+", default=["free_180", "per_set_one_way", "all_one_way"]); a.add_argument("--solver", default=os.path.join(ROOT, "solver", "run.py")); a.add_argument("--tag", default="gd2"); a.add_argument("--only", nargs="+", help="dataset names")
v = a.parse_args()
base = os.path.join(ROOT, "results", "benchmark")
os.makedirs(base, exist_ok=True)
store, lock = os.path.join(base, "runs.json"), threading.Lock()
done = json.load(open(store)) if os.path.exists(store) else {}


def go(k):
    tag, mode, name, seed = k
    key, out = "|".join(map(str, k)), os.path.join(base, tag, mode, f"seed{seed}")
    if key in done:
        return
    data = os.path.join(ROOT, "dataset", "dataset-FinalHackathon-main", name + ".json")
    p = subprocess.run([sys.executable, v.solver, data, "--mode", mode, "--time", str(v.time), "--threads", str(max(1, os.cpu_count() // v.jobs)), "--seed", str(seed), "--out", out], capture_output=True, text=True, encoding="utf-8", errors="replace")
    r = {"ok": False}
    if p.returncode == 0:
        rep = json.load(open(os.path.join(out, name + ".report.json"), encoding="utf-8"))
        b = rep["plans"][0]
        q = b.get("kpis", b)
        e, s = validate_file(data, os.path.join(out, name + ".result.json"), mode=mode)
        r = {"ok": not e and rep["runtime_s"] <= v.time, "errors": e[:3], "plans": len(rep["plans"]), "valid_plans": sum(x["valid"] for x in rep["plans"]), "util": s["util"], "fabric": s["fabric_m"], "ideal": s["ideal_m"],
             "gap": min(s["min_gap"], s["min_edge"]), "sec": rep["runtime_s"], "markers": q["n_markers"], "spreads": q["n_spreads"], "proposed": b["proposed"], "ratios": [[list(m["ratio"].values()), m["plies"]] for m in b["markers"]]}
    else:
        r["err"] = (p.stdout + p.stderr)[-300:]
    with lock:
        done[key] = r
        json.dump(done, open(store, "w"))
        print(key, round(r.get("util", 0), 2), "OK" if r["ok"] else "FAIL", flush=True)


names = [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(ROOT, "dataset", "dataset-FinalHackathon-main", "*.json")))]
names = [n for n in names if not v.only or n in v.only]
with ThreadPoolExecutor(v.jobs) as ex:
    list(ex.map(go, [(v.tag, m, n, s) for s in v.seeds for m in v.modes for n in names]))
print("runs", sum(k.startswith(v.tag + "|") for k in done), "failed", [k for k, r in done.items() if not r["ok"]])
