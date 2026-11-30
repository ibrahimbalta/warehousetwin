from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.billing.models import Subscription
from app.modules.tenants.models import Membership
from app.modules.warehouses.models import Warehouse


@dataclass(frozen=True)
class PlanSpec:
    code: str
    name: str
    monthly_price_cents: int
    annual_price_cents: int
    max_warehouses: int | None
    max_users: int | None
    max_ai_queries_per_month: int | None
    features: tuple[str, ...]


PLANS: dict[str, PlanSpec] = {
    "starter": PlanSpec(
        code="starter",
        name="Starter",
        monthly_price_cents=19900,
        annual_price_cents=199000,
        max_warehouses=2,
        max_users=10,
        max_ai_queries_per_month=250,
        features=("3D Digital Twin", "Inventory Ledger", "CSV/Excel Import", "OR-Tools Routing"),
    ),
    "professional": PlanSpec(
        code="professional",
        name="Professional",
        monthly_price_cents=59900,
        annual_price_cents=599000,
        max_warehouses=8,
        max_users=40,
        max_ai_queries_per_month=2000,
        features=("Everything in Starter", "SAP & Odoo Connectors", "Simulation Engine", "PDF/CSV Analytics"),
    ),
    "business": PlanSpec(
        code="business",
        name="Business",
        monthly_price_cents=149900,
        annual_price_cents=1499000,
        max_warehouses=25,
        max_users=150,
        max_ai_queries_per_month=10000,
        features=("Everything in Professional", "Dynamics & Oracle Connectors", "IoT Gateway & MQTT", "Priority SLA"),
    ),
    "enterprise": PlanSpec(
        code="enterprise",
        name="Enterprise",
        monthly_price_cents=349900,
        annual_price_cents=3499000,
        max_warehouses=None,
        max_users=None,
        max_ai_queries_per_month=None,
        features=("Unlimited Warehouses & Users", "Dedicated VPC/PostGIS", "SSO & Custom Connectors", "24/7 Support"),
    ),
}


def get_or_create_subscription(db: Session, org_id: str) -> Subscription:
    sub = db.scalar(select(Subscription).where(Subscription.organization_id == org_id))
    if sub is None:
        sub = Subscription(organization_id=org_id, plan_code="professional", billing_cycle="monthly", status="trialing")
        db.add(sub)
        db.flush()
    return sub


def enforce_warehouse_limit(db: Session, org_id: str) -> None:
    sub = get_or_create_subscription(db, org_id)
    plan = PLANS.get(sub.plan_code, PLANS["starter"])
    if plan.max_warehouses is None:
        return
    count = db.scalar(select(func.count(Warehouse.id)).where(Warehouse.organization_id == org_id)) or 0
    if count >= plan.max_warehouses:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"Warehouse limit ({plan.max_warehouses}) reached for {plan.name} plan. Upgrade in Billing.",
        )


def enforce_user_limit(db: Session, org_id: str) -> None:
    sub = get_or_create_subscription(db, org_id)
    plan = PLANS.get(sub.plan_code, PLANS["starter"])
    if plan.max_users is None:
        return
    count = db.scalar(
        select(func.count(Membership.id)).where(Membership.organization_id == org_id, Membership.is_active.is_(True))
    ) or 0
    if count >= plan.max_users:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"User limit ({plan.max_users}) reached for {plan.name} plan. Upgrade in Billing.",
        )


def consume_ai_quota(db: Session, org_id: str) -> None:
    sub = get_or_create_subscription(db, org_id)
    plan = PLANS.get(sub.plan_code, PLANS["starter"])
    if plan.max_ai_queries_per_month is not None and sub.ai_queries_used >= plan.max_ai_queries_per_month:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"Monthly AI query limit ({plan.max_ai_queries_per_month}) reached for {plan.name} plan.",
        )
    sub.ai_queries_used += 1
