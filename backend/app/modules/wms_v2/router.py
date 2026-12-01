"""Clean-room V2.0 WMS Router: Barcode Scan, FEFO Batches, Cycle Counts, In-Transit Transfers,
Unified Approval Queue, ABC Analysis, and Dead Stock Report."""

from __future__ import annotations

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.inventory.models import Batch, InventoryBalance, InventoryMovement, Product, SerialNumber
from app.modules.inventory.service import apply_stock_movement
from app.modules.orders.models import Order, OrderLine
from app.modules.warehouses.models import Bin, Warehouse
from app.modules.warehouses.service import ensure_warehouse_access
from app.modules.wms_v2.models import ApprovalRequest, CycleCountLine, CycleCountSession, InTransitTransfer

router = APIRouter(prefix="/wms", tags=["Enterprise WMS V2.0"])


# ========= BARCODE / QR / SKU / BIN SCANNER =========
@router.get("/scan/{code}")
def scan_barcode_or_code(
    code: str,
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    q = code.strip()
    prod = db.scalar(
        select(Product).where(
            Product.organization_id == ctx.org_id,
            (Product.barcode == q) | (Product.sku == q.upper()),
        )
    )
    if prod:
        bals = db.execute(
            select(InventoryBalance, Bin)
            .join(Bin, Bin.id == InventoryBalance.bin_id)
            .where(InventoryBalance.organization_id == ctx.org_id, InventoryBalance.product_id == prod.id)
        ).all()
        return {
            "match_type": "product",
            "id": prod.id,
            "sku": prod.sku,
            "name": prod.name,
            "barcode": prod.barcode,
            "total_on_hand": sum(b.quantity_on_hand for b, _ in bals),
            "locations": [{"bin_id": bn.id, "bin_code": bn.code, "on_hand": b.quantity_on_hand} for b, bn in bals],
        }

    bin_row = db.scalar(select(Bin).where(Bin.organization_id == ctx.org_id, Bin.code == q.upper()))
    if bin_row:
        return {"match_type": "bin", "id": bin_row.id, "code": bin_row.code, "warehouse_id": bin_row.warehouse_id}

    serial = db.scalar(select(SerialNumber).where(SerialNumber.organization_id == ctx.org_id, SerialNumber.serial == q))
    if serial:
        return {"match_type": "serial", "id": serial.id, "serial": serial.serial, "product_id": serial.product_id, "status": serial.status}

    raise HTTPException(status.HTTP_404_NOT_FOUND, f"No product, bin, or serial matched code '{code}'")


# ========= FEFO BATCHES / EXPIRY =========
@router.get("/batches-fefo")
def list_batches_fefo(
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Batch, Product)
        .join(Product, Product.id == Batch.product_id)
        .where(Batch.organization_id == ctx.org_id)
        .order_by(Batch.expires_on.asc().nullslast())
    ).all()
    return [
        {
            "id": b.id,
            "batch_number": b.batch_number,
            "sku": p.sku,
            "product_name": p.name,
            "expires_on": b.expires_on.isoformat() if b.expires_on else None,
            "manufactured_on": b.manufactured_on.isoformat() if b.manufactured_on else None,
        }
        for b, p in rows
    ]


# ========= CYCLE COUNTS (Full, Zone-Based, Blind Counting & Reconciliation) =========
class CycleCountCreate(BaseModel):
    warehouse_id: str
    name: str = Field(min_length=2, max_length=200)
    limit_bins: int = Field(default=15, ge=1, le=200)
    zone_id: str | None = None
    blind_mode: bool = False


class CycleCountCompleteLine(BaseModel):
    line_id: str
    counted_qty: float = Field(ge=0)


class CycleCountCompleteRequest(BaseModel):
    lines: list[CycleCountCompleteLine] = Field(min_length=1)


