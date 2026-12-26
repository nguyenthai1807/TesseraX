import os
import sys
from typing import Any, Dict, List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checker_final import validate_solution
from cutting_plan import nest_single_marker, renest_locked_marker, solve_cutting_plan

app = FastAPI(title="IT Hackathon 2026 Cutting Plan & Nesting API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SOLVER_BIN = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "marker_solver.exe")


class ConstraintsModel(BaseModel):
    max_plies: Optional[int] = None
    max_sets_per_marker: Optional[int] = None
    max_table_length: Optional[float] = None


class PlanRequest(BaseModel):
    dataset: Dict[str, Any]
    rotation_mode: str = "FREE_180"
    constraints: ConstraintsModel = Field(default_factory=ConstraintsModel)
    piece_rotations: Optional[Dict[str, int]] = None
    time_limit_sec: float = 300.0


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
    return {"status": "ok", "solver_exists": os.path.exists(SOLVER_BIN)}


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
