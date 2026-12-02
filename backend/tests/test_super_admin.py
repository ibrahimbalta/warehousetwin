from sqlalchemy import select

from app.db.session import SessionLocal
from app.modules.tenants.models import User


def test_super_admin_forbidden_for_regular_tenant(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "regular-owner@example.com",
            "password": "Password123!",
            "full_name": "Regular Owner",
            "organization_name": "Regular Wholesale Co",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    assert reg.json()["user"]["is_platform_admin"] is False

    res = client.get("/api/v1/super-admin/overview", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 403


def test_super_admin_overview_and_tenant_management(client):
    reg1 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "founder@baytwin.ai",
            "password": "Password123!",
            "full_name": "Platform Founder",
            "organization_name": "BayTwin HQ",
        },
    )
    assert reg1.status_code == 201
    admin_token = reg1.json()["access_token"]

    reg2 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "customer@toptan.com",
            "password": "Password123!",
            "full_name": "Toptan Customer",
            "organization_name": "Anadolu Toptan",
        },
    )
    assert reg2.status_code == 201
    customer_org_id = reg2.json()["active_organization_id"]

    # Elevate founder to platform admin in DB
    with SessionLocal() as db:
        founder = db.scalar(select(User).where(User.email == "founder@baytwin.ai"))
        founder.is_platform_admin = True
        db.commit()

    headers = {"Authorization": f"Bearer {admin_token}"}

    ov = client.get("/api/v1/super-admin/overview", headers=headers)
    assert ov.status_code == 200
    kpis = ov.json()["kpis"]
    assert kpis["total_organizations"] >= 2
    assert kpis["total_users"] >= 2

    orgs = client.get("/api/v1/super-admin/organizations", headers=headers)
    assert orgs.status_code == 200
    assert any(o["id"] == customer_org_id for o in orgs.json())

    # Upgrade plan, activate subscription, extend trial, then suspend
    patch = client.patch(
        f"/api/v1/super-admin/organizations/{customer_org_id}",
        headers=headers,
        json={
            "plan_code": "enterprise",
            "subscription_status": "active",
            "extend_trial_days": 14,
            "is_active": False,
        },
    )
    assert patch.status_code == 200
    body = patch.json()
    assert body["plan_code"] == "enterprise"
    assert body["subscription_status"] == "active"
    assert body["is_active"] is False

    users = client.get("/api/v1/super-admin/users", headers=headers)
    assert users.status_code == 200
    assert any(u["email"] == "customer@toptan.com" for u in users.json())
