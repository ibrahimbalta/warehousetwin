"""Phase 4 Industry Operations Router: Work Orders, Asset Downtime & OEE, and Returns (RMA/QC)."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.digital_twin.models import DigitalObject
from app.modules.inventory.service import apply_stock_movement
from app.modules.operations.models import DowntimeEvent, ReturnOrder, WorkOrder
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(prefix="/operations", tags=["Industry Operations & OEE"])


# ========= WORK ORDERS (Production / Maintenance / Service Bay) =========
class WorkOrderCreate(BaseModel):
    warehouse_id: str
    digital_object_id: str | None = None
    order_type: str = Field(default="production", pattern="^(production|maintenance|service_bay)$")
    title: str = Field(min_length=2, max_length=200)
    priority: str = Field(default="medium", pattern="^(low|medium|high|critical)$")
    planned_units: float = Field(default=100.0, gt=0)
    assigned_to: str | None = Field(default=None, max_length=120)
    notes: str | None = None


class WorkOrderUpdate(BaseModel):
    status: str | None = Field(default=None, pattern="^(planned|in_progress|completed|cancelled)$")
    completed_units: float | None = Field(default=None, ge=0)
    defect_units: float | None = Field(default=None, ge=0)
    assigned_to: str | None = Field(default=None, max_length=120)
    notes: str | None = None


def _serialize_wo(w: WorkOrder) -> dict:
    return {
        "id": w.id,
        "warehouse_id": w.warehouse_id,
        "digital_object_id": w.digital_object_id,
        "order_number": w.order_number,
        "order_type": w.order_type,
        "title": w.title,
        "status": w.status,
        "priority": w.priority,
        "planned_units": w.planned_units,
        "completed_units": w.completed_units,
        "defect_units": w.defect_units,
        "assigned_to": w.assigned_to,
        "started_at": w.started_at.isoformat() if w.started_at else None,
        "completed_at": w.completed_at.isoformat() if w.completed_at else None,
        "created_at": w.created_at.isoformat() if w.created_at else None,
    }


@router.get("/work-orders")
def list_work_orders(
    warehouse_id: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("orders:read")),
    db: Session = Depends(get_db),
):
    stmt = select(WorkOrder).where(WorkOrder.organization_id == ctx.org_id)
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
        stmt = stmt.where(WorkOrder.warehouse_id == warehouse_id)
    rows = db.scalars(stmt.order_by(WorkOrder.created_at.desc())).all()
    return [_serialize_wo(w) for w in rows]


@router.post("/work-orders", status_code=status.HTTP_201_CREATED)
def create_work_order(
    payload: WorkOrderCreate,
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    if payload.digital_object_id:
        obj = db.scalar(
            select(DigitalObject).where(
                DigitalObject.id == payload.digital_object_id,
                DigitalObject.organization_id == ctx.org_id,
                DigitalObject.warehouse_id == wh.id,
            )
        )
        if not obj:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Linked digital object not found")

    prefix = "WO" if payload.order_type == "production" else "MNT" if payload.order_type == "maintenance" else "SRV"
    wo = WorkOrder(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        digital_object_id=payload.digital_object_id,
        order_number=f"{prefix}-{secrets.token_hex(3).upper()}",
        order_type=payload.order_type,
        title=payload.title.strip(),
        priority=payload.priority,
        planned_units=payload.planned_units,
        assigned_to=payload.assigned_to,
        notes=payload.notes,
    )
    db.add(wo)
    db.flush()
    record_audit(
        db,
        action="work_order.created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="work_order",
        entity_id=wo.id,
        details={"order_number": wo.order_number, "order_type": wo.order_type},
    )
    db.commit()
    db.refresh(wo)
    return _serialize_wo(wo)


@router.patch("/work-orders/{work_order_id}")
def update_work_order(
    work_order_id: str,
    payload: WorkOrderUpdate,
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    wo = db.scalar(
        select(WorkOrder).where(WorkOrder.id == work_order_id, WorkOrder.organization_id == ctx.org_id)
    )
    if not wo:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Work order not found")

    now = utc_now()
    if payload.status is not None:
        wo.status = payload.status
        if payload.status == "in_progress" and wo.started_at is None:
            wo.started_at = now
        elif payload.status == "completed":
            if wo.started_at is None:
                wo.started_at = now
            wo.completed_at = now
    if payload.completed_units is not None:
        wo.completed_units = payload.completed_units
    if payload.defect_units is not None:
        wo.defect_units = payload.defect_units
    if payload.assigned_to is not None:
        wo.assigned_to = payload.assigned_to
    if payload.notes is not None:
        wo.notes = payload.notes

    record_audit(
        db,
        action="work_order.updated",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="work_order",
        entity_id=wo.id,
        details={"status": wo.status, "completed_units": wo.completed_units, "defect_units": wo.defect_units},
    )
    db.commit()
    db.refresh(wo)
    return _serialize_wo(wo)


# ========= DOWNTIME & OEE =========
class DowntimeCreate(BaseModel):
    warehouse_id: str
    digital_object_id: str | None = None
    category: str = Field(default="mechanical", pattern="^(mechanical|electrical|material_shortage|planned_maintenance)$")
    reason: str = Field(min_length=2, max_length=240)
    duration_minutes: float = Field(gt=0, le=10080)


@router.get("/downtime")
def list_downtime(
    warehouse_id: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("orders:read")),
    db: Session = Depends(get_db),
):
    stmt = select(DowntimeEvent).where(DowntimeEvent.organization_id == ctx.org_id)
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
        stmt = stmt.where(DowntimeEvent.warehouse_id == warehouse_id)
    rows = db.scalars(stmt.order_by(DowntimeEvent.created_at.desc())).all()
    return [
        {
            "id": d.id,
            "warehouse_id": d.warehouse_id,
            "digital_object_id": d.digital_object_id,
            "category": d.category,
            "reason": d.reason,
            "duration_minutes": d.duration_minutes,
            "is_resolved": d.is_resolved,
            "resolved_at": d.resolved_at.isoformat() if d.resolved_at else None,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        }
        for d in rows
    ]


@router.post("/downtime", status_code=status.HTTP_201_CREATED)
def log_downtime(
    payload: DowntimeCreate,
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    obj = None
    if payload.digital_object_id:
        obj = db.scalar(
            select(DigitalObject).where(
                DigitalObject.id == payload.digital_object_id,
                DigitalObject.organization_id == ctx.org_id,
                DigitalObject.warehouse_id == wh.id,
            )
        )
        if not obj:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Digital object not found")
        obj.status = "maintenance"

    ev = DowntimeEvent(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        digital_object_id=payload.digital_object_id,
        category=payload.category,
        reason=payload.reason.strip(),
        duration_minutes=payload.duration_minutes,
        is_resolved=False,
    )
    db.add(ev)
    db.flush()
    record_audit(
        db,
        action="downtime.logged",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="downtime_event",
        entity_id=ev.id,
        details={"category": ev.category, "duration_minutes": ev.duration_minutes, "digital_object_id": ev.digital_object_id},
    )
    db.commit()
    return {"id": ev.id, "is_resolved": ev.is_resolved, "digital_object_status": obj.status if obj else None}


@router.post("/downtime/{downtime_id}/resolve")
def resolve_downtime(
    downtime_id: str,
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    ev = db.scalar(
        select(DowntimeEvent).where(DowntimeEvent.id == downtime_id, DowntimeEvent.organization_id == ctx.org_id)
    )
    if not ev:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Downtime event not found")
    ev.is_resolved = True
    ev.resolved_at = utc_now()

    restored_status = None
    if ev.digital_object_id:
        obj = db.scalar(
            select(DigitalObject).where(DigitalObject.id == ev.digital_object_id, DigitalObject.organization_id == ctx.org_id)
        )
        if obj:
            obj.status = "operational"
            restored_status = obj.status

    record_audit(
        db,
        action="downtime.resolved",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="downtime_event",
        entity_id=ev.id,
    )
    db.commit()
    return {"id": ev.id, "is_resolved": True, "digital_object_status": restored_status}


@router.get("/oee")
def get_oee_summary(
    warehouse_id: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("analytics:read")),
    db: Session = Depends(get_db),
):
    """Compute grounded OEE (Availability x Performance x Quality) from real WorkOrders and DowntimeEvents."""
    wo_stmt = select(WorkOrder).where(WorkOrder.organization_id == ctx.org_id, WorkOrder.status != "cancelled")
    dt_stmt = select(DowntimeEvent).where(DowntimeEvent.organization_id == ctx.org_id)
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
        wo_stmt = wo_stmt.where(WorkOrder.warehouse_id == warehouse_id)
        dt_stmt = dt_stmt.where(DowntimeEvent.warehouse_id == warehouse_id)

    wos = db.scalars(wo_stmt).all()
    dts = db.scalars(dt_stmt).all()

    total_planned = sum(w.planned_units for w in wos)
    total_completed = sum(w.completed_units for w in wos)
    total_defects = sum(w.defect_units for w in wos)
    total_downtime_min = sum(d.duration_minutes for d in dts)

    if total_planned <= 0:
        return {
            "has_data": False,
            "availability_pct": 0.0,
            "performance_pct": 0.0,
            "quality_pct": 0.0,
            "oee_pct": 0.0,
            "total_downtime_minutes": round(total_downtime_min, 1),
            "work_order_count": len(wos),
        }

    # Planned shift window: 480 min per active/completed work order
    planned_time_min = max(480.0, len(wos) * 480.0)
    availability = max(0.0, min(1.0, (planned_time_min - total_downtime_min) / planned_time_min))
    performance = max(0.0, min(1.0, total_completed / total_planned))
    quality = max(0.0, min(1.0, (total_completed - total_defects) / total_completed)) if total_completed > 0 else 1.0
    oee = availability * performance * quality

    return {
        "has_data": True,
        "availability_pct": round(availability * 100.0, 1),
        "performance_pct": round(performance * 100.0, 1),
        "quality_pct": round(quality * 100.0, 1),
        "oee_pct": round(oee * 100.0, 1),
        "total_downtime_minutes": round(total_downtime_min, 1),
        "work_order_count": len(wos),
    }


# ========= RETURNS (RMA) & QC INSPECTION =========
class ReturnCreate(BaseModel):
    warehouse_id: str
    product_id: str
    bin_id: str | None = None
    quantity: float = Field(gt=0)
    reason: str = Field(min_length=2, max_length=240)


class ReturnInspectRequest(BaseModel):
    decision: str = Field(pattern="^(approved_restock|scrapped)$")
    bin_id: str | None = None
    qc_notes: str | None = None


@router.get("/returns")
def list_returns(
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(ReturnOrder).where(ReturnOrder.organization_id == ctx.org_id).order_by(ReturnOrder.created_at.desc())
    ).all()
    return [
        {
            "id": r.id,
            "rma_number": r.rma_number,
            "warehouse_id": r.warehouse_id,
            "product_id": r.product_id,
            "bin_id": r.bin_id,
            "quantity": r.quantity,
            "reason": r.reason,
            "qc_status": r.qc_status,
            "qc_notes": r.qc_notes,
            "inspected_at": r.inspected_at.isoformat() if r.inspected_at else None,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@router.post("/returns", status_code=status.HTTP_201_CREATED)
def create_return(
    payload: ReturnCreate,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    rma = ReturnOrder(
        organization_id=ctx.org_id,
        warehouse_id=wh.id,
        product_id=payload.product_id,
        bin_id=payload.bin_id,
        rma_number=f"RMA-{secrets.token_hex(3).upper()}",
        quantity=payload.quantity,
        reason=payload.reason.strip(),
        qc_status="pending_qc",
    )
    db.add(rma)
    db.flush()
    record_audit(
        db,
        action="rma.created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="return_order",
        entity_id=rma.id,
        details={"rma_number": rma.rma_number, "quantity": rma.quantity},
    )
    db.commit()
    return {"id": rma.id, "rma_number": rma.rma_number, "qc_status": rma.qc_status}


@router.post("/returns/{return_id}/inspect")
def inspect_return(
    return_id: str,
    payload: ReturnInspectRequest,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    rma = db.scalar(
        select(ReturnOrder).where(ReturnOrder.id == return_id, ReturnOrder.organization_id == ctx.org_id)
    )
    if not rma or rma.qc_status != "pending_qc":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pending RMA return not found")

    target_bin = payload.bin_id or rma.bin_id
    restocked = False
    if payload.decision == "approved_restock":
        if not target_bin:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "A target bin_id is required to restock an approved return")
        rma.bin_id = target_bin
        apply_stock_movement(
            db,
            org_id=ctx.org_id,
            warehouse_id=rma.warehouse_id,
            product_id=rma.product_id,
            bin_id=target_bin,
            movement_type="return_in",
            quantity_delta=rma.quantity,
            reference_type="return_order",
            reference_id=rma.id,
            reason=f"QC Approved Return {rma.rma_number}",
            user_id=ctx.user.id,
        )
        restocked = True

    rma.qc_status = payload.decision
    rma.qc_notes = payload.qc_notes
    rma.inspected_by = ctx.user.id
    rma.inspected_at = utc_now()
    record_audit(
        db,
        action=f"rma.{payload.decision}",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="return_order",
        entity_id=rma.id,
        details={"restocked": restocked, "quantity": rma.quantity},
    )
    db.commit()
    return {"id": rma.id, "rma_number": rma.rma_number, "qc_status": rma.qc_status, "restocked": restocked}
