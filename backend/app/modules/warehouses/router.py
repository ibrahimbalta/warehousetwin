from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.db.session import get_db
from app.modules.billing.plans import enforce_warehouse_limit
from app.modules.inventory.models import InventoryBalance
from app.modules.warehouses.models import ZONE_TYPES, Aisle, Bin, Rack, Shelf, Warehouse, Zone
from app.modules.warehouses.service import ensure_warehouse_access, generate_standard_layout

router = APIRouter(tags=["Warehouses & Locations"])


class WarehouseCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=200)
    address: str | None = None
    country: str | None = Field(default="US", max_length=2)
    timezone: str = Field(default="UTC", max_length=64)
    length_m: float = Field(gt=5, le=500, default=60)
    width_m: float = Field(gt=5, le=500, default=40)
    height_m: float = Field(gt=2, le=50, default=12)
    manager_user_id: str | None = None
    auto_generate_layout: bool = True
    aisle_count: int = Field(default=3, ge=1, le=20)
    aisle_width_m: float = Field(default=3.2, ge=1.5, le=10)
    racks_per_aisle_side: int = Field(default=4, ge=1, le=20)
    shelf_count: int = Field(default=4, ge=1, le=10)


class WarehouseUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    address: str | None = None
    country: str | None = Field(default=None, max_length=2)
    timezone: str | None = Field(default=None, max_length=64)
    length_m: float | None = Field(default=None, gt=5, le=500)
    width_m: float | None = Field(default=None, gt=5, le=500)
    height_m: float | None = Field(default=None, gt=2, le=50)
    manager_user_id: str | None = None
    is_active: bool | None = None


class ZoneCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=200)
    zone_type: str = "storage"
    x: float = 0
    y: float = 0
    length_m: float = Field(gt=1)
    width_m: float = Field(gt=1)
    restrictions: dict | None = None


class AisleCreate(BaseModel):
    zone_id: str
    code: str = Field(min_length=2, max_length=40)
    x: float
    y_start: float
    y_end: float
    width_m: float = Field(gt=1, default=3.0)
    one_way: bool = False


class RackCreate(BaseModel):
    aisle_id: str
    code: str = Field(min_length=2, max_length=40)
    side: str = Field(default="L", pattern="^[LR]$")
    x: float
    y: float
    length_m: float = Field(gt=0.5, default=2.8)
    depth_m: float = Field(gt=0.4, default=1.2)
    height_m: float = Field(gt=1, default=8.0)
    shelf_count: int = Field(default=4, ge=1, le=12)
    bins_per_shelf: int = Field(default=2, ge=1, le=6)
    bin_capacity: float = Field(default=120, gt=0)


class BinCreate(BaseModel):
    zone_id: str | None = None
    shelf_id: str | None = None
    code: str = Field(min_length=2, max_length=60)
    position: int = 1
    x: float = 0
    y: float = 0
    z: float = 0
    max_capacity_units: float = Field(gt=0, default=100)
    restrictions: dict | None = None


class BinUpdate(BaseModel):
    max_capacity_units: float | None = Field(default=None, gt=0)
    restrictions: dict | None = None
    is_active: bool | None = None


@router.get("/warehouses")
def list_warehouses(ctx: TenantContext = Depends(require("warehouse:read")), db: Session = Depends(get_db)):
    warehouses = db.scalars(
        select(Warehouse).where(Warehouse.organization_id == ctx.org_id).order_by(Warehouse.created_at)
    ).all()
    results = []
    for wh in warehouses:
        if not ctx.can_access_warehouse(wh.id):
            continue
        bin_count = db.scalar(select(func.count(Bin.id)).where(Bin.warehouse_id == wh.id)) or 0
        total_cap = db.scalar(select(func.coalesce(func.sum(Bin.max_capacity_units), 0.0)).where(Bin.warehouse_id == wh.id)) or 0.0
        total_qty = (
            db.scalar(select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(InventoryBalance.warehouse_id == wh.id))
            or 0.0
        )
        util = round((total_qty / total_cap * 100.0) if total_cap > 0 else 0.0, 2)
        results.append(
            {
                "id": wh.id,
                "code": wh.code,
                "name": wh.name,
                "address": wh.address,
                "country": wh.country,
                "timezone": wh.timezone,
                "length_m": wh.length_m,
                "width_m": wh.width_m,
                "height_m": wh.height_m,
                "manager_user_id": wh.manager_user_id,
                "is_active": wh.is_active,
                "bin_count": bin_count,
                "total_capacity_units": round(total_cap, 2),
                "total_on_hand": round(total_qty, 2),
                "utilization_pct": util,
                "created_at": wh.created_at,
            }
        )
    return results


