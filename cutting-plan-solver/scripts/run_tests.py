"""Runs the solver on data_stress/ or the official sets and prints a pass/fail table.

python scripts/run_tests.py [stress|official] [--time 25] [--jobs 4] [--only text]
A case passes when: right outcome, every exported plan is valid when read back from disk, >= 3 distinct
plans, clearances >= 0.0005 mm, wall time within the budget.
"""
import argparse, glob, json, os, random, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "solver"))
import api
from validator import validate_file

FLAGS = {"mode": "--mode", "max_plies": "--max-plies", "max_sets": "--max-sets", "max_length": "--max-length"}


def fingerprint(path):
    r = json.load(open(path))
    first = {}
    for p in r["placements"]:
        first.setdefault(p["marker_id"], []).append((p["size"], p["piece_id"], tuple(p["vertices"][0])))
    return json.dumps([[m["spreads"], sorted(first[m["marker_id"]])] for m in r["markers"]])


def pick_locks(plan, n, W, rnd):
    """n pieces of marker 1 stay put; the first (a big one) is dragged sideways into its neighbours."""
    pl = [p for p in plan["result"]["placements"] if p["marker_id"] == 1]
    pl.sort(key=lambda p: -api.area(p["vertices"]))
    for _ in range(500):
        big, rest = rnd.choice(pl[:len(pl) // 4]), rnd.sample(pl, n - 1)
        if big in rest:
            continue
        dx, dy = rnd.uniform(40, 200), rnd.uniform(-60, 60)
        moved = {**big, "vertices": [[round(x + dx, 6), round(y + dy, 6)] for x, y in big["vertices"]]}
        if not api.lock_conflicts([moved] + rest, W, None):
            return [moved] + rest
    raise RuntimeError("no lock scenario")


def run_api(case, folder, out, sec, threads):
    """Cases that exercise repack() and solve_fixed_ratio()."""
    path, name, lim, bad = os.path.join(folder, case["file"]), case["file"][:-5], case["limits"], []
    data, t = json.load(open(path, encoding="utf-8")), time.time()
    kw, opt = {}, dict(threads=threads)
    if case["expect"] == "locked":
        base = api.solve_order(data, seconds=sec, **opt)["plans"][0]
        t = time.time()  # the case under test is the repack; making the plan is only its preparation
        locks = pick_locks(base, lim["locks"], data["W"], random.Random(7))
        ans = api.repack(data, base["result"], 1, locks, seconds=sec, **opt)
        kw["locked"] = [{**l, "marker_id": 1} for l in locks]
    else:
        ans = api.solve_fixed_ratio(data, lim["fixed_ratio"], seconds=sec, **opt)
        kw["order"] = lim["fixed_ratio"]
    row = {"case": name, "group": case["group"], "expect": case["expect"], "why": bad, "wall": time.time() - t, "status": ans["status"]}
    if ans["status"] != "OK":
        bad.append(f"{ans['status']}: {ans['reasons'][0]}")
    else:
        api.export(ans, out, name, data)
        e, s = validate_file(path, os.path.join(out, name + ".result.json"), **kw)
        bad += e[:3]
        k = ans["plans"][0]["kpis"]
        row.update(util=k["util"], markers=k["n_markers"], spreads=k["n_spreads"], fabric=k["fabric_m"], plans=len(ans["plans"]), gap=min(s["min_gap"], s["min_edge"]))
        if row["gap"] < 0.0005: bad.append(f"khe {row['gap']:.5f} mm")
        if case["expect"] == "ratio" and ans["plans"][0]["markers"][0]["ratio"] != lim["fixed_ratio"]: bad.append("sai tỷ lệ cỡ")
        if case["expect"] == "locked": row["note"] = f"sơ đồ 1: {base['markers'][0]['length_m']} -> {next(m for m in ans['plans'][0]['markers'] if m['marker_id'] == 1)['length_m']} m"
    if row["wall"] > sec + 1: bad.append(f"quá giờ {row['wall']:.1f}s")
    row["result"] = "FAIL" if bad else "PASS"
    return row


def run(case, folder, out, sec, threads):
    if case["expect"] in ("locked", "ratio"):
        return run_api(case, folder, out, sec, threads)
    path, name, lim = os.path.join(folder, case["file"]), case["file"][:-5], case["limits"]
    row = {"case": name, "group": case["group"], "expect": case["expect"], "why": []}
    cmd = [sys.executable, os.path.join(ROOT, "solver", "run.py"), path, "--out", out, "--time", str(sec), "--threads", str(threads)]
    for k, v in lim.items():
        cmd += [FLAGS[k], str(v)]
    t = time.time()
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    row["wall"] = time.time() - t
    bad = row["why"]
    if row["wall"] > sec + 1:
        bad.append(f"quá giờ {row['wall']:.1f}s")
    if p.returncode == 2:
        rep = json.load(open(os.path.join(out, name + ".report.json"), encoding="utf-8"))
        row["status"] = rep["status"]
        if rep["status"] != "INFEASIBLE" or case["expect"] == "valid":
            bad.append(f"{rep['status']}: {rep['reasons'][0]}")
        if case["expect"] == "infeasible" and "time limit" in rep["reasons"][0]:
            bad.append("từ chối nhưng không chứng minh")
    elif p.returncode:
        bad.append("CRASH " + (p.stderr.strip().splitlines() or ["?"])[-1][:120])
    else:
        rep = json.load(open(os.path.join(out, name + ".report.json"), encoding="utf-8"))
        best = rep["plans"][0]["kpis"]
        row.update(status="OK", util=best["util"], markers=best["n_markers"], spreads=best["n_spreads"], fabric=best["fabric_m"], plans=len(rep["plans"]))
        if case["expect"] == "infeasible":
            bad.append("đáng lẽ không khả thi")
        kw = {"mode": lim.get("mode", "free_180"), "max_plies": lim.get("max_plies"), "max_sets": lim.get("max_sets"), "max_length": lim.get("max_length")}
        files = [os.path.join(out, q["file"]) for q in rep["plans"]] + [os.path.join(out, name + ".result.json")]
        gap = 9
        for f in files:
            e, s = validate_file(path, f, **kw)
            gap = min(gap, s["min_gap"], s["min_edge"])
            if e:
                bad.append(f"{os.path.basename(f)}: {e[0]}")
        row["gap"] = gap
        if case["group"] != "W hẹp" or "exact" not in name:
            if gap < 0.0005: bad.append(f"khe {gap:.5f} mm")
        if len({fingerprint(f) for f in files[:-1]}) < 3:
            bad.append("dưới 3 phương án khác nhau")
    row["result"] = "FAIL" if bad else "PASS"
    return row


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("suite", nargs="?", default="stress", choices=["stress", "official"])
    a.add_argument("--time", type=float, default=25); a.add_argument("--jobs", type=int, default=4); a.add_argument("--only", default="")
    v = a.parse_args()
    if v.suite == "stress":
        folder = os.path.join(ROOT, "data_stress")
        cases = json.load(open(os.path.join(folder, "manifest.json"), encoding="utf-8"))
    else:
        folder = os.path.join(ROOT, "dataset", "dataset-FinalHackathon-main")
        cases = [{"file": os.path.basename(f), "group": "Chính thức", "expect": "valid", "limits": {}} for f in sorted(glob.glob(folder + "/*.json"))]
    cases = [c for c in cases if v.only in c["file"]]
    out = os.path.join(ROOT, "results", "test_" + v.suite)
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(v.jobs) as ex:
        rows = list(ex.map(lambda c: run(c, folder, out, v.time, max(1, os.cpu_count() // v.jobs)), cases))
    print(f"{'case':34}|kết quả|{'mong đợi':10}|sơ đồ|bàn| util% | vải (m) | PA |khe (mm)| giây | ghi chú")
    for r in rows:
        print(f"{r['case']:34}| {r['result']:5} |{r['expect']:10}|{r.get('markers', ''):5}|{r.get('spreads', ''):3}|{r.get('util', r.get('status', '')):7}|{r.get('fabric', ''):9}|{r.get('plans', ''):4}|{r['gap'] if 'gap' in r else 0:8.5f}|{r.get('wall', 0):6.1f}| {'; '.join(r['why']) or r.get('note', '')}")
    n = {k: sum(r["result"] == k for r in rows) for k in ("PASS", "FAIL", "SKIP")}
    print("TỔNG", n)
    json.dump(rows, open(os.path.join(out, "summary.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    sys.exit(bool(n["FAIL"]))
