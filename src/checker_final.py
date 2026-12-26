import json
import math
import sys
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

try:
    from shapely.geometry import Polygon, box
    from shapely.strtree import STRtree
    HAS_SHAPELY = True
except ImportError:
    HAS_SHAPELY = False

TOL_MM = 0.01


def poly_area(pts: List[List[float]]) -> float:
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        a += x1 * y2 - x2 * y1
    return abs(a) * 0.5


def point_seg_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    if l2 == 0.0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def orient2d(ax: float, ay: float, bx: float, by: float, cx: float, cy: float) -> float:
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)


def segs_proper_intersect(
    ax: float, ay: float, bx: float, by: float,
    cx: float, cy: float, dx: float, dy: float
) -> bool:
    if (max(ax, bx) <= min(cx, dx) + 1e-9 or max(cx, dx) <= min(ax, bx) + 1e-9 or
            max(ay, by) <= min(cy, dy) + 1e-9 or max(cy, dy) <= min(ay, by) + 1e-9):
        return False
    o1 = orient2d(ax, ay, bx, by, cx, cy)
    o2 = orient2d(ax, ay, bx, by, dx, dy)
    o3 = orient2d(cx, cy, dx, dy, ax, ay)
    o4 = orient2d(cx, cy, dx, dy, bx, by)
    return ((o1 > 1e-9 and o2 < -1e-9) or (o1 < -1e-9 and o2 > 1e-9)) and (
        (o3 > 1e-9 and o4 < -1e-9) or (o3 < -1e-9 and o4 > 1e-9)
    )


def point_strictly_in_poly(px: float, py: float, poly: List[List[float]], tol: float = TOL_MM) -> bool:
    n = len(poly)
    for i in range(n):
        ax, ay = poly[i]
        bx, by = poly[(i + 1) % n]
        if point_seg_dist(px, py, ax, ay, bx, by) <= tol:
            return False
    inside = False
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi) + xi):
            inside = not inside
        j = i
    return inside


def fallback_polys_overlap(p1: List[List[float]], p2: List[List[float]], tol: float = TOL_MM) -> bool:
    n1, n2 = len(p1), len(p2)
    for i in range(n1):
        if point_strictly_in_poly(p1[i][0], p1[i][1], p2, tol):
            return True
    for j in range(n2):
        if point_strictly_in_poly(p2[j][0], p2[j][1], p1, tol):
            return True
    for i in range(n1):
        mx = 0.5 * (p1[i][0] + p1[(i + 1) % n1][0])
        my = 0.5 * (p1[i][1] + p1[(i + 1) % n1][1])
        if point_strictly_in_poly(mx, my, p2, tol):
            return True
    for j in range(n2):
        mx = 0.5 * (p2[j][0] + p2[(j + 1) % n2][0])
        my = 0.5 * (p2[j][1] + p2[(j + 1) % n2][1])
        if point_strictly_in_poly(mx, my, p1, tol):
            return True
    for i in range(n1):
        ax, ay = p1[i]
        bx, by = p1[(i + 1) % n1]
        for j in range(n2):
            cx, cy = p2[j]
            dx, dy = p2[(j + 1) % n2]
            if segs_proper_intersect(ax, ay, bx, by, cx, cy, dx, dy):
                d_end = min(
                    point_seg_dist(ax, ay, cx, cy, dx, dy),
                    point_seg_dist(bx, by, cx, cy, dx, dy),
                    point_seg_dist(cx, cy, ax, ay, bx, by),
                    point_seg_dist(dx, dy, ax, ay, bx, by),
                )
                if d_end > tol:
                    return True
    return False


def fallback_poly_dist(p1: List[List[float]], p2: List[List[float]]) -> float:
    n1, n2 = len(p1), len(p2)
    best = float("inf")
    for i in range(n1):
        ax, ay = p1[i]
        bx, by = p1[(i + 1) % n1]
        for j in range(n2):
            cx, cy = p2[j]
            dx, dy = p2[(j + 1) % n2]
            if segs_proper_intersect(ax, ay, bx, by, cx, cy, dx, dy):
                return 0.0
            best = min(
                best,
                point_seg_dist(ax, ay, cx, cy, dx, dy),
                point_seg_dist(cx, cy, ax, ay, bx, by),
            )
    return best


