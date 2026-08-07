"""
Seed demo: plano de discoteca con zonas y mesas ordenadas.
Uso:
  python -m scripts.seed          # solo si está vacío
  python -m scripts.seed --force  # recrea zonas/mesas/paquetes
"""

from __future__ import annotations

import asyncio
import json
import sys

from sqlalchemy import delete, select

from config.database import AsyncSessionLocal, init_db
from models.guest_pass import GuestPass
from models.package import Package
from models.reservation import Reservation
from models.table import Table, TableStatus
from models.zone import Zone


# Plano 1200×780 — 3 columnas equilibradas + escenario
ZONES = [
    {
        "code": "ESCENARIO",
        "name": "Escenario",
        "description": "DJ / escenario principal (sin mesas)",
        "color_hex": "#9B2226",
        "svg_path": json.dumps([[280, 24], [920, 24], [920, 108], [280, 108]]),
        "sort_order": 1,
    },
    {
        "code": "VIP",
        "name": "Zona VIP",
        "description": "Mesas premium con vista a pista",
        "color_hex": "#C9A227",
        "svg_path": json.dumps([[40, 128], [360, 128], [360, 488], [40, 488]]),
        "sort_order": 2,
    },
    {
        "code": "PISTA",
        "name": "Pista",
        "description": "Mesas alrededor de la pista de baile",
        "color_hex": "#1B6CA8",
        "svg_path": json.dumps([[380, 128], [820, 128], [820, 488], [380, 488]]),
        "sort_order": 3,
    },
    {
        "code": "BARRA",
        "name": "Barra",
        "description": "Mesas altas junto a la barra",
        "color_hex": "#2D6A4F",
        "svg_path": json.dumps([[840, 128], [1160, 128], [1160, 488], [840, 488]]),
        "sort_order": 4,
    },
    {
        "code": "BANOS",
        "name": "Baños",
        "description": "Servicios / baños",
        "color_hex": "#5C6B7A",
        "svg_path": json.dumps([[40, 508], [360, 508], [360, 756], [40, 756]]),
        "sort_order": 5,
    },
    {
        "code": "HALL",
        "name": "Vestíbulo",
        "description": "Hall de acceso y circulación",
        "color_hex": "#6B5B95",
        "svg_path": json.dumps([[380, 508], [820, 508], [820, 756], [380, 756]]),
        "sort_order": 6,
    },
    {
        "code": "SALIDA",
        "name": "Salida",
        "description": "Entrada / salida principal",
        "color_hex": "#D97706",
        "svg_path": json.dumps([[840, 508], [1160, 508], [1160, 756], [840, 756]]),
        "sort_order": 7,
    },
]

# numero, zona, capacidad, consumo_min, x, y — ordenadas por zona y número
TABLES = [
    # VIP — grid 3×3 (izquierda)
    ("V1", "VIP", 4, 120.00, 90, 180),
    ("V2", "VIP", 4, 120.00, 170, 180),
    ("V3", "VIP", 6, 180.00, 250, 180),
    ("V4", "VIP", 6, 180.00, 90, 270),
    ("V5", "VIP", 8, 250.00, 170, 270),
    ("V6", "VIP", 6, 180.00, 250, 270),
    ("V7", "VIP", 4, 140.00, 90, 360),
    ("V8", "VIP", 10, 320.00, 170, 360),
    ("V9", "VIP", 8, 280.00, 250, 360),
    # PISTA — anillo alrededor del dance floor (centro libre)
    ("P1", "PISTA", 4, 80.00, 380, 180),
    ("P2", "PISTA", 4, 80.00, 470, 170),
    ("P3", "PISTA", 4, 80.00, 560, 170),
    ("P4", "PISTA", 4, 80.00, 650, 170),
    ("P5", "PISTA", 6, 100.00, 740, 180),
    ("P6", "PISTA", 4, 80.00, 380, 270),
    ("P7", "PISTA", 6, 100.00, 740, 270),
    ("P8", "PISTA", 4, 80.00, 380, 360),
    ("P9", "PISTA", 6, 100.00, 740, 360),
    ("P10", "PISTA", 4, 80.00, 380, 450),
    ("P11", "PISTA", 4, 85.00, 470, 460),
    ("P12", "PISTA", 4, 85.00, 560, 460),
    ("P13", "PISTA", 4, 85.00, 650, 460),
    ("P14", "PISTA", 6, 110.00, 740, 450),
    ("P15", "PISTA", 8, 140.00, 470, 320),
    # BARRA — mesas altas en columna (derecha)
    ("B1", "BARRA", 2, 40.00, 970, 180),
    ("B2", "BARRA", 2, 40.00, 1070, 180),
    ("B3", "BARRA", 3, 50.00, 970, 270),
    ("B4", "BARRA", 3, 50.00, 1070, 270),
    ("B5", "BARRA", 4, 60.00, 970, 360),
    ("B6", "BARRA", 4, 60.00, 1070, 360),
    ("B7", "BARRA", 2, 45.00, 970, 450),
    ("B8", "BARRA", 4, 70.00, 1070, 450),
]

