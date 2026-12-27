import csv
import importlib.util
import json
import logging
import os
import re
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checker_final import validate_solution
from cutting_plan import nest_single_marker, renest_locked_marker, solve_cutting_plan

ROOT_DIR = Path(__file__).resolve().parents[1]
OUTPUTS_DIR = ROOT_DIR / "outputs"
QUALIFYING_DIR = OUTPUTS_DIR / "000_999"
RESULTS_DIR = ROOT_DIR / "results"
SAMPLES_DIR = ROOT_DIR / "frontend" / "public" / "samples"
DATASET_ALT_DIR = ROOT_DIR.parent / "dataset-FinalHackathon"

CPS_SOLVER_DIR = ROOT_DIR / "cutting-plan-solver" / "solver"
CPS_NEST_BIN = CPS_SOLVER_DIR / "core" / ("nest.exe" if os.name == "nt" else "nest")


log = logging.getLogger("tesserax.api")


def _load_cps_api():
    api_file = CPS_SOLVER_DIR / "api.py"
    if not api_file.is_file():
        return None
    try:
        if str(CPS_SOLVER_DIR) not in sys.path:
            sys.path.insert(0, str(CPS_SOLVER_DIR))
        spec = importlib.util.spec_from_file_location("tesserax_cps_api", str(api_file))
        if spec and spec.loader:
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            return mod
    except Exception:
        log.exception("cutting-plan-solver could not be loaded")
        return None
    return None


_CPS_API = _load_cps_api()
if _CPS_API is None or not CPS_NEST_BIN.is_file():
    log.warning("cutting-plan-solver is NOT active (build %s); requests fall back to the old solver", CPS_NEST_BIN)


def _map_mode_to_cps(rotation_mode: str) -> str:
    m = (rotation_mode or "FREE_180").strip().upper()
    if m in ("ALL_ONE_WAY", "ONE_WAY_ALL"):
        return "all_one_way"
    if m in ("SET_ONE_WAY", "PER_SET_ONE_WAY", "ONE_WAY_PER_SET"):
        return "per_set_one_way"
    return "free_180"


def _angle_locks(piece_rotations, dataset: Dict[str, Any], mode: str) -> List[Dict[str, Any]]:
    """{"S:R1": 0, "R1": 180} -> solver angle locks. Only free_180 has per-piece angles."""
    if not piece_rotations or mode != "free_180":
        return []
    sizes = {str(p.get("size")) for p in dataset.get("pieces", [])}
    out = []
    for key, deg in piece_rotations.items():
        size, _, pid = str(key).partition(":")
        pid = pid.lstrip(":")
        out.append({"piece_id": pid, "size": size, "angle": deg} if pid and size in sizes else {"piece_id": key, "angle": deg})
    return out


def _metrics(plan: Dict[str, Any]) -> Dict[str, Any]:
    k, gap = plan.get("kpis", {}), plan.get("clearance_mm", {})
    return {
        "num_markers": k.get("n_markers", 0), "num_spreads": k.get("n_spreads", 0),
        "marker_lengths_m": k.get("marker_lengths_m", []), "marker_efficiencies_pct": k.get("marker_utils", []),
        "overall_efficiency_pct": k.get("util", 0.0), "total_fabric_m": k.get("fabric_m", 0.0),
        "theoretical_100pct_fabric_m": k.get("ideal_m", 0.0), "avg_consumption_m_per_pc": k.get("m_per_unit", 0.0),
        "size_consumption_m_per_pc": k.get("m_per_unit_by_size", {}), "waste_fabric_m": k.get("waste_m", 0.0),
        "processing_time_min": k.get("runtime_min", 0.0), "min_gap_mm": gap.get("pieces", 0.0),
    }


def _validation(plan: Dict[str, Any]) -> Dict[str, Any]:
    return {"valid": bool(plan.get("valid")), "errors": plan.get("errors", [])}


