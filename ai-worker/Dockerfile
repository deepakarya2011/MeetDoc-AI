FROM python:3.11-slim

WORKDIR /app

# ffmpeg is required by faster-whisper/av for decoding WebM/Opus audio chunks
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

ENV PORT=8000
ENV ASR_DEVICE=cpu
ENV ASR_COMPUTE_TYPE=int8
ENV WHISPER_MODEL=small

EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
