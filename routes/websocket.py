import asyncio
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from services.hold_lock import hold_lock_service

router = APIRouter()


class ConnectionManager:
    def __init__(self) -> None:
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, message: dict) -> None:
        dead = []
        for ws in self.active:
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


manager = ConnectionManager()


@router.websocket("/ws/tables")
async def tables_ws(websocket: WebSocket):
    await manager.connect(websocket)
    queue = hold_lock_service.subscribe()
    try:
        await websocket.send_json({"type": "connected", "backend": hold_lock_service.backend_name})
        while True:
            # Escuchar eventos de hold + keep-alive del cliente
            get_event = asyncio.create_task(queue.get())
            get_client = asyncio.create_task(websocket.receive_text())
            done, pending = await asyncio.wait(
                {get_event, get_client},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()

            if get_event in done:
                event = get_event.result()
                await websocket.send_json(event)
            if get_client in done:
                try:
                    raw = get_client.result()
                    if raw == "ping":
                        await websocket.send_json({"type": "pong"})
                except WebSocketDisconnect:
                    break
    except WebSocketDisconnect:
        pass
    finally:
        hold_lock_service.unsubscribe(queue)
        manager.disconnect(websocket)
