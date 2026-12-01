"""add_industry_operations

Revision ID: c4d5e6f7a8b9
Revises: b3c4d5e6f7a8
Create Date: 2026-12-01 14:20:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c4d5e6f7a8b9"
down_revision: str | Sequence[str] | None = "b3c4d5e6f7a8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    existing = set(sa.inspect(bind).get_table_names())

    if "work_orders" not in existing:
        op.create_table(
            "work_orders",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("digital_object_id", sa.String(length=36), nullable=True),
            sa.Column("order_number", sa.String(length=64), nullable=False),
            sa.Column("order_type", sa.String(length=32), nullable=False, server_default="production"),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="planned"),
            sa.Column("priority", sa.String(length=24), nullable=False, server_default="medium"),
            sa.Column("planned_units", sa.Float(), nullable=False, server_default="100"),
            sa.Column("completed_units", sa.Float(), nullable=False, server_default="0"),
            sa.Column("defect_units", sa.Float(), nullable=False, server_default="0"),
            sa.Column("assigned_to", sa.String(length=120), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["digital_object_id"], ["digital_objects.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_work_orders_org", "work_orders", ["organization_id"])

    if "downtime_events" not in existing:
        op.create_table(
            "downtime_events",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("digital_object_id", sa.String(length=36), nullable=True),
            sa.Column("category", sa.String(length=48), nullable=False, server_default="mechanical"),
            sa.Column("reason", sa.String(length=240), nullable=False),
            sa.Column("duration_minutes", sa.Float(), nullable=False, server_default="30"),
            sa.Column("is_resolved", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["digital_object_id"], ["digital_objects.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_downtime_events_org", "downtime_events", ["organization_id"])

    if "return_orders" not in existing:
        op.create_table(
            "return_orders",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("product_id", sa.String(length=36), nullable=False),
            sa.Column("bin_id", sa.String(length=36), nullable=True),
            sa.Column("rma_number", sa.String(length=64), nullable=False),
            sa.Column("quantity", sa.Float(), nullable=False),
            sa.Column("reason", sa.String(length=240), nullable=False),
            sa.Column("qc_status", sa.String(length=32), nullable=False, server_default="pending_qc"),
            sa.Column("qc_notes", sa.Text(), nullable=True),
            sa.Column("inspected_by", sa.String(length=36), nullable=True),
            sa.Column("inspected_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["bin_id"], ["bins.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_return_orders_org", "return_orders", ["organization_id"])


def downgrade() -> None:
    op.drop_table("return_orders")
    op.drop_table("downtime_events")
    op.drop_table("work_orders")
