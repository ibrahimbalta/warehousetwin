from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, ExternalRefMixin, TenantMixin, TimestampMixin, UUIDMixin


class ProductCategory(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "product_categories"
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_category_org_name"),)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    parent_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("product_categories.id", ondelete="SET NULL"))


class Product(UUIDMixin, TimestampMixin, TenantMixin, ExternalRefMixin, Base):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("organization_id", "sku", name="uq_product_org_sku"),)

    sku: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(250), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    barcode: Mapped[str | None] = mapped_column(String(80), index=True)
    category_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("product_categories.id", ondelete="SET NULL"))
    unit: Mapped[str] = mapped_column(String(16), default="EA", nullable=False)
    weight_kg: Mapped[float | None] = mapped_column(Float)
    volume_m3: Mapped[float | None] = mapped_column(Float)
    unit_cost: Mapped[float | None] = mapped_column(Float)
    min_stock: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    max_stock: Mapped[float | None] = mapped_column(Float)
    reorder_point: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    track_batches: Mapped[bool] = mapped_column(default=False)
    track_serials: Mapped[bool] = mapped_column(default=False)
    track_expiry: Mapped[bool] = mapped_column(default=False)
    storage_requirements: Mapped[dict | None] = mapped_column(JSON)
    is_active: Mapped[bool] = mapped_column(default=True)


class Batch(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "batches"
    __table_args__ = (UniqueConstraint("product_id", "batch_number", name="uq_batch_product_number"),)

    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="CASCADE"), index=True)
    batch_number: Mapped[str] = mapped_column(String(80), nullable=False)
    manufactured_on: Mapped[date | None] = mapped_column(Date)
    expires_on: Mapped[date | None] = mapped_column(Date, index=True)


class SerialNumber(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "serial_numbers"
    __table_args__ = (UniqueConstraint("product_id", "serial", name="uq_serial_product"),)

    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="CASCADE"), index=True)
    serial: Mapped[str] = mapped_column(String(120), nullable=False)
    bin_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("bins.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(20), default="in_stock")


class InventoryBalance(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """Current stock per (product, bin, batch). Mutated ONLY by the inventory service,
    always together with an immutable InventoryMovement row, under row lock + optimistic version."""

    __tablename__ = "inventory_balances"
    __table_args__ = (UniqueConstraint("product_id", "bin_id", "batch_key", name="uq_balance_product_bin_batch"),)

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="CASCADE"), index=True)
    bin_id: Mapped[str] = mapped_column(String(36), ForeignKey("bins.id", ondelete="CASCADE"), index=True)
    batch_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("batches.id", ondelete="SET NULL"))
    batch_key: Mapped[str] = mapped_column(String(36), default="-", nullable=False)  # batch_id or "-" (unique-safe)
    quantity_on_hand: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    quantity_reserved: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    last_movement_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    __mapper_args__ = {"version_id_col": version}

    @property
    def quantity_available(self) -> float:
        return round(self.quantity_on_hand - self.quantity_reserved, 6)


MOVEMENT_TYPES = {"receipt", "issue", "transfer_in", "transfer_out", "adjustment", "pick", "sync", "reserve", "unreserve"}


class InventoryMovement(UUIDMixin, TenantMixin, Base):
    """Immutable ledger entry. Updates and deletes are blocked at ORM level and by API design."""

    __tablename__ = "inventory_movements"
    __table_args__ = (
        UniqueConstraint("organization_id", "idempotency_key", name="uq_movement_org_idempotency"),
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id", ondelete="CASCADE"), index=True)
    bin_id: Mapped[str] = mapped_column(String(36), ForeignKey("bins.id", ondelete="CASCADE"), index=True)
    batch_id: Mapped[str | None] = mapped_column(String(36))
    movement_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    quantity_delta: Mapped[float] = mapped_column(Float, nullable=False)  # signed on-hand change
    reserved_delta: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    balance_after: Mapped[float] = mapped_column(Float, nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(40))
    reference_id: Mapped[str | None] = mapped_column(String(64))
    reason: Mapped[str | None] = mapped_column(String(300))
    user_id: Mapped[str | None] = mapped_column(String(36))
    idempotency_key: Mapped[str | None] = mapped_column(String(120), index=True)
    source_system: Mapped[str | None] = mapped_column(String(64))


@event.listens_for(InventoryMovement, "before_update")
def _block_movement_update(mapper, connection, target):  # noqa: ARG001
    raise ValueError("InventoryMovement ledger is immutable: updates are not permitted")


@event.listens_for(InventoryMovement, "before_delete")
def _block_movement_delete(mapper, connection, target):  # noqa: ARG001
    raise ValueError("InventoryMovement ledger is immutable: deletes are not permitted")


class ImportJob(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "import_jobs"

    entity: Mapped[str] = mapped_column(String(40), nullable=False)  # products / inventory
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="completed")
    total_rows: Mapped[int] = mapped_column(Integer, default=0)
    success_count: Mapped[int] = mapped_column(Integer, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, default=0)
    duplicate_count: Mapped[int] = mapped_column(Integer, default=0)
    field_mapping: Mapped[dict | None] = mapped_column(JSON)
    report: Mapped[dict | None] = mapped_column(JSON)
    user_id: Mapped[str | None] = mapped_column(String(36))
