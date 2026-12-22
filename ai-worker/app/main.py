import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

load_dotenv()

from app.api.routes import router as api_router
from app.api.ws import ws_router
from app.core.config import get_settings
from app.services.transcription import transcription_service

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

settings = get_settings()

app = FastAPI(
    title="MeetDoc AI Worker",
    description="Incremental multilingual speech-to-text (English, Hindi, Hinglish) and AI meeting intelligence service.",
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
app.include_router(ws_router)


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": "meetdoc-ai-worker",
        "environment": settings.environment,
        "auth_required": bool(settings.worker_api_key),
        "asr": transcription_service.status(),
        "gemini_configured": bool(settings.gemini_api_key),
    }
