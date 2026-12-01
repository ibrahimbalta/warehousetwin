"""API Router for Advanced AI Warehouse Intelligence."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.ai_intelligence.engine import (
    compute_cost_optimization,
    compute_demand_forecasts,
    compute_purchase_recommendations,
    compute_stock_forecasts,
    compute_warehouse_efficiency,
    detect_operational_anomalies,
)
from app.modules.ai_intelligence.slotting_pro import compute_dynamic_slotting_plan
from app.modules.inventory.service import apply_stock_movement
from app.modules.warehouses.models import Bin
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(prefix="/ai-intelligence", tags=["AI Warehouse Intelligence"])


@router.get("/overview")
def get_ai_intelligence_overview(
    warehouse_id: str | None = None,
    lookback_days: int = Query(default=30, ge=7, le=180),
    lead_time_days: int = Query(default=8, ge=1, le=90),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    stock = compute_stock_forecasts(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=lookback_days)
    demand = compute_demand_forecasts(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=max(lookback_days, 60))
    anomalies = detect_operational_anomalies(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=lookback_days)
    purchases = compute_purchase_recommendations(db, ctx.org_id, warehouse_id=warehouse_id, default_lead_time_days=lead_time_days)
    efficiency = compute_warehouse_efficiency(db, ctx.org_id, warehouse_id=warehouse_id)
    cost = compute_cost_optimization(db, ctx.org_id, warehouse_id=warehouse_id)

    critical_stock = [i for i in stock["items"] if i["risk_level"] == "critical"]
    risk_alerts = [
        {"severity": "critical", "title": f"Stockout risk: {i['sku']}", "detail": i["explanation"]}
        for i in critical_stock[:5]
    ] + [
        {"severity": a["severity"], "title": f"Anomaly: {a['sku']}", "detail": a["reason"]}
        for a in anomalies["anomalies"][:5]
    ]

    recommended_actions = [
        {"action": "purchase_review", "sku": r["sku"], "detail": r["reason"], "requires_approval": True}
        for r in purchases["recommendations"][:5]
    ] + [{"action": "slotting_optimization", "sku": None, "detail": s, "requires_approval": True} for s in efficiency["suggestions"]]

    return {
        "analyzed_at": utc_now().isoformat(),
        "data_window": stock["data_window"],
        "executive_summary": {
            "critical_stock_skus": len(critical_stock),
            "anomalies_detected": anomalies["anomaly_count"],
            "purchase_recommendations": purchases["recommendation_count"],
            "warehouse_utilization_pct": efficiency["overall_utilization_pct"],
            "monthly_operating_cost_usd": cost["metrics"]["total_monthly_operating_cost_usd"],
            "demand_forecast_status": demand["status"],
        },
        "stock_forecast": stock,
        "demand_forecast": demand,
        "anomalies": anomalies,
        "purchase_recommendations": purchases,
        "efficiency": efficiency,
        "cost_optimization": cost,
        "risk_alerts": risk_alerts,
        "recommended_actions": recommended_actions,
    }


@router.get("/stock-forecast")
def stock_forecast(
    warehouse_id: str | None = None,
    lookback_days: int = Query(default=30, ge=7, le=180),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    return compute_stock_forecasts(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=lookback_days)


@router.get("/demand-forecast")
def demand_forecast(
    warehouse_id: str | None = None,
    lookback_days: int = Query(default=60, ge=14, le=365),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    return compute_demand_forecasts(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=lookback_days)


@router.get("/anomalies")
def operational_anomalies(
    warehouse_id: str | None = None,
    lookback_days: int = Query(default=30, ge=7, le=180),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    return detect_operational_anomalies(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=lookback_days)


@router.get("/purchase-recommendations")
def purchase_recommendations(
    warehouse_id: str | None = None,
    lead_time_days: int = Query(default=8, ge=1, le=90),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    return compute_purchase_recommendations(db, ctx.org_id, warehouse_id=warehouse_id, default_lead_time_days=lead_time_days)


@router.get("/efficiency")
def warehouse_efficiency(
    warehouse_id: str | None = None,
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    return compute_warehouse_efficiency(db, ctx.org_id, warehouse_id=warehouse_id)


@router.get("/cost-optimization")
def cost_optimization(
    warehouse_id: str | None = None,
    monthly_cost_per_sqm_usd: float = Query(default=12.0, gt=0),
    labor_cost_per_order_usd: float = Query(default=4.5, gt=0),
    annual_holding_rate_pct: float = Query(default=18.0, gt=0, le=100),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    return compute_cost_optimization(
        db,
        ctx.org_id,
        warehouse_id=warehouse_id,
        monthly_cost_per_sqm_usd=monthly_cost_per_sqm_usd,
        labor_cost_per_order_usd=labor_cost_per_order_usd,
        annual_holding_rate_pct=annual_holding_rate_pct,
    )


class SlottingExecuteRequest(BaseModel):
    warehouse_id: str
    product_id: str
    from_bin_id: str
    to_bin_id: str
    quantity: float = Field(gt=0)
    reason: str | None = Field(default=None, max_length=250)


@router.get("/slotting-plan")
def get_dynamic_slotting_plan(
    warehouse_id: str | None = None,
    lookback_days: int = Query(default=30, ge=7, le=180),
    ctx: TenantContext = Depends(require("ai:query")),
    db: Session = Depends(get_db),
):
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    return compute_dynamic_slotting_plan(db, ctx.org_id, warehouse_id=warehouse_id, lookback_days=lookback_days)


@router.post("/slotting-plan/execute", status_code=status.HTTP_201_CREATED)
def execute_slotting_move(
    payload: SlottingExecuteRequest,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    if payload.from_bin_id == payload.to_bin_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Source and target bin must be different")
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    src = db.scalar(select(Bin).where(Bin.id == payload.from_bin_id, Bin.warehouse_id == wh.id, Bin.organization_id == ctx.org_id))
    dst = db.scalar(select(Bin).where(Bin.id == payload.to_bin_id, Bin.warehouse_id == wh.id, Bin.organization_id == ctx.org_id, Bin.is_active.is_(True)))
    if not src or not dst:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Source or target bin not found in this warehouse")

    reason = payload.reason or f"AI Pro Dynamic Reslotting: {src.code} -> {dst.code}"
    mv_out = apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=wh.id,
        product_id=payload.product_id,
        bin_id=src.id,
        movement_type="transfer_out",
        quantity_delta=-payload.quantity,
        reference_type="ai_reslotting",
        reason=reason,
        user_id=ctx.user.id,
    )
    mv_in = apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=wh.id,
        product_id=payload.product_id,
        bin_id=dst.id,
        movement_type="transfer_in",
        quantity_delta=payload.quantity,
        reference_type="ai_reslotting",
        reason=reason,
        user_id=ctx.user.id,
    )
    record_audit(
        db,
        action="ai.reslotting_executed",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse",
        entity_id=wh.id,
        details={
            "product_id": payload.product_id,
            "from_bin": src.code,
            "to_bin": dst.code,
            "quantity": payload.quantity,
        },
    )
    db.commit()
    return {
        "executed": True,
        "warehouse_id": wh.id,
        "from_bin_code": src.code,
        "to_bin_code": dst.code,
        "quantity": payload.quantity,
        "out_movement_id": mv_out.id,
        "in_movement_id": mv_in.id,
    }
