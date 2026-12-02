"""Platform Super Admin SaaS Control Panel Router.

Strictly guarded by `User.is_platform_admin == True` on every endpoint.
Provides cross-tenant SaaS visibility, subscription/plan control, tenant suspension,
trial extension, user overview, and global audit trail.
"""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import get_current_user
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.billing.models import Subscription
from app.modules.inventory.models import InventoryMovement, Product
from app.modules.tenants.models import AuditLog, Membership, Organization, User
from app.modules.warehouses.models import Warehouse

router = APIRouter(prefix="/super-admin", tags=["super-admin"])

PLAN_PRICES_USD = {
    "starter": 49,
    "professional": 149,
    "pro": 149,
    "business": 299,
    "enterprise": 599,
}


def require_platform_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform Super Admin privileges required",
        )
    return user


class UpdateOrgAdminRequest(BaseModel):
    is_active: bool | None = None
    plan_code: str | None = Field(default=None, pattern="^(starter|professional|pro|business|enterprise)$")
    subscription_status: str | None = Field(default=None, pattern="^(trialing|active|past_due|canceled)$")
    extend_trial_days: int | None = Field(default=None, ge=1, le=365)


@router.get("/overview")
def platform_overview(
    _admin: User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    total_orgs = db.scalar(select(func.count(Organization.id))) or 0
    active_orgs = db.scalar(select(func.count(Organization.id)).where(Organization.is_active.is_(True))) or 0
    suspended_orgs = total_orgs - active_orgs
    demo_orgs = db.scalar(select(func.count(Organization.id)).where(Organization.is_demo.is_(True))) or 0

    total_users = db.scalar(select(func.count(User.id))) or 0
    total_warehouses = db.scalar(select(func.count(Warehouse.id))) or 0
    total_products = db.scalar(select(func.count(Product.id))) or 0
    total_movements = db.scalar(select(func.count(InventoryMovement.id))) or 0

    subs = db.scalars(select(Subscription)).all()
    trialing_subs = sum(1 for s in subs if s.status == "trialing")
    active_subs = sum(1 for s in subs if s.status == "active")
    estimated_mrr_usd = sum(PLAN_PRICES_USD.get(s.plan_code.lower(), 49) for s in subs if s.status == "active")

    logs = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(25)).all()
    recent_audit_logs = [
        {
            "id": lg.id,
            "organization_id": lg.organization_id,
            "user_id": lg.user_id,
            "action": lg.action,
            "entity_type": lg.entity_type,
            "entity_id": lg.entity_id,
            "details": lg.details,
            "ip_address": lg.ip_address,
            "created_at": lg.created_at.isoformat() if lg.created_at else None,
        }
        for lg in logs
    ]

    return {
        "kpis": {
            "total_organizations": total_orgs,
            "active_organizations": active_orgs,
            "suspended_organizations": suspended_orgs,
            "demo_organizations": demo_orgs,
            "total_users": total_users,
            "total_warehouses": total_warehouses,
            "total_products": total_products,
            "total_movements": total_movements,
            "trialing_subscriptions": trialing_subs,
            "active_subscriptions": active_subs,
            "estimated_mrr_usd": estimated_mrr_usd,
        },
        "recent_audit_logs": recent_audit_logs,
    }


@router.get("/organizations")
def list_all_organizations(
    _admin: User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    orgs = db.scalars(select(Organization).order_by(Organization.created_at.desc())).all()
    subs_by_org = {s.organization_id: s for s in db.scalars(select(Subscription)).all()}

    user_counts = dict(
        db.execute(select(Membership.organization_id, func.count(Membership.id)).group_by(Membership.organization_id)).all()
    )
    wh_counts = dict(
        db.execute(select(Warehouse.organization_id, func.count(Warehouse.id)).group_by(Warehouse.organization_id)).all()
    )
    prod_counts = dict(
        db.execute(select(Product.organization_id, func.count(Product.id)).group_by(Product.organization_id)).all()
    )
    mv_counts = dict(
        db.execute(
            select(InventoryMovement.organization_id, func.count(InventoryMovement.id)).group_by(
                InventoryMovement.organization_id
            )
        ).all()
    )

    return [
        {
            "id": o.id,
            "name": o.name,
            "slug": o.slug,
            "country": o.country,
            "default_locale": o.default_locale,
            "is_demo": o.is_demo,
            "is_active": o.is_active,
            "created_at": o.created_at.isoformat() if o.created_at else None,
            "users_count": int(user_counts.get(o.id, 0)),
            "warehouses_count": int(wh_counts.get(o.id, 0)),
            "products_count": int(prod_counts.get(o.id, 0)),
            "movements_count": int(mv_counts.get(o.id, 0)),
            "subscription": (
                {
                    "plan_code": subs_by_org[o.id].plan_code,
                    "status": subs_by_org[o.id].status,
                    "billing_cycle": subs_by_org[o.id].billing_cycle,
                    "trial_ends_at": subs_by_org[o.id].trial_ends_at.isoformat()
                    if subs_by_org[o.id].trial_ends_at
                    else None,
                }
                if o.id in subs_by_org
                else None
            ),
        }
        for o in orgs
    ]


@router.patch("/organizations/{org_id}")
def update_organization_admin(
    org_id: str,
    payload: UpdateOrgAdminRequest,
    request: Request,
    admin: User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    org = db.get(Organization, org_id)
    if org is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organization not found")

    changes: dict[str, object] = {}
    if payload.is_active is not None:
        org.is_active = payload.is_active
        changes["is_active"] = payload.is_active

    sub = db.scalar(select(Subscription).where(Subscription.organization_id == org.id))
    if sub is None and (payload.plan_code or payload.subscription_status or payload.extend_trial_days):
        now = utc_now()
        sub = Subscription(
            organization_id=org.id,
            plan_code=payload.plan_code or "starter",
            status=payload.subscription_status or "trialing",
            billing_cycle="monthly",
            trial_ends_at=now + timedelta(days=14),
            current_period_start=now,
            current_period_end=now + timedelta(days=30),
        )
        db.add(sub)
        db.flush()

    if sub is not None:
        if payload.plan_code is not None:
            sub.plan_code = payload.plan_code
            changes["plan_code"] = payload.plan_code
        if payload.subscription_status is not None:
            sub.status = payload.subscription_status
            changes["subscription_status"] = payload.subscription_status
        if payload.extend_trial_days is not None:
            base = sub.trial_ends_at or utc_now()
            sub.trial_ends_at = base + timedelta(days=payload.extend_trial_days)
            changes["extend_trial_days"] = payload.extend_trial_days

    record_audit(
        db,
        action="super_admin.update_org",
        organization_id=org.id,
        user_id=admin.id,
        entity_type="organization",
        entity_id=org.id,
        details=changes,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    return {
        "id": org.id,
        "name": org.name,
        "is_active": org.is_active,
        "plan_code": sub.plan_code if sub else None,
        "subscription_status": sub.status if sub else None,
        "trial_ends_at": sub.trial_ends_at.isoformat() if sub and sub.trial_ends_at else None,
    }


@router.get("/users")
def list_all_users(
    _admin: User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    users = db.scalars(select(User).order_by(User.created_at.desc()).limit(200)).all()
    org_counts = dict(
        db.execute(select(Membership.user_id, func.count(Membership.id)).group_by(Membership.user_id)).all()
    )
    return [
        {
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "is_active": u.is_active,
            "is_platform_admin": u.is_platform_admin,
            "locale": u.locale,
            "org_count": int(org_counts.get(u.id, 0)),
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]
