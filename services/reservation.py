"""
Servicio de reservas: orquesta hold → confirmación → generación de pases QR.
"""

from __future__ import annotations

import json
import secrets
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from config.settings import settings
from models.guest_pass import GuestPass, GuestPassStatus
from models.package import Package
from models.reservation import Reservation, ReservationStatus
from models.table import Table, TableStatus
from services.hold_lock import hold_lock_service


def _gen_code(prefix: str = "RSV") -> str:
    return f"{prefix}-{secrets.token_hex(4).upper()}"


def _gen_token() -> str:
    return secrets.token_urlsafe(24)


async def hold_table(db: AsyncSession, table_id: int, session_token: str) -> dict:
    result = await db.execute(select(Table).where(Table.id == table_id).with_for_update())
    table = result.scalar_one_or_none()
    if table is None:
        return {"success": False, "message": "Mesa no encontrada", "table_id": table_id}

    # Liberar hold expirado en DB
    now = datetime.now(timezone.utc)
    if (
        table.estado == TableStatus.BLOQUEADA_TEMPORAL
        and table.hold_expires_at
        and table.hold_expires_at.replace(tzinfo=timezone.utc) < now
    ):
        table.estado = TableStatus.DISPONIBLE
        table.hold_token = None
        table.hold_expires_at = None

    if table.estado not in (TableStatus.DISPONIBLE, TableStatus.BLOQUEADA_TEMPORAL):
        return {
            "success": False,
            "message": f"Mesa no disponible (estado: {table.estado.value})",
            "table_id": table_id,
            "estado": table.estado,
        }

    # Si ya está bloqueada por este mismo token, renovar
    if table.estado == TableStatus.BLOQUEADA_TEMPORAL and table.hold_token != session_token:
        # Verificar Redis/memory por si DB está desfasada
        if not await hold_lock_service.is_held_by(table_id, session_token):
            return {
                "success": False,
                "message": "Mesa ya bloqueada por otro usuario",
                "table_id": table_id,
                "estado": table.estado,
            }

    hold = await hold_lock_service.acquire(table_id, session_token)
    if not hold.acquired:
        return {
            "success": False,
            "message": hold.message,
            "table_id": table_id,
            "estado": table.estado,
        }

    table.estado = TableStatus.BLOQUEADA_TEMPORAL
    table.hold_token = session_token
    table.hold_expires_at = hold.expires_at
    await db.flush()

    return {
        "success": True,
        "table_id": table_id,
        "estado": table.estado,
        "hold_token": session_token,
        "hold_expires_at": hold.expires_at,
        "ttl_seconds": hold.ttl_seconds,
        "message": hold.message,
    }


async def release_hold(db: AsyncSession, table_id: int, session_token: str) -> bool:
    released = await hold_lock_service.release(table_id, session_token)
    if not released:
        return False

    result = await db.execute(select(Table).where(Table.id == table_id).with_for_update())
    table = result.scalar_one_or_none()
    if table and table.hold_token == session_token:
        table.estado = TableStatus.DISPONIBLE
        table.hold_token = None
        table.hold_expires_at = None
        await db.flush()
    return True


