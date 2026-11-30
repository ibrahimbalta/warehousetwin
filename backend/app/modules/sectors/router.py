"""API router exposing the Universal Sector Template Registry."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.deps import TenantContext, require
from app.modules.sectors.templates import get_sector_template, list_sector_templates

router = APIRouter(prefix="/sectors", tags=["Universal Sector Templates"])


@router.get("")
def get_all_sectors(ctx: TenantContext = Depends(require("twin:read"))):  # noqa: ARG001
    return list_sector_templates()


@router.get("/{sector_id}")
def get_sector_detail(sector_id: str, ctx: TenantContext = Depends(require("twin:read"))):  # noqa: ARG001
    tpl = get_sector_template(sector_id)
    if not tpl:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Sector template '{sector_id}' not found")
    return tpl
