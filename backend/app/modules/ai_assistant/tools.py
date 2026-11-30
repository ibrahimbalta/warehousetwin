"""Structured tenant-scoped backend tools for the AI Warehouse Assistant.

Security invariants:
- No arbitrary SQL generation or execution by LLM.
- Every query filters strictly by `org_id` derived from authenticated Membership.
- Every tool returns `data_timestamp` (UTC) and flags missing/stale data explicitly.
"""

from datetime import timedelta
from typing import Any

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.modules.inventory.models import InventoryBalance, InventoryMovement, Product
from app.modules.simulation.routing import optimize_warehouse_route
from app.modules.warehouses.models import Bin, Warehouse, Zone


def tool_low_stock(db: Session, org_id: str) -> dict[str, Any]:
    rows = db.execute(
        select(Product, func.coalesce(func.sum(InventoryBalance.quantity_on_hand - InventoryBalance.quantity_reserved), 0.0))
        .outerjoin(InventoryBalance, (InventoryBalance.product_id == Product.id) & (InventoryBalance.organization_id == org_id))
        .where(Product.organization_id == org_id, Product.is_active.is_(True))
        .group_by(Product.id)
    ).all()
    low = []
    for p, avail in rows:
        avail_f = float(avail or 0.0)
        if avail_f <= p.reorder_point or avail_f < p.min_stock:
            low.append(
                {
                    "sku": p.sku,
                    "name": p.name,
                    "available": round(avail_f, 2),
                    "min_stock": p.min_stock,
                    "reorder_point": p.reorder_point,
                    "deficit": round(max(0.0, p.min_stock - avail_f), 2),
                }
            )
    return {"data_timestamp": utc_now().isoformat(), "count": len(low), "items": low[:25]}


def tool_warehouse_utilization(db: Session, org_id: str) -> dict[str, Any]:
    warehouses = db.scalars(select(Warehouse).where(Warehouse.organization_id == org_id)).all()
    items = []
    for wh in warehouses:
        cap = float(db.scalar(select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.warehouse_id == wh.id)) or 0.0)
        qty = float(db.scalar(select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(InventoryBalance.warehouse_id == wh.id)) or 0.0)
        util = round((qty / cap * 100.0) if cap > 0 else 0.0, 2)
        items.append({"warehouse_id": wh.id, "code": wh.code, "name": wh.name, "on_hand": round(qty, 2), "capacity": round(cap, 2), "utilization_pct": util})
    items.sort(key=lambda x: x["utilization_pct"], reverse=True)
    return {"data_timestamp": utc_now().isoformat(), "warehouses": items}


def tool_overloaded_zones(db: Session, org_id: str, threshold_pct: float = 80.0) -> dict[str, Any]:
    zones = db.scalars(select(Zone).where(Zone.organization_id == org_id)).all()
    overloaded = []
    for z in zones:
        cap = float(db.scalar(select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.zone_id == z.id)) or 0.0)
        qty = float(
            db.scalar(
                select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0))
                .join(Bin, Bin.id == InventoryBalance.bin_id)
                .where(Bin.zone_id == z.id)
            )
            or 0.0
        )
        util = round((qty / cap * 100.0) if cap > 0 else 0.0, 1)
        if util >= threshold_pct:
            overloaded.append({"zone_code": z.code, "zone_name": z.name, "warehouse_id": z.warehouse_id, "utilization_pct": util, "on_hand": round(qty, 2), "capacity": round(cap, 2)})
    return {"data_timestamp": utc_now().isoformat(), "threshold_pct": threshold_pct, "overloaded_zones": overloaded}


def tool_slow_moving_products(db: Session, org_id: str, days: int = 30) -> dict[str, Any]:
    cutoff = utc_now() - timedelta(days=days)
    recent_prod_ids = set(
        db.scalars(
            select(InventoryMovement.product_id).where(
                InventoryMovement.organization_id == org_id,
                InventoryMovement.quantity_delta < 0,
                InventoryMovement.created_at >= cutoff,
            )
        ).all()
    )
    rows = db.execute(
        select(Product, func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0))
        .join(InventoryBalance, InventoryBalance.product_id == Product.id)
        .where(Product.organization_id == org_id, InventoryBalance.quantity_on_hand > 0)
        .group_by(Product.id)
    ).all()
    slow = [
        {"sku": p.sku, "name": p.name, "on_hand": round(float(qty), 2)}
        for p, qty in rows
        if p.id not in recent_prod_ids
    ]
    return {"data_timestamp": utc_now().isoformat(), "window_days": days, "count": len(slow), "items": slow[:25]}


