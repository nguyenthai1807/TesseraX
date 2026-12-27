"""Public interface of the marker-making solver, made to be called from a web backend.

    solve_order(data, ...)                 automatic cutting plan, >= 3 plans ranked by utilization
    solve_fixed_ratio(data, ratio, ...)    one marker with the given sets per size (ratio=None: suggests one)
    repack(data, result, marker_id, locked, ...)   keep locked pieces where they are, nest the others again
    check(data, result, ...)               validate a hand-edited result, list missing pieces
    export(response, folder, name)         write JSON results, report and SVG drawings

`data` is the parsed input JSON or a path. Every call returns a plain dict that can be sent as JSON:
    {"status": "OK" | "INFEASIBLE" | "INVALID_INPUT" | "FAILED", "reasons": [...], "alerts": [...],
     "limits": {...}, "runtime_s": .., "plans": [plan, ...]}      plans[0] is the recommended one
    plan = {"name", "valid", "errors", "markers", "kpis": {the 8 indicators}, "proposed": {the 3 limits},
            "result": {"markers", "placements"}  <- the file for the jury}
Calls are independent of each other (one nesting process per call) and never raise on bad user input.
"""
import json
import math
import os
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cop
from validator import validate
from visualizer import svg

MODES = ("free_180", "per_set_one_way", "all_one_way")
HARD_MAX_SECONDS = 300.0                                # absolute hard wall-clock ceiling requested by jury/rules
VERCEL_MAX_SECONDS = 285.0                              # finish & return JSON cleanly before Vercel's 300s gateway cutoff
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
PRESETS = {"fast": 25, "standard": 45, "quality": 300}  # wall-clock seconds per call
RESERVE = 2.5                                           # seconds kept for validation and export
DIGITS = 6                                       # decimals of exported coordinates, mm


class InputError(ValueError):
    def __init__(self, *reasons):
        super().__init__("; ".join(reasons))
        self.reasons = list(reasons)


class Infeasible(Exception):
    def __init__(self, *reasons):
        super().__init__("; ".join(reasons))
        self.reasons = list(reasons)


class SolverTimeout(Exception):
    def __init__(self, *reasons):
        super().__init__("; ".join(reasons))
        self.reasons = list(reasons)


# ------------------------------------------------------------------ input
def area(v):
    return abs(sum(v[i - 1][0] * v[i][1] - v[i][0] * v[i - 1][1] for i in range(len(v)))) / 2


def place(v, angle, tx, ty):
    s = -1 if angle == 180 else 1
    return [[round(tx + s * x, DIGITS), round(ty + s * y, DIGITS)] for x, y in v]


def pose(template, vertices, tol=0.01):
    """(angle, tx, ty) of a placed piece, None when it is not a pure 0/180 move of the template."""
    if len(template) != len(vertices):
        return None
    for angle, s in ((0, 1), (180, -1)):
        tx, ty = vertices[0][0] - s * template[0][0], vertices[0][1] - s * template[0][1]
        if all(abs(tx + s * a[0] - b[0]) <= tol and abs(ty + s * a[1] - b[1]) <= tol for a, b in zip(template, vertices)):
            return angle, tx, ty
    return None


