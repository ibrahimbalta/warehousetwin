"""Advanced AI Warehouse Intelligence Engine.

Provides explainable, data-grounded analytics and decision support:
1. Stock Consumption & Stockout Forecasting (with confidence & data sufficiency checks)
2. Demand Forecasting with holdout Backtesting (MAPE / MAE)
3. Operational Anomaly Detection (Z-score + rule-based)
4. Smart Purchase Recommendations (human-approval required, never auto-executes)
5. Warehouse Efficiency Intelligence (rack utilization, hot/cold racks, aisle density)
6. Warehouse Cost Optimization (with explicit assumptions when unit rates are not configured)
"""

from __future__ import annotations

import math
import statistics
from collections import defaultdict
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.modules.inventory.models import InventoryBalance, InventoryMovement, Product
from app.modules.orders.models import Order, OrderLine
from app.modules.warehouses.models import Bin, Rack, Shelf, Warehouse


def _window_bounds(days: int) -> tuple[Any, str, str]:
    now = utc_now()
    since = now - timedelta(days=days)
    return since, since.date().isoformat(), now.date().isoformat()


def compute_stock_forecasts(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
    lookback_days: int = 30,
) -> dict[str, Any]:
    since, start_str, end_str = _window_bounds(lookback_days)
    products = db.scalars(select(Product).where(Product.organization_id == org_id, Product.is_active.is_(True))).all()

    bal_stmt = select(
        InventoryBalance.product_id,
        func.coalesce(func.sum(InventoryBalance.quantity_on_hand - InventoryBalance.quantity_reserved), 0.0),
    ).where(InventoryBalance.organization_id == org_id)
    if warehouse_id:
        bal_stmt = bal_stmt.where(InventoryBalance.warehouse_id == warehouse_id)
    avail_map = {pid: float(qty) for pid, qty in db.execute(bal_stmt.group_by(InventoryBalance.product_id)).all()}

    mv_stmt = select(InventoryMovement).where(
        InventoryMovement.organization_id == org_id,
        InventoryMovement.created_at >= since,
        InventoryMovement.quantity_delta < 0,
    )
    if warehouse_id:
        mv_stmt = mv_stmt.where(InventoryMovement.warehouse_id == warehouse_id)
    out_mvs = db.scalars(mv_stmt).all()

    daily_out: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for m in out_mvs:
        daily_out[m.product_id][m.created_at.strftime("%Y-%m-%d")] += abs(m.quantity_delta)

    items: list[dict[str, Any]] = []
    now = utc_now()
    for p in products:
        avail = round(avail_map.get(p.id, 0.0), 2)
        day_series = list(daily_out[p.id].values())
        total_out = sum(day_series)
        active_days = len(day_series)

        if active_days == 0:
            items.append(
                {
                    "product_id": p.id,
                    "sku": p.sku,
                    "product_name": p.name,
                    "available_stock": avail,
                    "min_stock": p.min_stock,
                    "daily_consumption_rate": 0.0,
                    "weekly_forecast": 0.0,
                    "monthly_forecast": 0.0,
                    "estimated_days_to_stockout": None,
                    "estimated_stockout_date": None,
                    "confidence_level": "insufficient_data",
                    "confidence_interval_daily": None,
                    "risk_level": "critical" if avail < p.min_stock else "low",
                    "explanation": f"No outbound consumption recorded in the last {lookback_days} days ({start_str} to {end_str}).",
                }
            )
            continue

        avg_daily = total_out / lookback_days
        std_daily = statistics.pstdev(day_series) if len(day_series) > 1 else avg_daily * 0.25
        margin = round(1.96 * std_daily / math.sqrt(max(active_days, 1)), 2)
        days_left = round(avail / avg_daily, 1) if avg_daily > 0 else None
        stockout_date = (now + timedelta(days=days_left)).date().isoformat() if days_left is not None else None
        confidence = "high" if active_days >= 10 else "medium" if active_days >= 3 else "low"
        risk = (
            "critical"
            if (days_left is not None and days_left <= 14) or avail < p.min_stock
            else "warning"
            if (days_left is not None and days_left <= 30)
            else "normal"
        )
        items.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "product_name": p.name,
                "available_stock": avail,
                "min_stock": p.min_stock,
                "daily_consumption_rate": round(avg_daily, 2),
                "weekly_forecast": round(avg_daily * 7, 1),
                "monthly_forecast": round(avg_daily * 30, 1),
                "estimated_days_to_stockout": days_left,
                "estimated_stockout_date": stockout_date,
                "confidence_level": confidence,
                "confidence_interval_daily": [round(max(0.0, avg_daily - margin), 2), round(avg_daily + margin, 2)],
                "risk_level": risk,
                "explanation": (
                    f"{p.sku} consumes ~{avg_daily:.2f} {p.unit}/day across {active_days} active day(s) "
                    f"({start_str}..{end_str}); stockout estimated in {days_left} days."
                    if days_left is not None
                    else f"{p.sku} has negligible consumption."
                ),
            }
        )

    items.sort(key=lambda x: (x["estimated_days_to_stockout"] is None, x["estimated_days_to_stockout"] or 99999))
    return {
        "analyzed_at": now.isoformat(),
        "data_window": {"start": start_str, "end": end_str, "days": lookback_days},
        "data_type": "forecast",
        "items": items,
    }


