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
from app.modules.digital_twin.models import DigitalObject
from app.modules.inventory.models import InventoryBalance, InventoryMovement, Product
from app.modules.operations.models import DowntimeEvent, WorkOrder
from app.modules.orders.models import Order, OrderLine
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


def tool_order_delay_risk(db: Session, org_id: str) -> dict[str, Any]:
    """Identify open outbound orders facing stock shortage or aging >24h."""
    open_orders = db.scalars(
        select(Order).where(
            Order.organization_id == org_id,
            Order.order_type == "outbound",
            Order.status.in_(["open", "new", "pending", "allocated"]),
        )
    ).all()
    if not open_orders:
        return {"data_timestamp": utc_now().isoformat(), "source": "orders+inventory_balances", "at_risk_count": 0, "orders": []}

    avail_by_prod = dict(
        db.execute(
            select(
                InventoryBalance.product_id,
                func.coalesce(func.sum(InventoryBalance.quantity_on_hand - InventoryBalance.quantity_reserved), 0.0),
            )
            .where(InventoryBalance.organization_id == org_id)
            .group_by(InventoryBalance.product_id)
        ).all()
    )
    now = utc_now()
    at_risk = []
    for o in open_orders:
        lines = db.scalars(select(OrderLine).where(OrderLine.order_id == o.id)).all()
        shortage_skus = []
        for ln in lines:
            avail = float(avail_by_prod.get(ln.product_id, 0.0))
            if avail < ln.quantity and o.status != "allocated":
                shortage_skus.append({"product_id": ln.product_id, "needed": ln.quantity, "available": round(avail, 2)})
        age_hours = round((now - o.created_at.replace(tzinfo=now.tzinfo)).total_seconds() / 3600.0, 1) if o.created_at else 0.0
        if shortage_skus or age_hours >= 24.0:
            at_risk.append(
                {
                    "order_number": o.order_number,
                    "status": o.status,
                    "age_hours": age_hours,
                    "shortage_lines": len(shortage_skus),
                    "reason": "Stock shortage" if shortage_skus else f"Unshipped for {age_hours}h",
                }
            )
    return {
        "data_timestamp": now.isoformat(),
        "source": "orders+inventory_balances",
        "at_risk_count": len(at_risk),
        "orders": at_risk[:10],
    }


def tool_inventory_cost_drivers(db: Session, org_id: str, window_days: int = 30) -> dict[str, Any]:
    """Explain top inventory cost drivers from actual on-hand valuation and recent inbound receipts."""
    since = utc_now() - timedelta(days=window_days)
    bal_rows = db.execute(
        select(Product.sku, Product.name, Product.unit_cost, func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0))
        .join(InventoryBalance, InventoryBalance.product_id == Product.id)
        .where(InventoryBalance.organization_id == org_id)
        .group_by(Product.id)
    ).all()
    valued = []
    total_val = 0.0
    for sku, name, cost, qty in bal_rows:
        val = float(qty) * float(cost or 0.0)
        total_val += val
        valued.append({"sku": sku, "name": name, "on_hand": round(float(qty), 2), "value_usd": round(val, 2)})
    valued.sort(key=lambda x: x["value_usd"], reverse=True)

    inbound_val = float(
        db.scalar(
            select(func.coalesce(func.sum(InventoryMovement.quantity_delta * Product.unit_cost), 0.0))
            .join(Product, Product.id == InventoryMovement.product_id)
            .where(
                InventoryMovement.organization_id == org_id,
                InventoryMovement.created_at >= since,
                InventoryMovement.quantity_delta > 0,
            )
        )
        or 0.0
    )
    return {
        "data_timestamp": utc_now().isoformat(),
        "source": "inventory_balances+inventory_movements",
        "window_days": window_days,
        "total_inventory_value_usd": round(total_val, 2),
        "recent_inbound_value_usd": round(inbound_val, 2),
        "top_cost_drivers": valued[:5],
    }