class Job:
    """Checked input shared by all entry points."""

    def __init__(self, data, mode, max_plies, max_sets, max_length, angle_locks, order=None):
        if not isinstance(data, dict):
            with open(data, encoding="utf-8") as f:
                data = json.load(f)
        bad = []
        if mode not in MODES:
            bad.append(f"unknown orientation mode {mode!r}")
        for n, v, whole in (("max_plies", max_plies, True), ("max_sets", max_sets, True), ("max_length", max_length, False)):
            if v is not None and (isinstance(v, bool) or not isinstance(v, (int, float)) or v <= 0 or (whole and v != int(v))):
                bad.append(f"{n} must be a positive {'integer' if whole else 'number'}")
        if not isinstance(data.get("W"), (int, float)) or data["W"] <= 0:
            bad.append("W must be a positive number")
        self.order_map = {s: n for s, n in (order or data.get("order") or {}).items() if n}
        if not self.order_map:
            bad.append("nothing to cut: the order is empty")
        for s, n in self.order_map.items():
            if isinstance(n, bool) or not isinstance(n, int) or n < 0:
                bad.append(f"quantity of size {s} must be a non-negative integer")
        for p in data.get("pieces", []):
            v = p.get("vertices", [])
            if len(v) < 3 or area(v) <= 0:
                bad.append(f"piece {p.get('size')}/{p.get('id')} has no area")
            if isinstance(p.get("quantity"), bool) or not isinstance(p.get("quantity"), int) or p["quantity"] < 1:
                bad.append(f"piece {p.get('size')}/{p.get('id')}: quantity must be a positive integer")
        self.sizes = list(self.order_map)
        self.pieces = [p for p in data.get("pieces", []) if p.get("size") in self.sizes]
        keys = [(p["size"], p["id"]) for p in self.pieces]
        for k in {k for k in keys if keys.count(k) > 1}:
            bad.append(f"piece {k[0]}/{k[1]} is listed twice")
        for s in self.sizes:
            if not any(p["size"] == s for p in self.pieces):
                bad.append(f"size {s} is ordered but has no pattern pieces")
        self.angle_locks = [dict(a) for a in angle_locks or ()]
        for a in self.angle_locks:
            if a.get("angle") not in (0, 180):
                bad.append(f"angle lock on {a.get('piece_id')}: angle must be 0 or 180")
            if not any(p["id"] == a.get("piece_id") and a.get("size", p["size"]) == p["size"] for p in data.get("pieces", [])):
                bad.append(f"angle lock on unknown piece {a.get('size', '*')}/{a.get('piece_id')}")
        if self.angle_locks and mode != "free_180":
            bad.append("angle locks per piece need orientation mode free_180")
        if bad:
            raise InputError(*bad)
        self.data, self.mode, self.W = data, mode, data["W"]
        self.max_plies, self.max_sets = max_plies and int(max_plies), max_sets and int(max_sets)
        self.max_length = max_length
        self.order = [self.order_map[s] for s in self.sizes]
        self.areas = [sum(area(p["vertices"]) * p["quantity"] for p in self.pieces if p["size"] == s) for s in self.sizes]
        self.pcs = max(sum(p["quantity"] for p in self.pieces if p["size"] == s) for s in self.sizes)
        ids = {s: {p["id"] for p in self.pieces if p["size"] == s} for s in self.sizes}
        every = set().union(*ids.values())
        self.alerts = [f"size {s}: pattern has no piece {', '.join(sorted(every - i))} that other sizes have" for s, i in ids.items() if every - i]

    def limits(self):
        return {"mode": self.mode, "max_plies": self.max_plies, "max_sets": self.max_sets, "max_length": self.max_length}

    def rots(self, piece, set_index, set_angle=None):
        """Allowed angles as the core's bit mask: 1 = 0 deg, 2 = 180 deg."""
        if self.mode == "all_one_way":
            return 1
        if self.mode == "per_set_one_way":
            return 2 if (set_index % 2 == 1 if set_angle is None else set_angle == 180) else 1
        m = 3
        for a in self.angle_locks:
            if a["piece_id"] == piece["id"] and a.get("size", piece["size"]) == piece["size"] and a.get("set_id", set_index + 1) == set_index + 1:
                m &= 2 if a["angle"] == 180 else 1
        return m

    def items(self, ratio):
        """Core items of a marker with `ratio` sets per size: (type, set index, rots)."""
        sets = [z for z, n in zip(self.sizes, ratio) for _ in range(n)]
        return [(i, s, self.rots(p, s)) for s, z in enumerate(sets) for i, p in enumerate(self.pieces) if p["size"] == z for _ in range(p["quantity"])]

    def impossible(self):
        """Proofs that no layout exists (as opposed to a search that found none)."""
        out = []
        for p in self.pieces:
            xs, ys = zip(*p["vertices"])
            pw, ph = max(xs) - min(xs), max(ys) - min(ys)
            if ph > self.W:
                out.append(
                    f"Chi tiết {p['size']}/{p['id']} rộng {ph:.1f} mm vượt quá khổ vải W = {self.W:.1f} mm "
                    f"(piece {p['size']}/{p['id']} is wider than fabric W)"
                )
            if self.max_length and pw > self.max_length:
                out.append(
                    f"Chi tiết {p['size']}/{p['id']} dài {pw:.1f} mm vượt quá chiều dài bàn cắt tối đa {self.max_length:.1f} mm "
                    f"(piece {p['size']}/{p['id']} is longer than max table length)"
                )
        for s, a in zip(self.sizes, self.areas):
            if self.max_length and a > self.max_length * self.W:
                out.append(
                    f"1 bộ cỡ {s} cần tối thiểu {a / self.W:.0f} mm ngay cả khi lấp đầy 100%, lớn hơn bàn cắt {self.max_length:.0f} mm "
                    f"(one set of size {s} needs >= {a / self.W:.0f} mm at 100% fill, table is {self.max_length:.0f} mm)"
                )
        return out


def _diagnose_failure(job, stage, limit_s, elapsed_s, core=None, failed_sizes=(), extra=()):
    """Build actionable Vietnamese + English diagnostic reasons explaining why nesting stopped or could not fit."""
    reasons = list(extra)
    cap_label = min(int(HARD_MAX_SECONDS), max(1, round(limit_s)))
    stderr_txt = core.stderr_tail() if core else ""
    total_sets = sum(job.order)
    total_verts = sum(len(p.get("vertices", ())) for p in job.pieces)

    if stage == "nfp_timeout" or (core and core.nfp_timed_out):
        reasons.insert(
            0,
            f"Đã ngắt đúng giới hạn {cap_label}s (đã chạy {elapsed_s:.1f}s, trần tối đa 300s) ở bước tiền xử lý lưới hình học NFP: "
            f"đơn hàng có {len(job.pieces)} mẫu chi tiết ({total_verts} đỉnh đa giác) vượt quá ngân sách CPU hiện tại.",
        )
    elif stage == "timeout" or (core and core.timed_out):
        reasons.insert(
            0,
            f"Đã ngắt cứng tại {elapsed_s:.1f}s (giới hạn tối đa {cap_label}s / 300s): bộ giải chưa hội tụ được phương án hợp lệ trong thời gian cho phép.",
        )

    if "self_intersecting_piece" in stderr_txt:
        bad_idxs = []
        for line in stderr_txt.splitlines():
            if "self_intersecting_piece" in line:
                parts = line.strip().split()
                if parts and parts[-1].isdigit():
                    idx = int(parts[-1])
                    if 0 <= idx < len(job.pieces):
                        bp = job.pieces[idx]
                        bad_idxs.append(f"{bp['size']}/{bp['id']}")
        if bad_idxs:
            reasons.append(
                f"Phát hiện đa giác rập có cạnh tự cắt nhau (self-intersecting polygon): {', '.join(bad_idxs[:6])}. "
                f"Biên dạng tự cắt khiến kiểm định hình học chính xác từ chối nghiệm."
            )

    if failed_sizes and job.max_length:
        details = []
        for sz in failed_sizes:
            idx = job.sizes.index(sz)
            ideal_mm = job.areas[idx] / job.W
            est_mm = ideal_mm / 0.85
            details.append(f"cỡ {sz} (lý thuyết 100% = {ideal_mm:.0f} mm, thực tế cần ~{est_mm:.0f} mm)")
        reasons.append(
            f"Chiều dài bàn cắt tối đa ({job.max_length:.0f} mm) quá ngắn: không thể xếp vừa dù chỉ 1 bộ cho {', '.join(details)} trên khổ W = {job.W:.0f} mm."
        )
    elif job.max_length:
        max_ideal = max(a / job.W for a in job.areas)
        reasons.append(
            f"Ràng buộc chiều dài bàn cắt ({job.max_length:.0f} mm) kết hợp khổ vải W = {job.W:.0f} mm"
            + (f", tối đa {job.max_sets} bộ/sơ đồ" if job.max_sets else "")
            + (f", tối đa {job.max_plies} lớp/bàn" if job.max_plies else "")
            + f" quá chặt (1 bộ lớn nhất đã chiếm {max_ideal:.0f} mm ở hiệu suất 100%). Hãy tăng chiều dài bàn cắt hoặc để trống để hệ thống tự đề xuất."
        )

    if not reasons:
        reasons.append(
            f"Không tìm được sơ đồ hợp lệ trong {elapsed_s:.1f}s (giới hạn {cap_label}s / tối đa 300s) cho đơn hàng "
            f"{total_sets} bộ ({len(job.pieces)} mẫu chi tiết, ~{job.pcs} mảnh/bộ, chế độ {job.mode}). "
            f"Vui lòng kiểm tra biên dạng đa giác rập hoặc nới rộng các giới hạn bàn cắt / góc xoay."
        )
    return reasons


