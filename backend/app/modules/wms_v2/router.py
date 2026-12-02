"""Clean-room V2.0 WMS Router: Barcode Scan, FEFO Batches, Cycle Counts, In-Transit Transfers,
Unified Approval Queue, ABC Analysis, and Dead Stock Report."""

from __future__ import annotations

import secrets
from datetime import date, timedelta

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
from app.modules.wms_v2.models import (
    ApprovalRequest,
    CycleCountLine,
    CycleCountSession,
    InTransitTransfer,
    WarehouseTask,
)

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


# ========= E-COMMERCE WAVE PICKING (DALGA TOPLAMA) =========
class WavePickRequest(BaseModel):
    warehouse_id: str
    order_ids: list[str] = Field(default_factory=list)


@router.post("/wave-pick")
def generate_wave_pick_plan(
    payload: WavePickRequest,
    ctx: TenantContext = Depends(require("orders:read")),
    db: Session = Depends(get_db),
):
    """Batch multiple outbound orders into a single FEFO-aware, corridor-sorted picking wave."""
    ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    stmt = select(Order).where(
        Order.organization_id == ctx.org_id,
        Order.warehouse_id == payload.warehouse_id,
        Order.order_type == "outbound",
        Order.status.in_(["open", "confirmed", "picking"]),
    )
    if payload.order_ids:
        stmt = stmt.where(Order.id.in_(payload.order_ids))
    orders = db.scalars(stmt.order_by(Order.created_at.asc()).limit(50)).all()
    if not orders:
        return {
            "wave_number": f"WAVE-{secrets.token_hex(2).upper()}",
            "warehouse_id": payload.warehouse_id,
            "orders_included": [],
            "total_units": 0.0,
            "stops": [],
        }

    order_map = {o.id: o.order_number for o in orders}
    lines = db.scalars(
        select(OrderLine).where(OrderLine.organization_id == ctx.org_id, OrderLine.order_id.in_(list(order_map.keys())))
    ).all()

    demand_by_prod: dict[str, dict] = {}
    for ln in lines:
        rem = max(0.0, float(ln.quantity) - float(getattr(ln, "picked_quantity", 0.0) or 0.0))
        if rem <= 0:
            continue
        entry = demand_by_prod.setdefault(ln.product_id, {"qty": 0.0, "orders": set()})
        entry["qty"] += rem
        entry["orders"].add(order_map[ln.order_id])

    prod_ids = list(demand_by_prod.keys())
    prods = {p.id: p for p in db.scalars(select(Product).where(Product.id.in_(prod_ids))).all()} if prod_ids else {}

    stops: list[dict] = []
    for pid, info in demand_by_prod.items():
        prod = prods.get(pid)
        if not prod:
            continue
        needed = info["qty"]
        bal_rows = db.execute(
            select(InventoryBalance, Bin, Batch)
            .join(Bin, Bin.id == InventoryBalance.bin_id)
            .outerjoin(Batch, Batch.id == InventoryBalance.batch_id)
            .where(
                InventoryBalance.organization_id == ctx.org_id,
                InventoryBalance.warehouse_id == payload.warehouse_id,
                InventoryBalance.product_id == pid,
                InventoryBalance.quantity_on_hand > 0,
            )
            .order_by(Batch.expires_on.asc().nullslast(), Bin.code.asc())
        ).all()
        for bal, b, batch in bal_rows:
            if needed <= 0:
                break
            if batch and getattr(batch, "quality_status", None) == "blocked":
                continue
            avail = float(bal.quantity_available)
            if avail <= 0:
                continue
            take = min(needed, avail)
            needed -= take
            stops.append(
                {
                    "bin_id": b.id,
                    "bin_code": b.code,
                    "product_id": pid,
                    "sku": prod.sku,
                    "product_name": prod.name,
                    "pick_qty": round(take, 2),
                    "batch_number": batch.batch_number if batch else None,
                    "expires_on": batch.expires_on.isoformat() if batch and batch.expires_on else None,
                    "orders": sorted(info["orders"]),
                }
            )

    # Sort stops by bin code so picker walks aisles in linear order
    stops.sort(key=lambda s: s["bin_code"])
    for idx, st in enumerate(stops, start=1):
        st["sequence"] = idx

    return {
        "wave_number": f"WAVE-{secrets.token_hex(3).upper()}",
        "warehouse_id": payload.warehouse_id,
        "orders_included": list(order_map.values()),
        "total_units": round(sum(s["pick_qty"] for s in stops), 2),
        "stops": stops,
    }


