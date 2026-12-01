"""BayTwin Pro — Dynamic AI Reslotting & Co-Ordered SKU Affinity Engine.

Computes risk-free, grounded reslotting plans from live database state:
1. ABC Velocity scoring from actual 30d outbound movements + on-hand balances.
2. Market-Basket Co-Order Affinity pairs from actual OrderLine co-occurrences.
3. Spatial travel distance to staging/dispatch dock (0, 0) + ergonomic shelf height (z).
4. Concrete source_bin -> target_bin relocation moves with transparent ROI math
   (walking speed = 1.2 m/s, fully-loaded labor rate = $28/hr, round-trip factor = 2x).
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.modules.inventory.models import InventoryBalance, InventoryMovement, Product
from app.modules.orders.models import Order, OrderLine
from app.modules.warehouses.models import Bin, Warehouse

WALKING_SPEED_MPS = 1.2
LABOR_RATE_USD_HR = 28.0
RELOCATION_MINUTES_PER_MOVE = 6.0


def _travel_dist(x: float, y: float, z: float) -> float:
    """Manhattan aisle travel from staging dock (0, 0) + ergonomic height penalty."""
    return round(abs(x) + abs(y) + (z * 0.8), 2)


def compute_dynamic_slotting_plan(
    db: Session,
    org_id: str,
    warehouse_id: str | None = None,
    lookback_days: int = 30,
) -> dict:
    wh_stmt = select(Warehouse).where(Warehouse.organization_id == org_id, Warehouse.is_active.is_(True))
    if warehouse_id:
        wh_stmt = wh_stmt.where(Warehouse.id == warehouse_id)
    wh = db.scalar(wh_stmt.order_by(Warehouse.created_at.asc()))
    if not wh:
        return {
            "warehouse_id": None,
            "warehouse_name": None,
            "analyzed_at": utc_now().isoformat(),
            "has_data": False,
            "assumptions": {
                "walking_speed_mps": WALKING_SPEED_MPS,
                "labor_rate_usd_hr": LABOR_RATE_USD_HR,
                "relocation_minutes_per_move": RELOCATION_MINUTES_PER_MOVE,
            },
            "summary": {
                "recommended_moves": 0,
                "monthly_distance_saved_m": 0.0,
                "monthly_hours_saved": 0.0,
                "monthly_savings_usd": 0.0,
                "relocation_effort_min": 0.0,
                "payback_days": None,
            },
            "co_order_affinities": [],
            "moves": [],
        }

    since = utc_now() - timedelta(days=lookback_days)

    # 1. Compute outbound velocity per product in this warehouse
    vel_rows = db.execute(
        select(InventoryMovement.product_id, func.coalesce(func.sum(func.abs(InventoryMovement.quantity_delta)), 0.0))
        .where(
            InventoryMovement.organization_id == org_id,
            InventoryMovement.warehouse_id == wh.id,
            InventoryMovement.quantity_delta < 0,
            InventoryMovement.created_at >= since,
        )
        .group_by(InventoryMovement.product_id)
    ).all()
    velocity_by_prod: dict[str, float] = {pid: float(qty) for pid, qty in vel_rows}

    # 2. Compute Market-Basket Co-Order Affinity pairs from real OrderLines
    order_lines = db.execute(
        select(OrderLine.order_id, OrderLine.product_id, Product.sku, Product.name)
        .join(Order, Order.id == OrderLine.order_id)
        .join(Product, Product.id == OrderLine.product_id)
        .where(Order.organization_id == org_id, Order.warehouse_id == wh.id)
    ).all()

    by_order: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
    sku_meta: dict[str, tuple[str, str]] = {}
    for oid, pid, sku, pname in order_lines:
        by_order[oid].append((pid, sku, pname))
        sku_meta[pid] = (sku, pname)

    pair_counts: Counter[tuple[str, str]] = Counter()
    for items in by_order.values():
        unique_pids = sorted({p[0] for p in items})
        for i in range(len(unique_pids)):
            for j in range(i + 1, len(unique_pids)):
                pair_counts[(unique_pids[i], unique_pids[j])] += 1

    co_order_affinities = [
        {
            "sku_a": sku_meta[pa][0],
            "name_a": sku_meta[pa][1],
            "sku_b": sku_meta[pb][0],
            "name_b": sku_meta[pb][1],
            "co_orders": cnt,
        }
        for (pa, pb), cnt in pair_counts.most_common(6)
    ]

    # 3. Load all active bins and current balances in this warehouse
    bins = db.scalars(
        select(Bin).where(Bin.organization_id == org_id, Bin.warehouse_id == wh.id, Bin.is_active.is_(True))
    ).all()
    bin_by_id = {b.id: b for b in bins}

    balances = db.execute(
        select(InventoryBalance, Product)
        .join(Product, Product.id == InventoryBalance.product_id)
        .where(
            InventoryBalance.organization_id == org_id,
            InventoryBalance.warehouse_id == wh.id,
            InventoryBalance.quantity_on_hand > 0,
        )
    ).all()

    used_by_bin: dict[str, float] = defaultdict(float)
    for bal, _prod in balances:
        used_by_bin[bal.bin_id] += float(bal.quantity_on_hand)

    # Sort all active bins by proximity to staging dock (golden zone first)
    golden_bins = sorted(bins, key=lambda b: _travel_dist(b.x, b.y, b.z))

    # Rank stocked balances by velocity + on_hand priority
    ranked_balances = sorted(
        balances,
        key=lambda bp: (
            velocity_by_prod.get(bp[1].id, 0.0),
            float(bp[0].quantity_on_hand),
        ),
        reverse=True,
    )

    total_skus = max(1, len(ranked_balances))
    claimed_free: dict[str, float] = {b.id: max(0.0, float(b.max_capacity_units) - used_by_bin.get(b.id, 0.0)) for b in bins}

    moves: list[dict] = []
    for idx, (bal, prod) in enumerate(ranked_balances):
        src_bin = bin_by_id.get(bal.bin_id)
        if not src_bin:
            continue
        avail = max(0.0, float(bal.quantity_on_hand) - float(bal.quantity_reserved))
        if avail <= 0:
            continue

        src_dist = _travel_dist(src_bin.x, src_bin.y, src_bin.z)
        abc_class = "A" if idx < max(1, int(total_skus * 0.25)) else ("B" if idx < max(2, int(total_skus * 0.6)) else "C")

        # Find closest golden-zone bin with enough free capacity that saves >= 4.0 m per pick
        best_target: Bin | None = None
        best_saving = 0.0
        for cand in golden_bins:
            if cand.id == src_bin.id:
                continue
            if claimed_free.get(cand.id, 0.0) < avail:
                continue
            cand_dist = _travel_dist(cand.x, cand.y, cand.z)
            saving = round(src_dist - cand_dist, 2)
            if saving >= 4.0:
                best_target = cand
                best_saving = saving
                break

        if not best_target:
            continue

        claimed_free[best_target.id] -= avail
        monthly_picks = max(4.0, round(velocity_by_prod.get(prod.id, 0.0) / max(1.0, avail * 0.2), 1))
        # Round-trip (2x) distance saved per month
        monthly_dist_saved = round(best_saving * 2.0 * monthly_picks, 1)
        monthly_hours = round((monthly_dist_saved / WALKING_SPEED_MPS) / 3600.0, 2)
        monthly_usd = round(monthly_hours * LABOR_RATE_USD_HR, 2)

        moves.append(
            {
                "product_id": prod.id,
                "sku": prod.sku,
                "product_name": prod.name,
                "abc_class": abc_class,
                "quantity": round(avail, 2),
                "from_bin_id": src_bin.id,
                "from_bin_code": src_bin.code,
                "from_distance_m": src_dist,
                "to_bin_id": best_target.id,
                "to_bin_code": best_target.code,
                "to_distance_m": _travel_dist(best_target.x, best_target.y, best_target.z),
                "distance_saved_m": best_saving,
                "estimated_monthly_picks": monthly_picks,
                "monthly_distance_saved_m": monthly_dist_saved,
                "monthly_savings_usd": monthly_usd,
                "reason": (
                    f"Class {abc_class} SKU stored {src_dist}m from dock; relocating to golden-zone bin "
                    f"{best_target.code} saves {best_saving}m/pick."
                ),
            }
        )
        if len(moves) >= 12:
            break

    total_dist_m = round(sum(m["monthly_distance_saved_m"] for m in moves), 1)
    total_hours = round((total_dist_m / WALKING_SPEED_MPS) / 3600.0, 2)
    total_usd = round(total_hours * LABOR_RATE_USD_HR, 2)
    reloc_min = round(len(moves) * RELOCATION_MINUTES_PER_MOVE, 1)
    reloc_cost = (reloc_min / 60.0) * LABOR_RATE_USD_HR
    payback_days = round((reloc_cost / (total_usd / 30.0)), 1) if total_usd > 0 else None

    return {
        "warehouse_id": wh.id,
        "warehouse_name": wh.name,
        "analyzed_at": utc_now().isoformat(),
        "has_data": len(balances) > 0,
        "assumptions": {
            "walking_speed_mps": WALKING_SPEED_MPS,
            "labor_rate_usd_hr": LABOR_RATE_USD_HR,
            "relocation_minutes_per_move": RELOCATION_MINUTES_PER_MOVE,
        },
        "summary": {
            "recommended_moves": len(moves),
            "monthly_distance_saved_m": total_dist_m,
            "monthly_hours_saved": total_hours,
            "monthly_savings_usd": total_usd,
            "relocation_effort_min": reloc_min,
            "payback_days": payback_days,
        },
        "co_order_affinities": co_order_affinities,
        "moves": moves,
    }
