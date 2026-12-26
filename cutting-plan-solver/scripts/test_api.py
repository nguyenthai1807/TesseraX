"""Behaviour tests of solver/api.py: locks, angle locks, fixed and suggested ratios, bad input, KPIs."""
import copy, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "solver"))
import api

load = lambda n: json.load(open(os.path.join(ROOT, "dataset", "dataset-FinalHackathon-main", n + ".json"), encoding="utf-8"))
DEV, PPJ = load("dev3-105-pcs"), load("PPJ-QJM-002-100CT")
OPT = dict(seconds=9, threads=4)
RATIO = {"S": 1, "M": 1, "L": 1}


def need(c, msg):
    if not c:
        raise AssertionError(msg)


def ok(a):
    need(a["status"] == "OK", f"{a['status']}: {a['reasons']}")
    json.dumps(a)
    return a["plans"][0]


def refused(a, status, word):
    need(a["status"] == status and any(word in r for r in a["reasons"]), f"{a['status']}: {a['reasons']}")


def marker(mode="free_180", **kw):
    return ok(api.solve_fixed_ratio(PPJ, RATIO, mode=mode, **{**OPT, "seconds": 7}, **kw))


def verts(plan, l):
    return [p["vertices"] for p in plan["result"]["placements"] if (p["set_id"], p["size"], p["piece_id"]) == (l["set_id"], l["size"], l["piece_id"])]


def t_repack_keeps_locks_and_is_never_longer():
    a = marker(); L = [p for p in a["result"]["placements"]][:4]
    b = ok(api.repack(PPJ, a["result"], 1, L, **OPT))
    need(all(l["vertices"] in verts(b, l) for l in L), "lock moved")
    need(b["markers"][0]["length_m"] <= a["markers"][0]["length_m"] + 1e-9, "longer than before")


def t_repack_everything_locked():
    a = marker(); L = a["result"]["placements"]
    b = ok(api.repack(PPJ, a["result"], 1, L, **OPT))
    need(sorted(map(str, (p["vertices"] for p in L))) == sorted(map(str, (p["vertices"] for p in b["result"]["placements"]))), "layout changed")


def t_repack_restores_missing_piece():
    a = marker(); r = copy.deepcopy(a["result"]); gone = r["placements"].pop()
    need(any(gone["piece_id"] in m for m in api.check(PPJ, r)["alerts"]), "no missing-piece alert")
    b = api.repack(PPJ, r, 1, [], **OPT); ok(b)
    need(any("missing" in x for x in b["alerts"]), "no alert"); need(len(b["plans"][0]["result"]["placements"]) == len(a["result"]["placements"]), "not restored")


def t_repack_lock_by_angle_and_offset():
    a = marker(); p = max(a["result"]["placements"], key=lambda p: api.area(p["vertices"]))
    b = ok(api.repack(PPJ, a["result"], 1, [{"set_id": p["set_id"], "size": p["size"], "piece_id": p["piece_id"], "angle": 180, "tx": 1300, "ty": 700}], **OPT))
    t = next(q["vertices"] for q in PPJ["pieces"] if (q["size"], q["id"]) == (p["size"], p["piece_id"]))
    need(api.place(t, 180, 1300, 700) in verts(b, p), "not where it was put")


def t_repack_rejects_bad_locks():
    a = marker(); r = a["result"]; big = sorted(r["placements"], key=lambda p: -api.area(p["vertices"]))
    out = {**big[0], "vertices": [[x, y - 3000] for x, y in big[0]["vertices"]]}
    refused(api.repack(PPJ, r, 1, [out], **OPT), "INVALID_INPUT", "outside the fabric")
    mid = lambda p: [(min(c) + max(c)) / 2 for c in zip(*p["vertices"])]; (x0, y0), (x1, y1) = mid(big[0]), mid(big[1])  # same centre: must overlap
    over = {**big[1], "vertices": [[x + x0 - x1, y + y0 - y1] for x, y in big[1]["vertices"]]}
    refused(api.repack(PPJ, r, 1, [big[0], over], **OPT), "INVALID_INPUT", "overlap")
    refused(api.repack(PPJ, r, 1, [{**big[0], "vertices": [[-x + 2000, y] for x, y in big[0]["vertices"]]}], **OPT), "INVALID_INPUT", "0/180")
    refused(api.repack(PPJ, r, 9, [], **OPT), "INVALID_INPUT", "does not exist")
    refused(api.repack(PPJ, r, 1, [{**big[0], "set_id": 77}], **OPT), "INVALID_INPUT", "no such piece")


def t_repack_per_set_one_way():
    a = marker("per_set_one_way"); L = [p for p in a["result"]["placements"] if p["set_id"] == 2][:2]
    b = ok(api.repack(PPJ, a["result"], 1, L, mode="per_set_one_way", **OPT)); need(all(l["vertices"] in verts(b, l) for l in L), "lock moved")


def t_repack_all_one_way():
    a = marker("all_one_way"); L = a["result"]["placements"][3:6]
    ok(api.repack(PPJ, a["result"], 1, L, mode="all_one_way", **OPT))


def t_repack_in_full_plan_keeps_other_markers():
    a = ok(api.solve_order(PPJ, seconds=14, threads=4)); m = a["markers"][1]["marker_id"]
    L = [p for p in a["result"]["placements"] if p["marker_id"] == m][:2]
    b = ok(api.repack(PPJ, a["result"], m, L, **OPT)); rest = lambda q: [p for p in q["result"]["placements"] if p["marker_id"] != m]
    need(rest(a) == rest(b), "another marker changed"); need(b["kpis"]["fabric_m"] <= a["kpis"]["fabric_m"] + 1e-6, "more fabric than before")


