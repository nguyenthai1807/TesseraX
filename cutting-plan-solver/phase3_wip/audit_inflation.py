"""How much area the outward outline simplification adds, per dataset and tolerance."""
import glob, json, os, subprocess, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOL = [0.1, 0.05, 0.02, 0.01, 0.0001]
print(f"{'dataset':20}" + "".join(f"| {t} mm: phình % / đỉnh TB / mảnh lồi TB " for t in TOL))
for f in sorted(glob.glob(os.path.join(ROOT, "dataset/dataset-FinalHackathon-main/*.json"))):
    d, row = json.load(open(f, encoding="utf-8")), []
    P = d["pieces"]
    for t in TOL:
        txt = f"{d['W']} free_180 1 1 0.85 {t} 0 {len(P)}\n" + "\n".join(f"{len(p['vertices'])} 0 " + " ".join(f"{x} {y}" for x, y in p["vertices"]) for p in P) + "\n"
        o = subprocess.run([os.path.join(ROOT, "solver/core/nest.exe")], input=txt, capture_output=True, text=True, env={**os.environ, "NEST_AUDIT": "1"})
        r = [list(map(float, l.split())) for l in o.stdout.splitlines()]
        w = [p["quantity"] * d["order"].get(p["size"], 0) for p in P]
        a, b = sum(x[0] * k for x, k in zip(r, w)), sum(x[1] * k for x, k in zip(r, w))
        row.append(f"| {100 * (b / a - 1):7.4f}% / {sum(x[3] for x in r) / len(r):5.1f} / {sum(x[4] for x in r) / len(r):4.1f}" + (" WARN" if "WARN" in o.stderr else ""))
    print(f"{os.path.basename(f)[:-5]:20}" + "".join(f"{x:34}" for x in row), "gốc", round(sum(x[2] for x in r) / len(r), 1))