def tool_asset_downtime_oee(db: Session, org_id: str, warehouse_id: str | None = None) -> dict[str, Any]:
    """Identify assets with highest downtime and compute grounded OEE from WorkOrders and DowntimeEvents."""
    dt_stmt = select(DowntimeEvent).where(DowntimeEvent.organization_id == org_id)
    wo_stmt = select(WorkOrder).where(WorkOrder.organization_id == org_id, WorkOrder.status != "cancelled")
    if warehouse_id:
        dt_stmt = dt_stmt.where(DowntimeEvent.warehouse_id == warehouse_id)
        wo_stmt = wo_stmt.where(WorkOrder.warehouse_id == warehouse_id)

    dts = db.scalars(dt_stmt).all()
    wos = db.scalars(wo_stmt).all()
    objs = {o.id: o for o in db.scalars(select(DigitalObject).where(DigitalObject.organization_id == org_id)).all()}

    by_asset: dict[str, float] = {}
    for d in dts:
        label = objs[d.digital_object_id].code if d.digital_object_id and d.digital_object_id in objs else "Unassigned Facility"
        by_asset[label] = by_asset.get(label, 0.0) + d.duration_minutes

    ranked = sorted(
        [{"asset_code": k, "downtime_minutes": round(v, 1)} for k, v in by_asset.items()],
        key=lambda x: x["downtime_minutes"],
        reverse=True,
    )
    total_planned = sum(w.planned_units for w in wos)
    total_completed = sum(w.completed_units for w in wos)
    total_defects = sum(w.defect_units for w in wos)
    total_dt = sum(d.duration_minutes for d in dts)
    oee_pct = None
    if total_planned > 0:
        planned_min = max(480.0, len(wos) * 480.0)
        avail = max(0.0, min(1.0, (planned_min - total_dt) / planned_min))
        perf = max(0.0, min(1.0, total_completed / total_planned))
        qual = max(0.0, min(1.0, (total_completed - total_defects) / total_completed)) if total_completed > 0 else 1.0
        oee_pct = round(avail * perf * qual * 100.0, 1)

    return {
        "data_timestamp": utc_now().isoformat(),
        "source": "work_orders+downtime_events+digital_objects",
        "total_downtime_minutes": round(total_dt, 1),
        "oee_pct": oee_pct,
        "top_downtime_assets": ranked[:5],
    }


def tool_slotting_optimization(db: Session, org_id: str, warehouse_id: str | None = None) -> dict[str, Any]:
    """Identify fast-moving outbound SKUs stored far from staging (high x+y travel distance)."""
    since = utc_now() - timedelta(days=30)
    vel_rows = db.execute(
        select(InventoryMovement.product_id, func.coalesce(func.sum(func.abs(InventoryMovement.quantity_delta)), 0.0))
        .where(
            InventoryMovement.organization_id == org_id,
            InventoryMovement.created_at >= since,
            InventoryMovement.quantity_delta < 0,
        )
        .group_by(InventoryMovement.product_id)
    ).all()
    vel_map = {pid: float(v) for pid, v in vel_rows}

    bal_stmt = (
        select(InventoryBalance, Product, Bin)
        .join(Product, Product.id == InventoryBalance.product_id)
        .join(Bin, Bin.id == InventoryBalance.bin_id)
        .where(InventoryBalance.organization_id == org_id, InventoryBalance.quantity_on_hand > 0)
    )
    if warehouse_id:
        bal_stmt = bal_stmt.where(InventoryBalance.warehouse_id == warehouse_id)

    candidates = []
    for _bal, prod, bn in db.execute(bal_stmt).all():
        vel = vel_map.get(prod.id, 0.0)
        dist = round(float(bn.x) + float(bn.y), 1)
        if vel > 0 and dist > 15.0:
            candidates.append(
                {
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "current_bin": bn.code,
                    "travel_distance_m": dist,
                    "outbound_30d_units": round(vel, 1),
                    "priority_score": round(vel * dist, 1),
                }
            )
    candidates.sort(key=lambda x: x["priority_score"], reverse=True)
    return {
        "data_timestamp": utc_now().isoformat(),
        "source": "inventory_movements+bins",
        "window_days": 30,
        "candidates": candidates[:5],
    }


