"""add registration_otps table

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-18
"""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "registration_otps",
        sa.Column("email", sa.String(255), primary_key=True),
        sa.Column("otp_code", sa.String(10), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("send_count", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("last_sent_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
    )


def downgrade() -> None:
    op.drop_table("registration_otps")