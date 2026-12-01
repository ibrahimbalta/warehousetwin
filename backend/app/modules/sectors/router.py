"""API router exposing the Universal Sector Template Registry & 18-Industry Intelligence Packs."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit
from app.core.deps import TenantContext, require
from app.db.session import get_db
from app.modules.sectors.industry_packs import INDUSTRY_PACK_MAP, INDUSTRY_PACKS
from app.modules.sectors.models import TenantIndustryPack
from app.modules.sectors.templates import get_sector_template, list_sector_templates

router = APIRouter(prefix="/sectors", tags=["Universal Sector Templates & Industry Packs"])


class IndustryPackToggle(BaseModel):
    enabled: bool
    config: dict | None = None


@router.get("")
def get_all_sectors(ctx: TenantContext = Depends(require("twin:read"))):  # noqa: ARG001
    return list_sector_templates()


@router.get("/industry-packs")
def list_industry_packs(
    ctx: TenantContext = Depends(require("twin:read")),
    db: Session = Depends(get_db),
):
    """Return all 18 global Industry Intelligence Packs merged with this tenant's enabled status."""
    rows = db.scalars(
        select(TenantIndustryPack).where(TenantIndustryPack.organization_id == ctx.org_id)
    ).all()
    row_map = {r.pack_id: r for r in rows}
    packs = []
    for p in INDUSTRY_PACKS:
        row = row_map.get(p["id"])
        packs.append(
            {
                **p,
                "enabled": bool(row.enabled) if row else False,
                "config": row.config if row else None,
            }
        )
    return {
        "total": len(packs),
        "enabled_count": sum(1 for p in packs if p["enabled"]),
        "packs": packs,
    }


@router.put("/industry-packs/{pack_id}")
def toggle_industry_pack(
    pack_id: str,
    payload: IndustryPackToggle,
    ctx: TenantContext = Depends(require("settings:manage")),
    db: Session = Depends(get_db),
):
    """Activate or deactivate one of the 18 Industry Intelligence Packs for the current organization."""
    if pack_id not in INDUSTRY_PACK_MAP:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Industry pack '{pack_id}' not found")
    row = db.scalar(
        select(TenantIndustryPack).where(
            TenantIndustryPack.organization_id == ctx.org_id,
            TenantIndustryPack.pack_id == pack_id,
        )
    )
    if row is None:
        row = TenantIndustryPack(
            organization_id=ctx.org_id,
            pack_id=pack_id,
            enabled=payload.enabled,
            config=payload.config,
        )
        db.add(row)
    else:
        row.enabled = payload.enabled
        if payload.config is not None:
            row.config = payload.config
    record_audit(
        db,
        action="industry_pack.toggled",
        organization_id=ctx.org_id,
        user_id=ctx.user.id,
        entity_type="industry_pack",
        entity_id=pack_id,
        details={"pack_id": pack_id, "enabled": payload.enabled},
    )
    db.commit()
    return {
        **INDUSTRY_PACK_MAP[pack_id],
        "enabled": row.enabled,
        "config": row.config,
    }


@router.get("/{sector_id}")
def get_sector_detail(sector_id: str, ctx: TenantContext = Depends(require("twin:read"))):  # noqa: ARG001
    tpl = get_sector_template(sector_id)
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Sector template '{sector_id}' not found")
    return tpl
