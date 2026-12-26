"""Independent strict validator (Shapely). Shares no code with the C++ core.

validate(data, result, ...) -> (errors, stats). Any error invalidates the plan.
"""
import json
import math
from collections import Counter, defaultdict

from shapely import STRtree
from shapely.geometry import Polygon

COORD_TOL = 0.005      # mm, judge accepts 0.01
OVERLAP_DEPTH = 0.005  # mm


def penetration(a, b):
    """Upper bound of the overlap depth: 0 when shrinking one piece by OVERLAP_DEPTH separates them."""
    if a.intersection(b).area <= 1e-4:
        return 0.0
    return OVERLAP_DEPTH * 2 if a.buffer(-OVERLAP_DEPTH).intersects(b) else OVERLAP_DEPTH


def validate_file(data_path, result_path, **limits):
    """Validate the exact bytes that were delivered: both files are read back from disk."""
    with open(data_path, encoding="utf-8") as f, open(result_path, encoding="utf-8") as g:
        return validate(json.load(f), json.load(g), **limits)


def validate(data, result, mode="free_180", max_plies=None, max_sets=None, max_length=None,
             order=None, angle_locks=(), locked=()):
    """order: overrides data["order"] (single marker with a given ratio). angle_locks: [{"piece_id", "size"?, "set_id"?, "angle"}].
    locked: placements that must be delivered unchanged."""
    err, W = [], data["W"]
    tpl = {(p["size"], p["id"]): p for p in data["pieces"]}
    spreads = {m["marker_id"]: m["spreads"] for m in result["markers"]}
    if len(spreads) != len(result["markers"]):
        err.append("duplicate marker_id")
    by_marker = defaultdict(list)
    for p in result["placements"]:
        by_marker[p["marker_id"]].append(p)
    if set(by_marker) != set(spreads):
        err.append("markers and placements do not match")

    cut, stats = Counter(), {"markers": {}, "min_gap": math.inf, "min_edge": math.inf}
    for mid, pls in by_marker.items():
        plies = spreads.get(mid, [])
        if any((not isinstance(s, int)) or s <= 0 for s in plies):
            err.append(f"marker {mid}: bad spreads {plies}")
        if max_plies and max(plies) > max_plies:
            err.append(f"marker {mid}: spread exceeds {max_plies} plies")
        sets, set_size, set_rot, polys = defaultdict(Counter), {}, defaultdict(set), []
        for p in pls:
            key = (p["size"], p["piece_id"])
            if key not in tpl:
                err.append(f"marker {mid}: unknown piece {key}")
                continue
            src, dst = tpl[key]["vertices"], p["vertices"]
            sid = p["set_id"]
            if set_size.setdefault(sid, p["size"]) != p["size"]:
                err.append(f"marker {mid} set {sid}: mixed sizes")
            sets[sid][p["piece_id"]] += 1
            if len(src) != len(dst):
                err.append(f"marker {mid} {key}: vertex count changed")
                continue
            rots = set()
            for rot, s in ((0, 1), (180, -1)):
                tx, ty = dst[0][0] - s * src[0][0], dst[0][1] - s * src[0][1]
                if all(abs(tx + s * a[0] - b[0]) < COORD_TOL and abs(ty + s * a[1] - b[1]) < COORD_TOL
                       for a, b in zip(src, dst)):
                    rots.add(rot)
            if not rots:
                err.append(f"marker {mid} set {sid} {key}: not a 0/180 rigid move")
            if mode == "all_one_way" and 0 not in rots:
                err.append(f"marker {mid} set {sid} {key}: rotated in all_one_way")
            for a in angle_locks:
                if a["piece_id"] == p["piece_id"] and a.get("size", p["size"]) == p["size"] and a.get("set_id", sid) == sid and a["angle"] not in rots:
                    err.append(f"marker {mid} set {sid} {key}: angle lock {a['angle']} not respected")
            if len(rots) == 1:
                set_rot[sid] |= rots
            xs, ys = [v[0] for v in dst], [v[1] for v in dst]
            if min(xs) < -COORD_TOL or min(ys) < -COORD_TOL or max(ys) > W + COORD_TOL:
                err.append(f"marker {mid} set {sid} {key}: outside fabric")
            stats["min_edge"] = min(stats["min_edge"], min(xs), min(ys), W - max(ys))
            poly = Polygon(dst)
            if not poly.is_valid:
                poly = poly.buffer(0)
            polys.append(poly)
        for sid, cnt in sets.items():
            need = {p["id"]: p["quantity"] for p in data["pieces"] if p["size"] == set_size[sid]}
            if dict(cnt) != need:
                err.append(f"marker {mid} set {sid}: incomplete or excess pieces")
            if mode == "per_set_one_way" and len(set_rot[sid]) > 1:
                err.append(f"marker {mid} set {sid}: mixed directions")
            cut[set_size[sid]] += sum(plies)
        if max_sets and len(sets) > max_sets:
            err.append(f"marker {mid}: more than {max_sets} sets")

        tree = STRtree(polys)
        ia, ib = tree.query(polys, predicate="dwithin", distance=2.0)
        for i, j in zip(ia.tolist(), ib.tolist()):
            if i >= j:
                continue
            if penetration(polys[i], polys[j]) > OVERLAP_DEPTH:
                err.append(f"marker {mid}: overlap between placements {i} and {j}")
            stats["min_gap"] = min(stats["min_gap"], polys[i].distance(polys[j]))
        length = max(v[0] for p in pls for v in p["vertices"])
        if max_length and length > max_length + COORD_TOL:
            err.append(f"marker {mid}: length {length:.2f} exceeds table")
        area = sum(p.area for p in polys)
        stats["markers"][mid] = {"length": length, "area": area, "plies": sum(plies), "sets": len(sets),
                                 "util": area / (length * W) * 100}
    have = defaultdict(list)
    for p in result["placements"] if locked else ():
        have[p["marker_id"], p["set_id"], p["size"], p["piece_id"]].append(p["vertices"])
    for l in locked:
        near = [v for v in have[l["marker_id"], l["set_id"], l["size"], l["piece_id"]]
                if len(v) == len(l["vertices"]) and all(math.dist(a, b) < 1e-6 for a, b in zip(v, l["vertices"]))]
        if not near:
            err.append(f"locked piece moved: marker {l['marker_id']} set {l['set_id']} {l['size']}/{l['piece_id']}")
    order = {k: v for k, v in (order or data["order"]).items() if v}
    if dict(cut) != order:
        err.append(f"order mismatch: cut {dict(cut)} order {order}")
    fabric = sum(m["length"] * m["plies"] for m in stats["markers"].values())
    area = sum(m["area"] * m["plies"] for m in stats["markers"].values())
    stats["fabric_m"], stats["ideal_m"] = fabric / 1000, area / W / 1000
    stats["util"] = area / (fabric * W) * 100 if fabric else 0
    return err, stats
