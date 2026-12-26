"""Collect the deep runs of the three machines, re-validate the best files, and write BAO_CAO_GIAI_DOAN_3.md.

python scripts/make_report_gd3.py DEEP_DIR ABLATION_MAY1 MAY2 MAY3     prints the sheet rows as JSON too
"""
import glob, json, os, statistics as st, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "solver"), os.path.join(ROOT, "scripts")]
from validator import validate_file
from sheet_rows import SETS
vn = lambda x, n=2: f"{x:.{n}f}".replace(".", ",")
sg = lambda x, n=2: ("+" if x > 0 else "") + vn(x, n).replace("-", "−")
deep, abl = sys.argv[1], [json.load(open(p)) for p in sys.argv[2:5]]
OLD_SHEET = dict(zip("228 232161 282626 44720 54304 9968 IN51 PPJ-QJM-002-100CT V3207-BLUE Z80252 dev3-105-pcs".split(), (81.68, 85.92, 89.11, 87.48, 87.17, 82.01, 86.27, 85.4, 84.1, 88.64, 95.48)))
rows, sheet, F, I, one = [], [], 0, 0, []
for i, n in enumerate(OLD_SHEET):
    data = os.path.join(ROOT, "dataset", "dataset-FinalHackathon-main", n + ".json")
    # best valid result: the frozen solver's deep runs against the earlier 300 s result
    cand = [("chốt", x) for x in glob.glob(os.path.join(deep, "may*", n + ".result.json"))] + [("cũ", os.path.join(ROOT, "results", "free_180", n + ".result.json"))]
    checked = [(validate_file(data, x), kind, x) for kind, x in cand]
    checked = [(s["util"], kind, x, s) for (e, s), kind, x in checked if not e]
    _, src, path, s = max(checked, key=lambda t: t[0])
    f = [path]
    allruns = {}
    for rj in glob.glob(os.path.join(deep, "may*", "runs.json")):
        allruns.update({k: r for k, r in json.load(open(rj)).items() if k.split("|")[0] == n})
    runs = allruns
    good = [r["util"] for r in runs.values() if r["ok"]] or [s["util"]]
    rep = json.load(open(f[0].replace(".result.", ".report."), encoding="utf-8"))
    p = rep["plans"][0]
    k = p.get("kpis") or {**p, "marker_lengths_m": [m["length_m"] for m in p["markers"]]}
    old = json.load(open(os.path.join(ROOT, "results", "free_180", n + ".report.json")))["plans"][0]
    F, I = F + s["fabric_m"], I + s["ideal_m"]
    one.append((s["ideal_m"], st.mean(good)))
    plan = "; ".join("/".join(map(str, m["ratio"].values())) + f" × {m['plies']}l" for m in p["markers"])
    rows.append((s["util"], n + ("" if src == "chốt" else " (cũ)"), old["util"], good, sum(not r["ok"] for r in runs.values()), s, k, plan, len(runs)))
    j = i + 2
    sheet.append([i, n + ".json", "FREE_180", sum(rep_o for rep_o in json.load(open(data))["order"].values()), None, f"{k['n_markers']} / {k['n_spreads']}", round(s["fabric_m"], 3), round(s["ideal_m"], 3), f"=G{j}-H{j}", f"=ROUND(H{j}/G{j}*100;2)",
                  round(min(s["min_gap"], s["min_edge"]), 5), rep["runtime_s"], "✅", p["name"], "TesseraX Sparrow-NFP v2" if src == "chốt" else "TesseraX Sparrow-NFP v1", f"{plan} | " + (f"tốt nhất trong {len(good)} lần chạy 300 giây" if src == "chốt" else "lần chạy 300 giây trước vẫn tốt nhất"), OLD_SHEET[n], f"=J{j}-Q{j}"])
rows.sort(reverse=True)
T = "\n".join(f"| {n} | {vn(OLD_SHEET[n.split(" ")[0]])} | {vn(o)} | **{vn(u)}** | {vn(st.mean(g)) if cnt else '–'} | {vn(min(g)) + '–' + vn(max(g)) if cnt else '–'} | {cnt} | {'Đạt' if u >= 90 else 'Chưa'} | {vn(s['fabric_m'])} |" for u, n, o, g, b, s, k, plan, cnt in rows)
avg = I / sum(i / (u / 100) for i, u in one) * 100
P = "\n".join(f"| {n} | {k['n_markers']} / {k['n_spreads']} | {plan} | {', '.join(vn(x) for x in k['marker_lengths_m'])} |" for u, n, o, g, b, s, k, plan, cnt in rows)