# ========= TURKEY GIB E-WAYBILL (e-İRSALİYE) FAST RECEIVING =========
class EWaybillLine(BaseModel):
    sku: str = Field(min_length=1, max_length=120)
    quantity: float = Field(gt=0)
    batch_number: str | None = None
    expires_on: date | None = None


class EWaybillReceiveRequest(BaseModel):
    warehouse_id: str
    waybill_no: str = Field(min_length=2, max_length=80)
    supplier_name: str | None = None
    lines: list[EWaybillLine] = Field(min_length=1, max_length=200)
    auto_receive: bool = True


@router.post("/e-waybill-receive", status_code=status.HTTP_201_CREATED)
def receive_e_waybill(
    payload: EWaybillReceiveRequest,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    """Fast receiving from Turkish GİB e-İrsaliye lines with automatic putaway bin suggestion."""
    ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    all_bins = db.scalars(
        select(Bin).where(Bin.organization_id == ctx.org_id, Bin.warehouse_id == payload.warehouse_id, Bin.is_active.is_(True)).order_by(Bin.code.asc())
    ).all()
    if not all_bins:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Warehouse has no active bins for putaway")

    used_bin_ids = set(
        db.scalars(
            select(InventoryBalance.bin_id).where(
                InventoryBalance.organization_id == ctx.org_id,
                InventoryBalance.warehouse_id == payload.warehouse_id,
                InventoryBalance.quantity_on_hand > 0,
            )
        ).all()
    )
    empty_bins = [b for b in all_bins if b.id not in used_bin_ids]

    putaway_plan: list[dict] = []
    unmatched_skus: list[str] = []
    received_count = 0

    for idx, ln in enumerate(payload.lines):
        code_q = ln.sku.strip()
        prod = db.scalar(
            select(Product).where(
                Product.organization_id == ctx.org_id,
                (Product.sku == code_q) | (Product.barcode == code_q),
            )
        )
        if not prod:
            unmatched_skus.append(code_q)
            continue

        # Prefer an existing bin holding the same product, otherwise an empty bin, otherwise first bin
        same_bin_id = db.scalar(
            select(InventoryBalance.bin_id).where(
                InventoryBalance.organization_id == ctx.org_id,
                InventoryBalance.warehouse_id == payload.warehouse_id,
                InventoryBalance.product_id == prod.id,
            )
        )
        target_bin = next((b for b in all_bins if b.id == same_bin_id), None)
        if not target_bin:
            target_bin = empty_bins.pop(0) if empty_bins else all_bins[0]

        mv_id = None
        if payload.auto_receive:
            mv = apply_stock_movement(
                db,
                org_id=ctx.org_id,
                warehouse_id=payload.warehouse_id,
                product_id=prod.id,
                bin_id=target_bin.id,
                movement_type="receipt",
                quantity_delta=ln.quantity,
                batch_number=ln.batch_number,
                expires_on=ln.expires_on,
                reference_type="e_waybill",
                reason=f"e-İrsaliye {payload.waybill_no}" + (f" ({payload.supplier_name})" if payload.supplier_name else ""),
                user_id=ctx.user.id,
                idempotency_key=f"ewb:{payload.waybill_no}:{idx}:{prod.sku}",
            )
            mv_id = mv.id
            received_count += 1

        putaway_plan.append(
            {
                "sku": prod.sku,
                "product_name": prod.name,
                "quantity": ln.quantity,
                "suggested_bin_id": target_bin.id,
                "suggested_bin_code": target_bin.code,
                "batch_number": ln.batch_number,
                "movement_id": mv_id,
            }
        )

    record_audit(
        db,
        action="wms.e_waybill_received",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse",
        entity_id=payload.warehouse_id,
        details={"waybill_no": payload.waybill_no, "received_count": received_count},
    )
    db.commit()
    return {
        "waybill_no": payload.waybill_no,
        "supplier_name": payload.supplier_name,
        "warehouse_id": payload.warehouse_id,
        "received_count": received_count,
        "unmatched_skus": unmatched_skus,
        "putaway_plan": putaway_plan,
    }


# ========= FLOOR TASKS (3D DIGITAL TWIN <-> MOBILE PWA SYNC) =========
class WarehouseTaskCreate(BaseModel):
    warehouse_id: str
    task_type: str = Field(pattern="^(putaway|pick|count|transfer)$")
    title: str = Field(min_length=2, max_length=200)
    priority: str = Field(default="normal", pattern="^(normal|high|urgent)$")
    product_id: str | None = None
    from_bin_id: str | None = None
    to_bin_id: str | None = None
    quantity: float = Field(default=1.0, gt=0)
    assigned_to: str | None = None
    notes: str | None = None


@router.get("/tasks")
def list_warehouse_tasks(
    warehouse_id: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: TenantContext = Depends(require("inventory:read")),
    db: Session = Depends(get_db),
):
    stmt = select(WarehouseTask).where(WarehouseTask.organization_id == ctx.org_id)
    if warehouse_id:
        ensure_warehouse_access(db, ctx.org_id, warehouse_id, ctx.warehouse_scope)
        stmt = stmt.where(WarehouseTask.warehouse_id == warehouse_id)
    if status_filter:
        stmt = stmt.where(WarehouseTask.status == status_filter)
    tasks = db.scalars(stmt.order_by(WarehouseTask.created_at.desc()).limit(100)).all()
    bin_ids = {t.from_bin_id for t in tasks if t.from_bin_id} | {t.to_bin_id for t in tasks if t.to_bin_id}
    prod_ids = {t.product_id for t in tasks if t.product_id}
    bins_map = {b.id: b.code for b in db.scalars(select(Bin).where(Bin.id.in_(list(bin_ids)))).all()} if bin_ids else {}
    prods_map = {p.id: p for p in db.scalars(select(Product).where(Product.id.in_(list(prod_ids)))).all()} if prod_ids else {}
    return [
        {
            "id": t.id,
            "warehouse_id": t.warehouse_id,
            "task_type": t.task_type,
            "status": t.status,
            "priority": t.priority,
            "title": t.title,
            "product_id": t.product_id,
            "sku": prods_map[t.product_id].sku if t.product_id in prods_map else None,
            "product_name": prods_map[t.product_id].name if t.product_id in prods_map else None,
            "from_bin_id": t.from_bin_id,
            "from_bin_code": bins_map.get(t.from_bin_id) if t.from_bin_id else None,
            "to_bin_id": t.to_bin_id,
            "to_bin_code": bins_map.get(t.to_bin_id) if t.to_bin_id else None,
            "quantity": t.quantity,
            "assigned_to": t.assigned_to,
            "completed_by": t.completed_by,
            "completed_at": t.completed_at,
            "notes": t.notes,
            "created_at": t.created_at,
        }
        for t in tasks
    ]


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
def create_warehouse_task(
    payload: WarehouseTaskCreate,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    task = WarehouseTask(
        organization_id=ctx.org_id,
        warehouse_id=payload.warehouse_id,
        task_type=payload.task_type,
        priority=payload.priority,
        title=payload.title,
        product_id=payload.product_id,
        from_bin_id=payload.from_bin_id,
        to_bin_id=payload.to_bin_id,
        quantity=payload.quantity,
        assigned_to=payload.assigned_to,
        notes=payload.notes,
    )
    db.add(task)
    db.flush()
    record_audit(
        db,
        action="wms.task_created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse_task",
        entity_id=task.id,
        details={"task_type": task.task_type, "title": task.title},
    )
    db.commit()
    return {"id": task.id, "status": task.status, "title": task.title, "task_type": task.task_type}


@router.patch("/tasks/{task_id}/complete")
def complete_warehouse_task(
    task_id: str,
    ctx: TenantContext = Depends(require("inventory:write")),
    db: Session = Depends(get_db),
):
    task = db.scalar(select(WarehouseTask).where(WarehouseTask.id == task_id, WarehouseTask.organization_id == ctx.org_id))
    if not task:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")
    task.status = "completed"
    task.completed_by = ctx.user.id
    task.completed_at = utc_now()
    record_audit(
        db,
        action="wms.task_completed",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="warehouse_task",
        entity_id=task.id,
    )
    db.commit()
    return {"id": task.id, "status": task.status, "completed_at": task.completed_at}
