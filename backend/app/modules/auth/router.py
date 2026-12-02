import hashlib
import re
import secrets
from datetime import timedelta

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, get_current_user, get_tenant_context
from app.core.rbac import Role
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    decrypt_secret,
    encrypt_secret,
    generate_totp_secret,
    hash_password,
    utc_now,
    verify_password,
    verify_totp,
)
from app.db.session import get_db
from app.modules.billing.models import Subscription
from app.modules.tenants.models import Membership, Organization, RefreshToken, User

router = APIRouter(prefix="/auth", tags=["Authentication"])


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    organization_name: str = Field(min_length=2, max_length=200)
    country: str | None = Field(default="US", max_length=2)
    locale: str = Field(default="en", pattern="^(en|tr|de|es|fr)$")
    timezone: str = Field(default="UTC", max_length=64)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    totp_code: str | None = Field(default=None, max_length=12)


class MfaDisableRequest(BaseModel):
    totp_code: str = Field(min_length=6, max_length=12)


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: dict
    organizations: list[dict]
    active_organization_id: str | None


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return f"{base[:48]}-{secrets.token_hex(3)}"


def _user_orgs(db: Session, user_id: str) -> list[dict]:
    rows = db.execute(
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(Membership.user_id == user_id, Membership.is_active.is_(True), Organization.is_active.is_(True))
        .order_by(Membership.created_at)
    ).all()
    return [
        {
            "id": org.id,
            "name": org.name,
            "slug": org.slug,
            "role": m.role,
            "is_demo": org.is_demo,
            "default_locale": org.default_locale,
            "timezone": org.timezone,
        }
        for m, org in rows
    ]


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")

    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        locale=payload.locale,
    )
    db.add(user)
    db.flush()

    org = Organization(
        name=payload.organization_name,
        slug=_slugify(payload.organization_name),
        country=payload.country,
        default_locale=payload.locale,
        timezone=payload.timezone,
        is_demo=False,
    )
    db.add(org)
    db.flush()

    db.add(Membership(user_id=user.id, organization_id=org.id, role=Role.ORG_OWNER.value))
    now = utc_now()
    db.add(
        Subscription(
            organization_id=org.id,
            plan_code="professional",
            billing_cycle="monthly",
            status="trialing",
            trial_ends_at=now + timedelta(days=14),
            current_period_start=now,
            current_period_end=now + timedelta(days=30),
        )
    )

    access = create_access_token(user.id)
    refresh, exp = create_refresh_token(user.id)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hashlib.sha256(refresh.encode()).hexdigest(),
            expires_at=exp,
            ip_address=request.client.host if request.client else None,
        )
    )
    record_audit(
        db,
        action="auth.register",
        organization_id=org.id,
        user_id=user.id,
        entity_type="user",
        entity_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    orgs = _user_orgs(db, user.id)
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        user={
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "locale": user.locale,
            "is_platform_admin": user.is_platform_admin,
        },
        organizations=orgs,
        active_organization_id=org.id,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")

    now = utc_now()
    if user.locked_until and user.locked_until.replace(tzinfo=now.tzinfo) > now:
        raise HTTPException(status.HTTP_423_LOCKED, "Account temporarily locked due to failed attempts")

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= 5:
            user.locked_until = now + timedelta(minutes=15)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")

    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account disabled")

    # Enforce RFC 6238 TOTP MFA when enabled
    if user.mfa_enabled and user.mfa_secret_encrypted:
        if not payload.totp_code:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "MFA_REQUIRED")
        secret = decrypt_secret(user.mfa_secret_encrypted)
        if not verify_totp(secret, payload.totp_code):
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= 5:
                user.locked_until = now + timedelta(minutes=15)
            db.commit()
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid MFA code")

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now

    access = create_access_token(user.id)
    refresh, exp = create_refresh_token(user.id)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hashlib.sha256(refresh.encode()).hexdigest(),
            expires_at=exp,
            ip_address=request.client.host if request.client else None,
        )
    )
    orgs = _user_orgs(db, user.id)
    record_audit(
        db,
        action="auth.login",
        organization_id=orgs[0]["id"] if orgs else None,
        user_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        user={
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "locale": user.locale,
            "is_platform_admin": user.is_platform_admin,
        },
        organizations=orgs,
        active_organization_id=orgs[0]["id"] if orgs else None,
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_tokens(payload: RefreshRequest, db: Session = Depends(get_db)):
    try:
        claims = decode_token(payload.refresh_token)
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token") from exc
    if claims.get("type") != "refresh":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token type")

    token_hash = hashlib.sha256(payload.refresh_token.encode()).hexdigest()
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if stored is None or stored.revoked_at is not None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token revoked")

    user = db.get(User, stored.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User inactive")

    stored.revoked_at = utc_now()
    new_access = create_access_token(user.id)
    new_refresh, exp = create_refresh_token(user.id)
    db.add(RefreshToken(user_id=user.id, token_hash=hashlib.sha256(new_refresh.encode()).hexdigest(), expires_at=exp))
    db.commit()

    orgs = _user_orgs(db, user.id)
    return TokenResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        user={
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "locale": user.locale,
            "is_platform_admin": user.is_platform_admin,
        },
        organizations=orgs,
        active_organization_id=orgs[0]["id"] if orgs else None,
    )


@router.post("/logout")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)):
    token_hash = hashlib.sha256(payload.refresh_token.encode()).hexdigest()
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if stored and stored.revoked_at is None:
        stored.revoked_at = utc_now()
        db.commit()
    return {"status": "logged_out"}


@router.get("/me")
def get_me(ctx: TenantContext = Depends(get_tenant_context), db: Session = Depends(get_db)):
    return {
        "user": {
            "id": ctx.user.id,
            "email": ctx.user.email,
            "full_name": ctx.user.full_name,
            "locale": ctx.user.locale,
            "mfa_enabled": ctx.user.mfa_enabled,
        },
        "active_organization": {
            "id": ctx.organization.id,
            "name": ctx.organization.name,
            "slug": ctx.organization.slug,
            "is_demo": ctx.organization.is_demo,
            "default_locale": ctx.organization.default_locale,
            "timezone": ctx.organization.timezone,
        },
        "role": ctx.role,
        "permissions": sorted(ctx.permissions),
        "organizations": _user_orgs(db, ctx.user.id),
    }


@router.post("/mfa/setup")
def setup_mfa(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    secret = generate_totp_secret()
    user.mfa_secret_encrypted = encrypt_secret(secret)
    user.mfa_enabled = True
    orgs = _user_orgs(db, user.id)
    record_audit(db, action="auth.mfa_enabled", organization_id=orgs[0]["id"] if orgs else None, user_id=user.id, entity_type="user", entity_id=user.id)
    db.commit()
    return {
        "mfa_enabled": True,
        "secret": secret,
        "provisioning_uri": f"otpauth://totp/BayTwin:{user.email}?secret={secret}&issuer=BayTwin",
    }


@router.post("/mfa/disable")
def disable_mfa(payload: MfaDisableRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not user.mfa_enabled or not user.mfa_secret_encrypted:
        return {"mfa_enabled": False}
    secret = decrypt_secret(user.mfa_secret_encrypted)
    if not verify_totp(secret, payload.totp_code):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid MFA code")
    user.mfa_enabled = False
    user.mfa_secret_encrypted = None
    orgs = _user_orgs(db, user.id)
    record_audit(db, action="auth.mfa_disabled", organization_id=orgs[0]["id"] if orgs else None, user_id=user.id, entity_type="user", entity_id=user.id)
    db.commit()
    return {"mfa_enabled": False}