# ------------------------------------------------------------------ nesting process
class Core:
    """Persistent C++ nesting process: the NFP tables are built once, layouts survive between calls."""

    def __init__(self, job, threads, seed, hard_deadline=None):
        self.job, self.ids, self.is_ready = job, {}, False
        self.timed_out = False
        self.nfp_timed_out = False
        self.hard_deadline = hard_deadline or (time.time() + (VERCEL_MAX_SECONDS if IS_VERCEL else HARD_MAX_SECONDS))
        self.log = tempfile.TemporaryFile("w+")
        exe = os.environ.get("NEST_CORE") or os.path.join(HERE, "core", "nest.exe" if os.name == "nt" else "nest")
        rem_hard = max(3.0, min(HARD_MAX_SECONDS - 1.5, self.hard_deadline - time.time() - 0.8))
        env = {**os.environ, "NEST_HARD_LIMIT_S": f"{rem_hard:.2f}"}
        self.p = subprocess.Popen([exe], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log, text=True, env=env)
        self._watchdog = threading.Timer(rem_hard + 0.8, self._on_watchdog)
        self._watchdog.daemon = True
        self._watchdog.start()
        self._send(f"{job.W} {job.mode} {threads} {seed} 0.78 0.1 {job.max_length or 0} {len(job.pieces)}",
                   *(f"{len(p['vertices'])} " + " ".join(f"{float(x)!r} {float(y)!r}" for x, y in p["vertices"]) for p in job.pieces))

    def _on_watchdog(self):
        self.timed_out = True
        try:
            self.p.kill()
        except Exception:
            pass

    def stderr_tail(self, max_chars=2500):
        try:
            self.log.flush()
            self.log.seek(0)
            return self.log.read()[-max_chars:]
        except Exception:
            return ""

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self._watchdog.cancel()
        try:
            if not self.timed_out and self.p.poll() is None:
                self._send("QUIT")
                self.p.wait(3)
        except Exception:
            try:
                self.p.kill()
            except Exception:
                pass
        for f in (self.p.stdin, self.p.stdout, self.log):
            try:
                f.close()
            except OSError:
                pass  # the core is already gone; its own error is the one worth reporting

    def _send(self, *lines):
        if self.timed_out or time.time() >= self.hard_deadline:
            self.timed_out = True
            raise SolverTimeout("Đã chạm giới hạn thời gian tối đa (<= 300s), hệ thống chủ động ngắt tiến trình xếp rập.")
        try:
            self.p.stdin.write("\n".join(lines) + "\n")
            self.p.stdin.flush()
        except OSError as e:
            if self.timed_out:
                raise SolverTimeout("Đã chạm giới hạn thời gian tối đa (<= 300s), hệ thống chủ động ngắt tiến trình xếp rập.") from e
            raise

    def _line(self):
        l = self.p.stdout.readline()
        if not l:
            rc = self.p.wait()
            if self.timed_out or time.time() >= self.hard_deadline - 0.5:
                self.timed_out = True
                raise SolverTimeout("Đã chạm giới hạn thời gian tối đa (<= 300s), hệ thống chủ động ngắt tiến trình xếp rập.")
            if rc in (-9, 137):
                raise Infeasible(
                    f"Lõi xếp rập C++ vượt giới hạn bộ nhớ RAM của máy chủ (OOM exit {rc}) do số lượng mẫu chi tiết ({len(self.job.pieces)}) hoặc kích thước lưới NFP quá lớn."
                )
            raise RuntimeError(f"nesting core stopped (exit code {rc})")
        return l.split()

    def ready(self):
        """Wait for the NFP tables, so that search time is measured from here."""
        if not self.is_ready:
            tok = self._line()
            if tok == ["TIMEOUT_NFP"]:
                self.nfp_timed_out = True
                self.timed_out = True
                raise SolverTimeout("Quá thời hạn tối đa khi dựng bảng hình học NFP.")
            self.is_ready = tok == ["READY"]

    def add(self, key, items):
        """items: [(type, set index, rots)] or, for a locked piece, [(type, set index, rots, (angle, tx, ty))]."""
        if key not in self.ids:
            self.ids[key] = k = len(self.ids)
            self._send(f"MARK {k} {len(items)}", *(f"{i[0]} {i[1]} {i[2]} " + (f"1 {int(i[3][0] == 180)} {i[3][1]:.9f} {i[3][2]:.9f}" if len(i) > 3 else "0") for i in items))
        return self.ids[key]

    def marker(self, ratio, variant=0):
        """Marker cutting `ratio`; another `variant` is an independent layout of the same ratio."""
        return self.add((ratio, variant), self.job.items(ratio))

    def start_from(self, m, poses):
        """Offer an existing layout; ignored by the core when it is not valid."""
        self.ready()
        self._send(f"INIT {m}", *(f"{int(a == 180)} {x:.9f} {y:.9f}" for a, x, y in poses))
        return float(self._line()[1]) >= 0

    def feasible(self, markers, seconds):
        """{marker: (found, seconds needed)}"""
        self.ready()
        self._send(f"FEAS {seconds:.3f} {len(markers)} " + " ".join(map(str, markers)))
        return {int(k): (float(L) >= 0, float(t)) for k, L, t in (self._line() for _ in markers)}

    def nest(self, markers, seconds):
        """{marker: length or None}"""
        self.ready()
        self._send(f"NEST {seconds:.3f} {len(markers)} " + " ".join(map(str, markers)))
        return {int(k): (float(L) if float(L) >= 0 else None) for k, L in (self._line() for _ in markers)}

    def race(self, plans, seconds):
        self.ready()
        self._send(f"RACE {seconds:.3f} {len(plans)}", *(f"{len(p)} " + " ".join(f"{m} {c}" for m, c in p) for p in plans))
        self._line()

    def placements(self, m):
        self._send(f"GET {m}")
        out = []
        for _ in range(int(self._line()[0])):
            t, s, r, x, y = self._line()
            p = self.job.pieces[int(t)]
            out.append({"set_id": int(s) + 1, "size": p["size"], "piece_id": p["id"], "vertices": place(p["vertices"], 180 if r == "1" else 0, float(x), float(y))})
        return out