def _refusal(res: Dict[str, Any]) -> Dict[str, Any]:
    """INFEASIBLE / INVALID_INPUT / FAILED: tell the user why instead of trying another solver."""
    return {"status": res["status"], "engine": CPS_ENGINE, "reasons": res.get("reasons", []), "alerts": res.get("alerts", []),
            "total_elapsed_sec": res.get("runtime_s", 0.0), "best_plan_index": None, "plans": [], "placements": [],
            "validation": {"valid": False, "errors": res.get("reasons", [])}}


CPS_ENGINE = "TesseraX Sparrow-NFP v8 (C++20 + OR-Tools CP-SAT)"
HARD_SOLVE_CAP_SEC = 300.0
VERCEL_SOLVE_CAP_SEC = 285.0
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))


def _clamp_time_budget(requested: Optional[float], default_sec: float) -> float:
    cap = VERCEL_SOLVE_CAP_SEC if IS_VERCEL else HARD_SOLVE_CAP_SEC
    return max(6.0, min(float(requested or default_sec), cap))

app = FastAPI(title="TesseraX Cutting-Plan Solver API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SOLVER_BIN = str(ROOT_DIR / "marker_solver.exe")
_QUALIFYING_CACHE: List[Dict[str, Any]] = []


def _load_qualifying_index() -> List[Dict[str, Any]]:
    global _QUALIFYING_CACHE
    if _QUALIFYING_CACHE:
        return _QUALIFYING_CACHE
    rows: List[Dict[str, Any]] = []
    for csv_path in sorted(RESULTS_DIR.glob("results_*.csv")):
        with csv_path.open("r", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                try:
                    sid = int(r["id"])
                except (KeyError, ValueError):
                    continue
                cluster = (
                    "000-250" if sid <= 250 else
                    "251-500" if sid <= 500 else
                    "501-750" if sid <= 750 else
                    "751-999"
                )
                rows.append({
                    "id": sid,
                    "file": r.get("file") or f"set_{sid:06d}.json",
                    "cluster": cluster,
                    "n": int(r.get("n", 0)),
                    "n_upper": int(r.get("n_upper", 0)),
                    "util": round(float(r.get("util", 0.0)), 2),
                    "min_gap": round(float(r.get("min_gap", 0.0)), 4),
                    "valid": str(r.get("valid", "True")).strip().lower() == "true",
                    "version": r.get("version", ""),
                })
    rows.sort(key=lambda x: x["id"])
    _QUALIFYING_CACHE = rows
    return _QUALIFYING_CACHE


class ConstraintsModel(BaseModel):
    max_plies: Optional[int] = None
    max_sets_per_marker: Optional[int] = None
    max_table_length: Optional[float] = None


class PlanRequest(BaseModel):
    dataset: Dict[str, Any]
    rotation_mode: str = "FREE_180"
    constraints: ConstraintsModel = Field(default_factory=ConstraintsModel)
    piece_rotations: Optional[Dict[str, int]] = None
    time_limit_sec: float = 8.0


class NestMarkerRequest(BaseModel):
    dataset: Dict[str, Any]
    ratio: Optional[Dict[str, int]] = None
    rotation_mode: str = "FREE_180"
    max_table_length: Optional[float] = None
    piece_rotations: Optional[Dict[str, int]] = None
    time_limit_sec: float = 30.0


class RenestLockedRequest(BaseModel):
    dataset: Dict[str, Any]
    ratio: Dict[str, int]
    rotation_mode: str = "FREE_180"
    max_table_length: Optional[float] = None
    locked_placements: List[Dict[str, Any]]
    piece_rotations: Optional[Dict[str, int]] = None
    time_limit_sec: float = 20.0


class ValidateRequest(BaseModel):
    dataset: Dict[str, Any]
    result_json: Dict[str, Any]
    rotation_mode: str = "FREE_180"
    constraints: ConstraintsModel = Field(default_factory=ConstraintsModel)
    piece_rotations: Optional[Dict[str, int]] = None


@app.get("/health")
def health():
    cps_ready = _CPS_API is not None and CPS_NEST_BIN.is_file()
    return {
        "status": "ok",
        "version": "2.0.0",
        "engine": CPS_ENGINE if cps_ready else "TesseraX marker_solver (fallback)",
        "solver_exists": cps_ready or os.path.exists(SOLVER_BIN),
        "cps_ready": cps_ready,
        "qualifying_count": len(_load_qualifying_index()),
        "final_report_exists": (
            (OUTPUTS_DIR / "v101final_log.txt").is_file()
            or (OUTPUTS_DIR / "v9_fast_all11_report.json").is_file()
            or (ROOT_DIR / "cutting-plan-solver" / "BAO_CAO_GIAI_DOAN_2.md").is_file()
        ),
    }


@app.get("/api/final/index")
def api_final_index():
    report_path = OUTPUTS_DIR / "v9_fast_all11_report.json"
    if not report_path.is_file():
        report_path = OUTPUTS_DIR / "v6_full_all11_report.json"
    if not report_path.is_file():
        raise HTTPException(status_code=404, detail="Final report not found")
    with report_path.open("r", encoding="utf-8") as f:
        report = json.load(f)

    # Upgrade report figures live from latest summaries when present
    latest_records = []
    tot_theo = 0.0
    tot_fab = 0.0
    for rec in report.get("records", []):
        fname = rec.get("file", "")
        cid = fname.replace(".json", "")
        s_path = OUTPUTS_DIR / f"v101final_{cid}_summary.json"
        if s_path.is_file():
            try:
                with s_path.open("r", encoding="utf-8") as sf:
                    sdata = json.load(sf)
                plans = sdata.get("plans", [])
                bidx = int(sdata.get("best_plan_index", 0))
                best = plans[bidx] if 0 <= bidx < len(plans) else (plans[0] if plans else None)
                if best and best.get("metrics"):
                    m = best["metrics"]
                    updated = dict(rec)
                    updated["valid"] = bool(best.get("valid", True))
                    updated["eff"] = round(float(m.get("overall_efficiency_pct", rec.get("eff", 0))), 4)
                    updated["plan"] = best.get("plan_id", rec.get("plan", ""))
                    updated["markers"] = int(m.get("num_markers", rec.get("markers", 0)))
                    updated["spreads"] = int(m.get("num_spreads", rec.get("spreads", 0)))
                    updated["fabric_m"] = float(m.get("total_fabric_m", rec.get("fabric_m", 0)))
                    updated["theo_m"] = float(m.get("theoretical_100pct_fabric_m", rec.get("theo_m", 0)))
                    updated["waste_m"] = float(m.get("waste_fabric_m", rec.get("waste_m", 0)))
                    updated["min_gap"] = float(m.get("min_gap_mm", rec.get("min_gap", 0)))
                    updated["time_s"] = float(sdata.get("total_elapsed_sec", rec.get("time_s", 0)))
                    latest_records.append(updated)
                    tot_theo += updated["theo_m"]
                    tot_fab += updated["fabric_m"]
                    continue
            except Exception:
                pass
        latest_records.append(rec)
        tot_theo += float(rec.get("theo_m", 0))
        tot_fab += float(rec.get("fabric_m", 0))

    if latest_records and tot_fab > 0:
        report["version"] = "cutting_plan_solver_phase2"
        report["records"] = latest_records
        report["global_efficiency_pct"] = round(tot_theo / tot_fab * 100.0, 4)
        report["mean_efficiency_pct"] = round(
            sum(float(r.get("eff", 0)) for r in latest_records) / len(latest_records), 4
        )
        report["valid_count"] = sum(1 for r in latest_records if r.get("valid"))
    return report


@app.get("/api/final/{dataset_id}")
def api_final_dataset(dataset_id: str):
    clean = dataset_id.replace(".json", "")
    if "/" in clean or "\\" in clean or ".." in clean:
        raise HTTPException(status_code=400, detail="Invalid dataset id")
    ds_path = None
    for cand in (SAMPLES_DIR / f"{clean}.json", DATASET_ALT_DIR / f"{clean}.json"):
        if cand.is_file():
            ds_path = cand
            break
    if ds_path is None:
        raise HTTPException(status_code=404, detail=f"Dataset {clean} not found")
    with ds_path.open("r", encoding="utf-8") as f:
        dataset = json.load(f)

    summary = None
    result_json = None
    sum_path = next(
        (
            p
            for p in (
                OUTPUTS_DIR / f"v101final_{clean}_summary.json",
                OUTPUTS_DIR / f"v9_fast_{clean}_summary.json",
            )
            if p.is_file()
        ),
        None,
    )
    out_path = next(
        (
            p
            for p in (
                OUTPUTS_DIR / f"v101final_{clean}_out.json",
                OUTPUTS_DIR / f"v9_fast_{clean}_out.json",
            )
            if p.is_file()
        ),
        None,
    )
    if sum_path is not None:
        with sum_path.open("r", encoding="utf-8") as f:
            summary = json.load(f)
    if out_path is not None:
        with out_path.open("r", encoding="utf-8") as f:
            result_json = json.load(f)
    return {
        "id": clean,
        "file": f"{clean}.json",
        "dataset": dataset,
        "summary": summary,
        "result_json": result_json,
    }


@app.get("/api/qualifying/index")
def api_qualifying_index(
    q: str = Query(default="", description="Search id or filename"),
    cluster: str = Query(default="all", description="Cluster filter"),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=60, ge=1, le=1000),
):
    rows = _load_qualifying_index()
    if cluster and cluster != "all":
        rows = [r for r in rows if r["cluster"] == cluster]
    if q.strip():
        needle = q.strip().lower()
        rows = [r for r in rows if needle in str(r["id"]) or needle in r["file"].lower()]
    total = len(rows)
    return {"total": total, "offset": offset, "limit": limit, "items": rows[offset : offset + limit]}


@app.get("/api/qualifying/{sid}")
def api_qualifying_set(sid: int):
    if sid < 0 or sid > 999:
        raise HTTPException(status_code=400, detail="sid must be between 0 and 999")
    sol_path = QUALIFYING_DIR / f"set_{sid:06d}.json"
    if not sol_path.is_file():
        sol_path = QUALIFYING_DIR / f"out_set_{sid:06d}.json"
    if not sol_path.is_file():
        raise HTTPException(status_code=404, detail=f"Qualifying set {sid:06d} not found")
    with sol_path.open("r", encoding="utf-8") as f:
        sol = json.load(f)

    raw_placements = sol.get("placements", [])
    set_ids = sorted({int(p.get("set_id", 1)) for p in raw_placements})
    n_sets = max(1, len(set_ids))
    first_set_id = set_ids[0] if set_ids else 1

    # Extract normalized unique piece definitions from the first set so the file
    # can run directly through the Final Round Cutting Plan, Live Machine Simulator & CAD Viewer
    piece_counts: Dict[str, int] = {}
    piece_verts: Dict[str, List[List[float]]] = {}
    for p in raw_placements:
        if int(p.get("set_id", 1)) != first_set_id:
            continue
        pid = str(p.get("piece_id", "piece"))
        piece_counts[pid] = piece_counts.get(pid, 0) + 1
        if pid not in piece_verts:
            verts = p.get("vertices", [])
            if verts:
                min_x = min(v[0] for v in verts)
                min_y = min(v[1] for v in verts)
                piece_verts[pid] = [[round(v[0] - min_x, 3), round(v[1] - min_y, 3)] for v in verts]

    pieces = [
        {"id": pid, "size": "M", "quantity": qty, "vertices": piece_verts[pid]}
        for pid, qty in piece_counts.items()
        if pid in piece_verts
    ]

    dataset = {
        "W": 1500,
        "order": {"M": n_sets},
        "pieces": pieces,
    }

    # Normalize placements into Final Round schema (marker_id=1, size="M") for instant verified preview
    normalized_placements = [
        {
            "marker_id": 1,
            "set_id": int(p.get("set_id", 1)),
            "size": "M",
            "piece_id": str(p.get("piece_id", "piece")),
            "vertices": p.get("vertices", []),
        }
        for p in raw_placements
    ]

    meta = next((r for r in _load_qualifying_index() if r["id"] == sid), None)
    return {
        "id": sid,
        "file": f"set_{sid:06d}.json",
        "meta": meta,
        "dataset": dataset,
        "verified_output": {
            "markers": [{"marker_id": 1, "spreads": [1]}],
            "placements": normalized_placements,
        },
    }


def _cps_ready() -> bool:
    return _CPS_API is not None and CPS_NEST_BIN.is_file()


_SECURITY_PATTERNS = [
    ("XSS_SCRIPT_TAG", re.compile(r"<\s*script\b|<\s*/\s*script\s*>|<\s*iframe\b|<\s*object\b", re.I)),
    ("XSS_EVENT_HANDLER", re.compile(r"\b(onerror|onload|javascript\s*:|vbscript\s*:|document\.cookie)\b", re.I)),
    ("CMD_INJECTION", re.compile(r"(\$\([^)]+\)|`[^`]+`|\b(os\.system|subprocess|__import__|powershell|cmd\.exe)\b|;\s*(rm|del|curl|wget|bash|sh)\b)", re.I)),
    ("PATH_TRAVERSAL", re.compile(r"(\.\.[\\/]|file:///|169\.254\.169\.254|/etc/passwd)", re.I)),
]
_DANGEROUS_KEYS = {"__proto__", "constructor", "prototype"}


def _scan_payload_security(obj: Any, path: str = "$", depth: int = 0) -> List[str]:
    findings: List[str] = []
    if depth > 18:
        return [f"DOS_NESTING_DEPTH at {path}"]
    if isinstance(obj, str):
        for code, pat in _SECURITY_PATTERNS:
            if pat.search(obj):
                findings.append(f"{code} at {path}")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            ks = str(k)
            if ks in _DANGEROUS_KEYS:
                findings.append(f"PROTOTYPE_POLLUTION ({ks}) at {path}")
            findings.extend(_scan_payload_security(ks, f"{path}[key]", depth + 1))
            findings.extend(_scan_payload_security(v, f"{path}.{ks}", depth + 1))
            if len(findings) >= 8:
                break
    elif isinstance(obj, list):
        for i, item in enumerate(obj):
            if isinstance(item, (int, float)):
                if abs(item) > 1_000_000:
                    findings.append(f"COORD_OVERFLOW at {path}[{i}]")
                    break
            else:
                findings.extend(_scan_payload_security(item, f"{path}[{i}]", depth + 1))
                if len(findings) >= 8:
                    break
    return findings


def _security_refusal(findings: List[str]) -> Dict[str, Any]:
    return {
        "status": "SECURITY_BLOCKED",
        "engine": CPS_ENGINE,
        "reasons": [f"Security Firewall blocked malicious JSON payload: {f}" for f in findings[:6]],
        "alerts": [],
        "total_elapsed_sec": 0.0,
        "best_plan_index": None,
        "plans": [],
        "placements": [],
        "validation": {"valid": False, "errors": findings[:6]},
    }


def _run_plan(req: PlanRequest) -> Dict[str, Any]:
    t0 = time.time()
    sec_findings = _scan_payload_security(req.dataset)
    if sec_findings:
        log.warning("SECURITY_BLOCKED /api/plan: %s", sec_findings)
        return _security_refusal(sec_findings)
    budget = _clamp_time_budget(req.time_limit_sec, 45.0)
    if _cps_ready():
        try:
            mode = _map_mode_to_cps(req.rotation_mode)
            res = _CPS_API.solve_order(
                req.dataset,
                mode=mode,
                max_plies=req.constraints.max_plies,
                max_sets=req.constraints.max_sets_per_marker,
                max_length=req.constraints.max_table_length,
                angle_locks=_angle_locks(req.piece_rotations, req.dataset, mode),
                seconds=budget,
                started=t0,
            )
            if res["status"] != "OK":
                return _refusal(res)
            plans = [{
                "plan_id": f"cps_plan_{i + 1}", "strategy_name": p.get("name", f"Plan {i + 1}"),
                "valid": bool(p.get("valid")), "errors": p.get("errors", []), "kpis": p.get("kpis", {}), "proposed": p.get("proposed", {}),
                "metrics": _metrics(p), "validation": _validation(p), "result_json": p.get("result"),
            } for i, p in enumerate(res["plans"]) if p.get("valid")]
            if not plans:
                return _refusal({
                    "status": "FAILED",
                    "runtime_s": round(time.time() - t0, 2),
                    "reasons": res.get("reasons") or [
                        f"Đã ngắt sau {time.time() - t0:.1f}s (giới hạn tối đa 300s): không có phương án nào vượt qua kiểm định hình học chính xác 0,01 mm."
                    ],
                    "alerts": res.get("alerts", []),
                })
            best = res["plans"][0].get("proposed", {})
            return {
                "status": "OK", "engine": CPS_ENGINE, "total_elapsed_sec": res.get("runtime_s", 0.0), "best_plan_index": 0,
                "proposed_constraints": {"max_plies": best.get("max_plies_per_spread"), "max_sets_per_marker": best.get("max_sets_per_marker"),
                                         "max_table_length": best.get("max_table_length_mm")},
                "reasons": res.get("reasons", []), "alerts": res.get("alerts", []), "plans": plans,
            }
        except Exception as exc:
            elapsed = round(time.time() - t0, 2)
            log.exception("cutting-plan-solver failed on /api/plan after %.2fs", elapsed)
            return _refusal({
                "status": "TIMEOUT" if elapsed >= budget - 2.0 else "FAILED",
                "runtime_s": elapsed,
                "reasons": [
                    f"Đã ngắt tiến trình xếp rập tại {elapsed:.1f}s (trần giới hạn 300s): {exc}"
                ],
                "alerts": [],
            })
    return solve_cutting_plan(
        dataset=req.dataset,
        rotation_mode=req.rotation_mode,
        max_plies=req.constraints.max_plies,
        max_sets_per_marker=req.constraints.max_sets_per_marker,
        max_table_length=req.constraints.max_table_length,
        piece_rotations=req.piece_rotations,
        time_limit_sec=budget,
        solver_bin=SOLVER_BIN,
        stream_output=False,
    )


@app.post("/api/plan")
def api_plan(req: PlanRequest):
    return _run_plan(req)


# Deep optimisation takes minutes: browsers and proxies drop such requests, so it runs as a job that is polled.
_JOBS: Dict[str, Dict[str, Any]] = {}
_JOBS_LOCK = threading.Lock()
_JOB_POOL = ThreadPoolExecutor(max_workers=1)  # one solve at a time keeps every core on it
JOB_TTL_SEC = 3600


@app.post("/api/plan/jobs", status_code=202)
def api_plan_job(req: PlanRequest):
    job_id = uuid.uuid4().hex
    now = time.time()
    with _JOBS_LOCK:
        for k in [k for k, j in _JOBS.items() if j.get("finished") and now - j["finished"] > JOB_TTL_SEC]:
            del _JOBS[k]
        if sum(j["status"] in ("queued", "running") for j in _JOBS.values()) >= 5:
            raise HTTPException(status_code=429, detail="Too many jobs waiting")
        job = _JOBS[job_id] = {"status": "queued", "created": now, "limit_sec": _clamp_time_budget(req.time_limit_sec, 300.0)}

    def work():
        job.update(status="running", started=time.time())
        try:
            job["result"] = _run_plan(req)
            job["status"] = "done"
        except Exception as e:
            log.exception("job %s failed", job_id)
            job.update(status="error", error=type(e).__name__)
        job["finished"] = time.time()
    _JOB_POOL.submit(work)
    return {"job_id": job_id, "status": "queued", "limit_sec": job["limit_sec"]}


@app.get("/api/plan/jobs/{job_id}")
def api_plan_job_status(job_id: str):
    job = _JOBS.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    end = job.get("finished") or time.time()
    out = {"job_id": job_id, "status": job["status"], "limit_sec": job["limit_sec"], "elapsed_sec": round(end - job["started"], 1) if "started" in job else 0.0}
    if job["status"] == "done":
        out["result"] = job["result"]
    if job["status"] == "error":
        out["error"] = job["error"]
    return out


@app.post("/api/nest-marker")
def api_nest_marker(req: NestMarkerRequest):
    t0 = time.time()
    sec_findings = _scan_payload_security(req.dataset)
    if sec_findings:
        log.warning("SECURITY_BLOCKED /api/nest-marker: %s", sec_findings)
        return _security_refusal(sec_findings)
    budget = _clamp_time_budget(req.time_limit_sec, 20.0)
    if _cps_ready():
        try:
            mode = _map_mode_to_cps(req.rotation_mode)
            res = _CPS_API.solve_fixed_ratio(
                req.dataset,
                ratio={z: n for z, n in req.ratio.items() if n} if req.ratio else None,
                mode=mode,
                max_length=req.max_table_length,
                angle_locks=_angle_locks(req.piece_rotations, req.dataset, mode),
                seconds=budget,
            )
            if res["status"] != "OK":
                return _refusal(res)
            best = res["plans"][0]
            m = best["markers"][0]
            return {
                "status": "OK", "engine": CPS_ENGINE, "runtime_s": res.get("runtime_s", 0.0), "ratio_used": m["ratio"],
                "length_mm": round(m["length_m"] * 1000, 3), "length_m": m["length_m"], "efficiency_pct": m["util"],
                "kpis": best["kpis"], "placements": best["result"]["placements"], "result_json": best["result"],
                "validation": _validation(best), "alerts": res.get("alerts", []), "plans": res["plans"],
            }
        except Exception as exc:
            elapsed = round(time.time() - t0, 2)
            log.exception("cutting-plan-solver failed on /api/nest-marker after %.2fs", elapsed)
            return _refusal({
                "status": "TIMEOUT" if elapsed >= budget - 2.0 else "FAILED",
                "runtime_s": elapsed,
                "reasons": [f"Đã ngắt xếp sơ đồ phối cỡ tại {elapsed:.1f}s (giới hạn 300s): {exc}"],
                "alerts": [],
            })
    return nest_single_marker(
        dataset=req.dataset,
        ratio=req.ratio,
        rotation_mode=req.rotation_mode,
        max_table_length=req.max_table_length,
        piece_rotations=req.piece_rotations,
        time_limit_sec=budget,
        solver_bin=SOLVER_BIN,
    )


@app.post("/api/renest-locked")
def api_renest_locked(req: RenestLockedRequest):
    if _cps_ready() and req.locked_placements:
        try:
            mode = _map_mode_to_cps(req.rotation_mode)
            # Build seed marker placements so cps_api.repack knows every set_id/size in the ratio
            seed_placements: List[Dict[str, Any]] = []
            locked_by_set: Dict[int, str] = {}
            for lp in req.locked_placements:
                sid = int(lp.get("set_id", 1))
                sz = str(lp.get("size", "M"))
                locked_by_set[sid] = sz
                seed_placements.append({
                    "marker_id": 1,
                    "set_id": sid,
                    "size": sz,
                    "piece_id": str(lp.get("piece_id", "")),
                    "vertices": lp.get("vertices", []),
                })
            # Ensure every set in req.ratio exists in seed_placements
            counts_by_size: Dict[str, int] = {}
            for sz in locked_by_set.values():
                counts_by_size[sz] = counts_by_size.get(sz, 0) + 1
            next_sid = max(locked_by_set.keys(), default=0) + 1
            first_piece_of_size = {p["size"]: p for p in req.dataset.get("pieces", [])}
            for sz, need in req.ratio.items():
                for _ in range(max(0, int(need) - counts_by_size.get(sz, 0))):
                    fp = first_piece_of_size.get(sz)
                    if fp:
                        seed_placements.append({
                            "marker_id": 1,
                            "set_id": next_sid,
                            "size": sz,
                            "piece_id": fp["id"],
                            "vertices": fp["vertices"],
                        })
                        next_sid += 1
            seed_result = {
                "markers": [{"marker_id": 1, "spreads": [1]}],
                "placements": seed_placements,
            }
            budget = _clamp_time_budget(req.time_limit_sec, 15.0)
            res = _CPS_API.repack(
                req.dataset,
                seed_result,
                marker_id=1,
                locked=req.locked_placements,
                mode=mode,
                max_length=req.max_table_length,
                angle_locks=_angle_locks(req.piece_rotations, req.dataset, mode),
                seconds=budget,
            )
            if res["status"] != "OK":
                return _refusal(res)
            best = res["plans"][0]
            m = best["markers"][0]
            return {
                "status": "OK", "engine": CPS_ENGINE, "length_mm": round(m["length_m"] * 1000, 3), "efficiency_pct": m["util"],
                "placements": best["result"]["placements"], "kpis": best["kpis"], "validation": _validation(best),
            }
        except Exception as exc:
            log.exception("cutting-plan-solver failed on /api/renest-locked")
            return _refusal({
                "status": "FAILED",
                "runtime_s": 0.0,
                "reasons": [f"Không xếp lại được các mảnh quanh chi tiết đã khóa trong giới hạn thời gian: {exc}"],
                "alerts": [],
            })
    return renest_locked_marker(
        dataset=req.dataset,
        ratio=req.ratio,
        locked_placements=req.locked_placements,
        rotation_mode=req.rotation_mode,
        max_table_length=req.max_table_length,
        piece_rotations=req.piece_rotations,
        time_limit_sec=req.time_limit_sec,
        solver_bin=SOLVER_BIN,
    )


@app.post("/api/validate")
def api_validate(req: ValidateRequest):
    if _CPS_API is not None:
        try:
            mode = _map_mode_to_cps(req.rotation_mode)
            res = _CPS_API.check(
                req.dataset,
                req.result_json,
                mode=mode,
                max_plies=req.constraints.max_plies,
                max_sets=req.constraints.max_sets_per_marker,
                max_length=req.constraints.max_table_length,
                angle_locks=_angle_locks(req.piece_rotations, req.dataset, mode),
            )
            plan0 = res["plans"][0] if res.get("plans") else None
            return {
                "valid": bool(plan0 and plan0.get("valid")),
                "status": res.get("status"),
                "errors": (plan0.get("errors", []) if plan0 else []) + res.get("reasons", []),
                "alerts": res.get("alerts", []),
                "missing_pieces": [a for a in res.get("alerts", []) if "missing" in a],
                "metrics": _metrics(plan0) if plan0 else {},
                "kpis": plan0.get("kpis", {}) if plan0 else {},
            }
        except Exception:
            log.exception("cutting-plan-solver failed on /api/validate, using the old checker")
    return validate_solution(
        dataset=req.dataset,
        result_json=req.result_json,
        rotation_mode=req.rotation_mode,
        max_plies=req.constraints.max_plies,
        max_sets_per_marker=req.constraints.max_sets_per_marker,
        max_table_length=req.constraints.max_table_length,
        piece_rotations=req.piece_rotations,
    )