def compute_demand_forecasts(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
    lookback_days: int = 60,
) -> dict[str, Any]:
    since, start_str, end_str = _window_bounds(lookback_days)
    now = utc_now()

    ord_stmt = select(Order).where(
        Order.organization_id == org_id,
        Order.order_type == "outbound",
        Order.created_at >= since,
    )
    if warehouse_id:
        ord_stmt = ord_stmt.where(Order.warehouse_id == warehouse_id)
    orders = db.scalars(ord_stmt).all()

    daily_orders: dict[str, int] = defaultdict(int)
    for o in orders:
        daily_orders[o.created_at.strftime("%Y-%m-%d")] += 1

    sorted_days = sorted(daily_orders.keys())
    if len(sorted_days) < 4:
        return {
            "analyzed_at": now.isoformat(),
            "data_window": {"start": start_str, "end": end_str, "days": lookback_days},
            "status": "insufficient_data",
            "message": f"Need at least 4 distinct outbound order days for reliable demand forecasting & backtesting (found {len(sorted_days)}).",
            "actual_outbound_orders": len(orders),
            "next_week_forecast_orders": None,
            "next_month_forecast_orders": None,
            "backtest": None,
            "daily_actuals": [{"date": d, "orders": daily_orders[d]} for d in sorted_days],
        }

    counts = [daily_orders[d] for d in sorted_days]
    split = max(2, int(len(counts) * 0.75))
    train, holdout = counts[:split], counts[split:]
    pred_rate = sum(train) / len(train)
    mae = round(sum(abs(a - pred_rate) for a in holdout) / len(holdout), 2)
    mape = round(sum(abs(a - pred_rate) / max(a, 1) for a in holdout) / len(holdout) * 100.0, 1)

    overall_rate = sum(counts) / len(counts)
    return {
        "analyzed_at": now.isoformat(),
        "data_window": {"start": start_str, "end": end_str, "days": lookback_days},
        "status": "ready",
        "actual_outbound_orders": len(orders),
        "next_week_forecast_orders": round(overall_rate * 7, 1),
        "next_month_forecast_orders": round(overall_rate * 30, 1),
        "confidence_level": "high" if len(sorted_days) >= 21 else "medium",
        "backtest": {
            "train_days": len(train),
            "holdout_days": len(holdout),
            "mae_orders_per_day": mae,
            "mape_pct": mape,
        },
        "daily_actuals": [{"date": d, "orders": daily_orders[d]} for d in sorted_days],
    }


