"""Aisle-aware warehouse picking route optimization using Google OR-Tools."""

from dataclasses import dataclass

from ortools.constraint_solver import pywrapcp, routing_enums_pb2
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.orders.models import Order, PickList
from app.modules.warehouses.models import Aisle, Bin, Rack, Shelf, Warehouse, Zone


@dataclass
class Waypoint:
    label: str
    x: float
    y: float
    z: float
    aisle_x: float
    y_start: float
    y_end: float
    bin_id: str | None = None
    sku: str | None = None
    quantity: float = 0.0


def _aisle_shortest_path(a: Waypoint, b: Waypoint, cross_y_low: float, cross_y_high: float) -> tuple[float, list[list[float]]]:
    """Compute physical aisle-constrained shortest path between two waypoints.

    Pickers cannot walk through racks: if two points are on different aisles (different aisle_x),
    they must exit to either the bottom cross-aisle (cross_y_low) or top cross-aisle (cross_y_high).
    """
    if abs(a.aisle_x - b.aisle_x) < 0.25:
        dist = abs(a.x - a.aisle_x) + abs(a.y - b.y) + abs(b.x - b.aisle_x)
        pts = [[a.x, a.y, 0.3], [a.aisle_x, a.y, 0.3], [b.aisle_x, b.y, 0.3], [b.x, b.y, 0.3]]
        return dist, pts

    # Option 1: via bottom cross-aisle
    d_low = abs(a.x - a.aisle_x) + abs(a.y - cross_y_low) + abs(a.aisle_x - b.aisle_x) + abs(b.y - cross_y_low) + abs(b.x - b.aisle_x)
    # Option 2: via top cross-aisle
    d_high = abs(a.x - a.aisle_x) + abs(cross_y_high - a.y) + abs(a.aisle_x - b.aisle_x) + abs(cross_y_high - b.y) + abs(b.x - b.aisle_x)

    if d_low <= d_high:
        pts = [
            [a.x, a.y, 0.3],
            [a.aisle_x, a.y, 0.3],
            [a.aisle_x, cross_y_low, 0.3],
            [b.aisle_x, cross_y_low, 0.3],
            [b.aisle_x, b.y, 0.3],
            [b.x, b.y, 0.3],
        ]
        return d_low, pts

    pts = [
        [a.x, a.y, 0.3],
        [a.aisle_x, a.y, 0.3],
        [a.aisle_x, cross_y_high, 0.3],
        [b.aisle_x, cross_y_high, 0.3],
        [b.aisle_x, b.y, 0.3],
        [b.x, b.y, 0.3],
    ]
    return d_high, pts


