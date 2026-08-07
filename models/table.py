import enum
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from config.database import Base


class TableStatus(str, enum.Enum):
    DISPONIBLE = "DISPONIBLE"
    RESERVADA = "RESERVADA"
    BLOQUEADA_TEMPORAL = "BLOQUEADA_TEMPORAL"
    OCUPADA = "OCUPADA"


class Table(Base):
    __tablename__ = "tables"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    numero_mesa: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    zona_id: Mapped[int] = mapped_column(ForeignKey("zones.id"), nullable=False, index=True)
    capacidad_personas: Mapped[int] = mapped_column(Integer, nullable=False)
    consumo_minimo: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    estado: Mapped[TableStatus] = mapped_column(
        Enum(TableStatus), default=TableStatus.DISPONIBLE, nullable=False, index=True
    )
    # Posición en el mapa SVG (nodo interactivo)
    pos_x: Mapped[float] = mapped_column(nullable=False, default=0.0)
    pos_y: Mapped[float] = mapped_column(nullable=False, default=0.0)
    # hold_token identifica quién tiene el bloqueo temporal (UUID de sesión)
    hold_token: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    hold_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    zone = relationship("Zone", back_populates="tables")
    reservations = relationship("Reservation", back_populates="table")
