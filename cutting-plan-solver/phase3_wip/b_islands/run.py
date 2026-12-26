"""Command line on top of api.py.

run.py data.json                          automatic cutting plan
run.py data.json --ratio S=1,M=2          one marker with this ratio (--ratio auto: suggest one)
run.py data.json --angle FL=0 --angle M/FR=180     per-piece angle locks
"""
import time

STARTED = time.time()  # imports count against the time budget of a command-line run
import argparse, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import api


def angle(text):
    who, deg = text.rsplit("=", 1)
    size, _, pid = who.rpartition("/")
    return {"piece_id": pid, "angle": int(deg), **({"size": size} if size else {})}


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("dataset"); a.add_argument("--out", default=os.path.join(HERE, "..", "results"))
    a.add_argument("--mode", default="free_180", choices=api.MODES)
    a.add_argument("--preset", default="standard", choices=api.PRESETS); a.add_argument("--time", type=float, help="seconds, overrides --preset")
    a.add_argument("--threads", type=int); a.add_argument("--seed", type=int, default=1)
    a.add_argument("--max-plies", type=int); a.add_argument("--max-sets", type=int); a.add_argument("--max-length", type=float)
    a.add_argument("--ratio"); a.add_argument("--angle", action="append", type=angle, default=[])
    v = a.parse_args()
    data = json.load(open(v.dataset, encoding="utf-8"))
    kw = dict(mode=v.mode, max_sets=v.max_sets, max_length=v.max_length, angle_locks=v.angle, preset=v.preset, seconds=v.time, threads=v.threads, seed=v.seed)
    if v.ratio:
        r = None if v.ratio == "auto" else {k: int(n) for k, n in (x.split("=") for x in v.ratio.split(","))}
        ans = api.solve_fixed_ratio(data, r, **kw)
    else:
        ans = api.solve_order(data, max_plies=v.max_plies, started=STARTED, **kw)
    name = os.path.splitext(os.path.basename(v.dataset))[0]
    api.export(ans, v.out, name, data)
    for x in ans["alerts"]:
        print("ALERT:", x)
    if ans["status"] != "OK":
        print(f"{name}: {ans['status']} ({ans['runtime_s']} s)", *ans["reasons"], sep="\n  - ")
        sys.exit(2)
    print(f"{'dataset':22}|valid|markers|spreads| util% | fabric_m | runtime_s | plan")
    for p in ans["plans"]:
        k = p["kpis"]
        desc = "; ".join("/".join(map(str, m["ratio"].values())) + f"x{m['plies']} ({m['util']}%)" for m in p["markers"])
        print(f"{name:22}|{str(p['valid']):5}|{k['n_markers']:7}|{k['n_spreads']:7}|{k['util']:7}|{k['fabric_m']:10}|{ans['runtime_s']:11}| {p['name']}: {desc}")
        for e in p["errors"][:5]:
            print("   !!", e)
