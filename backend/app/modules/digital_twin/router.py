from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, require
from app.db.session import get_db
from app.modules.integrations.models import Device
from app.modules.inventory.models import InventoryBalance, Product
from app.modules.warehouses.models import Aisle, Bin, Rack, Shelf, Zone
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(prefix="/digital-twin", tags=["3D Digital Twin"])


def _capacity_status(util_pct: float, on_hand: float) -> tuple[str, str]:
    if on_hand <= 0:
        return "empty", "#64748b"  # Gray
    if util_pct >= 85.0:
        return "critical", "#ef4444"  # Red
    if util_pct >= 65.0:
        return "warning", "#eab308"  # Yellow
    return "normal", "#22c55e"  # Green


@router.get("/{warehouse_id}")
def get_digital_twin_scene(
    warehouse_id: str,
    sku_query: str | None = Query(default=None, description="Highlight bins/racks containing matching SKU or product name"),
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    zones = db.scalars(select(Zone).where(Zone.warehouse_id == wh.id)).all()
    aisles = db.scalars(select(Aisle).where(Aisle.warehouse_id == wh.id)).all()
    racks = db.scalars(select(Rack).where(Rack.warehouse_id == wh.id)).all()
    shelves = db.scalars(select(Shelf).where(Shelf.warehouse_id == wh.id)).all()
    bins = db.scalars(select(Bin).where(Bin.warehouse_id == wh.id)).all()

    bal_rows = db.execute(
        select(InventoryBalance, Product)
        .join(Product, Product.id == InventoryBalance.product_id)
        .where(InventoryBalance.warehouse_id == wh.id, InventoryBalance.organization_id == ctx.org_id)
    ).all()

    shelf_map = {s.id: s for s in shelves}
    bin_items: dict[str, list[dict]] = {}
    matching_bin_ids: set[str] = set()
    q_lower = sku_query.strip().lower() if sku_query else None

    for bal, prod in bal_rows:
        item = {
            "product_id": prod.id,
            "sku": prod.sku,
            "product_name": prod.name,
            "unit": prod.unit,
            "quantity_on_hand": bal.quantity_on_hand,
            "quantity_reserved": bal.quantity_reserved,
            "quantity_available": bal.quantity_available,
            "last_movement_at": bal.last_movement_at,
        }
        bin_items.setdefault(bal.bin_id, []).append(item)
        if q_lower and (q_lower in prod.sku.lower() or q_lower in prod.name.lower()):
            matching_bin_ids.add(bal.bin_id)

    rack_agg: dict[str, dict] = {
        r.id: {"on_hand": 0.0, "reserved": 0.0, "capacity": 0.0, "bin_count": 0, "matched": False, "items": []}
        for r in racks
    }

    bin_payload = []
    zone_agg: dict[str, dict] = {z.id: {"on_hand": 0.0, "capacity": 0.0} for z in zones}

    for b in bins:
        items = bin_items.get(b.id, [])
        on_hand = sum(i["quantity_on_hand"] for i in items)
        reserved = sum(i["quantity_reserved"] for i in items)
        util_pct = round((on_hand / b.max_capacity_units * 100.0) if b.max_capacity_units > 0 else 0.0, 1)
        status_label, color = _capacity_status(util_pct, on_hand)
        is_match = b.id in matching_bin_ids
        if is_match:
            color = "#3b82f6"  # Blue selected/highlighted

        shelf = shelf_map.get(b.shelf_id) if b.shelf_id else None
        rack_id = shelf.rack_id if shelf else None
        if rack_id and rack_id in rack_agg:
            rack_agg[rack_id]["on_hand"] += on_hand
            rack_agg[rack_id]["reserved"] += reserved
            rack_agg[rack_id]["capacity"] += b.max_capacity_units
            rack_agg[rack_id]["bin_count"] += 1
            if is_match:
                rack_agg[rack_id]["matched"] = True
            for it in items:
                rack_agg[rack_id]["items"].append({**it, "bin_id": b.id, "bin_code": b.code, "level": shelf.level if shelf else 1})

        if b.zone_id and b.zone_id in zone_agg:
            zone_agg[b.zone_id]["on_hand"] += on_hand
            zone_agg[b.zone_id]["capacity"] += b.max_capacity_units

        bin_payload.append(
            {
                "id": b.id,
                "code": b.code,
                "zone_id": b.zone_id,
                "rack_id": rack_id,
                "level": shelf.level if shelf else 1,
                "x": b.x,
                "y": b.y,
                "z": b.z,
                "max_capacity_units": b.max_capacity_units,
                "on_hand": round(on_hand, 2),
                "reserved": round(reserved, 2),
                "available": round(on_hand - reserved, 2),
                "utilization_pct": util_pct,
                "status": status_label,
                "color": color,
                "highlighted": is_match,
                "items": items,
            }
        )

    rack_payload = []
    for r in racks:
        agg = rack_agg[r.id]
        util_pct = round((agg["on_hand"] / agg["capacity"] * 100.0) if agg["capacity"] > 0 else 0.0, 1)
        status_label, color = _capacity_status(util_pct, agg["on_hand"])
        if agg["matched"]:
            color = "#3b82f6"
        rack_payload.append(
            {
                "id": r.id,
                "code": r.code,
                "aisle_id": r.aisle_id,
                "side": r.side,
                "x": r.x,
                "y": r.y,
                "length_m": r.length_m,
                "depth_m": r.depth_m,
                "height_m": r.height_m,
                "bin_count": agg["bin_count"],
                "total_capacity": round(agg["capacity"], 2),
                "on_hand": round(agg["on_hand"], 2),
                "reserved": round(agg["reserved"], 2),
                "utilization_pct": util_pct,
                "status": status_label,
                "color": color,
                "highlighted": agg["matched"],
                "items": agg["items"],
            }
        )

    zone_payload = []
    for z in zones:
        za = zone_agg[z.id]
        util = round((za["on_hand"] / za["capacity"] * 100.0) if za["capacity"] > 0 else 0.0, 1)
        zone_payload.append(
            {
                "id": z.id,
                "code": z.code,
                "name": z.name,
                "zone_type": z.zone_type,
                "x": z.x,
                "y": z.y,
                "length_m": z.length_m,
                "width_m": z.width_m,
                "utilization_pct": util,
                "on_hand": round(za["on_hand"], 2),
                "capacity": round(za["capacity"], 2),
            }
        )

    devices = db.scalars(select(Device).where(Device.warehouse_id == wh.id, Device.organization_id == ctx.org_id)).all()
    forklifts = [
        {
            "id": d.id,
            "name": d.name,
            "x": (d.last_values or {}).get("x", 4.0 + idx * 5.0),
            "y": (d.last_values or {}).get("y", 3.5),
            "status": d.status,
            "telemetry_backed": d.last_seen_at is not None,
        }
        for idx, d in enumerate(devices)
        if d.device_type == "forklift"
    ]

    total_cap = sum(b["max_capacity_units"] for b in bin_payload)
    total_qty = sum(b["on_hand"] for b in bin_payload)
    return {
        "warehouse": {
            "id": wh.id,
            "code": wh.code,
            "name": wh.name,
            "length_m": wh.length_m,
            "width_m": wh.width_m,
            "height_m": wh.height_m,
            "total_capacity": round(total_cap, 2),
            "total_on_hand": round(total_qty, 2),
            "utilization_pct": round((total_qty / total_cap * 100.0) if total_cap > 0 else 0.0, 1),
        },
        "zones": zone_payload,
        "aisles": [
            {"id": a.id, "zone_id": a.zone_id, "code": a.code, "x": a.x, "y_start": a.y_start, "y_end": a.y_end, "width_m": a.width_m}
            for a in aisles
        ],
        "racks": rack_payload,
        "bins": bin_payload,
        "forklifts": forklifts,
        "matched_bin_ids": sorted(matching_bin_ids),
    }