@router.get("/cycle-counts")
def list_cycle_counts(ctx: TenantContext = Depends(require("inventory:read")), db: Session = Depends(get_db)):
    sessions = db.scalars(
        select(CycleCountSession).where(CycleCountSession.organization_id == ctx.org_id).order_by(CycleCountSession.created_at.desc())
    ).all()
    prod_map = {
        p.id: (p.sku, p.name)
        for p in db.scalars(select(Product).where(Product.organization_id == ctx.org_id)).all()
    }
    bin_map = {
        b.id: b.code
        for b in db.scalars(select(Bin).where(Bin.organization_id == ctx.org_id)).all()
    }
    out = []
    for s in sessions:
        is_blind = s.name.startswith("[BLIND] ")
        hide_expected = is_blind and s.status == "open"
        out.append(
            {
                "id": s.id,
                "warehouse_id": s.warehouse_id,
                "name": s.name,
                "status": s.status,
                "blind_mode": is_blind,
                "line_count": len(s.lines),
                "lines": [
                    {
                        "id": ln.id,
                        "product_id": ln.product_id,
                        "sku": prod_map.get(ln.product_id, ("", ""))[0],
                        "product_name": prod_map.get(ln.product_id, ("", ""))[1],
                        "bin_id": ln.bin_id,
                        "bin_code": bin_map.get(ln.bin_id, ""),
                        "expected_qty": None if hide_expected else ln.expected_qty,
                        "counted_qty": ln.counted_qty,
                        "variance": ln.variance,
                    }
                    for ln in s.lines
                ],
                "created_at": s.created_at,
                "completed_at": s.completed_at,
            }
        )
    return out


@router.post("/cycle-counts", status_code=status.HTTP_201_CREATED)
def create_cycle_count(payload: CycleCountCreate, ctx: TenantContext = Depends(require("inventory:write")), db: Session = Depends(get_db)):
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    bal_stmt = select(InventoryBalance).where(
        InventoryBalance.organization_id == ctx.org_id,
        InventoryBalance.warehouse_id == wh.id,
    )
    if payload.zone_id:
        bal_stmt = bal_stmt.join(Bin, Bin.id == InventoryBalance.bin_id).where(Bin.zone_id == payload.zone_id)
    bals = db.scalars(bal_stmt.limit(payload.limit_bins)).all()
    session_name = payload.name.strip()
    if payload.blind_mode and not session_name.startswith("[BLIND] "):
        session_name = f"[BLIND] {session_name}"
    sess = CycleCountSession(organization_id=ctx.org_id, warehouse_id=wh.id, name=session_name, created_by=ctx.user.id)
    db.add(sess)
    db.flush()
    for b in bals:
        db.add(
            CycleCountLine(
                organization_id=ctx.org_id,
                session_id=sess.id,
                product_id=b.product_id,
                bin_id=b.bin_id,
                expected_qty=b.quantity_on_hand,
            )
        )
    db.commit()
    return {"id": sess.id, "name": sess.name, "status": sess.status, "blind_mode": payload.blind_mode, "line_count": len(bals)}


