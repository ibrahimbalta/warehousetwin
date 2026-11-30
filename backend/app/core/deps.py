"""Request dependencies: authentication and server-side tenant context resolution.

The tenant context is NEVER taken at face value from the client. The client may send an
`X-Organization-Id` header to *select* among its organizations, but access is only granted
when an active Membership row for (user, organization) exists in the database.
"""

from dataclasses import dataclass, field

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.rbac import Role, get_permissions_for_role
from app.core.security import decode_token
from app.db.session import get_db
from app.modules.tenants.models import Membership, Organization, User

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class TenantContext:
    user: User
    organization: Organization
    role: str
    permissions: set[str] = field(default_factory=set)
    warehouse_scope: list[str] | None = None

    @property
    def org_id(self) -> str:
        return self.organization.id

    def can(self, permission: str) -> bool:
        return permission in self.permissions

    def can_access_warehouse(self, warehouse_id: str) -> bool:
        return self.warehouse_scope is None or warehouse_id in self.warehouse_scope


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = decode_token(credentials.credentials)
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token expired") from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token") from exc
    if payload.get("type") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token type")
    user = db.get(User, payload.get("sub"))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User inactive or not found")
    return user


def get_tenant_context(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    x_organization_id: str | None = Header(default=None, alias="X-Organization-Id"),
) -> TenantContext:
    stmt = (
        select(Membership, Organization)
        .join(Organization, Organization.id == Membership.organization_id)
        .where(Membership.user_id == user.id, Membership.is_active.is_(True), Organization.is_active.is_(True))
    )
    if x_organization_id:
        stmt = stmt.where(Membership.organization_id == x_organization_id)
    row = db.execute(stmt.order_by(Membership.created_at)).first()
    if row is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No access to this organization")
    membership, org = row
    role = Role.PLATFORM_SUPER_ADMIN.value if user.is_platform_admin else membership.role
    ctx = TenantContext(
        user=user,
        organization=org,
        role=role,
        permissions=get_permissions_for_role(role),
        warehouse_scope=membership.warehouse_scope,
    )
    request.state.tenant = ctx
    return ctx


def require(permission: str):
    def _checker(ctx: TenantContext = Depends(get_tenant_context)) -> TenantContext:
        if not ctx.can(permission):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Missing permission: {permission}")
        return ctx

    return _checker
