import enum
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from config.database import Base


class GuestPassStatus(str, enum.Enum):
    PENDING = "PENDING"
    VALID = "VALID"
    USED = "USED"
    REVOKED = "REVOKED"


class GuestPass(Base):
    __tablename__ = "guest_passes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    reservation_id: Mapped[int] = mapped_column(ForeignKey("reservations.id"), nullable=False, index=True)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    guest_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    guest_phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    guest_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_holder: Mapped[bool] = mapped_column(Boolean, default=False)  # pase principal
    status: Mapped[GuestPassStatus] = mapped_column(
        Enum(GuestPassStatus), default=GuestPassStatus.VALID, nullable=False, index=True
    )
    age_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    scanned_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    reservation = relationship("Reservation", back_populates="guest_passes")
