from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.warehouses.models import Aisle, Bin, Rack, Shelf, Warehouse, Zone


def generate_standard_layout(
    db: Session,
    *,
    org_id: str,
    warehouse: Warehouse,
    zone_code: str = "STR-A",
    zone_name: str = "High-Bay Storage Zone A",
    aisle_count: int = 3,
    aisle_width_m: float = 3.2,
    racks_per_aisle_side: int = 4,
    rack_length_m: float = 2.8,
    rack_depth_m: float = 1.2,
    shelf_count: int = 4,
    bins_per_shelf: int = 2,
    bin_capacity: float = 120.0,
) -> dict:
    """Create a physically consistent Zone -> Aisle -> Rack -> Shelf -> Bin hierarchy."""
    # Ensure standard operational zones (receiving, shipping, safety, storage) exist
    existing_zones = {
        z.code: z
        for z in db.scalars(select(Zone).where(Zone.warehouse_id == warehouse.id)).all()
    }
    if "RCV-01" not in existing_zones:
        db.add(
            Zone(
                organization_id=org_id,
                warehouse_id=warehouse.id,
                code="RCV-01",
                name="Receiving & Dock-In",
                zone_type="receiving",
                x=1.0,
                y=1.0,
                length_m=min(12.0, warehouse.length_m * 0.2),
                width_m=min(10.0, warehouse.width_m * 0.3),
            )
        )
    if "SHP-01" not in existing_zones:
        db.add(
            Zone(
                organization_id=org_id,
                warehouse_id=warehouse.id,
                code="SHP-01",
                name="Outbound & Shipping Staging",
                zone_type="shipping",
                x=max(1.0, warehouse.length_m - 13.0),
                y=1.0,
                length_m=min(12.0, warehouse.length_m * 0.2),
                width_m=min(10.0, warehouse.width_m * 0.3),
            )
        )
    if "SAF-01" not in existing_zones:
        db.add(
            Zone(
                organization_id=org_id,
                warehouse_id=warehouse.id,
                code="SAF-01",
                name="Safety & MHE Charging Lane",
                zone_type="safety",
                x=1.0,
                y=max(1.0, warehouse.width_m - 5.0),
                length_m=min(18.0, warehouse.length_m * 0.35),
                width_m=3.5,
            )
        )

    zone = existing_zones.get(zone_code)
    if zone is None:
        zone = Zone(
            organization_id=org_id,
            warehouse_id=warehouse.id,
            code=zone_code,
            name=zone_name,
            zone_type="storage",
            x=4.0,
            y=6.0,
            length_m=max(10.0, warehouse.length_m - 8.0),
            width_m=max(10.0, warehouse.width_m - 12.0),
        )
        db.add(zone)
        db.flush()

    created_aisles = 0
    created_racks = 0
    created_shelves = 0
    created_bins = 0

    shelf_step = min(1.8, max(1.1, (warehouse.height_m - 1.0) / max(shelf_count, 1)))
    rack_height = round(shelf_count * shelf_step, 2)
    pitch_x = aisle_width_m + rack_depth_m * 2 + 1.4
    y_start = zone.y + 1.5
    y_end = min(warehouse.width_m - 6.0, y_start + racks_per_aisle_side * (rack_length_m + 0.5) + 2.0)

    for a_idx in range(1, aisle_count + 1):
        aisle_x = zone.x + rack_depth_m + 1.5 + (a_idx - 1) * pitch_x
        if aisle_x + rack_depth_m >= warehouse.length_m - 1.0:
            break
        aisle_code = f"{zone.code}-A{a_idx:02d}"
        if db.scalar(select(Aisle).where(Aisle.warehouse_id == warehouse.id, Aisle.code == aisle_code)):
            continue
        aisle = Aisle(
            organization_id=org_id,
            warehouse_id=warehouse.id,
            zone_id=zone.id,
            code=aisle_code,
            x=round(aisle_x, 2),
            y_start=round(y_start, 2),
            y_end=round(y_end, 2),
            width_m=aisle_width_m,
        )
        db.add(aisle)
        db.flush()
        created_aisles += 1

        for side, sign in (("L", -1.0), ("R", 1.0)):
            rack_x = aisle_x + sign * (aisle_width_m / 2.0 + rack_depth_m / 2.0 + 0.15)
            for r_idx in range(1, racks_per_aisle_side + 1):
                rack_y = y_start + 1.5 + (r_idx - 1) * (rack_length_m + 0.4)
                rack_code = f"{aisle_code}-{side}{r_idx:02d}"
                rack = Rack(
                    organization_id=org_id,
                    warehouse_id=warehouse.id,
                    aisle_id=aisle.id,
                    code=rack_code,
                    side=side,
                    x=round(rack_x, 2),
                    y=round(rack_y, 2),
                    length_m=rack_length_m,
                    depth_m=rack_depth_m,
                    height_m=rack_height,
                )
                db.add(rack)
                db.flush()
                created_racks += 1

                for s_lvl in range(1, shelf_count + 1):
                    shelf_z = round((s_lvl - 1) * shelf_step + 0.15, 2)
                    shelf = Shelf(
                        organization_id=org_id,
                        warehouse_id=warehouse.id,
                        rack_id=rack.id,
                        level=s_lvl,
                        z=shelf_z,
                        max_weight_kg=1200.0,
                    )
                    db.add(shelf)
                    db.flush()
                    created_shelves += 1

                    for b_pos in range(1, bins_per_shelf + 1):
                        offset_y = ((b_pos - 0.5) / bins_per_shelf - 0.5) * rack_length_m
                        bin_code = f"{rack_code}-S{s_lvl}-B{b_pos}"
                        db.add(
                            Bin(
                                organization_id=org_id,
                                warehouse_id=warehouse.id,
                                zone_id=zone.id,
                                shelf_id=shelf.id,
                                code=bin_code,
                                position=b_pos,
                                x=round(rack_x, 2),
                                y=round(rack_y + offset_y, 2),
                                z=shelf_z,
                                max_capacity_units=bin_capacity,
                            )
                        )
                        created_bins += 1

    return {
        "aisles": created_aisles,
        "racks": created_racks,
        "shelves": created_shelves,
        "bins": created_bins,
    }


def ensure_warehouse_access(db: Session, org_id: str, warehouse_id: str, scope: list[str] | None = None) -> Warehouse:
    wh = db.scalar(select(Warehouse).where(Warehouse.id == warehouse_id, Warehouse.organization_id == org_id))
    if wh is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Warehouse not found")
    if scope is not None and warehouse_id not in scope:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Warehouse outside your assigned scope")
    return wh
