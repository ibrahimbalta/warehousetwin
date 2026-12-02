import csv
import io
from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.inventory.models import InventoryBalance, InventoryMovement, Product
from app.modules.orders.models import Order
from app.modules.tenants.models import User
from app.modules.warehouses.models import Bin, Warehouse
from app.modules.wms_v2.models import CycleCountLine, CycleCountSession

router = APIRouter(prefix="/analytics", tags=["Analytics & Reports"])


@router.get("/dashboard")
def get_analytics_dashboard(
    warehouse_id: str | None = None,
    category_id: str | None = None,
    zone_id: str | None = None,
    sku: str | None = None,
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("analytics:read")),
    db: Session = Depends(get_db),
):
    since = utc_now() - timedelta(days=days)

    bal_stmt = (
        select(InventoryBalance, Product, Bin, Warehouse)
        .join(Product, Product.id == InventoryBalance.product_id)
        .join(Bin, Bin.id == InventoryBalance.bin_id)
        .join(Warehouse, Warehouse.id == InventoryBalance.warehouse_id)
        .where(InventoryBalance.organization_id == ctx.org_id)
    )
    if warehouse_id:
        bal_stmt = bal_stmt.where(InventoryBalance.warehouse_id == warehouse_id)
    if category_id:
        bal_stmt = bal_stmt.where(Product.category_id == category_id)
    if zone_id:
        bal_stmt = bal_stmt.where(Bin.zone_id == zone_id)
    if sku:
        bal_stmt = bal_stmt.where(Product.sku.ilike(f"%{sku}%"))

    rows = db.execute(bal_stmt).all()
    total_on_hand = sum(b.quantity_on_hand for b, _, _, _ in rows)
    total_reserved = sum(b.quantity_reserved for b, _, _, _ in rows)
    total_value = sum(b.quantity_on_hand * (p.unit_cost or 0.0) for b, p, _, _ in rows)

    cap_stmt = select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.organization_id == ctx.org_id)
    if warehouse_id:
        cap_stmt = cap_stmt.where(Bin.warehouse_id == warehouse_id)
    if zone_id:
        cap_stmt = cap_stmt.where(Bin.zone_id == zone_id)
    total_capacity = float(db.scalar(cap_stmt) or 0.0)
    utilization_pct = round((total_on_hand / total_capacity * 100.0) if total_capacity > 0 else 0.0, 1)

    total_products = int(db.scalar(select(func.count(Product.id)).where(Product.organization_id == ctx.org_id)) or 0)

    # Orders stats
    ord_stmt = select(Order).where(Order.organization_id == ctx.org_id, Order.created_at >= since)
    if warehouse_id:
        ord_stmt = ord_stmt.where(Order.warehouse_id == warehouse_id)
    orders = db.scalars(ord_stmt).all()
    inbound_orders = [o for o in orders if o.order_type == "inbound"]
    outbound_orders = [o for o in orders if o.order_type == "outbound"]
    inbound_completed = sum(1 for o in inbound_orders if o.status == "received")
    outbound_completed = sum(1 for o in outbound_orders if o.status in {"packed", "shipped"})

    # Movements breakdown
    mv_stmt = select(InventoryMovement).where(InventoryMovement.organization_id == ctx.org_id, InventoryMovement.created_at >= since)
    if warehouse_id:
        mv_stmt = mv_stmt.where(InventoryMovement.warehouse_id == warehouse_id)
    movements = db.scalars(mv_stmt).all()
    total_issued = sum(abs(m.quantity_delta) for m in movements if m.quantity_delta < 0)
    turnover = round((total_issued / total_on_hand) if total_on_hand > 0 else 0.0, 2)

    # Daily movement series
    daily: dict[str, dict] = {}
    for m in movements:
        day_key = m.created_at.strftime("%Y-%m-%d")
        bucket = daily.setdefault(day_key, {"date": day_key, "inbound": 0.0, "outbound": 0.0})
        if m.quantity_delta > 0:
            bucket["inbound"] = round(bucket["inbound"] + m.quantity_delta, 2)
        elif m.quantity_delta < 0:
            bucket["outbound"] = round(bucket["outbound"] + abs(m.quantity_delta), 2)
    daily_series = sorted(daily.values(), key=lambda x: x["date"])

    # Warehouse utilization comparison
    whs = db.scalars(select(Warehouse).where(Warehouse.organization_id == ctx.org_id)).all()
    wh_chart = []
    for w in whs:
        w_cap = float(db.scalar(select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.warehouse_id == w.id)) or 0.0)
        w_qty = float(db.scalar(select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(InventoryBalance.warehouse_id == w.id)) or 0.0)
        wh_chart.append(
            {
                "code": w.code,
                "name": w.name,
                "on_hand": round(w_qty, 1),
                "capacity": round(w_cap, 1),
                "utilization_pct": round((w_qty / w_cap * 100.0) if w_cap > 0 else 0.0, 1),
            }
        )

    # Low stock & slow moving counts
    sku_totals: dict[str, float] = {}
    for b, p, _, _ in rows:
        sku_totals[p.id] = sku_totals.get(p.id, 0.0) + b.quantity_available
    all_prods = db.scalars(select(Product).where(Product.organization_id == ctx.org_id)).all()
    low_stock_alerts = sum(1 for p in all_prods if sku_totals.get(p.id, 0.0) < p.min_stock)

    active_out_prods = {m.product_id for m in movements if m.quantity_delta < 0}
    slow_moving_count = sum(1 for p in all_prods if sku_totals.get(p.id, 0.0) > 0 and p.id not in active_out_prods)

    # Real Stock Accuracy % from completed cycle count lines (never hardcoded!)
    cc_stmt = (
        select(CycleCountLine)
        .join(CycleCountSession, CycleCountSession.id == CycleCountLine.session_id)
        .where(
            CycleCountLine.organization_id == ctx.org_id,
            CycleCountLine.counted_qty.is_not(None),
        )
    )
    if warehouse_id:
        cc_stmt = cc_stmt.where(CycleCountSession.warehouse_id == warehouse_id)
    cc_lines = db.scalars(cc_stmt).all()
    if cc_lines:
        total_expected = sum(abs(float(ln.expected_qty)) for ln in cc_lines)
        total_abs_var = sum(abs(float(ln.variance)) for ln in cc_lines)
        stock_accuracy_pct: float | None = (
            round(max(0.0, (1.0 - (total_abs_var / total_expected)) * 100.0), 1) if total_expected > 0 else 100.0
        )
    else:
        stock_accuracy_pct = None

    # Real Staff Performance from InventoryMovement user_id records
    user_ids = {m.user_id for m in movements if m.user_id}
    users_map = {
        u.id: u
        for u in (db.scalars(select(User).where(User.id.in_(list(user_ids)))).all() if user_ids else [])
    }
    staff_agg: dict[str, dict] = {}
    for m in movements:
        if not m.user_id:
            continue
        u = users_map.get(m.user_id)
        rec = staff_agg.setdefault(
            m.user_id,
            {
                "user_id": m.user_id,
                "full_name": u.full_name if u else "System",
                "email": u.email if u else "",
                "movement_count": 0,
                "inbound_units": 0.0,
                "outbound_units": 0.0,
                "total_units": 0.0,
            },
        )
        rec["movement_count"] += 1
        qty_abs = abs(float(m.quantity_delta))
        rec["total_units"] = round(rec["total_units"] + qty_abs, 2)
        if m.quantity_delta > 0:
            rec["inbound_units"] = round(rec["inbound_units"] + qty_abs, 2)
        elif m.quantity_delta < 0:
            rec["outbound_units"] = round(rec["outbound_units"] + qty_abs, 2)
    staff_performance = sorted(staff_agg.values(), key=lambda x: x["movement_count"], reverse=True)[:15]

    return {
        "kpis": {
            "total_inventory_units": round(total_on_hand, 2),
            "reserved_units": round(total_reserved, 2),
            "available_units": round(total_on_hand - total_reserved, 2),
            "inventory_value_usd": round(total_value, 2),
            "total_products": total_products,
            "warehouse_utilization_pct": utilization_pct,
            "total_orders": len(orders),
            "inbound_completion_pct": round((inbound_completed / len(inbound_orders) * 100.0) if inbound_orders else 100.0, 1),
            "outbound_completion_pct": round((outbound_completed / len(outbound_orders) * 100.0) if outbound_orders else 100.0, 1),
            "inventory_turnover": turnover,
            "low_stock_alerts": low_stock_alerts,
            "slow_moving_skus": slow_moving_count,
            "stock_accuracy_pct": stock_accuracy_pct,
        },
        "daily_movements": daily_series,
        "warehouse_utilization": wh_chart,
        "staff_performance": staff_performance,
        "generated_at": utc_now().isoformat(),
    }


