"""Deterministic Fleet / AMR Simulation Engine with Explainable Fleet Manager & Scenario Injection.

Inspired architecturally by WareTwin (MIT). Runs completely isolated from live operational
inventory — all outputs are explicitly tagged `is_simulated=True`.
"""

from __future__ import annotations

import heapq
import math
import random
from dataclasses import dataclass, field
from typing import Any

from app.core.security import utc_now


@dataclass
class SimRobot:
    id: str
    name: str
    x: float
    y: float
    battery_pct: float = 95.0
    state: str = "idle"  # idle | picking | transporting | charging | faulted
    assigned_task: str | None = None
    path: list[list[float]] = field(default_factory=list)
    completed_tasks: int = 0
    health_score: float = 1.0


@dataclass
class FleetSimulationState:
    warehouse_id: str
    length_m: float
    width_m: float
    seed: int = 42
    tick: int = 0
    robots: list[SimRobot] = field(default_factory=list)
    injected_scenarios: list[dict[str, Any]] = field(default_factory=list)
    blocked_zones: list[dict[str, float]] = field(default_factory=list)
    last_assignments: list[dict[str, Any]] = field(default_factory=list)
    congestion_heatmap: dict[str, int] = field(default_factory=dict)


# In-memory tenant-scoped simulation instances: key = (org_id, warehouse_id)
_SIMS: dict[tuple[str, str], FleetSimulationState] = {}


def _grid_astar(
    start: tuple[int, int],
    goal: tuple[int, int],
    max_x: int,
    max_y: int,
    blocked: set[tuple[int, int]],
) -> list[list[float]]:
    """Fast 8-direction A* on 2m grid cells."""
    open_heap: list[tuple[float, tuple[int, int]]] = [(0.0, start)]
    came_from: dict[tuple[int, int], tuple[int, int]] = {}
    g_score: dict[tuple[int, int], float] = {start: 0.0}

    dirs = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    steps = 0
    while open_heap and steps < 600:
        steps += 1
        _, current = heapq.heappop(open_heap)
        if current == goal:
            pts = [[float(current[0] * 2), float(current[1] * 2)]]
            while current in came_from:
                current = came_from[current]
                pts.append([float(current[0] * 2), float(current[1] * 2)])
            pts.reverse()
            return pts
        for dx, dy in dirs:
            nx, ny = current[0] + dx, current[1] + dy
            if nx < 0 or ny < 0 or nx > max_x or ny > max_y:
                continue
            nxt = (nx, ny)
            if nxt in blocked and nxt != goal:
                continue
            step_cost = 1.414 if dx != 0 and dy != 0 else 1.0
            cand = g_score[current] + step_cost
            if cand < g_score.get(nxt, 1e9):
                came_from[nxt] = current
                g_score[nxt] = cand
                h = math.hypot(goal[0] - nx, goal[1] - ny)
                heapq.heappush(open_heap, (cand + h, nxt))
    return [[float(start[0] * 2), float(start[1] * 2)], [float(goal[0] * 2), float(goal[1] * 2)]]