def detect_operational_anomalies(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
    lookback_days: int = 30,
) -> dict[str, Any]:
    since, start_str, end_str = _window_bounds(lookback_days)
    now = utc_now()

    mv_stmt = (
        select(InventoryMovement, Product)
        .join(Product, Product.id == InventoryMovement.product_id)
        .where(InventoryMovement.organization_id == org_id, InventoryMovement.created_at >= since)
    )
    if warehouse_id:
        mv_stmt = mv_stmt.where(InventoryMovement.warehouse_id == warehouse_id)
    rows = db.execute(mv_stmt.order_by(InventoryMovement.created_at.desc())).all()

    anomalies: list[dict[str, Any]] = []
    abs_deltas = [abs(m.quantity_delta) for m, _ in rows if m.quantity_delta != 0]
    mean_d = statistics.mean(abs_deltas) if abs_deltas else 0.0
    std_d = statistics.pstdev(abs_deltas) if len(abs_deltas) > 1 else 0.0

    for m, p in rows:
        mag = abs(m.quantity_delta)
        if std_d > 0 and mag > mean_d + 2.5 * std_d:
            z = round((mag - mean_d) / std_d, 2)
            anomalies.append(
                {
                    "id": m.id,
                    "type": "abnormal_stock_movement",
                    "severity": "critical" if z >= 3.5 else "warning",
                    "sku": p.sku,
                    "product_name": p.name,
                    "value": m.quantity_delta,
                    "reason": f"Movement magnitude {mag:.1f} is {z}σ above 30d mean ({mean_d:.1f}).",
                    "recorded_at": m.created_at.isoformat(),
                }
            )
        elif m.movement_type == "adjustment" and mag >= max(50.0, p.min_stock * 2):
            anomalies.append(
                {
                    "id": m.id,
                    "type": "large_manual_adjustment",
                    "severity": "warning",
                    "sku": p.sku,
                    "product_name": p.name,
                    "value": m.quantity_delta,
                    "reason": f"Large manual stock adjustment ({m.quantity_delta:+.1f} {p.unit}) requires supervisor review.",
                    "recorded_at": m.created_at.isoformat(),
                }
            )

    return {
        "analyzed_at": now.isoformat(),
        "data_window": {"start": start_str, "end": end_str, "days": lookback_days},
        "total_movements_scanned": len(rows),
        "anomaly_count": len(anomalies),
        "anomalies": anomalies[:25],
    }


def compute_purchase_recommendations(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
    default_lead_time_days: int = 8,
) -> dict[str, Any]:
    forecast = compute_stock_forecasts(db, org_id, warehouse_id=warehouse_id, lookback_days=30)

    # Open inbound quantities per product
    inb_stmt = (
        select(OrderLine.product_id, func.coalesce(func.sum(OrderLine.quantity - OrderLine.quantity_received), 0.0))
        .join(Order, Order.id == OrderLine.order_id)
        .where(
            Order.organization_id == org_id,
            Order.order_type == "inbound",
            Order.status.notin_(["received", "cancelled"]),
        )
    )
    if warehouse_id:
        inb_stmt = inb_stmt.where(Order.warehouse_id == warehouse_id)
    open_inbound = {pid: float(qty) for pid, qty in db.execute(inb_stmt.group_by(OrderLine.product_id)).all()}

    recs: list[dict[str, Any]] = []
    for item in forecast["items"]:
        pid = item["product_id"]
        avail = item["available_stock"]
        min_stock = item["min_stock"]
        daily = item["daily_consumption_rate"]
        incoming = round(open_inbound.get(pid, 0.0), 2)
        safety_stock = round(max(min_stock, daily * 5), 1)
        target_stock = round(safety_stock + daily * (default_lead_time_days + 14), 1)
        net_position = avail + incoming

        if net_position < max(min_stock, safety_stock) or (
            item["estimated_days_to_stockout"] is not None and item["estimated_days_to_stockout"] <= default_lead_time_days + 7
        ):
            qty_to_order = max(1, math.ceil(target_stock - net_position))
            priority = "critical" if avail < min_stock or (item["estimated_days_to_stockout"] or 999) <= default_lead_time_days else "high"
            recs.append(
                {
                    "product_id": pid,
                    "sku": item["sku"],
                    "product_name": item["product_name"],
                    "priority": priority,
                    "available_stock": avail,
                    "open_inbound_qty": incoming,
                    "safety_stock": safety_stock,
                    "lead_time_days": default_lead_time_days,
                    "estimated_days_to_stockout": item["estimated_days_to_stockout"],
                    "recommended_order_qty": qty_to_order,
                    "requires_approval": True,
                    "reason": (
                        f"Order {qty_to_order} units of {item['sku']}: available {avail} + open inbound {incoming} "
                        f"is below target {target_stock} (lead time {default_lead_time_days}d)."
                    ),
                }
            )

    recs.sort(key=lambda r: (0 if r["priority"] == "critical" else 1, -(r["recommended_order_qty"])))
    return {
        "analyzed_at": utc_now().isoformat(),
        "data_window": forecast["data_window"],
        "requires_human_approval": True,
        "recommendation_count": len(recs),
        "recommendations": recs,
    }