# ------------------------------------------------------------------ planning
def measure_fabric(core, job, limit, left=None):
    """Fit the fabric model on quick layouts of 1, 2 and 3 sets of the size that uses most fabric."""
    core.ready()
    rem = (lambda: left()) if left else (lambda: limit)
    total = sum(job.order)
    avg = sum(o * x for o, x in zip(job.order, job.areas)) / total / job.W
    most = min(total, job.max_sets or total)
    if rem() <= 2.0:
        return cop.Fabric(1.0, max(1.0, 3 * cop.MARGINAL * avg), 1, min(3, most))
    k = max(range(len(job.sizes)), key=lambda i: job.order[i] * job.areas[i])
    probes = [tuple(n * (i == k) for i in range(len(job.sizes))) for n in (1, 2, 3)]
    ms = [core.marker(r) for r in probes]
    probe_sec = min(limit * cop.FIRST_LAYOUT, max(0.2, rem() * 0.15))
    first = core.feasible(ms, probe_sec)
    ok = [m for m in ms if first[m][0]]
    nest_sec = min(limit * 0.04, max(0.2, rem() * 0.15))
    got = core.nest(ok, nest_sec) if (ok and rem() > 2.0) else {m: (1.0 if first[m][0] else None) for m in ok}
    a = job.areas[k] / job.W
    samples = []
    for m in ok:
        if got.get(m):
            pls = [p["vertices"] for p in core.placements(m)]
            if pls:
                L_meas = max(x for v in pls for x, _ in v)
                samples.append((a * (ms.index(m) + 1), L_meas, ragged_ends(pls, L_meas, job.W)))
    if not samples:  # nothing measured (very tight table or very little time): keep the smallest useful range
        return cop.Fabric(1.0, max(1.0, 3 * cop.MARGINAL * avg), 1, min(3, most))
    f = cop.Fabric.fit(samples, avg, most, n_sizes=len(job.sizes), pcs_per_set=job.pcs)
    # how large a marker can this machine handle in this time? grow until it gets slow instead of assuming
    # a piece count; every layout on the way is one more sample of the ragged ends
    n = min(3, f.hi)
    while n < f.hi and rem() > 4.0:
        k = min(f.hi, math.ceil(n * 1.6))
        r = cop.order_mix(job.order, k)
        m = core.marker(r)
        step_sec = min(cop.FIRST_LAYOUT * limit, max(0.2, rem() * 0.08))
        if not core.feasible([m], step_sec)[m][0]:
            f.hi = n
            break
        polys = [p["vertices"] for p in core.placements(m)]
        length = max(x for v in polys for x, _ in v)
        samples.append((sum(c * x for c, x in zip(r, job.areas)) / job.W, length, ragged_ends(polys, length, job.W)))
        f, n = cop.Fabric.fit(samples, avg, most, n_sizes=len(job.sizes), pcs_per_set=job.pcs), k
        f.hi = max(f.hi, n)
    return f


def ragged_ends(polys, length, W, lines=200):
    """Average empty length before the first and after the last piece, over lines across the fabric width."""
    lost = 0.0
    for k in range(lines):
        y, lo, hi = (k + 0.5) * W / lines, length, 0.0
        for v in polys:
            for (x1, y1), (x2, y2) in zip(v, v[1:] + v[:1]):
                if (y1 <= y) != (y2 <= y):
                    x = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
                    lo, hi = min(lo, x), max(hi, x)
        lost += min(length, lo + length - hi)
    return lost / lines


def fit_table(core, job, left, propose, singles, plans, failed_sizes=None):
    """COP <-> nesting feedback: probe candidate ratios on the table, ban those that do not fit, plan again.

    Fills `plans` with [(name, plan)] whose markers all have a layout. False: some size does not fit even alone.
    """
    avail = max(0.5, left())
    budget, ok, nogoods = avail * 0.45, {}, []
    end = left() - budget

    def probe(ratios, seconds):
        new = [r for r in dict.fromkeys(ratios) if not ok.get(r)]
        if new and left() > 0.2:
            sec = max(0.15, min(seconds, left() - 0.1))
            got = core.feasible([core.marker(r) for r in new], sec)
            for r in new:
                ok[r] = got[core.marker(r)][0]

    probe(singles, budget * 0.6)  # a table that cannot take one set of every size has no plan at all
    if not all(ok.get(r) for r in singles):
        if left() > 1.2:
            probe(singles, max(0.5, min(left() - 1.0, 15.0)))
        if not all(ok.get(r) for r in singles):
            if failed_sizes is not None:
                failed_sizes.extend(job.sizes[idx] for idx, r in enumerate(singles) if not ok.get(r))
            return False
    for density in (0.92, 0.86, 0.80, 0.74):
        if len(plans) >= 6 or left() <= max(1.0, end):
            break
        cand = propose(nogoods=nogoods, density=density, known=[p for _, p in plans])
        rs = [r for _, p in cand for r, _c in p]
        probe(rs, max(0.3, min(left() - end, budget * 0.3)))
        nogoods += [r for r in dict.fromkeys(rs) if not ok.get(r)]
        plans += [(n, p) for n, p in cand if all(ok.get(r) for r, _c in p)]
    return True


