# Millet Mama Marketing Autopilot

Plans, writes, approves and publishes marketing content (Telegram channel, email newsletter and LinkedIn) on a schedule, with a founder dashboard. FastAPI + Supabase backend, Next.js frontend, Gemini for text (with automatic fallback), Cloudflare Workers AI for photos.

## Setup
1. **Supabase:** create a project, run `supabase/schema.sql`, then `supabase/002_mvp2.sql`, in the SQL editor.
2. **Backend:** `cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt`, then copy `.env.example` to `.env` and fill it in (see the comments in that file for where each key comes from).
   For free AI images, create a Cloudflare account, open **Workers AI > Use REST API**, and put the API token and Account ID in `backend/.env`.
3. **Seed:** `backend/.venv/Scripts/python scripts/seed.py` (loads the 30 topics, 8 products and test subscribers).
4. **Run backend:** `cd backend && .venv/Scripts/uvicorn app.main:app --reload` (port 8000). The scheduler starts with it.
5. **Frontend:** `cd frontend && npm install`, copy `.env.local.example` to `.env.local`, `npm run dev` (port 3000).
6. **Tests:** `cd backend && .venv/Scripts/python -m pytest`.

## Deploy (publishing with the browser closed)
- Backend on Render (free web service): leave Root Directory blank (the app reads `data/`, which sits outside `backend/`), build `pip install -r backend/requirements.txt`, start `uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT`, env vars from `backend/.env.example`.
- Frontend on Vercel, root `frontend`, env vars from `.env.local.example` (`BACKEND_URL` = the Render URL).
- cron-job.org: `POST {backend}/internal/tick` every minute with header `X-Tick-Secret: <INTERNAL_TICK_SECRET>`. This keeps Render awake and is a second scheduler trigger; claims are atomic so doubles are harmless.
- Brevo webhook: `{backend}/webhooks/brevo?token=<BREVO_WEBHOOK_TOKEN>` for delivered/opened/clicked/bounced (the token is your own random string).

## Documents
- [BUILD_LOG.md](BUILD_LOG.md): tech stack, design decisions, known limits, status, failure scenarios and proof screenshots (Telegram, email, LinkedIn, alerts, shop). Start here.
- [MODEL_LIMITS.md](MODEL_LIMITS.md): free-tier limits and our call counts per provider.
- [STOREFRONT_NOTES.md](STOREFRONT_NOTES.md): the demo shop at `/shop` and why it exists.
- [brief.md](brief.md): the original assignment.
