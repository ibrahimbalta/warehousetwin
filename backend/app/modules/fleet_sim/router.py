"""API router for Deterministic Fleet Simulation, Explainable Manager & Scenario Injection."""

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, require
from app.db.session import get_db
from app.modules.fleet_sim.engine import (
    assign_task_explainable,
    get_or_create_sim,
    inject_scenario,
    reset_sim,
    serialize_sim,
    step_simulation,
)
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(prefix="/fleet-sim", tags=["Fleet Simulation (WareTwin Engine)"])


class StepRequest(BaseModel):
    ticks: int = Field(default=5, ge=1, le=50)


class InjectRequest(BaseModel):
    scenario_type: str = Field(pattern="^(robot_fault|aisle_blockage|demand_burst|clear_all)$")


class AssignTaskRequest(BaseModel):
    target_x: float = Field(ge=0)
    target_y: float = Field(ge=0)
    task_label: str = Field(default="Manual-Pick-Task", min_length=2, max_length=120)


@router.get("/{warehouse_id}")
def get_fleet_state(
    warehouse_id: str,
    robot_count: int = Query(default=8, ge=2, le=24),
    seed: int = Query(default=42),
    ctx: TenantContext = Depends(require("simulation:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    sim = get_or_create_sim(ctx.org_id, wh.id, wh.length_m, wh.width_m, robot_count=robot_count, seed=seed)
    return serialize_sim(sim)


@router.post("/{warehouse_id}/step")
def step_fleet(
    warehouse_id: str,
    payload: StepRequest,
    ctx: TenantContext = Depends(require("simulation:run")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    sim = get_or_create_sim(ctx.org_id, wh.id, wh.length_m, wh.width_m)
    return step_simulation(sim, ticks=payload.ticks)


@router.post("/{warehouse_id}/inject")
def inject_fleet_scenario(
    warehouse_id: str,
    payload: InjectRequest,
    ctx: TenantContext = Depends(require("simulation:run")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    sim = get_or_create_sim(ctx.org_id, wh.id, wh.length_m, wh.width_m)
    return inject_scenario(sim, payload.scenario_type)


@router.post("/{warehouse_id}/assign")
def assign_explainable_task(
    warehouse_id: str,
    payload: AssignTaskRequest,
    ctx: TenantContext = Depends(require("simulation:run")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    sim = get_or_create_sim(ctx.org_id, wh.id, wh.length_m, wh.width_m)
    return assign_task_explainable(sim, payload.target_x, payload.target_y, payload.task_label)


@router.post("/{warehouse_id}/reset")
def reset_fleet(
    warehouse_id: str,
    robot_count: int = Query(default=8, ge=2, le=24),
    seed: int = Query(default=42),
    ctx: TenantContext = Depends(require("simulation:run")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    sim = reset_sim(ctx.org_id, wh.id, wh.length_m, wh.width_m, robot_count=robot_count, seed=seed)
    return serialize_sim(sim)