def at_least_three(core, plans, max_plies):
    """COP plans -> jobs [(name, [(ratio, marker, plies)], parts)], padded to three distinct plans.

    When the limits leave fewer than three cutting plans, the same ratios are offered with other table
    splits (more spreads) and, if there are not even plies to split, with an independent second layout.
    """
    jobs = [(n, [(r, core.marker(r), c) for r, c in p], 1) for n, p in plans]
    base = jobs[0]
    top = max(c for _, _, c in base[1])
    parts = len(cop.split_spreads(top, max_plies))
    for extra in (1, 2):
        if len(jobs) < 3 and parts + extra <= top:
            jobs.append((f"{base[0]} / {parts + extra} spreads", base[1], parts + extra))
    v = 1
    while len(jobs) < 3:
        r0, _, c0 = base[1][0]
        jobs.append((f"{base[0]} / layout {v + 1}", [(r0, core.marker(r0, v), c0)] + base[1][1:], 1))
        v += 1
    return jobs


# ------------------------------------------------------------------ results
def describe(job, name, result, elapsed, order=None, locked=()):
    """Validate the result exactly as it will be written (serialized text read back) and compute the KPIs."""
    result = json.loads(json.dumps(result))
    err, st = validate(job.data, result, mode=job.mode, max_plies=job.max_plies, max_sets=job.max_sets, max_length=job.max_length,
                       order=order, angle_locks=job.angle_locks, locked=locked)
    area_of = {z: sum(area(p["vertices"]) * p["quantity"] for p in job.data["pieces"] if p["size"] == z) for z in {p["size"] for p in job.data["pieces"]}}
    markers, fabric_of, cut = [], {}, {}
    for m in result["markers"]:
        k, s = m["marker_id"], st["markers"][m["marker_id"]]
        size_of = {p["set_id"]: p["size"] for p in result["placements"] if p["marker_id"] == k}
        ratio = {z: list(size_of.values()).count(z) for z in dict.fromkeys(list(job.sizes) + list(size_of.values()))}
        whole = sum(n * area_of[z] for z, n in ratio.items())
        for z, n in ratio.items():
            fabric_of[z] = fabric_of.get(z, 0) + s["length"] * s["plies"] * n * area_of[z] / whole / 1000
            cut[z] = cut.get(z, 0) + n * s["plies"]
        markers.append({"marker_id": k, "ratio": ratio, "sets": s["sets"], "plies": s["plies"], "spreads": m["spreads"],
                        "length_m": round(s["length"] / 1000, 4), "util": round(s["util"], 3)})
    units = sum(cut.values())
    return {
        "name": name, "valid": not err, "errors": err[:20], "markers": markers,
        "kpis": {
            "n_markers": len(markers), "n_spreads": sum(len(m["spreads"]) for m in markers),
            "marker_lengths_m": [m["length_m"] for m in markers], "marker_utils": [m["util"] for m in markers],
            "util": round(st["util"], 3), "fabric_m": round(st["fabric_m"], 4), "ideal_m": round(st["ideal_m"], 4),
            "m_per_unit": round(st["fabric_m"] / units, 5) if units else 0,
            "m_per_unit_by_size": {z: round(f / cut[z], 5) for z, f in fabric_of.items() if cut[z]},
            "waste_m": round(st["fabric_m"] - st["ideal_m"], 4), "runtime_min": round(elapsed / 60, 3)},
        "proposed": {"max_plies_per_spread": max(max(m["spreads"]) for m in markers), "max_sets_per_marker": max(m["sets"] for m in markers),
                     "max_table_length_mm": math.ceil(max(s["length"] for s in st["markers"].values()))},
        "clearance_mm": {"pieces": round(min(st["min_gap"], 99), 5), "edges": round(st["min_edge"], 5)},
        "result": result}


def _answer(fn, t0):
    """Run an entry point; user mistakes, timeouts and impossible limits become statuses, not exceptions."""
    out = {"status": "OK", "reasons": [], "alerts": [], "limits": {}, "runtime_s": 0, "plans": []}
    try:
        fn(out)
        out["plans"].sort(key=lambda p: (not p["valid"], -p["kpis"]["util"], p["kpis"]["n_spreads"]))
        if not out["plans"] or not out["plans"][0]["valid"]:
            errs = out["plans"][0]["errors"][:3] if out["plans"] else []
            fallback_reasons = out.get("reasons") or [
                "Không tìm được phương án đạt chuẩn kiểm định hình học 0,01 mm trong thời gian giới hạn (no plan passed strict validation)."
            ]
            out.update(status="FAILED", reasons=list(dict.fromkeys(list(fallback_reasons) + errs)))
    except InputError as e:
        out.update(status="INVALID_INPUT", reasons=e.reasons, plans=[])
    except Infeasible as e:
        out.update(status="INFEASIBLE", reasons=e.reasons, plans=[])
    except SolverTimeout as e:
        out.update(status="TIMEOUT", reasons=e.reasons, plans=[])
    out["runtime_s"] = round(time.time() - t0, 2)
    return out


