import csv
import io
from datetime import date

from fastapi import HTTPException, status
from openpyxl import load_workbook
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.core.security import utc_now
from app.modules.inventory.models import (
    Batch,
    ImportJob,
    InventoryBalance,
    InventoryMovement,
    Product,
    ProductCategory,
    SerialNumber,
)
from app.modules.tenants.models import Notification
from app.modules.warehouses.models import Bin
from app.ws.manager import ws_manager


def apply_stock_movement(
    db: Session,
    *,
    org_id: str,
    warehouse_id: str,
    product_id: str,
    bin_id: str,
    movement_type: str,
    quantity_delta: float,
    reserved_delta: float = 0.0,
    batch_number: str | None = None,
    expires_on: date | None = None,
    serial_number: str | None = None,
    reference_type: str | None = None,
    reference_id: str | None = None,
    reason: str | None = None,
    user_id: str | None = None,
    idempotency_key: str | None = None,
    source_system: str | None = None,
) -> InventoryMovement:
    """Atomically update InventoryBalance and append an immutable InventoryMovement entry."""
    if idempotency_key:
        existing = db.scalar(
            select(InventoryMovement).where(
                InventoryMovement.organization_id == org_id,
                InventoryMovement.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            return existing

    product = db.scalar(select(Product).where(Product.id == product_id, Product.organization_id == org_id))
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")

    bin_row = db.scalar(select(Bin).where(Bin.id == bin_id, Bin.organization_id == org_id, Bin.warehouse_id == warehouse_id))
    if bin_row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Target storage bin not found in warehouse")

    batch_id: str | None = None
    batch_key = "-"
    if batch_number:
        batch = db.scalar(select(Batch).where(Batch.product_id == product.id, Batch.batch_number == batch_number))
        if batch is None:
            batch = Batch(organization_id=org_id, product_id=product.id, batch_number=batch_number, expires_on=expires_on)
            db.add(batch)
            db.flush()
        batch_id = batch.id
        batch_key = batch.id

    stmt = (
        select(InventoryBalance)
        .where(
            InventoryBalance.organization_id == org_id,
            InventoryBalance.product_id == product.id,
            InventoryBalance.bin_id == bin_row.id,
            InventoryBalance.batch_key == batch_key,
        )
        .with_for_update()
    )
    balance = db.scalar(stmt)
    if balance is None:
        balance = InventoryBalance(
            organization_id=org_id,
            warehouse_id=warehouse_id,
            product_id=product.id,
            bin_id=bin_row.id,
            batch_id=batch_id,
            batch_key=batch_key,
            quantity_on_hand=0.0,
            quantity_reserved=0.0,
        )
        db.add(balance)
        db.flush()

    new_on_hand = round(balance.quantity_on_hand + quantity_delta, 6)
    new_reserved = round(balance.quantity_reserved + reserved_delta, 6)

    if new_on_hand < 0:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Insufficient on-hand stock for SKU {product.sku} in bin {bin_row.code}: available {balance.quantity_on_hand}, delta {quantity_delta}",
        )
    if new_reserved < 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "Reserved quantity cannot become negative")
    if new_reserved > new_on_hand:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Insufficient available stock to reserve for SKU {product.sku} in bin {bin_row.code}",
        )

    now = utc_now()
    balance.quantity_on_hand = new_on_hand
    balance.quantity_reserved = new_reserved
    balance.last_movement_at = now

    # Atomic SerialNumber tracking when serial_number is provided
    if serial_number and serial_number.strip():
        sn_code = serial_number.strip()
        sn = db.scalar(
            select(SerialNumber).where(
                SerialNumber.organization_id == org_id,
                SerialNumber.product_id == product.id,
                SerialNumber.serial == sn_code,
            )
        )
        if quantity_delta > 0:
            if sn and sn.status == "in_stock" and sn.bin_id != bin_row.id:
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    f"Serial {sn_code} is already in stock in another bin",
                )
            if sn is None:
                sn = SerialNumber(
                    organization_id=org_id,
                    product_id=product.id,
                    serial=sn_code,
                    bin_id=bin_row.id,
                    status="in_stock",
                )
                db.add(sn)
            else:
                sn.bin_id = bin_row.id
                sn.status = "in_stock"
        elif quantity_delta < 0 and sn is not None:
            sn.status = "shipped"
            sn.bin_id = None

    movement = InventoryMovement(
        organization_id=org_id,
        created_at=now,
        warehouse_id=warehouse_id,
        product_id=product.id,
        bin_id=bin_row.id,
        batch_id=batch_id,
        movement_type=movement_type,
        quantity_delta=quantity_delta,
        reserved_delta=reserved_delta,
        balance_after=new_on_hand,
        reference_type=reference_type,
        reference_id=reference_id,
        reason=reason,
        user_id=user_id,
        idempotency_key=idempotency_key,
        source_system=source_system,
    )
    db.add(movement)
    try:
        db.flush()
    except StaleDataError as exc:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Concurrent stock update conflict for SKU {product.sku} in bin {bin_row.code}; please retry",
        ) from exc

    # Check low stock threshold across org for notification
    total_sku_qty = db.scalar(
        select(func.coalesce(func.sum(InventoryBalance.quantity_on_hand), 0.0)).where(
            InventoryBalance.organization_id == org_id, InventoryBalance.product_id == product.id
        )
    ) or 0.0
    if product.min_stock > 0 and total_sku_qty < product.min_stock and quantity_delta < 0:
        db.add(
            Notification(
                organization_id=org_id,
                severity="warning",
                category="inventory",
                title=f"Low stock alert: {product.sku}",
                message=f"{product.name} ({product.sku}) fell to {total_sku_qty:.1f} {product.unit} (min {product.min_stock:.1f}).",
                link="/inventory",
            )
        )

    ws_manager.emit_sync(
        org_id,
        "inventory.movement",
        {
            "warehouse_id": warehouse_id,
            "product_id": product.id,
            "sku": product.sku,
            "bin_id": bin_row.id,
            "bin_code": bin_row.code,
            "movement_type": movement_type,
            "quantity_delta": quantity_delta,
            "balance_after": new_on_hand,
        },
    )
    return movement


