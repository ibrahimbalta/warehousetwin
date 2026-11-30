import asyncio
from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class ConnectionManager:
    """Tenant-isolated WebSocket hub for real-time inventory, IoT, and sync events."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, org_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[org_id].add(websocket)

    def disconnect(self, org_id: str, websocket: WebSocket) -> None:
        self._connections[org_id].discard(websocket)
        if not self._connections[org_id]:
            self._connections.pop(org_id, None)

    async def broadcast(self, org_id: str, event: str, payload: dict[str, Any]) -> None:
        sockets = list(self._connections.get(org_id, ()))
        if not sockets:
            return
        message = {"event": event, "payload": payload}
        stale: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(org_id, ws)

    def emit_sync(self, org_id: str, event: str, payload: dict[str, Any]) -> None:
        """Fire-and-forget emit usable from synchronous FastAPI routes."""
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.broadcast(org_id, event, payload))
        except RuntimeError:
            pass


ws_manager = ConnectionManager()
