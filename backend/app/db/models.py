"""Central import of all SQLAlchemy models for Alembic autogenerate and create_all."""

from app.db.base import Base
from app.modules.billing.models import (
    AIConversation,
    AIMessage,
    BillingInvoice,
    SimulationScenario,
    Subscription,
)
from app.modules.digital_twin.models import DigitalObject
from app.modules.integrations.models import (
    AlertEvent,
    AlertRule,
    Device,
    ExternalRecordLink,
    IntegrationConnection,
    SyncConflict,
    SyncJob,
    TelemetryReading,
    TenantApiKey,
    WebhookEvent,
)
from app.modules.inventory.models import (
    Batch,
    ImportJob,
    InventoryBalance,
    InventoryMovement,
    Product,
    ProductCategory,
    SerialNumber,
)
from app.modules.operations.models import DowntimeEvent, ReturnOrder, WorkOrder
from app.modules.orders.models import Order, OrderLine, PickList, Receipt, Shipment
from app.modules.sectors.models import TenantIndustryPack
from app.modules.tenants.models import (
    AuditLog,
    Membership,
    Notification,
    Organization,
    RefreshToken,
    User,
)
from app.modules.warehouses.models import Aisle, Bin, LayoutDraft, Rack, Shelf, Warehouse, Zone
from app.modules.wms_v2.models import ApprovalRequest, CycleCountLine, CycleCountSession, InTransitTransfer

__all__ = [
    "Base",
    "Organization",
    "User",
    "Membership",
    "RefreshToken",
    "AuditLog",
    "Notification",
    "Warehouse",
    "Zone",
    "Aisle",
    "Rack",
    "Shelf",
    "Bin",
    "DigitalObject",
    "TenantIndustryPack",
    "TenantApiKey",
    "WorkOrder",
    "DowntimeEvent",
    "ReturnOrder",
    "ProductCategory",
    "Product",
    "Batch",
    "SerialNumber",
    "InventoryBalance",
    "InventoryMovement",
    "ImportJob",
    "Order",
    "OrderLine",
    "PickList",
    "Shipment",
    "Receipt",
    "IntegrationConnection",
    "SyncJob",
    "ExternalRecordLink",
    "SyncConflict",
    "WebhookEvent",
    "Device",
    "TelemetryReading",
    "AlertRule",
    "AlertEvent",
    "AIConversation",
    "AIMessage",
    "SimulationScenario",
    "Subscription",
    "BillingInvoice",
    "LayoutDraft",
    "CycleCountSession",
    "CycleCountLine",
    "InTransitTransfer",
    "ApprovalRequest",
]