def _budget(preset, seconds, t0):
    raw = float(seconds or PRESETS[preset])
    max_cap = VERCEL_MAX_SECONDS if IS_VERCEL else HARD_MAX_SECONDS
    limit = max(5.0, min(raw, max_cap))
    hard_deadline = t0 + limit
    return limit, (lambda: limit - (time.time() - t0) - RESERVE), hard_deadline


# ------------------------------------------------------------------ entry points
def solve_order(data, mode="free_180", max_plies=None, max_sets=None, max_length=None, angle_locks=None,
                preset="standard", seconds=None, threads=None, seed=1, started=None):
    """Main task: cutting plans for the whole order. Limits left at None are chosen by the solver."""
    t0 = started or time.time()
    limit, left, hard_deadline = _budget(preset, seconds, t0)
    threads = threads or os.cpu_count() or 2

    def go(out):
        job = Job(data, mode, max_plies, max_sets, max_length, angle_locks)
        out.update(alerts=job.alerts, limits=job.limits())
        why = job.impossible()
        if why:
            raise Infeasible(*why)
        core_ref = None
        failed_sizes = []
        try:
            with Core(job, threads, seed, hard_deadline=hard_deadline) as core:
                core_ref = core
                fabric = measure_fabric(core, job, limit, left=left)
                out["fabric_model"] = {"slope": round(fabric.slope, 4), "end_loss_mm": round(fabric.end_loss, 1), "sets_range": [fabric.lo, fabric.hi]}

                def propose(**kw):
                    cp_dl = time.time() + max(0.3, min(12.0, left() * 0.35))
                    return cop.propose(job.order, job.areas, job.W, fabric, job.max_sets, job.max_length,
                                       seconds=min(1.5, max(0.2, limit * 0.02)), threads=threads, deadline=cp_dl, **kw)
                plans = []
                if job.max_length:
                    singles = [tuple(int(i == k) for i in range(len(job.sizes))) for k in range(len(job.sizes))]
                    if not fit_table(core, job, left, propose, singles, plans, failed_sizes=failed_sizes):
                        raise Infeasible(*_diagnose_failure(job, "fit_table", limit, time.time() - t0, core=core, failed_sizes=failed_sizes))
                    if not plans:
                        plans.append(("Single-size markers", list(zip(singles, job.order))))
                else:
                    plans = propose()
                    if not plans:
                        singles = [tuple(int(i == k) for i in range(len(job.sizes))) for k in range(len(job.sizes))]
                        plans.append(("Single-size markers", list(zip(singles, job.order))))
                jobs = at_least_three(core, plans, job.max_plies)
                rem_race = left()
                if rem_race > 0.25:
                    core.race([[(m, c) for _, m, c in j[1]] for j in jobs], rem_race)
                elif not core.timed_out and time.time() < hard_deadline - 0.8:
                    core.race([[(m, c) for _, m, c in j[1]] for j in jobs], 0.4)
                placed = {m: core.placements(m) for j in jobs for _, m, _c in j[1]}
        except SolverTimeout:
            raise SolverTimeout(*_diagnose_failure(
                job,
                "nfp_timeout" if (core_ref and core_ref.nfp_timed_out) else "timeout",
                limit,
                time.time() - t0,
                core=core_ref,
                failed_sizes=failed_sizes,
            ))
        for pname, plan, parts in jobs:
            if not all(placed.get(m) for _, m, _c in plan):
                continue  # a marker without a layout: this plan does not exist
            big = max(range(len(plan)), key=lambda k: plan[k][2])
            res = {"markers": [], "placements": []}
            for k, (_, m, plies) in enumerate(plan):
                res["markers"].append({"marker_id": k + 1, "spreads": cop.split_spreads(plies, job.max_plies, parts if k == big else 1)})
                res["placements"] += [{"marker_id": k + 1, **p} for p in placed[m]]
            out["plans"].append(describe(job, pname, res, time.time() - t0))
        if not out["plans"]:
            stage = "timeout" if (time.time() - t0 >= limit - RESERVE - 1.0 or (core_ref and core_ref.timed_out)) else "failed"
            reasons = _diagnose_failure(job, stage, limit, time.time() - t0, core=core_ref, failed_sizes=failed_sizes)
            if stage == "timeout":
                raise SolverTimeout(*reasons)
            raise Infeasible(*reasons)
    return _answer(go, t0)


def solve_fixed_ratio(data, ratio=None, plies=1, mode="free_180", max_length=None, max_sets=None, angle_locks=None,
                      preset="standard", seconds=None, threads=None, seed=1):
    """One marker, no cutting plan. ratio = {"S": 1, "M": 2}; None: several ratios close to the order mix
    compete and are returned best first."""
    t0 = time.time()
    limit, left, hard_deadline = _budget(preset, seconds, t0)
    threads = threads or os.cpu_count() or 2

    def go(out):
        job = Job(data, mode, None, max_sets, max_length, angle_locks, order=ratio)
        out.update(alerts=job.alerts, limits=job.limits())
        if isinstance(plies, bool) or not isinstance(plies, int) or plies < 1:
            raise InputError("plies must be a positive integer")
        if ratio and job.max_sets and sum(job.order) > job.max_sets:
            raise InputError(f"Tổ hợp phối cỡ có {sum(job.order)} bộ, vượt giới hạn tối đa {job.max_sets} bộ/sơ đồ (ratio exceeds max_sets={job.max_sets}).")
        why = job.impossible()
        if ratio and job.max_length and sum(n * a for n, a in zip(job.order, job.areas)) > job.max_length * job.W:
            min_mm = sum(n * a for n, a in zip(job.order, job.areas)) / job.W
            why.append(f"Tổ hợp phối cỡ cần tối thiểu {min_mm:.0f} mm ngay cả ở hiệu suất 100%, vượt chiều dài bàn cắt {job.max_length:.0f} mm.")
        if why:
            raise Infeasible(*why)
        core_ref = None
        try:
            with Core(job, threads, seed, hard_deadline=hard_deadline) as core:
                core_ref = core
                ratios = [tuple(job.order)] if ratio else cop.suggest_ratios(job.order, measure_fabric(core, job, limit, left=left), job.max_sets)
                ms = {r: core.marker(r) for r in ratios}
                if job.max_length:
                    got = core.feasible(list(ms.values()), max(0.3, left() * (0.9 if ratio else 0.3)))
                    ms = {r: m for r, m in ms.items() if got[m][0]}
                    if not ms:
                        raise Infeasible(*_diagnose_failure(job, "fit_table", limit, time.time() - t0, core=core))
                if left() > 0.25:
                    core.race([[(m, 1)] for m in ms.values()], left())
                for r, m in ms.items():
                    pl = core.placements(m)
                    if pl:
                        res = {"markers": [{"marker_id": 1, "spreads": [plies]}], "placements": [{"marker_id": 1, **p} for p in pl]}
                        out["plans"].append(describe(job, "Ratio " + "/".join(map(str, r)), res, time.time() - t0, order={z: n * plies for z, n in zip(job.sizes, r)}))
        except SolverTimeout:
            raise SolverTimeout(*_diagnose_failure(job, "timeout", limit, time.time() - t0, core=core_ref))
        if not out["plans"]:
            raise SolverTimeout(*_diagnose_failure(job, "timeout", limit, time.time() - t0, core=core_ref))
    return _answer(go, t0)


