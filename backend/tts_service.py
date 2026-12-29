"""Async Edge-TTS Service with SHA-256 MP3 Caching for JARVIS HUD."""

from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import re
from pathlib import Path
from typing import Any

import edge_tts

logger = logging.getLogger("jarvis.tts")

TTS_CACHE_DIR = Path(__file__).resolve().parent / "tts_cache"
TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_VOICE = "tr-TR-AhmetNeural"
_KEY_LOCKS: dict[str, asyncio.Lock] = {}


def get_configured_voice(voice: str | None = None) -> str:
    """Return explicit voice, env JARVIS_TTS_VOICE, or default tr-TR-AhmetNeural."""
    return (voice or os.getenv("JARVIS_TTS_VOICE", DEFAULT_VOICE)).strip() or DEFAULT_VOICE


def _normalize_tts_text(text: str) -> str:
    """Clean text for natural Turkish speech synthesis."""
    cleaned = re.sub(r"\s+", " ", (text or "")).strip()
    # Cap excessively long text so TTS never stalls
    if len(cleaned) > 750:
        cleaned = cleaned[:747].rsplit(" ", 1)[0] + "..."
    return cleaned


def compute_cache_hash(voice: str, text: str) -> str:
    """Compute deterministic SHA-256 cache filename hash for (voice, text)."""
    payload = f"{voice}::{text}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


async def generate_tts(text: str, voice: str | None = None, timeout: float = 12.0) -> dict[str, Any]:
    """
    Synthesize Turkish speech MP3 with edge-tts, caching on disk under backend/tts_cache/.

    Returns:
        {"text": str, "audio_url": str | None, "voice": str, "cached": bool}
    """
    cleaned_text = _normalize_tts_text(text)
    used_voice = get_configured_voice(voice)

    if not cleaned_text:
        return {
            "text": "",
            "audio_url": None,
            "voice": used_voice,
            "cached": False,
        }

    digest = compute_cache_hash(used_voice, cleaned_text)
    filename = f"{digest}.mp3"
    target_path = TTS_CACHE_DIR / filename
    audio_url = f"/tts/{filename}"

    if target_path.exists() and target_path.stat().st_size > 128:
        return {
            "text": cleaned_text,
            "audio_url": audio_url,
            "voice": used_voice,
            "cached": True,
        }

    lock = _KEY_LOCKS.setdefault(digest, asyncio.Lock())
    async with lock:
        if target_path.exists() and target_path.stat().st_size > 128:
            return {
                "text": cleaned_text,
                "audio_url": audio_url,
                "voice": used_voice,
                "cached": True,
            }

        tmp_path = TTS_CACHE_DIR / f".{digest}.{os.getpid()}.tmp.mp3"
        rate = os.getenv("JARVIS_TTS_RATE", "+4%")
        pitch = os.getenv("JARVIS_TTS_PITCH", "-2Hz")

        try:
            TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
            communicate = edge_tts.Communicate(
                text=cleaned_text,
                voice=used_voice,
                rate=rate,
                pitch=pitch,
            )
            await asyncio.wait_for(communicate.save(str(tmp_path)), timeout=timeout)

            if not tmp_path.exists() or tmp_path.stat().st_size <= 128:
                raise RuntimeError("edge-tts produced an empty audio file")

            tmp_path.replace(target_path)
            return {
                "text": cleaned_text,
                "audio_url": audio_url,
                "voice": used_voice,
                "cached": False,
            }
        except Exception as exc:
            logger.warning("Edge-TTS synthesis unavailable (%s). Frontend will fallback to Web Speech.", exc)
            try:
                if tmp_path.exists():
                    tmp_path.unlink()
            except OSError:
                pass
            return {
                "text": cleaned_text,
                "audio_url": None,
                "voice": used_voice,
                "cached": False,
            }
        finally:
            if len(_KEY_LOCKS) > 512:
                _KEY_LOCKS.pop(digest, None)


async def synthesize_speech(text: str, voice: str | None = None) -> str | None:
    """Convenience wrapper returning only audio_url ('/tts/<hash>.mp3') or None."""
    result = await generate_tts(text=text, voice=voice)
    return result.get("audio_url")
