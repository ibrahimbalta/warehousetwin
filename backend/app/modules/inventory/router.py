import json
import math
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.db.session import get_db
from app.modules.inventory.models import (
    Batch,
    ImportJob,
    InventoryBalance,
    InventoryMovement,
    Product,
    ProductCategory,
    SerialNumber,
)
from app.modules.inventory.service import apply_stock_movement, run_import
from app.modules.orders.models import Order, OrderLine
from app.modules.warehouses.models import Bin, Warehouse
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(tags=["Products & Inventory"])


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    parent_id: str | None = None


class UomConversion(BaseModel):
    unit: str = Field(min_length=1, max_length=24)
    factor: float = Field(gt=0)


class ProductCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=250)
    description: str | None = None
    barcode: str | None = None
    category_id: str | None = None
    unit: str = "EA"
    weight_kg: float | None = Field(default=None, ge=0)
    volume_m3: float | None = Field(default=None, ge=0)
    unit_cost: float | None = Field(default=None, ge=0)
    min_stock: float = Field(default=0, ge=0)
    max_stock: float | None = Field(default=None, ge=0)
    reorder_point: float = Field(default=0, ge=0)
    track_batches: bool = False
    track_serials: bool = False
    track_expiry: bool = False
    oem_codes: list[str] = Field(default_factory=list)
    variant_info: str | None = None
    uom_conversions: list[UomConversion] = Field(default_factory=list)
    supplier_name: str | None = None
    selling_price: float | None = Field(default=None, ge=0)
    image_url: str | None = None


class ProductUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    barcode: str | None = None
    category_id: str | None = None
    unit: str | None = None
    unit_cost: float | None = Field(default=None, ge=0)
    min_stock: float | None = Field(default=None, ge=0)
    max_stock: float | None = Field(default=None, ge=0)
    reorder_point: float | None = Field(default=None, ge=0)
    is_active: bool | None = None
    oem_codes: list[str] | None = None
    variant_info: str | None = None
    uom_conversions: list[UomConversion] | None = None
    supplier_name: str | None = None
    selling_price: float | None = Field(default=None, ge=0)
    image_url: str | None = None


class StockAdjustmentRequest(BaseModel):
    warehouse_id: str
    product_id: str
    bin_id: str
    movement_type: str = Field(default="adjustment", pattern="^(receipt|issue|adjustment)$")
    quantity_delta: float
    batch_number: str | None = None
    expires_on: date | None = None
    serial_number: str | None = None
    reason: str | None = None
    idempotency_key: str | None = None
    override_fefo: bool = False


class StockTransferRequest(BaseModel):
    product_id: str
    from_warehouse_id: str
    from_bin_id: str
    to_warehouse_id: str
    to_bin_id: str
    quantity: float = Field(gt=0)
    batch_number: str | None = None
    reason: str | None = None
    idempotency_key: str | None = None


