# MeetDoc AI

**Tagline:** *"Every Conversation Matters. Every Detail Remembered."*

MeetDoc AI is a full-stack AI-powered video conferencing and meeting intelligence SaaS platform with **real-time LiveKit video calling**, **Google Meet-style WebSocket live transcription** (English, Hindi, Hinglish), **text-only WhatsApp-style conversation history**, **guest login**, and a **Gemini-powered AI meeting assistant**.

> **Privacy Note:** MeetDoc AI does **not** record or store meeting audio or video. It stores text transcripts and meeting metadata only.

---

## Architecture

```
Meetdoc/
├── frontend/    # React 18 + Vite + Tailwind CSS + Framer Motion + LiveKit React (Vercel)
├── backend/     # Node.js + Express + MongoDB native driver + LiveKit Server SDK (Render / Railway)
└── ai-worker/   # Python + FastAPI + WebSocket Streaming Faster-Whisper (Render / Railway)
```

> **Important:** Deploying `frontend/` on **Vercel** hosts only the static React app. Deploy `backend/` and `ai-worker/` separately on **Render** or **Railway**.

---

## Implemented Features

- **Authentication & Guest Login:** Sign Up, Login, Google OAuth, Forgot/Reset Password (with `tokenVersion` session revocation), Profile Setup & Cloudinary Avatar Upload, **Continue as Guest** (short-lived 2h `HttpOnly` cookie, least-privilege guest portal & room access).
- **Dashboard & Meetings:** Instant/scheduled meeting creation, private room invite links, meeting details, participant tracking, host controls.
- **Live Video Calling (LiveKit):** Responsive multi-participant video grid, bidirectional audio with autoplay recovery, camera/mic/screen share, raise hand, layout switcher, vertical speaker volume slider, real-time Data Channel chat persisted in MongoDB.
- **Real-Time Streaming Transcription:** Browser captures 16kHz mono PCM frames (cloned mic track — never interferes with LiveKit audio) → authenticated WebSocket (`POST /api/meetings/:id/transcripts/stream-ticket` HMAC ticket) → FastAPI + reusable Faster-Whisper rolling-window inference (partial + final captions, English / Hindi Devanagari / Roman-script Hinglish / Auto).
- **Meeting History & Exports:** WhatsApp-style conversation archive, filters, global search, PDF / TXT / JSON exports.
- **AI Meeting Intelligence (Gemini):** Executive, short, detailed & speaker-wise summaries, decisions, action items CRUD, follow-up email drafts, and grounded cross-meeting Q&A with clickable source references.
- **Security Hardening:** `HttpOnly` cookies (no `localStorage` tokens), CSRF Origin check, NoSQL operator sanitization, magic-byte avatar validation, rate limiting, Helmet CSP/HSTS, account deletion (`DELETE /api/users/me`), public `/privacy` and `/terms` pages. See [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

---

## Local Development

### 1. Backend (`http://localhost:5000`)
```bash
cd backend
cp .env.example .env
# Fill MONGODB_URI, JWT_SECRET, CLIENT_URL, LIVEKIT_*, GEMINI_API_KEY, AI_WORKER_URL, AI_WORKER_KEY
npm install
npm run dev
```

### 2. AI Worker (`http://localhost:8000`)
```bash
cd ai-worker
cp .env.example .env
# Set WORKER_API_KEY matching backend AI_WORKER_KEY
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend (`http://localhost:5173`)
```bash
cd frontend
cp .env.example .env
# Set VITE_API_URL=http://localhost:5000/api
npm install
npm run dev
```

---

## Production Deployment

### Frontend → Vercel
- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing & Security Headers:** Pre-configured in `frontend/vercel.json`.
- **Environment Variables:**
  - `VITE_API_URL` = `https://<your-backend-host>/api`
  - `VITE_GOOGLE_CLIENT_ID` = `<google-oauth-client-id>` (optional)
  - `VITE_CONTACT_EMAIL` = `<support-email>`

### Backend → Render or Railway
- **Root Directory:** `backend`
- **Start Command:** `npm start`
- **Required Env Vars:** `NODE_ENV=production`, `CLIENT_URL=https://<your-vercel-domain>`, `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `AI_WORKER_URL`, `AI_WORKER_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite` (optional: `GOOGLE_CLIENT_ID`, `CLOUDINARY_*`).

### AI Worker → Render or Railway
- **Root Directory:** `ai-worker` (uses `ai-worker/Dockerfile`)
- **Required Env Vars:** `ENVIRONMENT=production`, `WORKER_API_KEY` (must match backend `AI_WORKER_KEY`), `ALLOWED_ORIGINS=https://<your-vercel-domain>,https://<your-backend-host>`, `ASR_PROVIDER=faster-whisper`, `WHISPER_MODEL=small` (or `base` for lower CPU RAM), `ASR_DEVICE=cpu`, `ASR_COMPUTE_TYPE=int8`.
