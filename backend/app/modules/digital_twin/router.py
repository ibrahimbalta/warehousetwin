import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.digital_twin.floorplan_parser import FloorplanParseError, analyze_floorplan_image
from app.modules.digital_twin.models import DigitalObject
from app.modules.integrations.models import AlertEvent, Device
from app.modules.inventory.models import Batch, InventoryBalance, InventoryMovement, Product
from app.modules.tenants.models import AuditLog
from app.modules.warehouses.models import Aisle, Bin, LayoutDraft, Rack, Shelf, Warehouse, Zone
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(prefix="/digital-twin", tags=["3D Digital Twin"])


class LayoutDraftCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    changes: dict = Field(default_factory=dict)


@router.get("/multi-warehouse/summary")
def multi_warehouse_twin_summary(
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    whs = db.scalars(select(Warehouse).where(Warehouse.organization_id == ctx.org_id, Warehouse.is_active.is_(True))).all()
    items = []
    total_cap_all = 0.0
    total_qty_all = 0.0
    for wh in whs:
        if not ctx.can_access_warehouse(wh.id):
            continue
        cap = float(db.scalar(select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.warehouse_id == wh.id)) or 0.0)
        qty = float(db.scalar(select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(InventoryBalance.warehouse_id == wh.id)) or 0.0)
        racks = int(db.scalar(select(func.count(Rack.id)).where(Rack.warehouse_id == wh.id)) or 0)
        bins = int(db.scalar(select(func.count(Bin.id)).where(Bin.warehouse_id == wh.id)) or 0)
        total_cap_all += cap
        total_qty_all += qty
        items.append(
            {
                "id": wh.id,
                "code": wh.code,
                "name": wh.name,
                "dimensions_m": [wh.length_m, wh.width_m, wh.height_m],
                "rack_count": racks,
                "bin_count": bins,
                "on_hand": round(qty, 1),
                "capacity": round(cap, 1),
                "utilization_pct": round((qty / cap * 100.0) if cap > 0 else 0.0, 1),
            }
        )
    return {
        "warehouse_count": len(items),
        "network_capacity": round(total_cap_all, 1),
        "network_on_hand": round(total_qty_all, 1),
        "network_utilization_pct": round((total_qty_all / total_cap_all * 100.0) if total_cap_all > 0 else 0.0, 1),
        "warehouses": items,
    }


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
        select(InventoryBalance, Product, Batch)
        .join(Product, Product.id == InventoryBalance.product_id)
        .outerjoin(Batch, Batch.id == InventoryBalance.batch_id)
        .where(InventoryBalance.warehouse_id == wh.id, InventoryBalance.organization_id == ctx.org_id)
    ).all()

    shelf_map = {s.id: s for s in shelves}
    aisle_map = {a.id: a for a in aisles}
    zone_map = {z.id: z for z in zones}
    bin_zone_map = {b.id: b.zone_id for b in bins}
    bin_items: dict[str, list[dict]] = {}
    matching_bin_ids: set[str] = set()
    q_lower = sku_query.strip().lower() if sku_query else None
    today = utc_now().date()
    expiry_summary = {
        "expired": 0,
        "exp_0_30d": 0,
        "exp_31_90d": 0,
        "exp_90_plus": 0,
        "blocked": 0,
        "no_expiry": 0,
        "total_lots": 0,
    }

    for bal, prod, batch in bal_rows:
        if bal.quantity_on_hand <= 0:
            continue
        z_id = bin_zone_map.get(bal.bin_id)
        z_obj = zone_map.get(z_id) if z_id else None
        is_blocked = (bal.quantity_reserved >= bal.quantity_on_hand) or (
            z_obj is not None and z_obj.zone_type in ("hazmat", "safety")
        )
        quality_status = "blocked" if is_blocked else "released"

        expires_on = batch.expires_on if batch is not None else None
        batch_number = batch.batch_number if batch is not None else None
        days_to_expiry: int | None = None
        if expires_on is not None:
            days_to_expiry = (expires_on - today).days
            if days_to_expiry < 0:
                exp_status = "expired"
            elif days_to_expiry <= 30:
                exp_status = "exp_0_30d"
            elif days_to_expiry <= 90:
                exp_status = "exp_31_90d"
            else:
                exp_status = "exp_90_plus"
        else:
            exp_status = "no_expiry"

        expiry_summary["total_lots"] += 1
        if is_blocked:
            expiry_summary["blocked"] += 1
        else:
            expiry_summary[exp_status] += 1

        item = {
            "product_id": prod.id,
            "sku": prod.sku,
            "product_name": prod.name,
            "unit": prod.unit,
            "batch_number": batch_number,
            "expires_on": expires_on.isoformat() if expires_on else None,
            "days_to_expiry": days_to_expiry,
            "expiry_status": "blocked" if is_blocked else exp_status,
            "quality_status": quality_status,
            "quantity_on_hand": bal.quantity_on_hand,
            "quantity_reserved": bal.quantity_reserved,
            "quantity_available": bal.quantity_available,
            "min_stock": prod.min_stock,
            "last_movement_at": bal.last_movement_at,
        }
        bin_items.setdefault(bal.bin_id, []).append(item)
        if q_lower and (
            q_lower in prod.sku.lower()
            or q_lower in prod.name.lower()
            or (batch_number and q_lower in batch_number.lower())
        ):
            matching_bin_ids.add(bal.bin_id)

    rack_agg: dict[str, dict] = {
        r.id: {"on_hand": 0.0, "reserved": 0.0, "capacity": 0.0, "bin_count": 0, "matched": False, "items": []}
        for r in racks
    }

    bin_payload = []
    zone_agg: dict[str, dict] = {
        z.id: {"on_hand": 0.0, "capacity": 0.0, "items": [], "released_count": 0, "blocked_count": 0}
        for z in zones
    }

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
            for it in items:
                zone_agg[b.zone_id]["items"].append({**it, "bin_id": b.id, "bin_code": b.code})
                if it["quality_status"] == "blocked":
                    zone_agg[b.zone_id]["blocked_count"] += 1
                else:
                    zone_agg[b.zone_id]["released_count"] += 1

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

    expiry_priority = {"blocked": 5, "expired": 4, "exp_0_30d": 3, "exp_31_90d": 2, "exp_90_plus": 1, "no_expiry": 0}
    rack_payload = []
    twin_alerts = []
    for r in racks:
        agg = rack_agg[r.id]
        util_pct = round((agg["on_hand"] / agg["capacity"] * 100.0) if agg["capacity"] > 0 else 0.0, 1)
        status_label, color = _capacity_status(util_pct, agg["on_hand"])
        if agg["matched"]:
            color = "#3b82f6"
        rack_expiry = "empty"
        if agg["items"]:
            rack_expiry = max(
                (it.get("expiry_status", "no_expiry") for it in agg["items"]),
                key=lambda s: expiry_priority.get(s, 0),
            )
        has_low_stock = any(
            float(it.get("min_stock") or 0) > 0 and float(it.get("quantity_available") or 0) < float(it.get("min_stock") or 0)
            for it in agg["items"]
        )
        alarm_type: str | None = None
        if rack_expiry == "expired":
            alarm_type = "expired"
        elif rack_expiry == "blocked":
            alarm_type = "blocked"
        elif rack_expiry == "exp_0_30d":
            alarm_type = "exp_soon"
        elif util_pct >= 90.0:
            alarm_type = "overcapacity"
        elif has_low_stock:
            alarm_type = "low_stock"

        if alarm_type:
            twin_alerts.append(
                {
                    "rack_id": r.id,
                    "rack_code": r.code,
                    "alarm_type": alarm_type,
                    "x": r.x,
                    "y": r.y,
                    "height_m": r.height_m,
                    "utilization_pct": util_pct,
                }
            )

        aisle_obj = aisle_map.get(r.aisle_id)
        rack_payload.append(
            {
                "id": r.id,
                "code": r.code,
                "aisle_id": r.aisle_id,
                "aisle_code": aisle_obj.code if aisle_obj else None,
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
                "expiry_status": rack_expiry,
                "alarm_type": alarm_type,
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
                "released_count": za["released_count"],
                "blocked_count": za["blocked_count"],
                "items": za["items"],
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
    digital_objects = db.scalars(
        select(DigitalObject).where(
            DigitalObject.warehouse_id == wh.id,
            DigitalObject.organization_id == ctx.org_id,
        )
    ).all()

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
        "digital_objects": [_serialize_digital_object(o) for o in digital_objects],
        "expiry_summary": expiry_summary,
        "alerts": twin_alerts,
        "matched_bin_ids": sorted(matching_bin_ids),
    }


@router.get("/{warehouse_id}/safety-evacuation")
def get_safety_evacuation_plan(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    aisles = db.scalars(select(Aisle).where(Aisle.warehouse_id == wh.id)).all()

    exits = [
        {"id": "EXIT-NW", "label": "North-West Emergency Exit", "x": 1.0, "y": 1.0},
        {"id": "EXIT-NE", "label": "North-East Emergency Exit", "x": round(wh.length_m - 1.0, 1), "y": 1.0},
        {"id": "EXIT-SW", "label": "South-West Emergency Exit", "x": 1.0, "y": round(wh.width_m - 1.0, 1)},
        {"id": "EXIT-SE", "label": "South-East Emergency Exit", "x": round(wh.length_m - 1.0, 1), "y": round(wh.width_m - 1.0, 1)},
    ]

    blocked_aisles = [
        {"aisle_code": a.code, "width_m": a.width_m, "reason": "Aisle width below 2.2m minimum safe evacuation clearance"}
        for a in aisles
        if a.width_m < 2.2
    ]

    evac_routes = []
    for a in aisles:
        mid_y = round((a.y_start + a.y_end) / 2.0, 2)
        target_exit = exits[0] if a.x <= wh.length_m / 2 else exits[1]
        evac_routes.append(
            {
                "aisle_code": a.code,
                "exit_id": target_exit["id"],
                "path": [
                    [round(a.x, 2), mid_y, 0.35],
                    [round(a.x, 2), 1.5, 0.35],
                    [target_exit["x"], target_exit["y"], 0.35],
                ],
            }
        )

    return {
        "warehouse_id": wh.id,
        "is_simulated": True,
        "disclaimer": "Safety evacuation visualization for planning only — must be certified by licensed fire/safety engineers.",
        "exits": exits,
        "blocked_aisles": blocked_aisles,
        "evacuation_routes": evac_routes,
    }


@router.get("/{warehouse_id}/simulated-agents")
def get_simulated_agents(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    aisles = db.scalars(select(Aisle).where(Aisle.warehouse_id == wh.id)).all()
    agents = []
    for idx, a in enumerate(aisles[:4]):
        agents.append(
            {
                "id": f"SIM-FLT-{idx + 1}",
                "kind": "forklift" if idx % 2 == 0 else "operator",
                "label": f"{'Forklift' if idx % 2 == 0 else 'Picker'} #{idx + 1} (SIMULATED)",
                "task": "Inbound Putaway" if idx % 2 == 0 else "Order Picking",
                "x": round(a.x, 2),
                "y": round((a.y_start + a.y_end) / 2.0, 2),
                "route": [[round(a.x, 2), round(a.y_start, 2)], [round(a.x, 2), round(a.y_end, 2)]],
                "is_simulated": True,
            }
        )
    return {
        "warehouse_id": wh.id,
        "is_simulated": True,
        "label": "SIMULATED — NO LIVE RTLS/IOT TELEMETRY",
        "agents": agents,
    }


@router.get("/{warehouse_id}/layout-drafts")
def list_layout_drafts(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    rows = db.scalars(
        select(LayoutDraft)
        .where(LayoutDraft.organization_id == ctx.org_id, LayoutDraft.warehouse_id == warehouse_id)
        .order_by(LayoutDraft.created_at.desc())
    ).all()
    return [
        {
            "id": d.id,
            "name": d.name,
            "status": d.status,
            "changes": d.changes,
            "validation_report": d.validation_report,
            "created_at": d.created_at,
        }
        for d in rows
    ]


@router.post("/{warehouse_id}/layout-drafts", status_code=status.HTTP_201_CREATED)
def create_layout_draft(
    warehouse_id: str,
    payload: LayoutDraftCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    moved_racks = payload.changes.get("moved_racks", [])
    warnings = []
    for mr in moved_racks:
        rx, ry = float(mr.get("x", 0)), float(mr.get("y", 0))
        if rx < 0 or ry < 0 or rx > wh.length_m or ry > wh.width_m:
            warnings.append(f"Rack {mr.get('code', mr.get('id'))} position ({rx}, {ry}) exceeds warehouse bounds")
    validation = {"valid": len(warnings) == 0, "warnings": warnings, "moved_rack_count": len(moved_racks)}

    draft = LayoutDraft(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        name=payload.name,
        status="draft",
        changes=payload.changes,
        validation_report=validation,
        created_by=ctx.user.id,
    )
    db.add(draft)
    record_audit(
        db,
        action="layout_draft.created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="layout_draft",
        entity_id=draft.id,
        details={"warehouse_id": wh.id, "valid": validation["valid"]},
    )
    db.commit()
    return {"id": draft.id, "name": draft.name, "status": draft.status, "validation_report": validation}


@router.post("/layout-drafts/{draft_id}/approve")
def approve_layout_draft(
    draft_id: str,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    draft = db.scalar(select(LayoutDraft).where(LayoutDraft.id == draft_id, LayoutDraft.organization_id == ctx.org_id))
    if not draft:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Layout draft not found")
    if draft.validation_report and not draft.validation_report.get("valid", True):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot approve draft with validation errors")

    applied = 0
    for mr in draft.changes.get("moved_racks", []):
        rk = db.scalar(select(Rack).where(Rack.id == mr.get("id"), Rack.organization_id == ctx.org_id))
        if rk:
            if "x" in mr:
                rk.x = float(mr["x"])
            if "y" in mr:
                rk.y = float(mr["y"])
            applied += 1

    draft.status = "approved"
    draft.approved_by = ctx.user.id
    record_audit(
        db,
        action="layout_draft.approved",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="layout_draft",
        entity_id=draft.id,
        details={"applied_rack_moves": applied},
    )
    db.commit()
    return {"id": draft.id, "status": draft.status, "applied_rack_moves": applied}


# ========= UNIVERSAL DIGITAL OBJECT MODELING ENGINE (PHASE 3) =========
ALLOWED_OBJECT_TYPES = {
    "machine",
    "workstation",
    "service_bay",
    "lift",
    "cold_room",
    "conveyor",
    "rack",
    "shelf",
    "sensor",
    "dock",
    "agv",
    "custom",
}
ALLOWED_OBJECT_STATUSES = {"operational", "idle", "warning", "maintenance", "offline"}


class DigitalObjectCreate(BaseModel):
    code: str = Field(min_length=2, max_length=60)
    name: str = Field(min_length=2, max_length=200)
    object_type: str = Field(default="machine")
    sector_id: str = Field(default="warehousing", max_length=48)
    x: float = Field(ge=0)
    y: float = Field(ge=0)
    z: float = Field(default=0.0, ge=0)
    rotation_deg: float = Field(default=0.0, ge=-360, le=360)
    length_m: float = Field(default=3.0, gt=0.2, le=100)
    width_m: float = Field(default=2.0, gt=0.2, le=100)
    height_m: float = Field(default=2.5, gt=0.2, le=40)
    status: str = Field(default="operational")
    data_source: str = Field(default="manual", max_length=32)
    config: dict = Field(default_factory=dict)


class DigitalObjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    object_type: str | None = None
    x: float | None = Field(default=None, ge=0)
    y: float | None = Field(default=None, ge=0)
    z: float | None = Field(default=None, ge=0)
    rotation_deg: float | None = Field(default=None, ge=-360, le=360)
    length_m: float | None = Field(default=None, gt=0.2, le=100)
    width_m: float | None = Field(default=None, gt=0.2, le=100)
    height_m: float | None = Field(default=None, gt=0.2, le=40)
    status: str | None = None
    config: dict | None = None


class LayoutImportRequest(BaseModel):
    objects: list[DigitalObjectCreate] = Field(default_factory=list, max_length=500)


def _serialize_digital_object(o: DigitalObject) -> dict:
    return {
        "id": o.id,
        "organization_id": o.organization_id,
        "warehouse_id": o.warehouse_id,
        "code": o.code,
        "name": o.name,
        "object_type": o.object_type,
        "sector_id": o.sector_id,
        "x": o.x,
        "y": o.y,
        "z": o.z,
        "rotation_deg": o.rotation_deg,
        "length_m": o.length_m,
        "width_m": o.width_m,
        "height_m": o.height_m,
        "status": o.status,
        "data_source": o.data_source,
        "config": o.config or {},
        "updated_at": o.updated_at.isoformat() if o.updated_at else None,
    }


def _validate_spatial_placement(
    db: Session,
    wh: Warehouse,
    *,
    x: float,
    y: float,
    length_m: float,
    width_m: float,
    exclude_id: str | None = None,
) -> None:
    if x < 0 or y < 0 or (x + length_m) > wh.length_m or (y + width_m) > wh.width_m:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Object placement ({x}..{x + length_m}, {y}..{y + width_m}) exceeds facility bounds ({wh.length_m}m x {wh.width_m}m)",
        )
    peers = db.scalars(
        select(DigitalObject).where(
            DigitalObject.warehouse_id == wh.id,
            DigitalObject.organization_id == wh.organization_id,
        )
    ).all()
    for p in peers:
        if exclude_id and p.id == exclude_id:
            continue
        overlap_x = x < (p.x + p.length_m) and (x + length_m) > p.x
        overlap_y = y < (p.y + p.width_m) and (y + width_m) > p.y
        if overlap_x and overlap_y:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Spatial collision with existing object '{p.code}' at ({p.x}, {p.y})",
            )


@router.get("/{warehouse_id}/objects")
def list_digital_objects(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    rows = db.scalars(
        select(DigitalObject)
        .where(DigitalObject.warehouse_id == wh.id, DigitalObject.organization_id == ctx.org_id)
        .order_by(DigitalObject.created_at.asc())
    ).all()
    return [_serialize_digital_object(o) for o in rows]


@router.post("/{warehouse_id}/objects", status_code=status.HTTP_201_CREATED)
def create_digital_object(
    warehouse_id: str,
    payload: DigitalObjectCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    if payload.object_type not in ALLOWED_OBJECT_TYPES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Unsupported object_type '{payload.object_type}'")
    if payload.status not in ALLOWED_OBJECT_STATUSES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Unsupported status '{payload.status}'")

    code = payload.code.strip().upper()
    dup = db.scalar(select(DigitalObject).where(DigitalObject.warehouse_id == wh.id, DigitalObject.code == code))
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Object code '{code}' already exists in this facility")

    _validate_spatial_placement(
        db,
        wh,
        x=payload.x,
        y=payload.y,
        length_m=payload.length_m,
        width_m=payload.width_m,
    )

    obj = DigitalObject(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        code=code,
        name=payload.name.strip(),
        object_type=payload.object_type,
        sector_id=payload.sector_id,
        x=payload.x,
        y=payload.y,
        z=payload.z,
        rotation_deg=payload.rotation_deg,
        length_m=payload.length_m,
        width_m=payload.width_m,
        height_m=payload.height_m,
        status=payload.status,
        data_source=payload.data_source,
        config=payload.config,
    )
    db.add(obj)
    db.flush()
    record_audit(
        db,
        action="digital_object.created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="digital_object",
        entity_id=obj.id,
        details={"code": obj.code, "object_type": obj.object_type, "warehouse_id": wh.id},
    )
    db.commit()
    db.refresh(obj)
    return _serialize_digital_object(obj)


@router.patch("/{warehouse_id}/objects/{object_id}")
def update_digital_object(
    warehouse_id: str,
    object_id: str,
    payload: DigitalObjectUpdate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    obj = db.scalar(
        select(DigitalObject).where(
            DigitalObject.id == object_id,
            DigitalObject.warehouse_id == wh.id,
            DigitalObject.organization_id == ctx.org_id,
        )
    )
    if not obj:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Digital object not found")

    new_x = payload.x if payload.x is not None else obj.x
    new_y = payload.y if payload.y is not None else obj.y
    new_l = payload.length_m if payload.length_m is not None else obj.length_m
    new_w = payload.width_m if payload.width_m is not None else obj.width_m

    if any(v is not None for v in (payload.x, payload.y, payload.length_m, payload.width_m)):
        _validate_spatial_placement(db, wh, x=new_x, y=new_y, length_m=new_l, width_m=new_w, exclude_id=obj.id)

    if payload.object_type is not None:
        if payload.object_type not in ALLOWED_OBJECT_TYPES:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unsupported object_type")
        obj.object_type = payload.object_type
    if payload.status is not None:
        if payload.status not in ALLOWED_OBJECT_STATUSES:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unsupported status")
        obj.status = payload.status
    if payload.name is not None:
        obj.name = payload.name.strip()
    obj.x = new_x
    obj.y = new_y
    if payload.z is not None:
        obj.z = payload.z
    if payload.rotation_deg is not None:
        obj.rotation_deg = payload.rotation_deg
    obj.length_m = new_l
    obj.width_m = new_w
    if payload.height_m is not None:
        obj.height_m = payload.height_m
    if payload.config is not None:
        obj.config = payload.config

    record_audit(
        db,
        action="digital_object.updated",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="digital_object",
        entity_id=obj.id,
        details=payload.model_dump(exclude_unset=True),
    )
    db.commit()
    db.refresh(obj)
    return _serialize_digital_object(obj)


@router.post("/{warehouse_id}/objects/{object_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_digital_object(
    warehouse_id: str,
    object_id: str,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    src = db.scalar(
        select(DigitalObject).where(
            DigitalObject.id == object_id,
            DigitalObject.warehouse_id == wh.id,
            DigitalObject.organization_id == ctx.org_id,
        )
    )
    if not src:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Digital object not found")

    # Try safe nearby offsets
    offsets = [
        (src.length_m + 1.0, 0.0),
        (0.0, src.width_m + 1.0),
        (-(src.length_m + 1.0), 0.0),
        (0.0, -(src.width_m + 1.0)),
    ]
    placed: tuple[float, float] | None = None
    for dx, dy in offsets:
        nx, ny = round(src.x + dx, 2), round(src.y + dy, 2)
        try:
            _validate_spatial_placement(db, wh, x=nx, y=ny, length_m=src.length_m, width_m=src.width_m)
            placed = (nx, ny)
            break
        except HTTPException:
            continue

    if not placed:
        raise HTTPException(status.HTTP_409_CONFLICT, "No free adjacent space available to duplicate object")

    clone = DigitalObject(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        code=f"{src.code[:48]}-{secrets.token_hex(2).upper()}",
        name=f"{src.name} (Copy)",
        object_type=src.object_type,
        sector_id=src.sector_id,
        x=placed[0],
        y=placed[1],
        z=src.z,
        rotation_deg=src.rotation_deg,
        length_m=src.length_m,
        width_m=src.width_m,
        height_m=src.height_m,
        status=src.status,
        data_source=src.data_source,
        config=dict(src.config or {}),
    )
    db.add(clone)
    db.flush()
    record_audit(
        db,
        action="digital_object.duplicated",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="digital_object",
        entity_id=clone.id,
        details={"source_id": src.id, "code": clone.code},
    )
    db.commit()
    db.refresh(clone)
    return _serialize_digital_object(clone)


@router.delete("/{warehouse_id}/objects/{object_id}")
def delete_digital_object(
    warehouse_id: str,
    object_id: str,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    obj = db.scalar(
        select(DigitalObject).where(
            DigitalObject.id == object_id,
            DigitalObject.warehouse_id == wh.id,
            DigitalObject.organization_id == ctx.org_id,
        )
    )
    if not obj:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Digital object not found")
    code = obj.code
    db.delete(obj)
    record_audit(
        db,
        action="digital_object.deleted",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="digital_object",
        entity_id=object_id,
        details={"code": code, "warehouse_id": wh.id},
    )
    db.commit()
    return {"deleted": True, "id": object_id, "code": code}


@router.get("/{warehouse_id}/layout-export")
def export_facility_layout(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    objs = db.scalars(
        select(DigitalObject).where(DigitalObject.warehouse_id == wh.id, DigitalObject.organization_id == ctx.org_id)
    ).all()
    return {
        "schema_version": "baytwin.layout.v1",
        "exported_at": utc_now().isoformat(),
        "facility": {
            "id": wh.id,
            "code": wh.code,
            "name": wh.name,
            "length_m": wh.length_m,
            "width_m": wh.width_m,
            "height_m": wh.height_m,
        },
        "objects": [_serialize_digital_object(o) for o in objs],
    }


@router.post("/{warehouse_id}/layout-import")
def import_facility_layout(
    warehouse_id: str,
    payload: LayoutImportRequest,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    created = 0
    skipped = 0
    for item in payload.objects:
        if item.object_type not in ALLOWED_OBJECT_TYPES or item.status not in ALLOWED_OBJECT_STATUSES:
            skipped += 1
            continue
        code = item.code.strip().upper()
        exists = db.scalar(select(DigitalObject).where(DigitalObject.warehouse_id == wh.id, DigitalObject.code == code))
        if exists:
            skipped += 1
            continue
        try:
            _validate_spatial_placement(db, wh, x=item.x, y=item.y, length_m=item.length_m, width_m=item.width_m)
        except HTTPException:
            skipped += 1
            continue
        db.add(
            DigitalObject(
                organization_id=ctx.org_id,
                warehouse_id=wh.id,
                code=code,
                name=item.name.strip(),
                object_type=item.object_type,
                sector_id=item.sector_id,
                x=item.x,
                y=item.y,
                z=item.z,
                rotation_deg=item.rotation_deg,
                length_m=item.length_m,
                width_m=item.width_m,
                height_m=item.height_m,
                status=item.status,
                data_source="api",
                config=item.config,
            )
        )
        db.flush()
        created += 1

    record_audit(
        db,
        action="digital_twin.layout_imported",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse",
        entity_id=wh.id,
        details={"created": created, "skipped": skipped},
    )
    db.commit()
    return {"created": created, "skipped": skipped}


@router.get("/{warehouse_id}/timeline")
def get_operational_timeline(
    warehouse_id: str,
    range_window: str = Query(default="24h", alias="range", pattern="^(24h|7d|30d)$"),
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    """Real chronological operational timeline grounded in inventory_movements, alert_events, and audit_logs."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    days = 1 if range_window == "24h" else 7 if range_window == "7d" else 30
    since = utc_now() - timedelta(days=days)

    events: list[dict] = []

    mv_rows = db.execute(
        select(InventoryMovement, Product)
        .join(Product, Product.id == InventoryMovement.product_id)
        .where(
            InventoryMovement.organization_id == ctx.org_id,
            InventoryMovement.warehouse_id == wh.id,
            InventoryMovement.created_at >= since,
        )
        .order_by(InventoryMovement.created_at.desc())
        .limit(25)
    ).all()
    for mv, prod in mv_rows:
        sign = "+" if mv.quantity_delta >= 0 else ""
        events.append(
            {
                "id": mv.id,
                "category": "inventory",
                "severity": "info",
                "title": f"{mv.movement_type.upper()} · {prod.sku} ({sign}{mv.quantity_delta})",
                "detail": mv.reason or prod.name,
                "source": "inventory_movements",
                "timestamp": mv.created_at.isoformat(),
            }
        )

    alert_rows = db.scalars(
        select(AlertEvent)
        .where(AlertEvent.organization_id == ctx.org_id, AlertEvent.created_at >= since)
        .order_by(AlertEvent.created_at.desc())
        .limit(15)
    ).all()
    for al in alert_rows:
        events.append(
            {
                "id": al.id,
                "category": "alert",
                "severity": "warning",
                "title": "IoT / Sensor Alert",
                "detail": al.message,
                "source": "alert_events",
                "timestamp": al.created_at.isoformat(),
            }
        )

    audit_rows = db.scalars(
        select(AuditLog)
        .where(AuditLog.organization_id == ctx.org_id, AuditLog.created_at >= since)
        .order_by(AuditLog.created_at.desc())
        .limit(15)
    ).all()
    for au in audit_rows:
        events.append(
            {
                "id": au.id,
                "category": "audit",
                "severity": "info",
                "title": au.action,
                "detail": f"{au.entity_type or 'system'}:{au.entity_id[:8] if au.entity_id else ''}",
                "source": "audit_logs",
                "timestamp": au.created_at.isoformat(),
            }
        )

    events.sort(key=lambda e: e["timestamp"], reverse=True)
    return {"warehouse_id": wh.id, "range": range_window, "count": len(events), "events": events[:40]}


# ---------------------------------------------------------------------------
# Floorplan / Image -> Automatic 1-to-1 3D Digital Twin Generator
# ---------------------------------------------------------------------------


class FloorplanRackSpec(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    x: float = Field(ge=0)
    y: float = Field(ge=0)
    length_m: float = Field(gt=0.3, le=100)
    depth_m: float = Field(gt=0.3, le=100)
    height_m: float = Field(default=6.0, gt=0.5, le=30)
    shelf_count: int = Field(default=4, ge=1, le=8)


class FloorplanZoneSpec(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=200)
    zone_type: str = Field(default="storage")
    x: float = Field(ge=0)
    y: float = Field(ge=0)
    length_m: float = Field(gt=0.5, le=500)
    width_m: float = Field(gt=0.5, le=500)


class FloorplanObjectSpec(BaseModel):
    code: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=200)
    object_type: str = Field(default="workstation")
    x: float = Field(ge=0)
    y: float = Field(ge=0)
    length_m: float = Field(default=2.0, gt=0.2, le=50)
    width_m: float = Field(default=2.0, gt=0.2, le=50)
    height_m: float = Field(default=2.2, gt=0.2, le=30)


class FloorplanApplyRequest(BaseModel):
    length_m: float = Field(gt=5, le=500)
    width_m: float = Field(gt=5, le=500)
    height_m: float = Field(default=10.0, gt=2, le=40)
    replace_empty_racks: bool = True
    racks: list[FloorplanRackSpec] = Field(default_factory=list, max_length=200)
    zones: list[FloorplanZoneSpec] = Field(default_factory=list, max_length=50)
    objects: list[FloorplanObjectSpec] = Field(default_factory=list, max_length=60)


@router.post("/{warehouse_id}/floorplan/analyze")
async def analyze_floorplan(
    warehouse_id: str,
    file: UploadFile = File(...),
    length_m: float = Form(default=60.0),
    width_m: float = Form(default=40.0),
    height_m: float = Form(default=10.0),
    shelf_count: int = Form(default=4),
    sensitivity: float = Form(default=0.55),
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    raw = await file.read()
    try:
        result = analyze_floorplan_image(
            raw,
            length_m=max(8.0, min(500.0, length_m)),
            width_m=max(8.0, min(500.0, width_m)),
            height_m=max(3.0, min(40.0, height_m)),
            shelf_count=max(1, min(8, shelf_count)),
            sensitivity=max(0.2, min(0.9, sensitivity)),
        )
    except FloorplanParseError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return {"warehouse_id": warehouse_id, **result}


@router.post("/{warehouse_id}/floorplan/apply", status_code=status.HTTP_201_CREATED)
def apply_floorplan(
    warehouse_id: str,
    payload: FloorplanApplyRequest,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)

    # Update physical warehouse dimensions to match the floorplan
    wh.length_m = payload.length_m
    wh.width_m = payload.width_m
    wh.height_m = payload.height_m

    removed_racks = 0
    if payload.replace_empty_racks:
        # Preserve any rack whose bins hold inventory balances or movements
        busy_bin_ids = set(
            db.scalars(select(InventoryBalance.bin_id).where(InventoryBalance.warehouse_id == wh.id)).all()
        ) | set(
            db.scalars(select(InventoryMovement.bin_id).where(InventoryMovement.warehouse_id == wh.id)).all()
        )
        existing_racks = db.scalars(select(Rack).where(Rack.warehouse_id == wh.id)).all()
        for rk in existing_racks:
            rk_bins = db.scalars(
                select(Bin.id).join(Shelf, Bin.shelf_id == Shelf.id).where(Shelf.rack_id == rk.id)
            ).all()
            if not any(bid in busy_bin_ids for bid in rk_bins):
                db.delete(rk)
                removed_racks += 1
        db.flush()

    suffix = secrets.token_hex(2).upper()
    existing_zone_codes = set(db.scalars(select(Zone.code).where(Zone.warehouse_id == wh.id)).all())
    existing_rack_codes = set(db.scalars(select(Rack.code).where(Rack.warehouse_id == wh.id)).all())
    existing_bin_codes = set(db.scalars(select(Bin.code).where(Bin.warehouse_id == wh.id)).all())
    existing_obj_codes = set(db.scalars(select(DigitalObject.code).where(DigitalObject.warehouse_id == wh.id)).all())

    created_zones: list[Zone] = []
    for z in payload.zones:
        ztype = z.zone_type if z.zone_type in {"storage", "receiving", "shipping", "staging", "safety", "cold", "hazmat", "office"} else "storage"
        zcode = z.code if z.code not in existing_zone_codes else f"{z.code}-{suffix}"
        existing_zone_codes.add(zcode)
        zone = Zone(
            organization_id=ctx.org_id,
            warehouse_id=wh.id,
            code=zcode,
            name=z.name,
            zone_type=ztype,
            x=z.x,
            y=z.y,
            length_m=z.length_m,
            width_m=z.width_m,
        )
        db.add(zone)
        created_zones.append(zone)

    if not created_zones:
        zcode = f"FP-MAIN-{suffix}"
        default_zone = Zone(
            organization_id=ctx.org_id,
            warehouse_id=wh.id,
            code=zcode,
            name="Floorplan Storage Zone",
            zone_type="storage",
            x=0.5,
            y=0.5,
            length_m=max(2.0, wh.length_m - 1.0),
            width_m=max(2.0, wh.width_m - 1.0),
        )
        db.add(default_zone)
        created_zones.append(default_zone)

    db.flush()
    primary_zone = next((z for z in created_zones if z.zone_type == "storage"), created_zones[0])

    # Create a dedicated floorplan aisle container for the detected racks
    aisle_code = f"FP-AISLE-{suffix}"
    aisle = Aisle(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        zone_id=primary_zone.id,
        code=aisle_code,
        x=wh.length_m / 2,
        y_start=1.0,
        y_end=max(2.0, wh.width_m - 1.0),
        width_m=3.0,
    )
    db.add(aisle)
    db.flush()

    racks_created = 0
    bins_created = 0
    for rk_spec in payload.racks:
        rcode = rk_spec.code if rk_spec.code not in existing_rack_codes else f"{rk_spec.code}-{suffix}"
        existing_rack_codes.add(rcode)
        rack = Rack(
            organization_id=ctx.org_id,
            warehouse_id=wh.id,
            aisle_id=aisle.id,
            code=rcode,
            side="L",
            x=rk_spec.x,
            y=rk_spec.y,
            length_m=rk_spec.length_m,
            depth_m=rk_spec.depth_m,
            height_m=rk_spec.height_m,
        )
        db.add(rack)
        db.flush()
        racks_created += 1

        level_h = rk_spec.height_m / max(1, rk_spec.shelf_count)
        for lv in range(1, rk_spec.shelf_count + 1):
            shelf = Shelf(
                organization_id=ctx.org_id,
                warehouse_id=wh.id,
                rack_id=rack.id,
                level=lv,
                z=round((lv - 1) * level_h, 2),
                max_weight_kg=1500.0,
            )
            db.add(shelf)
            db.flush()

            bcode = f"{rcode}-L{lv}"
            if bcode in existing_bin_codes:
                bcode = f"{bcode}-{suffix}"
            existing_bin_codes.add(bcode)
            db.add(
                Bin(
                    organization_id=ctx.org_id,
                    warehouse_id=wh.id,
                    zone_id=primary_zone.id,
                    shelf_id=shelf.id,
                    code=bcode,
                    position=1,
                    x=rk_spec.x + rk_spec.length_m / 2,
                    y=rk_spec.y + rk_spec.depth_m / 2,
                    z=round((lv - 1) * level_h, 2),
                    max_capacity_units=100.0,
                )
            )
            bins_created += 1

    objects_created = 0
    for obj_spec in payload.objects:
        ocode = obj_spec.code if obj_spec.code not in existing_obj_codes else f"{obj_spec.code}-{suffix}"
        existing_obj_codes.add(ocode)
        otype = obj_spec.object_type if obj_spec.object_type in ALLOWED_OBJECT_TYPES else "workstation"
        db.add(
            DigitalObject(
                organization_id=ctx.org_id,
                warehouse_id=wh.id,
                code=ocode,
                name=obj_spec.name,
                object_type=otype,
                sector_id="warehousing",
                x=obj_spec.x,
                y=obj_spec.y,
                z=0.0,
                rotation_deg=0.0,
                length_m=obj_spec.length_m,
                width_m=obj_spec.width_m,
                height_m=obj_spec.height_m,
                status="operational",
                data_source="floorplan_cv",
                config={"source": "floorplan_parser"},
            )
        )
        objects_created += 1

    wh.layout_config = {
        **(wh.layout_config or {}),
        "floorplan_applied_at": utc_now().isoformat(),
        "floorplan_racks": racks_created,
        "floorplan_zones": len(created_zones),
    }

    record_audit(
        db,
        action="digital_twin.floorplan_applied",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse",
        entity_id=wh.id,
        details={
            "racks_created": racks_created,
            "bins_created": bins_created,
            "zones_created": len(created_zones),
            "objects_created": objects_created,
            "removed_empty_racks": removed_racks,
        },
    )
    db.commit()
    return {
        "warehouse_id": wh.id,
        "zones_created": len(created_zones),
        "racks_created": racks_created,
        "bins_created": bins_created,
        "objects_created": objects_created,
        "removed_empty_racks": removed_racks,
    }


# ========= INTERACTIVE 3D WAREHOUSE BUILDER: RACK CREATE / MOVE / ROTATE / DELETE =========
class QuickRackCreate(BaseModel):
    x: float = Field(ge=0)
    y: float = Field(ge=0)
    length_m: float = Field(default=3.0, gt=0.5, le=20.0)
    depth_m: float = Field(default=1.2, gt=0.4, le=10.0)
    height_m: float = Field(default=4.5, gt=1.0, le=18.0)
    shelf_count: int = Field(default=4, ge=1, le=8)
    code: str | None = Field(default=None, max_length=40)


class QuickRackUpdate(BaseModel):
    x: float | None = Field(default=None, ge=0)
    y: float | None = Field(default=None, ge=0)
    rotate_90: bool = False


@router.post("/{warehouse_id}/racks", status_code=status.HTTP_201_CREATED)
def quick_create_rack(
    warehouse_id: str,
    payload: QuickRackCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    """Game-like 1-click 3D Rack placement: creates persisted Rack + Shelves + Addressable Bins at (x, y)."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)

    # Ensure a storage zone & aisle exist
    aisle = db.scalar(select(Aisle).where(Aisle.warehouse_id == wh.id))
    if aisle is None:
        zone = db.scalar(select(Zone).where(Zone.warehouse_id == wh.id))
        if zone is None:
            zone = Zone(
                organization_id=ctx.org_id,
                warehouse_id=wh.id,
                code="Z-BUILD",
                name="Interactive Storage Zone",
                zone_type="storage",
                x=1.0,
                y=1.0,
                length_m=max(10.0, wh.length_m - 2.0),
                width_m=max(10.0, wh.width_m - 2.0),
            )
            db.add(zone)
            db.flush()
        aisle = Aisle(
            organization_id=ctx.org_id,
            warehouse_id=wh.id,
            zone_id=zone.id,
            code="A-01",
            x=max(2.0, payload.x),
            y_start=1.0,
            y_end=max(10.0, wh.width_m - 2.0),
            width_m=3.0,
        )
        db.add(aisle)
        db.flush()

    existing_codes = set(db.scalars(select(Rack.code).where(Rack.warehouse_id == wh.id)).all())
    code = (payload.code or "").strip().upper()
    if not code or code in existing_codes:
        idx = len(existing_codes) + 1
        while f"R-{idx:03d}" in existing_codes:
            idx += 1
        code = f"R-{idx:03d}"

    clamped_x = round(min(max(0.5, payload.x), max(1.0, wh.length_m - payload.length_m - 0.5)), 2)
    clamped_y = round(min(max(0.5, payload.y), max(1.0, wh.width_m - payload.depth_m - 0.5)), 2)

    rack = Rack(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        aisle_id=aisle.id,
        code=code,
        side="L",
        x=clamped_x,
        y=clamped_y,
        length_m=payload.length_m,
        depth_m=payload.depth_m,
        height_m=payload.height_m,
    )
    db.add(rack)
    db.flush()

    existing_bin_codes = set(db.scalars(select(Bin.code).where(Bin.warehouse_id == wh.id)).all())
    bins_created = 0
    for lv in range(1, payload.shelf_count + 1):
        z_h = round((lv - 1) * (payload.height_m / payload.shelf_count) + 0.2, 2)
        shelf = Shelf(
            organization_id=ctx.org_id,
            warehouse_id=wh.id,
            rack_id=rack.id,
            level=lv,
            z=z_h,
        )
        db.add(shelf)
        db.flush()
        for pos in (1, 2):
            bcode = f"{code}-S{lv}-B{pos}"
            if bcode in existing_bin_codes:
                bcode = f"{bcode}-{rack.id[:4].upper()}"
            existing_bin_codes.add(bcode)
            db.add(
                Bin(
                    organization_id=ctx.org_id,
                    warehouse_id=wh.id,
                    zone_id=aisle.zone_id,
                    shelf_id=shelf.id,
                    code=bcode,
                    position=pos,
                    x=round(clamped_x + (pos - 0.5) * (payload.length_m / 2), 2),
                    y=round(clamped_y + payload.depth_m / 2, 2),
                    z=z_h,
                    max_capacity_units=100.0,
                )
            )
            bins_created += 1

    record_audit(
        db,
        action="digital_twin.rack_created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="rack",
        entity_id=rack.id,
        details={"code": rack.code, "x": clamped_x, "y": clamped_y, "bins": bins_created},
    )
    db.commit()
    return {
        "id": rack.id,
        "code": rack.code,
        "x": rack.x,
        "y": rack.y,
        "length_m": rack.length_m,
        "depth_m": rack.depth_m,
        "height_m": rack.height_m,
        "bins_created": bins_created,
    }


@router.patch("/{warehouse_id}/racks/{rack_id}")
def quick_update_rack(
    warehouse_id: str,
    rack_id: str,
    payload: QuickRackUpdate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    """Move or rotate a 3D rack in real time and keep all child Bin coordinates synchronized."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    rack = db.scalar(select(Rack).where(Rack.id == rack_id, Rack.warehouse_id == wh.id, Rack.organization_id == ctx.org_id))
    if not rack:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rack not found")

    if payload.rotate_90:
        rack.length_m, rack.depth_m = rack.depth_m, rack.length_m
    if payload.x is not None:
        rack.x = round(min(max(0.5, payload.x), max(1.0, wh.length_m - rack.length_m - 0.5)), 2)
    if payload.y is not None:
        rack.y = round(min(max(0.5, payload.y), max(1.0, wh.width_m - rack.depth_m - 0.5)), 2)

    shelves = db.scalars(select(Shelf).where(Shelf.rack_id == rack.id)).all()
    shelf_ids = [s.id for s in shelves]
    if shelf_ids:
        child_bins = db.scalars(select(Bin).where(Bin.shelf_id.in_(shelf_ids))).all()
        for b in child_bins:
            b.x = round(rack.x + (b.position - 0.5) * (rack.length_m / 2), 2)
            b.y = round(rack.y + rack.depth_m / 2, 2)

    record_audit(
        db,
        action="digital_twin.rack_moved",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="rack",
        entity_id=rack.id,
        details={"code": rack.code, "x": rack.x, "y": rack.y, "rotate_90": payload.rotate_90},
    )
    db.commit()
    return {"id": rack.id, "code": rack.code, "x": rack.x, "y": rack.y, "length_m": rack.length_m, "depth_m": rack.depth_m}


@router.delete("/{warehouse_id}/racks/{rack_id}")
def quick_delete_rack(
    warehouse_id: str,
    rack_id: str,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    """Safely delete an empty 3D rack (blocked with 409 if rack still contains live inventory)."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    rack = db.scalar(select(Rack).where(Rack.id == rack_id, Rack.warehouse_id == wh.id, Rack.organization_id == ctx.org_id))
    if not rack:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rack not found")

    shelves = db.scalars(select(Shelf).where(Shelf.rack_id == rack.id)).all()
    shelf_ids = [s.id for s in shelves]
    if shelf_ids:
        bin_ids = list(db.scalars(select(Bin.id).where(Bin.shelf_id.in_(shelf_ids))).all())
        if bin_ids:
            live_qty = db.scalar(
                select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(
                    InventoryBalance.bin_id.in_(bin_ids),
                    InventoryBalance.quantity_on_hand > 0,
                )
            )
            if live_qty and float(live_qty) > 0:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    f"Rack {rack.code} still contains {round(float(live_qty), 2)} units of live stock. Empty it before deleting.",
                )

    rack_code = rack.code
    db.delete(rack)
    record_audit(
        db,
        action="digital_twin.rack_deleted",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="rack",
        entity_id=rack_id,
        details={"code": rack_code},
    )
    db.commit()
    return {"deleted": True, "id": rack_id, "code": rack_code}


# ========= EXECUTIVE WAREHOUSE ANALYSIS REPORT (Patron / Yönetici Özet & Döküman API) =========
@router.get("/{warehouse_id}/executive-report")
def get_warehouse_executive_report(
    warehouse_id: str,
    slow_days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    """Real-time executive warehouse analysis: inbound, outbound, low-stock, slow-moving (dead) stock,
    expiry risks, capacity summary, and actionable recommendations for PDF/CSV export."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    now = utc_now()
    since_7d = now - timedelta(days=7)
    since_30d = now - timedelta(days=30)
    today = now.date()

    # Map bins -> rack_id / rack_code
    shelves = db.scalars(select(Shelf).where(Shelf.warehouse_id == wh.id)).all()
    shelf_to_rack = {s.id: s.rack_id for s in shelves}
    racks = db.scalars(select(Rack).where(Rack.warehouse_id == wh.id)).all()
    rack_map = {r.id: r for r in racks}
    bins = db.scalars(select(Bin).where(Bin.warehouse_id == wh.id)).all()
    total_capacity = sum(float(b.max_capacity_units or 0) for b in bins)

    # Active balances with product + batch
    bal_rows = db.execute(
        select(InventoryBalance, Product, Bin, Batch)
        .join(Product, Product.id == InventoryBalance.product_id)
        .join(Bin, Bin.id == InventoryBalance.bin_id)
        .outerjoin(Batch, Batch.id == InventoryBalance.batch_id)
        .where(
            InventoryBalance.organization_id == ctx.org_id,
            InventoryBalance.warehouse_id == wh.id,
        )
    ).all()

    total_on_hand = 0.0
    total_stock_value = 0.0
    low_stock_items: list[dict] = []
    slow_moving_items: list[dict] = []
    expiry_risk_items: list[dict] = []
    seen_low_skus: set[str] = set()

    # Sum available stock per product in this warehouse
    prod_avail_map: dict[str, float] = {}
    for bal, prod, _b, _batch in bal_rows:
        prod_avail_map[prod.id] = prod_avail_map.get(prod.id, 0.0) + float(bal.quantity_available)

    for bal, prod, b, batch in bal_rows:
        qty = float(bal.quantity_on_hand)
        if qty <= 0:
            continue
        total_on_hand += qty
        val = round(qty * float(prod.unit_cost or 0.0), 2)
        total_stock_value += val
        rack_id = shelf_to_rack.get(b.shelf_id) if b.shelf_id else None
        rack_obj = rack_map.get(rack_id) if rack_id else None

        # Low stock check
        threshold = max(float(prod.min_stock or 0), float(prod.reorder_point or 0))
        if threshold > 0 and prod_avail_map.get(prod.id, 0.0) < threshold and prod.sku not in seen_low_skus:
            seen_low_skus.add(prod.sku)
            low_stock_items.append(
                {
                    "product_id": prod.id,
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "available": round(prod_avail_map.get(prod.id, 0.0), 2),
                    "min_stock": threshold,
                    "suggested_order": max(1.0, round(threshold * 2 - prod_avail_map.get(prod.id, 0.0), 2)),
                    "bin_code": b.code,
                    "rack_id": rack_id,
                    "rack_code": rack_obj.code if rack_obj else None,
                }
            )

        # Slow-moving / stagnant stock check
        last_mv = bal.last_movement_at or bal.created_at
        if last_mv.tzinfo is None:
            last_mv = last_mv.replace(tzinfo=UTC)
        days_idle = max(0, (now - last_mv).days)
        if days_idle >= slow_days:
            slow_moving_items.append(
                {
                    "product_id": prod.id,
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "quantity_on_hand": round(qty, 2),
                    "stock_value": val,
                    "days_idle": days_idle,
                    "bin_code": b.code,
                    "rack_id": rack_id,
                    "rack_code": rack_obj.code if rack_obj else None,
                }
            )

        # Expiry risk check (expired or <= 30 days)
        if batch and batch.expires_on:
            days_left = (batch.expires_on - today).days
            if days_left <= 30:
                expiry_risk_items.append(
                    {
                        "product_id": prod.id,
                        "sku": prod.sku,
                        "product_name": prod.name,
                        "batch_number": batch.batch_number,
                        "expires_on": batch.expires_on.isoformat(),
                        "days_left": days_left,
                        "quantity_on_hand": round(qty, 2),
                        "bin_code": b.code,
                        "rack_id": rack_id,
                        "rack_code": rack_obj.code if rack_obj else None,
                    }
                )

    # Recent movements (last 30 days) for Inbound / Outbound metrics
    mv_rows = db.execute(
        select(InventoryMovement, Product, Bin)
        .join(Product, Product.id == InventoryMovement.product_id)
        .join(Bin, Bin.id == InventoryMovement.bin_id)
        .where(
            InventoryMovement.organization_id == ctx.org_id,
            InventoryMovement.warehouse_id == wh.id,
            InventoryMovement.created_at >= since_30d,
        )
        .order_by(InventoryMovement.created_at.desc())
        .limit(200)
    ).all()

    inbound_7d_qty = 0.0
    outbound_7d_qty = 0.0
    inbound_30d_qty = 0.0
    outbound_30d_qty = 0.0
    recent_inbound: list[dict] = []
    recent_outbound: list[dict] = []

    for mv, prod, b in mv_rows:
        mv_dt = mv.created_at
        if mv_dt.tzinfo is None:
            mv_dt = mv_dt.replace(tzinfo=UTC)
        is_7d = mv_dt >= since_7d
        row_dict = {
            "id": mv.id,
            "sku": prod.sku,
            "product_name": prod.name,
            "quantity": round(abs(float(mv.quantity_delta)), 2),
            "bin_code": b.code,
            "rack_id": shelf_to_rack.get(b.shelf_id) if b.shelf_id else None,
            "reason": mv.reason,
            "created_at": mv.created_at.isoformat(),
        }
        if mv.quantity_delta > 0:
            inbound_30d_qty += float(mv.quantity_delta)
            if is_7d:
                inbound_7d_qty += float(mv.quantity_delta)
            if len(recent_inbound) < 10:
                recent_inbound.append(row_dict)
        elif mv.quantity_delta < 0:
            outbound_30d_qty += abs(float(mv.quantity_delta))
            if is_7d:
                outbound_7d_qty += abs(float(mv.quantity_delta))
            if len(recent_outbound) < 10:
                recent_outbound.append(row_dict)

    util_pct = round((total_on_hand / total_capacity * 100.0) if total_capacity > 0 else 0.0, 1)
    recommendations: list[dict] = []
    if expiry_risk_items:
        recommendations.append(
            {
                "severity": "critical",
                "title_tr": f"{len(expiry_risk_items)} partide SKT riski var",
                "title_en": f"{len(expiry_risk_items)} batch(es) have expiry risk",
                "action_tr": "FEFO önceliğiyle sevkiyata alın veya SKT geçenleri karantinaya ayırın.",
                "action_en": "Prioritize FEFO dispatch or quarantine expired batches immediately.",
            }
        )
    if low_stock_items:
        recommendations.append(
            {
                "severity": "warning",
                "title_tr": f"{len(low_stock_items)} ürün kritik stok seviyesinin altında",
                "title_en": f"{len(low_stock_items)} product(s) below minimum stock",
                "action_tr": "Envanter → Satın Alma & İkmal sekmesinden tek tıkla tedarik siparişi oluşturun.",
                "action_en": "Generate a 1-click purchase order from Inventory → Auto Replenishment.",
            }
        )
    if slow_moving_items:
        recommendations.append(
            {
                "severity": "info",
                "title_tr": f"{len(slow_moving_items)} ürün {slow_days}+ gündür hareketsiz",
                "title_en": f"{len(slow_moving_items)} item(s) idle for {slow_days}+ days",
                "action_tr": "Raf alanını açmak için bu ürünleri arka koridora taşıyın veya kampanya planlayın.",
                "action_en": "Relocate idle stock to deep storage or schedule clearance to free prime racks.",
            }
        )
    if not recommendations:
        recommendations.append(
            {
                "severity": "ok",
                "title_tr": "Depo operasyonları dengeli görünüyor",
                "title_en": "Warehouse operations look healthy",
                "action_tr": "Kritik SKT, eksi stok veya aşırı doluluk uyarısı tespit edilmedi.",
                "action_en": "No expiry, stockout, or overcapacity bottlenecks detected.",
            }
        )

    return {
        "generated_at": now.isoformat(),
        "warehouse": {
            "id": wh.id,
            "code": wh.code,
            "name": wh.name,
            "total_racks": len(racks),
            "total_bins": len(bins),
            "total_capacity": round(total_capacity, 2),
            "total_on_hand": round(total_on_hand, 2),
            "utilization_pct": util_pct,
            "total_stock_value": round(total_stock_value, 2),
        },
        "summary": {
            "inbound_7d_qty": round(inbound_7d_qty, 2),
            "outbound_7d_qty": round(outbound_7d_qty, 2),
            "inbound_30d_qty": round(inbound_30d_qty, 2),
            "outbound_30d_qty": round(outbound_30d_qty, 2),
            "low_stock_count": len(low_stock_items),
            "slow_moving_count": len(slow_moving_items),
            "expiry_risk_count": len(expiry_risk_items),
        },
        "recent_inbound": recent_inbound,
        "recent_outbound": recent_outbound,
        "low_stock_items": low_stock_items,
        "slow_moving_items": slow_moving_items,
        "expiry_risk_items": expiry_risk_items,
        "recommendations": recommendations,
    }


@router.get("/{warehouse_id}/daily-brief")
def get_daily_owner_brief(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    """Ready-to-send morning executive summary for WhatsApp / Email / SMS."""
    report = get_warehouse_executive_report(warehouse_id=warehouse_id, slow_days=30, ctx=ctx, db=db)
    wh = report["warehouse"]
    s = report["summary"]
    brief_tr = (
        f"📦 *BayTwin Günlük Depo Özeti — {wh['name']}*\n"
        f"• Doluluk: %{wh['utilization_pct']} ({wh['total_on_hand']:g} adet / {wh['total_racks']} raf)\n"
        f"• Toplam Stok Değeri: {wh['total_stock_value']:,.2f}\n"
        f"• Son 7 Gün: +{s['inbound_7d_qty']:g} giren / -{s['outbound_7d_qty']:g} çıkan\n"
        f"• Kritik Azalan Ürün: {s['low_stock_count']} SKU\n"
        f"• SKT Riskli Parti: {s['expiry_risk_count']} parti\n"
        f"• Uzun Süredir Duran (30g+): {s['slow_moving_count']} SKU"
    )
    brief_en = (
        f"📦 *BayTwin Daily Warehouse Brief — {wh['name']}*\n"
        f"• Occupancy: {wh['utilization_pct']}% ({wh['total_on_hand']:g} units / {wh['total_racks']} racks)\n"
        f"• Total Stock Value: {wh['total_stock_value']:,.2f}\n"
        f"• Last 7d: +{s['inbound_7d_qty']:g} inbound / -{s['outbound_7d_qty']:g} outbound\n"
        f"• Critical Low Stock: {s['low_stock_count']} SKUs\n"
        f"• Expiry Risk Batches: {s['expiry_risk_count']}\n"
        f"• Slow-Moving (30d+): {s['slow_moving_count']} SKUs"
    )
    from urllib.parse import quote

    return {
        "warehouse_id": wh["id"],
        "warehouse_name": wh["name"],
        "generated_at": report["generated_at"],
        "brief_tr": brief_tr,
        "brief_en": brief_en,
        "whatsapp_url_tr": f"https://wa.me/?text={quote(brief_tr)}",
        "whatsapp_url_en": f"https://wa.me/?text={quote(brief_en)}",
        "summary": s,
    }


@router.get("/{warehouse_id}/storage-billing")
def get_3pl_storage_billing(
    warehouse_id: str,
    days: int = Query(default=30, ge=1, le=365),
    daily_pallet_rate: float = Query(default=120.0, gt=0, le=100000),
    currency: str = Query(default="TRY", min_length=3, max_length=6),
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    """3PL Pallet-Day Storage Billing (Palet/Gün Hakediş Raporu) grouped by zone."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    zones = {z.id: z for z in db.scalars(select(Zone).where(Zone.warehouse_id == wh.id)).all()}
    bins = db.scalars(select(Bin).where(Bin.warehouse_id == wh.id)).all()
    bin_zone = {b.id: b.zone_id for b in bins}
    balances = db.scalars(
        select(InventoryBalance).where(
            InventoryBalance.organization_id == ctx.org_id,
            InventoryBalance.warehouse_id == wh.id,
            InventoryBalance.quantity_on_hand > 0,
        )
    ).all()

    occupied_bins_by_zone: dict[str, set[str]] = {}
    units_by_zone: dict[str, float] = {}
    for bal in balances:
        zid = bin_zone.get(bal.bin_id) or "unassigned"
        occupied_bins_by_zone.setdefault(zid, set()).add(bal.bin_id)
        units_by_zone[zid] = units_by_zone.get(zid, 0.0) + float(bal.quantity_on_hand)

    breakdown = []
    total_pallets = 0
    for zid, bset in occupied_bins_by_zone.items():
        z = zones.get(zid)
        pallets = len(bset)
        total_pallets += pallets
        pallet_days = pallets * days
        amount = round(pallet_days * daily_pallet_rate, 2)
        breakdown.append(
            {
                "zone_id": zid,
                "zone_name": z.name if z else "Genel Depo Alanı",
                "occupied_pallets": pallets,
                "total_units": round(units_by_zone.get(zid, 0.0), 2),
                "pallet_days": pallet_days,
                "billable_amount": amount,
            }
        )

    total_pallet_days = total_pallets * days
    total_amount = round(total_pallet_days * daily_pallet_rate, 2)
    return {
        "warehouse_id": wh.id,
        "warehouse_name": wh.name,
        "billing_days": days,
        "daily_pallet_rate": daily_pallet_rate,
        "currency": currency.upper(),
        "occupied_pallets": total_pallets,
        "total_pallet_days": total_pallet_days,
        "total_billable_amount": total_amount,
        "by_zone": breakdown,
    }


def _sign_share_payload(org_id: str, warehouse_id: str, exp_ts: int) -> str:
    import base64
    import hashlib
    import hmac

    from app.core.config import get_settings

    settings = get_settings()

    raw = f"{org_id}:{warehouse_id}:{exp_ts}"
    sig = hmac.new(settings.SECRET_KEY.encode(), raw.encode(), hashlib.sha256).hexdigest()[:24]
    token_raw = f"{raw}:{sig}".encode()
    return base64.urlsafe_b64encode(token_raw).decode().rstrip("=")


@router.post("/{warehouse_id}/share-link")
def create_readonly_share_link(
    warehouse_id: str,
    expires_in_hours: int = Query(default=72, ge=1, le=720),
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    """Create a time-limited, read-only 3PL customer share token for a warehouse."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    exp_dt = utc_now() + timedelta(hours=expires_in_hours)
    exp_ts = int(exp_dt.timestamp())
    token = _sign_share_payload(ctx.org_id, wh.id, exp_ts)
    return {
        "warehouse_id": wh.id,
        "warehouse_name": wh.name,
        "token": token,
        "expires_at": exp_dt.isoformat(),
        "api_path": f"/api/v1/digital-twin/shared/{token}",
    }


@router.get("/shared/{token}")
def get_shared_readonly_snapshot(token: str, db: Session = Depends(get_db)):
    """Public read-only warehouse snapshot validated via HMAC token (no private costs exposed)."""
    import base64
    import hashlib
    import hmac

    from app.core.config import get_settings

    settings = get_settings()

    try:
        padded = token + "=" * (-len(token) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode()).decode()
        org_id, wh_id, exp_str, sig = decoded.split(":")
        exp_ts = int(exp_str)
    except Exception as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid share token") from exc

    expected = hmac.new(settings.SECRET_KEY.encode(), f"{org_id}:{wh_id}:{exp_ts}".encode(), hashlib.sha256).hexdigest()[:24]
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Share token signature invalid")
    if int(utc_now().timestamp()) > exp_ts:
        raise HTTPException(status.HTTP_410_GONE, "Share link has expired")

    wh = db.scalar(select(Warehouse).where(Warehouse.id == wh_id, Warehouse.organization_id == org_id))
    if not wh:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Warehouse not found")

    bins = db.scalars(select(Bin).where(Bin.warehouse_id == wh.id)).all()
    total_cap = sum(float(b.max_capacity_units or 0.0) for b in bins)
    balances = db.scalars(
        select(InventoryBalance).where(
            InventoryBalance.organization_id == org_id,
            InventoryBalance.warehouse_id == wh.id,
            InventoryBalance.quantity_on_hand > 0,
        )
    ).all()
    total_on_hand = sum(float(b.quantity_on_hand) for b in balances)
    util_pct = round((total_on_hand / total_cap * 100.0) if total_cap > 0 else 0.0, 1)
    return {
        "read_only": True,
        "warehouse": {
            "id": wh.id,
            "code": wh.code,
            "name": wh.name,
            "total_bins": len(bins),
            "occupied_bins": len({b.bin_id for b in balances}),
            "total_on_hand": round(total_on_hand, 2),
            "utilization_pct": util_pct,
        },
        "expires_at": datetime.fromtimestamp(exp_ts, tz=UTC).isoformat(),
    }
