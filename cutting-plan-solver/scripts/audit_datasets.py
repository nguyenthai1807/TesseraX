"""Step 0: read-only audit of every dataset (final + legacy). Writes audit.json and audit_svgs/."""
import collections, glob, json, math, os, sys
from concurrent.futures import ProcessPoolExecutor
from functools import reduce

from shapely.geometry import Polygon

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FINAL, LEGACY = "dataset/dataset-FinalHackathon-main/*.json", "dataset/ITHackathon-old/train/*.json"
U = 0.8             # density used for L_1set, as in the spec
TARGET_PIECES = 140  # pieces per marker of the current solver -> expected marker length


def is_prime(n):
    return n > 1 and all(n % k for k in range(2, math.isqrt(n) + 1))


def moved(v, sx, sy):
    """Reflected/rotated copy with its bounding box at the origin."""
    v = [(sx * x, sy * y) for x, y in v]
    mx, my = min(x for x, _ in v), min(y for _, y in v)
    return Polygon([(x - mx, y - my) for x, y in v]).buffer(0)


def iou(a, b):
    i = a.intersection(b).area
    return i / (a.area + b.area - i)


def audit(path):
    d = json.load(open(path, encoding="utf-8"))
    legacy = "order" not in d
    W, pcs = d["W"], d["pieces"]
    order = d.get("order") or {"ONE": 1}
    schema = "|".join(sorted(d)) + " / " + "|".join(sorted({k for p in pcs for k in p}))
    tags, notes, rows = set(), collections.defaultdict(list), []
    by_size = collections.defaultdict(list)
    for p in pcs:
        v, s = [tuple(q) for q in p["vertices"]], p.get("size", "ONE")
        name = f"{s}/{p['id']}"
        by_size[s].append(p)
        n = len(v)
        xs, ys = [x for x, _ in v], [y for _, y in v]
        dx, dy = max(xs) - min(xs), max(ys) - min(ys)
        sa = sum(v[i - 1][0] * v[i][1] - v[i][0] * v[i - 1][1] for i in range(n)) / 2
        poly = Polygon(v)
        hull = poly.convex_hull.area
        edges = [math.dist(v[i - 1], v[i]) for i in range(n)]
        r = {"name": name, "n": n, "q": p["quantity"], "dx": dx, "dy": dy, "area": abs(sa), "ccw": sa > 0,
             "solidity": abs(sa) / hull if hull else 0, "min_edge": min(edges)}
        rows.append(r)
        if not poly.is_valid: notes["self_intersect"].append(name)
        if min(edges) == 0: notes["dup_vertex"].append(name)
        elif min(edges) < 0.1: notes["micro_edge"].append(name)
        if abs(sa) < 1: notes["zero_area"].append(name)
        if r["solidity"] < 0.60: notes["deep_concave"].append(name)
        if max(dx, dy) / max(min(dx, dy), 1e-9) > 12: notes["spaghetti"].append(name)
        if min(xs) < -1e-9 or min(ys) < -1e-9: notes["negative_coord"].append(name)
        if min(xs) > 1e-6 or min(ys) > 1e-6: notes["offset_origin"].append(name)
        if dy > W: notes["wider_than_fabric"].append(name)
        r["rot_iou"] = iou(moved(v, 1, 1), moved(v, -1, -1))
        if any(abs(c - round(c, 3)) > 1e-9 for q in v for c in q): notes["more_than_3_decimals"].append(name)
        if not isinstance(p["quantity"], int) or p["quantity"] < 1: notes["bad_quantity"].append(name)
    for s, ps in by_size.items():
        ids = collections.Counter(p["id"] for p in ps)
        if max(ids.values()) > 1: notes["duplicate_id"].append(s)
        B = [moved(p["vertices"], 1, 1) for p in ps]
        for i in range(len(ps)):
            for j in range(i):
                if abs(B[i].area / B[j].area - 1) < 0.02 and max(iou(B[i], moved(ps[j]["vertices"], -1, 1)), iou(B[i], moved(ps[j]["vertices"], 1, -1))) > 0.97 \
                        and max(iou(B[i], B[j]), iou(B[i], moved(ps[j]["vertices"], -1, -1))) < 0.97:
                    notes["mirror_pair"].append(f"{s}/{ps[j]['id']}~{ps[i]['id']}")
    sizes = [s for s, n in order.items() if n]
    for s in sizes:
        if s not in by_size: notes["ordered_size_without_pieces"].append(s)
    idq = {s: {p["id"]: p["quantity"] for p in by_size[s]} for s in sizes}
    if len({tuple(sorted(x.items())) for x in idq.values()}) > 1: notes["ids_or_qty_differ_between_sizes"].append("*")
    A = {s: sum(r["area"] * r["q"] for r in rows if r["name"].split("/")[0] == s) for s in by_size}
    cnt = max(sum(p["quantity"] for p in by_size[s]) for s in sizes)
    L1 = sum(A[s] for s in sizes) / len(sizes) / (W * U)
    fabric = {s: A[s] * order[s] for s in sizes}
    maxdy, maxdx = max(r["dy"] for r in rows), max(r["dx"] for r in rows)
    maxv, avgv = max(r["n"] for r in rows), sum(r["n"] for r in rows) / len(rows)
    exp_len = L1 * max(4, round(TARGET_PIECES / cnt))
    disp = max(r["area"] for r in rows) / max(min(r["area"] for r in rows), 1e-9)
    if L1 >= 1000 or maxdx >= 1000: tags.add("R1_TIGHT_TABLE")
    if maxdy / W >= 0.55 or maxdy / W <= 0.15: tags.add("R2_EXTREME_W")
    if cnt >= 25 or maxv >= 60 or avgv >= 30 or exp_len > 10000: tags.add("R3_HIGH_SCALE_PRECISION")
    if not legacy:
        q = [order[s] for s in sizes]
        why = [w for w, c in (("prime", any(map(is_prime, q))), ("coprime", len(q) > 1 and reduce(math.gcd, q) == 1),
                              ("skew>=5", max(q) / min(q) >= 5), ("small", sum(q) < 20), ("partial-sizes", len(q) < 4)) if c]
        if why: tags.add("R4_TRICKY_ORDER"); notes["order"] = why
        if len(q) > 1 and max(fabric.values()) / sum(fabric.values()) > 0.65: tags.add("R5_WEIGHT_IMBALANCE")
        if set(by_size) - {"S", "M", "L", "XL"} or set(sizes) != set(by_size) or notes.get("ids_or_qty_differ_between_sizes"): tags.add("R6_DYNAMIC_SCHEMA")
    else:
        tags.add("R6_DYNAMIC_SCHEMA")
    if len({r["ccw"] for r in rows}) > 1: notes["mixed_winding"].append("*")
    tapered = sum(r["area"] * r["q"] for r in rows if r["rot_iou"] < 0.85) / sum(r["area"] * r["q"] for r in rows)
    if tapered > 0.5: tags.add("NEW_ROTATION_ASYMMETRY")
    for tag, keys in {"NEW_INVALID_POLY": ("self_intersect", "dup_vertex", "zero_area", "micro_edge", "mixed_winding"), "NEW_DEEP_CONCAVITY": ("deep_concave",),
                      "NEW_SPAGHETTI_ASPECT": ("spaghetti",), "NEW_MIRROR_PAIRS": ("mirror_pair",),
                      "NEW_COORDINATE_ANOMALY": ("negative_coord", "offset_origin", "wider_than_fabric", "more_than_3_decimals", "bad_quantity", "duplicate_id", "ordered_size_without_pieces")}.items():
        if any(notes.get(k) for k in keys): tags.add(tag)
    if disp > 40: tags.add("NEW_AREA_DISPERSION")
    tot = sum(r["area"] * r["q"] for r in rows)
    hull_waste = 1 - tot / sum(r["area"] * r["q"] / max(r["solidity"], 1e-9) for r in rows)
    bbox_fill = tot / sum(r["dx"] * r["dy"] * r["q"] for r in rows)
    return {"file": os.path.relpath(path, ROOT).replace("\\", "/"), "name": os.path.basename(path)[:-5], "legacy": legacy, "schema": schema, "W": W, "order": order,
            "types": len(pcs), "per_set": cnt, "L1": L1, "exp_len": exp_len, "max_dx": maxdx, "max_dy": maxdy, "dy_W": maxdy / W, "max_v": maxv, "avg_v": avgv,
            "min_solidity": min(r["solidity"] for r in rows), "max_aspect": max(max(r["dx"], r["dy"]) / max(min(r["dx"], r["dy"]), 1e-9) for r in rows), "disp": disp,
            "min_edge": min(r["min_edge"] for r in rows), "tapered": tapered, "hull_waste": hull_waste, "bbox_fill": bbox_fill, "top_share": max(fabric.values()) / sum(fabric.values()),
            "winding": sorted({"ccw" if r["ccw"] else "cw" for r in rows}), "tags": sorted(tags), "notes": {k: v for k, v in notes.items() if v}}


