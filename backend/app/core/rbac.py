from enum import StrEnum


class Role(StrEnum):
    PLATFORM_SUPER_ADMIN = "platform_super_admin"
    ORG_OWNER = "org_owner"
    ORG_ADMIN = "org_admin"
    WAREHOUSE_MANAGER = "warehouse_manager"
    INVENTORY_MANAGER = "inventory_manager"
    WAREHOUSE_OPERATOR = "warehouse_operator"
    ANALYST = "analyst"
    READ_ONLY_VIEWER = "read_only_viewer"


ALL_PERMISSIONS: set[str] = {
    "warehouse:read",
    "warehouse:write",
    "warehouse:delete",
    "inventory:read",
    "inventory:write",
    "orders:read",
    "orders:write",
    "twin:read",
    "twin:write",
    "integrations:read",
    "integrations:write",
    "integrations:sync",
    "ai:query",
    "simulation:read",
    "simulation:run",
    "analytics:read",
    "reports:export",
    "iot:read",
    "iot:write",
    "team:read",
    "team:manage",
    "billing:read",
    "billing:manage",
    "audit:read",
    "settings:read",
    "settings:manage",
}

ROLE_PERMISSIONS: dict[Role, set[str]] = {
    Role.PLATFORM_SUPER_ADMIN: set(ALL_PERMISSIONS),
    Role.ORG_OWNER: set(ALL_PERMISSIONS),
    Role.ORG_ADMIN: ALL_PERMISSIONS - {"billing:manage"},
    Role.WAREHOUSE_MANAGER: {
        "warehouse:read",
        "warehouse:write",
        "inventory:read",
        "inventory:write",
        "orders:read",
        "orders:write",
        "twin:read",
        "twin:write",
        "integrations:read",
        "integrations:sync",
        "ai:query",
        "simulation:read",
        "simulation:run",
        "analytics:read",
        "reports:export",
        "iot:read",
        "iot:write",
        "team:read",
        "settings:read",
    },
    Role.INVENTORY_MANAGER: {
        "warehouse:read",
        "inventory:read",
        "inventory:write",
        "orders:read",
        "orders:write",
        "twin:read",
        "integrations:read",
        "ai:query",
        "simulation:read",
        "analytics:read",
        "reports:export",
        "iot:read",
    },
    Role.WAREHOUSE_OPERATOR: {
        "warehouse:read",
        "inventory:read",
        "inventory:write",
        "orders:read",
        "orders:write",
        "twin:read",
        "iot:read",
    },
    Role.ANALYST: {
        "warehouse:read",
        "inventory:read",
        "orders:read",
        "twin:read",
        "integrations:read",
        "ai:query",
        "simulation:read",
        "simulation:run",
        "analytics:read",
        "reports:export",
        "iot:read",
        "audit:read",
    },
    Role.READ_ONLY_VIEWER: {
        "warehouse:read",
        "inventory:read",
        "orders:read",
        "twin:read",
        "analytics:read",
        "iot:read",
    },
}


def get_permissions_for_role(role: str) -> set[str]:
    try:
        return ROLE_PERMISSIONS[Role(role)]
    except ValueError:
        return set()
