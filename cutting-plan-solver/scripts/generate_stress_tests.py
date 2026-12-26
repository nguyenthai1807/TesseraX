"""Builds data_stress/: hidden-test style mutations of the official and legacy datasets.

Deterministic (fixed seed). data_stress/manifest.json lists every case with its limits and what to expect:
  valid       a plan must be found            infeasible  must be refused cleanly, with a proof
  either      a valid plan or a clean refusal locked      lock pieces of a finished plan, one of them moved, and repack around them
  ratio       one marker with a given size ratio
"""
import copy, glob, json, math, os, random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT, FINAL, LEGACY = (os.path.join(ROOT, p) for p in ("data_stress", "dataset/dataset-FinalHackathon-main", "dataset/ITHackathon-old/train"))
rnd = random.Random(2026)
cases = []


def load(n):
    return json.load(open(os.path.join(FINAL, n + ".json"), encoding="utf-8"))


def area(v):
    return abs(sum(v[i - 1][0] * v[i][1] - v[i][0] * v[i - 1][1] for i in range(len(v)))) / 2


def sizes(d):
    return [s for s, n in d["order"].items() if n]


def set_length(d, s):
    return sum(area(p["vertices"]) * p["quantity"] for p in d["pieces"] if p["size"] == s) / d["W"]


def extent(d, axis):
    return max(max(v[axis] for v in p["vertices"]) - min(v[axis] for v in p["vertices"]) for p in d["pieces"] if p["size"] in sizes(d))


def add(name, group, d, expect="valid", **limits):
    json.dump(d, open(os.path.join(OUT, name + ".json"), "w", encoding="utf-8"))
    cases.append({"file": name + ".json", "group": group, "expect": expect, "limits": limits})


def regrade(d, src, names, step):
    """New size run made by scaling one size of the pattern."""
    base = [p for p in d["pieces"] if p["size"] == src]
    out = []
    for k, z in enumerate(names):
        for p in base:
            q = copy.deepcopy(p)
            q["size"], q["vertices"] = z, [[round(c * (1 + step * k), 3) for c in v] for v in p["vertices"]]
            out.append(q)
    return out


def legacy(n, order):
    d = json.load(open(os.path.join(LEGACY, n + ".json"), encoding="utf-8"))
    return {"W": d["W"], "order": {"ONE": order}, "pieces": [{"id": p["id"], "size": "ONE", "quantity": p["quantity"], "vertices": p["vertices"]} for p in d["pieces"]]}


os.makedirs(OUT, exist_ok=True)
for f in glob.glob(os.path.join(OUT, "*.json")):
    os.remove(f)

# 1. fabric width
for n in ("V3207-BLUE", "228", "9968"):
    d = load(n); d["W"] = math.ceil(max(0.75 * d["W"], extent(d, 1) + 5)); add(f"w_narrow_{n}", "W hẹp", d)
for n in ("Z80252", "PPJ-QJM-002-100CT"):
    d = load(n); d["W"] = round(1.4 * d["W"]); add(f"w_wide_{n}", "W rộng", d)
d = load("PPJ-QJM-002-100CT"); d["W"] = extent(d, 1); add("w_exact_piece", "W hẹp", d)  # widest piece fills the fabric exactly

# 2. table length
for n, k, tag in (("V3207-BLUE", 1 / 0.72, "1set"), ("228", 2 / 0.75, "2sets"), ("44720", 1 / 0.62, "1set"), ("9968", 2 / 0.75, "2sets")):
    d = load(n); add(f"table_{tag}_{n}", "Bàn ngắn", d, max_length=math.ceil(k * max(set_length(d, s) for s in sizes(d))))
# best single XL set found without a table limit is 1938 mm long (two 1125 mm panels cannot sit side by side)
d = load("44720"); add("table_edge_44720", "Bàn ngắn", d, "either", max_length=1840)
d = load("V3207-BLUE"); add("table_edge_V3207", "Bàn ngắn", d, "either", max_length=math.ceil(max(set_length(d, s) for s in sizes(d)) / 0.86))
for n in ("Z80252", "54304"):
    d = load(n); add(f"table_long_{n}", "Bàn dài", d, max_length=math.ceil(14 / 0.85 * sum(set_length(d, s) for s in sizes(d)) / 4))