async def confirm_reservation(
    db: AsyncSession,
    *,
    table_id: int,
    hold_token: str,
    package_id: Optional[int],
    party_size: int,
    extra_consumo_json: Optional[str],
    event_date: Optional[datetime],
    holder_name: str,
    holder_email: str,
    holder_phone: Optional[str],
    age_confirmed: bool,
) -> Reservation:
    if not await hold_lock_service.is_held_by(table_id, hold_token):
        raise ValueError("Hold inválido o expirado. Selecciona la mesa de nuevo.")

    result = await db.execute(select(Table).where(Table.id == table_id).with_for_update())
    table = result.scalar_one_or_none()
    if table is None:
        raise ValueError("Mesa no encontrada")
    if table.hold_token != hold_token:
        raise ValueError("Token de bloqueo no coincide")
    if party_size > table.capacidad_personas:
        raise ValueError(f"La mesa admite máximo {table.capacidad_personas} personas")

    total = Decimal(table.consumo_minimo)
    package = None
    if package_id:
        pkg_result = await db.execute(select(Package).where(Package.id == package_id, Package.is_active.is_(True)))
        package = pkg_result.scalar_one_or_none()
        if package is None:
            raise ValueError("Paquete no encontrado")
        total = max(total, Decimal(package.price))

    if extra_consumo_json:
        try:
            extras = json.loads(extra_consumo_json)
            for item in extras:
                total += Decimal(str(item.get("price", 0))) * Decimal(str(item.get("qty", 1)))
        except (json.JSONDecodeError, TypeError):
            raise ValueError("extra_consumo_json inválido")

    reservation = Reservation(
        code=_gen_code(),
        table_id=table_id,
        package_id=package.id if package else None,
        status=ReservationStatus.CONFIRMED,
        hold_token=hold_token,
        party_size=party_size,
        extra_consumo_json=extra_consumo_json,
        total_amount=total,
        event_date=event_date,
        hold_expires_at=table.hold_expires_at,
        confirmed_at=datetime.now(timezone.utc),
    )
    db.add(reservation)
    await db.flush()

    # Pase principal + slots para invitados
    holder = GuestPass(
        reservation_id=reservation.id,
        token=_gen_token(),
        guest_name=holder_name,
        guest_email=holder_email,
        guest_phone=holder_phone,
        is_holder=True,
        status=GuestPassStatus.VALID,
        age_confirmed=age_confirmed,
    )
    db.add(holder)

    for _ in range(max(0, party_size - 1)):
        db.add(
            GuestPass(
                reservation_id=reservation.id,
                token=_gen_token(),
                is_holder=False,
                status=GuestPassStatus.PENDING,
                age_confirmed=False,
            )
        )

    table.estado = TableStatus.RESERVADA
    table.hold_token = None
    table.hold_expires_at = None
    await hold_lock_service.release(table_id, hold_token)
    await hold_lock_service._publish(
        {"type": "table.reserved", "table_id": table_id, "estado": "RESERVADA"}
    )
    await db.flush()
    await db.refresh(reservation)
    return reservation


async def scan_qr(db: AsyncSession, qr_code: str) -> dict:
    result = await db.execute(
        select(GuestPass)
        .options(selectinload(GuestPass.reservation).selectinload(Reservation.table))
        .where(GuestPass.token == qr_code)
    )
    gp = result.scalar_one_or_none()
    if gp is None:
        return {
            "result": "INVALIDO",
            "message": "Código QR no reconocido",
        }
    if gp.status == GuestPassStatus.USED:
        return {
            "result": "YA_USADO",
            "mesa": gp.reservation.table.numero_mesa if gp.reservation else None,
            "guest_name": gp.guest_name,
            "is_holder": gp.is_holder,
            "age_confirmed": gp.age_confirmed,
            "reservation_code": gp.reservation.code if gp.reservation else None,
            "message": "Este pase ya fue escaneado",
        }
    if gp.status in (GuestPassStatus.REVOKED, GuestPassStatus.PENDING):
        return {
            "result": "INVALIDO",
            "message": f"Pase no válido (estado: {gp.status.value})",
        }
    if gp.reservation and gp.reservation.status != ReservationStatus.CONFIRMED:
        return {
            "result": "INVALIDO",
            "reservation_code": gp.reservation.code,
            "message": "La reserva no está confirmada",
        }

    gp.status = GuestPassStatus.USED
    gp.scanned_at = datetime.now(timezone.utc)
    await db.flush()

    return {
        "result": "VALIDO",
        "mesa": gp.reservation.table.numero_mesa,
        "guest_name": gp.guest_name,
        "is_holder": gp.is_holder,
        "age_confirmed": gp.age_confirmed,
        "reservation_code": gp.reservation.code,
        "message": "Acceso autorizado" + (" — MAYOR DE EDAD CONFIRMADO" if gp.age_confirmed else " — VERIFICAR EDAD"),
    }


def guest_share_url(token: str) -> str:
    return f"{settings.GUEST_PASS_BASE_URL}{token}"


def new_session_token() -> str:
    return str(uuid.uuid4())
