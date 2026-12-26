import argparse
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


def generate_3_plans(
    dataset: Dict[str, Any],
    max_sets_per_marker: Optional[int] = None,
    max_table_length: Optional[float] = None,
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
                divs = sorted([d for d in range(1, tot_qty + 1) if tot_qty % d == 0], reverse=True)
                target_ks = []
                for preferred in [tot_qty, 35, 21, 15, 7]:
                    if preferred in divs and preferred not in target_ks:
                        target_ks.append(preferred)
                for d in divs:
                    if len(target_ks) >= 4:
                        break
                    if d not in target_ks:
                        target_ks.append(d)
                target_ks = target_ks[:4]
                pid_names = [
                    "Plan_A_ExactDiv_Full",
                    "Plan_B_ExactDiv_Large",
                    "Plan_C_ExactDiv_Medium",
                    "Plan_D_ExactDiv_Compact",
                ]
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

    if warm_start_result is None and not locked_placements and not piece_rotations:
        cached = load_cached_marker(dataset, rotation_mode, ratio, max_table_length, piece_rotations)
        if cached is not None:
            warm_start_result = cached

    exe = os.path.abspath(solver_bin)
    if not os.path.exists(exe):
        raise FileNotFoundError(f"marker_solver binary not found at {exe}")

    with tempfile.TemporaryDirectory() as td:
        job_path = os.path.join(td, "job.json")
        out_path = os.path.join(td, "out.json")
        with open(job_path, "w", encoding="utf-8") as f:
            json.dump(job, f)

        cmd = [exe, job_path, out_path, f"--time={max(2.0, time_limit_sec):.1f}"]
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
    raw_plans = generate_3_plans(dataset, max_sets_per_marker, max_table_length)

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

    def get_nested_marker(ratio: Dict[str, int], budget_s: float) -> List[Tuple[Dict[str, int], Dict[str, Any]]]:
        rk = ratio_key(ratio)
        if rk in marker_cache:
            return [(ratio, marker_cache[rk])]
        if stream_output:
            desc = ", ".join(f"{s}:{v}" for s, v in rk)
            print(f"  -> Nesting marker [{desc}] ({sum(ratio.values())} sets, {budget_s:.1f}s)...", flush=True)
        res = run_marker_solver_cpp(
            dataset,
            ratio,
            rotation_mode=rotation_mode,
            max_table_length=max_table_length,
            piece_rotations=piece_rotations,
            time_limit_sec=budget_s,
            solver_bin=solver_bin,
            stream_output=stream_output,
        )
        # If max_table_length violated & ratio has >1 set, split in half recursively
        if (not res.get("valid", False) or (max_table_length is not None and res.get("length_mm", 0.0) > max_table_length)) and sum(ratio.values()) > 1:
            r1, r2 = split_ratio_half(ratio)
            if stream_output:
                print(f"    [SPLIT] Marker exceeded table limit; splitting into {r1} + {r2}", flush=True)
            return get_nested_marker(r1, max(4.0, budget_s * 0.5)) + get_nested_marker(r2, max(4.0, budget_s * 0.5))
        marker_cache[rk] = res
        return [(ratio, res)]

    # Track which ratios were warm-loaded from cache before Phase 1
    pre_cached_rks = set()
    if not piece_rotations:
        for rk, rdict in unique_ratios.items():
            if load_cached_marker(dataset, rotation_mode, rdict, max_table_length, piece_rotations) is not None:
                pre_cached_rks.add(rk)

    # Two-Phase Racing Budget: ALWAYS utilize 100% of time_limit_sec with no early exit
    use_two_phase = (time_limit_sec >= 30.0)
    if use_two_phase:
        if time_limit_sec >= 60.0:
            p1_frac = 0.28
        else:
            p1_frac = 0.36 if len(unique_ratios) >= 3 else 0.45
        phase1_budget = max(4.5 * n_uniq, time_limit_sec * p1_frac)
        phase1_budget = min(phase1_budget, max(4.5, time_limit_sec - 5.0))
    else:
        phase1_budget = max(float(time_limit_sec), 6.0 * n_uniq)

    ordered_rks = sorted(unique_ratios.keys(), key=lambda rk: -ratio_weight[rk])
    remaining_budget = phase1_budget
    for idx, rk in enumerate(ordered_rks):
        left_count = n_uniq - idx
        left_w = sum(ratio_weight[x] for x in ordered_rks[idx:])
        share = remaining_budget * (ratio_weight[rk] / max(1, left_w))
        min_each = min(4.5, remaining_budget / max(1, left_count))
        max_each = max(min_each, remaining_budget - 3.0 * (left_count - 1))
        alloc = max(min_each, min(max_each, share))
        t_m0 = time.time()
        get_nested_marker(unique_ratios[rk], alloc)
        remaining_budget = max(3.0 * (left_count - 1), remaining_budget - (time.time() - t_m0))

    # Helper to assemble & validate all plans from current marker_cache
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
                nested_parts = get_nested_marker(r, 6.0)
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

    # Phase 2: Contender-Aware Warm-Start Deep Polish until full time_limit_sec!
    built_plans, max_observed_L, max_observed_sets = assemble_all_plans(log_plans=False)
    if use_two_phase:
        p2_round = 0
        while True:
            p2_budget = time_limit_sec - (time.time() - t_start)
            if p2_budget < 5.0:
                break
            p2_round += 1
            valid_indices = [i for i, bp in enumerate(built_plans) if bp["validation"]["valid"]]
            if not valid_indices:
                break
            valid_indices.sort(key=lambda i: -built_plans[i]["metrics"]["overall_efficiency_pct"])
            win_idx = valid_indices[0]
            win_plan = built_plans[win_idx]
            win_eff = win_plan["metrics"]["overall_efficiency_pct"]

            # In Round 1, give #2 contender a fair race if within 1.5% (or un-cached within 2.5%)
            round_budget = p2_budget
            targets = []
            if p2_round == 1 and len(valid_indices) >= 2:
                runner_plan = built_plans[valid_indices[1]]
                run_eff = runner_plan["metrics"]["overall_efficiency_pct"]
                run_uncached = any(ratio_key(mp["ratio"]) not in pre_cached_rks for mp in runner_plan["marker_plan"])
                if (win_eff - run_eff <= 1.5) or (run_uncached and win_eff - run_eff <= 2.5):
                    round_budget = min(p2_budget, max(12.0, p2_budget * 0.35))
                    for c_plan in (win_plan, runner_plan):
                        fl = sorted(
                            [(marker_cache[ratio_key(mp["ratio"])].get("length_mm", 0.0) * mp["plies"], ratio_key(mp["ratio"]), mp["ratio"])
                             for mp in c_plan["marker_plan"] if ratio_key(mp["ratio"]) in marker_cache],
                            key=lambda x: -x[0],
                        )
                        if fl and all(x[1] != fl[0][1] for x in targets):
                            targets.append(fl[0])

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
                cov = 0.0
                for fab, rk, rdict in fab_list:
                    targets.append((fab, rk, rdict))
                    cov += fab / tot_fab_win
                    if len(targets) >= 2 or cov >= 0.85:
                        break
            target_fab_sum = max(1.0, sum(x[0] for x in targets))
            if stream_output:
                lbl = f"top contenders ({round_budget:.1f}s race)" if (p2_round == 1 and round_budget < p2_budget - 1.0) else f"{win_plan['plan_id']} ({round_budget:.1f}s)"
                print(
                    f"[PHASE 2 r{p2_round}] Refining {len(targets)} marker(s) of {lbl} with --warm-start...",
                    flush=True,
                )
            for fab, rk, rdict in targets:
                rem_p2 = time_limit_sec - (time.time() - t_start)
                if rem_p2 < 2.0:
                    break
                alloc = max(2.0, min(rem_p2, round_budget * (fab / target_fab_sum)))
                old_res = marker_cache[rk]
                desc = ", ".join(f"{s}:{v}" for s, v in rk)
                if stream_output:
                    print(f"  -> [P2 WARM] [{desc}] (cur eff={old_res.get('efficiency_pct',0):.2f}%, {alloc:.1f}s)...", flush=True)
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
            built_plans, max_observed_L, max_observed_sets = assemble_all_plans(log_plans=False)

    # Final assembly, validation, and logging
    built_plans, max_observed_L, max_observed_sets = assemble_all_plans(log_plans=True)

    # Sort plans: valid first, then highest overall_efficiency_pct
    best_idx = 0
    best_key = (-1, -1.0)
    for i, bp in enumerate(built_plans):
        key = (1 if bp["validation"]["valid"] else 0, bp["metrics"]["overall_efficiency_pct"])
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