def optimize_warehouse_route(
    db: Session,
    *,
    org_id: str,
    warehouse: Warehouse,
    bin_stops: list[dict],
    order_ids: list[str] | None = None,
    persist: bool = True,
) -> dict:
    """Solve TSP over physical warehouse aisles using Google OR-Tools."""
    aisles = db.scalars(select(Aisle).where(Aisle.warehouse_id == warehouse.id)).all()
    racks = {r.id: r for r in db.scalars(select(Rack).where(Rack.warehouse_id == warehouse.id)).all()}
    shelves = {s.id: s for s in db.scalars(select(Shelf).where(Shelf.warehouse_id == warehouse.id)).all()}
    aisle_map = {a.id: a for a in aisles}
    shipping_zone = db.scalar(
        select(Zone).where(Zone.warehouse_id == warehouse.id, Zone.zone_type == "shipping")
    )

    cross_y_low = min((a.y_start for a in aisles), default=4.5) - 1.0
    cross_y_high = max((a.y_end for a in aisles), default=warehouse.width_m - 4.0) + 1.0

    depot_x = (shipping_zone.x + shipping_zone.length_m / 2) if shipping_zone else max(2.0, warehouse.length_m - 6.0)
    depot_y = (shipping_zone.y + shipping_zone.width_m / 2) if shipping_zone else 3.0
    depot = Waypoint(
        label="SHIPPING-STAGING",
        x=round(depot_x, 2),
        y=round(depot_y, 2),
        z=0.3,
        aisle_x=round(depot_x, 2),
        y_start=cross_y_low,
        y_end=cross_y_high,
    )

    waypoints: list[Waypoint] = [depot]
    for item in bin_stops:
        b = db.scalar(select(Bin).where(Bin.id == item["bin_id"], Bin.warehouse_id == warehouse.id))
        if not b:
            continue
        shelf = shelves.get(b.shelf_id) if b.shelf_id else None
        rack = racks.get(shelf.rack_id) if shelf else None
        aisle = aisle_map.get(rack.aisle_id) if rack else None
        ax = aisle.x if aisle else b.x
        waypoints.append(
            Waypoint(
                label=b.code,
                x=b.x,
                y=b.y,
                z=b.z,
                aisle_x=ax,
                y_start=aisle.y_start if aisle else cross_y_low,
                y_end=aisle.y_end if aisle else cross_y_high,
                bin_id=b.id,
                sku=item.get("sku"),
                quantity=float(item.get("quantity", 0)),
            )
        )

    if len(waypoints) <= 1:
        return {
            "warehouse_id": warehouse.id,
            "algorithm": "ortools",
            "stops": [],
            "path": [[depot.x, depot.y, 0.3]],
            "total_distance_m": 0.0,
            "naive_distance_m": 0.0,
            "distance_saved_pct": 0.0,
        }

    n = len(waypoints)
    dist_matrix: list[list[int]] = [[0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i != j:
                d, _ = _aisle_shortest_path(waypoints[i], waypoints[j], cross_y_low, cross_y_high)
                dist_matrix[i][j] = int(round(d * 100))  # centimetres for integer OR-Tools cost

    # Naive sequential distance (unoptimized order)
    naive_cm = sum(dist_matrix[i][i + 1] for i in range(n - 1)) + dist_matrix[n - 1][0]

    manager = pywrapcp.RoutingIndexManager(n, 1, 0)
    routing = pywrapcp.RoutingModel(manager)

    def distance_callback(from_index: int, to_index: int) -> int:
        return dist_matrix[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]

    transit_cb = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_cb)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.FromMilliseconds(250)

    solution = routing.SolveWithParameters(search_params)

    order_indices: list[int] = []
    if solution:
        idx = routing.Start(0)
        while not routing.IsEnd(idx):
            order_indices.append(manager.IndexToNode(idx))
            idx = solution.Value(routing.NextVar(idx))
        order_indices.append(0)
    else:
        order_indices = list(range(n)) + [0]

    full_path: list[list[float]] = []
    ordered_stops: list[dict] = []
    total_m = 0.0
    for step_idx in range(len(order_indices) - 1):
        u = waypoints[order_indices[step_idx]]
        v = waypoints[order_indices[step_idx + 1]]
        seg_d, seg_pts = _aisle_shortest_path(u, v, cross_y_low, cross_y_high)
        total_m += seg_d
        if not full_path:
            full_path.extend(seg_pts)
        else:
            full_path.extend(seg_pts[1:])
        if v.bin_id is not None:
            ordered_stops.append(
                {
                    "sequence": len(ordered_stops) + 1,
                    "bin_id": v.bin_id,
                    "bin_code": v.label,
                    "sku": v.sku,
                    "quantity": v.quantity,
                    "x": v.x,
                    "y": v.y,
                    "z": v.z,
                }
            )

    naive_m = round(naive_cm / 100.0, 2)
    total_m = round(total_m, 2)
    saved_pct = round(((naive_m - total_m) / naive_m * 100.0) if naive_m > 0 else 0.0, 1)

    pick_list_id = None
    if persist and ordered_stops:
        pl = PickList(
            organization_id=org_id,
            warehouse_id=warehouse.id,
            order_ids=order_ids or [],
            stops=ordered_stops,
            path=full_path,
            total_distance_m=total_m,
            naive_distance_m=naive_m,
            algorithm="ortools-gls-aisle",
        )
        db.add(pl)
        db.commit()
        pick_list_id = pl.id

    return {
        "pick_list_id": pick_list_id,
        "warehouse_id": warehouse.id,
        "algorithm": "ortools-gls-aisle",
        "stops": ordered_stops,
        "path": full_path,
        "total_distance_m": total_m,
        "naive_distance_m": naive_m,
        "distance_saved_pct": max(0.0, saved_pct),
        "estimated_time_min": round(total_m / 45.0 + len(ordered_stops) * 0.4, 1),
    }


def optimize_orders_batch(db: Session, *, org_id: str, warehouse: Warehouse, order_ids: list[str]) -> dict:
    orders = db.scalars(
        select(Order).where(Order.organization_id == org_id, Order.warehouse_id == warehouse.id, Order.id.in_(order_ids))
    ).all()
    stops: list[dict] = []
    for o in orders:
        for ol in o.lines:
            for alloc in ol.allocations or []:
                stops.append({"bin_id": alloc["bin_id"], "sku": ol.product_id, "quantity": alloc["quantity"]})
    return optimize_warehouse_route(db, org_id=org_id, warehouse=warehouse, bin_stops=stops, order_ids=order_ids, persist=True)
