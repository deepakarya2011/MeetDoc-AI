import os
import json
import httpx


async def generate_summary_with_gemini(transcript_text: str, meeting_title: str) -> dict:
    """
    Modular Gemini API summary helper for the Python AI Worker.
    Can be called by scheduled background jobs or external orchestrators.
    """
    api_key = os.getenv("GEMINI_API_KEY", "")
    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured in ai-worker/.env")

    endpoint = (
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        f"?key={api_key}"
    )

    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": (
                            f"Summarize this meeting titled '{meeting_title}' strictly from the transcript. "
                            f"Return JSON with executiveSummary, shortSummary, detailedSummary, "
                            f"highlights, keyDecisions, unresolvedQuestions, nextSteps.\n\n{transcript_text}"
                        )
                    }
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }

    async with httpx.AsyncClient(timeout=45.0) as client:
        res = await client.post(endpoint, json=payload)
        res.raise_for_status()
        data = res.json()
        raw = data["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(raw)