def t_angle_locks():
    pid = max((p for p in PPJ["pieces"] if p["size"] == "M"), key=lambda p: api.area(p["vertices"]))["id"]
    for deg in (0, 180):
        a = ok(api.solve_fixed_ratio(PPJ, {"M": 2}, angle_locks=[{"piece_id": pid, "angle": deg}], **OPT))
        t = next(p["vertices"] for p in PPJ["pieces"] if (p["size"], p["id"]) == ("M", pid))
        got = {api.pose(t, p["vertices"])[0] for p in a["result"]["placements"] if p["piece_id"] == pid}
        need(got == {deg}, f"locked to {deg}, got {got}")
    refused(api.solve_fixed_ratio(PPJ, {"M": 1}, angle_locks=[{"piece_id": "nope", "angle": 0}], **OPT), "INVALID_INPUT", "unknown piece")
    refused(api.solve_fixed_ratio(PPJ, {"M": 1}, mode="all_one_way", angle_locks=[{"piece_id": pid, "angle": 0}], **OPT), "INVALID_INPUT", "free_180")


def t_angle_lock_whole_order():
    a = ok(api.solve_order(PPJ, angle_locks=[{"piece_id": PPJ["pieces"][0]["id"], "size": "S", "angle": 180}], seconds=14, threads=4)); need(a["valid"], "invalid")


def t_fixed_ratio():
    a = ok(api.solve_fixed_ratio(PPJ, {"S": 2, "XL": 1}, plies=30, **OPT))
    need({k: v for k, v in a["markers"][0]["ratio"].items() if v} == {"S": 2, "XL": 1} and a["markers"][0]["spreads"] == [30], "wrong marker")
    refused(api.solve_fixed_ratio(PPJ, {"S": 4}, max_length=900, **OPT), "INFEASIBLE", "")
    refused(api.solve_fixed_ratio(PPJ, {"XXL": 1}, **OPT), "INVALID_INPUT", "no pattern pieces")
    refused(api.solve_fixed_ratio(PPJ, {"S": 5}, max_sets=3, **OPT), "INVALID_INPUT", "limit is 3")


def t_suggested_ratio():
    a = api.solve_fixed_ratio(PPJ, None, seconds=14, threads=4, max_sets=5); ok(a)
    need(len(a["plans"]) >= 3, "fewer than 3 suggestions"); u = [p["kpis"]["util"] for p in a["plans"]]
    need(u == sorted(u, reverse=True), "not ranked"); need(all(p["markers"][0]["sets"] <= 5 for p in a["plans"]), "limit ignored")


def t_kpis_add_up():
    a = ok(api.solve_order(DEV, seconds=12, threads=4)); k = a["kpis"]
    fab = sum(m["length_m"] * m["plies"] for m in a["markers"])
    need(abs(fab - k["fabric_m"]) < 0.02 and abs(k["fabric_m"] - k["waste_m"] - k["ideal_m"]) < 1e-3, "fabric")
    need(abs(k["m_per_unit"] * 105 - k["fabric_m"]) < 1e-2 and abs(k["util"] - 100 * k["ideal_m"] / k["fabric_m"]) < 1e-2, "consumption")
    need(set(k) >= {"n_markers", "n_spreads", "marker_lengths_m", "marker_utils", "fabric_m", "m_per_unit", "m_per_unit_by_size", "waste_m", "runtime_min"}, "KPI missing")
    need(set(a["proposed"]) == {"max_plies_per_spread", "max_sets_per_marker", "max_table_length_mm"}, "proposed limits missing")
    need(api.draw(DEV, a).startswith("<svg"), "no drawing")


def t_bad_input():
    def bad(word, **ch):
        refused(api.solve_order({**copy.deepcopy(DEV), **ch}, **OPT), "INVALID_INPUT", word)
    bad("W must", W=0); bad("empty", order={}); bad("empty", order={"M": 0}); bad("integer", order={"M": 2.5}); bad("no pattern", order={"M": 1, "XL": 2})
    p = copy.deepcopy(DEV["pieces"]); p[0]["vertices"] = [[0, 0], [5, 0]]; bad("no area", pieces=p)
    bad("twice", pieces=DEV["pieces"] + DEV["pieces"][:1])
    refused(api.solve_order(DEV, mode="sideways", **OPT), "INVALID_INPUT", "orientation"); refused(api.solve_order(DEV, max_plies=0, **OPT), "INVALID_INPUT", "max_plies")


def t_parallel_calls_do_not_interfere():
    with ThreadPoolExecutor(2) as ex:
        a, b = ex.map(lambda r: api.solve_fixed_ratio(PPJ, r, seconds=8, threads=2), ({"S": 1}, {"XL": 1}))
    need(ok(a)["markers"][0]["ratio"] == {"S": 1} and ok(b)["markers"][0]["ratio"] == {"XL": 1}, "mixed up")


if __name__ == "__main__":
    tests = [(n[2:], f) for n, f in list(globals().items()) if n.startswith("t_") and (len(sys.argv) < 2 or sys.argv[1] in n)]

    def go(t):
        s = time.time()
        try:
            t[1](); return t[0], "PASS", "", time.time() - s
        except Exception as e:
            return t[0], "FAIL", f"{type(e).__name__}: {e}"[:300], time.time() - s
    with ThreadPoolExecutor(4) as ex:
        rows = list(ex.map(go, tests))
    for r in rows:
        print(f"{r[1]} {r[0]:45} {r[3]:5.1f}s {r[2]}")
    json.dump(rows, open(os.path.join(ROOT, "results", "test_api.json"), "w"))
    print(sum(r[1] == "PASS" for r in rows), "/", len(rows))
    sys.exit(any(r[1] == "FAIL" for r in rows))
