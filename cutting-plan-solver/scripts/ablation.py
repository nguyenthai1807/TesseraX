"""Ablation gate for the nesting core: fixed size ratios (no COP noise), several seeds, every layout validated.

python scripts/ablation.py run TAG [--env K=V ...] [--time 60] [--jobs 1] [--mode free_180] [--dir solver build]
python scripts/ablation.py show BASE TAG...        paired difference with its standard error
"""
import argparse, json, os, statistics as st, subprocess, sys, threading
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STORE = os.environ.get("ABLATION_STORE") or os.path.join(ROOT, "results", "ablation.json")
CASES = {"9968": (1, 0, 1, 1), "228": (2, 2, 1, 1), "V3207-BLUE": (1, 1, 1, 1), "54304": (2, 2, 0, 1), "PPJ-QJM-002-100CT": (1, 2, 2, 1), "232161": (2, 2, 1, 1), "dev3-105-pcs": (15,)}
load = lambda: json.load(open(STORE)) if os.path.exists(STORE) else {}


def one(name, mode, sec, threads, seed):
    sys.path.insert(0, os.environ.get("SOLVER_DIR") or os.path.join(ROOT, "solver"))
    import api
    d = json.load(open(os.path.join(ROOT, "dataset/dataset-FinalHackathon-main", name + ".json"), encoding="utf-8"))
    r = api.solve_fixed_ratio(d, {z: n for z, n in zip(d["order"], CASES[name]) if n}, mode=mode, seconds=sec, threads=threads, seed=seed)
    print(json.dumps({"ok": r["status"] == "OK", "util": r["plans"][0]["kpis"]["util"] if r["plans"] else 0, "why": r["reasons"]}))


def show(base, tags):
    R = load()
    print(f"{'':20}{base:>9}" + "".join(f"{t:>16}" for t in tags))
    tot = {t: [] for t in tags}
    for n in CASES:
        b = R[base].get(n, {})
        if not b:
            continue
        line = f"{n:20}{st.mean(b.values()):9.2f}"
        for t in tags:
            v = R[t].get(n, {})
            c = [k for k in b if k in v]
            tot[t] += [v[k] - b[k] for k in c]
            line += f"{st.mean(v.values()):9.2f} {st.mean(v[k] - b[k] for k in c):+6.2f}" if c else " " * 16
        print(line)
    print("CHÊNH TRUNG BÌNH ± sai số chuẩn: " + "   ".join(f"{t} {st.mean(d):+.3f} ± {st.stdev(d) / len(d) ** .5:.3f}" for t, d in tot.items()))


if __name__ == "__main__":
    if sys.argv[1] == "one":
        one(sys.argv[2], sys.argv[3], float(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6])); sys.exit()
    if sys.argv[1] == "show":
        show(sys.argv[2], sys.argv[3:]); sys.exit()
    a = argparse.ArgumentParser()
    a.add_argument("cmd"); a.add_argument("tag"); a.add_argument("--env", nargs="*", default=[]); a.add_argument("--time", type=float, default=60)
    a.add_argument("--jobs", type=int, default=1); a.add_argument("--seeds", type=int, nargs="+", default=[1, 2, 3]); a.add_argument("--mode", default="free_180"); a.add_argument("--only", nargs="+", default=list(CASES)); a.add_argument("--dir", help="folder of the solver build to test")
    v = a.parse_args()
    env = {**os.environ, **dict(e.split("=") for e in v.env), **({"SOLVER_DIR": v.dir} if v.dir else {})}
    lock, bad = threading.Lock(), []

    def go(k):
        n, s = k
        p = subprocess.run([sys.executable, __file__, "one", n, v.mode, str(v.time), str(os.cpu_count() // v.jobs), str(s)], capture_output=True, text=True, env=env)
        r = json.loads(p.stdout.splitlines()[-1]) if p.stdout.strip() else {"ok": False, "why": p.stderr[-200:]}
        with lock:
            if not r["ok"]:
                bad.append((k, r["why"])); return
            R = load(); R.setdefault(v.tag, {}).setdefault(n, {})[str(s)] = r["util"]; json.dump(R, open(STORE, "w"))
    with ThreadPoolExecutor(v.jobs) as ex:
        list(ex.map(go, [(n, s) for s in v.seeds for n in CASES if n in v.only]))
    print(v.tag, "xong; lỗi:", bad)