def tool_overstock_products(db: Session, org_id: str, warehouse_id: str | None = None) -> dict[str, Any]:
    """Identify overstocked SKUs exceeding max_stock or >90 days of supply from live balances."""
    since = utc_now() - timedelta(days=30)
    vel_stmt = (
        select(InventoryMovement.product_id, func.coalesce(func.sum(func.abs(InventoryMovement.quantity_delta)), 0.0))
        .where(
            InventoryMovement.organization_id == org_id,
            InventoryMovement.created_at >= since,
            InventoryMovement.quantity_delta < 0,
        )
        .group_by(InventoryMovement.product_id)
    )
    if warehouse_id:
        vel_stmt = vel_stmt.where(InventoryMovement.warehouse_id == warehouse_id)
    vel_map = {pid: float(v) for pid, v in db.execute(vel_stmt).all()}

    bal_stmt = (
        select(Product, func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0))
        .join(InventoryBalance, InventoryBalance.product_id == Product.id)
        .where(InventoryBalance.organization_id == org_id)
        .group_by(Product.id)
    )
    if warehouse_id:
        bal_stmt = bal_stmt.where(InventoryBalance.warehouse_id == warehouse_id)

    items = []
    total_tied_usd = 0.0
    for prod, qty in db.execute(bal_stmt).all():
        on_hand = float(qty or 0.0)
        if on_hand <= 0:
            continue
        max_s = float(prod.max_stock or 0.0)
        daily_vel = vel_map.get(prod.id, 0.0) / 30.0
        dos = round(on_hand / daily_vel, 1) if daily_vel > 0 else None

        excess = 0.0
        reason = ""
        if max_s > 0 and on_hand > max_s:
            excess = round(on_hand - max_s, 2)
            reason = f"exceeds max_stock ({round(on_hand, 1)} > {round(max_s, 1)})"
        elif dos is not None and dos > 90.0:
            excess = round(on_hand - daily_vel * 90.0, 2)
            reason = f"{dos} days of supply (>90d threshold)"

        if excess > 0:
            tied = round(excess * float(prod.unit_cost or 0.0), 2)
            total_tied_usd += tied
            items.append(
                {
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "on_hand": round(on_hand, 2),
                    "max_stock": round(max_s, 2) if max_s > 0 else None,
                    "excess_units": excess,
                    "days_of_supply": dos,
                    "tied_capital_usd": tied,
                    "reason": reason,
                }
            )
    items.sort(key=lambda x: x["tied_capital_usd"], reverse=True)
    return {
        "data_timestamp": utc_now().isoformat(),
        "source": "inventory_balances+products+inventory_movements",
        "count": len(items),
        "total_tied_capital_usd": round(total_tied_usd, 2),
        "items": items[:8],
    }


def tool_warehouse_bottlenecks(db: Session, org_id: str, warehouse_id: str | None = None) -> dict[str, Any]:
    """Identify live warehouse bottlenecks combining congested zones, open outbound order backlog, and unresolved downtime."""
    bottlenecks: list[dict[str, Any]] = []

    # 1. Congested zones (>= 75%)
    z_res = tool_overloaded_zones(db, org_id, threshold_pct=75.0)
    for z in z_res.get("overloaded_zones", []):
        bottlenecks.append(
            {
                "type": "zone_congestion",
                "severity": "critical" if z["utilization_pct"] >= 90.0 else "warning",
                "target": z["zone_code"],
                "detail": f"Zone {z['zone_code']} at {z['utilization_pct']}% capacity ({z['on_hand']}/{z['capacity']} units)",
            }
        )

    # 2. Open outbound order backlog
    ord_stmt = select(Order).where(
        Order.organization_id == org_id,
        Order.order_type == "outbound",
        Order.status.in_(("draft", "confirmed", "allocated", "picking")),
    )
    if warehouse_id:
        ord_stmt = ord_stmt.where(Order.warehouse_id == warehouse_id)
    open_orders = db.scalars(ord_stmt).all()
    if open_orders:
        bottlenecks.append(
            {
                "type": "fulfillment_backlog",
                "severity": "critical" if len(open_orders) >= 10 else "warning",
                "target": f"{len(open_orders)} open outbound orders",
                "detail": f"{len(open_orders)} outbound orders awaiting pick/pack/ship",
            }
        )

    # 3. Unresolved equipment downtime
    dt_stmt = select(DowntimeEvent).where(
        DowntimeEvent.organization_id == org_id,
        DowntimeEvent.is_resolved.is_(False),
    )
    if warehouse_id:
        dt_stmt = dt_stmt.where(DowntimeEvent.warehouse_id == warehouse_id)
    active_dts = db.scalars(dt_stmt).all()
    if active_dts:
        total_min = round(sum(d.duration_minutes for d in active_dts), 1)
        bottlenecks.append(
            {
                "type": "equipment_downtime",
                "severity": "critical",
                "target": f"{len(active_dts)} active downtime events",
                "detail": f"{len(active_dts)} unresolved asset downtime events ({total_min} min logged)",
            }
        )

    return {
        "data_timestamp": utc_now().isoformat(),
        "source": "zones+orders+downtime_events",
        "bottleneck_count": len(bottlenecks),
        "bottlenecks": bottlenecks,
    }
