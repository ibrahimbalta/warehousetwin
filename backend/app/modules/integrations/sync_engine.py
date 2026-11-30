import hashlib
import json
import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decrypt_json_secrets, utc_now
from app.modules.integrations.connectors.adapters import build_connector
from app.modules.integrations.models import (
    ExternalRecordLink,
    IntegrationConnection,
    SyncConflict,
    SyncJob,
)
from app.modules.inventory.models import InventoryBalance, Product
from app.modules.inventory.service import apply_stock_movement
from app.modules.warehouses.models import Bin, Warehouse
from app.modules.warehouses.service import generate_standard_layout
from app.ws.manager import ws_manager


def _hash_payload(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def run_connection_sync(
    db: Session,
    *,
    conn: IntegrationConnection,
    trigger: str = "manual",
    sync_type: str = "full",
    idempotency_key: str | None = None,
) -> SyncJob:
    if idempotency_key:
        existing = db.scalar(select(SyncJob).where(SyncJob.idempotency_key == idempotency_key))
        if existing is not None:
            return existing

    started = utc_now()
    t0 = time.perf_counter()
    job = SyncJob(
        organization_id=conn.organization_id,
        connection_id=conn.id,
        trigger=trigger,
        sync_type=sync_type,
        status="running",
        started_at=started,
        idempotency_key=idempotency_key,
    )
    db.add(job)
    db.flush()

    secrets = decrypt_json_secrets(conn.secrets_encrypted)
    connector = build_connector(conn.connector_type, conn.config or {}, secrets, conn.mode)
    mapping_rules = (conn.sync_policy or {}).get("overwrite_fields", [])

    processed = created = updated = skipped = failed = conflicts = 0
    errors: list[dict] = []
    max_retries = int((conn.sync_policy or {}).get("max_retries", 2))

    try:
        bundle = None
        last_exc: Exception | None = None
        for attempt in range(1, max_retries + 2):
            job.attempts = attempt
            try:
                bundle = connector.sync(conn.sync_cursor or {})
                break
            except Exception as exc:
                last_exc = exc
                if attempt <= max_retries:
                    time.sleep(0.1 * attempt)
        if bundle is None:
            raise last_exc or RuntimeError("Connector sync failed")

        # Determine or create target warehouse for synced data
        target_wh: Warehouse | None = None
        if conn.target_warehouse_id:
            target_wh = db.get(Warehouse, conn.target_warehouse_id)
        if target_wh is None:
            for wh_rec in bundle["warehouses"].records:
                code = str(wh_rec["code"]).upper()
                target_wh = db.scalar(select(Warehouse).where(Warehouse.organization_id == conn.organization_id, Warehouse.code == code))
                if target_wh is None:
                    target_wh = Warehouse(
                        organization_id=conn.organization_id,
                        code=code,
                        name=wh_rec["name"],
                        country=wh_rec.get("country"),
                        length_m=50,
                        width_m=35,
                        height_m=10,
                        source_system=conn.connector_type,
                        external_id=wh_rec["external_id"],
                        last_synced_at=started,
                    )
                    db.add(target_wh)
                    db.flush()
                    generate_standard_layout(db, org_id=conn.organization_id, warehouse=target_wh, aisle_count=2, racks_per_aisle_side=2, shelf_count=3)
                    created += 1
                processed += 1
                break
        if target_wh is None:
            target_wh = db.scalar(select(Warehouse).where(Warehouse.organization_id == conn.organization_id))

        # Ensure locations exist in target warehouse
        if target_wh is not None:
            for loc in bundle["locations"].records:
                processed += 1
                code = str(loc["code"]).upper()
                if not db.scalar(select(Bin).where(Bin.warehouse_id == target_wh.id, Bin.code == code)):
                    db.add(
                        Bin(
                            organization_id=conn.organization_id,
                            warehouse_id=target_wh.id,
                            code=code,
                            x=5.0,
                            y=5.0,
                            z=0.2,
                            max_capacity_units=float(loc.get("max_capacity_units", 120)),
                            source_system=conn.connector_type,
                            external_id=loc["external_id"],
                            last_synced_at=started,
                        )
                    )
                    created += 1
                else:
                    skipped += 1
            db.flush()

        # Sync products with source-system ownership & conflict detection
        for rec in bundle["products"].records:
            processed += 1
            ext_id = str(rec["external_id"])
            sku = str(rec["sku"]).upper()
            payload_hash = _hash_payload(rec)
            link = db.scalar(
                select(ExternalRecordLink).where(
                    ExternalRecordLink.connection_id == conn.id,
                    ExternalRecordLink.entity_type == "product",
                    ExternalRecordLink.external_id == ext_id,
                )
            )
            existing_prod = db.scalar(select(Product).where(Product.organization_id == conn.organization_id, Product.sku == sku))

            if link is not None and link.payload_hash == payload_hash:
                skipped += 1
                continue

            if existing_prod is None:
                prod = Product(
                    organization_id=conn.organization_id,
                    sku=sku,
                    name=rec["name"],
                    unit=rec.get("unit", "EA"),
                    barcode=rec.get("barcode"),
                    min_stock=float(rec.get("min_stock", 0)),
                    source_system=conn.connector_type,
                    external_id=ext_id,
                    external_version=rec.get("external_version"),
                    last_synced_at=started,
                )
                db.add(prod)
                db.flush()
                db.add(
                    ExternalRecordLink(
                        organization_id=conn.organization_id,
                        connection_id=conn.id,
                        entity_type="product",
                        external_id=ext_id,
                        internal_id=prod.id,
                        external_version=rec.get("external_version"),
                        payload_hash=payload_hash,
                        last_synced_at=started,
                    )
                )
                created += 1
            else:
                # Conflict detection: if existing product wasn't owned by this source or has different name without explicit overwrite rule
                if existing_prod.name != rec["name"] and "name" not in mapping_rules and existing_prod.source_system != conn.connector_type:
                    db.add(
                        SyncConflict(
                            organization_id=conn.organization_id,
                            connection_id=conn.id,
                            sync_job_id=job.id,
                            entity_type="product",
                            external_id=ext_id,
                            internal_id=existing_prod.id,
                            field="name",
                            local_value=existing_prod.name,
                            remote_value=rec["name"],
                        )
                    )
                    conflicts += 1
                    skipped += 1
                else:
                    existing_prod.name = rec["name"]
                    existing_prod.last_synced_at = started
                    existing_prod.external_version = rec.get("external_version")
                    if link is None:
                        db.add(
                            ExternalRecordLink(
                                organization_id=conn.organization_id,
                                connection_id=conn.id,
                                entity_type="product",
                                external_id=ext_id,
                                internal_id=existing_prod.id,
                                external_version=rec.get("external_version"),
                                payload_hash=payload_hash,
                                last_synced_at=started,
                            )
                        )
                    else:
                        link.payload_hash = payload_hash
                        link.last_synced_at = started
                    updated += 1

        # Sync inventory balances via immutable movement ledger (delta-based idempotency)
        if target_wh is not None:
            fallback_bin = db.scalar(select(Bin).where(Bin.warehouse_id == target_wh.id))
            for inv in bundle["inventory"].records:
                processed += 1
                sku = str(inv["sku"]).upper()
                prod = db.scalar(select(Product).where(Product.organization_id == conn.organization_id, Product.sku == sku))
                if not prod:
                    failed += 1
                    errors.append({"entity": "inventory", "sku": sku, "error": "Product not found"})
                    continue
                bin_code = str(inv.get("bin_code", "")).upper()
                target_bin = (
                    db.scalar(select(Bin).where(Bin.warehouse_id == target_wh.id, Bin.code == bin_code))
                    if bin_code
                    else fallback_bin
                ) or fallback_bin
                if not target_bin:
                    failed += 1
                    continue
                current_bal = db.scalar(
                    select(InventoryBalance).where(
                        InventoryBalance.product_id == prod.id,
                        InventoryBalance.bin_id == target_bin.id,
                        InventoryBalance.batch_key == "-",
                    )
                )
                current_qty = current_bal.quantity_on_hand if current_bal else 0.0
                delta = round(float(inv["quantity"]) - current_qty, 6)
                if abs(delta) > 1e-6:
                    apply_stock_movement(
                        db,
                        org_id=conn.organization_id,
                        warehouse_id=target_wh.id,
                        product_id=prod.id,
                        bin_id=target_bin.id,
                        movement_type="sync",
                        quantity_delta=delta,
                        reference_type="erp_sync",
                        reference_id=job.id,
                        reason=f"Synced from {conn.connector_type} ({conn.mode})",
                        idempotency_key=f"sync:{job.id}:{prod.id}:{target_bin.id}",
                        source_system=conn.connector_type,
                    )
                    updated += 1
                else:
                    skipped += 1

        finished = utc_now()
        job.status = "completed_with_conflicts" if conflicts else "completed"
        job.finished_at = finished
        job.duration_ms = int((time.perf_counter() - t0) * 1000)
        job.records_processed = processed
        job.records_created = created
        job.records_updated = updated
        job.records_skipped = skipped
        job.records_failed = failed
        job.conflicts = conflicts
        job.error_details = errors or None
        job.summary = {"mode": conn.mode, "simulated": conn.mode == "sandbox", "warehouse_id": target_wh.id if target_wh else None}

        conn.status = "connected"
        conn.health = "healthy"
        conn.last_successful_sync_at = finished
        conn.last_error = None
        db.commit()

        ws_manager.emit_sync(
            conn.organization_id,
            "integration.synced",
            {"connection_id": conn.id, "name": conn.name, "job_id": job.id, "status": job.status},
        )
        return job
    except Exception as exc:
        finished = utc_now()
        job.status = "failed"
        job.finished_at = finished
        job.duration_ms = int((time.perf_counter() - t0) * 1000)
        job.error_details = [{"error": str(exc)}]
        conn.health = "degraded"
        conn.last_failed_sync_at = finished
        conn.last_error = str(exc)
        db.commit()
        return job
    finally:
        connector.disconnect()
