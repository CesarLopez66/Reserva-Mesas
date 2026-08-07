"""
Discoteca Reservas — API FastAPI
Monolito modular: mapa interactivo, hold-lock concurrente, paquetes, QR.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from config.settings import settings
from config.database import init_db
from routes import tables, reservations, packages, guests, map_layout, websocket
from services.hold_lock import hold_lock_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await hold_lock_service.connect()
    yield
    await hold_lock_service.disconnect()


app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(map_layout.router, prefix="/api/map", tags=["Mapa"])
app.include_router(tables.router, prefix="/api/tables", tags=["Mesas"])
app.include_router(reservations.router, prefix="/api/reservations", tags=["Reservas"])
app.include_router(packages.router, prefix="/api/packages", tags=["Paquetes"])
app.include_router(guests.router, prefix="/api/guests", tags=["Invitados / QR"])
app.include_router(websocket.router, tags=["WebSocket"])

app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
async def root():
    return FileResponse("templates/index.html")


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "hold_backend": hold_lock_service.backend_name,
        "hold_minutes": settings.HOLD_TIME_MINUTES,
    }
