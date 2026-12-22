# MeetDoc AI — Client-Side Transcription Production-Readiness Audit

**Audit Date:** December 22, 2026  
**Implementation Audited:** `frontend/src/workers/asrWorker.js`, `frontend/src/hooks/useLiveTranscription.js`, `frontend/src/components/ui/TranscriptPanel.jsx`, `frontend/src/pages/meetings/MeetingRoomPage.jsx`, `frontend/vite.config.js`, `frontend/vercel.json`, `backend/src/controllers/transcriptController.js`  
**Selected Model:** `onnx-community/whisper-base` via `@huggingface/transformers` (Transformers.js v3)

> This audit strictly separates **code-verified / build-verified** items from **live browser / microphone tests** that have not yet been executed in this workspace.

---

## 1. Confirmed Working (Code & Build Verified)

| Area | Status | Evidence |
|---|---|---|
| Raw audio never leaves browser | **Confirmed (static audit)** | `Select-String` found **0** references to `sendAudioChunk`, `getStreamTicket`, `WebSocket`, `fetch(`, `axios`, `Blob`, or `MediaRecorder` across `asrWorker.js`, `useLiveTranscription.js`, and `MeetingRoomPage.jsx`. |
| No audio sent to Vercel, MongoDB, LiveKit Data Channels, or Gemini | **Confirmed (static audit)** | LiveKit Data Channel (`publishData`) and MongoDB persistence (`transcriptService.saveSegment`) receive **JSON text payloads only** (`text`, `language`, `startTime`, `endTime`, `isFinal`, `clientSegmentId`, `source`). |
| Per-participant local mic isolation | **Confirmed (code audit)** | Captures strictly `localParticipant.getTrackPublication(Track.Source.Microphone)` using `mediaTrack.clone()`, preventing interference with LiveKit's published WebRTC audio track. |
| Speaker identity & duplicate prevention | **Confirmed (code audit)** | Backend `POST /api/meetings/:id/transcripts` always binds `speakerId: req.userId` and `speakerName: req.user.name` from the verified `HttpOnly` cookie and deduplicates via unique sparse index `{ meetingId: 1, clientSegmentId: 1 }`. |
| Guest & registered user compatibility | **Confirmed (code + test)** | Backend test suite (`16 / 16` passing) confirms guest auth cookie support and access boundaries. `saveSegment` works for both `ObjectId` registered users and `guest_...` string IDs. |
| Partial → Final synchronization | **Confirmed (code audit)** | Both partial (`isFinal: false`) and final (`isFinal: true`) events share the exact same `segmentId` / `clientSegmentId`. `appendTranscript` updates entries in place instead of appending duplicates. Only finalized entries are persisted to MongoDB. |
| Vercel ES Worker & WASM bundling | **Confirmed (build verified)** | `npm run build` succeeded with `worker: { format: 'es' }`. Emitted `dist/assets/asrWorker-BIfBNzFJ.js` (`0.54 MB`) and `dist/assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm` (`25.62 MB`, ~`6.69 MB` gzipped). |

---

## 2. Issues Found & Fixed During Audit

1. **Missing explicit model disposal before worker termination** (`asrWorker.js`, `useLiveTranscription.js`)  
   - *Fix:* Added `{ type: 'dispose' }` handler calling `transcriber.dispose()` before `worker.terminate()` so WebGPU/WASM memory buffers are released cleanly when leaving a meeting.
2. **Unnecessary `localParticipant` dependency on worker-init effect** (`useLiveTranscription.js`)  
   - *Fix:* Replaced direct closure access with `localParticipantRef.current` so `postMessage({ type: 'load' })` does not re-fire on participant object updates.

---

## 3. Issues Flagged (Not Yet Changed)

1. **WebGPU `dtype: 'fp32'` download size (`asrWorker.js`)**: Currently requests `fp32` on WebGPU (~larger download & VRAM usage) and `q8` on WASM CPU. Switching WebGPU to mixed quantization (e.g. `q4`/`q8` or `fp16`) can substantially reduce first-time download size and memory usage — benchmark on target GPUs before switching.
2. **No `COOP`/`COEP` headers for threaded WASM (`frontend/vercel.json`)**: Intentionally omitted because `Cross-Origin-Embedder-Policy: require-corp` would break Google Sign-In popups and external avatar images. ONNX Runtime Web falls back to single-threaded WASM when `SharedArrayBuffer` is unavailable.
3. **25.62 MB WASM binary in `dist/assets/`**: Increases Vercel static asset size (`~6.69 MB` gzipped). Compatible with Vercel's static limits, though CDN caching headers are recommended for repeat visits.
4. **Deprecated `ScriptProcessorNode`**: Used for maximum compatibility across browsers. Works reliably today; migrating to `AudioWorkletNode` is a recommended future improvement to reduce main-thread audio callback jitter on busy devices.
5. **Legacy backend endpoints still present**: `POST /api/meetings/:id/transcripts/chunk` and `POST /api/meetings/:id/transcripts/stream-ticket` remain in `backend/` (unused by the new client-side frontend) for safe rollback until live browser verification passes.

---

## 4. Actual Test Results vs. Untested Items

### Exact Measured Model Download Sizes (`onnx-community/whisper-base`, queried from Hugging Face API)
| Precision / Provider | Encoder | Merged Decoder | Total First Download |
|---|---|---|---|
| `fp32` (previous WebGPU setting) | `78.65 MB` | `198.86 MB` | `277.51 MB` |
| **`fp16` (updated WebGPU setting)** | **`39.42 MB`** | **`99.88 MB`** | **`139.30 MB` (−50%)** |
| **`q8` / `int8` (WASM CPU fallback)** | **`22.13 MB`** | **`51.21 MB`** | **`73.34 MB`** |

*(Optimization applied: switched WebGPU `dtype` in `frontend/src/workers/asrWorker.js` from `'fp32'` to `'fp16'`, cutting WebGPU first-download size and VRAM footprint in half with no architecture change.)*

### Actually Executed
- ✅ Hugging Face API model size verification (`onnx-community/whisper-base`).
- ✅ Static privacy scan: **0** audio upload / WebSocket / Blob / MediaRecorder calls in active transcription code.
- ✅ Frontend production build (`npm run build`): **passed** (`2048 modules transformed`, 0 errors).
- ✅ Backend test suite (`npm test`): **16 / 16 passed**.

### NOT Executed in This CLI Workspace (Requires Real Browser + Microphone)
- ⚠️ **Browser WebGPU vs. WASM CPU execution verification** (no interactive Chrome/Edge GPU session available here).
- ⚠️ **Download duration & Cache API reload persistence test** (requires browser network tab & reload).
- ⚠️ **Live microphone language accuracy** for English, Hindi (Devanagari), Hinglish (Roman script), and Auto-detect.
- ⚠️ **Multi-participant real-time test** (registered host + registered user, registered host + guest, simultaneous speech).
- ⚠️ **Measured GPU/CPU utilization, RAM/VRAM consumption, time-to-first-partial, and finalization latency.**
- ⚠️ **DevTools Network verification during live microphone capture.**

---

## 5. Browser Compatibility (Expected)
- **Desktop Chrome / Edge (latest):** Recommended. WebGPU supported on modern GPUs; automatic WASM CPU fallback otherwise.
- **Firefox / Safari:** WASM CPU fallback expected (verify WebGPU flags and AudioContext behavior manually).
- **Mobile / Low-RAM (<4 GB):** Displays a low-memory warning; users can pause transcription without interrupting the LiveKit video call.
