"""Clean-room V2.0 WMS Models: Cycle Counts, In-Transit Transfers, and Unified Approval Queue."""

from datetime import datetime

from sqlalchemy import JSON, DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TenantMixin, TimestampMixin, UUIDMixin


class CycleCountSession(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "cycle_count_sessions"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="open", nullable=False)  # open | completed | cancelled
    created_by: Mapped[str | None] = mapped_column(String(36))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    lines: Mapped[list["CycleCountLine"]] = relationship(back_populates="session", cascade="all, delete-orphan")


class CycleCountLine(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "cycle_count_lines"

    session_id: Mapped[str] = mapped_column(String(36), ForeignKey("cycle_count_sessions.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="CASCADE"))
    bin_id: Mapped[str] = mapped_column(String(36), ForeignKey("bins.id", ondelete="CASCADE"))
    expected_qty: Mapped[float] = mapped_column(Float, nullable=False)
    counted_qty: Mapped[float | None] = mapped_column(Float)
    variance: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    session: Mapped[CycleCountSession] = relationship(back_populates="lines")


class InTransitTransfer(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "in_transit_transfers"

    transfer_number: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="CASCADE"))
    from_warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"))
    from_bin_id: Mapped[str] = mapped_column(String(36), ForeignKey("bins.id", ondelete="CASCADE"))
    to_warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"))
    to_bin_id: Mapped[str] = mapped_column(String(36), ForeignKey("bins.id", ondelete="CASCADE"))
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="in_transit", nullable=False)  # in_transit | received | cancelled
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)


class ApprovalRequest(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "approval_requests"

    request_type: Mapped[str] = mapped_column(String(40), nullable=False)  # purchase_order | stock_adjustment | layout_draft
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)  # pending | approved | rejected
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    requested_by: Mapped[str | None] = mapped_column(String(36))
    decided_by: Mapped[str | None] = mapped_column(String(36))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_note: Mapped[str | None] = mapped_column(Text)


class WarehouseTask(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """Operational floor task synchronized between 3D Digital Twin and Mobile PWA Scanner."""

    __tablename__ = "warehouse_tasks"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    task_type: Mapped[str] = mapped_column(String(24), nullable=False)  # putaway | pick | count | transfer
    status: Mapped[str] = mapped_column(String(24), default="open", nullable=False)  # open | in_progress | completed | cancelled
    priority: Mapped[str] = mapped_column(String(16), default="normal", nullable=False)  # normal | high | urgent
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    product_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("products.id", ondelete="SET NULL"))
    from_bin_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("bins.id", ondelete="SET NULL"))
    to_bin_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("bins.id", ondelete="SET NULL"))
    quantity: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    assigned_to: Mapped[str | None] = mapped_column(String(36))
    completed_by: Mapped[str | None] = mapped_column(String(36))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)
