"""Level 1 - Cut Order Planning with OR-Tools CP-SAT.

A plan is a list of (ratio, plies): ratio[s] garment sets of size s on the marker, cut `plies` times.
Exactness (sum plies*ratio == order) is a hard constraint. Plans are ranked with a fabric model that is
MEASURED on the garment at hand (class Fabric), never assumed:
    length(marker) = slope * area / W + end_loss
"""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import time

from ortools.sat.python import cp_model

# Dimensionless search policy, independent of garment, fabric and units
MARGINAL = 0.01      # stop adding sets once the end loss they can still save is below 1 %, the seed-to-seed noise
FIRST_LAYOUT = 0.02  # a marker is too big when just finding a first layout takes over 2 % of the time budget
MARKER_COST = 0.002  # search time is shared between markers: relative cost of one more marker
SPLIT_COST = 0.02    # fabric off the main marker is nested with less search time -> packs worse


@dataclass
class Fabric:
    """Fabric model of one garment, measured on quick layouts of a few sets."""
    slope: float     # length used per length at 100 % fill, away from the ends
    end_loss: float  # mm lost once per marker at its two ragged ends
    lo: int = 1      # useful range of sets per marker
    hi: int = 1

    @classmethod
    def fit(cls, samples, set_length, max_useful, n_sizes=1, pcs_per_set=20):
        """samples: [(length at 100 % fill, nested length, ragged ends in mm)]; set_length: average set at
        100 % fill, mm; max_useful: largest number of sets the order can take."""
        # a few sets can be too few pieces to close a marker at all: the tidiest ends are representative
        end = max(1.0, min(e for _, _, e in samples))
        slope = max(1.0, min((l - e) / i for i, l, e in samples))
        # end loss per set at n sets is end/n: solve end / (n * slope * set_length) = MARGINAL
        hi_end = round(end / (MARGINAL * slope * set_length))
        # also allow enough sets to mix all ordered sizes well while keeping marker piece count tractable (~100-125 pcs)
        cap_by_pcs = int(125 / max(1, pcs_per_set))
        hi_cap = 25 if pcs_per_set <= 10 else 6
        hi_mix = min(max_useful, max(4, min(hi_cap, cap_by_pcs), n_sizes + 2))
        hi = max(1, min(max_useful, max(3, hi_end, hi_mix)))
        lo = max(1, round(hi / 4))
        # drop 1-set plans when measured 1-set utilization is clearly dominated (> 2.5% worse than multi-set)
        if len(samples) >= 2 and hi >= 2:
            u1 = samples[0][0] / max(1e-6, samples[0][1])
            u_multi = max(i / max(1e-6, l) for i, l, _ in samples[1:])
            if u1 < u_multi - 0.025:
                lo = max(2, lo)
        return cls(slope, end, lo, hi)


