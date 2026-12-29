"""Server-side Turkish PCM WAV Speech-to-Text helper for JARVIS HUD."""

from __future__ import annotations

import asyncio
import io
import logging
from typing import Any
import wave

import speech_recognition as sr

logger = logging.getLogger("jarvis.stt")


def _has_valid_wav_header(wav_bytes: bytes) -> bool:
    """Verify non-empty RIFF/WAVE PCM structure without external binaries."""
    if not wav_bytes or len(wav_bytes) < 44:
        return False
    if wav_bytes[:4] != b"RIFF" or wav_bytes[8:12] != b"WAVE":
        return False
    try:
        with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
            if wf.getnchannels() < 1 or wf.getsampwidth() < 1 or wf.getframerate() <= 0:
                return False
            if wf.getnframes() <= 0:
                return False
    except (wave.Error, EOFError, OSError):
        return False
    return True


def _transcribe_sync(wav_bytes: bytes, language: str = "tr-TR") -> dict[str, Any]:
    """Synchronous worker executed inside asyncio.to_thread."""
    recognizer = sr.Recognizer()
    recognizer.dynamic_energy_threshold = True

    try:
        with sr.AudioFile(io.BytesIO(wav_bytes)) as source:
            audio_data = recognizer.record(source)
    except (wave.Error, EOFError, ValueError, OSError):
        return {"ok": False, "text": "", "error": "Gecersiz ses verisi"}

    try:
        text = recognizer.recognize_google(audio_data, language=language)
    except sr.UnknownValueError:
        return {"ok": False, "text": "", "error": "Ses net anlasilamadi"}
    except sr.RequestError as e:
        logger.warning("Google STT request error: %s", e)
        return {"ok": False, "text": "", "error": f"STT servis hatasi: {e}"}
    except Exception as e:
        logger.warning("Unexpected STT error: %s", e)
        return {"ok": False, "text": "", "error": f"STT servis hatasi: {e}"}

    cleaned = text.strip() if isinstance(text, str) else ""
    if not cleaned:
        return {"ok": False, "text": "", "error": "Ses net anlasilamadi"}

    return {"ok": True, "text": cleaned, "error": None}


async def transcribe_wav_bytes(wav_bytes: bytes, language: str = "tr-TR") -> dict[str, Any]:
    """Transcribe raw 16-bit PCM WAV bytes to text (default Turkish tr-TR)."""
    if isinstance(wav_bytes, (bytearray, memoryview)):
        wav_bytes = bytes(wav_bytes)

    if not isinstance(wav_bytes, bytes) or not _has_valid_wav_header(wav_bytes):
        return {"ok": False, "text": "", "error": "Gecersiz ses verisi"}

    return await asyncio.to_thread(_transcribe_sync, wav_bytes, language)
