import argparse
import concurrent.futures
import glob
import itertools
import json
import math
import os
import subprocess
import sys
import tempfile
import time
from functools import reduce
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checker_final import poly_area, validate_single_marker, validate_solution

SIZE_ORDER = ["S", "M", "L", "XL"]


def ordered_sizes(order: Dict[str, int]) -> List[str]:
    active = [s for s in SIZE_ORDER if order.get(s, 0) > 0]
    for s in sorted(order.keys()):
        if order[s] > 0 and s not in active:
            active.append(s)
    return active


def set_areas(dataset: Dict[str, Any]) -> Dict[str, float]:
    areas: Dict[str, float] = {}
    for p in dataset.get("pieces", []):
        sz = str(p["size"])
        areas[sz] = areas.get(sz, 0.0) + poly_area(p["vertices"]) * int(p["quantity"])
    return areas


def estimate_max_sets_for_table(
    W: float,
    areas: Dict[str, float],
    order: Dict[str, int],
    max_table_length: Optional[float],
    default_cap: int = 12,
) -> int:
    if max_table_length is None:
        return default_cap
    tot_qty = sum(v for v in order.values() if v > 0)
    if tot_qty == 0 or W <= 0:
        return default_cap
    avg_area = sum(areas.get(sz, 0.0) * q for sz, q in order.items() if q > 0) / tot_qty
    if avg_area <= 0:
        return default_cap
    # Assume ~86% fill when estimating safe max sets
    est_sets = int((max_table_length * W * 0.86) // avg_area)
    return max(1, min(default_cap, est_sets))


def split_plies_into_spreads(plies: int, max_plies: int) -> List[int]:
    if plies <= 0:
        return []
    if max_plies <= 0:
        max_plies = 100
    spreads = []
    rem = plies
    while rem > max_plies:
        spreads.append(max_plies)
        rem -= max_plies
    if rem > 0:
        spreads.append(rem)
    return spreads


def decompose_order(
    order: Dict[str, int],
    k_max: int,
    strategy: str = "bulk",
) -> List[Tuple[Dict[str, int], int]]:
    """
    Returns a list of (ratio_dict, plies) that sums EXACTLY to `order` (0 excess, 0 shortage).
    Each marker has 1 <= sum(ratio) <= k_max and plies >= 1.
    Strategies:
      - "bulk": largest multi-size markers covering most of the order (minimizes end-loss).
      - "balanced": moderate markers keeping ratio close to remaining order, minimizing marker count.
      - "compact": smaller compact markers (3-5 sets) for shorter tables.
    """
    rem = {s: int(v) for s, v in order.items() if int(v) > 0}
    if not rem:
        return []
    sizes = ordered_sizes(rem)
    k_max = max(1, k_max)

    # Helper: try to decompose `rem` strictly in units of `k_max` / largest common divisor
    def merge_same_ratios(plan: List[Tuple[Dict[str, int], int]]) -> List[Tuple[Dict[str, int], int]]:
        merged: Dict[Tuple[Tuple[str, int], ...], int] = {}
        for r, p in plan:
            clean = {s: int(v) for s, v in r.items() if int(v) > 0}
            if not clean or p <= 0:
                continue
            key = tuple((s, clean[s]) for s in sizes if clean.get(s, 0) > 0)
            merged[key] = merged.get(key, 0) + p
        out = []
        for key, p in merged.items():
            out.append(({k: v for k, v in key}, p))
        out.sort(key=lambda item: (-sum(item[0].values()) * item[1], -sum(item[0].values())))
        return out

    # Scale remainder by order GCD when possible to keep markers high-ply & avoid 1-set tails
    g_all = reduce(math.gcd, rem.values())
    unit = 1
    if strategy == "bulk" and g_all >= 5:
        unit = g_all
    elif strategy == "balanced" and g_all >= 5:
        # Check if half/divisor works better
        unit = g_all

    def greedy_decompose(target: Dict[str, int], target_k: int) -> List[Tuple[Dict[str, int], int]]:
        cur = {s: int(target.get(s, 0)) for s in sizes if int(target.get(s, 0)) > 0}
        plan: List[Tuple[Dict[str, int], int]] = []
        guard = 0
        while cur and guard < 100:
            guard += 1
            active = [s for s in sizes if cur.get(s, 0) > 0]
            tot_rem = sum(cur.values())
            if tot_rem <= target_k:
                plan.append(({s: cur[s] for s in active}, 1))
                break

            # Choose a candidate ratio proportional to cur with sum <= target_k
            best_cand = None
            best_score = -1.0

            # Test different target marker sizes K from target_k down to max(1, target_k - 3)
            k_lo = max(1, target_k - 3) if strategy != "compact" else max(1, target_k - 2)
            for K in range(min(target_k, tot_rem), k_lo - 1, -1):
                # Proportional rounded-down ratio
                raw = {s: (cur[s] * K) / tot_rem for s in active}
                ratio = {s: int(math.floor(raw[s])) for s in active}
                used = sum(ratio.values())
                # Distribute remaining slots by largest fractional part
                fracs = sorted(active, key=lambda s: -(raw[s] - ratio[s]))
                fi = 0
                while used < K and fi < len(fracs) * 2:
                    s = fracs[fi % len(fracs)]
                    if ratio[s] + 1 <= cur[s]:
                        ratio[s] += 1
                        used += 1
                    fi += 1
                ratio = {s: v for s, v in ratio.items() if v > 0}
                if not ratio:
                    continue
                # Find max feasible plies for this ratio
                max_p = min(cur[s] // ratio[s] for s in ratio)
                if max_p <= 0:
                    continue
                # Also try clean GCD-aligned plies (e.g., if cur = {S:49, M:49, L:38, XL:26})
                cand_plies = [max_p]
                if max_p >= 2 and strategy == "bulk":
                    # Test slightly fewer plies to see if remainder divides cleanly
                    for sub in (1, 2):
                        if max_p - sub >= 1:
                            cand_plies.append(max_p - sub)
                for p in cand_plies:
                    left = {s: cur[s] - ratio.get(s, 0) * p for s in active}
                    left_nz = [v for v in left.values() if v > 0]
                    covered = sum(ratio.values()) * p
                    cov_frac = covered / tot_rem
                    left_sum = sum(left_nz)
                    # Bonus if remainder is 0 or divides cleanly with >= 4 sets or nice GCD
                    rem_bonus = 0.0
                    if left_sum == 0:
                        rem_bonus = 10.0
                    else:
                        lg = reduce(math.gcd, left_nz)
                        if lg >= 5:
                            rem_bonus = 2.0
                        elif left_sum <= target_k:
                            rem_bonus = 3.0 if left_sum >= max(2, target_k // 2) else -1.5
                        elif lg >= 2:
                            rem_bonus = 0.5
                    # Prefer larger K and higher coverage
                    score = cov_frac * 5.0 + (sum(ratio.values()) / max(1, target_k)) * 1.5 + rem_bonus
                    if strategy == "balanced":
                        # Penalize leaving single-size tiny remnants
                        if len(left_nz) == 1 and left_nz[0] < target_k:
                            score -= 0.8
                    if score > best_score:
                        best_score = score
                        best_cand = (ratio, p)

            if best_cand is None:
                # Fallback: pick smallest remaining count as plies
                s_min = min(active, key=lambda s: cur[s])
                p = cur[s_min]
                r = {}
                used = 0
                for s in active:
                    take = min(cur[s] // p, target_k - used)
                    if take > 0:
                        r[s] = take
                        used += take
                if not r:
                    r = {active[0]: 1}
                    p = min(cur[active[0]], 1)
                best_cand = (r, p)

            r, p = best_cand
            plan.append((r, p))
            for s, v in r.items():
                cur[s] -= v * p
                if cur[s] <= 0:
                    del cur[s]
        return plan

    # Try both scaled-by-unit (if g_all >= 2) and raw decomposition, pick cleanest one
    candidates: List[List[Tuple[Dict[str, int], int]]] = []
    if unit > 1:
        scaled = {s: rem[s] // unit for s in sizes}
        p_scaled = greedy_decompose(scaled, k_max)
        p_expanded = [(r, p * unit) for r, p in p_scaled]
        candidates.append(merge_same_ratios(p_expanded))
    candidates.append(merge_same_ratios(greedy_decompose(rem, k_max)))

    # Exact 1/2/3-Marker GCD Search: eliminates tiny 1-ply remnant markers!
    if g_all >= 1:
        q = {s: rem[s] // g_all for s in sizes}
        q_max = max(q.values())
        q_tot = sum(q.values())
        min_k = min(k_max, max(3, k_max // 2))
        for p1 in range(1, q_max + 1):
            # Choose r1[s] <= q[s] // p1 with sum <= k_max maximizing p1 * sum(r1)
            caps = {s: q[s] // p1 for s in sizes}
            if sum(caps.values()) < min(min_k, q_tot):
                continue
            raw_r = {s: min(caps[s], max(0, int(round(q[s] * min(k_max, sum(caps.values())) / max(1, q_tot))))) for s in sizes}
            # Fix sum <= k_max
            while sum(raw_r.values()) > k_max:
                s_drop = max((s for s in sizes if raw_r[s] > 0), key=lambda s: raw_r[s] * p1 - q[s] * 0.5)
                raw_r[s_drop] -= 1
            # Fill up remaining slots up to k_max
            while sum(raw_r.values()) < k_max:
                avail_s = [s for s in sizes if raw_r[s] < caps[s]]
                if not avail_s:
                    break
                s_add = max(avail_s, key=lambda s: q[s] - raw_r[s] * p1)
                raw_r[s_add] += 1
            r1 = {s: v for s, v in raw_r.items() if v > 0}
            if not r1 or sum(r1.values()) < min(min_k, q_tot):
                continue
            rem1 = {s: q[s] - r1.get(s, 0) * p1 for s in sizes}
            rem1_nz = {s: v for s, v in rem1.items() if v > 0}
            if not rem1_nz:
                candidates.append(merge_same_ratios([(r1, p1 * g_all)]))
                continue
            p2_g = reduce(math.gcd, rem1_nz.values())
            r2_exact = {s: v // p2_g for s, v in rem1_nz.items()}
            if sum(r2_exact.values()) <= k_max and sum(r2_exact.values()) >= min(3, sum(rem1_nz.values())):
                candidates.append(merge_same_ratios([(r1, p1 * g_all), (r2_exact, p2_g * g_all)]))
            # Also try exact 2-marker split of rem1 -> 3-marker total
            rem1_tot = sum(rem1_nz.values())
            if rem1_tot <= 2 * k_max:
                for p2 in range(1, max(rem1_nz.values()) + 1):
                    c2 = {s: rem1_nz[s] // p2 for s in rem1_nz}
                    if sum(c2.values()) == 0:
                        continue
                    r2 = {}
                    u2 = 0
                    for s in sorted(rem1_nz.keys(), key=lambda s: -rem1_nz[s]):
                        tk = min(c2[s], k_max - u2)
                        if tk > 0:
                            r2[s] = tk
                            u2 += tk
                    if u2 < 3:
                        continue
                    rem2 = {s: rem1_nz[s] - r2.get(s, 0) * p2 for s in rem1_nz}
                    rem2_nz = {s: v for s, v in rem2.items() if v > 0}
                    if not rem2_nz:
                        candidates.append(merge_same_ratios([(r1, p1 * g_all), (r2, p2 * g_all)]))
                    else:
                        p3_g = reduce(math.gcd, rem2_nz.values())
                        r3_exact = {s: v // p3_g for s, v in rem2_nz.items()}
                        if sum(r3_exact.values()) <= k_max and sum(r3_exact.values()) >= 3:
                            candidates.append(merge_same_ratios([(r1, p1 * g_all), (r2, p2 * g_all), (r3_exact, p3_g * g_all)]))

    # If bulk & unit == g_all has a single-size remainder marker, also try 1/1/1/1 core + remainder
    min_q = min(rem.values())
    if len(sizes) >= 2 and min_q >= 1:
        base_r = {s: 1 for s in sizes}
        if len(base_r) <= k_max:
            # Find biggest integer multiple m such that m * len(sizes) <= k_max and m <= min_q
            mult = min(k_max // len(base_r), min_q)
            if strategy == "compact":
                mult = 1
            if mult >= 1:
                r1 = {s: mult for s in sizes}
                p1 = min_q // mult
                if p1 >= 1:
                    left = {s: rem[s] - mult * p1 for s in sizes if rem[s] - mult * p1 > 0}
                    tail = greedy_decompose(left, k_max) if left else []
                    candidates.append(merge_same_ratios([(r1, p1)] + tail))

    def plan_rank(pl: List[Tuple[Dict[str, int], int]]) -> Tuple[float, int]:
        tot_sets_all = sum(sum(r.values()) * p for r, p in pl)
        weighted_avg_k = sum(sum(r.values()) * sum(r.values()) * p for r, p in pl) / max(1, tot_sets_all)
        tiny_markers = sum(1 for r, _ in pl if sum(r.values()) <= 2)
        if strategy == "bulk":
            return (weighted_avg_k - 1.8 * tiny_markers - 0.15 * len(pl), -len(pl))
        elif strategy == "balanced":
            return (-len(pl) * 1.2 + weighted_avg_k * 0.45 - 1.5 * tiny_markers, -tiny_markers)
        else:
            return (weighted_avg_k * 0.6 - 0.25 * len(pl) - 0.8 * tiny_markers, -len(pl))

    best = max(candidates, key=plan_rank)
    return best


def find_even_2marker_plans(
    order: Dict[str, int],
    k_min: int = 6,
    k_max: int = 18,
    max_results: int = 3,
) -> List[List[Tuple[Dict[str, int], int]]]:
    """
    Exact 2-marker decomposition maximizing even size counts (enables 0°+180° self-pairing)
    and multi-size diversity (mixing S and XL together).
    """
    sizes = ordered_sizes(order)
    if len(sizes) < 2:
        return []
    g_raw = reduce(math.gcd, [int(order[s]) for s in sizes])
    unit = 5 if (g_raw % 5 == 0) else g_raw
    q = {s: int(order[s]) // unit for s in sizes}
    q_tot = sum(q.values())
    max_q = max(q.values())
    cands: List[Tuple[float, List[Tuple[Dict[str, int], int]]]] = []

    for p1 in range(1, max_q + 1):
        for p2 in range(1, p1 + 1):
            opts: List[List[Tuple[int, int]]] = []
            ok = True
            for s in sizes:
                qs = q[s]
                so: List[Tuple[int, int]] = []
                for a in range(0, min(k_max, qs // p1) + 1):
                    rem = qs - p1 * a
                    if rem >= 0 and rem % p2 == 0:
                        b = rem // p2
                        if b <= k_max:
                            so.append((a, b))
                if not so:
                    ok = False
                    break
                opts.append(so)
            if not ok or math.prod(len(o) for o in opts) > 6000:
                continue
            for comb in itertools.product(*opts):
                k1 = sum(c[0] for c in comb)
                k2 = sum(c[1] for c in comb)
                if not (k_min <= k1 <= k_max and k_min <= k2 <= k_max):
                    continue
                r1 = {sizes[i]: comb[i][0] for i in range(len(sizes)) if comb[i][0] > 0}
                r2 = {sizes[i]: comb[i][1] for i in range(len(sizes)) if comb[i][1] > 0}
                if r1 == r2:
                    continue
                w1 = (k1 * p1) / max(1, q_tot)
                w2 = (k2 * p2) / max(1, q_tot)
                ev1 = sum(v for v in r1.values() if v % 2 == 0) / k1
                ev2 = sum(v for v in r2.values() if v % 2 == 0) / k2
                even_sc = w1 * ev1 + w2 * ev2
                div_sc = w1 * (len(r1) / len(sizes)) + w2 * (len(r2) / len(sizes))
                min_plies = min(p1, p2) * unit
                ply_bonus = min(1.5, min_plies / 15.0)
                xl_pen = 0.0
                for r, w in [(r1, w1), (r2, w2)]:
                    if r.get("XL", 0) / sum(r.values()) > 0.45 and r.get("S", 0) == 0:
                        xl_pen += w * 2.0
                avg_k = w1 * k1 + w2 * k2
                sc = 6.0 * even_sc + 3.0 * div_sc + ply_bonus + 0.12 * avg_k - xl_pen
                pl_s = sorted([(r1, p1 * unit), (r2, p2 * unit)], key=lambda x: -sum(x[0].values()) * x[1])
                cands.append((sc, pl_s))

    cands.sort(key=lambda x: -x[0])
    out: List[List[Tuple[Dict[str, int], int]]] = []
    seen = set()
    for _sc, pl in cands:
        sig = tuple((tuple(sorted(r.items())), p) for r, p in pl)
        if sig not in seen:
            seen.add(sig)
            out.append(pl)
        if len(out) >= max_results:
            break
    return out


def find_even_core_plans(
    order: Dict[str, int],
    k_min: int = 8,
    k_max: int = 24,
    max_results: int = 2,
) -> List[List[Tuple[Dict[str, int], int]]]:
    """
    v10.0 All-Even Core decomposition: M#1 has ALL size counts even (perfect 0°+180° self-pairing),
    M#2 is an all-even secondary (or exact remainder), optional tiny exact M#3 remnant.
    e.g. 228: 12b(S4,M4,L2,XL2)x55 + 14b(S2,M2,L8,XL2)x10 + 2b(S1,M1)x5.
    """
    sizes = ordered_sizes(order)
    if len(sizes) < 2:
        return []
    tot = sum(order.values())
    g_raw = reduce(math.gcd, [int(order[s]) for s in sizes])
    unit = 5 if (g_raw % 5 == 0) else 1
    cands: List[Tuple[float, List[Tuple[Dict[str, int], int]]]] = []

    def even_floor(v: int) -> int:
        return v - (v % 2)

    def exact_tail(rem: Dict[str, int]) -> List[Tuple[Dict[str, int], int]]:
        out = []
        g = reduce(math.gcd, rem.values())
        for p in sorted([d for d in range(1, g + 1) if g % d == 0], reverse=True):
            r = {s: v // p for s, v in rem.items()}
            # Reject degenerate 1-ply single-size multi-set tails like ({'L': 5}, 1) when multi-ply exists
            if p == 1 and len(r) == 1 and sum(r.values()) >= 3 and g > 1:
                continue
            if 2 <= sum(r.values()) <= k_max or (sum(r.values()) < 2 and sum(rem.values()) < 2):
                out.append((r, p))
                if len(out) >= 2:
                    break
        return out

    max_p = max(order.values())
    for p1 in range(unit, max_p + 1, unit):
        r1 = {s: even_floor(order[s] // p1) for s in sizes}
        r1 = {s: v for s, v in r1.items() if v > 0}
        k1 = sum(r1.values())
        if not (k_min <= k1 <= k_max):
            continue
        rem = {s: order[s] - r1.get(s, 0) * p1 for s in sizes}
        rem = {s: v for s, v in rem.items() if v > 0}
        cov1 = k1 * p1 / max(1, tot)
        if not rem:
            cands.append((100.0 + k1 * 0.01, [(r1, p1)]))
            continue
        # 2-marker exact tail
        for r2, p2 in exact_tail(rem):
            k2 = sum(r2.values())
            ev2 = sum(v for v in r2.values() if v % 2 == 0) / max(1, k2)
            sc = 10.0 * (cov1 + (1 - cov1) * ev2) + 0.05 * k1 - 0.6 * (1 if k2 <= 2 else 0)
            cands.append((sc, [(r1, p1), (r2, p2)]))
        # 3-marker: even M#2 + exact remnant M#3
        rem_tot = sum(rem.values())
        for p2 in range(unit, max(rem.values()) + 1, unit):
            r2 = {s: even_floor(rem[s] // p2) for s in rem}
            r2 = {s: v for s, v in r2.items() if v > 0}
            k2 = sum(r2.values())
            if not (6 <= k2 <= k_max):
                continue
            rem2 = {s: rem[s] - r2.get(s, 0) * p2 for s in rem}
            rem2 = {s: v for s, v in rem2.items() if v > 0}
            if not rem2:
                cands.append((10.0 * 1.0 + 0.05 * k1, [(r1, p1), (r2, p2)]))
                continue
            tails = exact_tail(rem2)
            if not tails:
                continue
            r3, p3 = tails[0]
            cov2 = k2 * p2 / max(1, tot)
            sc = 10.0 * (cov1 + cov2) + 0.05 * k1 - 0.35 - 0.4 * (sum(rem2.values()) / max(1, rem_tot))
            cands.append((sc, [(r1, p1), (r2, p2), (r3, p3)]))

    cands.sort(key=lambda x: -x[0])
    out: List[List[Tuple[Dict[str, int], int]]] = []
    seen = set()
    for _sc, pl in cands:
        acc: Dict[Tuple[Tuple[str, int], ...], int] = {}
        for r_, p_ in pl:
            k_ = tuple(sorted(r_.items()))
            acc[k_] = acc.get(k_, 0) + p_
        pl_m = sorted([(dict(k_), p_) for k_, p_ in acc.items()], key=lambda it: -sum(it[0].values()) * it[1])
        sig = tuple(sorted((tuple(sorted(r.items())), p) for r, p in pl_m))
        if sig in seen:
            continue
        seen.add(sig)
        out.append(pl_m)
        if len(out) >= max_results:
            break
    return out


def synthesize_optimal_bnb_plans(
    dataset: Dict[str, Any],
    rotation_mode: str,
    order: Dict[str, int],
    extra_markers: Optional[Dict[Tuple[Tuple[str, int], ...], Dict[str, Any]]] = None,
    max_sets_per_marker: Optional[int] = None,
    max_table_length: Optional[float] = None,
    max_markers: int = 4,
    time_cap_s: float = 2.5,
) -> List[Tuple[float, List[Tuple[Dict[str, int], int]]]]:
    """
    v10.0 Exact Branch-and-Bound Set-Partitioning over ALL valid cached markers (pure Python, no scipy).
    Minimizes total fabric sum(L_i * plies_i) s.t. sum(ratio_i * plies_i) == order exactly, <= max_markers markers.
    Returns up to 2 plans [(fabric_mm, markers)] (best overall and best with <= 2 markers).
    """
    sizes = ordered_sizes(order)
    areas = set_areas(dataset)
    pool: Dict[Tuple[Tuple[str, int], ...], Tuple[Dict[str, int], float]] = {}
    prefix = f"{dataset_signature(dataset)}_{rotation_mode}_"
    if os.path.exists(CACHE_DIR):
        for path in glob.glob(os.path.join(CACHE_DIR, f"{prefix}*.json")):
            fname = os.path.basename(path)
            rd = parse_ratio_filename_str(fname[len(prefix):-5])
            if not rd or any(s not in order or rd[s] > order[s] for s in rd):
                continue
            try:
                with open(path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                if not meta.get("valid", False):
                    continue
                pool[ratio_key(rd)] = (rd, float(meta.get("length_mm", 1e18)))
            except Exception:
                continue
    for rk, res in (extra_markers or {}).items():
        if not res.get("valid", False):
            continue
        rd = {k: v for k, v in rk}
        if any(s not in order or rd[s] > order[s] for s in rd):
            continue
        L = float(res.get("length_mm", 1e18))
        if rk not in pool or L < pool[rk][1]:
            pool[rk] = (rd, L)

    W = float(dataset["W"])
    items = []
    for rk, (rd, L) in pool.items():
        if L <= 0 or L >= 1e17:
            continue
        if max_sets_per_marker is not None and sum(rd.values()) > int(max_sets_per_marker):
            continue
        if max_table_length is not None and L > float(max_table_length) + 0.01:
            continue
        A = sum(areas.get(s, 0.0) * v for s, v in rd.items())
        items.append((A / (L * W), rd, L, A))
    if not items:
        return []
    items.sort(key=lambda x: -x[0])
    n = len(items)

    # Last-marker exact lookup: primitive ratio -> [(multiplier, idx)]
    def prim(rd: Dict[str, int]) -> Tuple[Tuple[Tuple[str, int], ...], int]:
        g = reduce(math.gcd, rd.values())
        return tuple((s, rd[s] // g) for s in sizes if rd.get(s, 0) > 0), g

    prim_map: Dict[Tuple[Tuple[str, int], ...], List[Tuple[int, int]]] = {}
    for idx, (_e, rd, _L, _A) in enumerate(items):
        pk, g = prim(rd)
        prim_map.setdefault(pk, []).append((g, idx))

    t0 = time.time()
    best = {"all": (1e30, None), "two": (1e30, None)}
    nodes = [0]

    def record(fab: float, chosen: List[Tuple[int, int]]):
        key_list = ["all"] + (["two"] if len(chosen) <= 2 else [])
        for kname in key_list:
            if fab < best[kname][0] - 1e-6:
                best[kname] = (fab, list(chosen))

    # v11.0 Fast Greedy Upper-Bound Seeding: prunes 95%+ of BnB nodes on IN51 & PPJ!
    rk_to_idx = {ratio_key(rd): idx for idx, (_e, rd, _L, _A) in enumerate(items)}
    for start_seed in range(min(12, n)):
        rem_g = {s: int(order[s]) for s in sizes if int(order[s]) > 0}
        fab_g = 0.0
        chosen_g: List[Tuple[int, int]] = []
        for gi in range(start_seed, n):
            if not rem_g or len(chosen_g) >= max_markers:
                break
            _eg, rdg, Lg, _Ag = items[gi]
            pm = min(rem_g[s] // v if s in rem_g else 0 for s, v in rdg.items())
            if pm > 0:
                chosen_g.append((gi, pm))
                fab_g += Lg * pm
                rem_g = {s: rem_g[s] - rdg.get(s, 0) * pm for s in rem_g if rem_g[s] - rdg.get(s, 0) * pm > 0}
        if not rem_g and 1 <= len(chosen_g) <= max_markers:
            chosen_g.sort(key=lambda x: x[0])
            record(fab_g, chosen_g)
    # Also seed from historical best_plan_ratios.json if all its markers are in pool!
    if os.path.exists(BEST_RATIOS_PATH):
        try:
            bmap = json.load(open(BEST_RATIOS_PATH, "r", encoding="utf-8"))
            bentry = bmap.get(dataset_signature(dataset), {})
            mps = bentry.get("marker_plan", [])
            if 1 <= len(mps) <= max_markers:
                ch_h = []
                fab_h = 0.0
                tot_h: Dict[str, int] = {}
                ok_h = True
                for mp in mps:
                    rk_h = ratio_key(mp.get("ratio", {}))
                    pl_h = int(mp.get("plies", 0))
                    if rk_h not in rk_to_idx or pl_h <= 0:
                        ok_h = False
                        break
                    idx_h = rk_to_idx[rk_h]
                    ch_h.append((idx_h, pl_h))
                    fab_h += items[idx_h][2] * pl_h
                    for s, v in items[idx_h][1].items():
                        tot_h[s] = tot_h.get(s, 0) + v * pl_h
                if ok_h and tot_h == {s: int(order[s]) for s in sizes if int(order[s]) > 0}:
                    ch_h.sort(key=lambda x: x[0])
                    record(fab_h, ch_h)
        except Exception:
            pass

    def dfs(start: int, rem: Dict[str, int], fab: float, chosen: List[Tuple[int, int]]):
        nodes[0] += 1
        if (nodes[0] & 1023) == 0 and time.time() - t0 > time_cap_s:
            raise TimeoutError
        if not rem:
            record(fab, chosen)
            return
        rem_area = sum(areas.get(s, 0.0) * v for s, v in rem.items())
        # exact closing marker (any index >= start keeps canonical ordering)
        pk, g = prim(rem)
        for mult, idx in prim_map.get(pk, []):
            if idx < start or g % mult != 0:
                continue
            p = g // mult
            record(fab + items[idx][2] * p, chosen + [(idx, p)])
        if len(chosen) + 1 >= max_markers:
            return
        for i in range(start, n):
            e_i, rd, L, A = items[i]
            # Bound: all remaining garments need at least rem_area / (e_i * W) fabric (items sorted by eff desc)
            if fab + rem_area / (e_i * W) >= best["all"][0] - 1e-6:
                return
            pmax = min(rem[s] // v if s in rem else 0 for s, v in rd.items())
            if pmax <= 0:
                continue
            for p in range(pmax, 0, -1):
                nrem = {s: rem[s] - rd.get(s, 0) * p for s in rem}
                nrem = {s: v for s, v in nrem.items() if v > 0}
                nfab = fab + L * p
                nrem_area = rem_area - A * p
                if nrem and nfab + nrem_area / (e_i * W) >= best["all"][0] - 1e-6:
                    continue
                dfs(i + 1, nrem, nfab, chosen + [(i, p)])

    try:
        dfs(0, {s: int(order[s]) for s in sizes if int(order[s]) > 0}, 0.0, [])
    except TimeoutError:
        pass

    out = []
    seen = set()
    for kname in ("all", "two"):
        fab, chosen = best[kname]
        if chosen is None:
            continue
        ms = [(dict(items[idx][1]), p) for idx, p in chosen]
        ms.sort(key=lambda it: (-sum(it[0].values()) * it[1], -sum(it[0].values())))
        sig = tuple(sorted((tuple(sorted(r.items())), p) for r, p in ms))
        if sig in seen:
            continue
        seen.add(sig)
        out.append((fab, ms))
    return out


def generate_3_plans(
    dataset: Dict[str, Any],
    max_sets_per_marker: Optional[int] = None,
    max_table_length: Optional[float] = None,
    deep: bool = False,
) -> List[Dict[str, Any]]:
    W = float(dataset["W"])
    order = {k: int(v) for k, v in dataset.get("order", {}).items() if int(v) > 0}
    areas = set_areas(dataset)
    tot_qty = sum(order.values())
    sizes = ordered_sizes(order)

    plans = []
    seen_sigs = set()

    if max_sets_per_marker is not None:
        k_user = max(1, int(max_sets_per_marker))
        k1 = estimate_max_sets_for_table(W, areas, order, max_table_length, k_user)
        k2 = max(1, min(k1, max(k1 - 2, int(round(k1 * 0.75)))))
        k3 = max(1, min(k2, max(1, int(round(k1 * 0.55)))))
        specs = [
            ("Plan_A_HighDensity_Bulk", f"Bulk Multi-Size (≤{k1} sets/marker)", k1, "bulk"),
            ("Plan_B_Balanced_MinMarkers", f"Balanced Min-Markers (≤{k2} sets/marker)", k2, "balanced"),
            ("Plan_C_Compact_Table", f"Compact Table (≤{k3} sets/marker)", k3, "compact"),
        ]
    else:
        # Auto-propose optimal caps based on table estimate & dataset size
        avg_area = sum(areas.get(sz, 0.0) * q for sz, q in order.items()) / max(1, tot_qty)
        ideal_len_per_set = avg_area / max(1.0, W)
        # Keep marker lengths manageable (under ~10.5m ideal when possible, up to 16 sets)
        auto_cap = max(4, min(16, int(10500.0 // max(300.0, ideal_len_per_set))))
        if max_table_length is not None:
            k1 = estimate_max_sets_for_table(W, areas, order, max_table_length, auto_cap)
        else:
            k1 = auto_cap
        if len(sizes) == 1:
            # Single-size dataset (e.g. dev3-105-pcs.json)
            if max_table_length is None:
                pcs_per_set_1 = max(1, sum(int(p["quantity"]) for p in dataset.get("pieces", []) if str(p["size"]) == sizes[0]))
                max_safe_sets_1 = max(36, 580 // pcs_per_set_1)
                all_divs = sorted([d for d in range(1, tot_qty + 1) if tot_qty % d == 0], reverse=True)
                divs = [d for d in all_divs if d <= max_safe_sets_1] or [all_divs[-1]]
                target_ks = []
                for preferred in [105, 35, 21, 15, 7]:
                    if preferred in divs and preferred not in target_ks:
                        target_ks.append(preferred)
                for d in divs:
                    if len(target_ks) >= 5:
                        break
                    if d not in target_ks:
                        target_ks.append(d)
                target_ks = target_ks[:5]
                pid_names = [
                    "Plan_S_ExactDiv_SuperFull",
                    "Plan_A_ExactDiv_Full",
                    "Plan_B_ExactDiv_Large",
                    "Plan_C_ExactDiv_Medium",
                    "Plan_D_ExactDiv_Compact",
                ]
                if target_ks and target_ks[0] <= 36:
                    pid_names = pid_names[1:] + ["Plan_E_ExactDiv_Alt"]
                for idx_k, dk in enumerate(target_ks):
                    markers = [({sizes[0]: dk}, tot_qty // dk)]
                    sig = tuple((tuple(sorted(r.items())), p) for r, p in markers)
                    if sig not in seen_sigs:
                        seen_sigs.add(sig)
                        plans.append({
                            "plan_id": pid_names[idx_k],
                            "strategy_name": f"Exact Divisor ({dk} sets × {tot_qty // dk} plies)",
                            "k_max": dk,
                            "markers": markers,
                        })
                specs = []
            else:
                divs = [d for d in range(1, min(tot_qty, k1) + 1) if tot_qty % d == 0]
                k1 = max(divs) if divs else min(tot_qty, max(1, k1))
                k2 = min(tot_qty, max(1, min(k1 - 1, 11)))
                k3 = min(tot_qty, max(1, min(k2 - 1, 7)))
                specs = [
                    ("Plan_A_HighDensity_Bulk", f"Bulk Multi-Size (≤{k1} sets/marker)", k1, "bulk"),
                    ("Plan_B_Balanced_MinMarkers", f"Balanced Min-Markers (≤{k2} sets/marker)", k2, "balanced"),
                    ("Plan_C_Compact_Table", f"Compact Table (≤{k3} sets/marker)", k3, "compact"),
                ]
        else:
            # Multi-size: inject top 1-2 All-Even / High-Evenness 2-Marker plans FIRST!
            auto_cap_even = max(6, min(18, int(11500.0 // max(300.0, ideal_len_per_set))))
            if max_table_length is not None:
                k_even_hi = estimate_max_sets_for_table(W, areas, order, max_table_length, auto_cap_even)
            else:
                k_even_hi = auto_cap_even
            even_bulk = find_even_2marker_plans(order, k_min=min(6, k_even_hi), k_max=k_even_hi, max_results=2)
            even_bal = find_even_2marker_plans(order, k_min=min(6, min(14, k_even_hi)), k_max=min(14, k_even_hi), max_results=2)
            if even_bulk:
                m_eb = even_bulk[0]
                sig = tuple((tuple(sorted(r.items())), p) for r, p in m_eb)
                if sig not in seen_sigs:
                    seen_sigs.add(sig)
                    kmax_e = max(sum(r.values()) for r, _ in m_eb)
                    plans.append({
                        "plan_id": "Plan_A_EvenPair_Bulk",
                        "strategy_name": f"Even-Pair 2-Marker Bulk (≤{kmax_e} sets/marker)",
                        "k_max": kmax_e,
                        "markers": m_eb,
                    })
            for cand_m in even_bal:
                sig = tuple((tuple(sorted(r.items())), p) for r, p in cand_m)
                if sig not in seen_sigs:
                    seen_sigs.add(sig)
                    kmax_e = max(sum(r.values()) for r, _ in cand_m)
                    plans.append({
                        "plan_id": "Plan_B_EvenPair_Balanced",
                        "strategy_name": f"Even-Pair 2-Marker Balanced (≤{kmax_e} sets/marker)",
                        "k_max": kmax_e,
                        "markers": cand_m,
                    })
                    break

            g_all = reduce(math.gcd, order.values())
            q_tot = tot_qty // max(1, g_all)
            if q_tot <= 42:
                k2 = min(k1, max(6, math.ceil(q_tot / max(1, math.ceil(q_tot / 14)))))
            else:
                k2 = min(k1, 11 if k1 >= 13 else max(6, k1 - 2))
            k3 = min(k2, 7 if k2 >= 9 else max(4, k2 - 2))
            k4 = max(1, min(k3, 4))
            specs = [
                ("Plan_C_HighDensity_Bulk", f"Bulk Multi-Size (≤{k1} sets/marker)", k1, "bulk"),
                ("Plan_D_Compact_Table", f"Compact Table (≤{k4} sets/marker)", k4, "compact"),
            ]
            if len(plans) == 0:
                specs.insert(1, ("Plan_B_CleanGCD_Large", f"Clean GCD Large (≤{k2} sets/marker)", k2, "balanced"))
                specs.insert(2, ("Plan_C_Balanced_MinMarkers", f"Balanced Min-Markers (≤{k3} sets/marker)", k3, "balanced"))

    for pid, name, kmax, strat in specs:
        markers = decompose_order(order, kmax, strat)
        sig = tuple((tuple(sorted(r.items())), p) for r, p in markers)
        # Ensure plans are genuinely distinct whenever possible
        if sig in seen_sigs and kmax > 1:
            alt_k = max(1, kmax - 1)
            markers_alt = decompose_order(order, alt_k, strat)
            sig_alt = tuple((tuple(sorted(r.items())), p) for r, p in markers_alt)
            if sig_alt not in seen_sigs:
                markers = markers_alt
                sig = sig_alt
                name = f"{name} [alt ≤{alt_k}]"
        if sig in seen_sigs:
            continue
        seen_sigs.add(sig)
        plans.append({"plan_id": pid, "strategy_name": name, "k_max": kmax, "markers": markers})

    # Include Historical Best Plan Ratio if present in outputs/best_plan_ratios.json
    if os.path.exists(BEST_RATIOS_PATH):
        try:
            with open(BEST_RATIOS_PATH, "r", encoding="utf-8") as f:
                best_ratios_map = json.load(f)
            ds_sig = dataset_signature(dataset)
            entry = best_ratios_map.get(ds_sig)
            if entry and entry.get("marker_plan"):
                hist_markers = []
                totals: Dict[str, int] = {}
                ok_hist = True
                for mp in entry["marker_plan"]:
                    r_dict = {str(k): int(v) for k, v in mp.get("ratio", {}).items() if int(v) > 0}
                    plies = int(mp.get("plies", 0))
                    if not r_dict or plies <= 0:
                        ok_hist = False
                        break
                    if max_sets_per_marker is not None and sum(r_dict.values()) > int(max_sets_per_marker):
                        ok_hist = False
                        break
                    for s, v in r_dict.items():
                        totals[s] = totals.get(s, 0) + v * plies
                    hist_markers.append((r_dict, plies))
                if ok_hist and totals == order:
                    hsig = tuple((tuple(sorted(r.items())), p) for r, p in hist_markers)
                    if hsig not in seen_sigs:
                        seen_sigs.add(hsig)
                        kmax_h = max(sum(r.values()) for r, _ in hist_markers)
                        plans.append({
                            "plan_id": "Plan_E_HistoricalBest_Ratio",
                            "strategy_name": f"Historical Best Ratio ({entry.get('eff_pct', 0):.2f}%)",
                            "k_max": kmax_h,
                            "markers": hist_markers,
                        })
        except Exception:
            pass

    # v8.0/v9.0 Super-Even Multiplied Bulk + Dominant-Bulk + Equal-Ply Remnant-Merged Plans
    if len(sizes) > 1 and max_sets_per_marker is None and max_table_length is None and plans:
        pcs_per_set = max(1, sum(int(p["quantity"]) for p in dataset.get("pieces", []) if str(p["size"]) == sizes[0]))
        k_super_cap = min(32, max(16, 580 // pcs_per_set))
        if deep:
            k_super_cap = min(44, max(24, 920 // pcs_per_set))
            # v10.0 All-Even Core 2/3-marker plans (100% even-count core -> perfect 0°+180° self-pairing)
            ec_added = 0
            for ms_ec in find_even_core_plans(order, k_min=8, k_max=min(24, k_super_cap), max_results=3):
                sig_ec = tuple((tuple(sorted(r.items())), p) for r, p in ms_ec)
                if sig_ec in seen_sigs:
                    continue
                seen_sigs.add(sig_ec)
                ec_added += 1
                kmax_ec = max(sum(r.values()) for r, _ in ms_ec)
                plans.append({
                    "plan_id": f"Plan_EC{ec_added}_AllEvenCore",
                    "strategy_name": f"All-Even Core {len(ms_ec)}-Marker (≤{kmax_ec} sets/marker)",
                    "k_max": kmax_ec,
                    "markers": ms_ec,
                })
                if ec_added >= 2:
                    break

        # 1) Dominant Balanced Bulk (>=86% order in M#1 + clean single-marker complement M#2, e.g. 9968 14bx60l + S2_XL2x5l!)
        g_dom = reduce(math.gcd, order.values())
        unit_d = 5 if (g_dom % 5 == 0) else (g_dom if g_dom >= 1 else 1)
        dom_cands: List[Tuple[float, List[Tuple[Dict[str, int], int]]]] = []
        max_p1_u = max(order.values()) // max(1, unit_d)
        for p1_u in range(2, max_p1_u + 1):
            p1 = p1_u * unit_d
            r1 = {s: order[s] // p1 for s in sizes if order[s] // p1 > 0}
            k1 = sum(r1.values())
            if not (4 <= k1 <= k_super_cap):
                continue
            cov1 = (k1 * p1) / max(1, tot_qty)
            if cov1 < 0.85 or cov1 >= 1.0:
                continue
            rem_d = {s: order[s] - r1.get(s, 0) * p1 for s in sizes if order[s] - r1.get(s, 0) * p1 > 0}
            if not rem_d:
                continue
            g_rem = reduce(math.gcd, rem_d.values())
            # Try exact divisor plies for M#2 so M#2 fits in <= k_super_cap sets
            for div_m in (1, 2, 5, 10):
                if g_rem % div_m != 0:
                    continue
                p2 = g_rem // div_m
                if p2 < 1:
                    continue
                r2 = {s: v // p2 for s, v in rem_d.items()}
                k2 = sum(r2.values())
                if 2 <= k2 <= min(22, k_super_cap):
                    ev1 = sum(v for v in r1.values() if v % 2 == 0) / k1
                    ev2 = sum(v for v in r2.values() if v % 2 == 0) / k2
                    comp_bonus = 1.2 if ("S" in r2 and "XL" in r2) or len(r1) == len(sizes) else 0.0
                    sc_d = cov1 * 10.0 + (ev1 * cov1 + ev2 * (1.0 - cov1)) * 3.5 + comp_bonus - 0.04 * abs(k2 - 8)
                    ms_d = sorted([(r1, p1), (r2, p2)], key=lambda item: (-sum(item[0].values()) * item[1], -sum(item[0].values())))
                    dom_cands.append((sc_d, ms_d))
                    break
        dom_cands.sort(key=lambda x: -x[0])
        dom_added = 0
        for _scd, ms_d in dom_cands:
            if dom_added >= 2:
                break
            sig_d = tuple((tuple(sorted(r.items())), p) for r, p in ms_d)
            if sig_d not in seen_sigs:
                seen_sigs.add(sig_d)
                dom_added += 1
                kmax_d = max(sum(r.values()) for r, _ in ms_d)
                plans.append({
                    "plan_id": f"Plan_Dom{dom_added}_DominantBulk",
                    "strategy_name": f"Dominant Bulk 2-Marker (≤{kmax_d} sets/marker)",
                    "k_max": kmax_d,
                    "markers": ms_d,
                })

        # 2) Equal-Ply Remnant Merger (e.g. 44720 M2x5l + M3x5l -> 16bx5l, IN51 M3x5l + M4x5l -> 15bx5l!)
        merge_added = 0
        for bpl in list(plans):
            if merge_added >= 2 or len(bpl["markers"]) < 3:
                continue
            ms_cur = [({k: int(v) for k, v in r.items()}, int(p)) for r, p in bpl["markers"]]
            changed_m = True
            did_any_m = False
            while changed_m and len(ms_cur) >= 2:
                changed_m = False
                # Try merging two smallest-fabric markers sharing identical ply count p
                for ia in range(len(ms_cur) - 1, 0, -1):
                    ra, pa = ms_cur[ia]
                    for ib in range(ia - 1, -1, -1):
                        rb, pb = ms_cur[ib]
                        if pa == pb and (sum(ra.values()) + sum(rb.values())) <= k_super_cap:
                            rmerged = dict(rb)
                            for s, v in ra.items():
                                rmerged[s] = rmerged.get(s, 0) + v
                            ms_cur[ib] = (rmerged, pb)
                            ms_cur.pop(ia)
                            changed_m = True
                            did_any_m = True
                            break
                    if changed_m:
                        break
            if did_any_m:
                ms_cur.sort(key=lambda item: (-sum(item[0].values()) * item[1], -sum(item[0].values())))
                sig_m = tuple((tuple(sorted(r.items())), p) for r, p in ms_cur)
                if sig_m not in seen_sigs:
                    seen_sigs.add(sig_m)
                    merge_added += 1
                    kmax_m = max(sum(r.values()) for r, _ in ms_cur)
                    plans.insert(0, {
                        "plan_id": f"Plan_M{merge_added}_EqualPlyMerged",
                        "strategy_name": f"Equal-Ply Remnant Merged (≤{kmax_m} sets/marker)",
                        "k_max": kmax_m,
                        "markers": ms_cur,
                    })

        # 3) Super-Even Multiplied Bulk Plans (2x / 3x / 4x M#1 -> eliminates end-losses & turns all size counts EVEN!)
        base_snapshots = list(plans)
        def _sup_prio(pl: Dict[str, Any]) -> Tuple[int, int, int]:
            if not pl["markers"]:
                return (9, 0, 0)
            pid_s = pl["plan_id"]
            tier = 0 if "Historical" in pid_s else (
                1 if ("HighDensity_Bulk" in pid_s or "EvenPair_Bulk" in pid_s) else (
                    2 if ("EqualPly" in pid_s or "Dominant" in pid_s) else 3
                )
            )
            return (tier, -sum(pl["markers"][0][0].values()) * pl["markers"][0][1], -sum(pl["markers"][0][0].values()))
        base_snapshots.sort(key=_sup_prio)

        super_added = 0
        for bpl in base_snapshots:
            if super_added >= 3 or not bpl["markers"]:
                break
            ms_sorted = sorted(bpl["markers"], key=lambda item: -sum(item[0].values()) * item[1])
            r_main, p_main = ms_sorted[0]
            rest_ms = ms_sorted[1:]
            k_main = sum(r_main.values())
            if k_main < 4 or p_main < 10:
                continue
            unit_p = 5 if (p_main % 5 == 0) else 1
            for mult in (2, 4, 3):
                if k_main * mult > k_super_cap:
                    continue
                p_sup = (p_main // (mult * unit_p)) * unit_p
                if p_sup < 5:
                    continue
                r_sup = {s: v * mult for s, v in r_main.items() if v > 0}
                rem_p = p_main - mult * p_sup
                new_ms = [(r_sup, p_sup)]
                if rem_p > 0:
                    new_ms.append((dict(r_main), rem_p))
                new_ms.extend(rest_ms)
                new_ms.sort(key=lambda item: (-sum(item[0].values()) * item[1], -sum(item[0].values())))
                sig_s = tuple((tuple(sorted(r.items())), p) for r, p in new_ms)
                if sig_s not in seen_sigs:
                    seen_sigs.add(sig_s)
                    super_added += 1
                    kmax_s = max(sum(r.values()) for r, _ in new_ms)
                    plans.insert(0, {
                        "plan_id": f"Plan_S{super_added}_SuperEven_{mult}xBulk",
                        "strategy_name": f"Super-Even {mult}x Bulk ({k_main * mult} sets × {p_sup} plies)",
                        "k_max": kmax_s,
                        "markers": new_ms,
                    })
                    break

        # 4) v11.0 Exact Full-Order 1-Marker GCD Plan (e.g. V3207-BLUE 27 sets x 40 plies = 100% order, zero remnant drag!)
        g_full = reduce(math.gcd, order.values())
        if g_full >= 2:
            full_divs = sorted([d for d in range(2, g_full + 1) if g_full % d == 0], reverse=True)
            full_added = 0
            for p_div in full_divs:
                k_1m = tot_qty // p_div
                if 6 <= k_1m <= max(k_super_cap, 30 if pcs_per_set <= 20 else k_super_cap):
                    if not deep and k_1m * pcs_per_set > 640:
                        continue
                    r_1m = {s: order[s] // p_div for s in sizes if order[s] // p_div > 0}
                    ms_1m = [(r_1m, p_div)]
                    sig_1m = tuple((tuple(sorted(r.items())), p) for r, p in ms_1m)
                    if sig_1m not in seen_sigs:
                        seen_sigs.add(sig_1m)
                        full_added += 1
                        plans.insert(0, {
                            "plan_id": f"Plan_G{full_added}_ExactFullOrder_1Marker",
                            "strategy_name": f"Exact Full-Order 1-Marker ({k_1m} sets × {p_div} plies)",
                            "k_max": k_1m,
                            "markers": ms_1m,
                        })
                        if full_added >= (2 if deep else 1):
                            break

        # 5) v11.0 High-Ply Tiny/Odd-Marker Folder (prioritizes HistoricalBest first! e.g. Z80252 35x{S1,M1} -> 5x{S7,M7}, PPJ 14x{S3,M7,L3} -> 7x{S6,M14,L6}!)
        fold_added = 0
        fold_bases = sorted(
            list(plans),
            key=lambda pl: (
                0 if "Historical" in pl["plan_id"] else (
                    1 if ("ExactBnB" in pl["plan_id"] or "HighDensity_Bulk" in pl["plan_id"]) else (
                        2 if "SuperEven" in pl["plan_id"] else 3
                    )
                )
            ),
        )
        for bpl in fold_bases:
            if fold_added >= 3 or len(bpl["markers"]) < 2:
                continue
            ms_f = [({k: int(v) for k, v in r.items()}, int(p)) for r, p in bpl["markers"]]
            did_fold = False
            new_ms_f: List[Tuple[Dict[str, int], int]] = []
            for rf, pf in ms_f:
                kf = sum(rf.values())
                if not did_fold and kf <= 4 and pf >= 10:
                    best_mult = 0
                    # Prefer exact divisor multipliers first (e.g. 35 -> 7x5 or 5x7) so zero extra marker is created!
                    for m_try in (8, 7, 6, 5, 4, 3):
                        if kf * m_try <= min(20, k_super_cap) and pf % m_try == 0 and pf // m_try >= 2:
                            best_mult = m_try
                            break
                    if best_mult == 0:
                        for m_try in (6, 5, 4):
                            if kf * m_try <= min(18, k_super_cap) and pf // m_try >= 4:
                                best_mult = m_try
                                break
                    if best_mult >= 3:
                        r_big = {s: v * best_mult for s, v in rf.items()}
                        new_ms_f.append((r_big, pf // best_mult))
                        if pf % best_mult > 0:
                            new_ms_f.append((rf, pf % best_mult))
                        did_fold = True
                        continue
                if not did_fold and 5 <= kf <= 14 and pf >= 12 and pf % 2 == 0 and (kf * 2 <= k_super_cap) and any(v % 2 == 1 for v in rf.values()):
                    # Pair odd-count secondary marker by 2x (e.g. PPJ 14l x {S3,M7,L3} -> 7l x {S6,M14,L6})!
                    r_big = {s: v * 2 for s, v in rf.items()}
                    new_ms_f.append((r_big, pf // 2))
                    did_fold = True
                    continue
                new_ms_f.append((rf, pf))
            if did_fold:
                new_ms_f.sort(key=lambda item: (-sum(item[0].values()) * item[1], -sum(item[0].values())))
                sig_f = tuple((tuple(sorted(r.items())), p) for r, p in new_ms_f)
                if sig_f not in seen_sigs:
                    seen_sigs.add(sig_f)
                    fold_added += 1
                    kmax_f = max(sum(r.values()) for r, _ in new_ms_f)
                    plans.insert(0, {
                        "plan_id": f"Plan_F{fold_added}_FoldedRemnant",
                        "strategy_name": f"Folded High-Ply Remnant (≤{kmax_f} sets/marker)",
                        "k_max": kmax_f,
                        "markers": new_ms_f,
                    })

    return plans


CACHE_DIR = os.path.join("outputs", "marker_cache")
BEST_RATIOS_PATH = os.path.join("outputs", "best_plan_ratios.json")


def dataset_signature(dataset: Dict[str, Any]) -> str:
    W = int(round(float(dataset.get("W", 0.0))))
    pieces = dataset.get("pieces", [])
    tot_area = int(round(sum(poly_area(p["vertices"]) * int(p["quantity"]) for p in pieces)))
    return f"W{W}_P{len(pieces)}_A{tot_area}"


def ratio_filename_str(ratio: Dict[str, int]) -> str:
    rk = ratio_key(ratio)
    return "_".join(f"{s}{v}" for s, v in rk)


def cache_path_for(dataset: Dict[str, Any], rotation_mode: str, ratio: Dict[str, int]) -> str:
    return os.path.join(CACHE_DIR, f"{dataset_signature(dataset)}_{rotation_mode}_{ratio_filename_str(ratio)}.json")


def load_cached_marker(
    dataset: Dict[str, Any],
    rotation_mode: str,
    ratio: Dict[str, int],
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
) -> Optional[Dict[str, Any]]:
    if piece_rotations:
        return None
    cp = cache_path_for(dataset, rotation_mode, ratio)
    if not os.path.exists(cp):
        return None
    try:
        with open(cp, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not data.get("valid", False):
            return None
        if max_table_length is not None and float(data.get("length_mm", 1e18)) > float(max_table_length):
            return None
        return data
    except Exception:
        return None


def save_cached_marker(
    dataset: Dict[str, Any],
    rotation_mode: str,
    ratio: Dict[str, int],
    res: Dict[str, Any],
    piece_rotations: Optional[Dict[str, int]] = None,
) -> None:
    if piece_rotations or not res.get("valid", False):
        return
    os.makedirs(CACHE_DIR, exist_ok=True)
    cp = cache_path_for(dataset, rotation_mode, ratio)
    new_L = float(res.get("length_mm", 1e18))
    if os.path.exists(cp):
        try:
            with open(cp, "r", encoding="utf-8") as f:
                old = json.load(f)
            if old.get("valid", False) and float(old.get("length_mm", 1e18)) <= new_L:
                return
        except Exception:
            pass
    try:
        with open(cp, "w", encoding="utf-8") as f:
            json.dump(res, f)
    except Exception:
        pass


def parse_ratio_filename_str(rstr: str) -> Dict[str, int]:
    out: Dict[str, int] = {}
    for tok in rstr.split("_"):
        if not tok:
            continue
        i = len(tok)
        while i > 0 and tok[i - 1].isdigit():
            i -= 1
        if 0 < i < len(tok):
            sz, val = tok[:i], int(tok[i:])
            if val > 0:
                out[sz] = val
    return out


def synthesize_composite_warm_start(
    dataset: Dict[str, Any],
    rotation_mode: str,
    target_ratio: Dict[str, int],
    max_table_length: Optional[float] = None,
    cur_best_L: float = 1e18,
    allow_rot180_slide: bool = True,
) -> Optional[Dict[str, Any]]:
    """
    If target_ratio can be formed by concatenating 2 or 3 smaller cached markers R_1 + R_2 (+ R_3)
    whose total length is strictly shorter than cur_best_L, synthesize a 100%-valid concatenated
    warm-start layout so marker_solver.cpp can interlock their seams!
    """
    clean_t = {k: int(v) for k, v in target_ratio.items() if int(v) > 0}
    tot_sets = sum(clean_t.values())
    if tot_sets < 2 or not os.path.exists(CACHE_DIR):
        return None

    prefix = f"{dataset_signature(dataset)}_{rotation_mode}_"
    pool: List[Tuple[Dict[str, int], float, str]] = []
    for path in glob.glob(os.path.join(CACHE_DIR, f"{prefix}*.json")):
        fname = os.path.basename(path)
        if not fname.startswith(prefix) or not fname.endswith(".json"):
            continue
        rstr = fname[len(prefix):-5]
        rdict = parse_ratio_filename_str(rstr)
        if not rdict or sum(rdict.values()) >= tot_sets:
            continue
        if any(rdict.get(s, 0) > clean_t.get(s, 0) for s in rdict):
            continue
        try:
            with open(path, "r", encoding="utf-8") as f:
                meta = json.load(f)
            if not meta.get("valid", False):
                continue
            L_sub = float(meta.get("length_mm", 1e18))
            if L_sub < 1e17:
                pool.append((rdict, L_sub, path))
        except Exception:
            continue

    if not pool:
        return None

    by_rk: Dict[Tuple[Tuple[str, int], ...], Tuple[Dict[str, int], float, str]] = {}
    for rd, L_sub, path in pool:
        rk = ratio_key(rd)
        if rk not in by_rk or L_sub < by_rk[rk][1]:
            by_rk[rk] = (rd, L_sub, path)

    best_combo: Optional[List[str]] = None
    seam_slack = 90.0 if (allow_rot180_slide and cur_best_L < 1e17) else -0.5
    best_sum_L = cur_best_L + seam_slack
    if max_table_length is not None:
        best_sum_L = min(best_sum_L, float(max_table_length) + (80.0 if allow_rot180_slide else -0.5))

    def sub_ratio(a: Dict[str, int], b: Dict[str, int]) -> Optional[Dict[str, int]]:
        rem: Dict[str, int] = {}
        for s, v in a.items():
            nv = v - b.get(s, 0)
            if nv < 0:
                return None
            if nv > 0:
                rem[s] = nv
        for s in b:
            if s not in a:
                return None
        return rem

    items = list(by_rk.values())
    # Check exact k-fold self-repetition (k = 2..8), e.g., 6b*4 = 24b, 2b*7 = 14b (FoldedRemnant!), 35b*3 = 105b!
    for rd1, L1, p1 in items:
        for k_rep in (2, 3, 4, 5, 6, 7, 8):
            if L1 * k_rep + 0.02 * (k_rep - 1) >= best_sum_L:
                continue
            if all(clean_t.get(s, 0) == rd1.get(s, 0) * k_rep for s in set(clean_t.keys()) | set(rd1.keys())):
                best_sum_L = L1 * k_rep + 0.02 * (k_rep - 1)
                best_combo = [p1] * k_rep

    for rd1, L1, p1 in items:
        if L1 >= best_sum_L:
            continue
        rem1 = sub_ratio(clean_t, rd1)
        if rem1 is None or not rem1:
            continue
        rk_rem1 = ratio_key(rem1)
        if rk_rem1 in by_rk:
            _, L2, p2 = by_rk[rk_rem1]
            if L1 + L2 + 0.02 < best_sum_L:
                best_sum_L = L1 + L2 + 0.02
                best_combo = [p1, p2]
        # 3-part & 4-part (2*rd2 + rd3) composition
        for rd2, L2, p2 in items:
            if L1 + L2 >= best_sum_L:
                continue
            rem2 = sub_ratio(rem1, rd2)
            if rem2 is None or not rem2:
                continue
            rk_rem2 = ratio_key(rem2)
            if rk_rem2 in by_rk:
                _, L3, p3 = by_rk[rk_rem2]
                if L1 + L2 + L3 + 0.04 < best_sum_L:
                    best_sum_L = L1 + L2 + L3 + 0.04
                    best_combo = [p1, p2, p3]
            if L1 + 2 * L2 < best_sum_L:
                rem3 = sub_ratio(rem2, rd2)
                if rem3:
                    rk_rem3 = ratio_key(rem3)
                    if rk_rem3 in by_rk:
                        _, L4, p4 = by_rk[rk_rem3]
                        if L1 + 2 * L2 + L4 + 0.06 < best_sum_L:
                            best_sum_L = L1 + 2 * L2 + L4 + 0.06
                            best_combo = [p1, p2, p2, p4]

    if not best_combo:
        return None

    # Build set_id ranges matching marker_solver.cpp's ordered_sizes sequence
    sz_order = ordered_sizes(clean_t)
    next_sid_for_sz: Dict[str, int] = {}
    cur_sid = 1
    for sz in sz_order:
        next_sid_for_sz[sz] = cur_sid
        cur_sid += clean_t[sz]

    W = float(dataset["W"])
    can_rot180_marker = rotation_mode in ("FREE_180", "SET_ONE_WAY")
    try:
        from shapely.geometry import Polygon as _ShPoly
        from shapely.affinity import translate as _sh_translate
        has_sh = True
    except Exception:
        has_sh = False

    merged_pls: List[Dict[str, Any]] = []
    merged_tail_polys: List[Any] = []
    cur_max_x = 0.0
    tot_area = 0.0
    for idx_c, cpath in enumerate(best_combo):
        with open(cpath, "r", encoding="utf-8") as f:
            sub_data = json.load(f)
        sub_pls = sub_data.get("placements", [])
        if not sub_pls:
            return None
        tot_area += float(sub_data.get("total_area_mm2", 0.0))
        sid_to_sz: Dict[int, str] = {}
        for pl in sub_pls:
            sid_to_sz[int(pl["set_id"])] = str(pl["size"])
        old_to_new_sid: Dict[int, int] = {}
        for old_sid in sorted(sid_to_sz.keys()):
            sz = sid_to_sz[old_sid]
            old_to_new_sid[old_sid] = next_sid_for_sz[sz]
            next_sid_for_sz[sz] += 1

        max_x_local = max(max(float(v[0]) for v in pl["vertices"]) for pl in sub_pls)

        # v9.0 Tail-to-Tail ROT180 Seam Interlock: test both 0° and whole-marker 180° flip + exact rigid seam slide!
        chosen_verts_list: List[List[List[float]]] = [[[float(v[0]), float(v[1])] for v in pl["vertices"]] for pl in sub_pls]
        x_offset = cur_max_x + (0.02 if idx_c > 0 else 0.0)

        if idx_c > 0 and allow_rot180_slide and has_sh and merged_tail_polys:
            l_tail = [p for p in merged_tail_polys if p.bounds[2] > cur_max_x - 1600.0]
            cand_orients = [chosen_verts_list]
            if can_rot180_marker and (idx_c % 2 == 1):
                r180_verts = [[[max_x_local - float(v[0]), W - float(v[1])] for v in pl["vertices"]] for pl in sub_pls]
                cand_orients.append(r180_verts)

            best_seam_sc = 1e18
            for o_idx, v_list in enumerate(cand_orients):
                r_head = [_ShPoly(vs) for vs in v_list if min(v[0] for v in vs) < 1600.0]
                lo_s, hi_s = 0.0, min(1400.0, cur_max_x)
                for _ in range(14):
                    mid_s = 0.5 * (lo_s + hi_s)
                    dx_try = cur_max_x + 0.02 - mid_s
                    ok_s = True
                    for rp in r_head:
                        rp_s = _sh_translate(rp, dx_try, 0.0)
                        rx0, ry0, rx1, ry1 = rp_s.bounds
                        if rx0 < 0.0:
                            ok_s = False
                            break
                        for lp in l_tail:
                            lx0, ly0, lx1, ly1 = lp.bounds
                            if rx1 + 0.01 < lx0 or lx1 + 0.01 < rx0 or ry1 + 0.01 < ly0 or ly1 + 0.01 < ry0:
                                continue
                            if rp_s.distance(lp) < 0.0045:
                                ok_s = False
                                break
                        if not ok_s:
                            break
                    if ok_s:
                        lo_s = mid_s
                    else:
                        hi_s = mid_s
                cand_off = cur_max_x + 0.02 - lo_s
                # Slight tie-break bonus (-3mm) for Tail-to-Tail ROT180 so low-density tails face each other for Accordion Weld!
                seam_sc = (cand_off + max_x_local) - (3.0 if o_idx == 1 else 0.0)
                if seam_sc < best_seam_sc:
                    best_seam_sc = seam_sc
                    chosen_verts_list = v_list
                    x_offset = cand_off

        for pl, vs in zip(sub_pls, chosen_verts_list):
            nverts = [[vx + x_offset, vy] for vx, vy in vs]
            for vx, _vy in nverts:
                if vx > cur_max_x:
                    cur_max_x = vx
            merged_pls.append({
                "set_id": old_to_new_sid[int(pl["set_id"])],
                "size": str(pl["size"]),
                "piece_id": str(pl["piece_id"]),
                "vertices": nverts,
            })
            if has_sh:
                merged_tail_polys.append(_ShPoly(nverts))
        if has_sh and len(merged_tail_polys) > 140:
            merged_tail_polys = [p for p in merged_tail_polys if p.bounds[2] > cur_max_x - 1800.0]

    final_L = cur_max_x
    if max_table_length is not None and final_L > float(max_table_length) - 0.05:
        return None
    if final_L >= cur_best_L - 0.05:
        return None
    eff = (100.0 * tot_area / (final_L * W)) if (final_L > 0 and W > 0) else 0.0
    return {
        "valid": True,
        "length_mm": round(final_L, 6),
        "efficiency_pct": round(eff, 6),
        "total_area_mm2": round(tot_area, 6),
        "min_gap_mm": 0.004,
        "elapsed_sec": 0.0,
        "placements": merged_pls,
    }


def ratio_key(ratio: Dict[str, int]) -> Tuple[Tuple[str, int], ...]:
    return tuple((s, int(ratio[s])) for s in ordered_sizes(ratio) if int(ratio.get(s, 0)) > 0)


def run_marker_solver_cpp(
    dataset: Dict[str, Any],
    ratio: Dict[str, int],
    rotation_mode: str = "FREE_180",
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
    locked_placements: Optional[List[Dict[str, Any]]] = None,
    warm_start_result: Optional[Dict[str, Any]] = None,
    time_limit_sec: float = 20.0,
    num_threads: Optional[int] = None,
    solver_bin: str = "./marker_solver.exe",
    stream_output: bool = True,
) -> Dict[str, Any]:
    job = {
        "W": float(dataset["W"]),
        "rotation_mode": rotation_mode,
        "ratio": {k: int(v) for k, v in ratio.items() if int(v) > 0},
        "pieces": dataset["pieces"],
    }
    if max_table_length is not None:
        job["max_table_length"] = float(max_table_length)
    if piece_rotations:
        job["piece_rotations"] = {k: int(v) for k, v in piece_rotations.items()}
    if locked_placements:
        job["locked_placements"] = locked_placements

    if not locked_placements and not piece_rotations:
        if warm_start_result is None:
            cached = load_cached_marker(dataset, rotation_mode, ratio, max_table_length, piece_rotations)
            if cached is not None:
                warm_start_result = cached
        cur_w_L = float(warm_start_result.get("length_mm", 1e18)) if (warm_start_result and warm_start_result.get("valid", False)) else 1e18
        comp_warm = synthesize_composite_warm_start(dataset, rotation_mode, ratio, max_table_length, cur_w_L)
        if comp_warm is not None:
            if stream_output:
                print(
                    f"    [SEAM-COMPOSE] Synthesized sub-marker warm-start L={comp_warm['length_mm']:.1f}mm "
                    f"(eff={comp_warm['efficiency_pct']:.2f}%, beat {cur_w_L:.1f}mm)!",
                    flush=True,
                )
            warm_start_result = comp_warm
            save_cached_marker(dataset, rotation_mode, ratio, comp_warm, piece_rotations)

    exe = os.path.abspath(solver_bin)
    if not os.path.exists(exe):
        raise FileNotFoundError(f"marker_solver binary not found at {exe}")

    with tempfile.TemporaryDirectory() as td:
        job_path = os.path.join(td, "job.json")
        out_path = os.path.join(td, "out.json")
        with open(job_path, "w", encoding="utf-8") as f:
            json.dump(job, f)

        cmd = [exe, job_path, out_path, f"--time={max(0.20, time_limit_sec):.2f}"]
        if num_threads is not None and num_threads >= 1:
            cmd.append(f"--threads={int(num_threads)}")
        if warm_start_result is not None and warm_start_result.get("valid", False):
            warm_path = os.path.join(td, "warm.json")
            with open(warm_path, "w", encoding="utf-8") as wf:
                json.dump({"placements": warm_start_result.get("placements", [])}, wf)
            cmd.append(f"--warm-start={warm_path}")

        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        stderr_lines = []
        assert proc.stderr is not None
        for line in proc.stderr:
            stderr_lines.append(line.rstrip())
            if stream_output:
                print(f"    {line.rstrip()}", flush=True)
        proc.wait()

        if not os.path.exists(out_path):
            raise RuntimeError(
                f"marker_solver exited {proc.returncode} with no output.\n" + "\n".join(stderr_lines[-20:])
            )
        with open(out_path, "r", encoding="utf-8") as f:
            res = json.load(f)
        # Strict monotonic guarantee on warm-start
        if warm_start_result is not None and warm_start_result.get("valid", False):
            if not res.get("valid", False) or res.get("length_mm", 1e18) >= warm_start_result.get("length_mm", 1e18):
                return warm_start_result
        if not locked_placements and not piece_rotations and res.get("valid", False):
            save_cached_marker(dataset, rotation_mode, ratio, res, piece_rotations)
        return res


def split_ratio_half(ratio: Dict[str, int]) -> Tuple[Dict[str, int], Dict[str, int]]:
    sizes = ordered_sizes(ratio)
    r1: Dict[str, int] = {}
    r2: Dict[str, int] = {}
    toggle = 0
    for s in sizes:
        c = ratio[s]
        a = c // 2
        b = c - a
        if c % 2 == 1:
            if toggle == 0:
                a, b = b, a
            toggle ^= 1
        if a > 0:
            r1[s] = a
        if b > 0:
            r2[s] = b
    return r1, r2


def solve_cutting_plan(
    dataset: Dict[str, Any],
    rotation_mode: str = "FREE_180",
    max_plies: Optional[int] = None,
    max_sets_per_marker: Optional[int] = None,
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
    time_limit_sec: float = 90.0,
    solver_bin: str = "./marker_solver.exe",
    stream_output: bool = True,
) -> Dict[str, Any]:
    t_start = time.time()
    eff_max_plies = int(max_plies) if max_plies is not None else 100
    is_deep_run = float(time_limit_sec) >= 60.0
    raw_plans = generate_3_plans(dataset, max_sets_per_marker, max_table_length, deep=is_deep_run)
    order_all = {k: int(v) for k, v in dataset.get("order", {}).items() if int(v) > 0}

    def inject_bnb_plans(tag: str, extra: Optional[Dict[Any, Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
        """v10.0 Exact BnB set-partitioning over cached markers -> Plan_OPT (only cached markers, zero solve cost)."""
        if piece_rotations:
            return []
        try:
            bnb = synthesize_optimal_bnb_plans(
                dataset, rotation_mode, order_all, extra_markers=extra,
                max_sets_per_marker=max_sets_per_marker, max_table_length=max_table_length,
                time_cap_s=(4.5 if is_deep_run else 1.5),
            )
        except Exception:
            return []
        added = []
        existing = {tuple(sorted((tuple(sorted(r.items())), p) for r, p in pl["markers"])) for pl in raw_plans}
        for bi, (fab_mm, ms) in enumerate(bnb):
            sig_b = tuple(sorted((tuple(sorted(r.items())), p) for r, p in ms))
            if sig_b in existing:
                continue
            existing.add(sig_b)
            pl_b = {
                "plan_id": f"Plan_OPT{bi + 1}_ExactBnB_{tag}",
                "strategy_name": f"Exact Branch-and-Bound Set-Partition ({len(ms)} markers, {fab_mm / 1000.0:.2f}m)",
                "k_max": max(sum(r.values()) for r, _ in ms),
                "markers": ms,
            }
            raw_plans.append(pl_b)
            added.append(pl_b)
        return added

    inject_bnb_plans("pre")

    # Deduplicate unique ratios across all 3 plans
    unique_ratios: Dict[Tuple[Tuple[str, int], ...], Dict[str, int]] = {}
    ratio_weight: Dict[Tuple[Tuple[str, int], ...], int] = {}
    for pl in raw_plans:
        for r, p in pl["markers"]:
            rk = ratio_key(r)
            unique_ratios[rk] = r
            ratio_weight[rk] = ratio_weight.get(rk, 0) + sum(r.values()) * p

    # Allocate time budget proportionally to how many total garments each unique marker covers (min 6s each)
    n_uniq = max(1, len(unique_ratios))
    tot_w = max(1, sum(ratio_weight.values()))
    marker_cache: Dict[Tuple[Tuple[str, int], ...], Dict[str, Any]] = {}

    if stream_output:
        print(
            f"[CUTTING PLAN] {len(raw_plans)} plans, {len(unique_ratios)} unique markers, "
            f"mode={rotation_mode}, budget={time_limit_sec:.0f}s",
            flush=True,
        )

    def get_nested_marker(
        ratio: Dict[str, int],
        budget_s: float,
        num_threads: Optional[int] = None,
        quiet: bool = False,
    ) -> List[Tuple[Dict[str, int], Dict[str, Any]]]:
        rk = ratio_key(ratio)
        if rk in marker_cache:
            return [(ratio, marker_cache[rk])]
        if stream_output and not quiet:
            desc = ", ".join(f"{s}:{v}" for s, v in rk)
            print(f"  -> Nesting marker [{desc}] ({sum(ratio.values())} sets, {budget_s:.2f}s)...", flush=True)
        res = run_marker_solver_cpp(
            dataset,
            ratio,
            rotation_mode=rotation_mode,
            max_table_length=max_table_length,
            piece_rotations=piece_rotations,
            time_limit_sec=budget_s,
            num_threads=num_threads,
            solver_bin=solver_bin,
            stream_output=(stream_output and not quiet),
        )
        # If max_table_length violated & ratio has >1 set, split in half recursively
        if (not res.get("valid", False) or (max_table_length is not None and res.get("length_mm", 0.0) > max_table_length)) and sum(ratio.values()) > 1:
            r1, r2 = split_ratio_half(ratio)
            if stream_output and not quiet:
                print(f"    [SPLIT] Marker exceeded table limit; splitting into {r1} + {r2}", flush=True)
            sub_b = max(0.35, budget_s * 0.5)
            return get_nested_marker(r1, sub_b, num_threads, quiet) + get_nested_marker(r2, sub_b, num_threads, quiet)
        marker_cache[rk] = res
        return [(ratio, res)]

    # Reserve exact margin for final Shapely validation & JSON assembly so wall time stays strictly <= time_limit_sec!
    val_reserve = min(1.2, max(0.35, 0.14 * float(time_limit_sec)))
    solve_budget_total = max(0.25, float(time_limit_sec) - val_reserve)
    solve_deadline = t_start + solve_budget_total

    # Instant sub-millisecond cache preload (+ cascading sub-marker seam composition upgrade in ascending set-count order!)
    # ALWAYS preload marker_cache so deep runs never waste 30s re-solving low-efficiency Plan_D compact markers!
    pre_cached_rks = set()
    fresh_composed_rks = set()
    do_deep_seam_preload = float(time_limit_sec) >= 15.0
    if not piece_rotations:
        for rk, rdict in sorted(unique_ratios.items(), key=lambda kv: sum(kv[1].values())):
            cached_m = load_cached_marker(dataset, rotation_mode, rdict, max_table_length, piece_rotations)
            cur_L_c = float(cached_m.get("length_mm", 1e18)) if cached_m is not None else 1e18
            comp_m = synthesize_composite_warm_start(
                dataset, rotation_mode, rdict, max_table_length, cur_L_c, allow_rot180_slide=do_deep_seam_preload
            )
            if comp_m is not None:
                save_cached_marker(dataset, rotation_mode, rdict, comp_m, piece_rotations)
                cached_m = comp_m
                fresh_composed_rks.add(rk)
            if cached_m is not None:
                pre_cached_rks.add(rk)
                marker_cache[rk] = cached_m

    ordered_rks = sorted(unique_ratios.keys(), key=lambda rk: -ratio_weight[rk])
    uncached_rks = [rk for rk in ordered_rks if rk not in marker_cache]

    # Cold-start sub-10s safety cap: drop uncached super-markers (>18 multi-size / >36 single-size) & cap to top 3 lean plans
    if float(time_limit_sec) <= 12.0 and uncached_rks:
        n_active_sz = len(ordered_sizes(dataset.get("order", {})))
        fast_set_cap = 36 if n_active_sz <= 1 else 18
        lean_plans = [
            pl for pl in raw_plans
            if all((ratio_key(r) in marker_cache or sum(r.values()) <= fast_set_cap) for r, _ in pl["markers"])
        ]
        if len(lean_plans) >= 3:
            raw_plans = lean_plans
        if len(uncached_rks) > 6 and len(raw_plans) > 3:
            raw_plans = sorted(
                raw_plans,
                key=lambda pl: (sum(1 for r, _ in pl["markers"] if ratio_key(r) not in marker_cache), len(pl["markers"])),
            )[:3]
        unique_ratios = {}
        ratio_weight = {}
        for pl in raw_plans:
            for r, p in pl["markers"]:
                rk = ratio_key(r)
                unique_ratios[rk] = r
                ratio_weight[rk] = ratio_weight.get(rk, 0) + sum(r.values()) * p
        n_uniq = max(1, len(unique_ratios))
        ordered_rks = sorted(unique_ratios.keys(), key=lambda rk: -ratio_weight[rk])
        uncached_rks = [rk for rk in ordered_rks if rk not in marker_cache]

    # In deep runs (>=30s), nest smaller markers FIRST when uncached or composite-eligible so seam-composition feeds larger markers!
    if float(time_limit_sec) >= 30.0:
        ordered_rks = sorted(unique_ratios.keys(), key=lambda rk: (sum(v for _, v in rk), -ratio_weight[rk]))
        uncached_rks = [rk for rk in ordered_rks if rk not in marker_cache]

    # Phase 1: Nest all markers not yet in marker_cache
    use_two_phase = (float(time_limit_sec) >= 30.0) or (len(uncached_rks) == 0 and solve_deadline - time.time() >= 0.6)
    if uncached_rks:
        if float(time_limit_sec) >= 30.0:
            n_precached_plans = sum(
                1 for pl in raw_plans if all(ratio_key(r) in marker_cache for r, _ in pl["markers"])
            )
            if n_precached_plans >= 3:
                p1_frac = 0.14 if float(time_limit_sec) >= 60.0 else 0.18
                phase1_budget = min(
                    solve_budget_total * 0.24,
                    max(2.2 * len(uncached_rks), solve_budget_total * p1_frac),
                )
            else:
                p1_frac = 0.28 if float(time_limit_sec) >= 60.0 else (0.36 if len(uncached_rks) >= 3 else 0.45)
                phase1_budget = min(solve_budget_total - 2.0, max(3.0 * len(uncached_rks), solve_budget_total * p1_frac))
            phase1_budget = max(0.5, min(solve_budget_total - 2.0, phase1_budget))
            remaining_budget = phase1_budget
            for idx, rk in enumerate(uncached_rks):
                left_count = len(uncached_rks) - idx
                left_w = sum(ratio_weight[x] for x in uncached_rks[idx:])
                share = remaining_budget * (ratio_weight[rk] / max(1, left_w))
                min_each = min(3.5, remaining_budget / max(1, left_count))
                max_each = max(min_each, remaining_budget - 2.0 * (left_count - 1))
                alloc = max(0.30, max(min_each, min(max_each, share)))
                t_m0 = time.time()
                get_nested_marker(unique_ratios[rk], alloc)
                remaining_budget = max(0.30 * (left_count - 1), remaining_budget - (time.time() - t_m0))
        else:
            # Fast mode (<30s, e.g. <10s cold-start!): solve uncached markers in parallel waves across 20 CPU threads!
            rem_s = max(0.30, solve_deadline - time.time())
            total_cores = os.cpu_count() or 20
            n_workers = min(4, len(uncached_rks))
            n_waves = math.ceil(len(uncached_rks) / max(1, n_workers))
            per_wave_s = max(0.30, (rem_s * 0.88) / max(1, n_waves))
            th_per_worker = max(2, total_cores // max(1, n_workers))
            if stream_output:
                print(
                    f"  [FAST PARALLEL] Solving {len(uncached_rks)} uncached marker(s) with {n_workers} workers "
                    f"({th_per_worker} threads/worker, {per_wave_s:.2f}s/wave)...",
                    flush=True,
                )
            with concurrent.futures.ThreadPoolExecutor(max_workers=n_workers) as pool:
                futs = {
                    pool.submit(get_nested_marker, unique_ratios[rk], per_wave_s, th_per_worker, (n_workers > 1)): rk
                    for rk in uncached_rks
                }
                for fut in concurrent.futures.as_completed(futs):
                    fut.result()

    areas_by_sz = set_areas(dataset)
    W_val = float(dataset["W"])

    # Ultra-fast 0.05ms plan scorer for intermediate Phase-2 ranking (avoids redundant Shapely validation!)
    def fast_rank_plans() -> List[Dict[str, Any]]:
        quick = []
        for pl in raw_plans:
            merged_m: Dict[Tuple[Tuple[str, int], ...], int] = {}
            ok_pl = True
            for r, plies in pl["markers"]:
                nested_parts = get_nested_marker(r, 0.4)
                for sub_r, sub_res in nested_parts:
                    if not sub_res.get("valid", False):
                        ok_pl = False
                    srk = ratio_key(sub_r)
                    merged_m[srk] = merged_m.get(srk, 0) + plies
            tot_area_mm2 = 0.0
            tot_fab_mm = 0.0
            mp_list = []
            for srk, plies in merged_m.items():
                sub_r = {k: v for k, v in srk}
                res = marker_cache[srk]
                L_mm = float(res.get("length_mm", 0.0))
                A_mm2 = sum(areas_by_sz.get(sz, 0.0) * q for sz, q in sub_r.items())
                if max_table_length is not None and L_mm > float(max_table_length) + 0.01:
                    ok_pl = False
                tot_area_mm2 += A_mm2 * plies
                tot_fab_mm += L_mm * plies
                mp_list.append({"ratio": sub_r, "plies": plies})
            eff = (tot_area_mm2 / (tot_fab_mm * W_val) * 100.0) if (tot_fab_mm > 0 and W_val > 0) else 0.0
            quick.append({
                "plan_id": pl["plan_id"],
                "valid": ok_pl,
                "eff": eff,
                "marker_plan": mp_list,
            })
        return quick

    # Helper to assemble & validate all plans once at the end via checker_final.py
    def assemble_all_plans(log_plans: bool = False):
        bps = []
        m_obs_L = 0.0
        m_obs_sets = 0
        for pl in raw_plans:
            markers_out = []
            placements_out = []
            marker_ratios_out = []
            mid = 1
            merged_markers: Dict[Tuple[Tuple[str, int], ...], int] = {}
            for r, plies in pl["markers"]:
                nested_parts = get_nested_marker(r, 0.5)
                for sub_r, _sub_res in nested_parts:
                    srk = ratio_key(sub_r)
                    merged_markers[srk] = merged_markers.get(srk, 0) + plies

            for srk, plies in sorted(merged_markers.items(), key=lambda kv: -sum(v for _, v in kv[0]) * kv[1]):
                sub_r = {k: v for k, v in srk}
                res = marker_cache[srk]
                spreads = split_plies_into_spreads(plies, eff_max_plies)
                markers_out.append({"marker_id": mid, "spreads": spreads})
                marker_ratios_out.append({"marker_id": mid, "ratio": sub_r, "plies": plies, "spreads": spreads})
                m_obs_L = max(m_obs_L, float(res.get("length_mm", 0.0)))
                m_obs_sets = max(m_obs_sets, sum(sub_r.values()))
                for item in res.get("placements", []):
                    placements_out.append(
                        {
                            "marker_id": mid,
                            "set_id": item["set_id"],
                            "size": item["size"],
                            "piece_id": item["piece_id"],
                            "vertices": item["vertices"],
                        }
                    )
                mid += 1

            result_json = {"markers": markers_out, "placements": placements_out}
            elapsed_total = time.time() - t_start
            val = validate_solution(
                dataset,
                result_json,
                rotation_mode=rotation_mode,
                max_plies=max_plies,
                max_sets_per_marker=max_sets_per_marker,
                max_table_length=max_table_length,
                piece_rotations=piece_rotations,
                processing_time_sec=elapsed_total,
            )
            bps.append(
                {
                    "plan_id": pl["plan_id"],
                    "strategy_name": pl["strategy_name"],
                    "marker_plan": marker_ratios_out,
                    "metrics": val["metrics"],
                    "result_json": result_json,
                    "validation": {
                        "valid": val["valid"],
                        "missing_pieces": val["missing_pieces"],
                        "errors": val["errors"],
                    },
                }
            )
            if log_plans and stream_output:
                m = val["metrics"]
                print(
                    f"  [PLAN] {pl['plan_id']}: valid={val['valid']} "
                    f"eff={m['overall_efficiency_pct']:.2f}% "
                    f"markers={m['num_markers']} spreads={m['num_spreads']} "
                    f"fabric={m['total_fabric_m']:.2f}m (waste={m['waste_fabric_m']:.2f}m) "
                    f"min_gap={m['min_gap_mm']:.4f}mm",
                    flush=True,
                )
        return bps, m_obs_L, m_obs_sets

    # Stage B (Deep Mode >= 25s): Refresh Top Base Sub-Markers + Lagging Secondary Markers and cascade ROT180 SEAM-COMPOSE!
    if float(time_limit_sec) >= 25.0 and not piece_rotations:
        rem_deep = solve_deadline - time.time()
        n_sz_b = len(ordered_sizes(dataset.get("order", {})))
        base_set_cap = 35 if n_sz_b <= 1 else 18
        base_cands = [
            rk for rk in unique_ratios
            if rk in marker_cache and 4 <= sum(v for _, v in rk) <= base_set_cap
        ]
        if base_cands and rem_deep >= 12.0:
            base_cands.sort(key=lambda rk: (-ratio_weight.get(rk, 0), -sum(v for _, v in rk)))
            refresh_targets: List[Tuple[Tuple[str, int], ...]] = [base_cands[0]]

            # In deep runs (>=45s), also target up to 2 lagging secondary/building-block sub-markers (e.g. M#2, M#3, or 4-set block)!
            if rem_deep >= 35.0:
                q_now = [qp for qp in fast_rank_plans() if qp["valid"]]
                q_now.sort(key=lambda x: -x["eff"])
                lag_cands: List[Tuple[float, Tuple[Tuple[str, int], ...]]] = []
                for qp in q_now[:3]:
                    top_eff = qp["eff"]
                    for mp in qp["marker_plan"]:
                        rk_m = ratio_key(mp["ratio"])
                        if rk_m in refresh_targets or rk_m not in marker_cache:
                            continue
                        if sum(v for _, v in rk_m) > base_set_cap:
                            continue
                        m_eff = float(marker_cache[rk_m].get("efficiency_pct", 0.0))
                        m_fab = float(marker_cache[rk_m].get("length_mm", 0.0)) * mp["plies"] / 1000.0
                        if m_fab >= 12.0 and m_eff < top_eff + 0.3:
                            # Score by potential waste recoverable = m_fab * max(0.5, top_eff + 1.5 - m_eff)
                            pot = m_fab * max(0.5, (top_eff + 1.5) - m_eff)
                            lag_cands.append((pot, rk_m))
                # Also check 4-set building blocks (like M2_L2 or S1_M1_L1_XL1) that feed composite markers!
                for rk_b in base_cands[1:]:
                    if rk_b in refresh_targets:
                        continue
                    sets_b = sum(v for _, v in rk_b)
                    if 4 <= sets_b <= 8:
                        m_eff = float(marker_cache[rk_b].get("efficiency_pct", 0.0))
                        lag_cands.append((ratio_weight.get(rk_b, 1) * 0.12 + max(0.0, 83.0 - m_eff) * 8.0, rk_b))
                lag_cands.sort(key=lambda x: -x[0])
                for _pot, rk_l in lag_cands:
                    if rk_l not in refresh_targets:
                        refresh_targets.append(rk_l)
                    if len(refresh_targets) >= (4 if rem_deep >= 150.0 else 3):
                        break

            if rem_deep >= 150.0:
                stage_b_total = min(85.0, rem_deep * 0.32)
            else:
                stage_b_total = min(32.0, max(5.0, rem_deep * (0.28 if len(refresh_targets) >= 2 else 0.20)))
            per_sub = max(4.0, stage_b_total / max(1, len(refresh_targets)))
            any_sub_improved = False
            for sub_rk in refresh_targets:
                if solve_deadline - time.time() < per_sub + 4.0:
                    break
                old_b = marker_cache[sub_rk]
                desc_b = ", ".join(f"{s}:{v}" for s, v in sub_rk)
                if stream_output:
                    print(f"[STAGE B BASE-REFRESH] Polishing sub-marker [{desc_b}] (cur={old_b.get('efficiency_pct',0):.2f}%, {per_sub:.1f}s)...", flush=True)
                new_b = run_marker_solver_cpp(
                    dataset,
                    unique_ratios[sub_rk],
                    rotation_mode=rotation_mode,
                    max_table_length=max_table_length,
                    piece_rotations=piece_rotations,
                    warm_start_result=old_b,
                    time_limit_sec=per_sub,
                    solver_bin=solver_bin,
                    stream_output=stream_output,
                )
                if new_b.get("valid", False) and new_b.get("length_mm", 1e18) < old_b.get("length_mm", 1e18):
                    marker_cache[sub_rk] = new_b
                    any_sub_improved = True

            if any_sub_improved:
                # Cascade all base/secondary improvements into larger composite markers via ROT180 Seam-Compose!
                for rk2, rdict2 in sorted(unique_ratios.items(), key=lambda kv: sum(kv[1].values())):
                    if sum(rdict2.values()) < 4:
                        continue
                    cur_L2 = float(marker_cache[rk2].get("length_mm", 1e18)) if rk2 in marker_cache else 1e18
                    comp2 = synthesize_composite_warm_start(
                        dataset, rotation_mode, rdict2, max_table_length, cur_L2, allow_rot180_slide=True
                    )
                    if comp2 is not None:
                        save_cached_marker(dataset, rotation_mode, rdict2, comp2, piece_rotations)
                        marker_cache[rk2] = comp2
                        fresh_composed_rks.add(rk2)

    # Phase 2: Contender-Aware Warm-Start Deep Polish strictly within solve_deadline!
    min_p2_step = 0.55 if float(time_limit_sec) < 30.0 else 4.0
    if use_two_phase:
        p2_round = 0
        while True:
            p2_budget = solve_deadline - time.time()
            if p2_budget < min_p2_step:
                break
            p2_round += 1
            quick_plans = fast_rank_plans()
            valid_indices = [i for i, qp in enumerate(quick_plans) if qp["valid"]]
            if not valid_indices:
                break
            valid_indices.sort(key=lambda i: (round(quick_plans[i]["eff"], 3), 1 if "Super" in quick_plans[i]["plan_id"] else 0, quick_plans[i]["eff"]), reverse=True)
            win_idx = valid_indices[0]
            win_plan = quick_plans[win_idx]
            win_eff = win_plan["eff"]

            # In Round 1 (when budget >= 14s), race top contender plans (including top SuperEven plan & top standard Bulk plan!)
            round_budget = p2_budget
            targets = []
            if p2_round == 1 and p2_budget >= 14.0 and len(valid_indices) >= 2:
                race_plans = [win_plan]
                for vi in valid_indices[1:]:
                    cand_p = quick_plans[vi]
                    is_super = "Super" in cand_p["plan_id"]
                    has_fresh = any((ratio_key(mp["ratio"]) not in pre_cached_rks or ratio_key(mp["ratio"]) in fresh_composed_rks) for mp in cand_p["marker_plan"])
                    if (win_eff - cand_p["eff"] <= 1.2) or ((is_super or has_fresh) and win_eff - cand_p["eff"] <= 2.2):
                        race_plans.append(cand_p)
                    if len(race_plans) >= 3:
                        break
                for c_plan in race_plans:
                    fl = sorted(
                        [(marker_cache[ratio_key(mp["ratio"])].get("length_mm", 0.0) * mp["plies"], ratio_key(mp["ratio"]), mp["ratio"])
                         for mp in c_plan["marker_plan"] if ratio_key(mp["ratio"]) in marker_cache],
                        key=lambda x: -x[0],
                    )
                    if fl and all(x[1] != fl[0][1] for x in targets):
                        targets.append(fl[0])
                if len(targets) >= 2:
                    round_budget = min(p2_budget, max(8.0, p2_budget * 0.42))
                else:
                    targets = []

            if not targets:
                fab_list = []
                for mp in win_plan["marker_plan"]:
                    rk = ratio_key(mp["ratio"])
                    if rk in marker_cache:
                        fab = marker_cache[rk].get("length_mm", 0.0) * mp["plies"]
                        fab_list.append((fab, rk, mp["ratio"]))
                fab_list.sort(key=lambda x: -x[0])
                if not fab_list:
                    break
                tot_fab_win = max(1.0, sum(x[0] for x in fab_list))
                max_t = 1 if p2_budget < 12.0 else (4 if p2_budget >= 22.0 else 2)
                cov_cap = 0.85 if p2_budget < 18.0 else 0.992
                cov = 0.0
                for fab, rk, rdict in fab_list:
                    targets.append((fab, rk, rdict))
                    cov += fab / tot_fab_win
                    if len(targets) >= max_t or cov >= cov_cap:
                        break
            target_fab_sum = max(1.0, sum(x[0] for x in targets))
            if stream_output:
                lbl = f"top contenders ({round_budget:.1f}s race)" if (p2_round == 1 and round_budget < p2_budget - 1.0) else f"{win_plan['plan_id']} ({round_budget:.1f}s)"
                print(
                    f"[PHASE 2 r{p2_round}] Refining {len(targets)} marker(s) of {lbl} with --warm-start...",
                    flush=True,
                )
            for t_idx, (fab, rk, rdict) in enumerate(targets):
                rem_p2 = solve_deadline - time.time()
                if rem_p2 < 0.45:
                    break
                # Give secondary markers (>=12m fabric) a 3.2s floor in deep runs so M#2/M#3 never starve!
                raw_share = round_budget * (fab / target_fab_sum)
                if round_budget >= 22.0 and fab >= 12000.0 and len(targets) >= 2 and t_idx > 0:
                    raw_share = max(3.4, raw_share)
                left_t = len(targets) - t_idx - 1
                max_allow = max(0.30, rem_p2 - 0.25 - 0.45 * left_t)
                alloc = max(0.30, min(max_allow, raw_share - 0.20))
                old_res = marker_cache[rk]
                desc = ", ".join(f"{s}:{v}" for s, v in rk)
                if stream_output:
                    print(f"  -> [P2 WARM] [{desc}] (cur eff={old_res.get('efficiency_pct',0):.2f}%, {alloc:.2f}s)...", flush=True)
                new_res = run_marker_solver_cpp(
                    dataset,
                    rdict,
                    rotation_mode=rotation_mode,
                    max_table_length=max_table_length,
                    piece_rotations=piece_rotations,
                    warm_start_result=old_res,
                    time_limit_sec=alloc,
                    solver_bin=solver_bin,
                    stream_output=stream_output,
                )
                if new_res.get("valid", False) and new_res.get("length_mm", 1e18) < old_res.get("length_mm", 1e18):
                    marker_cache[rk] = new_res

    # Post-Phase-2 Seam-Compose Cascade: immediately propagate any sub-marker breakthroughs into 2x/3x/4x super-markers!
    if not piece_rotations:
        for rk2, rdict2 in sorted(unique_ratios.items(), key=lambda kv: sum(kv[1].values())):
            cur_L2 = float(marker_cache[rk2].get("length_mm", 1e18)) if rk2 in marker_cache else 1e18
            comp2 = synthesize_composite_warm_start(
                dataset, rotation_mode, rdict2, max_table_length, cur_L2, allow_rot180_slide=do_deep_seam_preload
            )
            if comp2 is not None:
                save_cached_marker(dataset, rotation_mode, rdict2, comp2, piece_rotations)
                marker_cache[rk2] = comp2

        # v11.0 Post-Phase-2 Exact BnB Re-Optimization: combines all freshly polished + disk-cached markers optimally!
        added_post = inject_bnb_plans("post", marker_cache)
        for pl_p in added_post:
            for r_p, _plies_p in pl_p["markers"]:
                rk_p = ratio_key(r_p)
                if rk_p not in marker_cache:
                    cm_p = load_cached_marker(dataset, rotation_mode, r_p, max_table_length, piece_rotations)
                    if cm_p is not None:
                        marker_cache[rk_p] = cm_p

    # Final assembly, validation, and logging
    built_plans, max_observed_L, max_observed_sets = assemble_all_plans(log_plans=True)

    # Sort plans: valid first, highest overall_efficiency_pct, least total_fabric_m, fewest spreads/markers
    best_idx = 0
    best_key = (-1, -1.0, -1e18, -9999, -9999)
    for i, bp in enumerate(built_plans):
        mt = bp["metrics"]
        key = (
            1 if bp["validation"]["valid"] else 0,
            round(float(mt["overall_efficiency_pct"]), 4),
            -round(float(mt["total_fabric_m"]), 6),
            -int(mt["num_spreads"]),
            -int(mt["num_markers"]),
        )
        if key > best_key:
            best_key = key
            best_idx = i

    best_plan = built_plans[best_idx]

    # Automatic best_plan_ratios.json persistence on unconstrained FREE_180 runs
    if (
        not piece_rotations
        and max_sets_per_marker is None
        and max_table_length is None
        and rotation_mode == "FREE_180"
        and best_plan["validation"]["valid"]
    ):
        try:
            ds_sig = dataset_signature(dataset)
            best_ratios_map: Dict[str, Any] = {}
            if os.path.exists(BEST_RATIOS_PATH):
                with open(BEST_RATIOS_PATH, "r", encoding="utf-8") as f:
                    best_ratios_map = json.load(f)
            new_eff = float(best_plan["metrics"]["overall_efficiency_pct"])
            old_eff = float(best_ratios_map.get(ds_sig, {}).get("eff_pct", -1.0))
            if new_eff > old_eff:
                best_ratios_map[ds_sig] = {
                    "dataset_file": best_ratios_map.get(ds_sig, {}).get("dataset_file", ds_sig),
                    "eff_pct": round(new_eff, 4),
                    "source_summary": "cutting_plan_live",
                    "plan_id": best_plan["plan_id"],
                    "marker_plan": [
                        {"ratio": mp["ratio"], "plies": mp["plies"]}
                        for mp in best_plan["marker_plan"]
                    ],
                }
                os.makedirs(os.path.dirname(BEST_RATIOS_PATH), exist_ok=True)
                with open(BEST_RATIOS_PATH, "w", encoding="utf-8") as f:
                    json.dump(best_ratios_map, f, indent=2, ensure_ascii=False)
                if stream_output:
                    print(f"[ARCHIVE] Updated best_plan_ratios.json ({ds_sig}): {old_eff:.2f}% -> {new_eff:.2f}% ({best_plan['plan_id']})", flush=True)
        except Exception:
            pass
    proposed_constraints = {
        "max_plies": int(max_plies) if max_plies is not None else eff_max_plies,
        "max_sets_per_marker": int(max_sets_per_marker) if max_sets_per_marker is not None else max_observed_sets,
        "max_table_length": round(float(max_table_length), 2) if max_table_length is not None else round(math.ceil(max_observed_L / 100.0) * 100.0, 2),
    }

    return {
        "best_plan_index": best_idx,
        "proposed_constraints": proposed_constraints,
        "rotation_mode": rotation_mode,
        "plans": built_plans,
        "best_plan_id": best_plan["plan_id"],
        "total_elapsed_sec": round(time.time() - t_start, 3),
    }


def suggest_ratio(dataset: Dict[str, Any], max_sets: int = 8) -> Dict[str, int]:
    order = {k: int(v) for k, v in dataset.get("order", {}).items() if int(v) > 0}
    if not order:
        return {}
    plans = decompose_order(order, max_sets, "bulk")
    return plans[0][0] if plans else order


def nest_single_marker(
    dataset: Dict[str, Any],
    ratio: Optional[Dict[str, int]] = None,
    rotation_mode: str = "FREE_180",
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
    time_limit_sec: float = 30.0,
    solver_bin: str = "./marker_solver.exe",
) -> Dict[str, Any]:
    t0 = time.time()
    use_ratio = {k: int(v) for k, v in (ratio or suggest_ratio(dataset)).items() if int(v) > 0}
    res = run_marker_solver_cpp(
        dataset,
        use_ratio,
        rotation_mode=rotation_mode,
        max_table_length=max_table_length,
        piece_rotations=piece_rotations,
        time_limit_sec=time_limit_sec,
        solver_bin=solver_bin,
        stream_output=False,
    )
    pls = [
        {
            "marker_id": 1,
            "set_id": x["set_id"],
            "size": x["size"],
            "piece_id": x["piece_id"],
            "vertices": x["vertices"],
        }
        for x in res.get("placements", [])
    ]
    val = validate_single_marker(
        dataset,
        use_ratio,
        pls,
        rotation_mode=rotation_mode,
        max_table_length=max_table_length,
        piece_rotations=piece_rotations,
        processing_time_sec=time.time() - t0,
    )
    L_mm = val["metrics"]["marker_lengths_m"][0] * 1000.0 if val["metrics"]["marker_lengths_m"] else 0.0
    eff = val["metrics"]["marker_efficiencies_pct"][0] if val["metrics"]["marker_efficiencies_pct"] else 0.0
    return {
        "ratio_used": use_ratio,
        "length_mm": round(L_mm, 3),
        "length_m": round(L_mm / 1000.0, 6),
        "efficiency_pct": round(eff, 4),
        "placements": pls,
        "validation": {"valid": val["valid"], "missing_pieces": val["missing_pieces"], "errors": val["errors"]},
    }


def renest_locked_marker(
    dataset: Dict[str, Any],
    ratio: Dict[str, int],
    locked_placements: List[Dict[str, Any]],
    rotation_mode: str = "FREE_180",
    max_table_length: Optional[float] = None,
    piece_rotations: Optional[Dict[str, int]] = None,
    time_limit_sec: float = 20.0,
    solver_bin: str = "./marker_solver.exe",
) -> Dict[str, Any]:
    t0 = time.time()
    use_ratio = {k: int(v) for k, v in ratio.items() if int(v) > 0}
    res = run_marker_solver_cpp(
        dataset,
        use_ratio,
        rotation_mode=rotation_mode,
        max_table_length=max_table_length,
        piece_rotations=piece_rotations,
        locked_placements=locked_placements,
        time_limit_sec=time_limit_sec,
        solver_bin=solver_bin,
        stream_output=False,
    )
    pls = [
        {
            "marker_id": 1,
            "set_id": x["set_id"],
            "size": x["size"],
            "piece_id": x["piece_id"],
            "vertices": x["vertices"],
        }
        for x in res.get("placements", [])
    ]
    val = validate_single_marker(
        dataset,
        use_ratio,
        pls,
        rotation_mode=rotation_mode,
        max_table_length=max_table_length,
        piece_rotations=piece_rotations,
        processing_time_sec=time.time() - t0,
    )
    L_mm = val["metrics"]["marker_lengths_m"][0] * 1000.0 if val["metrics"]["marker_lengths_m"] else 0.0
    eff = val["metrics"]["marker_efficiencies_pct"][0] if val["metrics"]["marker_efficiencies_pct"] else 0.0
    return {
        "length_mm": round(L_mm, 3),
        "efficiency_pct": round(eff, 4),
        "placements": pls,
        "validation": {"valid": val["valid"], "missing_pieces": val["missing_pieces"], "errors": val["errors"]},
    }


def main():
    parser = argparse.ArgumentParser(description="Cutting Plan + Marker Nesting Orchestrator")
    parser.add_argument("dataset", help="Path to dataset JSON")
    parser.add_argument("--mode", default="FREE_180", choices=["ALL_ONE_WAY", "SET_ONE_WAY", "FREE_180"])
    parser.add_argument("--max-plies", type=int, default=None)
    parser.add_argument("--max-sets", type=int, default=None)
    parser.add_argument("--max-table", type=float, default=None)
    parser.add_argument("--time", type=float, default=90.0)
    parser.add_argument("--solver", default="./marker_solver.exe")
    parser.add_argument("--version", default="iter1_blf_sparrow_v1")
    parser.add_argument("--out", default=None, help="Output best result_json path")
    parser.add_argument("--summary", default=None, help="Output summary JSON path (all 3 plans)")
    args = parser.parse_args()

    with open(args.dataset, "r", encoding="utf-8") as f:
        dataset = json.load(f)

    ds_name = os.path.basename(args.dataset)
    print(f"=== SOLVING {ds_name} (mode={args.mode}, time={args.time:.0f}s, ver={args.version}) ===", flush=True)
    resp = solve_cutting_plan(
        dataset,
        rotation_mode=args.mode,
        max_plies=args.max_plies,
        max_sets_per_marker=args.max_sets,
        max_table_length=args.max_table,
        time_limit_sec=args.time,
        solver_bin=args.solver,
        stream_output=True,
    )

    best_idx = resp["best_plan_index"]
    best_plan = resp["plans"][best_idx]

    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(best_plan["result_json"], f)

    summary = {
        "dataset_file": ds_name,
        "dataset_path": args.dataset,
        "rotation_mode": args.mode,
        "solver_version": args.version,
        "total_order_pcs": sum(int(v) for v in dataset.get("order", {}).values() if int(v) > 0),
        "pcs_per_set": sum(
            int(p["quantity"])
            for p in dataset.get("pieces", [])
            if p["size"] == ordered_sizes(dataset.get("order", {}))[0]
        ) if dataset.get("order") else 0,
        "best_plan_index": best_idx,
        "proposed_constraints": resp["proposed_constraints"],
        "total_elapsed_sec": resp["total_elapsed_sec"],
        "plans": [
            {
                "plan_id": pl["plan_id"],
                "strategy_name": pl["strategy_name"],
                "marker_plan": pl["marker_plan"],
                "metrics": pl["metrics"],
                "valid": pl["validation"]["valid"],
                "errors": pl["validation"]["errors"][:10],
            }
            for pl in resp["plans"]
        ],
    }
    if args.summary:
        os.makedirs(os.path.dirname(os.path.abspath(args.summary)), exist_ok=True)
        with open(args.summary, "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2, ensure_ascii=False)

    print(
        f"=== BEST {ds_name}: {best_plan['plan_id']} | "
        f"valid={best_plan['validation']['valid']} | "
        f"eff={best_plan['metrics']['overall_efficiency_pct']:.2f}% | "
        f"fabric={best_plan['metrics']['total_fabric_m']:.2f}m | "
        f"time={resp['total_elapsed_sec']:.1f}s ===",
        flush=True,
    )
    sys.exit(0 if best_plan["validation"]["valid"] else 1)


if __name__ == "__main__":
    main()
