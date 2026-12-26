"""Tables of BAO_CAO_GIAI_DOAN_2.md from the result files; the text lives in scripts/gd2_text.md."""
import json, os, statistics as st
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(ROOT, p), encoding="utf-8"))
vn = lambda x, n=2: f"{x:.{n}f}".replace(".", ",")
sg = lambda x: ("+" if x > 0 else "") + vn(x)
R = {tuple(k.split("|")): r for k, r in J("results/benchmark/runs.json").items()}
MODES = {"free_180": "Tự do 180°", "per_set_one_way": "Mỗi bộ 1 chiều", "all_one_way": "Tất cả 1 chiều"}
names = sorted({k[2] for k in R})
seeds = sorted({k[3] for k in R})
get = lambda t, m, n: [R[t, m, n, s] for s in seeds if (t, m, n, s) in R and R[t, m, n, s]["ok"]]
total = lambda t, m, s: sum(R[t, m, n, s]["ideal"] for n in names) / sum(R[t, m, n, s]["fabric"] for n in names) * 100
out = {}
order = sorted(names, key=lambda n: -st.mean(r["util"] for r in get("gd2", "free_180", n)))
rows = []
for n in order:
    c = [n]
    for m in MODES:
        u = [r["util"] for r in get("gd2", m, n)]
        c.append(f"**{vn(st.mean(u))}** ({vn(min(u))}–{vn(max(u))})")
    rows.append("| " + " | ".join(c) + " |")
tot = {m: [total("gd2", m, s) for s in seeds] for m in MODES}
rows.append("| **Chung** | " + " | ".join(f"**{vn(st.mean(t))}** ({vn(min(t))}–{vn(max(t))})" for t in tot.values()) + " |")
out["MODES"] = "\n".join(rows)
rows = []
for n in order:
    a, b = [r["util"] for r in get("gd1", "free_180", n)], [r["util"] for r in get("gd2", "free_180", n)]
    rows.append(f"| {n} | {vn(st.mean(a))} | {vn(st.mean(b))} | {sg(st.mean(b) - st.mean(a))} | {vn(max(a) - min(a))} | {vn(max(b) - min(b))} |")
o = [total("gd1", "free_180", s) for s in seeds]
rows.append(f"| **Chung** | {vn(st.mean(o))} | {vn(st.mean(tot['free_180']))} | {sg(st.mean(tot['free_180']) - st.mean(o))} | {vn(max(o) - min(o))} | {vn(max(tot['free_180']) - min(tot['free_180']))} |")
out["AB"] = "\n".join(rows)
rows = []
for n in order:
    r = max(get("gd2", "free_180", n), key=lambda r: r["util"]); p = r["proposed"]
    rows.append(f"| {n} | {vn(r['util'])} | {vn(r['fabric'])} | {r['markers']} / {r['spreads']} | {p['max_plies_per_spread']} | {p['max_sets_per_marker']} | {p['max_table_length_mm']} | {'; '.join('/'.join(map(str, q)) + f' × {c}' for q, c in r['ratios'])} |")
out["BEST"] = "\n".join(rows)
S = J("results/test_stress/summary.json"); lim = {c["file"][:-5]: c["limits"] for c in J("data_stress/manifest.json")}
g = {}
for r in S: g.setdefault(r["group"], []).append(r["result"] == "PASS")
out["STRESS"] = "\n".join(f"| {k} | {sum(v)}/{len(v)} |" for k, v in g.items()) + f"\n| **Tổng** | **{sum(r['result'] == 'PASS' for r in S)}/{len(S)}** |"
out["NEW3"] = "\n".join(f"| {r['case']} | {'Đạt' if r['result'] == 'PASS' else 'HỎNG'} | {vn(r['util'])}% | {vn(r['gap'], 4)} | {vn(r['wall'], 1)} | {r.get('note', 'tỷ lệ 1/2/2/1').replace('.', ',')} |" for r in S if r["expect"] in ("locked", "ratio"))
A = J("results/test_api.json")
out["API"] = "\n".join(f"| `{r[0]}` | {'Đạt' if r[1] == 'PASS' else 'HỎNG'} |" for r in A); out["API_N"] = f"{sum(r[1] == 'PASS' for r in A)}/{len(A)}"
new = [r for k, r in R.items() if k[0] == "gd2"]
out.update(RUNS=str(len(new)), OK=str(sum(r["ok"] for r in new)), PLANS=f"{sum(r['valid_plans'] for r in new if r['ok'])}/{sum(r['plans'] for r in new if r['ok'])}", MINPLANS=str(min(r["plans"] for r in new if r["ok"])),
           GAP=vn(min(r["gap"] for r in new if r["ok"]), 4), SEC=vn(max(r["sec"] for r in new if r["ok"]), 1),
           N90=str(sum(st.mean(r["util"] for r in get("gd2", "free_180", n)) >= 90 for n in names)), FREE=vn(st.mean(tot["free_180"])), SET=vn(st.mean(tot["per_set_one_way"])), ONE=vn(st.mean(tot["all_one_way"])),
           OLD=vn(st.mean(o)), DIFF=sg(st.mean(tot["free_180"]) - st.mean(o)), SPREAD=vn(max(max(r["util"] for r in get("gd2", m, n)) - min(r["util"] for r in get("gd2", m, n)) for m in MODES for n in names)))
t = open(os.path.join(ROOT, "scripts", "gd2_text.md"), encoding="utf-8").read()
for k, v in out.items(): t = t.replace("{{" + k + "}}", v)
assert "{{" not in t, t[t.index("{{"):][:40]
open(os.path.join(ROOT, "BAO_CAO_GIAI_DOAN_2.md"), "w", encoding="utf-8").write(t)
print({k: out[k] for k in ("RUNS", "OK", "PLANS", "MINPLANS", "GAP", "SEC", "N90", "FREE", "SET", "ONE", "OLD", "DIFF", "SPREAD", "API_N")})
