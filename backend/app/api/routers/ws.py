from __future__ import annotations

from datetime import datetime
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.security import decode_token

router = APIRouter(tags=["WebSocket"])


class ConnectionManager:
    def __init__(self) -> None:
        self.active: dict[int, list[WebSocket]] = {}

    async def connect(self, user_id: int, ws: WebSocket) -> None:
        await ws.accept()
        self.active.setdefault(user_id, []).append(ws)

    def disconnect(self, user_id: int, ws: WebSocket) -> None:
        conns = self.active.get(user_id, [])
        if ws in conns:
            conns.remove(ws)
        if not conns and user_id in self.active:
            del self.active[user_id]

    async def send_to_user(self, user_id: int, message: dict) -> None:
        for ws in list(self.active.get(user_id, [])):
            try:
                await ws.send_json(message)
            except Exception:
                self.disconnect(user_id, ws)


manager = ConnectionManager()


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str = Query(...)):
    try:
        payload = decode_token(token, expected_type="access")
        user_id = int(payload.get("sub", 0))
    except Exception:
        await ws.close(code=1008)
        return

    await manager.connect(user_id, ws)
    try:
        while True:
            data = await ws.receive_json()
            if data.get("type") == "CHAT_MESSAGE":
                to_user_id = data.get("to_user_id")
                text = (data.get("text") or "").strip()
                if to_user_id and text:
                    await manager.send_to_user(
                        int(to_user_id),
                        {
                            "type": "CHAT_MESSAGE",
                            "payload": {
                                "from_user_id": user_id,
                                "shop_id": data.get("shop_id", 0),
                                "text": text,
                                "time": datetime.now().strftime("%H:%M"),
                            },
                        },
                    )
    except WebSocketDisconnect:
        manager.disconnect(user_id, ws)