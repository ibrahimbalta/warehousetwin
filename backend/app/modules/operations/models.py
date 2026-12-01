"""Phase 4 Multi-Industry Operational Workflow Models: Work Orders, Asset Downtime, and Returns (RMA/QC)."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDMixin


class WorkOrder(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "work_orders"

    organization_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True
    )
    digital_object_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("digital_objects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    order_number: Mapped[str] = mapped_column(String(64), index=True)
    order_type: Mapped[str] = mapped_column(String(32), default="production")  # production | maintenance | service_bay
    title: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(32), default="planned")  # planned | in_progress | completed | cancelled
    priority: Mapped[str] = mapped_column(String(24), default="medium")  # low | medium | high | critical
    planned_units: Mapped[float] = mapped_column(Float, default=100.0)
    completed_units: Mapped[float] = mapped_column(Float, default=0.0)
    defect_units: Mapped[float] = mapped_column(Float, default=0.0)
    assigned_to: Mapped[str | None] = mapped_column(String(120), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class DowntimeEvent(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "downtime_events"

    organization_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True
    )
    digital_object_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("digital_objects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    category: Mapped[str] = mapped_column(String(48), default="mechanical")
    reason: Mapped[str] = mapped_column(String(240))
    duration_minutes: Mapped[float] = mapped_column(Float, default=30.0)
    is_resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ReturnOrder(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "return_orders"

    organization_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True
    )
    product_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("products.id", ondelete="CASCADE"), index=True
    )
    bin_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("bins.id", ondelete="SET NULL"), nullable=True
    )
    rma_number: Mapped[str] = mapped_column(String(64), index=True)
    quantity: Mapped[float] = mapped_column(Float)
    reason: Mapped[str] = mapped_column(String(240))
    qc_status: Mapped[str] = mapped_column(String(32), default="pending_qc")  # pending_qc | approved_restock | scrapped
    qc_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    inspected_by: Mapped[str | None] = mapped_column(String(36), nullable=True)
    inspected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
