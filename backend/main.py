"""JARVIS Dual-Screen Smart Assistant & Holographic HUD FastAPI + WebSocket Backend."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import socket
import sys
import time
from typing import Any

# Support running both via `python -m backend.main` from project root and `python main.py` from backend/
BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv
from fastapi import FastAPI, File, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import uvicorn

load_dotenv(PROJECT_ROOT / ".env")

from backend.command_parser import normalize_ascii, parse_command
from backend.news_service import fetch_news, summarize_news_item_async
from backend.stt_service import transcribe_wav_bytes
from backend.tts_service import TTS_CACHE_DIR, generate_tts

logging.basicConfig(
    level=os.getenv("JARVIS_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("jarvis.main")

FRONTEND_DIR = PROJECT_ROOT / "frontend"
ASSETS_DIR = FRONTEND_DIR / "assets"
HUD_DIR = FRONTEND_DIR / "hud"
REMOTE_DIR = FRONTEND_DIR / "remote"

# Ensure static mount directories always exist before FastAPI mounts them
for _directory in (TTS_CACHE_DIR, ASSETS_DIR, HUD_DIR, REMOTE_DIR):
    _directory.mkdir(parents=True, exist_ok=True)


def detect_local_ip() -> str:
    """Detect local LAN IPv4 address reliably without sending actual packets."""
    env_ip = os.getenv("JARVIS_LOCAL_IP", "").strip()
    if env_ip:
        return env_ip
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.settimeout(0.5)
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    finally:
        sock.close()

    try:
        hostname_ip = socket.gethostbyname(socket.gethostname())
        if hostname_ip and not hostname_ip.startswith("127."):
            return hostname_ip
    except Exception:
        pass
    return "127.0.0.1"


def get_port() -> int:
    try:
        return int(os.getenv("JARVIS_PORT", "8000"))
    except ValueError:
        return 8000


def get_default_video_url() -> str:
    return os.getenv("JARVIS_DEFAULT_VIDEO", "/assets/demo.mp4").strip() or "/assets/demo.mp4"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


LOCAL_IP = detect_local_ip()
SERVER_PORT = get_port()
HUD_LOCAL_URL = f"http://localhost:{SERVER_PORT}/hud"
HUD_LAN_URL = f"http://{LOCAL_IP}:{SERVER_PORT}/hud"
REMOTE_LAN_URL = f"http://{LOCAL_IP}:{SERVER_PORT}/remote"


class ConnectionManager:
    """Manages active WebSocket clients partitioned by client_type."""

    KNOWN_TYPES = ("hud", "remote", "watcher", "cam")

    def __init__(self) -> None:
        self.connections: dict[str, set[WebSocket]] = {k: set() for k in self.KNOWN_TYPES}

    async def connect(self, websocket: WebSocket, client_type: str) -> str:
        await websocket.accept()
        bucket = client_type.lower().strip()
        if bucket not in self.connections:
            self.connections[bucket] = set()
        self.connections[bucket].add(websocket)
        logger.info("WS connected: type=%s counts=%s", bucket, self.counts())
        return bucket

    def disconnect(self, websocket: WebSocket, client_type: str) -> None:
        bucket = client_type.lower().strip()
        if bucket in self.connections:
            self.connections[bucket].discard(websocket)
        logger.info("WS disconnected: type=%s counts=%s", bucket, self.counts())

    def counts(self) -> dict[str, int]:
        summary = {k: len(self.connections.get(k, set())) for k in self.KNOWN_TYPES}
        extra = sum(
            len(sockets)
            for k, sockets in self.connections.items()
            if k not in self.KNOWN_TYPES
        )
        summary["total"] = sum(summary.values()) + extra
        return summary

    async def send_json(
        self,
        websocket: WebSocket,
        event_type: str,
        payload: dict[str, Any],
        sender: str = "server",
    ) -> None:
        envelope = {
            "type": event_type,
            "payload": payload,
            "sender": sender,
            "timestamp": utc_now_iso(),
        }
        await websocket.send_json(envelope)

    async def broadcast(
        self,
        event_type: str,
        payload: dict[str, Any],
        targets: list[str] | tuple[str, ...] | None = None,
        sender: str = "server",
    ) -> None:
        envelope = {
            "type": event_type,
            "payload": payload,
            "sender": sender,
            "timestamp": utc_now_iso(),
        }
        target_buckets = list(targets) if targets is not None else list(self.connections.keys())
        stale: list[tuple[str, WebSocket]] = []

        for bucket in target_buckets:
            sockets = list(self.connections.get(bucket, set()))
            for ws in sockets:
                try:
                    await ws.send_json(envelope)
                except Exception:
                    stale.append((bucket, ws))

        for bucket, ws in stale:
            self.connections.get(bucket, set()).discard(ws)


manager = ConnectionManager()


class JarvisState:
    """Shared reactive state synchronized across PC HUD, Phone Remote, and Watchers."""

    def __init__(self) -> None:
        self.awake: bool = False
        self.query: str = "yapay zeka ve teknoloji"
        self.news: list[dict[str, Any]] = []
        self.active_index: int = 0
        self.active_item: dict[str, Any] | None = None
        self.research: dict[str, Any] | None = None
        self.overlay_mode: str | None = None
        self.video_state: dict[str, Any] = {
            "active": False,
            "minimized": False,
            "url": get_default_video_url(),
            "title": "JARVIS Taktik Veri Akışı",
        }
        self.last_guest_alert_monotonic: float = 0.0
        self.user_queried_news: bool = False

    def snapshot(self) -> dict[str, Any]:
        ip = detect_local_ip()
        port = get_port()
        return {
            "awake": self.awake,
            "query": self.query,
            "news": self.news,
            "items": self.news,
            "active_index": self.active_index,
            "active_item": self.active_item,
            "research": self.research,
            "overlay_mode": self.overlay_mode,
            "video_state": self.video_state,
            "clients": manager.counts(),
            "local_ip": ip,
            "port": port,
            "hud_url": f"http://{ip}:{port}/hud",
            "remote_url": f"http://{ip}:{port}/remote",
        }


state = JarvisState()


async def broadcast_client_status() -> None:
    ip = detect_local_ip()
    port = get_port()
    await manager.broadcast(
        "CLIENT_STATUS",
        {
            "clients": manager.counts(),
            "local_ip": ip,
            "port": port,
            "hud_url": f"http://{ip}:{port}/hud",
            "remote_url": f"http://{ip}:{port}/remote",
        },
    )


async def speak_on_hud(text: str, sender: str = "server") -> dict[str, Any]:
    """Synthesize Turkish speech and emit SPEAK event to PC HUD."""
    tts_result = await generate_tts(text)
    await manager.broadcast(
        "SPEAK",
        {
            "text": tts_result["text"],
            "audio_url": tts_result["audio_url"],
            "voice": tts_result["voice"],
            "cached": tts_result["cached"],
        },
        targets=("hud",),
        sender=sender,
    )
    return tts_result


def _looks_like_implicit_topic(text: str) -> str | None:
    """Detect explicit short search intents like 'uzay ara' or 'yapay zeka bul'."""
    norm = normalize_ascii(text)
    if not norm:
        return None
    tokens = norm.split()
    if len(tokens) >= 2 and tokens[-1] in {"ara", "bul", "getir", "listele"}:
        raw_words = text.strip().split()
        topic = " ".join(raw_words[:-1]).strip(" .,!?:;")
        if len(topic) >= 2:
            return topic
    return None


async def dispatch_event(
    event_type: str,
    payload: dict[str, Any],
    sender: str = "system",
) -> dict[str, Any]:
    """Centralized dispatcher for all WebSocket & REST JARVIS events."""
    etype = event_type.upper().strip()

    if etype == "WAKE_UP":
        state.awake = True
        msg_text = "Sistemler aktif, sizi dinliyorum."
        await manager.broadcast(
            "WAKE_UP",
            {"awake": True, "message": msg_text},
            sender=sender,
        )
        tts = await speak_on_hud(msg_text, sender=sender)
        return {"event": "WAKE_UP", "awake": True, "tts": tts}

    if etype == "FETCH_NEWS":
        query = str(payload.get("query") or payload.get("q") or state.query or "gündem teknoloji").strip()
        state.user_queried_news = True
        items = await fetch_news(query)
        state.query = query
        state.news = items
        state.active_index = 0
        state.active_item = items[0] if items else None
        state.research = None

        result_payload = {
            "query": query,
            "items": items,
            "news": items,
            "active_index": 0,
            "active_item": state.active_item,
        }
        await manager.broadcast(
            "NEWS_RESULTS",
            result_payload,
            targets=("hud", "remote"),
            sender=sender,
        )
        speech_line = (
            f"{query} ile ilgili {len(items)} haber listelendi."
            if items
            else f"{query} ile ilgili güncel haber bulunamadı efendim."
        )
        await speak_on_hud(speech_line, sender=sender)
        return result_payload

    if etype == "SHOW_ON_HUD":
        item_type = str(payload.get("item_type") or "news").lower().strip()
        if item_type == "video":
            raw_item = payload.get("item") if isinstance(payload.get("item"), dict) else {}
            url = str(payload.get("url") or raw_item.get("url") or get_default_video_url()).strip()
            title = str(payload.get("title") or raw_item.get("title") or "JARVIS Taktik Veri Akışı").strip()
            state.overlay_mode = "video"
            state.video_state = {
                "active": True,
                "minimized": False,
                "url": url,
                "title": title,
            }
            video_item = {"url": url, "title": title, **raw_item}
            out_payload = {
                "item_type": "video",
                "index": 0,
                "item": video_item,
                "url": url,
                "title": title,
            }
            await manager.broadcast("SHOW_ON_HUD", out_payload, targets=("hud", "remote"), sender=sender)
            await manager.broadcast(
                "PLAY_VIDEO",
                {"url": url, "title": title, "minimized": False},
                targets=("hud", "remote"),
                sender=sender,
            )
            await speak_on_hud(f"Ekrana yansıtılıyor: {title}", sender=sender)
            return out_payload

        # Default: news spotlight projection
        incoming_item = payload.get("item") if isinstance(payload.get("item"), dict) else None
        raw_idx = payload.get("index")
        if raw_idx is None and incoming_item is not None:
            raw_idx = incoming_item.get("index")

        idx = state.active_index
        if raw_idx is not None:
            try:
                idx = int(raw_idx)
            except (TypeError, ValueError):
                idx = state.active_index

        if state.news:
            idx = max(0, min(idx, len(state.news) - 1))
            resolved_item = incoming_item or state.news[idx]
        else:
            idx = 0
            resolved_item = incoming_item or state.active_item or {
                "id": "news-0",
                "index": 0,
                "title": "Seçili Haber Kartı",
                "source": "JARVIS Veri Akışı",
                "published": "",
                "link": "",
                "summary": "",
            }

        state.active_index = idx
        state.active_item = resolved_item
        state.overlay_mode = "news"

        out_payload = {
            "item_type": "news",
            "index": idx,
            "active_index": idx,
            "item": resolved_item,
        }
        await manager.broadcast("SHOW_ON_HUD", out_payload, targets=("hud", "remote"), sender=sender)
        headline = str(resolved_item.get("title") or "Haber kartı")
        await speak_on_hud(f"Ekrana yansıtılıyor: {headline}", sender=sender)
        return out_payload

    if etype == "NAVIGATE_CARD":
        direction_raw = payload.get("direction")
        explicit_idx = payload.get("index") if direction_raw is None else None
        norm_dir = "right"

        if state.news:
            n = len(state.news)
            if explicit_idx is not None:
                try:
                    new_idx = int(explicit_idx) % n
                except (TypeError, ValueError):
                    new_idx = state.active_index % n
                norm_dir = "right" if new_idx >= state.active_index else "left"
            else:
                d = str(direction_raw or "right").lower().strip()
                if d in ("left", "prev", "previous", "sol", "geri"):
                    norm_dir = "left"
                    new_idx = (state.active_index - 1) % n
                else:
                    norm_dir = "right"
                    new_idx = (state.active_index + 1) % n
            state.active_index = new_idx
            state.active_item = state.news[new_idx]
        else:
            norm_dir = "left" if str(direction_raw or "").lower().strip() in ("left", "prev", "sol") else "right"
            state.active_index = 0

        nav_payload = {
            "direction": norm_dir,
            "active_index": state.active_index,
            "index": state.active_index,
            "item": state.active_item,
        }
        await manager.broadcast("NAVIGATE_CARD", nav_payload, targets=("hud", "remote"), sender=sender)
        return nav_payload

    if etype == "RESEARCH_DETAIL":
        target_item = payload.get("item") if isinstance(payload.get("item"), dict) else None
        raw_idx = payload.get("index")
        idx = state.active_index

        if raw_idx is not None:
            try:
                idx = int(raw_idx)
            except (TypeError, ValueError):
                idx = state.active_index

        if target_item is None and state.news:
            idx = idx % len(state.news)
            target_item = state.news[idx]
            state.active_index = idx
            state.active_item = target_item
        elif target_item is None:
            target_item = state.active_item or {}

        summary_data = await summarize_news_item_async(target_item)
        research_payload = {
            "item": target_item,
            "analysis": summary_data["analysis"],
            "used_llm": summary_data["used_llm"],
            "model": summary_data.get("model"),
            "index": idx,
        }
        state.overlay_mode = "research"
        state.research = research_payload

        await manager.broadcast("RESEARCH_DETAIL", research_payload, targets=("hud", "remote"), sender=sender)
        await speak_on_hud(summary_data["analysis"], sender=sender)
        return research_payload

    if etype == "PLAY_VIDEO":
        url = str(payload.get("url") or get_default_video_url()).strip() or get_default_video_url()
        title = str(payload.get("title") or "JARVIS Taktik Veri Akışı").strip() or "JARVIS Taktik Veri Akışı"
        state.overlay_mode = "video"
        state.video_state = {
            "active": True,
            "minimized": False,
            "url": url,
            "title": title,
        }
        video_payload = {
            "url": url,
            "title": title,
            "minimized": False,
        }
        await manager.broadcast("PLAY_VIDEO", video_payload, targets=("hud", "remote"), sender=sender)
        await speak_on_hud("Video oynatıcı başlatılıyor.", sender=sender)
        return video_payload

    if etype == "MINIMIZE_VIDEO":
        state.video_state["minimized"] = True
        min_payload = {
            "minimized": True,
            "video_state": state.video_state,
        }
        await manager.broadcast("MINIMIZE_VIDEO", min_payload, targets=("hud", "remote"), sender=sender)
        return min_payload

    if etype == "CLOSE_OVERLAY":
        state.overlay_mode = None
        state.research = None
        state.video_state = {
            "active": False,
            "minimized": False,
            "url": get_default_video_url(),
            "title": "JARVIS Taktik Veri Akışı",
        }
        close_payload = {"overlay_mode": None}
        await manager.broadcast("CLOSE_OVERLAY", close_payload, targets=("hud", "remote"), sender=sender)
        await speak_on_hud("Ekran temizlendi.", sender=sender)
        return close_payload

    if etype == "GUEST_DETECTED":
        cooldown_sec = float(os.getenv("JARVIS_GUEST_COOLDOWN", "12.0"))
        now_mono = time.monotonic()
        force = bool(payload.get("force", False))
        if not force and state.last_guest_alert_monotonic > 0 and (now_mono - state.last_guest_alert_monotonic) < cooldown_sec:
            remaining = round(cooldown_sec - (now_mono - state.last_guest_alert_monotonic), 1)
            return {"suppressed": True, "cooldown_remaining": remaining}

        state.last_guest_alert_monotonic = now_mono
        label = str(payload.get("label") or "guest").strip()
        try:
            confidence = round(float(payload.get("confidence", 0.92)), 2)
        except (TypeError, ValueError):
            confidence = 0.92
        alert_msg = "Sanırım bir misafirimiz var."

        guest_payload = {
            "label": label,
            "confidence": confidence,
            "message": alert_msg,
        }
        await manager.broadcast("GUEST_DETECTED", guest_payload, targets=("hud", "remote"), sender=sender)
        await speak_on_hud(alert_msg, sender=sender)
        return guest_payload

    if etype == "VOICE_COMMAND":
        raw_text = str(payload.get("text") or payload.get("command") or "").strip()
        parsed = parse_command(raw_text)
        intent = str(parsed.get("intent") or "UNKNOWN")

        implicit_topic = _looks_like_implicit_topic(raw_text) if intent == "UNKNOWN" else None
        if implicit_topic:
            intent = "FETCH_NEWS"
            parsed = {"intent": "FETCH_NEWS", "query": implicit_topic}

        transcript_payload = {
            "text": raw_text,
            "intent": intent,
            "parsed": parsed,
        }
        await manager.broadcast("TRANSCRIPT", transcript_payload, targets=("hud", "remote"), sender=sender)

        if intent == "WAKE_UP":
            res = await dispatch_event("WAKE_UP", {}, sender=sender)
        elif intent == "FETCH_NEWS":
            res = await dispatch_event("FETCH_NEWS", {"query": parsed.get("query", "gündem teknoloji")}, sender=sender)
        elif intent == "PLAY_VIDEO":
            res = await dispatch_event("PLAY_VIDEO", {}, sender=sender)
        elif intent == "MINIMIZE_VIDEO":
            res = await dispatch_event("MINIMIZE_VIDEO", {}, sender=sender)
        elif intent == "CLOSE_OVERLAY":
            res = await dispatch_event("CLOSE_OVERLAY", {}, sender=sender)
        elif intent == "NAVIGATE_CARD":
            res = await dispatch_event("NAVIGATE_CARD", {"direction": parsed.get("direction", "right")}, sender=sender)
        elif intent == "RESEARCH_DETAIL":
            res = await dispatch_event("RESEARCH_DETAIL", {}, sender=sender)
        else:
            fallback_msg = "Komutu anlayamadım efendim, tekrar eder misiniz?"
            res = await speak_on_hud(fallback_msg, sender=sender)

        return {"transcript": transcript_payload, "dispatched": res}

    logger.debug("Unhandled WS/API event type=%s payload=%s", etype, payload)
    return {"warning": f"Unhandled event type: {etype}"}


async def _preload_initial_news() -> None:
    """Preload default Turkish AI & technology RSS news on startup without blocking boot."""
    initial_query = "yapay zeka ve teknoloji"
    try:
        items = await fetch_news(initial_query)
        if not state.user_queried_news and items:
            state.query = initial_query
            state.news = items
            state.active_index = 0
            state.active_item = items[0]
            await manager.broadcast(
                "NEWS_RESULTS",
                {
                    "query": initial_query,
                    "items": items,
                    "news": items,
                    "active_index": 0,
                    "active_item": items[0],
                },
                targets=("hud", "remote"),
                sender="server",
            )
            logger.info("Preloaded %d news items for %r", len(items), initial_query)
    except Exception as exc:
        logger.warning("Initial news preload encountered error: %s", exc)


def _print_startup_banner() -> None:
    ip = detect_local_ip()
    port = get_port()
    width = 68
    border = "═" * width
    rows = [
        "  JARVIS HOLOGRAFİK HUD & ÇİFT EKRANLI AKILLI ASİSTAN AKTİF",
        f"  PC HUD (Yerel)      : http://localhost:{port}/hud",
        f"  PC HUD (Wi-Fi Ağ)   : http://{ip}:{port}/hud",
        f"  Telefon Kumanda URL : http://{ip}:{port}/remote",
        f"  API Sağlık Kontrolü : http://localhost:{port}/api/health",
    ]
    banner = (
        f"\n╔{border}╗\n"
        f"║{rows[0].ljust(width)}║\n"
        f"╠{border}╣\n"
        + "\n".join(f"║{r.ljust(width)}║" for r in rows[1:])
        + f"\n╚{border}╝\n"
    )
    print(banner, flush=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _print_startup_banner()
    preload_task = asyncio.create_task(_preload_initial_news())
    try:
        yield
    finally:
        if not preload_task.done():
            preload_task.cancel()


app = FastAPI(
    title="JARVIS Dual-Screen Holographic Assistant API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CommandRequest(BaseModel):
    text: str = Field(..., description="Türkçe sesli veya yazılı komut metni")


class TTSRequest(BaseModel):
    text: str = Field(..., description="Seslendirilecek Türkçe metin")
    broadcast: bool = Field(default=True, description="HUD ekranına SPEAK olayı gönderilsin mi")
    voice: str | None = Field(default=None, description="Opsiyonel Edge-TTS ses kimliği")


@app.get("/", include_in_schema=False)
async def root_redirect() -> RedirectResponse:
    return RedirectResponse(url="/hud/")


@app.get("/api/health")
async def api_health() -> dict[str, Any]:
    ip = detect_local_ip()
    port = get_port()
    return {
        "status": "ok",
        "local_ip": ip,
        "port": port,
        "hud_url": f"http://{ip}:{port}/hud",
        "hud_local_url": f"http://localhost:{port}/hud",
        "remote_url": f"http://{ip}:{port}/remote",
        "clients": manager.counts(),
    }


@app.get("/api/news")
async def api_news(
    q: str = Query(default="yapay zeka ve teknoloji", description="Aranacak haber konusu"),
    broadcast: bool = Query(default=True, description="Sonuçları bağlı ekranlara yayınla"),
) -> dict[str, Any]:
    clean_q = (q or "yapay zeka ve teknoloji").strip()
    state.user_queried_news = True
    items = await fetch_news(clean_q)
    state.query = clean_q
    state.news = items
    state.active_index = 0
    state.active_item = items[0] if items else None
    state.research = None

    if broadcast:
        await manager.broadcast(
            "NEWS_RESULTS",
            {
                "query": clean_q,
                "items": items,
                "news": items,
                "active_index": 0,
                "active_item": state.active_item,
            },
            targets=("hud", "remote"),
            sender="api",
        )

    return {
        "query": clean_q,
        "items": items,
        "active_index": 0,
    }


@app.post("/api/command")
async def api_command(req: CommandRequest) -> dict[str, Any]:
    result = await dispatch_event("VOICE_COMMAND", {"text": req.text}, sender="api")
    return {
        "status": "ok",
        "text": req.text,
        **result,
    }


@app.post("/api/stt")
async def api_stt(
    request: Request,
    execute: bool = Query(
        default=False,
        description="True ise tanınan komutu sunucuda hemen çalıştırır ve bağlı istemcilere yayınlar",
    ),
    audio: UploadFile | None = File(default=None),
) -> dict[str, Any]:
    wav_bytes = b""
    if audio is not None:
        wav_bytes = await audio.read()
    else:
        content_type = (request.headers.get("content-type") or "").lower()
        if "multipart/form-data" in content_type:
            form = await request.form()
            for field_val in form.values():
                if hasattr(field_val, "read"):
                    wav_bytes = await field_val.read()
                    break
        else:
            wav_bytes = await request.body()

    result = await transcribe_wav_bytes(wav_bytes, language="tr-TR")
    response: dict[str, Any] = {
        "ok": result["ok"],
        "text": result["text"],
        "error": result["error"],
    }

    if result["ok"] and execute:
        cmd_res = await dispatch_event("VOICE_COMMAND", {"text": result["text"]}, sender="api")
        transcript_info = cmd_res.get("transcript") if isinstance(cmd_res, dict) else {}
        response["intent"] = str((transcript_info or {}).get("intent") or "UNKNOWN")

    return response


@app.post("/api/tts")
async def api_tts(req: TTSRequest) -> dict[str, Any]:
    tts_res = await generate_tts(req.text, voice=req.voice)
    if req.broadcast:
        await manager.broadcast(
            "SPEAK",
            {
                "text": tts_res["text"],
                "audio_url": tts_res["audio_url"],
                "voice": tts_res["voice"],
                "cached": tts_res["cached"],
            },
            targets=("hud",),
            sender="api",
        )
    return {
        "text": tts_res["text"],
        "audio_url": tts_res["audio_url"],
        "voice": tts_res["voice"],
        "cached": tts_res["cached"],
    }


@app.websocket("/ws/{client_type}")
async def websocket_endpoint(websocket: WebSocket, client_type: str) -> None:
    bucket = await manager.connect(websocket, client_type)
    try:
        await manager.send_json(websocket, "STATE_SYNC", state.snapshot(), sender="server")
        await broadcast_client_status()

        while True:
            raw_message = await websocket.receive_text()
            try:
                msg = json.loads(raw_message)
            except json.JSONDecodeError:
                await manager.send_json(
                    websocket,
                    "ERROR",
                    {"message": "Invalid JSON payload"},
                    sender="server",
                )
                continue

            if not isinstance(msg, dict):
                continue

            event_type = str(msg.get("type") or "").upper().strip()
            if not event_type:
                continue

            if event_type == "PING":
                await manager.send_json(websocket, "PONG", {"ts": utc_now_iso()}, sender="server")
                continue

            payload = msg.get("payload") if isinstance(msg.get("payload"), dict) else msg
            sender = str(msg.get("sender") or bucket)
            await dispatch_event(event_type, payload, sender=sender)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("WebSocket loop error (client=%s): %s", bucket, exc)
    finally:
        manager.disconnect(websocket, bucket)
        await broadcast_client_status()


def _serve_spa_entry(directory: Path, title: str):
    index_file = directory / "index.html"
    if index_file.is_file():
        return FileResponse(index_file, media_type="text/html")
    return HTMLResponse(
        f"<!doctype html><html lang='tr'><head><meta charset='utf-8'><title>{title}</title></head>"
        f"<body style='background:#020813;color:#00e5ff;font-family:sans-serif;padding:2rem;'>"
        f"<h2>{title} hazırlanıyor...</h2></body></html>",
        status_code=200,
    )


# Explicit non-trailing-slash routes so both `/hud` and `/hud/` (and `/remote` & `/remote/`) return HTTP 200 directly
@app.get("/hud", include_in_schema=False)
async def serve_hud_no_slash():
    return _serve_spa_entry(HUD_DIR, "JARVIS HUD")


@app.get("/remote", include_in_schema=False)
async def serve_remote_no_slash():
    return _serve_spa_entry(REMOTE_DIR, "JARVIS Telefon Kumanda")


app.mount("/tts", StaticFiles(directory=str(TTS_CACHE_DIR)), name="tts")
app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
app.mount("/hud", StaticFiles(directory=str(HUD_DIR), html=True), name="hud")
app.mount("/remote", StaticFiles(directory=str(REMOTE_DIR), html=True), name="remote")


if __name__ == "__main__":
    uvicorn.run(
        "backend.main:app",
        host=os.getenv("JARVIS_HOST", "0.0.0.0"),
        port=get_port(),
        reload=False,
    )
