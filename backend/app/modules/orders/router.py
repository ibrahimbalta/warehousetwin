import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.inventory.models import InventoryBalance, Product
from app.modules.inventory.service import apply_stock_movement
from app.modules.orders.models import ORDER_TYPES, Order, OrderLine, PickList, Receipt, Shipment
from app.modules.warehouses.models import Bin, Warehouse
from app.modules.warehouses.service import ensure_warehouse_access

router = APIRouter(tags=["Orders, Inbound, Outbound & Picking"])


class OrderLineInput(BaseModel):
    product_id: str
    quantity: float = Field(gt=0)


class OrderCreate(BaseModel):
    order_number: str | None = None
    order_type: str = Field(pattern="^(inbound|outbound|transfer)$")
    warehouse_id: str
    partner_name: str | None = None
    priority: int = Field(default=3, ge=1, le=5)
    expected_date: datetime | None = None
    notes: str | None = None
    lines: list[OrderLineInput] = Field(min_length=1)


class ReceiveLineInput(BaseModel):
    order_line_id: str
    bin_id: str
    quantity: float = Field(gt=0)
    batch_number: str | None = None


class ShipRequest(BaseModel):
    carrier: str | None = "DHL Express"
    tracking_number: str | None = None
    packages: int = Field(default=1, ge=1)
    total_weight_kg: float | None = None


@router.get("/orders")
def list_orders(
    order_type: str | None = None,
    warehouse_id: str | None = None,
    status_filter: str | None = None,
    ctx: TenantContext = Depends(require("orders:read")),
    db: Session = Depends(get_db),
):
    stmt = select(Order).where(Order.organization_id == ctx.org_id)
    if order_type:
        stmt = stmt.where(Order.order_type == order_type)
    if warehouse_id:
        stmt = stmt.where(Order.warehouse_id == warehouse_id)
    if status_filter:
        stmt = stmt.where(Order.status == status_filter)
    orders = db.scalars(stmt.order_by(Order.created_at.desc()).limit(200)).all()
    wh_map = {w.id: w.name for w in db.scalars(select(Warehouse).where(Warehouse.organization_id == ctx.org_id)).all()}
    prod_map = {p.id: p for p in db.scalars(select(Product).where(Product.organization_id == ctx.org_id)).all()}

    results = []
    for o in orders:
        if not ctx.can_access_warehouse(o.warehouse_id):
            continue
        results.append(
            {
                "id": o.id,
                "order_number": o.order_number,
                "order_type": o.order_type,
                "status": o.status,
                "warehouse_id": o.warehouse_id,
                "warehouse_name": wh_map.get(o.warehouse_id),
                "partner_name": o.partner_name,
                "priority": o.priority,
                "expected_date": o.expected_date,
                "completed_at": o.completed_at,
                "created_at": o.created_at,
                "lines": [
                    {
                        "id": ln.id,
                        "product_id": ln.product_id,
                        "sku": prod_map[ln.product_id].sku if ln.product_id in prod_map else "",
                        "product_name": prod_map[ln.product_id].name if ln.product_id in prod_map else "",
                        "quantity": ln.quantity,
                        "quantity_allocated": ln.quantity_allocated,
                        "quantity_picked": ln.quantity_picked,
                        "quantity_received": ln.quantity_received,
                        "allocations": ln.allocations,
                    }
                    for ln in o.lines
                ],
            }
        )
    return results


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_order(payload: OrderCreate, ctx: TenantContext = Depends(require("orders:write")), db: Session = Depends(get_db)):
    if payload.order_type not in ORDER_TYPES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid order_type")
    wh = ensure_warehouse_access(db, ctx.org_id, payload.warehouse_id, ctx.warehouse_scope)
    prefix = "INB" if payload.order_type == "inbound" else "OUT" if payload.order_type == "outbound" else "TRF"
    number = (payload.order_number or f"{prefix}-{secrets.token_hex(3).upper()}").upper()
    if db.scalar(select(Order).where(Order.organization_id == ctx.org_id, Order.order_number == number)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Order {number} already exists")

    order = Order(
        organization_id=ctx.org_id,
        order_number=number,
        order_type=payload.order_type,
        status="confirmed",
        warehouse_id=wh.id,
        partner_name=payload.partner_name,
        priority=payload.priority,
        expected_date=payload.expected_date,
        notes=payload.notes,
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
    record_audit(db, action="order.created", organization_id=ctx.org_id, user_id=ctx.user.id, entity_type="order", entity_id=order.id, details={"order_number": number})
    db.commit()
    return {"id": order.id, "order_number": order.order_number, "status": order.status}


@router.post("/orders/{order_id}/receive")
def receive_inbound_order(
    order_id: str,
    lines: list[ReceiveLineInput],
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.organization_id == ctx.org_id))
    if not order or order.order_type != "inbound":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inbound order not found")
    line_map = {ln.id: ln for ln in order.lines}
    receipt_lines = []
    for item in lines:
        ol = line_map.get(item.order_line_id)
        if not ol:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Order line {item.order_line_id} not found")
        apply_stock_movement(
            db,
            org_id=ctx.org_id,
            warehouse_id=order.warehouse_id,
            product_id=ol.product_id,
            bin_id=item.bin_id,
            movement_type="receipt",
            quantity_delta=item.quantity,
            batch_number=item.batch_number,
            reference_type="inbound_order",
            reference_id=order.id,
            reason=f"Received against {order.order_number}",
            user_id=ctx.user.id,
        )
        ol.quantity_received += item.quantity
        receipt_lines.append({"order_line_id": ol.id, "bin_id": item.bin_id, "quantity": item.quantity})

    all_done = all(ln.quantity_received >= ln.quantity for ln in order.lines)
    order.status = "received" if all_done else "receiving"
    if all_done:
        order.completed_at = utc_now()
    db.add(Receipt(organization_id=ctx.org_id, order_id=order.id, received_by=ctx.user.id, received_at=utc_now(), lines=receipt_lines))
    db.commit()
    return {"order_id": order.id, "status": order.status}


@router.post("/orders/{order_id}/allocate")
def allocate_outbound_order(order_id: str, ctx: TenantContext = Depends(require("orders:write")), db: Session = Depends(get_db)):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.organization_id == ctx.org_id))
    if not order or order.order_type != "outbound":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Outbound order not found")
    if order.status in {"allocated", "picking", "picked", "packed", "shipped"}:
        return {"order_id": order.id, "status": order.status}

    for ol in order.lines:
        needed = ol.quantity - ol.quantity_allocated
        if needed <= 0:
            continue
        balances = db.scalars(
            select(InventoryBalance)
            .where(
                InventoryBalance.organization_id == ctx.org_id,
                InventoryBalance.warehouse_id == order.warehouse_id,
                InventoryBalance.product_id == ol.product_id,
            )
            .order_by(InventoryBalance.quantity_on_hand.desc())
        ).all()
        allocs = list(ol.allocations or [])
        for bal in balances:
            avail = bal.quantity_available
            if avail <= 0:
                continue
            take = min(avail, needed)
            apply_stock_movement(
                db,
                org_id=ctx.org_id,
                warehouse_id=order.warehouse_id,
                product_id=ol.product_id,
                bin_id=bal.bin_id,
                movement_type="reserve",
                quantity_delta=0.0,
                reserved_delta=take,
                reference_type="outbound_order",
                reference_id=order.id,
                reason=f"Reserved for {order.order_number}",
                user_id=ctx.user.id,
            )
            b = db.get(Bin, bal.bin_id)
            allocs.append({"bin_id": bal.bin_id, "bin_code": b.code if b else "", "quantity": take})
            ol.quantity_allocated += take
            needed -= take
            if needed <= 0:
                break
        if needed > 0:
            raise HTTPException(status.HTTP_409_CONFLICT, f"Insufficient available stock to allocate order {order.order_number}")
        ol.allocations = allocs

    order.status = "allocated"
    db.commit()
    return {"order_id": order.id, "status": order.status, "lines": [{"id": ln.id, "allocations": ln.allocations} for ln in order.lines]}


