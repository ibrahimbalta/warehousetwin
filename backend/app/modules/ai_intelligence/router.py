"""API Router for Advanced AI Warehouse Intelligence."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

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
