"""Level 1 - Cut Order Planning with OR-Tools CP-SAT.

A plan is a list of (ratio, plies): ratio[s] garment sets of size s on the marker, cut `plies` times.
Exactness (sum plies*ratio == order) is a hard constraint. Plans are ranked with a fabric model that is
MEASURED on the garment at hand (class Fabric), never assumed:
    length(marker) = slope * area / W + end_loss
"""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from ortools.sat.python import cp_model

# Dimensionless search policy, independent of garment, fabric and units
MARGINAL = 0.01      # stop adding sets once the end loss they can still save is below 1 %, the seed-to-seed noise
FIRST_LAYOUT = 0.02  # a marker is too big when just finding a first layout takes over 2 % of the time budget
SHARE_COST = 0.005   # same, for markers already measured: time split over one more marker costs about 0.5 % of density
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
    def fit(cls, samples, set_length, max_useful):
        """samples: [(length at 100 % fill, nested length, ragged ends in mm)]; set_length: average set at
        100 % fill, mm; max_useful: largest number of sets the order can take."""
        # a few sets can be too few pieces to close a marker at all: the tidiest ends are representative
        end = max(1.0, min(e for _, _, e in samples))
        slope = max(1.0, min((l - e) / i for i, l, e in samples))
        # end loss per set at n sets is end/n: solve end / (n * slope * set_length) = MARGINAL
        hi = max(1, min(max_useful, max(3, round(end / (MARGINAL * slope * set_length)))))
        return cls(slope, end, max(1, round(hi / 4)), hi)


