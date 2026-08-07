from datetime import datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from models.guest_pass import GuestPassStatus
from models.reservation import ReservationStatus
from models.table import TableStatus
from models.user import UserRole


# ── User ──────────────────────────────────────────────
class UserBase(BaseModel):
    email: EmailStr
    full_name: str
    phone: Optional[str] = None
    role: UserRole = UserRole.CLIENT


class UserCreate(UserBase):
    password: str = Field(min_length=8)
    date_of_birth: Optional[datetime] = None


class UserOut(UserBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    is_active: bool
    created_at: datetime


# ── Zone ──────────────────────────────────────────────
class ZoneBase(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    color_hex: str = "#888888"
    svg_path: Optional[str] = None
    sort_order: int = 0


class ZoneOut(ZoneBase):
    model_config = ConfigDict(from_attributes=True)
    id: int


# ── Table ─────────────────────────────────────────────
class TableBase(BaseModel):
    numero_mesa: str
    zona_id: int
    capacidad_personas: int
    consumo_minimo: Decimal
    pos_x: float = 0
    pos_y: float = 0


class TableOut(TableBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    estado: TableStatus
    hold_expires_at: Optional[datetime] = None


class TableHoldRequest(BaseModel):
    session_token: str = Field(..., min_length=8, description="UUID de sesión del cliente")


class TableHoldResponse(BaseModel):
    success: bool
    table_id: int
    estado: TableStatus
    hold_token: Optional[str] = None
    hold_expires_at: Optional[datetime] = None
    ttl_seconds: Optional[int] = None
    message: str


# ── Package ───────────────────────────────────────────
class PackageBase(BaseModel):
    name: str
    description: Optional[str] = None
    price: Decimal
    entradas_incluidas: int = 1
    credito_consumo: Decimal = Decimal("0")
    botellas_iniciales: Optional[str] = None
    zone_codes: Optional[str] = None


class PackageOut(PackageBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    is_active: bool


# ── Reservation ───────────────────────────────────────
class ReservationCreate(BaseModel):
    table_id: int
    hold_token: str
    package_id: Optional[int] = None
    party_size: int = Field(ge=1)
    extra_consumo_json: Optional[str] = None
    event_date: Optional[datetime] = None
    holder_name: str
    holder_email: EmailStr
    holder_phone: Optional[str] = None
    age_confirmed: bool = False


class ReservationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    code: str
    table_id: int
    package_id: Optional[int]
    status: ReservationStatus
    party_size: int
    total_amount: Decimal
    hold_expires_at: Optional[datetime]
    created_at: datetime


# ── GuestPass ─────────────────────────────────────────
class GuestPassCreate(BaseModel):
    guest_name: Optional[str] = None
    guest_phone: Optional[str] = None
    guest_email: Optional[EmailStr] = None


class GuestPassOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    token: str
    guest_name: Optional[str]
    is_holder: bool
    status: GuestPassStatus
    age_confirmed: bool
    share_url: Optional[str] = None


class QRScanRequest(BaseModel):
    qr_code: str


class QRScanResponse(BaseModel):
    result: str  # VALIDO | YA_USADO | INVALIDO
    mesa: Optional[str] = None
    guest_name: Optional[str] = None
    is_holder: Optional[bool] = None
    age_confirmed: Optional[bool] = None
    reservation_code: Optional[str] = None
    message: str


# ── Map layout ────────────────────────────────────────
class MapNode(BaseModel):
    id: int
    numero_mesa: str
    zona_id: int
    zona_code: str
    capacidad_personas: int
    consumo_minimo: Decimal
    estado: TableStatus
    pos_x: float
    pos_y: float
    hold_expires_at: Optional[datetime] = None


class MapLayoutOut(BaseModel):
    zones: list[ZoneOut]
    tables: list[MapNode]
    canvas: dict = {"width": 1200, "height": 800}
