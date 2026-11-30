import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.billing.models import BillingInvoice
from app.modules.billing.plans import PLANS, get_or_create_subscription
from app.modules.tenants.models import Membership
from app.modules.warehouses.models import Warehouse

router = APIRouter(prefix="/billing", tags=["Billing & Subscriptions"])


class PlanChangeRequest(BaseModel):
    plan_code: str = Field(pattern="^(starter|professional|business|enterprise)$")
    billing_cycle: str = Field(default="monthly", pattern="^(monthly|annual)$")


@router.get("/plans")
def list_plans():
    return [
        {
            "code": p.code,
            "name": p.name,
            "monthly_price_usd": p.monthly_price_cents / 100,
            "annual_price_usd": p.annual_price_cents / 100,
            "max_warehouses": p.max_warehouses,
            "max_users": p.max_users,
            "max_ai_queries_per_month": p.max_ai_queries_per_month,
            "features": list(p.features),
        }
        for p in PLANS.values()
    ]


@router.get("/subscription")
def get_subscription(ctx: TenantContext = Depends(require("billing:read")), db: Session = Depends(get_db)):
    sub = get_or_create_subscription(db, ctx.org_id)
    db.commit()
    plan = PLANS.get(sub.plan_code, PLANS["starter"])
    wh_count = int(db.scalar(select(func.count(Warehouse.id)).where(Warehouse.organization_id == ctx.org_id)) or 0)
    user_count = int(
        db.scalar(select(func.count(Membership.id)).where(Membership.organization_id == ctx.org_id, Membership.is_active.is_(True)))
        or 0
    )
    invoices = db.scalars(
        select(BillingInvoice).where(BillingInvoice.organization_id == ctx.org_id).order_by(BillingInvoice.created_at.desc())
    ).all()

    return {
        "plan_code": sub.plan_code,
        "plan_name": plan.name,
        "billing_cycle": sub.billing_cycle,
        "status": sub.status,
        "trial_ends_at": sub.trial_ends_at,
        "current_period_start": sub.current_period_start,
        "current_period_end": sub.current_period_end,
        "limits": {
            "max_warehouses": plan.max_warehouses,
            "max_users": plan.max_users,
            "max_ai_queries_per_month": plan.max_ai_queries_per_month,
        },
        "usage": {
            "warehouses": wh_count,
            "users": user_count,
            "ai_queries_used": sub.ai_queries_used,
        },
        "invoices": [
            {
                "id": inv.id,
                "invoice_number": inv.invoice_number,
                "amount_usd": inv.amount_cents / 100,
                "currency": inv.currency,
                "status": inv.status,
                "description": inv.description,
                "created_at": inv.created_at,
            }
            for inv in invoices
        ],
    }


@router.post("/subscription/change")
def change_plan(payload: PlanChangeRequest, ctx: TenantContext = Depends(require("billing:manage")), db: Session = Depends(get_db)):
    sub = get_or_create_subscription(db, ctx.org_id)
    new_plan = PLANS[payload.plan_code]

    # Validate downgrade against active usage
    wh_count = int(db.scalar(select(func.count(Warehouse.id)).where(Warehouse.organization_id == ctx.org_id)) or 0)
    user_count = int(
        db.scalar(select(func.count(Membership.id)).where(Membership.organization_id == ctx.org_id, Membership.is_active.is_(True)))
        or 0
    )
    if new_plan.max_warehouses is not None and wh_count > new_plan.max_warehouses:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Cannot downgrade: {wh_count} warehouses exceed {new_plan.name} limit ({new_plan.max_warehouses})")
    if new_plan.max_users is not None and user_count > new_plan.max_users:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Cannot downgrade: {user_count} active users exceed {new_plan.name} limit ({new_plan.max_users})")

    now = utc_now()
    sub.plan_code = payload.plan_code
    sub.billing_cycle = payload.billing_cycle
    sub.status = "active"
    sub.current_period_start = now
    sub.current_period_end = now + timedelta(days=365 if payload.billing_cycle == "annual" else 30)

    amount = new_plan.annual_price_cents if payload.billing_cycle == "annual" else new_plan.monthly_price_cents
    inv = BillingInvoice(
        organization_id=ctx.org_id,
        subscription_id=sub.id,
        invoice_number=f"WTAI-{secrets.token_hex(4).upper()}",
        amount_cents=amount,
        currency="USD",
        status="paid",
        period_start=sub.current_period_start,
        period_end=sub.current_period_end,
        description=f"{new_plan.name} Plan ({payload.billing_cycle})",
    )
    db.add(inv)
    record_audit(
        db,
        action="billing.plan_changed",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        details={"plan_code": payload.plan_code, "billing_cycle": payload.billing_cycle},
    )
    db.commit()
    return {"plan_code": sub.plan_code, "billing_cycle": sub.billing_cycle, "status": sub.status, "invoice_number": inv.invoice_number}


@router.post("/stripe/webhook")
async def stripe_webhook(request: Request, stripe_signature: str | None = Header(default=None)):
    """Stripe webhook architecture endpoint (never stores card details)."""
    _ = await request.body()
    if not stripe_signature:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Missing Stripe-Signature header")
    return {"received": True}
