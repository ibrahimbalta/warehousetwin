from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class ConnectorFetchResult:
    records: list[dict[str, Any]]
    next_cursor: str | None = None
    simulated: bool = False
    warnings: list[str] = field(default_factory=list)


class BaseERPConnector(ABC):
    """Canonical ERP connector interface implemented by SAP, Odoo, Dynamics, Oracle, Generic & CSV adapters."""

    connector_type: str = "base"

    def __init__(self, config: dict[str, Any], secrets: dict[str, Any], mode: str = "sandbox") -> None:
        self.config = config or {}
        self.secrets = secrets or {}
        self.mode = mode  # "sandbox" | "live"
        self._access_token: str | None = None

    @abstractmethod
    def authenticate(self) -> dict[str, Any]:
        """Authenticate against external ERP (or sandbox)."""

    @abstractmethod
    def test_connection(self) -> dict[str, Any]:
        """Verify credentials, API entitlement, and reachability."""

    @abstractmethod
    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        """Fetch product master records mapped to canonical format."""

    @abstractmethod
    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        """Fetch warehouse master records mapped to canonical format."""

    @abstractmethod
    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        """Fetch storage bins/locations mapped to canonical format."""

    @abstractmethod
    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        """Fetch inventory balances mapped to canonical format."""

    @abstractmethod
    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        """Fetch inbound/outbound orders mapped to canonical format."""

    @abstractmethod
    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        """Fetch stock movements mapped to canonical format."""

    def sync(self, cursor: dict[str, str] | None = None) -> dict[str, ConnectorFetchResult]:
        c = cursor or {}
        self.authenticate()
        return {
            "warehouses": self.fetch_warehouses(c.get("warehouses")),
            "products": self.fetch_products(c.get("products")),
            "locations": self.fetch_locations(c.get("locations")),
            "inventory": self.fetch_inventory(c.get("inventory")),
            "orders": self.fetch_orders(c.get("orders")),
            "movements": self.fetch_stock_movements(c.get("movements")),
        }

    def health_check(self) -> dict[str, Any]:
        res = self.test_connection()
        return {"healthy": bool(res.get("ok")), "mode": self.mode, "details": res}

    def disconnect(self) -> None:
        self._access_token = None