def detect_valid_rotations(
    orig: List[List[float]], placed: List[List[float]], tol: float = TOL_MM
) -> Tuple[List[int], float]:
    """
    Returns (valid_angles_subset_of_[0, 180], min_max_vertex_error_mm).
    Formula in spec Section 5:
      0 deg:   x' = tx + x, y' = ty + y  => tx = mean(x' - x), ty = mean(y' - y)
      180 deg: x' = tx - x, y' = ty - y  => tx = mean(x' + x), ty = mean(y' + y)
    """
    if len(orig) != len(placed) or len(orig) < 3:
        return [], float("inf")
    n = len(orig)
    valid_angles: List[int] = []
    best_err = float("inf")

    tx0 = sum(placed[i][0] - orig[i][0] for i in range(n)) / n
    ty0 = sum(placed[i][1] - orig[i][1] for i in range(n)) / n
    err0 = max(
        math.hypot(placed[i][0] - (tx0 + orig[i][0]), placed[i][1] - (ty0 + orig[i][1]))
        for i in range(n)
    )
    best_err = min(best_err, err0)
    if err0 <= tol:
        valid_angles.append(0)

    tx180 = sum(placed[i][0] + orig[i][0] for i in range(n)) / n
    ty180 = sum(placed[i][1] + orig[i][1] for i in range(n)) / n
    err180 = max(
        math.hypot(placed[i][0] - (tx180 - orig[i][0]), placed[i][1] - (ty180 - orig[i][1]))
        for i in range(n)
    )
    best_err = min(best_err, err180)
    if err180 <= tol:
        valid_angles.append(180)

    return valid_angles, best_err