@router.get("/export/csv")
def export_inventory_csv(
    warehouse_id: str | None = None,
    ctx: TenantContext = Depends(require("reports:export")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(InventoryBalance, Product, Bin, Warehouse)
        .join(Product, Product.id == InventoryBalance.product_id)
        .join(Bin, Bin.id == InventoryBalance.bin_id)
        .join(Warehouse, Warehouse.id == InventoryBalance.warehouse_id)
        .where(InventoryBalance.organization_id == ctx.org_id)
    )
    if warehouse_id:
        stmt = stmt.where(InventoryBalance.warehouse_id == warehouse_id)
    rows = db.execute(stmt.order_by(Warehouse.code, Bin.code)).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Warehouse", "Bin", "SKU", "Product", "Unit", "OnHand", "Reserved", "Available", "MinStock", "GeneratedAtUTC"])
    ts = utc_now().isoformat()
    for bal, prod, b, wh in rows:
        writer.writerow([wh.code, b.code, prod.sku, prod.name, prod.unit, bal.quantity_on_hand, bal.quantity_reserved, bal.quantity_available, prod.min_stock, ts])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="warehouse_twin_inventory_report.csv"'},
    )


@router.get("/export/pdf")
def export_inventory_pdf(
    warehouse_id: str | None = None,
    ctx: TenantContext = Depends(require("reports:export")),
    db: Session = Depends(get_db),
):
    dash = get_analytics_dashboard(warehouse_id=warehouse_id, days=30, ctx=ctx, db=db)
    kpis = dash["kpis"]

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4
    y = height - 50

    c.setFont("Helvetica-Bold", 16)
    c.drawString(48, y, "WAREHOUSE TWIN AI — Enterprise Operations Report")
    y -= 20
    c.setFont("Helvetica", 10)
    c.drawString(48, y, f"Organization: {ctx.organization.name}   |   Generated: {dash['generated_at']}")
    y -= 28

    c.setFont("Helvetica-Bold", 12)
    c.drawString(48, y, "Executive KPI Summary")
    y -= 18
    c.setFont("Helvetica", 10)
    for k, v in kpis.items():
        c.drawString(58, y, f"{k.replace('_', ' ').title()}: {v}")
        y -= 15
        if y < 80:
            c.showPage()
            y = height - 50

    y -= 12
    c.setFont("Helvetica-Bold", 12)
    c.drawString(48, y, "Warehouse Storage Utilization")
    y -= 18
    c.setFont("Helvetica", 10)
    for wh in dash["warehouse_utilization"]:
        c.drawString(58, y, f"{wh['code']} ({wh['name']}): {wh['on_hand']} / {wh['capacity']} units ({wh['utilization_pct']}%)")
        y -= 15

    c.save()
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="warehouse_twin_report.pdf"'},
    )
