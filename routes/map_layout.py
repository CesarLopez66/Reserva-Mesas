from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from config.database import get_db
from models.table import Table
from models.zone import Zone
from schemas import MapLayoutOut, MapNode, ZoneOut

router = APIRouter()


def _table_sort_key(t: Table) -> tuple:
    zone_order = t.zone.sort_order if t.zone else 999
    numero = t.numero_mesa or ""
    prefix = "".join(ch for ch in numero if ch.isalpha())
    digits = "".join(ch for ch in numero if ch.isdigit())
    return (zone_order, prefix, int(digits) if digits else 0, numero)


@router.get("/layout", response_model=MapLayoutOut)
async def get_map_layout(db: AsyncSession = Depends(get_db)):
    zones = (await db.execute(select(Zone).order_by(Zone.sort_order))).scalars().all()
    tables = (
        await db.execute(select(Table).options(selectinload(Table.zone)))
    ).scalars().all()
    tables = sorted(tables, key=_table_sort_key)

    nodes = [
        MapNode(
            id=t.id,
            numero_mesa=t.numero_mesa,
            zona_id=t.zona_id,
            zona_code=t.zone.code if t.zone else "",
            capacidad_personas=t.capacidad_personas,
            consumo_minimo=t.consumo_minimo,
            estado=t.estado,
            pos_x=t.pos_x,
            pos_y=t.pos_y,
            hold_expires_at=t.hold_expires_at,
        )
        for t in tables
    ]
    return MapLayoutOut(
        zones=[ZoneOut.model_validate(z) for z in zones],
        tables=nodes,
        canvas={"width": 1200, "height": 800},
    )