def svg(rec, path):
    d = json.load(open(os.path.join(ROOT, rec["file"]), encoding="utf-8"))
    first = d["pieces"][0].get("size")
    x = y = rowh = 0; out = []
    for p in (p for p in d["pieces"] if p.get("size") == first):
        v = p["vertices"]; mx, my = min(a for a, _ in v), min(b for _, b in v)
        w, h = max(a for a, _ in v) - mx, max(b for _, b in v) - my
        if x and x + w > 2600: x, y, rowh = 0, y + rowh + 60, 0
        out.append('<polygon points="%s" fill="#9ec5fe" stroke="#123" stroke-width="2"/><text x="%.0f" y="%.0f" font-size="26">%s x%d</text>' % (" ".join(f"{a - mx + x:.1f},{b - my + y:.1f}" for a, b in v), x, y + h + 26, p["id"], p["quantity"]))
        x, rowh = x + w + 60, max(rowh, h)
    open(path, "w", encoding="utf-8").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -60 2700 {y + rowh + 120:.0f}" font-family="sans-serif"><rect x="-20" y="-60" width="2700" height="{y + rowh + 120:.0f}" fill="#fff"/><text y="-20" font-size="34">{rec["name"]} (one set) {" ".join(t for t in rec["tags"] if t.startswith("NEW"))}</text>{"".join(out)}</svg>')


