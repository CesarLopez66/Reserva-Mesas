"""
Hold Lock Service — bloqueo temporal anti race-condition.

Estrategia:
1. Redis SET NX EX (atómico) como fuente de verdad del hold.
2. Si Redis no está disponible → fallback in-memory con asyncio.Lock.
3. Tras adquirir el lock Redis, se actualiza el estado de la mesa en DB.
4. Un worker/cleanup libera holds expirados y publica eventos WebSocket.

Clave Redis: hold:table:{table_id} → {session_token}
TTL: HOLD_TIME_MINUTES * 60
"""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from config.settings import settings


@dataclass
class HoldResult:
    acquired: bool
    table_id: int
    session_token: Optional[str]
    expires_at: Optional[datetime]
    ttl_seconds: Optional[int]
    message: str


class _MemoryHoldStore:
    """Fallback local para desarrollo sin Redis."""

    def __init__(self) -> None:
        self._locks: dict[int, tuple[str, float]] = {}  # table_id -> (token, expires_epoch)
        self._guard = asyncio.Lock()

    async def try_acquire(self, table_id: int, token: str, ttl: int) -> bool:
        async with self._guard:
            now = time.time()
            existing = self._locks.get(table_id)
            if existing and existing[1] > now and existing[0] != token:
                return False
            self._locks[table_id] = (token, now + ttl)
            return True

    async def release(self, table_id: int, token: str) -> bool:
        async with self._guard:
            existing = self._locks.get(table_id)
            if not existing:
                return True
            if existing[0] != token:
                return False
            del self._locks[table_id]
            return True

    async def get(self, table_id: int) -> Optional[tuple[str, float]]:
        async with self._guard:
            existing = self._locks.get(table_id)
            if not existing:
                return None
            if existing[1] <= time.time():
                del self._locks[table_id]
                return None
            return existing

    async def refresh(self, table_id: int, token: str, ttl: int) -> bool:
        async with self._guard:
            existing = self._locks.get(table_id)
            if not existing or existing[0] != token:
                return False
            self._locks[table_id] = (token, time.time() + ttl)
            return True


class HoldLockService:
    def __init__(self) -> None:
        self._redis = None
        self._memory = _MemoryHoldStore()
        self._backend = "memory"
        self._subscribers: list = []

    @property
    def backend_name(self) -> str:
        return self._backend

    async def connect(self) -> None:
        try:
            from redis.asyncio import Redis

            client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
            await client.ping()
            self._redis = client
            self._backend = "redis"
        except Exception:
            self._redis = None
            self._backend = "memory"

    async def disconnect(self) -> None:
        if self._redis is not None:
            await self._redis.aclose()
            self._redis = None

    def _key(self, table_id: int) -> str:
        return f"hold:table:{table_id}"

    async def acquire(self, table_id: int, session_token: str) -> HoldResult:
        ttl = settings.hold_ttl_seconds
        expires_at = datetime.now(timezone.utc).timestamp() + ttl
        expires_dt = datetime.fromtimestamp(expires_at, tz=timezone.utc)

        if self._redis is not None:
            # SET key value NX EX ttl — atómico, evita doble reserva
            ok = await self._redis.set(self._key(table_id), session_token, nx=True, ex=ttl)
            if not ok:
                current = await self._redis.get(self._key(table_id))
                if current == session_token:
                    await self._redis.expire(self._key(table_id), ttl)
                    return HoldResult(True, table_id, session_token, expires_dt, ttl, "Hold renovado")
                return HoldResult(False, table_id, None, None, None, "Mesa ya bloqueada por otro usuario")
            await self._publish({"type": "table.hold", "table_id": table_id, "estado": "BLOQUEADA_TEMPORAL"})
            return HoldResult(True, table_id, session_token, expires_dt, ttl, "Mesa bloqueada temporalmente")

        ok = await self._memory.try_acquire(table_id, session_token, ttl)
        if not ok:
            return HoldResult(False, table_id, None, None, None, "Mesa ya bloqueada por otro usuario")
        await self._publish({"type": "table.hold", "table_id": table_id, "estado": "BLOQUEADA_TEMPORAL"})
        return HoldResult(True, table_id, session_token, expires_dt, ttl, "Mesa bloqueada temporalmente")

    async def release(self, table_id: int, session_token: str) -> bool:
        if self._redis is not None:
            # Liberar solo si el token coincide (Lua-like check)
            current = await self._redis.get(self._key(table_id))
            if current is None:
                return True
            if current != session_token:
                return False
            await self._redis.delete(self._key(table_id))
            await self._publish({"type": "table.release", "table_id": table_id, "estado": "DISPONIBLE"})
            return True

        ok = await self._memory.release(table_id, session_token)
        if ok:
            await self._publish({"type": "table.release", "table_id": table_id, "estado": "DISPONIBLE"})
        return ok

    async def is_held_by(self, table_id: int, session_token: str) -> bool:
        if self._redis is not None:
            current = await self._redis.get(self._key(table_id))
            return current == session_token
        existing = await self._memory.get(table_id)
        return bool(existing and existing[0] == session_token)

    async def get_ttl(self, table_id: int) -> Optional[int]:
        if self._redis is not None:
            ttl = await self._redis.ttl(self._key(table_id))
            return ttl if ttl and ttl > 0 else None
        existing = await self._memory.get(table_id)
        if not existing:
            return None
        return max(0, int(existing[1] - time.time()))

    async def _publish(self, event: dict) -> None:
        payload = json.dumps(event)
        if self._redis is not None:
            try:
                await self._redis.publish("table_events", payload)
            except Exception:
                pass
        # Notificar suscriptores locales (WebSocket manager)
        dead = []
        for q in self._subscribers:
            try:
                q.put_nowait(event)
            except Exception:
                dead.append(q)
        for q in dead:
            self._subscribers.remove(q)

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue()
        self._subscribers.append(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        if q in self._subscribers:
            self._subscribers.remove(q)


hold_lock_service = HoldLockService()
