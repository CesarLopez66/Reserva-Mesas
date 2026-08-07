from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config.database import get_db
from models.table import Table
from schemas import TableHoldRequest, TableHoldResponse, TableOut
from services import reservation as reservation_service

router = APIRouter()


@router.get("/", response_model=list[TableOut])
async def list_tables(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Table))).scalars().all()
    return [TableOut.model_validate(t) for t in rows]


@router.get("/{table_id}", response_model=TableOut)
async def get_table(table_id: int, db: AsyncSession = Depends(get_db)):
    table = (await db.execute(select(Table).where(Table.id == table_id))).scalar_one_or_none()
    if not table:
        raise HTTPException(404, "Mesa no encontrada")
    return TableOut.model_validate(table)


@router.post("/{table_id}/hold", response_model=TableHoldResponse)
async def hold_table(table_id: int, body: TableHoldRequest, db: AsyncSession = Depends(get_db)):
    result = await reservation_service.hold_table(db, table_id, body.session_token)
    if not result.get("success"):
        raise HTTPException(409, result.get("message", "No se pudo bloquear la mesa"))
    return TableHoldResponse(**result)


@router.post("/{table_id}/release", response_model=dict)
async def release_table(table_id: int, body: TableHoldRequest, db: AsyncSession = Depends(get_db)):
    ok = await reservation_service.release_hold(db, table_id, body.session_token)
    if not ok:
        raise HTTPException(403, "No puedes liberar esta mesa")
    return {"success": True, "table_id": table_id, "message": "Mesa liberada"}
