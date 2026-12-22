import asyncio
import hmac
import logging
import os
from typing import Optional

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from app.core.config import get_settings
from app.services.transcription import transcription_service

logger = logging.getLogger("meetdoc.api")
router = APIRouter(prefix="/api", tags=["transcription"])

MAX_CHUNK_BYTES = 12 * 1024 * 1024  # 12 MB per incremental chunk
ALLOWED_EXTENSIONS = {".webm", ".ogg", ".mp4", ".m4a", ".wav", ".mp3"}
ALLOWED_MIME_PREFIXES = ("audio/", "video/webm", "video/mp4", "application/ogg")
MAX_CONCURRENT_JOBS = int(os.getenv("MAX_CONCURRENT_JOBS", "3"))

_job_semaphore = asyncio.Semaphore(MAX_CONCURRENT_JOBS)


def verify_worker_key(x_worker_key: Optional[str]):
    settings = get_settings()
    if not settings.worker_api_key:
        if settings.environment.lower() == "production":
            raise HTTPException(
                status_code=503,
                detail="Worker authentication is not configured.",
            )
        return

    if not x_worker_key or not hmac.compare_digest(x_worker_key, settings.worker_api_key):
        raise HTTPException(status_code=401, detail="Invalid or missing worker API key.")


def validate_and_pick_extension(filename: Optional[str], content_type: Optional[str]) -> str:
    safe_base = os.path.basename(filename or "chunk.webm")
    ext = os.path.splitext(safe_base)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio file extension.",
        )

    mime = (content_type or "").lower().split(";")[0].strip()
    if mime and not any(mime.startswith(p) for p in ALLOWED_MIME_PREFIXES):
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio MIME type.",
        )

    return ext


@router.post("/transcribe")
async def transcribe_chunk(
    audio: UploadFile = File(...),
    language: str = Form("auto"),
    meeting_id: str = Form(""),
    speaker_id: str = Form(""),
    speaker_name: str = Form(""),
    start_time: float = Form(0.0),
    end_time: float = Form(0.0),
    x_worker_key: Optional[str] = Header(default=None),
):
    verify_worker_key(x_worker_key)
    safe_ext = validate_and_pick_extension(audio.filename, audio.content_type)

    audio_bytes = await audio.read(MAX_CHUNK_BYTES + 1)
    if len(audio_bytes) > MAX_CHUNK_BYTES:
        raise HTTPException(status_code=413, detail="Audio chunk exceeds maximum allowed size (12 MB).")

    safe_lang = language.lower().strip()
    if safe_lang not in {"auto", "en", "hi", "hinglish"}:
        safe_lang = "auto"

    try:
        async with _job_semaphore:
            result = await asyncio.wait_for(
                asyncio.to_thread(
                    transcription_service.transcribe_bytes,
                    audio_bytes=audio_bytes,
                    filename=f"chunk{safe_ext}",
                    language=safe_lang,
                ),
                timeout=40.0,
            )
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="Transcription request timed out.") from exc
    except RuntimeError as exc:
        logger.error("Transcription service runtime error: %s", exc)
        raise HTTPException(status_code=503, detail="Transcription service is temporarily unavailable.") from exc
    except Exception:
        logger.exception("Unexpected transcription error")
        # Never leak internal Python tracebacks or filesystem paths to clients
        raise HTTPException(status_code=500, detail="Transcription failed.")

    return {
        "success": True,
        "meetingId": meeting_id,
        "speakerId": speaker_id,
        "speakerName": speaker_name,
        "startTime": start_time,
        "endTime": end_time or (start_time + result.get("duration", 0.0)),
        "isFinal": True,
        **result,
    }
