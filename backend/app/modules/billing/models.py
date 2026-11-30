from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TenantMixin, TimestampMixin, UUIDMixin


class AIConversation(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "ai_conversations"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200), default="Warehouse Intelligence Session")
    warehouse_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="SET NULL"))

    messages: Mapped[list["AIMessage"]] = relationship(back_populates="conversation", cascade="all, delete-orphan")


class AIMessage(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "ai_messages"

    conversation_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("ai_conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls: Mapped[list | None] = mapped_column(JSON)
    data_timestamp: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    conversation: Mapped[AIConversation] = relationship(back_populates="messages")


class SimulationScenario(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "simulation_scenarios"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[str | None] = mapped_column(String(36))
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    parameters: Mapped[dict] = mapped_column(JSON, default=dict)
    baseline_metrics: Mapped[dict | None] = mapped_column(JSON)
    simulated_metrics: Mapped[dict | None] = mapped_column(JSON)
    deltas: Mapped[dict | None] = mapped_column(JSON)


class Subscription(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "subscriptions"

    plan_code: Mapped[str] = mapped_column(String(32), default="starter", nullable=False)  # starter/pro/business/enterprise
    billing_cycle: Mapped[str] = mapped_column(String(16), default="monthly", nullable=False)  # monthly/annual
    status: Mapped[str] = mapped_column(String(20), default="trialing", nullable=False)
    trial_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    stripe_customer_id: Mapped[str | None] = mapped_column(String(120))
    stripe_subscription_id: Mapped[str | None] = mapped_column(String(120))
    ai_queries_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    ai_queries_reset_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BillingInvoice(UUIDMixin, TimestampMixin, TenantMixin, Base):
    __tablename__ = "billing_invoices"

    subscription_id: Mapped[str] = mapped_column(String(36), ForeignKey("subscriptions.id", ondelete="CASCADE"))
    invoice_number: Mapped[str] = mapped_column(String(60), unique=True)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    status: Mapped[str] = mapped_column(String(20), default="paid")
    period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    description: Mapped[str | None] = mapped_column(String(250))
    external_invoice_id: Mapped[str | None] = mapped_column(String(120))
