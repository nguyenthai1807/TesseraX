import csv
import json
import os
import sys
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

app = FastAPI(title="TesseraX Cutting Plan & Nesting API v6.0", version="6.0.0")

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
    return {
        "status": "ok",
        "version": "10.1.0",
        "engine": "TesseraX BE v10.1 (Exact-NFP Sparrow · 86.79%)",
        "solver_exists": os.path.exists(SOLVER_BIN),
        "qualifying_count": len(_load_qualifying_index()),
        "final_report_exists": (
            (OUTPUTS_DIR / "v101final_log.txt").is_file()
            or (OUTPUTS_DIR / "v9_fast_all11_report.json").is_file()
            or (OUTPUTS_DIR / "v6_full_all11_report.json").is_file()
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

    # Upgrade report figures live from BE v10.1 summaries when present
    v101_records = []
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
                    v101_records.append(updated)
                    tot_theo += updated["theo_m"]
                    tot_fab += updated["fabric_m"]
                    continue
            except Exception:
                pass
        v101_records.append(rec)
        tot_theo += float(rec.get("theo_m", 0))
        tot_fab += float(rec.get("fabric_m", 0))

    if v101_records and tot_fab > 0:
        report["version"] = "iter10_1_exact_nfp_sparrow"
        report["records"] = v101_records
        report["global_efficiency_pct"] = round(tot_theo / tot_fab * 100.0, 4)
        report["mean_efficiency_pct"] = round(
            sum(float(r.get("eff", 0)) for r in v101_records) / len(v101_records), 4
        )
        report["valid_count"] = sum(1 for r in v101_records if r.get("valid"))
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
                OUTPUTS_DIR / f"v6_full_{clean}_summary.json",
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
                OUTPUTS_DIR / f"v6_full_{clean}_out.json",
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
        "v6_summary": summary,
        "v6_result_json": result_json,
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


@app.post("/api/plan")
def api_plan(req: PlanRequest):
    return solve_cutting_plan(
        dataset=req.dataset,
        rotation_mode=req.rotation_mode,
        max_plies=req.constraints.max_plies,
        max_sets_per_marker=req.constraints.max_sets_per_marker,
        max_table_length=req.constraints.max_table_length,
        piece_rotations=req.piece_rotations,
        time_limit_sec=req.time_limit_sec,
        solver_bin=SOLVER_BIN,
        stream_output=False,
    )


@app.post("/api/nest-marker")
def api_nest_marker(req: NestMarkerRequest):
    return nest_single_marker(
        dataset=req.dataset,
        ratio=req.ratio,
        rotation_mode=req.rotation_mode,
        max_table_length=req.max_table_length,
        piece_rotations=req.piece_rotations,
        time_limit_sec=req.time_limit_sec,
        solver_bin=SOLVER_BIN,
    )


@app.post("/api/renest-locked")
def api_renest_locked(req: RenestLockedRequest):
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
    return validate_solution(
        dataset=req.dataset,
        result_json=req.result_json,
        rotation_mode=req.rotation_mode,
        max_plies=req.constraints.max_plies,
        max_sets_per_marker=req.constraints.max_sets_per_marker,
        max_table_length=req.constraints.max_table_length,
        piece_rotations=req.piece_rotations,
    )
