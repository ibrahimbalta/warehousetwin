"""add_wms_v2_tables

Revision ID: a2b3c4d5e6f7
Revises: 4114bef1d1aa
Create Date: 2026-12-01 14:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a2b3c4d5e6f7"
down_revision: str | Sequence[str] | None = "4114bef1d1aa"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "cycle_count_sessions" not in existing:
        op.create_table(
            "cycle_count_sessions",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("name", sa.String(length=200), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="open"),
            sa.Column("created_by", sa.String(length=36), nullable=True),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_cycle_count_sessions_org", "cycle_count_sessions", ["organization_id"])

    if "cycle_count_lines" not in existing:
        op.create_table(
            "cycle_count_lines",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("session_id", sa.String(length=36), nullable=False),
            sa.Column("product_id", sa.String(length=36), nullable=False),
            sa.Column("bin_id", sa.String(length=36), nullable=False),
            sa.Column("expected_qty", sa.Float(), nullable=False, server_default="0"),
            sa.Column("counted_qty", sa.Float(), nullable=True),
            sa.Column("variance", sa.Float(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["session_id"], ["cycle_count_sessions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["bin_id"], ["bins.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_cycle_count_lines_session", "cycle_count_lines", ["session_id"])

    if "in_transit_transfers" not in existing:
        op.create_table(
            "in_transit_transfers",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("transfer_number", sa.String(length=64), nullable=False),
            sa.Column("product_id", sa.String(length=36), nullable=False),
            sa.Column("from_warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("from_bin_id", sa.String(length=36), nullable=False),
            sa.Column("to_warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("to_bin_id", sa.String(length=36), nullable=False),
            sa.Column("quantity", sa.Float(), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="in_transit"),
            sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["from_warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["to_warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_in_transit_transfers_org", "in_transit_transfers", ["organization_id"])

    if "approval_requests" not in existing:
        op.create_table(
            "approval_requests",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("request_type", sa.String(length=48), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
            sa.Column("payload", sa.JSON(), nullable=False),
            sa.Column("requested_by", sa.String(length=36), nullable=True),
            sa.Column("decided_by", sa.String(length=36), nullable=True),
            sa.Column("decision_note", sa.Text(), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_approval_requests_org", "approval_requests", ["organization_id"])


def downgrade() -> None:
    op.drop_table("approval_requests")
    op.drop_table("in_transit_transfers")
    op.drop_table("cycle_count_lines")
    op.drop_table("cycle_count_sessions")
