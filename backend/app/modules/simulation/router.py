from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, require
from app.db.session import get_db
from app.modules.billing.models import SimulationScenario
from app.modules.inventory.models import InventoryBalance
from app.modules.orders.models import Order
from app.modules.simulation.routing import optimize_orders_batch, optimize_warehouse_route
from app.modules.warehouses.models import Aisle, Bin, Rack
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(tags=["Simulation & Route Optimization"])


class RouteOptimizeRequest(BaseModel):
    warehouse_id: str
    order_ids: list[str] = Field(default_factory=list)
    bin_ids: list[str] = Field(default_factory=list)
    persist: bool = True


class SimulationCreateRequest(BaseModel):
    warehouse_id: str
    name: str = Field(min_length=2, max_length=200)
    description: str | None = None
    added_racks: int = Field(default=0, ge=0, le=50)
    aisle_width_m: float | None = Field(default=None, ge=1.8, le=8.0)
    order_volume_multiplier: float = Field(default=1.0, ge=0.2, le=5.0)
    storage_strategy: str = Field(default="current", pattern="^(current|abc_velocity|zone_balanced)$")
    extra_capacity_per_bin: float = Field(default=0.0, ge=-50, le=200)


@router.post("/routing/optimize")
def optimize_route(payload: RouteOptimizeRequest, ctx: TenantContext = Depends(require("orders:read")), db: Session = Depends(get_db)):
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    if payload.order_ids:
        return optimize_orders_batch(db, org_id=ctx.org_id, warehouse=wh, order_ids=payload.order_ids)
    stops = [{"bin_id": bid} for bid in payload.bin_ids]
    if not stops:
        # Use top active bins in warehouse so user can test route optimization anytime
        active_bins = db.scalars(
            select(InventoryBalance.bin_id)
            .where(InventoryBalance.warehouse_id == wh.id, InventoryBalance.quantity_on_hand > 0)
            .limit(8)
        ).all()
        stops = [{"bin_id": bid} for bid in active_bins]
    return optimize_warehouse_route(db, org_id=ctx.org_id, warehouse=wh, bin_stops=stops, persist=payload.persist)


@router.get("/simulations")
def list_simulations(warehouse_id: str | None = None, ctx: TenantContext = Depends(require("simulation:read")), db: Session = Depends(get_db)):
    stmt = select(SimulationScenario).where(SimulationScenario.organization_id == ctx.org_id)
    if warehouse_id:
        stmt = stmt.where(SimulationScenario.warehouse_id == warehouse_id)
    rows = db.scalars(stmt.order_by(SimulationScenario.created_at.desc())).all()
    return [
        {
            "id": s.id,
            "warehouse_id": s.warehouse_id,
            "name": s.name,
            "description": s.description,
            "is_simulated": True,
            "parameters": s.parameters,
            "baseline_metrics": s.baseline_metrics,
            "simulated_metrics": s.simulated_metrics,
            "deltas": s.deltas,
            "created_at": s.created_at,
        }
        for s in rows
    ]


@router.post("/simulations", status_code=status.HTTP_201_CREATED)
def run_simulation(payload: SimulationCreateRequest, ctx: TenantContext = Depends(require("simulation:run")), db: Session = Depends(get_db)):
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)

    total_cap = float(db.scalar(select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.warehouse_id == wh.id)) or 0.0)
    total_qty = float(db.scalar(select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(InventoryBalance.warehouse_id == wh.id)) or 0.0)
    bin_count = int(db.scalar(select(func.count(Bin.id)).where(Bin.warehouse_id == wh.id)) or 0)
    rack_count = int(db.scalar(select(func.count(Rack.id)).where(Rack.warehouse_id == wh.id)) or 0)
    aisle_rows = db.scalars(select(Aisle).where(Aisle.warehouse_id == wh.id)).all()
    avg_aisle_width = sum(a.width_m for a in aisle_rows) / len(aisle_rows) if aisle_rows else 3.2
    order_count = int(db.scalar(select(func.count(Order.id)).where(Order.warehouse_id == wh.id)) or 5)

    # Baseline route sample
    sample_bins = db.scalars(select(InventoryBalance.bin_id).where(InventoryBalance.warehouse_id == wh.id, InventoryBalance.quantity_on_hand > 0).limit(6)).all()
    route_res = optimize_warehouse_route(db, org_id=ctx.org_id, warehouse=wh, bin_stops=[{"bin_id": b} for b in sample_bins], persist=False)
    base_dist = route_res["total_distance_m"] or 65.0
    base_util = round((total_qty / total_cap * 100.0) if total_cap > 0 else 0.0, 2)
    base_handling_min = round((base_dist / 45.0 + max(len(sample_bins), 4) * 0.45) * max(order_count / 4.0, 1.0), 2)
    base_congestion = round(min(100.0, (order_count * 4.5) / max(avg_aisle_width, 1.5)), 1)

    # Simulated changes
    bins_per_rack = round(bin_count / max(rack_count, 1), 2) or 8.0
    avg_bin_cap = round(total_cap / max(bin_count, 1), 2) or 120.0
    sim_cap = round(max(1.0, total_cap + payload.added_racks * bins_per_rack * avg_bin_cap + bin_count * payload.extra_capacity_per_bin), 2)
    sim_qty = round(total_qty * (1.0 + (payload.order_volume_multiplier - 1.0) * 0.35), 2)
    sim_util = round(min(150.0, (sim_qty / sim_cap * 100.0) if sim_cap > 0 else 0.0), 2)

    strategy_factor = 0.82 if payload.storage_strategy == "abc_velocity" else 0.91 if payload.storage_strategy == "zone_balanced" else 1.0
    new_aisle_w = payload.aisle_width_m or avg_aisle_width
    aisle_factor = 1.0 + (new_aisle_w - avg_aisle_width) * 0.04
    rack_factor = 1.0 + payload.added_racks * 0.012
    sim_dist = round(base_dist * strategy_factor * aisle_factor * rack_factor, 2)
    sim_handling_min = round((sim_dist / 45.0 + max(len(sample_bins), 4) * 0.45) * max(order_count / 4.0, 1.0) * payload.order_volume_multiplier, 2)
    sim_congestion = round(min(100.0, (order_count * payload.order_volume_multiplier * 4.5) / max(new_aisle_w, 1.5) * (0.85 if payload.storage_strategy == "zone_balanced" else 1.0)), 1)

    baseline = {
        "total_capacity_units": round(total_cap, 2),
        "available_capacity_units": round(max(0.0, total_cap - total_qty), 2),
        "storage_utilization_pct": base_util,
        "estimated_picking_distance_m": base_dist,
        "estimated_handling_time_min": base_handling_min,
        "congestion_risk_score": base_congestion,
    }
    simulated = {
        "total_capacity_units": sim_cap,
        "available_capacity_units": round(max(0.0, sim_cap - sim_qty), 2),
        "storage_utilization_pct": sim_util,
        "estimated_picking_distance_m": sim_dist,
        "estimated_handling_time_min": sim_handling_min,
        "congestion_risk_score": sim_congestion,
    }
    deltas = {
        "capacity_delta_units": round(sim_cap - total_cap, 2),
        "utilization_delta_pct": round(sim_util - base_util, 2),
        "picking_distance_delta_m": round(sim_dist - base_dist, 2),
        "handling_time_delta_min": round(sim_handling_min - base_handling_min, 2),
        "congestion_delta": round(sim_congestion - base_congestion, 1),
    }

    scenario = SimulationScenario(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        name=payload.name,
        description=payload.description,
        created_by=ctx.user.id,
        is_simulated=True,
        parameters=payload.model_dump(),
        baseline_metrics=baseline,
        simulated_metrics=simulated,
        deltas=deltas,
    )
    db.add(scenario)
    db.commit()
    return {
        "id": scenario.id,
        "name": scenario.name,
        "is_simulated": True,
        "label": "SIMULATED SCENARIO — NOT LIVE OPERATIONAL DATA",
        "baseline_metrics": baseline,
        "simulated_metrics": simulated,
        "deltas": deltas,
    }


