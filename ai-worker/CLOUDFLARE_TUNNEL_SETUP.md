# MeetDoc AI — Local RTX 4050 AI Worker + Cloudflare Tunnel Guide

Run the Python Faster-Whisper AI Worker on your **Windows 11 PC (RTX 4050 6GB VRAM)** and connect it securely to your **Vercel-hosted Backend & Frontend** over encrypted **HTTPS / WSS** using **Cloudflare Tunnel**.

> No port forwarding, no public IP needed, no audio/video saved on disk, and **zero unauthenticated public access** (`WORKER_API_KEY` + HMAC-signed WebSocket tickets).

---

## 1. Existing Environment Variables

### Local AI Worker (`d:\Projects\Meetdoc\ai-worker\.env`)
```env
PORT=8000
ENVIRONMENT=production
ALLOWED_ORIGINS=https://<your-vercel-frontend>.vercel.app,https://<your-vercel-backend>.vercel.app

# Generate a strong random key and use the EXACT SAME value as backend AI_WORKER_KEY
WORKER_API_KEY=<strong-random-shared-secret>

# RTX 4050 GPU (6GB VRAM) — auto-detects CUDA float16, falls back cleanly to CPU int8
ASR_PROVIDER=faster-whisper
WHISPER_MODEL=small          # Good balance; try "medium" (~2.6GB VRAM) or "base" for lowest latency
ASR_DEVICE=auto
ASR_COMPUTE_TYPE=auto
ASR_BEAM_SIZE=3
```

### Vercel Backend Environment Variables
Set these in your **Vercel Backend Project → Settings → Environment Variables**:
- `AI_WORKER_URL` = `https://ai.yourdomain.com` *(your Cloudflare Tunnel hostname — no trailing slash; backend automatically converts `https://` → `wss://` for streaming!)*
- `AI_WORKER_KEY` = `<exact-same-value-as-WORKER_API_KEY>`

---

## 2. Verify RTX 4050 GPU Acceleration

```powershell
cd D:\Projects\Meetdoc\ai-worker
.\.venv\Scripts\Activate.ps1   # if using a virtual environment
python scripts\check_gpu.py
```

Expected output:
- `CUDA devices detected : 1`
- `Active device         : cuda`
- `Active compute type   : float16`
- `CPU fallback used     : False`

---

## 3. Start the Local AI Worker (Explicit Manual Start)

```powershell
cd D:\Projects\Meetdoc\ai-worker
.\start-worker.ps1
```
Optional (run GPU check first):
```powershell
.\start-worker.ps1 -CheckGpu
```
The worker binds strictly to **`127.0.0.1:8000`** so nothing on your local Wi-Fi or public internet can hit it directly — only Cloudflare Tunnel can forward traffic.

---

## 4. Install & Set Up Cloudflare Tunnel (`cloudflared`)

### Install on Windows
```powershell
winget install --id Cloudflare.cloudflared
```
Close and reopen PowerShell after installing.

### Option A — Quick Test Tunnel (temporary URL, zero domain required)
```powershell
cloudflared tunnel --url http://127.0.0.1:8000
```
Copy the printed `https://xxxx.trycloudflare.com` URL and set it as `AI_WORKER_URL` in your backend. *(Note: this URL changes every time you restart `cloudflared`.)*

### Option B — Named Persistent Tunnel (recommended for production)
1. Authenticate once with your Cloudflare account:
   ```powershell
   cloudflared tunnel login
   ```
2. Create a named tunnel:
   ```powershell
   cloudflared tunnel create meetdoc-ai-worker
   ```
3. Route a subdomain (e.g. `ai.yourdomain.com`) to the tunnel:
   ```powershell
   cloudflared tunnel route dns meetdoc-ai-worker ai.yourdomain.com
   ```
4. Create `%USERPROFILE%\.cloudflared\config.yml`:
   ```yaml
   tunnel: meetdoc-ai-worker
   credentials-file: C:\Users\<YOUR_USER>\.cloudflared\<TUNNEL_ID>.json

   ingress:
     - hostname: ai.yourdomain.com
       service: http://127.0.0.1:8000
       originRequest:
         http2Origin: false
     - service: http_status:404
   ```
5. Run the tunnel explicitly when you want the AI Worker online:
   ```powershell
   cloudflared tunnel run meetdoc-ai-worker
   ```

---

## 5. Verify Health & WebSocket Through the Tunnel

### 1) HTTPS Health Check
```powershell
curl https://ai.yourdomain.com/health
```
Confirm: `"status":"ok"`, `"auth_required":true`, `"device":"cuda"`, `"compute_type":"float16"`.

### 2) Verify Unauthenticated Requests Are Blocked
```powershell
curl -i -X POST https://ai.yourdomain.com/api/transcribe
# Expect HTTP 401
```

### 3) Verify WebSocket Rejects Missing Ticket
```powershell
python -c "import asyncio, websockets; asyncio.run(websockets.connect('wss://ai.yourdomain.com/ws/transcribe').__aenter__())"
# Expect connection closed with code 1008 (Unauthorized stream ticket)
```

---

## 6. Troubleshooting

| Issue | Fix |
|---|---|
| `CUDA initialization failed` | Worker auto-falls back to CPU (`int8`). Check `nvidia-smi` and NVIDIA driver / cuDNN DLLs. |
| `Invalid or missing worker API key` | Confirm backend `AI_WORKER_KEY` matches `ai-worker/.env` `WORKER_API_KEY` byte-for-byte. |
| WebSocket fails with 403 / 1008 | Ensure `AI_WORKER_URL` uses `https://` (no trailing slash), `ALLOWED_ORIGINS` includes your Vercel domain, and system clock is synced. |
| Worker offline in Meeting Room | Both `.\start-worker.ps1` and `cloudflared tunnel run meetdoc-ai-worker` must be running on your PC while meetings use live transcription. |
| High latency | Switch `WHISPER_MODEL=small` or `base`, ensure `Active device: cuda`, and keep PC plugged into power (Windows Battery Saver throttles the RTX 4050). |