d = load("44720"); add("table_impossible_44720", "Không khả thi", d, "infeasible", max_length=1000)
d = load("dev3-105-pcs"); add("table_short_piece_dev3", "Không khả thi", d, "infeasible", max_length=1400)
d = load("V3207-BLUE"); d["W"] = 1000; add("w_impossible_V3207", "Không khả thi", d, "infeasible")

# 3. orders and size sets
d = load("PPJ-QJM-002-100CT"); d["order"] = dict(zip("S M L XL".split(), (13, 37, 53, 19))); add("order_prime_PPJ", "Đơn lẻ/nguyên tố", d)
d = load("IN51"); d["order"] = dict(zip("S M L XL".split(), (97, 101, 89, 3))); add("order_prime_skew_IN51", "Đơn lẻ/nguyên tố", d)
d = load("228"); d["order"] = {"S": 1, "M": 0, "L": 2}; add("order_tiny_228", "Đơn rất nhỏ", d)
d = load("282626"); d["order"] = {"M": 1}; add("order_single_282626", "Đơn rất nhỏ", d)
d = load("54304"); d["order"] = {"S": 5, "M": 400, "L": 10, "XL": 3}; add("order_dominant_54304", "Một cỡ áp đảo", d)
d = load("9968"); d["order"] = {"L": 60, "XL": 45}; add("sizes_2_9968", "Bộ cỡ lạ", d)
d = load("54304"); d["pieces"] = regrade(d, "S", ["36", "38", "40", "42", "44 slim"], 0.03); d["order"] = {"36": 13, "38": 37, "40": 53, "42": 19, "44 slim": 7}; add("sizes_5_custom_54304", "Bộ cỡ lạ", d)
d = load("Z80252"); names = ["2XS", "XS", "S", "M", "L", "XL", "3XL"]; d["pieces"] = regrade(d, "S", names, 0.025); d["order"] = {z: rnd.choice([7, 11, 23, 41, 60]) for z in names}; add("sizes_7_custom_Z80252", "Bộ cỡ lạ", d)

# 4. orientation modes and user limits
for n, m in (("V3207-BLUE", "per_set_one_way"), ("228", "per_set_one_way"), ("V3207-BLUE", "all_one_way"), ("44720", "all_one_way")):
    add(f"mode_{m}_{n}", "Chế độ xoay", load(n), mode=m)
add("limit_plies_7_232161", "Giới hạn lớp/bộ", load("232161"), max_plies=7)
add("limit_sets_1_V3207", "Giới hạn lớp/bộ", load("V3207-BLUE"), max_sets=1)
d = load("Z80252"); add("limit_all_Z80252", "Giới hạn lớp/bộ", d, max_sets=3, max_plies=50, max_length=math.ceil(3 / 0.8 * max(set_length(d, s) for s in sizes(d))), mode="per_set_one_way")
d = load("282626"); d["order"] = {"M": 1}; add("limit_1set_1ply_282626", "Giới hạn lớp/bộ", d, max_sets=1, max_plies=1)

# 5. geometry: curated legacy patterns, winding, far-away origin
for n, q in (("set_000268", 60), ("set_000902", 37), ("set_000244", 50), ("set_000536", 20), ("set_000066", 30)):
    add(f"legacy_{n}", "Hình học bộ cũ", legacy(n, q))
d = load("dev3-105-pcs")
for p in d["pieces"]:
    p["vertices"] = [[round(x - 5000, 3), round(y + 7000, 3)] for x, y in reversed(p["vertices"])]
add("geometry_cw_offset_dev3", "Hình học lạ", d)

# 6. manual editing and fixed ratio
for n in ("228", "9968"):
    add(f"locked_{n}", "Khóa chi tiết", load(n), "locked", locks=5)
add("fixed_ratio_228", "Tỷ lệ cố định", load("228"), "ratio", fixed_ratio={"S": 1, "M": 2, "L": 2, "XL": 1})
json.dump(cases, open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print(len(cases), "cases")