@router.post("/warehouses", status_code=status.HTTP_201_CREATED)
def create_warehouse(
    payload: WarehouseCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    enforce_warehouse_limit(db, ctx.org_id)
    dup = db.scalar(select(Warehouse).where(Warehouse.organization_id == ctx.org_id, Warehouse.code == payload.code.upper()))
    if dup:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Warehouse code {payload.code} already exists")

    wh = Warehouse(
        organization_id=ctx.org_id,
        code=payload.code.upper(),
        name=payload.name,
        address=payload.address,
        country=payload.country,
        timezone=payload.timezone,
        length_m=payload.length_m,
        width_m=payload.width_m,
        height_m=payload.height_m,
        manager_user_id=payload.manager_user_id,
    )
    db.add(wh)
    db.flush()

    layout_stats = None
    if payload.auto_generate_layout:
        layout_stats = generate_standard_layout(
            db,
            org_id=ctx.org_id,
            warehouse=wh,
            aisle_count=payload.aisle_count,
            aisle_width_m=payload.aisle_width_m,
            racks_per_aisle_side=payload.racks_per_aisle_side,
            shelf_count=payload.shelf_count,
        )

    record_audit(
        db,
        action="warehouse.created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse",
        entity_id=wh.id,
        details={"code": wh.code, "layout": layout_stats},
    )
    db.commit()
    return {"id": wh.id, "code": wh.code, "name": wh.name, "layout": layout_stats}


@router.get("/warehouses/{warehouse_id}")
def get_warehouse(
    warehouse_id: str,
    ctx: TenantContext = Depends(require("warehouse:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    zones = db.scalars(select(Zone).where(Zone.warehouse_id == wh.id).order_by(Zone.code)).all()
    aisles = db.scalars(select(Aisle).where(Aisle.warehouse_id == wh.id).order_by(Aisle.code)).all()
    racks = db.scalars(select(Rack).where(Rack.warehouse_id == wh.id).order_by(Rack.code)).all()
    return {
        "id": wh.id,
        "code": wh.code,
        "name": wh.name,
        "address": wh.address,
        "country": wh.country,
        "timezone": wh.timezone,
        "length_m": wh.length_m,
        "width_m": wh.width_m,
        "height_m": wh.height_m,
        "manager_user_id": wh.manager_user_id,
        "is_active": wh.is_active,
        "zones": [{"id": z.id, "code": z.code, "name": z.name, "zone_type": z.zone_type, "x": z.x, "y": z.y, "length_m": z.length_m, "width_m": z.width_m, "restrictions": z.restrictions} for z in zones],
        "aisles": [{"id": a.id, "zone_id": a.zone_id, "code": a.code, "x": a.x, "y_start": a.y_start, "y_end": a.y_end, "width_m": a.width_m} for a in aisles],
        "racks": [{"id": r.id, "aisle_id": r.aisle_id, "code": r.code, "side": r.side, "x": r.x, "y": r.y, "length_m": r.length_m, "depth_m": r.depth_m, "height_m": r.height_m} for r in racks],
    }


@router.patch("/warehouses/{warehouse_id}")
def update_warehouse(
    warehouse_id: str,
    payload: WarehouseUpdate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(wh, k, v)
    record_audit(db, action="warehouse.updated", organization_id=ctx.org_id, user_id=ctx.user.id, entity_type="warehouse", entity_id=wh.id)
    db.commit()
    return {"id": wh.id, "code": wh.code, "name": wh.name, "length_m": wh.length_m, "width_m": wh.width_m, "height_m": wh.height_m}


@router.delete("/warehouses/{warehouse_id}")
def delete_warehouse(
    warehouse_id: str,
    confirm_code: str = Query(..., description="Must match the warehouse code to confirm deletion"),
    ctx: TenantContext = Depends(require("warehouse:delete")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    if confirm_code.strip().upper() != wh.code.upper():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Confirmation code does not match warehouse code")
    stock_qty = db.scalar(
        select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(InventoryBalance.warehouse_id == wh.id)
    ) or 0.0
    if stock_qty > 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cannot delete warehouse while inventory stock > 0")
    record_audit(db, action="warehouse.deleted", organization_id=ctx.org_id, user_id=ctx.user.id, entity_type="warehouse", entity_id=wh.id, details={"code": wh.code})
    db.delete(wh)
    db.commit()
    return {"deleted": True, "code": wh.code}


@router.post("/warehouses/{warehouse_id}/zones", status_code=status.HTTP_201_CREATED)
def create_zone(
    warehouse_id: str,
    payload: ZoneCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    if payload.zone_type not in ZONE_TYPES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"zone_type must be one of {sorted(ZONE_TYPES)}")
    if db.scalar(select(Zone).where(Zone.warehouse_id == wh.id, Zone.code == payload.code.upper())):
        raise HTTPException(status.HTTP_409_CONFLICT, "Zone code already exists in warehouse")
    z = Zone(organization_id=ctx.org_id, warehouse_id=wh.id, **{**payload.model_dump(), "code": payload.code.upper()})
    db.add(z)
    db.commit()
    return {"id": z.id, "code": z.code, "name": z.name, "zone_type": z.zone_type}


@router.post("/warehouses/{warehouse_id}/aisles", status_code=status.HTTP_201_CREATED)
def create_aisle(
    warehouse_id: str,
    payload: AisleCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    zone = db.scalar(select(Zone).where(Zone.id == payload.zone_id, Zone.warehouse_id == wh.id))
    if not zone:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Zone not found in warehouse")
    a = Aisle(organization_id=ctx.org_id, warehouse_id=wh.id, **{**payload.model_dump(), "code": payload.code.upper()})
    db.add(a)
    db.commit()
    return {"id": a.id, "code": a.code}


@router.post("/warehouses/{warehouse_id}/racks", status_code=status.HTTP_201_CREATED)
def create_rack(
    warehouse_id: str,
    payload: RackCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    aisle = db.scalar(select(Aisle).where(Aisle.id == payload.aisle_id, Aisle.warehouse_id == wh.id))
    if not aisle:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Aisle not found in warehouse")
    rack_code = payload.code.upper()
    if db.scalar(select(Rack).where(Rack.warehouse_id == wh.id, Rack.code == rack_code)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Rack code already exists in warehouse")
    rack = Rack(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        aisle_id=aisle.id,
        code=rack_code,
        side=payload.side,
        x=payload.x,
        y=payload.y,
        length_m=payload.length_m,
        depth_m=payload.depth_m,
        height_m=payload.height_m,
    )
    db.add(rack)
    db.flush()

    step = payload.height_m / payload.shelf_count
    created_bins = 0
    for lvl in range(1, payload.shelf_count + 1):
        z = round((lvl - 1) * step + 0.15, 2)
        shelf = Shelf(organization_id=ctx.org_id, warehouse_id=wh.id, rack_id=rack.id, level=lvl, z=z)
        db.add(shelf)
        db.flush()
        for pos in range(1, payload.bins_per_shelf + 1):
            offset_y = ((pos - 0.5) / payload.bins_per_shelf - 0.5) * payload.length_m
            db.add(
                Bin(
                    organization_id=ctx.org_id,
                    warehouse_id=wh.id,
                    zone_id=aisle.zone_id,
                    shelf_id=shelf.id,
                    code=f"{rack_code}-S{lvl}-B{pos}",
                    position=pos,
                    x=payload.x,
                    y=round(payload.y + offset_y, 2),
                    z=z,
                    max_capacity_units=payload.bin_capacity,
                )
            )
            created_bins += 1
    db.commit()
    return {"id": rack.id, "code": rack.code, "bins_created": created_bins}


@router.get("/warehouses/{warehouse_id}/bins")
def list_bins(
    warehouse_id: str,
    zone_id: str | None = None,
    q: str | None = None,
    ctx: TenantContext = Depends(require("warehouse:read")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    stmt = select(Bin).where(Bin.warehouse_id == wh.id)
    if zone_id:
        stmt = stmt.where(Bin.zone_id == zone_id)
    if q:
        stmt = stmt.where(Bin.code.ilike(f"%{q}%"))
    bins = db.scalars(stmt.order_by(Bin.code)).all()

    bal_rows = db.execute(
        select(
            InventoryBalance.bin_id,
            func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0),
            func.coalesce(func.sum(InventoryBalance.quantity_reserved), 0.0),
        )
        .where(InventoryBalance.warehouse_id == wh.id)
        .group_by(InventoryBalance.bin_id)
    ).all()
    bal_map = {bid: (float(on_hand), float(res)) for bid, on_hand, res in bal_rows}

    return [
        {
            "id": b.id,
            "code": b.code,
            "zone_id": b.zone_id,
            "shelf_id": b.shelf_id,
            "x": b.x,
            "y": b.y,
            "z": b.z,
            "max_capacity_units": b.max_capacity_units,
            "on_hand": bal_map.get(b.id, (0.0, 0.0))[0],
            "reserved": bal_map.get(b.id, (0.0, 0.0))[1],
            "utilization_pct": round(bal_map.get(b.id, (0.0, 0.0))[0] / b.max_capacity_units * 100.0, 1)
            if b.max_capacity_units > 0
            else 0.0,
            "restrictions": b.restrictions,
            "is_active": b.is_active,
        }
        for b in bins
    ]


@router.post("/warehouses/{warehouse_id}/bins", status_code=status.HTTP_201_CREATED)
def create_bin(
    warehouse_id: str,
    payload: BinCreate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    code = payload.code.upper()
    if db.scalar(select(Bin).where(Bin.warehouse_id == wh.id, Bin.code == code)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Bin code {code} already exists in warehouse")
    b = Bin(organization_id=ctx.org_id, warehouse_id=wh.id, **{**payload.model_dump(), "code": code})
    db.add(b)
    db.commit()
    return {"id": b.id, "code": b.code, "max_capacity_units": b.max_capacity_units}


@router.patch("/bins/{bin_id}")
def update_bin(
    bin_id: str,
    payload: BinUpdate,
    ctx: TenantContext = Depends(require("warehouse:write")),
    db: Session = Depends(get_db),
):
    b = db.scalar(select(Bin).where(Bin.id == bin_id, Bin.organization_id == ctx.org_id))
    if not b:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bin not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(b, k, v)
    db.commit()
    return {"id": b.id, "code": b.code, "max_capacity_units": b.max_capacity_units, "restrictions": b.restrictions, "is_active": b.is_active}