@router.get("/categories")
def list_categories(ctx: TenantContext = Depends(require("inventory:read")), db: Session = Depends(get_db)):
    cats = db.scalars(select(ProductCategory).where(ProductCategory.organization_id == ctx.org_id).order_by(ProductCategory.name)).all()
    return [{"id": c.id, "name": c.name, "parent_id": c.parent_id} for c in cats]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(payload: CategoryCreate, ctx: TenantContext = Depends(require("inventory:write")), db: Session = Depends(get_db)):
    if db.scalar(select(ProductCategory).where(ProductCategory.organization_id == ctx.org_id, ProductCategory.name == payload.name)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Category already exists")
    c = ProductCategory(organization_id=ctx.org_id, name=payload.name, parent_id=payload.parent_id)
    db.add(c)
    db.commit()
    return {"id": c.id, "name": c.name, "parent_id": c.parent_id}


def _extract_product_meta(p: Product) -> tuple[list[str], str | None, list[dict]]:
    sr = p.storage_requirements if isinstance(p.storage_requirements, dict) else {}
    oem_codes = [str(c) for c in sr.get("oem_codes", []) if str(c).strip()]
    variant_info = sr.get("variant_info")
    uom_conversions = sr.get("uom_conversions", []) if isinstance(sr.get("uom_conversions"), list) else []
    return oem_codes, variant_info, uom_conversions


@router.get("/products")
def list_products(q: str | None = None, ctx: TenantContext = Depends(require("inventory:read")), db: Session = Depends(get_db)):
    stmt = select(Product).where(Product.organization_id == ctx.org_id)
    prods = db.scalars(stmt.order_by(Product.sku)).all()
    if q:
        ql = q.strip().lower()
        filtered = []
        for p in prods:
            oem_codes, variant_info, _ = _extract_product_meta(p)
            haystack = " ".join(
                [p.sku, p.name, p.barcode or "", variant_info or "", " ".join(oem_codes)]
            ).lower()
            if ql in haystack:
                filtered.append(p)
        prods = filtered
    cats = {c.id: c.name for c in db.scalars(select(ProductCategory).where(ProductCategory.organization_id == ctx.org_id)).all()}
    result = []
    for p in prods:
        oem_codes, variant_info, uom_conversions = _extract_product_meta(p)
        sr = p.storage_requirements if isinstance(p.storage_requirements, dict) else {}
        result.append(
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name,
                "description": p.description,
                "barcode": p.barcode,
                "category_id": p.category_id,
                "category_name": cats.get(p.category_id) if p.category_id else None,
                "unit": p.unit,
                "weight_kg": p.weight_kg,
                "volume_m3": p.volume_m3,
                "unit_cost": p.unit_cost,
                "selling_price": sr.get("selling_price"),
                "supplier_name": sr.get("supplier_name"),
                "image_url": sr.get("image_url"),
                "min_stock": p.min_stock,
                "max_stock": p.max_stock,
                "reorder_point": p.reorder_point,
                "track_batches": p.track_batches,
                "track_serials": p.track_serials,
                "track_expiry": p.track_expiry,
                "oem_codes": oem_codes,
                "variant_info": variant_info,
                "uom_conversions": uom_conversions,
                "is_active": p.is_active,
                "source_system": p.source_system,
            }
        )
    return result


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductCreate, ctx: TenantContext = Depends(require("inventory:write")), db: Session = Depends(get_db)):
    sku = payload.sku.strip().upper()
    if db.scalar(select(Product).where(Product.organization_id == ctx.org_id, Product.sku == sku)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"SKU {sku} already exists")
    data = payload.model_dump(exclude={"oem_codes", "variant_info", "uom_conversions", "supplier_name", "selling_price", "image_url"})
    sr: dict = {}
    if payload.oem_codes:
        sr["oem_codes"] = [c.strip().upper() for c in payload.oem_codes if c.strip()]
    if payload.variant_info and payload.variant_info.strip():
        sr["variant_info"] = payload.variant_info.strip()
    if payload.uom_conversions:
        sr["uom_conversions"] = [{"unit": u.unit.strip().upper(), "factor": float(u.factor)} for u in payload.uom_conversions]
    if payload.supplier_name and payload.supplier_name.strip():
        sr["supplier_name"] = payload.supplier_name.strip()
    if payload.selling_price is not None:
        sr["selling_price"] = float(payload.selling_price)
    if payload.image_url and payload.image_url.strip():
        sr["image_url"] = payload.image_url.strip()
    p = Product(organization_id=ctx.org_id, **{**data, "sku": sku, "storage_requirements": sr or None})
    db.add(p)
    record_audit(db, action="product.created", organization_id=ctx.org_id, user_id=ctx.user.id, entity_type="product", details={"sku": sku})
    db.commit()
    return {"id": p.id, "sku": p.sku, "name": p.name}


