from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from config.database import get_db
from models.reservation import Reservation
from schemas import GuestPassOut, ReservationCreate, ReservationOut
from services import reservation as reservation_service
from services.reservation import guest_share_url

router = APIRouter()


@router.post("/", response_model=ReservationOut)
async def create_reservation(body: ReservationCreate, db: AsyncSession = Depends(get_db)):
    try:
        reservation = await reservation_service.confirm_reservation(
            db,
            table_id=body.table_id,
            hold_token=body.hold_token,
            package_id=body.package_id,
            party_size=body.party_size,
            extra_consumo_json=body.extra_consumo_json,
            event_date=body.event_date,
            holder_name=body.holder_name,
            holder_email=str(body.holder_email),
            holder_phone=body.holder_phone,
            age_confirmed=body.age_confirmed,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return ReservationOut.model_validate(reservation)


@router.get("/{code}", response_model=ReservationOut)
async def get_reservation(code: str, db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(Reservation).where(Reservation.code == code))).scalar_one_or_none()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    return ReservationOut.model_validate(row)


@router.get("/{code}/passes", response_model=list[GuestPassOut])
async def list_passes(code: str, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(
            select(Reservation)
            .options(selectinload(Reservation.guest_passes))
            .where(Reservation.code == code)
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")
    out = []
    for gp in row.guest_passes:
        data = GuestPassOut.model_validate(gp)
        data.share_url = guest_share_url(gp.token)
        out.append(data)
    return out
