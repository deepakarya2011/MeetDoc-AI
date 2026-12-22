import asyncio
import base64
import hashlib
import hmac
import json
import logging
import time
import uuid
from typing import Optional

import numpy as np
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.config import get_settings
from app.services.transcription import SAMPLE_RATE, transcription_service

logger = logging.getLogger("meetdoc.ws")
ws_router = APIRouter()

# Streaming audio parameters (16kHz mono Int16 PCM)
MAX_FRAME_BYTES = 64 * 1024  # 64 KB safety cap per WS frame
MAX_BUFFER_SECONDS = 14.0  # Finalize segment automatically after 14s continuous speech
MAX_BUFFER_SAMPLES = int(SAMPLE_RATE * MAX_BUFFER_SECONDS)
MIN_PARTIAL_SAMPLES = int(SAMPLE_RATE * 0.45)  # First partial after ~450ms of speech
SILENCE_RMS_THRESHOLD = 0.012  # Energy VAD threshold (normalized float32 [-1, 1])
SILENCE_FINALIZE_SECONDS = 0.85  # Finalize sentence after ~850ms pause
PARTIAL_INTERVAL_SECONDS = 0.55  # Emit rolling partial update roughly every 550ms
OVERLAP_SECONDS = 0.25  # Keep tiny leading context before speech onset

_infer_semaphore = asyncio.Semaphore(2)


def verify_stream_ticket(ticket: Optional[str]) -> Optional[dict]:
    """
    Verifies a short-lived HMAC-SHA256 signed ticket issued by the Node.js backend.
    Prevents exposing WORKER_API_KEY in frontend code and prevents speaker impersonation.
    """
    settings = get_settings()
    if not settings.worker_api_key:
        if settings.environment.lower() == "production":
            return None
        # Local dev without shared secret: accept structured base64 JSON payload if present
        if not ticket or "." not in ticket:
            return {"speakerId": "dev", "speakerName": "Dev Speaker", "language": "auto"}
        try:
            payload_b64 = ticket.split(".", 1)[0]
            pad = "=" * (-len(payload_b64) % 4)
            return json.loads(base64.urlsafe_b64decode(payload_b64 + pad).decode("utf-8"))
        except Exception:
            return None

    if not ticket or "." not in ticket:
        return None

    try:
        payload_b64, sig_b64 = ticket.split(".", 1)
        expected_sig = hmac.new(
            settings.worker_api_key.encode("utf-8"),
            payload_b64.encode("utf-8"),
            hashlib.sha256,
        ).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).rstrip(b"=").decode("ascii")
        if not hmac.compare_digest(sig_b64, expected_b64):
            return None

        pad = "=" * (-len(payload_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(payload_b64 + pad).decode("utf-8"))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None


def compute_rms(samples: np.ndarray) -> float:
    if samples.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(samples * samples)))


