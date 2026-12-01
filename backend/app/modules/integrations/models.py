from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TenantMixin, TimestampMixin, UUIDMixin


class IntegrationConnection(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "integration_connections"

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    connector_type: Mapped[str] = mapped_column(String(40), nullable=False)  # sap / odoo / dynamics / oracle / generic / csv
    variant: Mapped[str | None] = mapped_column(String(60))  # e.g. s4hana_cloud, business_central
    mode: Mapped[str] = mapped_column(String(16), default="sandbox", nullable=False)  # sandbox | live
    access_mode: Mapped[str] = mapped_column(String(16), default="read_only", nullable=False)  # read_only | read_write
    config: Mapped[dict] = mapped_column(JSON, default=dict)  # non-secret config (urls, ids, mapping)
    secrets_encrypted: Mapped[str | None] = mapped_column(Text)  # Fernet-encrypted JSON
    status: Mapped[str] = mapped_column(String(20), default="disconnected")
    health: Mapped[str] = mapped_column(String(20), default="unknown")
    sync_policy: Mapped[dict] = mapped_column(JSON, default=dict)
    target_warehouse_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="SET NULL"))
    last_successful_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_failed_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)
    sync_cursor: Mapped[dict | None] = mapped_column(JSON)  # incremental cursors per entity
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class SyncJob(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "sync_jobs"

    connection_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("integration_connections.id", ondelete="CASCADE"), index=True
    )
    trigger: Mapped[str] = mapped_column(String(16), default="manual")  # manual / scheduled / webhook
    sync_type: Mapped[str] = mapped_column(String(16), default="full")  # full / incremental
    status: Mapped[str] = mapped_column(String(16), default="running")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    records_processed: Mapped[int] = mapped_column(Integer, default=0)
    records_created: Mapped[int] = mapped_column(Integer, default=0)
    records_updated: Mapped[int] = mapped_column(Integer, default=0)
    records_skipped: Mapped[int] = mapped_column(Integer, default=0)
    records_failed: Mapped[int] = mapped_column(Integer, default=0)
    conflicts: Mapped[int] = mapped_column(Integer, default=0)
    attempts: Mapped[int] = mapped_column(Integer, default=1)
    idempotency_key: Mapped[str | None] = mapped_column(String(120), unique=True)
    error_details: Mapped[list | None] = mapped_column(JSON)
    summary: Mapped[dict | None] = mapped_column(JSON)


class ExternalRecordLink(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """Source-system ownership + dedup: maps an external record to the internal entity."""

    __tablename__ = "external_record_links"
    __table_args__ = (
        UniqueConstraint("connection_id", "entity_type", "external_id", name="uq_ext_link"),
    )

    connection_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("integration_connections.id", ondelete="CASCADE"), index=True
    )
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    external_id: Mapped[str] = mapped_column(String(160), nullable=False)
    internal_id: Mapped[str] = mapped_column(String(36), nullable=False)
    external_version: Mapped[str | None] = mapped_column(String(80))
    payload_hash: Mapped[str | None] = mapped_column(String(64))
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SyncConflict(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "sync_conflicts"

    connection_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("integration_connections.id", ondelete="CASCADE"), index=True
    )
    sync_job_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("sync_jobs.id", ondelete="CASCADE"))
    entity_type: Mapped[str] = mapped_column(String(40))
    external_id: Mapped[str] = mapped_column(String(160))
    internal_id: Mapped[str | None] = mapped_column(String(36))
    field: Mapped[str] = mapped_column(String(80))
    local_value: Mapped[str | None] = mapped_column(Text)
    remote_value: Mapped[str | None] = mapped_column(Text)
    resolution: Mapped[str] = mapped_column(String(20), default="pending")  # pending / keep_local / accept_remote


class WebhookEvent(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "webhook_events"

    connection_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("integration_connections.id", ondelete="CASCADE"), index=True
    )
    event_id: Mapped[str] = mapped_column(String(160), unique=True)
    event_type: Mapped[str] = mapped_column(String(80))
    payload: Mapped[dict] = mapped_column(JSON)
    processed: Mapped[bool] = mapped_column(Boolean, default=False)


class Device(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "devices"
    __table_args__ = (UniqueConstraint("organization_id", "device_uid", name="uq_device_org_uid"),)

    device_uid: Mapped[str] = mapped_column(String(120), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    device_type: Mapped[str] = mapped_column(String(40), nullable=False)  # rfid / scanner / temperature / humidity / weight / forklift
    protocol: Mapped[str] = mapped_column(String(16), default="http")  # http / mqtt
    warehouse_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="SET NULL"))
    zone_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("zones.id", ondelete="SET NULL"))
    api_key_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    api_key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="never_seen")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_values: Mapped[dict | None] = mapped_column(JSON)
    metadata_json: Mapped[dict | None] = mapped_column(JSON)


class TelemetryReading(UUIDMixin, TenantMixin, Base):
    __tablename__ = "telemetry_readings"

    device_id: Mapped[str] = mapped_column(String(36), ForeignKey("devices.id", ondelete="CASCADE"), index=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    metric: Mapped[str] = mapped_column(String(40), index=True)
    value: Mapped[float | None] = mapped_column(Float)
    payload: Mapped[dict | None] = mapped_column(JSON)


class AlertRule(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "alert_rules"

    name: Mapped[str] = mapped_column(String(200))
    device_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("devices.id", ondelete="CASCADE"))
    device_type: Mapped[str | None] = mapped_column(String(40))
    metric: Mapped[str] = mapped_column(String(40))
    operator: Mapped[str] = mapped_column(String(4))  # > < >= <= ==
    threshold: Mapped[float] = mapped_column(Float)
    severity: Mapped[str] = mapped_column(String(16), default="warning")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class AlertEvent(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "alert_events"

    rule_id: Mapped[str] = mapped_column(String(36), ForeignKey("alert_rules.id", ondelete="CASCADE"), index=True)
    device_id: Mapped[str] = mapped_column(String(36), ForeignKey("devices.id", ondelete="CASCADE"))
    value: Mapped[float] = mapped_column(Float)
    message: Mapped[str] = mapped_column(String(300))
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TenantApiKey(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """SHA-256 hashed scoped API key for external ERP/e-commerce/WMS integrations."""

    __tablename__ = "tenant_api_keys"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    key_prefix: Mapped[str] = mapped_column(String(24), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    scopes: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str | None] = mapped_column(String(36))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
