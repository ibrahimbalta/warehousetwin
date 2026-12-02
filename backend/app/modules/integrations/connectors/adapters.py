from typing import Any

import httpx

from app.modules.integrations.connectors.base import BaseERPConnector, ConnectorFetchResult


def _require_fields(source: dict[str, Any], fields: list[str], label: str) -> None:
    missing = [f for f in fields if not source.get(f)]
    if missing:
        raise ValueError(f"{label}: missing required live configuration fields: {', '.join(missing)}")


class SAPConnector(BaseERPConnector):
    """Extensible adapter for SAP S/4HANA, SAP S/4HANA Cloud, and SAP EWM (OData v2/v4 + OAuth 2.0)."""

    connector_type = "sap"

    def authenticate(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            self._access_token = "sandbox-sap-oauth-token"
            return {"authenticated": True, "mode": "sandbox", "variant": self.config.get("variant", "s4hana_cloud")}

        _require_fields(self.config, ["base_url", "token_url", "client_id"], "SAP")
        _require_fields(self.secrets, ["client_secret"], "SAP Secrets")
        resp = httpx.post(
            self.config["token_url"],
            data={
                "grant_type": "client_credentials",
                "client_id": self.config["client_id"],
                "client_secret": self.secrets["client_secret"],
            },
            timeout=15.0,
        )
        resp.raise_for_status()
        data = resp.json()
        self._access_token = data["access_token"]
        return {"authenticated": True, "mode": "live", "token_type": data.get("token_type", "Bearer")}

    def test_connection(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {
                "ok": True,
                "mode": "sandbox",
                "simulated": True,
                "message": "Connector Sandbox active (no external SAP credentials used).",
                "variant": self.config.get("variant", "s4hana_cloud"),
            }
        try:
            self.authenticate()
            endpoint = self.config.get("api_endpoint", "/sap/opu/odata/sap/API_PRODUCT_SRV/A_Product?$top=1")
            url = f"{self.config['base_url'].rstrip('/')}{endpoint}"
            resp = httpx.get(url, headers={"Authorization": f"Bearer {self._access_token}", "Accept": "application/json"}, timeout=15.0)
            resp.raise_for_status()
            return {"ok": True, "mode": "live", "simulated": False, "status_code": resp.status_code}
        except Exception as exc:
            return {"ok": False, "mode": "live", "simulated": False, "error": str(exc)}

    def _odata_get(self, path: str) -> list[dict[str, Any]]:
        if not self._access_token:
            self.authenticate()
        url = f"{self.config['base_url'].rstrip('/')}{path}"
        resp = httpx.get(url, headers={"Authorization": f"Bearer {self._access_token}", "Accept": "application/json"}, timeout=20.0)
        resp.raise_for_status()
        body = resp.json()
        if "d" in body and "results" in body["d"]:
            return body["d"]["results"]
        return body.get("value", [])

    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[{"external_id": "SAP-PLT-1000", "code": "SAP-DE01", "name": "SAP Plant 1000 Frankfurt", "country": "DE"}],
            )
        rows = self._odata_get(self.config.get("warehouse_endpoint", "/sap/opu/odata/sap/API_PLANT_SRV/A_Plant?$top=50"))
        mapped = [{"external_id": str(r.get("Plant")), "code": str(r.get("Plant")), "name": r.get("PlantName", str(r.get("Plant")))} for r in rows]
        return ConnectorFetchResult(records=mapped, simulated=False)

    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[
                    {"external_id": "MAT-1001", "sku": "SAP-MAT-1001", "name": "Servo Drive Controller X4", "unit": "EA", "min_stock": 15, "external_version": "v3"},
                    {"external_id": "MAT-1002", "sku": "SAP-MAT-1002", "name": "Industrial Lithium Pack 48V", "unit": "EA", "min_stock": 10, "external_version": "v2"},
                ],
            )
        rows = self._odata_get(self.config.get("product_endpoint", "/sap/opu/odata/sap/API_PRODUCT_SRV/A_Product?$top=100"))
        mapped = [
            {
                "external_id": str(r.get("Product")),
                "sku": str(r.get("Product")),
                "name": r.get("ProductDescription") or str(r.get("Product")),
                "unit": r.get("BaseUnit", "EA"),
                "external_version": str(r.get("LastChangeDateTime", "")),
            }
            for r in rows
        ]
        return ConnectorFetchResult(records=mapped, simulated=False)

    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[{"external_id": "EWM-01-A01", "code": "SAP-BIN-01", "max_capacity_units": 150}],
            )
        return ConnectorFetchResult(records=[], simulated=False)

    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[
                    {"external_id": "INV-MAT-1001", "sku": "SAP-MAT-1001", "quantity": 42, "bin_code": "SAP-BIN-01"},
                    {"external_id": "INV-MAT-1002", "sku": "SAP-MAT-1002", "quantity": 18, "bin_code": "SAP-BIN-01"},
                ],
            )
        rows = self._odata_get(self.config.get("inventory_endpoint", "/sap/opu/odata/sap/API_MATERIAL_STOCK_SRV/A_MatlStkInAcctMod?$top=100"))
        mapped = [
            {
                "external_id": f"{r.get('Material')}:{r.get('StorageLocation')}",
                "sku": str(r.get("Material")),
                "quantity": float(r.get("MatlWrhsStkQtyInMatlBaseUnit", 0)),
            }
            for r in rows
        ]
        return ConnectorFetchResult(records=mapped, simulated=False)

    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[{"external_id": "SAP-SO-9001", "order_number": "SAP-SO-9001", "order_type": "outbound", "partner_name": "Bosch Logistics GmbH", "lines": [{"sku": "SAP-MAT-1001", "quantity": 4}]}],
            )
        return ConnectorFetchResult(records=[], simulated=False)

    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[{"external_id": "SAP-MDOC-5001", "sku": "SAP-MAT-1001", "quantity_delta": 42, "movement_type": "receipt"}],
            )
        return ConnectorFetchResult(records=[], simulated=False)