def ab(R, base, tag):
    d = [R[tag][n][k] - R[base][n][k] for n in SETS if n in R[tag] and n in R[base] for k in R[tag][n] if k in R[base][n]]
    return st.mean(d), st.stdev(d) / len(d) ** .5, len(d)


A = []
for m, R, base, tag, text in ((1, abl[0], "gd2", "m1", "Mục 1: siết sai số nở 0,05 mm, khe 0,0008 mm, chia đôi trọng số GLS"), (1, abl[0], "m1", "m1+ruin", "Mục 3: Ruin & Recreate 4–8 mảnh"), (1, abl[0], "m1", "m1+xswap", "Mục 3: hoán đổi cùng chi tiết khác cỡ"),
                              (1, abl[0], "m1", "m1+strips", "Mục 2c: ép dải dài sát biên"), (2, abl[1], "m1", "m1+islands", "Mục 2: mô hình đảo 4 chiến lược, có di cư"), (2, abl[1], "m1", "m1+chase", "Bổ sung: các luồng đuổi theo bố cục tốt nhất"),
                              (2, abl[1], "m1", "m1+islands+chase", "Mô hình đảo kèm đuổi theo"), (3, abl[2], "mj_moc", "mj_major", "Mục 2b: Major-First 2 pha toàn luồng (3 bộ)"), (3, abl[2], "set_m1", "set_flip", "Mục 3: Set-Flip, chế độ mỗi bộ 1 chiều")):
    d, e, n = ab(R, base, tag)
    A.append(f"| {text} | {m} | {sg(d)} ± {vn(e)} | {n} | {'Tăng rõ, giữ' if d > 2 * e else 'Giảm rõ, loại' if d < -2 * e else 'Không rõ, không gộp'} |")
head = "| Bộ | " + " | ".join(t for t in ("gd2", "m1", "m1+ruin", "m1+xswap", "m1+strips")) + " |\n|---|---|---|---|---|---|\n"
D1 = head + "\n".join(f"| {n} | " + " | ".join(vn(st.mean(abl[0][t][n].values())) for t in ("gd2", "m1", "m1+ruin", "m1+xswap", "m1+strips")) + " |" for n in SETS)
D2 = "| Bộ | m1 | m1+chase | m1+islands | m1+islands+chase |\n|---|---|---|---|---|\n" + "\n".join(f"| {n} | " + " | ".join(vn(st.mean(abl[1][t][n].values())) for t in ("m1", "m1+chase", "m1+islands", "m1+islands+chase")) + " |" for n in SETS)
v = dict(BEST=T, PLANS=P, ABL="\n".join(A), D1=D1, D2=D2, TOTAL=vn(I / F * 100), AVG=vn(avg), FAB=vn(F), N90=str(sum(r[0] >= 90 for r in rows)), RUNS=str(sum(r[8] for r in rows)), BADRUNS=str(sum(r[4] for r in rows)),
         NEED90=vn(max(0, F - I / 0.9), 1), BELOW=", ".join(f"{r[1]} ({vn(r[0])}%)" for r in rows if r[0] < 90) or "không có", DOLD=sg(I / F * 100 - 89.127))
t = open(os.path.join(ROOT, "scripts", "gd3_text.md"), encoding="utf-8").read()
for k_, x in v.items():
    t = t.replace("{{" + k_ + "}}", x)
assert "{{" not in t, t[t.index("{{"):][:40]
open(os.path.join(ROOT, "BAO_CAO_GIAI_DOAN_3.md"), "w", encoding="utf-8").write(t)
json.dump(sheet, open(os.path.join(ROOT, "results", "sheet_gd3.json"), "w", encoding="utf-8"), ensure_ascii=False)
print({k_: v[k_] for k_ in ("TOTAL", "AVG", "N90", "RUNS", "BADRUNS", "FAB", "NEED90", "BELOW")})
