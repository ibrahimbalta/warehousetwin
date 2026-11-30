from datetime import datetime

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, require
from app.core.security import generate_api_key, hash_api_key, utc_now
from app.db.session import get_db
from app.modules.integrations.models import AlertEvent, AlertRule, Device, TelemetryReading
from app.modules.tenants.models import Notification
from app.ws.manager import ws_manager

router = APIRouter(prefix="/iot", tags=["IoT & Devices"])


class DeviceRegisterRequest(BaseModel):
    device_uid: str = Field(min_length=2, max_length=120)
    name: str = Field(min_length=2, max_length=200)
    device_type: str = Field(pattern="^(rfid|scanner|temperature|humidity|weight|forklift)$")
    protocol: str = Field(default="http", pattern="^(http|mqtt)$")
    warehouse_id: str | None = None
    zone_id: str | None = None


class TelemetryIngestRequest(BaseModel):
    metric: str = Field(min_length=1, max_length=40)
    value: float | None = None
    payload: dict | None = None
    recorded_at: datetime | None = None


class AlertRuleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    device_id: str | None = None
    device_type: str | None = None
    metric: str = Field(min_length=1, max_length=40)
    operator: str = Field(pattern="^(>|<|>=|<=|==)$")
    threshold: float
    severity: str = Field(default="warning", pattern="^(info|warning|critical)$")


def _matches_rule(op: str, val: float, threshold: float) -> bool:
    if op == ">":
        return val > threshold
    if op == "<":
        return val < threshold
    if op == ">=":
        return val >= threshold
    if op == "<=":
        return val <= threshold
    return val == threshold


@router.get("/devices")
def list_devices(warehouse_id: str | None = None, ctx: TenantContext = Depends(require("iot:read")), db: Session = Depends(get_db)):
    stmt = select(Device).where(Device.organization_id == ctx.org_id)
    if warehouse_id:
        stmt = stmt.where(Device.warehouse_id == warehouse_id)
    rows = db.scalars(stmt.order_by(Device.created_at.desc())).all()
    return [
        {
            "id": d.id,
            "device_uid": d.device_uid,
            "name": d.name,
            "device_type": d.device_type,
            "protocol": d.protocol,
            "warehouse_id": d.warehouse_id,
            "zone_id": d.zone_id,
            "api_key_prefix": d.api_key_prefix,
            "status": d.status,
            "telemetry_connected": d.last_seen_at is not None,
            "last_seen_at": d.last_seen_at,
            "last_values": d.last_values,
        }
        for d in rows
    ]


@router.post("/devices", status_code=status.HTTP_201_CREATED)
def register_device(payload: DeviceRegisterRequest, ctx: TenantContext = Depends(require("iot:write")), db: Session = Depends(get_db)):
    uid = payload.device_uid.strip().upper()
    if db.scalar(select(Device).where(Device.organization_id == ctx.org_id, Device.device_uid == uid)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Device {uid} already registered")
    raw_key, key_hash = generate_api_key("iot")
    dev = Device(
        organization_id=ctx.org_id,
        device_uid=uid,
        name=payload.name,
        device_type=payload.device_type,
        protocol=payload.protocol,
        warehouse_id=payload.warehouse_id,
        zone_id=payload.zone_id,
        api_key_hash=key_hash,
        api_key_prefix=raw_key[:12],
        status="never_seen",
    )
    db.add(dev)
    db.commit()
    return {
        "id": dev.id,
        "device_uid": dev.device_uid,
        "name": dev.name,
        "device_api_key": raw_key,
        "note": "Store this device_api_key securely; it will not be shown again.",
        "mqtt_topic": f"warehousetwin/{ctx.org_id}/devices/{dev.device_uid}/telemetry",
    }


@router.post("/ingest", status_code=status.HTTP_201_CREATED)
def ingest_telemetry(
    payload: TelemetryIngestRequest,
    x_device_key: str = Header(..., alias="X-Device-Key"),
    db: Session = Depends(get_db),
):
    key_hash = hash_api_key(x_device_key)
    dev = db.scalar(select(Device).where(Device.api_key_hash == key_hash))
    if not dev:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid device API key")

    now = utc_now()
    rec_at = payload.recorded_at or now
    reading = TelemetryReading(
        organization_id=dev.organization_id,
        device_id=dev.id,
        recorded_at=rec_at,
        received_at=now,
        metric=payload.metric,
        value=payload.value,
        payload=payload.payload,
    )
    db.add(reading)

    vals = dict(dev.last_values or {})
    if payload.value is not None:
        vals[payload.metric] = payload.value
    if payload.payload:
        vals.update(payload.payload)
    dev.last_values = vals
    dev.last_seen_at = now
    dev.status = "online"

    triggered = []
    if payload.value is not None:
        rules = db.scalars(
            select(AlertRule).where(
                AlertRule.organization_id == dev.organization_id,
                AlertRule.is_active.is_(True),
                AlertRule.metric == payload.metric,
            )
        ).all()
        for rule in rules:
            if rule.device_id and rule.device_id != dev.id:
                continue
            if rule.device_type and rule.device_type != dev.device_type:
                continue
            if _matches_rule(rule.operator, payload.value, rule.threshold):
                msg = f"IoT Alert [{rule.name}]: {dev.name} reported {payload.metric}={payload.value} ({rule.operator} {rule.threshold})"
                ev = AlertEvent(organization_id=dev.organization_id, rule_id=rule.id, device_id=dev.id, value=payload.value, message=msg)
                db.add(ev)
                db.add(
                    Notification(
                        organization_id=dev.organization_id,
                        severity=rule.severity,
                        category="iot",
                        title=f"IoT Alert: {dev.device_uid}",
                        message=msg,
                        link="/iot",
                    )
                )
                triggered.append(msg)

    db.commit()
    ws_manager.emit_sync(
        dev.organization_id,
        "iot.telemetry",
        {"device_id": dev.id, "device_uid": dev.device_uid, "metric": payload.metric, "value": payload.value, "alerts": triggered},
    )
    return {"reading_id": reading.id, "device_uid": dev.device_uid, "status": dev.status, "alerts_triggered": triggered}


@router.get("/rules")
def list_alert_rules(ctx: TenantContext = Depends(require("iot:read")), db: Session = Depends(get_db)):
    rules = db.scalars(select(AlertRule).where(AlertRule.organization_id == ctx.org_id)).all()
    return [
        {"id": r.id, "name": r.name, "device_id": r.device_id, "device_type": r.device_type, "metric": r.metric, "operator": r.operator, "threshold": r.threshold, "severity": r.severity}
        for r in rules
    ]


@router.post("/rules", status_code=status.HTTP_201_CREATED)
def create_alert_rule(payload: AlertRuleCreate, ctx: TenantContext = Depends(require("iot:write")), db: Session = Depends(get_db)):
    r = AlertRule(organization_id=ctx.org_id, **payload.model_dump())
    db.add(r)
    db.commit()
    return {"id": r.id, "name": r.name}


@router.get("/alerts")
def list_alerts(ctx: TenantContext = Depends(require("iot:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(AlertEvent).where(AlertEvent.organization_id == ctx.org_id).order_by(AlertEvent.created_at.desc()).limit(50)).all()
    return [{"id": a.id, "device_id": a.device_id, "value": a.value, "message": a.message, "created_at": a.created_at} for a in rows]