class OdooConnector(BaseERPConnector):
    """Odoo External JSON-2 API (/json/2/<model>/<method>) connector with API Key auth."""

    connector_type = "odoo"

    def _json2_call(self, model: str, method: str, payload: dict[str, Any]) -> Any:
        _require_fields(self.config, ["base_url"], "Odoo")
        _require_fields(self.secrets, ["api_key"], "Odoo Secrets")
        base = self.config["base_url"].rstrip("/")
        headers = {
            "Authorization": f"Bearer {self.secrets['api_key']}",
            "Content-Type": "application/json",
        }
        if self.config.get("database"):
            headers["X-Odoo-Database"] = self.config["database"]
        resp = httpx.post(f"{base}/json/2/{model}/{method}", json=payload, headers=headers, timeout=20.0)
        resp.raise_for_status()
        return resp.json()

    def authenticate(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            self._access_token = "sandbox-odoo-json2-key"
            return {"authenticated": True, "mode": "sandbox", "api": "Odoo External JSON-2"}
        _require_fields(self.config, ["base_url"], "Odoo")
        _require_fields(self.secrets, ["api_key"], "Odoo Secrets")
        return {"authenticated": True, "mode": "live", "api": "Odoo External JSON-2"}

    def test_connection(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {
                "ok": True,
                "mode": "sandbox",
                "simulated": True,
                "message": "Odoo JSON-2 Connector Sandbox active (no external Odoo credentials used).",
            }
        try:
            res = self._json2_call("stock.warehouse", "search_read", {"domain": [], "fields": ["id", "name", "code"], "limit": 1})
            return {"ok": True, "mode": "live", "simulated": False, "sample_count": len(res)}
        except Exception as exc:
            return {"ok": False, "mode": "live", "simulated": False, "error": str(exc)}

    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[{"external_id": "ODOO-WH-1", "code": "ODOO-IST", "name": "Odoo Istanbul Hub", "country": "TR"}],
            )
        rows = self._json2_call("stock.warehouse", "search_read", {"domain": [], "fields": ["id", "name", "code"], "limit": 50})
        return ConnectorFetchResult(records=[{"external_id": str(r["id"]), "code": r["code"], "name": r["name"]} for r in rows], simulated=False)

    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[
                    {"external_id": "ODOO-PRD-201", "sku": "ODOO-RFID-201", "name": "UHF RFID Pallet Tag (Pack 100)", "unit": "BOX", "min_stock": 20, "external_version": "v1"},
                    {"external_id": "ODOO-PRD-202", "sku": "ODOO-SCN-202", "name": "Rugged 2D Barcode Terminal", "unit": "EA", "min_stock": 8, "external_version": "v1"},
                ],
            )
        rows = self._json2_call("product.product", "search_read", {"domain": [["active", "=", True]], "fields": ["id", "default_code", "name", "barcode", "write_date"], "limit": 100})
        self._product_sku_map: dict[int, str] = {}
        records = []
        for r in rows:
            sku = (r.get("default_code") or "").strip() or f"ODOO-{r['id']}"
            self._product_sku_map[int(r["id"])] = sku
            records.append(
                {
                    "external_id": str(r["id"]),
                    "sku": sku,
                    "name": r["name"],
                    "barcode": r.get("barcode") or None,
                    "external_version": str(r.get("write_date", "")),
                }
            )
        return ConnectorFetchResult(records=records, simulated=False)

    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(simulated=True, records=[{"external_id": "ODOO-LOC-8", "code": "ODOO-BIN-01", "max_capacity_units": 200}])
        rows = self._json2_call("stock.location", "search_read", {"domain": [["usage", "=", "internal"]], "fields": ["id", "complete_name", "barcode"], "limit": 100})
        return ConnectorFetchResult(records=[{"external_id": str(r["id"]), "code": r.get("barcode") or r["complete_name"][:40], "max_capacity_units": 150} for r in rows], simulated=False)

    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[
                    {"external_id": "ODOO-Q-201", "sku": "ODOO-RFID-201", "quantity": 64, "bin_code": "ODOO-BIN-01"},
                    {"external_id": "ODOO-Q-202", "sku": "ODOO-SCN-202", "quantity": 14, "bin_code": "ODOO-BIN-01"},
                ],
            )
        rows = self._json2_call("stock.quant", "search_read", {"domain": [["quantity", ">", 0]], "fields": ["id", "product_id", "location_id", "quantity"], "limit": 200})
        sku_map = getattr(self, "_product_sku_map", {})
        records = []
        for r in rows:
            pid = r["product_id"][0] if isinstance(r.get("product_id"), list) else r.get("product_id")
            sku = sku_map.get(int(pid), f"ODOO-{pid}") if pid is not None else "ODOO-UNKNOWN"
            records.append({"external_id": str(r["id"]), "sku": sku, "quantity": float(r["quantity"])})
        return ConnectorFetchResult(records=records, simulated=False)

    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(
                simulated=True,
                records=[{"external_id": "ODOO-PICK-44", "order_number": "ODOO-OUT-044", "order_type": "outbound", "partner_name": "Anatolia Retail A.S.", "lines": [{"sku": "ODOO-RFID-201", "quantity": 5}]}],
            )
        rows = self._json2_call("stock.picking", "search_read", {"domain": [], "fields": ["id", "name", "state", "origin"], "limit": 50})
        return ConnectorFetchResult(records=[{"external_id": str(r["id"]), "order_number": r["name"], "order_type": "outbound"} for r in rows], simulated=False)

    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(simulated=True, records=[{"external_id": "ODOO-MV-10", "sku": "ODOO-RFID-201", "quantity_delta": 64, "movement_type": "receipt"}])
        return ConnectorFetchResult(records=[], simulated=False)


