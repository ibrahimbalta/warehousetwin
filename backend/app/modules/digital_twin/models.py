"""Persistent Universal Digital Twin Object model (industry-agnostic spatial entities)."""

from sqlalchemy import JSON, Float, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDMixin


class DigitalObject(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "digital_objects"
    __table_args__ = (UniqueConstraint("warehouse_id", "code", name="uq_digital_object_wh_code"),)

    organization_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True
    )
    code: Mapped[str] = mapped_column(String(60), index=True)
    name: Mapped[str] = mapped_column(String(200))
    object_type: Mapped[str] = mapped_column(String(48), default="machine", index=True)
    sector_id: Mapped[str] = mapped_column(String(48), default="warehousing")

    # Spatial geometry (meters + degrees)
    x: Mapped[float] = mapped_column(Float, default=5.0)
    y: Mapped[float] = mapped_column(Float, default=5.0)
    z: Mapped[float] = mapped_column(Float, default=0.0)
    rotation_deg: Mapped[float] = mapped_column(Float, default=0.0)
    length_m: Mapped[float] = mapped_column(Float, default=3.0)
    width_m: Mapped[float] = mapped_column(Float, default=2.0)
    height_m: Mapped[float] = mapped_column(Float, default=2.5)

    # Operational state & provenance
    status: Mapped[str] = mapped_column(String(32), default="operational")
    data_source: Mapped[str] = mapped_column(String(32), default="manual")
    config: Mapped[dict] = mapped_column(JSON, default=dict)