def parse_tabular_file(filename: str, raw_bytes: bytes) -> list[dict[str, str]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        return [{(k or "").strip(): (v or "").strip() for k, v in row.items()} for row in reader]
    if lower.endswith(".xlsx") or lower.endswith(".xlsm"):
        wb = load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            return []
        headers = [str(h).strip() if h is not None else "" for h in rows[0]]
        result: list[dict[str, str]] = []
        for r in rows[1:]:
            if all(v is None or str(v).strip() == "" for v in r):
                continue
            item = {headers[i]: ("" if i >= len(r) or r[i] is None else str(r[i]).strip()) for i in range(len(headers)) if headers[i]}
            result.append(item)
        return result
    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unsupported file format. Upload .csv or .xlsx")


def run_import(
    db: Session,
    *,
    org_id: str,
    user_id: str,
    entity: str,
    filename: str,
    raw_bytes: bytes,
    field_mapping: dict[str, str] | None = None,
    warehouse_id: str | None = None,
) -> ImportJob:
    rows = parse_tabular_file(filename, raw_bytes)
    mapping = field_mapping or {}

    def col(row: dict[str, str], target: str) -> str:
        source_col = mapping.get(target, target)
        return (row.get(source_col) or row.get(target) or "").strip()

    seen_keys: set[str] = set()
    success_rows: list[dict] = []
    failed_rows: list[dict] = []
    duplicate_rows: list[dict] = []

    for idx, row in enumerate(rows, start=2):
        try:
            if entity == "products":
                sku = col(row, "sku").upper()
                name = col(row, "name")
                if not sku or not name:
                    failed_rows.append({"row": idx, "error": "Missing required sku or name", "raw": row})
                    continue
                if sku in seen_keys or db.scalar(select(Product).where(Product.organization_id == org_id, Product.sku == sku)):
                    duplicate_rows.append({"row": idx, "key": sku, "reason": "Duplicate SKU"})
                    continue
                seen_keys.add(sku)
                cat_name = col(row, "category")
                cat_id = None
                if cat_name:
                    cat = db.scalar(select(ProductCategory).where(ProductCategory.organization_id == org_id, ProductCategory.name == cat_name))
                    if cat is None:
                        cat = ProductCategory(organization_id=org_id, name=cat_name)
                        db.add(cat)
                        db.flush()
                    cat_id = cat.id
                prod = Product(
                    organization_id=org_id,
                    sku=sku,
                    name=name,
                    barcode=col(row, "barcode") or None,
                    category_id=cat_id,
                    unit=col(row, "unit") or "EA",
                    min_stock=float(col(row, "min_stock") or 0),
                    reorder_point=float(col(row, "reorder_point") or 0),
                    unit_cost=float(col(row, "unit_cost")) if col(row, "unit_cost") else None,
                    weight_kg=float(col(row, "weight_kg")) if col(row, "weight_kg") else None,
                )
                db.add(prod)
                db.flush()
                success_rows.append({"row": idx, "sku": sku})
            elif entity == "inventory":
                if not warehouse_id:
                    raise ValueError("warehouse_id is required for inventory import")
                sku = col(row, "sku").upper()
                bin_code = col(row, "bin_code").upper()
                qty_str = col(row, "quantity")
                if not sku or not bin_code or not qty_str:
                    failed_rows.append({"row": idx, "error": "Missing sku, bin_code, or quantity", "raw": row})
                    continue
                qty = float(qty_str)
                if qty < 0:
                    failed_rows.append({"row": idx, "error": "Negative quantity not allowed", "raw": row})
                    continue
                dedup_key = f"{sku}::{bin_code}::{col(row, 'batch_number')}"
                if dedup_key in seen_keys:
                    duplicate_rows.append({"row": idx, "key": dedup_key, "reason": "Duplicate SKU+Bin in file"})
                    continue
                seen_keys.add(dedup_key)
                prod = db.scalar(select(Product).where(Product.organization_id == org_id, Product.sku == sku))
                if not prod:
                    failed_rows.append({"row": idx, "error": f"Unknown SKU: {sku}", "raw": row})
                    continue
                b = db.scalar(select(Bin).where(Bin.warehouse_id == warehouse_id, Bin.code == bin_code))
                if not b:
                    failed_rows.append({"row": idx, "error": f"Unknown bin code: {bin_code}", "raw": row})
                    continue
                apply_stock_movement(
                    db,
                    org_id=org_id,
                    warehouse_id=warehouse_id,
                    product_id=prod.id,
                    bin_id=b.id,
                    movement_type="receipt",
                    quantity_delta=qty,
                    batch_number=col(row, "batch_number") or None,
                    reference_type="csv_import",
                    reason=f"Imported from {filename}",
                    user_id=user_id,
                    source_system="csv_import",
                )
                success_rows.append({"row": idx, "sku": sku, "bin": bin_code, "quantity": qty})
            else:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "entity must be 'products' or 'inventory'")
        except HTTPException as exc:
            failed_rows.append({"row": idx, "error": exc.detail, "raw": row})
        except Exception as exc:
            failed_rows.append({"row": idx, "error": str(exc), "raw": row})

    job = ImportJob(
        organization_id=org_id,
        entity=entity,
        filename=filename,
        status="completed_with_errors" if failed_rows else "completed",
        total_rows=len(rows),
        success_count=len(success_rows),
        failed_count=len(failed_rows),
        duplicate_count=len(duplicate_rows),
        field_mapping=mapping,
        report={
            "successful": success_rows[:200],
            "failed": failed_rows[:200],
            "duplicates": duplicate_rows[:200],
        },
        user_id=user_id,
    )
    db.add(job)
    db.commit()
    return job