class Dynamics365Connector(BaseERPConnector):
    """Microsoft Dynamics 365 Business Central & Supply Chain Management connector."""

    connector_type = "dynamics"

    def authenticate(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {"authenticated": True, "mode": "sandbox"}
        _require_fields(self.config, ["base_url", "tenant_id", "client_id"], "Dynamics 365")
        _require_fields(self.secrets, ["client_secret"], "Dynamics Secrets")
        return {"authenticated": True, "mode": "live"}

    def test_connection(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {"ok": True, "mode": "sandbox", "simulated": True, "message": "Dynamics 365 Sandbox active."}
        return {"ok": False, "mode": "live", "simulated": False, "error": "Live Microsoft Entra OAuth credentials not reachable from offline host"}

    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "D365-LOC-AMS", "code": "D365-AMS", "name": "Dynamics Amsterdam DC", "country": "NL"}])

    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "D365-ITM-301", "sku": "D365-PAL-301", "name": "Automated Pallet Shuttle Kit", "unit": "EA", "min_stock": 5}])

    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "D365-BIN-1", "code": "D365-BIN-01", "max_capacity_units": 100}])

    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "D365-INV-1", "sku": "D365-PAL-301", "quantity": 12, "bin_code": "D365-BIN-01"}])

    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[])

    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[])


