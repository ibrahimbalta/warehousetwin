import asyncio
import json
import logging
import sys
import time
import uuid
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.security import decode_token
from app.db.models import Base
from app.db.session import SessionLocal, engine
from app.modules.ai_assistant.router import router as ai_router
from app.modules.ai_intelligence.router import router as ai_intelligence_router
from app.modules.analytics.router import router as analytics_router
from app.modules.auth.router import router as auth_router
from app.modules.billing.router import router as billing_router
from app.modules.demo.seeder import DEMO_PASSWORD, seed_demo_workspace
from app.modules.digital_twin.router import router as twin_router
from app.modules.fleet_sim.router import router as fleet_sim_router
from app.modules.integrations.router import router as integrations_router
from app.modules.inventory.router import router as inventory_router
from app.modules.iot.router import router as iot_router
from app.modules.operations.router import router as operations_router
from app.modules.orders.router import router as orders_router
from app.modules.sectors.router import router as sectors_router
from app.modules.simulation.router import router as simulation_router
from app.modules.super_admin.router import router as super_admin_router
from app.modules.tenants.models import Membership
from app.modules.tenants.router import router as tenants_router
from app.modules.warehouses.router import router as warehouses_router
from app.modules.wms_v2.router import router as wms_v2_router
from app.ws.manager import ws_manager

settings = get_settings()
logger = logging.getLogger("baytwin.api")

async def _auto_sync_loop():
    """Lightweight background scheduler for enabled ERP/E-Commerce connections with schedule_minutes > 0."""
    from app.modules.integrations.models import IntegrationConnection
    from app.modules.integrations.sync_engine import run_connection_sync

    while True:
        await asyncio.sleep(60)
        try:
            with SessionLocal() as db:
                conns = db.scalars(
                    select(IntegrationConnection).where(
                        IntegrationConnection.is_enabled.is_(True),
                        IntegrationConnection.mode == "live",
                    )
                ).all()
                now = datetime.now(UTC)
                for conn in conns:
                    mins = int((conn.sync_policy or {}).get("schedule_minutes") or 0)
                    if mins <= 0:
                        continue
                    last_at = conn.last_successful_sync_at
                    if last_at is not None:
                        if last_at.tzinfo is None:
                            last_at = last_at.replace(tzinfo=UTC)
                        if now - last_at < timedelta(minutes=mins):
                            continue
                    try:
                        run_connection_sync(db, conn=conn, trigger="scheduled", sync_type="incremental")
                    except Exception as exc:
                        logger.warning("Scheduled sync failed for %s: %s", conn.id, exc)
        except Exception as exc:
            logger.warning("Auto-sync loop error: %s", exc)


def _bootstrap_platform_admin() -> None:
    """Ensure a dedicated platform Super Admin exists and demo user never holds Super Admin rights."""
    from app.core.security import hash_password
    from app.modules.tenants.models import User

    with SessionLocal() as db:
        # Guarantee public demo account NEVER has platform admin privileges
        demo_user = db.scalar(select(User).where(User.email == "demo@warehousetwin.ai"))
        if demo_user is not None and demo_user.is_platform_admin:
            demo_user.is_platform_admin = False

        admin_email = settings.SUPER_ADMIN_EMAIL.strip().lower()
        if admin_email and settings.SUPER_ADMIN_PASSWORD:
            admin = db.scalar(select(User).where(User.email == admin_email))
            if admin is None:
                admin = User(
                    email=admin_email,
                    full_name="BayTwin Platform Admin",
                    password_hash=hash_password(settings.SUPER_ADMIN_PASSWORD),
                    locale="tr",
                    is_active=True,
                    is_platform_admin=True,
                )
                db.add(admin)
            elif not admin.is_platform_admin:
                admin.is_platform_admin = True
        db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.validate_production_secrets()
    Base.metadata.create_all(bind=engine)
    _bootstrap_platform_admin()
    task = None
    if "pytest" not in sys.modules:
        task = asyncio.create_task(_auto_sync_loop())
    try:
        yield
    finally:
        if task:
            task.cancel()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Enterprise AI-Powered Warehouse Digital Twin & Intelligence Platform",
    openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
    docs_url="/docs",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Sliding-window IP rate limiter
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    if settings.ENVIRONMENT != "test":
        fwd = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        client_ip = fwd or (request.client.host if request.client else "unknown")
        now = time.time()
        bucket = _rate_buckets[client_ip]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= settings.RATE_LIMIT_PER_MINUTE:
            return JSONResponse({"detail": "Rate limit exceeded"}, status_code=429)
        bucket.append(now)

    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    started = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - started) * 1000.0, 2)
    response.headers["X-Request-Id"] = request_id
    response.headers["X-Process-Time-Ms"] = str(duration_ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith(f"{settings.API_V1_PREFIX}/auth"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
    if response.status_code >= 500 or duration_ms >= 1000.0:
        logger.warning(
            json.dumps(
                {
                    "event": "http_request_alert",
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
    return response


@app.get("/health")
def health():
    return {"status": "ok", "service": settings.APP_NAME, "version": settings.APP_VERSION}


@app.get("/ready")
def ready():
    started = time.perf_counter()
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        db_latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return {
            "status": "ready",
            "service": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "environment": settings.ENVIRONMENT,
            "database": "connected",
            "db_latency_ms": db_latency_ms,
        }
    except Exception as exc:
        logger.error(json.dumps({"event": "readiness_check_failed", "error": str(exc)[:200]}))
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "not_ready", "database": "unreachable"},
        )
    finally:
        db.close()


@app.post(f"{settings.API_V1_PREFIX}/demo/seed")
def trigger_demo_seed():
    if settings.ENVIRONMENT.lower() == "production" and not settings.ALLOW_PUBLIC_DEMO:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Demo seeding is disabled in production")
    db = SessionLocal()
    try:
        res = seed_demo_workspace(db)
        return {
            **res,
            "email": res["demo_email"],
            "password": DEMO_PASSWORD,
            "demo_password": DEMO_PASSWORD,
            "label": "DEMO WORKSPACE",
        }
    finally:
        db.close()


@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket, token: str, org_id: str):
    try:
        claims = decode_token(token)
        user_id = claims.get("sub")
        if not user_id or claims.get("type") != "access":
            await websocket.close(code=1008)
            return
    except jwt.PyJWTError:
        await websocket.close(code=1008)
        return

    db = SessionLocal()
    try:
        membership = db.scalar(
            select(Membership).where(
                Membership.user_id == user_id,
                Membership.organization_id == org_id,
                Membership.is_active.is_(True),
            )
        )
        if membership is None:
            await websocket.close(code=1008)
            return
    finally:
        db.close()

    await ws_manager.connect(org_id, websocket)
    try:
        while True:
            _ = await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(org_id, websocket)


for r in (
    auth_router,
    tenants_router,
    warehouses_router,
    inventory_router,
    orders_router,
    twin_router,
    fleet_sim_router,
    integrations_router,
    ai_router,
    ai_intelligence_router,
    simulation_router,
    analytics_router,
    iot_router,
    billing_router,
    wms_v2_router,
    operations_router,
    sectors_router,
    super_admin_router,
):
    app.include_router(r, prefix=settings.API_V1_PREFIX)
