from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.network import SSRFError, validate_outbound_url
from app.core.security import decrypt_json_secrets, encrypt_json_secrets, mask_secret
from app.db.session import get_db
from app.modules.integrations.connectors.adapters import CONNECTOR_REGISTRY, build_connector
from app.modules.integrations.models import IntegrationConnection, SyncConflict, SyncJob, WebhookEvent
from app.modules.integrations.sync_engine import run_connection_sync
from app.modules.inventory.models import Product

router = APIRouter(prefix="/integrations", tags=["ERP Integration Hub"])


class ConnectionCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    connector_type: str = Field(pattern="^(sap|odoo|dynamics|oracle|generic|csv)$")
    variant: str | None = None
    mode: str = Field(default="sandbox", pattern="^(sandbox|live)$")
    access_mode: str = Field(default="read_only", pattern="^(read_only|read_write)$")
    config: dict = Field(default_factory=dict)
    secrets: dict = Field(default_factory=dict)
    sync_policy: dict = Field(default_factory=lambda: {"schedule_minutes": 60, "max_retries": 2, "overwrite_fields": []})
    target_warehouse_id: str | None = None


class ConnectionUpdate(BaseModel):
    name: str | None = None
    mode: str | None = Field(default=None, pattern="^(sandbox|live)$")
    access_mode: str | None = Field(default=None, pattern="^(read_only|read_write)$")
    config: dict | None = None
    secrets: dict | None = None
    sync_policy: dict | None = None
    is_enabled: bool | None = None


class SyncTriggerRequest(BaseModel):
    sync_type: str = Field(default="full", pattern="^(full|incremental)$")
    idempotency_key: str | None = None


class ConflictResolveRequest(BaseModel):
    resolution: str = Field(pattern="^(keep_local|accept_remote)$")


def _serialize_conn(c: IntegrationConnection) -> dict:
    secrets = decrypt_json_secrets(c.secrets_encrypted)
    masked_secrets = {k: mask_secret(str(v)) for k, v in secrets.items()}
    return {
        "id": c.id,
        "name": c.name,
        "connector_type": c.connector_type,
        "variant": c.variant,
        "mode": c.mode,
        "access_mode": c.access_mode,
        "config": c.config,
        "secrets_masked": masked_secrets,
        "status": c.status,
        "health": c.health,
        "sync_policy": c.sync_policy,
        "target_warehouse_id": c.target_warehouse_id,
        "last_successful_sync_at": c.last_successful_sync_at,
        "last_failed_sync_at": c.last_failed_sync_at,
        "last_error": c.last_error,
        "is_enabled": c.is_enabled,
        "created_at": c.created_at,
    }


@router.get("/catalog")
def connector_catalog(ctx: TenantContext = Depends(require("integrations:read"))):  # noqa: ARG001
    return [
        {"type": "sap", "name": "SAP S/4HANA / Cloud / EWM", "auth": "OAuth 2.0", "protocols": ["OData v2/v4", "REST"], "variants": ["s4hana_cloud", "s4hana_onprem", "sap_ewm"]},
        {"type": "odoo", "name": "Odoo ERP", "auth": "API Key (Bearer)", "protocols": ["Odoo External JSON-2 API"], "variants": ["odoo_19_plus", "odoo_enterprise"]},
        {"type": "dynamics", "name": "Microsoft Dynamics 365", "auth": "Entra ID OAuth 2.0", "protocols": ["REST API"], "variants": ["business_central", "d365_scm"]},
        {"type": "oracle", "name": "Oracle Fusion Cloud SCM", "auth": "OAuth 2.0", "protocols": ["REST API"], "variants": ["fusion_scm"]},
        {"type": "generic", "name": "Generic REST & Webhooks", "auth": "Bearer / API Key / Headers", "protocols": ["REST", "Webhook"], "variants": ["custom"]},
        {"type": "csv", "name": "CSV / Excel Batch Connector", "auth": "User RBAC", "protocols": ["File Upload"], "variants": ["tabular"]},
    ]


@router.get("")
def list_connections(ctx: TenantContext = Depends(require("integrations:read")), db: Session = Depends(get_db)):
    conns = db.scalars(
        select(IntegrationConnection).where(IntegrationConnection.organization_id == ctx.org_id).order_by(IntegrationConnection.created_at.desc())
    ).all()
    return [_serialize_conn(c) for c in conns]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_connection(payload: ConnectionCreate, ctx: TenantContext = Depends(require("integrations:write")), db: Session = Depends(get_db)):
    if payload.connector_type not in CONNECTOR_REGISTRY:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unsupported connector")
    # SSRF guard for any outbound URL configured on the connector
    for url_key in ("base_url", "endpoint_url", "url", "webhook_url"):
        raw_url = payload.config.get(url_key)
        if isinstance(raw_url, str) and raw_url.strip():
            try:
                validate_outbound_url(raw_url)
            except SSRFError as exc:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Invalid {url_key}: {exc}") from exc
    conn = IntegrationConnection(
        organization_id=ctx.org_id,
        name=payload.name,
        connector_type=payload.connector_type,
        variant=payload.variant,
        mode=payload.mode,
        access_mode=payload.access_mode,
        config=payload.config,
        secrets_encrypted=encrypt_json_secrets(payload.secrets) if payload.secrets else None,
        sync_policy=payload.sync_policy,
        target_warehouse_id=payload.target_warehouse_id,
        status="configured",
    )
    db.add(conn)
    record_audit(
        db,
        action="integration.created",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="integration_connection",
        entity_id=conn.id,
        details={"connector_type": payload.connector_type, "mode": payload.mode, "access_mode": payload.access_mode},
    )
    db.commit()
    return _serialize_conn(conn)