def repack(data, result, marker_id, locked, mode="free_180", max_plies=None, max_sets=None, max_length=None, angle_locks=None,
           preset="standard", seconds=None, threads=None, seed=1):
    """Manual editing: nest marker `marker_id` of `result` again around the locked pieces.

    locked: [{"set_id", "size", "piece_id", "vertices"}] (or "angle", "tx", "ty" instead of "vertices"), at the
    position the user chose. Pieces missing from a set are added back. The other markers are left untouched,
    and the answer is never longer than the marker sent in when that one was valid.
    """
    t0 = time.time()
    limit, left, hard_deadline = _budget(preset, seconds, t0)

    def go(out):
        old = [p for p in result.get("placements", []) if p.get("marker_id") == marker_id]
        if not old or not any(m.get("marker_id") == marker_id for m in result.get("markers", [])):
            raise InputError(f"marker {marker_id} does not exist in the result")
        size_of = {}
        for p in old:
            if size_of.setdefault(p["set_id"], p["size"]) != p["size"]:
                raise InputError(f"set {p['set_id']} mixes sizes")
        ratio = {}
        for z in size_of.values():
            ratio[z] = ratio.get(z, 0) + 1
        job = Job(data, mode, max_plies, max_sets, max_length, angle_locks, order=ratio)
        out.update(alerts=job.alerts + missing(data, old), limits=job.limits())
        tpl = {(p["size"], p["id"]): i for i, p in enumerate(job.pieces)}
        bad, fixed, exact = [], {}, []
        for l in locked:
            key = (l.get("size"), l.get("piece_id"))
            tag = f"locked piece {key[0]}/{key[1]} of set {l.get('set_id')}"
            if key not in tpl or size_of.get(l.get("set_id")) != key[0]:
                bad.append(f"{tag}: no such piece on marker {marker_id}")
                continue
            t = job.pieces[tpl[key]]["vertices"]
            ps = pose(t, l["vertices"]) if "vertices" in l else (l["angle"], l["tx"], l["ty"]) if l.get("angle") in (0, 180) else None
            if ps is None:
                bad.append(f"{tag}: only moves and 0/180 degree turns are allowed")
                continue
            v = [list(map(float, q)) for q in l["vertices"]] if "vertices" in l else place(t, *ps)
            fixed.setdefault((l["set_id"], tpl[key]), []).append((ps, v))
            exact.append({"marker_id": marker_id, "set_id": l["set_id"], "size": key[0], "piece_id": key[1], "vertices": v})
            if len(fixed[l["set_id"], tpl[key]]) > job.pieces[tpl[key]]["quantity"]:
                bad.append(f"{tag}: locked more often than a set contains it")
            if mode == "all_one_way" and ps[0] == 180:
                bad.append(f"{tag}: turned by 180 degrees in mode all_one_way")
            if mode == "free_180" and not job.rots(job.pieces[tpl[key]], l["set_id"] - 1) & (2 if ps[0] == 180 else 1):
                bad.append(f"{tag}: contradicts its angle lock")
        # per_set_one_way: a set follows its locked pieces, otherwise it keeps its present direction
        set_angle = {}
        if mode == "per_set_one_way":
            for (sid, _), ls in fixed.items():
                for ps, _v in ls:
                    if set_angle.setdefault(sid, ps[0]) != ps[0]:
                        bad.append(f"set {sid}: locked pieces point in different directions")
        now = {}
        for p in old:
            ps = pose(job.pieces[tpl[p["size"], p["piece_id"]]]["vertices"], p["vertices"]) if (p["size"], p["piece_id"]) in tpl else None
            now.setdefault((p["set_id"], tpl.get((p["size"], p["piece_id"]))), []).append(ps)
            if ps and mode == "per_set_one_way":
                set_angle.setdefault(p["set_id"], ps[0])
        # locked pieces may touch but not overlap each other or leave the fabric
        bad += lock_conflicts(exact, job.W, max_length)
        if bad:
            raise InputError(*dict.fromkeys(bad))
        items, start, order_of = [], [], []
        for sid in size_of:
            for i, p in enumerate(job.pieces):
                if p["size"] != size_of[sid]:
                    continue
                locks, spare = fixed.get((sid, i), []), list(now.get((sid, i), []))
                for ps, _v in locks:  # the copy the user moved is the one closest to the lock
                    if spare:
                        spare.remove(min(spare, key=lambda q: math.dist(q[1:], ps[1:]) if q else math.inf))
                for c in range(p["quantity"]):
                    rots = job.rots(p, sid - 1, set_angle.get(sid, 0))
                    if c < len(locks):
                        items.append((i, sid - 1, rots, locks[c][0]))
                        start.append(locks[c][0])
                        order_of.append(locks[c][1])
                    else:
                        items.append((i, sid - 1, rots))
                        start.append(spare.pop() if spare else None)
                        order_of.append(None)
        why = job.impossible()
        if why:
            raise Infeasible(*why)
        with Core(job, threads or os.cpu_count() or 2, seed, hard_deadline=hard_deadline) as core:
            m = core.add("repack", items)
            known = all(start) and all(rots & (2 if s[0] == 180 else 1) for (_, _, rots, *_k), s in zip(items, start))
            if not (known and core.start_from(m, start)) and not core.feasible([m], max(0.3, left() * 0.9))[m][0]:
                raise Infeasible("Không xếp được các chi tiết còn lại quanh vị trí đã khóa trong thời gian giới hạn (no layout found around locked pieces within time limit).")
            if left() > 0.25:
                core.race([[(m, 1)]], left())
            new = core.placements(m)
        for p, v in zip(new, order_of):
            if v:
                p["vertices"] = v  # locked pieces are returned digit for digit
        res = {"markers": result["markers"], "placements": [p for p in result["placements"] if p["marker_id"] != marker_id] + [{"marker_id": marker_id, **p} for p in new]}
        whole = Job(data, mode, max_plies, max_sets, max_length, angle_locks)
        cut = {}
        plies = {k["marker_id"]: sum(k["spreads"]) for k in res["markers"]}
        for mid, sid, z in {(p["marker_id"], p["set_id"], p["size"]) for p in res["placements"]}:
            cut[z] = cut.get(z, 0) + plies[mid]
        single = cut != whole.order_map  # a single marker or a draft: judge it by what it cuts, and say so
        if single:
            out["alerts"].append(f"the result cuts {cut}, the order is {whole.order_map}")
        out["plans"].append(describe(whole, f"Marker {marker_id} repacked, {len(exact)} locked", res, time.time() - t0, order=cut if single else None, locked=exact))
    return _answer(go, t0)


