"""Shared test fixtures — single engine, proper DB isolation."""
import os

# MUST be set before ANY app import so get_settings() picks them up
os.environ["DATABASE_URL"] = "sqlite:///./test_warehouse_twin.db"
os.environ["ENVIRONMENT"] = "test"

import pytest
from fastapi.testclient import TestClient

from app.db.base import Base
from app.db.session import SessionLocal, engine, get_db
from app.main import app


def _override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db


@pytest.fixture(scope="session", autouse=True)
def setup_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)
    try:
        os.remove("test_warehouse_twin.db")
    except OSError:
        pass


@pytest.fixture(scope="session")
def client():
    return TestClient(app)


@pytest.fixture(scope="session")
def auth_tokens(client):
    r = client.post("/api/v1/auth/register", json={
        "email": "test@warehousetwin.ai",
        "full_name": "Test Engineer",
        "password": "StrongPass123!",
        "organization_name": "Test Manufacturing GmbH",
        "country": "DE",
    })
    assert r.status_code == 201, r.text
    data = r.json()
    return {
        "access": data["access_token"],
        "refresh": data["refresh_token"],
        "user_id": data["user"]["id"],
        "org_id": data["active_organization_id"],
    }


@pytest.fixture(scope="session")
def headers(auth_tokens):
    return {
        "Authorization": f"Bearer {auth_tokens['access']}",
        "X-Organization-Id": auth_tokens["org_id"],
    }
