import json
import os
import subprocess
import uuid
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from tracker.main import app

BACKEND = Path(__file__).resolve().parents[1]


def generate_snapshot(flag):
    # Exercise the deployed JS scorer. Never ask either public provider for test games.
    result = subprocess.run(
        ["node", "scripts/benchmark-engine.js", flag],
        cwd=BACKEND.parent,
        capture_output=True,
        check=True,
        timeout=60,
    )
    return json.loads(result.stdout)


@pytest.fixture(scope="session")
def engine_snapshot():
    return generate_snapshot("--snapshot")


@pytest.fixture(scope="session")
def full_window():
    return generate_snapshot("--storage-fixture")


@pytest.fixture
def snapshot(engine_snapshot):
    from copy import deepcopy

    return deepcopy(engine_snapshot)


@pytest.fixture(scope="session")
def database():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("PostgreSQL integration tests require TEST_DATABASE_URL")
    # Scope DDL and data to a unique ephemeral schema, including Alembic's own table.
    schema = "tracker_test_" + uuid.uuid4().hex
    config = Config(str(BACKEND / "alembic.ini"))
    with psycopg.connect(url, autocommit=True) as admin, pytest.MonkeyPatch.context() as env:
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            dsn = make_conninfo(url, options=f"-c search_path={schema}")
            env.setenv("DATABASE_URL", dsn)
            command.upgrade(config, "head")
            command.downgrade(config, "base")
            command.upgrade(config, "head")
            yield dsn
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


@pytest.fixture
def client(database):
    with TestClient(app) as session:
        yield session