def lock_conflicts(locked, W, max_length, tol=0.01):
    from shapely.geometry import Polygon
    bad, polys = [], []
    for l in locked:
        xs, ys = zip(*l["vertices"])
        tag = f"{l['size']}/{l['piece_id']} of set {l['set_id']}"
        if min(xs) < -tol or min(ys) < -tol or max(ys) > W + tol:
            bad.append(f"locked piece {tag} lies outside the fabric")
        if max_length and max(xs) > max_length + tol:
            bad.append(f"locked piece {tag} lies beyond the table length")
        g = Polygon(l["vertices"]).buffer(0)
        bad += [f"locked pieces {tag} and {t} overlap" for h, t in polys if g.buffer(-tol / 2).intersection(h.buffer(-tol / 2)).area > 0]
        polys.append((g, tag))
    return bad


def missing(data, placements):
    """Alert texts for incomplete or overfull sets."""
    sets, out = {}, []
    for p in placements:
        s = sets.setdefault((p.get("marker_id", 1), p["set_id"]), {"size": p["size"], "n": {}})
        s["n"][p["piece_id"]] = s["n"].get(p["piece_id"], 0) + 1
    for (m, sid), s in sorted(sets.items()):
        need = {p["id"]: p["quantity"] for p in data["pieces"] if p["size"] == s["size"]}
        lack = [f"{i} ({s['n'].get(i, 0)}/{q})" for i, q in need.items() if s["n"].get(i, 0) < q]
        over = [f"{i} ({n}/{need.get(i, 0)})" for i, n in s["n"].items() if n > need.get(i, 0)]
        if lack:
            out.append(f"marker {m}, set {sid} (size {s['size']}): missing {', '.join(lack)}")
        if over:
            out.append(f"marker {m}, set {sid} (size {s['size']}): too many {', '.join(over)}")
    return out


def check(data, result, mode="free_180", max_plies=None, max_sets=None, max_length=None, angle_locks=None):
    """Validate a result, for instance after manual editing. No nesting."""
    t0 = time.time()

    def go(out):
        job = Job(data, mode, max_plies, max_sets, max_length, angle_locks)
        out.update(alerts=job.alerts + missing(job.data, result.get("placements", [])), limits=job.limits())
        if not result.get("placements") or not result.get("markers"):
            raise InputError("the result has no markers or placements")
        out["plans"].append(describe(job, "Checked result", result, time.time() - t0))
    return _answer(go, t0)


def draw(data, plan):
    """SVG text of every marker of a plan."""
    return svg(data, plan["result"], plan)


def export(response, folder, name, data=None):
    """Write <name>.result.json (jury format), .planN.json, .report.json and, when data is given, .svg."""
    os.makedirs(folder, exist_ok=True)
    path = lambda ext: os.path.join(folder, name + ext)
    for f in os.listdir(folder):  # never leave plans of an earlier run next to a new report
        if f in (name + ".result.json", name + ".svg") or (f.startswith(name + ".plan") and f.endswith(".json")):
            os.remove(os.path.join(folder, f))
    report = {**response, "plans": [{k: v for k, v in p.items() if k != "result"} for p in response["plans"]]}
    for i, p in enumerate(response["plans"], 1):
        report["plans"][i - 1]["file"] = f"{name}.plan{i}.json"
        for f in (path(f".plan{i}.json"),) + ((path(".result.json"),) if i == 1 and p["valid"] else ()):
            with open(f, "w", encoding="utf-8") as h:
                json.dump(p["result"], h)
    with open(path(".report.json"), "w", encoding="utf-8") as h:
        json.dump(report, h, indent=1, ensure_ascii=False)
    if data and response["plans"] and response["plans"][0]["valid"]:
        with open(path(".svg"), "w", encoding="utf-8") as h:
            h.write(draw(data, response["plans"][0]))
    return report
