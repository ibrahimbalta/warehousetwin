"""Explicitly labeled Demo Workspace seeder (never used to fake live tenant data)."""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.rbac import Role
from app.core.security import generate_api_key, hash_password, utc_now
from app.modules.billing.models import BillingInvoice, Subscription
from app.modules.integrations.models import AlertRule, Device, IntegrationConnection
from app.modules.inventory.models import Product, ProductCategory
from app.modules.inventory.service import apply_stock_movement
from app.modules.orders.models import Order, OrderLine
from app.modules.tenants.models import Membership, Notification, Organization, User
from app.modules.warehouses.models import Bin, Warehouse
from app.modules.warehouses.service import generate_standard_layout

DEMO_EMAIL = "demo@warehousetwin.ai"
DEMO_PASSWORD = "DemoPassword123!"


def seed_demo_workspace(db: Session) -> dict:
    """Create or return the explicitly labeled Demo Workspace."""
    existing_org = db.scalar(select(Organization).where(Organization.slug == "global-demo-logistics"))
    if existing_org:
        demo_user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if demo_user is not None and not demo_user.is_platform_admin:
            demo_user.is_platform_admin = True
            db.commit()
        return {"organization_id": existing_org.id, "demo_email": DEMO_EMAIL, "seeded": False}

    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            full_name="Alex Mercer (Demo Director)",
            password_hash=hash_password(DEMO_PASSWORD),
            locale="en",
            is_platform_admin=True,
        )
        db.add(user)
        db.flush()

    org = Organization(
        name="Global Logistics Demo Workspace",
        slug="global-demo-logistics",
        country="DE",
        default_locale="en",
        timezone="Europe/Berlin",
        is_demo=True,
    )
    db.add(org)
    db.flush()

    db.add(Membership(user_id=user.id, organization_id=org.id, role=Role.ORG_OWNER.value))

    now = utc_now()
    sub = Subscription(
        organization_id=org.id,
        plan_code="business",
        billing_cycle="annual",
        status="active",
        current_period_start=now,
        current_period_end=now + timedelta(days=365),
    )
    db.add(sub)
    db.flush()
    db.add(
        BillingInvoice(
            organization_id=org.id,
            subscription_id=sub.id,
            invoice_number="WTAI-DEMO-0001",
            amount_cents=1499000,
            currency="USD",
            status="paid",
            description="Business Plan (Annual) — Demo Workspace",
        )
    )

    # Warehouses
    wh1 = Warehouse(
        organization_id=org.id,
        code="FRA-DC1",
        name="Frankfurt Automated Hub",
        address="CargoCity Süd, 60549 Frankfurt am Main",
        country="DE",
        timezone="Europe/Berlin",
        length_m=64.0,
        width_m=42.0,
        height_m=12.0,
        manager_user_id=user.id,
    )
    wh2 = Warehouse(
        organization_id=org.id,
        code="IST-HUB2",
        name="Istanbul Tuzla Fulfillment",
        address="Tuzla OSB, Istanbul",
        country="TR",
        timezone="Europe/Istanbul",
        length_m=48.0,
        width_m=32.0,
        height_m=10.0,
        manager_user_id=user.id,
    )
    db.add_all([wh1, wh2])
    db.flush()

    generate_standard_layout(db, org_id=org.id, warehouse=wh1, aisle_count=3, aisle_width_m=3.4, racks_per_aisle_side=4, shelf_count=4, bins_per_shelf=2, bin_capacity=120)
    generate_standard_layout(db, org_id=org.id, warehouse=wh2, aisle_count=2, aisle_width_m=3.0, racks_per_aisle_side=3, shelf_count=3, bins_per_shelf=2, bin_capacity=100)
    db.flush()

    # Categories & Products
    cat_auto = ProductCategory(organization_id=org.id, name="Industrial Automation")
    cat_cold = ProductCategory(organization_id=org.id, name="Cold-Chain & Sensors")
    cat_pack = ProductCategory(organization_id=org.id, name="Packaging & MHE")
    db.add_all([cat_auto, cat_cold, cat_pack])
    db.flush()

    products_spec = [
        ("WT-SRV-100", "Siemens S7 Servo Drive 48V", cat_auto.id, "EA", 25.0, 40.0, 420.0),
        ("WT-BAT-204", "AGV Lithium Iron Phosphate Pack", cat_auto.id, "EA", 18.0, 25.0, 890.0),
        ("WT-RFD-309", "UHF RFID Portal Reader Pro", cat_cold.id, "EA", 10.0, 15.0, 650.0),
        ("WT-TMP-412", "LoRaWAN Cold-Chain Probe", cat_cold.id, "BOX", 30.0, 45.0, 145.0),
        ("WT-PLT-501", "Euro EPAL Composite Pallet", cat_pack.id, "EA", 60.0, 90.0, 52.0),
        ("WT-WRP-610", "Automated Stretch Film Roll 23um", cat_pack.id, "ROL", 40.0, 50.0, 38.0),
    ]
    prods: list[Product] = []
    for sku, name, cid, unit, mn, rop, cost in products_spec:
        p = Product(
            organization_id=org.id,
            sku=sku,
            name=name,
            category_id=cid,
            unit=unit,
            min_stock=mn,
            reorder_point=rop,
            unit_cost=cost,
            barcode=f"400{sku[-3:]}9901",
        )
        db.add(p)
        prods.append(p)
    db.flush()

    bins_wh1 = db.scalars(select(Bin).where(Bin.warehouse_id == wh1.id).order_by(Bin.code)).all()
    bins_wh2 = db.scalars(select(Bin).where(Bin.warehouse_id == wh2.id).order_by(Bin.code)).all()

    # Populate diverse utilization levels (green, yellow, red, empty)
    stock_allocs = [
        (wh1.id, bins_wh1[0].id, prods[0].id, 108.0),   # critical 90%
        (wh1.id, bins_wh1[1].id, prods[1].id, 88.0),    # warning 73%
        (wh1.id, bins_wh1[3].id, prods[2].id, 42.0),    # normal 35%
        (wh1.id, bins_wh1[6].id, prods[3].id, 16.0),    # low stock vs min 30
        (wh1.id, bins_wh1[10].id, prods[4].id, 110.0),  # critical 92%
        (wh1.id, bins_wh1[14].id, prods[5].id, 55.0),   # normal
        (wh1.id, bins_wh1[18].id, prods[0].id, 30.0),
        (wh2.id, bins_wh2[0].id, prods[0].id, 45.0),
        (wh2.id, bins_wh2[2].id, prods[4].id, 72.0),
    ]
    for wh_id, bid, pid, qty in stock_allocs:
        apply_stock_movement(
            db,
            org_id=org.id,
            warehouse_id=wh_id,
            product_id=pid,
            bin_id=bid,
            movement_type="receipt",
            quantity_delta=qty,
            reference_type="demo_seed",
            reason="Demo initial stock receipt",
            user_id=user.id,
        )

    # Sample outbound activity for analytics & forecasting
    for qty in (4.0, 6.0, 5.0, 8.0):
        apply_stock_movement(
            db,
            org_id=org.id,
            warehouse_id=wh1.id,
            product_id=prods[0].id,
            bin_id=bins_wh1[0].id,
            movement_type="issue",
            quantity_delta=-qty,
            reference_type="demo_seed",
            reason="Demo fulfillment dispatch",
            user_id=user.id,
        )

    # Sample Orders
    out_order = Order(
        organization_id=org.id,
        order_number="OUT-DEMO-101",
        order_type="outbound",
        status="confirmed",
        warehouse_id=wh1.id,
        partner_name="RheinMetall Manufacturing GmbH",
        priority=1,
    )
    in_order = Order(
        organization_id=org.id,
        order_number="INB-DEMO-202",
        order_type="inbound",
        status="confirmed",
        warehouse_id=wh1.id,
        partner_name="Siemens AG Industrial Supply",
        priority=2,
    )
    db.add_all([out_order, in_order])
    db.flush()
    db.add_all(
        [
            OrderLine(organization_id=org.id, order_id=out_order.id, product_id=prods[0].id, quantity=6.0),
            OrderLine(organization_id=org.id, order_id=out_order.id, product_id=prods[2].id, quantity=4.0),
            OrderLine(organization_id=org.id, order_id=in_order.id, product_id=prods[3].id, quantity=50.0),
        ]
    )

    # ERP Sandbox Connectors (explicitly marked sandbox)
    db.add_all(
        [
            IntegrationConnection(
                organization_id=org.id,
                name="SAP S/4HANA Cloud (Sandbox)",
                connector_type="sap",
                variant="s4hana_cloud",
                mode="sandbox",
                access_mode="read_only",
                config={"variant": "s4hana_cloud", "company_code": "1000"},
                status="configured",
                health="healthy",
                target_warehouse_id=wh1.id,
            ),
            IntegrationConnection(
                organization_id=org.id,
                name="Odoo 19 JSON-2 (Sandbox)",
                connector_type="odoo",
                variant="odoo_19_plus",
                mode="sandbox",
                access_mode="read_only",
                config={"database": "demo_prod"},
                status="configured",
                health="healthy",
                target_warehouse_id=wh2.id,
            ),
        ]
    )

    # IoT Devices registered (status=never_seen until real telemetry hits /api/v1/iot/ingest)
    _, h1 = generate_api_key("iot")
    _, h2 = generate_api_key("iot")
    dev1 = Device(
        organization_id=org.id,
        device_uid="TEMP-FRA-01",
        name="Cold Zone Temperature Sensor #1",
        device_type="temperature",
        protocol="mqtt",
        warehouse_id=wh1.id,
        api_key_hash=h1,
        api_key_prefix="iot_demo_t01",
        status="never_seen",
    )
    dev2 = Device(
        organization_id=org.id,
        device_uid="FLT-FRA-01",
        name="Autonomous Reach Forklift #1",
        device_type="forklift",
        protocol="http",
        warehouse_id=wh1.id,
        api_key_hash=h2,
        api_key_prefix="iot_demo_f01",
        status="never_seen",
    )
    db.add_all([dev1, dev2])
    db.add(
        AlertRule(
            organization_id=org.id,
            name="Cold-Chain High Temp",
            device_type="temperature",
            metric="temperature_c",
            operator=">",
            threshold=8.0,
            severity="critical",
        )
    )
    db.add(
        Notification(
            organization_id=org.id,
            severity="info",
            category="system",
            title="Demo Workspace Ready",
            message="You are viewing the explicitly labeled Demo Workspace. Create a dedicated organization for live production data.",
            link="/digital-twin",
        )
    )

    db.commit()
    return {"organization_id": org.id, "demo_email": DEMO_EMAIL, "seeded": True}