def validate_solution(
    dataset: Dict[str, Any],
    result_json: Dict[str, Any],
    rotation_mode: str = "FREE_180",
    max_plies: Optional[int] = None,
    max_sets_per_marker: Optional[int] = None,
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
    processing_time_sec: float = 0.0,
) -> Dict[str, Any]:
    errors: List[str] = []
    missing_pieces: List[str] = []

    W = float(dataset["W"])
    order: Dict[str, int] = {k: int(v) for k, v in dataset.get("order", {}).items() if int(v) > 0}
    piece_defs: Dict[Tuple[str, str], Dict[str, Any]] = {}
    pieces_by_size: Dict[str, Dict[str, int]] = defaultdict(dict)
    set_area_by_size: Dict[str, float] = defaultdict(float)

    for p in dataset.get("pieces", []):
        sz = str(p["size"])
        pid = str(p["id"])
        qty = int(p["quantity"])
        verts = p["vertices"]
        ar = poly_area(verts)
        piece_defs[(sz, pid)] = {"quantity": qty, "vertices": verts, "area": ar}
        pieces_by_size[sz][pid] = qty
        set_area_by_size[sz] += ar * qty

    markers_list = result_json.get("markers", [])
    placements_list = result_json.get("placements", [])

    if not markers_list:
        errors.append("Danh sách markers rỗng.")

    marker_spreads: Dict[int, List[int]] = {}
    for m in markers_list:
        mid = int(m["marker_id"])
        if mid in marker_spreads:
            errors.append(f"Trùng marker_id={mid} trong markers.")
        spreads = [int(s) for s in m.get("spreads", [])]
        if not spreads or any(s <= 0 for s in spreads):
            errors.append(f"Sơ đồ {mid} có spreads không hợp lệ: {spreads}")
        if max_plies is not None:
            for s in spreads:
                if s > max_plies:
                    errors.append(f"Sơ đồ {mid} có bàn trải {s} lớp vượt quá max_plies={max_plies}.")
        marker_spreads[mid] = spreads

    by_marker: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
    for idx, pl in enumerate(placements_list):
        mid = int(pl["marker_id"])
        if mid not in marker_spreads:
            errors.append(f"Placement #{idx} tham chiếu marker_id={mid} không tồn tại trong markers.")
            continue
        by_marker[mid].append(pl)

    cut_counts: Dict[str, int] = defaultdict(int)
    marker_lengths_mm: Dict[int, float] = {}
    marker_piece_area_mm2: Dict[int, float] = {}
    marker_size_sets: Dict[int, Dict[str, int]] = defaultdict(lambda: defaultdict(int))
    global_min_gap_mm = float("inf")

    for mid in sorted(marker_spreads.keys()):
        pls = by_marker.get(mid, [])
        if not pls:
            errors.append(f"Sơ đồ {mid} không có chi tiết nào trong placements.")
            marker_lengths_mm[mid] = 0.0
            marker_piece_area_mm2[mid] = 0.0
            continue

        sets_in_marker: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
        max_x_marker = 0.0
        area_marker = 0.0

        pl_bboxes: List[Tuple[float, float, float, float]] = []
        pl_polys: List[Any] = []
        pl_valid_angs: List[List[int]] = []

        for k, pl in enumerate(pls):
            sid = int(pl["set_id"])
            sz = str(pl["size"])
            pid = str(pl["piece_id"])
            verts = pl["vertices"]
            sets_in_marker[sid].append(pl)

            if (sz, pid) not in piece_defs:
                errors.append(f"Sơ đồ {mid}, set {sid}: chi tiết ({sz}, {pid}) không có trong bộ rập.")
                pl_valid_angs.append([])
                continue

            pdef = piece_defs[(sz, pid)]
            valid_angs, err_mm = detect_valid_rotations(pdef["vertices"], verts, TOL_MM)
            if not valid_angs:
                errors.append(
                    f"Sơ đồ {mid}, set {sid}, chi tiết {pid} ({sz}): biến dạng hoặc góc xoay sai (sai số {err_mm:.4f}mm > {TOL_MM}mm, chỉ cho phép 0°/180° không lật)."
                )
            else:
                if rotation_mode == "ALL_ONE_WAY" and 0 not in valid_angs:
                    errors.append(
                        f"Sơ đồ {mid}, set {sid}, chi tiết {pid} ({sz}): chế độ ALL_ONE_WAY yêu cầu góc 0°."
                    )
                if rotation_mode == "FREE_180" and piece_rotations:
                    forced = piece_rotations.get(f"{sz}:{pid}", piece_rotations.get(pid))
                    if forced is not None and int(forced) not in valid_angs:
                        errors.append(
                            f"Sơ đồ {mid}, set {sid}, chi tiết {pid} ({sz}): vi phạm góc ép {forced}°."
                        )

            pl_valid_angs.append(valid_angs)
            pl["_valid_angs_tmp"] = valid_angs
            xs = [v[0] for v in verts]
            ys = [v[1] for v in verts]
            mnx, mxx = min(xs), max(xs)
            mny, mxy = min(ys), max(ys)
            max_x_marker = max(max_x_marker, mxx)
            area_marker += pdef["area"]

            if mnx < -TOL_MM or mny < -TOL_MM or mxy > W + TOL_MM:
                errors.append(
                    f"Sơ đồ {mid}, set {sid}, chi tiết {pid} ({sz}) vượt biên vải: x=[{mnx:.3f}, {mxx:.3f}], y=[{mny:.3f}, {mxy:.3f}], W={W}."
                )
            if max_table_length is not None and mxx > max_table_length + TOL_MM:
                errors.append(
                    f"Sơ đồ {mid}, set {sid}, chi tiết {pid} ({sz}) vượt chiều dài bàn cắt: max_x={mxx:.3f} > {max_table_length}."
                )

            pl_bboxes.append((mnx, mny, mxx, mxy))
            if HAS_SHAPELY:
                poly = Polygon(verts)
                if not poly.is_valid:
                    poly = poly.buffer(0)
                pl_polys.append(poly)
            else:
                pl_polys.append(verts)

        marker_lengths_mm[mid] = max_x_marker
        marker_piece_area_mm2[mid] = area_marker

        num_sets = len(sets_in_marker)
        if max_sets_per_marker is not None and num_sets > max_sets_per_marker:
            errors.append(
                f"Sơ đồ {mid} có {num_sets} bộ, vượt quá max_sets_per_marker={max_sets_per_marker}."
            )

        plies_m = sum(marker_spreads[mid])
        for sid, spls in sorted(sets_in_marker.items()):
            sizes_in_set = set(str(x["size"]) for x in spls)
            if len(sizes_in_set) != 1:
                errors.append(f"Sơ đồ {mid}, set_id={sid} lẫn nhiều cỡ: {sizes_in_set}.")
                continue
            sz = next(iter(sizes_in_set))
            marker_size_sets[mid][sz] += 1
            cut_counts[sz] += plies_m

            got_counts: Dict[str, int] = defaultdict(int)
            for x in spls:
                got_counts[str(x["piece_id"])] += 1

            expected = pieces_by_size.get(sz, {})
            for req_pid, req_qty in expected.items():
                got_q = got_counts.get(req_pid, 0)
                if got_q < req_qty:
                    msg = f"Sơ đồ {mid}, bộ set_id={sid} (cỡ {sz}) thiếu {req_qty - got_q} chi tiết '{req_pid}'."
                    missing_pieces.append(msg)
                    errors.append(msg)
                elif got_q > req_qty:
                    errors.append(
                        f"Sơ đồ {mid}, bộ set_id={sid} (cỡ {sz}) thừa {got_q - req_qty} chi tiết '{req_pid}'."
                    )
            for got_pid in got_counts:
                if got_pid not in expected:
                    errors.append(
                        f"Sơ đồ {mid}, bộ set_id={sid} (cỡ {sz}) chứa chi tiết lạ '{got_pid}'."
                    )

            if rotation_mode == "SET_ONE_WAY":
                common_angs = {0, 180}
                for x in spls:
                    common_angs &= set(x.get("_valid_angs_tmp", []))
                if not common_angs:
                    errors.append(
                        f"Sơ đồ {mid}, bộ set_id={sid} (cỡ {sz}) vi phạm chế độ Mỗi bộ 1 chiều (các chi tiết trong bộ không cùng góc 0° hoặc 180°)."
                    )

        for x in pls:
            x.pop("_valid_angs_tmp", None)

        m_cnt = len(pl_polys)
        if HAS_SHAPELY and m_cnt > 1:
            shrunk = [p.buffer(-0.5 * TOL_MM) for p in pl_polys]
            tree = STRtree(shrunk)
            for i in range(m_cnt):
                if shrunk[i].is_empty:
                    continue
                cands = tree.query(shrunk[i])
                for j in cands:
                    j = int(j)
                    if j <= i or shrunk[j].is_empty:
                        continue
                    if shrunk[i].intersects(shrunk[j]):
                        inter_area = shrunk[i].intersection(shrunk[j]).area
                        if inter_area > 1e-5:
                            errors.append(
                                f"Sơ đồ {mid}: chồng lấn vượt sai số {TOL_MM}mm giữa chi tiết #{i} ({pls[i]['size']}:{pls[i]['piece_id']}) và #{j} ({pls[j]['size']}:{pls[j]['piece_id']}) (diện tích lấn={inter_area:.4f}mm²)."
                            )
                            if len(errors) > 50:
                                break
                if len(errors) > 50:
                    break
            # Compute min_gap_mm via original polygons within 1mm bbox expansion (exact AABB query avoids costly GEOS buffer!)
            raw_tree = STRtree(pl_polys)
            for i in range(m_cnt):
                ax0, ay0, ax1, ay1 = pl_bboxes[i]
                for j in raw_tree.query(box(ax0 - 1.0, ay0 - 1.0, ax1 + 1.0, ay1 + 1.0)):
                    j = int(j)
                    if j <= i:
                        continue
                    bx0, by0, bx1, by1 = pl_bboxes[j]
                    if ax1 + 1.0 < bx0 or bx1 + 1.0 < ax0 or ay1 + 1.0 < by0 or by1 + 1.0 < ay0:
                        continue
                    d = pl_polys[i].distance(pl_polys[j])
                    if d < global_min_gap_mm:
                        global_min_gap_mm = d
        elif m_cnt > 1:
            for i in range(m_cnt):
                ax0, ay0, ax1, ay1 = pl_bboxes[i]
                for j in range(i + 1, m_cnt):
                    bx0, by0, bx1, by1 = pl_bboxes[j]
                    if ax1 <= bx0 + TOL_MM or bx1 <= ax0 + TOL_MM or ay1 <= by0 + TOL_MM or by1 <= ay0 + TOL_MM:
                        if not (ax1 + 1.0 < bx0 or bx1 + 1.0 < ax0 or ay1 + 1.0 < by0 or by1 + 1.0 < ay0):
                            global_min_gap_mm = min(global_min_gap_mm, fallback_poly_dist(pl_polys[i], pl_polys[j]))
                        continue
                    if fallback_polys_overlap(pl_polys[i], pl_polys[j], TOL_MM):
                        errors.append(
                            f"Sơ đồ {mid}: chồng lấn giữa chi tiết #{i} và #{j}."
                        )
                    else:
                        global_min_gap_mm = min(global_min_gap_mm, fallback_poly_dist(pl_polys[i], pl_polys[j]))

    if global_min_gap_mm == float("inf"):
        global_min_gap_mm = 0.0

    all_sizes = sorted(set(order.keys()) | set(cut_counts.keys()))
    for sz in all_sizes:
        req = order.get(sz, 0)
        got = cut_counts.get(sz, 0)
        if got != req:
            errors.append(f"Sai số lượng đơn hàng cỡ {sz}: cắt={got}, đặt hàng={req}.")

    ordered_mids = [int(m["marker_id"]) for m in markers_list if int(m["marker_id"]) in marker_spreads]
    num_markers = len(ordered_mids)
    num_spreads = sum(len(marker_spreads[mid]) for mid in ordered_mids)
    marker_lengths_m = [round(marker_lengths_mm.get(mid, 0.0) / 1000.0, 6) for mid in ordered_mids]
    marker_efficiencies_pct = []
    total_fabric_mm = 0.0
    total_piece_area_all_plies_mm2 = 0.0
    fabric_allocated_by_size_m: Dict[str, float] = defaultdict(float)

    for mid in ordered_mids:
        L_mm = marker_lengths_mm.get(mid, 0.0)
        A_mm2 = marker_piece_area_mm2.get(mid, 0.0)
        plies = sum(marker_spreads[mid])
        eff = (A_mm2 / (L_mm * W) * 100.0) if (L_mm > 0 and W > 0) else 0.0
        marker_efficiencies_pct.append(round(eff, 4))
        fab_m = (L_mm / 1000.0) * plies
        total_fabric_mm += L_mm * plies
        total_piece_area_all_plies_mm2 += A_mm2 * plies

        if A_mm2 > 0:
            for sz, s_cnt in marker_size_sets[mid].items():
                sz_area = s_cnt * set_area_by_size[sz]
                fabric_allocated_by_size_m[sz] += fab_m * (sz_area / A_mm2)

    total_fabric_m = total_fabric_mm / 1000.0
    overall_eff_pct = (
        (total_piece_area_all_plies_mm2 / (total_fabric_mm * W)) * 100.0
        if (total_fabric_mm > 0 and W > 0)
        else 0.0
    )
    total_products = sum(order.values())
    avg_consumption = (total_fabric_m / total_products) if total_products > 0 else 0.0
    size_consumption = {
        sz: round(fabric_allocated_by_size_m[sz] / qty, 6)
        for sz, qty in order.items()
        if qty > 0
    }
    used_equiv_length_m = (total_piece_area_all_plies_mm2 / (W * 1000.0)) if W > 0 else 0.0
    waste_fabric_m = max(0.0, total_fabric_m - used_equiv_length_m)

    metrics = {
        "num_markers": num_markers,
        "num_spreads": num_spreads,
        "marker_lengths_m": marker_lengths_m,
        "marker_efficiencies_pct": marker_efficiencies_pct,
        "overall_efficiency_pct": round(overall_eff_pct, 4),
        "total_fabric_m": round(total_fabric_m, 6),
        "theoretical_100pct_fabric_m": round(used_equiv_length_m, 6),
        "avg_consumption_m_per_pc": round(avg_consumption, 6),
        "size_consumption_m_per_pc": size_consumption,
        "waste_fabric_m": round(waste_fabric_m, 6),
        "min_gap_mm": round(global_min_gap_mm, 4),
        "processing_time_min": round(processing_time_sec / 60.0, 4),
        "processing_time_sec": round(processing_time_sec, 3),
    }

    return {
        "valid": len(errors) == 0,
        "missing_pieces": missing_pieces,
        "errors": errors,
        "metrics": metrics,
    }


