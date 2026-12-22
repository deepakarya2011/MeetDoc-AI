# MeetDoc AI — Security Audit Report

**Audit Date:** December 22, 2026  
**Scope:** `frontend/` (React + Vite), `backend/` (Node.js + Express + MongoDB native driver), `ai-worker/` (Python FastAPI + Faster-Whisper)  
**Product Scope:** Real-time video meetings (LiveKit) with **text-only** conversation history and AI transcription. No meeting audio/video recording is implemented.

> This is an internal engineering security audit and hardening pass. It does **not** constitute an independent penetration test or formal compliance certification (e.g., SOC 2, ISO 27001, GDPR attestation).

---

## Vulnerabilities Found & Fixed

| # | Severity | Finding | Affected Files | Fix Implemented |
|---|---|---|---|---|
| 1 | **High** | JWT returned in JSON response & stored in browser `localStorage` (exposed to XSS token theft). | `backend/src/controllers/authController.js`, `frontend/src/services/api.js`, `frontend/src/context/AuthContext.jsx` | Removed `token` from JSON auth responses and removed all `localStorage` token storage. Authentication uses `HttpOnly` cookies strictly (`withCredentials: true`). |
| 2 | **High** | Missing CSRF protection on cookie-authenticated state-changing endpoints. | `backend/src/middleware/security.js`, `backend/src/app.js` | Added `csrfOriginCheck` middleware verifying `Origin`/`Referer` against `CLIENT_URL` allowlist on `POST`/`PUT`/`PATCH`/`DELETE` requests carrying auth cookies. |
| 3 | **High** | Password reset did not revoke previously issued JWT sessions. | `backend/src/controllers/authController.js`, `backend/src/middleware/auth.js`, `backend/src/utils/jwt.js` | Added per-user `tokenVersion` (`tv` claim). Incremented on `resetPassword` and `logout`; verified on every authenticated request in `requireAuth`. |
| 4 | **High** | Account enumeration on `login` (returned distinct message for Google-only accounts) and timing difference for nonexistent emails. | `backend/src/controllers/authController.js` | Unified invalid login responses to generic `Invalid email or password.` with dummy bcrypt comparison. |
| 5 | **High** | Unsafe Google OAuth account linking (did not verify `email_verified`, issuer, or prevent conflicting provider takeover). | `backend/src/controllers/authController.js` | Verified `payload.email_verified === true`, checked issuer against Google issuers, blocked overwriting conflicting `googleId`, and rejected silent linking onto password-based accounts. |
| 6 | **High** | Avatar upload trusted client-supplied MIME header without verifying file signature (magic bytes). | `backend/src/controllers/userController.js` | Added binary magic-byte inspection allowing only genuine JPEG (`FF D8 FF`), PNG, and WebP (`RIFF...WEBP`). SVG, HTML, and executables are rejected. |
| 7 | **High** | Python AI Worker allowed unauthenticated access when `WORKER_API_KEY` was unset, trusted raw upload filenames, had no concurrency cap, and returned raw Python exception details. | `ai-worker/app/api/routes.py` | Fails closed (`503`) in production if `WORKER_API_KEY` is missing; timing-safe `hmac.compare_digest` check; extension & MIME allowlist; `asyncio.Semaphore` concurrency cap; 40s timeout; sanitized client error messages. |
| 8 | **Medium** | No global NoSQL operator injection scrubber for request bodies/queries/params. | `backend/src/middleware/security.js`, `backend/src/app.js` | Added recursive `sanitizeMongoInput` stripping `$`-prefixed, dotted, and prototype-pollution keys (`__proto__`, `constructor`, `prototype`). |
| 9 | **Medium** | Sensitive internal user fields (`googleId`, `avatarPublicId`, `tokenVersion`) could be returned in API payloads. | `backend/src/middleware/auth.js` | Stripped internal fields in `sanitizeUser()`. |
| 10 | **Medium** | Transcript text inserted directly into Gemini prompts without untrusted-data boundaries. | `backend/src/utils/gemini.js` | Wrapped transcript text in `<TRANSCRIPT_DATA>` / `<TRANSCRIPT_EXCERPTS>` tags with explicit prompt-injection defense rules. |
| 11 | **Medium** | Missing CSP, HSTS, `Referrer-Policy`, and `Permissions-Policy` headers; missing frontend Vercel headers. | `backend/src/app.js`, `frontend/vercel.json` | Added tuned Helmet CSP (compatible with LiveKit `wss:`, Google Sign-In, Google Fonts), prod HSTS, `Referrer-Policy`, and `Permissions-Policy` on both backend and Vercel config. |
| 12 | **Medium** | Missing user-controlled account deletion flow. | `backend/src/controllers/userController.js`, `backend/src/routes/userRoutes.js`, `frontend/src/pages/settings/SettingsPage.jsx` | Added `DELETE /api/users/me` deleting user profile, password resets, participant links, and hosted meetings/transcripts/messages/summaries/action items, plus email-confirmed UI in Settings. |
| 13 | **Medium** | Potential open redirect via `location.state.from.pathname` on login. | `frontend/src/pages/auth/LoginPage.jsx` | Restricted post-login redirect to single-slash internal paths only. |
| 14 | **Medium** | No rate limiting on `/api/ai/*` or general API endpoints. | `backend/src/app.js` | Added `aiLimiter` (20 req/min), tightened `authLimiter` (30 req/15 min), and added `apiLimiter` (180 req/min). |
| 15 | **Low** | LiveKit room tokens used a 4-hour TTL; JWT lacked explicit `algorithm`/`issuer` verification. | `backend/src/utils/livekit.js`, `backend/src/utils/jwt.js` | Reduced LiveKit token TTL to `2h` and enforced `HS256` + `issuer: 'meetdoc-api'` on JWT sign & verify. |