@router.post("/cycle-counts/{session_id}/complete")
def complete_cycle_count(
    session_id: str,
    payload: CycleCountCompleteRequest,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    sess = db.scalar(select(CycleCountSession).where(CycleCountSession.id == session_id, CycleCountSession.organization_id == ctx.org_id))
    if not sess or sess.status != "open":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Open cycle count session not found")

    line_map = {ln.id: ln for ln in sess.lines}
    adjustments = 0
    for item in payload.lines:
        ln = line_map.get(item.line_id)
        if not ln:
            continue
        ln.counted_qty = item.counted_qty
        ln.variance = round(item.counted_qty - ln.expected_qty, 4)
        if abs(ln.variance) > 1e-6:
            apply_stock_movement(
                db,
                org_id=ctx.org_id,
                warehouse_id=sess.warehouse_id,
                product_id=ln.product_id,
                bin_id=ln.bin_id,
                movement_type="adjustment",
                quantity_delta=ln.variance,
                reference_type="cycle_count",
                reference_id=sess.id,
                reason=f"Cycle count '{sess.name}' variance ({ln.variance:+.2f})",
                user_id=ctx.user.id,
            )
            adjustments += 1

    sess.status = "completed"
    sess.completed_at = utc_now()
    record_audit(db, action="cycle_count.completed", organization_id=ctx.org_id, user_id=ctx.user.id, entity_type="cycle_count", entity_id=sess.id, details={"adjustments": adjustments})
    db.commit()
    return {"id": sess.id, "status": sess.status, "adjustments_posted": adjustments}


# ========= IN-TRANSIT INTER-WAREHOUSE TRANSFERS =========
class InTransitCreate(BaseModel):
    product_id: str
    from_warehouse_id: str
    from_bin_id: str
    to_warehouse_id: str
    to_bin_id: str
    quantity: float = Field(gt=0)
    notes: str | None = None


@router.get("/in-transit-transfers")
def list_in_transit_transfers(ctx: TenantContext = Depends(require("inventory:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(InTransitTransfer).where(InTransitTransfer.organization_id == ctx.org_id).order_by(InTransitTransfer.created_at.desc())
    ).all()
    return [
        {
            "id": r.id,
            "transfer_number": r.transfer_number,
            "product_id": r.product_id,
            "from_warehouse_id": r.from_warehouse_id,
            "to_warehouse_id": r.to_warehouse_id,
            "quantity": r.quantity,
            "status": r.status,
            "dispatched_at": r.dispatched_at,
            "received_at": r.received_at,
        }
        for r in rows
    ]


@router.post("/in-transit-transfers", status_code=status.HTTP_201_CREATED)
def dispatch_in_transit_transfer(payload: InTransitCreate, ctx: TenantContext = Depends(require("inventory:write")), db: Session = Depends(get_db)):
    ensure_warehouse_access(db, ctx.org_id, payload.from_warehouse_id, ctx.warehouse_scope)
    ensure_warehouse_access(db, ctx.org_id, payload.to_warehouse_id, ctx.warehouse_scope)
    tr_num = f"TR-{secrets.token_hex(3).upper()}"
    tr = InTransitTransfer(
        organization_id=ctx.org_id,
        transfer_number=tr_num,
        product_id=payload.product_id,
        from_warehouse_id=payload.from_warehouse_id,
        from_bin_id=payload.from_bin_id,
        to_warehouse_id=payload.to_warehouse_id,
        to_bin_id=payload.to_bin_id,
        quantity=payload.quantity,
        status="in_transit",
        dispatched_at=utc_now(),
        notes=payload.notes,
    )
    db.add(tr)
    db.flush()
    apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=payload.from_warehouse_id,
        product_id=payload.product_id,
        bin_id=payload.from_bin_id,
        movement_type="transfer_out",
        quantity_delta=-payload.quantity,
        reference_type="in_transit_transfer",
        reference_id=tr.id,
        reason=f"Dispatched {tr_num} (in transit)",
        user_id=ctx.user.id,
    )
    db.commit()
    return {"id": tr.id, "transfer_number": tr.transfer_number, "status": tr.status}


@router.post("/in-transit-transfers/{transfer_id}/receive")
def receive_in_transit_transfer(transfer_id: str, ctx: TenantContext = Depends(require("inventory:write")), db: Session = Depends(get_db)):
    tr = db.scalar(select(InTransitTransfer).where(InTransitTransfer.id == transfer_id, InTransitTransfer.organization_id == ctx.org_id))
    if not tr or tr.status != "in_transit":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "In-transit transfer not found")
    apply_stock_movement(
        db,
        org_id=ctx.org_id,
        warehouse_id=tr.to_warehouse_id,
        product_id=tr.product_id,
        bin_id=tr.to_bin_id,
        movement_type="transfer_in",
        quantity_delta=tr.quantity,
        reference_type="in_transit_transfer",
        reference_id=tr.id,
        reason=f"Received {tr.transfer_number}",
        user_id=ctx.user.id,
    )
    tr.status = "received"
    tr.received_at = utc_now()
    db.commit()
    return {"id": tr.id, "transfer_number": tr.transfer_number, "status": tr.status}


# ========= UNIFIED APPROVAL QUEUE =========
class ApprovalCreate(BaseModel):
    request_type: str = Field(pattern="^(purchase_order|stock_adjustment|layout_draft)$")
    title: str = Field(min_length=2, max_length=200)
    payload: dict = Field(default_factory=dict)


class ApprovalDecision(BaseModel):
    decision: str = Field(pattern="^(approved|rejected)$")
    note: str | None = None


@router.get("/approvals")
def list_approvals(ctx: TenantContext = Depends(require("orders:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(ApprovalRequest).where(ApprovalRequest.organization_id == ctx.org_id).order_by(ApprovalRequest.created_at.desc())
    ).all()
    return [
        {
            "id": a.id,
            "request_type": a.request_type,
            "title": a.title,
            "status": a.status,
            "payload": a.payload,
            "decision_note": a.decision_note,
            "created_at": a.created_at,
            "decided_at": a.decided_at,
        }
        for a in rows
    ]


@router.post("/approvals", status_code=status.HTTP_201_CREATED)
def create_approval_request(payload: ApprovalCreate, ctx: TenantContext = Depends(require("orders:write")), db: Session = Depends(get_db)):
    req = ApprovalRequest(
        organization_id=ctx.org_id,
        request_type=payload.request_type,
        title=payload.title,
        payload=payload.payload,
        requested_by=ctx.user.id,
    )
    db.add(req)
    db.commit()
    return {"id": req.id, "status": req.status, "title": req.title}


@router.post("/approvals/{approval_id}/decide")
def decide_approval(approval_id: str, payload: ApprovalDecision, ctx: TenantContext = Depends(require("orders:write")), db: Session = Depends(get_db)):
    req = db.scalar(select(ApprovalRequest).where(ApprovalRequest.id == approval_id, ApprovalRequest.organization_id == ctx.org_id))
    if not req or req.status != "pending":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pending approval request not found")

    created_order_id = None
    if payload.decision == "approved" and req.request_type == "purchase_order":
        p = req.payload
        if p.get("warehouse_id") and p.get("product_id") and p.get("quantity"):
            order = Order(
                organization_id=ctx.org_id,
                order_number=f"PO-AI-{secrets.token_hex(3).upper()}",
                order_type="inbound",
                warehouse_id=p["warehouse_id"],
                partner_name=p.get("supplier_name", "AI Recommended Supplier"),
                status="open",
            )
            db.add(order)
            db.flush()
            db.add(OrderLine(organization_id=ctx.org_id, order_id=order.id, product_id=p["product_id"], quantity=float(p["quantity"])))
            created_order_id = order.id

    req.status = payload.decision
    req.decided_by = ctx.user.id
    req.decided_at = utc_now()
    req.decision_note = payload.note
    record_audit(db, action=f"approval.{payload.decision}", organization_id=ctx.org_id, user_id=ctx.user.id, entity_type="approval_request", entity_id=req.id)
    db.commit()
    return {"id": req.id, "status": req.status, "created_order_id": created_order_id}


# ========= ABC ANALYSIS & DEAD STOCK REPORTS =========
@router.get("/reports/abc-analysis")
def get_abc_analysis(ctx: TenantContext = Depends(require("analytics:read")), db: Session = Depends(get_db)):
    rows = db.execute(
        select(InventoryBalance, Product)
        .join(Product, Product.id == InventoryBalance.product_id)
        .where(InventoryBalance.organization_id == ctx.org_id)
    ).all()
    by_sku: dict[str, dict] = {}
    for bal, prod in rows:
        entry = by_sku.setdefault(prod.sku, {"sku": prod.sku, "name": prod.name, "units": 0.0, "value_usd": 0.0})
        entry["units"] += bal.quantity_on_hand
        entry["value_usd"] += bal.quantity_on_hand * (prod.unit_cost or 0.0)

    ranked = sorted(by_sku.values(), key=lambda x: x["value_usd"], reverse=True)
    total_val = sum(x["value_usd"] for x in ranked) or 1.0
    cum = 0.0
    for item in ranked:
        prev_pct = cum / total_val * 100.0
        cum += item["value_usd"]
        pct = cum / total_val * 100.0
        item["value_usd"] = round(item["value_usd"], 2)
        item["units"] = round(item["units"], 2)
        item["cumulative_pct"] = round(pct, 1)
        item["abc_class"] = "A" if prev_pct < 80.0 else "B" if prev_pct < 95.0 else "C"

    return {
        "total_inventory_value_usd": round(sum(x["value_usd"] for x in ranked), 2),
        "items": ranked,
    }


@router.get("/reports/dead-stock")
def get_dead_stock_report(
    days: int = Query(default=60, ge=7, le=365),
    ctx: TenantContext = Depends(require("analytics:read")),
    db: Session = Depends(get_db),
):
    since = utc_now() - timedelta(days=days)
    active_out_ids = set(
        db.scalars(
            select(InventoryMovement.product_id).where(
                InventoryMovement.organization_id == ctx.org_id,
                InventoryMovement.created_at >= since,
                InventoryMovement.quantity_delta < 0,
            )
        ).all()
    )
    rows = db.execute(
        select(InventoryBalance, Product, Warehouse)
        .join(Product, Product.id == InventoryBalance.product_id)
        .join(Warehouse, Warehouse.id == InventoryBalance.warehouse_id)
        .where(InventoryBalance.organization_id == ctx.org_id, InventoryBalance.quantity_on_hand > 0)
    ).all()

    dead = []
    for bal, prod, wh in rows:
        if prod.id not in active_out_ids:
            dead.append(
                {
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "warehouse_code": wh.code,
                    "on_hand": bal.quantity_on_hand,
                    "tied_capital_usd": round(bal.quantity_on_hand * (prod.unit_cost or 0.0), 2),
                }
            )
    return {"lookback_days": days, "dead_stock_count": len(dead), "total_tied_capital_usd": round(sum(d["tied_capital_usd"] for d in dead), 2), "items": dead}