def solve(order, areas, W, fabric, n_markers, max_sets, max_length=None, max_marker_plies=None, forbidden=(), nogoods=(), density=0.92, seconds=1.5, threads=16):
    """Best plan with at most n_markers markers.

    forbidden: main ratios already used by other plans. nogoods: ratios the nesting core could not fit on
    the table; each one also bans every ratio that contains it (component-wise >=).
    density: a ratio is pruned when even at this fill it would be longer than the table.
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
    off_main = []
    for s in S:
        prod = []
        for k in range(n_markers):
            q = m.new_int_var(0, order[s], f"q{k}{s}")
            m.add_multiplication_equality(q, [P[k], R[k][s]])
            prod.append(q)
            if k:
                off_main.append(round(areas[s] / W * fabric.slope * SPLIT_COST * 100) * q)
        m.add(sum(prod) == order[s])
    for f in forbidden:
        diff = []
        for s in S:
            b = m.new_bool_var("")
            m.add(R[0][s] != f[s]).only_enforce_if(b)
            diff.append(b)
        m.add_bool_or(diff)
    marker_cost = MARKER_COST * fabric.slope * sum(o * a for o, a in zip(order, areas)) / W
    m.minimize(round(fabric.end_loss * 100) * sum(P) + round(marker_cost * 100) * sum(used) + sum(off_main))  # 1/100 mm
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


def propose(order, areas, W, fabric, max_sets=None, max_length=None, n_plans=6, nogoods=(), density=0.92, known=(), seconds=1.5, threads=16):
    """Distinct candidate plans of different granularity (sets per marker); nesting decides which one wins.

    Few sets per marker: easy to nest to near-optimality. Many sets: fewer ragged ends, richer mixes.
    known: plans found earlier (kept out of the result). Returns [(name, [(ratio, plies)])].
    """
    lo, hi = fabric.lo, fabric.hi
    caps = {round(lo * (hi / lo) ** (k / (n_plans - 1))) for k in range(n_plans)}
    if max_length:  # more sets than the table can hold are pointless
        caps = {min(c, max(1, int(max_length * W * density / min(areas)))) for c in caps}
    caps = sorted({min(c, max_sets or c) for c in caps}, reverse=True)
    out, seen = [], {plan_key(p) for p in known}
    kw = dict(max_length=max_length, nogoods=nogoods, density=density, seconds=seconds)
    km = sorted({3, 4, 6, max(3, len(order))})

    def add(cap, plan):
        if plan and plan_key(plan) not in seen:
            seen.add(plan_key(plan))
            out.append((f"{'High' if cap == caps[0] else 'Compact' if cap == caps[-1] else 'Balanced'}-{cap}sets", plan))

    def job(cap):
        for k in km:  # tight limits may need more markers
            plan = solve(order, areas, W, fabric, k, cap, threads=max(2, threads // 4), **kw)
            if plan:
                return cap, plan
        return cap, None

    with ThreadPoolExecutor(4) as ex:
        for cap, plan in ex.map(job, caps):
            add(cap, plan)
    for k in range(2 if len(out) >= 3 else 4):  # diversify with other main ratios
        if len(out) >= n_plans or (caps[0] == 1 and out):
            break
        cap = caps[min(len(caps) - 1, 1 + k % len(caps))]
        add(cap, solve(order, areas, W, fabric, km[min(k // 2 + (max_length is not None), len(km) - 1)], cap, forbidden=[p[0][0] for _, p in out], threads=threads, **kw))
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


# ------------------------------------------------------------------ column generation on measured markers
def all_ratios(order, max_sets):
    """Every size ratio with 1..max_sets sets, no more of a size than the order holds."""
    out = []

    def rec(i, left, cur):
        if i == len(order):
            if left < max_sets:
                out.append(tuple(cur))
            return
        for n in range(min(left, order[i]) + 1):
            rec(i + 1, left - n, cur + [n])
    rec(0, max_sets, [])
    return out


def length_model(measured, areas, W, fabric):
    """length(ratio) = end + sum_s a_s * n_s fitted on measured markers, pulled towards the fabric model when data is thin."""
    import numpy as np
    k = len(areas)
    prior = [fabric.end_loss] + [fabric.slope * a / W for a in areas]
    A = [[1.0, *r] for r in measured]
    b = list(measured.values())
    for i, v in enumerate(prior):
        row = [0.0] * (k + 1)
        row[i] = 1.0
        A.append(row)
        b.append(v)
    c = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)[0]
    return lambda r: float(c[0] + sum(x * n for x, n in zip(c[1:], r)))


def duals(order, measured):
    """LP master: fabric value of one more garment of each size at the current markers."""
    from ortools.linear_solver import pywraplp
    lp = pywraplp.Solver.CreateSolver("GLOP")
    p = {r: lp.NumVar(0, lp.infinity(), "") for r in measured}
    rows = [lp.Add(sum(r[s] * x for r, x in p.items()) == o) for s, o in enumerate(order)]
    lp.Minimize(sum(measured[r] * x for r, x in p.items()))
    if lp.Solve() != pywraplp.Solver.OPTIMAL:
        return None
    return [c.dual_value() for c in rows]


def price(order, measured, model, candidates, n):
    """The n unmeasured ratios that promise most fabric per garment area at the current dual prices."""
    pi = duals(order, measured)
    if pi is None:
        return []
    gain = lambda r: 1 - model(r) / max(1e-9, sum(x * k for x, k in zip(pi, r)))
    out = []
    for r in sorted((r for r in candidates if r not in measured), key=gain, reverse=True):
        if all(sum(abs(a - b) for a, b in zip(r, q)) > 1 for q in out):  # neighbours of one ratio would waste the round
            out.append(r)
            if len(out) == n:
                break
    return out


def master(order, measured, fixed_cost, known=(), max_markers=5, seconds=1.0, threads=16):
    """Integer master: exact cutting plan of least measured fabric over the measured markers.

    known: plans already found; each new plan must rest on another main marker."""
    m = cp_model.CpModel()
    P = {r: m.new_int_var(0, min(o // n for o, n in zip(order, r) if n), "") for r in measured}
    U = {r: m.new_bool_var("") for r in measured}
    for r in measured:
        m.add(P[r] >= 1).only_enforce_if(U[r])
        m.add(P[r] == 0).only_enforce_if(~U[r])
    for s, o in enumerate(order):
        m.add(sum(r[s] * P[r] for r in measured) == o)
    m.add(sum(U.values()) <= max(max_markers, len(order)))
    for plan in known:
        if len(measured) > len(known) + len(order):
            m.add(U[plan[0][0]] == 0)
    m.minimize(sum(round(l * 10) * P[r] for r, l in measured.items()) + round(fixed_cost * 10) * sum(U.values()))
    sv = cp_model.CpSolver()
    sv.parameters.max_time_in_seconds, sv.parameters.num_workers = seconds, threads
    if sv.solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    return sorted(((r, sv.value(P[r])) for r in measured if sv.value(P[r])), key=lambda t: -t[1] * sum(t[0]))
