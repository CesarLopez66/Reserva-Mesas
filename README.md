# NOCTURNA — Sistema de Reservas para Discoteca

API FastAPI + mapa SVG interactivo (móvil-first) con **hold-lock concurrente**, paquetes, pases de invitado y scanner QR.

## Requisitos

- Python 3.10+ (este entorno: **Python 3.12**, comando `python`)
- Redis opcional (si no hay Redis, se usa lock en memoria)

## 1. Entorno virtual

### Windows (PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

### Windows (CMD)

```cmd
python -m venv .venv
.venv\Scripts\activate.bat
pip install -r requirements.txt
copy .env.example .env
```

### Linux / macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

> En este equipo Windows se detectó `python` (no `python3`).

## 2. Datos de demo y servidor

```powershell
# Activar venv primero
python -m scripts.seed
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

- App: http://localhost:8000  
- Docs: http://localhost:8000/docs  
- Health: http://localhost:8000/health  

## 3. Estructura

```
Discoteca/
├── main.py                 # FastAPI entrypoint
├── config/                 # settings + database
├── models/                 # SQLAlchemy ORM
├── schemas/                # Pydantic
├── routes/                 # REST + WebSocket
├── services/               # hold_lock, reservation, QR
├── scripts/seed.py         # datos demo
├── static/                 # CSS/JS mapa
├── templates/              # SPA ligera
├── .env.example
├── requirements.txt
└── .venv/
```

## 4. Hold Lock (concurrencia)

1. Cliente hace `POST /api/tables/{id}/hold` con `session_token`.
2. Redis `SET hold:table:{id} {token} NX EX {ttl}` (atómico) o fallback memoria.
3. Mesa → `BLOQUEADA_TEMPORAL` (default 10 min).
4. WebSocket `/ws/tables` notifica a todos los clientes.
5. Si no confirma → TTL expira → `DISPONIBLE`.
6. `POST /api/reservations/` confirma solo si el `hold_token` sigue vigente.

## 5. Endpoints clave

| Método | Ruta | Uso |
|--------|------|-----|
| GET | `/api/map/layout` | Zonas + mesas para el SVG |
| POST | `/api/tables/{id}/hold` | Bloqueo temporal |
| POST | `/api/tables/{id}/release` | Liberar hold |
| POST | `/api/reservations/` | Confirmar compra + pases |
| GET | `/api/packages/` | Paquetes de grupo |
| POST | `/api/guests/scan` | Scanner QR bouncers |
| WS | `/ws/tables` | Tiempo real de estados |

### Scanner QR

```json
POST /api/guests/scan
{ "qr_code": "<token>" }

→ { "result": "VALIDO" | "YA_USADO" | "INVALIDO", "mesa": "V1", ... }
```