def tool_recommend_storage(db: Session, org_id: str, sku: str | None = None, warehouse_id: str | None = None) -> dict[str, Any]:
    stmt = select(Bin).where(Bin.organization_id == org_id, Bin.is_active.is_(True))
    if warehouse_id:
        stmt = stmt.where(Bin.warehouse_id == warehouse_id)
    bins = db.scalars(stmt).all()
    if not bins:
        return {"data_timestamp": utc_now().isoformat(), "missing_data": True, "recommendations": [], "note": "No active bins configured."}

    bal_map = {
        bid: float(qty)
        for bid, qty in db.execute(
            select(InventoryBalance.bin_id, func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0))
            .where(InventoryBalance.organization_id == org_id)
            .group_by(InventoryBalance.bin_id)
        ).all()
    }
    candidates = []
    for b in bins:
        used = bal_map.get(b.id, 0.0)
        free = max(0.0, b.max_capacity_units - used)
        if free > 5.0:
            # Prefer lower shelf levels (z) and bins closer to shipping/receiving (lower y)
            score = free - b.z * 8.0 - b.y * 0.5
            candidates.append({"bin_code": b.code, "bin_id": b.id, "warehouse_id": b.warehouse_id, "free_capacity": round(free, 1), "level_z": b.z, "score": round(score, 2)})
    candidates.sort(key=lambda c: c["score"], reverse=True)
    return {"data_timestamp": utc_now().isoformat(), "sku": sku, "recommendations": candidates[:5]}


def tool_forecast_demand(db: Session, org_id: str) -> dict[str, Any]:
    cutoff = utc_now() - timedelta(days=90)
    movements = db.scalars(
        select(InventoryMovement)
        .where(
            InventoryMovement.organization_id == org_id,
            InventoryMovement.quantity_delta < 0,
            InventoryMovement.created_at >= cutoff,
        )
        .order_by(InventoryMovement.created_at)
    ).all()
    if len(movements) < 3:
        return {
            "data_timestamp": utc_now().isoformat(),
            "insufficient_history": True,
            "message": f"Only {len(movements)} outbound movement(s) recorded in the last 90 days; minimum 3 required for statistical forecasting.",
            "forecasts": [],
        }

    by_prod: dict[str, list[float]] = {}
    for m in movements:
        by_prod.setdefault(m.product_id, []).append(abs(m.quantity_delta))
    prods = {p.id: p for p in db.scalars(select(Product).where(Product.organization_id == org_id)).all()}
    forecasts = []
    for pid, qtys in by_prod.items():
        p = prods.get(pid)
        if not p:
            continue
        arr = np.array(qtys, dtype=float)
        avg_per_event = float(np.mean(arr))
        trend = float(arr[-1] - arr[0]) / max(len(arr), 1)
        projected_30d = round(max(0.0, (avg_per_event + trend * 0.5) * max(len(arr) / 3.0, 1.0)), 1)
        forecasts.append({"sku": p.sku, "name": p.name, "historical_events": len(arr), "expected_next_30d_units": projected_30d})
    forecasts.sort(key=lambda x: x["expected_next_30d_units"], reverse=True)
    return {"data_timestamp": utc_now().isoformat(), "insufficient_history": False, "forecasts": forecasts[:10]}


def tool_detect_anomalies(db: Session, org_id: str) -> dict[str, Any]:
    movements = db.scalars(
        select(InventoryMovement).where(InventoryMovement.organization_id == org_id).order_by(InventoryMovement.created_at.desc()).limit(300)
    ).all()
    if len(movements) < 5:
        return {"data_timestamp": utc_now().isoformat(), "insufficient_history": True, "anomalies": []}
    vals = np.array([abs(m.quantity_delta) for m in movements], dtype=float)
    mean = float(np.mean(vals))
    std = float(np.std(vals)) or 1.0
    prods = {p.id: p for p in db.scalars(select(Product).where(Product.organization_id == org_id)).all()}
    anomalies = []
    for m in movements:
        z_score = abs(abs(m.quantity_delta) - mean) / std
        if z_score >= 2.2:
            p = prods.get(m.product_id)
            anomalies.append(
                {
                    "movement_id": m.id,
                    "sku": p.sku if p else m.product_id,
                    "movement_type": m.movement_type,
                    "quantity_delta": m.quantity_delta,
                    "z_score": round(z_score, 2),
                    "created_at": m.created_at.isoformat(),
                }
            )
    return {"data_timestamp": utc_now().isoformat(), "mean_qty": round(mean, 2), "anomalies": anomalies[:10]}


def tool_shortest_picking_route(db: Session, org_id: str, warehouse_id: str | None = None) -> dict[str, Any]:
    wh = (
        db.scalar(select(Warehouse).where(Warehouse.id == warehouse_id, Warehouse.organization_id == org_id))
        if warehouse_id
        else db.scalar(select(Warehouse).where(Warehouse.organization_id == org_id))
    )
    if not wh:
        return {"data_timestamp": utc_now().isoformat(), "missing_data": True, "message": "No warehouse found."}
    active_bins = db.scalars(
        select(InventoryBalance.bin_id).where(InventoryBalance.warehouse_id == wh.id, InventoryBalance.quantity_on_hand > 0).limit(6)
    ).all()
    res = optimize_warehouse_route(db, org_id=org_id, warehouse=wh, bin_stops=[{"bin_id": b} for b in active_bins], persist=False)
    res["data_timestamp"] = utc_now().isoformat()
    return res
