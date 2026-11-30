from sqlalchemy import JSON, Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, ExternalRefMixin, TenantMixin, TimestampMixin, UUIDMixin

# Zone types used by the digital twin & routing
ZONE_TYPES = {"storage", "receiving", "shipping", "staging", "safety", "cold", "hazmat", "office"}


class Warehouse(UUIDMixin, TimestampMixin, TenantMixin, ExternalRefMixin, Base):
    __tablename__ = "warehouses"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_warehouse_org_code"),)

    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    country: Mapped[str | None] = mapped_column(String(2), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    # Physical dimensions in metres
    length_m: Mapped[float] = mapped_column(Float, nullable=False)
    width_m: Mapped[float] = mapped_column(Float, nullable=False)
    height_m: Mapped[float] = mapped_column(Float, nullable=False)
    manager_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    layout_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    zones: Mapped[list["Zone"]] = relationship(back_populates="warehouse", cascade="all, delete-orphan")


class Zone(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "zones"
    __table_args__ = (UniqueConstraint("warehouse_id", "code", name="uq_zone_wh_code"),)

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    zone_type: Mapped[str] = mapped_column(String(20), default="storage", nullable=False)
    # Floor rectangle (origin = warehouse corner, metres)
    x: Mapped[float] = mapped_column(Float, default=0)
    y: Mapped[float] = mapped_column(Float, default=0)
    length_m: Mapped[float] = mapped_column(Float, nullable=False)
    width_m: Mapped[float] = mapped_column(Float, nullable=False)
    restrictions: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # e.g. {"temperature": "2-8C", "hazmat": false}

    warehouse: Mapped[Warehouse] = relationship(back_populates="zones")
    aisles: Mapped[list["Aisle"]] = relationship(back_populates="zone", cascade="all, delete-orphan")


class Aisle(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "aisles"
    __table_args__ = (UniqueConstraint("warehouse_id", "code", name="uq_aisle_wh_code"),)

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    zone_id: Mapped[str] = mapped_column(String(36), ForeignKey("zones.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    # Aisle centre-line runs along the Y axis from (x, y_start) to (x, y_end)
    x: Mapped[float] = mapped_column(Float, nullable=False)
    y_start: Mapped[float] = mapped_column(Float, nullable=False)
    y_end: Mapped[float] = mapped_column(Float, nullable=False)
    width_m: Mapped[float] = mapped_column(Float, nullable=False)
    one_way: Mapped[bool] = mapped_column(Boolean, default=False)

    zone: Mapped[Zone] = relationship(back_populates="aisles")
    racks: Mapped[list["Rack"]] = relationship(back_populates="aisle", cascade="all, delete-orphan")


class Rack(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "racks"
    __table_args__ = (UniqueConstraint("warehouse_id", "code", name="uq_rack_wh_code"),)

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    aisle_id: Mapped[str] = mapped_column(String(36), ForeignKey("aisles.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    side: Mapped[str] = mapped_column(String(1), default="L")  # L / R of the aisle
    x: Mapped[float] = mapped_column(Float, nullable=False)  # centre
    y: Mapped[float] = mapped_column(Float, nullable=False)
    length_m: Mapped[float] = mapped_column(Float, nullable=False)  # along aisle
    depth_m: Mapped[float] = mapped_column(Float, nullable=False)
    height_m: Mapped[float] = mapped_column(Float, nullable=False)

    aisle: Mapped[Aisle] = relationship(back_populates="racks")
    shelves: Mapped[list["Shelf"]] = relationship(back_populates="rack", cascade="all, delete-orphan")


class Shelf(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "shelves"
    __table_args__ = (UniqueConstraint("rack_id", "level", name="uq_shelf_rack_level"),)

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    rack_id: Mapped[str] = mapped_column(String(36), ForeignKey("racks.id", ondelete="CASCADE"), index=True)
    level: Mapped[int] = mapped_column(Integer, nullable=False)  # 1 = floor
    z: Mapped[float] = mapped_column(Float, nullable=False)  # height of shelf base
    max_weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)

    rack: Mapped[Rack] = relationship(back_populates="shelves")
    bins: Mapped[list["Bin"]] = relationship(back_populates="shelf", cascade="all, delete-orphan")


class Bin(UUIDMixin, TimestampMixin, TenantMixin, ExternalRefMixin, Base):
    """Smallest addressable StorageLocation. Location codes are unique per warehouse."""

    __tablename__ = "bins"
    __table_args__ = (UniqueConstraint("warehouse_id", "code", name="uq_bin_wh_code"),)

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    zone_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("zones.id", ondelete="CASCADE"), index=True)
    shelf_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("shelves.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(60), nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=1)
    x: Mapped[float] = mapped_column(Float, default=0)
    y: Mapped[float] = mapped_column(Float, default=0)
    z: Mapped[float] = mapped_column(Float, default=0)
    max_capacity_units: Mapped[float] = mapped_column(Float, default=100, nullable=False)
    restrictions: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    shelf: Mapped[Shelf | None] = relationship(back_populates="bins")


class LayoutDraft(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """Draft warehouse layout changes — validated and approved before touching live layout."""

    __tablename__ = "layout_drafts"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)  # draft | approved | rejected
    changes: Mapped[dict] = mapped_column(JSON, nullable=False)
    validation_report: Mapped[dict | None] = mapped_column(JSON)
    created_by: Mapped[str | None] = mapped_column(String(36))
    approved_by: Mapped[str | None] = mapped_column(String(36))
