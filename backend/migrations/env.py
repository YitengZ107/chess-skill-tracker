import os

import psycopg
from alembic import context
from sqlalchemy import create_engine, pool

# Use the same libpq connection URI as the application, including SSL options.
engine = create_engine(
    "postgresql+psycopg://",
    creator=lambda: psycopg.connect(os.environ["DATABASE_URL"]),
    poolclass=pool.NullPool,
)
with engine.connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
