"""add_digital_objects

Revision ID: b3c4d5e6f7a8
Revises: a2b3c4d5e6f7
Create Date: 2026-12-01 14:10:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b3c4d5e6f7a8"
down_revision: str | Sequence[str] | None = "a2b3c4d5e6f7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "digital_objects" not in set(inspector.get_table_names()):
        op.create_table(
            "digital_objects",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("organization_id", sa.String(length=36), nullable=False),
            sa.Column("warehouse_id", sa.String(length=36), nullable=False),
            sa.Column("code", sa.String(length=60), nullable=False),
            sa.Column("name", sa.String(length=200), nullable=False),
            sa.Column("object_type", sa.String(length=48), nullable=False, server_default="machine"),
            sa.Column("sector_id", sa.String(length=48), nullable=False, server_default="warehousing"),
            sa.Column("x", sa.Float(), nullable=False, server_default="5.0"),
            sa.Column("y", sa.Float(), nullable=False, server_default="5.0"),
            sa.Column("z", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("rotation_deg", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("length_m", sa.Float(), nullable=False, server_default="3.0"),
            sa.Column("width_m", sa.Float(), nullable=False, server_default="2.0"),
            sa.Column("height_m", sa.Float(), nullable=False, server_default="2.5"),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="operational"),
            sa.Column("data_source", sa.String(length=32), nullable=False, server_default="manual"),
            sa.Column("config", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("warehouse_id", "code", name="uq_digital_object_wh_code"),
        )
        op.create_index("ix_digital_objects_org", "digital_objects", ["organization_id"])
        op.create_index("ix_digital_objects_wh", "digital_objects", ["warehouse_id"])


def downgrade() -> None:
    op.drop_table("digital_objects")