if __name__ == "__main__":
    files = sorted(glob.glob(os.path.join(ROOT, FINAL))) + sorted(glob.glob(os.path.join(ROOT, LEGACY)))
    with ProcessPoolExecutor() as ex:
        R = list(ex.map(audit, files, chunksize=16))
    leg = [r for r in R if r["legacy"]]
    mean = {k: sum(x[k] for x in leg) / len(leg) for k in ("hull_waste", "bbox_fill", "dy_W", "avg_v")}
    sd = {k: (sum((x[k] - mean[k]) ** 2 for x in leg) / len(leg)) ** .5 for k in mean}
    for r in R:  # hard to pack: concave, poor box fill, wide pieces, many vertices
        r["hard"] = sum(s * (r[k] - mean[k]) / sd[k] for k, s in (("hull_waste", 1), ("bbox_fill", -1), ("dy_W", 1), ("avg_v", 0.5)))
    json.dump(R, open(os.path.join(ROOT, "scripts", "audit.json"), "w"))
    for g, S in (("FINAL", [r for r in R if not r["legacy"]]), ("LEGACY", leg)):
        print(f"\n== {g}: {len(S)} files; schemas {collections.Counter(r['schema'] for r in S)}; winding {collections.Counter(str(r['winding']) for r in S)}")
        print("tags", dict(collections.Counter(t for r in S for t in r["tags"]).most_common()))
        print("notes(files)", dict(collections.Counter(k for r in S for k in r["notes"]).most_common()))
        for k in ("W", "types", "per_set", "L1", "exp_len", "max_dx", "dy_W", "max_v", "avg_v", "min_solidity", "max_aspect", "disp", "min_edge", "tapered", "hull_waste", "bbox_fill"):
            v = sorted(r[k] for r in S); print(f"  {k:13} min {v[0]:.3g} med {v[len(v) // 2]:.3g} max {v[-1]:.4g}")
    for r in R[:11]: print(r["name"], r["order"], f"L1={r['L1']:.0f} per_set={r['per_set']} dy/W={r['dy_W']:.2f} maxv={r['max_v']} hard={r['hard']:.1f} top={r['top_share']:.2f}", r["tags"], {k: v[:3] for k, v in r["notes"].items() if k not in ("rot_asym",)})
    print("\nHARDEST legacy", [(r["name"], round(r["hard"], 1)) for r in sorted(leg, key=lambda r: -r["hard"])[:6]])

    # curated diagnostic set: two worst cases per tag + hardest legacy + final sets that miss 90 %
    worst = {"R1_TIGHT_TABLE": lambda r: r["L1"], "R2_EXTREME_W": lambda r: abs(r["dy_W"] - 0.35), "R3_HIGH_SCALE_PRECISION": lambda r: r["avg_v"] * r["per_set"],
             "R4_TRICKY_ORDER": lambda r: 1, "R5_WEIGHT_IMBALANCE": lambda r: r["top_share"], "R6_DYNAMIC_SCHEMA": lambda r: r["per_set"],
             "NEW_INVALID_POLY": lambda r: -r["min_edge"], "NEW_DEEP_CONCAVITY": lambda r: -r["min_solidity"], "NEW_SPAGHETTI_ASPECT": lambda r: r["max_aspect"],
             "NEW_AREA_DISPERSION": lambda r: r["disp"], "NEW_ROTATION_ASYMMETRY": lambda r: r["tapered"], "NEW_MIRROR_PAIRS": lambda r: len(r["notes"].get("mirror_pair", []))}
    why = collections.OrderedDict((r["name"], ["final, hardest"]) for r in sorted(R[:11], key=lambda r: -r["hard"])[:4])
    for r in sorted(leg, key=lambda r: -r["hard"])[:4]: why.setdefault(r["name"], []).append("legacy, hardest")
    for t, f in worst.items():
        have = [r for r in R if t in r["tags"]]
        for r in sorted(have, key=f, reverse=True)[:1 if t in ("R3_HIGH_SCALE_PRECISION", "NEW_ROTATION_ASYMMETRY") else 2]: why.setdefault(r["name"], []).append("worst " + t)
    byname = {r["name"]: r for r in R}
    for n in reversed(list(why)):  # spec wants 12-18 files: drop cases whose tags stay covered twice
        if len(why) <= 17: break
        rest = [t for m in why if m != n for t in byname[m]["tags"]]
        if all(w.startswith("worst NEW") for w in why[n]) and all(rest.count(t) >= 2 for t in byname[n]["tags"]): del why[n]
    print("\nCURATED")
    for n, w in why.items():
        r = byname[n]
        print(f"| {n} | {'legacy' if r['legacy'] else 'final'} | {r['per_set']} | {r['max_v']} | {r['L1']:.0f} | {r['dy_W']:.2f} | {r['min_solidity']:.2f} | {r['max_aspect']:.0f} | {r['disp']:.0f} | {r['min_edge']:.3f} | {'; '.join(w)} |")
    json.dump(list(why), open(os.path.join(ROOT, "scripts", "curated.json"), "w"))
    os.makedirs(os.path.join(ROOT, "audit_svgs"), exist_ok=True)
    pick = [min(R, key=lambda r: r["min_solidity"]), max(R, key=lambda r: r["max_aspect"]), min(R, key=lambda r: r["min_edge"]), max(leg, key=lambda r: r["hard"]), byname["V3207-BLUE"]]
    for r in {r["name"]: r for r in pick}.values():
        svg(r, os.path.join(ROOT, "audit_svgs", r["name"] + ".svg")); print("svg", r["name"], r["min_solidity"], r["max_aspect"], r["min_edge"])