def get_or_create_sim(org_id: str, warehouse_id: str, length_m: float, width_m: float, robot_count: int = 8, seed: int = 42) -> FleetSimulationState:
    key = (org_id, warehouse_id)
    if key in _SIMS:
        return _SIMS[key]

    rng = random.Random(seed)
    robots = [
        SimRobot(
            id=f"AMR-{i + 1:02d}",
            name=f"Autonomous Mobile Robot #{i + 1:02d}",
            x=round(2.0 + (i % 4) * max(3.0, (length_m - 6.0) / 4.0), 1),
            y=round(2.5 + (i // 4) * max(3.0, (width_m - 6.0) / 3.0), 1),
            battery_pct=round(rng.uniform(72.0, 99.0), 1),
            state="idle",
        )
        for i in range(max(2, min(robot_count, 24)))
    ]
    sim = FleetSimulationState(warehouse_id=warehouse_id, length_m=length_m, width_m=width_m, seed=seed, robots=robots)
    _SIMS[key] = sim
    return sim


def reset_sim(org_id: str, warehouse_id: str, length_m: float, width_m: float, robot_count: int = 8, seed: int = 42) -> FleetSimulationState:
    _SIMS.pop((org_id, warehouse_id), None)
    return get_or_create_sim(org_id, warehouse_id, length_m, width_m, robot_count=robot_count, seed=seed)


def assign_task_explainable(sim: FleetSimulationState, target_x: float, target_y: float, task_label: str) -> dict[str, Any]:
    """Explainable Fleet Manager: scores every candidate robot and explains winner vs rejected."""
    candidates: list[dict[str, Any]] = []
    for r in sim.robots:
        if r.state == "faulted":
            candidates.append({"robot_id": r.id, "eligible": False, "score": -1.0, "reason": "Excluded: robot is currently faulted"})
            continue
        if r.battery_pct < 20.0:
            candidates.append({"robot_id": r.id, "eligible": False, "score": -1.0, "reason": f"Excluded: battery {r.battery_pct:.1f}% below 20% threshold"})
            continue

        dist = math.hypot(target_x - r.x, target_y - r.y)
        dist_score = max(0.0, 100.0 - dist * 1.5)
        battery_score = r.battery_pct * 0.4
        workload_penalty = 20.0 if r.state != "idle" else 0.0
        total = round(dist_score + battery_score + r.health_score * 15.0 - workload_penalty, 2)
        candidates.append(
            {
                "robot_id": r.id,
                "eligible": True,
                "score": total,
                "distance_m": round(dist, 1),
                "battery_pct": r.battery_pct,
                "state": r.state,
                "reason": f"Score {total}: distance {dist:.1f}m, battery {r.battery_pct:.0f}%, state={r.state}",
            }
        )

    eligible = sorted([c for c in candidates if c["eligible"]], key=lambda x: x["score"], reverse=True)
    if not eligible:
        return {"assigned": False, "task": task_label, "winner": None, "candidates": candidates}

    winner_info = eligible[0]
    winner = next(r for r in sim.robots if r.id == winner_info["robot_id"])

    blocked_cells: set[tuple[int, int]] = set()
    for bz in sim.blocked_zones:
        for gx in range(int(bz["x1"] // 2), int(bz["x2"] // 2) + 1):
            for gy in range(int(bz["y1"] // 2), int(bz["y2"] // 2) + 1):
                blocked_cells.add((gx, gy))

    winner.path = _grid_astar(
        (int(winner.x // 2), int(winner.y // 2)),
        (int(target_x // 2), int(target_y // 2)),
        max(1, int(sim.length_m // 2)),
        max(1, int(sim.width_m // 2)),
        blocked_cells,
    )
    winner.state = "picking"
    winner.assigned_task = task_label

    record = {
        "assigned": True,
        "tick": sim.tick,
        "task": task_label,
        "target": [round(target_x, 1), round(target_y, 1)],
        "winner": winner_info,
        "rejected_candidates": [c for c in candidates if c["robot_id"] != winner.id][:5],
    }
    sim.last_assignments = ([record] + sim.last_assignments)[:10]
    return record


def step_simulation(sim: FleetSimulationState, ticks: int = 5) -> dict[str, Any]:
    """Advance deterministic simulation by N ticks (1 tick = 100ms logical step)."""
    rng = random.Random(sim.seed + sim.tick)
    for _ in range(max(1, min(ticks, 50))):
        sim.tick += 1
        for r in sim.robots:
            if r.state == "faulted":
                continue
            if r.state == "charging":
                r.battery_pct = min(100.0, round(r.battery_pct + 2.5, 1))
                if r.battery_pct >= 85.0:
                    r.state = "idle"
                continue
            if r.path:
                nxt = r.path.pop(0)
                r.x, r.y = nxt[0], nxt[1]
                r.battery_pct = max(5.0, round(r.battery_pct - 0.35, 1))
                cell_key = f"{int(r.x // 4)}_{int(r.y // 4)}"
                sim.congestion_heatmap[cell_key] = sim.congestion_heatmap.get(cell_key, 0) + 1
                if not r.path:
                    r.completed_tasks += 1
                    r.assigned_task = None
                    r.state = "charging" if r.battery_pct < 25.0 else "idle"
            elif r.state == "idle" and rng.random() < 0.35:
                tx = round(rng.uniform(4.0, max(6.0, sim.length_m - 4.0)), 1)
                ty = round(rng.uniform(4.0, max(6.0, sim.width_m - 4.0)), 1)
                assign_task_explainable(sim, tx, ty, f"Pick-Task-T{sim.tick}")

    return serialize_sim(sim)


def inject_scenario(sim: FleetSimulationState, scenario_type: str) -> dict[str, Any]:
    """Reversible one-click operational failure / event injection."""
    if scenario_type == "robot_fault":
        target = next((r for r in sim.robots if r.state != "faulted"), None)
        if target:
            target.state = "faulted"
            target.health_score = 0.0
            target.path = []
            sim.injected_scenarios.append({"type": "robot_fault", "target": target.id, "tick": sim.tick})
    elif scenario_type == "aisle_blockage":
        cx, cy = sim.length_m / 2.0, sim.width_m / 2.0
        sim.blocked_zones.append({"x1": cx - 3.0, "y1": cy - 3.0, "x2": cx + 3.0, "y2": cy + 3.0})
        sim.injected_scenarios.append({"type": "aisle_blockage", "target": "central-aisle", "tick": sim.tick})
    elif scenario_type == "demand_burst":
        rng = random.Random(sim.seed + sim.tick + 99)
        for i in range(4):
            assign_task_explainable(
                sim,
                round(rng.uniform(4.0, max(6.0, sim.length_m - 4.0)), 1),
                round(rng.uniform(4.0, max(6.0, sim.width_m - 4.0)), 1),
                f"Burst-Order-{sim.tick}-{i + 1}",
            )
        sim.injected_scenarios.append({"type": "demand_burst", "target": "4-urgent-tasks", "tick": sim.tick})
    elif scenario_type == "clear_all":
        for r in sim.robots:
            if r.state == "faulted":
                r.state = "idle"
                r.health_score = 1.0
        sim.blocked_zones.clear()
        sim.injected_scenarios.clear()
    return serialize_sim(sim)


def serialize_sim(sim: FleetSimulationState) -> dict[str, Any]:
    active = sum(1 for r in sim.robots if r.state in ("picking", "transporting"))
    faulted = sum(1 for r in sim.robots if r.state == "faulted")
    total_done = sum(r.completed_tasks for r in sim.robots)
    return {
        "warehouse_id": sim.warehouse_id,
        "is_simulated": True,
        "label": "SIMULATED FLEET — DETERMINISTIC TICK ENGINE",
        "seed": sim.seed,
        "tick": sim.tick,
        "timestamp": utc_now().isoformat(),
        "kpis": {
            "total_robots": len(sim.robots),
            "active_robots": active,
            "faulted_robots": faulted,
            "completed_tasks": total_done,
            "avg_battery_pct": round(sum(r.battery_pct for r in sim.robots) / max(len(sim.robots), 1), 1),
        },
        "robots": [
            {
                "id": r.id,
                "name": r.name,
                "x": r.x,
                "y": r.y,
                "battery_pct": r.battery_pct,
                "state": r.state,
                "assigned_task": r.assigned_task,
                "path": r.path[:12],
                "completed_tasks": r.completed_tasks,
            }
            for r in sim.robots
        ],
        "blocked_zones": sim.blocked_zones,
        "injected_scenarios": sim.injected_scenarios,
        "last_assignments": sim.last_assignments[:5],
        "congestion_heatmap": sim.congestion_heatmap,
    }