def compute_warehouse_efficiency(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
) -> dict[str, Any]:
    now = utc_now()
    wh_stmt = select(Warehouse).where(Warehouse.organization_id == org_id)
    if warehouse_id:
        wh_stmt = wh_stmt.where(Warehouse.id == warehouse_id)
    whs = db.scalars(wh_stmt).all()
    wh_ids = [w.id for w in whs]

    if not wh_ids:
        return {"analyzed_at": now.isoformat(), "warehouses": [], "top_utilized_racks": [], "least_utilized_racks": [], "suggestions": []}

    bins = db.scalars(select(Bin).where(Bin.organization_id == org_id, Bin.warehouse_id.in_(wh_ids))).all()
    shelves = {s.id: s for s in db.scalars(select(Shelf).where(Shelf.warehouse_id.in_(wh_ids))).all()}
    racks = {r.id: r for r in db.scalars(select(Rack).where(Rack.warehouse_id.in_(wh_ids))).all()}
    bals = db.scalars(select(InventoryBalance).where(InventoryBalance.organization_id == org_id, InventoryBalance.warehouse_id.in_(wh_ids))).all()

    bin_qty: dict[str, float] = defaultdict(float)
    for b in bals:
        bin_qty[b.bin_id] += b.quantity_on_hand

    rack_stats: dict[str, dict[str, Any]] = {}
    for b in bins:
        sh = shelves.get(b.shelf_id) if b.shelf_id else None
        rk = racks.get(sh.rack_id) if sh else None
        if not rk:
            continue
        st = rack_stats.setdefault(rk.id, {"rack_id": rk.id, "rack_code": rk.code, "on_hand": 0.0, "capacity": 0.0})
        st["on_hand"] += bin_qty.get(b.id, 0.0)
        st["capacity"] += b.max_capacity_units

    rack_list = []
    for st in rack_stats.values():
        util = round((st["on_hand"] / st["capacity"] * 100.0) if st["capacity"] > 0 else 0.0, 1)
        rack_list.append({**st, "on_hand": round(st["on_hand"], 1), "capacity": round(st["capacity"], 1), "utilization_pct": util})

    rack_list.sort(key=lambda x: x["utilization_pct"], reverse=True)
    total_cap = sum(b.max_capacity_units for b in bins)
    total_used = sum(bin_qty.values())
    empty_bins = sum(1 for b in bins if bin_qty.get(b.id, 0.0) <= 0)
    util_pct = round((total_used / total_cap * 100.0) if total_cap > 0 else 0.0, 1)

    suggestions = []
    if empty_bins > len(bins) * 0.5 and len(bins) > 0:
        suggestions.append(f"{empty_bins}/{len(bins)} bins are empty — consolidate fast-moving SKUs closer to shipping to cut picking distance.")
    overloaded = [r for r in rack_list if r["utilization_pct"] >= 85.0]
    if overloaded:
        suggestions.append(f"{len(overloaded)} rack(s) exceed 85% capacity; rebalance overflow into underutilized racks.")

    return {
        "analyzed_at": now.isoformat(),
        "overall_utilization_pct": util_pct,
        "total_capacity_units": round(total_cap, 1),
        "used_capacity_units": round(total_used, 1),
        "free_capacity_units": round(max(0.0, total_cap - total_used), 1),
        "total_bins": len(bins),
        "empty_bins": empty_bins,
        "top_utilized_racks": rack_list[:5],
        "least_utilized_racks": list(reversed(rack_list[-5:])) if rack_list else [],
        "suggestions": suggestions,
    }