def validate_single_marker(
    dataset: Dict[str, Any],
    ratio: Dict[str, int],
    placements: List[Dict[str, Any]],
    rotation_mode: str = "FREE_180",
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
    processing_time_sec: float = 0.0,
) -> Dict[str, Any]:
    fake_ds = {
        "W": dataset["W"],
        "order": {k: int(v) for k, v in ratio.items() if int(v) > 0},
        "pieces": dataset["pieces"],
    }
    fake_res = {
        "markers": [{"marker_id": 1, "spreads": [1]}],
        "placements": [
            {
                "marker_id": 1,
                "set_id": pl["set_id"],
                "size": pl["size"],
                "piece_id": pl["piece_id"],
                "vertices": pl["vertices"],
            }
            for pl in placements
        ],
    }
    return validate_solution(
        fake_ds,
        fake_res,
        rotation_mode=rotation_mode,
        max_table_length=max_table_length,
        piece_rotations=piece_rotations,
        processing_time_sec=processing_time_sec,
    )


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python src/checker_final.py <dataset.json> <result.json> [ALL_ONE_WAY|SET_ONE_WAY|FREE_180]")
        sys.exit(1)
    ds = json.load(open(sys.argv[1], "r", encoding="utf-8"))
    res = json.load(open(sys.argv[2], "r", encoding="utf-8"))
    mode = sys.argv[3] if len(sys.argv) > 3 else "FREE_180"
    rep = validate_solution(ds, res, rotation_mode=mode)
    print(json.dumps(rep, indent=2, ensure_ascii=False))
    sys.exit(0 if rep["valid"] else 1)
