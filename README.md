# Millet Mama Marketing Autopilot

An end-to-end marketing operations app for a six-person millet-snack startup in Pune. It plans a content calendar, writes on-brand posts with AI, checks them against the brand rules, and publishes on schedule to **Telegram**, **LinkedIn** and **email** with the browser closed. It then shows what was published, what failed and why, and what performed well.

**Live demo:** https://millet-mama-test.vercel.app (sign in with the reviewer password you were given; start on the Reviewer guide)
**Demo shop** that every post links to: https://millet-mama-test.vercel.app/shop (browse only, ordering disabled)

## What it does
- **Plan:** month-at-a-glance calendar that suggests topics by content pillar and rhythm.
- **Write:** Gemini drafts one post per channel from the real product and brand files in `data/`, with picture options (AI photo, code-drawn infographic, upload, or a brief for a designer).
- **Protect the brand:** a two-layer guardrail (fixed rules plus an AI judge) runs at generation, at approval and again right before sending. Posts that break a "never say" rule cannot go out.
- **Publish reliably:** the database is the queue. Retries, no double posting, and an alert to the founder when something fails.
- **Learn:** tracked link clicks, email opens and clicks, Telegram reactions and members, and a "what performed well" view.

## Screens
| | |
|---|---|
| **Reviewer guide:** the first screen after login; walks through the whole test | ![Reviewer guide](docs/screens/reviewer-guide.png) |
| **Calendar:** month at a glance, what needs review, what failed | ![Calendar](docs/screens/calendar.png) |
| **Studio:** pick a topic and channels, generate, edit, approve, schedule | ![Studio](docs/screens/studio.png) |
| **Publish log:** every post, its status, attempts and numbers | ![Publish log](docs/screens/publish-log.png) |
| **What performed well:** scores, best channel and pillar, mix against the goal | ![What performed well](docs/screens/what-performed-well.png) |
| **Email seed list:** the test audience (at most 10 emails, partly masked) | ![Email seed list](docs/screens/email-seed-list.png) |

## Design decisions and proof
[**BUILD_LOG.md**](BUILD_LOG.md) holds the tech stack and why, the key business and technical decisions, known limits, the failure scenarios we tested, and **proof screenshots** of real posts on Telegram, LinkedIn and email plus the failure alerts.

| Document | What is in it |
|---|---|
| [BUILD_LOG.md](BUILD_LOG.md) | Tech stack, decisions, limits, status, failure scenarios, proof. Start here. |
| [MODEL_LIMITS.md](MODEL_LIMITS.md) | Free-tier limits of each provider and our call counts. |
| [STOREFRONT_NOTES.md](STOREFRONT_NOTES.md) | The demo shop at `/shop` and why it exists. |
| [brief.md](brief.md) | The original assignment. |

## Integrations
| Need | What we use | Auth |
|---|---|---|
| Telegram publishing and reactions | Telegram Bot API (`sendMessage`, `sendPhoto`, `getUpdates`, `getChatMemberCount`) | Bot token. No OAuth: a bot added as channel admin. |
| LinkedIn publishing | LinkedIn "Share on LinkedIn" (`/v2/ugcPosts`, asset upload for pictures, `/v2/userinfo`) | **OAuth 2.0 authorization-code flow**, scopes `openid profile w_member_social`. Token stored server-side, 60 days, no refresh, expiry warning in the last 7 days. |
| Email | Brevo transactional API and event webhooks (delivered, opened, clicked, bounced) | API key; webhooks protected by a secret token. |
| Text (LLM) | Google Gemini: `gemini-3.5-flash-lite`, automatic fallback to `gemini-2.5-flash-lite` | API key. Writes drafts, rewrites, and judges brand rules. |
| Pictures | Cloudflare Workers AI (Flux) for photos; Pillow for infographics | API token and account id. |
| Scheduling | Database queue (`posts.scheduled_at`), APScheduler in the backend, cron-job.org ping every minute | Ping protected by a secret header. |

## Stack
FastAPI and APScheduler, Supabase (Postgres and Storage), Next.js 16 with React 19 and Tailwind, Gemini (text, with automatic fallback to a second model), Cloudflare Workers AI (photos), Pillow (infographics), Brevo (email), Telegram Bot API, LinkedIn "Share on LinkedIn". Hosted free on Render and Vercel, with cron-job.org as the scheduler ping.

## Run it locally
1. **Supabase:** create a project and run `supabase/schema.sql`, then `supabase/002_mvp2.sql` and `supabase/003_members.sql`, in the SQL editor.
2. **Backend:** `cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt`, then copy `.env.example` to `.env` and fill it in (comments in that file say where each key comes from). For AI photos, add a Cloudflare Account ID and a Workers AI API token.
3. **Seed:** `backend/.venv/Scripts/python scripts/seed.py` (loads the 30 topics, 8 products and test subscribers).
4. **Run the backend:** `cd backend && .venv/Scripts/uvicorn app.main:app --reload` (port 8000). The scheduler starts with it.
5. **Frontend:** `cd frontend && npm install`, copy `.env.local.example` to `.env.local`, then `npm run dev` (port 3000).
6. **Tests:** `cd backend && .venv/Scripts/python -m pytest` (92 tests).

## Deploy (publishing with the browser closed)
- **Backend on Render** (free web service): leave Root Directory blank (the app reads `data/`, which sits outside `backend/`). Build: `pip install -r backend/requirements.txt`. Start: `uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT`. Environment variables come from `backend/.env.example`; set `SHOP_URL` and `FRONTEND_ORIGIN` to the deployed frontend.
- **Frontend on Vercel:** root `frontend`, environment variables from `.env.local.example` (`BACKEND_URL` is the Render URL).
- **cron-job.org:** `POST {backend}/internal/tick` every minute with header `X-Tick-Secret: <INTERNAL_TICK_SECRET>`. This keeps Render awake and is a second scheduler trigger; claims are atomic, so doubles are harmless.
- **Brevo webhook:** `{backend}/webhooks/brevo?token=<BREVO_WEBHOOK_TOKEN>` for delivered, opened, clicked and bounced events (the token is your own random string).
