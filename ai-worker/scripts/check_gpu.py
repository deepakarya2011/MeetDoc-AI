"""
Verify CUDA GPU acceleration and Faster-Whisper model loading on Windows.
Usage:
    python scripts/check_gpu.py
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv

load_dotenv()

from app.services.transcription import transcription_service


def main():
    print("=== MeetDoc AI Worker — GPU Verification ===")
    try:
        import ctranslate2

        cuda_count = ctranslate2.get_cuda_device_count()
        print(f"CUDA devices detected : {cuda_count}")
        if cuda_count > 0:
            types = sorted(ctranslate2.get_supported_compute_types("cuda"))
            print(f"CUDA compute types    : {', '.join(types)}")
    except Exception as exc:
        print(f"ctranslate2 probe err : {exc}")

    t0 = time.time()
    print(f"Configured model      : {transcription_service.settings.whisper_model}")
    print(f"Configured device     : {transcription_service.settings.asr_device}")
    print(f"Configured compute    : {transcription_service.settings.asr_compute_type}")
    print("Loading Faster-Whisper model (first run downloads weights)...")

    try:
        transcription_service.get_model()
        elapsed = round(time.time() - t0, 2)
        st = transcription_service.status()
        print(f"\nREADY in {elapsed}s")
        print(f"Active device         : {st['device']}")
        print(f"Active compute type   : {st['compute_type']}")
        print(f"CPU fallback used     : {st['fallback_used']}")
    except Exception as exc:
        print(f"\nFAILED: {exc}")
        sys.exit(1)


if __name__ == "__main__":
    main()