@router.post("/orders/{order_id}/pick-pack")
def pick_and_pack_order(order_id: str, ctx: TenantContext = Depends(require("orders:write")), db: Session = Depends(get_db)):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.organization_id == ctx.org_id))
    if not order or order.order_type != "outbound":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Outbound order not found")
    if order.status == "confirmed":
        # Auto-allocate if user clicks Pick & Pack directly
        allocate_outbound_order(order_id, ctx, db)
        db.refresh(order)
    if order.status not in {"allocated", "picking"}:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Order must be allocated before picking (current: {order.status})")

    for ol in order.lines:
        for alloc in ol.allocations or []:
            qty = float(alloc["quantity"])
            apply_stock_movement(
                db,
                org_id=ctx.org_id,
                warehouse_id=order.warehouse_id,
                product_id=ol.product_id,
                bin_id=alloc["bin_id"],
                movement_type="pick",
                quantity_delta=-qty,
                reserved_delta=-qty,
                reference_type="outbound_order",
                reference_id=order.id,
                reason=f"Picked & packed for {order.order_number}",
                user_id=ctx.user.id,
                idempotency_key=f"pick:{order.id}:{ol.id}:{alloc['bin_id']}",
            )
            ol.quantity_picked += qty
    order.status = "packed"
    db.commit()
    return {"order_id": order.id, "status": order.status}


@router.post("/orders/{order_id}/ship")
def ship_order(
    order_id: str,
    payload: ShipRequest,
    ctx: TenantContext = Depends(require("orders:write")),
    db: Session = Depends(get_db),
):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.organization_id == ctx.org_id))
    if not order or order.order_type != "outbound":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Outbound order not found")
    if order.status != "packed":
        raise HTTPException(status.HTTP_409_CONFLICT, "Order must be packed before shipping")
    shipment = Shipment(
        organization_id=ctx.org_id,
        order_id=order.id,
        carrier=payload.carrier,
        tracking_number=payload.tracking_number or f"TRK-{secrets.token_hex(4).upper()}",
        packages=payload.packages,
        total_weight_kg=payload.total_weight_kg,
        shipped_at=utc_now(),
    )
    db.add(shipment)
    order.status = "shipped"
    order.completed_at = utc_now()
    db.commit()
    return {"order_id": order.id, "status": order.status, "tracking_number": shipment.tracking_number}


@router.get("/pick-lists")
def list_pick_lists(warehouse_id: str | None = None, ctx: TenantContext = Depends(require("orders:read")), db: Session = Depends(get_db)):
    stmt = select(PickList).where(PickList.organization_id == ctx.org_id)
    if warehouse_id:
        stmt = stmt.where(PickList.warehouse_id == warehouse_id)
    rows = db.scalars(stmt.order_by(PickList.created_at.desc()).limit(50)).all()
    return [
        {
            "id": p.id,
            "warehouse_id": p.warehouse_id,
            "order_ids": p.order_ids,
            "status": p.status,
            "stops": p.stops,
            "path": p.path,
            "total_distance_m": p.total_distance_m,
            "naive_distance_m": p.naive_distance_m,
            "algorithm": p.algorithm,
            "created_at": p.created_at,
        }
        for p in rows
    ]