---

## Dependency Audit Summary

- **Frontend (`npm audit`):** `0` vulnerabilities.
- **Backend (`npm audit --omit=dev`):** `4` reported advisories (no blind `--force` upgrades applied):
  - `mongodb` (**Critical** — GHSA-qmhq-mh7j-xr7c, GHSA-c5cf-gf4q-92vj): Upgrade path is `mongodb@8.0.0` (major breaking change — requires live MongoDB Atlas testing before upgrading).
  - `zod` (**High** — GHSA-mrhx-c7xc-m3w5): Upgrade path is `zod@4.6.7` (major breaking change — mitigated partially by 2 MB Express body limits and bounded array schemas).
  - `uuid` via `gaxios` (**Moderate** — GHSA-w5hq-g745-h8pq): Patchable transitive dependency.

---

## Automated Tests Executed
- Backend syntax checks (`npm run check` + modified controllers/middleware/utils)
- Backend test suite (`npm test` → `node --test`) covering:
  - Phase 1–5 regression guards (`/api/health` → 200, protected routes → 401, zero Phase 6 recording/webhook routes)
  - Security headers (CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`)
  - Invalid JWT, expired JWT, wrong-issuer JWT rejection
  - CSRF Origin rejection (`403`)
  - NoSQL operator injection sanitizer
  - `sanitizeUser` secret/internal field stripping
  - Account deletion auth guard (`401`)
  - Auth rate-limit headers
- Python AI worker syntax verification (`python -m py_compile`)
- Frontend production build (`npm run build`)

---

## Remaining Risks & Manual Production Configuration
1. **Live MongoDB & End-to-End Integration:** Full authenticated IDOR, cross-user meeting/transcript isolation, Google OAuth, and Gemini tests require live `MONGODB_URI`, `GOOGLE_CLIENT_ID`, `LIVEKIT_*`, and `GEMINI_API_KEY` credentials.
2. **Backend Dependency Major Upgrades:** Plan a tested migration to `mongodb@8.x` and `zod@4.x` (and run `npm audit fix` for `uuid`).
3. **Production Environment Checklist:**
   - Set strong random `JWT_SECRET` (≥ 64 chars) and `WORKER_API_KEY` (same value in backend `AI_WORKER_KEY` and worker `WORKER_API_KEY`).
   - Set `NODE_ENV=production` and exact `CLIENT_URL` (HTTPS Vercel domain, no trailing slash).
   - Restrict `ai-worker` network access so it accepts requests only from your backend service (Render/Railway private network or firewall).
   - Use a least-privilege MongoDB Atlas database user scoped strictly to the `meetdoc_ai` database with IP allowlisting.
   - Configure SMTP email delivery for `forgotPassword` in production so reset tokens are emailed and never logged.
   - Rotate any API keys or secrets that were ever pasted into local chats or shared files before going live.