@router.patch("/{connection_id}")
def update_connection(
    connection_id: str,
    payload: ConnectionUpdate,
    ctx: TenantContext = Depends(require("integrations:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.id == connection_id, IntegrationConnection.organization_id == ctx.org_id))
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration connection not found")
    data = payload.model_dump(exclude_unset=True)
    secrets_update = data.pop("secrets", None)
    for k, v in data.items():
        setattr(conn, k, v)
    if secrets_update is not None:
        current_secrets = decrypt_json_secrets(conn.secrets_encrypted)
        current_secrets.update(secrets_update)
        conn.secrets_encrypted = encrypt_json_secrets(current_secrets)
    db.commit()
    return _serialize_conn(conn)


@router.post("/{connection_id}/test")
def test_connection(connection_id: str, ctx: TenantContext = Depends(require("integrations:read")), db: Session = Depends(get_db)):
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.id == connection_id, IntegrationConnection.organization_id == ctx.org_id))
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connection not found")
    secrets = decrypt_json_secrets(conn.secrets_encrypted)
    connector = build_connector(conn.connector_type, conn.config or {}, secrets, conn.mode)
    result = connector.test_connection()
    conn.health = "healthy" if result.get("ok") else "unhealthy"
    conn.status = "connected" if result.get("ok") else "error"
    conn.last_error = None if result.get("ok") else result.get("error")
    db.commit()
    return result


@router.post("/{connection_id}/sync")
def trigger_sync(
    connection_id: str,
    payload: SyncTriggerRequest,
    ctx: TenantContext = Depends(require("integrations:sync")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.id == connection_id, IntegrationConnection.organization_id == ctx.org_id))
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connection not found")
    job = run_connection_sync(
        db,
        conn=conn,
        trigger="manual",
        sync_type=payload.sync_type,
        idempotency_key=payload.idempotency_key,
    )
    record_audit(
        db,
        action="integration.synced",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="sync_job",
        entity_id=job.id,
        details={"connection_id": conn.id, "status": job.status, "processed": job.records_processed},
    )
    db.commit()
    return {
        "job_id": job.id,
        "status": job.status,
        "records_processed": job.records_processed,
        "records_created": job.records_created,
        "records_updated": job.records_updated,
        "records_skipped": job.records_skipped,
        "records_failed": job.records_failed,
        "conflicts": job.conflicts,
        "duration_ms": job.duration_ms,
        "summary": job.summary,
        "error_details": job.error_details,
    }


@router.get("/{connection_id}/jobs")
def list_sync_jobs(connection_id: str, ctx: TenantContext = Depends(require("integrations:read")), db: Session = Depends(get_db)):
    jobs = db.scalars(
        select(SyncJob)
        .where(SyncJob.connection_id == connection_id, SyncJob.organization_id == ctx.org_id)
        .order_by(SyncJob.started_at.desc())
        .limit(50)
    ).all()
    return [
        {
            "id": j.id,
            "trigger": j.trigger,
            "sync_type": j.sync_type,
            "status": j.status,
            "started_at": j.started_at,
            "finished_at": j.finished_at,
            "duration_ms": j.duration_ms,
            "records_processed": j.records_processed,
            "records_created": j.records_created,
            "records_updated": j.records_updated,
            "records_failed": j.records_failed,
            "conflicts": j.conflicts,
            "summary": j.summary,
            "error_details": j.error_details,
        }
        for j in jobs
    ]


@router.get("/conflicts")
def list_conflicts(ctx: TenantContext = Depends(require("integrations:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(SyncConflict).where(SyncConflict.organization_id == ctx.org_id, SyncConflict.resolution == "pending").order_by(SyncConflict.created_at.desc())
    ).all()
    return [
        {
            "id": r.id,
            "connection_id": r.connection_id,
            "entity_type": r.entity_type,
            "external_id": r.external_id,
            "internal_id": r.internal_id,
            "field": r.field,
            "local_value": r.local_value,
            "remote_value": r.remote_value,
            "resolution": r.resolution,
        }
        for r in rows
    ]


@router.post("/conflicts/{conflict_id}/resolve")
def resolve_conflict(
    conflict_id: str,
    payload: ConflictResolveRequest,
    ctx: TenantContext = Depends(require("integrations:write")),
    db: Session = Depends(get_db),
):
    c = db.scalar(select(SyncConflict).where(SyncConflict.id == conflict_id, SyncConflict.organization_id == ctx.org_id))
    if not c:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conflict not found")
    if payload.resolution == "accept_remote" and c.entity_type == "product" and c.internal_id and c.field == "name":
        prod = db.get(Product, c.internal_id)
        if prod and c.remote_value:
            prod.name = c.remote_value
    c.resolution = payload.resolution
    db.commit()
    return {"id": c.id, "resolution": c.resolution}


@router.post("/{connection_id}/webhook")
def ingest_webhook(
    connection_id: str,
    event_id: str,
    event_type: str,
    payload: dict,
    ctx: TenantContext = Depends(require("integrations:write")),
    db: Session = Depends(get_db),
):
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.id == connection_id, IntegrationConnection.organization_id == ctx.org_id))
    if not conn:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Connection not found")
    existing = db.scalar(select(WebhookEvent).where(WebhookEvent.event_id == event_id))
    if existing:
        return {"duplicate": True, "id": existing.id}
    evt = WebhookEvent(organization_id=ctx.org_id, connection_id=conn.id, event_id=event_id, event_type=event_type, payload=payload, processed=True)
    db.add(evt)
    db.commit()
    return {"duplicate": False, "id": evt.id}