PACKAGES = [
    {
        "name": "Paquete Inicial",
        "description": "Ideal para grupos pequeños: entradas y crédito de consumo.",
        "price": 120.00,
        "entradas_incluidas": 4,
        "credito_consumo": 60.00,
        "botellas_iniciales": json.dumps([{"name": "Vodka de la casa", "qty": 1}]),
        "zone_codes": "PISTA,BARRA",
    },
    {
        "name": "Noche VIP",
        "description": "Experiencia premium con botella y champagne incluidos.",
        "price": 350.00,
        "entradas_incluidas": 6,
        "credito_consumo": 150.00,
        "botellas_iniciales": json.dumps(
            [{"name": "Champagne", "qty": 1}, {"name": "Vodka premium", "qty": 1}]
        ),
        "zone_codes": "VIP",
    },
    {
        "name": "Pista Completa",
        "description": "Máximo disfrute en pista con botellas y entradas.",
        "price": 220.00,
        "entradas_incluidas": 8,
        "credito_consumo": 100.00,
        "botellas_iniciales": json.dumps([{"name": "Ron premium", "qty": 2}]),
        "zone_codes": "PISTA",
    },
    {
        "name": "Promo Medianoche",
        "description": "Descuento especial después de las 00:00. Cupos limitados.",
        "price": 90.00,
        "entradas_incluidas": 2,
        "credito_consumo": 40.00,
        "botellas_iniciales": json.dumps([{"name": "Shot de bienvenida", "qty": 2}]),
        "zone_codes": "BARRA,PISTA",
    },
]


async def clear_map_data(db) -> None:
    await db.execute(delete(GuestPass))
    await db.execute(delete(Reservation))
    await db.execute(delete(Table))
    await db.execute(delete(Package))
    await db.execute(delete(Zone))
    await db.flush()


async def seed(force: bool = False) -> None:
    await init_db()
    async with AsyncSessionLocal() as db:
        existing = (await db.execute(select(Zone))).scalars().first()
        if existing and not force:
            print("Ya hay datos. Usa: python -m scripts.seed --force")
            return

        if existing and force:
            await clear_map_data(db)
            print("Datos anteriores eliminados.")

        zone_map: dict[str, Zone] = {}
        for z in ZONES:
            zone = Zone(**z)
            db.add(zone)
            await db.flush()
            zone_map[zone.code] = zone

        for numero, zcode, cap, minimo, x, y in TABLES:
            db.add(
                Table(
                    numero_mesa=numero,
                    zona_id=zone_map[zcode].id,
                    capacidad_personas=cap,
                    consumo_minimo=minimo,
                    estado=TableStatus.DISPONIBLE,
                    pos_x=x,
                    pos_y=y,
                )
            )

        for p in PACKAGES:
            db.add(Package(**p))

        await db.commit()
        print(f"Seed OK: {len(ZONES)} zonas, {len(TABLES)} mesas, {len(PACKAGES)} paquetes.")


if __name__ == "__main__":
    force = "--force" in sys.argv
    asyncio.run(seed(force=force))
