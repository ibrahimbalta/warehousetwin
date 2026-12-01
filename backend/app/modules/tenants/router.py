from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, get_tenant_context, require
from app.core.rbac import ROLE_PERMISSIONS, Role
from app.core.security import hash_password
from app.db.session import get_db
from app.modules.billing.plans import enforce_user_limit
from app.modules.tenants.models import AuditLog, Membership, Notification, Organization, User

router = APIRouter(tags=["Tenants & Team"])


class OrgUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    country: str | None = Field(default=None, max_length=2)
    default_locale: str | None = Field(default=None, pattern="^(en|tr|de|es|fr|ar)$")
    timezone: str | None = Field(default=None, max_length=64)


class MemberCreateRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(default="ChangeMe123!", min_length=8)
    role: str
    warehouse_scope: list[str] | None = None


class MemberUpdateRequest(BaseModel):
    role: str | None = None
    is_active: bool | None = None
    warehouse_scope: list[str] | None = None


@router.get("/organizations/current")
def get_current_org(ctx: TenantContext = Depends(get_tenant_context)):
    org = ctx.organization
    return {
        "id": org.id,
        "name": org.name,
        "slug": org.slug,
        "country": org.country,
        "default_locale": org.default_locale,
        "timezone": org.timezone,
        "is_demo": org.is_demo,
        "created_at": org.created_at,
    }


@router.patch("/organizations/current")
def update_current_org(
    payload: OrgUpdateRequest,
    ctx: TenantContext = Depends(require("settings:manage")),
    db: Session = Depends(get_db),
):
    org = db.get(Organization, ctx.org_id)
    assert org is not None
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(org, field, val)
    record_audit(db, action="organization.updated", organization_id=ctx.org_id, user_id=ctx.user.id, details=payload.model_dump(exclude_unset=True))
    db.commit()
    return {"id": org.id, "name": org.name, "country": org.country, "default_locale": org.default_locale, "timezone": org.timezone}


@router.get("/roles")
def list_roles(ctx: TenantContext = Depends(get_tenant_context)):  # noqa: ARG001
    return [{"role": r.value, "permissions": sorted(perms)} for r, perms in ROLE_PERMISSIONS.items()]


@router.get("/team/members")
def list_members(ctx: TenantContext = Depends(require("team:read")), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.organization_id == ctx.org_id)
        .order_by(Membership.created_at)
    ).all()
    return [
        {
            "membership_id": m.id,
            "user_id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "role": m.role,
            "is_active": m.is_active,
            "warehouse_scope": m.warehouse_scope,
            "last_login_at": u.last_login_at,
        }
        for m, u in rows
    ]


@router.post("/team/members", status_code=status.HTTP_201_CREATED)
def add_member(
    payload: MemberCreateRequest,
    ctx: TenantContext = Depends(require("team:manage")),
    db: Session = Depends(get_db),
):
    try:
        Role(payload.role)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Invalid role: {payload.role}") from exc

    enforce_user_limit(db, ctx.org_id)
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None:
        user = User(
            email=payload.email.lower(),
            full_name=payload.full_name,
            password_hash=hash_password(payload.password),
            locale=ctx.organization.default_locale,
        )
        db.add(user)
        db.flush()

    existing = db.scalar(
        select(Membership).where(Membership.user_id == user.id, Membership.organization_id == ctx.org_id)
    )
    if existing:
        raise HTTPException(status.HTTP_409_CONFLICT, "User is already a member of this organization")

    m = Membership(user_id=user.id, organization_id=ctx.org_id, role=payload.role, warehouse_scope=payload.warehouse_scope)
    db.add(m)
    record_audit(
        db,
        action="team.member_added",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="membership",
        entity_id=m.id,
        details={"email": user.email, "role": payload.role},
    )
    db.commit()
    return {"membership_id": m.id, "user_id": user.id, "email": user.email, "full_name": user.full_name, "role": m.role}


@router.patch("/team/members/{membership_id}")
def update_member(
    membership_id: str,
    payload: MemberUpdateRequest,
    ctx: TenantContext = Depends(require("team:manage")),
    db: Session = Depends(get_db),
):
    m = db.scalar(select(Membership).where(Membership.id == membership_id, Membership.organization_id == ctx.org_id))
    if m is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    if payload.role is not None:
        try:
            Role(payload.role)
        except ValueError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid role") from exc
        m.role = payload.role
    if payload.is_active is not None:
        m.is_active = payload.is_active
    if payload.warehouse_scope is not None:
        m.warehouse_scope = payload.warehouse_scope
    record_audit(
        db,
        action="team.member_updated",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="membership",
        entity_id=m.id,
        details=payload.model_dump(exclude_unset=True),
    )
    db.commit()
    return {"membership_id": m.id, "role": m.role, "is_active": m.is_active}


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(default=100, le=500),
    ctx: TenantContext = Depends(require("audit:read")),
    db: Session = Depends(get_db),
):
    logs = db.scalars(
        select(AuditLog).where(AuditLog.organization_id == ctx.org_id).order_by(AuditLog.created_at.desc()).limit(limit)
    ).all()
    return [
        {
            "id": entry.id,
            "action": entry.action,
            "user_id": entry.user_id,
            "entity_type": entry.entity_type,
            "entity_id": entry.entity_id,
            "details": entry.details,
            "ip_address": entry.ip_address,
            "created_at": entry.created_at,
        }
        for entry in logs
    ]


@router.get("/notifications")
def list_notifications(
    unread_only: bool = False,
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
):
    stmt = select(Notification).where(Notification.organization_id == ctx.org_id)
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    rows = db.scalars(stmt.order_by(Notification.created_at.desc()).limit(100)).all()
    return [
        {
            "id": n.id,
            "severity": n.severity,
            "category": n.category,
            "title": n.title,
            "message": n.message,
            "link": n.link,
            "read_at": n.read_at,
            "created_at": n.created_at,
        }
        for n in rows
    ]


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: Session = Depends(get_db),
):
    from app.core.security import utc_now

    n = db.scalar(select(Notification).where(Notification.id == notification_id, Notification.organization_id == ctx.org_id))
    if n is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found")
    n.read_at = utc_now()
    db.commit()
    return {"id": n.id, "read_at": n.read_at}


@router.post("/notifications/read-all")
def mark_all_notifications_read(ctx: TenantContext = Depends(get_tenant_context), db: Session = Depends(get_db)):
    from app.core.security import utc_now

    now = utc_now()
    rows = db.scalars(select(Notification).where(Notification.organization_id == ctx.org_id, Notification.read_at.is_(None))).all()
    for n in rows:
        n.read_at = now
    db.commit()
    return {"marked_read": len(rows)}