@router.patch("/products/{product_id}")
def update_product(
    product_id: str,
    payload: ProductUpdate,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    p = db.scalar(select(Product).where(Product.id == product_id, Product.organization_id == ctx.org_id))
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    updates = payload.model_dump(exclude_unset=True)
    sr = dict(p.storage_requirements) if isinstance(p.storage_requirements, dict) else {}
    if "oem_codes" in updates:
        raw_oems = updates.pop("oem_codes") or []
        sr["oem_codes"] = [c.strip().upper() for c in raw_oems if c.strip()]
    if "variant_info" in updates:
        vi = updates.pop("variant_info")
        sr["variant_info"] = vi.strip() if isinstance(vi, str) and vi.strip() else None
    if "uom_conversions" in updates:
        raw_uoms = updates.pop("uom_conversions") or []
        sr["uom_conversions"] = [{"unit": u["unit"].strip().upper(), "factor": float(u["factor"])} for u in raw_uoms]
    if "supplier_name" in updates:
        sn = updates.pop("supplier_name")
        sr["supplier_name"] = sn.strip() if isinstance(sn, str) and sn.strip() else None
    if "selling_price" in updates:
        sp = updates.pop("selling_price")
        sr["selling_price"] = float(sp) if sp is not None else None
    if "image_url" in updates:
        iu = updates.pop("image_url")
        sr["image_url"] = iu.strip() if isinstance(iu, str) and iu.strip() else None
    p.storage_requirements = sr or None
    for k, v in updates.items():
        setattr(p, k, v)
    db.commit()
    return {"id": p.id, "sku": p.sku, "name": p.name}


@router.get("/inventory/balances")
def list_balances(
    warehouse_id: str | None = None,
    product_id: str | None = None,
    low_stock_only: bool = False,
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(InventoryBalance, Product, Bin, Warehouse, Batch)
        .join(Product, Product.id == InventoryBalance.product_id)
        .join(Bin, Bin.id == InventoryBalance.bin_id)
        .join(Warehouse, Warehouse.id == InventoryBalance.warehouse_id)
        .outerjoin(Batch, Batch.id == InventoryBalance.batch_id)
        .where(InventoryBalance.organization_id == ctx.org_id)
    )
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
        stmt = stmt.where(InventoryBalance.warehouse_id == warehouse_id)
    if product_id:
        stmt = stmt.where(InventoryBalance.product_id == product_id)
    rows = db.execute(stmt.order_by(Warehouse.code, Bin.code, Product.sku)).all()
    items = []
    for bal, prod, b, wh, batch in rows:
        if not ctx.can_access_warehouse(wh.id):
            continue
        if low_stock_only and bal.quantity_available >= prod.min_stock:
            continue
        items.append(
            {
                "id": bal.id,
                "warehouse_id": wh.id,
                "warehouse_code": wh.code,
                "warehouse_name": wh.name,
                "product_id": prod.id,
                "sku": prod.sku,
                "product_name": prod.name,
                "unit": prod.unit,
                "min_stock": prod.min_stock,
                "reorder_point": prod.reorder_point,
                "bin_id": b.id,
                "bin_code": b.code,
                "batch_number": batch.batch_number if batch else None,
                "expires_on": batch.expires_on if batch else None,
                "quantity_on_hand": bal.quantity_on_hand,
                "quantity_reserved": bal.quantity_reserved,
                "quantity_available": bal.quantity_available,
                "last_movement_at": bal.last_movement_at,
            }
        )
    return items


@router.get("/inventory/movements")
def list_movements(
    warehouse_id: str | None = None,
    product_id: str | None = None,
    limit: int = Query(default=100, le=500),
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(InventoryMovement, Product, Bin, Warehouse)
        .join(Product, Product.id == InventoryMovement.product_id)
        .join(Bin, Bin.id == InventoryMovement.bin_id)
        .join(Warehouse, Warehouse.id == InventoryMovement.warehouse_id)
        .where(InventoryMovement.organization_id == ctx.org_id)
    )
    if warehouse_id:
        stmt = stmt.where(InventoryMovement.warehouse_id == warehouse_id)
    if product_id:
        stmt = stmt.where(InventoryMovement.product_id == product_id)
    rows = db.execute(stmt.order_by(InventoryMovement.created_at.desc()).limit(limit)).all()
    return [
        {
            "id": m.id,
            "created_at": m.created_at,
            "warehouse_code": wh.code,
            "sku": p.sku,
            "product_name": p.name,
            "bin_code": b.code,
            "movement_type": m.movement_type,
            "quantity_delta": m.quantity_delta,
            "reserved_delta": m.reserved_delta,
            "balance_after": m.balance_after,
            "reference_type": m.reference_type,
            "reason": m.reason,
            "source_system": m.source_system,
        }
        for m, p, b, wh in rows
    ]


@router.post("/inventory/adjust", status_code=status.HTTP_201_CREATED)
def adjust_inventory(
    payload: StockAdjustmentRequest,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    if payload.movement_type == "receipt" and payload.quantity_delta <= 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Receipt quantity_delta must be positive")
    if payload.movement_type == "issue" and payload.quantity_delta > 0:
        delta = -payload.quantity_delta
    else:
        delta = payload.quantity_delta

    # FEFO (First-Expired, First-Out) dispatch lock for food/pharma/cold-chain batches
    if payload.movement_type == "issue" and payload.batch_number and not payload.override_fefo:
        target_batch = db.scalar(
            select(Batch).where(
                Batch.organization_id == ctx.org_id,
                Batch.product_id == payload.product_id,
                Batch.batch_number == payload.batch_number,
            )
        )
        if target_batch and target_batch.expires_on:
            earlier = db.execute(
                select(InventoryBalance, Batch, Bin)
                .join(Batch, Batch.id == InventoryBalance.batch_id)
                .join(Bin, Bin.id == InventoryBalance.bin_id)
                .where(
                    InventoryBalance.organization_id == ctx.org_id,
                    InventoryBalance.warehouse_id == payload.warehouse_id,
                    InventoryBalance.product_id == payload.product_id,
                    InventoryBalance.quantity_on_hand > 0,
                    Batch.expires_on.is_not(None),
                    Batch.expires_on < target_batch.expires_on,
                )
                .order_by(Batch.expires_on.asc())
                .limit(1)
            ).first()
            if earlier:
                _bal, ear_batch, ear_bin = earlier
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    (
                        f"FEFO Kilidi: Daha yakın SKT'li parti mevcut! "
                        f"Önce {ear_bin.code} rafındaki {ear_batch.batch_number} partisini "
                        f"(SKT: {ear_batch.expires_on.isoformat()}) sevk edin. "
                        f"(override_fefo=true ile yetkili geçiş yapılabilir)"
                    ),
                )
    mv = apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=payload.warehouse_id,
        product_id=payload.product_id,
        bin_id=payload.bin_id,
        movement_type=payload.movement_type,
        quantity_delta=delta,
        batch_number=payload.batch_number,
        expires_on=payload.expires_on,
        serial_number=payload.serial_number,
        reference_type="manual_adjustment",
        reason=payload.reason,
        user_id=ctx.user.id,
        idempotency_key=payload.idempotency_key,
    )
    record_audit(
        db,
        action="inventory.adjusted",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="inventory_movement",
        entity_id=mv.id,
        details={"delta": delta, "bin_id": payload.bin_id},
    )
    db.commit()
    return {"movement_id": mv.id, "balance_after": mv.balance_after}


