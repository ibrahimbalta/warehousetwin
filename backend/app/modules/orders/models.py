from datetime import datetime

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, ExternalRefMixin, TenantMixin, TimestampMixin, UUIDMixin

ORDER_TYPES = {"inbound", "outbound", "transfer"}
ORDER_STATUSES = {"draft", "confirmed", "allocated", "picking", "picked", "packed", "shipped", "receiving", "received", "cancelled"}


class Order(UUIDMixin, TimestampMixin, TenantMixin, ExternalRefMixin, Base):
    __tablename__ = "orders"
    __table_args__ = (UniqueConstraint("organization_id", "order_number", name="uq_order_org_number"),)

    order_number: Mapped[str] = mapped_column(String(60), nullable=False)
    order_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(16), default="draft", nullable=False, index=True)
    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    partner_name: Mapped[str | None] = mapped_column(String(200))  # customer / supplier
    priority: Mapped[int] = mapped_column(Integer, default=3)
    expected_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[str | None] = mapped_column(String(36))

    lines: Mapped[list["OrderLine"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderLine(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "order_lines"

    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="RESTRICT"), index=True)
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    quantity_allocated: Mapped[float] = mapped_column(Float, default=0)
    quantity_picked: Mapped[float] = mapped_column(Float, default=0)
    quantity_received: Mapped[float] = mapped_column(Float, default=0)
    # allocation detail: [{"bin_id":..., "batch_id":..., "qty":...}]
    allocations: Mapped[list | None] = mapped_column(JSON)

    order: Mapped[Order] = relationship(back_populates="lines")


class PickList(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """Optimised picking task (single or batched orders)."""

    __tablename__ = "pick_lists"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    order_ids: Mapped[list] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="open")
    assigned_to: Mapped[str | None] = mapped_column(String(36))
    stops: Mapped[list] = mapped_column(JSON, nullable=False)  # ordered stops
    path: Mapped[list | None] = mapped_column(JSON)  # polyline [[x,y],...]
    total_distance_m: Mapped[float] = mapped_column(Float, default=0)
    naive_distance_m: Mapped[float] = mapped_column(Float, default=0)
    algorithm: Mapped[str] = mapped_column(String(40), default="ortools")
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Shipment(UUIDMixin, TimestampMixin, TenantMixin, ExternalRefMixin, Base):
    __tablename__ = "shipments"

    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    carrier: Mapped[str | None] = mapped_column(String(80))
    tracking_number: Mapped[str | None] = mapped_column(String(120))
    packages: Mapped[int] = mapped_column(Integer, default=1)
    total_weight_kg: Mapped[float | None] = mapped_column(Float)
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Receipt(UUIDMixin, TimestampMixin, TenantMixin, ExternalRefMixin, Base):
    __tablename__ = "receipts"

    order_id: Mapped[str] = mapped_column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    received_by: Mapped[str | None] = mapped_column(String(36))
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lines: Mapped[list | None] = mapped_column(JSON)
