"""Fixtures for tests against a real PostgreSQL; see support.py for how to run them."""

from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlmodel import Session, create_engine

from app.core.database import get_session
from app.v2 import dependencies as v2_dependencies
from app.v3.dependencies import authorize, get_actor, get_object_storage
from tests.v3.integration.support import DATABASE_URL, MIGRATIONS, FakeStorage


@pytest.fixture(scope="module")
def engine() -> Iterator[Engine]:
    engine = create_engine(DATABASE_URL)  # type: ignore[arg-type]
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    raw = engine.raw_connection()
    try:
        with raw.cursor() as cursor:
            # Every migration after the V1 base, in order, so a new file never needs an edit here
            for path in sorted(MIGRATIONS.glob("[0-9][0-9][0-9]_*.sql")):
                if path.name == "001_base.sql":
                    continue
                cursor.execute(path.read_text())
        raw.commit()
    finally:
        raw.close()
    yield engine
    engine.dispose()


@pytest.fixture
def storage() -> FakeStorage:
    return FakeStorage()


@pytest.fixture
def api(app: FastAPI, engine: Engine, storage: FakeStorage) -> Iterator[TestClient]:
    def session_override() -> Iterator[Session]:
        with Session(engine) as session, session.begin():
            yield session

    app.dependency_overrides[get_session] = session_override
    app.dependency_overrides[get_object_storage] = lambda: storage
    # The real caller and route checks (dev headers) and auditing: admin by default,
    # X-Lecturer-Id per request
    app.dependency_overrides.pop(get_actor, None)
    app.dependency_overrides.pop(authorize, None)
    # scripts (import / seed) call the v2 endpoints: they need the real checks too
    app.dependency_overrides.pop(v2_dependencies.get_actor, None)
    app.dependency_overrides.pop(v2_dependencies.authorize, None)
    with TestClient(app, headers={"X-Dev-Roles": "admin"}) as client:
        yield client