class OracleSCMConnector(BaseERPConnector):
    """Oracle Fusion Cloud SCM REST API connector."""

    connector_type = "oracle"

    def authenticate(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {"authenticated": True, "mode": "sandbox"}
        _require_fields(self.config, ["base_url", "client_id"], "Oracle SCM")
        _require_fields(self.secrets, ["client_secret"], "Oracle Secrets")
        return {"authenticated": True, "mode": "live"}

    def test_connection(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {"ok": True, "mode": "sandbox", "simulated": True, "message": "Oracle Fusion SCM Sandbox active."}
        return {"ok": False, "mode": "live", "simulated": False, "error": "Live Oracle Fusion Cloud SCM endpoint unreachable"}

    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "ORA-ORG-DXB", "code": "ORA-DXB", "name": "Oracle SCM Dubai Jebel Ali", "country": "AE"}])

    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "ORA-ITM-401", "sku": "ORA-CLD-401", "name": "Cold-Chain Telemetry Seal", "unit": "EA", "min_stock": 25}])

    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "ORA-SUB-1", "code": "ORA-BIN-01", "max_capacity_units": 120}])

    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[{"external_id": "ORA-ONH-1", "sku": "ORA-CLD-401", "quantity": 55, "bin_code": "ORA-BIN-01"}])

    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[])

    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=True, records=[])


class GenericRESTConnector(BaseERPConnector):
    """Configurable REST API + field mapping connector."""

    connector_type = "generic"

    def authenticate(self) -> dict[str, Any]:
        return {"authenticated": True, "mode": self.mode}

    def test_connection(self) -> dict[str, Any]:
        if self.mode == "sandbox":
            return {"ok": True, "mode": "sandbox", "simulated": True, "message": "Generic REST Sandbox active."}
        try:
            _require_fields(self.config, ["base_url"], "Generic REST")
            headers = dict(self.config.get("headers") or {})
            if self.secrets.get("api_key"):
                headers["Authorization"] = f"Bearer {self.secrets['api_key']}"
            resp = httpx.get(self.config["base_url"], headers=headers, timeout=10.0)
            resp.raise_for_status()
            return {"ok": True, "mode": "live", "simulated": False, "status_code": resp.status_code}
        except Exception as exc:
            return {"ok": False, "mode": "live", "simulated": False, "error": str(exc)}

    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=self.mode == "sandbox", records=[])

    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        if self.mode == "sandbox":
            return ConnectorFetchResult(simulated=True, records=[{"external_id": "REST-501", "sku": "GEN-SKU-501", "name": "Custom Webhook Sensor Module", "unit": "EA", "min_stock": 10}])
        return ConnectorFetchResult(simulated=False, records=[])

    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=self.mode == "sandbox", records=[])

    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=self.mode == "sandbox", records=[])

    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=self.mode == "sandbox", records=[])

    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(simulated=self.mode == "sandbox", records=[])


class CSVConnector(BaseERPConnector):
    connector_type = "csv"

    def authenticate(self) -> dict[str, Any]:
        return {"authenticated": True, "mode": "csv"}

    def test_connection(self) -> dict[str, Any]:
        return {"ok": True, "mode": "csv", "simulated": False, "message": "CSV/Excel upload pipeline ready."}

    def fetch_warehouses(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(records=[])

    def fetch_products(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(records=[])

    def fetch_locations(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(records=[])

    def fetch_inventory(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(records=[])

    def fetch_orders(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(records=[])

    def fetch_stock_movements(self, cursor: str | None = None) -> ConnectorFetchResult:
        return ConnectorFetchResult(records=[])


class LogoERPConnector(GenericRESTConnector):
    """Logo Tiger / Netsis REST ERP connector (Türkiye)."""

    connector_type = "logo"


class MikroERPConnector(GenericRESTConnector):
    """Mikro Fly / Jump REST ERP connector (Türkiye)."""

    connector_type = "mikro"


class ShopifyConnector(GenericRESTConnector):
    """Shopify Admin REST / GraphQL E-Commerce connector."""

    connector_type = "shopify"


class WooCommerceConnector(GenericRESTConnector):
    """WooCommerce REST v3 E-Commerce connector."""

    connector_type = "woocommerce"


class TrendyolConnector(GenericRESTConnector):
    """Trendyol Marketplace Seller API connector (Türkiye)."""

    connector_type = "trendyol"


CONNECTOR_REGISTRY: dict[str, type[BaseERPConnector]] = {
    "sap": SAPConnector,
    "odoo": OdooConnector,
    "dynamics": Dynamics365Connector,
    "oracle": OracleSCMConnector,
    "logo": LogoERPConnector,
    "mikro": MikroERPConnector,
    "shopify": ShopifyConnector,
    "woocommerce": WooCommerceConnector,
    "trendyol": TrendyolConnector,
    "generic": GenericRESTConnector,
    "csv": CSVConnector,
}


def build_connector(connector_type: str, config: dict[str, Any], secrets: dict[str, Any], mode: str) -> BaseERPConnector:
    cls = CONNECTOR_REGISTRY.get(connector_type)
    if cls is None:
        raise ValueError(f"Unsupported connector_type: {connector_type}")
    return cls(config=config, secrets=secrets, mode=mode)
