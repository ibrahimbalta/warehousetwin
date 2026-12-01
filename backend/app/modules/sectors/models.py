from sqlalchemy import JSON, Boolean, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TenantMixin, TimestampMixin, UUIDMixin


class TenantIndustryPack(UUIDMixin, TimestampMixin, TenantMixin, Base):
    """Stores per-tenant activation and custom configuration of BayTwin's 18 Industry Intelligence Packs."""

    __tablename__ = "tenant_industry_packs"
    __table_args__ = (UniqueConstraint("organization_id", "pack_id", name="uq_tenant_industry_pack"),)

    pack_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    config: Mapped[dict | None] = mapped_column(JSON, nullable=True)
