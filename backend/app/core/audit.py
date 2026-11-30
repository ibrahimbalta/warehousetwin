from typing import Any

from sqlalchemy.orm import Session

from app.modules.tenants.models import AuditLog

SENSITIVE_KEYS = {"password", "token", "secret", "api_key", "client_secret", "access_token", "refresh_token", "authorization"}


def redact(data: Any) -> Any:
    """Recursively redact sensitive values so secrets never reach the audit log."""
    if isinstance(data, dict):
        return {
            k: ("[REDACTED]" if any(s in k.lower() for s in SENSITIVE_KEYS) else redact(v)) for k, v in data.items()
        }
    if isinstance(data, list):
        return [redact(v) for v in data]
    return data


def record_audit(
    db: Session,
    *,
    action: str,
    organization_id: str | None,
    user_id: str | None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    log = AuditLog(
        organization_id=organization_id,
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=redact(details) if details else None,
        ip_address=ip_address,
    )
    db.add(log)
    return log