def compute_cost_optimization(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
    monthly_cost_per_sqm_usd: float = 12.0,
    labor_cost_per_order_usd: float = 4.5,
    annual_holding_rate_pct: float = 18.0,
) -> dict[str, Any]:
    now = utc_now()
    since, start_str, end_str = _window_bounds(30)

    wh_stmt = select(Warehouse).where(Warehouse.organization_id == org_id)
    if warehouse_id:
        wh_stmt = wh_stmt.where(Warehouse.id == warehouse_id)
    whs = db.scalars(wh_stmt).all()
    total_area_sqm = sum(w.length_m * w.width_m for w in whs)
    rack_count = int(
        db.scalar(select(func.count(Rack.id)).where(Rack.organization_id == org_id, *( [Rack.warehouse_id == warehouse_id] if warehouse_id else [] )))
        or 0
    )

    bal_stmt = (
        select(InventoryBalance, Product)
        .join(Product, Product.id == InventoryBalance.product_id)
        .where(InventoryBalance.organization_id == org_id)
    )
    if warehouse_id:
        bal_stmt = bal_stmt.where(InventoryBalance.warehouse_id == warehouse_id)
    bal_rows = db.execute(bal_stmt).all()

    total_inv_value = sum(b.quantity_on_hand * (p.unit_cost or 0.0) for b, p in bal_rows)
    total_units = sum(b.quantity_on_hand for b, _ in bal_rows)

    ord_count = int(
        db.scalar(
            select(func.count(Order.id)).where(
                Order.organization_id == org_id,
                Order.created_at >= since,
                *([Order.warehouse_id == warehouse_id] if warehouse_id else []),
            )
        )
        or 0
    )

    monthly_space_cost = round(total_area_sqm * monthly_cost_per_sqm_usd, 2)
    monthly_holding_cost = round(total_inv_value * (annual_holding_rate_pct / 100.0) / 12.0, 2)
    monthly_labor_cost = round(ord_count * labor_cost_per_order_usd, 2)
    total_monthly_cost = round(monthly_space_cost + monthly_holding_cost + monthly_labor_cost, 2)

    return {
        "analyzed_at": now.isoformat(),
        "data_window": {"start": start_str, "end": end_str, "days": 30},
        "metrics": {
            "total_area_sqm": round(total_area_sqm, 1),
            "monthly_space_cost_usd": monthly_space_cost,
            "monthly_holding_cost_usd": monthly_holding_cost,
            "monthly_labor_cost_usd": monthly_labor_cost,
            "total_monthly_operating_cost_usd": total_monthly_cost,
            "cost_per_rack_usd": round(monthly_space_cost / max(rack_count, 1), 2),
            "cost_per_sqm_usd": monthly_cost_per_sqm_usd,
            "cost_per_order_usd": round(total_monthly_cost / max(ord_count, 1), 2),
            "storage_cost_per_unit_usd": round((monthly_space_cost + monthly_holding_cost) / max(total_units, 1.0), 2),
        },
        "assumptions": [
            f"Facility space rate assumed at ${monthly_cost_per_sqm_usd:.2f}/m²/month (configurable via query parameter).",
            f"Order handling labor assumed at ${labor_cost_per_order_usd:.2f}/order.",
            f"Inventory carrying cost assumed at {annual_holding_rate_pct:.1f}%/year of product unit_cost.",
        ],
    }