class MultiSeedRequest(BaseModel):
    warehouse_id: str
    robot_count: int = Field(default=8, ge=2, le=24)
    ticks: int = Field(default=25, ge=5, le=100)
    seeds: list[int] = Field(default_factory=lambda: [11, 22, 33, 44, 55], min_length=2, max_length=5)
    inject_scenario: str | None = Field(default=None, pattern="^(robot_fault|aisle_blockage|demand_burst)$")


@router.post("/simulations/multi-seed")
def run_multi_seed_what_if(
    payload: MultiSeedRequest,
    ctx: TenantContext = Depends(require("simulation:run")),
    db: Session = Depends(get_db),
):
    """WareTwin-inspired multi-seed What-If: compare baseline vs injected scenario across N seeds (min/median/max)."""
    import statistics

    from app.modules.fleet_sim.engine import FleetSimulationState, SimRobot, inject_scenario, step_simulation

    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)

    def _run_once(seed: int, scenario: str | None) -> dict:
        import random

        rng = random.Random(seed)
        robots = [
            SimRobot(
                id=f"AMR-{i + 1:02d}",
                name=f"AMR #{i + 1:02d}",
                x=round(2.0 + (i % 4) * max(3.0, (wh.length_m - 6.0) / 4.0), 1),
                y=round(2.5 + (i // 4) * max(3.0, (wh.width_m - 6.0) / 3.0), 1),
                battery_pct=round(rng.uniform(75.0, 99.0), 1),
            )
            for i in range(payload.robot_count)
        ]
        sim = FleetSimulationState(warehouse_id=wh.id, length_m=wh.length_m, width_m=wh.width_m, seed=seed, robots=robots)
        if scenario:
            inject_scenario(sim, scenario)
        res = step_simulation(sim, ticks=payload.ticks)
        return res["kpis"]

    base_runs = [_run_once(s, None) for s in payload.seeds]
    scen_runs = [_run_once(s, payload.inject_scenario) for s in payload.seeds] if payload.inject_scenario else base_runs

    def _summarize(runs: list[dict], key: str) -> dict:
        vals = [float(r[key]) for r in runs]
        return {"min": round(min(vals), 2), "median": round(statistics.median(vals), 2), "max": round(max(vals), 2)}

    return {
        "warehouse_id": wh.id,
        "is_simulated": True,
        "label": "MULTI-SEED WHAT-IF SIMULATION — INTERNAL MODEL VARIABILITY",
        "seeds": payload.seeds,
        "ticks": payload.ticks,
        "injected_scenario": payload.inject_scenario,
        "baseline_range": {
            "completed_tasks": _summarize(base_runs, "completed_tasks"),
            "avg_battery_pct": _summarize(base_runs, "avg_battery_pct"),
        },
        "scenario_range": {
            "completed_tasks": _summarize(scen_runs, "completed_tasks"),
            "avg_battery_pct": _summarize(scen_runs, "avg_battery_pct"),
            "faulted_robots": _summarize(scen_runs, "faulted_robots"),
        },
    }