@router.post("/inventory/transfer", status_code=status.HTTP_201_CREATED)
def transfer_inventory(
    payload: StockTransferRequest,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    ensure_warehouse_access(db, ctx.org_id, payload.from_warehouse_id, ctx.warehouse_scope)
    ensure_warehouse_access(db, ctx.org_id, payload.to_warehouse_id, ctx.warehouse_scope)
    out_mv = apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=payload.from_warehouse_id,
        product_id=payload.product_id,
        bin_id=payload.from_bin_id,
        movement_type="transfer_out",
        quantity_delta=-payload.quantity,
        batch_number=payload.batch_number,
        reference_type="transfer",
        reason=payload.reason or "Stock transfer out",
        user_id=ctx.user.id,
        idempotency_key=f"{payload.idempotency_key}:out" if payload.idempotency_key else None,
    )
    in_mv = apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=payload.to_warehouse_id,
        product_id=payload.product_id,
        bin_id=payload.to_bin_id,
        movement_type="transfer_in",
        quantity_delta=payload.quantity,
        batch_number=payload.batch_number,
        reference_type="transfer",
        reference_id=out_mv.id,
        reason=payload.reason or "Stock transfer in",
        user_id=ctx.user.id,
        idempotency_key=f"{payload.idempotency_key}:in" if payload.idempotency_key else None,
    )
    db.commit()
    return {"transfer_out_id": out_mv.id, "transfer_in_id": in_mv.id, "from_balance": out_mv.balance_after, "to_balance": in_mv.balance_after}


