import os
from functools import lru_cache


class Settings:
    port: int = int(os.getenv("PORT", "8000"))
    environment: str = os.getenv("ENVIRONMENT", "development")
    allowed_origins: list[str] = [
        o.strip()
        for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:5000").split(",")
        if o.strip()
    ]
    worker_api_key: str = os.getenv("WORKER_API_KEY", "")

    # ASR settings (CPU-friendly defaults; override for GPU in production)
    asr_provider: str = os.getenv("ASR_PROVIDER", "faster-whisper").lower()
    whisper_model: str = os.getenv("WHISPER_MODEL", "small")
    asr_device: str = os.getenv("ASR_DEVICE", "cpu")  # cpu | cuda | auto
    asr_compute_type: str = os.getenv("ASR_COMPUTE_TYPE", "int8")  # int8 | float16 | float32
    beam_size: int = int(os.getenv("ASR_BEAM_SIZE", "3"))

    # Optional Gemini key for Phase 5
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
