"""Rows for the ablation log on the Google Sheet (tab Best_11_Sparrow_300s, from row 54), computed from raw JSON.

python scripts/sheet_rows.py STORE.json 3 "kind" "time/threads" BASE VARIANT[=description]...
"""
import json, statistics as st, sys, time
SETS = ["9968", "228", "V3207-BLUE", "54304", "PPJ-QJM-002-100CT", "232161", "dev3-105-pcs"]


def verdict(d, se):
    return "Mốc so sánh" if d is None else "Tăng rõ, giữ" if d > 2 * se else "Giảm rõ, loại" if d < -2 * se else "Chưa rõ, không gộp"


def rows(R, machine, kind, setup, base, variants, now=None):
    now, out = now or time.strftime("%H:%M ngày %d/%m"), []
    for tag, text in [(base, "Mốc của máy này")] + variants:
        v = R[tag]
        n = sum(len(x) for x in v.values())
        d = [v[s][k] - R[base][s][k] for s in SETS if s in v and s in R[base] for k in v[s] if k in R[base][s]]
        diff = None if tag == base else st.mean(d)
        se = None if tag == base else st.stdev(d) / len(d) ** .5
        out.append([machine, tag, now, kind, text, setup] + [round(st.mean(v[s].values()), 2) if v.get(s) else "" for s in SETS]
                   + ["" if diff is None else round(diff, 3), "" if se is None else round(se, 3), verdict(diff, se), "" if tag == base else base, n])
    return out


if __name__ == "__main__":
    a = sys.argv
    print(json.dumps(rows(json.load(open(a[1])), int(a[2]), a[3], a[4], a[5], [tuple((x.split("=", 1) + [""])[:2]) for x in a[6:]]), ensure_ascii=False))
