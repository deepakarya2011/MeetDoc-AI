import logging
import os
import tempfile
import threading
import time
from typing import Optional

import numpy as np

from app.core.config import get_settings

logger = logging.getLogger("meetdoc.transcription")

# Language-specific prompts preserve exact script fidelity without translating.
LANGUAGE_PROMPTS = {
    "hinglish": (
        "Bhai mujhe ek website banani hai using React. "
        "Aaj humein backend API complete karna hai aur dashboard design kal tak ready ho jayega. "
        "Write Hindi words in Roman English script only, never Devanagari."
    ),
    "hi": (
        "यह एक सामान्य हिंदी बैठक की बातचीत है। "
        "कृपया हिंदी शब्दों को देवनागरी लिपि में और अंग्रेज़ी तकनीकी शब्दों को वैसे ही लिखें।"
    ),
    "en": "Clear meeting conversation in English about software engineering, product, and design.",
}

SUPPORTED_LANG_MAP = {
    "auto": None,
    "en": "en",
    "hi": "hi",
    # For Hinglish, biasing Whisper with language="en" + Roman Hinglish prompt keeps Roman script
    # instead of converting Hindi words into Devanagari.
    "hinglish": "en",
}

SAMPLE_RATE = 16000


class TranscriptionService:
    """
    Reusable Faster-Whisper instance supporting BOTH:
      1. Zero-disk in-memory 16kHz float32 numpy streaming inference (WebSocket)
      2. Incremental HTTP chunk fallback (kept for backwards compatibility)
    """

    def __init__(self):
        self.settings = get_settings()
        self._model = None
        self._lock = threading.Lock()
        self._load_error: Optional[str] = None
        self._loaded_at: Optional[float] = None
        self._active_device: Optional[str] = None
        self._active_compute_type: Optional[str] = None
        self._fallback_used: bool = False

    def _resolve_device_and_compute(self) -> tuple[str, str]:
        req_device = self.settings.asr_device
        req_compute = self.settings.asr_compute_type

        if req_device == "auto":
            try:
                import ctranslate2

                if ctranslate2.get_cuda_device_count() > 0:
                    supported = ctranslate2.get_supported_compute_types("cuda")
                    if req_compute != "auto" and req_compute in supported:
                        return "cuda", req_compute
                    if "float16" in supported:
                        return "cuda", "float16"
                    if "int8_float16" in supported:
                        return "cuda", "int8_float16"
                    return "cuda", "float32"
            except Exception as exc:
                logger.warning("CUDA probe failed, using CPU: %s", exc)
            return "cpu", "int8" if req_compute == "auto" else req_compute

        if req_compute == "auto":
            return req_device, "float16" if req_device == "cuda" else "int8"
        return req_device, req_compute

    def status(self) -> dict:
        return {
            "provider": self.settings.asr_provider,
            "model": self.settings.whisper_model,
            "configured_device": self.settings.asr_device,
            "configured_compute_type": self.settings.asr_compute_type,
            "device": self._active_device or self.settings.asr_device,
            "compute_type": self._active_compute_type or self.settings.asr_compute_type,
            "fallback_used": self._fallback_used,
            "model_loaded": self._model is not None,
            "streaming_enabled": True,
            "load_error": self._load_error,
        }

    def get_model(self):
        if self._model is not None:
            return self._model

        with self._lock:
            if self._model is not None:
                return self._model

            if self.settings.asr_provider == "faster-whisper":
                from faster_whisper import WhisperModel

                device, compute_type = self._resolve_device_and_compute()
                try:
                    logger.info(
                        "Loading reusable faster-whisper model=%s device=%s compute_type=%s",
                        self.settings.whisper_model,
                        device,
                        compute_type,
                    )
                    self._model = WhisperModel(
                        self.settings.whisper_model,
                        device=device,
                        compute_type=compute_type,
                    )
                    self._active_device = device
                    self._active_compute_type = compute_type
                    self._fallback_used = False
                    self._loaded_at = time.time()
                    self._load_error = None
                    logger.info("Faster-whisper loaded on %s (%s).", device, compute_type)
                    return self._model
                except Exception as exc:
                    if device == "cuda":
                        logger.warning(
                            "CUDA initialization failed (%s). Falling back to CPU (int8)...",
                            exc,
                        )
                        try:
                            self._model = WhisperModel(
                                self.settings.whisper_model,
                                device="cpu",
                                compute_type="int8",
                            )
                            self._active_device = "cpu"
                            self._active_compute_type = "int8"
                            self._fallback_used = True
                            self._loaded_at = time.time()
                            self._load_error = None
                            logger.info("Faster-whisper loaded on CPU fallback (int8).")
                            return self._model
                        except Exception as cpu_exc:
                            self._load_error = str(cpu_exc)
                            logger.exception("CPU fallback model load failed")
                            raise RuntimeError("ASR model failed to load on both GPU and CPU.") from cpu_exc

                    self._load_error = str(exc)
                    logger.exception("Failed to load faster-whisper model")
                    raise RuntimeError("ASR model failed to load.") from exc

            raise RuntimeError(f"Unsupported ASR_PROVIDER '{self.settings.asr_provider}'.")

    def transcribe_pcm_array(
        self,
        audio_float32: np.ndarray,
        language: str = "auto",
        is_final: bool = False,
    ) -> dict:
        """
        Zero-disk, low-latency inference directly from 16kHz mono float32 PCM numpy array.
        Uses beam_size=1 for fast partial captions and higher beam_size for finalized text.
        """
        if audio_float32 is None or audio_float32.size < int(SAMPLE_RATE * 0.25):
            return {
                "text": "",
                "language": language,
                "detected_language": None,
                "confidence": 0.0,
                "duration": 0.0,
                "processing_ms": 0,
                "skipped": True,
            }

        t0 = time.time()
        model = self.get_model()
        lang_key = (language or "auto").lower()
        whisper_lang = SUPPORTED_LANG_MAP.get(lang_key, None)
        initial_prompt = LANGUAGE_PROMPTS.get(lang_key)

        beam = self.settings.beam_size if is_final else 1

        segments, info = model.transcribe(
            audio_float32,
            task="transcribe",
            language=whisper_lang,
            beam_size=beam,
            best_of=beam,
            temperature=0.0,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 280},
            initial_prompt=initial_prompt,
            condition_on_previous_text=False,
            no_speech_threshold=0.55,
        )

        collected = []
        for seg in segments:
            cleaned = (seg.text or "").strip()
            if cleaned:
                collected.append(cleaned)

        full_text = " ".join(collected).strip()
        detected_lang = getattr(info, "language", None) or (whisper_lang or "en")
        lang_prob = float(getattr(info, "language_probability", 0.0) or 0.0)
        duration = float(audio_float32.size / SAMPLE_RATE)

        return {
            "text": full_text,
            "language": "hinglish" if lang_key == "hinglish" else detected_lang,
            "detected_language": detected_lang,
            "confidence": round(lang_prob, 3),
            "duration": round(duration, 2),
            "processing_ms": int((time.time() - t0) * 1000),
            "skipped": not bool(full_text),
        }

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str = "chunk.webm",
        language: str = "auto",
    ) -> dict:
        """Backwards-compatible HTTP file chunk transcription."""
        if not audio_bytes or len(audio_bytes) < 512:
            return {
                "text": "",
                "language": language,
                "detected_language": None,
                "confidence": 0.0,
                "duration": 0.0,
                "skipped": True,
                "reason": "audio_too_short",
            }

        t0 = time.time()
        suffix = os.path.splitext(filename)[1] or ".webm"
        tmp_path = None

        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(audio_bytes)
                tmp_path = tmp.name

            model = self.get_model()
            lang_key = (language or "auto").lower()
            whisper_lang = SUPPORTED_LANG_MAP.get(lang_key, None)
            initial_prompt = LANGUAGE_PROMPTS.get(lang_key)

            segments, info = model.transcribe(
                tmp_path,
                task="transcribe",
                language=whisper_lang,
                beam_size=self.settings.beam_size,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 400},
                initial_prompt=initial_prompt,
                condition_on_previous_text=False,
            )

            collected = [seg.text.strip() for seg in segments if (seg.text or "").strip()]
            full_text = " ".join(collected).strip()
            detected_lang = getattr(info, "language", None) or (whisper_lang or "en")
            lang_prob = float(getattr(info, "language_probability", 0.0) or 0.0)
            duration = float(getattr(info, "duration", 0.0) or 0.0)

            return {
                "text": full_text,
                "language": "hinglish" if lang_key == "hinglish" else detected_lang,
                "detected_language": detected_lang,
                "confidence": round(lang_prob, 3),
                "duration": round(duration, 2),
                "processing_ms": int((time.time() - t0) * 1000),
                "skipped": not bool(full_text),
                "reason": None if full_text else "no_speech_detected",
            }
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass


transcription_service = TranscriptionService()