@ws_router.websocket("/ws/transcribe")
async def websocket_transcribe(
    websocket: WebSocket,
    ticket: Optional[str] = Query(default=None),
):
    claims = verify_stream_ticket(ticket)
    if not claims:
        await websocket.close(code=1008, reason="Unauthorized stream ticket")
        return

    await websocket.accept()

    speaker_id = str(claims.get("speakerId", ""))
    speaker_name = str(claims.get("speakerName", "Participant"))
    room_code = str(claims.get("roomCode", ""))
    language = str(claims.get("language", "auto")).lower()
    if language not in {"auto", "en", "hi", "hinglish"}:
        language = "auto"

    # In-memory rolling utterance state (NO audio is ever written to disk)
    pre_roll = np.zeros(0, dtype=np.float32)
    buffer = np.zeros(0, dtype=np.float32)
    in_speech = False
    segment_id = ""
    segment_start_ts = 0.0
    last_voice_time = 0.0
    last_partial_time = 0.0
    last_partial_text = ""
    meeting_start_ms = float(claims.get("meetingStartMs") or (time.time() * 1000))

    async def send_json(payload: dict):
        await websocket.send_text(json.dumps(payload, ensure_ascii=False))

    await send_json(
        {
            "type": "ready",
            "language": language,
            "speakerId": speaker_id,
            "roomCode": room_code,
        }
    )

    async def emit_transcript(is_final: bool):
        nonlocal buffer, in_speech, segment_id, last_partial_text, last_partial_time
        if buffer.size < MIN_PARTIAL_SAMPLES and not is_final:
            return
        if buffer.size == 0:
            return

        snapshot = buffer.copy()
        current_seg_id = segment_id or f"{speaker_id}-{uuid.uuid4().hex[:10]}"
        start_time = max(0.0, segment_start_ts - (meeting_start_ms / 1000.0))
        end_time = start_time + (snapshot.size / SAMPLE_RATE)

        if is_final:
            # Clear utterance buffer immediately so incoming frames start cleanly
            buffer = np.zeros(0, dtype=np.float32)
            in_speech = False
            segment_id = ""
            last_partial_text = ""

        try:
            async with _infer_semaphore:
                result = await asyncio.to_thread(
                    transcription_service.transcribe_pcm_array,
                    snapshot,
                    language,
                    is_final,
                )
        except Exception as exc:
            logger.warning("Streaming inference error: %s", exc)
            await send_json({"type": "error", "message": "Temporary transcription error"})
            return

        text = (result.get("text") or "").strip()
        if not text:
            return

        if not is_final:
            if text == last_partial_text:
                return
            last_partial_text = text
            last_partial_time = time.time()

        await send_json(
            {
                "type": "final" if is_final else "partial",
                "segmentId": current_seg_id,
                "speakerId": speaker_id,
                "speakerName": speaker_name,
                "text": text,
                "language": result.get("language", language),
                "detectedLanguage": result.get("detected_language"),
                "startTime": round(start_time, 2),
                "endTime": round(end_time, 2),
                "processingMs": result.get("processing_ms", 0),
                "isFinal": is_final,
            }
        )

    try:
        while True:
            message = await websocket.receive()

            if message.get("type") == "websocket.disconnect":
                break

            # Control JSON messages (language change / flush / ping)
            if "text" in message and message["text"]:
                try:
                    ctrl = json.loads(message["text"])
                except json.JSONDecodeError:
                    continue
                action = ctrl.get("type")
                if action == "config":
                    next_lang = str(ctrl.get("language", language)).lower()
                    if next_lang in {"auto", "en", "hi", "hinglish"}:
                        language = next_lang
                elif action == "flush" and in_speech and buffer.size > 0:
                    await emit_transcript(is_final=True)
                elif action == "ping":
                    await send_json({"type": "pong"})
                continue

            raw_bytes = message.get("bytes")
            if not raw_bytes:
                continue
            if len(raw_bytes) > MAX_FRAME_BYTES:
                continue

            # Decode Int16 little-endian PCM frame -> float32 [-1, 1]
            samples = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
            if samples.size == 0:
                continue

            rms = compute_rms(samples)
            now = time.time()

            if rms >= SILENCE_RMS_THRESHOLD:
                if not in_speech:
                    in_speech = True
                    segment_id = f"{speaker_id}-{int(now * 1000)}"
                    segment_start_ts = max(0.0, now - (pre_roll.size / SAMPLE_RATE))
                    buffer = np.concatenate([pre_roll, samples]) if pre_roll.size else samples
                    last_partial_time = 0.0
                    last_partial_text = ""
                else:
                    buffer = np.concatenate([buffer, samples])
                last_voice_time = now
            else:
                # Keep short rolling pre-roll so word onsets are never clipped
                overlap_len = int(SAMPLE_RATE * OVERLAP_SECONDS)
                pre_roll = np.concatenate([pre_roll, samples])[-overlap_len:]
                if in_speech:
                    buffer = np.concatenate([buffer, samples])

            # Progressive partial emission while speaking
            if (
                in_speech
                and buffer.size >= MIN_PARTIAL_SAMPLES
                and (now - last_partial_time) >= PARTIAL_INTERVAL_SECONDS
            ):
                await emit_transcript(is_final=False)

            # Finalize on natural pause OR max utterance window
            if in_speech and (
                (now - last_voice_time) >= SILENCE_FINALIZE_SECONDS
                or buffer.size >= MAX_BUFFER_SAMPLES
            ):
                await emit_transcript(is_final=True)

    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("WebSocket transcription session error")
    finally:
        # Clear in-memory audio buffers immediately on disconnect
        buffer = np.zeros(0, dtype=np.float32)
        pre_roll = np.zeros(0, dtype=np.float32)
