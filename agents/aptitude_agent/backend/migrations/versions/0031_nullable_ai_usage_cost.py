"""Allow unknown model pricing to be represented as NULL.

Revision ID: 0031_nullable_ai_usage_cost
Revises: 0030_technical_context
"""
from alembic import op
import sqlalchemy as sa


revision = "0031_nullable_ai_usage_cost"
down_revision = "0030_technical_context"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        "aptitude_ai_usage_events", "estimated_cost_usd",
        existing_type=sa.Numeric(14, 8), nullable=True,
    )


def downgrade():
    # Downgrade intentionally fails if unknown-cost rows exist; replacing them
    # with a fabricated value would make historical cost reports inaccurate.
    op.alter_column(
        "aptitude_ai_usage_events", "estimated_cost_usd",
        existing_type=sa.Numeric(14, 8), nullable=False,
    )