def solve(order, areas, W, fabric, n_markers, max_sets, max_length=None, max_marker_plies=None, forbidden=(), nogoods=(), density=0.92, seconds=1.5, threads=16, mix_penalty=False):
    """Best plan with at most n_markers markers.

    forbidden: main ratios already used by other plans. nogoods: ratios the nesting core could not fit on
    the table; each one also bans every ratio that contains it (component-wise >=).
    density: a ratio is pruned when even at this fill it would be longer than the table.
    mix_penalty: softly penalizes pure single-size multi-set markers to favor cross-size width mixing.
    """
    S, m = range(len(order)), cp_model.CpModel()
    P = [m.new_int_var(0, max(order), f"p{k}") for k in range(n_markers)]
    R = [[m.new_int_var(0, max_sets, f"r{k}{s}") for s in S] for k in range(n_markers)]
    used = [m.new_bool_var(f"u{k}") for k in range(n_markers)]
    for k in range(n_markers):
        m.add(P[k] >= 1).only_enforce_if(used[k])
        m.add(P[k] == 0).only_enforce_if(~used[k])
        m.add(sum(R[k]) == 0).only_enforce_if(~used[k])
        m.add(sum(R[k]) >= 1).only_enforce_if(used[k])
        m.add(sum(R[k]) <= max_sets)
        if max_marker_plies:
            m.add(P[k] <= max_marker_plies)
        if max_length:
            m.add(sum(int(areas[s]) * R[k][s] for s in S) <= int(max(max_length * W * density, max(areas))))  # single sets are never pruned here
        if k:
            m.add(P[k - 1] >= P[k])
        for g in nogoods:
            lt = []
            for s in S:
                if g[s]:
                    b = m.new_bool_var("")
                    m.add(R[k][s] < g[s]).only_enforce_if(b)
                    lt.append(b)
            m.add_bool_or(lt)
    off_main, single_pen = [], []
    Q = [[None] * len(order) for _ in range(n_markers)]
    for s in S:
        prod = []
        for k in range(n_markers):
            q = m.new_int_var(0, order[s], f"q{k}{s}")
            m.add_multiplication_equality(q, [P[k], R[k][s]])
            Q[k][s] = q
            prod.append(q)
            if k:
                off_main.append(round(areas[s] / W * fabric.slope * SPLIT_COST * 100) * q)
        m.add(sum(prod) == order[s])
    if mix_penalty and len(order) >= 2:
        for k in range(n_markers):
            has = []
            for s in S:
                b = m.new_bool_var(f"hs{k}{s}")
                m.add(R[k][s] >= 1).only_enforce_if(b)
                m.add(R[k][s] == 0).only_enforce_if(~b)
                has.append(b)
            for s in S:
                # only_s = True when marker k uses ONLY size s (no mixing across fabric width W)
                only_s = m.new_bool_var(f"os{k}{s}")
                others_zero = [~has[j] for j in S if j != s]
                m.add_bool_and([has[s]] + others_zero).only_enforce_if(only_s)
                m.add_bool_or([~has[s]] + [has[j] for j in S if j != s]).only_enforce_if(~only_s)
                pen_q = m.new_int_var(0, order[s], f"sp{k}{s}")
                m.add(pen_q >= Q[k][s]).only_enforce_if(only_s)
                # Penalize pure single-size markers slightly more for larger sizes (harder to fill W)
                w_scale = 0.015 + 0.020 * (areas[s] / max(areas))
                single_pen.append(round(areas[s] / W * fabric.slope * w_scale * 100) * pen_q)
    for f in forbidden:
        diff = []
        for s in S:
            b = m.new_bool_var("")
            m.add(R[0][s] != f[s]).only_enforce_if(b)
            diff.append(b)
        m.add_bool_or(diff)
    marker_cost = MARKER_COST * fabric.slope * sum(o * a for o, a in zip(order, areas)) / W
    m.minimize(round(fabric.end_loss * 100) * sum(P) + round(marker_cost * 100) * sum(used) + sum(off_main) + sum(single_pen))  # 1/100 mm
    sv = cp_model.CpSolver()
    sv.parameters.max_time_in_seconds, sv.parameters.num_workers = seconds, threads
    if sv.solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    plan = {}
    for k in range(n_markers):
        if sv.value(P[k]):
            r = tuple(sv.value(R[k][s]) for s in S)
            plan[r] = plan.get(r, 0) + sv.value(P[k])
    return sorted(plan.items(), key=lambda t: -t[1] * sum(t[0]))


