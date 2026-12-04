"""add profile fields

Revision ID: e82af45e4933
Revises: 0003
Create Date: 2024-11-24
"""
from alembic import op
import sqlalchemy as sa


revision = "e82af45e4933"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Chỉ bổ sung các cột profile cho bảng users
    op.add_column("users", sa.Column("username", sa.String(length=50), nullable=True))
    op.add_column("users", sa.Column("gender", sa.String(length=10), nullable=True))
    op.add_column("users", sa.Column("dob", sa.String(length=20), nullable=True))
    op.add_column("users", sa.Column("avatar_url", sa.String(length=500), nullable=True))
    op.add_column("users", sa.Column("bank_accounts", sa.JSON(), nullable=True))
    op.add_column("users", sa.Column("addresses", sa.JSON(), nullable=True))
    op.add_column("users", sa.Column("nexus_xu", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("users", sa.Column("otp_code", sa.String(length=10), nullable=True))
    op.add_column("users", sa.Column("otp_expires_at", sa.DateTime(), nullable=True))
    
    # Thêm UniqueConstraint cho username
    op.create_unique_constraint("uq_users_username", "users", ["username"])


def downgrade() -> None:
    op.drop_constraint("uq_users_username", "users", type_="unique")
    op.drop_column("users", "otp_expires_at")
    op.drop_column("users", "otp_code")
    op.drop_column("users", "nexus_xu")
    op.drop_column("users", "addresses")
    op.drop_column("users", "bank_accounts")
    op.drop_column("users", "avatar_url")
    op.drop_column("users", "dob")
    op.drop_column("users", "gender")
    op.drop_column("users", "username")