@router.post("/inventory/import")
async def import_csv_or_excel(
    entity: str = Form(..., pattern="^(products|inventory)$"),
    warehouse_id: str | None = Form(default=None),
    field_mapping_json: str = Form(default="{}"),
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    try:
        mapping = json.loads(field_mapping_json) if field_mapping_json else {}
    except json.JSONDecodeError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid field_mapping_json") from exc
    filename = (file.filename or "upload.csv").strip()
    allowed_exts = (".csv", ".xlsx")
    if not filename.lower().endswith(allowed_exts):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only .csv and .xlsx files are allowed")
    max_bytes = 10 * 1024 * 1024  # 10 MB upload cap
    raw = await file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File exceeds 10 MB limit")
    if not raw:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Uploaded file is empty")
    job = run_import(
        db,
        org_id=ctx.org_id,
        user_id=ctx.user.id,
        entity=entity,
        filename=filename,
        raw_bytes=raw,
        field_mapping=mapping,
        warehouse_id=warehouse_id,
    )
    return {
        "job_id": job.id,
        "status": job.status,
        "total_rows": job.total_rows,
        "success_count": job.success_count,
        "failed_count": job.failed_count,
        "duplicate_count": job.duplicate_count,
        "report": job.report,
    }


@router.get("/inventory/imports")
def list_import_jobs(ctx: TenantContext = Depends(require("inventory:read")), db: Session = Depends(get_db)):
    jobs = db.scalars(
        select(ImportJob).where(ImportJob.organization_id == ctx.org_id).order_by(ImportJob.created_at.desc()).limit(50)
    ).all()
    return [
        {
            "id": j.id,
            "entity": j.entity,
            "filename": j.filename,
            "status": j.status,
            "total_rows": j.total_rows,
            "success_count": j.success_count,
            "failed_count": j.failed_count,
            "duplicate_count": j.duplicate_count,
            "report": j.report,
            "created_at": j.created_at,
        }
        for j in jobs
    ]


@router.get("/inventory/serials")
def list_serials(product_id: str | None = None, ctx: TenantContext = Depends(require("inventory:read")), db: Session = Depends(get_db)):
    stmt = select(SerialNumber).where(SerialNumber.organization_id == ctx.org_id)
    if product_id:
        stmt = stmt.where(SerialNumber.product_id == product_id)
    rows = db.scalars(stmt.limit(200)).all()
    return [{"id": s.id, "product_id": s.product_id, "serial": s.serial, "bin_id": s.bin_id, "status": s.status} for s in rows]


@router.get("/inventory/recommend-putaway")
def recommend_putaway_bins(
    warehouse_id: str,
    quantity: float = Query(default=1.0, gt=0),
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    """Guided Put-Away: rank active bins by available capacity, ergonomic height, and proximity to staging."""
    wh = ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
    bins = db.scalars(
        select(Bin).where(Bin.organization_id == ctx.org_id, Bin.warehouse_id == wh.id, Bin.is_active.is_(True))
    ).all()
    used_rows = db.execute(
        select(InventoryBalance.bin_id, func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0))
        .where(InventoryBalance.organization_id == ctx.org_id, InventoryBalance.warehouse_id == wh.id)
        .group_by(InventoryBalance.bin_id)
    ).all()
    used_map = {bid: float(qty) for bid, qty in used_rows}

    ranked = []
    for b in bins:
        free = round(max(0.0, float(b.max_capacity_units) - used_map.get(b.id, 0.0)), 2)
        if free < quantity:
            continue
        dist = round(abs(float(b.x)) + abs(float(b.y)), 1)
        score = round(free * 0.4 - dist * 1.5 - float(b.z) * 2.0, 2)
        ranked.append(
            {
                "bin_id": b.id,
                "bin_code": b.code,
                "free_capacity": free,
                "distance_m": dist,
                "height_z_m": round(float(b.z), 2),
                "score": score,
                "reason": f"{free} free capacity, {dist}m from staging, shelf height {round(float(b.z), 1)}m",
            }
        )
    ranked.sort(key=lambda r: r["score"], reverse=True)
    return {
        "warehouse_id": wh.id,
        "recommended": ranked[0] if ranked else None,
        "alternatives": ranked[:5],
    }


class ReplenishmentPoLine(BaseModel):
    product_id: str
    quantity: float = Field(gt=0)


class ReplenishmentPoRequest(BaseModel):
    warehouse_id: str
    supplier_name: str = Field(default="Auto Replenishment Supplier", min_length=1, max_length=200)
    lines: list[ReplenishmentPoLine] = Field(min_length=1)


@router.get("/inventory/replenishment-plan")
def get_replenishment_plan(
    warehouse_id: str | None = None,
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    """Compute real-time replenishment / purchase order recommendations from live stock vs min_stock & reorder_point."""
    prods = db.scalars(
        select(Product).where(Product.organization_id == ctx.org_id, Product.is_active.is_(True)).order_by(Product.sku)
    ).all()
    bal_stmt = select(
        InventoryBalance.product_id,
        func.coalesce(func.sum(InventoryBalance.quantity_on_hand - InventoryBalance.quantity_reserved), 0.0),
    ).where(InventoryBalance.organization_id == ctx.org_id)
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
        bal_stmt = bal_stmt.where(InventoryBalance.warehouse_id == warehouse_id)
    bal_rows = db.execute(bal_stmt.group_by(InventoryBalance.product_id)).all()
    avail_map = {pid: round(float(qty), 2) for pid, qty in bal_rows}

    items = []
    total_estimated_cost = 0.0
    for p in prods:
        threshold = max(float(p.reorder_point or 0), float(p.min_stock or 0))
        if threshold <= 0:
            continue
        avail = avail_map.get(p.id, 0.0)
        if avail > threshold:
            continue
        target = float(p.max_stock) if (p.max_stock and p.max_stock > threshold) else round(threshold * 2.0, 2)
        suggested_qty = max(1.0, round(target - avail, 2))
        est_cost = round(suggested_qty * float(p.unit_cost or 0.0), 2)
        total_estimated_cost += est_cost
        urgency = "CRITICAL" if (avail <= 0 or avail < float(p.min_stock or 0)) else "WARNING"
        _, _, uoms = _extract_product_meta(p)
        uom_hint = None
        if uoms:
            u0 = uoms[0]
            factor = float(u0.get("factor", 1) or 1)
            if factor > 0:
                uom_hint = f"{math.ceil(suggested_qty / factor)} {u0.get('unit', '')}"
        items.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "product_name": p.name,
                "unit": p.unit,
                "available_qty": avail,
                "min_stock": float(p.min_stock or 0),
                "reorder_point": float(p.reorder_point or 0),
                "suggested_order_qty": suggested_qty,
                "uom_hint": uom_hint,
                "unit_cost": float(p.unit_cost or 0),
                "estimated_cost": est_cost,
                "urgency": urgency,
            }
        )
    items.sort(key=lambda x: (0 if x["urgency"] == "CRITICAL" else 1, -x["estimated_cost"]))
    return {
        "total_items": len(items),
        "critical_count": sum(1 for i in items if i["urgency"] == "CRITICAL"),
        "total_estimated_cost": round(total_estimated_cost, 2),
        "items": items,
    }


@router.post("/inventory/replenishment-plan/create-po", status_code=status.HTTP_201_CREATED)
def create_replenishment_po(
    payload: ReplenishmentPoRequest,
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    """Create a real inbound purchase order from selected replenishment recommendations."""
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    po_number = f"PO-AUTO-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}"
    order = Order(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        order_number=po_number,
        order_type="inbound",
        status="draft",
        partner_name=payload.supplier_name.strip(),
        priority=2,
        notes="Generated from BayTwin Auto-Replenishment Plan",
        created_by=ctx.user.id,
    )
    db.add(order)
    db.flush()
    for line in payload.lines:
        prod = db.scalar(select(Product).where(Product.id == line.product_id, Product.organization_id == ctx.org_id))
        if not prod:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Product {line.product_id} not found")
        db.add(
            OrderLine(
                organization_id=ctx.org_id,
                order_id=order.id,
                product_id=prod.id,
                quantity=line.quantity,
            )
        )
    record_audit(
        db,
        action="replenishment.po_created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="order",
        entity_id=order.id,
        details={"order_number": po_number, "line_count": len(payload.lines)},
    )
    db.commit()
    return {"id": order.id, "order_number": order.order_number, "line_count": len(payload.lines), "status": order.status}
