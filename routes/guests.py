from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from config.database import get_db
from models.guest_pass import GuestPass, GuestPassStatus
from models.reservation import Reservation
from schemas import GuestPassCreate, GuestPassOut, QRScanRequest, QRScanResponse
from services import reservation as reservation_service
from services.reservation import guest_share_url

router = APIRouter()


@router.post("/scan", response_model=QRScanResponse)
async def scan_qr(body: QRScanRequest, db: AsyncSession = Depends(get_db)):
    """Endpoint ultrarrápido para bouncers: VÁLIDO / YA USADO / INVÁLIDO."""
    result = await reservation_service.scan_qr(db, body.qr_code.strip())
    return QRScanResponse(**result)


@router.patch("/{token}/claim", response_model=GuestPassOut)
async def claim_guest_pass(token: str, body: GuestPassCreate, db: AsyncSession = Depends(get_db)):
    gp = (await db.execute(select(GuestPass).where(GuestPass.token == token))).scalar_one_or_none()
    if not gp:
        raise HTTPException(404, "Pase no encontrado")
    if gp.is_holder:
        raise HTTPException(400, "El pase principal ya está asignado")
    gp.guest_name = body.guest_name
    gp.guest_phone = body.guest_phone
    gp.guest_email = str(body.guest_email) if body.guest_email else None
    gp.status = GuestPassStatus.VALID
    await db.flush()
    data = GuestPassOut.model_validate(gp)
    data.share_url = guest_share_url(gp.token)
    return data


@router.post("/reservation/{code}/invite", response_model=GuestPassOut)
async def invite_guest(code: str, body: GuestPassCreate, db: AsyncSession = Depends(get_db)):
    """Asigna el siguiente slot PENDING al invitado (WhatsApp/Email link)."""
    row = (
        await db.execute(
            select(Reservation)
            .options(selectinload(Reservation.guest_passes), selectinload(Reservation.table))
            .where(Reservation.code == code)
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(404, "Reserva no encontrada")

    pending = next((g for g in row.guest_passes if g.status == GuestPassStatus.PENDING and not g.is_holder), None)
    if not pending:
        raise HTTPException(400, "No quedan pases disponibles para esta mesa")

    pending.guest_name = body.guest_name
    pending.guest_phone = body.guest_phone
    pending.guest_email = str(body.guest_email) if body.guest_email else None
    pending.status = GuestPassStatus.VALID
    await db.flush()
    data = GuestPassOut.model_validate(pending)
    data.share_url = guest_share_url(pending.token)
    return data