def propose(order, areas, W, fabric, max_sets=None, max_length=None, n_plans=6, nogoods=(), density=0.92, known=(), seconds=1.5, threads=16, deadline=None):
    """Distinct candidate plans of different granularity (sets per marker); nesting decides which one wins.

    Few sets per marker: easy to nest to near-optimality. Many sets: fewer ragged ends, richer mixes.
    known: plans found earlier (kept out of the result). Returns [(name, [(ratio, plies)])].
    """
    def rem_sec():
        if deadline is None:
            return seconds
        return max(0.08, min(seconds, deadline - time.time()))

    if deadline is not None and time.time() >= deadline - 0.1:
        return []
    lo, hi = fabric.lo, fabric.hi
    caps = {round(lo * (hi / lo) ** (k / max(1, n_plans - 2))) for k in range(max(1, n_plans - 1))}
    # For single-size orders, prefer exact divisors of the order quantity (1 clean marker, zero tiny remainder!)
    if len(order) == 1:
        tot = order[0]
        divs = [d for d in range(max(1, lo), min(tot, int(hi * 1.15) + 1)) if tot % d == 0]
        if divs:
            caps.update(divs[-3:])
    if max_length:  # more sets than the table can hold are pointless
        caps = {min(c, max(1, int(max_length * W * density / min(areas)))) for c in caps}
    caps = sorted({min(c, max_sets or c) for c in caps}, reverse=True)
    out, seen = [], {plan_key(p) for p in known}
    kw = dict(max_length=max_length, nogoods=nogoods, density=density)
    km = sorted({3, 4, 6, max(3, len(order))})

    def add(cap, plan, tag=""):
        if plan and plan_key(plan) not in seen:
            seen.add(plan_key(plan))
            base = 'High' if cap == caps[0] else 'Compact' if cap == caps[-1] else 'Balanced'
            out.append((f"{base}-{cap}sets{tag}", plan))

    def job(cap):
        for k in km:  # tight limits may need more markers
            if deadline is not None and time.time() >= deadline - 0.1:
                break
            plan = solve(order, areas, W, fabric, k, cap, seconds=rem_sec(), threads=max(2, threads // 4), **kw)
            if plan:
                return cap, plan
        return cap, None

    with ThreadPoolExecutor(4) as ex:
        for cap, plan in ex.map(job, caps):
            add(cap, plan)
    # Diversify with mixed-size preference (avoids pure single-size XL tails) and alternative main ratios
    if len(order) >= 2:
        mix_caps = sorted(c for c in caps if c >= 3)
        for cap in mix_caps:
            if len(out) >= n_plans or (deadline is not None and time.time() >= deadline - 0.15):
                break
            p_mix = solve(order, areas, W, fabric, km[0], cap, seconds=rem_sec(), threads=threads, mix_penalty=True, **kw)
            add(cap, p_mix, "-mix")
    for k in range(2 if len(out) >= 4 else 4):  # diversify with other main ratios
        if len(out) >= n_plans or (caps[0] == 1 and out) or (deadline is not None and time.time() >= deadline - 0.15):
            break
        cap = caps[k % len(caps)]
        add(cap, solve(order, areas, W, fabric, km[min(k // 2 + (max_length is not None), len(km) - 1)], cap, forbidden=[p[0][0] for _, p in out], seconds=rem_sec(), threads=threads, **kw), "-alt")
    return out


def plan_key(plan):
    return tuple(sorted(plan))


def split_spreads(plies, max_plies=None, parts=1):
    """Spreads of one marker; parts > 1 asks for more tables than strictly needed."""
    n = min(plies, max(parts, -(-plies // max_plies) if max_plies else 1))
    return [plies // n + (1 if i < plies % n else 0) for i in range(n)]


def order_mix(order, k):
    """k sets with sizes in the proportion of the order (largest remainder)."""
    tot = sum(order)
    share = [o * k / tot for o in order]
    r = [int(x) for x in share]
    for i in sorted(range(len(order)), key=lambda i: r[i] - share[i])[:k - sum(r)]:
        r[i] += 1
    return tuple(r)


def suggest_ratios(order, fabric, max_sets=None, n=6):
    """Size ratios close to the order mix for a single marker, from compact to large."""
    tot, out = sum(order), []
    top = min(max_sets or fabric.hi, max(fabric.hi, len(order)), tot)
    for k in sorted({max(1, round(1 + (top - 1) * i / max(1, n - 1))) for i in range(n)}):
        r = order_mix(order, k)
        if r not in out:
            out.append(r)
    return out
